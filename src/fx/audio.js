import { clamp } from '../core/math.js';

// Equal-power 25 ms crossfade curve points (cos/sin at 0, 1/4, 1/2, 3/4, 1).
const XFADE_SECONDS = 0.025;
const XFADE_STEPS = 4;
const XFADE_IN_GAIN = [0.0, 0.3827, 0.7071, 0.9239, 1.0];
const XFADE_OUT_GAIN = [1.0, 0.9239, 0.7071, 0.3827, 0.0];

// Subtle, tasteful mix levels (no harsh sirens or sweeping whines).
const MASTER_GAIN = 0.58;
const SFX_GAIN = 0.62;
const AMBIENCE_BUS_GAIN = 0.24;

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
 * Procedural Web Audio engine for SECOND HAND (campaign sections 4.2, 4.4, 13.3):
 * - Shift transient: 15 ms highpass noise (6 -> 3 kHz) + 4 ms 3.2 kHz escapement tick
 * - Arrival tones: THEN E5 sweep up (659 -> 698 Hz), NOW A4 sweep down (466 -> 440 Hz), 140 ms
 * - Sub thump: 80 -> 40 Hz (90 ms)
 * - Tail: 250 ms lowpassed snapshot tapped directly from the departed ambience bed
 * - Two always-running ambience beds (THEN harbour air/gulls/tram; NOW scrubber/vents/PA tone)
 *   swapped with a 25 ms equal-power crossfade
 * - Denial: dry 110 Hz square buzz (120 ms) + bandpass click
 */
