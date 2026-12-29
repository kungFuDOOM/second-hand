// Level 6, TRANSIT SPINE: the title without a byte of it, its lazy load, every beat driven and walked with real commands
// (the drive by vehicle/autodriver.js, which only presses what a player could), shifts at speed, denials, wrecks,
// checkpoints, the Breach-40 in slot 7, keyboard, wheel, phone (956x440) and pad, the ending, the cards, saved
// progress, the way out of the level, no new shader programs, no errors, and four review images (l6-*.png, 1600x900).
//
// `node scripts/verify-level6.mjs` runs everything, `--only play,ending` some of it: every section stands alone, in its own
// page (SECTIONS at the end of the file; a wrong name lists them), three at a time in one browser (`--jobs 1`: one by one).
// Requires `npm run build` first (serves dist, or
// DIST=<dir>). One build and one `vite preview` serve them all: BASE_URL=http://127.0.0.1:<port>/second-hand/.
// Only the section `steps` goes from beat to beat by jumping; the others may jump to where they begin, and say so.
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { TRANSIT_LINES } from '../src/mission/transitLines.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = process.env.SHOTS_DIR || '/workspace/second-hand-shots';
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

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
    const args = ['preview', ...(process.env.DIST ? ['--outDir', process.env.DIST] : []), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'];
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
let checks = 0;
const running = new AsyncLocalStorage(); // the section a check belongs to, while several run
function check(ok, label, detail = '') {
  checks += 1;
  const mine = running.getStore();
  if (mine) mine.checks += 1;
  if (!ok) failures.push(label);
  console.log(`${((performance.now() - began) / 1000).toFixed(0).padStart(4)}s`, ok ? 'PASS' : 'FAIL', label, detail === '' ? '' : `(${typeof detail === 'string' ? detail : JSON.stringify(detail)})`);
}

/** What only level 6 may load. Vite names a chunk after its module. */
const L6_CHUNK = /\/(transitLevel|transitFx|transitAudio|jackalModel|interceptorModel|pursuit|driveHud|autodriver|launcher)[-.][^/]*js/;

let url = process.env.BASE_URL;
let server = null;

/** The parts that only check play use a small picture: same shaders, far less for software rendering to fill. */
async function open(browser, query, options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1, ...options });
  const page = await ctx.newPage();
  const requests = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.stack || e.message}`));
  page.on('request', (r) => requests.push(r.url()));
  page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));
  await page.goto(url + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  return { page, requests, close: () => ctx.close() };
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

/** More of them, for the wheel. A picture is drawn every second of driving, so that new programs would show. */
const DRIVE_HELPERS = () => {
  const sh = window.__sh;
  window.__st = () => sh.mission.state;
  /** Drives on by itself until the mission state fits. */
  window.__drive = (until, seconds = 60, boost = false) => {
    let t = 0;
    while (t < seconds && !until(__st())) {
      const r = sh.autodrive({ seconds: 1, boost, until });
      if (!r.ok) return { ok: false, t, reason: r.reason, state: __st() };
      t += r.seconds;
    }
    return { ok: until(__st()), t, state: __st() };
  };
  window.__brief = () => {
    const s = __st();
    return { step: s.stepId, driving: s.driving, x: +(s.jackal.x - 2000).toFixed(1), y: +s.jackal.y.toFixed(2), z: +s.jackal.z.toFixed(2), speed: +s.jackal.speed.toFixed(1), hull: s.jackal.integrity, era: sh.timeline, wrecks: s.wrecks };
  };
};
async function transitPage(browser, query = '?test=1&mission=transit', options) {
  const o = await open(browser, query, options);
  await o.page.evaluate(() => window.__sh.setPaused(true));
  await o.page.evaluate(HELPERS);
  await o.page.evaluate(DRIVE_HELPERS);
  return { ...o, programs: await o.page.evaluate(() => ((window.__programs = window.__sh.getPrograms()), window.__sh.programCount)) };
}
/** No new shader program since the page was ready. A failure names the new ones, with where their keys part from the nearest old one. */
async function samePrograms(page, before, label) {
  const { count, fresh } = await page.evaluate(() => {
    const sh = window.__sh;
    sh.simulate({}, 0.1);
    const old = window.__programs ?? [];
    const keys = new Set(old.map((p) => p.key));
    const added = sh.getPrograms().filter((p) => !keys.has(p.key)).map((p) => {
      const parts = p.key.split(',');
      let best = null;
      for (const o of old) {
        const q = o.key.split(',');
        if (o.type !== p.type || q.length !== parts.length) continue;
        const diff = parts.map((v, i) => (v === q[i] ? null : `${i}: ${q[i].slice(0, 40)} > ${v.slice(0, 40)}`)).filter(Boolean);
        if (!best || diff.length < best.length) best = diff;
      }
      return { type: p.type, name: p.name, diff: best?.slice(0, 4) ?? 'nothing like it' };
    });
    return { count: sh.programCount, fresh: added };
  });
  check(before > 0 && count === before && fresh.length === 0, label, fresh.length ? { before, count, fresh } : `${before}->${count}`);
}

const X = 2000;
const KEY = 'sh-transit-checkpoint';
const SIX = 'pistol,smg,shotgun,carbine,rail,arc';
const near = (p) => p.short < 0.5 && Math.abs(p.y) < 0.15;

async function lazy(browser) {
  const { page, requests, close } = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width: 1280, height: 720 } });
  const title = await page.evaluate(() => ({ overlay: !document.getElementById('play-overlay').classList.contains('hidden'), id: window.__sh.mission.id, options: [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission), pips: document.querySelectorAll('#campaign-progress i').length, count: document.getElementById('campaign-count').textContent }));
  const early = requests.filter((r) => L6_CHUNK.test(r));
  check(title.overlay && title.id == null && title.options.join() === 'sealing,scrubber,spine,harbour,recovery,transit,bulwark' && title.pips === 7 && title.count === '0 / 7', 'title: seven missions, nothing loaded yet', title);
  check(requests.length > 0 && early.length === 0, 'title loads nothing of level 6', early);
  await page.evaluate(() => window.__sh.mission.load('scrubber', { fresh: true }));
  await page.waitForFunction(() => window.__sh.mission.id === 'scrubber', null, { timeout: 180000 });
  const other = requests.filter((r) => L6_CHUNK.test(r));
  check(other.length === 0, 'another level loads nothing of level 6', other);
  const seen = await page.evaluate(async () => {
    // The loading card, watched while it works.
    const texts = new Set();
    const watch = new MutationObserver(() => {
      const m = document.body.innerText.match(/(Transit Spine|Jackal)[^\n]*\.\.\./i);
      if (m) texts.add(m[0]);
    });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    await window.__sh.mission.load('transit', { fresh: true });
    watch.disconnect();
    return [...texts];
  });
  await page.waitForFunction(() => window.__sh.mission.id === 'transit', null, { timeout: 180000 });
  const now = new Set(requests.filter((r) => L6_CHUNK.test(r)).map((r) => r.match(L6_CHUNK)[1]));
  check(now.has('transitLevel') && now.has('jackalModel') && now.has('launcher'), 'level 6 comes in its own chunks when it is asked for', [...now]);
  check(seen.length > 0, 'the loading card says what it is doing', seen);
  await close();
}

async function play(browser) {
  const { page, programs, close } = await transitPage(browser);
  const boot = await page.evaluate(() => ({ ...__brief(), id: window.__sh.mission.id, px: window.__sh.player.x - 2000, carried: window.__sh.weapon.unlocked.join() }));
  check(boot.id === 'transit' && boot.step === 'bay_walk' && boot.era === 1 && Math.abs(boot.px - 5) < 1.5 && !boot.driving && boot.carried === SIX, '?mission=transit starts level 6 in the staging bay with six weapons', boot);

  // 7a. The bay, the notice, the Jackal.
  const bay = await page.evaluate((X) => {
    const sh = window.__sh;
    __run(1);
    const legs = [__walk(X + 18, 3.2)];
    __run(2);
    legs.push(__walk(X + 38, 3.2));
    for (let t = 0; t < 45 && __st().stepId === 'bay_walk'; t++) __run(1);
    const step = __st().stepId;
    for (let t = 0; t < 30 && !__st().spokenLines.includes('l6_notice_deserter'); t++) __run(1); // he listens to it
    __walk(X + 41.6, 2.4, 3);
    __run(0.3);
    const prompt = __st().usePrompt;
    __use();
    let wait = 0;
    while (!__st().driving && wait < 8) (__run(0.5), (wait += 0.5));
    // Okafor's line comes next on the air. The Jackal stands until the first command.
    for (let t = 0; t < 12 && !__st().spokenLines.includes('l6_okafor_drive'); t++) __run(1);
    return { legs, step, prompt, after: __brief(), said: __st().spokenLines };
  }, X);
  check(bay.legs.every(near) && bay.step === 'bay_board' && /Press E/.test(bay.prompt ?? ''), '7a: Holt walks to the Jackal and is offered the wheel', { legs: bay.legs, step: bay.step, prompt: bay.prompt });
  check(bay.after.driving && bay.after.step === 'drive_a1' && ['l6_notice_deserter', 'l6_okafor_drive'].every((id) => bay.said.includes(id)), '7a: USE starts the drive, the notice and Okafor have spoken', { after: bay.after, said: bay.said });

  // The first run, checkpoint by checkpoint.
  const a = await page.evaluate((KEY) => {
    const legs = [];
    for (const next of ['drive_a2', 'drive_a3', 'drive_a4', 'gate_stop']) {
      const r = __drive((s) => s.stepId === next, 70);
      legs.push({ next, ok: r.ok, t: +r.t.toFixed(1), saved: JSON.parse(localStorage.getItem(KEY) ?? '{}').stepId, ...__brief() });
      if (!r.ok) break;
    }
    const s = __st();
    return { legs, shifts: s.shiftsAtSpeed, shots: s.gunnerShots, kills: s.runStats?.kills, wrecks: s.wrecks };
  }, KEY);
  check(a.legs.length === 4 && a.legs.every((l) => l.ok && l.saved === l.next), 'run 1: driven through all four checkpoints, each one saved', a.legs);
  check(a.shifts >= 8 && a.wrecks === 0, 'run 1: gates and gaps are passed by shifting at speed, without a wreck', { shifts: a.shifts, wrecks: a.wrecks });
  check(a.shots > 0 && a.kills > 0, 'run 1: Okafor fires from the roof and brings down an interceptor', { shots: a.shots, kills: a.kills });

  // The gate: out of the car, into the control room, the Breach-40.
  const rack = await page.evaluate((X) => {
    const sh = window.__sh;
    const stop = __drive((s) => Boolean(s.usePrompt) && Math.abs(s.jackal.speed) < 1, 25);
    const prompt = __st().usePrompt;
    __use();
    __run(1.2);
    const out = { ...__brief(), px: sh.player.x - X, pz: sh.player.z };
    const legs = [__walk(X + 1713, 7.8), __walk(X + 1713, 12), __walk(X + 1713.5, 20)];
    const before = sh.weapon.unlocked.length;
    legs.push(__walk(X + 1721.6, 22.4)); // taken by walking up to it, as on every rack
    __run(1.8);
    return { stop: stop.ok, prompt, out, legs, before, w: sh.weapon, step: __st().stepId, unlocked: __st().launcherUnlocked };
  }, X);
  check(rack.stop && /Press E/.test(rack.prompt ?? '') && !rack.out.driving && rack.out.step === 'gate_arm', 'gate: the Jackal stops, USE gets Holt out', { stop: rack.stop, prompt: rack.prompt, out: rack.out });
  check(rack.legs.every(near) && rack.before === 6 && rack.w.active === 'launcher' && rack.w.name === 'Breach-40' && rack.w.unlocked.length === 7 && rack.unlocked === true && rack.step === 'gate_fight', 'gate: the rack in the control room hands over the Breach-40', { legs: rack.legs, before: rack.before, active: rack.w.active, step: rack.step });

  // The shutter holds in 2650; the waiting hall of 2411 goes round it.
  const room = await page.evaluate((X) => {
    const sh = window.__sh;
    const alive = () => sh.enemies.filter((e) => e.active !== false && e.state !== 'DEAD');
    const start = __walk(X + 1724.5, 18);
    const stop = __walk(X + 1731, 18, 3);
    const out = sh.shift({ renderNow: false }).ok;
    __run(0.5);
    const leg = __walk(X + 1735.4, 18);
    const back = sh.shift({ renderNow: false }).ok;
    __run(0.6);
    const step0 = __st().stepId;
    const foes = alive().filter((e) => e.timeline === 1).length;
    for (let n = 0; n < 40 && __st().stepId === 'gate_fight'; n++) (__clear(), __run(0.75));
    return { start, stop, out, leg, back, step0, foes, step: __st().stepId };
  }, X);
  check(near(room.start) && room.stop.x < X + 1727.2 && room.out && near(room.leg) && room.back, 'control room: the shutter stops Holt in 2650, 2411 leads round it', room);
  check(room.foes > 0 && room.step === 'gate_override', 'control room: guards in the east half, and clearing them wakes the override', { foes: room.foes, step: room.step });

  const over = await page.evaluate((X) => {
    const sh = window.__sh;
    const shut = __st().doors?.main;
    const at = __walk(X + 1738, 11.9);
    __run(0.3);
    const prompt = __st().usePrompt;
    __use();
    let t = 0;
    while (!__st().doors?.main && t < 15) (__run(0.5), (t += 0.5));
    const step = __st().stepId;
    // Back the way he came.
    __walk(X + 1735.4, 18);
    const s1 = sh.shift({ renderNow: false }).ok;
    __run(0.5);
    const leg = __walk(X + 1724.5, 18);
    const s2 = sh.shift({ renderNow: false }).ok;
    __run(0.5);
    const legs = [leg, __walk(X + 1713.5, 19), __walk(X + 1713, 12), __walk(X + 1713, 7.8)];
    const squad = sh.enemies.filter((e) => e.active !== false && e.state !== 'DEAD').length;
    for (let n = 0; n < 6; n++) (__clear(), __run(0.75));
    // On foot, from where he stands: the gun has to reach the blockade.
    const parked = () => __st().pursuit.find((v) => v.alive && v.timeline === 1);
    const target = parked() ?? null;
    let shells = 0;
    if (target) {
      __walk(X + 1752, 0);
      sh.simulate({ weapon7: true }, 1.4, 1 / 60, { renderNow: false });
      for (; shells < 5 && parked(); shells++) {
        const p = sh.player;
        sh.teleport(p.x, p.y, p.z, Math.atan2(-(target.x - p.x), -(target.z - p.z)), 0.05); // turns, does not move
        sh.simulate({ fire: true }, 1 / 60, 1 / 60, { renderNow: false });
        sh.simulate({}, 1.3);
      }
    }
    return { shut, at, prompt, open: __st().doors?.main, step, s1, s2, legs, squad, remaining: __st().remaining, target, shells, broken: Boolean(target) && !parked() };
  }, X);
  check(over.shut === false && near(over.at) && /Press E/.test(over.prompt ?? '') && over.open === true && over.step === 'gate_board', 'override: the console opens the main gate', { shut: over.shut, prompt: over.prompt, open: over.open, step: over.step });
  check(over.s1 && over.s2 && over.legs.every(near) && over.squad > 0, 'override: back through 2411 to the deck, where a squad waits', { legs: over.legs, squad: over.squad });
  check(over.broken, 'gate: the Breach-40 breaks the interceptor that blocks the road', { target: over.target, shells: over.shells });

  // The blockade across the road is a vehicle: the Breach-40 is for that. Then back to the wheel.
  const board = await page.evaluate((X) => {
    const sh = window.__sh;
    const j = __st().jackal;
    const at = __walk(j.x - 0.2, j.z + 1.9);
    let t = 0;
    while (!__st().usePrompt && t < 10) (__clear(), __run(0.5), (t += 0.5));
    const prompt = __st().usePrompt;
    __use();
    __run(1.5);
    return { at, prompt, after: __brief() };
  }, X);
  check(/Press E/.test(board.prompt ?? '') && board.after.driving && board.after.step === 'run_b1', 'gate: back at the wheel for the spine run', board);

  // 7.5. The spine run, the ramp and the bridge.
  const b = await page.evaluate((KEY) => {
    const legs = [];
    for (const next of ['run_b2', 'run_b3', 'run_jump']) {
      const r = __drive((s) => s.stepId === next, 70);
      legs.push({ next, ok: r.ok, t: +r.t.toFixed(1), saved: JSON.parse(localStorage.getItem(KEY) ?? '{}').stepId, ...__brief() });
      if (!r.ok) break;
    }
    // Quarter seconds are too coarse to see the flight: step through it.
    const sh = window.__sh;
    const jump = { top: 0, air: 0, takeoffEra: null, landEra: null, landX: 0 };
    for (let i = 0; i < 900 && !['overlook'].includes(__st().stepId) && !__st().ending; i++) {
      const r = sh.autodrive({ seconds: 1 / 30, stepDt: 1 / 60, renderNow: i % 15 === 0 });
      if (!r.ok) break;
      const { jackal } = __st();
      const x = jackal.x - 2000;
      if (x < 2860) continue;
      if (!jackal.grounded) {
        jump.takeoffEra ??= sh.timeline;
        jump.air += 1 / 30;
        jump.top = Math.max(jump.top, jackal.y);
      } else if (jump.air > 0.4 && jump.landEra === null) {
        jump.landEra = sh.timeline;
        jump.landX = +x.toFixed(1);
      }
    }
    const r = __drive((s) => s.ending || !s.driving, 20);
    const s = __st();
    return { legs, jump, ending: s.ending, wrecks: s.wrecks, brief: __brief(), reason: r.reason };
  }, KEY);
  check(b.legs.length === 3 && b.legs.every((l) => l.ok && (l.next === 'run_jump' || l.saved === l.next)), 'run 2: driven to the ramp, checkpoints saved', b.legs);
  check(b.jump.takeoffEra === 1 && b.jump.landEra === 0 && b.jump.air > 0.6 && b.jump.top > 4 && b.jump.landX > 2904 && b.wrecks === 0, '7.5: off the ramp in 2650, down on the bridge in 2411', b.jump);
  const end = await page.evaluate(() => {
    for (let t = 0; t < 12 && !document.querySelector('#end-card')?.classList.contains('show'); t++) __run(1);
    const card = document.querySelector('#end-card');
    return { ending: __st().ending, shown: card?.classList.contains('show') ?? false, title: card?.querySelector('[data-k=title]')?.textContent, text: card?.textContent.replace(/\s+/g, ' '), buttons: [...(card?.querySelectorAll('button') ?? [])].map((q) => q.textContent), saved: JSON.parse(localStorage.getItem('sh-progress') ?? '{}').transit ?? null, count: document.getElementById('campaign-count').textContent, cp: localStorage.getItem('sh-transit-checkpoint'), stats: __st().runStats, said: __st().spokenLines };
  });
  check(end.ending && end.shown && end.title === 'TRANSIT SPINE' && /Mission 6/.test(end.text) && end.buttons.length === 3 && end.buttons[0] === 'Next shift: Bulwark', 'the overlook ends the level on its own card', { ending: end.ending, shown: end.shown, title: end.title, buttons: end.buttons, stats: end.stats });
  check(end.saved?.completions === 1 && end.count === '1 / 7' && end.cp === null, 'the campaign record has mission 6, and its checkpoint is cleared', { saved: end.saved, count: end.count, cp: end.cp });
  const lines = Object.keys(TRANSIT_LINES);
  const unsaid = lines.filter((id) => !end.said.includes(id));
  check(lines.length === 15 && unsaid.length === 0, `all ${lines.length} radio lines were spoken, recorded or not`, unsaid);
  await samePrograms(page, programs, 'the whole level compiles no new shader programs');
  await close();
}

async function shift(browser) {
  const { page, programs, close } = await transitPage(browser);
  // Starts by a jump to the first run; from there on only commands.
  const at = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('transit:drive_a1');
    const v = () => { const { jackal: j } = __st(); return { vx: j.vx, vy: j.vy, vz: j.vz, speed: j.speed, x: j.x }; };
    const s0 = v();
    // A shift from rest first: brake to a stop, shift there and back.
    sh.simulate({ moveZ: -1, jump: true }, 1.2, 1 / 60, { renderNow: false });
    sh.simulate({ jump: true }, 1.5, 1 / 60, { renderNow: false });
    const rest = v();
    const punch = () => {
      const before = sh.simulate({}, 1 / 60, 1 / 60, { renderNow: false }).end.fov;
      const r = sh.simulate({ shift: true, moveZ: __st().jackal.speed > 5 ? 1 : 0 }, 0.3, 1 / 60, { renderNow: false });
      return { before, max: r.maxFov, era: r.timeline };
    };
    const slow = punch();
    sh.simulate({}, 1.5, 1 / 60, { renderNow: false });
    sh.simulate({ shift: true }, 0.6, 1 / 60, { renderNow: false });
    sh.simulate({ moveZ: 1 }, 2.6, 1 / 60, { renderNow: false });
    const b = v();
    const res = sh.shift({ renderNow: false });
    const a = v();
    const era = sh.timeline;
    sh.simulate({ moveZ: 1 }, 1.2, 1 / 60, { renderNow: false });
    const fast = punch();
    return { s0, rest, slow, before: b, res: { ok: res.ok, pushDist: res.pushDist }, after: a, era, fast, eraAfter: sh.timeline, count: __st().shiftsAtSpeed };
  });
  check(at.s0.speed > 4 && Math.abs(at.rest.speed) < 0.5, 'brake and handbrake stop the Jackal', { from: at.s0.speed, to: at.rest.speed });
  check(at.before.speed > 18 && at.res.ok && at.era === 0 && ['vx', 'vy', 'vz'].every((k) => Number.isFinite(at.before[k]) && at.before[k] === at.after[k]) && at.count >= 1, 'a shift at speed keeps the velocity exactly', { before: at.before, after: at.after, count: at.count });
  check(at.eraAfter === 1 && at.slow.era === 0 && at.fast.max - at.fast.before > at.slow.max - at.slow.before + 1, 'the shift punch is stronger at speed than at rest', { slow: at.slow, fast: at.fast });

  await samePrograms(page, programs, 'shifting at speed compiles no new shader programs');
  await close();
}

async function crash(browser) {
  const { page, programs, close } = await transitPage(browser);
  const denied = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('transit:drive_a1');
    // A tram stands broadside at 460 to 472 in 2411: inside it, in 2650, a shift must be refused.
    const r = __drive((s) => s.jackal.x > 2462 && s.jackal.x < 2470 && sh.timeline === 1, 40);
    const before = { ...__st().jackal };
    const res = sh.shift({ renderNow: false });
    const after = { ...__st().jackal };
    return { there: r.ok, x: before.x, ok: res.ok, era: sh.timeline, kept: before.vx === after.vx && before.vz === after.vz && before.x === after.x, speed: before.speed };
  });
  check(denied.there && denied.speed > 15 && denied.ok === false && denied.era === 1 && denied.kept, 'a shift into a tram is refused, and costs no speed', denied);

  const hull = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('transit:drive_a1');
    const h0 = __st().jackal.integrity;
    let lowest = h0;
    for (let i = 0; i < 28; i++) {
      sh.simulate({ moveZ: 1, moveX: __st().jackal.z > 0.2 ? -0.3 : __st().jackal.z < -0.2 ? 0.3 : 0 }, 0.5, 1 / 60, { renderNow: i % 4 === 0 });
      lowest = Math.min(lowest, __st().jackal.integrity);
      if (lowest < h0) break;
    }
    return { h0, lowest, ...__brief() };
  });
  check(hull.h0 === 100 && hull.lowest < 100 && hull.lowest > 0 && hull.x < 300, 'driving into a shut gate costs hull and stops there, once is survivable', hull);

  await samePrograms(page, programs, 'a refused shift and a crash compile no new shader programs');
  await close();
}

async function wreck(browser) {
  const { page, programs, close } = await transitPage(browser);
  const fall = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('transit:drive_a2');
    const s0 = __brief();
    // Straight on in 2650, over the edge of the first missing span.
    let least = 0;
    let t = 0;
    while (t < 20 && __st().wrecks === s0.wrecks) {
      sh.simulate({ moveZ: 1 }, 0.25, 1 / 60, { renderNow: false });
      least = Math.min(least, __st().jackal.y);
      t += 0.25;
    }
    for (let i = 0; i < 24 && !(__st().driving && __st().jackal.y > -0.1 && __st().jackal.integrity === 100); i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: i % 4 === 0 });
    const back = __brief();
    const on = __drive((s) => s.stepId === 'drive_a3', 60);
    return { s0, least, t, back, on: on.ok, dead: sh.player.dead };
  });
  check(fall.least < -1 && fall.back.wrecks === fall.s0.wrecks + 1 && fall.back.step === 'drive_a2' && Math.abs(fall.back.x - 500) < 60 && fall.back.driving && fall.back.hull === 100 && !fall.dead, 'a fall through a missing span wrecks the Jackal and reloads the checkpoint', fall);
  check(fall.on, 'after the wreck the drive goes on', fall.back);
  await samePrograms(page, programs, 'falling and starting over compile no new shader programs');
  await close();
}

async function weapon(browser) {
  const { page, programs, close } = await transitPage(browser);
  // Starts by a jump into the control room.
  const gun = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('transit:gate_fight');
    sh.simulate({ weapon7: true }, 1.4);
    const pos = (e) => e.pos ?? e.position ?? e;
    const drawn = { ...sh.weapon };
    const foes = () => sh.enemies.filter((e) => e.active !== false && e.state !== 'DEAD' && e.timeline === sh.timeline);
    const list = foes();
    const foe = list[0];
    if (!foe) return { drawn, foes: 0 };
    const p = pos(foe);
    const total = () => foes().reduce((s, e) => s + e.health, 0);
    const h0 = total();
    const side = p.x < 3727 ? -1 : 1;
    sh.teleport(p.x + side * -5.5, 0, p.z, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0.02);
    const fired0 = sh.weapon.shotsFired;
    const health0 = sh.player.health;
    sh.simulate({ fire: true }, 1 / 60);
    const shot = { ...sh.weapon };
    let hurt = null;
    for (let i = 0; i < 60 && hurt === null; i++) {
      sh.simulate({}, 1 / 30, 1 / 60, { renderNow: i % 5 === 0 });
      if (total() < h0) hurt = +((i + 1) / 30).toFixed(2);
    }
    const h1 = total();
    __clear();
    // Empty the drum, then reload it.
    for (let i = 0; i < 12 && sh.weapon.ammo > 0; i++) (sh.simulate({ fire: true }, 1 / 60, 1 / 60, { renderNow: false }), sh.simulate({}, 1.1, 1 / 60, { renderNow: false }), sh.healPlayer());
    const empty = sh.weapon.ammo;
    sh.simulate({ reload: true }, 5);
    const loaded = sh.weapon.ammo;
    return { drawn, foes: list.length, h0, h1, fired: shot.shotsFired - fired0, spent: drawn.ammo - shot.ammo, hurt, health0, empty, loaded, hud: document.getElementById('hud').innerText };
  });
  check(gun.drawn.active === 'launcher' && gun.drawn.name === 'Breach-40' && /BREACH/i.test(gun.hud ?? ''), 'Breach-40: 7 draws it and the HUD names it', { active: gun.drawn.active, name: gun.drawn.name });
  check(gun.foes > 0 && gun.fired === 1 && gun.spent === 1 && gun.hurt !== null && gun.h1 < gun.h0, 'Breach-40: one shell, and it hurts', { foes: gun.foes, fired: gun.fired, spent: gun.spent, seconds: gun.hurt, health: [gun.h0, gun.h1] });
  check(gun.drawn.ammo === 6 && gun.empty === 0 && gun.loaded === 6, 'Breach-40: a drum of six, emptied and reloaded', { drum: gun.drawn.ammo, empty: gun.empty, loaded: gun.loaded });
  await samePrograms(page, programs, 'the Breach-40 compiles no new shader programs');
  await close();
}

async function slots(browser) {
  const { page, programs, close } = await transitPage(browser);
  const swap = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('transit:gate_override');
    __clear();
    const out = [];
    for (const cmd of [{ weapon1: true }, { weapon2: true }, { weapon3: true }, { weapon4: true }, { weapon5: true }, { weapon6: true }, { weapon7: true }, { weaponNext: true }, { weaponPrev: true }]) {
      sh.simulate(cmd, 1.2);
      out.push(sh.weapon.active);
    }
    return out.join();
  });
  check(swap === `${SIX},launcher,pistol,launcher`, 'all seven slots: 1 to 7, next and previous', swap);
  await samePrograms(page, programs, 'drawing all seven weapons compiles no new shader programs');
  await close();
}

async function blockade(browser) {
  const { page, programs, close } = await transitPage(browser);
  // The blockade on the deck: a vehicle, and the shell takes it apart.
  const car = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('transit:gate_board');
    const list = () => __st().pursuit ?? null;
    const parked = () => list()?.find((v) => v.alive && v.timeline !== 0);
    // It comes with the deck squad, a moment after the step begins (TRANSIT_PACING.deck). Late is a failure.
    let wait = 0;
    while (!parked() && wait < 2.5) (__run(0.25), (wait += 0.25));
    const b = parked();
    if (!b) return { wait, before: list() };
    __clear();
    sh.simulate({ weapon7: true }, 1.4);
    let shots = 0;
    for (; shots < 6 && list().find((v) => v.index === b.index)?.alive; shots++) {
      sh.teleport(b.x - 12, 0, b.z, -Math.PI / 2, Math.atan2(1 - 1.65, 12)); // the cross on the middle of the hull
      sh.simulate({ fire: true }, 1 / 60, 1 / 60, { renderNow: false });
      sh.simulate({}, 1.2);
    }
    const after = list().find((v) => v.index === b.index);
    return { before: b, after, shots };
  });
  check(Boolean(car.after) && car.after.alive === false && car.shots >= 1 && car.shots <= 5, 'Breach-40: breaks the blockade interceptor', car);
  await samePrograms(page, programs, 'breaking the blockade compiles no new shader programs');
  await close();
}

const inPlay = (page) => page.waitForFunction(() => window.__sh.mission.id === 'transit' && window.__sh.getState().playing, null, { timeout: 180000 });
/** Waits on the page's own loop. False, not an exception, when it does not happen: the check says what was there. */
const until = (page, fn, arg = null, timeout = 45000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);

async function keys(browser) {
  // Real key and wheel events, and the game's own loop.
  const { page, close } = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width: 640, height: 360 } });
  await page.mouse.click(320, 350);
  await page.keyboard.press('6');
  const sel = await page.evaluate(() => document.querySelector('#mission-select [aria-checked=true]').dataset.mission);
  await page.keyboard.press('Enter');
  await inPlay(page);
  check(sel === 'transit', 'title: 6 and Enter start mission 6', sel);
  await page.evaluate(() => window.__sh.jump('transit:drive_a1')); // starts by a jump to the first run
  const v0 = await page.evaluate(() => window.__sh.mission.state.jackal);
  await page.keyboard.down('KeyW');
  const faster = await until(page, (v) => window.__sh.mission.state.jackal.speed > v + 6, v0.speed);
  await page.keyboard.press('KeyQ');
  const shifted = await until(page, () => window.__sh.timeline === 0);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('Space');
  const slower = await until(page, () => window.__sh.mission.state.jackal.speed < 3);
  await page.keyboard.up('Space');
  const now = await page.evaluate(() => window.__sh.mission.state.jackal);
  check(faster && shifted && slower, 'keyboard: W drives, Q shifts at speed, Space brakes', { v0: v0.speed, faster, shifted, slower, now: now.speed });
  await close();
}

/** Starts mission 6 from the title with the game's own loop running, then jumps to where the section begins. */
async function live(browser, step, options = {}, press = async (page) => {
  await page.mouse.click(320, 350);
  await page.keyboard.press('6');
  await page.keyboard.press('Enter');
}) {
  const o = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width: 640, height: 360 }, ...options });
  await press(o.page);
  await inPlay(o.page);
  await o.page.evaluate((id) => window.__sh.jump(`transit:${id}`), step);
  return o;
}

async function keyguns(browser) {
  const { page, close } = await live(browser, 'gate_override');
  await page.evaluate(() => window.__sh.killAllEnemies());
  const got = [];
  for (const [key, want] of [['1', 'pistol'], ['7', 'launcher'], ['2', 'smg'], ['7', 'launcher']]) {
    await page.keyboard.press(`Digit${key}`);
    await until(page, (w) => window.__sh.weapon.active === w && window.__sh.weapon.state === 'IDLE', want, 30000);
    got.push(await page.evaluate(() => window.__sh.weapon.active));
  }
  check(got.join() === 'pistol,launcher,smg,launcher', 'keyboard: 7 draws the Breach-40 and the others leave it', got);
  const wheel = [];
  for (const [dy, want] of [[120, 'pistol'], [-120, 'launcher'], [-120, 'arc']]) {
    await page.mouse.wheel(0, dy);
    await until(page, (w) => window.__sh.weapon.active === w && window.__sh.weapon.state === 'IDLE', want, 30000);
    wheel.push(await page.evaluate(() => window.__sh.weapon.active));
  }
  check(wheel.join() === 'pistol,launcher,arc', 'wheel: goes past the Breach-40 both ways', wheel);
  await close();
}

async function touch(browser) {
  // iPhone 17 Pro Max on its side.
  const [width, height] = [956, 440];
  const { page, close } = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width, height }, hasTouch: true, isMobile: true });
  const boxes = await page.evaluate(() => ['[data-mission=sealing]', '[data-mission=scrubber]', '[data-mission=spine]', '[data-mission=harbour]', '[data-mission=recovery]', '[data-mission=transit]', '[data-mission=bulwark]', '#play-cta', '#settings-toggle'].map((s) => {
    const r = document.querySelector(`#play-overlay ${s}`).getBoundingClientRect();
    return [s, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
  }));
  check(boxes.every(([, l, t, r, b]) => r > l && b > t && l >= 0 && t >= 0 && r <= width && b <= height) && new Set(boxes.slice(0, 7).map((q) => q[2])).size === 1, `title: seven missions in one row at ${width}x${height}`, boxes);
  await page.tap('#play-overlay');
  await page.tap('[data-mission=transit]');
  await page.tap('#play-cta');
  await inPlay(page);
  await page.evaluate(() => window.__sh.jump('transit:drive_a1')); // starts by a jump to the first run
  await until(page, () => document.getElementById('touch-controls').classList.contains('driving'), null, 15000);
  const layout = await page.evaluate(() => {
    const seen = (el) => getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0;
    const box = (s) => {
      const el = [...document.querySelectorAll(s)].find(seen);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    return { driving: document.getElementById('touch-controls').classList.contains('driving'), fire: box('.touch-btn-fire'), shift: box('.touch-btn-shift'), brake: box('.touch-btn-jump'), use: box('.touch-btn-use'), hidden: ['.touch-btn-aim', '.touch-btn-reload', '.touch-btn-swap', '.touch-btn-crouch'].every((s) => box(s) === null), brakeText: document.querySelector('.touch-btn-jump')?.textContent };
  });
  const shown = [layout.fire, layout.shift, layout.brake, layout.use];
  const apart = shown.every((a, i) => shown.every((b, k) => k <= i || (a && b && (a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t))));
  check(layout.driving && layout.hidden && layout.brakeText === 'BRAKE' && shown.every((b) => b && b.l >= 0 && b.t >= 0 && b.r <= width && b.b <= height && Math.min(b.r - b.l, b.b - b.t) >= 44) && apart, 'phone: FIRE, SHIFT, BRAKE and USE at the wheel, on screen, big enough and apart', layout);
  const cdp = await page.context().newCDPSession(page);
  const mid = (b) => ({ x: (b.l + b.r) / 2, y: (b.t + b.b) / 2 });
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id: p.id ?? id })) });
  const j = () => page.evaluate(() => window.__sh.mission.state.jackal);
  const v0 = await j();
  const thumb = { x: 150, y: 320, id: 0 };
  await send('touchStart', [thumb]);
  const up = { ...thumb, y: 235 };
  await send('touchMove', [up]);
  const faster = await until(page, (v) => window.__sh.mission.state.jackal.speed > v + 6, v0.speed);
  const s = { ...mid(layout.shift ?? { l: 0, r: 0, t: 0, b: 0 }), id: 1 };
  await send('touchStart', [up, s]);
  const shifted = await until(page, () => window.__sh.timeline === 0);
  await send('touchEnd', [s]); // the points named here are the ones that lift: the second thumb, the stick stays down
  const z0 = (await j()).z;
  await send('touchMove', [{ ...thumb, x: 215, y: 260 }]);
  const steered = await until(page, (z) => window.__sh.mission.state.jackal.z > z + 0.8, z0);
  await send('touchMove', [thumb]);
  const br = { ...mid(layout.brake ?? { l: 0, r: 0, t: 0, b: 0 }), id: 1 };
  await send('touchStart', [thumb, br]);
  const slower = await until(page, () => window.__sh.mission.state.jackal.speed < 3);
  await send('touchEnd', []);
  check(faster && shifted && steered && slower, 'phone: the stick drives and steers while a second thumb shifts, BRAKE stops', { from: v0.speed, faster, shifted, steered, slower });
  await close();
}

