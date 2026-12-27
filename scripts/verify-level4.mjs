// Level 4, OLD HARBOUR: the four beats played through their real triggers (shifts, the jump and the drain
// included), the rail rifle, the level 3 card into level 4, saves and falls, the title choice on mouse, keys,
// touch and pad, no new shader programs, no console errors, and the review images. One browser, one part at a time:
// `node scripts/verify-level4.mjs play|ending|tour|save|title|touch|pad|shots` (default: all in turn).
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

const X = 1200;
const KEY = 'sh-harbour-checkpoint';

async function playThrough(browser) {
  const { page, close } = await open(browser, '?test=1&mission=harbour');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);
  const near = (p, y) => p.short < 0.5 && Math.abs(p.y - y) < 0.1;

  const boot = await page.evaluate(() => ({ id: window.__sh.mission.id, s: window.__sh.mission.state, tl: window.__sh.timeline, x: window.__sh.player.x, date: document.body.innerText.includes('19 OCT 2411'), carried: window.__sh.weapon.unlocked }));
  check(boot.id === 'harbour' && boot.s.stepId === 'quay_arrive' && boot.s.missionId === 'old-harbour' && boot.tl === 1 && Math.abs(boot.x - X - 2.4) < 1 && boot.carried.join() === 'pistol,smg,shotgun,carbine', '?mission=harbour starts level 4 in 2650', { id: boot.id, step: boot.s.stepId, x: boot.x, carried: boot.carried });

  // The rail rifle: picked up, fired at a soldier, swapped away and back, reloaded.
  const gun = await page.evaluate((X) => {
    const sh = window.__sh;
    const at = __walk(X + 7.4, -0.8);
    __run(0.75);
    const got = { ...sh.weapon, step: sh.mission.state.stepId };
    // The soldier furthest from the breach, so there is quay to stand on in front of them.
    const posOf = (e) => e.pos ?? e.position ?? e;
    const patrol = sh.enemies.filter((e) => e.groupId === 'l4-patrol-now' && e.state !== 'DEAD');
    const foe = patrol.sort((m, n) => posOf(n).x - posOf(m).x)[0];
    const before = foe.health;
    const p = posOf(foe);
    sh.teleport(Math.max(X + 19.8, p.x - 6), 0, p.z, -Math.PI / 2, -0.04);
    const s0 = sh.weapon.shotsFired;
    sh.simulate({ fire: true, ads: true }, 1 / 60);
    const charging = sh.weapon.charging;
    sh.simulate({ ads: true }, 0.6);
    const shot = sh.weapon;
    const hurt = sh.enemies.find((e) => e.id === foe.id);
    const hud = document.getElementById('hud').innerText;
    const swap = [];
    for (const cmd of [{ weapon1: true }, { weapon2: true }, { weapon3: true }, { weapon4: true }, { weapon5: true }, { weaponNext: true }, { weaponPrev: true }]) {
      sh.simulate(cmd, 0.7);
      swap.push(sh.weapon.active);
    }
    sh.simulate({ reload: true }, 4.5);
    return { at, got, before, after: hurt?.health, state: hurt?.state, charging, fired: shot.shotsFired - s0, hits: shot.hits, hud, swap, ammo: sh.weapon.ammo, reserve: sh.weapon.reserve };
  }, X);
  check(gun.got.active === 'rail' && gun.got.name === 'Halden R-6' && gun.got.unlocked.join() === 'pistol,smg,shotgun,carbine,rail' && gun.got.step === 'quay_patrol', 'rail rifle: walking up to the case equips it', { active: gun.got.active, step: gun.got.step });
  check(gun.charging && gun.fired === 3 && gun.hits > 0 && (gun.after < gun.before || gun.state === 'DEAD'), 'rail rifle: a press charges and sends three rails into a soldier', { fired: gun.fired, hits: gun.hits, before: gun.before, after: gun.after, state: gun.state });
  check(gun.swap.join() === 'pistol,smg,shotgun,carbine,rail,pistol,rail', 'rail rifle: 1 to 5 and next / previous swap to and from it', gun.swap);
  check(gun.ammo === 18 && gun.reserve === 51 && /RAIL|R-6/i.test(gun.hud), 'rail rifle: reloads from its own reserve and shows on the HUD', { ammo: gun.ammo, reserve: gun.reserve });

  // Beat 1: promenade past the breach (2411), concrete past the slip (2650).
  const b1 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const shifts = [];
    const go = (x, z) => legs.push(__walk(X + x, z));
    const shift = () => (shifts.push(sh.shift({ renderNow: false }).ok), __run(0.5), sh.timeline);
    __clear();
    const a = sh.mission.state;
    sh.teleport(X + 10, 0, -4, -Math.PI / 2, 0);
    const edge = __walk(X + 16, -4, 3);
    const eras = [shift()];
    go(21.2, -4);
    const foes = sh.mission.state.remaining;
    eras.push(shift());
    go(25, -2); go(32.4, -2);
    const held = sh.mission.state;
    __clear();
    const c = sh.mission.state;
    return { a: a.stepId, edge, legs, shifts, eras, foes, held: held.stepId, step: c.stepId, doors: c.doors, falls: c.falls, said: c.spokenLines };
  }, X);
  check(b1.a === 'quay_cross' && b1.edge.x < X + 14 && Math.abs(b1.edge.y) < 0.1, 'beat 1: the rail holds Holt at the breach', b1.edge);
  check(b1.shifts.every(Boolean) && b1.eras.join() === '0,1' && b1.legs.every((p) => near(p, 0)) && b1.falls === 0, 'beat 1: promenade, then concrete, carry Holt over', { eras: b1.eras, legs: b1.legs });
  check(b1.foes > 0 && b1.held === 'quay_cross' && b1.step === 'docks_climb' && b1.doors.docks, 'beat 1: the dock gate opens once the quay is clear', { foes: b1.foes, held: b1.held, step: b1.step });

  // Beat 2: crane stair (2411), gantry and its gap (2650), caisson, jetty (2411).
  const b2 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const shifts = [];
    const go = (x, z, y) => legs.push({ ...__walk(X + x, z), want: y });
    const shift = () => (shifts.push(sh.shift({ renderNow: false }).ok), __run(0.5));
    go(35, 0, 0); go(38.2, 0, 0);
    const foes = sh.mission.state.remaining;
    __clear();
    shift();
    go(37.6, 9.3, 0); go(46.6, 9.3, 4); go(52.4, 9.3, 4);
    const up = sh.mission.state;
    const cp = JSON.parse(localStorage.getItem('sh-harbour-checkpoint'));
    shift();
    const s = Math.sin(sh.player.yaw);
    const c = Math.cos(sh.player.yaw);
    let jumped = false;
    for (let i = 0; i < 150 && sh.player.x < X + 58.4; i++) {
      const jump = !jumped && sh.player.x > X + 55.0;
      if (jump) jumped = true;
      sh.simulate({ moveX: c, moveZ: -s, jump, jumpPressed: jump }, 1 / 60, 1 / 60, { renderNow: false });
    }
    __run(0.5);
    const landed = { x: +(sh.player.x - X).toFixed(2), y: +sh.player.y.toFixed(2), jumped };
    go(60.7, 9.3, 4); go(60.7, -0.4, 0); go(60.5, -2, 0);
    shift();
    go(66.4, -2, 0);
    __run(0.2);
    const e = sh.mission.state;
    const east = e.remaining;
    __clear();
    const f = sh.mission.state;
    return { foes, legs, shifts, up: up.stepId, cp: cp?.stepId, landed, step: e.stepId, east, after: f.stepId, doors: f.doors, falls: f.falls, said: f.spokenLines };
  }, X);
  check(b2.foes === 3 && b2.legs.every((p) => near(p, p.want)) && b2.shifts.length === 3 && b2.shifts.every(Boolean) && b2.falls === 0, 'beat 2: crane walkway, gantry, caisson and jetty cross the drowned dock', { shifts: b2.shifts, legs: b2.legs });
  check(b2.up === 'docks_cross' && b2.cp === 'docks_cross' && b2.landed.jumped && Math.abs(b2.landed.y - 4) < 0.1 && b2.landed.x > 57.4, 'beat 2: the walkway saves, and a jump clears the gap', { cp: b2.cp, landed: b2.landed });
  check(b2.step === 'docks_clear' && b2.east === 4 && b2.after === 'lock_fight' && b2.doors.lock && b2.said.includes('l4_wren_docks'), 'beat 2: the east apron falls and the lock gate opens', { east: b2.east, after: b2.after });

  // Beat 3: two waves at the lock, then the controls on the south gantry.
  const b3 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const go = (x, z, y) => legs.push({ ...__walk(X + x, z), want: y });
    go(72, 0, 0); go(77, 0, 0);
    __run(0.2);
    const s0 = sh.mission.state;
    const eraCount = (t) => sh.enemies.filter((e) => e.timeline === t && e.active !== false && e.state !== 'DEAD').length;
    const wave1 = [eraCount(0), eraCount(1)];
    __run(9);
    __clear();
    __run(1);
    const s1 = sh.mission.state;
    const heavies = sh.enemies.filter((e) => e.armored && e.active !== false && e.state !== 'DEAD').map((e) => e.timeline).sort();
    __clear();
    __run(0.25);
    const s2 = sh.mission.state;
    sh.setTimeline(1);
    go(76, 0, 0); go(76, 12.4, 0); go(84.6, 12.4, 3.4); go(94.8, 11.8, 3.4);
    __run(0.2);
    const prompt = sh.mission.state.usePrompt;
    __use();
    const s3 = sh.mission.state;
    // The short way down: there is no gantry in 2411.
    go(93.6, 12, 3.4);
    const drop = sh.shift({ renderNow: false }).ok;
    __run(1.2);
    go(98, 0, 0); go(102.4, 0, 0);
    __run(0.2);
    const s4 = sh.mission.state;
    return { legs, step: s0.stepId, shut: !s0.doors.lock, wave1, wave2: s1.reinforced, heavies, music: s1.music, after: s2.stepId, prompt, used: s3.stepId, gate: s3.doors.sluice, drop, end: s4.stepId, falls: s4.falls, said: s4.spokenLines };
  }, X);
  check(b3.step === 'lock_fight' && b3.shut && b3.wave1.join() === '2,3' && b3.wave2 && b3.heavies.join() === '0,1' && b3.music === 'climax' && b3.after === 'lock_controls', 'beat 3: the lock shuts on two waves with a heavy in each era', { wave1: b3.wave1, heavies: b3.heavies, after: b3.after });
  check(/Press E/.test(b3.prompt) && b3.used === 'sluice_enter' && b3.gate && b3.drop && b3.end === 'sluice_gate' && b3.falls === 0 && b3.legs.every((p) => near(p, p.want)), 'beat 3: USE on the gantry releases the sluice gate', { prompt: b3.prompt, used: b3.used, end: b3.end, legs: b3.legs });

  // Beat 4: The Sluice.
  const b4 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const go = (x, z, y) => legs.push({ ...__walk(X + x, z), want: y });
    const guards = sh.mission.state.remaining;
    __clear();
    // On the dry floor in 2411 there are four metres of 2650 water overhead.
    sh.teleport(X + 110, -4.2, 0, -Math.PI / 2, 0);
    __run(0.2);
    const deny = sh.shift({ renderNow: false });
    __run(0.6);
    const denied = { ok: deny.ok, reason: deny.reason, era: sh.timeline, falls: sh.mission.state.falls };
    sh.teleport(X + 102, 0, 0, -Math.PI / 2, 0);
    go(102, 8.9, 0); go(105.6, 8.9, 0); go(112, 8.2, 0); go(115.5, 8.2, 0); go(115.5, 1.2, 0);
    const cross = sh.shift({ renderNow: false }).ok;
    __run(0.4);
    const wrong = sh.mission.state.usePrompt;
    __use();
    const still = sh.mission.state.stepId;
    const back = sh.shift({ renderNow: false }).ok;
    __run(0.4);
    const prompt = sh.mission.state.usePrompt;
    __use();
    const s0 = sh.mission.state;
    __run(1);
    const held = sh.mission.state.drain;
    const shift = sh.shift({ renderNow: false }).ok;
    __run(2);
    const s1 = sh.mission.state;
    __run(4);
    const s2 = sh.mission.state;
    const heavies = sh.enemies.filter((e) => e.armored && e.active !== false && e.state !== 'DEAD').length;
    __run(7);
    const pump = sh.enemies.filter((e) => /^l4-br[12]$/.test(e.id)).map((e) => +(e.pos?.z ?? e.position?.z ?? e.z).toFixed(1));
    __clear();
    const s3 = sh.mission.state;
    go(115.5, 8.2, 0); go(105.4, 8.2, 0); go(105.4, 5.6, 0); go(113, 5.6, -4.2); go(114, -0.6, -4.2); go(125, -0.6, -4.2);
    const pad = sh.mission.state.usePrompt;
    go(130.4, 0, -4.2);
    const s4 = sh.mission.state;
    __run(3);
    const card = document.querySelector('#end-card');
    const text = (k) => card?.querySelector(`[data-k=${k}]`)?.textContent;
    return { guards, denied, legs, cross, wrong, still, back, prompt, step: s0.stepId, held, shift, mid: s1.drain, drained: s2.drained, out: s2.breachOut, squad: s2.remaining, doors: s2.doors, heavies, pump, cleared: s3.stepId, open: s3.doors.bulkhead, pad, ending: s4.ending, falls: s4.falls, said: s4.spokenLines, shown: card?.classList.contains('show'), title: text('title'), all: card?.textContent.replace(/\s+/g, ' '), buttons: [...(card?.querySelectorAll('button') ?? [])].map((b) => b.textContent), stats: sh.mission.state.runStats, cp: localStorage.getItem('sh-harbour-checkpoint') };
  }, X);
  check(b4.guards === 3 && !b4.denied.ok && b4.denied.era === 0 && b4.denied.falls === 0, 'beat 4: the flooded dock refuses a shift from the dry one', b4.denied);
  check(b4.cross && /2411/.test(b4.wrong) && b4.still === 'sluice_gate' && b4.back && /Press E/.test(b4.prompt) && b4.step === 'breach', 'The Sluice: the wheel is seized in 2650 and turns in 2411', { wrong: b4.wrong, prompt: b4.prompt, step: b4.step });
  check(b4.held === 0 && b4.shift && b4.mid > 0.1 && b4.mid < 0.9 && b4.drained, 'The Sluice: 2650 drains once Holt shifts back', { held: b4.held, mid: b4.mid, drained: b4.drained });
  check(b4.out && b4.squad === 7 && b4.heavies === 3 && b4.doors.pump && b4.doors.sluice && b4.pump.length === 2 && b4.pump.every((z) => z > -14) && b4.cleared === 'harbour_bulkhead' && b4.open, 'beat 4: the breach squad comes out of the pump house and the gate', { squad: b4.squad, heavies: b4.heavies, pump: b4.pump, cleared: b4.cleared });
  check(b4.legs.every((p) => near(p, p.want)) && b4.falls === 0, 'beat 4: down the dock stair and out over the drained floor', b4.legs);
  check(b4.ending && b4.shown && b4.title === 'OLD HARBOUR' && /Mission 4/.test(b4.all) && /NEXT SHIFT/.test(b4.all) && b4.buttons.length === 3 && b4.buttons[0] === 'Next shift: Recovery' && b4.cp === null, 'beat 4: the Harbour Bulkhead ends the level on its own card', { buttons: b4.buttons, stats: b4.stats, all: b4.all });
  check(['l4_wren_intro', 'l4_wren_rail', 'l4_wren_docks', 'l4_voss_harbour', 'l4_wren_lock', 'l4_wren_sluice', 'l4_wren_drain', 'l4_garrick_breach', 'l4_wren_extract'].every((v) => b4.said.includes(v)), 'all nine radio lines were spoken, recorded or not', b4.said);

  const after = await page.evaluate(() => window.__sh.programCount);
  check(after === programs, 'level 4 compiles no new shader programs', `${programs}->${after}`);
  await close();
}