export function createAudioEngine({ initialTimeline = 0 } = {}) {
  let ctx = null;
  let masterGain = null;
  let limiter = null;
  let sfxBus = null;
  let ambienceBus = null;

  // Dual always-running ambience beds + pre-fader taps for the 250 ms departed-timeline tail.
  let thenBedSourceBus = null;
  let nowBedSourceBus = null;
  let thenBedGain = null;
  let nowBedGain = null;
  let thenTailGain = null;
  let nowTailGain = null;
  let tailFilter = null;

  let whiteNoiseBuffer = null;
  let pinkNoiseBuffer = null;

  let activeTimeline = initialTimeline === 1 ? 1 : 0;
  let initialized = false;
  let disposed = false;

  // Periodic ambient one-shot timers (gulls, distant tram, distant PA chime).
  let gullCooldown = 3.5;
  let tramCooldown = 6.5;
  let paCooldown = 5.5;

  // Telemetry counters for verification and debugging.
  let shiftSoundCount = 0;
  let denySoundCount = 0;
  let shotSoundCount = 0;
  let dryClickCount = 0;
  let targetHitSoundCount = 0;
  let reloadBeatSoundCount = 0;
  let lastShiftTone = null;
  let lastDuckAmount = 0;

  const continuousNodes = [];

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

    // Master bus -> gentle dynamics limiter -> destination.
    masterGain = ctx.createGain();
    masterGain.gain.value = MASTER_GAIN;

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 10;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.08;

    masterGain.connect(limiter);
    limiter.connect(ctx.destination);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_GAIN;
    sfxBus.connect(masterGain);

    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = AMBIENCE_BUS_GAIN;
    ambienceBus.connect(masterGain);

    // Shared lowpass tail filter fed by whichever bed was just departed.
    tailFilter = ctx.createBiquadFilter();
    tailFilter.type = 'lowpass';
    tailFilter.frequency.value = 520;
    tailFilter.Q.value = 0.8;
    tailFilter.connect(ambienceBus);

    buildThenAmbienceBed();
    buildNowAmbienceBed();

    // Set initial bed gains without a fade pop.
    const now = ctx.currentTime;
    thenBedGain.gain.setValueAtTime(activeTimeline === 0 ? 1.0 : 0.0, now);
    nowBedGain.gain.setValueAtTime(activeTimeline === 1 ? 1.0 : 0.0, now);

    initialized = true;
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

    // Pre-fader tail send (opened for 250 ms when leaving THEN).
    thenTailGain = ctx.createGain();
    thenTailGain.gain.value = 0.0;
    thenBedSourceBus.connect(thenTailGain);
    thenTailGain.connect(tailFilter);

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
    breezeLfo.connect(breezeDepth);
    breezeDepth.connect(airFilter.frequency);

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

    // Pre-fader tail send (opened for 250 ms when leaving NOW).
    nowTailGain = ctx.createGain();
    nowTailGain.gain.value = 0.0;
    nowBedSourceBus.connect(nowTailGain);
    nowTailGain.connect(tailFilter);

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

  /**
   * Plays all procedural audio channels for a timeline shift (campaign 4.2):
   * 1) 15 ms highpass noise transient (6 -> 3 kHz), zero delay
   * 2) 4 ms dry escapement tick (bandpass click at 3.2 kHz), zero delay
   * 3) Arrival tone: THEN E5 sweep (659 -> 698 Hz) or NOW A4 sweep (466 -> 440 Hz), 140 ms
   * 4) Sub thump: 80 -> 40 Hz (90 ms)
   * 5) 250 ms lowpassed snapshot tail of the departed timeline
   * 6) 25 ms equal-power crossfade between THEN and NOW ambience beds
   */
  function playShift(toTimeline) {
    const to = toTimeline === 1 || toTimeline === 'NOW' ? 1 : 0;
    const from = activeTimeline;
    activeTimeline = to;
    shiftSoundCount += 1;
    lastShiftTone = to === 0 ? 'E5(659->698)' : 'A4(466->440)';

    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;

    // 1. 15 ms highpass noise transient (6 -> 3 kHz) at ctx.currentTime (no delay).
    {
      const dur = 0.015;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6000, now);
      hp.frequency.exponentialRampToValueAtTime(3000, now + dur);
      hp.Q.value = 0.8;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.24, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(hp);
      hp.connect(env);
      env.connect(sfxBus);
      src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.005);
      src.onended = () => {
        src.disconnect();
        hp.disconnect();
        env.disconnect();
      };
    }

    // 2. 4 ms dry escapement tick (bandpass click at 3.2 kHz), layered on the transient.
    {
      const dur = 0.004;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3200, now);
      bp.Q.value = 5.5;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.42, now);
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

    // 3. Arrival tone: THEN E5 sweep up (659 -> 698 Hz) / NOW A4 sweep down (466 -> 440 Hz), 140 ms.
    {
      const dur = 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      if (to === 0) {
        osc.frequency.setValueAtTime(659, now);
        osc.frequency.exponentialRampToValueAtTime(698, now + dur);
      } else {
        osc.frequency.setValueAtTime(466, now);
        osc.frequency.exponentialRampToValueAtTime(440, now + dur);
      }

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.16, now + 0.008);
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

    // 4. Sub thump: 80 -> 40 Hz over 90 ms.
    {
      const dur = 0.09;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(80, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.28, now + 0.005);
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

    // 5. 250 ms lowpassed snapshot tail of the timeline we just left.
    if (thenTailGain && nowTailGain && tailFilter) {
      const departedGain = from === 0 ? thenTailGain : nowTailGain;
      const arrivingTail = from === 0 ? nowTailGain : thenTailGain;

      // Quiet the opposite tail send if spamming rapidly.
      arrivingTail.gain.cancelScheduledValues(now);
      arrivingTail.gain.setValueAtTime(0.0, now);

      tailFilter.frequency.cancelScheduledValues(now);
      tailFilter.frequency.setValueAtTime(from === 0 ? 680 : 540, now);
      tailFilter.frequency.exponentialRampToValueAtTime(220, now + 0.25);

      departedGain.gain.cancelScheduledValues(now);
      departedGain.gain.setValueAtTime(0.55, now);
      departedGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
      departedGain.gain.setValueAtTime(0.0, now + 0.255);
    }

    // 6. 25 ms equal-power crossfade between the two always-running ambience beds.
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

  /**
   * Plays a grounded, weighty Sexton-45 gunshot:
   * 1) Sharp high-frequency transient crack (14 ms)
   * 2) Mid-body mechanical punch (65 ms)
   * 3) Low chest thump (80 ms)
   * 4) Short acoustic tail (darker enclosed tail in NOW, drier open air in THEN)
   */
  function playGunshot({ timeline = activeTimeline } = {}) {
    shotSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const isNow = timeline === 1 || timeline === 'NOW';
    const pitchJitter = 0.96 + Math.random() * 0.08;

    // 1. Sharp transient crack (14 ms highpassed white noise).
    {
      const dur = 0.014;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200 * pitchJitter, now);
      hp.Q.value = 0.7;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.24, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(hp);
      hp.connect(env);
      env.connect(sfxBus);
      src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.004);
      src.onended = () => {
        src.disconnect();
        hp.disconnect();
        env.disconnect();
      };
    }

    // 2. Mid body punch (65 ms bandpass noise bark).
    {
      const dur = 0.065;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(860 * pitchJitter, now);
      bp.frequency.exponentialRampToValueAtTime(340 * pitchJitter, now + dur);
      bp.Q.value = 0.95;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.32, now + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(sfxBus);
      src.start(now, randomNoiseOffset(whiteNoiseBuffer, dur), dur + 0.006);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      };
    }

    // 3. Low thump (80 ms punchy sub drop 150 -> 46 Hz).
    {
      const dur = 0.082;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(46, now + dur);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(360, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.30, now + 0.004);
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

    // 4. Short acoustic tail (165 ms open THEN, 225 ms enclosed NOW concrete decay).
    {
      const dur = isNow ? 0.225 : 0.165;
      const src = ctx.createBufferSource();
      src.buffer = pinkNoiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isNow ? 960 : 1250, now);
      lp.frequency.exponentialRampToValueAtTime(isNow ? 260 : 380, now + dur);
      lp.Q.value = isNow ? 1.1 : 0.7;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now + 0.012);
      env.gain.linearRampToValueAtTime(isNow ? 0.13 : 0.095, now + 0.024);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(lp);
      lp.connect(env);
      env.connect(sfxBus);
      src.start(now, randomNoiseOffset(pinkNoiseBuffer, dur), dur + 0.01);
      src.onended = () => {
        src.disconnect();
        lp.disconnect();
        env.disconnect();
      };
    }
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

    gullCooldown -= dt;
    if (gullCooldown <= 0) {
      triggerDistantGull();
      gullCooldown = 5.5 + Math.random() * 6.5;
    }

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
    return {
      initialized,
      contextState: ctx ? ctx.state : 'uninitialized',
      activeTimeline,
      thenBedGain: thenBedGain ? Number(thenBedGain.gain.value.toFixed(3)) : activeTimeline === 0 ? 1 : 0,
      nowBedGain: nowBedGain ? Number(nowBedGain.gain.value.toFixed(3)) : activeTimeline === 1 ? 1 : 0,
      shiftSoundCount,
      denySoundCount,
      shotSoundCount,
      dryClickCount,
      targetHitSoundCount,
      reloadBeatSoundCount,
      lastShiftTone,
      lastDuckAmount,
    };
  }

  function dispose() {
    disposed = true;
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
    unlock,
    playShift,
    playDeny,
    playGunshot,
    playDryClick,
    playTargetHit,
    playReloadBeat,
    setTimelineImmediate,
    duck,
    tick,
    getState,
    dispose,
  };
}
