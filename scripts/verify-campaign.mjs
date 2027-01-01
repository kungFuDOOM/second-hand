// The whole campaign in one page: all eleven missions one after the other, twice round and once more to see whether memory
// settles. No errors, memory that does not
// keep growing, the weapons each level should start with, checkpoints that stay with their mission, the title, and the
// next button of every end card. Run `npm run build` first. Levels that are not released yet open with released=11.
import { loadoutFor } from '../src/combat/arsenal.js';
import { MISSION_IDS, endCardFor } from '../src/mission/registry.js';
import { createChecker, launchBrowser, open, startPreview } from './lib/verify-kit.mjs';

const checker = createChecker();
const { check, failures, errors } = checker;
let url = process.env.BASE_URL;
let server = null;
if (!url) ({ url, server } = await startPreview());
const browser = await launchBrowser();
const QUERY = '?nocutscenes=1&quality=low&released=11&test=1&mission=sealing';

const enter = (page, id, fresh = true) => page.evaluate(async ([mission, f]) => {
  const sh = window.__sh;
  sh.setPaused(true);
  await sh.mission.load(mission, { fresh: f });
  for (let i = 0; i < 400 && sh.mission.id !== mission; i++) await new Promise((r) => setTimeout(r, 50));
  sh.simulate({}, 0.5);
  const info = sh.getRenderInfo();
  return { id: sh.mission.id, step: sh.mission.state?.stepId ?? null, guns: [...sh.weapon.unlocked], geometries: info.geometries, textures: info.textures, programs: info.programs, saved: Object.keys({ ...localStorage, ...sessionStorage }).filter((k) => /checkpoint/.test(k)) };
}, [id, fresh]);

async function rounds() {
  const { page, close } = await open(browser, url, QUERY, { viewport: { width: 480, height: 270 } }, errors);
  const seen = [[], [], []];
  for (const round of [0, 1, 2]) {
    for (const id of MISSION_IDS) seen[round].push(await enter(page, id));
  }
  check(seen.flat().every((s, i) => s.id === MISSION_IDS[i % MISSION_IDS.length]), 'all eleven missions start, three times round');
  const wrong = seen.flat().filter((s) => s.guns.join() !== loadoutFor(s.id, []).join()).map((s) => `${s.id}: ${s.guns}`);
  check(wrong.length === 0, 'every level starts with its own weapons and nobody else\'s', wrong);
  // Shared models and textures come in on the first round and stay, some of them only when a level is left.
  // So the third round is held against the second: whatever leaks, leaks every time.
  const grown = seen[2].map((s, i) => ({ id: s.id, was: s.geometries - seen[1][i].geometries, t: s.textures - seen[1][i].textures }));
  const last = [seen[1].at(-1), seen[2].at(-1)];
  check(last[1].geometries <= last[0].geometries + 8 && last[1].textures <= last[0].textures + 4 && last[1].programs <= last[0].programs + 2, 'once everything has been seen, another round leaves nothing behind', { second: [last[0].geometries, last[0].textures, last[0].programs], third: [last[1].geometries, last[1].textures, last[1].programs], grown: grown.map((q) => `${q.id} ${q.was}/${q.t}`).join(' ') });
  await close();
}

/** Each mission saves under its own name, and another one played in between does not touch it. */
async function checkpoints() {
  const { page, close } = await open(browser, url, QUERY, { viewport: { width: 480, height: 270 } }, errors);
  const want = [];
  for (const id of ['spine', 'bulwark', 'threedays']) {
    await enter(page, id);
    want.push(await page.evaluate(() => (window.__sh.mission.completeStep({ renderNow: false }), window.__sh.mission.state.stepId)));
  }
  const got = [];
  for (const id of ['spine', 'bulwark', 'threedays']) got.push((await enter(page, id, false)).step);
  check(got.join() === want.join() && want.every(Boolean), 'each mission goes on from its own checkpoint', { want, got });
  await close();
}

async function cards(ids) {
  const { page, close } = await open(browser, url, QUERY, { viewport: { width: 800, height: 450 } }, errors);
  for (const id of ids) {
    await enter(page, id);
    const got = await page.evaluate(async (outro) => {
      const sh = window.__sh;
      // The endings of the first levels are a place to walk to, and the debug jump goes there.
      if (outro) {
        await sh.jump(outro);
        sh.simulate({ moveZ: 1 }, 1.5, 1 / 60, { renderNow: false });
        sh.cinematics.skip();
        sh.cinematics.advance(2);
      }
      const root = () => document.getElementById('end-card');
      const up = () => root()?.classList.contains('show');
      const exit = { ...(sh.player ?? {}) };
      for (let i = 0; i < 90 && !up(); i++) {
        const s = sh.mission.state;
        if (!s?.steps && !('objective' in (s ?? {}))) sh.teleport(exit.x + 10.2, 0, 0); // a level not built yet: a room with a door
        else if (!outro && !s.endShown && !s.ending) {
          sh.mission.completeStep({ renderNow: false });
          const to = sh.hud.waypoint;
          if (sh.mission.state.stepId === s.stepId && to) sh.teleport(to.x, sh.player.y, to.z); // a door at the end: stand in it
        }
        sh.healPlayer();
        sh.simulate({}, 2, 1 / 30, { renderNow: false });
        await new Promise((done) => setTimeout(done, 0));
      }
      return { up: up(), buttons: [...(root()?.querySelectorAll('.ec-actions button') ?? [])].map((b) => b.textContent.trim()), step: sh.mission.state?.stepId, x: sh.player.x, y: sh.player.y };
    }, { sealing: 'l1-end', scrubber: 'l2-outro', spine: 'l3-outro' }[id] ?? null);
    const want = endCardFor(id, MISSION_IDS).actions.map((a) => a.label);
    check(got.up && got.buttons.join('|') === want.join('|'), `${id}: the end card offers ${want[0]}`, got);
  }
  await close();
}

async function title() {
  const { page, close } = await open(browser, url, '?nocutscenes=1&quality=low&released=11', { viewport: { width: 956, height: 440 } }, errors);
  const ids = await page.evaluate(() => [...document.querySelectorAll('[data-mission]')].map((b) => b.dataset.mission));
  check(ids.join() === MISSION_IDS.join(), 'the title shows the eleven in order', ids);
  await close();
}

const SECTIONS = { rounds, checkpoints, title, cardsEarly: () => cards(MISSION_IDS.slice(0, 4)), cardsMiddle: () => cards(MISSION_IDS.slice(4, 8)), cardsLate: () => cards(MISSION_IDS.slice(8)) };
const queue = Object.entries(SECTIONS);
const jobs = Math.max(1, Number(process.env.JOBS ?? 3) || 1);
try {
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (queue.length) {
      const [name, run] = queue.shift();
      await run().catch((error) => check(false, `${name}: broke off`, String(error.message).split('\n').slice(0, 3).join(' / ')));
    }
  }));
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
console.log('Campaign verified.');
