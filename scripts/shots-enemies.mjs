// Enemy close-ups in play: an armored trooper aiming in 2650, a trooper in 2411 daylight, both
// fallen, and the four looks side by side. Also checks that none of it compiles a shader or logs an error.
// Usage: node scripts/shots-enemies.mjs   (requires `npm run build`; writes SHOTS_DIR/enemy-*.png)
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = process.env.SHOTS_DIR || '/workspace/second-hand-shots';
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const port = await new Promise((res) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const base = `http://127.0.0.1:${port}/second-hand/`;
const preview = spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
let browser;
const errors = [];
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  mkdirSync(SHOTS_DIR, { recursive: true });
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${base}?test=1&mission=sealing&cutscenes=1&quality=high`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  await page.addStyleTag({ content: '#loading-screen, #cine-sub, #cine-skip { display: none !important; }' }); // it fades out over the first shot
  const programs = await page.evaluate(() => {
    const sh = window.__sh;
    sh.setPaused(true);
    sh.setQuality('High');
    const run = (seconds) => {
      for (let t = 0; t < seconds; t += 0.25) {
        sh.healPlayer();
        sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
      }
    };
    /** Stands in front of a soldier, a little to one side, and waits for the end of its wind-up. */
    const face = (id, distance, side, aside) => {
      for (let i = 0; i < 900; i++) {
        const e = sh.enemies.find((n) => n.id === id);
        if (!e) return { missing: id, have: sh.enemies.map((n) => n.id) };
        const ready = e.state === 'ATTACK' && e.attackPhase === 'telegraph' && e.telegraphRemaining < 0.2 && i > 40;
        const a = e.yaw + side;
        const x = e.position.x + Math.sin(a) * distance;
        const z = e.position.z + Math.cos(a) * distance;
        const dx = e.position.x - x;
        const dz = e.position.z - z;
        if (i % 20 === 0 || ready) sh.teleport(x, e.position.y, z, Math.atan2(-dx, -dz) + aside, -0.12);
        sh.healPlayer();
        sh.simulate({}, 1 / 60, 1 / 60, { renderNow: ready });
        if (ready) return { state: e.state, clip: e.anim.clip, armored: e.armored, render: sh.getRenderInfo() };
      }
      return { timeout: true, e: sh.enemies.find((n) => n.id === id) };
    };
    /** Kills everyone and looks down from overhead at one of the bodies, with its rifle, once settled. */
    const fallen = (id) => {
      sh.killAllEnemies({ renderNow: false });
      sh.simulate({}, 1.6, 1 / 60, { renderNow: false });
      const e = sh.enemies.find((n) => n.id === id); // on its back, head away from where it faced
      const rx = -Math.cos(e.yaw);
      const rz = Math.sin(e.yaw);
      const x = e.position.x - Math.sin(e.yaw) * 0.75 - rx * 0.6;
      const z = e.position.z - Math.cos(e.yaw) * 0.75 - rz * 0.6;
      sh.teleport(x, e.position.y + 1.1, z, Math.atan2(-rx, -rz), -1.2);
      sh.simulate({}, 1 / 60, 1 / 60, { renderNow: true });
      return e.anim;
    };
    window.__stage = { run, face, fallen };
    return sh.programCount;
  });
  const shoot = async (name, fn) => {
    const info = await page.evaluate(fn);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS_DIR, name), timeout: 120000 });
    console.log(name, JSON.stringify(info));
  };
  // First, while the ration corridor of the intro is loaded.
  await shoot('enemy-lineup.png', () => {
    const sh = window.__sh;
    const c = sh.cinematics;
    c.reset();
    c.play('intro');
    c.advance(10);
    const west = -Math.PI / 2;
    c.stageActor('salvage', [-31.9, 0, -1.2], west + 0.25, 'Idle_Gun');
    c.stageActor('asf', [-32.4, 0, -0.45], west + 0.1, 'Idle_Gun_Pointing');
    c.stageActor('voss', [-32.4, 0, 0.4], west - 0.15, 'Idle_Gun');
    c.stageActor('watch', [-31.9, 0, 1.15], west - 0.3, 'Idle_Gun');
    c.setDebugCamera([-35.7, 1.3, 0], [-32, 0.88, 0], 42);
    sh.simulate({}, 0.1, 1 / 60, { renderNow: true });
    return sh.getRenderInfo();
  });
  await shoot('enemy-armored-now.png', () => {
    const sh = window.__sh;
    sh.cinematics.setDebugCamera(null);
    sh.cinematics.reset();
    sh.jump('scrubber:core_fight');
    __stage.run(1.5);
    for (let i = 0; i < 6 && !sh.enemies.some((e) => e.id === 'l2-cb1'); i++) {
      sh.killAllEnemies({ renderNow: false });
      __stage.run(2);
    }
    sh.setTimeline(1);
    return __stage.face('l2-cb1', 2.9, 0.25, -0.16);
  });
  await shoot('enemy-fallen-now.png', () => __stage.fallen('l2-cb1'));
  await shoot('enemy-trooper-then.png', () => {
    const sh = window.__sh;
    sh.jump('scrubber:gallery_cross');
    sh.setTimeline(0);
    __stage.run(0.5);
    return __stage.face('l2-gt1', 2.9, 0.25, -0.16);
  });
  await shoot('enemy-fallen-then.png', () => __stage.fallen('l2-gt1'));
  const after = await page.evaluate(() => window.__sh.programCount);
  console.log(`programs ${programs} -> ${after}, errors ${errors.length}`, errors);
  if (after !== programs || errors.length) process.exitCode = 1;
} finally {
  await browser?.close();
  preview.kill('SIGTERM');
}
