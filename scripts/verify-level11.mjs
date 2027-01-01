// Level 11 (THREE DAYS) in a real browser. Run `npm run build` first (serves dist, or BASE_URL).
// `--only play,ending` runs some of it, `--jobs 3` at a time. Every section stands alone in its own page; the ones
// that run on real time go one by one at the end. Level 11 is not released yet, so it is opened with preview=1.
import { BEACON_AT, HIDDEN_DATE, OFFICE, ORIGIN_X, SPAWNS, THEN_DATE, TRAM_BOARD } from '../src/world/threedays/layout.js';
import { THREEDAYS_CHECKPOINT_KEY, THREEDAYS_STEPS } from '../src/mission/threedays.js';
import { THREEDAYS_LINES } from '../src/mission/threedaysLines.js';
import { createChecker, launchBrowser, open, padOf, radioClear, samePrograms, shot, startPreview } from './lib/verify-kit.mjs';

const checker = createChecker();
const { check, failures, errors } = checker;
let url = process.env.BASE_URL;
let server = null;
const X = ORIGIN_X;
const L11 = /\/(threedays|threedaysLevel|threedaysFx|threedaysAudio|beacon)[-.][^/]*js/;
const BASE = '?mission=threedays&preview=1';
const LOGIC = `${BASE}&test=1&nocutscenes=1&quality=low`;
const PHONE = { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true };

/** In page: move with real movement and collision, look at a point, wait. */
const HELPERS = () => {
  const sh = window.__sh;
  const quiet = { renderNow: false };
  window.__st = () => sh.mission.state;
  window.__run = (seconds) => sh.simulate({}, seconds, 1 / 60, quiet);
  window.__walk = (x, z, { seconds = 30, sprint = false } = {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      const p = sh.player;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 0.35 || __st().scene) break;
      const [dx, dz, s, c] = [(x - p.x) / d, (z - p.z) / d, Math.sin(p.yaw), Math.cos(p.yaw)];
      sh.simulate({ moveX: dx * c - dz * s, moveZ: -dx * s - dz * c, sprint }, 1 / 60, 1 / 60, quiet);
    }
    const p = sh.player;
    return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), short: +Math.hypot(x - p.x, z - p.z).toFixed(2) };
  };
  window.__aim = (t) => {
    const p = sh.player;
    const [dx, dy, dz] = [t.x - p.x, t.y - (p.y + 1.62), t.z - p.z];
    sh.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  };
  window.__until = (test, seconds) => {
    let t = 0;
    for (; t < seconds && !test(__st()); t += 0.25) __run(0.25);
    return { ok: Boolean(test(__st())), t };
  };
};
async function level(browser, query = LOGIC, options) {
  const o = await open(browser, url, query, options, errors);
  await o.page.evaluate(() => window.__sh.setPaused(true));
  await o.page.evaluate(HELPERS);
  return { ...o, programs: await o.page.evaluate(() => ((window.__programs = window.__sh.getPrograms()), window.__sh.programCount)) };
}
const until = (page, fn, arg = null, timeout = 45000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);

/** From the grass to the card on foot, with every line that is not a matter of luck. */
async function play(browser) {
  const { page, programs, close } = await level(browser, `${LOGIC}&released=11`);
  const gone = await page.evaluate(([x0, board]) => {
    const sh = window.__sh;
    sh.mission.start({ fresh: true });
    const out = { spots: [] };
    const go = (x, z, o) => out.spots.push(__walk(x0 + x, z, o).short);
    go(24, 2.4);
    __run(12);
    go(44, -1.5);
    out.quarrel = __until((s) => s.stepIndex > 1, 60).ok;
    go(81, 1);
    __run(16);
    for (const [x, z] of [[110, 1], [136, 3.5], [160, 2], [184, 5], [208, 3], [229, 1], [290, 1], [342, 1.2], [352, 1.2], [375.6, 1.6], [375.6, -3.4]]) go(x, z);
    out.step = __st().stepId;
    __run(8);
    __aim(board);
    out.date = __until((s) => s.stepId === 'barrier', 40).ok;
    out.found = __st().found;
    go(375.6, 2.4);
    go(418, 3);
    out.beacon = __until((s) => s.beacon.given, 30).ok;
    go(450, 2);
    out.end = __until((s) => s.endShown, 90).ok;
    out.lines = __st().spokenLines;
    out.heard = __st().heard.length;
    out.seconds = __st().runStats.seconds;
    return out;
  }, [X, TRAM_BOARD]);
  check(Math.max(...gone.spots) < 0.6, 'the whole way can be walked, nothing in it', gone.spots.join(' '));
  check(gone.step === 'office' && gone.quarrel && gone.date && gone.found && gone.beacon && gone.end, 'park, quarrel, Ines, bridge, office, barrier, ending, in order', { ...gone, lines: undefined, spots: undefined });
  const missing = Object.keys(THREEDAYS_LINES).filter((id) => id !== 'l11_sato_click' && !gone.lines.includes(id));
  check(missing.length === 0 && gone.heard > 6, 'every line of the story was said', missing);
  await samePrograms(page, programs, 'no shader program was built on the way', check);
  await close();
}

