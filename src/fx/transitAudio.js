/**
 * The sound of level 6's drive, all of it synthesized: the Jackal's engine, tyres and wind, the pursuers' engines,
 * landings, crashes, the roof gun, horns and gate alarms. The graph is only built once the audio context exists
 * (audio.getSynth() after the first gesture); until then every call is a no op.
 *
 * The Jackal plays on the dry player bus: it belongs to Holt, so a shift neither stops nor slows it. What is out
 * in the world is positional and goes through the world bus. Positions are anything with x, y, z.
 */
const PURSUERS = 3;
const MAX_ONE_SHOTS = 26;
const GLIDE = 0.06; // seconds a parameter takes to follow
const IDLE_HZ = 34;
/** Speeds (m/s) where the box shifts up. The note climbs through each gear and drops into the next. */
const GEARS = [0, 6.5, 13, 20.5, 40];
const SILENT_AFTER = 0.3; // no setEngine for this long: the game is paused

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v || 0);

/** Engine note in Hz for a speed: rises inside a gear, falls back at each change. Pure, for the tests. */
export function engineHz(speed, throttle = 0, boost = false) {
  const v = Math.min(GEARS[GEARS.length - 1] - 0.01, Math.abs(speed) || 0);
  let gear = 0;
  while (v >= GEARS[gear + 1]) gear += 1;
  const k = (v - GEARS[gear]) / (GEARS[gear + 1] - GEARS[gear]);
  const from = gear === 0 ? 0 : 0.42 + gear * 0.07;
  return IDLE_HZ + (from + (1 - from) * k) * (66 + gear * 5) + clamp01(throttle) * 5 + (boost ? 9 : 0);
}

