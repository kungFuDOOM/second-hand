/**
 * Holt's boots: a heel, a scuff and a little grit, rendered once into four small buffers, and a longer scrape for a
 * slide. Concrete and steel plate in 2650 ring a touch brighter than the paving of 2411. Kept quiet on purpose: they
 * are there to be felt, and must never cover somebody else's gun.
 */
const RATE = 32000;
const STEPS = 4;
const LEVEL = { step: 0.34, land: 0.95, slide: 0.5 };

const pole = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / RATE);
function noiseFrom(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
}

export function renderStep(variant) {
  const rnd = noiseFrom(4099 + variant * 7717);
  const out = new Float32Array(Math.round(RATE * 0.17));
  const toe = 0.034 + variant * 0.005;
  const heel = 82 + variant * 5;
  let low = 0, mid = 0, air = 0, peak = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const n = rnd();
    low += pole(420) * (n - low);
    mid += pole(2600) * (n - mid);
    air += pole(900) * (mid - air);
    const body = Math.sin(2 * Math.PI * (heel * t + 1.1 * (1 - Math.exp(-t / 0.012)))) * Math.exp(-t / 0.022) * 0.7 + low * 2.2 * Math.exp(-t / 0.018);
    const u = t - toe;
    const scuff = (mid - air) * (0.35 * Math.exp(-t / 0.006) + (u > 0 ? 0.5 * Math.min(1, u / 0.006) * Math.exp(-u / 0.026) : 0));
    out[i] = (body + scuff) * Math.min(1, t / 0.0015) * Math.min(1, (out.length - i) / 480);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i++) out[i] *= 0.85 / peak;
  return out;
}

export function renderSlide() {
  const rnd = noiseFrom(90001);
  const out = new Float32Array(Math.round(RATE * 0.62));
  let mid = 0, low = 0, peak = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    mid += pole(2100 * Math.exp(-t / 0.5) + 300) * (rnd() - mid);
    low += pole(240) * (mid - low);
    out[i] = (mid - low) * Math.min(1, t / 0.02) * Math.exp(-t / 0.22) * (1 + 0.35 * Math.sin(t * 83) * Math.sin(t * 37));
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i++) out[i] *= 0.8 / peak;
  return out;
}

export function createFootsteps({ ctx, destination }) {
  let buffers = null;
  let turn = 0;
  let played = 0;
  const toBuffer = (data) => {
    const b = ctx.createBuffer(1, data.length, RATE);
    b.getChannelData(0).set(data);
    return b;
  };
  return {
    /** `ev` is the player's 'footstep' event: { kind: 'step' | 'land' | 'slide', strength 0..1, left }. */
    play(ev, { indoor = true } = {}) {
      buffers ??= { steps: Array.from({ length: STEPS }, (_, i) => toBuffer(renderStep(i))), slide: toBuffer(renderSlide()) };
      turn = (turn + 1 + (Math.random() < 0.3 ? 1 : 0)) % STEPS;
      const src = ctx.createBufferSource();
      src.buffer = ev.kind === 'slide' ? buffers.slide : buffers.steps[turn];
      src.playbackRate.value = (ev.kind === 'land' ? 0.74 : 1) * (0.94 + Math.random() * 0.12);
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.Q.value = 0.5;
      tone.frequency.value = (indoor ? 5200 : 3400) * (0.55 + 0.45 * ev.strength);
      const gain = ctx.createGain();
      gain.gain.value = LEVEL[ev.kind] * (0.25 + 0.75 * ev.strength) * (0.88 + Math.random() * 0.24);
      const nodes = [src, tone, gain];
      src.connect(tone);
      tone.connect(gain);
      if (ctx.createStereoPanner && ev.kind === 'step') {
        const pan = ctx.createStereoPanner();
        pan.pan.value = ev.left ? -0.14 : 0.14;
        gain.connect(pan);
        pan.connect(destination);
        nodes.push(pan);
      } else gain.connect(destination);
      src.onended = () => nodes.forEach((n) => n.disconnect());
      src.start();
      played += 1;
    },
    get played() {
      return played;
    },
  };
}
