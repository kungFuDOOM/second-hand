// Level 7, BULWARK: the title without a byte of it, its lazy load, the whole level played with real commands from the
// roof to the end card (the lance, the sealant, the joints, the Jackal, the climb in 2411, the shift onto a moving deck,
// the core, the ride down, the shift in front of everyone), falls, checkpoints, slot 8 on keyboard, wheel, phone (956x440)
// and pad, both scenes, the way out of the level, no new shader programs, no errors, four review images (l7-*.png, 1600x900).
//
// `node scripts/verify-level7.mjs` runs everything, `--only play,ending` some of it: every section stands alone, in its own
// page (SECTIONS at the end of the file; a wrong name lists them), three at a time in one browser (`--jobs 1`: one by one). Requires `npm run build` first (serves dist, or
// DIST=<dir>). One build and one `vite preview` serve them all: BASE_URL=http://127.0.0.1:<port>/second-hand/.
// Only `play` goes through the level without a jump; the others may jump to where they begin.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { BULWARK_LINES } from '../src/mission/bulwarkLines.js';
import { RELEASED_IDS } from '../src/mission/registry.js';
import { FLIGHTS, GANTRY, LANCE_RACK, ORIGIN_X, STAIRS } from '../src/world/bulwark/layout.js';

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
function check(ok, label, detail = '') {
  checks += 1;
  if (!ok) failures.push(label);
  console.log(`${((performance.now() - began) / 1000).toFixed(0).padStart(4)}s`, ok ? 'PASS' : 'FAIL', label, detail === '' ? '' : `(${typeof detail === 'string' ? detail : JSON.stringify(detail)})`);
}

/** What only level 7 may load. Vite names a chunk after its module. */
const L7_CHUNK = /\/(bulwark|bulwarkLevel|bulwarkAudio|lance|lanceKit)[-.][^/]*js/;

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

