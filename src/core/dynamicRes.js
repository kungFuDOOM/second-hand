/**
 * BVS-inspired dynamic resolution & adaptive graphics governor.
 * Steps smoothly down a ladder of rendering costs when frame rate drops below target
 * and climbs back up only after sustained headroom, with probation banning so it
 * never oscillates between two rungs.
 */

const TARGET_FPS = 54;
const HEADROOM_FPS = 58;
const WINDOW_SECONDS = 1.5;
const SETTLE_SECONDS = 1.5;
const STALL_SECONDS = 0.5;
const CLIMB_AFTER_SECONDS = 8.0;
const PROBATION_SECONDS = 15.0;
const MAX_CLIMBS = 3;
const MAX_SAMPLES = 256;

/**
 * Builds the adaptive performance ladder for either mobile/handheld or desktop.
 * Each rung changes one thing at a time (least visually disruptive first).
 */
export function buildPerformanceLadder({ devicePixelRatio = 1, isMobile = false } = {}) {
  const dpr = Math.max(1, Number(devicePixelRatio) || 1);
  if (isMobile) {
    // Cap iPhone / mobile pixel ratio around 1.5 (never 3.0!) and disable heavy post/shadows.
    const topRatio = Math.min(dpr, 1.5);
    const midRatio = Math.min(topRatio, 1.25);
    const baseRatio = Math.min(midRatio, 1.05);
    const floorRatio = Math.min(baseRatio, 0.85);
    const ladder = [];
    const pushRung = (rung) => {
      const prev = ladder[ladder.length - 1];
      if (
        prev &&
        Math.abs(prev.ratio - rung.ratio) < 0.02 &&
        prev.shadows === rung.shadows &&
        prev.shadowSize === rung.shadowSize &&
        prev.directRender === rung.directRender
      ) {
        return;
      }
      ladder.push(Object.freeze(rung));
    };

    pushRung({
      label: 'mobile-high',
      ratio: topRatio,
      gtao: false,
      bloom: false,
      smaa: false,
      shadows: true,
      shadowSize: 1024,
      shadowEvery: 0, // 0 = baked on timeline/zone swap only
      directRender: true,
      lowAssets: true,
    });
    pushRung({
      label: 'mobile-med',
      ratio: midRatio,
      gtao: false,
      bloom: false,
      smaa: false,
      shadows: true,
      shadowSize: 512,
      shadowEvery: 0,
      directRender: true,
      lowAssets: true,
    });
    pushRung({
      label: 'mobile-base',
      ratio: baseRatio,
      gtao: false,
      bloom: false,
      smaa: false,
      shadows: true,
      shadowSize: 512,
      shadowEvery: 0,
      directRender: true,
      lowAssets: true,
    });
    pushRung({
      label: 'mobile-floor',
      ratio: floorRatio,
      gtao: false,
      bloom: false,
      smaa: false,
      shadows: false,
      shadowSize: 512,
      shadowEvery: 0,
      directRender: true,
      lowAssets: true,
    });

    // Forced mobile High still caps DPR <= 1.75 and keeps expensive GTAO/SMAA off so Safari stays playable.
    const forcedHigh = Object.freeze({
      label: 'mobile-forced-high',
      ratio: Math.min(dpr, 1.75),
      gtao: false,
      bloom: false,
      smaa: false,
      shadows: true,
      shadowSize: 1024,
      shadowEvery: 0,
      directRender: true,
      lowAssets: true,
    });

    const forcedLow = ladder[Math.min(2, ladder.length - 1)];
    const forcedMedium = Object.freeze({ ...forcedHigh, label: 'mobile-forced-medium', ratio: Math.min(dpr, 1.4), shadowSize: 1024 });
    return { auto: ladder, high: [forcedHigh], medium: [forcedMedium], low: [forcedLow] };
  }

  // Desktop ladder: High preserves full look; Auto steps down least-visible costs first.
  const maxRatio = Math.min(dpr, 1.75);
  const midRatio = Math.min(maxRatio, 1.25);
  const oneRatio = Math.min(midRatio, 1.0);
  const floorRatio = Math.min(oneRatio, 0.85);

  const high = Object.freeze({
    label: 'desktop-high',
    ratio: maxRatio,
    gtao: true,
    bloom: true,
    smaa: true,
    shadows: true,
    shadowSize: 2048,
    shadowEvery: 2,
    directRender: false,
    lowAssets: false,
  });

  const low = Object.freeze({
    label: 'desktop-low',
    ratio: Math.min(dpr, 1.25),
    gtao: false,
    bloom: false,
    smaa: false,
    shadows: true,
    shadowSize: 1024,
    shadowEvery: 0,
    directRender: true,
    lowAssets: true,
  });

  // Medium keeps bloom, edge smoothing and the full grade; it gives up ambient occlusion, pixels and shadow detail.
  const medium = Object.freeze({
    ...high,
    label: 'desktop-medium',
    ratio: Math.min(dpr, 1.25),
    gtao: false,
    shadowSize: 1024,
    shadowEvery: 0,
  });

  const auto = [high];
  const step = (label, patch) => {
    const prev = auto[auto.length - 1];
    auto.push(Object.freeze({ ...prev, ...patch, label }));
  };

  step('desktop-shadow-baked', { shadowEvery: 0 });
  if (maxRatio > midRatio + 0.05) {
    step('desktop-dpr-mid', { ratio: midRatio });
  }
  step('desktop-no-smaa', { smaa: false });
  step('desktop-no-gtao', { gtao: false });
  step('desktop-no-bloom', { bloom: false, shadowSize: 1024, lowAssets: true });
  if (midRatio > oneRatio + 0.05) {
    step('desktop-dpr-1', { ratio: oneRatio, directRender: true });
  } else {
    step('desktop-direct', { directRender: true });
  }
  if (oneRatio > floorRatio + 0.05) {
    step('desktop-floor', { ratio: floorRatio });
  }

  return { auto, high: [high], medium: [medium], low: [low] };
}