async function touchguns(browser) {
  // On foot: SWAP goes round to the Breach-40, FIRE sends a shell.
  const { page, close } = await live(browser, 'gate_override', { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true }, async (p) => {
    await p.tap('#play-overlay');
    await p.tap('[data-mission=transit]');
    await p.tap('#play-cta');
  });
  await page.evaluate(() => window.__sh.killAllEnemies());
  await until(page, () => !document.getElementById('touch-controls').classList.contains('driving'), null, 15000);
  const tap = async (selector) => {
    const b = await page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, selector);
    await page.touchscreen.tap((b.l + b.r) / 2, (b.t + b.b) / 2);
  };
  const cycle = [];
  for (let n = 0; n < 8 && cycle.at(-1) !== 'launcher'; n++) {
    const was = await page.evaluate(() => window.__sh.weapon.active);
    if (n === 0 && was === 'launcher') {
      cycle.push('start');
    }
    await tap('.touch-btn-swap');
    await until(page, (w) => window.__sh.weapon.active !== w && window.__sh.weapon.state === 'IDLE', was, 30000);
    cycle.push(await page.evaluate(() => window.__sh.weapon.active));
  }
  const n0 = await page.evaluate(() => window.__sh.weapon.shotsFired);
  await tap('.touch-btn-fire');
  const fired = await until(page, (n) => window.__sh.weapon.shotsFired === n + 1, n0, 30000);
  check(cycle.at(-1) === 'launcher' && cycle.length > 1 && fired, 'phone: SWAP reaches the Breach-40 and FIRE sends a shell', { cycle, fired });
  await close();
}