/** More of them, for the Bulwark. */
const FIGHT_HELPERS = () => {
  const sh = window.__sh;
  window.__st = () => sh.mission.state;
  /** Turns to a point, does not move. */
  window.__aim = (t) => {
    const p = sh.player;
    const [dx, dy, dz] = [t.x - p.x, t.y - (p.y + 1.65), t.z - p.z];
    sh.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  };
  /** Holds the trigger on something that moves until `done`, or for so long. */
  window.__burn = (at, done, seconds = 20) => {
    let t = 0;
    while (t < seconds && !done()) {
      const target = at();
      if (!target) break;
      const p = sh.player;
      const [dx, dy, dz] = [target.x - p.x, target.y - (p.y + 1.65), target.z - p.z];
      sh.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
      if (Math.round(t * 60) % 15 === 0) sh.healPlayer();
      const w = sh.weapon;
      sh.simulate({ fire: w.ammo > 0, reload: w.ammo === 0 }, 1 / 30, 1 / 60, { renderNow: false });
      t += 1 / 30;
    }
    return { ok: Boolean(done()), t: +t.toFixed(1) };
  };
  window.__brief = () => {
    const s = __st();
    const p = sh.player;
    return { step: s.stepId, era: sh.timeline, x: +(p.x - 6000).toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1), joints: s.bulwark.jointsLeft, bx: +(s.bulwark.x - 6000).toFixed(1), driving: s.driving };
  };
};
async function bulwarkPage(browser, query = '?test=1&mission=bulwark', options) {
  const o = await open(browser, query, options);
  await o.page.evaluate(() => window.__sh.setPaused(true));
  await o.page.evaluate(HELPERS);
  await o.page.evaluate(FIGHT_HELPERS);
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

const X = ORIGIN_X;
const KEY = 'sh-bulwark-checkpoint';
const SEVEN = 'pistol,smg,shotgun,carbine,rail,arc,launcher';
const LOGIC = '?test=1&mission=bulwark&quality=low'; // for what is about rules and not about pictures
const near = (p) => p.short < 0.6;

async function play(browser) {
  const { page, programs, close } = await bulwarkPage(browser);
  const boot = await page.evaluate(() => ({ ...__brief(), id: window.__sh.mission.id, carried: window.__sh.weapon.unlocked.join() }));
  check(boot.id === 'bulwark' && boot.step === 'lance' && boot.era === 1 && boot.y === 6 && boot.carried === SEVEN, '?mission=bulwark starts level 7 on the terrace with seven weapons', boot);

  // 1. The lance, and the sealant off Nell's door with it.
  const a = await page.evaluate((r) => {
    const sh = window.__sh;
    __run(1);
    const leg = __walk(r.x, r.z + 1.6, 6);
    __run(1.6);
    const w = sh.weapon;
    const step = __st().stepId;
    const door = { x: 6013, y: 7.4, z: -33.5 };
    const legs = [leg, __walk(6014.5, -26, 6)];
    // Another gun does nothing to it.
    sh.simulate({ weapon2: true }, 1.2, 1 / 60, { renderNow: false });
    const h0 = __st().plugs.nell;
    __burn(() => door, () => false, 0.6);
    const h1 = __st().plugs.nell;
    sh.simulate({ weapon8: true }, 1.4, 1 / 60, { renderNow: false });
    const burn = __burn(() => door, () => __st().doors.nell, 12);
    return { legs, step, active: w.active, name: w.name, slots: w.unlocked.length, h0, h1, burn, door: __st().doors.nell, after: __brief() };
  }, LANCE_RACK);
  check(a.active === 'lance' && a.name === 'Cinder-8' && a.slots === 8 && a.step === 'door', 'the rack hands over the Cinder-8, slot 8', { active: a.active, name: a.name, slots: a.slots, step: a.step, legs: a.legs });
  check(a.h0 === a.h1 && a.burn.ok && a.after.step === 'commons', "only the lance burns the sealant off Nell's door", { h: [a.h0, a.h1], burn: a.burn, after: a.after });

  // 2. Down to the Commons, and two joints from the ground.
  const b = await page.evaluate((s) => {
    const sh = window.__sh;
    __walk(s.minX - 2, -24, 10);
    __walk(s.maxX + 3, -24, 8);
    __run(0.5);
    const down = __brief();
    const foes = sh.enemies.filter((e) => e.active && e.state !== 'DEAD').length;
    __clear();
    const x0 = __st().bulwark.x;
    __run(2);
    const walked = x0 - __st().bulwark.x;
    // Under it from the north side, where the lance reaches.
    const legs = [];
    const broke = [];
    for (let n = 0; n < 60 && __st().stepId === 'legs'; n++) {
      const bw = __st().bulwark;
      const list = [0, 2, 4].map((i) => ({ i, ...sh.bulwarkJoint(i) })).filter((j) => bw.joints[j.i] > 0);
      const p = sh.player;
      const j = list.sort((u, v) => Math.abs(u.x - p.x) - Math.abs(v.x - p.x))[0];
      if (!j) break;
      if (Math.hypot(p.x - j.x, p.z + 19) > 5) legs.push(__walk(j.x, -19, 3));
      const r = __burn(() => sh.bulwarkJoint(j.i), () => __st().bulwark.joints[j.i] <= 0 || Math.abs(sh.bulwarkJoint(j.i).x - sh.player.x) > 14, 8);
      if (r.ok && __st().bulwark.joints[j.i] <= 0) broke.push(j.i);
      __clear();
    }
    return { down, foes, walked: +walked.toFixed(2), broke, legs: legs.length, after: __brief(), stats: { shots: __st().bulwark.shots } };
  }, STAIRS);
  check(b.down.step === 'legs' && b.down.y < 0.1 && b.foes > 0, 'down the stairs to the Commons, where a squad waits', b.down);
  check(b.walked > 0.4 && b.broke.length === 2 && b.after.step === 'climb', 'the Bulwark walks, and the lance takes two joints from the ground', b);

  // 3. 2411: the stairs, the loft, the customs house, the tower.
  const c = await page.evaluate(({ s, f, g }) => {
    const sh = window.__sh;
    const legs = [__walk(s.maxX + 3, -24, 25)];
    const out = sh.shift({ renderNow: false }).ok;
    __run(0.4);
    const go = (x, z, t = 8) => legs.push(__walk(x, z, t));
    go(s.minX - 1.4, -24);
    const [f1, f2, f3] = f;
    const ends = (q) => (q.axis === 'x' ? [[q.minX - 0.8, (q.minZ + q.maxZ) / 2], [q.maxX + 0.8, (q.minZ + q.maxZ) / 2]] : [[(q.minX + q.maxX) / 2, q.minZ - 0.6], [(q.minX + q.maxX) / 2, q.maxZ + 0.6]]);
    for (const q of [f1, f2, f3]) {
      const [p, r] = ends(q);
      go(...p);
      go(...r);
    }
    const top = __brief();
    go((g.minX + g.maxX) / 2, g.maxZ - 1.2);
    __run(0.3);
    return { legs, out, top, over: __brief(), said: __st().spokenLines };
  }, { s: STAIRS, f: FLIGHTS, g: GANTRY });
  check(c.out && c.legs.every(near) && c.over.step === 'board' && c.over.era === 0 && c.over.y > 14, '2411: up the stairs, over the roofs and out on the gantry', c);

  const d = await page.evaluate(() => {
    const sh = window.__sh;
    __run(1.5);
    const s = sh.shift({ renderNow: false });
    sh.simulate({}, 0.8, 1 / 60, { renderNow: false });
    const on = __brief();
    const rel0 = sh.player.x - __st().bulwark.x;
    const x0 = sh.player.x;
    sh.simulate({}, 2.5, 1 / 60, { renderNow: false });
    return { ok: s.ok, on, riding: __st().bulwark.riding, carried: +(sh.player.x - x0).toFixed(2), slip: +(sh.player.x - __st().bulwark.x - rel0).toFixed(3), y: +(sh.player.y - __st().bulwark.y).toFixed(3) };
  });
  check(d.ok && d.on.step === 'deck' && d.riding, 'a shift off the gantry lands on the moving deck', d);
  check(Math.abs(d.carried) > 0.4 && Math.abs(d.slip) < 0.05 && Math.abs(d.y) < 0.05, 'the deck carries him: he stands still on it while it walks', { carried: d.carried, slip: d.slip, y: d.y });

  // 4. The crew, the last joints, the core.
  const e = await page.evaluate(() => {
    const sh = window.__sh;
    const crew = sh.enemies.filter((q) => q.active && q.state !== 'DEAD').length;
    const broke = [];
    for (let n = 0; n < 24 && __st().stepId === 'deck'; n++) {
      __clear();
      const bw = __st().bulwark;
      const live = bw.joints.map((h, i) => (h > 0 ? { i, ...sh.bulwarkJoint(i) } : null)).filter(Boolean);
      const p = sh.player;
      const j = live.sort((u, v) => Math.hypot(u.x - p.x, u.z - p.z) - Math.hypot(v.x - p.x, v.z - p.z))[0];
      const side = Math.sign(j.z);
      const lane = side * 5.4;
      if (Math.sign(p.z) !== side) __walk(bw.x + 11.5, p.z, 6), __walk(__st().bulwark.x + 11.5, lane, 6);
      __walk(sh.bulwarkJoint(j.i).x, lane, 8);
      const r = __burn(() => sh.bulwarkJoint(j.i), () => __st().bulwark.joints[j.i] <= 0, 12);
      if (r.ok) broke.push(j.i);
    }
    const open = __brief();
    __clear();
    __walk(__st().bulwark.x + 6, 5, 8);
    __walk(__st().bulwark.x + 7, 0, 5);
    const core = __burn(() => ({ x: __st().bulwark.x, y: __st().bulwark.y + 1.5, z: 0 }), () => __st().stepId !== 'core', 30);
    return { crew, broke, open, core, after: __brief(), stats: __st().runStats };
  });
  check(e.crew > 0 && e.broke.length === 4 && e.open.step === 'core', 'on deck: the crew, and the last four joints over the rail', { crew: e.crew, broke: e.broke, open: e.open });
  check(e.core.ok && e.after.step === 'ride', 'the lance burns the core out', { core: e.core, after: e.after });

  // 5. Down with it, on his feet, and what he does at the bottom.
  const f = await page.evaluate(() => {
    const sh = window.__sh;
    const y0 = __st().bulwark.y;
    sh.simulate({}, 2.5, 1 / 60, { renderNow: false });
    const x1 = sh.player.x - __st().bulwark.x;
    sh.simulate({ moveZ: 1 }, 0.6, 1 / 60, { renderNow: false });
    const moved = Math.abs(sh.player.x - __st().bulwark.x - x1);
    const mid = { y: __st().bulwark.y, py: sh.player.y, riding: __st().bulwark.riding, dead: sh.player.dead };
    let t = 3.1;
    while (__st().stepId === 'ride' && t < 16) (sh.simulate({}, 0.25, 1 / 60, { renderNow: false }), (t += 0.25));
    const down = { ...__brief(), state: __st().bulwark.state };
    const p0 = sh.player.x;
    sh.simulate({ moveZ: 1, sprint: true, fire: true }, 1, 1 / 60);
    const walked = sh.player.x - p0;
    const shots = sh.weapon.shotsFired;
    for (let n = 0; n < 24; n++) sh.simulate({}, 1, 1 / 60, { renderNow: false });
    const said = __st().spokenLines;
    sh.simulate({ shift: true }, 0.4, 1 / 60);
    const pressed = { era: sh.timeline, answered: __st().answered };
    for (let n = 0; n < 10 && !document.querySelector('#end-card')?.classList.contains('show'); n++) sh.simulate({}, 1, 1 / 60, { renderNow: false });
    const card = document.querySelector('#end-card');
    return { y0, moved, mid, t, down, walked, said, pressed, shots: sh.weapon.shotsFired - shots, shown: card?.classList.contains('show') ?? false, title: card?.querySelector('[data-k=title]')?.textContent, buttons: [...(card?.querySelectorAll('button') ?? [])].map((q) => q.textContent), saved: JSON.parse(localStorage.getItem('sh-progress') ?? '{}').bulwark ?? null, count: document.getElementById('campaign-count').textContent, cp: localStorage.getItem('sh-bulwark-checkpoint'), stats: __st().runStats };
  });
  check(f.mid.y < f.y0 - 1.5 && f.mid.riding && !f.mid.dead && f.moved > 0.5, 'the ride down is played: it falls, he rides it and can walk', { y0: f.y0, mid: f.mid, moved: f.moved });
  check(f.down.step === 'kneel' && f.down.state === 'down' && f.down.y === 0 && f.t < 14 && f.walked > 0.2 && f.walked < 2.2 && f.shots === 0, 'at the bottom he stands before the guns: a slow walk and no shots', { down: f.down, t: f.t, walked: f.walked });
  check(f.pressed.era === 0 && f.pressed.answered && f.shown && f.title === 'BULWARK', 'the shift key is the answer, and the level ends on its card', { pressed: f.pressed, shown: f.shown, title: f.title, buttons: f.buttons, stats: f.stats });
  check(f.saved?.completions === 1 && f.count === `1 / ${RELEASED_IDS.length}` && f.cp === null, 'the campaign record has mission 7, and its checkpoint is cleared', { saved: f.saved, count: f.count, cp: f.cp });
  const lines = Object.keys(BULWARK_LINES);
  const unsaid = lines.filter((id) => !f.said.includes(id));
  check(lines.length === 15 && unsaid.length === 0, `all ${lines.length} radio lines were spoken, recorded or not`, unsaid);
  await samePrograms(page, programs, 'the whole level compiles no new shader programs');
  await close();
}

async function lazy(browser) {
  const { page, requests, close } = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width: 1280, height: 720 } });
  const title = await page.evaluate(() => ({ overlay: !document.getElementById('play-overlay').classList.contains('hidden'), id: window.__sh.mission.id, options: [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission), pips: document.querySelectorAll('#campaign-progress i').length, count: document.getElementById('campaign-count').textContent }));
  const mine = () => requests.filter((r) => L7_CHUNK.test(r) || /\/l7_[a-z_0-9]+\.mp3/.test(r));
  check(title.overlay && title.id == null && title.options.join() === RELEASED_IDS.join() && title.pips === RELEASED_IDS.length && title.count === `0 / ${RELEASED_IDS.length}`, 'title: released missions, nothing loaded yet', title);
  check(requests.length > 0 && mine().length === 0, 'title loads nothing of level 7', mine());
  await page.evaluate(() => window.__sh.mission.load('transit', { fresh: true }));
  await page.waitForFunction(() => window.__sh.mission.id === 'transit', null, { timeout: 180000 });
  check(mine().length === 0, 'level 6 loads nothing of level 7', mine());
  const seen = await page.evaluate(async () => {
    const texts = new Set();
    const watch = new MutationObserver(() => {
      const m = document.body.innerText.match(/(Commons|lanterns|Bulwark)[^\n]*\.\.\./i);
      if (m) texts.add(m[0]);
    });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    await window.__sh.mission.load('bulwark', { fresh: true });
    watch.disconnect();
    return [...texts];
  });
  await page.waitForFunction(() => window.__sh.mission.id === 'bulwark', null, { timeout: 180000 });
  const now = new Set(requests.filter((r) => L7_CHUNK.test(r)).map((r) => r.match(L7_CHUNK)[1]));
  check(['bulwarkLevel', 'lance'].every((c) => now.has(c)), 'level 7 comes in its own chunks when it is asked for', [...now]);
  check(seen.length > 0, 'the loading card says what it is doing', seen);
  await close();
}

