// Level 10, OPEN DOOR. `node scripts/verify-level10.mjs` runs everything, `--only play,door` some of it, `--jobs 3` three
// pages at a time. Requires `npm run build` first (serves dist, or DIST=<dir>, or BASE_URL). Pictures go to SHOTS_DIR.
//
// The held door over both eras, the Colonel in both at once and the drawn crowd come from files of other owners. While
// those are stubs the checks that need them print SKIP with the reason, are counted, and are never reported as passed.
// As soon as the real parts are in the build the same checks run: the page is asked, not a list here.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { LIVE_SCENES } from '../src/cinematics/opendoorScenes.js';
import { OPENDOOR_LINES } from '../src/mission/opendoorLines.js';
import { RELEASED_IDS } from '../src/mission/registry.js';
import { ORIGIN_X, PATH, SPAWNS } from '../src/world/opendoor/layout.js';
import { SHOTS_DIR, createChecker, launchBrowser, open as openPage, padOf, radioClear, samePrograms, startPreview } from './lib/verify-kit.mjs';

const checker = createChecker();
const { check, failures, errors } = checker;
const skipped = [];
const skip = (label, why) => {
  skipped.push(label);
  console.log('      SKIP', label, `(${why})`);
};
const NO_DOOR = 'src/world/shiftModes.js is a stub in this build: the level counts the door itself and only 2411 is solid and drawn';
const NO_CROWD = 'src/cast/crowd.js is a stub in this build: the four hundred are not drawn';

const X = (x) => ORIGIN_X + x;
const KEY = 'sh-opendoor-checkpoint';
const Q = '?test=1&mission=opendoor&preview=1&nocutscenes=1';
const LOGIC = `${Q}&quality=low`;
/** What only this level may load. Vite names a chunk after its module. */
const L10_CHUNK = /\/(opendoor|opendoorLevel|opendoorAudio|opendoorFx|palisade)[-.][^/]*js/;
const STEPS = Object.keys(SPAWNS);
const HELD = ['hold_line', 'garrick_one', 'garrick_two', 'last_family'];
let url = process.env.BASE_URL;
let server = null;

// Every page takes one of `jobs` places, so sections can run side by side without crowding the machine.
const option = (name) => {
  const at = process.argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  return at < 0 ? null : (process.argv[at].split('=')[1] ?? process.argv[at + 1] ?? '');
};
const jobs = Math.max(1, Number(option('jobs') ?? process.env.JOBS ?? 3) || 1);
let busy = 0;
const waiting = [];
/** `scope`: the browser and the pages of one section, so that a section that breaks off gives its places back. */
async function open(scope, query, options = {}) {
  if (busy >= jobs) await new Promise((go) => waiting.push(go));
  else busy += 1;
  let held = true;
  const free = () => {
    if (!held) return;
    held = false;
    if (waiting.length) waiting.shift()();
    else busy -= 1;
  };
  try {
    const o = await openPage(scope.browser, url, query, options, errors);
    const close = async () => {
      scope.pages.delete(close);
      await o.close().catch(() => {});
      free();
    };
    scope.pages.add(close);
    return { ...o, close };
  } catch (error) {
    free();
    throw error;
  }
}