async function ending(browser) {
  const { page, close } = await open(browser, '?test=1&mission=spine');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);

  // Level 3's last step, its card, and the button into level 4.
  const l3 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('spine:crown_lift');
    for (const [x, z] of [[928.6, 0], [933.4, 0]]) __walk(x, z);
    __run(3);
    const card = document.querySelector('#end-card');
    return { shown: card.classList.contains('show'), primary: card.querySelector('.ec-primary')?.textContent, text: card.textContent.replace(/\s+/g, ' ') };
  });
  check(l3.shown && l3.primary === 'Next shift: Old Harbour' && /NEXT SHIFT/.test(l3.text), 'level 3 end card offers Old Harbour', l3);
  await page.waitForTimeout(900);
  await page.click('#end-card .ec-primary');
  await page.waitForFunction(() => window.__sh.mission.id === 'harbour', null, { timeout: 180000 });
  const programsAfterSwitch = await page.evaluate(() => window.__sh.programCount);
  const next = await page.evaluate(() => {
    const sh = window.__sh;
    sh.simulate({}, 0.3);
    return { id: sh.mission.id, step: sh.mission.state.stepId, card: document.querySelector('#end-card').classList.contains('show'), kills: sh.mission.state.runStats.kills, groups: [...new Set(sh.enemies.filter((e) => e.active).map((e) => e.groupId))] };
  });
  check(next.id === 'harbour' && next.step === 'quay_arrive' && !next.card && next.kills === 0, 'Next shift starts level 4 in place', next);
  check(next.groups.length > 0 && next.groups.every((g) => g.startsWith('l4-')), 'no earlier soldiers follow into level 4', next.groups);

  // A fall costs health and puts Holt back on the quay; a deadly one goes to the checkpoint, rifle and all.
  const fall = await page.evaluate(async (X) => {
    const sh = window.__sh;
    await sh.jump('harbour:docks_cross');
    __clear();
    sh.teleport(X + 60.5, 0, -2, -Math.PI / 2, 0);
    __run(0.5);
    for (let i = 0; i < 240 && sh.mission.state.falls === 0; i++) sh.simulate({ moveZ: 1 }, 1 / 60, 1 / 60, { renderNow: false });
    const s = sh.mission.state;
    const hurt = { falls: s.falls, health: sh.player.health, x: +(sh.player.x - X).toFixed(2), y: sh.player.y, dead: sh.player.dead };
    await sh.jump('harbour:lock_fight');
    for (let n = 0; n < 6 && sh.mission.state.runStats.deaths === 0; n++) {
      sh.teleport(X + 87.5, -1.5, 0, 0, 0);
      for (let i = 0; i < 16; i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    }
    const d = sh.mission.state;
    return { hurt, step: d.stepId, deaths: d.runStats.deaths, dead: sh.player.dead, y: sh.player.y, carried: sh.weapon.unlocked };
  }, X);
  check(fall.hurt.falls === 1 && !fall.hurt.dead && fall.hurt.health < 100 && Math.abs(fall.hurt.y) < 0.1 && fall.hurt.x < 62.4, 'a fall in the harbour hurts and returns Holt to his footing', fall.hurt);
  check(fall.step === 'lock_fight' && fall.deaths >= 1 && !fall.dead && Math.abs(fall.y) < 0.2 && fall.carried.includes('rail'), 'dying in the water respawns at the lock with the rail rifle', fall);
  const after = await page.evaluate(() => window.__sh.programCount);
  check(after === programsAfterSwitch, 'no new shader programs from level 3 into level 4', `${programsAfterSwitch}->${after}`);
  await close();
}