async function lazy(browser) {
  const { page, requests, close } = await open(browser, url, '?nocutscenes=1&quality=low', {}, errors);
  const mine = () => requests.filter((r) => L11.test(r) || /\/l11_[a-z_0-9]+\.mp3/.test(r));
  const title = await page.evaluate(() => [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission));
  check(!title.includes('threedays') && mine().length === 0, 'the title neither shows nor loads Level 11', mine());
  await close();
  const two = await open(browser, url, `${LOGIC}&released=11`, {}, errors);
  const loaded = new Set(two.requests.filter((r) => L11.test(r)).map((r) => r.match(L11)[1]));
  check(['threedaysLevel', 'beacon'].every((c) => loaded.has(c)), 'Level 11 comes in chunks of its own', [...loaded]);
  const others = two.requests.filter((r) => /(bulwark|transit|recovery|harbour|spine|scrubber)Level[-.]/.test(r));
  check(others.length === 0, 'and brings no other level with it', others);
  const swap = () => two.page.evaluate(async () => {
    for (const id of ['sealing', 'threedays']) await window.__sh.mission.load(id, { fresh: true });
    return window.__sh.getRenderInfo();
  });
  const a = await swap();
  const b = await swap();
  check(b.geometries <= a.geometries + 8 && b.textures <= a.textures + 4 && b.programs <= a.programs + 2, 'leaving it gives everything back', { a: [a.geometries, a.textures, a.programs], b: [b.geometries, b.textures, b.programs] });
  await two.close();
}

async function steps(browser) {
  const { page, programs, close } = await level(browser);
  const rows = await page.evaluate((ids) => ids.map((id) => {
    const sh = window.__sh;
    const at = sh.mission.skipTo(id).ok && __st().stepId === id;
    __run(1);
    sh.mission.resetSection();
    __run(0.5);
    const back = __st().stepId === id && !sh.getState().player?.dead;
    return { id, at, back, y: sh.player.y, people: Object.values(__st().people).filter((p) => p.present).length };
  }), THREEDAYS_STEPS.map((s) => s.id));
  check(rows.every((r) => r.at && r.back && Math.abs(r.y) < 0.1 && r.people >= 2), 'every step can be jumped to and comes back after a death', rows.map((r) => `${r.id}:${r.people}`).join(' '));
  await samePrograms(page, programs, 'no shader program built by the jumps', check);
  await close();
}

/** Into every corner he can reach, straight on: he never falls out and can always go on. */
async function stuck(browser) {
  const { page, close } = await level(browser);
  const bad = await page.evaluate(([spawns, x0]) => {
    const sh = window.__sh;
    const out = [];
    for (const [name, s] of Object.entries(spawns)) {
      const step = { meet: 'meet_ines', far: 'bridge' }[name] ?? name;
      sh.mission.skipTo(step, { renderNow: false });
      for (let i = 0; i < 12; i++) {
        sh.teleport(s.x, s.y, s.z, (i / 12) * Math.PI * 2);
        sh.simulate((t) => ({ moveZ: 1, sprint: true, jumpPressed: Math.floor(t * 60) % 50 === 0 }), 4, 1 / 60, { renderNow: false });
        const p = { ...sh.player };
        __walk(s.x, s.z, { seconds: 8 });
        const q = sh.player;
        if (p.y < -0.5 || p.y > 2.6 || p.x < x0 - 8 || Math.hypot(q.x - p.x, q.z - p.z) < 1) out.push([name, i, +(p.x - x0).toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)]);
      }
    }
    return out;
  }, [SPAWNS, X]);
  check(bad.length === 0, 'he cannot fall out or get stuck, whichever way he runs', bad);
  await close();
}

