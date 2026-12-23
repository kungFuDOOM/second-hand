// Takes two screenshots of the combat feedback HUD (desktop and phone landscape) and asserts
// that a headshot shows the red hit marker, a damage number, and that the kill shows a
// popup, a kill feed entry and the kill ring marker.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = '/workspace/second-hand-shots';
const CHROME_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required',
];

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitHttp(url) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* still starting */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server did not start');
}

async function frames(page, n) {
  const start = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
  await page.waitForFunction((t) => window.__sh.getState().telemetry.frameCount >= t, start + n, {
    timeout: 120000,
  });
}

async function scenario(browser, baseUrl, opts, shotName, failures) {
  const context = await browser.newContext(opts);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${baseUrl}?test=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 120000 });
  if (opts.hasTouch) await page.touchscreen.tap(420, 200);
  await frames(page, 4);

  const result = await page.evaluate(() => {
    const sh = window.__sh;
    sh.setTimeline(1);
    sh.resetCombat();
    sh.hudShow({
      banner: ['WAVE 1', 'ASF PATROL', 30],
      radio: [
        ['CONTROL', 'ASF patrol at the market chokepoint.'],
        ['ASF', 'Contact. Hold the chokepoint.'],
      ],
      progress: [0.42, 'THE SEALING'],
      waypoint: [14, -6],
    });
    const aim = (pt) => {
      const dx = pt.x - 7.8;
      const dy = pt.y - 1.64;
      const dz = pt.z - 2.8;
      sh.teleport(7.8, 0, 2.8, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    };
    const e = () => sh.enemies.find((x) => x.id === 'now-salvage-1');
    aim(e().headAimPoint);
    sh.fire(1, { spreadScale: 0, renderNow: false });
    const mid = {
      markerHead: document.getElementById('hud-hitmarker').classList.contains('is-head'),
      radarEnemies: sh.hud.radarEnemies,
      numbers: document.querySelectorAll('#hud-numbers span').length,
    };
    aim(e().headAimPoint);
    sh.fire(1, { spreadScale: 0, renderNow: false });
    return {
      mid,
      killed: e().state === 'DEAD',
      markerKill: document.getElementById('hud-hitmarker').classList.contains('is-kill'),
      popups: document.querySelectorAll('#hud-popups .hud-popup').length,
      feed: document.querySelectorAll('#hud-feed .feed-entry').length,
      popupText: document.querySelector('#hud-popups .hud-popup')?.textContent || '',
    };
  });
  await frames(page, 2);
  await page.screenshot({ path: path.join(SHOTS_DIR, shotName) });

  if (!result.mid.markerHead) failures.push(`${shotName}: headshot marker not red`);
  if (result.mid.numbers < 1) failures.push(`${shotName}: no damage number after headshot`);
  if (!result.killed) failures.push(`${shotName}: two headshots did not kill`);
  if (!result.markerKill) failures.push(`${shotName}: no kill marker`);
  if (result.popups < 1 || !result.popupText.includes('HEADSHOT')) failures.push(`${shotName}: no headshot popup`);
  if (result.feed < 1) failures.push(`${shotName}: no kill feed entry`);
  if (errors.length) failures.push(`${shotName}: errors ${errors.join(' | ')}`);
  console.log(shotName, JSON.stringify(result));
  await context.close();
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const port = await freePort();
  const server = spawn(path.join(REPO_ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
    cwd: REPO_ROOT,
    stdio: 'ignore',
  });
  const failures = [];
  let browser;
  try {
    const baseUrl = `http://127.0.0.1:${port}/second-hand/`;
    await waitHttp(baseUrl);
    browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
    await scenario(browser, baseUrl, { viewport: { width: 1280, height: 720 } }, 'bvs-hud-layout-desktop.png', failures);
    await scenario(
      browser,
      baseUrl,
      {
        viewport: { width: 1024, height: 471 },
        hasTouch: true,
        isMobile: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      },
      'bvs-hud-layout-phone.png',
      failures
    );
  } finally {
    await browser?.close();
    server.kill('SIGTERM');
  }
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log('shots-feedback OK');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