/** A stand in for a real pad, read by the game through navigator.getGamepads. */
function padOf(page) {
  const set = (buttons = {}, axes = [0, 0, 0, 0]) => page.evaluate(([b, a]) => {
    window.__pad ??= { index: 0, id: 'pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [window.__pad];
    window.__pad.axes = a;
    window.__pad.buttons = window.__pad.buttons.map((_, i) => ({ pressed: Boolean(b[i]), value: b[i] ? 1 : 0 }));
  }, [buttons, axes]);
  const frames = async (n) => {
    const f0 = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
    await page.waitForFunction((f) => window.__sh.getState().telemetry.frameCount > f, f0 + n, { timeout: 60000 });
  };
  const press = async (i, axes) => {
    await set({ [i]: 1 }, axes);
    await frames(2);
    await set({}, axes);
    await frames(4);
  };
  return { set, press };
}

async function pad(browser) {
  const { page, close } = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width: 640, height: 360 } });
  const { set, press } = padOf(page);
  for (let i = 0; i < 5; i++) await press(15);
  const sel = await page.evaluate(() => document.querySelector('#mission-select [aria-checked=true]').dataset.mission);
  await press(0);
  await inPlay(page);
  check(sel === 'transit', 'title: d-pad chooses mission 6, A plays', sel);
  await page.evaluate(() => window.__sh.jump('transit:drive_a1')); // starts by a jump to the first run
  const v0 = await page.evaluate(() => window.__sh.mission.state.jackal);
  const go = [0, -1, 0, 0];
  await set({}, go);
  const faster = await until(page, (v) => window.__sh.mission.state.jackal.speed > v + 6, v0.speed);
  await press(3, go);
  const shifted = await until(page, () => window.__sh.timeline === 0);
  const z0 = await page.evaluate(() => window.__sh.mission.state.jackal.z);
  await set({}, [0.8, -0.6, 0, 0]);
  const steered = await until(page, (z) => window.__sh.mission.state.jackal.z > z + 0.8, z0);
  await set({ 0: 1 });
  const slower = await until(page, () => window.__sh.mission.state.jackal.speed < 3);
  await set({});
  check(faster && shifted && steered && slower, 'pad: the left stick drives and steers, Y shifts at speed, A brakes', { from: v0.speed, faster, shifted, steered, slower });
  await close();
}

