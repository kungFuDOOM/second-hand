/**
 * The sound of level 7, all of it synthesized. The Bulwark is heard before it is seen: a footfall is a 30 Hz blow that
 * lasts 300 ms with the slab breaking on top of it, a joint going is a long metal groan, the cannon climbs for a second
 * and a half. 2411 has a brass band in three four time, a crowd, and fireworks a second late over the water.
 *
 * Nothing is built before the audio context exists (audio.getSynth()); until then every call is a no op.
 */
const MAX_ONE_SHOTS = 30;
const BAND = Object.freeze({ bpm: 146, gain: 0.5 });
/** Semitones from C4, one bar of three beats each; `h` the chord under it. A slow round of sixteen bars. */
export const WALTZ = Object.freeze([
  { h: [0, 4, 7], m: [[0, 7, 2], [2, 12, 1]] }, { h: [0, 4, 7], m: [[0, 11, 1], [1, 9, 1], [2, 7, 1]] },
  { h: [5, 9, 12], m: [[0, 9, 3]] }, { h: [0, 4, 7], m: [[0, 7, 2], [2, 4, 1]] },
  { h: [7, 11, 14], m: [[0, 5, 2], [2, 7, 1]] }, { h: [7, 11, 14], m: [[0, 11, 1], [1, 9, 1], [2, 7, 1]] },
  { h: [0, 4, 7], m: [[0, 4, 2], [2, 7, 1]] }, { h: [0, 4, 7], m: [[0, 4, 3]] },
  { h: [9, 12, 16], m: [[0, 12, 2], [2, 16, 1]] }, { h: [9, 12, 16], m: [[0, 14, 1], [1, 12, 1], [2, 9, 1]] },
  { h: [5, 9, 12], m: [[0, 14, 2], [2, 12, 1]] }, { h: [5, 9, 12], m: [[0, 9, 3]] },
  { h: [0, 4, 7], m: [[0, 7, 1], [1, 12, 1], [2, 16, 1]] }, { h: [7, 11, 14], m: [[0, 14, 2], [2, 11, 1]] },
  { h: [0, 4, 7], m: [[0, 12, 3]] }, { h: [0, 4, 7], m: [[0, 12, 1]] },
].map(Object.freeze));
const hz = (semi) => 261.63 * 2 ** (semi / 12);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v || 0);
/** Share of a footfall that reaches somebody this far away: sound, shake and duck all follow it. */
export const footfallShare = (distance) => clamp01(1.12 * Math.exp(-Math.max(0, distance) / 30));