/** In the page: everything here plays with commands, the way a player does. */
const HELPERS = () => {
  const sh = window.__sh;
  const quiet = { renderNow: false };
  const FRAME = 1 / 60;
  window.__st = () => sh.mission.state;
  /** Is this the door of the real shift modes? */
  window.__real = () => !__st().door.own;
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
  window.__walk = (x, z, seconds = 12, { until = null, more = {} } = {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      const p = sh.player;
      if (Math.hypot(x - p.x, z - p.z) < 0.35 || until?.()) break;
      if (i % 15 === 0) sh.healPlayer();
      sh.simulate(toward(x, z, more), FRAME, FRAME, quiet);
    }
    const p = sh.player;
    return +Math.hypot(x - p.x, z - p.z).toFixed(2);
  };
  /** One press of the shift button. With the door that opens it, and lets go of it: the setting is "once". */
  window.__press = () => {
    sh.simulate({ shift: true }, FRAME, FRAME, quiet);
    sh.simulate({ shiftReleased: true }, FRAME * 2, FRAME, quiet);
  };
  window.__tap = () => (__press(), __run(0.35));
  /** Over the four gaps of the broken tier: run, jump, and shift in the air. */
  window.__tier = () => {
    for (const [edge, next, era] of [[62, 65, 0], [75, 78, 1], [88, 91, 0], [101, 104, null]]) {
      for (let n = 0; n < 3; n++) {
        __walk(7200 + edge - 4, 0, 6);
        sh.look(-Math.PI / 2, 0);
        for (let i = 0; i < 90 && sh.player.x < 7200 + edge - 0.35; i++) sh.simulate({ moveZ: 1, sprint: true }, FRAME, FRAME, quiet);
        for (let i = 0; i < 70; i++) {
          sh.simulate({ moveZ: 1, sprint: true, jump: i === 0, shift: i === 6 && era !== null && sh.timeline !== era }, FRAME, FRAME, quiet);
          if (i > 12 && sh.player.grounded !== false && sh.player.x > 7200 + next && sh.player.y > 11.9) break;
        }
        if (sh.player.x > 7200 + next - 0.3 && sh.player.y > 11.8) break;
        __run(0.5);
      }
    }
  };
  const posOf = (e) => e.pos ?? e.position ?? e;
  const dual = () => __real() && __st().door.open;
  window.__foes = () => sh.enemies.filter((e) => e.active && e.state !== 'DEAD');
  const aimAt = (q, h = 1.2) => {
    const p = sh.player;
    const [dx, dy, dz] = [q.x - p.x, q.y + h - (p.y + 1.62), q.z - p.z];
    const d = Math.hypot(dx, dy, dz);
    sh.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
    const wall = sh.raycast({ x: p.x, y: p.y + 1.62, z: p.z }, { x: dx / d, y: dy / d, z: dz / d }, d);
    return { d, clear: !wall || wall.distance > d - 0.5 };
  };
  /** Shoots whoever can be seen, with one gun, until `done`. Nothing is killed by a debug call. `held`: with the door open. */
  window.__fight = (slot, done, seconds = 120, { held = false } = {}) => {
    let t = 0;
    let turn = 0;
    if (slot) sh.simulate({ [`weapon${slot}`]: true }, 1, FRAME, quiet);
    while (t < seconds && !done()) {
      sh.healPlayer();
      const p = sh.player;
      const here = __foes().filter((e) => dual() || e.timeline === sh.timeline);
      here.sort((a, b) => Math.hypot(posOf(a).x - p.x, posOf(a).z - p.z) - Math.hypot(posOf(b).x - p.x, posOf(b).z - p.z));
      turn += 0.1;
      t += 0.1;
      if (!here.length) {
        if (!held && __foes().length && turn > 0.6) (__tap(), (turn = 0));
        else __run(0.1);
        continue;
      }
      // Two images at once: now one, now the other.
      const clear = here.filter((e) => aimAt(posOf(e)).clear || aimAt(posOf(e), 1.6).clear);
      const seen = clear[held ? Math.round(t * 10) % Math.max(1, Math.min(2, clear.length)) : 0];
      const w = sh.weapon;
      if (w.ammo <= 0) sh.simulate({ reload: true }, 0.1, FRAME, quiet);
      else if (seen) {
        if (!aimAt(posOf(seen)).clear) aimAt(posOf(seen), 1.6);
        sh.simulate({ fire: true, ads: !held }, 0.1, FRAME, quiet);
      } else if (held) __run(0.1);
      else {
        const q = posOf(here[0]);
        const k = Math.floor(t / 1.4) % 3;
        sh.simulate(toward(k === 0 ? q.x : p.x, k === 1 ? p.z + 4 : k === 2 ? p.z - 4 : q.z), 0.1, FRAME, quiet);
      }
    }
    return { ok: Boolean(done()), t: Math.round(t), left: __foes().map((e) => `${e.id}/${e.timeline}`) };
  };
  window.__brief = () => {
    const [s, p] = [__st(), sh.player];
    return { step: s.stepId, era: sh.timeline, x: +(p.x - 7200).toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1), hp: Math.round(p.health), open: s.door.open };
  };
  /** Nothing solid where he stands, something under him, and inside the level. */
  window.__stands = () => {
    const p = sh.player;
    const c = sh.testClearance(sh.timeline, p.x, p.y + 0.02, p.z, 0.05);
    const floor = sh.raycast({ x: p.x, y: p.y + 0.5, z: p.z }, { x: 0, y: -1, z: 0 }, 1.2);
    return Boolean(c && c.ok !== false && floor) && p.x > 7200 && p.x < 7664 && Math.abs(p.z) < 16;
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
  const o = await open(browser, query, options);
  await o.page.evaluate(() => window.__sh.setPaused(true));
  await o.page.evaluate(HELPERS);
  const programs = await o.page.evaluate(() => ((window.__programs = window.__sh.getPrograms()), window.__sh.programCount));
  return { ...o, programs };
}
const until = (page, fn, arg = null, timeout = 20000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
const jump = (page, to) => page.evaluate((t) => window.__sh.jump(t), to);
const same = (page, programs, what) => samePrograms(page, programs, `${what}: no new shader program`, check);

// -----------------------------------------------------------------------------------------------------------------
async function play(browser) {
  const { page, programs, requests, close } = await levelPage(browser);
  const a = await page.evaluate(() => {
    const boot = { ...__brief(), id: window.__sh.mission.id, live: __st().live?.id };
    __run(35.5);
    const legs = [__walk(7248, 0, 8), __walk(7252, 0, 6)];
    __run(0.2);
    return { boot, legs, after: __brief() };
  });
  check(a.boot.id === 'opendoor' && a.boot.step === 'gathering' && a.boot.live === 'l10_intro' && a.boot.era === 1, 'starts with the four hundred at the mouth, in 2650', a.boot);
  check(a.after.step === 'tier_one', 'the opening plays, and he walks on', a);
  const b = await page.evaluate(() => {
    const hp = window.__sh.player.health;
    __tier();
    const over = { ...__brief(), falls: __st().falls };
    __walk(7322, 0, 10);
    if (window.__sh.timeline !== 1) __tap();
    __walk(7339.6, 2.9, 12);
    __run(0.2);
    return { hp, over, after: __brief() };
  });
  check(b.over.x > 104 && b.over.y > 11.8 && b.after.step === 'tier_two', 'over the broken tier with a shift in every jump', b);
  const c = await page.evaluate(() => {
    for (const [x, z] of [[7354, 2.9], [7365, 2.9]]) __walk(x, z, 10);
    __walk(7368, -2.0, 8);
    const gun = window.__sh.weapon.active;
    const f = __fight(11, () => __st().cleared, 200);
    if (window.__sh.timeline !== 1) __tap();
    return { gun, f, doors: __st().doors, after: __brief() };
  });
  check(c.gun === 'palisade' && c.f.ok && c.doors.landing, 'the Palisade-60 off its mount, and the landing cleared with it', c);
  const d = await page.evaluate(() => {
    const out = [];
    for (const [x, z] of [[7390, 2.9], [7403, 2.9], [7409, 0], [7428, 0]]) __walk(x, z, 20);
    for (const x of [233, 263, 295]) {
      out.push(__walk(7200 + x, 0, 16));
      const n = __st().wave;
      const more = () => __st().cleared || (__foes().length === 0 && __st().wave === n && n > 0);
      out.push(__fight(2, more, 150));
      for (let t = 0; t < 24 && __st().ines < Math.min(2, n); t++) __run(1);
    }
    if (window.__sh.timeline !== 1) __tap();
    for (const x of [318, 336]) out.push(__walk(7200 + x, 0, 16));
    __run(0.2);
    return { out, ines: __st().ines, after: __brief() };
  });
  check(d.ines === 2 && d.after.step === 'chamber', 'the storm drains: three fights, and both gates from 2411', d);
  const e = await page.evaluate(() => {
    __walk(7549, 0, 12);
    __run(3);
    const hint = __st().hint;
    __press();
    __run(0.3);
    const open = { ...__st().door, live: __st().live?.id };
    const still = window.__sh.player.x;
    window.__sh.simulate({ moveZ: 1 }, 2, 1 / 60, { renderNow: false });
    const moved = window.__sh.player.x - still;
    __run(29);
    return { hint, open, moved, after: __brief(), doors: __st().doors };
  });
  check(/once|Keep it down/.test(e.hint) && e.open.open && e.open.live === 'l10_collision' && Math.abs(e.moved) < 0.2, 'the door opens under his hand, and the two cities meet', e);
  check(e.after.step === 'hold_line' && e.after.open && e.doors.bulkhead, 'the door is open when the picture comes back to his eyes', e.after);
  const f = await page.evaluate(() => {
    const legs = [__walk(7565, 0, 10), __walk(7571, 0.4, 8), __walk(7579, -2.2, 10)];
    const r = __fight(2, () => __st().stepId === 'garrick_one', 140, { held: true });
    return { legs, r, groups: __st().groups, after: __brief() };
  });
  check(f.r.ok && f.groups === 4, 'half of them are across', f);
  const g = await page.evaluate(() => {
    const one = __fight(11, () => __st().stepId === 'garrick_two', 150, { held: true });
    const two = __fight(11, () => __st().garrick.phase === 'down', 180, { held: true });
    const rest = __fight(2, () => __st().stepId === 'last_family', 200, { held: true });
    return { one, two, rest, state: __st().garrick, left: __st().door.left };
  });
  check(g.one.ok && g.two.ok && g.state.broken === 4, 'the Colonel: his tether burns out, four plates, and he is down, not dead', g);
  check(g.rest.ok && g.left >= 19, 'the dial waits for the last family', g);
  const h = await page.evaluate(() => {
    __run(37);
    const before = { ...__brief(), objective: __st().objective, hint: __st().hint, groups: __st().groups };
    __run(4);
    const rifles = __foes().length;
    __press();
    __run(0.2);
    const after = { ...__brief(), released: __st().released, foes: __foes().length, music: __st().music, stands: __stands() };
    for (let i = 0; i < 3; i++) (__run(0.5), __press());
    const clicks = __st().clicks;
    const era = window.__sh.timeline;
    for (let t = 0; t < 30 && !__st().endShown; t++) __run(0.5);
    window.__sh.simulate({}, 0.5);
    const card = document.getElementById('end-card');
    return { before, rifles, after, clicks, era, end: __st().endShown, card: card.classList.contains('show'), title: card.querySelector('[data-k=title]')?.textContent, stats: __st().runStats, saved: localStorage.getItem('sh-opendoor-checkpoint') };
  });
  check(h.before.step === 'let_go' && h.before.groups === 8 && !h.before.objective && !h.before.hint && h.rifles > 0, 'everybody is across, and nothing tells him to let go', h.before);
  check(h.after.step === 'dead_click' && h.after.released === 'let go' && h.after.era === 0 && h.after.foes === 0 && h.after.stands && h.after.music === 'off', 'he lets go: 2411, on his feet, nobody, no music', h.after);
  check(h.clicks === 3 && h.era === 0 && h.end && h.card && h.title === 'OPEN DOOR', 'three clicks and no crossing, and the end card', h);
  check(h.stats.deaths === 0 && h.stats.kills > 15, 'the whole level in one life, with real shots', h.stats);
  check(!requests.some((r) => /voice\/l10_/.test(r)), 'no request for a recording that is not there');
  await same(page, programs, 'play');
  await close();
}

async function lazy(browser) {
  await Promise.all([
    (async () => {
      const t = await open(browser, '?nocutscenes=1&quality=low');
      const early = t.requests.filter((r) => L10_CHUNK.test(r));
      const cards = await t.page.evaluate(() => [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission));
      check(early.length === 0, 'the title requests nothing of this level', early);
      check(cards.includes('opendoor') === RELEASED_IDS.includes('opendoor'), 'the title shows it only when it is released', cards);
      await t.close();
    })(),
    (async () => {
      const o = await open(browser, '?test=1&mission=scrubber&nocutscenes=1&quality=low');
      await o.page.evaluate(() => window.__sh.setPaused(true));
      check(!o.requests.some((r) => L10_CHUNK.test(r)), 'nor does another level');
      await o.close();
    })(),
    (async () => {
      const { page, requests, close } = await open(browser, LOGIC);
      await page.evaluate(() => window.__sh.setPaused(true));
      check(['opendoorLevel', 'opendoorAudio', 'opendoorFx', 'palisade'].every((n) => requests.some((r) => r.includes(`/${n}`))), 'the mission loads its own code');
      const r = await page.evaluate(async () => {
        const sh = window.__sh;
        const count = async (to) => {
          await sh.jump(to);
          if (to.startsWith('opendoor')) sh.simulate({ shift: true }, 1 / 60); // the door, and with it the soldiers
          sh.simulate({}, 0.5);
          const i = sh.getRenderInfo();
          return { id: sh.mission.id, geometries: i.geometries, textures: i.textures, styles: document.querySelectorAll('style').length, nodes: document.querySelectorAll('body *').length, mine: sh.enemies.filter((e) => String(e.groupId).startsWith('l10-')).length };
        };
        await count('opendoor:garrick_two');
        const before = await count('scrubber');
        const inside = await count('opendoor:garrick_two');
        return { before, inside, after: await count('scrubber') };
      });
      check(r.inside.id === 'opendoor' && r.inside.mine > 0, 'it can be left and loaded again', r.inside);
      check(['geometries', 'textures', 'styles', 'nodes'].every((k) => r.after[k] <= r.before[k]) && r.after.mine === 0, 'leaving disposes all of it', { before: r.before, after: r.after });
      await close();
    })(),
  ]);
}

async function steps(browser) {
  await Promise.all([['High', 1200, 1800, 4e6], ['Medium', 800, 1100, 2e6], ['Low', 500, 700, 0.8e6]].map(async ([tier, calls, both, tris]) => {
    const { page, programs, close } = await levelPage(browser, `${Q}&quality=${tier.toLowerCase()}`);
    await page.evaluate((t) => window.__sh.setQuality(t), tier);
    const s = await page.evaluate(async (held) => {
      const sh = window.__sh;
      const [bad, views] = [[], []];
      const most = { one: { calls: 0, triangles: 0 }, dual: { calls: 0, triangles: 0 } };
      const note = (at, kind) => {
        sh.simulate({}, 0.1);
        views.push({ at, ...__look() });
        const i = sh.getRenderInfo();
        for (const k of ['calls', 'triangles']) if (i[k] > most[kind][k]) Object.assign(most[kind], { [k]: i[k], [`${k}At`]: at });
      };
      for (const id of __st().steps) {
        const r = await sh.jump(`opendoor:${id}`);
        if (!r.ok || __st().stepId !== id || !__stands()) bad.push([id, r.reason ?? __brief()]);
        sh.look(-Math.PI / 2, 0);
        note(`${id}/start`, 'one');
        if (held.includes(id)) {
          __press();
          __run(id === 'hold_line' ? 36 : 8); // soldiers, families and the Colonel out
          if (!__st().door.open) bad.push([id, 'the door did not open']);
          for (const yaw of [-Math.PI / 2, Math.PI / 2]) (sh.look(yaw, 0), note(`${id}/held ${yaw < 0 ? 'east' : 'west'}`, __real() ? 'dual' : 'one'));
        } else if (id !== 'dead_click') {
          sh.setTimeline(0);
          note(`${id}/2411`, 'one');
          sh.setTimeline(1);
        }
      }
      return { list: __st().steps, bad, views, most, real: __real() };
    }, [...HELD, 'let_go']);
    const dull = s.views.filter((v) => !(v.mean > 10 && v.mean < 195 && v.dev > 8 && v.hot < 0.1));
    check(s.list.join() === STEPS.join() && s.bad.length === 0, `${tier}: a jump to each of the ${STEPS.length} steps works`, s.bad);
    check(dull.length === 0, `${tier}: every step is exposed, with the door shut and open`, dull);
    check(s.most.one.calls <= calls && s.most.one.triangles <= tris, `${tier}: one era within ${calls} calls and ${tris / 1e6} M triangles`, s.most.one);
    if (s.real) check(s.most.dual.calls <= both && s.most.dual.triangles <= tris, `${tier}: both eras within ${both} calls and ${tris / 1e6} M triangles`, s.most.dual);
    else skip(`steps: ${tier}, both eras within ${both} calls`, NO_DOOR);
    await same(page, programs, `steps, ${tier}`);
    await close();
  }));
}

async function stuck(browser) {
  await Promise.all([
    (async () => {
      const { page, programs, close } = await levelPage(browser);
      const r = await page.evaluate(async (ids) => {
        const sh = window.__sh;
        const [falls, deaths] = [[], []];
        for (const id of ids) {
          await sh.jump(`opendoor:${id}`);
          sh.teleport(sh.player.x + 2, -12, 0);
          __run(0.5);
          if (!__stands() || __st().stepId !== id) falls.push(__brief());
          for (const how of ['foot', 'door', 'slip']) {
            if (how !== 'foot' && !['chamber', 'hold_line', 'garrick_one', 'garrick_two', 'last_family', 'let_go'].includes(id)) continue;
            if (how === 'slip' && id === 'let_go') continue; // there it is the release
            await sh.jump(`opendoor:${id}`);
            __run(0.3);
            if (how !== 'foot') (__press(), __run(2.5));
            if (how === 'slip') (__press(), __run(0.4));
            sh.setArmor(0);
            sh.damagePlayer(900);
            const dead = sh.player.dead;
            sh.simulate({}, 6, 1 / 60, { renderNow: false });
            const s = __st();
            if (!dead || sh.player.dead || s.stepId !== id || !__stands() || s.door.open || (how !== 'foot' && s.remaining > 0)) deaths.push([id, how, dead, s.remaining, __brief()]);
          }
        }
        return { falls, deaths };
      }, STEPS);
      check(r.falls.length === 0, 'falling out of the world puts him back on safe ground, in every step', r.falls);
      check(r.deaths.length === 0, 'death respawns in every step: on foot, with the door open, in a slip; the door is shut and nobody shoots', r.deaths);
      await same(page, programs, 'stuck');
      await close();
    })(),
    (async () => {
      const { page, close } = await levelPage(browser);
      const cut = await page.evaluate(async () => {
        const sh = window.__sh;
        await sh.jump('opendoor:tier_one');
        const hp = sh.player.health;
        for (let n = 0; n < 3; n++) (__walk(sh.player.x + 14, 0, 8, { until: () => __st().falls > n }), __run(0.5));
        __run(1);
        const s = __st();
        __walk(sh.player.x, -8, 6);
        const legs = [__walk(7306, -8, 16), __walk(7325, 0, 10)];
        return { falls: s.falls, catwalk: s.catwalk, hp: [hp, sh.player.health], legs, after: __brief() };
      });
      check(cut.catwalk && cut.falls === 3 && cut.hp[1] === cut.hp[0] && cut.after.x > 104, 'three falls into the cut cost nothing and bring the catwalk', cut);
      const dry = await page.evaluate(async () => {
        const sh = window.__sh;
        const out = [];
        for (const id of ['tier_two', 'tier_three', 'hold_line']) {
          await sh.jump(`opendoor:${id}`);
          if (id === 'hold_line') (__press(), __run(0.3));
          sh.simulate({ weapon2: true }, 1, 1 / 60, { renderNow: false });
          sh.look(Math.PI / 2, -1.2);
          for (let t = 0; t < 400 && sh.weapon.ammo + sh.weapon.reserve > 0; t++) {
            sh.healPlayer();
            sh.simulate(sh.weapon.ammo > 0 ? { fire: true } : { reload: true }, 0.25, 1 / 60, { renderNow: false });
          }
          const empty = sh.weapon.ammo + sh.weapon.reserve === 0;
          __run(4.6);
          out.push({ id, empty, reserve: sh.weapon.reserve, reopened: Object.values(__st().cachesUsed).every((u) => !u) });
        }
        return out;
      });
      check(dry.every((d) => d.empty && (d.reserve > 0 || d.reopened)) && dry[2].reserve > 0, 'with an empty gun there is ammunition again after a few seconds, at the door without a step', dry);
      const ines = await page.evaluate(async () => {
        const sh = window.__sh;
        await sh.jump('opendoor:tier_three');
        __walk(7434, 0, 8);
        for (let t = 0; t < 40 && !__st().doors.drain1; t++) (sh.killAllEnemies({ renderNow: false }), __run(0.5));
        return { open: __st().doors.drain1, era: sh.timeline };
      });
      check(ines.open && ines.era === 1, 'the gate opens even for somebody who never goes to 2411', ines);
      await close();
    })(),
  ]);
}

async function door(browser) {
  const { page, close } = await levelPage(browser);
  const r = await page.evaluate(async () => {
    const sh = window.__sh;
    const at = () => ({ ...__st().door, step: __st().stepId, groups: __st().groups, foes: __foes().length, era: sh.timeline });
    const o = { real: __real() };
    await sh.jump('opendoor:hold_line');
    __run(4);
    o.shut = at();
    __press();
    __run(28);
    o.open = at();
    __press();
    __run(0.5);
    o.slip = at();
    __press();
    __run(0.3);
    o.caught = at();
    __press();
    __run(2);
    o.closed = at();
    o.stands = __stands();
    __run(3);
    o.quiet = at();
    __press();
    __run(1);
    o.again = at();
    // The window loses the keyboard, then the game is paused.
    window.dispatchEvent(new Event('blur'));
    __run(2);
    o.blur = at();
    return o;
  });
  check(!r.shut.open && r.shut.foes === 0 && r.shut.held === 30, 'shut, with nobody shooting, until he presses', r.shut);
  check(r.open.open && r.open.era === 0 && r.open.groups >= 1 && r.open.left < 200, 'one press and it stays open, and the families cross', r.open);
  check(r.slip.slipping && r.caught.open && !r.caught.slipping, 'a slip, caught in time', [r.slip, r.caught]);
  check(!r.closed.open && r.closed.groups === r.open.groups && r.quiet.foes === 0 && r.stands, 'not caught: shut, the last group still counts, nobody shoots', [r.closed, r.quiet]);
  check(r.again.open && r.blur.open, 'it opens again, and a window without the keyboard is no slip', [r.again, r.blur]);
  const h = await page.evaluate(async () => {
    const sh = window.__sh;
    const quiet = { renderNow: false };
    document.querySelector('[data-hold-open="off"]').click();
    const o = {};
    for (const id of ['hold_line', 'garrick_one', 'garrick_two', 'last_family']) {
      await sh.jump(`opendoor:${id}`);
      __run(1);
      const hint = __st().hint;
      sh.simulate({ shift: true }, 2, 1 / 60, quiet);
      const open = __st().door.open;
      sh.simulate({ shiftReleased: true }, 0.4, 1 / 60, quiet);
      const slip = __st().door.slipping;
      sh.simulate({ shift: true }, 0.5, 1 / 60, quiet);
      o[id] = { hint, open, slip, caught: __st().door.open && !__st().door.slipping };
    }
    document.querySelector('[data-hold-open="on"]').click();
    return o;
  });
  check(Object.values(h).every((q) => q.open && q.slip && q.caught && /^Hold/.test(q.hint)), 'with the other setting it is held, from every checkpoint', h);
  await close();
}

async function garrick(browser) {
  await Promise.all([['Palisade-60', 11], ['SMG', 2]].map(async ([gun, slot]) => {
    const { page, close } = await levelPage(browser);
    const r = await page.evaluate(async (s) => {
      await window.__sh.jump('opendoor:garrick_one');
      __press();
      const one = __fight(s, () => __st().stepId === 'garrick_two', 200, { held: true });
      const two = __fight(s, () => __st().garrick.phase === 'down', 200, { held: true });
      return { one, two, g: __st().garrick, alive: __foes().filter((e) => e.id.includes('garrick')).length };
    }, slot);
    check(r.one.ok && r.two.ok && r.g.broken === 4, `both phases with the ${gun} alone`, r);
    await close();
  }).concat((async () => {
    const { page, close } = await levelPage(browser);
    const r = await page.evaluate(async () => {
      await window.__sh.jump('opendoor:garrick_two');
      __press();
      const at = [];
      let n = 0;
      for (let t = 0; t < 180 && __st().garrick.phase !== 'down'; t++) {
        __run(1);
        if (__st().garrick.broken > n) at.push(((n = __st().garrick.broken), t + 1));
      }
      const down = __st().garrick.phase;
      for (let t = 0; t < 120 && __st().stepId === 'garrick_two'; t++) __run(1);
      return { at, down, open: __st().door.open, left: __st().door.left, step: __st().stepId, real: __real(), images: __st().garrick };
    });
    check(r.at.length === 4 && r.at[0] <= 42 && r.down === 'down' && r.open && r.step === 'last_family', 'doing nothing: a plate cracks every 40 s, and the door outlasts it', r);
    if (!r.real) skip('garrick: a plate broken by a hit on both images inside half a second', NO_DOOR);
    await close();
  })()));
}

async function release(browser) {
  const { page, programs, close } = await levelPage(browser);
  const r = await page.evaluate(async ([x0, x1]) => {
    const sh = window.__sh;
    const bad = [];
    for (let i = 0; i < 20; i++) {
      await sh.jump('opendoor:let_go');
      __press();
      __run(i % 3 === 2 ? 4 : 0.3); // early, and with the rifles on the path
      const spot = [7200 + x0 + 1 + ((i * 37) % (x1 - x0 - 2)), 0, -4.9 + ((i * 2.7) % 9.8)];
      sh.teleport(...spot);
      __press();
      const quick = { era: sh.timeline, foes: __foes().length };
      __run(1);
      const at = __brief();
      if (at.step !== 'dead_click' || at.era !== 0 || quick.era !== 0 || quick.foes || !__stands() || Math.hypot(at.x + 7200 - spot[0], at.z - spot[2]) > 9) bad.push([i, spot, quick, at]);
    }
    await sh.jump('opendoor:let_go');
    __press();
    for (let t = 0; t < 40 && __st().stepId === 'let_go'; t++) __run(0.5);
    __run(12);
    return { bad, empty: __st().released, said: __st().spokenLines, stands: __stands() };
  }, [PATH.x0, PATH.x1]);
  check(r.bad.length === 0, 'let go at 20 places of the path: on his feet in 2411, close by, and nobody there', r.bad);
  check(r.empty === 'ran out' && r.stands && r.said.includes('l10_sato_spent_alt'), 'if he never lets go the dial does, and she says so', r.empty);
  await same(page, programs, 'release');
  await close();
}

async function click(browser) {
  const { page, close } = await levelPage(browser);
  const r = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('opendoor:dead_click');
    __run(1);
    let crossed = 0;
    for (let i = 0; i < 20; i++) {
      __press();
      if (sh.timeline !== 0) crossed += 1;
      __run(0.05);
    }
    return { clicks: __st().clicks, crossed, dial: sh.viewmodel?.dial ?? null };
  });
  check(r.clicks === 20 && r.crossed === 0, '20 presses, 20 clicks, and he stays in 2411', r);
  await close();
}

