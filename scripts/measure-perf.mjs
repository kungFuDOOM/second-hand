// Frame cost meter for a live market gunfight on a phone sized Low tier view.
// Reports the per stage CPU cost (input, shift, player, combat, presentation, render) and the
// frame rate while the second market wave fights the player, so changes can be compared to main.
// The player is kept alive with healPlayer so the fight runs the whole window.
// Usage: npm run build && node scripts/measure-perf.mjs [--seconds 12] [--step market_wave2] [--at x,z,timeline] [--high]
// Headless Chrome renders in software, so compare runs against each other, not against a phone.

import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const SECONDS = Number(arg('--seconds', 12));
const STEP = arg('--step', 'market_wave2');
const quality = argv.includes('--high') ? 'low=0' : 'low=1';

const free = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  s.on('error', rej);
});

const port = await free();
const baseUrl = `http://127.0.0.1:${port}/second-hand/`;
const preview = spawn(path.join(REPO_ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: REPO_ROOT, stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(baseUrl)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 296 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => { try { sessionStorage.removeItem('sh-sealing-checkpoint'); } catch {} });
  await page.goto(`${baseUrl}?test=1&mission=sealing&nocutscenes=1&${quality}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 180000 });
  const skip = await page.evaluate(({ step, at }) => {
    const sh = window.__sh;
    const ok = sh.mission.skipTo(step).ok;
    // Optional standing point and era for the fight (--at x,z,timeline).
    if (ok && at) {
      const [x, z, tl] = at.split(',').map(Number);
      sh.setTimeline(tl);
      sh.teleport(x, 0, z, -Math.PI / 2, 0.02);
    }
    return ok;
  }, { step: STEP, at: arg('--at', '') });
  if (!skip) throw new Error(`could not skip to ${STEP}`);
  // Let the wave wake and settle, then sample a clean window.
  await page.evaluate(() => window.__sh.setProfiling(true));
  const settle = Date.now() + 3000;
  while (Date.now() < settle) {
    await page.evaluate(() => window.__sh.healPlayer());
    await new Promise((r) => setTimeout(r, 250));
  }
  const startFrames = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
  const samples = { input: [], shift: [], player: [], combat: [], presentation: [], render: [] };
  const t0 = Date.now();
  let fightingMax = 0;
  while (Date.now() - t0 < SECONDS * 1000) {
    const snap = await page.evaluate(() => {
      window.__sh.healPlayer();
      const p = window.__sh.getProfile();
      const fighting = window.__sh.enemies.filter((e) => e.active && e.state !== 'IDLE' && e.state !== 'DEAD').length;
      return { stages: p.stages, fighting };
    });
    for (const k of Object.keys(samples)) if (snap.stages?.[k]) samples[k].push(snap.stages[k].avgMs);
    fightingMax = Math.max(fightingMax, snap.fighting);
    await new Promise((r) => setTimeout(r, 250));
  }
  const elapsed = (Date.now() - t0) / 1000;
  const endFrames = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const out = { step: STEP, quality, seconds: Number(elapsed.toFixed(1)), fps: Number(((endFrames - startFrames) / elapsed).toFixed(1)), fightingMax };
  let cpu = 0;
  for (const [k, v] of Object.entries(samples)) {
    out[`${k}Ms`] = Number(mean(v).toFixed(3));
    if (k !== 'render') cpu += mean(v);
  }
  out.simMs = Number(cpu.toFixed(3));
  out.errors = errors;
  console.log(JSON.stringify(out));
} finally {
  if (browser) await browser.close();
  preview.kill('SIGTERM');
}
