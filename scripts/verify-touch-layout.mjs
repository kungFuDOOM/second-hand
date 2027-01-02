import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = process.env.SHOTS_DIR || './.shots';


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
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'],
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
  { width: 956, height: 440, insets: { left: 62, right: 62, bottom: 21 } }, // iPhone 17 Pro Max
  { width: 956, height: 440 },
  { width: 844, height: 390, insets: { left: 47, right: 47, bottom: 21 } },
  { width: 844, height: 390 },
  { width: 740, height: 360 },
  { width: 667, height: 375 }, // iPhone SE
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
    document
      .querySelectorAll('#touch-controls .touch-btn, #touch-controls .touch-stick-base, #touch-controls .touch-hint')
      .forEach((el) => add('touch', el));
    // Every HUD element: panels, the radar, the compass strip, the progress bar, radio lines and the control prompt.
    document
      .querySelectorAll('#hud .hud-panel, #hud .hud-radar, #hud .hud-compass, #hud .hud-progress, #hud .hud-radio-line, #hud .hud-hint, #hud .hud-banner.show, #hud .hud-unlock')
      .forEach((el) => add('hud', el));
    const pixels = (id) => {
      const c = document.getElementById(id);
      if (!c) return -1;
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n += 1;
      return n;
    };
    return { boxes, vw: innerWidth, vh: innerHeight, radarPixels: pixels('hud-radar'), compassPixels: pixels('hud-compass') };
  });
}