async function tour(browser) {
  const { page, close } = await open(browser, '?test=1&mission=sealing');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);

  // Every step loads through the debug hook and is drawn in both eras with the rail rifle firing. The picture is
  // measured where it matters: not black, not washed out.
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
    await sh.jump('harbour');
    const steps = sh.mission.state.steps;
    const bad = [];
    for (const id of steps) {
      const r = await sh.jump(`harbour:${id}`);
      sh.simulate({ weapon5: true }, 0.6);
      if (!r.ok || sh.mission.state.stepId !== id) bad.push(id);
      sh.simulate({ fire: true }, 1 / 60);
      sh.simulate({}, 0.4);
      sh.setTimeline(1 - sh.timeline);
      sh.simulate({}, 0.1);
    }
    const views = [];
    for (const [step, x, y, z, yaw] of [['quay_patrol', 9, 0, 3, -1.5], ['docks_climb', 40, 0, 0, -1.7], ['lock_controls', 78, 0, 6, -1.4], ['sluice_gate', 103, 0, -3, -1.75]]) {
      for (const era of [1, 0]) {
        await sh.jump(`harbour:${step}`);
        __clear();
        sh.setTimeline(era);
        sh.teleport(X + x, y, z, yaw, 0.03);
        sh.simulate({}, 0.3);
        const info = sh.getRenderInfo();
        views.push({ at: `${step}/${era ? 2650 : 2411}`, ...look(), calls: info.calls ?? info.drawCalls, tris: info.triangles });
      }
    }
    const order = [];
    for (const m of ['sealing', 'harbour', 'spine', 'harbour', 'scrubber', 'sealing']) {
      await sh.jump(m === 'sealing' ? 'sealing:sweep' : m);
      sh.simulate({}, 0.2);
      order.push([sh.mission.id, [...new Set(sh.enemies.filter((e) => e.active && e.state !== 'DEAD').map((e) => String(e.groupId).slice(0, 3)))].join('+'), sh.weapon.unlocked.join()]);
    }
    return { bad, views, order };
  }, X);
  check(seen.bad.length === 0, 'every step loads by jump and renders in both eras', seen.bad);
  check(seen.views.every((v) => v.mean > 14 && v.mean < 185 && v.dev > 12 && v.hot < 0.06), 'both eras are exposed in every section: no black, no washout', seen.views);
  check(seen.order.map((o) => o[0]).join() === 'sealing,harbour,spine,harbour,scrubber,sealing' && seen.order.every(([id, g, n]) => (id === 'harbour' ? g === 'l4-' : !g.includes('l4-')) && n === { sealing: 'pistol,smg', scrubber: 'pistol,smg', spine: 'pistol,smg,shotgun', harbour: 'pistol,smg,shotgun,carbine' }[id]), 'switching missions leaves no soldiers and no rail rifle behind', seen.order);
  const after = await page.evaluate(() => window.__sh.programCount);
  const playPrograms = await page.evaluate(() => window.__sh.programCount);
  await page.evaluate(() => { window.__sh.simulate({}, 0.4); window.__sh.shift(); window.__sh.simulate({}, 0.2); });
  const afterPlay = await page.evaluate(() => window.__sh.programCount);
  check(afterPlay === playPrograms, 'no new shader programs across all four levels', `${playPrograms}->${afterPlay} (boot ${programs}, after tour ${after})`);
  await close();
}

