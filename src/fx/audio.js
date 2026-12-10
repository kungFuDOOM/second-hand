import { clamp } from '../core/math.js';

// Equal-power 25 ms crossfade curve points (cos/sin at 0, 1/4, 1/2, 3/4, 1).
const XFADE_SECONDS = 0.025;
const XFADE_STEPS = 4;
const XFADE_IN_GAIN = [0.0, 0.3827, 0.7071, 0.9239, 1.0];
const XFADE_OUT_GAIN = [1.0, 0.9239, 0.7071, 0.3827, 0.0];

// Bus mix levels routed into unity master -> gentle master limiter (no clipping).
const MASTER_GAIN = 1.0;
const SHIFT_BUS_GAIN = 0.5; // ~ -6 dB under full scale
const SFX_GAIN = 0.36;
const AMBIENCE_BUS_GAIN = 0.14;

const MAX_SHIFT_VOICES = 2;
const SHIFT_VOICE_FADE_SEC = 0.03;
const MAX_GUN_VOICES = 6;
const MAX_ENEMY_SHOT_VOICES = 8;

const BASE_URL = import.meta.env.BASE_URL || '/';

function assetUrl(relativePath) {
  return `${BASE_URL}${relativePath.replace(/^\/+/, '')}`;
}

const SHIFT_IMPACT_URL = assetUrl('assets/audio/shift-impact.mp3');
const SMG_SHOT_URL = assetUrl('assets/audio/smg-shot.mp3');
const BODY_HIT_URL = assetUrl('assets/audio/body-hit.mp3');
const ENEMY_SHOT_URL = assetUrl('assets/audio/enemy-shot.mp3');

/**
 * Generates a white-noise AudioBuffer used for transients, clicks, and vents.
 */
function createWhiteNoiseBuffer(ctx, durationSec = 2.0) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }
  return buffer;
}

/**
 * Generates a seamless looping pink-ish noise buffer (Paul Kellet's filter)
 * with end-to-start crossfade so ambience beds loop without clicks.
 */
function createLoopingPinkNoiseBuffer(ctx, durationSec = 4.0) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  const fadeSamples = Math.min(Math.floor(ctx.sampleRate * 0.15), Math.floor(length * 0.1));

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    // Warm up filter state so sample 0 is already steady-state.
    for (let i = 0; i < 2048; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      b6 = white * 0.115926;
    }

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.09;
      b6 = white * 0.115926;
      data[i] = clamp(pink, -1, 1);
    }

    // Crossfade loop seam cleanly.
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const head = data[i];
      const tail = data[length - fadeSamples + i];
      data[length - fadeSamples + i] = tail * (1 - t) + head * t;
    }
  }

  return buffer;
}

/**
 * Schedules a safe piecewise equal-power ramp on an AudioParam without using
 * setValueCurveAtTime (avoids Chrome overlapping-curve DOMExceptions on rapid spam).
 */
function scheduleEqualPowerRamp(param, now, toTarget, duration = XFADE_SECONDS) {
  const current = clamp(param.value, 0, 1);
  param.cancelScheduledValues(now);
  param.setValueAtTime(current, now);

  const curve = toTarget >= 0.5 ? XFADE_IN_GAIN : XFADE_OUT_GAIN;
  const startVal = curve[0];
  const endVal = curve[XFADE_STEPS];
  const span = endVal - startVal;

  for (let i = 1; i <= XFADE_STEPS; i++) {
    const frac = span !== 0 ? (curve[i] - startVal) / span : i / XFADE_STEPS;
    const val = current + (toTarget - current) * frac;
    param.linearRampToValueAtTime(val, now + (duration * i) / XFADE_STEPS);
  }
}

/**
 * Web Audio engine for SECOND HAND:
 * - Shift impact: preloaded `shift-impact.mp3` played immediately at offset 0 through a
 *   subtle timeline filter (THEN ~14 kHz lowpass; NOW ~7 kHz lowpass + subtle low shelf),
 *   layered with a short dry sub thump (55 -> 38 Hz over 65 ms) and a 4 ms escapement tick
 * - Voice management: previous shift sample voice fades over 30 ms on rapid shifts (max 2 voices)
 * - Two always-running ambience beds (THEN harbour air/gulls/tram; NOW scrubber/vents/PA tone)
 *   swapped with a 25 ms equal-power crossfade
 * - Denial: dry 110 Hz square buzz (120 ms) + bandpass click (no sweeps)
 */
