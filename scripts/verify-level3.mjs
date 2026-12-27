// Level 3, THE SPINE: the four beats played through their real triggers (climb, jumps and shifts included),
// saves and falls, the level 2 card into level 3, the title choice on mouse, keys, touch and pad, and no
// new shader programs or console errors. Same parts as verify-level2.mjs:
// `node scripts/verify-level3.mjs play|ending|tour|save|title|touch|pad` (default: all in turn). `shots` writes the
// review images. Requires `npm run build` first (serves dist).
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

const failures = [];
const errors = [];
function check(ok, label, detail = '') {
  if (!ok) failures.push(label);
  console.log(ok ? 'PASS' : 'FAIL', label, detail === '' ? '' : `(${typeof detail === 'string' ? detail : JSON.stringify(detail)})`);
}
async function open(browser, query, options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, ...options });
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

const X = 800;
const KEY = 'sh-spine-checkpoint';

async function playThrough(browser) {
  const { page, close } = await open(browser, '?test=1&mission=spine');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);
  const near = (p, y) => p.short < 0.5 && Math.abs(p.y - y) < 0.1;

  const boot = await page.evaluate(() => ({ id: window.__sh.mission.id, s: window.__sh.mission.state, tl: window.__sh.timeline, x: window.__sh.player.x, hinge: window.__hinge === window.__sh }));
  check(boot.id === 'spine' && boot.s.stepId === 'relay_rise' && boot.s.missionId === 'the-spine' && boot.tl === 1 && Math.abs(boot.x - X - 2.4) < 1 && boot.hinge, '?mission=spine starts level 3 in 2650', { id: boot.id, step: boot.s.stepId, x: boot.x });

  // Beat 1: scouts, then deck (2650), terrace (2411), pier (2650), terrace (2411).
  const b1 = await page.evaluate((X) => {
    const sh = window.__sh;
    __run(5);
    const a = sh.mission.state;
    __clear();
    const b = sh.mission.state;
    const edge = __walk(X + 8, 0);
    const legs = [];
    const shifts = [];
    const shift = () => (shifts.push(sh.shift({ renderNow: false }).ok), __run(0.5), sh.timeline);
    const eras = [shift()];
    legs.push(__walk(X + 9.6, -4.4), __walk(X + 15.4, -4.4));
    __run(1);
    const mid = sh.mission.state;
    eras.push(shift());
    legs.push(__walk(X + 18, 0), __walk(X + 24.3, 0));
    eras.push(shift());
    legs.push(__walk(X + 28, 4.6), __walk(X + 31, 0));
    const held = sh.mission.state;
    __clear();
    const c = sh.mission.state;
    return { sprung: a.ambushSprung, foes: a.remaining, said: a.spokenLines, next: b.stepId, edge, legs, shifts, eras, foes2: mid.remaining, held: held.stepId, step: c.stepId, doors: c.doors, falls: c.falls };
  }, X);
  check(b1.sprung && b1.foes === 3 && b1.said.includes('l3_wren_intro') && b1.next === 'atrium_cross', 'beat 1: scouts ambush under the intro line', { foes: b1.foes, next: b1.next });
  check(b1.shifts.every(Boolean) && b1.eras.join() === '0,1,0' && b1.falls === 0 && b1.legs.every((p) => near(p, 0)), 'beat 1: terrace, pier, terrace carry Holt over', { eras: b1.eras, legs: b1.legs });
  check(b1.foes2 === 3 && b1.held === 'atrium_cross' && b1.step === 'shaft_climb' && b1.doors.shaft, 'beat 1: the shaft opens once the 2411 scouts are down', { held: b1.held, step: b1.step });

  // Beat 2: the climb, a jump with a shift in the air, and the override.
  const b2 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const shifts = [];
    const go = (x, z, y) => legs.push({ ...__walk(X + x, z), want: y });
    const shift = () => (shifts.push(sh.shift({ renderNow: false }).ok), __run(0.5));
    const foes = sh.mission.state.remaining;
    __clear(); // the patrols are checked on their own; here the way up is
    go(36, 0, 0); go(36.6, 7.3, 0); go(49, 7.3, 3);
    shift();
    go(52.1, 7.3, 3); go(52.1, 3, 3); go(52.1, -7.3, 6);
    shift();
    go(47, -7.3, 6);
    // Run west, jump off the end of the boards, shift in the air, land on the gantry.
    const s = Math.sin(sh.player.yaw);
    const c = Math.cos(sh.player.yaw);
    const west = { moveX: -c, moveZ: s, sprint: true };
    let jumped = false;
    let shifted = false;
    let airFor = 0;
    for (let i = 0; i < 180; i++) {
      const jump = !jumped && sh.player.x < X + 45.1;
      sh.simulate({ ...west, jump, jumpPressed: jump }, 1 / 60, 1 / 60, { renderNow: false });
      if (jump) jumped = true;
      if (jumped) airFor += 1;
      if (jumped && !shifted && airFor > 10) (shifted = true, shifts.push(sh.shift({ renderNow: false }).ok));
      if (shifted && airFor > 60) break;
      if (shifted && sh.player.x < X + 40.5) break;
    }
    __run(0.6);
    const landed = { x: sh.player.x - X, y: sh.player.y, z: sh.player.z, era: sh.timeline, jumped, shifted, step: sh.mission.state.stepId };
    go(36.5, -7.3, 6); go(36.5, 6, 9);
    __run(0.3);
    const upper = sh.mission.state;
    const cp = JSON.parse(localStorage.getItem('sh-spine-checkpoint'));
    const foesHigh = upper.remaining;
    __clear();
    go(36.8, 7.3, 9);
    shift();
    go(50, 7.3, 12); go(56, 7.2, 12);
    const deck = sh.mission.state;
    // In 2411 the lock does not exist yet.
    go(60.5, 2, 12); go(63.4, -2, 12); go(60.5, -5.8, 12);
    __run(0.1);
    const wrong = sh.mission.state.usePrompt;
    __use();
    const still = sh.mission.state.stepId;
    sh.setTimeline(1);
    __run(0.25);
    const prompt = sh.mission.state.usePrompt;
    __use();
    const after = sh.mission.state;
    return { foes, legs, shifts, landed, upper: upper.stepId, foesHigh, cp: cp?.stepId, cpEra: cp?.timeline, deck: deck.stepId, wrong, still, prompt, after: after.stepId, doors: after.doors, falls: after.falls, said: after.spokenLines };
  }, X);
  check(b2.foes === 3 && b2.legs.every((p) => near(p, p.want)) && b2.shifts.length === 4 && b2.shifts.every(Boolean) && b2.falls === 0, 'beat 2: scaffold and gantry alternate up the shaft', { shifts: b2.shifts, legs: b2.legs });
  check(b2.landed.era === 1 && Math.abs(b2.landed.y - 6) < 0.1 && b2.landed.x < 41.6, 'beat 2: a shift in mid air lands the jump on the gantry', b2.landed);
  check(b2.upper === 'shaft_upper' && b2.cp === 'shaft_upper' && b2.foesHigh === 3 && b2.deck === 'sluice_override' && b2.said.includes('l3_wren_shaft'), 'beat 2: halfway saves in localStorage, then the sluice deck', { cp: b2.cp, deck: b2.deck });
  check(/2650/.test(b2.wrong) && b2.still === 'sluice_override' && /Press E/.test(b2.prompt) && b2.after === 'spillway_enter' && b2.doors.bulkhead, 'beat 2: the override only works in 2650 and unseals the bulkhead', { wrong: b2.wrong, prompt: b2.prompt, after: b2.after });

  // Beat 3: two waves, the glass floor and the piers.
  const b3 = await page.evaluate((X) => {
    const sh = window.__sh;
    const walkIn = [__walk(X + 63.4, 0), __walk(X + 70, 0)];
    const s0 = sh.mission.state;
    const eraCount = (t) => sh.enemies.filter((e) => e.timeline === t && e.active !== false && e.state !== 'DEAD').length;
    const wave1 = [eraCount(0), eraCount(1)];
    __run(10);
    const said = sh.mission.state.spokenLines;
    __clear();
    __run(0.5);
    const s1 = sh.mission.state;
    const heavies = sh.enemies.filter((e) => e.armored && e.state !== 'DEAD').map((e) => e.timeline).sort();
    __clear();
    __run(0.25);
    const s2 = sh.mission.state;
    // Over the water in 2650 pier by pier: each gap is a jump.
    const from = __walk(X + 75, 0);
    const hop = (to) => {
      const s = Math.sin(sh.player.yaw);
      const c = Math.cos(sh.player.yaw);
      let done = false;
      for (let i = 0; i < 240 && sh.player.x < X + to; i++) {
        const world = sh.player;
        const edge = [76, 81.3, 86.7, 92].find((e) => world.x < X + e + 0.2);
        const jump = !done && world.x > X + edge - 0.35;
        if (jump) done = true;
        sh.simulate({ moveX: c, moveZ: -s, jump, jumpPressed: jump }, 1 / 60, 1 / 60, { renderNow: false });
      }
      __run(0.7);
      return { x: +(sh.player.x - X).toFixed(2), y: +sh.player.y.toFixed(2) };
    };
    const piers = [hop(79.4)];
    __walk(X + 80, 1.25, 2); // in line with the way past the barrier
    piers.push(hop(84.2));
    __walk(X + 85.2, 1.25, 2);
    piers.push(hop(89.8));
    __walk(X + 90, 1.25, 2);
    piers.push(hop(94.8));
    const falls = sh.mission.state.falls;
    // The glass floor over the same water in 2411.
    sh.teleport(X + 78, 12, 0.6);
    sh.setTimeline(0);
    const glass = [__walk(X + 84, 0.6), __walk(X + 93, 0.6)];
    return { walkIn, step: s0.stepId, doors: s0.doors, wave1, said, wave2: s1.reinforced, heavies, music: s1.music, after: s2.stepId, from, piers, falls, glass };
  }, X);
  check(b3.step === 'spillway_fight' && !b3.doors.bulkhead && b3.wave1.join() === '3,3' && b3.said.includes('l3_voss_spine') && b3.said.includes('l3_wren_spillway'), 'beat 3: the bulkhead shuts on a wave in both eras', { step: b3.step, wave1: b3.wave1 });
  check(b3.wave2 && b3.heavies.join() === '0,1' && b3.music === 'climax' && b3.after === 'crown_climb', 'beat 3: second wave brings a heavy in each era, then the climb', { heavies: b3.heavies, after: b3.after });
  check(b3.falls === 0 && b3.piers.every((p) => Math.abs(p.y - 12) < 0.1) && b3.glass.every((p) => near(p, 12)), 'beat 3: the piers cross the basin in 2650, the glass floor in 2411', { piers: b3.piers, glass: b3.glass });

  // Beat 4: exchange stair, gantry stair, release, breach squad, lift.
  const b4 = await page.evaluate((X) => {
    const sh = window.__sh;
    const legs = [];
    const go = (x, z, y) => legs.push({ ...__walk(X + x, z), want: y });
    go(80, 10, 12); go(80.6, 14.6, 12); go(93, 14.4, 15.4); go(97, 14, 15.4);
    const shift = sh.shift({ renderNow: false }).ok;
    __run(0.5);
    go(103.7, 14, 15.4); go(103.7, -4.6, 18.4); go(108.6, -4.6, 18.4);
    const top = sh.mission.state;
    go(110, -4.6, 18.4); go(116.4, -4.6, 18.4); go(116.6, 0, 18.4);
    __run(0.2);
    const prompt = sh.mission.state.usePrompt;
    __use();
    const s0 = sh.mission.state;
    __run(1.5);
    const purge = sh.mission.state.purge;
    __run(2);
    const s1 = sh.mission.state;
    const heavies = sh.enemies.filter((e) => e.armored && e.state !== 'DEAD').length;
    __run(6);
    const inside = sh.enemies.filter((e) => /^l3-br[1-4]$/.test(e.id)).map((e) => +(e.pos?.z ?? e.position?.z ?? e.z).toFixed(1));
    __clear();
    const s2 = sh.mission.state;
    go(118, -5, 18.4); go(123.5, -5.4, 18.4); go(128.6, 0, 18.4); go(133.4, 0, 18.4);
    const s3 = sh.mission.state;
    __run(3);
    const card = document.querySelector('#end-card');
    const text = (k) => card?.querySelector(`[data-k=${k}]`)?.textContent;
    return { legs, shift, top: top.stepId, prompt, step: s0.stepId, purge, out: s1.breachOut, squad: s1.remaining, doors: s1.doors, heavies, inside, cleared: s2.stepId, lift: s2.doors.lift, said: s2.spokenLines, ending: s3.ending, shown: card?.classList.contains('show'), title: text('title'), all: card?.textContent.replace(/\s+/g, ' '), buttons: [...(card?.querySelectorAll('button') ?? [])].map((b) => b.textContent), stats: sh.mission.state.runStats, cp: localStorage.getItem('sh-spine-checkpoint') };
  }, X);
  check(b4.shift && b4.top === 'crown_release' && b4.legs.every((p) => near(p, p.want)), 'beat 4: exchange stair and gantry lead up to the crown', b4.legs);
  check(/Press E/.test(b4.prompt) && b4.step === 'breach' && b4.purge > 0.8, 'beat 4: the manifold vents the crown', { prompt: b4.prompt, purge: b4.purge });
  check(b4.out && b4.squad === 6 && b4.heavies === 2 && b4.doors.breachN && b4.doors.breachS && b4.cleared === 'crown_lift' && b4.lift, 'beat 4: both service locks open on the breach squad', { squad: b4.squad, heavies: b4.heavies, inside: b4.inside });
  check(b4.inside.length === 4 && b4.inside.every((z) => Math.abs(z) < 13), 'beat 4: the squad gets out of the locks', b4.inside);
  check(b4.ending && b4.shown && b4.title === 'THE SPINE' && /Mission 3/.test(b4.all) && /NEXT SHIFT/.test(b4.all) && b4.buttons[0] === 'Next shift: Old Harbour' && b4.buttons.length === 3 && b4.cp === null, 'beat 4: the crown lift ends the level on its own card', { buttons: b4.buttons, stats: b4.stats, all: b4.all });
  check(['l3_wren_intro', 'l3_wren_shaft', 'l3_voss_spine', 'l3_wren_spillway', 'l3_wren_crown', 'l3_wren_extract'].every((v) => b4.said.includes(v)), 'all six radio lines were spoken', b4.said);

  const after = await page.evaluate(() => window.__sh.programCount);
  check(after === programs, 'level 3 compiles no new shader programs', `${programs}->${after}`);
  await close();
}

