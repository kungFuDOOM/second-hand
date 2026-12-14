import { clamp } from '../core/math.js';
import { createMusicMixer } from './music.js';

// Equal-power 25 ms crossfade curve points (cos/sin at 0, 1/4, 1/2, 3/4, 1).
const XFADE_SECONDS = 0.025;
const XFADE_STEPS = 4;
const XFADE_IN_GAIN = [0.0, 0.3827, 0.7071, 0.9239, 1.0];
const XFADE_OUT_GAIN = [1.0, 0.9239, 0.7071, 0.3827, 0.0];

// Bus mix levels routed into unity master -> gentle master limiter (no clipping).
const MASTER_GAIN = 1.0;
const RETURN_FADE_TC = 0.03; // master fade-up time constant when the page is shown again
const SHIFT_BUS_GAIN = 0.5; // ~ -6 dB under full scale (dry & full, bypasses world slow-mo filter)
const SFX_GAIN = 0.36;
const GUN_SAMPLE_GAIN = 0.8; // low body trimmed so the bright crack sets the peak
const GUN_CRACK_LEVEL = 1.8; // crack sets the shot peak; higher values pushed peaks past -3 dBFS
const WORLD_SFX_GAIN = 0.36; // world SFX routed through worldBus (enemy shots, impacts, hurt)
const AMBIENCE_BUS_GAIN = 0.55; // quiet designed loops (already mastered around -25 dB RMS)
const THEN_BED_GAIN = 0.32; // amb-then trimmed so its peaks sit well under gunshots
const AMBIENCE_HIGHPASS_HZ = 140; // no rumble or drone in the ambience
const AMBIENCE_DUCK = 0.56; // about -5 dB during fights and under voice lines
const AUDIO_VERSION = '43'; // cache buster for unhashed audio files

const WORLD_LP_NORMAL_HZ = 20000;
const WORLD_LP_SLOW_HZ = 900;
const WORLD_RATE_NORMAL = 1.0;
const WORLD_RATE_SLOW = 0.85;

const MAX_SHIFT_VOICES = 2;
const SHIFT_VOICE_FADE_SEC = 0.03;
const MAX_GUN_VOICES = 6;
const MAX_ENEMY_SHOT_VOICES = 8;
const MAX_BODY_HIT_VOICES = 6;
const MAX_RELOAD_VOICES = 4;

const BASE_URL = import.meta.env.BASE_URL || '/';

function assetUrl(relativePath) {
  return `${BASE_URL}${relativePath.replace(/^\/+/, '')}?v=${AUDIO_VERSION}`;
}

const SHIFT_IMPACT_URL = assetUrl('assets/audio/shift-impact.mp3');
const SMG_SHOT_URL = assetUrl('assets/audio/smg-shot.mp3');
const BODY_HIT_URL = assetUrl('assets/audio/body-hit.mp3');
const ENEMY_SHOT_URL = assetUrl('assets/audio/enemy-shot.mp3');
const AMB_THEN_URL = assetUrl('assets/audio/amb-then.mp3');
const RELOAD_MAG_OUT_URL = assetUrl('assets/audio/reload-mag-out.mp3');
const RELOAD_MAG_IN_URL = assetUrl('assets/audio/reload-mag-in.mp3');
const RELOAD_BOLT_URL = assetUrl('assets/audio/reload-bolt.mp3');

/**
 * Older iOS (no navigator.audioSession): a looping silent media element, started from a gesture,
 * moves the page to the playback session so the ringer switch does not mute Web Audio.
 * Null everywhere else.
 */
function createSilentLoop() {
  if (typeof navigator === 'undefined' || navigator.audioSession) return null;
  const ua = navigator.userAgent || '';
  if (!/iPhone|iPad|iPod/.test(ua) && !(/Macintosh/.test(ua) && 'ontouchend' in window)) return null;

  // Half a second of 8 kHz 8-bit mono silence.
  const samples = 4000;
  const header = new DataView(new ArrayBuffer(44));
  const text = (at, s) => [...s].forEach((c, i) => header.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  header.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, 8000, true);
  header.setUint32(28, 8000, true);
  header.setUint16(32, 1, true);
  header.setUint16(34, 8, true);
  text(36, 'data');
  header.setUint32(40, samples, true);
  const bytes = String.fromCharCode(...new Uint8Array(header.buffer)) + '\x80'.repeat(samples);

  const el = new Audio(`data:audio/wav;base64,${btoa(bytes)}`);
  el.loop = true;
  el.setAttribute('playsinline', '');
  return {
    // Rejected outside a gesture; the next one tries again.
    play: () => el.paused && el.play()?.catch(() => {}),
    stop: () => el.pause(),
    isPaused: () => el.paused,
  };
}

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
 * - Shift impact: preloaded `shift-impact.mp3` played dry & full on `shiftBus` at offset 0
 *   through a subtle timeline filter (THEN ~14 kHz; NOW ~7 kHz + low shelf), layered with
 *   a short dry sub thump (55 -> 38 Hz over 65 ms) and a 4 ms escapement tick
 * - Surge exit cue: crisp dry escapement tock on `shiftBus` at 0.5 s surge end, plus a softer
 *   tick when the 0.18 s lockout clears
 * - World bus (`worldBus -> worldLowpass -> masterGain`): carries the preloaded designed
 *   `amb-then.mp3` and `amb-now.mp3` seamless loops (25 ms equal-power crossfade on shift)
 *   plus enemy sounds and impacts; dips lowpass to ~900 Hz and playbackRate to 0.85 during
 *   the shift time slow, ramping back smoothly with global `timeScale`
 * - Denial: dry 110 Hz square buzz (120 ms) + bandpass click
 */
