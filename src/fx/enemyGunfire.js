/**
 * Enemy gunfire. Every weapon class has its own recipe, rendered once into a few small mono buffers the first time
 * the class is heard: a crack (broadband snap), a thump (pitch dropped sub), a blast (noise body closing down) and the
 * action cycling behind it. A shot then costs one or two buffer sources, a lowpass and a panner, and nothing is
 * synthesized per round. Distance darkens the shot, and trades the dry hit for a longer tail.
 *
 * No imports, on purpose: the verifier and the preview renderer load this file as it is into an offline context.
 */

const RATE = 32000; // 16 kHz of bandwidth is plenty here, and a third less memory than 48 kHz
const VARIANTS = 4;
const SHOT_SECONDS = 0.34;
const TAIL_SECONDS = { indoor: 0.95, open: 1.25 };
export const MAX_ENEMY_VOICES = 9;
const STEAL_FADE = 0.006;

/**
 * crack: level, highpass Hz, decay s. snap: the mid band behind it. thump: level, Hz from and to, decay s.
 * blast: level, lowpass Hz from and to, decay s. action: level, delay s, pitch. drive: soft clipping.
 * level: loudness in the mix. tail: how much of the room it wakes. carry: how well it holds its top end over distance.
 */
export const ENEMY_GUN_PROFILES = Object.freeze({
  sidearm: { crack: [0.62, 2600, 0.0035], snap: [0.6, 1500, 0.011], thump: [0.62, 210, 78, 0.03], blast: [0.55, 3600, 520, 0.026], action: [0.16, 0.034, 1.25], drive: 1.5, level: 0.74, tail: 0.7, carry: 0.8 },
  // The salvage crews' worn carbine: looser, woodier, with a rattle in the action.
  salvage: { crack: [0.55, 2100, 0.004], snap: [0.72, 1050, 0.016], thump: [0.8, 170, 58, 0.042], blast: [0.8, 2900, 360, 0.04], action: [0.24, 0.041, 0.82], drive: 1.8, level: 0.86, tail: 0.9, carry: 0.9 },
  carbine: { crack: [0.78, 2900, 0.0038], snap: [0.66, 1700, 0.013], thump: [0.86, 182, 54, 0.04], blast: [0.7, 4200, 420, 0.034], action: [0.17, 0.032, 1.06], drive: 1.7, level: 0.88, tail: 1.0, carry: 1.0 },
  heavy: { crack: [0.6, 1700, 0.006], snap: [0.8, 820, 0.022], thump: [1.15, 142, 40, 0.07], blast: [1.05, 2400, 210, 0.062], action: [0.26, 0.058, 0.66], drive: 2.2, level: 1.0, tail: 1.2, carry: 0.95 },
  marksman: { crack: [1.1, 3200, 0.0055], snap: [0.72, 2100, 0.018], thump: [1.0, 168, 42, 0.062], blast: [0.85, 5200, 260, 0.055], action: [0.14, 0.115, 0.74], drive: 2.0, level: 1.12, tail: 1.6, carry: 1.7 },
  turret: { crack: [0.55, 2300, 0.003], snap: [0.62, 1250, 0.01], thump: [0.95, 156, 62, 0.034], blast: [0.66, 3100, 480, 0.026], action: [0.3, 0.022, 0.9], drive: 2.0, level: 0.8, tail: 0.75, carry: 1.1 },
});

/** The profile that goes with what a soldier carries (an entry of a level's ENEMY_SPECS). */
export function enemyGunFor(spec) {
  if (spec?.role === 'marksman') return 'marksman';
  if (spec?.armored) return 'heavy';
  if (spec?.variant === 'voss') return 'sidearm';
  return spec?.variant === 'asf' || spec?.variant === 'watch' ? 'carbine' : 'salvage';
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** What distance does to a shot: lowpass cutoff, dry level on top of the panner's falloff, tail level and delay. */
export function gunfireAtDistance(distance, profile = ENEMY_GUN_PROFILES.carbine) {
  const d = Math.max(0, Number(distance) || 0);
  const far = clamp(d / 45, 0, 1);
  return {
    cutoff: clamp(15000 * Math.exp(-d / (21 * profile.carry)), 850, 15000),
    dry: 1 - 0.35 * far,
    tail: (0.16 + 0.62 * far) * profile.tail,
    delay: Math.min(0.05, d / 900), // a hint of travel time, short enough to stay with the muzzle flash
  };
}

/** Inverse distance, the same law the panner uses. */
export const PANNER = Object.freeze({ refDistance: 5, rolloffFactor: 1, maxDistance: 90 });
export const distanceGain = (d) => PANNER.refDistance / (PANNER.refDistance + PANNER.rolloffFactor * (clamp(d, PANNER.refDistance, PANNER.maxDistance) - PANNER.refDistance));

/** Small fast generator: the buffers come out the same on every device. */
function noiseFrom(seed) {
  let s = (seed * 7919 + 104729) % 2147483647;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
}
/** One pole coefficient for a cutoff. */
const pole = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / RATE);

