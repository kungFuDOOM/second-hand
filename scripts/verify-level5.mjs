// Level 5, RECOVERY: every beat played through its real triggers (shifts, USE, the Kestrel-9, a tether crossing and a
// tether snap, the blackout hold), the level 4 card into level 5, the ending cutscene, saves and falls, the title choice
// on mouse, keys, touch and pad, no new shader programs, no console errors, and exactly four review images
// (l5-*.png, 1600x900). One browser, one part at a time:
// `node scripts/verify-level5.mjs play|ending|tour|save|title|touch|pad|shots` (default: all in turn, shots included).
// Requires `npm run build` first (serves dist).
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = process.env.SHOTS_DIR || '/workspace/second-hand-shots';
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

// BASE_URL points parts that run side by side at one shared preview server; without it this starts its own.
let url = process.env.BASE_URL;
let server = null;
if (!url) ({ url, server } = await startPreview());

/** A port the OS says is free right now. Another process can still take it first, so the caller retries. */
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/**
 * Serves dist on its own port. `--bypass-lock`: vite otherwise refuses to start a second preview of the same
 * project, whatever the port. If the child still exits before it answers, try again on another port.
 */
async function startPreview(tries = 5) {
  let log = '';
  for (let n = 0; n < tries; n++) {
    const port = await freePort();
    const args = ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'];
    const child = spawn(path.join(ROOT, 'node_modules/.bin/vite'), args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let gone = false;
    log = '';
    const keep = (d) => (log = (log + d).slice(-2000));
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.once('error', (e) => {
      gone = true;
      keep(e.message);
    });
    child.once('exit', () => (gone = true));
    process.once('exit', () => child.kill());
    const base = `http://127.0.0.1:${port}/second-hand/`;
    for (let i = 0; i < 200 && !gone; i++) {
      if ((await fetch(base).then((r) => r.ok, () => false)) && !gone) return { url: base, server: child };
      await new Promise((r) => setTimeout(r, 150));
    }
    child.kill();
  }
  throw new Error(`vite preview did not start after ${tries} tries:\n${log}`);
}

const began = performance.now();
const failures = [];
const errors = [];
function check(ok, label, detail = '') {
  if (!ok) failures.push(label);
  console.log(`${((performance.now() - began) / 1000).toFixed(0).padStart(4)}s`, ok ? 'PASS' : 'FAIL', label, detail === '' ? '' : `(${typeof detail === 'string' ? detail : JSON.stringify(detail)})`);
}
/** The parts that only check play use a small picture: same shaders, far less for software rendering to fill. */
async function open(browser, query, options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1, ...options });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.stack || e.message}`));
  await page.goto(url + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  return { page, close: () => ctx.close() };
}
/** In page helpers: hold still for a while, or walk to a point with real movement and collision. */
const HELPERS = () => {
  const sh = window.__sh;
  window.__run = (seconds) => {
    for (let t = 0; t < seconds; t += 0.25) {
      sh.healPlayer();
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    }
  };
  window.__walk = (x, z, seconds = 8) => {
    const frames = Math.round(seconds * 60);
    for (let i = 0; i < frames; i++) {
      const p = sh.player;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 0.35) break;
      const dx = (x - p.x) / d;
      const dz = (z - p.z) / d;
      const s = Math.sin(p.yaw);
      const c = Math.cos(p.yaw);
      if (i % 15 === 0) sh.healPlayer();
      sh.simulate({ moveX: dx * c - dz * s, moveZ: -dx * s - dz * c }, 1 / 60, 1 / 60, { renderNow: false });
    }
    const p = sh.player;
    return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), short: +Math.hypot(x - p.x, z - p.z).toFixed(2) };
  };
  window.__clear = () => {
    sh.killAllEnemies({ renderNow: false });
    window.__run(0.25);
  };
  window.__use = () => sh.simulate({ use: true }, 1 / 60, 1 / 60, { renderNow: false });
};

const X = 1600;
const KEY = 'sh-recovery-checkpoint';

async function playThrough(browser) {
  const { page, close } = await open(browser, '?test=1&mission=recovery');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);
  const near = (p) => p.short < 0.5 && Math.abs(p.y) < 0.15;

  const boot = await page.evaluate(() => ({ id: window.__sh.mission.id, s: window.__sh.mission.state, tl: window.__sh.timeline, x: window.__sh.player.x, date: document.body.innerText.includes('4 OCT 2411'), carried: window.__sh.weapon.unlocked }));
  check(boot.id === 'recovery' && boot.s.stepId === 'lab_arrive' && boot.s.missionId === 'recovery' && boot.tl === 1 && Math.abs(boot.x - X - 2.2) < 1 && boot.carried.join() === 'pistol,smg,shotgun,carbine,rail', '?mission=recovery starts level 5 in 2650 with five weapons', { id: boot.id, step: boot.s.stepId, x: boot.x, carried: boot.carried });

  // Beat 1: the lockdown bulkhead is shut in 2650 and a glass doorway in 2411.
  const b1 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const shifts = [];
    const go = (x, z) => legs.push(__walk(X + x, z));
    const shift = () => (shifts.push(sh.shift({ renderNow: false }).ok), __run(0.6), sh.timeline);
    __run(1.5);
    go(11, 0);
    const stop = __walk(X + 20, 0, 4);
    go(14.5, 0);
    const eras = [shift()];
    go(21, 0);
    eras.push(shift());
    __run(0.3);
    const s = sh.mission.state;
    return { legs, shifts, eras, stop, step: s.stepId, falls: s.falls };
  }, X);
  check(b1.stop.x < X + 17.2 && b1.shifts.every(Boolean) && b1.eras.join() === '0,1' && b1.legs.every(near) && b1.step === 'lab_arm', 'beat 1: the bulkhead holds in 2650, the library leads past it', b1);

  // The Kestrel-9: taken from the rack, fired into the guards, swapped away and back, reloaded.
  const gun = await page.evaluate((X) => {
    const sh = window.__sh;
    const at = __walk(X + 22.2, -5.0);
    __run(0.75);
    const got = { ...sh.weapon, step: sh.mission.state.stepId };
    __run(4.25); // the arms door opens four seconds after the pickup
    const guards = sh.enemies.filter((e) => e.groupId === 'l5-guards' && e.active !== false && e.state !== 'DEAD');
    const foe = guards[0];
    const p = foe.pos ?? foe.position ?? foe;
    sh.teleport(p.x - 3.2, 0, p.z, -Math.PI / 2, -0.06);
    const s0 = sh.weapon.shotsFired;
    const h0 = sh.weapon.hits;
    sh.simulate({ fire: true, ads: true }, 0.8);
    const shot = sh.weapon;
    const hurt = sh.enemies.find((e) => e.id === foe.id);
    const swap = [];
    for (const cmd of [{ weapon1: true }, { weapon2: true }, { weapon3: true }, { weapon4: true }, { weapon5: true }, { weapon6: true }, { weaponNext: true }, { weaponPrev: true }]) {
      __run(0.25);
      sh.simulate(cmd, 0.9);
      swap.push(sh.weapon.active);
    }
    const hud = document.getElementById('hud').innerText;
    const low = sh.weapon.ammo;
    sh.healPlayer();
    sh.simulate({ reload: true }, 5);
    return { at, got, guards: guards.length, before: foe.health, after: hurt?.health, state: hurt?.state, fired: shot.shotsFired - s0, hits: shot.hits - h0, hud, swap, low, ammo: sh.weapon.ammo };
  }, X);
  check(gun.got.active === 'arc' && gun.got.name === 'Kestrel-9' && gun.got.unlocked.length === 6 && gun.got.step === 'lab_guards' && gun.guards >= 3, 'Kestrel-9: the rack hands it over and the arms door opens', { active: gun.got.active, step: gun.got.step, guards: gun.guards });
  check(gun.fired > 1 && gun.hits > 0 && (gun.after < gun.before || gun.state === 'DEAD'), 'Kestrel-9: the arc hurts a guard', { fired: gun.fired, hits: gun.hits, before: gun.before, after: gun.after });
  check(gun.swap.join() === 'pistol,smg,shotgun,carbine,rail,arc,pistol,arc' && gun.ammo > gun.low && /KESTREL/i.test(gun.hud), 'all six weapons: 1 to 6 and next / previous reach every slot, the Kestrel reloads', { swap: gun.swap, low: gun.low, ammo: gun.ammo });

  // Beat 2: the cells. A tether trooper follows Holt, the next one is snapped by shifting.
  const b2 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const go = (x, z) => legs.push(__walk(X + x, z));
    __clear();
    __run(0.3);
    const opened = sh.mission.state;
    sh.teleport(X + 24, 0, 0, -Math.PI / 2, 0);
    go(29, 0); go(34.4, 0); go(38, 2);
    __run(0.5);
    const s0 = sh.mission.state;
    const active = () => sh.enemies.filter((e) => e.active !== false && e.state !== 'DEAD');
    const wave = active().length;
    const watch = (seconds, stop) => {
      for (let t = 0; t < seconds; t += 0.05) {
        sh.healPlayer();
        sh.simulate({}, 0.05, 1 / 60, { renderNow: false });
        if (stop()) return +t.toFixed(2);
      }
      return -1;
    };
    const st = () => sh.mission.state;
    // In plain sight, until somebody with a tether is fighting. Then into 2411.
    const hunters = active().filter((e) => e.tether);
    const stand = () => {
      const h = active().find((e) => e.tether && e.timeline === sh.timeline);
      if (!h) return null;
      const p = h.pos ?? h.position ?? h;
      sh.teleport(p.x - 7, 0, Math.abs(p.z) < 3 ? p.z : 2, -Math.PI / 2, 0);
      return h.id;
    };
    if (sh.timeline !== 1) sh.shift({ renderNow: false });
    const bait = stand();
    watch(3, () => false);
    const out = sh.shift({ renderNow: false }).ok;
    const ghost = watch(6, () => sh.enemies.some((e) => e.tether?.phase === 'telegraph'));
    const came = watch(4, () => st().crossings > 0);
    const follower = active().find((e) => e.tether && e.timeline === 0);
    __run(1.2);
    // Now back: whoever is coming through when Holt shifts again loses his line.
    let snapped = -1;
    for (let n = 0; n < 8 && st().snaps === 0; n++) {
      watch(1.6, () => false);
      sh.shift({ renderNow: false });
      const t = watch(4, () => sh.enemies.some((e) => e.tether?.phase === 'telegraph'));
      if (t < 0) continue;
      sh.shift({ renderNow: false });
      snapped = watch(1, () => st().snaps > 0);
    }
    const s1 = st();
    for (let n = 0; n < 60 && st().stepId === 'cells_fight'; n++) { __clear(); __run(1); }
    const s2 = st();
    return { legs, opened: opened.stepId, door: opened.doors.cells, step: s0.stepId, wave, hunters: hunters.length, bait, out, ghost, came, follower: follower?.id ?? null, snapped, crossings: s1.crossings, snaps: s1.snaps, after: s2.stepId, said: s2.spokenLines };
  }, X);
  check(b2.opened === 'cells_fight' && b2.door && b2.step === 'cells_fight' && b2.wave >= 4 && b2.legs.every(near), 'beat 2: the guards fall and the holding bays open', { opened: b2.opened, wave: b2.wave, legs: b2.legs });
  check(b2.hunters > 0 && b2.out && b2.ghost >= 0 && b2.came >= 0 && b2.crossings > 0 && b2.follower, 'Recovery trooper: telegraphs, then crosses into 2411 after Holt', { bait: b2.bait, ghost: b2.ghost, came: b2.came, crossings: b2.crossings });
  check(b2.snaps > 0, 'Recovery trooper: shifting during the telegraph snaps the tether', { snapped: b2.snapped, snaps: b2.snaps });
  check(b2.after === 'decon_valve', 'beat 2: both waves down opens the steam main', b2.after);

  // Beat 3: steam across the south lane (2650), its valve (2411), then the interlock (2650).
  const b3 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const shifts = [];
    const go = (x, z) => legs.push(__walk(X + x, z));
    const shift = () => (shifts.push(sh.shift({ renderNow: false }).ok), __run(0.6));
    sh.setTimeline(1);
    sh.teleport(X + 71, 0, 2, -Math.PI / 2, 0);
    go(76.4, 0); go(77.6, 7.6); go(86.4, 7.8);
    const steam = __walk(X + 92, 7.8, 3);
    go(86.2, 7.8);
    shift();
    go(89.6, 7.6);
    __run(0.2);
    const prompt = sh.mission.state.usePrompt;
    __use();
    __run(0.4);
    const s0 = sh.mission.state;
    shift();
    __run(1);
    go(92.4, 7.6); go(92.4, -2.6); go(91.9, -7.8); go(89.2, -7.8);
    __run(0.2);
    const prompt2 = sh.mission.state.usePrompt;
    __use();
    __run(0.4);
    const s1 = sh.mission.state;
    __run(2.75); // the lock opens 2.6 s after the lever
    const lock = sh.mission.state.doors.lock;
    const squad = sh.enemies.filter((e) => e.groupId === 'l5-ambush' && e.active !== false && e.state !== 'DEAD').length;
    for (let n = 0; n < 30 && sh.mission.state.stepId === 'decon_ambush'; n++) { __clear(); __run(0.5); }
    sh.setTimeline(1);
    go(92.4, -2.6); go(94, 0); go(101.6, 0); go(107.6, 0);
    __run(0.5);
    const s2 = sh.mission.state;
    return { legs, shifts, steam, prompt, valve: s0.stepId, prompt2, lever: s1.stepId, lock, squad, core: s2.stepId, falls: s2.falls };
  }, X);
  check(b3.steam.x < X + 88 && /Press E/.test(b3.prompt) && b3.valve === 'decon_interlock' && b3.shifts.every(Boolean), 'beat 3: live steam stops Holt until the 2411 valve is shut', { steam: b3.steam, prompt: b3.prompt, valve: b3.valve, shifts: b3.shifts });
  check(/Press E/.test(b3.prompt2) && b3.lever === 'decon_ambush' && b3.lock && b3.squad >= 4 && b3.core === 'core_fight' && b3.falls === 0 && b3.legs.every(near), 'beat 3: the interlock opens the lock, the ambush falls, the core is ahead', { prompt: b3.prompt2, lever: b3.lever, squad: b3.squad, core: b3.core, legs: b3.legs });

  // Beat 4: the core, the files, the hold and the blackout.
  const b4 = await page.evaluate((X) => {
    const sh = window.__sh;
    const st = () => sh.mission.state;
    const alive = () => sh.enemies.filter((e) => e.active !== false && e.state !== 'DEAD').length;
    const wave = alive();
    for (let n = 0; n < 30 && st().stepId === 'core_fight'; n++) { __clear(); __run(0.5); }
    const files = st().stepId;
    sh.setTimeline(1);
    sh.teleport(X + 112.6, 0, 0, -Math.PI / 2, 0);
    const at = __walk(X + 115.2, 0);
    __run(0.3);
    const prompt = st().usePrompt;
    __use();
    __run(0.5);
    const quiet = { step: st().stepId, foes: alive() };
    let toHold = 0;
    while (st().stepId === 'core_files' && toHold < 45) { __run(1); toHold += 1; }
    const hold = st();
    let peak = 0;
    let dark = -1;
    let music = '';
    let seconds = 0;
    const copies = [];
    while (st().stepId === 'core_hold' && seconds < 240) {
      __run(3);
      seconds += 3;
      const s = st();
      peak = Math.max(peak, alive());
      copies.push(s.copy);
      if (s.music === 'climax') music = 'climax';
      if (dark < 0 && s.blackout > 0.5) dark = seconds;
      if (s.stepId !== 'core_hold') break; // the last squad is beat 5's
      __clear();
    }
    const s1 = st();
    return { wave, files, at, prompt, quiet, toHold, hold: hold.stepId, peak, dark, music, seconds, rising: copies.every((c, i) => i === 0 || c >= copies[i - 1] - 1e-6), copy: s1.copy, after: s1.stepId, blackout: s1.blackout, falls: s1.falls };
  }, X);
  check(b4.wave >= 5 && b4.files === 'core_files' && /Press E/.test(b4.prompt) && b4.quiet.foes === 0 && b4.hold === 'core_hold', 'beat 4: the core falls quiet and the console plays the LONGCASE log', { wave: b4.wave, files: b4.files, prompt: b4.prompt, quiet: b4.quiet, log: b4.toHold });
  check(b4.peak >= 5 && b4.music === 'climax' && b4.dark > 0 && b4.rising && b4.copy >= 0.999 && b4.after === 'core_escape', 'beat 4: the hold rides out two waves and a blackout to a full copy', b4);

  // Beat 5: out through the dark to the lift.
  const b5 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const go = (x, z) => legs.push(__walk(X + x, z));
    __run(1.75); // the last squad is let in 1.5 s after the copy
    const s0 = sh.mission.state;
    const foes = s0.remaining;
    for (let n = 0; n < 4; n++) { __clear(); __run(0.5); }
    sh.setTimeline(1);
    sh.teleport(X + 115.2, 0, 7.2, -Math.PI / 2, 0);
    go(129.6, 7.2); go(137.6, 0.4); go(143, 0);
    const s1 = sh.mission.state;
    __run(4);
    const card = document.querySelector('#end-card');
    const text = (k) => card?.querySelector(`[data-k=${k}]`)?.textContent;
    return { legs, foes, dark: s0.blackout, ending: s1.ending, falls: s1.falls, said: s1.spokenLines, shown: card?.classList.contains('show'), title: text('title'), all: card?.textContent.replace(/\s+/g, ' '), buttons: [...(card?.querySelectorAll('button') ?? [])].map((b) => b.textContent), stats: sh.mission.state.runStats, cp: localStorage.getItem('sh-recovery-checkpoint') };
  }, X);
  check(b5.foes > 0 && b5.dark > 0.5 && b5.legs.every(near) && b5.falls === 0, 'beat 5: round the trench to the lift in the blackout', { foes: b5.foes, dark: b5.dark, legs: b5.legs });
  check(b5.ending && b5.shown && b5.title === 'RECOVERY' && /Mission 5/.test(b5.all) && /NEXT SHIFT/.test(b5.all) && b5.buttons.length === 3 && b5.buttons[0] === 'Next shift: Transit Spine' && b5.cp === null, 'beat 5: the lift ends the level on its own card', { buttons: b5.buttons, stats: b5.stats, all: b5.all });
  const LINES = Object.keys((await import('../src/mission/recoveryLines.js')).RECOVERY_LINES);
  const unsaid = LINES.filter((v) => !b5.said.includes(v));
  check(unsaid.length === 0, `all ${LINES.length} radio lines were spoken, recorded or not`, unsaid);

  const after = await page.evaluate(() => window.__sh.programCount);
  check(after === programs, 'level 5 compiles no new shader programs', `${programs}->${after}`);
  await close();
}

async function ending(browser) {
  const { page, close } = await open(browser, '?test=1&mission=harbour&cutscenes=1');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);

  // Level 4's last step, its card, and the button into level 5.
  const l4 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('harbour:harbour_bulkhead');
    sh.teleport(1326, -4.2, 0, -Math.PI / 2, 0);
    __walk(1330.4, 0);
    __run(3);
    const card = document.querySelector('#end-card');
    return { shown: card?.classList.contains('show'), primary: card?.querySelector('.ec-primary')?.textContent, text: card?.textContent.replace(/\s+/g, ' ') };
  });
  check(l4.shown && l4.primary === 'Next shift: Recovery' && /NEXT SHIFT/.test(l4.text), 'level 4 end card offers Recovery', l4);
  await page.waitForTimeout(900);
  await page.click('#end-card .ec-primary');
  await page.waitForFunction(() => window.__sh.mission.id === 'recovery', null, { timeout: 180000 });
  const programsAfterSwitch = await page.evaluate(() => window.__sh.programCount);
  const next = await page.evaluate(() => {
    const sh = window.__sh;
    sh.simulate({}, 0.3);
    return { id: sh.mission.id, step: sh.mission.state.stepId, card: document.querySelector('#end-card').classList.contains('show'), kills: sh.mission.state.runStats.kills, groups: [...new Set(sh.enemies.filter((e) => e.active).map((e) => e.groupId))] };
  });
  check(next.id === 'recovery' && next.step === 'lab_arrive' && !next.card && next.kills === 0 && next.groups.every((g) => g.startsWith('l5-')), 'Next shift starts level 5 in place, with no harbour soldiers', next);

  // The ending, drawn from the first frame to the last, then its card.
  const board = process.env.STORYBOARD_DIR;
  if (board) mkdirSync(board, { recursive: true });
  const jump = await page.evaluate(async () => window.__sh.jump('l5-outro'));
  const cine = () => page.evaluate(() => window.__sh.cinematics.state ?? window.__sh.cinematics.getState?.() ?? { ...window.__sh.cinematics });
  const c0 = await cine();
  check(jump.ok && c0.current === 'l5_outro' && c0.duration >= 24 && c0.duration <= 38, 'reaching the lift plays the ending cutscene', { ok: jump.ok, current: c0.current, duration: c0.duration });
  const speakers = new Set();
  let early = false;
  let nextFrame = 0.4;
  for (let t = 0.2; t < c0.duration - 0.1; t += 0.4) {
    await page.evaluate((d) => window.__sh.cinematics.advance(d, { renderNow: true }), Math.max(0.01, t - (await cine()).elapsed));
    const c = await cine();
    if (c.subtitle) speakers.add(c.subtitle.speaker);
    early ||= c.current !== 'l5_outro';
    if (board && c.elapsed >= nextFrame) {
      nextFrame += 1.4;
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(board, `l5_outro-${c.elapsed.toFixed(1).padStart(4, '0')}.png`) });
    }
  }
  check(!early && ['MARSH', 'OKAFOR', 'NOTICE'].every((n) => [...speakers].some((s) => s.includes(n))), 'the ending runs to its end with every speaker subtitled', [...speakers]);
  const done = await page.evaluate(() => {
    window.__sh.cinematics.advance(1.4, { renderNow: true });
    const card = document.querySelector('#end-card');
    return { current: window.__sh.cinematics.current, card: card.classList.contains('show'), title: card.querySelector('[data-k=title]').textContent, era: window.__sh.timeline };
  });
  check(done.current === null && done.card && done.title === 'RECOVERY' && done.era === 1, 'the ending hands over to the level 5 card', done);

  // A skip in the middle gets there too, and a restart in the middle drops the scene.
  const skip = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('l5-outro');
    sh.cinematics.advance(8, { renderNow: false });
    sh.cinematics.skip();
    sh.cinematics.advance(1.4, { renderNow: false });
    const card = document.querySelector('#end-card').classList.contains('show');
    await sh.jump('l5-outro');
    sh.cinematics.advance(8, { renderNow: false });
    await sh.jump('recovery');
    sh.cinematics.advance(2, { renderNow: false });
    return { card, current: sh.cinematics.current, again: document.querySelector('#end-card').classList.contains('show'), step: sh.mission.state.stepId, blackout: sh.mission.state.blackout };
  });
  check(skip.card && skip.current === null && !skip.again && skip.step === 'lab_arrive' && !(skip.blackout > 0), 'the ending can be skipped, and a restart drops it with the lights back on', skip);

  // The trench costs health and puts Holt back; a deadly fall goes to the checkpoint, Kestrel and all.
  const fall = await page.evaluate(async (X) => {
    const sh = window.__sh;
    await sh.jump('recovery:core_fight');
    __clear();
    sh.setTimeline(1);
    sh.teleport(X + 116, 0, -8, -Math.PI / 2, 0);
    __run(0.6);
    sh.teleport(X + 119.4, -1.2, -4.4, -Math.PI / 2, 0);
    for (let i = 0; i < 240 && sh.mission.state.falls === 0; i++) sh.simulate({}, 1 / 60, 1 / 60, { renderNow: false });
    const hurt = { falls: sh.mission.state.falls, health: sh.player.health, x: +(sh.player.x - X).toFixed(2), y: +sh.player.y.toFixed(2), dead: sh.player.dead };
    await sh.jump('recovery:core_hold');
    for (let n = 0; n < 6 && sh.mission.state.runStats.deaths === 0; n++) {
      sh.damagePlayer(400, { renderNow: false });
      for (let i = 0; i < 24; i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    }
    const d = sh.mission.state;
    return { hurt, step: d.stepId, deaths: d.runStats.deaths, dead: sh.player.dead, y: sh.player.y, carried: sh.weapon.unlocked };
  }, X);
  check(fall.hurt.falls === 1 && !fall.hurt.dead && fall.hurt.health < 100 && Math.abs(fall.hurt.y) < 0.15, 'a fall into the trench hurts and returns Holt to his footing', fall.hurt);
  check(['core_files', 'core_hold'].includes(fall.step) && fall.deaths >= 1 && !fall.dead && Math.abs(fall.y) < 0.2 && fall.carried.includes('arc'), 'dying in the hold respawns at its checkpoint with the Kestrel', fall);
  const after = await page.evaluate(() => window.__sh.programCount);
  check(after === programsAfterSwitch, 'no new shader programs from level 4 through the level 5 ending', `${programsAfterSwitch}->${after}`);
  await close();
}

async function tour(browser) {
  const { page, close } = await open(browser, '?test=1&mission=sealing');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);
  const seen = await page.evaluate(async (X) => {
    const sh = window.__sh;
    const canvas = document.getElementById('viewport');
    const small = new OffscreenCanvas(160, 90);
    const g = small.getContext('2d', { willReadFrequently: true });
    const look = () => {
      g.drawImage(canvas, 0, 0, 160, 90);
      const { data } = g.getImageData(0, 0, 160, 90);
      let [sum, sq, hot] = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        const l = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
        sum += l;
        sq += l * l;
        if (l > 246) hot += 1;
      }
      const n = data.length / 4;
      return { mean: Math.round(sum / n), dev: Math.round(Math.sqrt(sq / n - (sum / n) ** 2)), hot: +(hot / n).toFixed(3) };
    };
    await sh.jump('recovery');
    const steps = sh.mission.state.steps;
    const bad = [];
    for (const id of steps) {
      const r = await sh.jump(`recovery:${id}`);
      sh.simulate({ weapon6: true }, 0.6);
      if (!r.ok || sh.mission.state.stepId !== id) bad.push(id);
      sh.simulate({ fire: true }, 1 / 60);
      sh.simulate({}, 0.4);
      sh.setTimeline(1 - sh.timeline);
      sh.simulate({}, 0.1);
    }
    const views = [];
    for (const [step, x, z, yaw] of [['lab_arrive', 10.4, 0, -1.57], ['cells_fight', 38, 2.4, -1.5], ['decon_valve', 76.4, 0, -1.4], ['core_fight', 107, -3, -1.7]]) {
      for (const era of [1, 0]) {
        await sh.jump(`recovery:${step}`);
        __clear();
        sh.setTimeline(era);
        sh.teleport(X + x, 0, z, yaw, 0.03);
        sh.simulate({}, 0.3);
        const info = sh.getRenderInfo();
        views.push({ at: `${step}/${era ? 2650 : 2411}`, ...look(), calls: info.calls ?? info.drawCalls, tris: info.triangles });
      }
    }
    // The blackout is dark, but not blind.
    await sh.jump('recovery:core_escape');
    __clear();
    sh.setTimeline(1);
    sh.teleport(X + 114.4, 0, 7.4, -1.57, 0.02);
    sh.simulate({}, 0.6);
    const dark = look();
    const order = [];
    for (const m of ['sealing', 'recovery', 'harbour', 'recovery', 'scrubber', 'spine', 'sealing']) {
      await sh.jump(m === 'sealing' ? 'sealing:sweep' : m === 'recovery' ? 'recovery:cells_fight' : m);
      sh.simulate({}, 0.2);
      order.push([sh.mission.id, [...new Set(sh.enemies.filter((e) => e.active && e.state !== 'DEAD').map((e) => String(e.groupId).slice(0, 3)))].join('+'), sh.weapon.unlocked.includes('arc')]);
    }
    return { bad, views, dark, order };
  }, X);
  check(seen.bad.length === 0, 'every step loads by jump and renders in both eras', seen.bad);
  check(seen.views.every((v) => v.mean > 14 && v.mean < 185 && v.dev > 12 && v.hot < 0.06), 'both eras are exposed in every room: no black, no washout', seen.views);
  check(seen.dark.mean > 5 && seen.dark.mean < 60 && seen.dark.dev > 8, 'the blackout is dark but readable', seen.dark);
  check(seen.order.every(([id, g, arc]) => (id === 'recovery' ? g === 'l5-' && arc : !g.includes('l5-') && !arc)), 'switching missions leaves no soldiers and no Kestrel behind', seen.order);
  const after = await page.evaluate(() => window.__sh.programCount);
  const playPrograms = await page.evaluate(() => window.__sh.programCount);
  await page.evaluate(() => { window.__sh.simulate({}, 0.4); window.__sh.shift(); window.__sh.simulate({}, 0.2); });
  const afterPlay = await page.evaluate(() => window.__sh.programCount);
  check(afterPlay === playPrograms, 'no new shader programs across all five levels', `${playPrograms}->${afterPlay} (boot ${programs}, after tour ${after})`);
  await close();
}

async function save(browser) {
  const { page, close } = await open(browser, '?test=1&mission=recovery&quality=low');
  await page.evaluate(() => window.__sh.jump('recovery:decon_interlock'));
  const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.stepId, KEY);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sh?.ready !== true, null, { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const re = await page.evaluate(() => ({ step: window.__sh.mission.state.stepId, x: window.__sh.player.x, carried: window.__sh.weapon.unlocked }));
  check(kept === 'decon_interlock' && re.step === 'decon_interlock' && re.x > X + 74 && re.x < X + 104 && re.carried.includes('arc'), 'a reload goes on from the saved beat with the Kestrel', { kept, re });
  await close();
}

const state = (p) => p.evaluate(() => ({ sel: document.querySelector('#mission-select [aria-checked=true]').dataset.mission, cta: document.getElementById('play-cta').textContent, id: window.__sh.mission.id, hidden: document.getElementById('play-overlay').classList.contains('hidden'), playing: window.__sh.getState().playing }));

async function title(browser) {
  // Mouse and keyboard.
  const a = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width: 1280, height: 720 } });
  await a.page.mouse.click(640, 700);
  await a.page.keyboard.press('5');
  const picked = await state(a.page);
  await a.page.keyboard.press('Enter');
  await a.page.waitForFunction(() => window.__sh.mission.id === 'recovery', null, { timeout: 180000 });
  await a.page.waitForFunction(() => window.__sh.getState().playing, null, { timeout: 60000 }).catch(() => {});
  const run = await state(a.page);
  check(picked.sel === 'recovery' && picked.id == null && run.id === 'recovery' && run.playing && run.hidden, 'title: 5 and Enter start mission 5', { picked, run });
  await a.page.reload();
  await a.page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const re = await state(a.page);
  await a.page.click('[data-mission=sealing]');
  await a.page.click('[data-mission=recovery]');
  const mouse = await state(a.page);
  await a.page.click('[data-mission=recovery]'); // the chosen one again: play
  await a.page.waitForFunction(() => window.__sh.mission.id === 'recovery', null, { timeout: 180000 }).catch(() => {});
  await a.page.waitForFunction(() => window.__sh.getState().playing, null, { timeout: 60000 }).catch(() => {});
  const m2 = await state(a.page);
  check(re.sel === 'recovery' && re.id == null && mouse.sel === 'recovery' && !mouse.playing && m2.id === 'recovery' && m2.playing, 'title: a reload keeps mission 5, the mouse picks and plays it', { re, mouse, m2 });
  await a.close();
}

async function touch(browser) {
  // Phone sizes: every choice and the play button are on screen.
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const b = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width, height }, hasTouch: true, isMobile: true });
    const boxes = await b.page.evaluate(() => ['.brand-kicker', '[data-mission=sealing]', '[data-mission=scrubber]', '[data-mission=spine]', '[data-mission=harbour]', '[data-mission=recovery]', '#play-cta', '#play-controls', '#settings-toggle'].map((s) => {
      const r = document.querySelector(`#play-overlay ${s}`).getBoundingClientRect();
      return [s, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
    }));
    const inside = boxes.every(([, l, t, r, btm]) => l >= 0 && t >= 0 && r <= width && btm <= height);
    const oneRow = new Set(boxes.slice(1, 6).map((q) => q[2])).size === 1;
    await b.page.tap('#play-overlay');
    await b.page.tap('[data-mission=recovery]');
    const sel = await state(b.page);
    await b.page.tap('#play-cta');
    await b.page.waitForFunction(() => window.__sh.mission.id === 'recovery', null, { timeout: 180000 }).catch(() => {});
    const on = await state(b.page);
    check(inside && oneRow && sel.sel === 'recovery' && on.id === 'recovery' && on.playing, `title: touch at ${width}x${height}`, inside && oneRow ? on : boxes);
    if (width === 844) {
      const tap = async (selector) => {
        const r = await b.page.evaluate((s) => {
          const q = document.querySelector(s).getBoundingClientRect();
          return { l: q.left, t: q.top, r: q.right, b: q.bottom };
        }, selector);
        await b.page.touchscreen.tap((r.l + r.r) / 2, (r.t + r.b) / 2);
        return r;
      };
      // SWAP cycles SMG, shotgun, DMR, rail, Kestrel; FIRE sends an arc.
      await b.page.evaluate(() => (window.__sh.jump('recovery:lab_guards'), window.__sh.killAllEnemies()));
      const cycle = [];
      for (const want of ['shotgun', 'carbine', 'rail', 'arc']) {
        await tap('.touch-btn-swap');
        await b.page.waitForFunction((w) => window.__sh.weapon.active === w && window.__sh.weapon.state === 'IDLE', want, { timeout: 30000 }).catch(() => {});
        cycle.push(await b.page.evaluate(() => window.__sh.weapon.active));
      }
      const shots0 = await b.page.evaluate(() => window.__sh.weapon.shotsFired);
      await tap('.touch-btn-fire');
      await b.page.waitForFunction((n) => window.__sh.weapon.shotsFired >= n + 1, shots0, { timeout: 30000 }).catch(() => {});
      const fired = await b.page.evaluate((n) => window.__sh.weapon.shotsFired - n, shots0);
      check(cycle.join() === 'shotgun,carbine,rail,arc' && fired >= 1, 'touch: SWAP reaches all the way to the Kestrel and FIRE shoots it', { cycle, fired });
      await b.page.evaluate((X) => {
        window.__sh.jump('recovery:decon_valve');
        window.__sh.killAllEnemies();
        window.__sh.setTimeline(0);
        window.__sh.teleport(X + 89.6, 0, 7.6, 0, 0);
        window.__sh.simulate({}, 0.2);
      }, X);
      const use = await b.page.evaluate(() => {
        const el = document.querySelector('.touch-btn-use');
        return { shown: getComputedStyle(el).display !== 'none', on: el.classList.contains('available'), prompt: window.__sh.mission.state.usePrompt };
      });
      const r = await tap('.touch-btn-use');
      await b.page.waitForFunction(() => window.__sh.mission.state.stepId === 'decon_interlock', null, { timeout: 30000 }).catch(() => {});
      const step = await b.page.evaluate(() => window.__sh.mission.state.stepId);
      check(use.shown && use.on && /Tap USE/.test(use.prompt) && r.l > 0 && r.r <= width && r.b <= height && step === 'decon_interlock', 'touch: USE shuts the 2411 steam valve', { ...use, step });
    }
    await b.close();
  }
}