async function drive(browser) {
  const { page, programs, close } = await bulwarkPage(browser, LOGIC);
  // Starts by a jump to the fight in the Commons.
  const r = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('bulwark:legs');
    const j = __st().jackal;
    const at = __walk(j.x, j.z + 1.9, 8);
    __run(0.2);
    const prompt = __st().usePrompt;
    __use();
    const on = __st().driving;
    // Round the north side, his gun on the joints.
    let top = 0;
    let t = 0;
    const n0 = __st().bulwark.jointsLeft;
    while (t < 45 && __st().bulwark.jointsLeft === n0 && __st().driving) {
      const c = __st().jackal;
      const b = __st().bulwark;
      const goal = { x: b.x + 4, z: -19 };
      const want = Math.atan2(-(goal.x - c.x), -(goal.z - c.z));
      const off = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw));
      const far = Math.hypot(goal.x - c.x, goal.z - c.z);
      const near = [0, 2, 4].map((i) => ({ i, ...sh.bulwarkJoint(i) })).filter((q) => b.joints[q.i] > 0).sort((u, v) => Math.abs(u.x - c.x) - Math.abs(v.x - c.x))[0];
      sh.look(Math.atan2(-(near.x - c.x), -(near.z - c.z)), Math.atan2(near.y - c.y - 3, Math.hypot(near.x - c.x, near.z - c.z)));
      sh.healPlayer();
      sh.simulate({ moveZ: far > 7 ? 0.8 : 0, moveX: far > 7 ? Math.max(-1, Math.min(1, -off * 2)) : 0, jump: far <= 7, fire: true }, 0.25, 1 / 60, { renderNow: Math.round(t * 4) % 8 === 0 });
      top = Math.max(top, c.speed);
      t += 0.25;
    }
    const s = __st();
    const broke = s.bulwark.jointsLeft < n0;
    const shift = sh.shift({ renderNow: false });
    const era = sh.timeline;
    sh.simulate({}, 0.3);
    if (shift.ok) sh.shift({ renderNow: false });
    for (let i = 0; i < 20 && __st().driving && __st().jackal.speed > 0.5; i++) sh.simulate({ jump: true }, 0.25, 1 / 60, { renderNow: false });
    __use();
    __run(0.2);
    return { at, prompt, on, top: +top.toFixed(1), t, broke, shots: s.gunnerShots, shift: shift.ok, era, off: !__st().driving, y: sh.player.y };
  });
  check(/Press E/.test(r.prompt ?? '') && r.on && r.top > 6, 'the Jackal: USE takes the wheel, and it drives on the square', r);
  check(r.broke && r.shots > 20, "Okafor's gun breaks a joint while Holt drives", { t: r.t, shots: r.shots });
  check(r.off && Math.abs(r.y) < 0.1, 'USE gets him out again', { off: r.off, y: r.y, shift: r.shift });
  await samePrograms(page, programs, 'driving compiles no new shader programs');
  await close();
}

