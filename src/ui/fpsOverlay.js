const WINDOW_SIZE = 60;
const REFRESH_INTERVAL_MS = 200;
const STALL_CUTOFF_MS = 500;

let styleInjected = false;

function injectOverlayStyles() {
  if (styleInjected || typeof document === 'undefined') return;
  styleInjected = true;
  const style = document.createElement('style');
  style.id = 'sh-fps-overlay-style';
  style.textContent = `
    #fps-overlay {
      position: fixed;
      left: 50%;
      bottom: calc(8px + env(safe-area-inset-bottom, 0px));
      transform: translateX(-50%);
      z-index: 40;
      padding: 4px 10px;
      background: rgba(8, 11, 16, 0.78);
      border: 1px solid rgba(190, 210, 228, 0.24);
      border-bottom: 2px solid #46d8d2;
      color: #e9f2f7;
      font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      line-height: 1.25;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
      user-select: none;
      -webkit-user-select: none;
      text-shadow: 0 1px 2px #000;
    }

    #fps-overlay.is-warn {
      border-bottom-color: #f4b942;
      color: #ffe29a;
    }

    #fps-overlay.is-slow {
      border-bottom-color: #ff4a4a;
      color: #ffb4b4;
    }

    @media (max-width: 680px) {
      #fps-overlay {
        left: auto;
        bottom: auto;
        transform: none;
        top: calc(60px + env(safe-area-inset-top, 0px));
        right: calc(10px + env(safe-area-inset-right, 0px));
        max-width: 174px;
        white-space: normal;
        font-size: 10px;
        line-height: 1.35;
        padding: 4px 7px;
      }
    }
  `;
  document.head.appendChild(style);
}

/**
 * Lightweight ?fps=1 performance overlay.
 * - Zero per-frame allocations (fixed typed-array ring buffers + incremental sums).
 * - Ignores stall frames >= 500 ms (tab switch / boot / pause) so FPS never reads 0.
 * - Throttles DOM text updates to ~5 Hz (200 ms).
 */
export function createFpsOverlay({ renderer, settings, post, getLoop } = {}) {
  injectOverlayStyles();

  const el = document.createElement('div');
  el.id = 'fps-overlay';
  el.setAttribute('aria-live', 'off');
  el.textContent = '-- FPS  --.-ms';
  document.body.appendChild(el);

  const frameRing = new Float64Array(WINDOW_SIZE);
  const workRing = new Float64Array(WINDOW_SIZE);
  let cursor = 0;
  let count = 0;
  let frameSum = 0;
  let workSum = 0;
  let sinceRefreshMs = REFRESH_INTERVAL_MS;
  let lastTierClass = '';

  const metrics = {
    fps: 0,
    avgMs: 0,
    workMs: 0,
    maxMs: 0,
    dpr: 1,
    drawCalls: 0,
    triangles: 0,
    directRender: false,
    rungLevel: 0,
  };

  function update(rawDeltaMs, workMs) {
    // Reject boot / tab-switch / pause stall spikes so HUD never reports bogus 0 FPS.
    if (!(rawDeltaMs > 0 && rawDeltaMs < STALL_CUTOFF_MS)) return;

    const safeWork = workMs >= 0 && workMs < STALL_CUTOFF_MS ? workMs : 0;

    if (count === WINDOW_SIZE) {
      frameSum -= frameRing[cursor];
      workSum -= workRing[cursor];
    } else {
      count += 1;
    }
    frameRing[cursor] = rawDeltaMs;
    workRing[cursor] = safeWork;
    frameSum += rawDeltaMs;
    workSum += safeWork;
    cursor = (cursor + 1) % WINDOW_SIZE;

    sinceRefreshMs += rawDeltaMs;
    if (sinceRefreshMs < REFRESH_INTERVAL_MS) return;
    sinceRefreshMs = 0;

    let maxMs = 0;
    for (let i = 0; i < count; i++) {
      const v = frameRing[i];
      if (v > maxMs) maxMs = v;
    }

    const avgMs = frameSum / count;
    const avgWorkMs = workSum / count;
    const fps = avgMs > 0 ? 1000 / avgMs : 0;
    const dpr = renderer ? renderer.getPixelRatio() : 1;
    const calls = renderer?.info?.render?.calls ?? 0;
    const tris = renderer?.info?.render?.triangles ?? 0;
    const direct = Boolean(post?.isDirectRenderActive?.());
    const dyn = settings?.getDynamicResState?.();
    const qualityTag = settings?.quality ?? 'auto';
    const rungIdx = dyn ? dyn.level : 0;
    const rungMax = dyn ? Math.max(0, (dyn.levels ?? 1) - 1) : 0;

    metrics.fps = fps;
    metrics.avgMs = avgMs;
    metrics.workMs = avgWorkMs;
    metrics.maxMs = maxMs;
    metrics.dpr = dpr;
    metrics.drawCalls = calls;
    metrics.triangles = tris;
    metrics.directRender = direct;
    metrics.rungLevel = rungIdx;

    const fpsInt = Math.round(fps);
    const trisK = (tris / 1000).toFixed(1);
    const pathTag = direct ? 'direct' : 'post';
    const loopRef = getLoop ? getLoop() : null;
    const renderMs = loopRef ? loopRef.telemetry.lastFrameWorkMs : avgWorkMs;
    void renderMs;

    el.textContent =
      `${fpsInt} FPS  ${avgMs.toFixed(1)}ms (cpu ${avgWorkMs.toFixed(1)}ms · max ${maxMs.toFixed(1)}ms)  ` +
      `DPR ${dpr.toFixed(2)}  ${qualityTag} R${rungIdx}/${rungMax} ${pathTag}  DC ${calls}  ${trisK}k tri`;

    const nextClass = fps < 42 ? 'is-slow' : fps < 55 ? 'is-warn' : '';
    if (nextClass !== lastTierClass) {
      el.classList.remove('is-warn', 'is-slow');
      if (nextClass) el.classList.add(nextClass);
      lastTierClass = nextClass;
    }
  }

  return {
    el,
    update,
    getMetrics() {
      return { ...metrics };
    },
    destroy() {
      el.remove();
    },
  };
}
