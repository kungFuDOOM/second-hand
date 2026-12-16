// Aim assist in the real game: on a controller (and touch) the view follows a soldier near the
// crosshair while the player steers, and the aim trigger eases part of the way onto one just off
// it. Mouse aim is never assisted, and an idle stick never turns the view.
// Usage: npm run build && node scripts/verify-aim-assist.mjs

import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const failures = [];
function check(ok, label, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures.push(label);
}
const port = await new Promise((res, rej) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  s.on('error', rej);
});
const baseUrl = `http://127.0.0.1:${port}/second-hand/`;
const preview = spawn(path.join(REPO_ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: REPO_ROOT, stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(baseUrl)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
  const page = await (await browser.newContext({ viewport: { width: 640, height: 296 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => { try { sessionStorage.removeItem('sh-sealing-checkpoint'); } catch {} });
  await page.goto(`${baseUrl}?test=1&mission=sealing&nocutscenes=1&low=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 180000 });

  const r = await page.evaluate(() => {
    const sh = window.__sh;
    sh.setPaused(true);
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const deg = (a) => (a * 180) / Math.PI;
    // The 2411 quay fight, seen from the fish pier: a soldier at range, in clear air.
    const setup = (offsetDeg, pitchUpDeg = 0) => {
      sh.mission.skipTo('intake_cross', { teleport: true, renderNow: false });
      sh.setTimeline(0);
      sh.teleport(53.0, 0, 0.0, -Math.PI / 2, 0);
      sh.healPlayer();
      sh.simulate({}, 0.1, 1 / 60, { renderNow: false });
      const e = sh.enemies.find((x) => x.active && x.timeline === 0 && x.state !== 'DEAD');
      const p = sh.player;
      const aim = { x: e.position.x, y: e.position.y + 1.35, z: e.position.z };
      const dx = aim.x - p.x;
      const dz = aim.z - p.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(aim.y - (p.y + 1.64), Math.hypot(dx, dz));
      sh.teleport(p.x, p.y, p.z, yaw + (offsetDeg * Math.PI) / 180, pitch + (pitchUpDeg * Math.PI) / 180);
      return { id: e.id, yaw };
    };
    const yawTo = (id) => {
      const e = sh.enemies.find((x) => x.id === id);
      const p = sh.player;
      return Math.atan2(-(e.position.x - p.x), -(e.position.z - p.z));
    };
    const run = (device, cmd, frames, offsetDeg, pitchUpDeg = 0) => {
      sh.setInputDevice(device);
      const t = setup(offsetDeg, pitchUpDeg);
      const y0 = sh.player.yaw;
      for (let i = 0; i < frames; i++) {
        sh.healPlayer();
        sh.simulate(typeof cmd === 'function' ? cmd(i) : cmd, 1 / 60, 1 / 60, { renderNow: false });
      }
      return { turned: deg(wrap(sh.player.yaw - y0)), offEnd: deg(wrap(sh.player.yaw - yawTo(t.id))), offStart: offsetDeg };
    };
    // 1. Strafing past a soldier near the crosshair: the view follows on a pad, not on a mouse.
    const strafe = { moveX: 0.8 };
    const padStrafe = run('gamepad', strafe, 45, 2.0);
    const mouseStrafe = run('kbm', strafe, 45, 2.0);
    // 2. Idle stick: no turn at all, even with a soldier right by the crosshair.
    const padIdle = run('gamepad', {}, 45, 2.0);
    // 3. Aim trigger with a soldier just off the crosshair: eases part way on (pad), nothing on mouse.
    const ads = (i) => ({ ads: true, adsPressed: i === 0 });
    const padAds = run('gamepad', ads, 30, 5.0);
    const mouseAds = run('kbm', ads, 30, 5.0);
    // 4. Aiming well over everyone's heads: no help.
    const padWide = run('gamepad', ads, 30, 0, 25.0);
    sh.setInputDevice('kbm');
    return { padStrafe, mouseStrafe, padIdle, padAds, mouseAds, padWide };
  });
  const f = (o) => JSON.stringify(o, (k, v) => (typeof v === 'number' ? Number(v.toFixed(2)) : v));
  check(Math.abs(r.mouseStrafe.turned) < 1e-6, 'mouse aim is never assisted', f(r.mouseStrafe));
  check(Math.abs(r.padStrafe.turned) > 0.3 && Math.abs(r.padStrafe.offEnd) < Math.abs(r.mouseStrafe.offEnd), 'on a pad the view follows a soldier while strafing past him', f({ pad: r.padStrafe, mouse: r.mouseStrafe }));
  check(Math.abs(r.padIdle.turned) < 1e-6, 'an idle stick never turns the view', f(r.padIdle));
  check(Math.abs(r.mouseAds.turned) < 1e-6 && Math.abs(r.padAds.offEnd) < Math.abs(r.padAds.offStart) * 0.75 && Math.abs(r.padAds.offEnd) > 0.5, 'the aim trigger eases part way onto a soldier just off the crosshair (pad only)', f({ pad: r.padAds, mouse: r.mouseAds }));
  check(Math.abs(r.padWide.turned) < 1e-6, 'no help for a soldier far off the crosshair', f(r.padWide));
  check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
} finally {
  if (browser) await browser.close();
  preview.kill('SIGTERM');
}
if (failures.length) {
  console.log(`\n${failures.length} aim assist check(s) failed.`);
  process.exit(1);
}
console.log('\nAll aim assist checks passed.');