async function save(browser) {
  const { page, close } = await open(browser, '?test=1&mission=harbour&quality=low');
  await page.evaluate(() => window.__sh.jump('harbour:lock_controls'));
  const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.stepId, KEY);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sh?.ready !== true, null, { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const re = await page.evaluate(() => ({ step: window.__sh.mission.state.stepId, x: window.__sh.player.x, carried: window.__sh.weapon.unlocked }));
  check(kept === 'lock_controls' && re.step === 'lock_controls' && Math.abs(re.x - X - 80.4) < 1 && re.carried.includes('rail'), 'a reload goes on from the saved beat with the rail rifle', { kept, re });
  await close();
}

const state = (p) => p.evaluate(() => ({ sel: document.querySelector('#mission-select [aria-checked=true]').dataset.mission, cta: document.getElementById('play-cta').textContent, id: window.__sh.mission.id, hidden: document.getElementById('play-overlay').classList.contains('hidden'), playing: window.__sh.getState().playing }));

async function title(browser) {
  // Mouse and keyboard.
  const a = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width: 1280, height: 720 } });
  await a.page.mouse.click(640, 700);
  await a.page.keyboard.press('4');
  const picked = await state(a.page);
  await a.page.keyboard.press('Enter');
  await a.page.waitForFunction(() => window.__sh.mission.id === 'harbour', null, { timeout: 180000 });
  await a.page.waitForFunction(() => window.__sh.getState().playing, null, { timeout: 60000 }).catch(() => {});
  const run = await state(a.page);
  check(picked.sel === 'harbour' && picked.id == null && run.id === 'harbour' && run.playing && run.hidden, 'title: 4 and Enter start mission 4', { picked, run });
  await a.page.reload();
  await a.page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const re = await state(a.page);
  await a.page.click('[data-mission=sealing]');
  await a.page.click('[data-mission=harbour]');
  const mouse = await state(a.page);
  await a.page.click('[data-mission=harbour]'); // the chosen one again: play
  await a.page.waitForFunction(() => window.__sh.mission.id === 'harbour', null, { timeout: 180000 }).catch(() => {});
  await a.page.waitForFunction(() => window.__sh.getState().playing, null, { timeout: 60000 }).catch(() => {});
  const m2 = await state(a.page);
  check(re.sel === 'harbour' && re.id == null && mouse.sel === 'harbour' && !mouse.playing && m2.id === 'harbour' && m2.playing, 'title: a reload keeps mission 4, the mouse picks and plays it', { re, mouse, m2 });
  await a.close();
}

