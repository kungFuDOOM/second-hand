/**
 * Storm audio bed. Deliberately import free: scripts/verify-audio.mjs renders this exact module offline
 * and pins its loudness against the voice and music files.
 *
 * Levels are gains before the ambience bus (0.55). The storm is a background layer: it stays under the
 * ambience loops and the explore music, and far under voice and gunfire.
 */
const BED_LEVEL = 0.3;
const THUNDER_PEAK = 0.2;

/** Rain and wind gains for rift proximity `near` (0..1) and wind strength `wind` (0.05..1.35). */
export function stormLevels(near, wind) {
  return { rain: BED_LEVEL * (0.02 + near * 0.07), wind: BED_LEVEL * (0.05 + wind * 0.04) };
}

/** Looping rain and wind plus one-shot thunder, synthesized from noise into the ambience bus. */
export function createStormAudioBed(audio) {
  let nodes = null;
  function build() {
    const link = audio?.getAmbienceBus?.();
    if (!link) return null;
    const { ctx, bus } = link;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const loop = (type, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(bus);
      src.start(0, Math.random() * 2);
      return { filter, gain };
    };
    return { ctx, bus, buffer, rain: loop('highpass', 1800, 0.4), wind: loop('bandpass', 320, 1.4) };
  }
  return {
    set(rain, wind, windHz) {
      nodes ||= build();
      if (!nodes) return;
      const t = nodes.ctx.currentTime;
      nodes.rain.gain.gain.setTargetAtTime(rain, t, 0.3);
      nodes.wind.gain.gain.setTargetAtTime(wind, t, 0.4);
      nodes.wind.filter.frequency.setTargetAtTime(windHz, t, 0.5);
    },
    thunder(delay) {
      if (!nodes) return;
      const { ctx, bus, buffer } = nodes;
      const t = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 0.5;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, t);
      filter.frequency.exponentialRampToValueAtTime(70, t + 2.6);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(THUNDER_PEAK, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
      src.connect(filter).connect(gain).connect(bus);
      src.start(t);
      src.stop(t + 3.4);
    },
  };
}