/** One dry round. `variant` nudges every layer, so a burst is never the same sample twice in a row. */
export function renderShot(name, variant = 0) {
  const p = ENEMY_GUN_PROFILES[name] ?? ENEMY_GUN_PROFILES.carbine;
  const rnd = noiseFrom(name.length * 131 + name.charCodeAt(0) * 17 + variant * 977 + 1);
  const near = (v, by) => v * (1 + rnd() * by);
  const out = new Float32Array(Math.round(RATE * SHOT_SECONDS));
  const [crackLevel, crackHz, crackTau] = [near(p.crack[0], 0.12), near(p.crack[1], 0.1), near(p.crack[2], 0.15)];
  const [snapLevel, snapHz, snapTau] = [near(p.snap[0], 0.12), near(p.snap[1], 0.1), near(p.snap[2], 0.12)];
  const [thumpLevel, thumpFrom, thumpTo, thumpTau] = [near(p.thump[0], 0.08), near(p.thump[1], 0.06), near(p.thump[2], 0.06), p.thump[3]];
  const [blastLevel, blastFrom, blastTo, blastTau] = [near(p.blast[0], 0.1), near(p.blast[1], 0.12), p.blast[2], near(p.blast[3], 0.1)];
  const [actionLevel, actionAt, actionPitch] = [near(p.action[0], 0.2), near(p.action[1], 0.1), near(p.action[2], 0.04)];
  // The bolt: back, then home. Each is a few inharmonic partials gone in milliseconds, with grit on top.
  const clacks = [[actionAt, 1], [actionAt * 1.9 + 0.012, 0.75]];
  const partials = [[1480, 1], [2390, 0.7], [3710, 0.45]].map(([hz, level]) => [2 * Math.PI * hz * actionPitch * (1 + rnd() * 0.03), level]);
  const crackPole = pole(crackHz);
  const snapPole = pole(snapHz * 1.5);
  const snapFloor = pole(snapHz * 0.6);
  let hp = 0, lpA = 0, lpB = 0, lp1 = 0, lp2 = 0, phase = 0, peak = 0, dc = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const n = rnd();
    const rise = Math.min(1, t / 0.0004);
    hp += crackPole * (n - hp);
    const crack = (n - hp) * Math.exp(-t / crackTau) * crackLevel;
    lpA += snapPole * (n - lpA);
    lpB += snapFloor * (lpA - lpB);
    const snap = (lpA - lpB) * 1.9 * Math.exp(-t / snapTau) * snapLevel;
    phase += (2 * Math.PI * (thumpTo + (thumpFrom - thumpTo) * Math.exp(-t / 0.016))) / RATE;
    const thump = Math.sin(phase) * Math.min(1, t / 0.0012) * Math.exp(-t / thumpTau) * thumpLevel;
    const k = pole(blastTo + (blastFrom - blastTo) * Math.exp(-t / (blastTau * 0.7)));
    lp1 += k * (n - lp1);
    lp2 += k * (lp1 - lp2);
    const blast = lp2 * 2.1 * Math.exp(-t / blastTau) * blastLevel;
    let action = 0;
    for (const [at, level] of clacks) {
      const a = t - at;
      if (a < 0 || a > 0.05) continue;
      let ring = (n - hp) * 0.5 * Math.exp(-a / 0.0022);
      for (const [w, l] of partials) ring += Math.sin(w * a) * l * 0.5 * Math.exp(-a / 0.0045);
      action += ring * level * Math.min(1, a / 0.0004);
    }
    let v = Math.tanh((crack + snap + thump + blast) * rise * p.drive) + action * actionLevel;
    dc += 0.004 * (v - dc); // about 20 Hz
    v -= dc;
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  const fade = Math.round(RATE * 0.03);
  for (let i = 0; i < out.length; i++) out[i] *= (0.92 / peak) * Math.min(1, (out.length - i) / fade);
  return out;
}

