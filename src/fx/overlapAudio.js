/**
 * The sound of level 9, all of it synthesized: a wall of 2411 grinding its way into the underway and letting go of it
 * again, shutters, the wheel of a gate, the second report of the Tandem-2 eighteen milliseconds after the first, and two
 * beds, water and a far pump in 2650, wind in a narrow lane in 2411.
 *
 * Nothing is built before the audio context exists (audio.getSynth()); until then every call is a no op.
 */
import { TANDEM } from '../combat/weapons/tandem.js';

const MAX_ONE_SHOTS = 24;

export function createOverlapAudio({ audio, settings = null }) {
  let graph = null;
  let beds = null;
  const shots = new Set();
  let disposed = false;
  let era = 1;
  let level = 0;
  let drip = 1;

  function synth() {
    if (disposed) return null;
    const g = audio?.getSynth?.() ?? null;
    if (!g?.ctx) return null;
    if (graph && graph.ctx !== g.ctx) drop();
    graph = g;
    return graph;
  }
  function drop() {
    for (const s of shots) s.stop();
    shots.clear();
    if (beds) for (const n of beds.sources) n.stop();
    beds = null;
  }
  const out = () => graph.world ?? graph.out ?? graph.ctx.destination;
  function envelope(at, seconds, gain, attack, dest) {
    const e = graph.ctx.createGain();
    e.gain.setValueAtTime(0.0001, at);
    e.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + attack);
    e.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    e.connect(dest);
    return e;
  }
  function filter(type, f0, f1, q, at, seconds, dest) {
    const f = graph.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + seconds);
    f.connect(dest);
    return f;
  }
  function place(pos) {
    if (!pos) return out();
    const p = graph.ctx.createPanner();
    p.panningModel = settings?.quality === 'Low' ? 'equalpower' : 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 7;
    p.maxDistance = 120;
    if (p.positionX) {
      p.positionX.value = pos.x;
      p.positionY.value = pos.y ?? 1.5;
      p.positionZ.value = pos.z;
    } else p.setPosition?.(pos.x, pos.y ?? 1.5, pos.z);
    p.connect(out());
    return p;
  }
  function run(source, at, seconds, nodes) {
    if (shots.size >= MAX_ONE_SHOTS) {
      source.disconnect();
      for (const n of nodes) n.disconnect?.();
      return;
    }
    const entry = { stop() { try { source.stop(); } catch { /* not started yet */ } } };
    shots.add(entry);
    source.onended = () => {
      shots.delete(entry);
      source.disconnect();
      for (const n of nodes) if (n !== out()) n.disconnect?.();
    };
    source.start(at, source.buffer ? Math.random() * (source.buffer.duration || 0) : undefined);
    source.stop(at + seconds + 0.02);
  }
  function hiss(at, seconds, gain, { type = 'bandpass', f0, f1 = f0, q = 1, attack = 0.005, dest, rate = 1 }) {
    const e = envelope(at, seconds, gain, attack, dest);
    const f = filter(type, f0, f1, q, at, seconds, e);
    const n = graph.ctx.createBufferSource();
    n.buffer = graph.noise;
    n.loop = true;
    n.playbackRate.value = rate;
    n.connect(f);
    run(n, at, seconds, [f, e]);
  }
  function tone(at, seconds, gain, { type = 'sine', f0, f1 = f0, attack = 0.005, dest }) {
    const e = envelope(at, seconds, gain, attack, dest);
    const o = graph.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + seconds);
    o.connect(e);
    run(o, at, seconds, [e]);
  }

  function buildBeds() {
    if (beds || !graph?.noise) return;
    const { ctx } = graph;
    const loop = (type, freq, q, rate) => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(out());
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      f.connect(gain);
      const n = ctx.createBufferSource();
      n.buffer = graph.noise;
      n.loop = true;
      n.playbackRate.value = rate;
      n.connect(f);
      n.start(0, Math.random() * (graph.noise.duration || 0));
      return [gain, n, f];
    };
    const [water, a] = loop('lowpass', 210, 0.6, 0.5);
    const [wind, b, windTone] = loop('bandpass', 420, 1.6, 0.7);
    const pump = ctx.createGain();
    pump.gain.value = 0;
    pump.connect(out());
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 49;
    o.connect(pump);
    o.start();
    beds = { water, wind, windTone, pump, sources: [a, b, o] };
  }

  return {
    /** 1.5 s ahead: stone on stone, rising. */
    grind(pos, seconds = 1.5) {
      if (!synth()) return;
      const at = graph.ctx.currentTime;
      const dest = place(pos);
      hiss(at, seconds + 0.3, 1.5, { f0: 90, f1: 520, q: 2.2, attack: seconds * 0.8, dest, rate: 0.6 });
      hiss(at, seconds + 0.2, 0.6, { f0: 700, f1: 2400, q: 5, attack: seconds * 0.9, dest });
      tone(at, seconds + 0.2, 0.5, { type: 'sawtooth', f0: 34, f1: 92, attack: seconds * 0.85, dest });
    },
    /** It is there. */
    slam(pos) {
      if (!synth()) return;
      const at = graph.ctx.currentTime;
      const dest = place(pos);
      tone(at, 0.55, 2.2, { f0: 92, f1: 30, dest });
      hiss(at, 0.8, 1.6, { type: 'lowpass', f0: 1900, f1: 120, q: 0.7, dest });
      for (let i = 0; i < 5; i++) hiss(at + 0.12 + i * 0.09 + Math.random() * 0.05, 0.12, 0.5, { f0: 900 + Math.random() * 1600, q: 3, dest });
    },
    /** And gone: the air falls back into the hole. */
    gone(pos) {
      if (!synth()) return;
      const at = graph.ctx.currentTime;
      const dest = place(pos);
      hiss(at, 0.5, 1.0, { f0: 1700, f1: 160, q: 1.2, attack: 0.16, dest });
      tone(at + 0.08, 0.4, 0.7, { f0: 60, f1: 34, dest });
    },
    shutter(pos) {
      if (!synth()) return;
      const at = graph.ctx.currentTime;
      const dest = place(pos);
      hiss(at, 1.5, 0.7, { f0: 260, f1: 420, q: 3, attack: 0.1, dest });
      for (let i = 0; i < 9; i++) hiss(at + i * 0.15, 0.05, 0.7, { f0: 1500 - (i % 2) * 400, q: 6, dest });
      tone(at + 1.4, 0.25, 1.2, { f0: 120, f1: 50, dest });
    },
    wheel(pos) {
      if (!synth()) return;
      const at = graph.ctx.currentTime;
      const dest = place(pos);
      for (let i = 0; i < 7; i++) hiss(at + i * 0.085, 0.04, 0.9, { f0: 2100 - i * 90, q: 8, dest });
      tone(at, 0.7, 0.35, { type: 'sawtooth', f0: 150, f1: 210, attack: 0.1, dest });
    },
    wheelBack(pos) {
      if (!synth()) return;
      const at = graph.ctx.currentTime;
      const dest = place(pos);
      for (let i = 0; i < 12; i++) hiss(at + i * 0.032, 0.03, 0.7, { f0: 1500 + i * 70, q: 8, dest });
      tone(at + 0.4, 0.18, 1.0, { f0: 140, f1: 70, dest });
    },
    /** The second barrel, in the era it found: brighter in the open street, rounder under concrete. */
    secondReport(inEra) {
      if (!synth()) return;
      const at = graph.ctx.currentTime + TANDEM.gap;
      const open = inEra === 0;
      hiss(at, 0.2, 1.3, { type: 'lowpass', f0: open ? 4200 : 2600, f1: 170, q: 0.7, dest: out() });
      tone(at, 0.22, 1.5, { f0: open ? 190 : 150, f1: 46, attack: 0.002, dest: out() });
      hiss(at, 0.03, 0.8, { type: 'highpass', f0: 3600, q: 0.6, attack: 0.001, dest: out() });
    },
    /** A hand at a cuff that does not open. */
    cuff() {
      if (!synth()) return;
      const at = graph.ctx.currentTime;
      hiss(at, 0.22, 0.2, { f0: 2600, f1: 1400, q: 1.4, attack: 0.08, dest: out() });
      for (const t of [0.24, 0.31]) hiss(at + t, 0.03, 0.34, { f0: 4200, q: 9, attack: 0.001, dest: out() });
    },
    setEra(next) {
      era = next;
    },
    /** 1 while the level is being played, 0 when it is not. */
    setLevel(k) {
      level = k;
    },
    tick(dt) {
      if (!synth()) return;
      buildBeds();
      if (!beds) return;
      const t = graph.ctx.currentTime;
      const ease = (param, v) => param.setTargetAtTime(v, t, 0.25);
      ease(beds.water.gain, era === 1 ? 0.16 * level : 0.03 * level);
      ease(beds.pump.gain, era === 1 ? 0.02 * level : 0);
      ease(beds.wind.gain, era === 0 ? 0.085 * level : 0);
      beds.windTone.frequency.setTargetAtTime(420 + 190 * Math.sin(t * 0.37) + 90 * Math.sin(t * 1.1), t, 0.3);
      if (!(dt > 0) || level < 0.5 || era !== 1) return;
      drip -= dt;
      if (drip > 0) return;
      drip = 0.9 + Math.random() * 2.6;
      tone(t, 0.1, 0.12, { f0: 900 + Math.random() * 700, f1: 1900, attack: 0.002, dest: out() });
    },
    quiet() {
      level = 0;
    },
    dispose() {
      disposed = true;
      drop();
    },
  };
}