/** Three ways he could get stuck: out through the edge of the square, dead at the wheel, and out of fuel at Nell's door. */
async function stuck(browser) {
  const { page, close } = await bulwarkPage(browser, LOGIC);
  await page.evaluate(() => {
    const sh = window.__sh;
    window.__board = async () => {
      await sh.jump('bulwark:legs');
      sh.killAllEnemies({ renderNow: false });
      const j = __st().jackal;
      sh.teleport(j.x, 0, j.z + 1.9, 0, 0);
      __run(0.25);
      __use();
      return __st().driving;
    };
    window.__where = () => ({ x: +(sh.player.x - 6000).toFixed(2), y: +sh.player.y.toFixed(2), z: +sh.player.z.toFixed(2), driving: __st().driving, health: sh.player.health });
  });
  // Into the wall in the north-west corner, as a player would, then a stop and out. `west` stays on the open square.
  const exits = await page.evaluate(async () => {
    const sh = window.__sh;
    const out = {};
    for (const [id, cmd] of [['corner', { moveZ: 1, moveX: 1, sprint: true }], ['west', null]]) {
      const on = await __board();
      for (let t = 0; t < (cmd ? 6 : 14); t += 0.25) {
        const c = __st().jackal;
        if (!cmd && c.x < 6003) break;
        // Round the end of the stairs first, then west along the middle.
        const goal = c.z < -14 && c.x > 6040 ? { x: 6052, z: 0 } : { x: 5990, z: 0 };
        const want = Math.atan2(-(goal.x - c.x), -(goal.z - c.z));
        const off = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw));
        sh.healPlayer();
        sh.simulate(cmd ?? { moveZ: 0.8, moveX: Math.max(-1, Math.min(1, -off * 2)) }, 0.25, 1 / 60, { renderNow: false });
      }
      for (let i = 0; i < 20 && __st().driving && Math.abs(__st().jackal.speed) > 0.3; i++) sh.simulate({ jump: true }, 0.1, 1 / 60, { renderNow: false });
      const car = __st().jackal;
      __use();
      const at = __where();
      __run(1);
      out[id] = { on, car: { x: +(car.x - 6000).toFixed(2), z: car.z, hull: car.integrity }, at, later: __where() };
    }
    return out;
  });
  const inside = (p) => !p.driving && p.x > 0.3 && p.x < 129.7 && Math.abs(p.z) < 33.7 && Math.abs(p.y) < 0.1;
  for (const [id, e] of Object.entries(exits)) {
    check(e.on && e.car.x < 5 && inside(e.at) && inside(e.later) && Math.hypot(e.later.x - e.at.x, e.later.z - e.at.z) < 0.5, `out of the Jackal at the edge of the map (${id}): on the ground, in the square, and he stays there`, e);
  }
  const death = await page.evaluate(async () => {
    const sh = window.__sh;
    const on = await __board();
    const before = __st().runStats.deaths;
    sh.damagePlayer(1000, { renderNow: false });
    const hit = { dead: sh.player.dead, driving: __st().driving };
    let t = 0;
    while (t < 4 && sh.player.dead) (sh.simulate({}, 0.1, 1 / 60, { renderNow: false }), (t += 0.1));
    const back = { dead: sh.player.dead, step: __st().stepId, deaths: __st().runStats.deaths - before, t: +t.toFixed(1), ...__where() };
    const x0 = sh.player.x;
    sh.killAllEnemies({ renderNow: false });
    sh.simulate({ moveZ: 1 }, 0.5, 1 / 60, { renderNow: false });
    return { on, hit, back, moved: Math.hypot(sh.player.x - x0, sh.player.z - back.z) };
  });
  check(death.on && death.hit.dead && death.hit.driving && !death.back.dead && !death.back.driving && death.back.health === 100 && death.back.step === 'legs' && death.back.deaths === 1 && death.back.t < 2 && death.moved > 0.5, 'killed at the wheel: the same respawn as on foot, and he can walk', death);
  const fuel = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('bulwark:door');
    const drain = () => {
      sh.simulate({ weapon8: true }, 1.2, 1 / 60, { renderNow: false });
      sh.look(Math.PI, 0.9); // away from the door
      for (let t = 0; t < 60 && (sh.weapon.ammo > 0 || sh.weapon.reserve > 0); t += 0.5) sh.simulate({ fire: sh.weapon.ammo > 0, reload: sh.weapon.ammo === 0 }, 0.5, 1 / 60, { renderNow: false });
      return sh.weapon.ammo + sh.weapon.reserve;
    };
    const locker = () => (sh.teleport(6028, 6, -31.4, 0, 0), sh.simulate({}, 0.1, 1 / 60, { renderNow: false }), __st().cachesUsed.terrace);
    const first = drain();
    const took = locker();
    const second = drain();
    sh.teleport(6013, 6, -27.5, 0, 0);
    sh.simulate({ weapon2: true }, 1.2, 1 / 60, { renderNow: false }); // a gun with rounds in hand
    sh.simulate({}, 4, 1 / 60, { renderNow: false });
    const open = !__st().cachesUsed.terrace;
    const again = locker();
    sh.teleport(6013, 6, -29.5, 0, 0);
    sh.simulate({ weapon8: true }, 1.2, 1 / 60, { renderNow: false });
    const burnt = __burn(() => ({ x: 6013, y: 7.4, z: -33.2 }), () => __st().stepId !== 'door', 30);
    return { first, took, second, open, again, burnt, step: __st().stepId };
  });
  check(fuel.first === 0 && fuel.took && fuel.second === 0 && fuel.open && fuel.again && fuel.burnt.ok && fuel.step === 'commons', "Nell's door: lance and locker spent on nothing, the locker opens again and the door burns", fuel);
  await close();
}

async function hazard(browser) {
  const { page, programs, close } = await bulwarkPage(browser, LOGIC);
  // Starts by jumps: the cannon on open ground, then the deck.
  const c = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('bulwark:legs');
    __clear();
    sh.teleport(6070, 0, -3, -Math.PI / 2, 0);
    const wait = (until, s) => { let t = 0; while (t < s && !until()) (sh.simulate({}, 1 / 30, 1 / 60, { renderNow: false }), (t += 1 / 30)); return +t.toFixed(2); };
    wait(() => __st().bulwark.charging, 14);
    sh.killAllEnemies({ renderNow: false });
    sh.healPlayer();
    const armor0 = sh.player.armor ?? 0;
    const told = wait(() => !__st().bulwark.charging, 3);
    sh.simulate({}, 0.1);
    wait(() => !__st().bulwark.ring, 2);
    const stood = sh.player.health + (sh.player.armor ?? 0) - 100 - armor0;
    wait(() => __st().bulwark.charging, 14);
    sh.killAllEnemies({ renderNow: false });
    sh.healPlayer();
    const a1 = sh.player.armor ?? 0;
    // The ring leads who runs. Once it stops it stays where it is: he turns round and is out of it.
    let t = 0;
    let way = 1;
    let was = null;
    while (__st().bulwark.ring && t < 4) {
      const { ring } = __st().bulwark;
      if (t > 0.5 && was && ring.x === was.x && ring.z === was.z) way = -1;
      was = ring;
      sh.simulate({ moveX: way }, 1 / 30, 1 / 60, { renderNow: false });
      t += 1 / 30;
    }
    return { told, stood, ran: sh.player.health + (sh.player.armor ?? 0) - 100 - a1, shots: __st().bulwark.shots };
  });
  check(c.told > 1.2 && c.stood < -15, 'the sealant cannon warns for more than a second, and hurts who stands still', c);
  check(c.ran === 0, 'who leaves the ring is not hit', c);
  const f = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('bulwark:deck');
    __clear();
    __run(0.3);
    const h0 = sh.player.health;
    const s = sh.shift({ renderNow: false });
    let t = 0;
    while (t < 5 && !__st().falls) (sh.simulate({}, 0.05, 1 / 60, { renderNow: false }), (t += 0.05));
    sh.simulate({}, 0.3);
    return { ok: s.ok, falls: __st().falls, era: sh.timeline, riding: __st().bulwark.riding, dead: sh.player.dead, hurt: h0 - sh.player.health, t };
  });
  check(f.ok && f.falls === 1 && f.era === 1 && f.riding && !f.dead, 'a shift off the deck into the air of 2411 ends back on deck, not in a restart', f);
  await samePrograms(page, programs, 'sealant and falls compile no new shader programs');
  await close();
}