async function ending(browser) {
  const { page, close } = await open(browser, '?test=1&mission=scrubber');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);

  // Level 2's last step, its card, and the button into level 3.
  const l2 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('scrubber:relay_airlock');
    for (const [x, z] of [[497.8, -4.6], [500.2, -4.6], [502.6, 0], [508, 0]]) __walk(x, z);
    __run(3);
    const card = document.querySelector('#end-card');
    return { shown: card.classList.contains('show'), primary: card.querySelector('.ec-primary')?.textContent, text: card.textContent.replace(/\s+/g, ' ') };
  });
  check(l2.shown && /The Spine/.test(l2.primary) && /NEXT SHIFT/.test(l2.text), 'level 2 end card offers The Spine', l2);
  await page.waitForTimeout(900);
  await page.click('#end-card .ec-primary');
  await page.waitForFunction(() => window.__sh.mission.id === 'spine', null, { timeout: 180000 });
  const programsAfterSwitch = await page.evaluate(() => window.__sh.programCount);
  const next = await page.evaluate(() => {
    const sh = window.__sh;
    sh.simulate({}, 0.3);
    return { id: sh.mission.id, step: sh.mission.state.stepId, card: document.querySelector('#end-card').classList.contains('show'), kills: sh.mission.state.runStats.kills, groups: [...new Set(sh.enemies.filter((e) => e.active).map((e) => e.groupId))], date: document.body.innerText.includes('1 OCT 2411') };
  });
  check(next.id === 'spine' && next.step === 'relay_rise' && !next.card && next.kills === 0, 'Next shift starts level 3 in place', next);
  check(next.groups.every((g) => g.startsWith('l3-')), 'no level 1 or 2 soldiers follow into level 3', next.groups);

  // A fall costs health and puts Holt back on his feet; a deadly one goes to the checkpoint.
  const fall = await page.evaluate(async (X) => {
    const sh = window.__sh;
    __clear();
    sh.teleport(X + 7.6, 0, 0, -Math.PI / 2, 0);
    __run(0.5);
    const at = sh.player.x - X;
    sh.simulate({ moveZ: 1 }, 1.2, 1 / 60, { renderNow: false });
    let low = 0;
    for (let i = 0; i < 120 && sh.mission.state.falls === 0; i++) (sh.simulate({}, 1 / 30, 1 / 60, { renderNow: false }), (low = Math.min(low, sh.player.y)));
    const s = sh.mission.state;
    const hurt = { at, low, falls: s.falls, health: sh.player.health, x: sh.player.x - X, y: sh.player.y, era: sh.timeline, dead: sh.player.dead };
    await sh.jump('spine:spillway_fight');
    sh.damagePlayer?.(1);
    for (let n = 0; n < 6 && sh.mission.state.runStats.deaths === 0; n++) {
      sh.teleport(X + 83, 11, 5, 0, 0);
      for (let i = 0; i < 16; i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    }
    const d = sh.mission.state;
    return { hurt, step: d.stepId, deaths: d.runStats.deaths, dead: sh.player.dead, x: sh.player.x - X, y: sh.player.y };
  }, X);
  check(fall.hurt.falls === 1 && !fall.hurt.dead && fall.hurt.health < 100 && Math.abs(fall.hurt.y) < 0.1 && fall.hurt.x < 9.4, 'a fall in the sump hurts and returns Holt to the deck', fall.hurt);
  check(fall.step === 'spillway_fight' && fall.deaths >= 1 && !fall.dead && Math.abs(fall.y - 12) < 0.2, 'dying in the basin respawns at the spillway checkpoint', fall);

  check((await page.evaluate(() => window.__sh.programCount)) === programsAfterSwitch, 'no new shader programs from level 2 into level 3');
  await close();
}