/** Lets slide-ins and fades finish: their boxes are on the way somewhere until then. */
const settled = (page) =>
  page.evaluate(() => Promise.all(document.getElementById('hud').getAnimations({ subtree: true }).filter((a) => Number.isFinite(a.effect.getComputedTiming().endTime)).map((a) => a.finished.catch(() => {}))));

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const port = await getFreePort();
  const preview = startPreviewServer(port);
  const baseUrl = `http://127.0.0.1:${port}/second-hand/?nocutscenes=1`;
  const errors = { consoleErrors: [], pageErrors: [], failedRequests: [] };
  const failures = [];
  let browser;
  try {
    await waitForHttp(baseUrl);
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true, args: CHROME_ARGS });
    // One boot for every size: the level loads once, then the phone is resized.
    const context = await browser.newContext({
      viewport: { width: SIZES[0].width, height: SIZES[0].height },
      deviceScaleFactor: 1,
      hasTouch: true,
      isMobile: true,
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    attachErrorCollectors(page, errors, 'touch');
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    // Two step title: the first tap only turns the sound on, the second one loads the level and plays.
    await page.tap('#play-cta'); // the middle of the overlay is a mission card
    await waitFrames(page, 3);
    const afterSound = await page.evaluate(() => ({ mission: window.__sh.mission.state, playing: window.__sh.getState().playing, cta: document.getElementById('play-cta').textContent }));
    assertCheck(
      failures,
      !afterSound.playing && afterSound.cta === 'PLAY' && !(afterSound.mission?.openSeconds > 0),
      'first tap turns the sound on without starting',
      JSON.stringify({ playing: afterSound.playing, cta: afterSound.cta, open: afterSound.mission?.openSeconds })
    );
    await page.tap('#play-cta');
    await page.waitForFunction(() => window.__sh.getState().playing && window.__sh.mission.state?.openSeconds > 0, null, { timeout: 240000 });
    await waitFrames(page, 3);
    const moveHint = await page.evaluate(() => window.__sh.hud.hint);
    assertCheck(failures, /thumb/.test(moveHint), 'touch worded move prompt', `"${moveHint}"`);

    for (const size of SIZES) {
      const tag = `${size.width}x${size.height}${size.insets ? ' inset' : ''}`;
      await page.setViewportSize({ width: size.width, height: size.height });
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, right: 0, bottom: 0, ...size.insets } });
      await page.evaluate(() => {
        window.__sh.setPaused(false);
        document.getElementById('hud-radio').replaceChildren();
      });
      await waitFrames(page, 2);
      // Worst case for the new HUD: progress bar, a waypoint, and three long radio lines at once.
      await page.evaluate(() => {
        window.__sh.hudShow({
          progress: [0.42, 'THE SEALING'],
          waypoint: [-30, 0],
          radio: [
            ['CONTROL', 'Breach at the side door. Hold while the Escapement cycles.'],
            ['ASF', 'Flank them. Walkway and alley.'],
            ['CONTROL', 'The east gate is open in NOW. Shift and go.'],
          ],
        });
      });
      await waitFrames(page, 3);
      // Long objective text is the worst case for HUD growth.
      await page.evaluate(() => {
        window.__sh.setPaused(true);
        const panel = document.getElementById('hud-objective');
        const text = document.getElementById('hud-objective-text');
        // The longest touch prompt, first because it syncs the HUD.
        window.__sh.hudShow({ hint: 'Left thumb moves, drag right to look' });
        panel.hidden = false;
        text.textContent = 'ASF reinforcements on the walkway and alley. A NOW passage runs south of the stalls.';
      });
      await settled(page);
      const { boxes, radarPixels, compassPixels } = await measure(page);
      assertCheck(failures, radarPixels > 2000, `${size.width}x${size.height} radar is drawn`, `opaque pixels ${radarPixels}`);
      assertCheck(failures, compassPixels > 200, `${size.width}x${size.height} compass is drawn`, `opaque pixels ${compassPixels}`);
      const hudIds = new Set(boxes.filter((b) => b.kind === 'hud').map((b) => b.id));
      for (const id of ['hud-radar', 'hud-compass', 'hud-progress', 'hud-objective', 'hud-shift', 'hud-combat-strip', 'hud-health', 'hud-armor', 'hud-ammo', 'hud-hint']) {
        assertCheck(failures, hudIds.has(id), `${size.width}x${size.height} HUD element visible: ${id}`, 'missing from layout');
      }
      assertCheck(
        failures,
        boxes.filter((b) => b.id.includes('hud-radio-line')).length >= 2,
        `${size.width}x${size.height} radio lines visible`,
        'fewer than 2 radio lines'
      );
      // Everything must stay on screen.
      for (const b of boxes) {
        const off = b.x < -1 || b.y < -1 || b.x + b.w > size.width + 1 || b.y + b.h > size.height + 1;
        if (off) failures.push(`${size.width}x${size.height}: ${b.kind} ${b.id} leaves the screen (${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)}x${Math.round(b.h)})`);
      }
      const touch = boxes.filter((b) => b.kind === 'touch');
      const hud = boxes.filter((b) => b.kind === 'hud');
      assertCheck(failures, touch.length >= 9, `${size.width}x${size.height} touch controls present`, `found ${touch.length}`);
      for (const t of touch) {
        for (const h of hud) {
          if (overlaps(t, h)) failures.push(`${size.width}x${size.height}: touch ${t.id} [${Math.round(t.x)},${Math.round(t.y)} ${Math.round(t.w)}x${Math.round(t.h)}] overlaps HUD ${h.id} [${Math.round(h.x)},${Math.round(h.y)} ${Math.round(h.w)}x${Math.round(h.h)}]`);
        }
      }
      const hudClear = (boxes, when) => {
        const list = boxes.filter((b) => b.kind === 'hud');
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            if (overlaps(list[i], list[j])) failures.push(`${tag} ${when}: HUD ${list[i].id} overlaps HUD ${list[j].id}`);
          }
          for (const t of boxes) if (t.kind === 'touch' && overlaps(t, list[i])) failures.push(`${tag} ${when}: touch ${t.id} overlaps HUD ${list[i].id}`);
        }
      };
      hudClear(boxes, 'three radio lines');
      // The level 2 catwalk: a weapon just found, a banner, a radio line and the objective, all in the same second.
      const crowded = async (unlock) => {
        await page.evaluate((found) => {
          window.__sh.setPaused(false);
          document.getElementById('hud-radio').replaceChildren();
          window.__sh.hudShow({ unlock: found ? 'shotgun' : false });
          window.__sh.hudShow({
            banner: ['CATWALK DOWN', 'SHIFT TO 2411'],
            radio: [['CONTROL', "Catwalk's gone in your time. Shift to THEN. The 2411 glass gallery is still standing."]],
          });
        }, unlock);
        await waitFrames(page, 3);
        await page.evaluate(() => window.__sh.setPaused(true));
        await settled(page);
        const now = (await measure(page)).boxes;
        const ids = now.map((b) => b.id);
        hudClear(now, unlock ? 'found weapon' : 'banner');
        assertCheck(failures, ids.includes('hud-unlock') === unlock && ids.includes('hud-banner') !== unlock, `${tag} banner and found weapon take turns`, ids.join(' '));
      };
      await crowded(false);
      await crowded(true);
      for (let i = 0; i < touch.length; i++) {
        for (let j = i + 1; j < touch.length; j++) {
          if (overlaps(touch[i], touch[j])) failures.push(`${size.width}x${size.height}: touch ${touch[i].id} overlaps touch ${touch[j].id}`);
        }
      }
      await page.screenshot({ path: SHOT.replace('1024x471', tag.replace(' ', '-')) });
    }
    await context.close();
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
