/**
 * Ambience bed. Deliberately import free: scripts/verify-audio.mjs renders this exact module offline
 * and pins its loudness against the voice and music files.
 *
 * Layers, all built once and reused:
 * - light rain patter and soft wind, only where the scene shows rain (outdoors in NOW); indoors near a
 *   window they are heavily muffled and much quieter; elsewhere silent
 * - a faint distant city bed, always on in the level
 * - sparse one-shot details (a drip, a creak, distant traffic), pooled, every 8 to 20 s at low level
 * Everything on the bus passes a 140 Hz highpass, so there is no rumble or drone.
 * The bed is ducked about 5 dB during fights and under voice lines and restored smoothly.
 */
const RAIN_LEVEL = 0.075; // outdoors, before the ambience bus
const RAIN_WINDOW_LEVEL = 0.018; // indoors near a window
const WIND_LEVEL = 0.02;
const CITY_LEVEL = 0.05;
const DETAIL_LEVEL = 0.06;
const DETAIL_MIN_GAP = 8;
const DETAIL_MAX_GAP = 20;
const DUCK = 0.56; // about -5 dB
const THUNDER_PEAK = 0.08;

/** Rain and wind gains for rift proximity `near` (0..1) and wind strength `wind` (0.05..1.35). */
export function stormLevels(near, wind) {
  return { rain: RAIN_LEVEL * (0.6 + near * 0.4), wind: WIND_LEVEL * (0.6 + wind * 0.3) };
}

export function createStormAudioBed(audio) {
  let nodes = null;
  let details = null;
  let nextDetail = 0;
  let lastRain = -1;
  let lastWind = -1;
  let lastCutoff = -1;
  let lastDuck = null;

  function build() {
    const link = audio?.getAmbienceBus?.();
    if (!link) return null;
    const { ctx, bus } = link;
    // One shared highpass for the whole bed.
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 140;
    hp.Q.value = 0.707;
    const duck = ctx.createGain();
    hp.connect(duck).connect(bus);

    // One long noise buffer shared by every layer.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    const layer = (type, freq, q, rate) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = rate;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(hp);
      src.start(0, Math.random() * 4);
      return { filter, gain };
    };
    const rain = layer('highpass', 2400, 0.5, 1);
    // Indoor muffle: a lowpass on the rain and wind path, opened outdoors.
    const muffle = ctx.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 18000;
    muffle.Q.value = 0.707;
    rain.gain.disconnect();
    rain.gain.connect(muffle);
    const wind = layer('bandpass', 600, 0.8, 0.83);
    wind.gain.disconnect();
    wind.gain.connect(muffle);
    muffle.connect(hp);
    const city = layer('bandpass', 450, 0.6, 0.71);
    city.gain.gain.value = CITY_LEVEL;

    // Pooled detail voices: each is a source + filter + gain, restarted when reused.
    const pool = [];
    for (let i = 0; i < 3; i++) {
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      filter.connect(gain).connect(hp);
      pool.push({ src: null, filter, gain, busyUntil: 0 });
    }
    details = { ctx, buffer, pool };
    nextDetail = ctx.currentTime + 6;
    return { ctx, hp, duck, buffer, rain, wind, muffle, city };
  }

  function playDetail(now, indoor) {
    const { ctx, buffer, pool } = details;
    const voice = pool.find((v) => v.busyUntil <= now);
    if (!voice) return;
    if (voice.src) {
      try { voice.src.disconnect(); } catch {}
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    voice.src = src;
    const kind = Math.floor(Math.random() * 3);
    const f = voice.filter;
    const g = voice.gain.gain;
    let dur;
    g.cancelScheduledValues(now);
    if (kind === 0) {
      // drip: short high ping falling slightly
      f.type = 'bandpass';
      f.Q.value = 6;
      f.frequency.setValueAtTime(2600 + Math.random() * 900, now);
      dur = 0.12;
      g.setValueAtTime(DETAIL_LEVEL * 0.8, now);
      g.exponentialRampToValueAtTime(0.0005, now + dur);
    } else if (kind === 1) {
      // creak: narrow low-mid noise swelling and fading
      f.type = 'bandpass';
      f.Q.value = 9;
      f.frequency.setValueAtTime(380 + Math.random() * 160, now);
      dur = 0.7;
      g.setValueAtTime(0.0005, now);
      g.exponentialRampToValueAtTime(DETAIL_LEVEL * 0.7, now + 0.25);
      g.exponentialRampToValueAtTime(0.0005, now + dur);
    } else {
      // distant traffic passing: soft low-mid noise, muffled further indoors
      f.type = 'lowpass';
      f.Q.value = 0.7;
      f.frequency.setValueAtTime(indoor ? 400 : 700, now);
      dur = 2.2;
      g.setValueAtTime(0.0005, now);
      g.exponentialRampToValueAtTime(DETAIL_LEVEL * 0.6, now + 0.9);
      g.exponentialRampToValueAtTime(0.0005, now + dur);
    }
    src.connect(f);
    src.start(now, Math.random() * 3, dur + 0.05);
    voice.busyUntil = now + dur + 0.1;
  }

  return {
    /**
     * rain, wind: target gains. place: 'outdoor' | 'window' | 'none' for the rain.
     * duck: true while fighting or a voice line plays. city: distant city bed on or off.
     */
    set(rain, wind, windHz, { place = 'outdoor', duck = false, city = true } = {}) {
      nodes ||= build();
      if (!nodes) return;
      const t = nodes.ctx.currentTime;
      const rainTarget = place === 'outdoor' ? rain : place === 'window' ? Math.min(rain, RAIN_WINDOW_LEVEL) : 0;
      const windTarget = place === 'outdoor' ? wind : 0;
      const cutoff = place === 'window' ? 700 : 18000;
      if (Math.abs(rainTarget - lastRain) > 0.0005) {
        nodes.rain.gain.gain.setTargetAtTime(rainTarget, t, 0.6);
        lastRain = rainTarget;
      }
      if (Math.abs(windTarget - lastWind) > 0.0005) {
        nodes.wind.gain.gain.setTargetAtTime(windTarget, t, 0.8);
        lastWind = windTarget;
      }
      if (cutoff !== lastCutoff) {
        nodes.muffle.frequency.setTargetAtTime(cutoff, t, 0.5);
        lastCutoff = cutoff;
      }
      if (duck !== lastDuck) {
        nodes.duck.gain.setTargetAtTime(duck ? DUCK : 1, t, duck ? 0.4 : 1.0);
        lastDuck = duck;
      }
      const cityTarget = city ? CITY_LEVEL : 0;
      if (nodes.cityTarget !== cityTarget) {
        nodes.city.gain.gain.setTargetAtTime(cityTarget, t, 1.0);
        nodes.cityTarget = cityTarget;
      }
      if (city && t >= nextDetail) {
        playDetail(t, place !== 'outdoor');
        nextDetail = t + DETAIL_MIN_GAP + Math.random() * (DETAIL_MAX_GAP - DETAIL_MIN_GAP);
      }
    },
    thunder(delay) {
      if (!nodes) return;
      const { ctx, duck, buffer } = nodes;
      const t = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 0.5;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 300;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 140;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(THUNDER_PEAK, t + 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
      src.connect(filter).connect(hp).connect(gain).connect(duck);
      src.start(t);
      src.stop(t + 3.4);
    },
  };
}
