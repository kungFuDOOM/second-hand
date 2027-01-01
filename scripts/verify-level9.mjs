// Level 9, OVERLAP. `node scripts/verify-level9.mjs` runs everything, `--only play,stuck` some of it, `--jobs 2` two
// sections at a time. Requires `npm run build` first (serves dist, or DIST=<dir>, or BASE_URL). Pictures go to SHOTS_DIR.
//
// Holding the button, breaking a link with both hits and the drawn families come from files of other owners. While those
// are stubs the checks that need them print SKIP with the reason, are counted, and are never reported as passed. As
// soon as the real parts are in the build the same checks run: the page is asked, not a list here.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { LIVE_SCENES, OVERLAP_SCENES } from '../src/cinematics/overlapScenes.js';
import { OVERLAP_LINES } from '../src/mission/overlapLines.js';
import { RELEASED_IDS } from '../src/mission/registry.js';
import { CUTS, LOCKER, ORIGIN_X, SPAWNS } from '../src/world/overlap/layout.js';
import { SHOTS_DIR, createChecker, launchBrowser, open, padOf, radioClear, samePrograms, startPreview } from './lib/verify-kit.mjs';

const checker = createChecker();
const { check, failures, errors } = checker;
const skipped = [];
const skip = (label, why) => {
  skipped.push(label);
  console.log('      SKIP', label, `(${why})`);
};
const NO_HOLD = 'src/world/shiftModes.js is a stub in this build: a hold opens nothing';
const NO_CROWD = 'src/cast/crowd.js is a stub in this build: the families are not drawn';

const X = (x) => ORIGIN_X + x;
const KEY = 'sh-overlap-checkpoint';
const Q = '?test=1&mission=overlap&preview=1&nocutscenes=1';
const LOGIC = `${Q}&quality=low`;
/** What only this level may load. Vite names a chunk after its module. */
const L9_CHUNK = /\/(overlap|overlapLevel|overlapAudio|overlapFx|breacher|tandem)[-.][^/]*js/;
const STEPS = ['stairs', 'alley', 'pairs', 'locker', 'gauntlet', 'column', 'pumphall', 'gate'];
let url = process.env.BASE_URL;
let server = null;

