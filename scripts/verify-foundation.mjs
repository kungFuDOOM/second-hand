// Foundation checks: title shows only released levels, pack stubs, dispose counts, slots 9 to 12,
// one-weapon and empty loadouts, title layout with 7 and 11 cards.
import { RELEASED_IDS, MISSION_IDS } from '../src/mission/registry.js';
import { createChecker, launchBrowser, open, padOf, shot, startPreview, runSections } from './lib/verify-kit.mjs';

const checker = createChecker();
const { check, failures, errors } = checker;
let url = process.env.BASE_URL;
let server = null;
if (!url) ({ url, server } = await startPreview());
const browser = await launchBrowser();

const LATE = ['garrick', 'overlap', 'opendoor', 'threedays'];
const PACK_CHUNK = /\/(garrick|overlap|opendoor|threedays)[-.][^/]*js/;
const ALL_GUNS = ['pistol', 'smg', 'shotgun', 'carbine', 'rail', 'arc', 'launcher', 'lance', 'provost', 'tandem', 'palisade', 'beacon'];

async function title(browser) {
  const { page, requests, close } = await open(browser, url, '?nocutscenes=1&quality=low', { viewport: { width: 1600, height: 900 } }, errors);
  const info = await page.evaluate(() => ({
    overlay: !document.getElementById('play-overlay').classList.contains('hidden'),
    id: window.__sh.mission.id,
    options: [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission),
    pips: document.querySelectorAll('#campaign-progress i').length,
    count: document.getElementById('campaign-count').textContent,
  }));
  check(info.overlay && info.id == null && info.options.join() === RELEASED_IDS.join() && info.pips === RELEASED_IDS.length && info.count === `0 / ${RELEASED_IDS.length}`, 'title shows exactly the released levels', info);
  check(requests.every((r) => !PACK_CHUNK.test(r)), 'the title requests no level 8 to 11 chunk', requests.filter((r) => PACK_CHUNK.test(r)));
  await shot(page, 'f1-title-7.png');
  await close();
}

async function title11(browser) {
  const { page, close } = await open(browser, url, '?nocutscenes=1&quality=low&released=11', { viewport: { width: 1600, height: 900 } }, errors);
  const info = await page.evaluate(() => ({
    options: [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission),
    two: document.getElementById('mission-select').classList.contains('two-rows'),
    count: document.getElementById('campaign-count').textContent,
  }));
  check(info.options.join() === MISSION_IDS.join() && info.two && info.count === '0 / 11', 'title with 11 released cards uses two rows', info);
  await shot(page, 'f1-title-11.png');
  await page.setViewportSize({ width: 956, height: 440 });
  const boxes = await page.evaluate(() => [...document.querySelectorAll('#mission-select [data-mission], #play-cta, #settings-toggle')].map((el) => {
    const r = el.getBoundingClientRect();
    return { id: el.dataset.mission || el.id, h: r.height, t: r.top, b: r.bottom, l: r.left, r: r.right };
  }));
  check(boxes.filter((b) => b.id && b.id !== 'play-cta' && b.id !== 'settings-toggle').every((b) => b.h >= 44) && boxes.every((b) => b.t >= 0 && b.b <= 440 && b.l >= 0 && b.r <= 956), 'eleven cards fit 956x440 with PLAY and SETTINGS, every card at least 44 px', boxes);
  await shot(page, 'f1-title-11-phone.png');
  await page.setViewportSize({ width: 844, height: 390 });
  const small = await page.evaluate(() => [...document.querySelectorAll('#mission-select [data-mission], #play-cta, #settings-toggle')].map((el) => {
    const r = el.getBoundingClientRect();
    return { h: r.height, t: r.top, b: r.bottom };
  }));
  check(small.filter((b, i) => i < 11).every((b) => b.h >= 44) && small.every((b) => b.t >= 0 && b.b <= 390), 'eleven cards fit 844x390', small);
  await close();
}

async function refuse(browser) {
  for (const id of LATE) {
    const { page, close } = await open(browser, url, `?mission=${id}&test=1`, {}, errors);
    const loaded = await page.evaluate(() => window.__sh.mission.id);
    check(loaded == null, `${id} is refused without preview=1`, loaded);
    await close();
  }
}