async function pad(browser) {
  // Pad: the d-pad chooses without starting, A starts, then d-pad left twice draws the Kestrel and RT fires it.
  const g = await open(browser, '?nocutscenes=1&quality=low');
  const press = async (i) => {
    await g.page.evaluate((n) => {
      window.__pad ??= { index: 0, id: 'pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      navigator.getGamepads = () => [window.__pad];
      window.__pad.buttons[n] = { pressed: true, value: 1 };
    }, i);
    const f = () => g.page.evaluate(() => window.__sh.getState().telemetry.frameCount);
    const f0 = await f();
    await g.page.waitForFunction((n) => window.__sh.getState().telemetry.frameCount > n + 2, f0, { timeout: 60000 });
    await g.page.evaluate((n) => (window.__pad.buttons[n] = { pressed: false, value: 0 }), i);
    await g.page.waitForFunction((n) => window.__sh.getState().telemetry.frameCount > n + 5, f0, { timeout: 60000 });
  };
  for (let i = 0; i < 4; i++) await press(15);
  const d = await state(g.page);
  await press(0);
  await g.page.waitForFunction(() => window.__sh.mission.id === 'recovery', null, { timeout: 180000 });
  const go = await state(g.page);
  check(d.sel === 'recovery' && !d.hidden && !d.playing && go.id === 'recovery' && go.hidden && go.playing, 'title: d-pad chooses mission 5, A plays', { d, go });
  await g.page.evaluate(() => (window.__sh.jump('recovery:lab_guards'), window.__sh.killAllEnemies()));
  for (const want of ['pistol', 'arc']) {
    await press(14);
    await g.page.waitForFunction((w) => window.__sh.weapon.active === w && window.__sh.weapon.state === 'IDLE', want, { timeout: 30000 }).catch(() => {});
  }
  await g.page.waitForFunction(() => window.__sh.weapon.active === 'arc' && window.__sh.weapon.state === 'IDLE', null, { timeout: 30000 }).catch(() => {});
  const drawn = await g.page.evaluate(() => ({ active: window.__sh.weapon.active, n: window.__sh.weapon.shotsFired }));
  await press(7);
  await g.page.waitForFunction((n) => window.__sh.weapon.shotsFired >= n + 1, drawn.n, { timeout: 30000 }).catch(() => {});
  const fired = (await g.page.evaluate(() => window.__sh.weapon.shotsFired)) - drawn.n;
  check(drawn.active === 'arc' && fired >= 1, 'pad: d-pad left draws the Kestrel and RT shoots it', { drawn, fired });
  await g.close();
}

async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const { page, close } = await open(browser, '?test=1&mission=recovery&quality=high&cutscenes=1', { viewport: { width: 1600, height: 900 } });
  await page.evaluate(() => {
    window.__sh.setPaused(true);
    window.__sh.setQuality('High');
  });
  await page.evaluate(HELPERS);
  // The game loop is held while a picture is taken: software rendering at this size would starve the capture.
  await page.evaluate(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const waiting = [];
    let held = false;
    window.requestAnimationFrame = (f) => (held ? waiting.push(f) : raf(f));
    window.__hold = (on) => {
      held = on;
      if (!on) for (const f of waiting.splice(0)) raf(f);
    };
  });
  const shoot = async (name, fn) => {
    const info = await page.evaluate(fn);
    await page.evaluate(() => window.__hold(true));
    await page.waitForTimeout(700); // DOM transitions (bars, card, banners)
    const file = path.join(SHOTS_DIR, name);
    await page.screenshot({ path: file, timeout: 60000 });
    await page.evaluate(() => window.__hold(false));
    // Decode it again and look at the spread of brightness: a blank or broken image fails here.
    const px = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = new OffscreenCanvas(160, 90);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 160, 90);
      const { data } = g.getImageData(0, 0, 160, 90);
      let sum = 0;
      let sq = 0;
      for (let i = 0; i < data.length; i += 4) {
        const l = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
        sum += l;
        sq += l * l;
      }
      const n = data.length / 4;
      return { w: img.width, h: img.height, mean: +(sum / n).toFixed(1), dev: +Math.sqrt(sq / n - (sum / n) ** 2).toFixed(1) };
    }, readFileSync(file).toString('base64'));
    check(px.w === 1600 && px.h === 900 && px.dev > 8 && px.mean > 16 && px.mean < 190, `shot ${name}`, { ...px, info });
  };
  await shoot('l5-lab-now.png', () => { const sh = window.__sh; sh.jump('recovery:cells_fight'); __run(5.5); __clear(); sh.setTimeline(1); sh.simulate({ weapon6: true }, 0.7); sh.teleport(1635.6, 0, 3, -1.45, 0.08); sh.simulate({}, 0.6); return sh.getRenderInfo(); });
  await shoot('l5-library-tether.png', () => { const sh = window.__sh; sh.jump('recovery:cells_fight'); __run(5.5); sh.setTimeline(1); sh.simulate({ weapon6: true }, 0.7);
    const h = sh.enemies.find((e) => e.tether && e.active && e.timeline === 1); const p = h.pos ?? h.position ?? h;
    sh.teleport(p.x - 9, 0, 2, -Math.PI / 2, 0); __run(3); sh.shift({ renderNow: false }); sh.teleport(1636.8, 0, 0.8, -Math.PI / 2, 0.03);
    const live = () => sh.enemies.find((e) => e.tether?.phase === 'telegraph');
    for (let t = 0; t < 12 && !live(); t += 1 / 30) { sh.healPlayer(); sh.teleport(1636.8, 0, 0.8, -Math.PI / 2, 0.03); sh.simulate({}, 1 / 30, 1 / 60, { renderNow: false }); }
    const a = live()?.tether.arrival; if (a) { const x = a.x - 8.5; const z = a.z + 3.4; sh.teleport(x, 0, z, Math.atan2(-(a.x - x), -(a.z - z)) - 0.2, 0.05); }
    sh.simulate({}, 0.45); return { arrival: a }; });
  await shoot('l5-core-kestrel.png', () => { const sh = window.__sh; sh.jump('recovery:core_fight'); sh.simulate({ weapon6: true }, 0.7); sh.setTimeline(1); sh.teleport(1707.5, 0, -7.2, -1.62, 0.02); __run(5.5);
    const near = sh.enemies.filter((e) => e.active && e.state !== 'DEAD' && e.timeline === 1).map((e) => ({ id: e.id, p: e.pos ?? e.position ?? e })).filter((e) => e.p.y < 1).sort((a, b) => a.p.x - b.p.x)[0];
    const x = 1710.5; const z = -7.4; const p = near.p; sh.healPlayer(); sh.teleport(x, 0, z, Math.atan2(-(p.x - x), -(p.z - z)), -0.02); sh.simulate({}, 0.1);
    sh.simulate({ fire: true }, 1 / 60); sh.simulate({}, 1 / 60); return { at: near, step: sh.mission.state.stepId, w: sh.weapon.active, hits: sh.weapon.hits }; });
  await shoot('l5-ending-marsh.png', () => { const sh = window.__sh; sh.jump('l5-outro'); for (let i = 0; i < 145; i++) sh.cinematics.advance(0.1, { renderNow: i > 142 }); return sh.cinematics.current; });
  await close();
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
try {
  const parts = { play: playThrough, ending, tour, save, title, touch, pad, shots };
  const asked = process.argv.slice(2).filter((a) => a in parts);
  for (const name of asked.length ? asked : Object.keys(parts)) await parts[name](browser);
} catch (error) {
  failures.push(error.message);
  console.error(String(error.stack).split('\n').slice(0, 12).join('\n'));
} finally {
  await browser.close();
  server?.kill();
}
check(errors.length === 0, 'no console or page errors', errors.slice(0, 6).join(' | '));
if (failures.length) {
  console.error(`\n${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nLevel 5 verified.');
