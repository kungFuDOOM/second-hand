import { clamp } from './math.js';
import { DynamicResolutionGovernor } from './dynamicRes.js';

const STORAGE_KEY = 'sh-settings';

export const QUALITY_TIERS = Object.freeze({
  HIGH: 'High',
  LOW: 'Low',
});

export const QUALITY_MODES = Object.freeze({
  AUTO: 'Auto',
  HIGH: 'High',
  MEDIUM: 'Medium', // the High look on a cheaper rung (dynamicRes.js), not a tier of its own
  LOW: 'Low',
});

/**
 * Detects touch-first or mobile devices via coarse pointer media query, touch capability, or mobile UA.
 */
export function detectTouchDevice() {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const hasTouchStart = 'ontouchstart' in window;
  const maxTouchPoints =
    typeof navigator !== 'undefined' ? Number(navigator.maxTouchPoints) || 0 : 0;
  return Boolean(coarse || (hasTouchStart && maxTouchPoints > 0));
}

export function detectMobileUA() {
  if (typeof navigator === 'undefined') return false;
  const ua = String(navigator.userAgent || '');
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

/** Screen shake before the player has chosen: little for someone who asked the system for less motion. */
export function defaultScreenShake() {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  return reduced ? 0.25 : DEFAULTS.screenShake;
}

const AUTO_FRAME_BUDGET_MS = 20.0;
const AUTO_WARM_SKIP_FRAMES = 8;
const AUTO_INITIAL_SAMPLE_FRAMES = 24;
const AUTO_ROLLING_WINDOW = 30;
const AUTO_STEPDOWN_CONSECUTIVE = 45;

const _medianScratch = new Float64Array(AUTO_ROLLING_WINDOW);

function computeMedian(values, count) {
  if (count <= 0) return 0;
  const n = Math.min(count, _medianScratch.length);
  for (let i = 0; i < n; i++) {
    _medianScratch[i] = values[i];
  }
  const view = _medianScratch.subarray(0, n);
  view.sort();
  const mid = n >> 1;
  return n % 2 === 1 ? view[mid] : (view[mid - 1] + view[mid]) * 0.5;
}

const DEFAULTS = Object.freeze({
  qualityMode: QUALITY_MODES.AUTO,
  quality: QUALITY_TIERS.HIGH,
  sensitivity: 1.0,
  touchSensitivity: 1.0,
  adsSensitivityScale: 0.6,
  reducedFlash: false,
  flashIntensity: 1.0,
  caIntensity: 1.0,
  screenShake: 1.0,
  haptics: true,
  holdToKeepOpen: true,
  fov: 80,
  masterVolume: 1.0,
  sfxVolume: 1.0,
  musicVolume: 0.6,
  voiceVolume: 1.0,
  ambienceVolume: 1.0,
});

function readStoredSettings() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredSettings(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors in restricted or private browser contexts.
  }
}

export function normalizeQualityMode(value) {
  if (typeof value !== 'string') return QUALITY_MODES.AUTO;
  const lower = value.toLowerCase();
  if (lower === 'low') return QUALITY_MODES.LOW;
  if (lower === 'medium') return QUALITY_MODES.MEDIUM;
  if (lower === 'high') return QUALITY_MODES.HIGH;
  return QUALITY_MODES.AUTO;
}

/** Assets and shaders come in two tiers. Medium takes the High ones except on a phone or a weak GPU. */
export function resolveQualityTier(mode, preferLow) {
  if (mode === QUALITY_MODES.LOW) return QUALITY_TIERS.LOW;
  if (mode === QUALITY_MODES.HIGH) return QUALITY_TIERS.HIGH;
  return preferLow ? QUALITY_TIERS.LOW : QUALITY_TIERS.HIGH;
}

/**
 * Central runtime settings store for quality tier, look sensitivity, and
 * photosensitivity controls. Supports URL overrides (`?low=1`, `?test=1`).
 */