/** In the page: everything here plays with commands, the way a player does. */
const HELPERS = (cuts) => {
  const sh = window.__sh;
  const quiet = { renderNow: false };
  const FRAME = 1 / 60;
  window.__st = () => sh.mission.state;
  window.__run = (seconds, cmd = {}) => {
    for (let t = 0; t < seconds - 1e-6; t += 0.25) {
      sh.healPlayer();
      sh.simulate(cmd, Math.min(0.25, seconds - t), FRAME, quiet);
    }
  };
  const toward = (x, z, more = {}) => {
    const p = sh.player;
    const d = Math.hypot(x - p.x, z - p.z) || 1;
    const [dx, dz, s, c] = [(x - p.x) / d, (z - p.z) / d, Math.sin(p.yaw), Math.cos(p.yaw)];
    return { moveX: dx * c - dz * s, moveZ: -dx * s - dz * c, ...more };
  };
  /** Walks to a point. Against a crate he goes round it, now on one side, now on the other, as anybody would. */
  window.__walk = (x, z, seconds = 12, { until = null, more = {} } = {}) => {
    let [slow, side, aside] = [0, 1, 0];
    for (let i = 0; i < seconds * 60; i++) {
      const p = sh.player;
      if (Math.hypot(x - p.x, z - p.z) < 0.35 || until?.()) break;
      if (i % 15 === 0) sh.healPlayer();
      const d = Math.hypot(x - p.x, z - p.z);
      const [ux, uz] = [(x - p.x) / d, (z - p.z) / d];
      sh.simulate(aside > 0 ? toward(p.x - uz * side * 3 - ux * 0.4, p.z + ux * side * 3 - uz * 0.4, more) : toward(x, z, more), FRAME, FRAME, quiet);
      aside -= 1;
      const q = sh.player;
      slow = aside <= 0 && Math.hypot(q.x - p.x, q.z - p.z) < 0.035 ? slow + 1 : 0;
      if (slow > 20) [slow, side, aside] = [0, -side, 50];
    }
    const p = sh.player;
    return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), short: +Math.hypot(x - p.x, z - p.z).toFixed(2) };
  };
  window.__tap = () => {
    const era = sh.timeline;
    sh.simulate({ shift: true }, FRAME, FRAME, quiet);
    sh.simulate({ shiftReleased: true }, FRAME, FRAME, quiet);
    __run(0.35);
    return sh.timeline !== era;
  };
  window.__use = () => sh.simulate({ use: true }, FRAME, FRAME, quiet);
  /** Can this build hold both eras open? Asked once, by holding. */
  window.__canHold = () => {
    const n = __st().overlaps;
    const era = sh.timeline;
    sh.simulate({ shift: true }, 0.6, FRAME, quiet);
    const yes = __st().overlaps > n;
    sh.simulate({ shiftReleased: true }, FRAME, FRAME, quiet);
    if (sh.timeline !== era) (__run(0.35), __tap()); // in a build without it the press was a plain shift
    return yes;
  };
  const posOf = (e) => e.pos ?? e.position ?? e;
  window.__foes = () => sh.enemies.filter((e) => e.active && e.state !== 'DEAD');
  const aimAt = (q, h = 1.2) => {
    const p = sh.player;
    const [dx, dy, dz] = [q.x - p.x, q.y + h - (p.y + 1.62), q.z - p.z];
    const d = Math.hypot(dx, dy, dz);
    sh.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    const wall = sh.raycast({ x: p.x, y: p.y + 1.62, z: p.z }, { x: dx / d, y: dy / d, z: dz / d }, d);
    return { d, clear: !wall || wall.distance > d - 0.5 };
  };
  /** The nearest free place in the room from where `q` can be hit. */
  const vantage = (q) => {
    const p = sh.player;
    const list = [];
    for (let x = p.x - 15; x <= p.x + 15; x += 1.5) for (let z = -12; z <= 8; z += 1.5) list.push([x, z, Math.hypot(x - p.x, z - p.z)]);
    list.sort((a, b) => a[2] - b[2]);
    return list.find(([x, z, d]) => {
      const c = d > 0.6 && sh.testClearance(sh.timeline, x, 0.02, z, 0.05);
      if (!c?.ok) return false;
      const [dx, dy, dz] = [q.x - x, q.y + 1.2 - 1.62, q.z - z];
      const far = Math.hypot(dx, dy, dz);
      const wall = sh.raycast({ x, y: 1.62, z }, { x: dx / far, y: dy / far, z: dz / far }, far);
      return !wall || wall.distance > far - 0.5;
    }) ?? null;
  };
  /** Shoots whoever is there, in both eras, with one gun, until `done`. Nothing is killed by a debug call. */
  window.__fight = (slot, done, seconds = 150) => {
    let t = 0;
    let turn = 0; // since he last shifted
    let pulls = 0;
    if (slot) sh.simulate({ [`weapon${slot}`]: true }, 1, FRAME, quiet);
    while (t < seconds && !done()) {
      const here = __foes().filter((e) => e.timeline === sh.timeline);
      const p = sh.player;
      here.sort((a, b) => Math.hypot(posOf(a).x - p.x, posOf(a).z - p.z) - Math.hypot(posOf(b).x - p.x, posOf(b).z - p.z));
      sh.healPlayer();
      turn += 0.1;
      t += 0.1;
      if (!here.length) {
        if (__foes().length && turn > 0.6) (__tap(), (turn = 0));
        else __run(0.1);
        continue;
      }
      const seen = here.find((e) => [1.2, 1.6].some((h) => aimAt(posOf(e), h).clear));
      const w = sh.weapon;
      if (seen && w.ammo > 0) {
        const head = !aimAt(posOf(seen), 1.2).clear;
        aimAt(posOf(seen), head ? 1.6 : 1.2);
        const single = w.active === 'tandem';
        sh.simulate({ fire: true, ads: true }, 0.05, FRAME, quiet);
        sh.simulate({ fire: !single, ads: true }, 0.05, FRAME, quiet);
        pulls += 1;
      } else if (w.ammo <= 0) sh.simulate({ reload: true }, 0.1, FRAME, quiet);
      else {
        // No line: to the nearest free place that has one, round whatever stands between.
        const q = posOf(here[0]);
        const spot = vantage(q);
        if (spot) __walk(spot[0], spot[1], 5, { until: () => __foes().every((e) => e.id !== here[0].id) || aimAt(q).clear });
        else __run(0.3);
        t += 1;
      }
    }
    return { ok: Boolean(done()), t: Math.round(t), pulls, left: __foes().map((e) => `${e.id}/${e.timeline}`) };
  };
  /** Over a cut: held if the button can be held, else the slow way, after three falls that cost nothing. */
  window.__cross = (id, held) => {
    const c = cuts.find((q) => q.id === id);
    const [x0, x1] = [6800 + c.x0, 6800 + c.x1];
    const hp = sh.player.health;
    __walk(x0 - 1.2, 0, 12);
    if (held) {
      for (let n = 0; n < 4 && sh.player.x < x1; n++) {
        sh.look(-Math.PI / 2, 0);
        for (let i = 0; i < 150 && sh.player.x < x1 + 0.8; i++) sh.simulate({ shift: true, shiftPressed: i === 0, moveZ: 1, sprint: true }, FRAME, FRAME, quiet);
        sh.simulate({ shiftReleased: true }, 0.2, FRAME, quiet);
        if (sh.player.x < x1) (__run(6.5), __walk(x0 - 1.2, 0, 8));
      }
    } else {
      if (sh.timeline !== 1) __tap();
      for (let n = 0; n < 6 && !__st().hatches[id]; n++) {
        const falls = __st().falls;
        __walk(x0 + 3, 0, 6, { until: () => __st().falls > falls });
        __run(0.4);
      }
      const z = (c.hatch[0] + c.hatch[1]) / 2;
      __walk(x0 - 1.2, z, 6);
      __walk(x1 + 1, z, 8);
    }
    const p = sh.player;
    return { over: p.x > x1 && p.y > c.y - 0.2, falls: __st().falls, health: [hp, p.health], hatch: __st().hatches[id] };
  };
  window.__brief = () => {
    const [s, p] = [__st(), sh.player];
    return { step: s.stepId, era: sh.timeline, x: +(p.x - 6800).toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1), hp: p.health };
  };
  /** Nothing solid where he stands, something under him, and inside the level. */
  window.__stands = () => {
    const p = sh.player;
    const c = sh.testClearance(sh.timeline, p.x, p.y + 0.02, p.z, 0.05);
    const floor = sh.raycast({ x: p.x, y: p.y + 0.5, z: p.z }, { x: 0, y: -1, z: 0 }, 1.2);
    return Boolean(c && c.ok !== false && floor) && p.x > 6799 && p.x < 7141 && Math.abs(p.z) < 14;
  };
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
async function levelPage(browser, query = LOGIC, options = {}) {
  const o = await open(browser, url, query, options, errors);
  await o.page.evaluate(() => window.__sh.setPaused(true));
  await o.page.evaluate(HELPERS, CUTS);
  const programs = await o.page.evaluate(() => ((window.__programs = window.__sh.getPrograms()), window.__sh.programCount));
  return { ...o, programs };
}
const until = (page, fn, arg = null, timeout = 20000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const jump = (page, to) => page.evaluate((t) => window.__sh.jump(t), to);

// -----------------------------------------------------------------------------------------------------------------
async function play(browser) {
  const { page, programs, requests, close } = await levelPage(browser);
  const boot = await page.evaluate(() => ({ ...__brief(), id: window.__sh.mission.id, guns: window.__sh.weapon.unlocked }));
  check(boot.id === 'overlap' && boot.step === 'stairs' && boot.era === 1 && boot.y === 6 && !boot.guns.includes('tandem'), 'starts on the landing of Block 17 in 2650, without the Tandem-2', boot);
  const a = await page.evaluate(() => {
    const held = __st().live?.id === 'l9_intro';
    __run(21);
    const prompt = __st().spokenLines.includes('l9_intro_sato_02');
    const can = __canHold();
    const cross = __cross('stairs', can);
    __walk(6831, 0, 12);
    __run(0.3);
    return { held, prompt, can, cross, after: __brief(), guns: window.__sh.weapon.unlocked.includes('provost') };
  });
  check(a.held && a.prompt && a.cross.over && a.after.step === 'alley' && a.guns, 'the opening, over the cut in the stairwell, the Provost-11', a);
  check(a.cross.health[1] === 100, 'falling into the cut costs nothing', a.cross);
  const b = await page.evaluate((can) => {
    const cross = __cross('alley', can);
    __walk(6876, 0, 10);
    __run(1);
    const live = __st().live?.id ?? null;
    __walk(6892, 0, 10);
    __run(0.3);
    return { cross, live, after: __brief(), said: __st().spokenLines };
  }, a.can);
  check(b.cross.over && b.after.step === 'pairs' && (b.live === 'l9_both' || b.said.includes('l9_both_ines_01')), 'over the water in the alley, and both voices', b);
  const fight = async (at, label, slot) => {
    const r = await page.evaluate(([x, z, s]) => {
      const leg = __walk(x, z, 14);
      __run(0.5);
      const f = __fight(s, () => __st().cleared, 240);
      if (window.__sh.timeline !== 1) __tap();
      return { leg, f, doors: __st().doors, waves: [__st().wave, __st().waves], after: __brief() };
    }, [X(at[0]), at[1], slot]);
    check(r.f.ok && r.waves[0] === r.waves[1], label, r);
  };
  await fight([101, 2.6], 'the first pair, then two: every wave comes and can be beaten with the SMG', 2);
  const c = await page.evaluate((l) => {
    __walk(6938, 0, 30);
    __walk(6942.5, 0, 6);
    __run(0.2);
    const store = __brief();
    __walk(l.x, l.z + 1.6, 10);
    __run(1);
    return { store, after: __brief(), gun: window.__sh.weapon.active, name: window.__sh.weapon.name };
  }, LOCKER);
  check(c.store.step === 'locker' && c.after.step === 'gauntlet' && c.gun === 'tandem', 'the LONGCASE locker hands over the Tandem-2', c);
  await page.evaluate(() => { __walk(6953, 0, 5); __walk(6958, 0, 6); });
  await fight([165.5, 3.4], 'the long gallery: two waves, with the Tandem-2', 10);
  const d = await page.evaluate(() => {
    __walk(7014, 0, 35);
    __walk(7018.5, 0, 6);
    __run(0.2);
    const start = { ...__brief(), d: __st().column.d };
    const legs = [[7023.5, -3.3], [7034.5, -3.3], [7037.8, 3.3], [7048.2, 3.3]].map(([x, z]) => __walk(x, z, 14));
    const f = __fight(2, () => __st().wave > 0 && __foes().length === 0, 90);
    if (window.__sh.timeline !== 1) __tap();
    for (const [x, z] of [[7048.2, 3.3], [7051.5, -3.3], [7062, -3.3], [7066, 0]]) legs.push(__walk(x, z, 14));
    for (let t = 0; t < 40 && !__st().visits; t++) __run(0.5);
    const mid = { visits: __st().visits, d: __st().column.d };
    legs.push(__walk(7072.5, 0, 10));
    __run(0.2);
    return { start, legs: legs.map((l) => l.short), f, mid, after: __brief() };
  });
  check(d.start.step === 'column' && d.after.step === 'pumphall' && d.mid.visits > 0 && d.mid.d > d.start.d, 'under Old Town: houses come through, the families follow', d);
  await fight([278.6, -3.6], 'the pump hall: three waves', 10);
  const e = await page.evaluate(() => {
    for (const [x, z] of [[7104, -4], [7110.5, 0], [7114.5, 0]]) __walk(x, z, 25);
    __run(0.2);
    const at = __brief();
    __walk(7126, 0, 8);
    const turned = [];
    if (__canHold()) {
      __run(6.5);
      window.__sh.simulate({ shift: true }, 0.5, 1 / 60, { renderNow: false });
      window.__sh.simulate({ shift: true, shiftPressed: false, use: true }, 0.1, 1 / 60, { renderNow: false });
    } else {
      for (let n = 0; n < 5 && !__st().wheels.held; n++) (__use(), turned.push({ ...__st().wheels }), __run(1.7));
      for (let n = 0; n < 2 && !__st().wheels.done; n++) (__use(), __run(0.1), __st().wheels.done || __tap());
    }
    __run(0.2);
    const wheels = __st().wheels;
    for (let t = 0; t < 30 && !__st().endShown; t++) __run(0.5);
    window.__sh.simulate({}, 0.5);
    const card = document.getElementById('end-card');
    return { at, turned: turned.length, wheels, end: __st().endShown, card: Boolean(card?.classList.contains('show')), title: card?.querySelector('[data-k=title]')?.textContent, stats: __st().runStats, saved: localStorage.getItem('sh-overlap-checkpoint'), dead: window.__sh.player.dead };
  });
  check(e.at.step === 'gate' && e.wheels.done && e.end && e.card && e.title === 'OVERLAP', 'both wheels, the families under the gate, and the end card', e);
  check(e.stats.deaths === 0 && e.stats.kills > 20, 'the whole level in one life, with real shots', e.stats);
  if (a.can) check((await page.evaluate(() => __st().broken)) > 0, 'links broke on the way');
  else skip('play: the cuts and the wheels inside one Overlap, links broken by two hits', NO_HOLD);
  check(!requests.some((r) => /voice\/l9_/.test(r)), 'no request for a recording that is not there');
  await samePrograms(page, programs, 'play compiles no new shader program', check);
  await close();
}

async function lazy(browser) {
  const title = await open(browser, url, '?nocutscenes=1&quality=low', {}, errors);
  const early = title.requests.filter((r) => L9_CHUNK.test(r));
  const cards = await title.page.evaluate(() => [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission));
  check(early.length === 0, 'the title requests nothing of this level', early);
  check(cards.includes('overlap') === RELEASED_IDS.includes('overlap'), 'the title shows it only when it is released', cards);
  await title.close();
  const o = await open(browser, url, '?test=1&mission=scrubber&nocutscenes=1&quality=low', {}, errors);
  await o.page.evaluate(() => window.__sh.setPaused(true));
  check(!o.requests.some((r) => L9_CHUNK.test(r)), 'nor does another level');
  await o.close();
  const { page, requests, close } = await open(browser, url, LOGIC, {}, errors);
  await page.evaluate(() => window.__sh.setPaused(true));
  check(['overlapLevel', 'overlapAudio', 'overlapFx', 'breacher'].every((n) => requests.some((r) => r.includes(`/${n}`))), 'the mission loads its own code');
  const r = await page.evaluate(async () => {
    const sh = window.__sh;
    const count = async (to) => {
      await sh.jump(to);
      if (to.startsWith('overlap')) sh.teleport(6965, 0, 2.8); // where the first wave comes
      sh.simulate({}, 0.5);
      const i = sh.getRenderInfo();
      return { id: sh.mission.id, geometries: i.geometries, textures: i.textures, styles: document.querySelectorAll('style').length, nodes: document.querySelectorAll('body *').length, mine: sh.enemies.filter((e) => String(e.groupId).startsWith('l9-')).length, tandem: sh.weapon.unlocked.includes('tandem') };
    };
    await count('overlap:gauntlet');
    const before = await count('scrubber');
    const inside = await count('overlap:gauntlet');
    return { before, inside, after: await count('scrubber') };
  });
  check(r.inside.id === 'overlap' && r.inside.mine > 0 && r.inside.tandem, 'it can be left and loaded again', r.inside);
  check(['geometries', 'textures', 'styles', 'nodes'].every((k) => r.after[k] <= r.before[k]) && r.after.mine === 0 && !r.after.tandem, 'leaving disposes all of it', { before: r.before, after: r.after });
  await close();
}

async function steps(browser) {
  const { page, programs, close } = await levelPage(browser, `${Q}&quality=high`, { viewport: { width: 800, height: 450 } });
  const all = () => page.evaluate(async () => {
    const sh = window.__sh;
    const [bad, views] = [[], []];
    const most = { calls: 0, triangles: 0 };
    for (const id of __st().steps) {
      const r = await sh.jump(`overlap:${id}`);
      if (!r.ok || __st().stepId !== id || !__stands()) bad.push([id, r.reason ?? __brief()]);
      sh.look(-Math.PI / 2, 0);
      for (const era of [1, 0]) {
        sh.setTimeline(era);
        sh.simulate({}, 0.1);
        views.push({ at: `${id}/${era}`, ...__look() });
        const i = sh.getRenderInfo();
        for (const k of ['calls', 'triangles']) if (i[k] > most[k]) Object.assign(most, { [k]: i[k], [`${k}At`]: `${id}/${era}` });
      }
      sh.setTimeline(1);
    }
    return { list: __st().steps, bad, views, most };
  });
  const dull = (s) => s.views.filter((v) => !(v.mean > 10 && v.mean < 195 && v.dev > 8 && v.hot < 0.1));
  for (const [tier, calls, tris] of [['High', 1200, 4e6], ['Medium', 800, 2e6], ['Low', 500, 0.8e6]]) {
    await page.evaluate((t) => window.__sh.setQuality(t), tier);
    const s = await all();
    check(s.list.join() === STEPS.join() && s.bad.length === 0, `${tier}: a jump to each of the 8 steps works`, s.bad);
    check(dull(s).length === 0, `${tier}: both eras are exposed at every step`, dull(s));
    check(s.most.calls <= calls && s.most.triangles <= tris, `${tier}: one era within ${calls} calls and ${tris / 1e6} M triangles`, s.most);
  }
  await samePrograms(page, programs, 'no step compiles a new shader program', check);
  await close();
}

async function stuck(browser) {
  const { page, programs, close } = await levelPage(browser);
  const falls = await page.evaluate(async (ids) => {
    const sh = window.__sh;
    const bad = [];
    for (const id of ids) {
      await sh.jump(`overlap:${id}`);
      const p = sh.player;
      sh.teleport(p.x + 2, -9, 0);
      __run(0.5);
      const after = __brief();
      if (!__stands() || after.step !== id || after.hp < 100) bad.push(after);
    }
    return bad;
  }, STEPS);
  check(falls.length === 0, 'falling out of the world puts him back on safe ground, in every step', falls);
  const deaths = await page.evaluate(async (ids) => {
    const sh = window.__sh;
    const bad = [];
    for (const id of ids) {
      for (const how of ['foot', 'hold']) {
        await sh.jump(`overlap:${id}`);
        __run(0.3);
        if (how === 'hold') sh.simulate({ shift: true }, 0.5, 1 / 60, { renderNow: false });
        sh.setArmor(0);
        sh.damagePlayer(500);
        const dead = sh.player.dead;
        sh.simulate({ shift: how === 'hold', shiftPressed: false }, 6, 1 / 60, { renderNow: false });
        if (!dead || sh.player.dead || __st().stepId !== id || !__stands()) bad.push([id, how, dead, __brief()]);
      }
    }
    // While a house is standing in the underway.
    await sh.jump('overlap:column');
    for (let t = 0; t < 40 && __st().house?.state !== 'here'; t++) __run(0.25);
    const house = __st().house?.state;
    sh.setArmor(0);
    sh.damagePlayer(500);
    sh.simulate({}, 6, 1 / 60, { renderNow: false });
    if (house !== 'here' || sh.player.dead || !__stands()) bad.push(['house', house, __brief()]);
    return bad;
  }, STEPS);
  check(deaths.length === 0, 'death respawns in every step, on foot, with the button held and while a house is there', deaths);
  const houses = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('overlap:column');
    const seen = [];
    for (let n = 0; n < 3; n++) {
      const spots = [[7029, 3.2], [7043, -3.2], [7057, 3.2]][n];
      sh.teleport(spots[0], 0, spots[1]);
      let came = false;
      for (let t = 0; t < 14 && !came; t += 1 / 20) {
        if (!__st().house || __st().house.state === 'wait') sh.teleport(spots[0], 0, spots[1]);
        sh.simulate({}, 1 / 20, 1 / 60, { renderNow: false });
        came = __st().house?.state === 'here';
      }
      const ok = __stands();
      const p0 = sh.player.x;
      const walk = __walk(sh.player.x + 5, sh.player.z, 4);
      seen.push({ came, ok, hp: sh.player.health, free: walk.x - p0 > 4.5 });
      for (let t = 0; t < 30 && __st().house; t++) __run(0.25);
    }
    return seen;
  });
  check(houses.every((h) => h.came && h.ok && h.free && h.hp === 100), 'a house that comes through never hurts or traps him', houses);
  const dry = await page.evaluate(async () => {
    const sh = window.__sh;
    const out = [];
    for (const id of ['pairs', 'gauntlet', 'pumphall']) {
      await sh.jump(`overlap:${id}`);
      __walk(sh.player.x + 7, sh.player.z, 4);
      // Shoots the SMG at the floor until nothing is left of it.
      sh.simulate({ weapon2: true }, 1, 1 / 60, { renderNow: false });
      sh.look(Math.PI / 2, -1.2);
      const used = () => Object.values(__st().cachesUsed).some(Boolean);
      for (let t = 0; t < 300 && sh.weapon.ammo + sh.weapon.reserve > 0; t++) {
        sh.healPlayer();
        sh.simulate(sh.weapon.ammo > 0 ? { fire: true } : { reload: true }, 0.25, 1 / 60, { renderNow: false });
      }
      const empty = sh.weapon.ammo + sh.weapon.reserve === 0;
      __run(4.6);
      out.push({ id, empty, hint: sh.hud?.hint ?? document.querySelector('.hud-hint')?.textContent, reserve: sh.weapon.reserve, used: used() });
    }
    return out;
  });
  check(dry.every((d) => d.empty && (/open again|magazines/.test(JSON.stringify(d.hint)) || d.reserve > 0)), 'with an empty gun there is ammunition again after a few seconds', dry);
  await samePrograms(page, programs, 'none of it compiles a new shader program', check);
  await close();
}