async function padguns(browser) {
  const { page, close } = await live(browser, 'gate_override');
  const { press } = padOf(page);
  await page.evaluate(() => (window.__sh.killAllEnemies(), window.__sh.simulate({ weapon2: true }, 1.4)));
  const got = [];
  for (const want of ['pistol', 'launcher']) {
    await press(14);
    await until(page, (w) => window.__sh.weapon.active === w && window.__sh.weapon.state === 'IDLE', want, 30000);
    got.push(await page.evaluate(() => window.__sh.weapon.active));
  }
  const n0 = await page.evaluate(() => window.__sh.weapon.shotsFired);
  await press(7);
  const fired = await until(page, (n) => window.__sh.weapon.shotsFired === n + 1, n0, 30000);
  check(got.join() === 'pistol,launcher' && fired, 'pad: d-pad left goes round to the Breach-40 and RT fires it', { got, fired });
  await close();
}

async function nextshift(browser) {
  const { page, close } = await open(browser, '?test=1&mission=recovery&cutscenes=1');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  await page.evaluate(DRIVE_HELPERS);
  // Level 5's ending, skipped, its card, and the button into level 6.
  const l5 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('l5-outro');
    sh.cinematics.advance(1, { renderNow: false });
    sh.cinematics.skip();
    sh.cinematics.advance(1.4, { renderNow: false });
    const card = document.querySelector('#end-card');
    return { shown: card?.classList.contains('show'), title: card?.querySelector('[data-k=title]')?.textContent, primary: card?.querySelector('.ec-primary')?.textContent, text: card?.textContent.replace(/\s+/g, ' ') };
  });
  check(l5.shown && l5.title === 'RECOVERY' && l5.primary === 'Next shift: Transit Spine' && /NEXT SHIFT/.test(l5.text), 'level 5 end card offers the Transit Spine', l5);
  await page.waitForTimeout(900);
  await page.click('#end-card .ec-primary');
  await page.waitForFunction(() => window.__sh.mission.id === 'transit', null, { timeout: 180000 });
  const next = await page.evaluate(() => {
    const sh = window.__sh;
    sh.simulate({}, 0.3);
    return { step: __st().stepId, card: document.querySelector('#end-card').classList.contains('show'), groups: [...new Set(sh.enemies.filter((e) => e.active).map((e) => e.groupId))], programs: ((window.__programs = sh.getPrograms()), sh.programCount) };
  });
  check(next.step === 'bay_walk' && !next.card && next.groups.every((g) => String(g).startsWith('l6-')), 'Next shift starts level 6 in place', next);

  await samePrograms(page, next.programs, 'the first moments of level 6 compile no new shader programs');
  await close();
}