async function save(browser) {
  const { page, close } = await levelPage(browser);
  const kept = [];
  for (const step of ['tier_three', 'garrick_two']) {
    await jump(page, `opendoor:${step}`);
    if (step === 'garrick_two') await page.evaluate(() => { __press(); for (let t = 0; t < 60 && !__st().garrick.broken; t++) __run(1); });
    const was = await page.evaluate(() => ((window.__old = true), __st().checkpoint));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !window.__old && window.__sh?.ready === true, null, { timeout: 180000 });
    await page.evaluate(() => window.__sh.setPaused(true));
    await page.evaluate(HELPERS);
    kept.push({ was: [was.stepId, was.cross, was.fight?.broken], now: await page.evaluate(() => ({ ...__brief(), cross: __st().cross, broken: __st().checkpoint?.fight?.broken, gun: __st().palisadeUnlocked })) });
  }
  check(kept.every((k) => k.now.step === k.was[0] && k.now.gun && !k.now.open) && kept[1].now.cross >= kept[1].was[1] - 0.01 && kept[1].now.broken === kept[1].was[2] && kept[1].was[2] >= 1, 'a reload goes on at the checkpoint, with the families and plates it had and the door shut', kept);
  await jump(page, 'opendoor:dead_click');
  const end = await page.evaluate((k) => {
    window.__sh.mission.completeStep({ renderNow: false });
    for (let t = 0; t < 20 && !__st().endShown; t++) __run(0.25);
    return { end: __st().endShown, saved: localStorage.getItem(k), done: JSON.parse(localStorage.getItem('sh-progress') ?? '{}').opendoor?.completions };
  }, KEY);
  check(end.end && end.saved === null, 'completing it clears the checkpoint', end);
  if (RELEASED_IDS.includes('opendoor')) check(end.done === 1, 'and it is remembered as done', end);
  else skip('save: a finished run is remembered on the title', 'released is false, and the campaign only keeps released missions');
  await close();
}