async function overlap(browser) {
  const { page, close } = await levelPage(browser);
  const r = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('overlap:alley');
    __run(1);
    let taps = 0;
    for (let i = 0; i < 200; i++) taps += __tap() ? 1 : 0;
    const opened = __st().overlaps;
    return { taps, opened, can: __canHold() };
  });
  check(r.taps === 200 && r.opened === 0, '200 taps shift 200 times and never open an Overlap', r);
  if (r.can) {
    const h = await page.evaluate(async (ids) => {
      const sh = window.__sh;
      let opened = 0;
      const bad = [];
      for (let i = 0; i < 50; i++) {
        __run(7);
        const n = __st().overlaps;
        sh.simulate({ shift: true }, 0.6, 1 / 60, { renderNow: false });
        opened += __st().overlaps - n;
        sh.simulate({ shiftReleased: true }, 0.1, 1 / 60, { renderNow: false });
      }
      for (const id of ids) {
        await sh.jump(`overlap:${id}`);
        sh.simulate({ shift: true }, 0.5, 1 / 60, { renderNow: false });
        sh.simulate((t) => ({ shift: true, moveZ: 1, moveX: Math.sin(t * 3) }), 1.6, 1 / 60, { renderNow: false });
        sh.simulate({ shiftReleased: true }, 0.5, 1 / 60, { renderNow: false });
        if (!__stands()) bad.push(__brief());
      }
      return { opened, bad };
    }, STEPS);
    check(h.opened === 50, '50 holds open it 50 times', h);
    check(h.bad.length === 0, 'letting go lands on free floor in every step', h.bad);
  } else skip('overlap: 50 holds always open it, letting go lands on free floor in every step', NO_HOLD);
  await close();
}