async function stubs(browser) {
  for (const id of LATE) {
    const { page, close } = await open(browser, url, `?test=1&mission=${id}&preview=1&quality=low`, {}, errors);
    await page.evaluate(() => window.__sh.setPaused(true));
    const boot = await page.evaluate(() => ({ id: window.__sh.mission.id, x: window.__sh.player.x, programs: window.__sh.programCount }));
    check(boot.id === id && boot.x > 6000, `${id} stub loads with preview=1`, boot);
    const before = await page.evaluate(() => window.__sh.getRenderInfo());
    await page.evaluate(() => window.__sh.mission.load('sealing', { fresh: true }));
    await page.waitForFunction(() => window.__sh.mission.id === 'sealing', null, { timeout: 180000 });
    await page.evaluate((pack) => window.__sh.mission.load(pack, { fresh: true }), id);
    await page.waitForFunction((pack) => window.__sh.mission.id === pack, id, { timeout: 180000 });
    const mid = await page.evaluate(() => window.__sh.getRenderInfo());
    await page.evaluate(() => window.__sh.mission.load('sealing', { fresh: true }));
    await page.waitForFunction(() => window.__sh.mission.id === 'sealing', null, { timeout: 180000 });
    await page.evaluate((pack) => window.__sh.mission.load(pack, { fresh: true }), id);
    await page.waitForFunction((pack) => window.__sh.mission.id === pack, id, { timeout: 180000 });
    const after = await page.evaluate(() => window.__sh.getRenderInfo());
    check(after.geometries <= mid.geometries + 8 && after.textures <= mid.textures + 4 && after.programs <= mid.programs + 2, `${id} dispose leaves geometry, texture and program counts where they were`, { before, mid, after });
    await close();
  }
}

async function slots(browser) {
  const { page, close } = await open(browser, url, '?test=1&mission=bulwark&quality=low', { viewport: { width: 1600, height: 900 } }, errors);
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate((ids) => window.__sh.setLoadout(ids), ALL_GUNS);
  const keys = [];
  for (const [cmd, want] of [[{ weapon9: true }, 'provost'], [{ weapon10: true }, 'tandem'], [{ weapon11: true }, 'palisade'], [{ weapon12: true }, 'beacon']]) {
    await page.evaluate((c) => window.__sh.simulate(c, 0.7), cmd);
    keys.push(await page.evaluate(() => window.__sh.weapon.active));
    check(keys.at(-1) === want, `slot key draws ${want}`, keys.at(-1));
  }
  await page.evaluate(() => window.__sh.simulate({ weapon9: true }, 0.7));
  await page.evaluate(() => window.__sh.simulate({}, 0.05, 1 / 60, { renderNow: true }));
  const slotCount = await page.evaluate(() => [...document.querySelectorAll('#hud-slots i')].filter((el) => !el.hidden).length);
  check(slotCount === 12, 'HUD shows twelve carried slots', slotCount);
  await shot(page, 'f1-hud-12-slots.png');
  await page.evaluate(() => window.__sh.simulate({ weapon12: true }, 0.7));
  await page.evaluate(() => window.__sh.simulate({ weaponNext: true }, 0.7));
  check((await page.evaluate(() => window.__sh.weapon.active)) === 'pistol', 'wheel wraps from slot 12 to slot 1');

  const pad = padOf(page);
  await page.evaluate(() => window.__sh.setPaused(false));
  await pad.press(15);
  await page.waitForFunction(() => window.__sh.weapon.active === 'smg', null, { timeout: 5000 }).catch(() => {});
  const afterPad = await page.evaluate(() => window.__sh.weapon.active);
  check(afterPad === 'smg', 'd-pad steps from slot 1 to slot 2', afterPad);
  await page.evaluate(() => window.__sh.setPaused(true));
  await close();

  const garrick = await open(browser, url, '?test=1&mission=garrick&preview=1&quality=low', { viewport: { width: 1600, height: 900 } }, errors);
  await garrick.page.evaluate(() => window.__sh.setPaused(true));
  const one = await garrick.page.evaluate(() => window.__sh.weapon.unlocked);
  check(one.join() === 'provost', 'Level 8 stub is a one-weapon loadout', one);
  await garrick.page.evaluate(() => window.__sh.simulate({ weapon9: true }, 0.6));
  const drawn = await garrick.page.evaluate(() => window.__sh.weapon.active);
  check(drawn === 'provost', 'Digit9 draws slot 9', drawn);
  await garrick.page.evaluate(() => window.__sh.fire(1));
  const fired = await garrick.page.evaluate(() => window.__sh.weapon.shotsFired);
  check(fired > 0, 'Provost-11 can fire without throwing', fired);
  await garrick.close();

  const empty = await open(browser, url, '?test=1&mission=threedays&preview=1&quality=low', {}, errors);
  await empty.page.evaluate(() => window.__sh.setPaused(true));
  const none = await empty.page.evaluate(() => ({ unlocked: window.__sh.weapon.unlocked, ammoHidden: document.getElementById('hud-ammo')?.hidden || getComputedStyle(document.getElementById('hud-ammo')).visibility === 'hidden' }));
  check(none.unlocked.length === 0, 'Level 11 stub is a no-weapon loadout', none);
  await empty.page.evaluate(() => window.__sh.simulate({ fire: true, firePressed: true }, 0.2));
  const shots = await empty.page.evaluate(() => window.__sh.weapon.shotsFired);
  check(shots === 0, 'FIRE is quiet with empty hands', shots);
  await empty.close();
}