export class DynamicResolutionGovernor {
  constructor({
    devicePixelRatio = 1,
    isMobile = false,
    isLowEndGpu = false,
    isSoftwareRenderer = false,
    onChange = null,
  } = {}) {
    this.isMobile = Boolean(isMobile);
    this.isLowEndGpu = Boolean(isLowEndGpu);
    this.isSoftwareRenderer = Boolean(isSoftwareRenderer);
    this.onChange = typeof onChange === 'function' ? onChange : () => {};
    this.tiers = buildPerformanceLadder({ devicePixelRatio, isMobile: this.isMobile });
    this.mode = 'auto'; // 'auto' | 'high' | 'medium' | 'low'
    this.startLevel = this._computeStartLevel();
    this.level = this.startLevel;

    this.deltas = new Float32Array(MAX_SAMPLES);
    this.frames = 0;
    this.elapsed = 0;
    this.slowWindows = 0;
    this.headroomSeconds = 0;
    this.settleSeconds = SETTLE_SECONDS;
    this.climbs = 0;
    this.probation = false;
    this.sinceClimb = 0;
    this.banned = new Set();
    this.refreshHz = null;
    this.lastWindowFps = null;
    this.forced = false;
  }

  _computeStartLevel() {
    const auto = this.tiers.auto;
    if (this.isMobile) {
      // Start at mobile-high (DPR <= 1.5, direct render, baked shadows) — iPhone 17 Pro Max holds 60+ fps here easily.
      return 0;
    }
    if (this.isSoftwareRenderer) {
      // On SwiftShader / headless verification, start on a fast rung without changing quality contract.
      const idx = auto.findIndex((t) => !t.gtao && !t.bloom);
      return idx >= 0 ? idx : 0;
    }
    if (this.isLowEndGpu) {
      const idx = auto.findIndex((t) => !t.gtao);
      return idx >= 0 ? idx : 0;
    }
    return 0;
  }

  get rung() {
    const list = this.tiers[this.mode] || this.tiers.auto;
    return list[Math.min(this.level, list.length - 1)];
  }

  setHardware({ isMobile, isLowEndGpu, isSoftwareRenderer, devicePixelRatio } = {}) {
    let rebuilt = false;
    if (typeof isMobile === 'boolean' && isMobile !== this.isMobile) {
      this.isMobile = isMobile;
      rebuilt = true;
    }
    if (typeof isLowEndGpu === 'boolean') this.isLowEndGpu = isLowEndGpu;
    if (typeof isSoftwareRenderer === 'boolean') this.isSoftwareRenderer = isSoftwareRenderer;
    if (rebuilt || typeof devicePixelRatio === 'number') {
      this.tiers = buildPerformanceLadder({
        devicePixelRatio: devicePixelRatio ?? 1,
        isMobile: this.isMobile,
      });
    }
    this.startLevel = this._computeStartLevel();
    if (this.mode === 'auto' && !this.forced) {
      this.level = Math.min(this.startLevel, this.tiers.auto.length - 1);
      this.restart(SETTLE_SECONDS);
    }
  }