async function silent(browser) {
  const { page, requests, close } = await levelPage(browser);
  const shown = await page.evaluate(async () => {
    const sh = window.__sh;
    const seen = new Set();
    const note = () => { for (const el of document.querySelectorAll('.hud-radio-line')) seen.add(el.textContent); };
    const watch = (seconds, each = null) => { for (let t = 0; t < seconds; t += 0.5) (each?.(), __run(0.5), note()); };
    const to = async (id, open = true) => { await sh.jump(`opendoor:${id}`); if (open) __press(); };
    await sh.mission.load('opendoor', { fresh: true });
    watch(36);
    await to('tier_one', false);
    watch(18);
    await to('tier_two', false);
    watch(20);
    await to('tier_three', false);
    __walk(7434, 0, 8);
    watch(30, () => sh.killAllEnemies({ renderNow: false }));
    await to('chamber', false);
    watch(8);
    __press();
    watch(31);
    __press();
    watch(1);
    __press();
    await to('hold_line');
    for (let t = 0; t < 240 && __st().stepId === 'hold_line'; t++) (sh.killAllEnemies({ renderNow: false }), __run(0.5), note());
    watch(14);
    await to('garrick_two');
    // The plates crack by themselves here. The rest of the script follows from that.
    watch(185);
    await to('last_family');
    watch(20);
    await to('let_go');
    watch(6);
    __press();
    watch(14);
    await to('let_go');
    watch(40);
    return { seen: [...seen], said: __st().spokenLines };
  });
  const wanted = [...Object.values(OPENDOOR_LINES), ...Object.values(LIVE_SCENES).flatMap((s) => s.subtitles)];
  const missing = wanted.filter((l) => !shown.seen.some((t) => t.includes(l.text))).map((l) => l.text);
  check(missing.length === 0, `all ${wanted.length} lines show as text with no recording`, missing);
  check(!requests.some((r) => /voice\/l10_/.test(r)), 'nothing asks for a recording that is not there');
  await close();
}