/** What the place gives back: slaps off near walls in the sealed concrete of 2650, sparse late ones in the open streets of 2411. */
export function renderTail(kind) {
  const indoor = kind === 'indoor';
  const rnd = noiseFrom(indoor ? 11 : 23);
  const out = new Float32Array(Math.round(RATE * TAIL_SECONDS[kind]));
  const slaps = indoor ? [[0.019, 0.9], [0.034, 0.7], [0.053, 0.6], [0.081, 0.45]] : [[0.072, 0.6], [0.155, 0.5], [0.27, 0.34], [0.41, 0.2]];
  const tau = indoor ? 0.19 : 0.27;
  let lp1 = 0, lp2 = 0, floor = 0, peak = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const k = pole((indoor ? 2300 : 1500) * Math.exp(-t / 0.42) + 260);
    lp1 += k * (rnd() - lp1);
    lp2 += k * (lp1 - lp2);
    floor += pole(110) * (lp2 - floor);
    let env = Math.min(1, t / (indoor ? 0.014 : 0.045)) * Math.exp(-t / tau) * (indoor ? 0.7 : 0.5);
    for (const [at, level] of slaps) if (t >= at) env += level * Math.min(1, (t - at) / 0.003) * Math.exp(-(t - at) / (indoor ? 0.024 : 0.05));
    out[i] = (lp2 - floor) * env * Math.min(1, (out.length - i) / (RATE * 0.12));
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i++) out[i] *= 0.8 / peak;
  return out;
}

/**
 * The player side: one small bus with its own compressor, and at most MAX_ENEMY_VOICES rounds on it.
 * `isLow()` picks the cheaper panning. Call `dispose` with the context.
 */