  setMode(mode) {
    const normalized = ['high', 'medium', 'low'].includes(mode) ? mode : 'auto';
    this.mode = normalized;
    this.level = normalized === 'auto' ? this.startLevel : 0;
    this.forced = false;
    this.probation = false;
    this.restart(SETTLE_SECONDS);
    this.onChange(this.rung, this.getState());
    return this.rung;
  }

  restart(settle = SETTLE_SECONDS) {
    this.frames = 0;
    this.elapsed = 0;
    this.slowWindows = 0;
    this.headroomSeconds = 0;
    this.settleSeconds = settle;
  }

  hold() {
    this.restart(Math.max(this.settleSeconds, SETTLE_SECONDS));
  }

  /**
   * Feeds real frame delta in seconds (unclamped, so stalls >= 0.5 s are ignored cleanly).
   * Returns true if a rung change occurred.
   */
  adapt(dtSeconds, { forceEvaluate = false } = {}) {
    if (this.mode !== 'auto' || this.forced) return false;
    if (!forceEvaluate && this.isSoftwareRenderer) return false;
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return false;

    if (dtSeconds >= STALL_SECONDS) {
      this.restart(Math.max(this.settleSeconds, 0.5));
      return false;
    }
    if (this.settleSeconds > 0) {
      this.settleSeconds -= dtSeconds;
      return false;
    }

    this.sinceClimb += dtSeconds;
    if (this.frames < MAX_SAMPLES) {
      this.deltas[this.frames] = dtSeconds;
    }
    this.frames += 1;
    this.elapsed += dtSeconds;

    if (this.elapsed < WINDOW_SECONDS) return false;

    const span = this.elapsed;
    const count = Math.min(this.frames, MAX_SAMPLES);
    const view = this.deltas.subarray(0, count);
    view.sort();
    const medianDt = view[count >> 1];
    const fps = this.frames / span;
    this.lastWindowFps = fps;
    this.frames = 0;
    this.elapsed = 0;

    if (medianDt > 0 && 1 / medianDt > TARGET_FPS - 1) {
      this.refreshHz = Math.max(this.refreshHz || 0, 1 / medianDt);
    }
    const refresh = this.refreshHz || 60;
    const stepDownThreshold = Math.min(TARGET_FPS, refresh * 0.9);

    if (fps < stepDownThreshold) {
      this.headroomSeconds = 0;
      this.slowWindows += 1;
      if (this.slowWindows >= 2 && this.level < this.tiers.auto.length - 1) {
        return this.stepDown();
      }
      return false;
    }

    this.slowWindows = 0;
    const climbThreshold = Math.min(HEADROOM_FPS, refresh * 0.95);
    this.headroomSeconds = fps >= climbThreshold ? this.headroomSeconds + span : 0;
    if (
      this.headroomSeconds >= CLIMB_AFTER_SECONDS &&
      this.level > 0 &&
      this.climbs < MAX_CLIMBS &&
      !this.banned.has(this.level - 1)
    ) {
      return this.stepUp();
    }
    return false;
  }

  stepDown() {
    if (this.level >= this.tiers.auto.length - 1) return false;
    if (this.probation && this.sinceClimb < PROBATION_SECONDS) {
      this.banned.add(this.level);
    }
    this.probation = false;
    this.level += 1;
    this.restart(SETTLE_SECONDS);
    this.onChange(this.rung, this.getState());
    return true;
  }

  stepUp() {
    if (this.level <= 0) return false;
    this.level -= 1;
    this.climbs += 1;
    this.probation = true;
    this.sinceClimb = 0;
    this.restart(SETTLE_SECONDS);
    this.onChange(this.rung, this.getState());
    return true;
  }

  getState() {
    const r = this.rung;
    return {
      mode: this.mode,
      level: this.level,
      levels: this.tiers[this.mode]?.length || 1,
      label: r.label,
      ratio: Number(r.ratio.toFixed(2)),
      directRender: r.directRender,
      shadows: r.shadows,
      shadowSize: r.shadowSize,
      shadowEvery: r.shadowEvery,
      gtao: r.gtao,
      bloom: r.bloom,
      smaa: r.smaa,
      climbs: this.climbs,
      banned: Array.from(this.banned),
      lastWindowFps: this.lastWindowFps !== null ? Number(this.lastWindowFps.toFixed(1)) : null,
    };
  }
}