async function keys(browser) {
  const { page, close } = await open(browser, url, '?test=1&mission=garrick&preview=1&quality=low', {}, errors);
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(() => window.__sh.simulate({ weapon9: true }, 0.5));
  check((await page.evaluate(() => window.__sh.weapon.active)) === 'provost', 'key 9 draws the Provost-11');
  await page.evaluate(() => window.__sh.simulate({ weaponNext: true }, 0.5));
  check((await page.evaluate(() => window.__sh.weapon.active)) === 'provost', 'wheel on a one-weapon loadout stays on that weapon');
  await close();
}

async function touch(browser) {
  const { page, close } = await open(browser, url, '?test=1&mission=bulwark&quality=low', { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true }, errors);
  await page.evaluate(() => window.__sh.setPaused(false));
  await page.evaluate((ids) => window.__sh.setLoadout(ids), ALL_GUNS);
  const buttons = await page.evaluate(() => [...document.querySelectorAll('.touch-btn')].map((el) => {
    const r = el.getBoundingClientRect();
    const mid = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { label: el.getAttribute('aria-label'), w: r.width, h: r.height, hit: mid === el || el.contains(mid) };
  }));
  check(buttons.filter((b) => b.w > 0 && b.label !== 'Music on or off' && b.label !== 'Pause').every((b) => b.w >= 44 && b.h >= 44 && b.hit), 'touch buttons at 956x440 are at least 44 px and not covered by a hidden overlay', buttons);

  const beforeTap = await page.evaluate(() => window.__sh.weapon.active);
  const swapBox = await page.locator('.touch-btn-swap').boundingBox();
  await page.touchscreen.tap(swapBox.x + swapBox.width / 2, swapBox.y + swapBox.height / 2);
  await page.waitForFunction((prev) => window.__sh.weapon.active !== prev, beforeTap, { timeout: 5000 }).catch(() => {});
  const afterTap = await page.evaluate(() => window.__sh.weapon.active);
  check(afterTap !== beforeTap, 'SWAP tap steps to the next weapon when the finger lifts', { beforeTap, afterTap });

  await page.evaluate(async () => {
    const swap = document.querySelector('.touch-btn-swap');
    const r = swap.getBoundingClientRect();
    swap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 11, clientX: r.left + 8, clientY: r.top + 8 }));
    await new Promise((done) => setTimeout(done, 360));
  });
  const opened = await page.evaluate(() => {
    const el = document.getElementById('weapon-picker');
    if (!el) return { missing: true };
    const s = getComputedStyle(el);
    const cells = [...el.querySelectorAll('button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { w: r.width, h: r.height, name: b.textContent };
    });
    return { visibility: s.visibility, pointer: s.pointerEvents, cells, open: el.classList.contains('open') };
  });
  check(opened.open && opened.visibility === 'visible' && opened.cells.length > 0 && opened.cells.every((c) => c.w >= 48 && c.h >= 48), 'holding SWAP for 0.3 s opens a picker with 48 px cells', opened);
  await shot(page, 'f1-picker-phone.png');
  await page.evaluate(() => {
    const swap = document.querySelector('.touch-btn-swap');
    const r = swap.getBoundingClientRect();
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 11, clientX: r.left + 8, clientY: r.top + 8 }));
    swap.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 11, clientX: r.left + 8, clientY: r.top + 8 }));
  });
  const stillOpen = await page.evaluate(() => document.getElementById('weapon-picker')?.classList.contains('open'));
  check(stillOpen, 'lifting after a SWAP hold leaves the picker open for a tap');
  await page.evaluate(() => {
    document.getElementById('weapon-picker')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: 4, clientY: 4 }));
  });
  const picker = await page.evaluate(() => {
    const el = document.getElementById('weapon-picker');
    if (!el) return { missing: true };
    const s = getComputedStyle(el);
    return { visibility: s.visibility, pointer: s.pointerEvents };
  });
  check(picker.visibility === 'hidden' && picker.pointer === 'none', 'closed picker is visibility hidden and takes no pointers', picker);

  await page.evaluate(() => window.__sh.setMeter({ kind: 'tether', value: 0.65, state: 'active' }));
  const meter = await page.evaluate(() => document.getElementById('hud-shift')?.classList.contains('has-meter'));
  check(meter, 'hud.setMeter draws the ring around the shift badge');
  await shot(page, 'f1-meter-phone.png');
  await page.evaluate(() => window.__sh.setMeter(null));

  const shiftDrag = await page.evaluate(() => {
    const shift = document.querySelector('.touch-btn-shift');
    return Boolean(shift);
  });
  check(shiftDrag, 'SHIFT is on the touch HUD');
  await close();
}

const SECTIONS = { title, title11, refuse, stubs, slots, keys, touch };
try {
  await runSections(SECTIONS, Object.keys(SECTIONS), browser, check);
} finally {
  await browser.close();
  server?.kill();
}
check(errors.length === 0, 'no console errors, page errors or failed requests', [...new Set(errors)].slice(0, 8).join(' | '));
console.log(`\n${checker.checks - failures.length} of ${checker.checks} checks passed.`);
if (failures.length) {
  console.error(`${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('Foundation verified.');
