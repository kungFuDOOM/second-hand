// Close-up screenshots of ASF soldiers (and Commander Voss) mid cutscene, plus draw call / program counts.
// Usage: node scripts/shots-soldiers.mjs [--measure-only] [--low]
// Requires `npm run build` first. Writes /workspace/second-hand-shots/asf-soldiers-{desktop,phone}.png.

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = '/workspace/second-hand-shots';
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const args = new Set(process.argv.slice(2));
const lowSuffix = args.has('--low') ? '&low=1' : '';

const free = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  s.on('error', rej);
});
async function waitHttp(url) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server timeout');
}

// Close-up rig: [camera pos, look target, fov] aimed at the ASF squad once they hold the line.
const CLOSE = {
  desktop: { pos: [-31.9, 1.55, 0.3], look: [-27.4, 1.4, -0.2], fov: 34 },
  phone: { pos: [-31.9, 1.55, 0.3], look: [-27.4, 1.4, -0.2], fov: 40 },
};
const SHOT_T = 14.4; // two troopers sprint in with Voss striding behind them

async function run(browser, baseUrl, kind) {
  const touch = kind === 'phone';
  const ctx = await browser.newContext({
    viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    ...(touch ? { hasTouch: true, isMobile: true, userAgent: MOBILE_UA } : {}),
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => { try { sessionStorage.removeItem('sh-sealing-checkpoint'); } catch {} });
  await page.goto(`${baseUrl}?${touch ? '' : 'test=1&mission=sealing&'}cutscenes=1${lowSuffix}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 120000 });
  if (touch) await page.tap('#play-overlay');
  await page.waitForFunction(() => window.__sh.cinematics.current === 'intro', null, { timeout: 90000 });
  const frames = async (n = 3) => {
    const f = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
    await page.waitForFunction((t) => window.__sh.getState().telemetry.frameCount >= t, f + n, { timeout: 180000 });
  };
  const info = () => page.evaluate(() => { const r = window.__sh.getState().render; return { calls: r.calls, tris: r.triangles, programs: r.programs, quality: r.quality }; });
  const out = { kind };
  await page.evaluate(() => window.__sh.cinematics.advance(0.5));
  await frames();
  out.queueOnly = await info();
  await page.evaluate((s) => window.__sh.cinematics.advance(s), SHOT_T - 0.5);
  await frames();
  out.squadWide = await info();
  const c = CLOSE[kind];
  await page.evaluate((c) => window.__sh.cinematics.setDebugCamera(c.pos, c.look, c.fov), c);
  await frames(4);
  out.closeUp = await info();
  if (!args.has('--measure-only')) {
    mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS_DIR, `asf-soldiers-${kind}.png`) });
  }
  out.errors = errors;
  await ctx.close();
  return out;
}

const port = await free();
const baseUrl = `http://127.0.0.1:${port}/second-hand/`;
const preview = spawn(path.join(REPO_ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: REPO_ROOT, stdio: 'ignore' });
let browser;
try {
  await waitHttp(baseUrl);
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
  for (const kind of ['desktop', 'phone']) console.log(JSON.stringify(await run(browser, baseUrl, kind)));
} finally {
  if (browser) await browser.close();
  preview.kill('SIGTERM');
}