async function click(browser) {
  const { page, close } = await level(browser);
  const r = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('park');
    __run(1);
    const was = sh.timeline;
    for (let i = 0; i < 5; i++) {
      sh.simulate({ shiftPressed: true }, 1 / 60, 1 / 60, { renderNow: false });
      __run(1);
    }
    __run(5);
    return { was, now: sh.timeline, clicks: __st().runStats.clicks, line: __st().spokenLines.includes('l11_sato_click') };
  });
  check(r.was === 0 && r.now === 0 && r.clicks === 5 && r.line, 'the cuff clicks, the year stays, Sato says a word', r);
  await close();
}

async function beacon(browser) {
  const { page, programs, close } = await level(browser);
  const r = await page.evaluate(([at, x0]) => {
    const sh = window.__sh;
    const fire = () => sh.simulate({ fire: true, firePressed: true }, 1 / 60, 1 / 60, { renderNow: false });
    const out = {};
    sh.mission.skipTo('barrier');
    out.before = [...sh.weapon.unlocked];
    __walk(at.x - 2, at.z - 1.6);
    out.given = __until((s) => s.beacon.given, 30).ok;
    __run(2);
    out.active = sh.weapon.active;
    __aim({ ...__st().people.ines, y: 1.2 });
    __run(0.6);
    out.lowered = __st().beacon.lowered;
    fire();
    __run(0.3);
    out.atHer = __st().beacon.fired;
    sh.look(Math.PI, 0.9);
    __run(0.6);
    out.raised = !__st().beacon.lowered;
    out.shots = [];
    for (let i = 0; i < 4; i++) {
      fire();
      __run(3.5);
      out.shots.push(__st().beacon.fired);
    }
    out.left = sh.weapon.ammo + sh.weapon.reserve;
    sh.teleport(x0 + 444, 0, 2, Math.PI, 0.9);
    __run(1);
    return out;
  }, [BEACON_AT, X]);
  check(r.before.length === 0 && r.given && r.active === 'beacon', 'Ines gives him the Beacon-3', r);
  check(r.lowered && r.atHer === 0 && r.raised, 'he lowers it in front of a person, and it does not fire');
  check(r.shots.join() === '1,2,3,3' && r.left === 0, 'three flares and no fourth', r.shots);
  await samePrograms(page, programs, 'pistol and flares built no shader program', check);
  await close();
}

async function date(browser) {
  const { page, close } = await level(browser, BASE + '&test=1&nocutscenes=1&quality=low&released=11');
  const read = () => page.evaluate(() => document.body.innerText + [...document.querySelectorAll('[id^=hud]')].map((e) => e.textContent).join(' '));
  const early = await read();
  check(!/1[0-9] OCT|12 October|fifteenth/i.test(early), 'no screen gives the date away before he knows it', early.match(/.{0,20}(1[0-9] OCT|12 October|fifteenth).{0,20}/i)?.[0] ?? HIDDEN_DATE);
  const told = await page.evaluate((o) => {
    window.__sh.mission.skipTo('office');
    window.__sh.teleport((o.minX + o.maxX) / 2, 0, -5, Math.PI, 0);
    return __until((s) => s.dated, 70);
  }, OFFICE);
  check(told.ok && told.t > 30, 'whoever does not look out of the window is told', told);
  const late = await read();
  check(late.includes(THEN_DATE), 'and from then on it stands on the screen', THEN_DATE);
  const look = await page.evaluate(([o, board]) => {
    window.__sh.mission.skipTo('office');
    window.__sh.teleport((o.minX + o.maxX) / 2, 0, -5);
    __aim(board);
    return __until((s) => s.dated, 20);
  }, [OFFICE, TRAM_BOARD]);
  check(look.ok && look.t < 8, 'whoever does, finds it', look);
  await close();
}

