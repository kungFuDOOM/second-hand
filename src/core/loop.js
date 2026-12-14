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
    onFrameSample: hooks.onFrameSample ?? noop,
  };

  let running = false;
  let rafId = 0;
  let lastTimestamp = 0;
  let profilingEnabled = false;

  // Per-stage frame timings (rolling EMA + last sample, in ms).
  const STAGE_NAMES = ['input', 'shift', 'player', 'combat', 'presentation', 'render'];
  const stageStats = Object.fromEntries(
    STAGE_NAMES.map((name) => [name, { lastMs: 0, avgMs: 0, samples: 0 }])
  );

  function recordStage(name, ms) {
    const s = stageStats[name];
    s.lastMs = ms;
    s.samples += 1;
    const alpha = s.samples <= 1 ? 1.0 : Math.max(0.06, 1.0 / Math.min(s.samples, 30));
    s.avgMs = s.avgMs + (ms - s.avgMs) * alpha;
  }

  // Ring buffer for rolling frame-time telemetry (milliseconds).
  const frameTimes = new Float64Array(TELEMETRY_WINDOW);
  const sortedScratch = new Float64Array(TELEMETRY_WINDOW);
  let sampleCursor = 0;
  let sampleCount = 0;
  let rollingSum = 0;
  let statsFrameCounter = 0;
  let statsDirty = false;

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

  function recomputeWindowStats() {
    if (sampleCount === 0) return;
    let max = 0;
    for (let i = 0; i < sampleCount; i++) {
      const v = frameTimes[i];
      sortedScratch[i] = v;
      if (v > max) max = v;
    }
    const view = sortedScratch.subarray(0, sampleCount);
    view.sort();
    const mid = sampleCount >> 1;
    telemetry.medianFrameMs =
      sampleCount % 2 === 1 ? view[mid] : (view[mid - 1] + view[mid]) * 0.5;
    telemetry.maxFrameMs = max;
    statsDirty = false;
    statsFrameCounter = 0;
  }

  function recordFrameTime(frameDeltaMs, workMs) {
    if (sampleCount === TELEMETRY_WINDOW) {
      rollingSum -= frameTimes[sampleCursor];
    } else {
      sampleCount += 1;
    }
    frameTimes[sampleCursor] = frameDeltaMs;
    rollingSum += frameDeltaMs;
    sampleCursor = (sampleCursor + 1) % TELEMETRY_WINDOW;

    const avg = rollingSum / sampleCount;
    telemetry.lastRawDtMs = frameDeltaMs;
    telemetry.lastFrameWorkMs = workMs;
    telemetry.avgFrameMs = avg;
    telemetry.fps = avg > 0 ? 1000 / avg : 0;
    statsDirty = true;
    statsFrameCounter += 1;
    if (statsFrameCounter >= 16 || sampleCount <= 4) {
      recomputeWindowStats();
    }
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

    // Strict per-frame execution order (PLAN.md section 2) with per-stage timing & optional performance.mark.
    const mark = profilingEnabled;
    if (mark) performance.mark('sh:frame:start');

    const t0 = performance.now();
    if (mark) performance.mark('sh:stage:input:start');
    const cmd = stages.sampleInput(dt, now);
    const t1 = performance.now();
    if (mark) {
      performance.mark('sh:stage:input:end');
      performance.measure('sh:stage:input', 'sh:stage:input:start', 'sh:stage:input:end');
      performance.mark('sh:stage:shift:start');
    }
    stages.resolveShift(dt, cmd);
    const t2 = performance.now();
    if (mark) {
      performance.mark('sh:stage:shift:end');
      performance.measure('sh:stage:shift', 'sh:stage:shift:start', 'sh:stage:shift:end');
      performance.mark('sh:stage:player:start');
    }
    stages.tickPlayer(dt, cmd);
    const t3 = performance.now();
    if (mark) {
      performance.mark('sh:stage:player:end');
      performance.measure('sh:stage:player', 'sh:stage:player:start', 'sh:stage:player:end');
      performance.mark('sh:stage:combat:start');
    }
    stages.tickCombat(dt, cmd);
    const t4 = performance.now();
    if (mark) {
      performance.mark('sh:stage:combat:end');
      performance.measure('sh:stage:combat', 'sh:stage:combat:start', 'sh:stage:combat:end');
      performance.mark('sh:stage:presentation:start');
    }
    stages.tickPresentation(dt, cmd);
    const t5 = performance.now();
    if (mark) {
      performance.mark('sh:stage:presentation:end');
      performance.measure(
        'sh:stage:presentation',
        'sh:stage:presentation:start',
        'sh:stage:presentation:end'
      );
      performance.mark('sh:stage:render:start');
    }
    stages.render(dt);
    const t6 = performance.now();
    if (mark) {
      performance.mark('sh:stage:render:end');
      performance.measure('sh:stage:render', 'sh:stage:render:start', 'sh:stage:render:end');
      performance.mark('sh:frame:end');
      performance.measure('sh:frame', 'sh:frame:start', 'sh:frame:end');
    }

    recordStage('input', t1 - t0);
    recordStage('shift', t2 - t1);
    recordStage('player', t3 - t2);
    recordStage('combat', t4 - t3);
    recordStage('presentation', t5 - t4);
    recordStage('render', t6 - t5);

    const workMs = t6 - workStart;
    recordFrameTime(rawDeltaMs, workMs);
    stages.onFrameSample(rawDeltaMs, workMs);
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

    setProfiling(enabled) {
      profilingEnabled = Boolean(enabled);
      if (profilingEnabled) {
        for (const name of STAGE_NAMES) {
          stageStats[name].lastMs = 0;
          stageStats[name].avgMs = 0;
          stageStats[name].samples = 0;
        }
        try {
          performance.clearMarks();
          performance.clearMeasures();
        } catch {
          // Ignore environments without performance.clearMarks.
        }
      }
      return profilingEnabled;
    },

    getStageTimings() {
      const stagesOut = {};
      for (const name of STAGE_NAMES) {
        stagesOut[name] = {
          lastMs: Number(stageStats[name].lastMs.toFixed(3)),
          avgMs: Number(stageStats[name].avgMs.toFixed(3)),
        };
      }
      return stagesOut;
    },

    getTelemetry() {
      if (statsDirty) {
        recomputeWindowStats();
      }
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
        stages: this.getStageTimings(),
      };
    },
  };
}
