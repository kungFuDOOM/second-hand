/**
 * The Cinder-8's sounds, all synthesized: the pop of the gas catching, a roar that opens up with the heat, the flame
 * going out, and what a twin bottle pack adds to the reload foley. Everything goes through the engine's own buses
 * (audio.getSynth), so the volume settings and slow motion apply. Silent before the first gesture.
 */
const HUSH_AFTER = 0.3; // seconds the roar lasts without word from the gun, so a stalled frame loop never leaves it on
const REFRESH = 0.045;

export function createLanceAudio({ audio }) {
  const live = new Set();
  let flame = null; // the looping voice while the beam is on

  function voice(g, out, at, seconds, gain, attack = 0.002) {
    const env = g.ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    env.connect(out);
    return env;
  }
  function track(source, nodes) {
    const entry = { source, nodes };
    live.add(entry);
    source.onended = () => {
      live.delete(entry);
      for (const n of nodes) n.disconnect();
      source.disconnect();
    };
  }
  function run(source, nodes, at, seconds) {
    track(source, nodes);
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
  function noise(g, rate = 1) {
    const src = g.ctx.createBufferSource();
    src.buffer = g.noise;
    src.loop = true;
    src.playbackRate.value = rate;
    return src;
  }
  function burst(g, out, { type = 'bandpass', f0, f1 = f0, q = 1, dur, gain, delay = 0, attack = 0.002 }) {
    const at = g.ctx.currentTime + delay;
    const src = noise(g, 0.9 + Math.random() * 0.2);
    const filter = g.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dur);
    const env = voice(g, out, at, dur, gain, attack);
    src.connect(filter);
    filter.connect(env);
    run(src, [filter, env], at, dur);
  }

  /** Three layers into one gain: a low roar, the hiss of the jet, and a buzz that only a hot cut has. */
  function light(g) {
    const { ctx } = g;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(g.sfx);
    const layer = (source, type, frequency, q) => {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      source.start();
      return { source, filter, gain };
    };
    const buzz = ctx.createOscillator();
    buzz.type = 'sawtooth';
    buzz.frequency.value = 58;
    return { out, at: -1, roar: layer(noise(g, 0.62), 'lowpass', 320, 1.1), jet: layer(noise(g, 1.08), 'bandpass', 2300, 0.7), buzz: layer(buzz, 'lowpass', 420, 2) };
  }

  function ignite(g) {
    tone(g, g.sfx, { f0: 150, f1: 52, dur: 0.16, gain: 0.6 });
    burst(g, g.sfx, { type: 'lowpass', f0: 420, f1: 2400, dur: 0.2, gain: 0.55, q: 0.7, attack: 0.03 }); // the gas catches
    burst(g, g.sfx, { f0: 5200, dur: 0.018, gain: 0.35, q: 4 }); // striker
  }

  return {
    get burning() {
      return Boolean(flame);
    },
    /** The beam is on this frame: `heat` 0..1, `biting` while it touches something. Lights it when it was out. */
    burn(heat = 0, biting = false) {
      const g = audio?.getSynth?.();
      if (!g) return;
      const now = g.ctx.currentTime;
      if (!flame) {
        flame = light(g);
        ignite(g);
      }
      if (now - flame.at < REFRESH) return;
      flame.at = now;
      const slide = (param, value, tau) => param.setTargetAtTime(value, now, tau);
      const { out, roar, jet, buzz } = flame;
      out.gain.cancelScheduledValues(now);
      slide(out.gain, 0.52 + 0.2 * heat, 0.035);
      out.gain.setTargetAtTime(0, now + HUSH_AFTER, 0.05);
      slide(roar.gain.gain, 0.95 + 0.45 * heat, 0.08);
      slide(roar.filter.frequency, 300 + 620 * heat, 0.1);
      slide(jet.gain.gain, (biting ? 0.34 : 0.24) + 0.16 * heat, 0.05);
      slide(jet.filter.frequency, 2100 + 2300 * heat + (Math.random() - 0.5) * 500, 0.05);
      slide(buzz.gain.gain, biting ? 0.1 + 0.2 * heat : 0.05, 0.06);
      slide(buzz.source.frequency, 56 + 38 * heat, 0.1);
      slide(buzz.filter.frequency, 380 + 900 * heat, 0.1);
    },
    /** The flame goes out: the roar chokes off and the line coughs twice. */
    gutter() {
      if (!flame) return;
      const { out, roar, jet, buzz } = flame;
      flame = null;
      const g = audio?.getSynth?.();
      const { ctx } = g ?? { ctx: out.context };
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0, now, 0.045);
      roar.filter.frequency.setTargetAtTime(110, now, 0.06);
      track(roar.source, [roar.filter, roar.gain, jet.filter, jet.gain, buzz.filter, buzz.gain, out]);
      track(jet.source, []);
      track(buzz.source, []);
      jet.source.stop(now + 0.35);
      buzz.source.stop(now + 0.35);
      roar.source.stop(now + 0.38);
      if (!g) return;
      burst(g, g.sfx, { type: 'lowpass', f0: 700, f1: 130, dur: 0.07, gain: 0.5, q: 0.8, delay: 0.07 });
      burst(g, g.sfx, { type: 'lowpass', f0: 480, f1: 110, dur: 0.06, gain: 0.32, q: 0.8, delay: 0.17 });
      burst(g, g.sfx, { type: 'highpass', f0: 5200, f1: 2600, dur: 0.3, gain: 0.07, delay: 0.05 }); // what is left in the hose
    },
    reloadBeat(event) {
      const g = audio?.getSynth?.();
      if (!g) return;
      if (event === 'mag_release') {
        burst(g, g.sfx, { type: 'highpass', f0: 6200, f1: 2400, dur: 0.24, gain: 0.3 }); // the coupling lets go
      } else if (event === 'mag_out') {
        burst(g, g.sfx, { f0: 1300, f1: 620, dur: 0.07, gain: 0.7, q: 3 });
        tone(g, g.sfx, { type: 'triangle', f0: 640, f1: 590, dur: 0.3, gain: 0.16 }); // an empty bottle rings
      } else if (event === 'mag_in') {
        tone(g, g.sfx, { f0: 118, f1: 48, dur: 0.18, gain: 0.85 });
        burst(g, g.sfx, { f0: 1500, f1: 560, dur: 0.07, gain: 0.9, q: 2.4 });
        tone(g, g.sfx, { type: 'triangle', f0: 410, f1: 385, dur: 0.22, gain: 0.16 }); // a full one hardly does
        burst(g, g.sfx, { type: 'highpass', f0: 2600, f1: 6000, dur: 0.2, gain: 0.2, delay: 0.09 });
      } else if (event === 'bolt_pull' || event === 'bolt_release') {
        burst(g, g.sfx, { f0: 3600, f1: 2200, dur: 0.03, gain: 0.6, q: 4 });
      }
    },
    /** Lifting it off the rack: weight, hose, and the valve opened a quarter turn. */
    pickup() {
      const g = audio?.getSynth?.();
      if (!g) return;
      burst(g, g.sfx, { f0: 1400, f1: 520, dur: 0.09, gain: 0.95, q: 2.4 });
      tone(g, g.sfx, { f0: 130, f1: 46, dur: 0.24, gain: 0.9, delay: 0.04 });
      for (let i = 0; i < 4; i++) burst(g, g.sfx, { f0: 1900 + i * 140, dur: 0.03, gain: 0.3, q: 6, delay: 0.3 + i * 0.075 });
      burst(g, g.sfx, { type: 'highpass', f0: 2400, f1: 6400, dur: 0.4, gain: 0.26, delay: 0.6, attack: 0.1 });
      burst(g, g.sfx, { type: 'lowpass', f0: 420, f1: 2000, dur: 0.18, gain: 0.5, q: 0.7, delay: 0.98, attack: 0.03 });
    },
    dispose() {
      if (flame) {
        const { out, roar, jet, buzz } = flame;
        flame = null;
        for (const { source, filter, gain } of [roar, jet, buzz]) {
          source.stop();
          for (const n of [source, filter, gain]) n.disconnect();
        }
        out.disconnect();
      }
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