async function pairs(browser) {
  const { page, close } = await levelPage(browser);
  const can = await page.evaluate(() => __canHold());
  for (const [slot, gun] of [[10, 'Tandem-2'], [2, 'SMG']]) {
    for (const [step, x, z] of [['pairs', 101, 2.6], ['gauntlet', 165.5, 3.4], ['pumphall', 278.6, -3.6]]) {
      await jump(page, `overlap:${step}`);
      const r = await page.evaluate(([s, px, pz]) => {
        window.__sh.unlockWeapon('tandem');
        __walk(px, pz, 12);
        const f = __fight(s, () => __st().cleared, 260);
        return { ...f, gun: window.__sh.weapon.active, broken: __st().broken };
      }, [slot, X(x), z]);
      check(r.ok && (r.gun === 'tandem') === (slot === 10), `${step}: every pair falls to the ${gun} alone`, r);
    }
  }
  if (!can) skip('pairs: one pull of the Tandem-2 breaks a link, the SMG breaks it with two hits in 0.5 s', NO_HOLD);
  else check((await page.evaluate(() => __st().broken)) > 0, 'links break');
  await close();
}

async function column(browser) {
  const { page, close } = await levelPage(browser);
  const shots = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('overlap:column');
    __run(1);
    const d0 = __st().column.d;
    const guns = sh.weapon.unlocked;
    const order = ['pistol', 'smg', 'shotgun', 'carbine', 'rail', 'arc', 'launcher', 'lance', 'provost', 'tandem'];
    const fired = [];
    for (const id of guns) {
      sh.simulate({ [`weapon${order.indexOf(id) + 1}`]: true }, 1.2, 1 / 60, { renderNow: false });
      sh.look(Math.PI / 2, -0.04); // back along the lane, where they stand
      const n = sh.weapon.shotsFired;
      const hits = sh.weapon.hits;
      for (let i = 0; i < 3; i++) (sh.simulate({ fire: true }, 0.1, 1 / 60, { renderNow: false }), __run(0.8));
      fired.push({ id: sh.weapon.active, shots: sh.weapon.shotsFired - n, hits: sh.weapon.hits - hits });
    }
    return { fired, kills: __st().runStats.kills, d0, d1: __st().column.d, on: __st().column.on, step: __st().stepId };
  });
  check(shots.fired.every((f) => f.shots > 0 && f.hits === 0) && shots.kills === 0 && shots.on && shots.step === 'column', 'every weapon fired at the families hits nobody, and nothing is said of it', shots);
  const ends = [];
  for (const step of ['column', 'pumphall', 'gate']) {
    await jump(page, `overlap:${step}`);
    ends.push(await page.evaluate((id) => {
      const sh = window.__sh;
      const from = __st().column.d;
      // The soldiers are not the subject here: out of the way with them, everything else is walked.
      const clear = () => (sh.killAllEnemies({ renderNow: false }), __run(0.3));
      const at = (s) => __st().stepId === s;
      if (id === 'column') {
        for (const [x, z] of [[7023.5, -3.3], [7034.5, -3.3], [7037.8, 3.3], [7048.2, 3.3], [7051.5, -3.3], [7062, -3.3], [7066, 0], [7072.5, 0]]) (__walk(x, z, 14), clear());
      }
      if (at('pumphall')) {
        for (let t = 0; t < 90 && !__st().cleared; t++) (clear(), __run(0.5));
        for (const [x, z] of [[7074, -3.6], [7104, -4], [7110.5, 0], [7114.5, 0]]) __walk(x, z, 25);
      }
      __walk(7126, 0, 10);
      for (let n = 0; n < 12 && !__st().wheels.done; n++) (__use(), __run(0.1), __st().wheels.done || (__st().wheels.held ? __tap() : __run(1.6)));
      const gate = __brief();
      let last = 0;
      for (let t = 0; t < 120 && !__st().endShown; t++) (__run(0.25), (last = __st().column.d));
      return { id, from, gate, last, length: __st().column.length, end: __st().endShown };
    }, step));
  }
  check(ends.every((e) => e.end && e.last >= e.length - 1.5), 'all of the families get under the gate from every checkpoint, however fast he is', ends);
  const drawn = await page.evaluate(() => window.__sh.level?.crowd ?? null);
  if (!drawn) skip('column: about 20 figures are drawn and crouch under fire', NO_CROWD);
  await close();
}

