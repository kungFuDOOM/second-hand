// Level 8, GARRICK: the title without a byte of it, its lazy load and its way out, the whole level played with real
// commands from the command post to the end card, the tether, falls and deaths, checkpoints, keyboard, pad and phone,
// the scenes, the level with every recording missing, no new shader programs, no errors, eight review images (l8-*.png).
//
// `node scripts/verify-level8.mjs` runs everything, `--only play,tether` some of it, `--jobs n` that many at a time (3).
// Every section stands alone in its own page. Requires `npm run build` first (serves dist, or DIST=<dir>, or BASE_URL).
// Only `play` goes through the level without a jump. The level is opened with `preview=1`, so it need not be released.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { GARRICK_LINES } from '../src/mission/garrickLines.js';
import { RELEASED_IDS } from '../src/mission/registry.js';
import { GARRICK_SCENES, ORDER_SCENE } from '../src/cinematics/garrickScenes.js';
import { CACHES, CONSOLE, CROSSINGS, MEZZ, ORIGIN_X, PARK, RIGS, SPAWNS, STAIRS, TERMINAL, TRIGGERS } from '../src/world/garrick/layout.js';
import { ROOT, createChecker, launchBrowser, open as openPage, padOf, radioClear, runSections, samePrograms, shot, startPreview } from './lib/verify-kit.mjs';

const checker = createChecker();
const { failures, errors } = checker;
const verify = (ok, label, detail) => checker.check(Boolean(ok), label, detail);

const MINE = /\/(garrick|garrickLevel|garrickAudio|provost|tetherRig)[-.][^/]*js|\/l8_[a-z_0-9]+\.mp3/;
const KEY = 'sh-garrick-checkpoint';
const STEPS = ['post', 'gallery', 'workshop', 'stores', 'standoff', 'log'];
const BASE = '?test=1&mission=garrick&preview=1&nocutscenes=1';
const LOGIC = `${BASE}&quality=low`; // for what is about rules and not about pictures
const PHONE = { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true };
const X = ORIGIN_X;
let url = process.env.BASE_URL;
let server = null;

/** In the page: hold still, walk with real movement and collision, aim, shoot. */
const HELPERS = ([ox, lockers]) => {
  window.__lockers = lockers;
  const sh = window.__sh;
  const quiet = { renderNow: false };
  window.__st = () => sh.mission.state;
  window.__run = (seconds) => {
    for (let t = 0; t < seconds - 1e-6; t += 0.25) {
      sh.healPlayer();
      sh.simulate({}, Math.min(0.25, seconds - t), 1 / 60, quiet);
    }
  };
  window.__walk = (x, z, seconds = 12, done = null) => {
    let frames = 0;
    for (; frames < seconds * 60; frames++) {
      const p = sh.player;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 0.3 || done?.()) break;
      const [dx, dz, s, c] = [(x - p.x) / d, (z - p.z) / d, Math.sin(p.yaw), Math.cos(p.yaw)];
      if (frames % 15 === 0) sh.healPlayer();
      sh.simulate({ moveX: dx * c - dz * s, moveZ: -dx * s - dz * c }, 1 / 60, 1 / 60, quiet);
    }
    const p = sh.player;
    return { x: +(p.x - ox).toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), short: +Math.hypot(x - p.x, z - p.z).toFixed(2), t: +(frames / 60).toFixed(2) };
  };
  /** Finds its way round what stands there on one floor of 2650, half a metre at a time, and walks it. */
  window.__go = (x, z, done = null) => {
    const p = sh.player;
    const S = 0.5;
    const key = (i, j) => `${i},${j}`;
    const free = (i, j) => [[0, 0], [0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14]].every(([a, b]) => {
      const r = sh.testClearance(1, i * S + a, 0, j * S + b, 0);
      return r.ok && r.y === 0;
    });
    const near = (v) => Math.round(v / S);
    const goal = key(near(x), near(z));
    const from = new Map([[key(near(p.x), near(p.z)), null]]);
    const queue = [[near(p.x), near(p.z)]];
    for (let n = 0; n < queue.length && n < 9000 && !from.has(goal); n++) {
      const [i, j] = queue[n];
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key(i + a, j + b);
        if (from.has(k) || (k !== goal && !free(i + a, j + b))) continue;
        from.set(k, key(i, j));
        queue.push([i + a, j + b]);
      }
    }
    const way = [];
    for (let k = from.has(goal) ? goal : null; k; k = from.get(k)) way.unshift(k.split(',').map((v) => v * S));
    for (const [a, b] of way) {
      if (done?.()) return { short: 0, t: 1, way: way.length, stopped: true };
      window.__walk(a, b, 1.5);
    }
    return window.__walk(x, z, 2);
  };
  window.__aim = (t) => {
    const p = sh.player;
    const [dx, dy, dz] = [t.x - p.x, t.y - (p.y + 1.65), t.z - p.z];
    sh.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    return Math.hypot(dx, dy, dz);
  };
  window.__foes = () => sh.enemies.filter((e) => e.active && e.state !== 'DEAD');
  window.__sees = (t) => {
    const p = sh.player;
    const o = { x: p.x, y: p.y + 1.65, z: p.z };
    const d = { x: t.x - o.x, y: t.y - o.y, z: t.z - o.z };
    const far = Math.hypot(d.x, d.y, d.z);
    const hit = sh.raycast(o, d, far);
    return !hit || hit.distance > far - 0.3;
  };
  /** Shoots whoever can be seen, real shots only, and goes round `beat` while there is nobody. */
  window.__fight = (beat, done, seconds = 120) => {
    let t = 0;
    let at = 0;
    let wasted = 0;
    let health = 0;
    while (t < seconds && !done()) {
      if (sh.weapon.ammo + sh.weapon.reserve === 0) {
        // Dry: as a player would, to the nearest locker that he can reach, and wait for it to open.
        const c = [...window.__lockers].sort((a, b) => Math.abs(a.x - sh.player.x) - Math.abs(b.x - sh.player.x))[0];
        window.__go(c.x, c.z + c.face * 1.2);
        window.__run(1);
        t += 3;
        continue;
      }
      const all = window.__foes().reduce((n, q) => n + q.health, 0);
      wasted = all < health ? 0 : wasted;
      health = all;
      if (wasted >= 4) {
        // He ducks or something is in the way: another place.
        const [x, z] = beat[at++ % beat.length];
        window.__go(ox + x, z);
        wasted = 0;
        t += 3;
      }
      const e = window.__foes().find((q) => window.__sees(q.headAimPoint)) ?? null;
      if (!e) {
        const [x, z] = beat[at % beat.length];
        const leg = window.__go(ox + x, z, () => done() || window.__foes().some((q) => window.__sees(q.headAimPoint)));
        if (!leg.stopped) at += 1;
        window.__run(0.25);
        t += 2;
        continue;
      }
      window.__aim(wasted % 2 ? e.aimPoint : e.headAimPoint);
      sh.healPlayer();
      wasted += 1;
      const empty = sh.weapon.ammo === 0;
      sh.simulate(empty ? { reload: true } : { fire: true }, 1 / 60, 1 / 60, quiet);
      sh.simulate({}, empty ? 0.5 : 0.34, 1 / 60, quiet);
      t += 0.4;
    }
    return { ok: Boolean(done()), t: Math.round(t), left: window.__foes().length, rounds: sh.weapon.ammo + sh.weapon.reserve };
  };
  window.__cross = (points) => {
    const legs = [window.__walk(points[0].x, points[0].z)];
    sh.simulate({ shift: true }, 1 / 60, 1 / 60, quiet);
    const over = sh.timeline === 0;
    let t = 0;
    for (const p of points.slice(1)) {
      const leg = window.__walk(p.x, p.z, 4);
      legs.push(leg);
      t += leg.t;
    }
    const still = sh.timeline === 0;
    let wait = 0;
    while (sh.timeline === 0 && wait < 5) (sh.simulate({}, 0.1, 1 / 60, quiet), (wait += 0.1));
    const p = sh.player;
    return { over, still, walk: +t.toFixed(2), total: +(t + wait).toFixed(1), x: +(p.x - ox).toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1), era: sh.timeline, short: legs.at(-1).short, falls: window.__st().falls };
  };
  window.__brief = () => ({ step: __st().stepId, era: sh.timeline, x: +(sh.player.x - ox).toFixed(1), y: +sh.player.y.toFixed(2), z: +sh.player.z.toFixed(1), dead: sh.player.dead });
  window.__shown = (s) => Boolean(document.querySelector(s)?.classList.contains('show'));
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
const open = (browser, query, options) => openPage(browser, url, query, options, errors);
async function garrick(browser, query = LOGIC, options = {}) {
  const o = await open(browser, query, options);
  await o.page.evaluate(() => window.__sh.setPaused(true));
  await o.page.evaluate(HELPERS, [X, CACHES]);
  return { ...o, programs: await o.page.evaluate(() => ((window.__programs = window.__sh.getPrograms()), window.__sh.programCount)) };
}
const until = (page, fn, arg = null, timeout = 45000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);

