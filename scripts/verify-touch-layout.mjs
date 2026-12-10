import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = '/workspace/second-hand-shots';


const CHROME_PATH = '/usr/bin/google-chrome';
const CHROME_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required',
];

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function startPreviewServer(port) {
  const viteBin = path.join(REPO_ROOT, 'node_modules', '.bin', 'vite');
  const child = spawn(
    viteBin,
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  return {
    child,
    getStderr: () => stderr,
    stop() {
      if (!child.killed) {
        child.kill('SIGTERM');
      }
    },
  };
}

function parseTargetUrl() {
  const arg = process.argv.slice(2).find((a) => a.startsWith('http://') || a.startsWith('https://'));
  if (arg) return arg;
  if (process.env.VERIFY_URL) return process.env.VERIFY_URL;
  return null;
}

function assertCheck(failures, ok, label, detail) {
  if (!ok) {
    failures.push(`${label}: ${detail}`);
  }
}

function attachErrorCollectors(page, bucket, tag) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      bucket.consoleErrors.push(`[${tag}] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    bucket.pageErrors.push(`[${tag}] ${err.stack || err.message || String(err)}`);
  });
  page.on('requestfailed', (req) => {
    bucket.failedRequests.push(`[${tag}] ${req.url()} (${req.failure()?.errorText || 'failed'})`);
  });
}

async function waitReady(page) {
  await page.waitForFunction(() => Boolean(window.__sh && window.__sh.ready === true), null, {
    timeout: 120000,
  });
}

async function waitFrames(page, deltaFrames = 3) {
  const startFrames = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
  await page.waitForFunction(
    (target) => (window.__sh?.getState?.()?.telemetry?.frameCount ?? 0) >= target,
    startFrames + deltaFrames,
    { timeout: 60000 }
  );
  return page.evaluate(() => window.__sh.getState().telemetry.frameCount);
}

/**
 * Performs a real browser touch drag via CDP Input.dispatchTouchEvent so Chromium
 * generates trusted PointerEvents with pointerType: 'touch'.
 */
async function cdpTouchDrag(cdp, page, { startX, startY, endX, endY, steps = 8, holdFrames = 0, id = 1 }) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: Math.round(startX), y: Math.round(startY), id, radiusX: 12, radiusY: 12, force: 1 }],
  });
  await waitFrames(page, 1);

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = startX + (endX - startX) * t;
    const y = startY + (endY - startY) * t;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.round(x), y: Math.round(y), id, radiusX: 12, radiusY: 12, force: 1 }],
    });
    await waitFrames(page, 1);
  }

  if (holdFrames > 0) {
    await waitFrames(page, holdFrames);
  }

  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await waitFrames(page, 1);
}


/** Phone landscape sizes: no touch control may overlap any visible HUD panel or another touch control. */
const SIZES = [
  { width: 1024, height: 471 },
  { width: 844, height: 390 },
  { width: 740, height: 360 },
];
const SHOT = path.join(SHOTS_DIR, 'touch-layout-1024x471.png');

async function measure(page) {
  return page.evaluate(() => {
    const boxes = [];
    const add = (kind, el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width < 2 || r.height < 2 || cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) return;
      boxes.push({ kind, id: el.id || el.className.toString().split(' ').slice(0, 2).join('.'), x: r.left, y: r.top, w: r.width, h: r.height });
    };
    document.querySelectorAll('#touch-controls .touch-btn, #touch-controls .touch-stick-base').forEach((el) => add('touch', el));
    document.querySelectorAll('#hud .hud-panel').forEach((el) => add('hud', el));
    return { boxes, vw: innerWidth, vh: innerHeight };
  });
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const port = await getFreePort();
  const preview = startPreviewServer(port);
  const baseUrl = `http://127.0.0.1:${port}/second-hand/`;
  const errors = { consoleErrors: [], pageErrors: [], failedRequests: [] };
  const failures = [];
  let browser;
  try {
    await waitForHttp(baseUrl);
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true, args: CHROME_ARGS });
    for (const size of SIZES) {
      const context = await browser.newContext({
        viewport: size,
        deviceScaleFactor: 1,
        hasTouch: true,
        isMobile: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      });
      const page = await context.newPage();
      attachErrorCollectors(page, errors, `${size.width}x${size.height}`);
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await waitReady(page);
      await page.tap('#play-overlay');
      await waitFrames(page, 6);
      // Long objective text is the worst case for HUD growth.
      await page.evaluate(() => {
        window.__sh.setPaused(true);
        const panel = document.getElementById('hud-objective');
        const text = document.getElementById('hud-objective-text');
        panel.hidden = false;
        text.textContent = 'Walk to the marked queue station on the floor and wait for the next instruction here.';
      });
      const { boxes } = await measure(page);
      const touch = boxes.filter((b) => b.kind === 'touch');
      const hud = boxes.filter((b) => b.kind === 'hud');
      assertCheck(failures, touch.length >= 6, `${size.width}x${size.height} touch controls present`, `found ${touch.length}`);
      for (const t of touch) {
        for (const h of hud) {
          if (overlaps(t, h)) failures.push(`${size.width}x${size.height}: touch ${t.id} overlaps HUD ${h.id}`);
        }
      }
      for (let i = 0; i < touch.length; i++) {
        for (let j = i + 1; j < touch.length; j++) {
          if (overlaps(touch[i], touch[j])) failures.push(`${size.width}x${size.height}: touch ${touch[i].id} overlaps touch ${touch[j].id}`);
        }
      }
      if (size.width === 1024) await page.screenshot({ path: SHOT });
      await context.close();
    }
    console.log(JSON.stringify({ failures, ...errors, shot: SHOT }, null, 2));
    const bad = failures.length + errors.consoleErrors.length + errors.pageErrors.length + errors.failedRequests.length;
    if (bad > 0) process.exitCode = 1;
    else console.log('verify-touch-layout OK');
  } finally {
    if (browser) await browser.close();
    preview.stop();
  }
}

main().catch((err) => {
  console.error('verify-touch-layout failed:', err);
  process.exit(1);
});