async function scenes(browser) {
  const { page, programs, close } = await levelPage(browser, '?test=1&mission=opendoor&preview=1&cutscenes=1');
  const intro = await page.evaluate(() => {
    const on = __st().live?.id;
    __run(2);
    window.__sh.simulate({ use: true }, 1 / 60, 1 / 60, { renderNow: false });
    __run(0.5);
    const off = __st().live;
    const p0 = window.__sh.player.x;
    __walk(p0 + 1.5, window.__sh.player.z, 3);
    return { on, off, moved: window.__sh.player.x - p0, stands: __stands() };
  });
  check(intro.on === 'l10_intro' && !intro.off && intro.moved > 1 && intro.stands, 'the opening plays, is skipped with USE, and he can walk', intro);
  const c = await page.evaluate(async () => {
    const sh = window.__sh;
    const run = async (how) => {
      await sh.jump('opendoor:chamber');
      __walk(7549, 0, 12);
      __press();
      const views = [];
      for (let t = 0; t < (how === 'whole' ? 31 : 3); t += 1.5) {
        __run(1.4);
        sh.simulate({}, 0.1);
        if (__st().live) views.push({ t: __st().live.t, ...__look() });
      }
      const mid = __st().live?.id ?? null;
      if (how === 'fire') sh.simulate({ fire: true }, 0.2);
      if (how === 'slip') (__press(), sh.simulate({}, 0.2));
      return { mid, after: { ...__brief(), live: __st().live, slipping: __st().door.slipping }, stands: __stands(), views };
    };
    return { whole: await run('whole'), fire: await run('fire'), slip: await run('slip') };
  });
  const dull = c.whole.views.filter((v) => v.mean < 5 || v.dev < 5 || v.hot > 0.15);
  check(c.whole.views.length > 15 && dull.length === 0, 'the collision is lit at every moment', dull);
  check(!c.whole.mid && c.whole.after.step === 'hold_line' && c.whole.after.open && c.whole.stands, 'it ends in his eyes with the door open', c.whole.after);
  check(c.fire.mid && !c.fire.after.live && c.fire.after.step === 'hold_line' && c.fire.after.open && c.fire.stands, 'FIRE skips it, and the door stays open', c.fire.after);
  check(c.slip.mid && !c.slip.after.live && c.slip.after.slipping && c.slip.stands, 'letting go in it ends the picture at once', c.slip.after);
  await same(page, programs, 'scenes');
  await close();
}