async function play(browser) {
  const { page, programs, close } = await garrick(browser);
  const boot = await page.evaluate(() => ({ ...__brief(), id: __sh.mission.id, guns: __sh.weapon.unlocked.join(), ammo: __sh.weapon.ammo, order: __st().order }));
  verify(boot.id === 'garrick' && boot.step === 'post' && boot.era === 1 && boot.guns === 'provost' && boot.ammo === 8 && boot.order !== null, 'level 8 starts in the command post with one pistol, Hart talking', boot);

  const a = await page.evaluate(([t, seconds]) => {
    const speed = __go(t.x - 8, -5.4);
    __go(t.x, t.z);
    const listened = [];
    for (let i = 0; i < seconds + 2 && !__st().gates.post; i++) (__run(1), listened.push(__st().order));
    return { speed, read: __st().listRead, said: __st().spokenLines, open: __st().gates.post };
  }, [TERMINAL, ORDER_SCENE.seconds]);
  verify(a.read && a.open && ORDER_SCENE.lines.every(([id]) => a.said.includes(id)), 'ORDER SEVEN plays while he walks, the list is read, the way on opens', a);

  const b = await page.evaluate(([x, cs]) => {
    const legs = [__go(x + 41, 0), __go(x + 48, 0)];
    const step = __st().stepId;
    return { legs, step, crossings: cs.map((c) => __cross(c.points)) };
  }, [X, CROSSINGS.filter((c) => c.step === 'gallery')]);
  verify(b.step === 'gallery', 'through the east door to the gantry', b.legs);
  for (const [i, c] of b.crossings.entries()) verify(c.over && c.still && c.walk <= 2.9 && c.total >= 3.8 && c.total <= 4.3 && c.era === 1 && c.y > -0.1 && c.short < 0.5 && c.falls === 0, `crossing ${i + 1}: walked in time with a second to spare, and dragged home on the far side`, c);

  const c = await page.evaluate(([x, flank]) => {
    __go(x + 84, 7.5);
    __go(x + 97.4, 7.5);
    const step = __st().stepId;
    const foes = __foes().length;
    const front = __fight([[100, 8], [100, -7], [115, -7.5]], () => !__foes().some((e) => e.position.x < x + 118) || __st().stepId !== 'workshop', 90);
    let way = null;
    if (__st().stepId === 'workshop') (__go(x + 100, 8.4), __go(x + 100, -7.5), (way = __cross(flank.points)));
    const fight = __fight([[121, -8], [136, -6], [136, 6], [121, 6]], () => __st().stepId !== 'workshop', 120);
    return { step, foes, front, way, fight, after: __brief(), stats: __st().runStats };
  }, [X, CROSSINGS.find((q) => q.id === 'flank')]);
  verify(c.step === 'workshop' && c.foes === 5 && c.fight.ok && c.after.step === 'stores', 'the workshop: five of the crew, real shots, the last of them run', c);
  if (c.way) verify(c.way.over && c.way.era === 1 && c.way.x > 118.4, 'the barred door: crossed in 2411 and home behind it', c.way);

  const d = await page.evaluate(([x, rigs, s, m]) => {
    const sh = window.__sh;
    const take = () => {
      const n = __st().rigsLeft;
      sh.simulate({ use: true }, 1 / 60, 1 / 60, { renderNow: false });
      __run(1.5);
      return __st().rigsLeft === n - 1;
    };
    const legs = [__go(x + 137, sh.player.z), __go(x + 137, 0), __go(x + 143, 0)];
    __run(0.5);
    const fight = __fight([[145, 0], [153, -3.6], [160, 3.4], [171.5, 3.4], [178, -3]], () => __st().wave === 2 && __foes().length === 0, 200);
    const got = {};
    const [shelf, mezz, bench] = rigs;
    legs.push(__go(sh.player.x, 3.4), __go(shelf.x - 0.6, 3.6), __go(shelf.x, shelf.z));
    got.shelf = take();
    legs.push(__go(x + 153, 3.6), __go(x + 146.4, 3.6), __go(x + 142.4, -3), __walk(s.minX - 1, (s.minZ + s.maxZ) / 2, 8), __walk(m.minX + 1.4, (s.minZ + s.maxZ) / 2, 8), __walk(mezz.x, mezz.z + 0.4, 12));
    const up = sh.player.y;
    got.mezz = take();
    legs.push(__walk(m.minX + 1, (s.minZ + s.maxZ) / 2, 12), __walk(s.minX - 1, (s.minZ + s.maxZ) / 2, 8), __go(x + 146, 3.6), __go(x + 177, 3.6), __go(bench.x, bench.z));
    got.bench = take();
    return { fight, legs: legs.filter((l) => l.short > 0.5), up, got, after: __brief() };
  }, [X, RIGS, STAIRS, MEZZ]);
  verify(d.fight.ok, 'the stores: two halves of three, real shots', d.fight);
  verify(d.got.shelf && d.got.mezz && d.got.bench && d.up > 3 && d.after.step === 'standoff', 'three rigs on two floors, USE and a second each', d);

  const e = await page.evaluate(([x, console_]) => {
    const sh = window.__sh;
    __go(x + 177.8, 3.4);
    __go(x + 183, 0);
    __go(x + 187.5, 0);
    const foes = __foes().length;
    const fight = __fight([[189, 0], [190, -6], [198, 2.4], [199, -6]], () => __st().yielded || __st().stepId === 'log', 120);
    const people = __st().people;
    __run(2.6);
    const after = __brief();
    const legs = [__go(x + 198.6, sh.player.z), __go(x + 198.6, 2.4), __go(x + 206.5, 2.4), __go(x + 213.6, 0), __go(x + 226, 0)];
    __run(8);
    legs.push(__go(console_.x, 0));
    const said = __st().spokenLines;
    sh.simulate({ use: true }, 1 / 60, 1 / 60, { renderNow: false });
    __run(4);
    return { foes, fight, people, after, legs, said, card: __shown('#end-card'), title: document.querySelector('#end-card [data-k=title]')?.textContent, stats: __st().runStats, saved: localStorage.getItem('sh-garrick-checkpoint') };
  }, [X, CONSOLE]);
  verify(e.foes === 3 && e.fight.ok && e.people.includes('rowan') && e.after.step === 'log', 'two fall, Rowan puts her hands up, he holds his fire and lets her go', { ...e, said: undefined });
  verify(e.card && /garrick/i.test(e.title ?? ''), 'the console ends the level on its card', { card: e.card, title: e.title, stats: e.stats });
  verify(e.saved === null, 'completion clears the checkpoint', e.saved);
  const missed = Object.keys(GARRICK_LINES).filter((id) => !e.said.includes(id));
  verify(missed.length === 0, 'every line of the script was said', missed);
  await samePrograms(page, programs, 'the whole level compiles no new shader programs', verify);
  await close();
}