export function createSettings(search = window.location.search) {
  const params = new URLSearchParams(search);
  const stored = readStoredSettings();

  const urlForcesLow = params.get('low') === '1' || params.get('quality')?.toLowerCase() === 'low';
  const urlForcesHigh = params.get('low') === '0' || params.get('quality')?.toLowerCase() === 'high';
  const urlForcesMedium = params.get('quality')?.toLowerCase() === 'medium';
  const isTouchDevice = detectTouchDevice();
  const isMobileUA = detectMobileUA();

  // Hardware & Auto-quality frame-time governor state.
  const autoState = {
    gpuRenderer: '',
    isTouchDevice,
    isMobileUA,
    isLowEndGpu: false,
    isLowMemory: typeof navigator !== 'undefined' && Number(navigator.deviceMemory) > 0 && Number(navigator.deviceMemory) <= 4,
    isSoftwareRenderer: false,
    warmFramesSeen: 0,
    initialSampleCount: 0,
    initialSampleDone: false,
    initialMedianMs: 0,
    rollingCursor: 0,
    rollingCount: 0,
    rollingMedianMs: 0,
    overBudgetFrames: 0,
    autoDowngraded: false,
    autoReason: isTouchDevice || isMobileUA ? 'mobile-device' : 'default-high',
  };
  const initialSamples = new Float64Array(AUTO_INITIAL_SAMPLE_FRAMES);
  const rollingSamples = new Float64Array(AUTO_ROLLING_WINDOW);

  function shouldAutoPreferLow(mode = state.qualityMode) {
    return Boolean(
      autoState.isTouchDevice ||
        autoState.isMobileUA ||
        autoState.isLowEndGpu ||
        autoState.isLowMemory ||
        (autoState.autoDowngraded && mode === QUALITY_MODES.AUTO)
    );
  }

  function resetAutoSampling() {
    autoState.warmFramesSeen = 0;
    autoState.initialSampleCount = 0;
    autoState.initialSampleDone = false;
    autoState.initialMedianMs = 0;
    autoState.rollingCursor = 0;
    autoState.rollingCount = 0;
    autoState.rollingMedianMs = 0;
    autoState.overBudgetFrames = 0;
    autoState.autoDowngraded = false;
    autoState.autoReason =
      autoState.isTouchDevice || autoState.isMobileUA
        ? 'mobile-device'
        : autoState.isLowEndGpu
          ? 'low-end-gpu'
          : autoState.isLowMemory
            ? 'low-memory'
            : 'default-high';
  }

  const initialQualityMode = urlForcesLow
    ? QUALITY_MODES.LOW
    : urlForcesHigh
      ? QUALITY_MODES.HIGH
      : urlForcesMedium
        ? QUALITY_MODES.MEDIUM
        : stored.qualityMode !== undefined
          ? normalizeQualityMode(stored.qualityMode)
          : stored.quality !== undefined
            ? normalizeQualityMode(stored.quality)
            : QUALITY_MODES.AUTO;

  const state = {
    qualityMode: initialQualityMode,
    quality: resolveQualityTier(initialQualityMode, shouldAutoPreferLow(initialQualityMode)),
    sensitivity: clamp(Number(stored.sensitivity ?? DEFAULTS.sensitivity) || DEFAULTS.sensitivity, 0.1, 5.0),
    touchSensitivity: clamp(Number(stored.touchSensitivity ?? stored.sensitivity ?? DEFAULTS.touchSensitivity) || DEFAULTS.touchSensitivity, 0.1, 5.0),
    adsSensitivityScale: clamp(
      Number(stored.adsSensitivityScale ?? DEFAULTS.adsSensitivityScale) || DEFAULTS.adsSensitivityScale,
      0.1,
      1.5
    ),
    reducedFlash: Boolean(stored.reducedFlash ?? DEFAULTS.reducedFlash),
    flashIntensity: clamp(
      Number(stored.flashIntensity ?? DEFAULTS.flashIntensity),
      0.0,
      1.0
    ),
    caIntensity: clamp(
      Number(stored.caIntensity ?? DEFAULTS.caIntensity),
      0.0,
      1.0
    ),
    screenShake: clamp(
      Number(stored.screenShake ?? defaultScreenShake()),
      0.0,
      1.0
    ),
    haptics: stored.haptics !== undefined ? Boolean(stored.haptics) : DEFAULTS.haptics,
    holdToKeepOpen: stored.holdToKeepOpen !== undefined ? Boolean(stored.holdToKeepOpen) : (detectTouchDevice() ? true : DEFAULTS.holdToKeepOpen),
    fov: clamp(Number(stored.fov ?? DEFAULTS.fov) || DEFAULTS.fov, 60, 110),
    masterVolume: clamp(Number(stored.masterVolume ?? DEFAULTS.masterVolume), 0.0, 1.0),
    sfxVolume: clamp(Number(stored.sfxVolume ?? DEFAULTS.sfxVolume), 0.0, 1.0),
    musicVolume: clamp(Number(stored.musicVolume ?? DEFAULTS.musicVolume), 0.0, 1.0),
    voiceVolume: clamp(Number(stored.voiceVolume ?? DEFAULTS.voiceVolume), 0.0, 1.0),
    ambienceVolume: clamp(Number(stored.ambienceVolume ?? DEFAULTS.ambienceVolume), 0.0, 1.0),
  };

  if (Number.isNaN(state.flashIntensity)) state.flashIntensity = DEFAULTS.flashIntensity;
  if (Number.isNaN(state.caIntensity)) state.caIntensity = DEFAULTS.caIntensity;
  if (Number.isNaN(state.screenShake)) state.screenShake = DEFAULTS.screenShake;
  if (Number.isNaN(state.masterVolume)) state.masterVolume = DEFAULTS.masterVolume;
  if (Number.isNaN(state.sfxVolume)) state.sfxVolume = DEFAULTS.sfxVolume;
  if (Number.isNaN(state.musicVolume)) state.musicVolume = DEFAULTS.musicVolume;
  if (Number.isNaN(state.voiceVolume)) state.voiceVolume = DEFAULTS.voiceVolume;
  if (Number.isNaN(state.ambienceVolume)) state.ambienceVolume = DEFAULTS.ambienceVolume;

  const listeners = new Set();

  function notify(changedKey) {
    for (const listener of listeners) {
      listener(state, changedKey);
    }
  }

  function persist() {
    writeStoredSettings(state);
  }

  const isMobileDevice = Boolean(isTouchDevice || isMobileUA);
  const governor = new DynamicResolutionGovernor({
    devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    isMobile: isMobileDevice,
    isLowEndGpu: false,
    isSoftwareRenderer: false,
    onChange() {
      notify('dynamicRes');
    },
  });
  governor.setMode(initialQualityMode.toLowerCase());

  return {
    state,

    get quality() {
      return state.quality;
    },

    get qualityMode() {
      return state.qualityMode;
    },

    get autoQualityTier() {
      return shouldAutoPreferLow() ? QUALITY_TIERS.LOW : QUALITY_TIERS.HIGH;
    },

    get isMobileDevice() {
      return isMobileDevice;
    },

    getDynamicRung() {
      return governor.rung;
    },

    getDynamicResState() {
      return governor.getState();
    },

    adaptFrameTime(dtSeconds, opts) {
      return governor.adapt(dtSeconds, opts);
    },

    holdDynamicRes() {
      governor.hold();
    },

    /**
     * Inspects the WebGL renderer string once at boot to identify mobile/low-end GPUs
     * or headless software rasterizers (SwiftShader/llvmpipe).
     */
    probeGpu(renderer) {
      try {
        const gl = renderer?.getContext?.();
        if (!gl) return this.getAutoQualityState();
        const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
        const rawRenderer = debugExt
          ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER);
        const gpuStr = String(rawRenderer || '');
        autoState.gpuRenderer = gpuStr;
        autoState.isSoftwareRenderer = /swiftshader|llvmpipe|software|basic render/i.test(gpuStr);
        autoState.isLowEndGpu =
          !autoState.isSoftwareRenderer &&
          /mali-g3|mali-g5|mali-t|mali-4|adreno.*(3\d\d|4\d\d|5\d\d|61\d)|powervr|intel.*(hd graphics [2345]\d\d|uhd graphics 60[05])/i.test(
            gpuStr
          );

        governor.setHardware({
          isMobile: isMobileDevice,
          isLowEndGpu: autoState.isLowEndGpu,
          isSoftwareRenderer: autoState.isSoftwareRenderer,
          devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
        });

        const adaptive = state.qualityMode === QUALITY_MODES.AUTO || state.qualityMode === QUALITY_MODES.MEDIUM;
        if (adaptive && shouldAutoPreferLow()) {
          if (state.quality !== QUALITY_TIERS.LOW) {
            state.quality = QUALITY_TIERS.LOW;
            autoState.autoReason = autoState.isTouchDevice || autoState.isMobileUA ? 'mobile-device' : 'low-end-gpu';
            notify('quality');
          }
        }
      } catch {
        // Ignore restricted WebGL debug info contexts.
      }
      return this.getAutoQualityState();
    },

    /**
     * Feeds live rAF frame duration (ms) into the Auto quality governor:
     * 1. Short post-load sample (24 frames after 8 settle frames): picks Low if median > 20 ms.
     * 2. Sustained step-down: steps High -> Low if rolling median stays > 20 ms for 45 frames.
     * Skipped on headless software rasterizers (SwiftShader) unless forceEvaluate is true.
     */
    recordFrameTime(frameMs, { forceEvaluate = false } = {}) {
      if (state.qualityMode !== QUALITY_MODES.AUTO || state.quality === QUALITY_TIERS.LOW) {
        return false;
      }
      if (!forceEvaluate) {
        if (autoState.isSoftwareRenderer) return false;
        if (typeof document !== 'undefined' && document.hidden) return false;
      }
      const ms = Number(frameMs);
      if (!Number.isFinite(ms) || ms <= 0 || ms > 250) return false;

      // 1. Short initial sample after load.
      if (!autoState.initialSampleDone) {
        if (autoState.warmFramesSeen < AUTO_WARM_SKIP_FRAMES) {
          autoState.warmFramesSeen += 1;
          return false;
        }
        initialSamples[autoState.initialSampleCount] = ms;
        autoState.initialSampleCount += 1;
        if (autoState.initialSampleCount >= AUTO_INITIAL_SAMPLE_FRAMES) {
          autoState.initialSampleDone = true;
          autoState.initialMedianMs = computeMedian(initialSamples, autoState.initialSampleCount);
          if (autoState.initialMedianMs > AUTO_FRAME_BUDGET_MS) {
            autoState.autoDowngraded = true;
            autoState.autoReason = 'initial-frame-sample';
            state.quality = QUALITY_TIERS.LOW;
            notify('quality');
            return true;
          }
        }
        return false;
      }

      // 2. Continuous rolling monitor: step down if frame time stays over 20 ms.
      rollingSamples[autoState.rollingCursor] = ms;
      autoState.rollingCursor = (autoState.rollingCursor + 1) % AUTO_ROLLING_WINDOW;
      if (autoState.rollingCount < AUTO_ROLLING_WINDOW) autoState.rollingCount += 1;

      const rollingMed = computeMedian(rollingSamples, autoState.rollingCount);
      autoState.rollingMedianMs = rollingMed;

      if (rollingMed > AUTO_FRAME_BUDGET_MS) {
        autoState.overBudgetFrames += 1;
        if (autoState.overBudgetFrames >= AUTO_STEPDOWN_CONSECUTIVE) {
          autoState.autoDowngraded = true;
          autoState.autoReason = 'sustained-frame-time';
          state.quality = QUALITY_TIERS.LOW;
          notify('quality');
          return true;
        }
      } else if (autoState.overBudgetFrames > 0) {
        autoState.overBudgetFrames = Math.max(0, autoState.overBudgetFrames - 2);
      }

      return false;
    },

    getAutoQualityState() {
      return {
        gpuRenderer: autoState.gpuRenderer,
        isTouchDevice: autoState.isTouchDevice,
        isMobileUA: autoState.isMobileUA,
        isLowEndGpu: autoState.isLowEndGpu,
        isSoftwareRenderer: autoState.isSoftwareRenderer,
        initialSampleDone: autoState.initialSampleDone,
        initialMedianMs: Number(autoState.initialMedianMs.toFixed(2)),
        rollingMedianMs: Number(autoState.rollingMedianMs.toFixed(2)),
        overBudgetFrames: autoState.overBudgetFrames,
        autoDowngraded: autoState.autoDowngraded,
        autoReason: autoState.autoReason,
        budgetMs: AUTO_FRAME_BUDGET_MS,
      };
    },

    setQualityMode(mode) {
      const nextMode = normalizeQualityMode(mode);
      if (nextMode === QUALITY_MODES.AUTO) {
        resetAutoSampling();
      }
      const nextTier = resolveQualityTier(nextMode, shouldAutoPreferLow(nextMode));
      const changed = state.qualityMode !== nextMode || state.quality !== nextTier;
      state.qualityMode = nextMode;
      state.quality = nextTier;
      governor.setMode(nextMode.toLowerCase());
      if (!changed) return nextTier;
      persist();
      notify('quality');
      return nextTier;
    },

    setQuality(tier) {
      const nextMode = normalizeQualityMode(tier);
      if (nextMode === QUALITY_MODES.AUTO) {
        resetAutoSampling();
      }
      const nextTier = resolveQualityTier(nextMode, shouldAutoPreferLow(nextMode));
      const changed = state.qualityMode !== nextMode || state.quality !== nextTier;
      state.qualityMode = nextMode;
      state.quality = nextTier;
      governor.setMode(nextMode.toLowerCase());
      if (!changed) return nextTier;
      persist();
      notify('quality');
      return nextTier;
    },

    get sensitivity() {
      return state.sensitivity;
    },

    setSensitivity(value) {
      const next = clamp(Number(value) || DEFAULTS.sensitivity, 0.1, 5.0);
      if (state.sensitivity === next) return next;
      state.sensitivity = next;
      persist();
      notify('sensitivity');
      return next;
    },

    setReducedFlash(enabled) {
      const next = Boolean(enabled);
      if (state.reducedFlash === next) return next;
      state.reducedFlash = next;
      persist();
      notify('reducedFlash');
      return next;
    },

    setFlashIntensity(value) {
      const next = clamp(Number(value), 0.0, 1.0);
      if (Number.isNaN(next) || state.flashIntensity === next) return state.flashIntensity;
      state.flashIntensity = next;
      persist();
      notify('flashIntensity');
      return next;
    },

    setCaIntensity(value) {
      const next = clamp(Number(value), 0.0, 1.0);
      if (Number.isNaN(next) || state.caIntensity === next) return state.caIntensity;
      state.caIntensity = next;
      persist();
      notify('caIntensity');
      return next;
    },

    setScreenShake(value) {
      const next = clamp(Number(value), 0.0, 1.0);
      if (Number.isNaN(next) || state.screenShake === next) return state.screenShake;
      state.screenShake = next;
      persist();
      notify('screenShake');
      return next;
    },

    setHoldToKeepOpen(enabled) {
      const next = Boolean(enabled);
      if (state.holdToKeepOpen === next) return next;
      state.holdToKeepOpen = next;
      persist();
      notify('holdToKeepOpen');
      return next;
    },

    setHaptics(enabled) {
      const next = Boolean(enabled);
      if (state.haptics === next) return next;
      state.haptics = next;
      persist();
      notify('haptics');
      return next;
    },

    setTouchSensitivity(value) {
      const next = clamp(Number(value) || DEFAULTS.touchSensitivity, 0.1, 5.0);
      if (state.touchSensitivity === next) return next;
      state.touchSensitivity = next;
      persist();
      notify('touchSensitivity');
      return next;
    },

    /** Everything, on top of the other volumes. */
    setMasterVolume(value) {
      const next = clamp(Number(value), 0.0, 1.0);
      if (Number.isNaN(next) || state.masterVolume === next) return state.masterVolume;
      state.masterVolume = next;
      persist();
      notify('masterVolume');
      return next;
    },

    /** Gunfire, impacts, foley, the shift and set pieces. */
    setSfxVolume(value) {
      const next = clamp(Number(value), 0.0, 1.0);
      if (Number.isNaN(next) || state.sfxVolume === next) return state.sfxVolume;
      state.sfxVolume = next;
      persist();
      notify('sfxVolume');
      return next;
    },

    setMusicVolume(value) {
      const next = clamp(Number(value), 0.0, 1.0);
      if (Number.isNaN(next) || state.musicVolume === next) return state.musicVolume;
      state.musicVolume = next;
      persist();
      notify('musicVolume');
      return next;
    },

    setVoiceVolume(value) {
      const next = clamp(Number(value), 0.0, 1.0);
      if (Number.isNaN(next) || state.voiceVolume === next) return state.voiceVolume;
      state.voiceVolume = next;
      persist();
      notify('voiceVolume');
      return next;
    },

    /** Ambience loops and the storm bed (rain, wind, thunder). */
    setAmbienceVolume(value) {
      const next = clamp(Number(value), 0.0, 1.0);
      if (Number.isNaN(next) || state.ambienceVolume === next) return state.ambienceVolume;
      state.ambienceVolume = next;
      persist();
      notify('ambienceVolume');
      return next;
    },

    /**
     * Pixel ratio cap driven by the dynamic resolution governor (mobile capped <= 1.5 Auto / <= 1.75 High).
     */
    getMaxPixelRatio() {
      return governor.rung.ratio;
    },

    /**
     * Shadow map resolution driven by the dynamic resolution governor.
     */
    getShadowMapSize() {
      return governor.rung.shadowSize;
    },

    /**
     * Subscribe to setting updates. Returns an unsubscribe function.
     */
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    snapshot() {
      return { ...state };
    },
  };
}