async function ending(browser) {
  const { page, programs, close } = await transitPage(browser, '?test=1&mission=transit&cutscenes=1');
  // Starts by a jump to the last stretch. The ramp and the overlook are driven, and the scene takes over from there.
  const into = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('transit:run_b3');
    const r = __drive((s) => s.ending || sh.cinematics.current === 'l6_outro', 45);
    const c = sh.cinematics.getState?.() ?? sh.cinematics.state;
    return { ok: r.ok, current: sh.cinematics.current, duration: c?.duration, era: sh.timeline, brief: __brief() };
  });
  check(into.ok && into.current === 'l6_outro' && into.duration >= 30 && into.duration <= 45 && into.era === 0, 'landing on the overlook plays the ending, in 2411', into);
  const board = process.env.STORYBOARD_DIR;
  if (board) mkdirSync(board, { recursive: true });
  const cine = () => page.evaluate(() => { const c = window.__sh.cinematics.getState?.() ?? window.__sh.cinematics.state; return { current: c.current, elapsed: c.elapsed, subtitle: c.subtitle, era: window.__sh.timeline }; });
  const speakers = new Set();
  const eras = [];
  let early = false;
  let nextFrame = 0.4;
  for (let t = 0.4; t < (into.duration ?? 0) - 0.1; t += 0.4) {
    const from = await cine();
    await page.evaluate((d) => window.__sh.cinematics.advance(d, { renderNow: true }), Math.max(0.01, t - from.elapsed));
    const c = await cine();
    if (c.subtitle) speakers.add(c.subtitle.speaker);
    if (eras.at(-1)?.era !== c.era) eras.push({ era: c.era, t: +c.elapsed.toFixed(1) });
    early ||= c.current !== 'l6_outro';
    if (board && c.elapsed >= nextFrame) {
      nextFrame += 1.6;
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(board, `l6_outro-${c.elapsed.toFixed(1).padStart(4, '0')}.png`) });
    }
  }
  check(speakers.size === 3 && !early && ['OKAFOR', 'HOLT', 'NELL'].every((n) => [...speakers].some((s) => s.includes(n))), 'the ending runs to its end with all three speakers subtitled', [...speakers]);
  check(eras.length === 2 && eras[0].era === 0 && eras[1].era === 1 && Math.abs(eras[1].t - 24.3) < 0.9, 'the ending: 2411, then Holt takes them back to 2650', eras);
  const done = await page.evaluate(() => {
    window.__sh.cinematics.advance(1.6, { renderNow: true });
    const card = document.querySelector('#end-card');
    return { current: window.__sh.cinematics.current, card: card.classList.contains('show'), title: card.querySelector('[data-k=title]').textContent, text: card.textContent.replace(/\s+/g, ' '), era: window.__sh.timeline, saved: JSON.parse(localStorage.getItem('sh-progress') ?? '{}').transit?.completions };
  });
  check(done.current === null && done.card && done.title === 'TRANSIT SPINE' && /Block 17/.test(done.text) && done.era === 1 && done.saved === 1, 'the ending hands over to the level 6 card, and the progress is saved', done);

  await samePrograms(page, programs, 'the last stretch and the ending compile no new shader programs');
  await close();
}