async function lazy(browser) {
  const { page, requests, close } = await open(browser, '?nocutscenes=1&quality=low&preview=1');
  const mine = () => requests.filter((r) => MINE.test(r));
  const shown = await page.evaluate(() => [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission));
  verify(requests.length > 0 && mine().length === 0 && shown.join() === RELEASED_IDS.join(), 'the title requests nothing of level 8', { mine: mine(), shown });
  const load = async (id) => {
    await page.evaluate((m) => window.__sh.mission.load(m, { fresh: true }), id);
    await page.waitForFunction((m) => window.__sh.mission.id === m, id, { timeout: 180000 });
    await page.evaluate(() => window.__sh.setPaused(true));
    return page.evaluate(() => {
      const sh = window.__sh;
      sh.simulate({}, 0.3);
      const i = sh.getRenderInfo();
      return { id: sh.mission.id, geometries: i.geometries, textures: i.textures, nodes: document.querySelectorAll('body *').length, guns: sh.weapon.unlocked.join(), l8: sh.enemies.filter((e) => String(e.groupId).startsWith('l8-')).length };
    });
  };
  await load('bulwark');
  verify(mine().length === 0, 'level 7 requests nothing of it', mine());
  // Twice round, the same way: the first visit may fill caches that belong to the game, the second may not add anything.
  const visit = async () => {
    const seen = await load('garrick');
    seen.awake = await page.evaluate(async () => {
      await window.__sh.jump('garrick:workshop');
      window.__sh.simulate({}, 0.2);
      return window.__sh.enemies.filter((e) => e.active && e.groupId === 'l8-workshop').length;
    });
    return seen;
  };
  await visit();
  verify(['garrickLevel', 'provost'].every((c) => mine().some((r) => r.includes(c))), 'it comes in its own chunks when it is asked for', mine().map((r) => r.split('/').at(-1)));
  const before = await load('scrubber');
  const inside = await visit();
  const after = await load('scrubber');
  verify(inside.guns === 'provost' && inside.awake === 5, 'it can be left and loaded again', inside);
  verify(after.l8 === 0 && !after.guns.includes('provost') && after.geometries <= before.geometries && after.textures <= before.textures && after.nodes <= before.nodes, 'leaving disposes all of it', { before, after });
  const holt = await page.evaluate(() => {
    const sh = window.__sh;
    let fast = 0;
    for (const yaw of [0, 1.57, 3.14, -1.57]) {
      sh.look(yaw);
      sh.simulate({ moveZ: 1 }, 0.7, 1 / 60, { renderNow: false });
      fast = Math.max(fast, sh.player.horizSpeed ?? 0);
    }
    return { fast: +fast.toFixed(2) };
  });
  verify(holt.fast > 5, 'after it Holt has his own pace again', holt);
  await close();
}