async function tour(browser) {
  const { page, close } = await open(browser, '?test=1&mission=sealing');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const programs = await page.evaluate(() => window.__sh.programCount);

  // Every step loads through the debug hook, in every order of missions, and nothing leaks.
  const seen = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('spine');
    const steps = sh.mission.state.steps;
    const bad = [];
    for (const id of steps) {
      const r = await sh.jump(`spine:${id}`);
      sh.simulate({}, 0.3);
      if (!r.ok || sh.mission.state.stepId !== id) bad.push(id);
      sh.setTimeline(1 - sh.timeline);
      sh.simulate({}, 0.1);
    }
    const order = [];
    for (const m of ['sealing', 'spine', 'scrubber', 'spine', 'sealing']) {
      await sh.jump(m === 'sealing' ? 'sealing:sweep' : m);
      sh.simulate({}, 0.2);
      order.push([sh.mission.id, [...new Set(sh.enemies.filter((e) => e.active && e.state !== 'DEAD').map((e) => String(e.groupId).slice(0, 3)))].join('+')]);
    }
    return { bad, order };
  });
  check(seen.bad.length === 0, 'every step loads by jump and renders in both eras', seen.bad);
  check(seen.order.map((o) => o[0]).join() === 'sealing,spine,scrubber,spine,sealing' && seen.order.every(([id, g]) => (id === 'spine' ? g === 'l3-' : !g.includes('l3-'))), 'switching missions leaves no soldiers behind', seen.order);
  const after = await page.evaluate(() => window.__sh.programCount);
  const playPrograms = await page.evaluate(() => window.__sh.programCount);
  await page.evaluate(() => { window.__sh.simulate({}, 0.4); window.__sh.shift(); window.__sh.simulate({}, 0.2); });
  const afterPlay = await page.evaluate(() => window.__sh.programCount);
  check(afterPlay === playPrograms, 'no new shader programs across all three levels', `${playPrograms}->${afterPlay} (boot ${programs}, after tour ${after})`);

  await close();
}

