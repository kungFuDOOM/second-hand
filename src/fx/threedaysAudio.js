/**
 * The sound of level 11, all of it synthesized: birds and wind in the park, water and gulls along the quay, an accordion, tram
 * bells, a dog, rising wind on the barrier. Then the last notes of the game: one E that stays under everything once the
 * board has been read, and one that sounds alone at the end. Nothing is built before the audio context exists.
 */
const E2 = 82.41;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v || 0);
/** A slow tune in three, [semitones from A4, beats]. */
export const TUNE = Object.freeze([[0, 2], [3, 1], [7, 2], [5, 1], [3, 2], [2, 1], [0, 3], [-2, 2], [2, 1], [5, 2], [3, 1], [2, 2], [-1, 1], [0, 3]].map(Object.freeze));
/** How much of each bed is heard at x metres into the level, and by the hour. */
export function bedMix(x, hour) {
  const park = clamp01((118 - x) / 40);
  const sea = clamp01((x - 60) / 120);
  return { birds: park * (1 - hour * 0.6), water: 0.25 + 0.75 * sea, wind: 0.2 + 0.5 * clamp01((x - 230) / 120) + 0.4 * hour, town: clamp01((x - 70) / 40) * clamp01((300 - x) / 90) };
}

export function createThreedaysAudio({ audio }) {
  let graph = null;
  let beds = null;
  let drone = null;
  let disposed = false;
  let birdIn = 1;
  let gullIn = 4;
  let tuneIn = 0;
  let note = 0;
  let muted = false;

  function synth() {
    if (disposed) return null;
    const now = audio?.getSynth?.() ?? null;
    if (!now?.ctx) return null;
    if (graph?.ctx !== now.ctx) {
      beds = drone = null;
      graph = now;
    }
    return graph;
  }
  const gain = (v, dest) => {
    const g = graph.ctx.createGain();
    g.gain.value = v;
    g.connect(dest);
    return g;
  };
  const filter = (type, hz, q, dest) => {
    const f = graph.ctx.createBiquadFilter();
    Object.assign(f, { type });
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(dest);
    return f;
  };
  function place(pos, dest, ref = 6) {
    if (!pos) return dest;
    const p = graph.ctx.createPanner();
    Object.assign(p, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: ref, maxDistance: 200, rolloffFactor: 1.2 });
    p.positionX.value = pos.x;
    p.positionY.value = pos.y ?? 1.4;
    p.positionZ.value = pos.z;
    p.connect(dest);
    return p;
  }
  /** One note that cleans up after itself. `to`: glides there. */
  function tone({ hz, to = hz, seconds, level, type = 'sine', delay = 0, attack = 0.01, pos = null, ref = 6, bus = 'world', vibrato = 0 }) {
    if (!synth() || muted) return;
    const { ctx } = graph;
    const t = ctx.currentTime + delay;
    const out = place(pos, graph[bus], ref);
    const env = gain(0.0001, out);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    let lfo = null;
    if (vibrato) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = 5.2;
      lfo.connect(gain(vibrato, o.frequency));
      lfo.start(t);
      lfo.stop(t + seconds);
    }
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(env);
    o.start(t);
    o.stop(t + seconds + 0.02);
    o.onended = () => {
      env.disconnect();
      if (out !== graph[bus]) out.disconnect();
    };
  }
  function hiss({ hz, q = 1, seconds, level, delay = 0, pos = null, ref = 8, bus = 'world', to = hz, type = 'bandpass' }) {
    if (!synth() || muted) return;
    const { ctx } = graph;
    const t = ctx.currentTime + delay;
    const out = place(pos, graph[bus], ref);
    const env = gain(0.0001, out);
    const f = filter(type, hz, q, env);
    f.frequency.setValueAtTime(hz, t);
    if (to !== hz) f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const n = ctx.createBufferSource();
    n.buffer = graph.noise;
    n.loop = true;
    env.gain.setValueAtTime(level, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    n.connect(f);
    n.start(t, Math.random() * 0.5);
    n.stop(t + seconds + 0.02);
    n.onended = () => {
      env.disconnect();
      if (out !== graph[bus]) out.disconnect();
    };
  }
  function openBeds() {
    const bed = (type, hz, q, rate) => {
      const g = gain(0, graph.world);
      const n = graph.ctx.createBufferSource();
      n.buffer = graph.noise;
      n.loop = true;
      n.playbackRate.value = rate;
      n.connect(filter(type, hz, q, g));
      n.start();
      return { g, n };
    };
    beds = { water: bed('lowpass', 420, 0.4, 0.5), wind: bed('bandpass', 300, 0.7, 0.4), town: bed('bandpass', 560, 0.5, 0.6) };
  }
  function closeBeds(glide = 0.2) {
    if (!beds) return;
    const at = graph.ctx.currentTime;
    for (const { g, n } of Object.values(beds)) {
      g.gain.setTargetAtTime(0, at, glide / 3);
      n.stop(at + glide + 0.1);
      n.onended = () => g.disconnect();
    }
    beds = null;
  }

  return {
    /** `place`: { x (metres into the level), hour, busker: pos, listener: pos }. */
    tick(dt, here) {
      if (!(dt > 0) || muted || !synth()) return;
      if (!beds) openBeds();
      const mix = bedMix(here.x, here.hour);
      const at = graph.ctx.currentTime;
      const gust = 0.75 + 0.25 * Math.sin(at * 0.31) * Math.sin(at * 0.83);
      beds.water.g.gain.setTargetAtTime(0.05 * mix.water * (0.8 + 0.2 * Math.sin(at * 0.6)), at, 0.4);
      beds.wind.g.gain.setTargetAtTime(0.05 * mix.wind * gust, at, 0.4);
      beds.town.g.gain.setTargetAtTime(0.02 * mix.town, at, 0.4);
      const near = (r, h = 4) => ({ x: here.listener.x + (Math.random() - 0.5) * r * 2, y: h + Math.random() * 4, z: here.listener.z + (Math.random() - 0.5) * r * 2 });
      if ((birdIn -= dt) <= 0) {
        birdIn = 0.5 + Math.random() * 2.2;
        if (Math.random() < mix.birds) {
          const pos = near(16);
          const hz = 2500 + Math.random() * 1900;
          for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++) tone({ hz: hz * (1 + 0.12 * (i % 2)), to: hz * (0.84 + 0.3 * Math.random()), seconds: 0.09, level: 0.035, delay: i * 0.13, pos });
        }
      }
      if ((gullIn -= dt) <= 0) {
        gullIn = 2.5 + Math.random() * 6;
        if (here.x > 50) {
          const pos = { ...near(30, 12), z: 30 };
          for (let i = 0; i < 3; i++) tone({ hz: 1250 - i * 70, to: 760, seconds: 0.34, level: 0.03, type: 'triangle', delay: i * 0.36, attack: 0.05, pos, ref: 14 });
        }
      }
      const far = Math.hypot(here.busker.x - here.listener.x, here.busker.z - here.listener.z);
      if (far < 46 && (tuneIn -= dt) <= 0) {
        const [semi, beats] = TUNE[note % TUNE.length];
        tuneIn = beats * 0.42;
        const hz = 440 * 2 ** (semi / 12);
        for (const detune of [1, 1.006]) tone({ hz: hz * detune, seconds: beats * 0.42 + 0.06, level: 0.05, type: 'sawtooth', attack: 0.05, pos: here.busker, ref: 4, vibrato: 2 });
        if (note % 2 === 0) tone({ hz: hz / 2, seconds: 0.5, level: 0.03, type: 'triangle', attack: 0.05, pos: here.busker, ref: 4 });
        note += 1;
      }
    },
    /** The cuff, dead. */
    click() {
      hiss({ hz: 3200, q: 5, seconds: 0.012, level: 0.5, bus: 'sfx' });
      tone({ hz: 1900, to: 900, seconds: 0.02, level: 0.05, type: 'square', attack: 0.001, bus: 'sfx' });
    },
    bell(pos) {
      for (const d of [0, 0.24]) for (const [hz, k] of [[1568, 1], [2637, 0.5], [4186, 0.25]]) tone({ hz, seconds: 0.9, level: 0.09 * k, delay: d, attack: 0.002, pos, ref: 9 });
    },
    bark(pos) {
      for (const d of [0, 0.27]) {
        tone({ hz: 520, to: 210, seconds: 0.13, level: 0.14, type: 'sawtooth', delay: d, pos, ref: 5 });
        hiss({ hz: 900, seconds: 0.1, level: 0.16, delay: d, pos, ref: 5 });
      }
    },
    /** A hollow thump, and the same coming back from the town. */
    shot() {
      tone({ hz: 130, to: 46, seconds: 0.34, level: 0.7, attack: 0.003, bus: 'sfx' });
      hiss({ hz: 700, to: 200, seconds: 0.3, level: 0.5, type: 'lowpass', bus: 'sfx' });
      hiss({ hz: 1800, to: 4200, q: 2, seconds: 1.5, level: 0.09, delay: 0.08, bus: 'sfx' });
      for (const [d, k] of [[0.9, 0.12], [1.45, 0.07], [2.1, 0.04]]) hiss({ hz: 260, seconds: 0.5, level: k, delay: d, type: 'lowpass' });
    },
    burst(calm) {
      if (!calm) hiss({ hz: 900, to: 240, seconds: 0.7, level: 0.22, type: 'lowpass' });
      hiss({ hz: 5200, q: 0.7, seconds: 6, level: 0.022 });
    },
    /** Bells and boat horns from the harbour. */
    answer(n, listener) {
      const far = (dx, dz) => ({ x: listener.x + dx, y: 6, z: listener.z + dz });
      tone({ hz: 116.5, seconds: 2.8, level: 0.26, type: 'sawtooth', attack: 0.25, pos: far(-70, 50), ref: 30 });
      if (n > 1) tone({ hz: 155.6, seconds: 2.2, level: 0.22, type: 'sawtooth', attack: 0.25, delay: 1.9, pos: far(-40, -60), ref: 30 });
      for (let i = 0; i < 2 + n * 2; i++) for (const [m, k] of [[1, 1], [2.4, 0.4], [3.9, 0.2]]) tone({ hz: 392 * m, seconds: 2.4, level: 0.11 * k, delay: 2.6 + i * 1.15, attack: 0.004, pos: far(-110, -20), ref: 40 });
    },
    /** One sustained E under everything, from the moment the date has been read. 0 takes it away. */
    setDrone(k) {
      if (!synth()) return;
      const at = graph.ctx.currentTime;
      if (!drone && k > 0) {
        const g = gain(0, graph.world);
        const voices = [[E2, 0.6], [E2 * 2.003, 0.22], [E2 * 0.5, 0.5]].map(([hz, v]) => {
          const o = graph.ctx.createOscillator();
          o.frequency.value = hz;
          o.connect(gain(v, g));
          o.start();
          return o;
        });
        drone = { g, voices };
      }
      if (!drone) return;
      drone.g.gain.setTargetAtTime(0.1 * k, at, 2.5);
      if (k > 0) return;
      const { g, voices } = drone;
      g.gain.setTargetAtTime(0, at, 0.1);
      for (const o of voices) o.stop(at + 0.8);
      voices[0].onended = () => g.disconnect();
      drone = null;
    },
    /** The last note. It does not resolve. */
    lastNote() {
      for (const [hz, level] of [[E2, 0.42], [E2 * 2, 0.14], [E2 * 3, 0.05], [E2 * 4.01, 0.02]]) tone({ hz, seconds: 14, level, attack: 0.05, bus: 'sfx' });
    },
    quiet() {
      if (graph) {
        closeBeds();
        this.setDrone(0);
      }
    },
    setMuted: (on) => (muted = Boolean(on)),
    dispose() {
      if (graph) this.quiet();
      disposed = true;
    },
  };
}