async function steps(browser) {
  const { page, programs, close } = await garrick(browser, `${BASE}&quality=high`);
  const all = () => page.evaluate(async (list) => {
    const sh = window.__sh;
    const bad = [];
    const views = [];
    const most = { 0: { calls: 0, tris: 0 }, 1: { calls: 0, tris: 0 } };
    for (const id of list) {
      const r = await sh.jump(`garrick:${id}`);
      if (!r.ok || __st().stepId !== id) bad.push([id, r.reason ?? __st().stepId]);
      sh.simulate({}, 0.3);
      for (const e of [1, 0]) {
        sh.setTimeline(e);
        sh.simulate({}, 1 / 60);
        views.push({ at: `${id}/${e}`, ...__look() });
        const i = sh.getRenderInfo();
        if (i.calls > most[e].calls) Object.assign(most[e], { at: id, calls: i.calls });
        most[e].tris = Math.max(most[e].tris, i.triangles);
      }
      sh.setTimeline(1);
    }
    return { bad, views, most };
  }, STEPS);
  const dull = (s) => s.views.filter((v) => !(v.mean > 8 && v.mean < 190 && v.dev > 7 && v.hot < 0.08));
  for (const [tier, calls, tris] of [['High', 1200, 4e6], ['Medium', 800, 2e6], ['Low', 500, 8e5]]) {
    await page.evaluate((q) => window.__sh.setQuality(q), tier);
    const seen = await all();
    verify(seen.bad.length === 0 && seen.views.length === 12 && dull(seen).length === 0, `${tier}: a jump to each step works, both eras exposed`, seen.bad.length ? seen.bad : dull(seen));
    verify([0, 1].every((e) => seen.most[e].calls <= calls && seen.most[e].tris <= tris), `${tier}: within ${calls} draw calls and ${tris / 1e6} M triangles in both eras`, { then: seen.most[0], now: seen.most[1] });
    if (tier === 'High') await samePrograms(page, programs, 'no step compiles a new shader program', verify);
  }
  await close();
}

async function tether(browser) {
  const { page, programs, close } = await garrick(browser);
  const clock = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('garrick:gallery');
    __run(0.5);
    const step = (cmd, s) => sh.simulate(cmd, s, 1 / 60, { renderNow: false });
    step({ shift: true }, 2.9);
    const calm = { left: __st().tether.left, era: sh.timeline };
    step({}, 0.3);
    const warn = { left: __st().tether.left, era: sh.timeline };
    step({}, 1);
    const back = { left: __st().tether.left, era: sh.timeline };
    step({}, 0.5);
    step({ shift: true }, 1);
    const over = sh.timeline;
    step({ shift: true }, 0.2);
    return { calm, warn, back, over, early: sh.timeline };
  });
  verify(clock.calm.era === 0 && clock.calm.left > 1 && clock.warn.era === 0 && clock.warn.left < 1 && clock.back.era === 1, 'four seconds: the warning at 3 s, then home', clock);
  verify(clock.over === 0 && clock.early === 1, 'a second press goes home early', clock);

  const work = await page.evaluate(async () => {
    const sh = window.__sh;
    const step = (cmd, s) => sh.simulate(cmd, s, 1 / 60, { renderNow: false });
    step({ fire: true }, 0.5);
    const fired = { ammo: sh.weapon.ammo, reserve: sh.weapon.reserve };
    step({ reload: true }, 0.4);
    step({ shift: true }, 2.6);
    return { fired, ammo: sh.weapon.ammo, reserve: sh.weapon.reserve, era: sh.timeline };
  });
  verify(work.fired.ammo === 7 && work.ammo === 8 && work.reserve === work.fired.reserve - 1 && work.era === 0, 'crossing while he reloads loses nothing', work);

  await samePrograms(page, programs, 'the tether compiles no new shader programs', verify);
  await close();

  // All over the park, every 2.5 m in a tiny picture, because the hook draws a frame for each teleport. The same walk over
  // every single metre, on the same layout and the same tether, is in src/mission/garrick.test.js.
  const tiny = await garrick(browser, LOGIC, { viewport: { width: 160, height: 90 } });
  const grid = { n: 0, bad: [] };
  for (let x = PARK.minX + 1; x < PARK.maxX; x += 40) {
    const part = await tiny.page.evaluate(async ([park, x0]) => {
      const sh = window.__sh;
      if (__st().stepId !== 'log') await sh.jump('garrick:log');
      const bad = [];
      let n = 0;
      for (let x = x0; x < Math.min(x0 + 40, park.maxX); x += 2.5) for (let z = park.minZ + 1; z < park.maxZ; z += 2.5) {
        const at = sh.testClearance(0, x, 0, z, 0);
        if (!at.ok || at.x !== x || at.y !== 0 || at.z !== z) continue;
        if (sh.timeline !== 0 && !(sh.shift({ renderNow: false }).ok && sh.timeline === 0)) sh.setTimeline(0);
        sh.teleport(x, 0, z);
        const r = sh.shift({ renderNow: false });
        const p = sh.player;
        n += 1;
        if (!r.ok || sh.timeline !== 1 || p.y < -0.1 || p.x < park.minX || p.x > park.maxX || !sh.testClearance(1, p.x, p.y, p.z, 0.05).ok) bad.push([Math.round(x - park.minX), z, r.ok, +p.y.toFixed(2)]);
      }
      return { n, bad };
    }, [PARK, x]);
    grid.n += part.n;
    grid.bad.push(...part.bad);
  }
  verify(grid.n > 500 && grid.bad.length === 0, 'dragged home from all over the park: free floor, inside the map', { n: grid.n, bad: grid.bad.slice(0, 8) });
  await tiny.close();
}

