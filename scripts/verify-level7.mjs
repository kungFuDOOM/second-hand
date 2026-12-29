// Level 7, BULWARK: the title without a byte of it, its lazy load, the whole level played with real commands from the
// roof to the end card (the lance, the sealant, the joints, the Jackal, the climb in 2411, the shift onto a moving deck,
// the core, the ride down, the shift in front of everyone), falls, checkpoints, slot 8 on keyboard, wheel, phone (956x440)
// and pad, both scenes, the way out of the level, no new shader programs, no errors, four review images (l7-*.png, 1600x900).
//
// `node scripts/verify-level7.mjs` runs everything, `--only play,ending` some of it: every section stands alone, in its own
// page (SECTIONS at the end of the file; a wrong name lists them). Requires `npm run build` first (serves dist, or
// DIST=<dir>). One build and one `vite preview` serve them all: BASE_URL=http://127.0.0.1:<port>/second-hand/.
// Only `play` goes through the level without a jump; the others may jump to where they begin.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { BULWARK_LINES } from '../src/mission/bulwarkLines.js';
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
  check(f.saved?.completions === 1 && f.count === '1 / 7' && f.cp === null, 'the campaign record has mission 7, and its checkpoint is cleared', { saved: f.saved, count: f.count, cp: f.cp });
  const lines = Object.keys(BULWARK_LINES);
  const unsaid = lines.filter((id) => !f.said.includes(id));
  check(lines.length === 15 && unsaid.length === 0, `all ${lines.length} radio lines were spoken, recorded or not`, unsaid);
  await samePrograms(page, programs, 'the whole level compiles no new shader programs');
  await close();
}

const SECTIONS = { play };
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
try {
  for (const name of names) {
    const before = checks;
    const t0 = performance.now();
    console.log(`-- ${name}`);
    try {
      await SECTIONS[name](browser);
      if (checks === before) check(false, `${name}: checked nothing`);
    } catch (error) {
      // One broken section does not hide the others, but it is a failure, with whatever it did not get to.
      check(false, `${name}: broke off after ${checks - before} checks`, String(error.message).split('\n').slice(0, 4).join(' / '));
      for (const ctx of browser.contexts()) await ctx.close().catch(() => {});
    }
    console.log(`-- ${name}: ${checks - before} checks in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  }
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