async function ending(browser) {
  const { page, programs, close } = await level(browser, `${LOGIC}&released=11`, { viewport: { width: 1280, height: 720 } });
  const r = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('ending');
    const talk = __until((s) => s.ending, 60);
    const x = sh.player.x;
    sh.look(-Math.PI / 2, 0);
    sh.simulate({ moveZ: 1 }, 2, 1 / 60, { renderNow: false });
    const moved = Math.abs(sh.player.x - x);
    const end = __until((s) => s.endShown, 20);
    return { talk, moved, end, lines: __st().spokenLines };
  });
  check(r.talk.ok && r.moved > 3 && r.end.ok && r.end.t > 5, 'it fades slowly, and he can walk until it is dark', { ...r, lines: undefined });
  check(['l11_ines_days', 'l11_okafor_stop', 'l11_brandt_build'].every((l) => r.lines.includes(l)), 'the last three lines');
  await page.evaluate(() => window.__sh.setPaused(false));
  await until(page, () => document.getElementById('end-card').classList.contains('show'), null, 20000);
  await page.waitForTimeout(2000);
  const card = await page.evaluate(() => {
    const seen = (e) => e.getBoundingClientRect().width > 0;
    const root = document.getElementById('end-card');
    return { stats: [...root.querySelectorAll('.ec-stat span')].filter(seen).map((e) => e.textContent), buttons: [...root.querySelectorAll('button')].filter(seen).map((e) => e.textContent.trim()), text: root.innerText };
  });
  check(card.stats.join() === 'Time,Clicks', 'the card counts time and clicks', card.stats);
  check(card.buttons.length === 2 && !/next/i.test(card.buttons.join()), 'no next shift: play again, or choose a mission', card.buttons);
  check(/three days to the fifteenth/i.test(card.text), 'the card has the last word');
  await shot(page, 'l11-card.png');
  await samePrograms(page, programs, 'no shader program built by the ending', check);
  await close();
}

async function save(browser) {
  const { page, close } = await level(browser);
  const kept = [];
  for (const step of ['street', 'ending']) {
    await page.evaluate((s) => window.__sh.mission.skipTo(s), step);
    const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.stepId, THREEDAYS_CHECKPOINT_KEY);
    await page.evaluate(() => (window.__old = true));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !window.__old && window.__sh?.ready === true, null, { timeout: 180000 });
    kept.push(await page.evaluate((v) => ({ saved: v, step: window.__sh.mission.state.stepId, guns: window.__sh.weapon.unlocked }), saved));
  }
  check(kept[0].step === 'street' && kept[0].guns.length === 0 && kept[1].step === 'ending' && kept[1].guns.join() === 'beacon', 'a reload goes on where he was, with what he had', kept);
  await close();
}

async function scenes(browser) {
  const { page, programs, close } = await level(browser, `${BASE}&test=1&cutscenes=1&quality=low`);
  const r = await page.evaluate((spawns) => {
    const sh = window.__sh;
    const out = {};
    const scene = () => sh.cinematics.current;
    sh.mission.start({ fresh: true });
    out.intro = scene();
    sh.cinematics.advance(21);
    out.introDone = scene() == null && Math.abs(sh.player.x - spawns.park.x) < 0.5;
    sh.mission.skipTo('bridge');
    __walk(spawns.bridge.x + 9, 1);
    __run(0.1);
    out.bridge = scene();
    sh.cinematics.advance(41);
    out.bridgeDone = scene() == null && Math.abs(sh.player.x - spawns.far.x) < 0.6;
    out.ines = __st().people.ines;
    sh.mission.skipTo('bridge');
    __walk(spawns.bridge.x + 9, 1);
    __run(0.1);
    sh.cinematics.skip();
    sh.cinematics.advance(1.5);
    __run(0.5);
    out.skipped = scene() == null && Math.abs(sh.player.x - spawns.far.x) < 1.5;
    return out;
  }, SPAWNS);
  check(r.intro === 'l11_intro' && r.introDone, 'the opening plays and leaves him in the park', r.intro);
  check(r.bridge === 'l11_bridge' && r.bridgeDone && r.ines.present, 'the bridge plays and hands him over at the far end', r);
  check(r.skipped, 'skipping it does the same');
  // A few frames of each, to look at.
  for (const [step, times] of [['park', [5, 12, 17]], ['bridge', [5, 16, 28]]]) {
    await page.evaluate(([s, b]) => {
      if (s === 'park') return window.__sh.mission.start({ fresh: true });
      window.__sh.mission.skipTo('bridge');
      __walk(b.x + 9, 1);
      return __run(0.1);
    }, [step, SPAWNS.bridge]);
    let at = 0;
    for (const t of times) {
      await page.evaluate((d) => window.__sh.cinematics.advance(d), t - at);
      at = t;
      await shot(page, `l11-scene-${step}-${t}.png`);
    }
    await page.evaluate(() => window.__sh.cinematics.advance(45));
  }
  await samePrograms(page, programs, 'the scenes built no shader program', check);
  await close();
}

