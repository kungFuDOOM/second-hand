/**
 * The sound of level 8, all of it synthesized: the tether (a crossing with the tones the wrong way round, a whine through
 * the last second, the snap home), the Provost-11's ringing tail and slide, Garrick's breath and his heavier step, the hum
 * of a room, and the tape his father's voice is on. Nothing is built before the audio context exists (audio.getSynth()).
 */
const MAX_VOICES = 24;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v || 0);

export function createGarrickAudio({ audio }) {
  let graph = null;
  let whine = null;
  let tape = null;
  const voices = new Set();
  let disposed = false;

  function synth() {
    if (disposed) return null;
    const next = audio?.getSynth?.() ?? null;
    if (!next) return null;
    if (graph && graph.ctx !== next.ctx) drop();
    graph = next;
    return graph;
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
  function drop() {
    for (const v of voices) release(v);
    voices.clear();
    for (const held of [whine, tape]) if (held) release(held);
    whine = tape = null;
  }
  /** An envelope: silence, `peak` after `attack`, silence again after `seconds`. */
  function shot(peak, seconds, { attack = 0.004, pos = null, delay = 0 } = {}) {
    if (!synth() || voices.size >= MAX_VOICES) return null;
    const { ctx } = graph;
    const t = ctx.currentTime + delay;
    const nodes = [];
    let end = pos ? graph.world : graph.sfx;
    if (pos) {
      const p = ctx.createPanner();
      p.distanceModel = 'inverse';
      p.refDistance = 6;
      if (p.positionX) {
        p.positionX.value = pos.x;
        p.positionY.value = pos.y ?? 1;
        p.positionZ.value = pos.z;
      } else p.setPosition?.(pos.x, pos.y ?? 1, pos.z);
      p.connect(end);
      nodes.push((end = p));
    }
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(peak, t + attack);
    out.gain.exponentialRampToValueAtTime(0.0006, t + seconds);
    out.connect(end);
    nodes.push(out);
    const v = { nodes, left: delay + seconds + 0.15 };
    voices.add(v);
    return { t, out, v, seconds };
  }
  function tone(s, type, from, to, level = 1, seconds = s.seconds) {
    const { ctx } = graph;
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(s.out);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, s.t);
    o.frequency.exponentialRampToValueAtTime(Math.max(12, to), s.t + seconds);
    o.connect(g);
    o.start(s.t);
    o.stop(s.t + seconds + 0.05);
    s.v.nodes.push(o, g);
  }
  function hiss(s, type, freq, q, level = 1, to = freq, seconds = s.seconds) {
    const { ctx, noise } = graph;
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(s.out);
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, s.t);
    f.frequency.exponentialRampToValueAtTime(to, s.t + seconds);
    f.connect(g);
    const n = ctx.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    n.connect(f);
    n.start(s.t, Math.random());
    n.stop(s.t + seconds + 0.05);
    s.v.nodes.push(n, f, g);
  }

  return {
    /** Out: the glide falls where Holt's rises. Home: it rises, and something takes hold of the arm. */
    cross(home = false) {
      const s = shot(0.34, home ? 0.5 : 0.62);
      if (!s) return;
      const [a, b] = home ? [190, 760] : [820, 170];
      tone(s, 'sine', a, b, 0.7);
      tone(s, 'triangle', a * 1.5, b * 1.5, 0.25);
      hiss(s, 'bandpass', home ? 500 : 2600, 1.4, 0.3, home ? 2600 : 420);
      if (!home) return;
      const thump = shot(0.6, 0.2);
      if (thump) tone(thump, 'sine', 84, 34, 1);
    },
    /** 0 off, else how near the pull is, 0 to 1. */
    setWhine(k) {
      if (!(k > 0)) {
        if (whine) {
          release(whine);
          whine = null;
        }
        return;
      }
      if (!synth()) return;
      const { ctx } = graph;
      if (!whine) {
        const g = ctx.createGain();
        g.gain.value = 0.0001;
        g.connect(graph.sfx);
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.Q.value = 7;
        o.connect(f);
        f.connect(g);
        o.start();
        whine = { nodes: [o, f, g], o, f, g };
      }
      const t = ctx.currentTime;
      const hz = 620 + 900 * clamp01(k);
      whine.o.frequency.setTargetAtTime(hz, t, 0.03);
      whine.f.frequency.setTargetAtTime(hz * 1.5, t, 0.03);
      whine.g.gain.setTargetAtTime(0.03 + 0.1 * clamp01(k), t, 0.04);
    },
    /** What the sidearm leaves in a concrete room after the shot itself. */
    provostTail(indoor = true) {
      const s = shot(indoor ? 0.3 : 0.16, indoor ? 1.5 : 0.8, { attack: 0.012 });
      if (!s) return;
      hiss(s, 'bandpass', 900, 0.8, 0.5, 240);
      tone(s, 'sine', 1180, 1150, 0.09);
      tone(s, 'sine', 1772, 1730, 0.05);
      const body = shot(0.5, 0.16, { attack: 0.002 });
      if (body) tone(body, 'sine', 120, 42, 1);
    },
    /** Steel on steel: the slide locked back, or let go. */
    slide(home = false) {
      const s = shot(0.24, 0.12, { attack: 0.001 });
      if (!s) return;
      hiss(s, 'bandpass', home ? 2400 : 3400, 3, 1, 900);
      tone(s, 'square', home ? 300 : 430, 160, 0.16, 0.06);
    },
    step(hard = 0.5) {
      const s = shot(0.12 + 0.16 * clamp01(hard), 0.13, { attack: 0.003 });
      if (!s) return;
      tone(s, 'sine', 92, 46, 1);
      hiss(s, 'lowpass', 420, 0.8, 0.4, 160);
    },
    /** One breath, in or out. `k` how hard he has been running. */
    breath(out, k = 0.5) {
      const s = shot(0.05 + 0.09 * clamp01(k), out ? 0.62 : 0.46, { attack: out ? 0.09 : 0.2 });
      if (s) hiss(s, 'bandpass', out ? 880 : 1500, 1.1, 1, out ? 420 : 2100);
    },
    rigTaken(pos) {
      const s = shot(0.3, 0.34, { pos });
      if (!s) return;
      hiss(s, 'bandpass', 1900, 4, 0.6, 700, 0.1);
      tone(s, 'triangle', 520, 250, 0.5);
    },
    /** The log: tape noise from a small speaker, until it is cut. */
    setTape(on, pos = null) {
      if (!on) {
        if (!tape) return;
        release(tape);
        tape = null;
        const s = shot(0.3, 0.07, { attack: 0.001, pos });
        if (s) hiss(s, 'highpass', 2200, 0.7, 1);
        return;
      }
      if (tape || !synth()) return;
      const { ctx, noise } = graph;
      const g = ctx.createGain();
      g.gain.value = 0.035;
      g.connect(graph.sfx);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1700;
      f.Q.value = 0.7;
      f.connect(g);
      const n = ctx.createBufferSource();
      n.buffer = noise;
      n.loop = true;
      n.connect(f);
      n.start();
      tape = { nodes: [n, f, g] };
    },
    loadPistol() {
      for (const [d, home] of [[0, false], [0.55, true]]) {
        const s = shot(0.3, 0.14, { attack: 0.001, delay: d });
        if (s) hiss(s, 'bandpass', home ? 2200 : 1500, 3, 1, 700);
      }
    },
    tick(dt) {
      for (const v of voices) {
        v.left -= dt;
        if (v.left > 0) continue;
        release(v);
        voices.delete(v);
      }
    },
    quiet: drop,
    dispose() {
      drop();
      disposed = true;
    },
  };
}