async function save(browser) {
  const { page, close } = await open(browser, '?test=1&mission=spine&quality=low');
  // The save is in localStorage and survives a reload.
  await page.evaluate(() => window.__sh.jump('spine:crown_climb'));
  const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.stepId, KEY);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sh?.ready !== true, null, { timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const re = await page.evaluate(() => ({ step: window.__sh.mission.state.stepId, y: window.__sh.player.y }));
  check(kept === 'crown_climb' && re.step === 'crown_climb' && Math.abs(re.y - 12) < 0.2, 'a reload goes on from the saved beat', { kept, re });
  await close();
}

const state = (p) => p.evaluate(() => ({ sel: document.querySelector('#mission-select [aria-checked=true]').dataset.mission, cta: document.getElementById('play-cta').textContent, id: window.__sh.mission.id, hidden: document.getElementById('play-overlay').classList.contains('hidden'), playing: window.__sh.getState().playing }));

async function title(browser) {
  // Mouse and keyboard.
  const a = await open(browser, '?nocutscenes=1&quality=low');
  await a.page.mouse.click(640, 660);
  await a.page.keyboard.press('3');
  const picked = await state(a.page);
  await a.page.keyboard.press('Enter');
  await a.page.waitForFunction(() => window.__sh.mission.id === 'spine', null, { timeout: 180000 });
  await a.page.waitForFunction(() => window.__sh.getState().playing, null, { timeout: 60000 }).catch(() => {});
  const run = await state(a.page);
  check(picked.sel === 'spine' && picked.id == null && run.id === 'spine' && run.playing && run.hidden, 'title: 3 and Enter start mission 3', { picked, run });
  await a.page.reload();
  await a.page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const re = await state(a.page);
  await a.page.click('[data-mission=sealing]'); // chooses it (and turns the sound on)
  const mouse = await state(a.page);
  await a.page.click('[data-mission=sealing]'); // the chosen one again: play
  await a.page.waitForFunction(() => window.__sh.mission.id === 'sealing', null, { timeout: 180000 }).catch(() => {});
  const m2 = await state(a.page);
  check(re.sel === 'spine' && re.id == null && mouse.sel === 'sealing' && !mouse.playing && m2.id === 'sealing', 'title: a reload keeps the mission, the mouse picks another', { re: re.id, mouse, m2 });
  await a.close();

}