const PHONE = { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true };
async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const shoot = async (page, name) => {
    await page.waitForTimeout(700); // the DOM comes to rest
    const png = await page.screenshot({ path: path.join(SHOTS_DIR, name), timeout: 90000 });
    const px = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      return { w: img.width, h: img.height, ...__look(img) };
    }, png.toString('base64'));
    check(px.mean > 8 && px.mean < 210 && px.dev > 10, `${name} is a picture`, px);
  };
  const big = async (list) => {
    const { page, close } = await levelPage(browser, '?test=1&mission=opendoor&preview=1&cutscenes=1&quality=high', { viewport: { width: 1600, height: 900 } });
    await page.evaluate(() => window.__sh.setQuality('High'));
    for (const [name, step, fn] of list) {
      if (step) await jump(page, `opendoor:${step}`);
      await page.evaluate(fn);
      await shoot(page, name);
    }
    if (list[0][1] === 'chamber' && !(await page.evaluate(() => __real()))) skip('shots: l10-3 to l10-5 show one era only', NO_DOOR);
    await close();
  };
  await Promise.all([
    big([
      ['l10-1-gathering.png', null, () => { __run(6); window.__sh.look(Math.PI / 2 - 0.5, -0.06); window.__sh.simulate({}, 0.1); }],
      ['l10-2-descent.png', 'tier_one', () => { __walk(7260, 2, 6); window.__sh.look(-Math.PI / 2 - 0.25, -0.12); window.__sh.simulate({}, 0.3); }],
      ['l10-6-palisade.png', 'tier_two', () => { for (const [x, z] of [[7354, 2.9], [7365, 2.9], [7368, -2]]) __walk(x, z, 9); window.__sh.simulate({ weapon11: true }, 1.5); window.__sh.look(-Math.PI / 2, 0); __run(1); window.__sh.simulate({ ads: false }, 0.1); }],
    ]),
    big([
      ['l10-3-collision.png', 'chamber', () => { __walk(7549, 0, 12); __press(); __run(13.5); window.__sh.simulate({}, 0.1); }],
      ['l10-4-path-held.png', 'hold_line', () => { __press(); __run(12); window.__sh.look(-Math.PI / 2 - 0.12, 0.02); window.__sh.simulate({}, 0.1); }],
      ['l10-5-garrick-plates.png', 'garrick_two', () => {
        __press();
        __run(3);
        const e = __foes().find((q) => String(q.id).includes('garrick'));
        const q = e?.pos ?? e?.position ?? e;
        if (q) window.__sh.look(Math.atan2(-(q.x - window.__sh.player.x), -(q.z - window.__sh.player.z)), -0.02);
        window.__sh.simulate({}, 0.1);
      }],
      ['l10-7-dusk-after.png', 'dead_click', () => { __run(5); window.__sh.look(-Math.PI / 2 - 0.2, 0.06); window.__sh.simulate({}, 0.1); }],
    ]),
    (async () => {
      const { page, close } = await levelPage(browser, LOGIC, PHONE);
      await jump(page, 'opendoor:hold_line');
      await page.evaluate(() => { __press(); __run(8); window.__sh.look(-Math.PI / 2, 0); window.__sh.simulate({}, 0.1); });
      await shoot(page, 'l10-phone-hold.png');
      await jump(page, 'opendoor:chamber');
      await page.evaluate(() => { __walk(7549, 0, 12); __run(1); window.__sh.look(-Math.PI / 2, 0); window.__sh.simulate({}, 0.1); });
      await shoot(page, 'l10-phone-subtitles.png');
      await close();
    })(),
  ]);
  const o = await levelPage(browser);
  const drawn = await o.page.evaluate(() => Boolean(window.__sh.level?.crowds?.crossing?.count));
  if (!drawn) skip('shots: the four hundred in the pictures', NO_CROWD);
  await o.close();
}

