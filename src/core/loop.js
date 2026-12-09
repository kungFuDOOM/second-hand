const MAX_DT_SECONDS = 0.05; // 50 ms dt clamp per PLAN.md section 2
const TELEMETRY_WINDOW = 120;

const noop = () => {};

/**
 * Fixed-order requestAnimationFrame loop matching PLAN.md section 2:
 *   1. sampleInput(dt, now)
 *   2. resolveShift(dt, cmd)
 *   3. tickPlayer(dt, cmd)
 *   4. tickCombat(dt, cmd)
 *   5. tickPresentation(dt, cmd)
 *   6. render(dt)
 */
export function createLoop(hooks = {}) {
  const stages = {
    sampleInput: hooks.sampleInput ?? noop,
    resolveShift: hooks.resolveShift ?? noop,
    tickPlayer: hooks.tickPlayer ?? noop,
    tickCombat: hooks.tickCombat ?? noop,
    tickPresentation: hooks.tickPresentation ?? noop,
    render: hooks.render ?? noop,
  };

  let running = false;
  let rafId = 0;
  let lastTimestamp = 0;

  // Ring buffer for rolling frame-time telemetry (milliseconds).
  const frameTimes = new Float64Array(TELEMETRY_WINDOW);
  const sortedScratch = new Float64Array(TELEMETRY_WINDOW);
  let sampleCursor = 0;
  let sampleCount = 0;

  const telemetry = {
    frameCount: 0,
    elapsedSeconds: 0,
    lastDt: 0,
    lastRawDtMs: 0,
    lastFrameWorkMs: 0,
    medianFrameMs: 0,
    avgFrameMs: 0,
    maxFrameMs: 0,
    fps: 0,
  };

  function recordFrameTime(frameDeltaMs, workMs) {
    frameTimes[sampleCursor] = frameDeltaMs;
    sampleCursor = (sampleCursor + 1) % TELEMETRY_WINDOW;
    if (sampleCount < TELEMETRY_WINDOW) sampleCount += 1;

    let sum = 0;
    let max = 0;
    for (let i = 0; i < sampleCount; i++) {
      const v = frameTimes[i];
      sortedScratch[i] = v;
      sum += v;
      if (v > max) max = v;
    }

    // Sort only the populated prefix to compute rolling median.
    const view = sortedScratch.subarray(0, sampleCount);
    view.sort();
    const mid = sampleCount >> 1;
    const median =
      sampleCount % 2 === 1 ? view[mid] : (view[mid - 1] + view[mid]) * 0.5;

    const avg = sum / sampleCount;
    telemetry.lastRawDtMs = frameDeltaMs;
    telemetry.lastFrameWorkMs = workMs;
    telemetry.medianFrameMs = median;
    telemetry.avgFrameMs = avg;
    telemetry.maxFrameMs = max;
    telemetry.fps = avg > 0 ? 1000 / avg : 0;
  }

  function frame(now) {
    if (!running) return;
    rafId = window.requestAnimationFrame(frame);

    const workStart = performance.now();
    const rawDeltaMs = lastTimestamp > 0 ? now - lastTimestamp : 16.667;
    lastTimestamp = now;

    // Clamp dt to 50 ms so tab switches or software-GL hiccups never explode simulation.
    const dt = Math.min(Math.max(rawDeltaMs * 0.001, 0), MAX_DT_SECONDS);

    telemetry.frameCount += 1;
    telemetry.elapsedSeconds += dt;
    telemetry.lastDt = dt;

    // Strict per-frame execution order (PLAN.md section 2).
    const cmd = stages.sampleInput(dt, now);
    stages.resolveShift(dt, cmd);
    stages.tickPlayer(dt, cmd);
    stages.tickCombat(dt, cmd);
    stages.tickPresentation(dt, cmd);
    stages.render(dt);

    const workMs = performance.now() - workStart;
    recordFrameTime(rawDeltaMs, workMs);
  }

  return {
    telemetry,

    get running() {
      return running;
    },

    /**
     * Replace or attach stage hooks after construction if needed.
     */
    setHooks(nextHooks) {
      Object.assign(stages, nextHooks);
    },

    start() {
      if (running) return;
      running = true;
      lastTimestamp = 0;
      rafId = window.requestAnimationFrame(frame);
    },

    stop() {
      if (!running) return;
      running = false;
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    },

    getTelemetry() {
      return {
        frameCount: telemetry.frameCount,
        elapsedSeconds: Number(telemetry.elapsedSeconds.toFixed(3)),
        lastDtMs: Number((telemetry.lastDt * 1000).toFixed(2)),
        lastRawDtMs: Number(telemetry.lastRawDtMs.toFixed(2)),
        lastFrameWorkMs: Number(telemetry.lastFrameWorkMs.toFixed(2)),
        medianFrameMs: Number(telemetry.medianFrameMs.toFixed(2)),
        avgFrameMs: Number(telemetry.avgFrameMs.toFixed(2)),
        maxFrameMs: Number(telemetry.maxFrameMs.toFixed(2)),
        fps: Number(telemetry.fps.toFixed(1)),
      };
    },
  };
}