export function createAudioEngine({ initialTimeline = 0, settings = null } = {}) {
  let ctx = null;
  let masterGain = null;
  let limiter = null;
  let shiftBus = null;
  let sfxBus = null;
  let ambienceBus = null;

  // Dual always-running ambience beds.
  let thenBedSourceBus = null;
  let nowBedSourceBus = null;
  let thenBedGain = null;
  let nowBedGain = null;

  let whiteNoiseBuffer = null;
  let pinkNoiseBuffer = null;

  // Preloaded sample bank (shift-impact, smg-shot, body-hit, enemy-shot).
  const sampleSpecs = {
    shift: { url: SHIFT_IMPACT_URL, raw: null, buffer: null, decodePromise: null },
    smgShot: { url: SMG_SHOT_URL, raw: null, buffer: null, decodePromise: null },
    bodyHit: { url: BODY_HIT_URL, raw: null, buffer: null, decodePromise: null },
    enemyShot: { url: ENEMY_SHOT_URL, raw: null, buffer: null, decodePromise: null },
  };
  let preloadPromise = null;

  const activeShiftVoices = [];
  const activeGunVoices = [];
  const activeEnemyShotVoices = [];

  let activeTimeline = initialTimeline === 1 ? 1 : 0;
  let initialized = false;
  let disposed = false;

  // Periodic ambient one-shot timers (gulls, distant tram, distant PA chime).
  let gullCooldown = 3.5;
  let tramCooldown = 6.5;
  let paCooldown = 5.5;

  // Telemetry counters for verification and debugging.
  let shiftSoundCount = 0;
  let shiftSampleVoiceCount = 0;
  let maxActiveShiftVoices = 0;
  let denySoundCount = 0;
  let shotSoundCount = 0;
  let gunSampleVoiceCount = 0;
  let maxActiveGunVoices = 0;
  let dryClickCount = 0;
  let targetHitSoundCount = 0;
  let bodyHitSoundCount = 0;
  let bodyHitSampleVoiceCount = 0;
  let enemyShotSoundCount = 0;
  let enemyShotSampleVoiceCount = 0;
  let telegraphSoundCount = 0;
  let playerHurtSoundCount = 0;
  let reloadBeatSoundCount = 0;
  let lastShiftFilterHz = null;
  let lastDuckAmount = 0;

  const continuousNodes = [];

  function isLowQuality() {
    return settings?.quality === 'Low';
  }

  function decodeSample(key) {
    const entry = sampleSpecs[key];
    if (!entry || disposed || entry.buffer || !ctx || !entry.raw) {
      return Promise.resolve(entry?.buffer ?? null);
    }
    if (entry.decodePromise) return entry.decodePromise;

    const bytesCopy = entry.raw.slice(0);
    entry.decodePromise = ctx
      .decodeAudioData(bytesCopy)
      .then((decoded) => {
        if (!disposed) {
          entry.buffer = decoded;
        }
        return entry.buffer;
      })
      .catch(() => null)
      .finally(() => {
        entry.decodePromise = null;
      });
    return entry.decodePromise;
  }

  async function loadSample(key) {
    const entry = sampleSpecs[key];
    if (!entry || disposed) return false;
    if (entry.buffer) return true;
    try {
      if (!entry.raw && typeof fetch === 'function') {
        const response = await fetch(entry.url);
        if (!response.ok) return false;
        entry.raw = await response.arrayBuffer();
      }
      if (disposed || !entry.raw) return false;
      if (!ctx) initGraph();
      if (!ctx) return false;
      const decoded = await decodeSample(key);
      return Boolean(decoded);
    } catch {
      return false;
    }
  }

  /**
   * Fetches and decodes all combat & shift audio samples once at boot so every
   * sound starts immediately at ctx.currentTime with zero fetch latency.
   */
  function preload() {
    if (disposed) return Promise.resolve(false);
    const allDecoded = Object.values(sampleSpecs).every((s) => Boolean(s.buffer));
    if (allDecoded) return Promise.resolve(true);
    if (preloadPromise) return preloadPromise;

    initGraph();

    preloadPromise = Promise.all([
      loadSample('shift'),
      loadSample('smgShot'),
      loadSample('bodyHit'),
      loadSample('enemyShot'),
    ])
      .then((results) => results.every(Boolean))
      .catch(() => false)
      .finally(() => {
        const done = Object.values(sampleSpecs).every((s) => Boolean(s.buffer));
        if (!done) {
          preloadPromise = null;
        }
      });

    return preloadPromise;
  }

  function initGraph() {
    if (initialized || disposed) return Boolean(ctx);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      ctx = new AudioCtx({ latencyHint: 'interactive' });
    } catch {
      return false;
    }

    whiteNoiseBuffer = createWhiteNoiseBuffer(ctx, 2.0);
    pinkNoiseBuffer = createLoopingPinkNoiseBuffer(ctx, 4.0);

    // Master bus -> gentle dynamics limiter -> destination so shift hits hard without clipping.
    masterGain = ctx.createGain();
    masterGain.gain.value = MASTER_GAIN;

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 8;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;

    masterGain.connect(limiter);
    limiter.connect(ctx.destination);

    // Dedicated shift gain node (~ -6 dB under full scale).
    shiftBus = ctx.createGain();
    shiftBus.gain.value = SHIFT_BUS_GAIN;
    shiftBus.connect(masterGain);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_GAIN;
    sfxBus.connect(masterGain);

    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = AMBIENCE_BUS_GAIN;
    ambienceBus.connect(masterGain);

    buildThenAmbienceBed();
    buildNowAmbienceBed();

    // Set initial bed gains without a fade pop.
    const now = ctx.currentTime;
    thenBedGain.gain.setValueAtTime(activeTimeline === 0 ? 1.0 : 0.0, now);
    nowBedGain.gain.setValueAtTime(activeTimeline === 1 ? 1.0 : 0.0, now);

    initialized = true;
    for (const key of Object.keys(sampleSpecs)) {
      if (sampleSpecs[key].raw && !sampleSpecs[key].buffer) {
        decodeSample(key);
      }
    }
    return true;
  }

  /**
   * THEN (2411) continuous bed: coastal harbour air + gentle foliage rustle.
   * Gulls and distant tram events are injected cleanly into `thenBedSourceBus`.
   */
  function buildThenAmbienceBed() {
    thenBedSourceBus = ctx.createGain();
    thenBedSourceBus.gain.value = 1.0;

    thenBedGain = ctx.createGain();
    thenBedGain.gain.value = activeTimeline === 0 ? 1.0 : 0.0;
    thenBedSourceBus.connect(thenBedGain);
    thenBedGain.connect(ambienceBus);

    // 1. Open harbour air bed (warm pink noise, lowpassed & gently breeze-modulated).
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = pinkNoiseBuffer;
    airSrc.loop = true;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 340;
    airFilter.Q.value = 0.55;

    const airGain = ctx.createGain();
    airGain.gain.value = 0.42;

    const breezeLfo = ctx.createOscillator();
    breezeLfo.type = 'sine';
    breezeLfo.frequency.value = 0.11;
    const breezeDepth = ctx.createGain();
    breezeDepth.gain.value = 75;
    // Breeze modulates level only (no filter sweep), so the bed never reads as a wail.
    breezeDepth.gain.value = 0.06;
    breezeLfo.connect(breezeDepth);
    breezeDepth.connect(airGain.gain);

    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(thenBedSourceBus);

    airSrc.start();
    breezeLfo.start();
    continuousNodes.push(airSrc, breezeLfo);

    // 2. Soft canopy / street air sheen (very quiet high-mid air).
    const leafSrc = ctx.createBufferSource();
    leafSrc.buffer = pinkNoiseBuffer;
    leafSrc.loop = true;

    const leafFilter = ctx.createBiquadFilter();
    leafFilter.type = 'bandpass';
    leafFilter.frequency.value = 1450;
    leafFilter.Q.value = 0.9;

    const leafGain = ctx.createGain();
    leafGain.gain.value = 0.065;

    const leafLfo = ctx.createOscillator();
    leafLfo.type = 'sine';
    leafLfo.frequency.value = 0.17;
    const leafLfoGain = ctx.createGain();
    leafLfoGain.gain.value = 0.02;
    leafLfo.connect(leafLfoGain);
    leafLfoGain.connect(leafGain.gain);

    leafSrc.connect(leafFilter);
    leafFilter.connect(leafGain);
    leafGain.connect(thenBedSourceBus);

    leafSrc.start(0, 1.3);
    leafLfo.start();
    continuousNodes.push(leafSrc, leafLfo);
  }

  /**
   * NOW (2650) continuous bed: scrubber hum + enclosed ventilation airflow.
   * Calm distant Authority PA chimes are injected into `nowBedSourceBus`.
   */
  function buildNowAmbienceBed() {
    nowBedSourceBus = ctx.createGain();
    nowBedSourceBus.gain.value = 1.0;

    nowBedGain = ctx.createGain();
    nowBedGain.gain.value = activeTimeline === 1 ? 1.0 : 0.0;
    nowBedSourceBus.connect(nowBedGain);
    nowBedGain.connect(ambienceBus);

    // 1. Scrubber machinery low hum (steady 55 Hz + subtle 110 Hz, softly lowpassed).
    const humFund = ctx.createOscillator();
    humFund.type = 'sine';
    humFund.frequency.value = 55;

    const humHarm = ctx.createOscillator();
    humHarm.type = 'triangle';
    humHarm.frequency.value = 110;

    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 175;
    humFilter.Q.value = 0.7;

    const humFundGain = ctx.createGain();
    humFundGain.gain.value = 0.14;
    const humHarmGain = ctx.createGain();
    humHarmGain.gain.value = 0.045;

    humFund.connect(humFundGain);
    humHarm.connect(humHarmGain);
    humFundGain.connect(humFilter);
    humHarmGain.connect(humFilter);
    humFilter.connect(nowBedSourceBus);

    humFund.start();
    humHarm.start();
    continuousNodes.push(humFund, humHarm);

    // 2. Pressurized concrete hall vents (dual static bandpass filtered noise).
    const ventSrc = ctx.createBufferSource();
    ventSrc.buffer = pinkNoiseBuffer;
    ventSrc.loop = true;

    const ventLow = ctx.createBiquadFilter();
    ventLow.type = 'bandpass';
    ventLow.frequency.value = 260;
    ventLow.Q.value = 1.1;

    const ventMid = ctx.createBiquadFilter();
    ventMid.type = 'bandpass';
    ventMid.frequency.value = 840;
    ventMid.Q.value = 1.4;

    const ventLowGain = ctx.createGain();
    ventLowGain.gain.value = 0.28;
    const ventMidGain = ctx.createGain();
    ventMidGain.gain.value = 0.09;

    ventSrc.connect(ventLow);
    ventSrc.connect(ventMid);
    ventLow.connect(ventLowGain);
    ventMid.connect(ventMidGain);
    ventLowGain.connect(nowBedSourceBus);
    ventMidGain.connect(nowBedSourceBus);

    ventSrc.start(0, 0.7);
    continuousNodes.push(ventSrc);
  }

  /**
   * Unlocks / resumes the Web Audio context on user gesture or autoplay-enabled boot.
   */
  function unlock() {
    if (disposed) return false;
    if (!initialized && !initGraph()) return false;
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return true;
  }

  function randomNoiseOffset(buffer, sliceDuration) {
    const maxOffset = Math.max(0, buffer.duration - sliceDuration - 0.02);
    return maxOffset > 0 ? Math.random() * maxOffset : 0;
  }

  /**
   * Triggers a distant, soft harbour gull call into the THEN bed.
   */
  function triggerDistantGull() {
    if (!ctx || ctx.state !== 'running' || !thenBedSourceBus) return;
    const now = ctx.currentTime;
    const pan = (Math.random() * 2 - 1) * 0.65;
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2100;

    if (panner) {
      panner.pan.value = pan;
      lp.connect(panner);
      panner.connect(thenBedSourceBus);
    } else {
      lp.connect(thenBedSourceBus);
    }

    const calls = Math.random() < 0.5 ? 2 : 1;
    const baseFreq = 1380 + Math.random() * 260;

    for (let i = 0; i < calls; i++) {
      const t0 = now + i * 0.34;
      const dur = 0.22 + Math.random() * 0.08;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq * 0.94, t0);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.06, t0 + dur * 0.28);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.78, t0 + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.032, t0 + 0.035);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(env);
      env.connect(lp);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
        if (i === calls - 1) {
          lp.disconnect();
          panner?.disconnect();
        }
      };
    }
  }

  /**
   * Triggers a distant Merrow street tram pass + quiet double bell into the THEN bed.
   */
  function triggerDistantTram() {
    if (!ctx || ctx.state !== 'running' || !thenBedSourceBus) return;
    const now = ctx.currentTime;

    // Soft distant rail rumble (2.2 s swell).
    const rumbleDur = 2.2;
    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuffer;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 145;
    bp.Q.value = 1.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.11, now + 0.85);
    env.gain.exponentialRampToValueAtTime(0.0001, now + rumbleDur);

    src.connect(bp);
    bp.connect(env);
    env.connect(thenBedSourceBus);
    src.start(now, randomNoiseOffset(pinkNoiseBuffer, 0.5));
    src.stop(now + rumbleDur + 0.04);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      env.disconnect();
    };

    // Occasional distant tram double-ding (soft damped partials).
    if (Math.random() < 0.65) {
      for (let hit = 0; hit < 2; hit++) {
        const t0 = now + 0.55 + hit * 0.2;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = 988; // B5 soft bell
        const bellEnv = ctx.createGain();
        bellEnv.gain.setValueAtTime(0.0001, t0);
        bellEnv.gain.linearRampToValueAtTime(0.022, t0 + 0.006);
        bellEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.38);

        osc.connect(bellEnv);
        bellEnv.connect(thenBedSourceBus);
        osc.start(t0);
        osc.stop(t0 + 0.4);
        osc.onended = () => {
          osc.disconnect();
          bellEnv.disconnect();
        };
      }
    }
  }

  /**
   * Triggers a calm, muted two-note Merrow Civil Authority PA chime into the NOW bed.
   * Tasteful and mundane (no sirens, no sweeping whines).
   */
  function triggerDistantPaTone() {
    if (!ctx || ctx.state !== 'running' || !nowBedSourceBus) return;
    const now = ctx.currentTime;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 920;
    lp.connect(nowBedSourceBus);

    // Subtle two-note flat chime (A4 -> E4, calm public-address cadence).
    const notes = [440, 329.63];
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.26;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = notes[i];

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.028, t0 + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);

      osc.connect(env);
      env.connect(lp);
      osc.start(t0);
      osc.stop(t0 + 0.45);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
        if (i === notes.length - 1) {
          lp.disconnect();
        }
      };
    }
  }

  function cleanupShiftVoice(voice) {
    if (voice.cleaned) return;
    voice.cleaned = true;
    const idx = activeShiftVoices.indexOf(voice);
    if (idx !== -1) {
      activeShiftVoices.splice(idx, 1);
    }
    try {
      voice.src.disconnect();
    } catch {
      // Ignore already-disconnected nodes.
    }
    try {
      voice.lp.disconnect();
    } catch {
      // Ignore already-disconnected nodes.
    }
    try {
      voice.lowShelf?.disconnect();
    } catch {
      // Ignore already-disconnected nodes.
    }
    try {
      voice.voiceGain.disconnect();
    } catch {
      // Ignore already-disconnected nodes.
    }
  }

  function startShiftSampleVoice(now, to) {
    const shiftImpactBuffer = sampleSpecs.shift.buffer;
    if (!ctx || !shiftImpactBuffer || !shiftBus) return false;

    // Fade any active shift sample voice over 30 ms so rapid shifts never stack into mush.
    for (const voice of activeShiftVoices) {
      if (!voice.stopping) {
        voice.stopping = true;
        const currentGain = Math.max(0.0001, voice.voiceGain.gain.value);
        voice.voiceGain.gain.cancelScheduledValues(now);
        voice.voiceGain.gain.setValueAtTime(currentGain, now);
        voice.voiceGain.gain.linearRampToValueAtTime(0.0001, now + SHIFT_VOICE_FADE_SEC);
        try {
          voice.src.stop(now + SHIFT_VOICE_FADE_SEC + 0.005);
        } catch {
          // Ignore already-stopped sources.
        }
      }
    }

    // Hard cap at MAX_SHIFT_VOICES (2): immediately release oldest voice if needed.
    while (activeShiftVoices.length >= MAX_SHIFT_VOICES) {
      const oldest = activeShiftVoices[0];
      try {
        oldest.src.onended = null;
        oldest.src.stop(now);
      } catch {
        // Ignore already-stopped sources.
      }
      cleanupShiftVoice(oldest);
    }

    const src = ctx.createBufferSource();
    src.buffer = shiftImpactBuffer;

    // Subtle timeline coloration: THEN slightly brighter (~14 kHz), NOW darker (~7 kHz) + low end.
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(to === 0 ? 14000 : 7000, now);
    lp.Q.value = 0.707;

    let lowShelf = null;
    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(1.0, now);

    src.connect(lp);
    if (to === 1) {
      lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.setValueAtTime(140, now);
      lowShelf.gain.setValueAtTime(2.5, now);
      lp.connect(lowShelf);
      lowShelf.connect(voiceGain);
    } else {
      lp.connect(voiceGain);
    }
    voiceGain.connect(shiftBus);

    const voice = {
      src,
      lp,
      lowShelf,
      voiceGain,
      stopping: false,
      cleaned: false,
    };

    activeShiftVoices.push(voice);
    shiftSampleVoiceCount += 1;
    if (activeShiftVoices.length > maxActiveShiftVoices) {
      maxActiveShiftVoices = activeShiftVoices.length;
    }

    src.onended = () => {
      cleanupShiftVoice(voice);
    };

    src.start(now, 0);
    return true;
  }

  /**
   * Plays all audio channels for a timeline shift:
   * 1) Preloaded shift-impact sample immediately at ctx.currentTime (offset 0),
   *    filtered per arrival timeline (THEN 14 kHz lowpass; NOW 7 kHz lowpass + subtle low shelf),
   *    with 30 ms fade-out on rapid re-shifts (max 2 voices)
   * 2) Layered dry sub thump (55 -> 38 Hz over 65 ms, fast exponential decay)
   * 3) Layered 4 ms dry escapement tick (bandpass click at 3.2 kHz)
   * 4) 25 ms equal-power crossfade between THEN and NOW ambience beds
   * Falls back cleanly to sub thump + tick if the sample has not decoded yet.
   */
  function playShift(toTimeline) {
    const to = toTimeline === 1 || toTimeline === 'NOW' ? 1 : 0;
    activeTimeline = to;
    shiftSoundCount += 1;
    lastShiftFilterHz = to === 0 ? 14000 : 7000;

    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const samplePlayed = startShiftSampleVoice(now, to);

    // Short dry sub thump: sine 55 Hz -> 38 Hz over 65 ms (< 70 ms impact, not a sweep).
    {
      const pitchDur = 0.065;
      const envDur = 0.068;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(55, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + pitchDur);

      const env = ctx.createGain();
      const peakGain = samplePlayed ? 0.34 : 0.52;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peakGain, now + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + envDur);

      osc.connect(env);
      env.connect(shiftBus);
      osc.start(now);
      osc.stop(now + envDur + 0.008);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    }

    // 4 ms dry escapement tick (bandpass click at 3.2 kHz) for crisp wrist snap.
    {
      const dur = 0.004;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3200, now);
      bp.Q.value = 5.5;

      const env = ctx.createGain();
      env.gain.setValueAtTime(samplePlayed ? 0.42 : 0.54, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(shiftBus);
      src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.004);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      };
    }

    // 25 ms equal-power crossfade between the two always-running ambience beds.
    if (thenBedGain && nowBedGain) {
      scheduleEqualPowerRamp(thenBedGain.gain, now, to === 0 ? 1.0 : 0.0, XFADE_SECONDS);
      scheduleEqualPowerRamp(nowBedGain.gain, now, to === 1 ? 1.0 : 0.0, XFADE_SECONDS);
    }
  }

  /**
   * Plays the loud, dry shift-denial buzz (campaign 4.4):
   * 110 Hz square buzz for 120 ms layered with a dry bandpass click.
   */
  function playDeny() {
    denySoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;

    // 1. Dry 110 Hz square buzz (120 ms), lightly lowpassed to stay dry and tactile.
    {
      const dur = 0.12;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(110, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1250, now);
      lp.Q.value = 0.9;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.22, now + 0.004);
      env.gain.setValueAtTime(0.20, now + dur - 0.022);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(lp);
      lp.connect(env);
      env.connect(sfxBus);
      osc.start(now);
      osc.stop(now + dur + 0.01);
      osc.onended = () => {
        osc.disconnect();
        lp.disconnect();
        env.disconnect();
      };
    }

    // 2. Dry bandpass click layered at attack (6 ms @ 2.4 kHz).
    {
      const dur = 0.006;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, now);
      bp.Q.value = 4.0;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.36, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(sfxBus);
      src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.004);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      };
    }
  }

  function createPositionalPanner(worldPos) {
    if (!ctx || !ctx.createPanner) return null;
    const panner = ctx.createPanner();
    // Use HRTF on High quality, equalpower (HRTF off) on Low quality.
    panner.panningModel = isLowQuality() ? 'equalpower' : 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 4.0;
    panner.maxDistance = 55.0;
    panner.rolloffFactor = 1.15;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;
    panner.coneOuterGain = 1;

    const px = Number(worldPos?.x) || 0;
    const py = Number(worldPos?.y) || 0;
    const pz = Number(worldPos?.z) || 0;
    const now = ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(px, now);
      panner.positionY.setValueAtTime(py, now);
      panner.positionZ.setValueAtTime(pz, now);
    } else if (panner.setPosition) {
      panner.setPosition(px, py, pz);
    }
    return panner;
  }

  /**
   * Updates the Web Audio spatial listener from the world camera transform.
   */
  function updateListener(pos, forward, up) {
    if (!ctx || !ctx.listener || !pos || !forward) return;
    const listener = ctx.listener;
    const now = ctx.currentTime;
    const ux = up ? up.x : 0;
    const uy = up ? up.y : 1;
    const uz = up ? up.z : 0;

    if (listener.positionX) {
      listener.positionX.setValueAtTime(pos.x, now);
      listener.positionY.setValueAtTime(pos.y, now);
      listener.positionZ.setValueAtTime(pos.z, now);
    } else if (listener.setPosition) {
      listener.setPosition(pos.x, pos.y, pos.z);
    }

    if (listener.forwardX) {
      listener.forwardX.setValueAtTime(forward.x, now);
      listener.forwardY.setValueAtTime(forward.y, now);
      listener.forwardZ.setValueAtTime(forward.z, now);
      listener.upX.setValueAtTime(ux, now);
      listener.upY.setValueAtTime(uy, now);
      listener.upZ.setValueAtTime(uz, now);
    } else if (listener.setOrientation) {
      listener.setOrientation(forward.x, forward.y, forward.z, ux, uy, uz);
    }
  }

  function cleanupPooledVoice(pool, voice) {
    if (voice.cleaned) return;
    voice.cleaned = true;
    const idx = pool.indexOf(voice);
    if (idx !== -1) {
      pool.splice(idx, 1);
    }
    for (const node of voice.nodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore already-disconnected nodes.
      }
    }
  }

  function enforceVoiceCap(pool, maxVoices, now) {
    while (pool.length >= maxVoices) {
      const oldest = pool[0];
      try {
        oldest.src.onended = null;
        oldest.src.stop(now);
      } catch {
        // Ignore already-stopped sources.
      }
      cleanupPooledVoice(pool, oldest);
    }
  }

  /**
   * Plays the designed Sexton-45 gunshot sample (`public/assets/audio/smg-shot.mp3`):
   * - Starts immediately at `ctx.currentTime` with offset 0 (frame-0 transient matches muzzle flash)
   * - Slight random playbackRate in [0.97, 1.03], voice cap 6
   * - Subtle low sub-thump reinforcement only when clean (keeps sample crisp and un-muddied)
   */
  function playGunshot({ timeline = activeTimeline } = {}) {
    shotSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const gunBuffer = sampleSpecs.smgShot.buffer;

    if (gunBuffer) {
      enforceVoiceCap(activeGunVoices, MAX_GUN_VOICES, now);

      const src = ctx.createBufferSource();
      src.buffer = gunBuffer;
      src.playbackRate.setValueAtTime(0.97 + Math.random() * 0.06, now);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(1.15, now);

      src.connect(voiceGain);
      voiceGain.connect(sfxBus);

      const voice = {
        src,
        nodes: [src, voiceGain],
        cleaned: false,
      };
      activeGunVoices.push(voice);
      gunSampleVoiceCount += 1;
      if (activeGunVoices.length > maxActiveGunVoices) {
        maxActiveGunVoices = activeGunVoices.length;
      }

      src.onended = () => {
        cleanupPooledVoice(activeGunVoices, voice);
      };
      src.start(now, 0);
      return;
    }

    // Minimal dry transient fallback only if sample has not finished decoding.
    const dur = 0.045;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(timeline === 1 ? 820 : 960, now);
    bp.Q.value = 0.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.28, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(sfxBus);
    src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.005);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      env.disconnect();
    };
  }

  /**
   * Plays `body-hit.mp3` for enemy body impacts, and a louder, brighter variant
   * (`playbackRate` 1.12 plus a crisp metallic tick) for headshots.
   */
  function playBodyHit(isHead = false) {
    bodyHitSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const hitBuffer = sampleSpecs.bodyHit.buffer;

    if (hitBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = hitBuffer;
      const rate = isHead ? 1.12 + (Math.random() - 0.5) * 0.02 : 0.97 + Math.random() * 0.06;
      src.playbackRate.setValueAtTime(rate, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(isHead ? 1.12 : 0.78, now);

      if (isHead) {
        const shelf = ctx.createBiquadFilter();
        shelf.type = 'highshelf';
        shelf.frequency.setValueAtTime(2600, now);
        shelf.gain.setValueAtTime(4.0, now);
        src.connect(shelf);
        shelf.connect(gain);
        gain.connect(sfxBus);
        src.onended = () => {
          src.disconnect();
          shelf.disconnect();
          gain.disconnect();
        };
      } else {
        src.connect(gain);
        gain.connect(sfxBus);
        src.onended = () => {
          src.disconnect();
          gain.disconnect();
        };
      }

      bodyHitSampleVoiceCount += 1;
      src.start(now, 0);
    }

    // Crisp headshot confirmation tick (static bandpass click, no sweep).
    if (isHead && whiteNoiseBuffer) {
      const dur = 0.009;
      const tickSrc = ctx.createBufferSource();
      tickSrc.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3600, now);
      bp.Q.value = 4.2;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.28, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      tickSrc.connect(bp);
      bp.connect(env);
      env.connect(sfxBus);
      tickSrc.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.004);
      tickSrc.onended = () => {
        tickSrc.disconnect();
        bp.disconnect();
        env.disconnect();
      };
    }
  }

  /**
   * Plays positional enemy fire (`public/assets/audio/enemy-shot.mp3`) through a
   * Web Audio PannerNode (HRTF on High, equalpower on Low).
   */
  function playEnemyShot(worldPos, { timeline = activeTimeline } = {}) {
    enemyShotSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const enemyBuffer = sampleSpecs.enemyShot.buffer;
    const panner = createPositionalPanner(worldPos);

    if (enemyBuffer) {
      enforceVoiceCap(activeEnemyShotVoices, MAX_ENEMY_SHOT_VOICES, now);

      const src = ctx.createBufferSource();
      src.buffer = enemyBuffer;
      src.playbackRate.setValueAtTime(0.95 + Math.random() * 0.1, now);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(timeline === 1 ? 0.92 : 0.86, now);

      const nodes = [src, voiceGain];
      src.connect(voiceGain);
      if (panner) {
        voiceGain.connect(panner);
        panner.connect(sfxBus);
        nodes.push(panner);
      } else {
        voiceGain.connect(sfxBus);
      }

      const voice = { src, nodes, cleaned: false };
      activeEnemyShotVoices.push(voice);
      enemyShotSampleVoiceCount += 1;

      src.onended = () => {
        cleanupPooledVoice(activeEnemyShotVoices, voice);
      };
      src.start(now, 0);
      return;
    }

    // Clean dry click fallback if sample hasn't decoded yet.
    const dur = 0.035;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, now);
    bp.Q.value = 1.2;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.24, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(env);
    if (panner) {
      env.connect(panner);
      panner.connect(sfxBus);
    } else {
      env.connect(sfxBus);
    }
    src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.004);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      env.disconnect();
      panner?.disconnect();
    };
  }

  /**
   * Short positional mechanical weapon-ready telegraph cue (bolt clack + safety click).
   * Grounded and dry: no sirens, no sweeps.
   */
  function playEnemyTelegraph(worldPos) {
    telegraphSoundCount += 1;
    if (!unlock() || !ctx || !whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    const panner = createPositionalPanner(worldPos);
    const outNode = panner || sfxBus;
    if (panner) {
      panner.connect(sfxBus);
    }

    const clicks = [
      { delay: 0.0, freq: 2150, q: 4.5, dur: 0.012, amp: 0.24 },
      { delay: 0.055, freq: 3100, q: 5.0, dur: 0.01, amp: 0.28 },
    ];

    for (let i = 0; i < clicks.length; i++) {
      const c = clicks[i];
      const t0 = now + c.delay;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(c.freq, t0);
      bp.Q.value = c.q;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(c.amp, t0 + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + c.dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(outNode);
      src.start(t0, randomNoiseOffset(whiteNoiseBuffer, c.dur), c.dur + 0.004);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
        if (i === clicks.length - 1) {
          panner?.disconnect();
        }
      };
    }
  }

  /**
   * Plays a grounded, low-end chest impact thud when the player takes damage.
   */
  function playPlayerHurt(amount = 10) {
    playerHurtSoundCount += 1;
    if (!unlock() || !ctx || !whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    const scale = clamp(amount / 20, 0.5, 1.35);

    const dur = 0.075;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.28 * scale, now + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(env);
    env.connect(sfxBus);
    osc.start(now);
    osc.stop(now + dur + 0.01);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  /**
   * Plays a crisp dry-fire trigger/hammer click at 0 magazine rounds.
   */
  function playDryClick() {
    dryClickCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;

    // Metallic sear click (bandpass noise burst, 9 ms).
    {
      const dur = 0.009;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2650, now);
      bp.Q.value = 4.5;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.24, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(sfxBus);
      src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.004);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      };
    }

    // Subtle receiver tap (7 ms ping).
    {
      const dur = 0.007;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1420, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.11, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(env);
      env.connect(sfxBus);
      osc.start(now);
      osc.stop(now + dur + 0.005);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    }
  }

  /**
   * Plays a crisp steel range-plate ring on target hit (static metallic partials,
   * quiet and well-mixed, no sweeping whines).
   */
  function playTargetHit(isHead = false) {
    targetHitSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const jitter = 0.985 + Math.random() * 0.03;

    // Brief steel impact clack (8 ms).
    {
      const dur = 0.008;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isHead ? 3600 : 2800, now);
      bp.Q.value = 3.2;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.18, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(sfxBus);
      src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.004);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      };
    }

    // Inharmonic steel plate partials.
    const partials = isHead
      ? [
          { freq: 1520 * jitter, amp: 0.11, dur: 0.30 },
          { freq: 2390 * jitter, amp: 0.065, dur: 0.21 },
          { freq: 3420 * jitter, amp: 0.035, dur: 0.13 },
        ]
      : [
          { freq: 1120 * jitter, amp: 0.11, dur: 0.26 },
          { freq: 1790 * jitter, amp: 0.06, dur: 0.18 },
          { freq: 2680 * jitter, amp: 0.032, dur: 0.11 },
        ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.amp, now + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + p.dur);

      osc.connect(env);
      env.connect(sfxBus);
      osc.start(now);
      osc.stop(now + p.dur + 0.01);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    }
  }

  /**
   * Plays compact mechanical foley synchronized to authored viewmodel reload beats.
   */
  function playReloadBeat(eventName) {
    reloadBeatSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const profiles = {
      mag_release: { freq: 2400, q: 4.0, dur: 0.018, amp: 0.14, tone: 980 },
      mag_out: { freq: 1100, q: 1.8, dur: 0.048, amp: 0.13, tone: 420 },
      mag_in: { freq: 1550, q: 2.6, dur: 0.036, amp: 0.19, tone: 580 },
      bolt_pull: { freq: 1900, q: 2.4, dur: 0.052, amp: 0.15, tone: 760 },
      bolt_release: { freq: 2250, q: 3.4, dur: 0.032, amp: 0.21, tone: 1180 },
    };
    const cfg = profiles[eventName] || profiles.mag_release;

    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(cfg.freq, now);
    bp.Q.value = cfg.q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(cfg.amp, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + cfg.dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(sfxBus);
    src.start(now, randomNoiseOffset(whiteNoiseBuffer, cfg.dur), cfg.dur + 0.006);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      env.disconnect();
    };

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(cfg.tone, now);
    const toneEnv = ctx.createGain();
    toneEnv.gain.setValueAtTime(0.07, now);
    toneEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);

    osc.connect(toneEnv);
    toneEnv.connect(sfxBus);
    osc.start(now);
    osc.stop(now + 0.022);
    osc.onended = () => {
      osc.disconnect();
      toneEnv.disconnect();
    };
  }

  /**
   * Snap ambience beds without playing shift SFX (used for silent debug timeline jumps).
   */
  function setTimelineImmediate(timeline) {
    const next = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    activeTimeline = next;
    if (!ctx || !thenBedGain || !nowBedGain) return;
    const now = ctx.currentTime;
    scheduleEqualPowerRamp(thenBedGain.gain, now, next === 0 ? 1.0 : 0.0, XFADE_SECONDS);
    scheduleEqualPowerRamp(nowBedGain.gain, now, next === 1 ? 1.0 : 0.0, XFADE_SECONDS);
  }

  /**
   * Momentary duck hook reserved for the adaptive music bus (campaign 4.2 & 13.6).
   */
  function duck(amount = 0.15) {
    lastDuckAmount = clamp(amount, 0, 1);
  }

  /**
   * Steps ambient one-shot event timers (distant gulls, tram, PA tone).
   * Both beds continue generating their ambient details even while crossfaded out.
   */
  function tick(dt) {
    if (disposed || dt <= 0) return;
    if (!ctx || ctx.state !== 'running') return;

    // Synthesized gull calls are disabled: their pitch glides read as a wailing sweep.

    tramCooldown -= dt;
    if (tramCooldown <= 0) {
      triggerDistantTram();
      tramCooldown = 9.0 + Math.random() * 8.0;
    }

    paCooldown -= dt;
    if (paCooldown <= 0) {
      triggerDistantPaTone();
      paCooldown = 10.0 + Math.random() * 8.0;
    }
  }

  function getState() {
    const shiftImpactBuffer = sampleSpecs.shift.buffer;
    const smgShotBuffer = sampleSpecs.smgShot.buffer;
    const bodyHitBuffer = sampleSpecs.bodyHit.buffer;
    const enemyShotBuffer = sampleSpecs.enemyShot.buffer;
    return {
      initialized,
      contextState: ctx ? ctx.state : 'uninitialized',
      activeTimeline,
      thenBedGain: thenBedGain ? Number(thenBedGain.gain.value.toFixed(3)) : activeTimeline === 0 ? 1 : 0,
      nowBedGain: nowBedGain ? Number(nowBedGain.gain.value.toFixed(3)) : activeTimeline === 1 ? 1 : 0,
      shiftSampleLoaded: Boolean(shiftImpactBuffer),
      shiftSampleDuration: shiftImpactBuffer ? Number(shiftImpactBuffer.duration.toFixed(4)) : 0,
      shiftSampleVoiceCount,
      activeShiftVoices: activeShiftVoices.length,
      maxActiveShiftVoices,
      gunSampleLoaded: Boolean(smgShotBuffer),
      gunSampleDuration: smgShotBuffer ? Number(smgShotBuffer.duration.toFixed(4)) : 0,
      gunSampleVoiceCount,
      activeGunVoices: activeGunVoices.length,
      maxActiveGunVoices,
      bodyHitSampleLoaded: Boolean(bodyHitBuffer),
      enemyShotSampleLoaded: Boolean(enemyShotBuffer),
      hrtfEnabled: !isLowQuality(),
      shiftSoundCount,
      denySoundCount,
      shotSoundCount,
      dryClickCount,
      targetHitSoundCount,
      bodyHitSoundCount,
      bodyHitSampleVoiceCount,
      enemyShotSoundCount,
      enemyShotSampleVoiceCount,
      telegraphSoundCount,
      playerHurtSoundCount,
      reloadBeatSoundCount,
      lastShiftFilterHz,
      lastDuckAmount,
    };
  }

  function dispose() {
    disposed = true;
    while (activeShiftVoices.length > 0) {
      const voice = activeShiftVoices[0];
      try {
        voice.src.onended = null;
        voice.src.stop();
      } catch {
        // Ignore already-stopped voices.
      }
      cleanupShiftVoice(voice);
    }
    for (const pool of [activeGunVoices, activeEnemyShotVoices]) {
      while (pool.length > 0) {
        const voice = pool[0];
        try {
          voice.src.onended = null;
          voice.src.stop();
        } catch {
          // Ignore already-stopped voices.
        }
        cleanupPooledVoice(pool, voice);
      }
    }
    for (const node of continuousNodes) {
      try {
        node.stop();
      } catch {
        // Ignore already-stopped nodes.
      }
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
    continuousNodes.length = 0;
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
    initialized = false;
  }

  return {
    preload,
    unlock,
    updateListener,
    playShift,
    playDeny,
    playGunshot,
    playDryClick,
    playTargetHit,
    playBodyHit,
    playEnemyShot,
    playEnemyTelegraph,
    playPlayerHurt,
    playReloadBeat,
    setTimelineImmediate,
    duck,
    tick,
    getState,
    dispose,
  };
}