async function skipend(browser) {
  const { page, programs, close } = await transitPage(browser, '?test=1&mission=transit&cutscenes=1');
  const skip = await page.evaluate(async () => {
    const sh = window.__sh;
    const j = await sh.jump('l6-outro');
    sh.cinematics.advance(8, { renderNow: false });
    const mid = { current: sh.cinematics.current, era: sh.timeline };
    sh.cinematics.skip();
    sh.cinematics.advance(1.6, { renderNow: false });
    const card = document.querySelector('#end-card').classList.contains('show');
    const era = sh.timeline;
    await sh.jump('l6-outro');
    sh.cinematics.advance(8, { renderNow: false });
    await sh.jump('transit');
    sh.cinematics.advance(2, { renderNow: false });
    return { ok: j.ok, mid, card, era, current: sh.cinematics.current, again: document.querySelector('#end-card').classList.contains('show'), step: __st().stepId };
  });
  check(skip.ok && skip.mid.current === 'l6_outro' && skip.mid.era === 0 && skip.card && skip.era === 1 && skip.current === null && !skip.again && skip.step === 'bay_walk', 'a skip in 2411 ends in 2650 on the card, a restart drops the scene', skip);
  await samePrograms(page, programs, 'skipping and restarting compile no new shader programs');
  await close();
}

