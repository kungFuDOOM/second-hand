// Pod room walk check (real keyboard input): wake by the pod, shift denied, walk out through the doorway
// to the bulkhead end, door shuts behind, respawn reopens it. Also reports draw calls per tier.
// Requires `npm run build` first.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = '/workspace/second-hand-shots';
const PORT = 4391;
const server = spawn(path.join(ROOT, 'node_modules', '.bin', 'vite'), ['preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
const url = `http://127.0.0.1:${PORT}/second-hand/`;
for (let i = 0; i < 100; i++) {
  if (await fetch(url).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 200));
}
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (ok, label, detail = '') => {
  if (!ok) failed++;
  console.log(ok ? 'PASS' : 'FAIL', label, detail);
};
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${url}?test=1&mission=sealing`);
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const frames = async (n) => {
    const f = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
    await page.waitForFunction((t) => window.__sh.getState().telemetry.frameCount >= t, f + n, { timeout: 180000 });
  };
  const state = () =>
    page.evaluate(() => ({
      x: window.__sh.player.x,
      z: window.__sh.player.z,
      y: window.__sh.player.y,
      step: window.__sh.mission.state.stepId,
      timeline: window.__sh.getState().timeline,
    }));
  await page.evaluate(() => {
    window.__sh.mission.start({ fresh: true });
    // Keep the walk itself from ending in a firefight.
    window.__sh.killAllEnemies?.();
  });
  await frames(6);
  const s0 = await state();
  check(s0.step === 'wake' && Math.abs(s0.x + 70.4) < 0.1 && Math.abs(s0.y) < 0.1, 'wakes beside the pod', JSON.stringify(s0));
  await page.screenshot({ path: path.join(SHOTS, 'pod-wake.png') });

  const draws = {};
  const measure = async (tag) => {
    for (const tier of ['High', 'Low']) {
      await page.evaluate((t) => window.__sh.setQuality(t), tier);
      await frames(4);
      draws[`${tag} ${tier}`] = await page.evaluate(() => {
        const r = window.__sh.getState().render;
        return { calls: r.calls, triangles: r.triangles };
      });
      console.log('DRAW', tag, tier, JSON.stringify(draws[`${tag} ${tier}`]));
      await page.screenshot({ path: path.join(SHOTS, `pod-${tag}-${tier}.png`) });
    }
    // Measure both tiers, then do the walking on Low so software rendering keeps up.
    await page.evaluate(() => window.__sh.setQuality('Low'));
    const high = draws[`${tag} High`];
    check(high.calls < 200 && high.triangles < 350000, `${tag}: High stays in budget`, JSON.stringify(high));
  };
  await measure('facing-door');
  await page.evaluate(() => window.__sh.teleport(-67.0, 0, -1.5, Math.PI / 2 + 0.35, 0));
  await frames(3);
  await measure('facing-pod');
  await page.evaluate(() => window.__sh.teleport(-70.4, 0, 0, -Math.PI / 2, 0));
  await frames(3);

  await page.keyboard.press('KeyQ');
  await frames(8);
  check((await state()).timeline === 0 || (await state()).timeline === s0.timeline, 'shift in the pod room is denied', `timeline ${s0.timeline} -> ${(await state()).timeline}`);

  const walk = async (key, until, limit = 90) => {
    await page.keyboard.down(key);
    let s = await state();
    for (let i = 0; i < limit && !until(s); i++) {
      await frames(3);
      s = await state();
    }
    await page.keyboard.up(key);
    return s;
  };
  // Back into the pod: its collision box must stop the player.
  const sPod = await walk('KeyS', (s) => s.x < -72, 12);
  check(sPod.x > -70.75, 'pod is solid', `x=${sPod.x.toFixed(2)}`);
  // Out through the doorway, then the dogleg: south along the hall, east through the atrium door.
  await walk('KeyW', (s) => s.x > -64.6);
  await walk('KeyD', (s) => s.z > 3.4);
  const sOut = await walk('KeyW', (s) => s.x > -60.5);
  check(sOut.x > -60.5 && Math.abs(sOut.y) < 0.1, 'walks out through the doorway and the dogleg', JSON.stringify(sOut));
  await page.evaluate(() => window.__sh.killAllEnemies?.());
  await frames(10);
  const door = await state();
  check(door.step !== 'wake', 'leaving the room starts the contact', door.step);
  await page.screenshot({ path: path.join(SHOTS, 'pod-corridor.png') });
  await page.evaluate(() => window.__sh.teleport(-64, 0, 0, -Math.PI / 2, 0));
  const sBack = await walk('KeyS', (s) => s.x < -67, 20);
  check(sBack.x > -66.2, 'blast door is shut behind the player', `x=${sBack.x.toFixed(2)}`);
  await page.evaluate(() => window.__sh.killAllEnemies?.());
  await page.evaluate(() => window.__sh.teleport(-30, 0, 0, -Math.PI / 2, 0));
  const sEnd = await walk('KeyW', (s) => s.x > -24.5);
  check(sEnd.x > -24.5, 'walks the line to the bulkhead', JSON.stringify(sEnd));

  await page.evaluate(() => window.__sh.mission.skipTo('wake'));
  await frames(6);
  const reset = await state();
  const sOpen = await walk('KeyW', (s) => s.x > -65);
  check(Math.abs(reset.x + 70.4) < 0.1 && sOpen.x > -65, 'wake reset respawns by the pod with the door open', `x=${reset.x.toFixed(2)} -> ${sOpen.x.toFixed(2)}`);
  console.log('DRAWS', JSON.stringify(draws));
  check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