export function createBulwarkAudio({ audio, settings = null }) {
  let graph = null;
  const shots = new Set();
  let band = null; // { out, pan, next, bar }
  let bed = null; // the crowd of 2411
  let hum = null; // the core
  let charge = null;
  let disposed = false;
  let festival = 0;
  let coreLevel = 0;

  function synth() {
    if (disposed) return null;
    const now = audio?.getSynth?.() ?? null;
    if (!now) return null;
    if (graph && graph.ctx !== now.ctx) drop();
    graph = now;
    return graph;
  }
  const to = (param, value, glide = 0.06) => param.setTargetAtTime(value, graph.ctx.currentTime, glide);
  const gain = (value, dest) => {
    const g = graph.ctx.createGain();
    g.gain.value = value;
    if (dest) g.connect(dest);
    return g;
  };
  const filter = (type, freq, q, dest) => {
    const f = graph.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(dest);
    return f;
  };
  const osc = (type, freq, dest, at = graph.ctx.currentTime) => {
    const o = graph.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.connect(dest);
    o.start(at);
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
  function place(p, pos) {
    if (p.positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y ?? 1;
      p.positionZ.value = pos.z;
    } else p.setPosition?.(pos.x, pos.y ?? 1, pos.z);
  }
  function panner(pos, dest, ref = 14) {
    const p = graph.ctx.createPanner();
    p.panningModel = settings?.quality === 'Low' ? 'equalpower' : 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.maxDistance = 260;
    p.rolloffFactor = 1.0;
    place(p, pos);
    p.connect(dest);
    return p;
  }
  function release(v) {
    for (const n of v.nodes) {
      try {
        n.stop?.();
      } catch {
        /* over already */
      }
      n.disconnect();
    }
  }
  function shot(peak, seconds, { pos = null, attack = 0.004, ref = 16, bus = null } = {}) {
    if (!synth() || shots.size >= MAX_ONE_SHOTS) return null;
    const t = graph.ctx.currentTime;
    const nodes = [];
    let end = bus ?? graph.world;
    if (pos) nodes.push((end = panner(pos, end, ref)));
    const out = gain(0.0001, end);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + attack);
    out.gain.exponentialRampToValueAtTime(0.0008, t + seconds);
    nodes.push(out);
    const voice = { nodes, left: seconds + 0.1 };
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
  function hiss(s, type, freq, q, seconds, level = 1, rate = 1, sweep = null) {
    const g = gain(level, s.out);
    const f = filter(type, freq, q, g);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, s.t + seconds);
    const n = noise(f, rate);
    n.stop(s.t + seconds + 0.05);
    s.voice.nodes.push(n, f, g);
  }

  /** A foot comes down. `share` 0..1 how near: the blow itself is not placed, it is in the ground. */
  function footfall(pos, share = 0.5) {
    const k = clamp01(share);
    const low = shot(0.25 + 0.75 * k, 0.34, { attack: 0.008 });
    if (low) {
      tone(low, 'sine', 46, 28, 0.3, 1);
      tone(low, 'triangle', 62, 30, 0.2, 0.35);
    }
    const top = shot(0.7, 0.9, { pos, ref: 18 });
    if (!top) return;
    hiss(top, 'lowpass', 520, 0.7, 0.34, 0.9, 0.7);
    hiss(top, 'bandpass', 1500, 0.8, 0.12, 0.35);
    hiss(top, 'bandpass', 240, 1.4, 0.8, 0.35, 0.5); // grit settling
    tone(top, 'square', 118, 74, 0.16, 0.12);
  }
  /** A leg lifts: a sigh of hydraulics. */
  function lift(pos) {
    const s = shot(0.22, 0.9, { pos, attack: 0.16, ref: 13 });
    if (!s) return;
    hiss(s, 'bandpass', 700, 2.2, 0.85, 0.7, 0.9, 1900);
    tone(s, 'sawtooth', 74, 122, 0.8, 0.1);
  }
  /** The cannon winds up over `seconds`. Returns nothing: `endCharge` cuts it. */
  function cannonCharge(pos, seconds = 1.5) {
    endCharge();
    if (!synth()) return;
    const t = graph.ctx.currentTime;
    const pan = panner(pos, graph.world, 34);
    const out = gain(0.0001, pan);
    out.gain.linearRampToValueAtTime(0.62, t + seconds);
    const tone1 = filter('lowpass', 500, 4, out);
    tone1.frequency.exponentialRampToValueAtTime(3600, t + seconds);
    const a = osc('sawtooth', 82, tone1);
    const b = osc('square', 123, gain(0.3, tone1));
    a.frequency.exponentialRampToValueAtTime(660, t + seconds);
    b.frequency.exponentialRampToValueAtTime(990, t + seconds);
    const trem = gain(0.2, out.gain);
    const lfo = osc('sine', 9, trem);
    lfo.frequency.linearRampToValueAtTime(26, t + seconds);
    charge = { nodes: [a, b, lfo, trem, tone1, out, pan], left: seconds + 0.2 };
  }
  function endCharge() {
    if (!charge) return;
    release(charge);
    charge = null;
  }
  function cannonFire(pos) {
    endCharge();
    const s = shot(1, 0.8, { pos, ref: 34 });
    if (!s) return;
    tone(s, 'sine', 150, 32, 0.5, 1);
    hiss(s, 'lowpass', 2600, 0.8, 0.4, 0.8, 1, 300);
    hiss(s, 'bandpass', 900, 1.2, 0.75, 0.4, 0.8, 260);
  }
  /** Wet, then crackling as it sets. */
  function splat(pos) {
    const s = shot(0.85, 1.5, { pos, ref: 14 });
    if (!s) return;
    hiss(s, 'lowpass', 900, 1.6, 0.26, 1, 0.55, 180);
    tone(s, 'sine', 120, 44, 0.2, 0.8);
    hiss(s, 'highpass', 5200, 0.8, 1.4, 0.14, 1.3);
  }
  /** Steel under more load than it was made for. `k` 0..1. */
  function groan(pos, k = 1, seconds = 2.4) {
    const s = shot(0.4 + 0.45 * k, seconds, { pos, attack: 0.12, ref: 30 });
    if (!s) return;
    const [f, g] = [filter('bandpass', 420, 3.4, s.out), gain(0.8, null)];
    g.connect(f);
    f.frequency.exponentialRampToValueAtTime(190, s.t + seconds);
    for (const [hzFrom, hzTo, level] of [[98, 61, 0.5], [147, 88, 0.36], [221, 139, 0.2]]) {
      const v = gain(level, g);
      const o = osc('sawtooth', hzFrom, v);
      o.frequency.exponentialRampToValueAtTime(hzTo, s.t + seconds);
      o.stop(s.t + seconds + 0.05);
      s.voice.nodes.push(o, v);
    }
    s.voice.nodes.push(f, g);
    tone(s, 'triangle', 1310, 870, seconds * 0.5, 0.06);
  }
  function jointBreak(pos) {
    const s = shot(1, 0.7, { pos, ref: 30 });
    if (s) {
      tone(s, 'sine', 170, 30, 0.45, 1);
      hiss(s, 'lowpass', 3800, 0.8, 0.3, 0.9, 1, 400);
      tone(s, 'square', 880, 320, 0.22, 0.14);
    }
    groan(pos, 1);
  }
  function collapse(pos, seconds = 7) {
    groan(pos, 1, seconds);
    const s = shot(0.8, seconds, { attack: 0.8 });
    if (!s) return;
    tone(s, 'sine', 40, 24, seconds, 0.8);
    hiss(s, 'lowpass', 210, 0.7, seconds, 0.7, 0.5);
  }
  function impact(pos) {
    const s = shot(1, 2.6, { attack: 0.006 });
    if (!s) return;
    tone(s, 'sine', 58, 19, 1.8, 1);
    hiss(s, 'lowpass', 1400, 0.6, 2.2, 0.9, 0.6, 90);
    footfall(pos, 1);
  }
  /** Foam letting go of steel while the lance is on it. Call it as often as you like. */
  let sizzleWait = 0;
  function sizzle(pos) {
    if (sizzleWait > 0) return;
    const s = shot(0.3, 0.42, { pos, ref: 6, attack: 0.05 });
    if (!s) return;
    sizzleWait = 0.22;
    hiss(s, 'highpass', 3400, 0.9, 0.4, 0.5, 1.2);
  }
  /** Everybody at once: 'gasp' when he goes, 'hush' when he is back, 'cheer'. */
  function crowd(kind) {
    const s = shot(kind === 'cheer' ? 0.4 : 0.5, kind === 'gasp' ? 1.7 : 2.6, { attack: kind === 'gasp' ? 0.22 : 0.6 });
    if (!s) return;
    for (const [f, q, l] of [[520, 3, 0.8], [940, 4, 0.6], [1500, 4, 0.35], [2600, 3, 0.16]]) hiss(s, 'bandpass', f, q, kind === 'gasp' ? 1.6 : 2.5, l, 0.9, kind === 'gasp' ? f * 1.5 : f * 0.7);
  }
  function firework(pos) {
    const s = shot(0.45, 1.3, { pos, ref: 60 });
    if (!s) return;
    tone(s, 'sine', 110, 36, 0.35, 0.9);
    hiss(s, 'lowpass', 1100, 0.7, 0.5, 0.7, 0.8, 200);
    hiss(s, 'highpass', 4200, 0.7, 1.2, 0.08, 1.5);
  }

  // --- The band ------------------------------------------------------------------------------------------------
  function note(type, freq, at, len, level, cutoff, dest) {
    const g = graph.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(level, at + 0.03);
    g.gain.setTargetAtTime(level * 0.7, at + 0.05, 0.1);
    g.gain.setTargetAtTime(0.0001, at + len, 0.05);
    const f = filter('lowpass', cutoff * 0.5, 1.2, g);
    f.frequency.setValueAtTime(cutoff * 0.45, at);
    f.frequency.linearRampToValueAtTime(cutoff, at + 0.07); // brass opens as it speaks
    f.frequency.setTargetAtTime(cutoff * 0.6, at + 0.1, 0.15);
    g.connect(dest);
    const o = osc(type, freq, f, at);
    o.stop(at + len + 0.4);
    o.onended = () => {
      o.disconnect();
      f.disconnect();
      g.disconnect();
    };
  }
  function playBand() {
    const { ctx } = graph;
    const beat = 60 / BAND.bpm;
    if (band.next < ctx.currentTime - 0.5) band.next = ctx.currentTime + 0.05;
    while (band.next < ctx.currentTime + 0.35) {
      const bar = WALTZ[band.bar % WALTZ.length];
      const t = band.next;
      const root = bar.h[0] - (bar.h[0] > 6 ? 36 : 24);
      note('triangle', hz(band.bar % 2 ? root + 7 - (bar.h[0] > 6 ? 0 : 12) : root), t, beat * 0.7, 0.5, 420, band.out); // tuba
      for (const b of [1, 2]) for (const n of bar.h) note('sawtooth', hz(n - 12), t + b * beat, beat * 0.32, 0.07, 1100, band.out); // horns, off the beat
      for (const [b, n, len] of bar.m) {
        note('sawtooth', hz(n), t + b * beat, len * beat * 0.88, 0.17, 2300, band.out); // cornet
        if (Math.floor(band.bar / 16) % 2) note('sawtooth', hz(n - 5) * 1.003, t + b * beat, len * beat * 0.85, 0.08, 1700, band.out);
      }
      band.next += beat * 3;
      band.bar += 1;
    }
  }
  function ensureFestival() {
    if (!synth()) return false;
    if (!band) {
      const pan = panner(band0, graph.world, 11);
      band = { pan, out: gain(0, pan), next: 0, bar: 0 };
    }
    if (!bed) {
      const out = gain(0, graph.world);
      const nodes = [out];
      for (const [f, q, l, r] of [[420, 1.6, 0.5, 0.5], [900, 2.2, 0.3, 0.7], [1900, 2.6, 0.12, 0.9]]) {
        const g = gain(l, out);
        const flt = filter('bandpass', f, q, g);
        const wob = gain(l * 0.5, g.gain);
        nodes.push(noise(flt, r), flt, g, osc('sine', 0.23 + l, wob), wob);
      }
      bed = { out, nodes };
    }
    return true;
  }
  const band0 = { x: 0, y: 2, z: 0 };

  function tick(dt) {
    sizzleWait = Math.max(0, sizzleWait - dt);
    for (const v of shots) {
      v.left -= dt;
      if (v.left > 0) continue;
      release(v);
      shots.delete(v);
    }
    if (charge && (charge.left -= dt) <= 0) endCharge();
    if (festival > 0 || band) {
      if (ensureFestival()) {
        to(band.out.gain, festival * BAND.gain, 0.25);
        to(bed.out.gain, festival * 0.16, 0.3);
        if (festival > 0 && dt > 0) playBand();
      }
    }
    if (coreLevel > 0 && synth()) {
      if (!hum) {
        const pan = panner({ x: 0, y: 0, z: 0 }, graph.world, 7);
        const out = gain(0, pan);
        const f = filter('lowpass', 420, 3, out);
        hum = { pan, out, f, a: osc('sawtooth', 55, f), b: osc('sawtooth', 82.6, f) };
      }
    }
    if (hum) to(hum.out.gain, coreLevel * 0.34, 0.1);
  }

  function drop() {
    for (const v of shots) release(v);
    shots.clear();
    endCharge();
    if (band) release({ nodes: [band.out, band.pan] });
    if (bed) release(bed);
    if (hum) release({ nodes: [hum.a, hum.b, hum.f, hum.out, hum.pan] });
    band = bed = hum = null;
  }

  return {
    footfall, lift, cannonCharge, endCharge, cannonFire, splat, groan, jointBreak, collapse, impact, sizzle, crowd, firework, tick,
    /** The band and the crowd of 2411, 0 to 1, and where the band plays. */
    setFestival(level, pos = null) {
      festival = clamp01(level);
      if (pos) {
        Object.assign(band0, pos);
        if (band) place(band.pan, pos);
      }
    },
    /** The core: how loud, how high, where. */
    setCore(level, pitch = 0, pos = null) {
      coreLevel = clamp01(level);
      if (!hum) return;
      to(hum.a.frequency, 55 + 60 * pitch);
      to(hum.b.frequency, 82.6 + 92 * pitch);
      to(hum.f.frequency, 420 + 1500 * pitch);
      if (pos) place(hum.pan, pos);
    },
    /** Pause, death, a load: nothing hangs on. */
    quiet() {
      festival = coreLevel = 0;
      endCharge();
    },
    dispose() {
      if (graph) drop();
      disposed = true;
    },
  };
}