async function touch(browser) {
  // Phone sizes: both choices and the play button are on screen, and the middle of the title still plays.
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const b = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width, height }, hasTouch: true, isMobile: true });
    const boxes = await b.page.evaluate(() => ['.brand-kicker', '[data-mission=sealing]', '[data-mission=scrubber]', '[data-mission=spine]', '#play-cta', '#play-controls', '#settings-toggle'].map((s) => {
      const r = document.querySelector(`#play-overlay ${s}`).getBoundingClientRect();
      return [s, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
    }));
    const inside = boxes.every(([, l, t, r, btm]) => l >= 0 && t >= 0 && r <= width && btm <= height);
    await b.page.tap('#play-overlay');
    await b.page.tap('[data-mission=spine]');
    const sel = await state(b.page);
    await b.page.tap('#play-cta');
    await b.page.waitForFunction(() => window.__sh.mission.id === 'spine', null, { timeout: 180000 }).catch(() => {});
    const on = await state(b.page);
    check(inside && sel.sel === 'spine' && on.id === 'spine' && on.playing, `title: touch at ${width}x${height}`, inside ? on : boxes);
    if (width === 844) {
      const use = await b.page.evaluate(() => {
        window.__sh.jump('spine:sluice_override');
        window.__sh.setTimeline(1);
        window.__sh.teleport(860.5, 12, -5.8, 0, 0);
        window.__sh.simulate({}, 0.2);
        const el = document.querySelector('.touch-btn-use');
        const r = el.getBoundingClientRect();
        return { shown: getComputedStyle(el).display !== 'none', on: el.classList.contains('available'), l: r.left, t: r.top, r: r.right, b: r.bottom, prompt: window.__sh.mission.state.usePrompt };
      });
      check(use.shown && use.on && /Tap USE/.test(use.prompt) && use.l > 0 && use.r <= width && use.b <= height, 'touch USE button shows at the override', use);
      const c = { x: (use.l + use.r) / 2, y: (use.t + use.b) / 2 };
      await b.page.touchscreen.tap(c.x, c.y);
      await b.page.waitForFunction(() => window.__sh.mission.state.stepId === 'spillway_enter', null, { timeout: 30000 }).catch(() => {});
      check((await b.page.evaluate(() => window.__sh.mission.state.stepId)) === 'spillway_enter', 'tapping USE trips the override');
    }
    await b.close();
  }

}