async function stuck(browser) {
  const { page, programs, close } = await garrick(browser);
  const fall = await page.evaluate(async (x) => {
    const sh = window.__sh;
    await sh.jump('garrick:gallery');
    __walk(x + 55, 0, 5);
    const h0 = sh.player.health;
    __walk(x + 59.4, 0, 3, () => __st().falls > 0);
    for (let t = 0; t < 4 && !__st().falls; t += 0.1) sh.simulate({}, 0.1, 1 / 60, { renderNow: false });
    return { ...__brief(), falls: __st().falls, hurt: h0 - sh.player.health };
  }, X);
  verify(fall.falls === 1 && fall.era === 1 && Math.abs(fall.y) < 0.1 && fall.x > 53 && fall.x < 56.5 && !fall.dead && fall.step === 'gallery', 'over the edge he is back on the deck where he left it, not in a restart', fall);

  const deaths = await page.evaluate(async (x) => {
    const sh = window.__sh;
    const quiet = { renderNow: false };
    const die = () => {
      for (let i = 0; i < 20 && !sh.player.dead; i++) sh.damagePlayer(500, quiet);
      const dead = sh.player.dead;
      for (let t = 0; t < 12 && sh.player.dead; t += 0.25) sh.simulate({ fire: true, use: true }, 0.25, 1 / 60, quiet);
      return { died: dead, ...__brief(), ammo: sh.weapon.ammo };
    };
    const out = {};
    await sh.jump('garrick:post');
    __run(6);
    out.order = die();
    await sh.jump('garrick:gallery');
    __run(0.3);
    sh.simulate({ shift: true }, 1, 1 / 60, quiet);
    out.crossing = { was: sh.timeline, ...die() };
    sh.simulate({ shift: true }, 4.3, 1 / 60, quiet);
    out.clock = sh.timeline;
    await sh.jump('garrick:stores');
    sh.killAllEnemies(quiet);
    sh.teleport(x + 156, 0, 10.2);
    sh.simulate({ use: true }, 0.5, 1 / 60, quiet);
    out.rig = { work: Boolean(__st().work), ...die() };
    await sh.jump('garrick:standoff');
    __walk(x + 187.6, 0, 3);
    sh.killAllEnemies(quiet);
    sh.simulate({}, 0.3, 1 / 60, quiet);
    out.yield = { up: __st().yielded, ...die() };
    return out;
  }, X);
  const ok = [[deaths.order, 'post'], [deaths.crossing, 'gallery'], [deaths.rig, 'stores'], [deaths.yield, 'standoff']].every(([d, s]) => d.died && !d.dead && d.step === s && d.era === 1 && d.ammo === 8);
  verify(ok && deaths.crossing.was === 0 && deaths.rig.work && deaths.yield.up, 'death during the talk, a crossing, a rig and the standoff always respawns in 2650', deaths);
  verify(deaths.clock === 1, 'and the tether still pulls after a respawn', deaths.clock);

  const use = await page.evaluate(async (r) => {
    const sh = window.__sh;
    const quiet = { renderNow: false };
    await sh.jump('garrick:stores');
    sh.killAllEnemies(quiet);
    sh.teleport(r.x, r.y, r.z);
    sh.simulate({ use: true }, 0.6, 1 / 60, quiet);
    const t0 = __st().work?.t;
    sh.simulate({ shift: true }, 1, 1 / 60, quiet);
    const over = { era: sh.timeline, t: __st().work?.t };
    sh.simulate({}, 4.5, 1 / 60, quiet);
    return { t0, over, era: sh.timeline, taken: __st().rigs[r.id] };
  }, RIGS[0]);
  verify(use.over.era === 0 && use.over.t >= use.t0 && use.era === 1 && use.taken, 'dragged away from a rig and back: nothing of the work is lost', use);

  const dry = await page.evaluate(async (c) => {
    const sh = window.__sh;
    const quiet = { renderNow: false };
    await sh.jump('garrick:log'); // nobody is left to shoot at him
    const empty = () => {
      sh.look(0, 0.6);
      for (let i = 0; i < 160 && sh.weapon.ammo + sh.weapon.reserve > 0; i++) {
        sh.simulate(sh.weapon.ammo ? { fire: true } : { reload: true }, 1 / 60, 1 / 60, quiet);
        sh.simulate({}, sh.weapon.ammo ? 0.35 : 2.7, 1 / 60, quiet);
      }
      return sh.weapon.ammo + sh.weapon.reserve;
    };
    const first = empty();
    sh.teleport(c.x, 0, c.z + c.face * 1.2);
    sh.simulate({}, 0.3, 1 / 60, quiet);
    const filled = sh.weapon.reserve;
    const used = __st().cachesUsed[c.id];
    sh.teleport(c.x + 1, 0, 5);
    const second = empty();
    sh.simulate({}, 4.4, 1 / 60, quiet);
    return { first, filled, used, second, again: !__st().cachesUsed[c.id] };
  }, CACHES[2]);
  verify(dry.first === 0 && dry.filled > 40 && dry.used && dry.second === 0 && dry.again, 'the pistol run dry: a locker fills it, and opens again 4 s after the next time', dry);
  await samePrograms(page, programs, 'falls, deaths and refills compile no new shader programs', verify);
  await close();
}

async function save(browser) {
  const { page, close } = await garrick(browser);
  for (const step of ['stores', 'log']) {
    await page.evaluate((s) => window.__sh.jump(`garrick:${s}`), step);
    await page.evaluate(() => (window.__old = true));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !window.__old && window.__sh?.ready === true, null, { timeout: 180000 });
    await page.evaluate(HELPERS, [X, CACHES]);
    const got = await page.evaluate((k) => ({ ...__brief(), saved: JSON.parse(localStorage.getItem(k) ?? 'null')?.stepId, guns: __sh.weapon.unlocked.join() }), KEY);
    const at = SPAWNS[step];
    verify(got.step === step && got.saved === step && got.era === 1 && Math.abs(got.x + X - at.x) < 0.5 && got.guns === 'provost', `a reload goes on at ${step}`, got);
  }
  const end = await page.evaluate((k) => {
    window.__sh.setPaused(true);
    window.__sh.mission.completeStep({ renderNow: false });
    __run(4);
    return { card: __shown('#end-card'), saved: localStorage.getItem(k) };
  }, KEY);
  verify(end.card && end.saved === null, 'completion clears the checkpoint', end);
  await close();
}