async function save(browser) {
  const { page, close } = await transitPage(browser, '?test=1&mission=transit&quality=low');
  const kept = [];
  for (const step of ['drive_a3', 'gate_override']) {
    await page.evaluate((s) => window.__sh.jump(`transit:${s}`), step);
    const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.stepId ?? null, KEY);
    await page.evaluate(() => (window.__old = true));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !window.__old && window.__sh?.ready === true, null, { timeout: 180000 });
    kept.push(await page.evaluate((v) => ({ saved: v, step: window.__sh.mission.state.stepId, driving: window.__sh.mission.state.driving, x: +(window.__sh.player.x - 2000).toFixed(1), era: window.__sh.timeline, launcher: window.__sh.weapon.unlocked.includes('launcher') }), saved));
  }
  const [a, b] = kept;
  check(a.saved === 'drive_a3' && a.step === 'drive_a3' && a.driving && a.x > 900 && a.x < 1080 && a.era === 0 && !a.launcher, 'a reload goes on at the wheel, in the era of the checkpoint', a);
  check(b.saved === 'gate_override' && b.step === 'gate_override' && !b.driving && b.x > 1700 && b.x < 1750 && b.launcher, 'a reload in the control room keeps the Breach-40', b);
  await close();
}

/** Every pixel's brightness, small: { mean, dev, hot }. Runs in the page. */
const LOOK = () => {
  const small = new OffscreenCanvas(160, 90);
  const g = small.getContext('2d', { willReadFrequently: true });
  window.__look = () => {
    g.drawImage(document.getElementById('viewport'), 0, 0, 160, 90);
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
};

async function steps(browser) {
  // By jumping, on purpose: every step has to be loadable on its own, in both eras.
  const { page, programs, close } = await transitPage(browser);
  await page.evaluate(LOOK);
  const seen = await page.evaluate(async () => {
    const sh = window.__sh;
    const list = __st().steps;
    const bad = [];
    const views = [];
    for (const id of list) {
      const r = await sh.jump(`transit:${id}`);
      if (!r.ok || __st().stepId !== id) bad.push([id, r.reason ?? __st().stepId]);
      sh.simulate({}, 0.3);
      const era = sh.timeline;
      views.push({ at: `${id}/${era}`, ...__look() });
      sh.setTimeline(1 - era);
      sh.simulate({}, 0.1);
      views.push({ at: `${id}/${1 - era}`, ...__look() });
      sh.setTimeline(era);
    }
    const info = sh.getRenderInfo();
    return { list, bad, views, calls: info.calls ?? info.drawCalls, tris: info.triangles };
  });
  const want = ['bay_walk', 'bay_board', 'drive_a1', 'drive_a2', 'drive_a3', 'drive_a4', 'gate_stop', 'gate_arm', 'gate_fight', 'gate_override', 'gate_board', 'run_b1', 'run_b2', 'run_b3', 'run_jump', 'overlook'];
  check(seen.list.join() === want.join() && seen.bad.length === 0, 'by jump: all 16 steps load', seen.bad.length ? seen.bad : seen.list.length);
  const off = seen.views.filter((v) => !(v.mean > 12 && v.mean < 190 && v.dev > 10 && v.hot < 0.08));
  check(seen.views.length === 32 && off.length === 0, 'by jump: both eras are exposed at every step, no black and no washout', off.length ? off : { views: seen.views.length, calls: seen.calls, tris: seen.tris });
  await samePrograms(page, programs, 'by jump: no step compiles a new shader program');
  await close();
}

async function leave(browser) {
  const { page, close } = await open(browser, '?test=1&mission=scrubber');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(DRIVE_HELPERS);
  const r = await page.evaluate(async () => {
    const sh = window.__sh;
    const count = () => {
      sh.simulate({}, 0.2);
      const i = sh.getRenderInfo();
      return { id: sh.mission.id, geometries: i.geometries, textures: i.textures, styles: document.querySelectorAll('style').length, nodes: document.querySelectorAll('body *').length, launcher: sh.weapon.unlocked.includes('launcher'), l6: sh.enemies.filter((e) => String(e.groupId).startsWith('l6-')).length, wheel: sh.autodrive({ seconds: 0.1 }).ok, driving: document.getElementById('touch-controls').classList.contains('driving') };
    };
    const go = async (id) => (await sh.jump(id), count());
    // Twice round: the first visit may fill caches that belong to the game, the second must not add anything.
    await go('transit:drive_a1');
    const before = await go('scrubber');
    const in6 = await go('transit:drive_a1');
    const drove = __drive((s) => s.jackal.x > 2200, 15).ok;
    const after = await go('scrubber');
    return { before, in6, drove, after };
  });
  check(r.in6.id === 'transit' && r.in6.wheel && r.drove && r.in6.geometries > r.before.geometries, 'level 6 can be left and loaded again', { in6: r.in6, drove: r.drove });
  check(r.after.id === 'scrubber' && !r.after.wheel && !r.after.launcher && r.after.l6 === 0 && !r.after.driving, 'the level after it has no Jackal, no Breach-40 and none of its soldiers', r.after);
  check(r.after.geometries <= r.before.geometries && r.after.textures <= r.before.textures && r.after.styles <= r.before.styles && r.after.nodes <= r.before.nodes, 'leaving frees its geometry, textures and HUD', { before: r.before, after: r.after });
  await close();
}

async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const { page, close } = await transitPage(browser, '?test=1&mission=transit&quality=high&cutscenes=1', { viewport: { width: 1600, height: 900 } });
  await page.evaluate(() => window.__sh.setQuality('High'));
  const shoot = async (name, fn) => {
    const info = await page.evaluate(fn);
    await page.waitForTimeout(700); // DOM transitions
    const file = path.join(SHOTS_DIR, name);
    await page.screenshot({ path: file, timeout: 90000 });
    // Decode it again and look at the spread of brightness: a blank or broken image fails here.
    const px = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = new OffscreenCanvas(160, 90);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 160, 90);
      const { data } = g.getImageData(0, 0, 160, 90);
      let [sum, sq] = [0, 0];
      for (let i = 0; i < data.length; i += 4) {
        const l = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
        sum += l;
        sq += l * l;
      }
      const n = data.length / 4;
      return { w: img.width, h: img.height, mean: +(sum / n).toFixed(1), dev: +Math.sqrt(sq / n - (sum / n) ** 2).toFixed(1) };
    }, readFileSync(file).toString('base64'));
    check(info.ok && px.w === 1600 && px.h === 900 && px.dev > 8 && px.mean > 16 && px.mean < 190, `shot ${name}`, { ...px, ...info });
  };
  await shoot('l6-1-jackal-bay.png', async () => {
    const sh = window.__sh;
    await sh.jump('transit:bay_board');
    sh.simulate({}, 6, 1 / 60, { renderNow: false }); // the title of the level has gone
    const { x, z } = __st().jackal;
    const [px, pz] = [x - 6.4, z + 4.4];
    sh.teleport(px, 0, pz, Math.atan2(-(x + 0.6 - px), -(z - 0.4 - pz)), 0.0);
    sh.simulate({}, 0.5);
    return { ok: __st().stepId === 'bay_board' && sh.timeline === 1 };
  });
  await shoot('l6-2-spine-now.png', async () => {
    const sh = window.__sh;
    await sh.jump('transit:drive_a2');
    const r = __drive((s) => s.jackal.x > 2800 && s.jackal.x < 2845 && s.jackal.speed > 18 && sh.timeline === 1, 20); // past the first missing span, back in 2650
    sh.simulate({ moveZ: 1 }, 0.05);
    return { ok: r.ok && sh.timeline === 1, ...__brief() };
  });
  await shoot('l6-3-bridge-then.png', async () => {
    const sh = window.__sh;
    await sh.jump('transit:overlook'); // where the jump lands
    sh.simulate({ jump: true }, 6, 1 / 60, { renderNow: false }); // held on the brake until the banner has gone
    const r = __drive((s) => s.jackal.x > 4962 && sh.timeline === 0, 12);
    sh.simulate({ moveZ: 1, moveX: 0.5 }, 0.25);
    return { ok: r.ok && sh.timeline === 0 && sh.cinematics.current == null, ...__brief() };
  });
  await shoot('l6-4-control-weapon.png', async () => {
    const sh = window.__sh;
    await sh.jump('transit:gate_fight');
    sh.simulate({ weapon7: true }, 6, 1 / 60, { renderNow: false }); // the banner has gone
    sh.healPlayer();
    // In the east half, with the guards of the console in front of him.
    sh.teleport(3730.6, 0, 20.6, -Math.PI / 2 + 0.16, 0.0);
    sh.simulate({}, 0.5);
    const foes = sh.enemies.filter((e) => e.active !== false && e.state !== 'DEAD' && e.timeline === sh.timeline).length;
    sh.simulate({ fire: true }, 1 / 60);
    sh.simulate({}, 1 / 30);
    return { ok: foes > 0 && sh.weapon.active === 'launcher', step: __st().stepId, foes };
  });
  await close();
}