/** Real time from here on: the page runs by itself and takes real events. */
async function live(browser, options = {}, step = 'hold_line') {
  const o = await open(browser, LOGIC, options);
  await jump(o.page, `opendoor:${step}`);
  await o.page.evaluate(() => window.__sh.setPaused(false));
  return o;
}
const doorIs = (page, on, timeout) => until(page, (w) => window.__sh.mission.state.door.open === w, on, timeout);
const slips = (page, on) => until(page, (w) => window.__sh.mission.state.door.slipping === w, on);
async function keys(browser) {
  const { page, close } = await live(browser);
  await page.keyboard.press('Minus');
  check(await until(page, () => window.__sh.weapon.active === 'palisade'), 'the minus key draws the Palisade-60');
  await page.keyboard.press('KeyQ');
  check(await doorIs(page, true), 'Q opens the door, and it stays');
  await page.waitForTimeout(600);
  await page.keyboard.press('KeyQ');
  const slip = await slips(page, true);
  await page.keyboard.press('KeyQ');
  check(slip && (await slips(page, false)) && (await doorIs(page, true)), 'Q again lets it slip, and Q catches it');
  await close();
}
async function pad(browser) {
  const { page, close } = await live(browser);
  const p = padOf(page);
  await p.set();
  await p.press(4);
  check(await doorIs(page, true), 'pad: LB opens the door');
  const n = await page.evaluate(() => window.__sh.weapon.shotsFired);
  await p.press(7);
  check(await until(page, (k) => window.__sh.weapon.shotsFired > k, n), 'pad: RT fires meanwhile');
  await p.press(4);
  const slip = await slips(page, true);
  await p.press(4);
  check(slip && (await slips(page, false)), 'pad: LB slips and catches it');
  await close();
}
const midOf = (page, selector) => page.evaluate((s) => {
  const r = [...document.querySelectorAll(s)].find((el) => el.getBoundingClientRect().width > 0).getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, selector);
async function touch(browser) {
  const { page, close } = await live(browser, PHONE);
  await page.touchscreen.tap(480, 120);
  const s = await midOf(page, '.touch-btn-shift');
  await page.touchscreen.tap(s.x, s.y);
  check(await doorIs(page, true), 'phone: one tap of SHIFT opens the door, and it stays');
  const cdp = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const f = await midOf(page, '.touch-btn-fire');
  const shotsBefore = await page.evaluate(() => window.__sh.weapon.shotsFired);
  await send('touchStart', [{ ...f, id: 0 }]);
  check(await until(page, (n) => window.__sh.weapon.shotsFired > n, shotsBefore), 'phone: FIRE fires with the door open');
  await send('touchEnd', []);
  const covered = await page.evaluate(() => [...document.querySelectorAll('.touch-btn')].filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility === 'visible').filter((el) => {
    const r = el.getBoundingClientRect();
    return !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }).map((el) => el.className));
  const layers = await page.evaluate(() => [...document.querySelectorAll('[id^="l10-"]')].map((el) => [el.id, getComputedStyle(el).pointerEvents]));
  check(covered.length === 0 && layers.every(([, p]) => p === 'none'), 'phone: every button takes its own tap, the layers of the level take none', { covered, layers });
  // And with a real finger that stays down, and turns him.
  await page.evaluate(() => document.querySelector('[data-hold-open="off"]').click());
  await jump(page, 'opendoor:hold_line');
  const yaw = await page.evaluate(() => window.__sh.player.yaw);
  await send('touchStart', [{ ...s, id: 0 }]);
  const held = await doorIs(page, true);
  for (let i = 1; i <= 8; i++) await send('touchMove', [{ x: s.x - i * 9, y: s.y, id: 0 }]);
  const turned = await until(page, (y) => Math.abs(window.__sh.player.yaw - y) > 0.05, yaw, 10000);
  const still = await page.evaluate(() => window.__sh.mission.state.door);
  await send('touchEnd', []);
  check(held && turned && still.open && !still.slipping && (await slips(page, true)), 'phone: a held finger keeps it open and turns him, lifting it is the slip', { held, turned, still });
  await close();
}
async function phone(browser) {
  const { page, close } = await live(browser, PHONE, 'tier_two');
  await radioClear(page, check, ['l10_hart_pa', 'l10_garrick_door'].map((id) => [OPENDOOR_LINES[id].speaker, OPENDOOR_LINES[id].text]));
  await close();
}