export function createAudioEngine({ initialTimeline = 0, settings = null } = {}) {
  let ctx = null;
  let masterGain = null;
  let muted = false;
  const mixer = createMusicMixer({ assetUrl, settings });
  const ambienceLevel = () => AMBIENCE_BUS_GAIN * (settings?.state?.ambienceVolume ?? 1);
  const unsubscribeAmbience = settings?.onChange?.((_state, key) => {
    if (key === 'ambienceVolume' && ctx) ambienceBus.gain.setTargetAtTime(ambienceLevel(), ctx.currentTime, 0.02);
  });
  const silentLoop = createSilentLoop();
  let limiter = null;
  let shiftBus = null;
  let sfxBus = null;
  let worldBus = null;
  let worldLowpass = null;
  let worldSfxBus = null;
  let ambienceBus = null;
  let ambienceDuck = null;
  let ambienceDucked = false;

  // Dual always-running designed ambience loops (`amb-then.mp3`, `amb-now.mp3`).
  let thenBedGain = null;
  let nowBedGain = null;
  let ambThenSource = null;

  let whiteNoiseBuffer = null;

  // Preloaded sample bank (shift-impact, smg-shot, body-hit, enemy-shot, amb-then, amb-now, reload foley).
  const sampleSpecs = {
    shift: { url: SHIFT_IMPACT_URL, raw: null, buffer: null, decodePromise: null },
    smgShot: { url: SMG_SHOT_URL, raw: null, buffer: null, decodePromise: null },
    bodyHit: { url: BODY_HIT_URL, raw: null, buffer: null, decodePromise: null },
    enemyShot: { url: ENEMY_SHOT_URL, raw: null, buffer: null, decodePromise: null },
    ambThen: { url: AMB_THEN_URL, raw: null, buffer: null, decodePromise: null },
    reloadMagOut: { url: RELOAD_MAG_OUT_URL, raw: null, buffer: null, decodePromise: null },
    reloadMagIn: { url: RELOAD_MAG_IN_URL, raw: null, buffer: null, decodePromise: null },
    reloadBolt: { url: RELOAD_BOLT_URL, raw: null, buffer: null, decodePromise: null },
  };
  let preloadPromise = null;

  const activeShiftVoices = [];
  const activeGunVoices = [];
  const activeEnemyShotVoices = [];
  const activeBodyHitVoices = [];
  const activeReloadVoices = [];

  // Deterministic LCG for subtle organic reload foley pitch variance (game-feel.md).
  let foleyRngState = 24112650;
  function nextFoleyRand() {
    foleyRngState = (foleyRngState * 1664525 + 1013904223) >>> 0;
    return foleyRngState / 4294967296;
  }

  let activeTimeline = initialTimeline === 1 ? 1 : 0;
  let initialized = false;
  let disposed = false;

  // True from the page being hidden until it is shown again; nothing may sound in between.
  let away = document.hidden;
  let hasRun = false; // the context has been running, so it may resume without a new gesture
  let loopWasPlaying = false;

  // World bus time-slow modulation state.
  let worldLowpassHz = WORLD_LP_NORMAL_HZ;
  let worldPlaybackRate = WORLD_RATE_NORMAL;

  // Telemetry counters for verification and debugging.
  let shiftSoundCount = 0;
  let shiftSampleVoiceCount = 0;
  let maxActiveShiftVoices = 0;
  let denySoundCount = 0;
  let surgeExitTockCount = 0;
  let lockoutTickCount = 0;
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
  let armorPickupSoundCount = 0;
  let doorWarningSoundCount = 0;
  let reloadBeatSoundCount = 0;
  let reloadSampleVoiceCount = 0;
  let reloadMagOutPlayCount = 0;
  let reloadMagInPlayCount = 0;
  let reloadBoltPlayCount = 0;
  let lastShiftFilterHz = null;
  let lastDuckAmount = 0;

  const continuousNodes = [];

  function isLowQuality() {
    return settings?.quality === 'Low';
  }

  // Ambience waits for gameplay: the title screen stays silent apart from UI clicks.
  let ambienceAllowed = false;
  function setAmbienceAllowed(value) {
    ambienceAllowed = Boolean(value);
    if (ambienceAllowed) startAmbienceLoopIfReady('then');
  }

  function startAmbienceLoopIfReady(which) {
    if (!ctx || disposed || !ambienceAllowed) return;
    if (which === 'then') {
      if (ambThenSource || !sampleSpecs.ambThen.buffer || !thenBedGain) return;
      const src = ctx.createBufferSource();
      src.buffer = sampleSpecs.ambThen.buffer;
      src.loop = true;
      src.playbackRate.setValueAtTime(worldPlaybackRate, ctx.currentTime);
      src.connect(thenBedGain);
      src.start(0);
      ambThenSource = src;
      continuousNodes.push(src);
    }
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
          if (key === 'ambThen') startAmbienceLoopIfReady('then');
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
    if (entry.buffer) {
      if (key === 'ambThen') startAmbienceLoopIfReady('then');
      return true;
    }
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
   * Fetches and decodes all combat, shift, and ambience audio samples once at boot
   * so every sound starts immediately at ctx.currentTime with zero fetch latency.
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
      loadSample('ambThen'),
      loadSample('reloadMagOut'),
      loadSample('reloadMagIn'),
      loadSample('reloadBolt'),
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

  // iOS 16.4+: 'playback' plays even with the ringer switch on silent, but also in the background.
  function setSession(type) {
    try {
      if (navigator.audioSession) navigator.audioSession.type = type;
    } catch {
      // Not settable here; keep the default session.
    }
  }

  function leave() {
    if (away || disposed) return;
    away = true;
    loopWasPlaying = Boolean(silentLoop && !silentLoop.isPaused());
    silentLoop?.stop();
    // Suspended at once, with no fade first: iOS may freeze the page before a timer fires.
    if (ctx) {
      hasRun ||= ctx.state === 'running';
      ctx.suspend().catch(() => {});
    }
    setSession('auto');
  }

  function comeBack() {
    if (!away || disposed || document.hidden) return;
    away = false;
    if (!ctx) return;
    setSession('playback');
    if (loopWasPlaying) silentLoop.play();
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(0, now);
    masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, now, RETURN_FADE_TC);
    setTimelineImmediate(activeTimeline);
    // Whatever ctx.state says: the suspend from leave() may still be pending.
    if (hasRun) ctx.resume().catch(() => {});
  }

  const onVisibility = () => (document.hidden ? leave() : comeBack());
  // Gestures are a fallback for a missed return event. These run before main.js's unlock listeners.
  const RETURN_EVENTS = ['pageshow', 'focus', 'pointerdown', 'touchend', 'keydown'];
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('freeze', leave);
  window.addEventListener('pagehide', leave);
  for (const type of RETURN_EVENTS) window.addEventListener(type, comeBack, true);

  function initGraph() {
    if (initialized || disposed) return Boolean(ctx);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    if (!away) setSession('playback');

    try {
      ctx = new AudioCtx({ latencyHint: 'interactive' });
    } catch {
      return false;
    }
    ctx.addEventListener('statechange', () => {
      hasRun ||= ctx?.state === 'running';
    });
    if (away) ctx.suspend().catch(() => {});

    whiteNoiseBuffer = createWhiteNoiseBuffer(ctx, 2.0);

    // Master bus -> gentle dynamics limiter -> destination so shift hits hard without clipping.
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : MASTER_GAIN;

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 8;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;

    masterGain.connect(limiter);
    limiter.connect(ctx.destination);

    // Dedicated dry shift bus (~ -6 dB under full scale, unaffected by world slow-mo filter).
    shiftBus = ctx.createGain();
    shiftBus.gain.value = SHIFT_BUS_GAIN;
    shiftBus.connect(masterGain);

    // Dry player SFX bus (player gunshots, reload foley, dry click, denial buzz).
    sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_GAIN;
    sfxBus.connect(masterGain);

    // World bus (ambience, enemy sounds, impacts) -> time-slow lowpass filter -> master.
    worldBus = ctx.createGain();
    worldBus.gain.value = 1.0;

    worldLowpass = ctx.createBiquadFilter();
    worldLowpass.type = 'lowpass';
    worldLowpass.frequency.value = worldLowpassHz;
    worldLowpass.Q.value = 0.707;

    worldBus.connect(worldLowpass);
    worldLowpass.connect(masterGain);

    worldSfxBus = ctx.createGain();
    worldSfxBus.gain.value = WORLD_SFX_GAIN;
    worldSfxBus.connect(worldBus);

    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = ambienceLevel();
    // Ambience duck (fights, voice lines) -> highpass -> world.
    ambienceDuck = ctx.createGain();
    ambienceDuck.gain.value = 1;
    const ambienceHighpass = ctx.createBiquadFilter();
    ambienceHighpass.type = 'highpass';
    ambienceHighpass.frequency.value = AMBIENCE_HIGHPASS_HZ;
    ambienceHighpass.Q.value = 0.707;
    ambienceBus.connect(ambienceDuck);
    ambienceDuck.connect(ambienceHighpass);
    ambienceHighpass.connect(worldBus);

    // Dual crossfaded bed gain nodes for `amb-then.mp3` and `amb-now.mp3`.
    thenBedGain = ctx.createGain();
    nowBedGain = ctx.createGain();
    const now = ctx.currentTime;
    thenBedGain.gain.setValueAtTime(activeTimeline === 0 ? THEN_BED_GAIN : 0.0, now);
    nowBedGain.gain.setValueAtTime(activeTimeline === 1 ? 1.0 : 0.0, now);
    thenBedGain.connect(ambienceBus);
    nowBedGain.connect(ambienceBus);

    mixer.attach(ctx, masterGain);

    initialized = true;
    for (const key of Object.keys(sampleSpecs)) {
      if (sampleSpecs[key].buffer) {
        if (key === 'ambThen') startAmbienceLoopIfReady('then');
      } else if (sampleSpecs[key].raw) {
        decodeSample(key);
      }
    }
    return true;
  }

  /**
   * Unlocks / resumes the Web Audio context on user gesture or autoplay-enabled boot.
   * Every sound effect calls this too, so it refuses (and the effect is dropped) while hidden.
   */
  function unlock() {
    if (disposed || away) return false;
    if (!initialized && !initGraph()) return false;
    // Covers 'suspended' and iOS 'interrupted'.
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      ctx.resume().catch(() => {});
    }
    silentLoop?.play();
    startAmbienceLoopIfReady('then');
    mixer.unlock();
    return true;
  }

  function randomNoiseOffset(buffer, sliceDuration) {
    const maxOffset = Math.max(0, buffer.duration - sliceDuration - 0.02);
    return maxOffset > 0 ? Math.random() * maxOffset : 0;
  }

  /**
   * Modulates the world bus lowpass filter (20 kHz -> 900 Hz) and sample voice playbackRate
   * (1.0 -> 0.85) smoothly in lockstep with the global shift `timeScale`.
   * The shift bus itself bypasses this filter and stays dry and full.
   */
  function setTimeScale(scale = 1.0) {
    const s = clamp(Number(scale), 0, 1);
    const slowFactor = s >= 0.999 ? 0.0 : s <= 0.35 ? 1.0 : clamp((1.0 - s) / 0.65, 0, 1);
    worldLowpassHz = WORLD_LP_NORMAL_HZ * Math.pow(WORLD_LP_SLOW_HZ / WORLD_LP_NORMAL_HZ, slowFactor);
    worldPlaybackRate = WORLD_RATE_NORMAL + (WORLD_RATE_SLOW - WORLD_RATE_NORMAL) * slowFactor;

    if (!ctx || disposed) return;
    const now = ctx.currentTime;
    if (worldLowpass) {
      worldLowpass.frequency.setValueAtTime(worldLowpassHz, now);
    }
    if (ambThenSource) {
      ambThenSource.playbackRate.setValueAtTime(worldPlaybackRate, now);
    }
    for (let i = 0; i < activeEnemyShotVoices.length; i++) {
      const v = activeEnemyShotVoices[i];
      if (!v.cleaned && v.src) {
        v.src.playbackRate.setValueAtTime(v.baseRate * worldPlaybackRate, now);
      }
    }
    for (let i = 0; i < activeBodyHitVoices.length; i++) {
      const v = activeBodyHitVoices[i];
      if (!v.cleaned && v.src) {
        v.src.playbackRate.setValueAtTime(v.baseRate * worldPlaybackRate, now);
      }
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

    // 25 ms equal-power crossfade between the two always-running designed ambience loops.
    if (thenBedGain && nowBedGain) {
      scheduleEqualPowerRamp(thenBedGain.gain, now, to === 0 ? THEN_BED_GAIN : 0.0, XFADE_SECONDS);
      scheduleEqualPowerRamp(nowBedGain.gain, now, to === 1 ? 1.0 : 0.0, XFADE_SECONDS);
    }
  }

  /**
   * Plays the crisp, dry escapement tock cue when the 0.5 s shift surge ends
   * (signals the player has fully settled into the new timeline).
   */
  function playSurgeExitTock() {
    surgeExitTockCount += 1;
    if (!unlock() || !ctx || !shiftBus || !whiteNoiseBuffer) return;

    const now = ctx.currentTime;

    // 1. Crisp dry escapement tock click (6 ms bandpass @ 2.15 kHz, Q=6.0).
    {
      const dur = 0.006;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2150, now);
      bp.Q.value = 6.0;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.46, now);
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

    // 2. Short dry mechanical escapement pallet body (11 ms damped triangle @ 1160 Hz).
    {
      const dur = 0.011;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1160, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.18, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(env);
      env.connect(shiftBus);
      osc.start(now);
      osc.stop(now + dur + 0.005);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    }
  }

  /**
   * Plays a softer, crisp dry escapement tick when the 0.18 s shift lockout finishes
   * so the player knows another shift is ready.
   */
  function playLockoutReadyTick() {
    lockoutTickCount += 1;
    if (!unlock() || !ctx || !shiftBus || !whiteNoiseBuffer) return;

    const now = ctx.currentTime;

    // 1. Soft dry tick transient (4 ms bandpass @ 3.8 kHz).
    {
      const dur = 0.004;
      const src = ctx.createBufferSource();
      src.buffer = whiteNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3800, now);
      bp.Q.value = 6.5;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.24, now);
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

    // 2. Subtle high-register spring reset tick (7 ms @ 1720 Hz).
    {
      const dur = 0.007;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1720, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.085, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(env);
      env.connect(shiftBus);
      osc.start(now);
      osc.stop(now + dur + 0.004);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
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
  // Layered gunshot. The shot samples are almost pure low end (the first 100 ms of
  // smg-shot.mp3 is about 0 dB in 20 to 150 Hz and 37 dB down at 2 to 6 kHz), so on small
  // speakers they read as a dull thump. Each shot is built from:
  //   crack  : frame 0 bright snap plus a swept bite just behind it
  //   body   : the recorded sample, high-passed, plus a short low-mid punch
  //   sub    : a tight sine drop for chest weight
  //   mech   : a quiet bolt clack a few ms later
  //   tail   : a short slapback that is longer and darker indoors (NOW) than outdoors (THEN)
  // Every shot varies pitch, filter, level and tail so full auto never sounds like one loop.
  const GUN_BODY_HIGHPASS_HZ = 70; // drop the sub rumble that small speakers cannot play
  const GUN_LAYER_GAIN = 1.0;

  function gunNoise(dest, t, { type, f0, f1 = f0, q = 0.8, peak, dur, attack = 0.0012 }) {
    if (!whiteNoiseBuffer || peak <= 0) return;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(40, f0), t);
    if (Math.abs(f1 - f0) > 1) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(env);
    env.connect(dest);
    src.start(t, randomNoiseOffset(whiteNoiseBuffer, dur + 0.02), dur + 0.01);
    src.onended = () => {
      src.disconnect();
      f.disconnect();
      env.disconnect();
    };
  }

  function gunTone(dest, t, { type = 'sine', f0, f1 = f0, peak, dur, attack = 0.0015 }) {
    if (peak <= 0) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (Math.abs(f1 - f0) > 0.5) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.015);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  let lastShotJitter = 0;
  function playGunLayers(dest, now, { rate, level, timeline, indoor }) {
    // Per-shot variation: never repeat the previous pitch offset closely.
    let jitter = Math.random() * 2 - 1;
    if (Math.abs(jitter - lastShotJitter) < 0.25) jitter = jitter > 0 ? jitter - 0.5 : jitter + 0.5;
    lastShotJitter = jitter;
    const pitch = rate * (1 + jitter * 0.055);
    const tone = 1 + (Math.random() * 2 - 1) * 0.12; // filter colour per shot
    const vol = level * (0.9 + Math.random() * 0.18);
    const pistol = rate > 1.15;

    // Crack: sharp snap, then a bite that sweeps down.
    gunNoise(dest, now, {
      type: 'highpass', f0: (pistol ? 3100 : 2500) * pitch * tone, q: 0.7,
      peak: (pistol ? 1.55 : 1.85) * vol, dur: pistol ? 0.028 : 0.036, attack: 0.0008,
    });
    gunNoise(dest, now + 0.003, {
      type: 'bandpass', f0: (pistol ? 2100 : 1650) * pitch * tone, f1: (pistol ? 1200 : 900) * pitch,
      q: 0.9, peak: 1.35 * vol, dur: pistol ? 0.07 : 0.095,
    });
    // Body: low-mid punch.
    gunTone(dest, now, {
      type: 'triangle', f0: (pistol ? 260 : 205) * pitch, f1: pistol ? 120 : 88,
      peak: 0.62 * vol, dur: pistol ? 0.055 : 0.075,
    });
    gunNoise(dest, now, {
      type: 'bandpass', f0: 520 * tone, f1: 260, q: 0.85, peak: 0.7 * vol, dur: 0.07, attack: 0.002,
    });
    // Sub: tight chest thump.
    gunTone(dest, now, { type: 'sine', f0: pistol ? 120 : 98, f1: pistol ? 58 : 46, peak: 0.55 * vol, dur: 0.085, attack: 0.002 });
    // Mechanical bolt / slide clack just after the report.
    const mechT = now + (pistol ? 0.034 : 0.046) * (0.9 + Math.random() * 0.2);
    gunNoise(dest, mechT, {
      type: 'bandpass', f0: (pistol ? 3600 : 2900) * pitch, f1: 2400 * pitch, q: 4.5,
      peak: 0.32 * vol, dur: 0.028, attack: 0.0008,
    });
    // Tail: early reflection plus a diffuse decay. Indoors is longer, louder and darker.
    const tailGain = (indoor ? 0.5 : 0.3) * vol;
    gunNoise(dest, now + (indoor ? 0.026 : 0.045), {
      type: 'bandpass', f0: indoor ? 1500 : 1900, f1: indoor ? 700 : 1000, q: 1.1,
      peak: tailGain * 0.7, dur: indoor ? 0.09 : 0.06, attack: 0.003,
    });
    gunNoise(dest, now + (indoor ? 0.05 : 0.07), {
      type: 'bandpass', f0: indoor ? 1100 : 1500, f1: indoor ? 320 : 520, q: 0.8,
      peak: tailGain, dur: indoor ? 0.34 : 0.19, attack: 0.006,
    });
    return pitch;
  }

  function playGunshot({ timeline = activeTimeline, rate = 1, weapon = null } = {}) {
    shotSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const gunBuffer = sampleSpecs.smgShot.buffer;
    // NOW (sealed concrete megastructure) rings longer than the open THEN streets.
    const indoor = timeline === 1;
    const dest = sfxBus;

    if (gunBuffer) {
      enforceVoiceCap(activeGunVoices, MAX_GUN_VOICES, now);

      const src = ctx.createBufferSource();
      src.buffer = gunBuffer;
      // The pistol reuses the SMG sample pitched up.
      const pitch = playGunLayers(dest, now, { rate, level: GUN_LAYER_GAIN, timeline, indoor });
      src.playbackRate.setValueAtTime(pitch, now);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(GUN_SAMPLE_GAIN * 0.85, now);

      const bodyHp = ctx.createBiquadFilter();
      bodyHp.type = 'highpass';
      bodyHp.frequency.setValueAtTime(GUN_BODY_HIGHPASS_HZ, now);
      bodyHp.Q.value = 0.707;

      src.connect(bodyHp);
      bodyHp.connect(voiceGain);
      voiceGain.connect(dest);

      const voice = {
        src,
        nodes: [src, bodyHp, voiceGain],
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

    // Sample still decoding: play the synthesized layers alone so the shot still has a report.
    playGunLayers(dest, now, { rate, level: GUN_LAYER_GAIN, timeline, indoor });
  }

  /**
   * Synth helpers for the hit feedback voices ported from the BVS rifle: a filtered noise
   * burst and a pitch swept oscillator, each with an exponential decay and full cleanup.
   */
  function synthBurst(dest, { type = 'lowpass', f0 = 2000, f1 = 200, dur = 0.2, gain = 1, q = 0.8, delay = 0 }) {
    if (!ctx || !whiteNoiseBuffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.start(t, randomNoiseOffset(whiteNoiseBuffer, dur + 0.05), dur + 0.05);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      env.disconnect();
    };
  }

  function synthTone(dest, { type = 'sine', f0 = 440, f1 = f0, dur = 0.15, gain = 0.5, delay = 0 }) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  /** Per voice gain stage so the BVS recipes sit at their original relative levels. */
  function synthOut(level, panner = null, targetBus = null) {
    const out = ctx.createGain();
    out.gain.value = level;
    const bus = targetBus || worldSfxBus || sfxBus;
    if (panner) {
      out.connect(panner);
      panner.connect(bus);
    } else {
      out.connect(bus);
    }
    setTimeout(() => {
      out.disconnect();
      panner?.disconnect();
    }, 1500);
    return out;
  }

  /**
   * Enemy impact feedback. Body hits keep the sampled thud (`body-hit.mp3`) and add the BVS
   * hit tick on top. Headshots use the BVS headshot voice only: a sharp click, a crack, a
   * short bright ring and a knock just behind the rifle transient.
   */
  function playBodyHit(isHead = false) {
    bodyHitSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;

    if (isHead) {
      // Dry player bus: never muffled by the Shift slow-mo world lowpass, and louder than the
      // gunshot so the BVS headshot confirm reads clearly over bursts.
      const o = synthOut(1.35, null, sfxBus);
      synthBurst(o, { type: 'highpass', f0: 7000, f1: 5000, dur: 0.016, gain: 1.0 });
      synthTone(o, { type: 'square', f0: 2600, f1: 1500, dur: 0.022, gain: 0.35 });
      synthBurst(o, { type: 'bandpass', f0: 2800, f1: 1300, dur: 0.065, gain: 1.4, q: 2.5, delay: 0.028 });
      synthTone(o, { type: 'triangle', f0: 3350, f1: 3280, dur: 0.15, gain: 0.48, delay: 0.028 });
      synthTone(o, { f0: 5020, f1: 4960, dur: 0.11, gain: 0.26, delay: 0.028 });
      synthTone(o, { type: 'triangle', f0: 560, f1: 180, dur: 0.08, gain: 0.6, delay: 0.028 });
      return;
    }

    const hitBuffer = sampleSpecs.bodyHit.buffer;
    if (hitBuffer) {
      enforceVoiceCap(activeBodyHitVoices, MAX_BODY_HIT_VOICES, now);

      const src = ctx.createBufferSource();
      src.buffer = hitBuffer;
      const baseRate = 0.97 + Math.random() * 0.06;
      src.playbackRate.setValueAtTime(baseRate * worldPlaybackRate, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.7, now);
      src.connect(gain);
      gain.connect(worldSfxBus || sfxBus);

      const voice = { src, baseRate, nodes: [src, gain], cleaned: false };
      activeBodyHitVoices.push(voice);
      src.onended = () => {
        cleanupPooledVoice(activeBodyHitVoices, voice);
      };

      bodyHitSampleVoiceCount += 1;
      src.start(now, 0);
    }

    const o = synthOut(0.8);
    synthTone(o, { type: 'square', f0: 2300, f1: 1700, dur: 0.045, gain: 0.22 });
    synthBurst(o, { type: 'highpass', f0: 5000, f1: 4000, dur: 0.025, gain: 0.25 });
  }

  /** Kill confirm: two soft rising bell tones (BVS kill chime), just after the hit. */
  function playKillConfirm() {
    if (!unlock() || !ctx) return;
    const o = synthOut(0.9);
    synthTone(o, { type: 'triangle', f0: 880, f1: 860, dur: 0.07, gain: 0.35, delay: 0.05 });
    synthTone(o, { type: 'triangle', f0: 1320, f1: 1280, dur: 0.14, gain: 0.35, delay: 0.12 });
  }

  /** Armor plate pickup: a short metallic clack, then two rising tones. */
  function playArmorPickup() {
    armorPickupSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = synthOut(0.8);
    synthBurst(o, { type: 'bandpass', f0: 2200, f1: 900, dur: 0.06, gain: 0.8, q: 2 });
    synthTone(o, { type: 'triangle', f0: 520, f1: 540, dur: 0.09, gain: 0.35, delay: 0.03 });
    synthTone(o, { type: 'triangle', f0: 780, f1: 800, dur: 0.16, gain: 0.35, delay: 0.1 });
  }

  /** Short bright ricochet sizzle for rounds that hit the world (BVS ricochet). */
  function playRicochet() {
    if (!unlock() || !ctx) return;
    const o = synthOut(0.7);
    synthBurst(o, { type: 'highpass', f0: 2500, f1: 5000, dur: 0.06, gain: 0.35 });
  }

  /**
   * Plays positional enemy fire (`public/assets/audio/enemy-shot.mp3`) through a
   * Web Audio PannerNode (HRTF on High, equalpower on Low) routed to `worldSfxBus`.
   */
  function playEnemyShot(worldPos, { timeline = activeTimeline } = {}) {
    enemyShotSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const enemyBuffer = sampleSpecs.enemyShot.buffer;
    const panner = createPositionalPanner(worldPos);
    const outBus = worldSfxBus || sfxBus;

    if (enemyBuffer) {
      enforceVoiceCap(activeEnemyShotVoices, MAX_ENEMY_SHOT_VOICES, now);

      const src = ctx.createBufferSource();
      src.buffer = enemyBuffer;
      const baseRate = 0.95 + Math.random() * 0.1;
      src.playbackRate.setValueAtTime(baseRate * worldPlaybackRate, now);

      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(timeline === 1 ? 0.92 : 0.86, now);

      const nodes = [src, voiceGain];
      src.connect(voiceGain);
      if (panner) {
        voiceGain.connect(panner);
        panner.connect(outBus);
        nodes.push(panner);
      } else {
        voiceGain.connect(outBus);
      }

      const voice = { src, baseRate, nodes, cleaned: false };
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
      panner.connect(outBus);
    } else {
      env.connect(outBus);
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
   * Grounded and dry: no sirens, no sweeps. Routed through `worldSfxBus`.
   */
  function playEnemyTelegraph(worldPos) {
    telegraphSoundCount += 1;
    if (!unlock() || !ctx || !whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    const panner = createPositionalPanner(worldPos);
    const outBus = worldSfxBus || sfxBus;
    const outNode = panner || outBus;
    if (panner) {
      panner.connect(outBus);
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

  /** Positional breach warning: a latch clunk, then two short flat buzzer blips (no sweep). */
  function playDoorWarning(worldPos) {
    doorWarningSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = synthOut(0.9, createPositionalPanner(worldPos));
    synthBurst(o, { type: 'bandpass', f0: 900, f1: 320, dur: 0.12, gain: 0.8, q: 1.4 });
    synthTone(o, { type: 'triangle', f0: 620, dur: 0.14, gain: 0.5, delay: 0.16 });
    synthTone(o, { type: 'triangle', f0: 620, dur: 0.14, gain: 0.5, delay: 0.4 });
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
      env.connect(worldSfxBus || sfxBus);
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
      env.connect(worldSfxBus || sfxBus);
      osc.start(now);
      osc.stop(now + p.dur + 0.01);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    }
  }

  /**
   * Plays designed reload foley samples at offset 0 on their authored beats:
   * - `mag_out` -> `reload-mag-out.mp3` (release/pull beat, both tactical and empty reloads)
   * - `mag_in` -> `reload-mag-in.mp3` (seat beat, both tactical and empty reloads)
   * - `bolt_pull` -> `reload-bolt.mp3` (empty reloads only)
   * Quiet and close on the dry player `sfxBus` with subtle deterministic pitch variance.
   */
  function playReloadBeat(eventName, clipName = null, { rate = 1 } = {}) {
    reloadBeatSoundCount += 1;

    let sampleKey = null;
    let voiceGainLevel = 0.58;
    if (eventName === 'mag_out') {
      sampleKey = 'reloadMagOut';
      voiceGainLevel = 0.56;
      reloadMagOutPlayCount += 1;
    } else if (eventName === 'mag_in') {
      sampleKey = 'reloadMagIn';
      voiceGainLevel = 0.62;
      reloadMagInPlayCount += 1;
    } else if (eventName === 'bolt_pull') {
      sampleKey = 'reloadBolt';
      voiceGainLevel = 0.60;
      reloadBoltPlayCount += 1;
    } else {
      return;
    }

    if (!unlock() || !ctx) return;

    const buffer = sampleSpecs[sampleKey]?.buffer;
    if (!buffer) return;

    const now = ctx.currentTime;
    enforceVoiceCap(activeReloadVoices, MAX_RELOAD_VOICES, now);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(rate * (0.985 + nextFoleyRand() * 0.03), now);

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(voiceGainLevel, now);

    src.connect(voiceGain);
    voiceGain.connect(sfxBus);

    const voice = {
      src,
      voiceGain,
      nodes: [src, voiceGain],
      cleaned: false,
    };
    activeReloadVoices.push(voice);
    reloadSampleVoiceCount += 1;

    src.onended = () => {
      cleanupPooledVoice(activeReloadVoices, voice);
    };
    src.start(now, 0);
  }

  /**
   * Cleanly fades out active reload foley voices when a reload is cancelled early
   * so interrupted reloads never leave trailing magazine or bolt audio.
   */
  function stopReloadFoley() {
    if (!ctx || activeReloadVoices.length === 0) return;
    const now = ctx.currentTime;
    const fadeSec = 0.03;
    for (let i = activeReloadVoices.length - 1; i >= 0; i--) {
      const voice = activeReloadVoices[i];
      if (voice.cleaned) continue;
      try {
        const cur = Math.max(0.0001, voice.voiceGain.gain.value);
        voice.voiceGain.gain.cancelScheduledValues(now);
        voice.voiceGain.gain.setValueAtTime(cur, now);
        voice.voiceGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
        voice.src.stop(now + fadeSec + 0.005);
      } catch {
        // Ignore already-stopped sources.
      }
    }
  }

  /**
   * Snap ambience beds without playing shift SFX (used for silent debug timeline jumps).
   */
  function setTimelineImmediate(timeline) {
    const next = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    activeTimeline = next;
    if (!ctx || !thenBedGain || !nowBedGain) return;
    const now = ctx.currentTime;
    scheduleEqualPowerRamp(thenBedGain.gain, now, next === 0 ? THEN_BED_GAIN : 0.0, XFADE_SECONDS);
    scheduleEqualPowerRamp(nowBedGain.gain, now, next === 1 ? 1.0 : 0.0, XFADE_SECONDS);
  }

  /**
   * Momentary duck hook reserved for the adaptive music bus (campaign 4.2 & 13.6).
   */
  function duck(amount = 0.15) {
    lastDuckAmount = clamp(amount, 0, 1);
  }

  /**
   * Keeps the world bus filter & pitch synced with global timeScale.
   * Ambience loops (`amb-then.mp3` & `amb-now.mp3`) run continuously on the world bus.
   */
  let duckPoll = 0;
  function tick(dt, timeScale = 1.0) {
    if (disposed) return;
    setTimeScale(timeScale);
    // Duck the ambience about 5 dB during fights and under voice lines, restore smoothly.
    duckPoll -= Number(dt) || 0;
    if (ctx && ambienceDuck && duckPoll <= 0) {
      duckPoll = 0.25;
      const ducked = Boolean(ambienceFight || mixer.getDebug().voicePlaying);
      if (ducked !== ambienceDucked) {
        ambienceDucked = ducked;
        ambienceDuck.gain.setTargetAtTime(ducked ? AMBIENCE_DUCK : 1, ctx.currentTime, ducked ? 0.4 : 1.0);
      }
    }
  }
  let ambienceFight = false;
  function setAmbienceFight(value) {
    ambienceFight = Boolean(value);
  }

  function getState() {
    const shiftImpactBuffer = sampleSpecs.shift.buffer;
    const smgShotBuffer = sampleSpecs.smgShot.buffer;
    const bodyHitBuffer = sampleSpecs.bodyHit.buffer;
    const enemyShotBuffer = sampleSpecs.enemyShot.buffer;
    const ambThenBuffer = sampleSpecs.ambThen.buffer;
    const reloadMagOutBuffer = sampleSpecs.reloadMagOut.buffer;
    const reloadMagInBuffer = sampleSpecs.reloadMagIn.buffer;
    const reloadBoltBuffer = sampleSpecs.reloadBolt.buffer;
    return {
      initialized,
      contextState: ctx ? ctx.state : 'uninitialized',
      away,
      silentLoopPaused: silentLoop ? silentLoop.isPaused() : null,
      activeTimeline,
      thenBedGain: thenBedGain ? Number(thenBedGain.gain.value.toFixed(3)) : activeTimeline === 0 ? 1 : 0,
      nowBedGain: nowBedGain ? Number(nowBedGain.gain.value.toFixed(3)) : activeTimeline === 1 ? 1 : 0,
      ambThenLoaded: Boolean(ambThenBuffer),
      ambThenDuration: ambThenBuffer ? Number(ambThenBuffer.duration.toFixed(3)) : 0,
      worldLowpassHz: Number(worldLowpassHz.toFixed(1)),
      worldPlaybackRate: Number(worldPlaybackRate.toFixed(4)),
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
      surgeExitTockCount,
      lockoutTickCount,
      shotSoundCount,
      dryClickCount,
      targetHitSoundCount,
      bodyHitSoundCount,
      bodyHitSampleVoiceCount,
      enemyShotSoundCount,
      enemyShotSampleVoiceCount,
      telegraphSoundCount,
      playerHurtSoundCount,
      armorPickupSoundCount,
      doorWarningSoundCount,
      reloadBeatSoundCount,
      reloadMagOutLoaded: Boolean(reloadMagOutBuffer),
      reloadMagInLoaded: Boolean(reloadMagInBuffer),
      reloadBoltLoaded: Boolean(reloadBoltBuffer),
      reloadMagOutDuration: reloadMagOutBuffer ? Number(reloadMagOutBuffer.duration.toFixed(4)) : 0,
      reloadMagInDuration: reloadMagInBuffer ? Number(reloadMagInBuffer.duration.toFixed(4)) : 0,
      reloadBoltDuration: reloadBoltBuffer ? Number(reloadBoltBuffer.duration.toFixed(4)) : 0,
      reloadSampleVoiceCount,
      reloadMagOutPlayCount,
      reloadMagInPlayCount,
      reloadBoltPlayCount,
      lastShiftFilterHz,
      lastDuckAmount,
      mix: mixer.getDebug(),
    };
  }

  function dispose() {
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('freeze', leave);
    window.removeEventListener('pagehide', leave);
    for (const type of RETURN_EVENTS) window.removeEventListener(type, comeBack, true);
    silentLoop?.stop();
    mixer.dispose();
    unsubscribeAmbience?.();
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
    for (const pool of [
      activeGunVoices,
      activeEnemyShotVoices,
      activeBodyHitVoices,
      activeReloadVoices,
    ]) {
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
    ambThenSource = null;
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
    initialized = false;
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, ctx.currentTime, 0.02);
    }
    return muted;
  }

  return {
    preload,
    unlock,
    setAmbienceAllowed,
    /** Ambience bus for extra synthesized beds (storm). Null until the context exists. */
    setAmbienceFight,
    getAmbienceBus: () => (ctx && ambienceBus ? { ctx, bus: ambienceBus } : null),
    setMuted,
    isMuted: () => muted,
    updateListener,
    setTimeScale,
    playShift,
    playSurgeExitTock,
    playLockoutReadyTick,
    playDeny,
    playGunshot,
    playDryClick,
    playTargetHit,
    playBodyHit,
    playKillConfirm,
    playRicochet,
    playArmorPickup,
    playEnemyShot,
    playEnemyTelegraph,
    playDoorWarning,
    playPlayerHurt,
    playReloadBeat,
    stopReloadFoley,
    setTimelineImmediate,
    duck,
    tick,
    getState,
    setMusicState: mixer.setMusicState,
    playVoice: mixer.playVoice,
    stopVoice: mixer.stopVoice,
    preloadVoices: mixer.preloadVoices,
    preloadScore: mixer.preloadScore,
    setSceneClock: mixer.setSceneClock,
    setCutscenePaused: mixer.setCutscenePaused,
    getDebug: mixer.getDebug,
    dispose,
  };
}