async function weapon(browser) {
  const { page, programs, close } = await bulwarkPage(browser, LOGIC);
  const gun = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('bulwark:legs');
    const swap = [];
    for (const cmd of [...'12345678'].map((n) => ({ [`weapon${n}`]: true })).concat([{ weaponNext: true }, { weaponPrev: true }])) {
      sh.simulate(cmd, 1.2);
      sh.healPlayer();
      swap.push(sh.weapon.active);
    }
    const drawn = { ...sh.weapon };
    const foe = sh.enemies.find((e) => e.active && e.state !== 'DEAD');
    const pos = (e) => e.pos ?? e.position ?? e;
    const p = pos(foe);
    sh.teleport(p.x - 7, 0, p.z, -Math.PI / 2, 0);
    const h0 = foe.health;
    const get = () => sh.enemies.find((e) => e.id === foe.id);
    const hit = __burn(() => { const q = pos(get()); return { x: q.x, y: q.y + 1.1, z: q.z }; }, () => get().state === 'DEAD' || get().health <= 0, 8);
    __clear();
    for (let i = 0; i < 60 && sh.weapon.ammo > 0; i++) (sh.simulate({ fire: true }, 0.25, 1 / 60, { renderNow: false }), sh.healPlayer());
    const empty = sh.weapon.ammo;
    sh.simulate({ reload: true }, 5, 1 / 60, { renderNow: false });
    return { swap: swap.join(), drawn, h0, hit, empty, loaded: sh.weapon.ammo, hud: document.getElementById('hud').innerText };
  });
  check(gun.swap === `${SEVEN},lance,pistol,lance`, 'all eight slots: 1 to 8, next and previous', gun.swap);
  check(gun.drawn.name === 'Cinder-8' && /CINDER/i.test(gun.hud) && gun.hit.ok, 'the Cinder-8 burns a trooper down, and the HUD names it', { hit: gun.hit, health: gun.h0 });
  check(gun.drawn.ammo === 100 && gun.empty === 0 && gun.loaded === 100, 'a canister of a hundred, emptied and changed', { drawn: gun.drawn.ammo, empty: gun.empty, loaded: gun.loaded });
  await samePrograms(page, programs, 'drawing and firing all eight weapons compiles no new shader programs');
  await close();
}

const inPlay = (page) => page.waitForFunction(() => window.__sh.mission.id === 'bulwark' && window.__sh.getState().playing, null, { timeout: 180000 });
/** Waits on the page's own loop. False, not an exception, when it does not happen: the check says what was there. */
const until = (page, fn, arg = null, timeout = 45000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const drawn = async (page, want) => {
  await until(page, (w) => window.__sh.weapon.active === w && window.__sh.weapon.state === 'IDLE', want, 30000);
  return page.evaluate(() => window.__sh.weapon.active);
};
/** The last beat with nobody shooting, so that slow frames do not kill him: the fight without its soldiers. */
const calm = (page, step) => page.evaluate(async (id) => {
  await window.__sh.jump(`bulwark:${id}`);
  window.__sh.killAllEnemies();
}, step);

async function keys(browser) {
  // Real key and wheel events, and the game's own loop.
  const { page, close } = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width: 640, height: 360 } });
  await page.mouse.click(320, 350);
  await page.keyboard.press('7');
  const sel = await page.evaluate(() => document.querySelector('#mission-select [aria-checked=true]').dataset.mission);
  await page.keyboard.press('Enter');
  await inPlay(page);
  check(sel === 'bulwark', 'title: 7 and Enter start mission 7', sel);
  await calm(page, 'door');
  const got = [];
  for (const [key, want] of [['8', 'lance'], ['1', 'pistol'], ['8', 'lance']]) {
    await page.keyboard.press(`Digit${key}`);
    got.push(await drawn(page, want));
  }
  for (const [dy, want] of [[120, 'pistol'], [-120, 'lance'], [-120, 'launcher']]) {
    await page.mouse.wheel(0, dy);
    got.push(await drawn(page, want));
  }
  check(got.join() === 'lance,pistol,lance,pistol,lance,launcher', 'keyboard and wheel: 8 draws the lance, the wheel passes it both ways', got);
  // The last beat: hands empty, and Q is the answer.
  await page.evaluate(() => window.__sh.jump('bulwark:kneel'));
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyQ');
  const answered = await until(page, () => window.__sh.mission.state.answered && window.__sh.timeline === 0);
  check(answered, 'keyboard: Q answers Garrick');
  await close();
}

async function touch(browser) {
  // iPhone 17 Pro Max on its side.
  const [width, height] = [956, 440];
  const { page, close } = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width, height }, hasTouch: true, isMobile: true });
  const boxes = await page.evaluate(() => ['sealing', 'scrubber', 'spine', 'harbour', 'recovery', 'transit', 'bulwark'].map((m) => `[data-mission=${m}]`).concat('#play-cta', '#settings-toggle').map((s) => {
    const r = document.querySelector(`#play-overlay ${s}`).getBoundingClientRect();
    return [s, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
  }));
  check(boxes.every(([, l, t, r, b]) => r > l && b > t && l >= 0 && t >= 0 && r <= width && b <= height) && (RELEASED_IDS.length > 7 || new Set(boxes.slice(0, RELEASED_IDS.length).map((q) => q[2])).size === 1), `title: released missions fit at ${width}x${height}`, boxes);
  await page.tap('#play-overlay');
  await page.tap('[data-mission=bulwark]');
  await page.tap('#play-cta');
  await inPlay(page);
  await calm(page, 'door');
  const mid = (selector) => page.evaluate((q) => { const el = [...document.querySelectorAll(q)].find((n) => n.getBoundingClientRect().width > 0); const r = el.getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; }, selector);
  const tap = async (selector) => { const p = await mid(selector); await page.touchscreen.tap(p.x, p.y); };
  const cycle = [];
  for (let n = 0; n < 9 && cycle.at(-1) !== 'lance'; n++) {
    const was = await page.evaluate(() => window.__sh.weapon.active);
    await tap('.touch-btn-swap');
    await until(page, (w) => window.__sh.weapon.active !== w && window.__sh.weapon.state === 'IDLE', was, 30000);
    cycle.push(await page.evaluate(() => window.__sh.weapon.active));
  }
  const cdp = await page.context().newCDPSession(page);
  const fire = await mid('.touch-btn-fire');
  const ammo = await page.evaluate(() => window.__sh.weapon.ammo);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...fire, id: 0 }] });
  const burns = await until(page, (n) => window.__sh.weapon.ammo < n - 5, ammo, 30000);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(cycle.at(-1) === 'lance' && burns, 'phone: SWAP reaches the Cinder-8 and holding FIRE keeps it burning', { cycle, burns });
  // USE at the Jackal, then the last beat.
  await calm(page, 'legs');
  await page.evaluate(() => { const { jackal: j } = window.__sh.mission.state; window.__sh.teleport(j.x, 0, j.z + 1.9, 0, 0); });
  const offered = await until(page, () => /Jackal/.test(window.__sh.mission.state.usePrompt ?? ''), null, 15000);
  await page.waitForTimeout(300);
  await tap('.touch-btn-use');
  const drives = await until(page, () => window.__sh.mission.state.driving && document.getElementById('touch-controls').classList.contains('driving'), null, 15000);
  check(offered && drives, 'phone: USE takes the wheel of the Jackal', { offered, drives });
  await page.evaluate(() => window.__sh.jump('bulwark:kneel'));
  await page.waitForTimeout(500);
  await tap('.touch-btn-shift');
  check(await until(page, () => window.__sh.mission.state.answered), 'phone: SHIFT answers Garrick');
  await close();
}