// -----------------------------------------------------------------------------------------------------------------
const SECTIONS = { play, lazy, steps, stuck, door, garrick, release, click, save, silent, scenes, shots, keys, pad, touch, phone };
const REAL_TIME = ['keys', 'pad', 'touch', 'phone']; // alone, at the end
const only = option('only');
const names = only === null ? Object.keys(SECTIONS) : only.split(',').filter(Boolean);
const unknown = names.filter((n) => !(n in SECTIONS));
if (unknown.length || !names.length) {
  console.error(`No such section: ${unknown.join(', ') || '(none given)'}. There are: ${Object.keys(SECTIONS).join(', ')}`);
  process.exit(2);
}
if (!url) ({ url, server } = await startPreview());
const browser = await launchBrowser();
async function section(name) {
  const t0 = performance.now();
  const scope = { browser, pages: new Set() };
  try {
    await SECTIONS[name](scope);
  } catch (error) {
    check(false, `${name}: broke off`, String(error.message).split('\n').slice(0, 4).join(' / '));
  }
  for (const close of [...scope.pages]) await close();
  console.log(`-- ${name}: done in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}
try {
  await Promise.all(names.filter((n) => !REAL_TIME.includes(n)).map(section));
  for (const n of names) if (REAL_TIME.includes(n)) await section(n);
} finally {
  await browser.close();
  server?.kill();
}
check(errors.length === 0, 'no console errors, page errors or failed requests', [...new Set(errors)].slice(0, 8).join(' | '));
console.log(`\n${checker.checks - failures.length} of ${checker.checks} checks passed, ${skipped.length} skipped (${names.join(', ')}).`);
if (skipped.length) console.log(`Not checked in this build:\n- ${skipped.join('\n- ')}`);
if (failures.length) {
  console.error(`${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(skipped.length ? 'Level 10 verified as far as this build goes.' : 'Level 10 verified.');