async function save(browser) {
  // Progress is only kept for released levels: this page takes all eleven as released.
  const { page, close } = await levelPage(browser, `${LOGIC}&released=11`);
  const kept = [];
  for (const step of ['gauntlet', 'pumphall']) {
    await jump(page, `overlap:${step}`);
    await page.evaluate(() => (window.__old = true));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !window.__old && window.__sh?.ready === true, null, { timeout: 180000 });
    kept.push(await page.evaluate(() => ({ step: window.__sh.mission.state?.stepId, x: window.__sh.player.x, tandem: window.__sh.weapon.unlocked.includes('tandem') })));
  }
  check(kept.every((k, i) => k.step === ['gauntlet', 'pumphall'][i] && k.tandem && Math.abs(k.x - SPAWNS[k.step].x) < 1), 'a reload goes on at the checkpoint, with the Tandem-2', kept);
  await page.evaluate(HELPERS, CUTS);
  await page.evaluate(() => window.__sh.setPaused(true));
  await jump(page, 'overlap:gate');
  const end = await page.evaluate((k) => {
    window.__sh.mission.completeStep({ renderNow: false });
    for (let t = 0; t < 20 && !__st().endShown; t++) __run(0.25);
    return { end: __st().endShown, saved: localStorage.getItem(k), done: JSON.parse(localStorage.getItem('sh-progress') ?? '{}').overlap?.completions };
  }, KEY);
  check(end.end && end.saved === null && end.done === 1, 'completing it clears the checkpoint and is remembered', end);
  await close();
}