export function createTransitAudio({ audio, settings = null }) {
  let graph = null; // { ctx, sfx, world, sting, noise }
  let engine = null;
  let pursuers = [];
  const shots = new Set(); // running one shots: { nodes, src }
  let wanted = false;
  let sinceSet = 0;
  let disposed = false;

  function synth() {
    if (disposed) return null;
    const now = audio?.getSynth?.() ?? null;
    if (!now) return null;
    if (graph && graph.ctx !== now.ctx) drop();
    graph = now;
    return graph;
  }
  const to = (param, value, glide = GLIDE) => param.setTargetAtTime(value, graph.ctx.currentTime, glide);
  const gain = (value, dest) => {
    const g = graph.ctx.createGain();
    g.gain.value = value;
    if (dest) g.connect(dest);
    return g;
  };
  const filter = (type, hz, q, dest) => {
    const f = graph.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(dest);
    return f;
  };
  const osc = (type, hz, dest) => {
    const o = graph.ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.connect(dest);
    o.start();
    return o;
  };
  const noise = (dest, rate = 1) => {
    const n = graph.ctx.createBufferSource();
    n.buffer = graph.noise;
    n.loop = true;
    n.playbackRate.value = rate;
    n.connect(dest);
    n.start(0, Math.random() * (graph.noise.duration || 0));
    return n;
  };
  function panner(pos, dest, refDistance = 9) {
    const p = graph.ctx.createPanner();
    p.panningModel = settings?.quality === 'Low' ? 'equalpower' : 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDistance;
    p.maxDistance = 220;
    p.rolloffFactor = 1.1;
    place(p, pos);
    p.connect(dest);
    return p;
  }
  function place(p, pos) {
    if (p.positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y ?? 1;
      p.positionZ.value = pos.z;
    } else p.setPosition?.(pos.x, pos.y ?? 1, pos.z);
  }
  function release(voice) {
    for (const n of voice.nodes) {
      try {
        n.stop?.();
      } catch {
        /* not started or already over */
      }
      n.disconnect();
    }
  }

  // --- The Jackal --------------------------------------------------------------------------------------------
  function buildEngine() {
    const out = gain(0, graph.sfx);
    const tone = filter('lowpass', 260, 1.1, out);
    const lowG = gain(0.5, tone);
    const midG = gain(0.24, tone);
    const subG = gain(0.42, out);
    const low = osc('sawtooth', IDLE_HZ, lowG);
    const mid = osc('square', IDLE_HZ * 2.01, midG);
    const sub = osc('triangle', IDLE_HZ * 0.5, subG);
    // The turbine of the boost.
    const whineG = gain(0, out);
    const whine = osc('sine', 620, whineG);
    // The road, the tyres letting go, and the wind.
    const roadG = gain(0, out);
    const roadF = filter('lowpass', 320, 0.4, roadG);
    const road = noise(roadF, 0.7);
    const slipG = gain(0, out);
    const slipF = filter('bandpass', 1150, 5, slipG);
    const slip = noise(slipF);
    const windG = gain(0, out);
    const windF = filter('bandpass', 700, 0.6, windG);
    const wind = noise(windF, 0.9);
    engine = { out, tone, low, mid, sub, whine, whineG, roadG, roadF, slipG, slipF, windG, windF, nodes: [low, mid, sub, whine, road, slip, wind, lowG, midG, subG, whineG, roadG, roadF, slipG, slipF, windG, windF, tone, out] };
  }

  function setEngine({ speed = 0, throttle = 0, boost = false, slip = 0, grounded = true } = {}) {
    if (!wanted || !synth()) return;
    if (!engine) buildEngine();
    sinceSet = 0;
    const pace = clamp01(Math.abs(speed) / 32);
    const load = clamp01(Math.abs(throttle));
    const boosting = boost === true || (typeof boost === 'number' && boost > 0.5);
    const hz = engineHz(speed, load, boosting) * (grounded ? 1 : 1.12); // the wheels spin up in the air
    to(engine.low.frequency, hz);
    to(engine.mid.frequency, hz * 2.01);
    to(engine.sub.frequency, hz * 0.5);
    to(engine.tone.frequency, 210 + load * 420 + pace * 620 + (boosting ? 520 : 0));
    to(engine.out.gain, 0.17 + load * 0.07 + pace * 0.05);
    to(engine.whine.frequency, 520 + pace * 900 + (boosting ? 340 : 0), 0.2);
    to(engine.whineG.gain, boosting ? 0.085 : pace * 0.012, 0.12);
    to(engine.roadG.gain, grounded ? pace * 0.5 : 0, grounded ? 0.05 : 0.02);
    to(engine.roadF.frequency, 180 + pace * 520);
    to(engine.slipG.gain, grounded ? clamp01(slip) * 0.42 : 0);
    to(engine.slipF.frequency, 950 + pace * 420);
    to(engine.windG.gain, pace * pace * (grounded ? 0.3 : 0.42));
    to(engine.windF.frequency, 420 + pace * 900);
  }

  // --- The interceptors --------------------------------------------------------------------------------------
  function buildPursuer() {
    const pan = panner({ x: 0, y: -500, z: 0 }, graph.world, 11);
    const out = gain(0, pan);
    const tone = filter('lowpass', 620, 2.2, out);
    const a = osc('sawtooth', 70, tone);
    const b = osc('sawtooth', 106, tone);
    return { pan, out, tone, a, b, nodes: [a, b, tone, out, pan] };
  }

  /** list: { pos | position, speed, active? | alive? } each frame; an empty list lets them fade. */
  function pursuerEngines(list = []) {
    if (!synth()) return;
    if (pursuers.length === 0) {
      if (!list.length) return;
      pursuers = Array.from({ length: PURSUERS }, buildPursuer);
    }
    for (let i = 0; i < PURSUERS; i++) {
      const v = pursuers[i];
      const item = list[i];
      const pos = item?.pos ?? item?.position;
      const on = Boolean(pos) && item.active !== false && item.alive !== false;
      to(v.out.gain, on ? 0.3 : 0, on ? 0.12 : 0.2);
      if (!on) continue;
      place(v.pan, pos);
      const hz = 58 + (Math.abs(item.speed) || 0) * 2.5 + i * 4;
      to(v.a.frequency, hz);
      to(v.b.frequency, hz * 1.51);
      to(v.tone.frequency, 420 + (Math.abs(item.speed) || 0) * 26);
    }
  }

  // --- One shots --------------------------------------------------------------------------------------------
  /** Room for one more, and the envelope it plays into: { t, out, voice }. */
  function shot(peak, seconds, { pos = null, bus = null, attack = 0.003, ref = 9 } = {}) {
    if (!synth() || shots.size >= MAX_ONE_SHOTS) return null;
    const t = graph.ctx.currentTime;
    const dest = bus ?? (pos ? graph.world : graph.sfx);
    const nodes = [];
    let end = dest;
    if (pos) nodes.push((end = panner(pos, dest, ref)));
    const out = gain(0.0001, end);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + attack);
    out.gain.exponentialRampToValueAtTime(0.0008, t + seconds);
    nodes.push(out);
    const voice = { nodes, left: seconds + 0.08 };
    shots.add(voice);
    return { t, out, voice };
  }
  function tone(s, type, from, down, seconds, level = 1) {
    const g = gain(level, s.out);
    const o = osc(type, from, g);
    o.frequency.setValueAtTime(from, s.t);
    o.frequency.exponentialRampToValueAtTime(Math.max(12, down), s.t + seconds);
    o.stop(s.t + seconds + 0.05);
    s.voice.nodes.push(o, g);
  }
  function hiss(s, type, hz, q, seconds, level = 1, rate = 1) {
    const g = gain(level, s.out);
    const f = filter(type, hz, q, g);
    const n = noise(f, rate);
    n.stop(s.t + seconds + 0.05);
    s.voice.nodes.push(n, f, g);
  }

  /** Wheels down. `k` 0..1 how hard, `heavy`: on road that only exists since the shift, or after the big jump. */
  function land(k = 0.5, heavy = false) {
    const p = clamp01(k);
    const s = shot(0.35 + p * 0.5, heavy ? 0.75 : 0.36);
    if (!s) return;
    tone(s, 'sine', heavy ? 92 : 118, heavy ? 27 : 46, heavy ? 0.6 : 0.26);
    hiss(s, 'lowpass', 420 + p * 500, 0.7, 0.16, 0.5);
    if (heavy) hiss(s, 'bandpass', 210, 1.2, 0.5, 0.4, 0.6);
  }
  function bump(k = 0.4) {
    const s = shot(0.06 + clamp01(k) * 0.16, 0.11);
    if (!s) return;
    tone(s, 'sine', 105, 58, 0.09);
    hiss(s, 'lowpass', 300, 0.6, 0.05, 0.5);
  }
  let scrapeWait = 0;
  function scrape(k = 0.5) {
    if (scrapeWait > 0) return;
    const s = shot(0.1 + clamp01(k) * 0.2, 0.2, { attack: 0.02 });
    if (!s) return;
    scrapeWait = 0.09;
    hiss(s, 'bandpass', 2100 + Math.random() * 900, 3.5, 0.18);
    hiss(s, 'bandpass', 640, 2, 0.18, 0.7);
  }
  function crash(k = 0.6) {
    const p = clamp01(k);
    const s = shot(0.4 + p * 0.5, 0.5 + p * 0.5);
    if (!s) return;
    tone(s, 'sine', 130, 34, 0.4);
    hiss(s, 'lowpass', 900 + p * 1500, 0.8, 0.3, 0.9);
    tone(s, 'square', 340, 190, 0.22, 0.16); // panels
    tone(s, 'triangle', 912, 640, 0.34, 0.12);
  }
  function roofGun(pos = null) {
    const s = shot(0.3, 0.17); // over Holt's head: dry, not placed
    if (!s) return;
    tone(s, 'square', 190, 52, 0.08, 0.5);
    hiss(s, 'bandpass', pos ? 1500 : 1300, 0.7, 0.13, 1);
  }
  function interceptorGun(pos) {
    if (pos && audio?.playEnemyShot) return void audio.playEnemyShot(pos, { profile: 'turret' });
    const s = pos && shot(0.62, 0.16, { pos, ref: 12 });
    if (!s) return;
    tone(s, 'square', 260, 80, 0.07, 0.4);
    hiss(s, 'bandpass', 1900, 0.9, 0.12, 1);
  }
  function horn(pos) {
    const s = pos && shot(0.6, 0.85, { pos, attack: 0.03, ref: 16 });
    if (!s) return;
    tone(s, 'sawtooth', 233, 229, 0.8, 0.4);
    tone(s, 'sawtooth', 294, 289, 0.8, 0.4);
  }
  let alarmWait = 0;
  /** Two notes from a gate ahead. Call it every frame: it paces itself. */
  function gateAlarm(pos) {
    if (!pos || alarmWait > 0) return;
    const s = shot(0.55, 0.46, { pos, attack: 0.015, ref: 26 });
    if (!s) return;
    alarmWait = 0.6;
    tone(s, 'square', 622, 618, 0.2, 0.22);
    const g = gain(0.22, s.out);
    const o = osc('square', 466, g);
    o.stop(s.t + 0.45);
    s.voice.nodes.push(o, g);
  }
  /** Boots on the sill, the seat, the door. */
  function boardClunk() {
    const s = shot(0.5, 0.34);
    if (!s) return;
    tone(s, 'sine', 150, 62, 0.14);
    hiss(s, 'bandpass', 850, 1.6, 0.07, 0.8);
    tone(s, 'triangle', 420, 260, 0.1, 0.2);
  }

  function tick(dt) {
    scrapeWait = Math.max(0, scrapeWait - dt);
    alarmWait = Math.max(0, alarmWait - dt);
    for (const v of shots) {
      v.left -= dt;
      if (v.left > 0) continue;
      release(v);
      shots.delete(v);
    }
    if (!engine || !graph) return;
    sinceSet += dt;
    if (sinceSet > SILENT_AFTER) to(engine.out.gain, 0, 0.08);
    if (sinceSet > SILENT_AFTER) for (const p of pursuers) to(p.out.gain, 0, 0.08);
  }

  function drop() {
    if (engine) release(engine);
    for (const p of pursuers) release(p);
    for (const v of shots) release(v);
    engine = null;
    pursuers = [];
    shots.clear();
  }

  return {
    startEngine() {
      if (disposed || wanted) return;
      wanted = true;
      sinceSet = 0;
      const s = shot(0.4, 0.55, { attack: 0.04 }); // the starter
      if (s) {
        tone(s, 'sawtooth', 24, 58, 0.5, 0.4);
        hiss(s, 'lowpass', 500, 0.6, 0.4, 0.4);
      }
    },
    stopEngine() {
      wanted = false;
      if (engine && graph) {
        to(engine.out.gain, 0, 0.18);
        const dying = { nodes: engine.nodes, left: 1 };
        shots.add(dying);
        engine = null;
      }
    },
    setEngine,
    pursuerEngines,
    land,
    bump,
    scrape,
    crash,
    roofGun,
    interceptorGun,
    horn,
    gateAlarm,
    boardClunk,
    tick,
    /** For the verifier: is the engine sounding, and at what note. */
    getState: () => ({ engine: Boolean(engine), hz: engine ? engine.low.frequency.value : 0, pursuers: pursuers.length, oneShots: shots.size }),
    dispose() {
      drop();
      wanted = false;
      disposed = true;
      graph = null;
    },
  };
}