async function touch(browser) {
  // Phone sizes: every choice and the play button are on screen.
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const b = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width, height }, hasTouch: true, isMobile: true });
    const boxes = await b.page.evaluate(() => ['.brand-kicker', '[data-mission=sealing]', '[data-mission=scrubber]', '[data-mission=spine]', '[data-mission=harbour]', '#play-cta', '#play-controls', '#settings-toggle'].map((s) => {
      const r = document.querySelector(`#play-overlay ${s}`).getBoundingClientRect();
      return [s, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
    }));
    const inside = boxes.every(([, l, t, r, btm]) => l >= 0 && t >= 0 && r <= width && btm <= height);
    const oneRow = new Set(boxes.slice(1, 5).map((q) => q[2])).size === 1;
    await b.page.tap('#play-overlay');
    await b.page.tap('[data-mission=harbour]');
    const sel = await state(b.page);
    await b.page.tap('#play-cta');
    await b.page.waitForFunction(() => window.__sh.mission.id === 'harbour', null, { timeout: 180000 }).catch(() => {});
    const on = await state(b.page);
    check(inside && oneRow && sel.sel === 'harbour' && on.id === 'harbour' && on.playing, `title: touch at ${width}x${height}`, inside && oneRow ? on : boxes);
    if (width === 844) {
      const tap = async (selector) => {
        const r = await b.page.evaluate((s) => {
          const q = document.querySelector(s).getBoundingClientRect();
          return { l: q.left, t: q.top, r: q.right, b: q.bottom };
        }, selector);
        await b.page.touchscreen.tap((r.l + r.r) / 2, (r.t + r.b) / 2);
        return r;
      };
      // SWAP cycles SMG, shotgun, DMR, rail; FIRE sends a burst.
      await b.page.evaluate(() => (window.__sh.jump('harbour:quay_patrol'), window.__sh.killAllEnemies()));
      const cycle = [];
      for (const want of ['shotgun', 'carbine', 'rail']) {
        await tap('.touch-btn-swap');
        await b.page.waitForFunction((w) => window.__sh.weapon.active === w && window.__sh.weapon.state === 'IDLE', want, { timeout: 30000 }).catch(() => {});
        cycle.push(await b.page.evaluate(() => window.__sh.weapon.active));
      }
      const shots0 = await b.page.evaluate(() => window.__sh.weapon.shotsFired);
      await tap('.touch-btn-fire');
      await b.page.waitForFunction((n) => window.__sh.weapon.shotsFired >= n + 3, shots0, { timeout: 30000 }).catch(() => {});
      const fired = await b.page.evaluate((n) => window.__sh.weapon.shotsFired - n, shots0);
      check(cycle.join() === 'shotgun,carbine,rail' && fired === 3, 'touch: SWAP reaches the rail rifle and FIRE sends a burst', { cycle, fired });
      await b.page.evaluate((X) => {
        window.__sh.jump('harbour:sluice_gate');
        window.__sh.killAllEnemies();
        window.__sh.setTimeline(0);
        window.__sh.teleport(X + 115.5, 0, 1.2, 0, 0);
        window.__sh.simulate({}, 0.2);
      }, X);
      const use = await b.page.evaluate(() => {
        const el = document.querySelector('.touch-btn-use');
        return { shown: getComputedStyle(el).display !== 'none', on: el.classList.contains('available'), prompt: window.__sh.mission.state.usePrompt };
      });
      const r = await tap('.touch-btn-use');
      await b.page.waitForFunction(() => window.__sh.mission.state.stepId === 'breach', null, { timeout: 30000 }).catch(() => {});
      const step = await b.page.evaluate(() => window.__sh.mission.state.stepId);
      check(use.shown && use.on && /Tap USE/.test(use.prompt) && r.l > 0 && r.r <= width && r.b <= height && step === 'breach', 'touch: USE turns the sluice wheel', { ...use, step });
    }
    await b.close();
  }
}

