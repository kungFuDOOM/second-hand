/** Synth sounds of the shift modes. E is THEN and A is NOW, as everywhere; only a borrowed tether has them the wrong way round. */
const E = [659, 698];
const A = [466, 440];

export function createShiftTones(getAudio) {
  /** One gliding note. Returns { stop }, or null without sound. */
  function note([from, to], seconds, gain, { type = 'sine', delay = 0, attack = 0.008, hold = 0 } = {}) {
    const { ctx, out } = getAudio()?.graph?.() ?? {};
    if (!ctx || !out) return null;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    if (hold) env.gain.setValueAtTime(gain, t + hold);
    env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
    osc.onended = () => env.disconnect();
    return {
      stop() {
        const now = ctx.currentTime;
        env.gain.cancelScheduledValues(now);
        env.gain.setTargetAtTime(0.0001, now, 0.012);
        osc.stop(now + 0.08);
      },
    };
  }

  let noise = null;
  function click(hz, seconds, gain, q = 5.5) {
    const { ctx, out } = getAudio()?.graph?.() ?? {};
    if (!ctx || !out) return;
    if (noise?.sampleRate !== ctx.sampleRate) {
      noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.05), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    const band = ctx.createBiquadFilter();
    const env = ctx.createGain();
    src.buffer = noise;
    band.type = 'bandpass';
    band.frequency.value = hz;
    band.Q.value = q;
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    src.connect(band).connect(env).connect(out);
    src.start(t, 0, seconds + 0.004);
    src.onended = () => env.disconnect();
  }

  return {
    /** Garrick's tether: A on the way out, E on the way home, and a rough, cheap tick. */
    tetherPass(to) {
      note(to === 0 ? A : E, 0.14, 0.16, { type: 'triangle' });
      note(to === 0 ? [92, 60] : [60, 92], 0.09, 0.2, { type: 'square' });
      click(2300, 0.012, 0.5, 2);
    },
    tetherWhine: (seconds) => note([520, 1480], seconds, 0.05, { type: 'sawtooth', attack: seconds * 0.7 }),
    /** Both eras at once: a low E and A that swell together. */
    swell() {
      note([164.8, 164.8], 1.1, 0.1, { attack: 0.35 });
      note([110, 110], 1.1, 0.13, { attack: 0.35 });
    },
    slip: (seconds) => note([392, 98], seconds, 0.1, { type: 'triangle', hold: seconds * 0.8 }),
    /** The door let go: E falls to A. */
    release(soft) {
      note([659, 440], soft ? 1.6 : 1.1, soft ? 0.12 : 0.42, { hold: 0.3 });
      note([329.5, 220], soft ? 1.8 : 1.4, soft ? 0.08 : 0.3, { hold: 0.3 });
      if (!soft) note([70, 28], 0.7, 0.5);
    },
    /** A broken pair: a short E, then A under it. */
    chord() {
      note(E, 0.2, 0.14);
      note(A, 0.26, 0.14, { delay: 0.07 });
    },
    deadClick() {
      click(3200, 0.004, 0.12);
      getAudio()?.duckAll?.(1, 0.2);
    },
  };
}
