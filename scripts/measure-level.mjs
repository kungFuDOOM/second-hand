// Render cost meter for Map 1 viewpoints in both eras on a phone sized Low tier view.
// Teleports to each viewpoint, renders a short burst and reports draw calls, triangles and the
// mean and worst render time, plus the cost of a shift (one frame after the era swap).
// Usage: npm run build && node scripts/measure-level.mjs [--high] [--frames 30]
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
const FRAMES = Number(arg('--frames', 30));
const quality = argv.includes('--high') ? 'low=0' : 'low=1';

// x, y, z, yaw. Each is measured in THEN (0) and NOW (1). Points without collision in an era are
// still rendered, since the camera does not need a floor.
const VIEWS = [
  { id: 'corridor', x: -45, y: 0, z: 0, yaw: -Math.PI / 2 },
  { id: 'market', x: -7.6, y: 0, z: 1.15, yaw: -1.44 },
  { id: 'gate', x: 15.8, y: 0, z: 0.4, yaw: -Math.PI / 2 },
  { id: 'vestibule', x: 22, y: 0, z: 0.4, yaw: -Math.PI / 2 },
  ...JSON.parse(arg('--views', '[]')),
];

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
  const rows = await page.evaluate(({ views, frames }) => {
    const sh = window.__sh;
    sh.setPaused(true);
    sh.mission.stop?.({ restoreSandbox: false });
    sh.killAllEnemies?.();
    const programsStart = sh.programCount;
    const out = [];
    for (const v of views) {
      for (const tl of [0, 1]) {
        sh.setTimeline(tl);
        sh.teleport(v.x, v.y, v.z, v.yaw, 0.02);
        const times = [];
        let info = null;
        for (let i = 0; i < frames; i++) {
          const t0 = performance.now();
          sh.simulate({}, 1 / 60, 1 / 60, { renderNow: true });
          times.push(performance.now() - t0);
          if (i === 0) info = sh.getRenderInfo();
        }
        // Shift cost: swap era and time the first rendered frame after it.
        const t0 = performance.now();
        sh.setTimeline(1 - tl);
        sh.simulate({}, 1 / 60, 1 / 60, { renderNow: true });
        const shiftMs = performance.now() - t0;
        times.sort((a, b) => a - b);
        out.push({
          view: v.id,
          tl: tl === 0 ? 'THEN' : 'NOW',
          calls: info.calls,
          tris: info.triangles,
          meanMs: Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(2)),
          p95Ms: Number(times[Math.floor(times.length * 0.95)].toFixed(2)),
          shiftFrameMs: Number(shiftMs.toFixed(2)),
        });
      }
    }
    return { rows: out, programsStart, programsEnd: sh.programCount };
  }, { views: VIEWS, frames: FRAMES });
  console.table(rows.rows);
  console.log(JSON.stringify({ quality, programsStart: rows.programsStart, programsEnd: rows.programsEnd, errors }));
} finally {
  if (browser) await browser.close();
  preview.kill('SIGTERM');
}