async function pad(browser) {
  // Pad: the d-pad chooses without starting, A starts.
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
  const d = await state(g.page);
  await press(0);
  await g.page.waitForFunction(() => window.__sh.mission.id === 'spine', null, { timeout: 180000 });
  const go = await state(g.page);
  check(d.sel === 'spine' && !d.hidden && !d.playing && go.id === 'spine' && go.hidden && go.playing, 'title: d-pad chooses, A plays', { d, go });
  await g.close();
}

async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const { page, close } = await open(browser, '?test=1&mission=spine&quality=high', { viewport: { width: 1600, height: 900 } });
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
    check(px.w === 1600 && px.h === 900 && px.dev > 8, `shot ${name}`, { ...px, info });
  };
  const at = (step, era, x, y, z, yaw, pitch) => `(() => { const sh = window.__sh; sh.jump('spine:${step}'); __run(1.2); sh.setTimeline(${era}); sh.teleport(${X} + ${x}, ${y}, ${z}, ${yaw}, ${pitch}); sh.simulate({}, 0.5); return sh.getRenderInfo(); })()`;
  const E = -Math.PI / 2;
  await shoot('l3-atrium-then.png', at('atrium_cross', 0, 3.4, 0, 2.6, E + 0.12, 0.1));
  await shoot('l3-atrium-now.png', at('atrium_cross', 1, 4.0, 0, -1.4, E - 0.04, 0.04));
  await shoot('l3-shaft-now.png', at('shaft_climb', 1, 36.2, 0, 1.6, E + 0.25, 0.42));
  await shoot('l3-spillway-combat.png', `(() => { const sh = window.__sh; sh.jump('spine:spillway_fight'); __run(4); sh.setTimeline(1); sh.teleport(${X} + 74.6, 12, 1.4, ${E}, 0.03); sh.simulate({}, 0.4); sh.fire?.(1); sh.simulate({}, 0.05); return sh.getRenderInfo(); })()`);
  await shoot('l3-spillway-then.png', at('spillway_fight', 0, 70.4, 12, -2.4, E, 0.12));
  await shoot('l3-crown-climax.png', `(() => { const sh = window.__sh; sh.jump('spine:crown_release'); sh.mission.completeStep({ renderNow: false }); __run(4.4); sh.setTimeline(1); sh.teleport(${X} + 109.4, 18.4, -4.2, ${E} - 0.28, 0.08); sh.simulate({}, 0.5); return { step: sh.mission.state.stepId, purge: sh.mission.state.purge, ...sh.getRenderInfo() }; })()`);
  await close();
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
try {
  const parts = { play: playThrough, ending, tour, save, title, touch, pad, shots };
  const asked = process.argv.slice(2).filter((a) => a in parts);
  for (const name of asked.length ? asked : ['play', 'ending', 'tour', 'save', 'title', 'touch', 'pad']) await parts[name](browser);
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
console.log('\nLevel 3 verified.');
