/**
 * The sound of level 10, all of it synthesized: two cities grinding through each other, a tram in a wall, the Colonel's
 * tether, a plate that breaks on a chord from E to A, feet on grass, and after the release next to nothing: wind, water.
 * Nothing is built before the audio context exists (audio.getSynth()); until then every call is a no op.
 */
const MAX_ONE_SHOTS = 26;
const E4 = 329.63;
const A3 = 220;

export function createOpendoorAudio({ audio, settings = null }) {
  let graph = null;
  let beds = null;
  const shots = new Set();
  let disposed = false;
  let step = 0;
  const want = { grind: 0, hum: 0, wind: 0, feet: 0 };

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
  function place(pos) {
    if (!pos) return out();
    const p = graph.ctx.createPanner();
    p.panningModel = settings?.quality === 'Low' ? 'equalpower' : 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 8;
    p.maxDistance = 140;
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
      for (const n of nodes) n.disconnect?.();
    };
    source.start(at, source.buffer ? Math.random() * (source.buffer.duration || 0) : undefined);
    source.stop(at + seconds + 0.02);
  }
  function hiss(at, seconds, gain, { type = 'bandpass', f0, f1 = f0, q = 1, attack = 0.005, dest, rate = 1 }) {
    const e = envelope(at, seconds, gain, attack, dest);
    const f = graph.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + seconds);
    f.connect(e);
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
    const noise = (type, freq, q, rate) => {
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
    const [grind, a, grindTone] = noise('bandpass', 120, 1.3, 0.45);
    const [wind, b, windTone] = noise('bandpass', 380, 1.4, 0.7);
    const hum = ctx.createGain();
    hum.gain.value = 0;
    hum.connect(out());
    // E and A, held together for as long as the door is. They drift apart as the dial runs down.
    const notes = [E4 / 2, A3 / 2].map((f) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.connect(hum);
      o.start();
      return o;
    });
    beds = { grind, grindTone, wind, windTone, hum, notes, sources: [a, b, ...notes] };
  }
  const at0 = () => graph.ctx.currentTime;

  return {
    shutter(pos) {
      if (!synth()) return;
      const [at, dest] = [at0(), place(pos)];
      hiss(at, 1.5, 0.7, { f0: 260, f1: 420, q: 3, attack: 0.1, dest });
      for (let i = 0; i < 7; i++) hiss(at + i * 0.18, 0.05, 0.7, { f0: 1500 - (i % 2) * 400, q: 6, dest });
      tone(at + 1.3, 0.25, 1.2, { f0: 120, f1: 50, dest });
    },
    /** One tier going through another. */
    jolt(k = 1, pos = null) {
      if (!synth()) return;
      const [at, dest] = [at0(), place(pos)];
      tone(at, 0.9, 2.2 * k, { f0: 78, f1: 26, dest });
      hiss(at, 1.2, 1.5 * k, { type: 'lowpass', f0: 1500, f1: 90, q: 0.7, dest });
      for (let i = 0; i < 6; i++) hiss(at + 0.1 + i * 0.11 + Math.random() * 0.06, 0.14, 0.5 * k, { f0: 700 + Math.random() * 1600, q: 3, dest });
    },
    tram(pos) {
      if (!synth()) return;
      const [at, dest] = [at0(), place(pos)];
      for (const t of [0, 0.42, 3.1]) for (const f of [1180, 2370]) tone(at + t, 0.9, f > 2000 ? 0.16 : 0.3, { f0: f, f1: f * 0.995, attack: 0.002, dest });
      hiss(at + 0.4, 6, 0.7, { f0: 300, f1: 900, q: 1.4, attack: 2.4, dest });
    },
    /** His tether, before he lands: a whine going up. */
    telegraph(pos) {
      if (!synth()) return;
      const [at, dest] = [at0(), place(pos)];
      tone(at, 0.62, 0.5, { type: 'sawtooth', f0: 420, f1: 1480, attack: 0.5, dest });
      hiss(at, 0.62, 0.5, { f0: 900, f1: 3600, q: 5, attack: 0.5, dest });
    },
    land(pos) {
      if (!synth()) return;
      const [at, dest] = [at0(), place(pos)];
      tone(at, 0.35, 1.4, { f0: 140, f1: 44, dest });
      hiss(at, 0.3, 0.8, { type: 'highpass', f0: 2600, f1: 800, dest });
    },
    overload(pos) {
      if (!synth()) return;
      const [at, dest] = [at0(), place(pos)];
      for (let i = 0; i < 9; i++) hiss(at + i * 0.07 + Math.random() * 0.04, 0.06, 1.0, { type: 'highpass', f0: 3000 + Math.random() * 2000, dest });
      tone(at, 1.1, 0.8, { type: 'sawtooth', f0: 1500, f1: 60, dest });
    },
    /** A plate: a crack, and the chord that goes home from E to A. */
    plate(pos) {
      if (!synth()) return;
      const [at, dest] = [at0(), place(pos)];
      hiss(at, 0.18, 1.6, { type: 'highpass', f0: 1800, f1: 700, dest });
      tone(at, 0.4, 1.6, { f0: 160, f1: 52, dest });
      for (const [f, t] of [[E4, 0.02], [E4 * 2, 0.02], [A3, 0.16], [A3 * 2, 0.16], [A3 * 3, 0.16]]) tone(at + t, t > 0.1 ? 1.1 : 0.3, 0.26, { type: 'triangle', f0: f, attack: 0.008, dest: out() });
    },
    /** The click of a cuff that does nothing any more. Only where the shift modes have none of their own. */
    click() {
      if (!synth()) return;
      hiss(at0(), 0.02, 0.1, { f0: 3200, q: 4, attack: 0.001, dest: out() });
    },
    /** What lies under everything: { grind, hum, wind, feet } from 0 to 1. */
    set(next) {
      Object.assign(want, next);
    },
    tick(dt, { left = 1 } = {}) {
      if (!synth()) return;
      buildBeds();
      if (!beds) return;
      const t = at0();
      beds.grind.gain.setTargetAtTime(0.5 * want.grind, t, 0.2);
      beds.grindTone.frequency.setTargetAtTime(110 + 50 * Math.sin(t * 0.9) + 30 * Math.sin(t * 2.3), t, 0.2);
      beds.hum.gain.setTargetAtTime(0.035 * want.hum, t, want.hum ? 0.4 : 0.02);
      const wide = (1 - left) * 0.03;
      beds.notes[0].frequency.setTargetAtTime((E4 / 2) * (1 + wide), t, 0.3);
      beds.notes[1].frequency.setTargetAtTime((A3 / 2) * (1 - wide), t, 0.3);
      beds.wind.gain.setTargetAtTime(0.06 * want.wind, t, 0.6);
      beds.windTone.frequency.setTargetAtTime(380 + 150 * Math.sin(t * 0.31) + 60 * Math.sin(t * 0.9), t, 0.3);
      if (!(dt > 0) || !(want.feet > 0)) return;
      step -= dt;
      if (step > 0) return;
      step = 0.05 + Math.random() * 0.07;
      hiss(t, 0.09, 0.05 * want.feet, { f0: 500 + Math.random() * 900, q: 0.8, attack: 0.02, dest: out() });
    },
    quiet() {
      for (const k of Object.keys(want)) want[k] = 0;
      if (graph) this.tick(0);
    },
    dispose() {
      disposed = true;
      drop();
    },
  };
}
