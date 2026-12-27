// Pistol sidearm checks: switching, per-weapon ammo, damage, semi-auto, reloads, slide lock, plus
// screenshots of the pistol poses. Usage: node scripts/verify-pistol.mjs (after `npm run build`).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = '/workspace/second-hand-shots/pistol';
mkdirSync(SHOTS, { recursive: true });
const INSPECT_SHOTS = '/workspace/second-hand-shots/pistol-inspect';
mkdirSync(INSPECT_SHOTS, { recursive: true });

const port = await new Promise((resolve) => {
  const server = net.createServer();
  server.listen(0, '127.0.0.1', () => {
    const { port: p } = server.address();
    server.close(() => resolve(p));
  });
});
const preview = spawn(
  path.join(REPO_ROOT, 'node_modules', '.bin', 'vite'),
  ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'],
  { cwd: REPO_ROOT, stdio: 'ignore' }
);
const url = `http://127.0.0.1:${port}/second-hand/?test=1&sandbox=1`;

const failures = [];
const errors = [];
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : ` :: ${detail}`}`);
  if (!ok) failures.push(label);
};

let browser;
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 120000 });

  const sim = (cmd, seconds) => page.evaluate(([c, s]) => window.__sh.simulate(c, s), [cmd, seconds]);
  const weapon = () => page.evaluate(() => window.__sh.weapon);
  const vm = () => page.evaluate(() => window.__sh.vm.getState());
  const shot = (name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  // Held poses are read straight off the canvas in the same task as the simulation, before the live
  // loop (which has no keys held) can ease out of them.
  const heldShot = async (name, cmd, seconds) => {
    const png = await page.evaluate(([c, s]) => {
      window.__sh.simulate(c, s);
      return document.querySelector('canvas').toDataURL('image/png').split(',')[1];
    }, [cmd, seconds]);
    writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(png, 'base64'));
  };
  await sim({}, 2);
  const programsBefore = await page.evaluate(() => window.__sh.programCount);

  // Spend some SMG rounds so the two magazines are told apart.
  await sim({ fire: true }, 0.45);
  await sim({}, 0.5);
  const smg = await weapon();
  check(smg.active === 'smg' && smg.ammo < 30, 'starts on the SMG and fires', JSON.stringify(smg));

  await sim({ weapon1: true }, 0.1);
  let w = await weapon();
  check(w.state === 'EQUIP' && w.switchingTo === 'pistol', 'switch holsters under EQUIP', `${w.state} ${w.switchingTo}`);
  await sim({}, 0.5);
  w = await weapon();
  check(w.active === 'pistol' && w.state === 'IDLE' && w.ammo === 12 && w.reserve === 96 && w.name === 'Verger-9', 'pistol drawn with its own ammo', JSON.stringify(w));
  check((await vm()).weapon === 'pistol', 'viewmodel shows the pistol');
  await sim({}, 1);
  await shot('hip');

  const before = (await weapon()).shotsFired;
  await sim({ fire: true }, 0.8);
  w = await weapon();
  check(w.shotsFired === before + 1 && w.ammo === 11, 'held trigger fires once (semi-auto)', `${w.shotsFired - before}`);

  await sim({ fire: true }, 1 / 60);
  await heldShot('fire', {}, 1 / 30);
  await sim({}, 0.5);
  await heldShot('ads', { ads: true }, 0.6);
  await sim({}, 0.5);
  await heldShot('sprint', { moveZ: 1, sprint: true }, 0.8);
  await sim({}, 1);

  // Tactical reload.
  await heldShot('reload-drop', { reload: true }, 0.3);
  await heldShot('reload-insert', {}, 0.42);
  await sim({}, 1.7); // the reload now runs 2.2 s (mag swap, then the overhand rack)
  w = await weapon();
  check(!w.reloading && w.ammo === 12 && w.reserve === 94, 'tactical reload tops up', `${w.ammo}/${w.reserve}`);

  // Empty the magazine: slide locks back.
  for (let i = 0; i < 12; i++) {
    await sim({ fire: true }, 0.05);
    await sim({}, 0.18);
  }
  await sim({}, 0.5);
  w = await weapon();
  check(w.ammo === 0 && (await vm()).slideLocked, 'slide locks back on empty', `${w.ammo}`);
  await shot('slide-lock');
  await sim({ reload: true }, 0.9);
  await heldShot('reload-slide', {}, 0.25);
  await sim({}, 1.4); // the empty reload now runs 2.3 s
  w = await weapon();
  check(!w.reloading && w.ammo === 12 && !(await vm()).slideLocked, 'empty reload releases the slide', JSON.stringify({ a: w.ammo, r: w.reserve }));

  // A reload cancelled by switching keeps the old count.
  await sim({ fire: true }, 0.05);
  await sim({}, 0.3);
  await sim({ reload: true }, 0.3);
  await sim({ weapon2: true }, 0.1);
  await sim({}, 0.6);
  w = await weapon();
  check(w.active === 'smg' && w.ammo === smg.ammo && !w.reloading, 'SMG magazine untouched by pistol use', `${w.ammo} vs ${smg.ammo}`);
  check((await vm()).weapon === 'smg', 'viewmodel back on the SMG');
  await sim({}, 1.5);
  await shot('smg-after');
  await sim({ weaponNext: true }, 0.7);
  w = await weapon();
  check(w.active === 'pistol' && w.ammo === 11, 'weaponNext returns to the pistol, cancelled reload kept 11', `${w.active} ${w.ammo}`);
  // Real events are only read by the next animation frame, which is slow under software GL.
  const heard = (from) =>
    page.waitForFunction(
      (id) => (window.__sh.weapon.switchingTo ?? window.__sh.weapon.active) !== id,
      from,
      { timeout: 60000 }
    ).catch(() => {});
  await page.mouse.wheel(0, 120);
  await heard('pistol');
  await sim({}, 0.8);
  check((await weapon()).active === 'smg', 'mouse wheel swaps');
  await page.keyboard.press('Digit1');
  await heard('smg');
  await sim({}, 0.8);
  check((await weapon()).active === 'pistol', 'key 1 selects the pistol');

  await heldShot('melee', { melee: true }, 0.22);
  await sim({}, 1);

  const damage = await page.evaluate(async () => {
    const out = [];
    for (let i = 0; i < 8; i++) {
      const s = window.__sh.simulate({ fire: true }, 0.05);
      window.__sh.simulate({}, 0.2);
      void s;
      out.push(window.__sh.weapon.lastShot);
    }
    return out.map((s) => ({ d: s.damage, head: s.isHead }));
  });
  check(damage.every((s) => s.d === 0 || (s.head ? s.d <= 44 : s.d <= 20)), 'pistol damage stays below the SMG', JSON.stringify(damage));

  // Frozen frames for judging the hands.
  for (const [name, t] of [['idle', 0], ['draw', 0.1], ['reload_tac', 0.3], ['reload_tac', 0.44], ['reload_tac', 0.7], ['reload_tac', 0.85], ['reload_tac', 0.9], ['reload_tac', 0.98], ['reload_empty', 0.4], ['reload_empty', 1.2]]) {
    await page.evaluate(([n, s]) => window.__sh.vm.seek(n, s), [name, t]);
    await shot(`seek-${name}-${t}`);
  }
  await page.evaluate(() => window.__sh.vm.resume());

  // The view punch is back on the true aim within 80 ms of a shot.
  for (const key of [{ weapon1: true }, { weapon2: true }]) {
    await page.evaluate(() => window.__sh.resetCombat());
    await sim(key, 0.8);
    await sim({ fire: true }, 1 / 60);
    const punch = () => page.evaluate(() => window.__sh.player.firePunchPitch);
    const peak = Math.abs(await punch());
    await sim({}, 0.08);
    const after = Math.abs(await punch());
    const gun = (await weapon()).active;
    check(peak > 0 && peak < 0.005 && after < 0.0002, `${gun} view punch is tiny and settles`, `${peak} -> ${after}`);
  }

  // Presses landing just before the draw ends are buffered.
  await page.evaluate(() => window.__sh.resetCombat());
  await sim({ weapon1: true }, 0.4);
  await sim({ fire: true }, 1 / 60);
  await sim({}, 0.3);
  w = await weapon();
  check(w.active === 'pistol' && w.ammo === 11, 'fire pressed late in the draw is buffered', `${w.active} ${w.ammo}`);
  await sim({ weapon2: true }, 0.1);
  await sim({}, 0.6);
  await sim({ weapon1: true }, 0.4);
  await sim({ reload: true }, 1 / 60);
  await sim({}, 0.2);
  check((await weapon()).reloading, 'reload pressed late in the draw is buffered');

  // Trick inspect on F. Each run stays inside one task so the live loop cannot move its clock.
  await page.evaluate(() => window.__sh.resetCombat());
  await sim({ weapon1: true }, 0.8);
  await sim({}, 1);
  const run = await page.evaluate(async (frames) => {
    const sh = window.__sh;
    const state = () => sh.vm.getState();
    const snap = () => ({ ...state().pistol, tilt: sh.player.viewTilt, punch: sh.player.punchPitch });
    const out = { rest: snap(), ammo: [sh.weapon.ammo, sh.weapon.reserve], shots: [], samples: [] };
    sh.simulate({ inspect: true }, 1 / 60);
    out.started = state().inspect;
    let t = 1 / 60;
    const stepTo = (to) => {
      while (t < to - 1e-6) {
        sh.simulate({ lookX: 0.0005 }, 1 / 60, 1 / 60, { renderNow: false });
        t += 1 / 60;
        out.samples.push({ t, ...snap() });
      }
    };
    for (const at of frames) {
      stepTo(at - 1 / 60);
      sh.simulate({}, 1 / 60);
      t += 1 / 60;
      out.shots.push([at, document.querySelector('canvas').toDataURL('image/png').split(',')[1]]);
    }
    stepTo(7.95);
    out.late = state().inspect.active;
    stepTo(8.1);
    out.done = state().inspect;
    out.end = snap();
    out.ammoAfter = [sh.weapon.ammo, sh.weapon.reserve];
    return out;
  }, [0.8, 1.55, 2.5, 3.05, 4.14, 5.4, 5.98, 6.8]);
  for (const [at, png] of run.shots) writeFileSync(path.join(INSPECT_SHOTS, `t${at.toFixed(2)}.png`), Buffer.from(png, 'base64'));
  const at = (time) => run.samples.find((s) => s.t >= time);
  const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  check(run.started.active && run.started.duration === 8, 'F starts the pistol inspect', JSON.stringify(run.started));
  check(run.late && !run.done.active && run.done.lastCancelReason === null, 'inspect runs 8 s through mouse look', JSON.stringify(run.done));
  check(at(1.3).slide > 3 && at(6.3).slide > 3 && at(6.7).slide === 0, 'slide locks back, then snaps forward on the seat');
  check(at(2.1).magShow === false || far(at(2.0).mag, run.rest.mag) > 20, 'magazine is ejected downward');
  check(far(at(3.0).gun, at(3.0).rightHand) > far(run.rest.gun, run.rest.rightHand) + 8, 'gun leaves the hand on the toss');
  check(Math.abs(far(at(4.3).gun, at(4.3).rightHand) - far(run.rest.gun, run.rest.rightHand)) < 0.5, 'gun is caught');
  check(at(3.0).tilt > 0.08 && run.end.tilt === 0, 'camera follows the toss and comes back', `${at(3.0).tilt} ${run.end.tilt}`);
  check([1.55, 4.05, 6.0].every((s) => Math.abs(at(s).punch) > 0.001), 'view kicks on eject, catch and seat');
  check(far(run.end.gun, run.rest.gun) < 0.01 && far(run.end.leftHand, run.rest.leftHand) < 0.01, 'inspect ends on the idle pose');
  check(run.ammo.join() === run.ammoAfter.join(), 'inspect leaves ammo alone', `${run.ammo} -> ${run.ammoAfter}`);

  for (const [label, cmd] of [
    ['jump', { jump: true }],
    ['movement', { moveZ: 1 }],
    ['any other key or touch', { interrupt: true }],
    ['F again', { inspect: true }],
    ['aim', { ads: true }],
    ['reload', { reload: true }],
    ['weapon switch', { weapon2: true }],
  ]) {
    await page.evaluate(() => window.__sh.resetCombat());
    await sim({ weapon1: true }, 0.8);
    await sim({}, 1);
    const r = await page.evaluate((c) => {
      const sh = window.__sh;
      sh.simulate({ inspect: true }, 3, 1 / 60, { renderNow: false });
      const mid = sh.vm.getState().inspect.active;
      const ammo = sh.weapon.ammo;
      sh.simulate(c, 0.1, 1 / 60, { renderNow: false });
      const s = sh.vm.getState();
      return { mid, ammo, after: sh.weapon.ammo, active: s.inspect.active, slide: s.pistol?.slide, tilt: sh.player.viewTilt, gun: s.pistol?.gun };
    }, cmd);
    // Aim and switching move the gun elsewhere, so only the others are compared with the hip pose.
    const home = cmd.ads || cmd.weapon2 || cmd.reload || cmd.moveZ || cmd.jump || far(r.gun, run.rest.gun) < 0.5;
    check(r.mid && !r.active && r.tilt < 0.001 && r.ammo === r.after && home, `${label} cancels within 0.1 s`, JSON.stringify(r));
  }

  // Real DOM events: an unbound key, the mouse button and a touch each cancel.
  for (const [label, act] of [
    ['unbound key', () => page.keyboard.press('KeyT')],
    ['mouse button', () => page.mouse.click(640, 360, { button: 'middle' })],
    ['touch', () => page.evaluate(() => {
      for (const type of ['pointerdown', 'pointerup']) {
        document.querySelector('canvas').dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 9, clientX: 900, clientY: 200, bubbles: true }));
      }
    })],
  ]) {
    await page.evaluate(() => window.__sh.resetCombat());
    await sim({ weapon1: true }, 0.8);
    await sim({}, 1);
    await page.keyboard.press('KeyF');
    await page.waitForFunction(() => window.__sh.vm.getState().inspect.active, null, { timeout: 60000 }).catch(() => {});
    const before = await vm();
    await act();
    await page.waitForFunction(() => !window.__sh.vm.getState().inspect.active, null, { timeout: 60000 }).catch(() => {});
    const after = await vm();
    check(before.inspect.active && !after.inspect.active && after.inspect.lastCancelReason === 'input', `real ${label} cancels`, JSON.stringify(after.inspect));
  }

  await page.evaluate(() => window.__sh.resetCombat());
  await sim({}, 1);
  await sim({ inspect: true }, 0.2);
  const smgInspect = (await vm()).inspect;
  check(smgInspect.active && smgInspect.duration === 7.2, 'SMG inspect on F is unchanged', JSON.stringify(smgInspect));
  await sim({ interrupt: true, jump: true }, 0.1);
  check((await vm()).inspect.active, 'SMG inspect still ignores other keys');

  await page.evaluate(() => window.__sh.resetCombat());
  await sim({}, 0.5);
  w = await weapon();
  check(w.active === 'smg' && w.ammo === 30, 'reset returns to a full SMG', `${w.active} ${w.ammo}`);
  const programsAfter = await page.evaluate(() => window.__sh.programCount);
  check(programsAfter === programsBefore, 'no shader growth from the pistol', `${programsBefore} -> ${programsAfter}`);
  check(errors.length === 0, 'no console errors', errors.join(' | '));
} finally {
  await browser?.close();
  preview.kill('SIGTERM');
}
console.log(failures.length ? `verify-pistol FAILED: ${failures.length}` : 'verify-pistol OK');
process.exit(failures.length ? 1 : 0);