const inPlay = (page) => until(page, () => window.__sh.mission.id === 'garrick' && window.__sh.getState().playing, null, 60000);
const REAL = '?mission=garrick&preview=1&nocutscenes=1&quality=low';
/** The step without its soldiers, so that slow frames do not kill him. */
const calm = (page, step) => page.evaluate(async (id) => {
  await window.__sh.jump(`garrick:${id}`);
  window.__sh.killAllEnemies();
}, step);
const tethered = async (page) => {
  const over = await until(page, () => window.__sh.timeline === 0, null, 15000);
  return { over, home: over && (await until(page, () => window.__sh.timeline === 1, null, 90000)) };
};
const atRig = (page) => page.evaluate((r) => window.__sh.teleport(r.x, r.y, r.z), RIGS[0]);
const rigTaken = (page) => until(page, () => window.__sh.mission.state.rigsLeft === 2, null, 60000);
const atConsole = (page) => page.evaluate((c) => window.__sh.teleport(c.x, 0, c.z, -Math.PI / 2, 0), CONSOLE);
const ended = (page) => until(page, () => document.querySelector('#end-card')?.classList.contains('show'), null, 60000);
const fires = async (page, n) => until(page, (k) => window.__sh.weapon.ammo < k, n, 30000);
const ammo = (page) => page.evaluate(() => window.__sh.weapon.ammo);

async function keys(browser) {
  const { page, close } = await open(browser, REAL, { viewport: { width: 640, height: 360 } });
  await page.mouse.click(320, 350);
  await page.keyboard.press('Enter');
  verify(await inPlay(page), 'keyboard: Enter starts the mission');
  await calm(page, 'gallery');
  const x0 = await page.evaluate(() => window.__sh.player.x);
  await page.keyboard.down('KeyW');
  const walks = await until(page, (x) => window.__sh.player.x > x + 1, x0, 30000);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyQ');
  const q = await tethered(page);
  verify(walks && q.over && q.home, 'keyboard: W walks, Q crosses, the tether brings him home', { walks, ...q });
  await page.keyboard.press('Digit9');
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(500);
  const gun = await page.evaluate(() => window.__sh.weapon.active);
  const n = await ammo(page);
  await page.mouse.down();
  const shot1 = await fires(page, n);
  await page.mouse.up();
  await page.keyboard.press('KeyR');
  const full = await until(page, () => window.__sh.weapon.ammo === 8, null, 60000);
  verify(gun === 'provost' && shot1 && full, 'keyboard and mouse: 9 and the wheel keep the Provost-11, it fires and reloads', { gun, shot1, full });
  await calm(page, 'stores');
  await atRig(page);
  await until(page, () => window.__sh.mission.state.usePrompt !== '', null, 15000);
  await page.keyboard.press('KeyE');
  const rig = await rigTaken(page);
  await calm(page, 'log');
  await atConsole(page);
  await until(page, () => /log/.test(window.__sh.mission.state.usePrompt), null, 15000);
  await page.keyboard.press('KeyE');
  verify(rig && (await ended(page)), 'keyboard: E secures a rig and plays the log', { rig });
  await close();
}

async function pad(browser) {
  const { page, close } = await open(browser, REAL, { viewport: { width: 640, height: 360 } });
  const { set, press } = padOf(page);
  await press(0);
  verify(await inPlay(page), 'pad: A starts the mission');
  await calm(page, 'gallery');
  await press(3);
  const y = await tethered(page);
  await press(4);
  const lb = await tethered(page);
  verify(y.over && y.home && lb.over && lb.home, 'pad: Y and LB cross, the tether brings him home', { y, lb });
  const n = await ammo(page);
  await set({ 7: 1 });
  const shot1 = await fires(page, n);
  await set({});
  await calm(page, 'stores');
  await atRig(page);
  await until(page, () => window.__sh.mission.state.usePrompt !== '', null, 15000);
  await press(12);
  const rig = await rigTaken(page);
  verify(shot1 && rig, 'pad: RT fires, d-pad up secures a rig', { shot1, rig });
  await calm(page, 'log');
  await atConsole(page);
  await until(page, () => /log/.test(window.__sh.mission.state.usePrompt), null, 15000);
  await press(12);
  verify(await ended(page), 'pad: d-pad up plays the log');
  await close();
}