async function silent(browser) {
  const ctx = '?mission=threedays&preview=1&nocutscenes=1&test=1&quality=low&nosound=1';
  const { page, close } = await level(browser, ctx);
  await page.evaluate(() => { for (const p of [HTMLMediaElement.prototype]) p.play = () => Promise.reject(new Error('blocked')); });
  const r = await page.evaluate(() => {
    window.__sh.mission.skipTo('ending');
    return __until((s) => s.endShown, 90);
  });
  check(r.ok, 'without a single sound the ending still comes', r);
  await close();
}

const inPlay = (page) => page.waitForFunction(() => window.__sh.mission.id === 'threedays' && window.__sh.getState().playing, null, { timeout: 180000 });
const fired = (page) => until(page, () => window.__sh.mission.state.beacon.fired > 0, null, 30000);

async function keys(browser) {
  const { page, close } = await open(browser, url, '?nocutscenes=1&quality=low&released=11', { viewport: { width: 640, height: 360 } }, errors);
  await page.evaluate(() => document.querySelector('[data-mission=threedays]').click());
  await page.keyboard.press('Enter');
  await inPlay(page);
  await page.evaluate(() => window.__sh.mission.skipTo('park'));
  const x = await page.evaluate(() => window.__sh.player.x);
  await page.keyboard.down('KeyW');
  const walks = await until(page, (v) => window.__sh.player.x > v + 1, x);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyQ');
  const clicks = await until(page, () => window.__sh.mission.state.runStats.clicks > 0, null, 10000);
  await page.evaluate(() => { window.__sh.mission.skipTo('ending'); window.__sh.look(Math.PI, 0.9); });
  await page.waitForTimeout(1200);
  await page.mouse.move(320, 180);
  await page.mouse.down();
  const flare = await fired(page);
  await page.mouse.up();
  check(walks && clicks && flare, 'keyboard and mouse: W walks, Q clicks, the button fires a flare', { walks, clicks, flare });
  await close();
}

async function pad(browser) {
  const { page, close } = await open(browser, url, '?nocutscenes=1&quality=low&released=11', { viewport: { width: 640, height: 360 } }, errors);
  const { set, press } = padOf(page);
  for (let i = 0; i < 10; i++) await press(15);
  const sel = await page.evaluate(() => document.querySelector('#mission-select [aria-checked=true]').dataset.mission);
  await press(0);
  await inPlay(page);
  await page.evaluate(() => window.__sh.mission.skipTo('park'));
  await press(3);
  const clicks = await until(page, () => window.__sh.mission.state.runStats.clicks > 0, null, 10000);
  await page.evaluate(() => { window.__sh.mission.skipTo('ending'); window.__sh.look(Math.PI, 0.9); });
  await page.waitForTimeout(1200);
  await set({ 7: 1 });
  const flare = await fired(page);
  await set({});
  check(sel === 'threedays' && clicks && flare, 'pad: the eleventh card, Y clicks, RT fires a flare', { sel, clicks, flare });
  await close();
}

async function touch(browser) {
  const { page, close } = await open(browser, url, '?nocutscenes=1&quality=low&released=11', PHONE, errors);
  await page.tap('#play-overlay');
  await page.tap('[data-mission=threedays]');
  await page.tap('#play-cta');
  await inPlay(page);
  await page.evaluate(() => window.__sh.mission.skipTo('park'));
  await page.waitForTimeout(800);
  const box = (sel) => page.evaluate((q) => {
    const el = [...document.querySelectorAll(q)].find((n) => n.getBoundingClientRect().width > 0);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel);
  const shift = await box('.touch-btn-shift');
  await page.touchscreen.tap(shift.x, shift.y);
  const clicks = await until(page, () => window.__sh.mission.state.runStats.clicks > 0, null, 10000);
  await shot(page, 'l11-phone-park.png');
  await page.evaluate(() => { window.__sh.mission.skipTo('ending'); window.__sh.look(Math.PI, 0.9); });
  await page.waitForTimeout(1500);
  const buttons = await page.evaluate(() => [...document.querySelectorAll('.touch-btn')].map((el) => {
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { k: el.className, w: r.width, h: r.height, ok: r.left >= 0 && r.top >= 0 && r.right <= 956 && r.bottom <= 440 && (at === el || el.contains(at)) };
  }).filter((b) => b.w > 0));
  check(buttons.length > 3 && buttons.every((b) => b.ok), 'phone 956x440: every button on the screen and free', buttons.filter((b) => !b.ok));
  const fire = await box('.touch-btn-fire');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...fire, id: 0 }] });
  const flare = await fired(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(clicks && flare, 'phone: SHIFT clicks, FIRE sends up a flare', { clicks, flare });
  await shot(page, 'l11-phone-barrier.png');
  await close();
}