/** Real time from here on: the page runs by itself and takes real events. */
async function live(browser, options = {}, step = 'locker') {
  const o = await open(browser, url, LOGIC, options, errors);
  await jump(o.page, `overlap:${step}`);
  await o.page.evaluate(() => (window.__sh.unlockWeapon('tandem'), window.__sh.setPaused(false)));
  return o;
}
async function keys(browser) {
  const { page, close } = await live(browser);
  await page.keyboard.press('Digit0');
  check(await until(page, () => window.__sh.weapon.active === 'tandem'), 'key 0 draws the Tandem-2');
  await page.keyboard.press('Digit2');
  await until(page, () => window.__sh.weapon.active === 'smg' && window.__sh.weapon.state === 'IDLE');
  await page.mouse.move(400, 225);
  const seen = [];
  for (let n = 0; n < 14 && seen.at(-1) !== 'tandem'; n++) {
    const was = await page.evaluate(() => window.__sh.weapon.active);
    await page.mouse.wheel(0, 120);
    await until(page, (w) => window.__sh.weapon.active !== w && window.__sh.weapon.state === 'IDLE', was, 15000);
    seen.push(await page.evaluate(() => window.__sh.weapon.active));
  }
  check(seen.at(-1) === 'tandem', 'the wheel reaches it', seen);
  const era = await page.evaluate(() => window.__sh.timeline);
  await page.keyboard.press('KeyQ');
  check(await until(page, (e) => window.__sh.timeline !== e, era), 'a tap of Q shifts');
  await close();
}
async function pad(browser) {
  const { page, close } = await live(browser);
  const p = padOf(page);
  await p.set();
  const seen = [];
  for (let n = 0; n < 14 && seen.at(-1) !== 'tandem'; n++) {
    await p.press(15);
    await until(page, () => window.__sh.weapon.state === 'IDLE', null, 15000);
    seen.push(await page.evaluate(() => window.__sh.weapon.active));
  }
  check(seen.at(-1) === 'tandem', 'pad: the D-pad reaches the Tandem-2', seen);
  const n = await page.evaluate(() => window.__sh.weapon.shotsFired);
  await p.press(7);
  check(await until(page, (k) => window.__sh.weapon.shotsFired > k, n), 'pad: RT fires it');
  await close();
}
const PHONE = { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true };
const midOf = (page, selector) => page.evaluate((s) => {
  const r = [...document.querySelectorAll(s)].find((el) => el.getBoundingClientRect().width > 0).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, selector);
async function touch(browser) {
  const { page, close } = await live(browser, PHONE);
  const tap = async (s) => { const p = await midOf(page, s); await page.touchscreen.tap(p.x, p.y); };
  await page.touchscreen.tap(480, 120);
  const seen = [];
  for (let n = 0; n < 14 && seen.at(-1) !== 'tandem'; n++) {
    const was = await page.evaluate(() => window.__sh.weapon.active);
    await tap('.touch-btn-swap');
    await until(page, (w) => window.__sh.weapon.active !== w && window.__sh.weapon.state === 'IDLE', was, 15000);
    seen.push(await page.evaluate(() => window.__sh.weapon.active));
  }
  check(seen.at(-1) === 'tandem', 'phone: SWAP reaches the Tandem-2', seen);
  const era = await page.evaluate(() => window.__sh.timeline);
  await tap('.touch-btn-shift');
  check(await until(page, (e) => window.__sh.timeline !== e, era), 'phone: a tap of SHIFT shifts');
  // SHIFT stays down, the same finger turns him, and the other hand fires.
  const cdp = await page.context().newCDPSession(page);
  const [s, f] = [await midOf(page, '.touch-btn-shift'), await midOf(page, '.touch-btn-fire')];
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const was = await page.evaluate(() => ({ yaw: window.__sh.player.yaw, shots: window.__sh.weapon.shotsFired, n: window.__sh.mission.state.overlaps }));
  await send('touchStart', [{ ...s, id: 0 }]);
  await page.waitForTimeout(400);
  for (let i = 1; i <= 8; i++) await send('touchMove', [{ x: s.x - i * 9, y: s.y, id: 0 }]);
  const turned = await until(page, (w) => Math.abs(window.__sh.player.yaw - w) > 0.05, was.yaw, 10000);
  await send('touchStart', [{ x: s.x - 72, y: s.y, id: 0 }, { ...f, id: 1 }]);
  const fired = await until(page, (w) => window.__sh.weapon.shotsFired > w, was.shots, 10000);
  await send('touchEnd', []);
  check(turned && fired, 'phone: one finger holds SHIFT and turns, FIRE fires meanwhile', { turned, fired });
  if (!(await page.evaluate((n) => window.__sh.mission.state.overlaps > n, was.n))) skip('touch: the held SHIFT opens an Overlap, the toggle setting, the whole level that way', NO_HOLD);
  const covered = await page.evaluate(() => [...document.querySelectorAll('.touch-btn')].filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility === 'visible').filter((el) => {
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !el.contains(at);
  }).map((el) => el.className));
  const layers = await page.evaluate(() => [...document.querySelectorAll('.l9-layer')].map((el) => [el.id, getComputedStyle(el).visibility, getComputedStyle(el).pointerEvents]));
  check(covered.length === 0 && layers.length === 2 && layers.every(([, v, p]) => v === 'hidden' && p === 'none'), 'phone: every button takes its own tap, the hidden layers of the level take none', { covered, layers });
  await close();
}
async function phone(browser) {
  const { page, close } = await live(browser, PHONE, 'alley');
  await radioClear(page, check, ['l9_wren_underway', 'l9_nell_bags'].map((id) => [OVERLAP_LINES[id].speaker, OVERLAP_LINES[id].text]));
  await close();
}