/** The phone's HUD in play: music and pause under real taps, SETTINGS only where it can be seen, radio lines clear of the banner. */
async function phone(browser) {
  for (const mission of ['bulwark', 'transit']) {
    const { page, close } = await open(browser, `?mission=${mission}&nocutscenes=1&quality=low`, { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true });
    const tap = async (selector) => {
      const b = await page.locator(selector).first().boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    const settings = async () => {
      await tap('#settings-toggle');
      const opened = await until(page, () => window.__sh.hud.settingsOpen === true, null, 10000);
      if (opened) await tap('#settings-close');
      return opened && until(page, () => window.__sh.hud.settingsOpen === false, null, 10000);
    };
    const playing = (want) => until(page, (w) => window.__sh.getState().playing === w && document.getElementById('play-overlay').classList.contains('hidden') === w, want, 15000);
    const title = await settings();
    await tap('#play-cta'); // the sound
    await tap('#play-cta');
    const began = await playing(true);
    await page.evaluate(() => window.__sh.killAllEnemies());
    const owner = await page.evaluate(() => ['.touch-btn-mute', '.touch-btn-pause'].map((s) => {
      const el = document.querySelector(s);
      const r = el.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return el.contains(at) ? s : at?.id || at?.className || 'nothing';
    }));
    const isOff = (w) => document.querySelector('.touch-btn-mute').classList.contains('off') === w;
    await tap('.touch-btn-mute');
    const off = await until(page, isOff, true, 10000);
    await tap('.touch-btn-mute');
    const on = await until(page, isOff, false, 10000);
    const quiet = await page.evaluate(() => !window.__sh.hud.settingsOpen && window.__sh.getState().playing);
    await tap('.touch-btn-pause');
    const paused = await playing(false);
    const inPause = paused && (await settings());
    await tap('#play-cta');
    const resumed = await playing(true);
    const got = { title, began, owner, off, on, quiet, paused, inPause, resumed };
    check(owner.join() === '.touch-btn-mute,.touch-btn-pause' && Object.values(got).every(Boolean), `phone, ${mission}: music and pause take their own taps in play, SETTINGS opens from the title and the pause screen`, got);
    if (mission === 'bulwark') await radioClear(page);
    await close();
  }
}
/** The longest banner and radio lines of the level together, at three phone sizes, with and without a found weapon. */
async function radioClear(page) {
  await page.evaluate(() => window.__sh.setPaused(true));
  const said = ['l7_ines_tower', 'l7_okafor_legs'].map((id) => [BULWARK_LINES[id].speaker, BULWARK_LINES[id].text]);
  for (const [width, height] of [[956, 440], [932, 430], [844, 390]]) {
    await page.setViewportSize({ width, height });
    for (const found of [false, true]) {
      const r = await page.evaluate(async ([lines, unlock]) => {
        document.getElementById('hud-radio').replaceChildren();
        window.__sh.hudShow({ banner: ['TIER 3 COMMONS', 'BREAK TWO OF ITS SIX JOINTS', 60], radio: lines, hint: 'Tap USE to drive the Jackal' });
        document.getElementById('hud').classList.toggle('has-unlock', unlock);
        // The lines slide in and the banner moves: measure where they come to rest.
        await new Promise((done) => setTimeout(done, 100));
        const moving = document.getElementById('hud').getAnimations({ subtree: true }).filter((a) => Number.isFinite(a.effect.getComputedTiming().endTime));
        await Promise.all(moving.map((a) => a.finished.catch(() => {})));
        const box = (el, inner = false) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const q = (inner ? range : el).getBoundingClientRect();
          return { l: q.left, t: q.top, r: q.right, b: q.bottom };
        };
        const all = (s, inner) => [...document.querySelectorAll(s)].filter((el) => el.getBoundingClientRect().width > 1).map((el) => [s, box(el, inner)]);
        const radio = all('.hud-radio-line').map(([, b]) => b);
        const others = [...all('.hud-banner-title', true), ...all('.hud-banner-sub', true), ...all('.hud-hint'), ...all('.hud-objective'), ...all('.hud-vitals'), ...all('.touch-btn'), ...all('.touch-hint')];
        const hits = radio.flatMap((a) => others.filter(([, b]) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b).map(([s]) => s));
        const centre = radio.some((a) => a.r > innerWidth / 2 - 24 || a.b > innerHeight);
        return { lines: radio.length, hits, centre, gap: Math.round(Math.min(...radio.map((a) => a.t)) - Math.max(...others.slice(0, 2).map(([, b]) => b.b))) };
      }, [said, found]);
      check(r.lines === (found ? 1 : 2) && r.hits.length === 0 && !r.centre && r.gap >= 4, `phone ${width}x${height}${found ? ', a weapon just found' : ''}: radio lines clear of the banner, the prompt and the buttons`, r);
    }
  }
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
  for (let i = 0; i < 6; i++) await press(15);
  const sel = await page.evaluate(() => document.querySelector('#mission-select [aria-checked=true]').dataset.mission);
  await press(0);
  await inPlay(page);
  check(sel === 'bulwark', 'title: d-pad chooses mission 7, A plays', sel);
  await calm(page, 'door');
  await page.evaluate(() => window.__sh.simulate({ weapon2: true }, 1.4));
  const got = [];
  for (const want of ['pistol', 'lance']) {
    await press(14);
    got.push(await drawn(page, want));
  }
  const ammo = await page.evaluate(() => window.__sh.weapon.ammo);
  await set({ 7: 1 });
  const burns = await until(page, (n) => window.__sh.weapon.ammo < n - 5, ammo, 30000);
  await set({});
  check(got.join() === 'pistol,lance' && burns, 'pad: d-pad left goes round to the lance and RT keeps it burning', { got, burns });
  await page.evaluate(() => window.__sh.jump('bulwark:kneel'));
  await page.waitForTimeout(400);
  await press(3);
  check(await until(page, () => window.__sh.mission.state.answered), 'pad: Y answers Garrick');
  await close();
}

