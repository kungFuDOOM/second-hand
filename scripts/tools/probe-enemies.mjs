// Dev probe for the animated enemy soldiers: boots the dist build in headless Chrome, prints the
// enemy model/animation state through a scripted fight, checks shader program counts, and can
// save close-up screenshots. Usage: node scripts/tools/probe-enemies.mjs [--shots]
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS_DIR = path.resolve(REPO_ROOT, '..', 'second-hand-shots');
const takeShots = process.argv.includes('--shots');
// --no-model blocks the soldier GLB to exercise the primitive fallback path.
const blockModel = process.argv.includes('--no-model');

const port = await new Promise((resolve) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});
const preview = spawn(
  path.join(REPO_ROOT, 'node_modules', '.bin', 'vite'),
  ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'],
  { cwd: REPO_ROOT, stdio: 'ignore' }
);
const base = `http://127.0.0.1:${port}/second-hand/`;
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {
    /* starting */
  }
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.text().includes('[enemies]')) console.log('console:', m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  if (blockModel) await page.route('**/enemy_soldier.glb', (route) => route.abort());
  await page.goto(`${base}?test=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });

  const boot = await page.evaluate(() => {
    const sh = window.__sh;
    const st = sh.getState();
    return {
      warmupPrograms: st.warmup?.programs,
      programs: sh.programCount,
      enemies: sh.enemies.map((e) => `${e.id} ${e.model} bones=${e.bones} ${e.anim.clip}`),
    };
  });
  console.log(JSON.stringify(boot, null, 1));

  const stage = (label) =>
    page.evaluate((label) => {
      const sh = window.__sh;
      const e = sh.enemies.find((x) => x.id === 'now-salvage-1');
      const o = e.lastShotOrigin;
      const dx = o.x - e.position.x;
      const dz = o.z - e.position.z;
      const fwd = dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw);
      const right = -dx * Math.cos(e.yaw) + dz * Math.sin(e.yaw);
      return `${label}: state=${e.state} phase=${e.attackPhase} clip=${e.anim.clip} t=${e.anim.time} fin=${e.anim.finished} crouch=${e.anim.crouch} shots=${e.shotsFired} origin(dy=${(o.y - e.position.y).toFixed(2)} fwd=${fwd.toFixed(2)} right=${right.toFixed(2)}) programs=${sh.programCount}`;
    }, label);

  await page.evaluate(() => {
    const sh = window.__sh;
    sh.setPaused(true);
    sh.setTimeline(1);
    sh.resetCombat();
    const e = sh.enemies.find((x) => x.id === 'now-salvage-1');
    const vx = 7.8;
    const vz = 2.8;
    const dx = e.aimPoint.x - vx;
    const dy = e.aimPoint.y - 1.64;
    const dz = e.aimPoint.z - vz;
    sh.teleport(vx, 0, vz, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    sh.simulate({}, 0.15, 1 / 60, { renderNow: false });
  });
  console.log(await stage('alert'));
  await page.evaluate(() => window.__sh.simulate({ ads: true }, 0.45, 1 / 60, { renderNow: true }));
  console.log(await stage('telegraph'));
  if (takeShots) {
    mkdirSync(SHOTS_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS_DIR, 'enemy-soldier-telegraph.png'), timeout: 120000 });
  }
  for (let i = 0; i < 30; i++) {
    const s = await page.evaluate(() => {
      window.__sh.simulate({ ads: true }, 1 / 30, 1 / 60, { renderNow: false });
      return window.__sh.enemies.find((x) => x.id === 'now-salvage-1').shotsFired;
    });
    if (s >= 2) break;
  }
  await page.evaluate(() => window.__sh.simulate({ ads: true }, 1 / 60, 1 / 60, { renderNow: true }));
  console.log(await stage('burst'));
  if (takeShots) {
    await page.screenshot({ path: path.join(SHOTS_DIR, 'enemy-soldier-burst.png'), timeout: 120000 });
  }
  // Hit once (flinch), then kill.
  const hitRes = await page.evaluate(() => {
    const sh = window.__sh;
    sh.simulate({}, 0.6, 1 / 60, { renderNow: false });
    const e = sh.enemies.find((x) => x.id === 'now-salvage-1');
    const p = sh.player;
    const dx = e.aimPoint.x - p.x;
    const dy = e.aimPoint.y - (p.y + 1.64);
    const dz = e.aimPoint.z - p.z;
    sh.teleport(p.x, p.y, p.z, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    const r = sh.fire(1, { spreadScale: 0, renderNow: false });
    sh.simulate({}, 0.05, 1 / 60, { renderNow: false });
    return { hit: r.lastShot?.isEnemyHit };
  });
  console.log('hit', JSON.stringify(hitRes), await stage('flinch'));
  await page.evaluate(() => {
    const sh = window.__sh;
    sh.fire(1, { spreadScale: 0, renderNow: false });
    for (let i = 0; i < 32; i++) {
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
      const e = sh.enemies.find((x) => x.id === 'now-salvage-1');
      if (e.anim.crouch > 0.3) break;
    }
  });
  console.log(await stage('cover'));
  if (takeShots) {
    await page.evaluate(() => {
      const sh = window.__sh;
      const e = sh.enemies.find((x) => x.id === 'now-salvage-1');
      const p = sh.player;
      const dx = e.position.x - p.x;
      const dy = e.position.y + 0.9 - (p.y + 1.64);
      const dz = e.position.z - p.z;
      sh.teleport(p.x, p.y, p.z, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
      sh.simulate({ ads: true }, 0.3, 1 / 60, { renderNow: true });
    });
    console.log(await stage('cover-shot'));
    await page.screenshot({ path: path.join(SHOTS_DIR, 'enemy-soldier-cover.png'), timeout: 120000 });
  }
  await page.evaluate(() => window.__sh.killAllEnemies({ renderNow: false }));
  await page.evaluate(() => window.__sh.simulate({}, 0.3, 1 / 60, { renderNow: false }));
  console.log(await stage('dying'));
  await page.evaluate(() => window.__sh.simulate({}, 1.2, 1 / 60, { renderNow: true }));
  console.log(await stage('dead'));
  if (takeShots) {
    await page.screenshot({ path: path.join(SHOTS_DIR, 'enemy-soldier-dead.png'), timeout: 120000 });
  }
  await page.evaluate(() => window.__sh.simulate({}, 9.0, 1 / 30, { renderNow: true }));
  console.log(await stage('faded'), await page.evaluate(() => window.__sh.enemies.find((x) => x.id === 'now-salvage-1').visible));
  console.log('errors', errors);
} finally {
  await browser.close();
  preview.kill('SIGTERM');
}