async function phone(browser) {
  const { page, close } = await level(browser, LOGIC, PHONE);
  await page.evaluate(() => window.__sh.mission.skipTo('office'));
  await radioClear(page, check, Object.values(THREEDAYS_LINES).sort((a, b) => b.text.length - a.text.length).slice(0, 2).map((l) => [l.speaker, l.text, 60]));
  await close();
}

/** Pictures, and what a frame costs where there is most to see. */
async function shots(browser) {
  const views = [['park', 14, 2, -Math.PI / 2, 0.02], ['argue', 42, 0, -Math.PI / 2 + 0.5, 0.02], ['meet_ines', 80, 1, -Math.PI / 2, 0], ['street', 104, 1, -Math.PI / 2, 0.05], ['bridge', 250, 1, -Math.PI / 2, 0.05], ['office', 373, -5, Math.PI / 2, 0.06], ['barrier', 412, 3, -Math.PI / 2, 0.04], ['ending', 446, 2, -Math.PI / 2, 0.12]];
  const most = { high: [1200, 4e6], medium: [800, 2e6], low: [500, 8e5] };
  await Promise.all(Object.entries(most).map(async ([quality, [calls, triangles]]) => {
    const { page, programs, close } = await level(browser, `${BASE}&test=1&nocutscenes=1&quality=${quality}`, { viewport: quality === 'high' ? { width: 1280, height: 720 } : { width: 640, height: 360 } });
    const cost = [];
    for (const [step, x, z, yaw, pitch] of views) {
      cost.push(await page.evaluate(([id, px, pz, a, b]) => {
        const sh = window.__sh;
        sh.mission.skipTo(id, { renderNow: false });
        __run(2);
        sh.teleport(px, 0, pz, a, b);
        sh.simulate({}, 1 / 30, 1 / 60, { renderNow: true });
        const i = sh.getRenderInfo();
        return [id, i.calls, i.triangles];
      }, [step, X + x, z, yaw, pitch]));
      if (quality === 'high') await shot(page, `l11-${step}.png`);
    }
    check(cost.every(([, c, t]) => c > 0 && c <= calls && t <= triangles), `${quality}: at most ${calls} draw calls and ${triangles / 1e6} M triangles`, cost.map(([id, c, t]) => `${id} ${c}/${(t / 1e6).toFixed(2)}M`).join(', '));
    await samePrograms(page, programs, `${quality}: no shader program built while looking about`, check);
    await close();
  }));
}

const SECTIONS = { shots, play, stuck, scenes, lazy, date, ending, beacon, steps, save, click, silent, phone, keys, pad, touch };
const REAL_TIME = ['keys', 'pad', 'touch'];
const option = (name) => {
  const at = process.argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  return at < 0 ? null : (process.argv[at].split('=')[1] ?? process.argv[at + 1] ?? '');
};
const only = option('only');
const names = only === null ? Object.keys(SECTIONS) : only.split(',').filter(Boolean);
if (!names.length || names.some((n) => !(n in SECTIONS))) {
  console.error(`No such section: ${only}. There are: ${Object.keys(SECTIONS).join(', ')}`);
  process.exit(2);
}
const jobs = Math.max(1, Number(option('jobs') ?? process.env.JOBS ?? 3) || 1);
if (!url) ({ url, server } = await startPreview());
const browser = await launchBrowser();
async function section(name) {
  const t0 = performance.now();
  try {
    await SECTIONS[name](browser);
  } catch (error) {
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
console.log(`\n${checker.checks - failures.length} of ${checker.checks} checks passed (${names.join(', ')}).`);
if (failures.length) {
  console.error(`${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('Level 11 verified.');