const cine = (page) => page.evaluate(() => { const c = window.__sh.cinematics.getState?.() ?? window.__sh.cinematics.state; return { current: c.current, elapsed: c.elapsed, duration: c.duration, subtitle: c.subtitle, era: window.__sh.timeline }; });
/** Plays the running scene to just before its end: who spoke, when the era changed, and whether anything was black or blown out. */
async function watch(page, id) {
  await page.evaluate(LOOK);
  const first = await cine(page);
  const board = process.env.STORYBOARD_DIR;
  if (board) mkdirSync(board, { recursive: true });
  const speakers = new Set();
  const eras = [];
  const dull = [];
  let early = false;
  for (let t = 0.8; t < (first.duration ?? 0) - 0.1; t += 0.8) {
    const from = await cine(page);
    await page.evaluate((d) => window.__sh.cinematics.advance(d, { renderNow: true }), Math.max(0.01, t - from.elapsed));
    const c = await cine(page);
    if (c.subtitle) speakers.add(c.subtitle.speaker);
    if (eras.at(-1)?.era !== c.era) eras.push({ era: c.era, t: +c.elapsed.toFixed(1) });
    early ||= c.current !== id;
    const look = await page.evaluate(() => window.__look());
    if (look.mean < 5 || look.hot > 0.12) dull.push({ t: +t.toFixed(1), ...look });
    if (board) await page.screenshot({ path: path.join(board, `${id}-${t.toFixed(1).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 80 });
  }
  return { duration: first.duration, speakers: [...speakers], eras, early, dull };
}

async function nextshift(browser) {
  const { page, close } = await open(browser, '?test=1&mission=transit&cutscenes=1');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  await page.evaluate(FIGHT_HELPERS);
  // Level 6's ending, skipped, its card, the button into level 7, and the scene it opens with.
  const l6 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('l6-outro');
    sh.cinematics.advance(1, { renderNow: false });
    sh.cinematics.skip();
    sh.cinematics.advance(1.6, { renderNow: false });
    const card = document.querySelector('#end-card');
    return { shown: card?.classList.contains('show'), title: card?.querySelector('[data-k=title]')?.textContent, primary: card?.querySelector('.ec-primary')?.textContent };
  });
  check(l6.shown && l6.title === 'TRANSIT SPINE' && l6.primary === 'Next shift: Bulwark', 'level 6 end card offers Bulwark', l6);
  await page.waitForTimeout(900);
  await page.click('#end-card .ec-primary');
  await page.waitForFunction(() => window.__sh.mission.id === 'bulwark', null, { timeout: 180000 });
  const programs = await page.evaluate(() => ((window.__programs = window.__sh.getPrograms()), window.__sh.programCount));
  const s = await cine(page);
  check(s.current === 'l7_intro' && s.duration >= 30 && s.duration <= 45 && s.era === 0, 'Next shift opens level 7 with Lantern Night, in 2411', s);
  const w = await watch(page, 'l7_intro');
  check(!w.early && w.speakers.length >= 2 && w.dull.length === 0, 'Lantern Night runs to its end, spoken and lit', w);
  check(w.eras.length === 2 && w.eras[0].era === 0 && w.eras[1].era === 1, 'it starts in 2411 and ends in 2650', w.eras);
  const after = await page.evaluate(() => {
    window.__sh.cinematics.advance(1.6, { renderNow: true });
    __run(0.5);
    return { current: window.__sh.cinematics.current, ...__brief(), present: __st().bulwark.present, groups: [...new Set(window.__sh.enemies.filter((e) => e.active).map((e) => e.groupId))] };
  });
  check(after.current === null && after.step === 'lance' && after.era === 1 && after.y === 6 && after.present && after.groups.every((g) => String(g).startsWith('l7-')), 'and hands over on the terrace, with the Bulwark in the square', after);
  await samePrograms(page, programs, 'the opening compiles no new shader programs');
  await close();
}

async function ending(browser) {
  const { page, programs, close } = await bulwarkPage(browser, '?test=1&mission=bulwark&cutscenes=1');
  // Starts by a jump to the stand. The shift press is a real one, and the scene takes over from there.
  const into = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('bulwark:kneel');
    __run(3);
    sh.simulate({ shift: true }, 0.2);
    const era = sh.timeline;
    for (let t = 0; t < 6 && !sh.cinematics.current; t += 0.25) sh.simulate({}, 0.25);
    return { era, scene: sh.cinematics.current };
  });
  check(into.era === 0 && into.scene === 'l7_outro', 'the shift in front of everyone plays the ending', into);
  const w = await watch(page, 'l7_outro');
  check(!w.early && w.duration >= 30 && w.duration <= 45 && ['GARRICK', 'OKAFOR'].every((n) => w.speakers.some((s) => s.includes(n))) && w.dull.length === 0, 'In Front of Everyone runs to its end, spoken and lit', w);
  check(w.eras.length === 2 && w.eras[0].era === 0 && w.eras[1].era === 1, 'he is gone in 2411, and comes back in 2650', w.eras);
  const done = await page.evaluate(() => {
    window.__sh.cinematics.advance(2, { renderNow: true });
    const card = document.querySelector('#end-card');
    return { current: window.__sh.cinematics.current, card: card.classList.contains('show'), title: card.querySelector('[data-k=title]').textContent, era: window.__sh.timeline, saved: JSON.parse(localStorage.getItem('sh-progress') ?? '{}').bulwark?.completions };
  });
  check(done.current === null && done.card && done.title === 'BULWARK' && done.era === 1 && done.saved === 1, 'the ending hands over to the level 7 card, and the progress is saved', done);
  const skip = await page.evaluate(async () => {
    const sh = window.__sh;
    const j = await sh.jump('l7-outro');
    sh.cinematics.advance(2, { renderNow: false });
    const mid = { current: sh.cinematics.current, era: sh.timeline };
    sh.cinematics.skip();
    sh.cinematics.advance(1.6, { renderNow: false });
    const card = document.querySelector('#end-card').classList.contains('show');
    const era = sh.timeline;
    await sh.jump('l7-outro');
    sh.cinematics.advance(2, { renderNow: false });
    await sh.jump('bulwark:legs');
    sh.cinematics.advance(2, { renderNow: false });
    return { ok: j.ok, mid, card, era, current: sh.cinematics.current, again: document.querySelector('#end-card').classList.contains('show'), step: __st().stepId };
  });
  check(skip.ok && skip.mid.era === 0 && skip.card && skip.era === 1 && skip.current === null && !skip.again && skip.step === 'legs', 'a skip in 2411 ends in 2650 on the card, a restart drops the scene', skip);
  await samePrograms(page, programs, 'the ending compiles no new shader programs');
  await close();
}

async function save(browser) {
  const { page, close } = await bulwarkPage(browser, '?test=1&mission=bulwark&quality=low');
  const kept = [];
  for (const step of ['board', 'core']) {
    await page.evaluate((s) => window.__sh.jump(`bulwark:${s}`), step);
    const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.stepId ?? null, KEY);
    await page.evaluate(() => (window.__old = true));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !window.__old && window.__sh?.ready === true, null, { timeout: 180000 });
    kept.push(await page.evaluate((v) => ({ saved: v, step: window.__sh.mission.state.stepId, y: +window.__sh.player.y.toFixed(1), era: window.__sh.timeline, joints: window.__sh.mission.state.bulwark.jointsLeft, open: window.__sh.mission.state.bulwark.coreOpen, lance: window.__sh.weapon.unlocked.includes('lance') }), saved));
  }
  const [a, b] = kept;
  check(a.saved === 'board' && a.step === 'board' && a.era === 0 && a.y > 14 && a.joints === 4 && a.lance, 'a reload goes on at the top of the tower, in 2411, with the lance', a);
  check(b.saved === 'core' && b.step === 'core' && b.era === 1 && b.y > 11 && b.joints === 0 && b.open, 'a reload on deck goes on there, the core open', b);
  await close();
}

/** Every pixel's brightness, small: { mean, dev, hot }. Runs in the page. */
const LOOK = () => {
  const small = new OffscreenCanvas(160, 90);
  const g = small.getContext('2d', { willReadFrequently: true });
  window.__look = (from = document.getElementById('viewport')) => {
    g.drawImage(from, 0, 0, 160, 90);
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
  // By jumping, on purpose: every step has to be loadable on its own, in both eras, and on the Low tier.
  const { page, programs, close } = await bulwarkPage(browser);
  await page.evaluate(LOOK);
  const all = () => page.evaluate(async () => {
    const sh = window.__sh;
    const list = __st().steps;
    const bad = [];
    const views = [];
    let most = { calls: 0 };
    for (const id of list) {
      const r = await sh.jump(`bulwark:${id}`);
      if (!r.ok || __st().stepId !== id) bad.push([id, r.reason ?? __st().stepId]);
      sh.simulate({}, 0.3);
      const era = sh.timeline;
      for (const e of [era, 1 - era]) {
        sh.setTimeline(e);
        sh.simulate({}, 1 / 60);
        views.push({ at: `${id}/${e}`, ...__look() });
        const i = sh.getRenderInfo();
        if ((i.calls ?? i.drawCalls) > most.calls) most = { at: `${id}/${e}`, calls: i.calls ?? i.drawCalls, tris: i.triangles };
      }
      sh.setTimeline(era);
    }
    return { list, bad, views, most };
  });
  const seen = await all();
  const want = ['lance', 'door', 'commons', 'legs', 'climb', 'board', 'deck', 'core', 'ride', 'kneel'];
  check(seen.list.join() === want.join() && seen.bad.length === 0, 'by jump: all 10 steps load', seen.bad.length ? seen.bad : seen.list.length);
  const dull = (s) => s.views.filter((v) => !(v.mean > 12 && v.mean < 190 && v.dev > 10 && v.hot < 0.08));
  check(seen.views.length === 20 && dull(seen).length === 0, 'by jump: both eras are exposed at every step, no black and no washout', dull(seen).length ? dull(seen) : seen.most);
  await samePrograms(page, programs, 'by jump: no step compiles a new shader program');
  await page.evaluate(() => window.__sh.setQuality('Low'));
  const low = await all();
  check(low.bad.length === 0 && dull(low).length === 0, 'Low: every step loads and is exposed too', dull(low).length ? dull(low) : low.most);
  await close();
}

async function leave(browser) {
  const { page, close } = await open(browser, '?test=1&mission=scrubber');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  await page.evaluate(FIGHT_HELPERS);
  const r = await page.evaluate(async () => {
    const sh = window.__sh;
    const count = () => {
      sh.simulate({}, 0.2);
      const i = sh.getRenderInfo();
      return { id: sh.mission.id, geometries: i.geometries, textures: i.textures, styles: document.querySelectorAll('style').length, nodes: document.querySelectorAll('body *').length, lance: sh.weapon.unlocked.includes('lance'), l7: sh.enemies.filter((e) => String(e.groupId).startsWith('l7-')).length, driving: document.getElementById('touch-controls').classList.contains('driving') };
    };
    const go = async (id) => (await sh.jump(id), count());
    // Twice round: the first visit may fill caches that belong to the game, the second must not add anything.
    await go('bulwark:legs');
    await go('bulwark:deck');
    const before = await go('scrubber');
    await go('bulwark:legs');
    const in7 = await go('bulwark:deck');
    __run(1);
    const after = await go('scrubber');
    return { before, in7, after };
  });
  check(r.in7.id === 'bulwark' && r.in7.lance && r.in7.geometries > r.before.geometries, 'level 7 can be left and loaded again', r.in7);
  check(r.after.id === 'scrubber' && !r.after.lance && r.after.l7 === 0 && !r.after.driving, 'the level after it has no lance and none of its soldiers', r.after);
  check(r.after.geometries <= r.before.geometries && r.after.textures <= r.before.textures && r.after.styles <= r.before.styles && r.after.nodes <= r.before.nodes, 'leaving frees its geometry, textures and HUD', { before: r.before, after: r.after });
  await close();
}

async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const { page, close } = await bulwarkPage(browser, '?test=1&mission=bulwark&quality=high', { viewport: { width: 1600, height: 900 } });
  await page.evaluate(() => window.__sh.setQuality('High'));
  await page.evaluate(LOOK);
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
      return { w: img.width, h: img.height, ...window.__look(img) };
    }, readFileSync(file).toString('base64'));
    check(info.ok && px.w === 1600 && px.h === 900 && px.dev > 8 && px.mean > 16 && px.mean < 190 && px.hot < 0.08, `shot ${name}`, { ...px, ...info });
  };
  /** Jumps, lets the banner go, stands somewhere and looks at a point. */
  await page.evaluate(() => {
    window.__stage = async (step, era, at, wait = 6) => {
      const sh = window.__sh;
      await sh.jump(`bulwark:${step}`);
      if (sh.cinematics.current) (sh.cinematics.skip(), sh.cinematics.advance(1.6, { renderNow: false }));
      if (sh.timeline !== era) sh.setTimeline(era);
      const stand = () => {
        const { from, to } = at();
        const [x, y, z] = from;
        sh.teleport(x, y, z, Math.atan2(-(to[0] - x), -(to[2] - z)), Math.atan2(to[1] - y - 1.65, Math.hypot(to[0] - x, to[2] - z)));
        sh.healPlayer();
      };
      stand();
      sh.simulate({}, wait, 1 / 60, { renderNow: false });
      stand();
    };
    window.__place = (from, to) => () => ({ from: [6000 + from[0], from[1], from[2]], to: [6000 + to[0], to[1], to[2]] });
    /** On the deck, measured from the middle of it: the Bulwark walks, so this is asked again each time. */
    window.__aboard = (from, to) => () => {
      const b = __st().bulwark;
      return { from: [b.x + from[0], b.y, from[1]], to: [b.x + to[0], b.y + to[1], to[2]] };
    };
  });
  await shoot('l7-1-lantern-festival.png', async () => {
    const sh = window.__sh;
    await __stage('climb', 0, __place([33.4, 6, -21.6], [58, 6.5, 0]));
    sh.simulate({}, 0.6);
    return { ok: sh.timeline === 0 };
  });
  await shoot('l7-2-bulwark-commons.png', async () => {
    const sh = window.__sh;
    await __stage('legs', 1, __place([66, 0, -23], [84, 9, -2]), 3);
    sh.simulate({ weapon8: true }, 1.3, 1 / 60, { renderNow: false });
    sh.healPlayer();
    sh.simulate({}, 0.1);
    return { ok: sh.timeline === 1 && __st().bulwark.present, bx: __st().bulwark.x - 6000 };
  });
  await shoot('l7-3-deck-boarding.png', async () => {
    const sh = window.__sh;
    await __stage('deck', 1, __aboard([9.6, 4.6], [0, 1.45, 0.3]), 3);
    sh.simulate({}, 0.35);
    return { ok: __st().bulwark.riding, foes: sh.enemies.filter((e) => e.active && e.state !== 'DEAD').length };
  });
  await shoot('l7-4-weapon-or-outro.png', async () => {
    const sh = window.__sh;
    await __stage('core', 1, __aboard([6.2, 2.2], [0, 1.45, 0.1]), 6);
    sh.simulate({ weapon8: true }, 1.4, 1 / 60, { renderNow: false });
    sh.healPlayer();
    sh.simulate({ fire: true }, 0.9);
    return { ok: sh.weapon.active === 'lance' && __st().bulwark.core < 3600, core: __st().bulwark.core };
  });
  await close();
}

const SECTIONS = { play, lazy, drive, hazard, weapon, nextshift, ending, save, steps, leave, shots, stuck, keys, touch, phone, pad };
/** `--name value` or `--name=value`, or null. */
const option = (name) => {
  const at = process.argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  return at < 0 ? null : (process.argv[at].split('=')[1] ?? process.argv[at + 1] ?? '');
};
const only = option('only');
const names = only === null ? Object.keys(SECTIONS) : only.split(',').filter(Boolean);
const unknown = names.filter((a) => !(a in SECTIONS));
if (unknown.length || names.length === 0) {
  console.error(`No such section: ${unknown.join(', ') || '(none given)'}. There are: ${Object.keys(SECTIONS).join(', ')}`);
  process.exit(2);
}
// Sections share nothing but the browser, so a few can run at a time in it. The ones on real time go alone, at the end.
const REAL_TIME = ['keys', 'touch', 'phone', 'pad'];
const jobs = Math.max(1, Number(option('jobs') ?? process.env.JOBS ?? 3) || 1);
if (!url) ({ url, server } = await startPreview());
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
async function section(name) {
  const t0 = performance.now();
  console.log(`-- ${name}`);
  try {
    await SECTIONS[name](browser);
  } catch (error) {
    // One broken section does not hide the others, but it is a failure, with whatever it did not get to.
    check(false, `${name}: broke off`, String(error.message).split('\n').slice(0, 4).join(' / '));
  }
  console.log(`-- ${name}: done in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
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
console.log('Level 7 verified.');