export function createEnemyGunfire({ ctx, destination, isLow = () => false, random = Math.random }) {
  const bus = ctx.createGain();
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -16;
  glue.knee.value = 10;
  glue.ratio.value = 5;
  glue.attack.value = 0.003; // lets the crack through, holds what piles up behind it
  glue.release.value = 0.11;
  const trim = ctx.createGain();
  trim.gain.value = 0.85; // the compressor adds makeup gain; without this a crowd at arm's length reaches full scale
  bus.connect(glue);
  glue.connect(trim);
  trim.connect(destination);

  const shots = new Map(); // profile name -> AudioBuffer[]
  const tails = new Map();
  const voices = [];
  const listener = { x: 0, y: 0, z: 0, fx: 0, fz: -1 };
  let turn = 0;
  let rate = 1;
  let played = 0;
  let stolen = 0;
  let maxVoices = 0;

  function toBuffer(data) {
    const buffer = ctx.createBuffer(1, data.length, RATE);
    buffer.getChannelData(0).set(data);
    return buffer;
  }
  /** Renders a class ahead of its first round (a couple of ms); the telegraph calls it. */
  function prepare(name, indoor = true) {
    const key = ENEMY_GUN_PROFILES[name] ? name : 'carbine';
    if (!shots.has(key)) shots.set(key, Array.from({ length: VARIANTS }, (_, i) => toBuffer(renderShot(key, i))));
    const room = indoor ? 'indoor' : 'open';
    if (!tails.has(room)) tails.set(room, toBuffer(renderTail(room)));
    return key;
  }

  function createPlace(pos) {
    if (ctx.createPanner) {
      const p = ctx.createPanner();
      p.panningModel = isLow() ? 'equalpower' : 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = PANNER.refDistance;
      p.rolloffFactor = PANNER.rolloffFactor;
      p.maxDistance = PANNER.maxDistance;
      if (p.positionX) {
        p.positionX.value = pos.x;
        p.positionY.value = pos.y;
        p.positionZ.value = pos.z;
      } else p.setPosition(pos.x, pos.y, pos.z);
      return p;
    }
    // No panner at all: left and right from the listener's heading, and the falloff by hand.
    const dx = pos.x - listener.x;
    const dz = pos.z - listener.z;
    const d = Math.hypot(dx, dz);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (p.pan) p.pan.value = d > 0.1 ? clamp((-dx * listener.fz + dz * listener.fx) / d, -1, 1) * 0.85 : 0;
    p.byHand = distanceGain(d);
    return p;
  }

  function release(voice) {
    if (voice.done) return;
    voice.done = true;
    const i = voices.indexOf(voice);
    if (i >= 0) voices.splice(i, 1);
    for (const node of voice.nodes) node.disconnect();
  }
  /** Makes room by fading out the faintest voice, the oldest of them when they are alike. */
  function steal(now) {
    let pick = voices[0];
    for (const v of voices) if (v.weight < pick.weight * 0.8) pick = v;
    voices.splice(voices.indexOf(pick), 1);
    stolen += 1;
    pick.out.gain.cancelScheduledValues(now);
    pick.out.gain.setValueAtTime(pick.out.gain.value, now);
    pick.out.gain.linearRampToValueAtTime(0, now + STEAL_FADE);
    for (const s of pick.sources) s.stop(now + STEAL_FADE + 0.002);
  }

  function play(pos, { profile = 'carbine', indoor = true, at = ctx.currentTime } = {}) {
    const where = { x: Number(pos?.x) || 0, y: Number(pos?.y) || 0, z: Number(pos?.z) || 0 };
    const name = prepare(profile, indoor);
    const p = ENEMY_GUN_PROFILES[name];
    const d = Math.hypot(where.x - listener.x, where.y - listener.y, where.z - listener.z);
    const far = gunfireAtDistance(d, p);
    while (voices.length >= MAX_ENEMY_VOICES) steal(at);

    const t = at + far.delay;
    const pitch = 1 + (random() - 0.5) * 0.11;
    // A crowd firing at once is held down here, before the compressor has to.
    const level = (p.level * (0.86 + random() * 0.28)) / Math.sqrt(1 + voices.length * 0.28);
    const place = createPlace(where);
    const fall = place.byHand ?? 1;
    const out = ctx.createGain();
    out.gain.value = level * fall;
    out.connect(place);
    place.connect(bus);

    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 0.5;
    tone.frequency.value = far.cutoff * (0.9 + random() * 0.2);
    const dry = ctx.createGain();
    dry.gain.value = far.dry;
    tone.connect(dry);
    dry.connect(out);
    turn = (turn + 1 + (random() < 0.3 ? 1 : 0)) % VARIANTS;
    const shot = ctx.createBufferSource();
    shot.buffer = shots.get(name)[turn];
    shot.playbackRate.value = pitch * rate;
    shot.connect(tone);

    // The tail falls off with the square root of the distance law: far off, it is most of what is left.
    const room = ctx.createGain();
    room.gain.value = (far.tail * (0.85 + random() * 0.3)) / Math.sqrt(distanceGain(d));
    const tail = ctx.createBufferSource();
    tail.buffer = tails.get(indoor ? 'indoor' : 'open');
    const tailPitch = (0.92 + random() * 0.16) * (p.level > 0.95 ? 0.88 : 1);
    tail.playbackRate.value = tailPitch * rate;
    tail.connect(room);
    room.connect(out);

    const voice = { out, sources: [shot, tail], rates: [pitch, tailPitch], nodes: [shot, tail, tone, dry, room, out, place], weight: level * distanceGain(d), done: false };
    tail.onended = () => release(voice); // the longer of the two, also when stolen
    voices.push(voice);
    played += 1;
    maxVoices = Math.max(maxVoices, voices.length);
    shot.start(t);
    tail.start(t);
    return voice;
  }

  return {
    prepare,
    play,
    /** Where the ears are; the panner follows the context's own listener, this is for everything else. */
    setListener(pos, forward) {
      listener.x = pos.x;
      listener.y = pos.y;
      listener.z = pos.z;
      const l = Math.hypot(forward.x, forward.z) || 1;
      listener.fx = forward.x / l;
      listener.fz = forward.z / l;
    },
    /** Time slow: everything in the air bends with it. */
    setRate(next) {
      if (next === rate) return;
      rate = next;
      for (const v of voices) v.sources.forEach((s, i) => s.playbackRate.setValueAtTime(v.rates[i] * rate, ctx.currentTime));
    },
    getState: () => ({ voices: voices.length, maxVoices, played, stolen, profiles: [...shots.keys()] }),
    dispose() {
      for (const v of [...voices]) {
        for (const s of v.sources) {
          s.onended = null;
          s.stop();
        }
        release(v);
      }
      bus.disconnect();
      glue.disconnect();
      trim.disconnect();
      shots.clear();
      tails.clear();
    },
  };
}
