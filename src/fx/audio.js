import { clamp } from '../core/math.js';
import { createMusicMixer } from './music.js';
import { createStings } from './stings.js';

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
const GUN_SAMPLE_GAIN = 1.4;
const HEADSHOT_GAIN = 2.0;
const HEADSHOT_DUCK = 0.79; // about -2 dB on the gun for 80 ms so the confirm reads
const GUN_CRACK_LEVEL = 1.8; // crack sets the shot peak; higher values pushed peaks past -3 dBFS
const WORLD_SFX_GAIN = 0.36; // world SFX routed through worldBus (enemy shots, impacts, hurt)
const STING_GAIN = 0.62; // set piece samples are mastered hot; this leaves voice lines on top
const AMBIENCE_BUS_GAIN = 0.55; // quiet designed loops (already mastered around -25 dB RMS)
const THEN_BED_GAIN = 0.32; // amb-then trimmed so its peaks sit well under gunshots
const AMBIENCE_HIGHPASS_HZ = 140; // no rumble or drone in the ambience
const AMBIENCE_DUCK = 0.56; // about -5 dB during fights and under voice lines
const AUDIO_VERSION = '49'; // cache buster for unhashed audio files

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
// Round robin variants, synthesized by tools/sound/weapons.py.
const variantKeys = (stem, count) => Array.from({ length: count }, (_, i) => `${stem}${i + 1}`);
const SMG_SHOT_KEYS = variantKeys('smgShot', 4);
const PISTOL_SHOT_KEYS = variantKeys('pistolShot', 4);
const HEADSHOT_KEYS = variantKeys('headshot', 3);
const VARIANT_URLS = Object.fromEntries(
  [
    [SMG_SHOT_KEYS, 'smg-shot'],
    [PISTOL_SHOT_KEYS, 'pistol-shot'],
    [HEADSHOT_KEYS, 'headshot'],
  ].flatMap(([keys, file]) => keys.map((key, i) => [key, assetUrl(`assets/audio/${file}-${i + 1}.mp3`)])),
);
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
  // Long set piece samples (cutter blast, temporal breach, bulkhead slam, turbine purge).
  const stings = createStings({
    assetUrl,
    getGraph: () => ({ ctx, bus: stingBus }),
    createPanner: createPositionalPanner,
    duckForShot,
  });
  const ambienceLevel = () => AMBIENCE_BUS_GAIN * (settings?.state?.ambienceVolume ?? 1);
  const masterLevel = () => (muted ? 0 : MASTER_GAIN * (settings?.state?.masterVolume ?? 1));
  /** Every sound effect bus with its mix level; the SFX setting scales them together. */
  const sfxBuses = () => [[shiftBus, SHIFT_BUS_GAIN], [sfxBus, SFX_GAIN], [stingBus, STING_GAIN], [worldSfxBus, WORLD_SFX_GAIN]];
  const sfxVolume = () => settings?.state?.sfxVolume ?? 1;
  const unsubscribeVolumes = settings?.onChange?.((_state, key) => {
    if (!ctx) return;
    const ramp = (node, level) => node.gain.setTargetAtTime(level, ctx.currentTime, 0.02);
    if (key === 'ambienceVolume') ramp(ambienceBus, ambienceLevel());
    else if (key === 'masterVolume') ramp(masterGain, masterLevel());
    else if (key === 'sfxVolume') for (const [bus, level] of sfxBuses()) ramp(bus, level * sfxVolume());
  });
  const silentLoop = createSilentLoop();
  let limiter = null;
  let shiftBus = null;
  let sfxBus = null;
  let stingBus = null;
  let gunBus = null; // player gunfire, so the headshot confirm can duck it
  let worldBus = null;
  let worldLowpass = null;
  let worldSfxBus = null;
  let ambienceBus = null;
  let ambienceDuck = null;
  let ambienceShotDuck = null; // short dip on every shot, on top of the fight duck
  let ambienceDucked = false;

  // Dual always-running designed ambience loops (`amb-then.mp3`, `amb-now.mp3`).
  let thenBedGain = null;
  let nowBedGain = null;
  let ambThenSource = null;

  let whiteNoiseBuffer = null;

  // Preloaded sample bank (shift-impact, smg-shot, body-hit, enemy-shot, amb-then, amb-now, reload foley).
  const sampleSpecs = {
    shift: { url: SHIFT_IMPACT_URL, raw: null, buffer: null, decodePromise: null },
    ...Object.fromEntries(
      Object.entries(VARIANT_URLS).map(([key, url]) => [key, { url, raw: null, buffer: null, decodePromise: null }]),
    ),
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
  let eraMix = null;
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
  let ammoPickupSoundCount = 0;
  let doorWarningSoundCount = 0;
  let weaponPickupSoundCount = 0;
  let bleedSoundCount = 0;
  let tetherSoundCount = 0;
  let explosionSoundCount = 0;
  let chargeBeepSoundCount = 0;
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
      ...Object.keys(VARIANT_URLS).map((key) => loadSample(key)),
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
    masterGain.gain.value = masterLevel();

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
    shiftBus.connect(masterGain);

    // Dry player SFX bus (player gunshots, reload foley, dry click, denial buzz).
    sfxBus = ctx.createGain();
    sfxBus.connect(masterGain);
    stingBus = ctx.createGain();
    stingBus.connect(masterGain);
    gunBus = ctx.createGain();
    gunBus.connect(sfxBus);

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
    worldSfxBus.connect(worldBus);
    for (const [bus, level] of sfxBuses()) bus.gain.value = level * sfxVolume();

    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = ambienceLevel();
    // Ambience duck (fights, voice lines) -> highpass -> world.
    ambienceDuck = ctx.createGain();
    ambienceDuck.gain.value = 1;
    const ambienceHighpass = ctx.createBiquadFilter();
    ambienceHighpass.type = 'highpass';
    ambienceHighpass.frequency.value = AMBIENCE_HIGHPASS_HZ;
    ambienceHighpass.Q.value = 0.707;
    ambienceShotDuck = ctx.createGain();
    ambienceBus.connect(ambienceDuck);
    ambienceDuck.connect(ambienceShotDuck);
    ambienceShotDuck.connect(ambienceHighpass);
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

  /** Room tail under the shot: longer and darker indoors (NOW) than on the THEN streets. */
  function playGunTail(dest, now, indoor) {
    const gain = (indoor ? 0.34 : 0.2) * (0.85 + Math.random() * 0.3);
    gunNoise(dest, now + (indoor ? 0.05 : 0.07), {
      type: 'bandpass', f0: indoor ? 1100 : 1500, f1: indoor ? 320 : 520, q: 0.8,
      peak: gain, dur: indoor ? 0.34 : 0.19, attack: 0.006,
    });
  }

  /**
   * What the found guns add to a pistol or SMG sample: which bank, how far it is pitched down, and the
   * noise layers that make it theirs. The shotgun is a wide low blast, the DMR a hard crack with a long tail.
   */
  const LONG_GUN_VOICES = {
    shotgun: {
      keys: PISTOL_SHOT_KEYS,
      rate: 0.62,
      gain: 1.25,
      duck: 0.42,
      layers: [
        { type: 'lowpass', f0: 2600, f1: 140, q: 0.7, peak: 1.5, dur: 0.24 },
        { type: 'lowpass', f0: 240, f1: 46, q: 0.9, peak: 1.7, dur: 0.3, attack: 0.003 },
        { type: 'highpass', f0: 3200, q: 0.6, peak: 0.7, dur: 0.035 },
      ],
    },
    carbine: {
      keys: SMG_SHOT_KEYS,
      rate: 0.78,
      gain: 1.2,
      duck: 0.48,
      layers: [
        { type: 'highpass', f0: 2600, q: 0.7, peak: 1.1, dur: 0.03, attack: 0.0006 },
        { type: 'bandpass', f0: 900, f1: 240, q: 0.8, peak: 1.2, dur: 0.16 },
        { type: 'bandpass', f0: 1900, f1: 520, q: 0.6, peak: 0.3, dur: 0.5, attack: 0.02 },
      ],
    },
  };

  let shotRoundRobin = 0;

  /**
   * Gunfire sidechain: the music and the ambience (rain, wind, room tone) dip for a moment under
   * each shot and come back up between bursts, so gunfire always reads on top of the mix.
   */
  function duckForShot(musicDepth, ambienceDepth) {
    mixer.duckForShot(musicDepth);
    if (!ambienceShotDuck || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const g = ambienceShotDuck.gain;
    const target = Math.min(ambienceDepth, g.value);
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(target, now, 0.006);
    g.setTargetAtTime(1, now + 0.06, 0.25);
  }

  /**
   * Plays the next round robin variant of the firing weapon's sample with +-2% pitch,
   * starting on frame 0 so the transient matches the muzzle flash. Voice cap 6.
   */
  function playGunshot({ timeline = activeTimeline, weapon = 'smg', burstShot = 0 } = {}) {
    shotSoundCount += 1;
    if (!unlock() || !ctx) return;
    if (weapon === 'arc') {
      playArcShot(timeline === 1);
      return;
    }
    if (weapon === 'rail') {
      playRailShot(timeline === 1, burstShot);
      return;
    }

    const now = ctx.currentTime;
    const long = LONG_GUN_VOICES[weapon] ?? null;
    const keys = long?.keys ?? (weapon === 'pistol' ? PISTOL_SHOT_KEYS : SMG_SHOT_KEYS);
    shotRoundRobin += 1;
    const gunBuffer = sampleSpecs[keys[shotRoundRobin % keys.length]].buffer;
    // NOW (sealed concrete megastructure) rings longer than the open THEN streets.
    const indoor = timeline === 1;

    playGunTail(gunBus, now, indoor);
    duckForShot(long?.duck ?? 0.55, 0.6);
    if (long) for (const layer of long.layers) gunNoise(gunBus, now, layer);

    if (!gunBuffer) {
      // Sample still decoding: a short noise report so the shot is never silent.
      gunNoise(gunBus, now, { type: 'highpass', f0: 1800, peak: 1.4, dur: 0.04, attack: 0.0008 });
      gunNoise(gunBus, now, { type: 'lowpass', f0: 900, f1: 120, peak: 1.6, dur: 0.11 });
      return;
    }

    enforceVoiceCap(activeGunVoices, MAX_GUN_VOICES, now);

    const src = ctx.createBufferSource();
    src.buffer = gunBuffer;
    src.playbackRate.setValueAtTime((0.98 + Math.random() * 0.04) * (long?.rate ?? 1), now);

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(GUN_SAMPLE_GAIN * (long?.gain ?? 1), now);
    src.connect(voiceGain);
    voiceGain.connect(gunBus);

    const voice = { src, nodes: [src, voiceGain], cleaned: false };
    activeGunVoices.push(voice);
    gunSampleVoiceCount += 1;
    if (activeGunVoices.length > maxActiveGunVoices) {
      maxActiveGunVoices = activeGunVoices.length;
    }

    src.onended = () => {
      cleanupPooledVoice(activeGunVoices, voice);
    };
    src.start(now, 0);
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

  // The Kestrel-9 is all synthesized: a tearing crack, a slug of low end, and the arc sizzling after it.
  function playArcShot(indoor) {
    const now = ctx.currentTime;
    const up = 0.96 + Math.random() * 0.08;
    duckForShot(0.45, 0.5);
    gunNoise(gunBus, now, { type: 'highpass', f0: 3100 * up, peak: 1.5, dur: 0.03, attack: 0.0005 });
    gunNoise(gunBus, now, { type: 'lowpass', f0: 1900, f1: 80, peak: 1.9, dur: 0.17 });
    synthTone(gunBus, { type: 'sine', f0: 172 * up, f1: 40, dur: 0.2, gain: 1.15 });
    synthTone(gunBus, { type: 'sawtooth', f0: 1250 * up, f1: 118, dur: 0.1, gain: 0.3 });
    // Sizzle: a few ragged crackles, each fainter.
    for (let i = 0; i < 4; i++) {
      const at = now + 0.03 + i * 0.026 + Math.random() * 0.012;
      gunNoise(gunBus, at, { type: 'bandpass', f0: 5200 - i * 700, f1: 2400, q: 3.5, peak: 0.55 - i * 0.11, dur: 0.028, attack: 0.001 });
    }
    playGunTail(gunBus, now + 0.02, indoor);
  }

  /** What the carbine adds to the reload foley: the coils dying, the cell seating, the coils waking. */
  function playArcReloadBeat(eventName) {
    if (!unlock() || !ctx) return;
    const o = synthOut(0.55, null, sfxBus);
    if (eventName === 'mag_out') {
      synthTone(o, { type: 'sawtooth', f0: 540, f1: 48, dur: 0.38, gain: 0.17 });
      synthBurst(o, { type: 'highpass', f0: 5600, f1: 2000, dur: 0.5, gain: 0.3 });
    } else if (eventName === 'mag_in') {
      synthTone(o, { type: 'sine', f0: 118, f1: 46, dur: 0.18, gain: 0.9 });
      synthBurst(o, { type: 'bandpass', f0: 1500, f1: 600, dur: 0.06, gain: 0.8, q: 2 });
      synthTone(o, { type: 'sawtooth', f0: 90, f1: 760, dur: 0.46, gain: 0.09, delay: 0.08 });
    } else if (eventName === 'bolt_release') {
      synthBurst(o, { type: 'bandpass', f0: 2100, f1: 800, dur: 0.07, gain: 0.95, q: 2 });
      for (let i = 0; i < 3; i++) synthBurst(o, { type: 'bandpass', f0: 5400, f1: 3000, dur: 0.03, gain: 0.5, q: 4, delay: 0.05 + i * 0.035 });
    }
  }

  /** Taking the carbine off its rack: a clamp letting go, then the cell coming up to voltage. */
  function playArcPickup() {
    if (!unlock() || !ctx) return;
    const o = synthOut(0.8, null, sfxBus);
    synthBurst(o, { type: 'bandpass', f0: 1300, f1: 500, dur: 0.09, gain: 1.1, q: 2.5 });
    synthTone(o, { type: 'sine', f0: 140, f1: 52, dur: 0.2, gain: 0.9 });
    synthTone(o, { type: 'sawtooth', f0: 70, f1: 920, dur: 0.7, gain: 0.1, delay: 0.12 });
    synthTone(o, { type: 'triangle', f0: 880, f1: 1320, dur: 0.3, gain: 0.16, delay: 0.78 });
  }

  /** A mains breaker or a steam valve going over: clunk, throw, and the plant behind it answering. */
  function playInterlock(worldPos, { valve = false } = {}) {
    if (!unlock() || !ctx) return;
    const near = synthOut(1.1, createPositionalPanner(worldPos));
    synthTone(near, { type: 'sine', f0: 160, f1: 55, dur: 0.22, gain: 1.0 });
    synthBurst(near, { type: 'bandpass', f0: 950, f1: 380, dur: 0.1, gain: 1.1, q: 3 });
    if (valve) {
      for (const [delay, f0] of [[0.24, 540], [0.46, 480], [0.66, 590]]) synthBurst(near, { type: 'bandpass', f0, f1: f0 * 0.7, dur: 0.12, gain: 0.55, q: 7, delay });
      synthBurst(near, { type: 'highpass', f0: 3600, f1: 900, dur: 0.9, gain: 0.2, delay: 0.5 });
    } else {
      synthTone(synthOut(0.7), { type: 'sawtooth', f0: 210, f1: 46, dur: 1.0, gain: 0.24, delay: 0.16 });
      synthBurst(near, { type: 'bandpass', f0: 4800, f1: 2600, dur: 0.05, gain: 0.7, q: 4, delay: 0.1 });
    }
  }

  // Rail rifle: all synthesized. A rising whine, then a crack, a slug of low end and a steel ring per rail.
  let railCharge = null;
  function stopRailCharge() {
    if (!railCharge) return;
    const { osc, env } = railCharge;
    railCharge = null;
    const now = ctx.currentTime;
    env.gain.cancelScheduledValues(now);
    env.gain.setTargetAtTime(0.0001, now, 0.012);
    osc.stop(now + 0.08);
  }

  function playRailCharge(seconds = 0.17) {
    if (!unlock() || !ctx) return;
    stopRailCharge();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(1250, now + seconds);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3.5;
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + seconds);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.3, now + seconds);
    env.gain.exponentialRampToValueAtTime(0.0001, now + seconds + 0.05);
    osc.connect(filter);
    filter.connect(env);
    env.connect(sfxBus);
    osc.start(now);
    osc.stop(now + seconds + 0.08);
    const voice = { osc, env };
    osc.onended = () => {
      osc.disconnect();
      filter.disconnect();
      env.disconnect();
      if (railCharge === voice) railCharge = null;
    };
    railCharge = voice;
  }

  function playRailShot(indoor, burstShot) {
    const now = ctx.currentTime;
    const up = 1 + burstShot * 0.05; // each rail a shade higher, so three read as three
    duckForShot(0.4, 0.45);
    gunNoise(gunBus, now, { type: 'highpass', f0: 2600 * up, peak: 1.5, dur: 0.035, attack: 0.0006 });
    gunNoise(gunBus, now, { type: 'lowpass', f0: 1500, f1: 90, peak: 2.1, dur: 0.2 });
    gunNoise(gunBus, now + 0.012, { type: 'bandpass', f0: 3400 * up, f1: 900, q: 2.2, peak: 0.6, dur: 0.16, attack: 0.002 });
    synthTone(gunBus, { type: 'sine', f0: 150, f1: 38, dur: 0.22, gain: 1.25 });
    synthTone(gunBus, { type: 'triangle', f0: 1480 * up, f1: 1390 * up, dur: 0.3, gain: 0.1, delay: 0.01 });
    synthTone(gunBus, { type: 'sine', f0: 2230 * up, f1: 2190 * up, dur: 0.42, gain: 0.05, delay: 0.015 });
    if (burstShot === 0) playGunTail(gunBus, now + 0.03, indoor);
  }

  /** What the rail rifle adds to the reload foley: the coils dying, the cell seating, the coils waking. */
  function playRailReloadBeat(eventName) {
    if (!unlock() || !ctx) return;
    const o = synthOut(0.55, null, sfxBus);
    if (eventName === 'mag_out') {
      synthTone(o, { type: 'sawtooth', f0: 620, f1: 70, dur: 0.34, gain: 0.16 });
      synthBurst(o, { type: 'highpass', f0: 5200, f1: 2400, dur: 0.4, gain: 0.26 }); // vent
    } else if (eventName === 'mag_in') {
      synthTone(o, { type: 'sine', f0: 130, f1: 52, dur: 0.16, gain: 0.8 });
      synthTone(o, { type: 'triangle', f0: 240, f1: 940, dur: 0.42, gain: 0.13, delay: 0.09 });
    } else if (eventName === 'bolt_release') {
      synthBurst(o, { type: 'bandpass', f0: 1900, f1: 700, dur: 0.07, gain: 0.9, q: 2 });
      synthTone(o, { type: 'triangle', f0: 880, f1: 1320, dur: 0.2, gain: 0.14, delay: 0.03 });
    }
  }

  /** The 2411 sluice wheel: a clunk, iron turning, then water moving somewhere under the stones. */
  function playSluiceWheel(worldPos) {
    if (!unlock() || !ctx) return;
    const near = synthOut(1.1, createPositionalPanner(worldPos));
    synthTone(near, { type: 'sine', f0: 170, f1: 62, dur: 0.2, gain: 1.0 });
    synthBurst(near, { type: 'bandpass', f0: 900, f1: 400, dur: 0.09, gain: 1.0, q: 3 });
    for (const [delay, f0] of [[0.28, 520], [0.52, 470], [0.74, 560]]) synthBurst(near, { type: 'bandpass', f0, f1: f0 * 0.7, dur: 0.12, gain: 0.55, q: 7, delay });
    synthBurst(near, { type: 'highpass', f0: 3200, f1: 1800, dur: 0.7, gain: 0.16, delay: 0.5 });
    synthBurst(synthOut(0.9), { type: 'lowpass', f0: 240, f1: 60, dur: 1.1, gain: 0.7, delay: 0.35 });
  }

  /**
   * Enemy impact feedback. Body hits keep the sampled thud (`body-hit.mp3`) with a hit tick on
   * top. Headshots play their own confirm (click, wet crack, metal ding) and nothing else.
   */
  let headshotRoundRobin = 0;

  function playHeadshot(now) {
    gunBus.gain.cancelScheduledValues(now);
    gunBus.gain.setValueAtTime(HEADSHOT_DUCK, now);
    gunBus.gain.setValueAtTime(HEADSHOT_DUCK, now + 0.08);
    gunBus.gain.linearRampToValueAtTime(1, now + 0.12);

    headshotRoundRobin += 1;
    const buffer = sampleSpecs[HEADSHOT_KEYS[headshotRoundRobin % HEADSHOT_KEYS.length]].buffer;
    if (!buffer) {
      const o = synthOut(1.4, null, sfxBus);
      synthTone(o, { f0: 1910, f1: 1900, dur: 0.18, gain: 0.5 });
      return;
    }
    // Dry player bus: never muffled by the Shift slow-mo world lowpass.
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = HEADSHOT_GAIN;
    src.connect(gain);
    gain.connect(sfxBus);
    src.onended = () => {
      src.disconnect();
      gain.disconnect();
    };
    src.start(now, 0);
  }

  function playBodyHit(isHead = false) {
    bodyHitSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;

    if (isHead) {
      playHeadshot(now);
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

  /** Ammunition box / cache pickup: crisp magazine latch snap plus a short brass chime. */
  function playAmmoPickup() {
    ammoPickupSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = synthOut(0.75);
    synthBurst(o, { type: 'bandpass', f0: 2600, f1: 1200, dur: 0.045, gain: 0.72, q: 2.4 });
    synthTone(o, { type: 'triangle', f0: 660, f1: 680, dur: 0.075, gain: 0.28, delay: 0.025 });
    synthTone(o, { type: 'triangle', f0: 990, f1: 1020, dur: 0.12, gain: 0.26, delay: 0.075 });
  }

  /** A found weapon: the action racks home, then three rising chimes over the ammunition ones. */
  function playWeaponPickup() {
    weaponPickupSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = synthOut(1.1);
    synthBurst(o, { type: 'bandpass', f0: 1500, f1: 520, dur: 0.07, gain: 0.95, q: 1.8 });
    synthBurst(o, { type: 'bandpass', f0: 2400, f1: 900, dur: 0.06, gain: 0.9, q: 2, delay: 0.15 });
    [[440, 0.24], [660, 0.34], [990, 0.44]].forEach(([f0, delay], i) =>
      synthTone(o, { type: 'triangle', f0, f1: f0 * 1.01, dur: 0.18 + i * 0.09, gain: 0.32, delay }));
  }

  /**
   * The other era ringing through: a struck glass partial and a softer octave, quiet, placed at the spot
   * where the two eras differ. A threat over there rings lower with a dull knock under it. Never held.
   */
  function playBleed(worldPos, { threat = false, level = 1 } = {}) {
    bleedSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = synthOut(0.34 * clamp(level, 0, 1), createPositionalPanner(worldPos));
    const f = (threat ? 233 : 587) * (0.99 + Math.random() * 0.02);
    synthTone(o, { type: 'sine', f0: f, dur: 0.85, gain: 0.5 });
    synthTone(o, { type: 'sine', f0: f * 2.76, dur: 0.42, gain: 0.2 });
    synthTone(o, { type: 'sine', f0: f * 1.007, dur: 0.7, gain: 0.34, delay: 0.09 });
    if (threat) synthBurst(o, { type: 'lowpass', f0: 420, f1: 120, dur: 0.12, gain: 0.8 });
  }

  /** 2650 pushing back on hurried shifts: a few dry crackles, more of them the harder it pushes. */
  function playPushback(level = 0.5) {
    if (!unlock() || !ctx) return;
    const o = synthOut(0.5 * clamp(level, 0, 1), null, shiftBus);
    for (let i = 0; i < 2 + Math.round(level * 3); i++) {
      synthBurst(o, { type: 'bandpass', f0: 1400 + Math.random() * 2200, f1: 700, dur: 0.025, gain: 0.8, q: 3, delay: i * (0.035 + Math.random() * 0.05) });
    }
    synthTone(o, { type: 'triangle', f0: 98, f1: 74, dur: 0.16, gain: 0.5 });
  }

  /** A marksman settling on Holt: clicks that close up over `duration`, so the shot can be timed by ear. */
  function playMarksmanCharge(worldPos, duration = 1.2) {
    telegraphSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = synthOut(1.1, createPositionalPanner(worldPos));
    const ticks = 6;
    for (let i = 0; i < ticks; i++) {
      const delay = duration * (1 - (1 - i / ticks) ** 1.7) * 0.94;
      synthBurst(o, { type: 'bandpass', f0: 2100 + i * 160, f1: 1700, dur: 0.018, gain: 0.45 + i * 0.09, q: 5, delay });
    }
  }

  /**
   * Tether sounds carry further than other enemy sounds and go out on the dry bus: a crossing comes right after
   * a shift, while the world bus is still muffled, and it is the warning that has to get through.
   */
  function tetherOut(level, worldPos) {
    const panner = createPositionalPanner(worldPos);
    if (panner) {
      panner.refDistance = 8.0;
      panner.rolloffFactor = 0.8;
    }
    return synthOut(level, panner, sfxBus);
  }

  /**
   * A tether winding up at the arrival point: detuned saws sweeping up over `seconds`, and a cheap escapement
   * that ticks faster and faster. Returns { stop } to cut it off, or null when nothing plays.
   */
  function playTetherWhine(worldPos, seconds = 0.4) {
    tetherSoundCount += 1;
    if (!unlock() || !ctx) return null;
    const now = ctx.currentTime;
    const end = now + clamp(Number(seconds) || 0.4, 0.15, 1.2);
    const out = tetherOut(1.0, worldPos);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 5;
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(5200, end);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.05, now);
    env.gain.exponentialRampToValueAtTime(0.3, end);
    env.gain.exponentialRampToValueAtTime(0.001, end + 0.05);
    filter.connect(env);
    env.connect(out);
    const voices = [[1, -14], [1, 11], [1.498, 5]].map(([ratio, cents]) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.detune.value = cents;
      osc.frequency.setValueAtTime(150 * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(1180 * ratio, end);
      osc.connect(filter);
      osc.start(now);
      osc.stop(end + 0.07);
      return osc;
    });
    voices[0].onended = () => {
      for (const osc of voices) osc.disconnect();
      filter.disconnect();
      env.disconnect();
    };
    const length = end - now;
    const ticks = Math.max(4, Math.round(length / 0.07));
    for (let i = 0; i < ticks; i++) {
      const delay = length * (1 - (1 - i / ticks) ** 1.5);
      synthBurst(out, { type: 'bandpass', f0: i % 2 ? 2500 : 3500, f1: 1900, dur: 0.016, gain: 0.8 + (0.5 * i) / ticks, q: 5, delay });
    }
    return {
      stop() {
        if (!ctx || disposed) return;
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
      },
    };
  }

  /** He is through: the sweep slams shut, a knock of air, and the wheel stops. */
  function playTetherArrive(worldPos) {
    tetherSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = tetherOut(1.0, worldPos);
    synthTone(o, { type: 'sine', f0: 150, f1: 42, dur: 0.26, gain: 1.1 });
    synthTone(o, { type: 'sawtooth', f0: 1700, f1: 130, dur: 0.12, gain: 0.26 });
    synthBurst(o, { type: 'bandpass', f0: 3600, f1: 420, dur: 0.16, gain: 1.0, q: 1.2 });
    synthBurst(o, { type: 'bandpass', f0: 2300, f1: 1700, dur: 0.02, gain: 0.9, q: 5, delay: 0.13 });
  }

  /** The line parts: a steel cable letting go, whipping down in pitch, and loose teeth running out. */
  function playTetherSnap(worldPos) {
    tetherSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = tetherOut(1.15, worldPos);
    synthBurst(o, { type: 'highpass', f0: 4200, f1: 1500, dur: 0.05, gain: 1.2 });
    for (const [f0, dur, gain] of [[1960, 0.34, 0.26], [1890, 0.4, 0.22], [2930, 0.2, 0.14]]) {
      synthTone(o, { type: 'sawtooth', f0, f1: 74, dur, gain });
    }
    synthTone(o, { type: 'triangle', f0: 118, f1: 48, dur: 0.3, gain: 0.9 });
    for (let i = 0; i < 6; i++) synthBurst(o, { type: 'bandpass', f0: 3300 - i * 260, f1: 1500, dur: 0.018, gain: 0.8 - i * 0.1, q: 5, delay: 0.07 + 0.024 * i * (1 + i * 0.25) });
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
  function playEnemyShot(worldPos, { timeline = activeTimeline, heavy = false } = {}) {
    enemyShotSoundCount += 1;
    if (!unlock() || !ctx) return;

    const now = ctx.currentTime;
    const enemyBuffer = sampleSpecs.enemyShot.buffer;
    const panner = createPositionalPanner(worldPos);
    const outBus = worldSfxBus || sfxBus;
    duckForShot(heavy ? 0.55 : 0.75, heavy ? 0.6 : 0.8);
    if (heavy) {
      // A marksman's round: the same rifle, slower and with a crack that carries.
      const crack = synthOut(1.2, createPositionalPanner(worldPos));
      gunNoise(crack, now, { type: 'highpass', f0: 2200, q: 0.7, peak: 1.0, dur: 0.045, attack: 0.0008 });
      gunNoise(crack, now, { type: 'bandpass', f0: 800, f1: 180, q: 0.7, peak: 1.1, dur: 0.38 });
    }

    if (enemyBuffer) {
      enforceVoiceCap(activeEnemyShotVoices, MAX_ENEMY_SHOT_VOICES, now);

      const src = ctx.createBufferSource();
      src.buffer = enemyBuffer;
      const baseRate = (0.95 + Math.random() * 0.1) * (heavy ? 0.7 : 1);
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
   * A big explosion (the finale's breach and the charge): a hard crack, a falling noise body,
   * a short sub thump, a long low rumble and scattered debris ticks. `size` scales length and
   * weight. Positional, but with a wide reference distance because it is meant to be heard far off.
   * No tones are held: everything is filtered noise or a sub thump under half a second.
   */
  function playExplosion(worldPos, { size = 1 } = {}) {
    explosionSoundCount += 1;
    if (!unlock() || !ctx || !whiteNoiseBuffer) return;
    const s = Math.max(0.5, Math.min(2.5, Number(size) || 1));
    const panner = createPositionalPanner(worldPos);
    if (panner) {
      panner.refDistance = 14.0;
      panner.maxDistance = 140.0;
      panner.rolloffFactor = 0.7;
    }
    const out = ctx.createGain();
    out.gain.value = 0.95;
    const bus = worldSfxBus || sfxBus;
    if (panner) {
      out.connect(panner);
      panner.connect(bus);
    } else {
      out.connect(bus);
    }
    // The blast takes the music and the rain right down for a moment, so it lands.
    duckForShot(0.3, 0.35);
    synthBurst(out, { type: 'bandpass', f0: 2600, f1: 900, dur: 0.09, gain: 1.1, q: 0.7 });
    synthBurst(out, { type: 'lowpass', f0: 2200, f1: 140, dur: 0.9 * s, gain: 1.35, q: 0.6 });
    synthTone(out, { type: 'sine', f0: 84, f1: 34, dur: 0.42, gain: 0.95 });
    synthBurst(out, { type: 'lowpass', f0: 420, f1: 55, dur: 2.4 * s, gain: 0.7, q: 0.5, delay: 0.08 });
    for (let i = 0; i < 6; i++) {
      const delay = 0.25 + Math.random() * 1.1 * s;
      synthBurst(out, { type: 'bandpass', f0: 1800 + Math.random() * 2400, f1: 700, dur: 0.05, gain: 0.25 + Math.random() * 0.2, q: 2.0, delay });
    }
    setTimeout(() => {
      out.disconnect();
      panner?.disconnect();
    }, Math.ceil((2.8 * s + 0.6) * 1000));
  }

  /** The charge's warning beep: a short flat blip (two when urgent). No sweep, no wail. */
  function playChargeBeep(worldPos, { urgent = false } = {}) {
    chargeBeepSoundCount += 1;
    if (!unlock() || !ctx) return;
    const o = synthOut(0.55, createPositionalPanner(worldPos));
    synthTone(o, { type: 'square', f0: 1320, dur: 0.07, gain: 0.32 });
    if (urgent) synthTone(o, { type: 'square', f0: 1320, dur: 0.07, gain: 0.32, delay: 0.11 });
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

  // Shotgun foley, struck from noise: a shell sliding into the tube, and the pump going back and home.
  const ACTION_BEATS = {
    shell_in: [
      { type: 'bandpass', f0: 1700, f1: 900, dur: 0.05, gain: 0.5, q: 1.6 },
      { type: 'bandpass', f0: 3300, f1: 2400, dur: 0.02, gain: 0.6, q: 4, delay: 0.055 },
      { type: 'lowpass', f0: 500, f1: 160, dur: 0.05, gain: 0.7, delay: 0.055 },
    ],
    pump_back: [
      { type: 'bandpass', f0: 1100, f1: 1900, dur: 0.075, gain: 0.55, q: 1.2 },
      { type: 'bandpass', f0: 2500, f1: 1300, dur: 0.035, gain: 0.9, q: 2.6, delay: 0.07 },
      { type: 'lowpass', f0: 620, f1: 170, dur: 0.07, gain: 0.9, delay: 0.07 },
    ],
    pump_forward: [
      { type: 'bandpass', f0: 1900, f1: 1200, dur: 0.06, gain: 0.5, q: 1.2 },
      { type: 'bandpass', f0: 3000, f1: 1500, dur: 0.04, gain: 1.0, q: 2.6, delay: 0.055 },
      { type: 'lowpass', f0: 760, f1: 190, dur: 0.08, gain: 1.0, delay: 0.055 },
    ],
  };
  function playActionBeat(layers, rate) {
    if (!unlock() || !ctx) return;
    const o = synthOut(1.0, null, sfxBus);
    const pitch = rate * (0.96 + nextFoleyRand() * 0.08);
    for (const layer of layers) synthBurst(o, { ...layer, f0: layer.f0 * pitch, f1: layer.f1 * pitch });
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
    if (ACTION_BEATS[eventName]) {
      playActionBeat(ACTION_BEATS[eventName], rate);
      return;
    }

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
      const ducked = Boolean(ambienceFight || mixer.isVoicePlaying());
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
    const smgShotBuffer = sampleSpecs[SMG_SHOT_KEYS[0]].buffer;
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
      ammoPickupSoundCount,
      doorWarningSoundCount,
      weaponPickupSoundCount,
      bleedSoundCount,
      tetherSoundCount,
      explosionSoundCount,
      chargeBeepSoundCount,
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
      ambienceShotDuck: ambienceShotDuck ? Number(ambienceShotDuck.gain.value.toFixed(3)) : null,
    };
  }

  function dispose() {
    stings.dispose();
    document.removeEventListener('visibilitychange', onVisibility);
    document.removeEventListener('freeze', leave);
    window.removeEventListener('pagehide', leave);
    for (const type of RETURN_EVENTS) window.removeEventListener(type, comeBack, true);
    silentLoop?.stop();
    mixer.dispose();
    unsubscribeVolumes?.();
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
      masterGain.gain.setTargetAtTime(masterLevel(), ctx.currentTime, 0.02);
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
    /** The graph for a level's own synthesized sounds: buses that follow the SFX setting. Null until a gesture. */
    getSynth: () => (ctx && whiteNoiseBuffer ? { ctx, sfx: sfxBus, world: worldSfxBus, sting: stingBus, noise: whiteNoiseBuffer } : null),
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
    playAmmoPickup,
    playWeaponPickup,
    playBleed,
    playPushback,
    playMarksmanCharge,
    playTetherWhine,
    playTetherArrive,
    playTetherSnap,
    playEnemyShot,
    playEnemyTelegraph,
    playDoorWarning,
    playExplosion,
    playChargeBeep,
    /** Set piece samples by id: cutterBlast, temporalBreach, bulkheadSlam, scrubberPurge. */
    playSting: (id, options) => unlock() && stings.play(id, options),
    preloadStings: (ids) => {
      initGraph();
      return stings.preload(ids);
    },
    stopStings: stings.stopAll,
    playPlayerHurt,
    playReloadBeat,
    playRailReloadBeat,
    playRailCharge,
    stopRailCharge,
    playSluiceWheel,
    /** Dips the music at once, then lets it back up (the sluice coming in). */
    duckMusic: (depth) => mixer.duckForShot(1 - depth),
    playArcReloadBeat,
    playArcPickup,
    playInterlock,
    stopReloadFoley,
    setTimelineImmediate,
    setEraMix(mix) {
      eraMix = mix;
      if (!ctx || !thenBedGain || !nowBedGain) return;
      const t = ctx.currentTime;
      if (!mix) {
        scheduleEqualPowerRamp(thenBedGain.gain, t, activeTimeline === 0 ? THEN_BED_GAIN : 0.0, XFADE_SECONDS);
        scheduleEqualPowerRamp(nowBedGain.gain, t, activeTimeline === 1 ? 1.0 : 0.0, XFADE_SECONDS);
        return;
      }
      thenBedGain.gain.setTargetAtTime(mix.then ?? 0, t, 0.05);
      nowBedGain.gain.setTargetAtTime(mix.now ?? 0, t, 0.05);
    },
    duckAll(depth = 0.4, seconds = 0.4) {
      if (!ctx || !masterGain) return;
      const t = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(t);
      masterGain.gain.setTargetAtTime(masterLevel() * (1 - clamp(depth, 0, 1)), t, 0.02);
      masterGain.gain.setTargetAtTime(masterLevel(), t + Math.max(0.05, seconds), 0.08);
    },
    graph() {
      return ctx ? { ctx, out: masterGain } : { ctx: null, out: null };
    },
    duck,
    tick,
    getState,
    setMusicState: mixer.setMusicState,
    playVoice: mixer.playVoice,
    stopVoice: mixer.stopVoice,
    preloadVoices: mixer.preloadVoices,
    preloadScore: mixer.preloadScore,
    setSceneClock: mixer.setSceneClock,
    setCutscenePaused(paused) {
      mixer.setCutscenePaused(paused);
      stings.setPaused(paused);
    },
    getDebug: () => ({ ...mixer.getDebug(), stings: stings.getState() }),
    dispose,
  };
}