const touchOf = (page) => async (selector) => {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} is not there to tap`);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};
async function touch(browser) {
  const { page, close } = await open(browser, REAL, PHONE);
  const tap = touchOf(page);
  await tap('#play-cta'); // the sound
  await tap('#play-cta');
  verify(await inPlay(page), 'phone: PLAY starts the mission');
  await calm(page, 'gallery');
  await page.waitForTimeout(400);
  await tap('.touch-btn-shift');
  const s = await tethered(page);
  const n = await ammo(page);
  await tap('.touch-btn-fire');
  const shot1 = await fires(page, n);
  verify(s.over && s.home && shot1, 'phone: SHIFT crosses and the tether brings him home, FIRE fires', { ...s, shot1 });
  await calm(page, 'stores');
  await atRig(page);
  await until(page, () => window.__sh.mission.state.usePrompt !== '', null, 15000);
  await page.waitForTimeout(300);
  await tap('.touch-btn-use');
  const rig = await rigTaken(page);
  await calm(page, 'log');
  await atConsole(page);
  await until(page, () => /log/.test(window.__sh.mission.state.usePrompt), null, 15000);
  await page.waitForTimeout(300);
  await tap('.touch-btn-use');
  verify(rig && (await ended(page)), 'phone: USE secures a rig and plays the log', { rig });
  await close();
}

async function phone(browser) {
  const { page, close } = await open(browser, REAL, PHONE);
  const tap = touchOf(page);
  await tap('#play-cta');
  await tap('#play-cta');
  await inPlay(page);
  await calm(page, 'gallery');
  await page.waitForTimeout(500);
  const owner = await page.evaluate(() => [...document.querySelectorAll('.touch-btn')].filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).pointerEvents !== 'none').map((el) => {
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return el.contains(at) ? null : [el.className, at?.id || at?.className || 'nothing'];
  }).filter(Boolean));
  verify(owner.length === 0, 'phone: nothing invisible lies over a button', owner);
  await tap('.touch-btn-pause');
  const paused = await until(page, () => !window.__sh.getState().playing, null, 15000);
  await tap('#play-cta');
  verify(paused && (await inPlay(page)), 'phone: pause and on again', { paused });
  const said = ['l8_brandt_crew', 'l8_garrick_tether'].map((id) => [GARRICK_LINES[id].speaker, GARRICK_LINES[id].text]);
  await radioClear(page, verify, said);
  await close();
}

async function silent(browser) {
  const recorded = [...Object.keys(GARRICK_LINES), ...Object.values(GARRICK_SCENES).flatMap((s) => s.subtitles.map((l) => l.voice))].filter((id) => existsSync(path.join(ROOT, 'public/assets/audio/voice', `${id}.mp3`)));
  const { page, requests, close } = await garrick(browser);
  const heard = await page.evaluate(async (list) => {
    const sh = window.__sh;
    const seen = new Set();
    const watch = new MutationObserver(() => document.querySelectorAll('.hud-radio-line').forEach((el) => seen.add(el.textContent)));
    watch.observe(document.getElementById('hud-radio'), { childList: true, subtree: true, characterData: true });
    const wait = async (s) => {
      for (let t = 0; t < s; t += 1) (__run(1), await new Promise((done) => setTimeout(done, 0)));
    };
    for (const [id, seconds] of list) {
      await sh.jump(`garrick:${id}`);
      await wait(seconds);
      if (id === 'standoff') {
        __walk(sh.player.x + 1.5, 0, 3);
        sh.killAllEnemies({ renderNow: false });
        await wait(14);
      }
    }
    sh.mission.completeStep({ renderNow: false });
    await wait(4);
    watch.disconnect();
    return { seen: [...seen], card: __shown('#end-card') };
  }, [['post', 52], ['gallery', 30], ['workshop', 14], ['stores', 20], ['standoff', 1]]);
  const missing = Object.entries(GARRICK_LINES).filter(([, l]) => !heard.seen.some((t) => t.includes(l.text))).map(([id]) => id);
  verify(missing.length === 0, 'with no recording every line still shows', missing);
  const asked = requests.filter((r) => /\/l8_.*\.mp3/.test(r));
  verify(heard.card && (recorded.length > 0 || asked.length === 0), 'the level can be finished, and nothing asks for a file that is not there', { card: heard.card, recorded: recorded.length, asked });
  await close();
}

const cine = (page) => page.evaluate(() => {
  const c = window.__sh.cinematics.getState();
  return { current: c.current, elapsed: c.elapsed, duration: c.duration, line: c.subtitle?.text ?? null };
});
async function watch(page, id) {
  const first = await cine(page);
  const lines = new Set();
  const dull = [];
  let early = false;
  for (let t = 0.8; t < first.duration - 0.2; t += 1.2) {
    await page.evaluate((to) => window.__sh.cinematics.advance(Math.max(0.01, to - window.__sh.cinematics.getState().elapsed), { renderNow: true }), t);
    const c = await cine(page);
    if (c.line) lines.add(c.line);
    early ||= c.current !== id;
    const look = await page.evaluate(() => window.__look());
    if (look.mean < 3 || look.dev < 3 || look.hot > 0.12) dull.push({ t: +t.toFixed(1), ...look });
  }
  return { duration: first.duration, lines: [...lines], early, dull };
}
async function scenes(browser) {
  const { page, programs, close } = await garrick(browser, '?test=1&mission=garrick&preview=1&cutscenes=1');
  const all = (id, w) => GARRICK_SCENES[id].subtitles.every((l) => w.lines.includes(l.text));
  const s = await cine(page);
  verify(s.current === 'l8_intro' && Math.abs(s.duration - 30) < 0.1, 'the level opens with The Other Hand, 30 s', s);
  const a = await watch(page, 'l8_intro');
  verify(!a.early && all('l8_intro', a) && a.dull.length === 0, 'it runs to its end, spoken and lit', a);
  const into = () => page.evaluate(() => {
    window.__sh.cinematics.advance(1.6, { renderNow: true });
    __run(0.5);
    return { current: window.__sh.cinematics.getState().current, ...__brief(), order: __st().order };
  });
  const back = (r) => r.current === null && r.step === 'post' && r.era === 1 && r.y === 0 && Math.abs(r.x + X - SPAWNS.post.x) < 0.3 && r.order !== null;
  const ends = await into();
  verify(back(ends), 'it hands over in the command post, where Hart begins', ends);
  const order = await page.evaluate(() => {
    const sh = window.__sh;
    const x = sh.player.x;
    sh.simulate({ moveZ: 1 }, 1, 1 / 60, { renderNow: false });
    const [moved, z] = [Math.hypot(sh.player.x - x, sh.player.z + 5.4), sh.player.z];
    return { moved, z, current: sh.cinematics.getState().current, order: __st().order };
  });
  verify(order.moved > 2 && order.current === null && order.order > 0, 'Order Seven takes no control away from him', order);
  await page.evaluate(() => {
    const sh = window.__sh;
    sh.cinematics.reset?.();
    sh.mission.start({ fresh: true });
    sh.cinematics.advance(3, { renderNow: false });
    sh.cinematics.skip();
  });
  const skipped = await into();
  verify(back(skipped), 'a skip hands over in the same place', skipped);
  const outro = async () => {
    await page.evaluate(async (c) => {
      const sh = window.__sh;
      await sh.mission.skipTo('log', { renderNow: false });
      sh.teleport(c.x, 0, c.z, -Math.PI / 2, 0);
      sh.simulate({}, 0.1);
      sh.simulate({ use: true }, 0.05);
    }, CONSOLE);
    return cine(page);
  };
  const o = await outro();
  verify(o.current === 'l8_outro' && Math.abs(o.duration - 35) < 0.1, 'USE at the console plays Owen, 35 s', o);
  const b = await watch(page, 'l8_outro');
  verify(!b.early && all('l8_outro', b) && b.dull.length === 0, 'it runs to its end, spoken and lit', b);
  const card = () => page.evaluate(() => {
    window.__sh.cinematics.advance(2, { renderNow: true });
    return { current: window.__sh.cinematics.getState().current, card: __shown('#end-card') };
  });
  const c1 = await card();
  await outro();
  await page.evaluate(() => (window.__sh.cinematics.advance(2, { renderNow: false }), window.__sh.cinematics.skip()));
  const c2 = await card();
  verify(c1.card && !c1.current && c2.card && !c2.current, 'its end and a skip both lead to the card', { c1, c2 });
  await samePrograms(page, programs, 'the scenes compile no new shader programs', verify);
  await close();
}

async function shots(browser) {
  const judge = async (page, name, size, info) => {
    await page.waitForTimeout(700); // DOM transitions
    const file = await shot(page, name);
    const px = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      return { w: img.width, h: img.height, ...window.__look(img) };
    }, readFileSync(file).toString('base64'));
    verify(info.ok && px.w === size[0] && px.h === size[1] && px.dev > 8 && px.mean > 8 && px.mean < 190 && px.hot < 0.08, `shot ${name}`, { ...px, ...info });
  };
  /** Jumps, lets the banner go, stands at `from` in an era and looks at `to`. */
  const STAGE = (ox) => {
    window.__stage = async (step, era, from, to, wait = 4) => {
      const sh = window.__sh;
      const stand = () => {
        sh.teleport(ox + from[0], from[1], from[2]);
        __aim({ x: ox + to[0], y: to[1], z: to[2] });
        sh.healPlayer();
      };
      await sh.jump(`garrick:${step}`);
      stand();
      sh.simulate({}, wait, 1 / 60, { renderNow: false });
      stand();
      if (era !== sh.timeline) sh.shift({ renderNow: false });
      sh.simulate({}, 0.6);
    };
  };
  const big = await garrick(browser, `${BASE}&quality=high`, { viewport: { width: 1600, height: 900 } });
  const { page } = big;
  await page.evaluate(STAGE, X);
  const take = async (name, fn) => judge(page, name, [1600, 900], await page.evaluate(fn));
  await take('l8-1-command-post.png', async () => (await __stage('post', 1, [5, 0, -7.5], [27, 1.6, 2]), { ok: __sh.timeline === 1 }));
  await take('l8-2-first-crossing-then.png', async () => (await __stage('gallery', 0, [54, 0, 0], [80, 1.8, 1], 1), { ok: __sh.timeline === 0 }));
  await take('l8-3-workshop-fight.png', async () => {
    await __stage('workshop', 1, [99, 0, 7.6], [112, 1.4, 0], 1.5);
    const e = __foes()[0];
    if (e) __aim(e.aimPoint);
    __sh.simulate({ fire: true }, 0.04);
    return { ok: __foes().length > 0, foes: __foes().length };
  });
  await take('l8-4-provost-brace.png', async () => {
    await __stage('workshop', 1, [99, 0, 2.6], [110, 1.4, 1.6], 1);
    const e = __foes()[0];
    if (e) __aim(e.aimPoint);
    __sh.simulate({ ads: true }, 0.9);
    return { ok: __sh.weapon.active === 'provost' };
  });
  await take('l8-5-hart.png', async () => (await __stage('post', 1, [20.2, 0, 6.6], [21, 1.45, 9.6], 5), { ok: __st().people.includes('hart') }));
  await take('l8-6-owens-room.png', async () => (await __stage('log', 1, [236.6, 0, 2.6], [243.6, 1.1, 0], 6), { ok: __st().stepId === 'log' }));
  await big.close();

  const small = await garrick(browser, `${BASE}&quality=low`, PHONE);
  await small.page.evaluate(STAGE, X);
  await judge(small.page, 'l8-phone-fight.png', [956, 440], await small.page.evaluate(async () => {
    await __stage('workshop', 1, [99, 0, 7.6], [112, 1.4, 0], 1.5);
    return { ok: __foes().length > 0 };
  }));
  await judge(small.page, 'l8-phone-subtitles.png', [956, 440], await small.page.evaluate(async () => {
    await __stage('post', 1, [20.2, 0, 5.6], [21, 1.4, 9.6], 5.5);
    return { ok: document.querySelectorAll('.hud-radio-line').length > 0 };
  }));
  await small.close();
}

const SECTIONS = { play, lazy, steps, tether, stuck, save, silent, scenes, shots, keys, pad, touch, phone };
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
// The ones on real time go alone, at the end.
const REAL_TIME = ['keys', 'pad', 'touch', 'phone'];
const jobs = Math.max(1, Number(option('jobs') ?? process.env.JOBS ?? 3) || 1);
if (!url) ({ url, server } = await startPreview());
const browser = await launchBrowser();
try {
  const queue = names.filter((n) => !REAL_TIME.includes(n));
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (queue.length) await runSections(SECTIONS, [queue.shift()], browser, verify);
  }));
  await runSections(SECTIONS, names.filter((n) => REAL_TIME.includes(n)), browser, verify);
} finally {
  await browser.close();
  server?.kill();
}
verify(errors.length === 0, 'no console errors, page errors or failed requests', [...new Set(errors)].slice(0, 8).join(' | '));
console.log(`\n${checker.checks - failures.length} of ${checker.checks} checks passed (${names.join(', ')}).`);
if (failures.length) {
  console.error(`${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('Level 8 verified.');
