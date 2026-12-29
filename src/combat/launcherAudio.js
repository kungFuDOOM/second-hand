/**
 * The Breach-40's sounds, all synthesized: a hollow thump with a ratchet after it, a blast with a low tail, and what a
 * heavy drum adds to the reload foley. Everything goes through the engine's own buses (audio.getSynth), so the
 * volume settings and slow motion apply. Silent before the first gesture.
 */
export function createLauncherAudio({ audio }) {
  const live = new Set();

  function voice(g, out, at, seconds, gain, attack = 0.002) {
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    env.connect(out);
    return env;
  }
  function run(source, nodes, at, seconds) {
    const entry = { source, nodes };
    live.add(entry);
    source.onended = () => {
      live.delete(entry);
      for (const n of nodes) n.disconnect();
      source.disconnect();
    };
    source.start(at);
    source.stop(at + seconds + 0.03);
  }
  function tone(g, out, { type = 'sine', f0, f1, dur, gain, delay = 0 }) {
    const at = g.ctx.currentTime + delay;
    const osc = g.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
    const env = voice(g, out, at, dur, gain);
    osc.connect(env);
    run(osc, [env], at, dur);
  }
  function burst(g, out, { type = 'bandpass', f0, f1 = f0, q = 1, dur, gain, delay = 0 }) {
    const at = g.ctx.currentTime + delay;
    const src = g.ctx.createBufferSource();
    src.buffer = g.noise;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = g.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dur);
    const env = voice(g, out, at, dur, gain);
    src.connect(filter);
    filter.connect(env);
    run(src, [filter, env], at, dur);
  }

  return {
    fire() {
      const g = audio?.getSynth?.();
      if (!g) return;
      const up = 0.97 + Math.random() * 0.06;
      tone(g, g.sfx, { f0: 212 * up, f1: 44, dur: 0.24, gain: 1.15 });
      tone(g, g.sfx, { type: 'triangle', f0: 420 * up, f1: 120, dur: 0.09, gain: 0.5 });
      burst(g, g.sfx, { type: 'lowpass', f0: 1500, f1: 160, dur: 0.16, gain: 1.35, q: 0.8 });
      burst(g, g.sfx, { type: 'bandpass', f0: 760, f1: 420, dur: 0.3, gain: 0.5, q: 5 }); // the tube ringing
      for (let i = 0; i < 3; i++) burst(g, g.sfx, { f0: 2500 - i * 260, dur: 0.028, gain: 0.42, q: 5, delay: 0.13 + i * 0.062 }); // drum
      burst(g, g.sfx, { f0: 1250, f1: 700, dur: 0.05, gain: 0.55, q: 3, delay: 0.33 }); // pawl
    },
    /** On top of the engine's explosion: a dry crack close by, and the sub under it. */
    explode(near = 1) {
      const g = audio?.getSynth?.();
      if (!g || near <= 0.02) return;
      tone(g, g.sting ?? g.world, { f0: 72, f1: 27, dur: 0.75, gain: 0.95 * near });
      burst(g, g.world, { type: 'highpass', f0: 3200, f1: 1500, dur: 0.05, gain: 0.8 * near });
      burst(g, g.world, { type: 'bandpass', f0: 5200, f1: 2300, dur: 0.9, gain: 0.1 * near, q: 0.8, delay: 0.16 }); // grit coming down
    },
    reloadBeat(event) {
      const g = audio?.getSynth?.();
      if (!g) return;
      if (event === 'mag_out') {
        burst(g, g.sfx, { f0: 900, f1: 420, dur: 0.09, gain: 0.8, q: 2.5 });
        tone(g, g.sfx, { f0: 130, f1: 70, dur: 0.12, gain: 0.5 });
      } else if (event === 'mag_in') {
        tone(g, g.sfx, { f0: 98, f1: 40, dur: 0.22, gain: 1.0 });
        burst(g, g.sfx, { f0: 1100, f1: 480, dur: 0.08, gain: 0.95, q: 2 });
        for (let i = 0; i < 4; i++) burst(g, g.sfx, { f0: 2700, dur: 0.02, gain: 0.3, q: 6, delay: 0.1 + i * 0.045 });
      } else if (event === 'bolt_pull' || event === 'bolt_release') {
        burst(g, g.sfx, { f0: 1700, f1: 700, dur: 0.07, gain: 0.85, q: 2 });
      }
    },
    /** Lifting it off the rack. */
    pickup() {
      const g = audio?.getSynth?.();
      if (!g) return;
      burst(g, g.sfx, { f0: 1200, f1: 460, dur: 0.1, gain: 1.0, q: 2.4 });
      tone(g, g.sfx, { f0: 120, f1: 44, dur: 0.26, gain: 0.95, delay: 0.05 });
      for (let i = 0; i < 6; i++) burst(g, g.sfx, { f0: 2300 + i * 60, dur: 0.022, gain: 0.36, q: 6, delay: 0.32 + i * 0.055 });
      burst(g, g.sfx, { f0: 1300, f1: 600, dur: 0.07, gain: 0.8, q: 2, delay: 0.68 });
    },
    dispose() {
      for (const { source, nodes } of live) {
        source.onended = null;
        try {
          source.stop();
        } catch {
          // it had not started
        }
        source.disconnect();
        for (const n of nodes) n.disconnect();
      }
      live.clear();
    },
  };
}