async function pad(browser) {
  // Pad: the d-pad chooses without starting, A starts, then d-pad left twice draws the rail rifle and RT fires it.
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
  await press(15);
  await press(15);
  await press(15);
  const d = await state(g.page);
  await press(0);
  await g.page.waitForFunction(() => window.__sh.mission.id === 'harbour', null, { timeout: 180000 });
  const go = await state(g.page);
  check(d.sel === 'harbour' && !d.hidden && !d.playing && go.id === 'harbour' && go.hidden && go.playing, 'title: d-pad chooses mission 4, A plays', { d, go });
  await g.page.evaluate(() => (window.__sh.jump('harbour:quay_patrol'), window.__sh.killAllEnemies()));
  for (const want of ['pistol', 'rail']) {
    await press(14);
    await g.page.waitForFunction((w) => window.__sh.weapon.active === w && window.__sh.weapon.state === 'IDLE', want, { timeout: 30000 }).catch(() => {});
  }
  await g.page.waitForFunction(() => window.__sh.weapon.active === 'rail' && window.__sh.weapon.state === 'IDLE', null, { timeout: 30000 }).catch(() => {});
  const drawn = await g.page.evaluate(() => ({ active: window.__sh.weapon.active, n: window.__sh.weapon.shotsFired }));
  await press(7);
  await g.page.waitForFunction((n) => window.__sh.weapon.shotsFired >= n + 3, drawn.n, { timeout: 30000 }).catch(() => {});
  const fired = (await g.page.evaluate(() => window.__sh.weapon.shotsFired)) - drawn.n;
  check(drawn.active === 'rail' && fired === 3, 'pad: d-pad left draws the rail rifle and RT sends a burst', { drawn, fired });
  await g.close();
}