async function silent(browser) {
  const { page, requests, close } = await levelPage(browser);
  const shown = await page.evaluate(async (ids) => {
    const sh = window.__sh;
    const seen = new Set();
    const note = () => { for (const el of document.querySelectorAll('.hud-radio-line')) seen.add(el.textContent); };
    const watch = (seconds) => { for (let t = 0; t < seconds; t += 0.5) (__run(0.5), note()); };
    await sh.mission.load('overlap', { fresh: true });
    watch(42);
    for (const id of ids.slice(1)) {
      await sh.jump(`overlap:${id}`);
      if (id === 'alley') (watch(14), sh.teleport(6872, 0, 0), watch(17));
      else if (id === 'pairs') (sh.teleport(6899, 0, 2.6), watch(9));
      else if (id === 'column') watch(36);
      else if (id === 'gate') {
        __walk(7126, 0, 10);
        for (let n = 0; n < 12 && !__st().wheels.done; n++) (__use(), __run(0.1), note(), __st().wheels.done || (__st().wheels.held ? __tap() : __run(1.6)));
        watch(4);
      } else watch(12);
    }
    return { seen: [...seen], said: __st().spokenLines };
  }, STEPS);
  const wanted = [...Object.values(OVERLAP_LINES), ...Object.values(LIVE_SCENES).flatMap((s) => s.subtitles)];
  const missing = wanted.filter((l) => !shown.seen.some((t) => t.includes(l.text))).map((l) => l.text);
  check(missing.length === 0, `all ${wanted.length} radio and live lines show as text with no recording`, missing);
  check(!requests.some((r) => /voice\/l9_/.test(r)), 'nothing asks for a recording that is not there');
  await close();
}

async function scenes(browser) {
  const { page, programs, close } = await levelPage(browser, '?test=1&mission=overlap&preview=1&cutscenes=1');
  const intro = await page.evaluate(() => {
    const on = __st().live?.id;
    __run(2);
    __use();
    __run(0.5);
    const off = __st().live;
    const p0 = window.__sh.player.x;
    __walk(p0 + 1.5, 0, 3);
    return { on, off, moved: window.__sh.player.x - p0, stands: __stands() };
  });
  check(intro.on === 'l9_intro' && !intro.off && intro.moved > 1 && intro.stands, 'Wrong Wrist plays, is skipped with USE and gives his feet back', intro);
  const both = await page.evaluate(async () => {
    await window.__sh.jump('overlap:alley');
    window.__sh.teleport(6872, 0, 0);
    __run(1);
    const on = __st().live?.id;
    __run(16);
    return { on, off: __st().live, stands: __stands() };
  });
  check(both.on === 'l9_both' && !both.off && both.stands, 'Both at Once plays and ends', both);
  await jump(page, 'overlap:gate');
  const first = await page.evaluate(() => (window.__sh.mission.completeStep({ renderNow: false }), window.__sh.cinematics.state));
  check(first.current === 'l9_outro' && Math.round(first.duration) === 45, 'Bring Me the Device starts after the gate', { current: first.current, duration: first.duration });
  const dull = [];
  const said = new Set();
  const feeds = [];
  for (let t = 1; t < 43.5; t += 1.5) {
    const s = await page.evaluate((d) => {
      const c = window.__sh.cinematics.advance(d, { renderNow: true });
      return { ...__look(), elapsed: c.elapsed, line: c.subtitle?.text, on: document.getElementById('l9-cctv').classList.contains('on') };
    }, t === 1 ? 1 : 1.5);
    if (s.line) said.add(s.line);
    feeds.push([+s.elapsed.toFixed(1), s.on]);
    if (s.mean < 4 || s.dev < 4 || s.hot > 0.15) dull.push(s);
  }
  check(dull.length === 0, 'every moment of it is lit', dull);
  check(OVERLAP_SCENES.l9_outro.subtitles.every((q) => said.has(q.text)), 'she gives the order, he asks', [...said]);
  check(feeds.every(([t, on]) => on === (t < 19 || t >= 39.4)), 'security cameras, the command post, a camera again', feeds);
  const end = () => page.evaluate(() => {
    window.__sh.cinematics.advance(2.5, { renderNow: true });
    return { current: window.__sh.cinematics.current, card: Boolean(document.getElementById('end-card')?.classList.contains('show')), glass: document.getElementById('l9-cctv').classList.contains('on'), stands: __stands(), era: window.__sh.timeline };
  });
  const played = await end();
  check(!played.current && played.card && !played.glass && played.stands, 'it ends on the end card, in bounds', played);
  await jump(page, 'overlap:gate');
  await page.evaluate(() => {
    window.__sh.mission.completeStep({ renderNow: false });
    window.__sh.cinematics.advance(22, { renderNow: false });
    window.__sh.cinematics.skip();
  });
  const cut = await end();
  check(!cut.current && cut.card && !cut.glass && cut.stands, 'skipped in the command post it ends the same way', cut);
  await samePrograms(page, programs, 'no scene compiles a new shader program', check);
  await close();
}