const SECTIONS = { lazy, play, shift, crash, wreck, weapon, slots, blockade, keys, keyguns, touch, touchguns, pad, padguns, nextshift, ending, skipend, save, steps, leave, shots };
// Sections share nothing but the browser, so a few can run at a time in it. The ones on real time go alone, at the end.
const REAL_TIME = ['keys', 'keyguns', 'touch', 'touchguns', 'pad', 'padguns'];
const at = process.argv.findIndex((a) => a === '--jobs' || a.startsWith('--jobs='));
const jobs = Math.max(1, Number(at < 0 ? 3 : (process.argv[at].split('=')[1] ?? process.argv[at + 1])) || 1);
if (at >= 0) process.argv.splice(at, process.argv[at].includes('=') ? 1 : 2);
const flag = process.argv.findIndex((a) => a === '--only' || a.startsWith('--only='));
const asked = flag < 0 ? process.argv.slice(2) : (process.argv[flag].split('=')[1] ?? process.argv[flag + 1] ?? '').split(',').filter(Boolean);
const unknown = asked.filter((a) => !(a in SECTIONS));
if (unknown.length || (flag >= 0 && asked.length === 0)) {
  console.error(`No such section: ${unknown.join(', ') || '(none given)'}. There are: ${Object.keys(SECTIONS).join(', ')}`);
  process.exit(2);
}
const names = asked.length ? asked : Object.keys(SECTIONS);
if (!url) ({ url, server } = await startPreview());
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
async function section(name) {
  const mine = { checks: 0 };
  const t0 = performance.now();
  console.log(`-- ${name}`);
  await running.run(mine, async () => {
    try {
      await SECTIONS[name](browser);
      if (mine.checks === 0) check(false, `${name}: checked nothing`);
    } catch (error) {
      // One broken section does not hide the others, but it is a failure, with whatever it did not get to.
      check(false, `${name}: broke off after ${mine.checks} checks`, String(error.message).split('\n').slice(0, 4).join(' / '));
    }
  });
  console.log(`-- ${name}: ${mine.checks} checks in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
try {
  const queue = names.filter((n) => !REAL_TIME.includes(n));
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (queue.length) await section(queue.shift());
  }));
  for (const name of names) if (REAL_TIME.includes(name)) await section(name);
} finally {
  await browser.close();
  server?.kill();
}
check(errors.length === 0, 'no console errors, page errors or failed requests', [...new Set(errors)].slice(0, 8).join(' | '));
console.log(`\n${checks - failures.length} of ${checks} checks passed (${names.join(', ')}).`);
if (failures.length) {
  console.error(`${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('Level 6 verified.');