async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const { page, close } = await open(browser, '?test=1&mission=harbour&quality=high', { viewport: { width: 1600, height: 900 } });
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
  const E = -Math.PI / 2;
  await shoot('l4-drydock-now.png', `(() => { const sh = window.__sh; sh.jump('harbour:docks_climb'); __run(5.5); __clear(); sh.setTimeline(1); sh.simulate({ weapon5: true }, 0.7); sh.teleport(${X} + 41.6, 0, 1.4, ${E} - 0.16, 0.05); sh.simulate({}, 0.6); return sh.getRenderInfo(); })()`);
  await shoot('l4-waterfront-then.png', `(() => { const sh = window.__sh; sh.jump('harbour:quay_cross'); __run(5.5); __clear(); sh.setTimeline(0); sh.teleport(${X} + 3.4, 0, 3.2, ${E} + 0.22, 0.05); sh.simulate({}, 0.6); return sh.getRenderInfo(); })()`);
  await shoot('l4-sluice-rail-rifle.png', `(() => { const sh = window.__sh; sh.jump('harbour:sluice_gate'); __run(5.5); __clear(); sh.setTimeline(0); sh.simulate({ weapon5: true }, 0.7); sh.teleport(${X} + 115.2, 0, 5.6, 0.12, -0.16); sh.simulate({}, 0.6); return sh.getRenderInfo(); })()`);
  await shoot('l4-bulkhead-combat.png', `(() => { const sh = window.__sh; sh.jump('harbour:breach'); sh.simulate({ weapon5: true }, 0.7); __run(4); sh.setTimeline(1); sh.teleport(${X} + 109.2, -4.2, -0.4, ${E}, 0.04); __run(0.5); sh.teleport(${X} + 109.2, -4.2, -0.4, ${E}, 0.04); sh.simulate({ fire: true }, 1 / 60); sh.simulate({}, 0.2); return { step: sh.mission.state.stepId, drained: sh.mission.state.drained, ...sh.getRenderInfo() }; })()`);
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
console.log('\nLevel 4 verified.');
