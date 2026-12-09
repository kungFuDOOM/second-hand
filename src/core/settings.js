import { clamp } from './math.js';

const STORAGE_KEY = 'sh-settings';

export const QUALITY_TIERS = Object.freeze({
  HIGH: 'High',
  LOW: 'Low',
});

/**
 * Detects touch-first devices via coarse pointer media query or touch capability.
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

const DEFAULTS = Object.freeze({
  quality: QUALITY_TIERS.HIGH,
  sensitivity: 1.0,
  adsSensitivityScale: 0.6,
  reducedFlash: false,
  flashIntensity: 1.0,
  caIntensity: 1.0,
  fov: 80,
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

function normalizeQuality(value) {
  if (typeof value !== 'string') return QUALITY_TIERS.HIGH;
  return value.toLowerCase() === 'low' ? QUALITY_TIERS.LOW : QUALITY_TIERS.HIGH;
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
  const isTouchDevice = detectTouchDevice();
  const defaultQuality = isTouchDevice ? QUALITY_TIERS.LOW : DEFAULTS.quality;

  const state = {
    quality: urlForcesLow
      ? QUALITY_TIERS.LOW
      : urlForcesHigh
        ? QUALITY_TIERS.HIGH
        : normalizeQuality(stored.quality ?? defaultQuality),
    sensitivity: clamp(Number(stored.sensitivity ?? DEFAULTS.sensitivity) || DEFAULTS.sensitivity, 0.1, 5.0),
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
    fov: clamp(Number(stored.fov ?? DEFAULTS.fov) || DEFAULTS.fov, 60, 110),
  };

  if (Number.isNaN(state.flashIntensity)) state.flashIntensity = DEFAULTS.flashIntensity;
  if (Number.isNaN(state.caIntensity)) state.caIntensity = DEFAULTS.caIntensity;

  const listeners = new Set();

  function notify(changedKey) {
    for (const listener of listeners) {
      listener(state, changedKey);
    }
  }

  function persist() {
    writeStoredSettings(state);
  }

  return {
    state,

    get quality() {
      return state.quality;
    },

    setQuality(tier) {
      const next = normalizeQuality(tier);
      if (state.quality === next) return next;
      state.quality = next;
      persist();
      notify('quality');
      return next;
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

    /**
     * Pixel ratio cap per quality tier (PLAN.md section 5).
     */
    getMaxPixelRatio() {
      return state.quality === QUALITY_TIERS.LOW ? 1.25 : 2.0;
    },

    /**
     * Shadow map resolution per quality tier (PLAN.md section 5).
     */
    getShadowMapSize() {
      return state.quality === QUALITY_TIERS.LOW ? 1024 : 2048;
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