async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const shoot = async (page, name) => {
    await page.waitForTimeout(700); // the DOM comes to rest
    const file = path.join(SHOTS_DIR, name);
    const png = await page.screenshot({ path: file, timeout: 90000 });
    const px = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      return { w: img.width, h: img.height, ...__look(img) };
    }, png.toString('base64'));
    check(px.mean > 8 && px.mean < 210 && px.dev > 10, `${name} is a picture`, px);
  };
  const { page, close } = await levelPage(browser, '?test=1&mission=overlap&preview=1&cutscenes=1&quality=high', { viewport: { width: 1600, height: 900 } });
  await page.evaluate(() => window.__sh.setQuality('High'));
  await page.evaluate(() => { __run(21); window.__sh.look(-Math.PI / 2, -0.12); window.__sh.simulate({}, 0.1); });
  await shoot(page, 'l9-1-stairwell.png');
  await jump(page, 'overlap:alley');
  await page.evaluate(() => { __run(0.5); window.__sh.teleport(6842, 0, 0.8); __tap(); window.__sh.look(-Math.PI / 2 + 0.12, 0.05); window.__sh.simulate({}, 0.3); });
  await shoot(page, 'l9-2-old-town.png');
  await jump(page, 'overlap:pairs');
  const can = await page.evaluate(() => {
    const sh = window.__sh;
    __walk(6900, 2.6, 8);
    __run(2.5);
    const yes = __canHold();
    if (yes) __run(6.5);
    const e = __foes().find((q) => q.timeline === 1);
    const q = e?.pos ?? e?.position ?? e;
    if (q) sh.look(Math.atan2(-(q.x - sh.player.x), -(q.z - sh.player.z)), 0);
    sh.simulate({ shift: yes }, 0.5);
    return yes;
  });
  await shoot(page, 'l9-3-overlap-pair.png');
  if (!can) skip('shots: l9-3 and l9-phone-overlap show one era only', NO_HOLD);
  await jump(page, 'overlap:gauntlet');
  await page.evaluate(() => { const sh = window.__sh; sh.simulate({ weapon10: true }, 1.5); __run(3); sh.look(-Math.PI / 2, 0); sh.simulate({}, 0.1); });
  await shoot(page, 'l9-4-tandem.png');
  await jump(page, 'overlap:column');
  await page.evaluate(() => {
    __walk(7020.5, -2.6, 6);
    for (let t = 0; t < 60 && __st().house?.state !== 'here'; t++) __run(0.2);
    window.__sh.look(-Math.PI / 2 - 0.25, 0.06);
    window.__sh.simulate({}, 0.25);
  });
  await shoot(page, 'l9-5-column-collision.png');
  await jump(page, 'overlap:gate');
  await page.evaluate(() => { window.__sh.mission.completeStep({ renderNow: false }); window.__sh.cinematics.advance(5.5, { renderNow: true }); });
  await shoot(page, 'l9-6-cctv.png');
  await page.evaluate(() => window.__sh.cinematics.advance(16.5, { renderNow: true }));
  await shoot(page, 'l9-7-command-post.png');
  await close();
  const small = await levelPage(browser, LOGIC, PHONE);
  await jump(small.page, 'overlap:pairs');
  await small.page.evaluate(() => { __walk(6900, 2.6, 8); __run(2); window.__sh.look(-Math.PI / 2, 0); window.__sh.simulate({ shift: false }, 0.1); });
  await shoot(small.page, 'l9-phone-overlap.png');
  await jump(small.page, 'overlap:column');
  await small.page.evaluate(() => { __run(2); window.__sh.look(-Math.PI / 2, 0); window.__sh.simulate({}, 0.1); });
  await shoot(small.page, 'l9-phone-subtitles.png');
  await small.close();
}

// -----------------------------------------------------------------------------------------------------------------
const SECTIONS = { play, lazy, steps, stuck, overlap, pairs, column, save, silent, scenes, shots, keys, pad, touch, phone };
const REAL_TIME = ['keys', 'pad', 'touch', 'phone']; // alone, at the end
const option = (name) => {
  const at = process.argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  return at < 0 ? null : (process.argv[at].split('=')[1] ?? process.argv[at + 1] ?? '');
};
const only = option('only');
const names = only === null ? Object.keys(SECTIONS) : only.split(',').filter(Boolean);
const unknown = names.filter((n) => !(n in SECTIONS));
if (unknown.length || !names.length) {
  console.error(`No such section: ${unknown.join(', ') || '(none given)'}. There are: ${Object.keys(SECTIONS).join(', ')}`);
  process.exit(2);
}
const jobs = Math.max(1, Number(option('jobs') ?? process.env.JOBS ?? 2) || 1);
if (!url) ({ url, server } = await startPreview());
async function section(name) {
  const t0 = performance.now();
  console.log(`-- ${name}`);
  // A browser each: a section that breaks off leaves no page behind that keeps drawing and starves the others.
  const browser = await launchBrowser();
  try {
    await SECTIONS[name](browser);
  } catch (error) {
    check(false, `${name}: broke off`, String(error.message).split('\n').slice(0, 4).join(' / '));
  } finally {
    await browser.close();
  }
  console.log(`-- ${name}: done in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
try {
  const queue = names.filter((n) => !REAL_TIME.includes(n));
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (queue.length) await section(queue.shift());
  }));
  for (const n of names) if (REAL_TIME.includes(n)) await section(n);
} finally {
  server?.kill();
}
check(errors.length === 0, 'no console errors, page errors or failed requests', [...new Set(errors)].slice(0, 8).join(' | '));
console.log(`\n${checker.checks - failures.length} of ${checker.checks} checks passed, ${skipped.length} skipped (${names.join(', ')}).`);
if (skipped.length) console.log(`Not checked in this build:\n- ${skipped.join('\n- ')}`);
if (failures.length) {
  console.error(`${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(skipped.length ? 'Level 9 verified as far as this build goes.' : 'Level 9 verified.');
