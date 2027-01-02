// The found weapons, the Recovery Marksman, shift bleed and pushback, and the settings and campaign
// panels, in the running game: pickups on the path, unlock toasts, loadouts kept between missions, no new
// shader programs, and nothing overlapping on a phone.
// Parts: `node scripts/verify-combat.mjs play|menu|touch` (default: all, one after the other). `shots`
// writes the three review images. Requires `npm run build` first (serves dist).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS_DIR = process.env.SHOTS_DIR || '/workspace/second-hand-shots';
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const port = await new Promise((res) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const url = `http://127.0.0.1:${port}/second-hand/`;
const server = spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
process.once('exit', () => server.kill());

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
  await page.evaluate(HELPERS);
  return { ctx, page, close: () => ctx.close() };
}
const HELPERS = () => {
  const sh = window.__sh;
  const step = (cmd, dt = 1 / 60) => sh.simulate(cmd, dt, 1 / 60, { renderNow: false });
  window.__run = (seconds, cmd = {}) => {
    let last;
    for (let t = 0; t < seconds; t += 0.25) {
      sh.healPlayer();
      last = step(cmd, 0.25);
    }
    return last;
  };
  window.__walk = (x, z, seconds = 6) => {
    for (let i = 0; i < seconds * 60; i++) {
      const p = sh.player;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < 0.35) break;
      const [dx, dz, s, c] = [(x - p.x) / d, (z - p.z) / d, Math.sin(p.yaw), Math.cos(p.yaw)];
      step({ moveX: dx * c - dz * s, moveZ: -dx * s - dz * c });
    }
    return Math.hypot(x - sh.player.x, z - sh.player.z);
  };
  /** Stands off a marksman in his line of fire until he is late in his lock-on. Returns what he did. */
  window.__lock = (id, x, y, z, left = 0.3) => {
    for (let i = 0; i < 900; i++) {
      const e = sh.enemies.find((n) => n.id === id);
      if (!e) return { missing: id, have: sh.enemies.map((n) => n.id) };
      if (i % 30 === 0) sh.teleport(x, y, z, Math.atan2(x - e.position.x, z - e.position.z), Math.atan2(e.position.y - y, Math.hypot(x - e.position.x, z - e.position.z)));
      sh.healPlayer();
      if (e.telegraphActive && e.telegraphRemaining < left) return { role: e.role, state: e.state, telegraphs: e.telegraphsEmitted, shots: e.shotsFired, model: e.model, at: e.position };
      step({});
    }
    return { timeout: true, e: sh.enemies.find((n) => n.id === id) };
  };
  /** Laser red pixels in the lower middle of the frame just drawn. */
  window.__red = () => {
    const c = document.createElement('canvas');
    [c.width, c.height] = [1280, 720];
    const g = c.getContext('2d');
    g.drawImage(document.querySelector('canvas'), 0, 0, 1280, 720);
    const { data } = g.getImageData(560, 340, 160, 380);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 140 && data[i] > data[i + 1] * 1.5 && data[i] > data[i + 2] * 1.5) n += 1;
    return n;
  };
  /** Pairs of the given selectors whose boxes meet, and any that leave the screen. */
  window.__clashes = (list) => {
    const boxes = list.flatMap((s) => [...document.querySelectorAll(s)].map((el) => ({ s, r: el.getBoundingClientRect(), shown: el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) }))).filter((b) => b.shown && b.r.width > 0);
    const out = [];
    boxes.forEach((a, i) => {
      if (a.r.left < -1 || a.r.top < -1 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) out.push(`${a.s} leaves the screen`);
      for (const b of boxes.slice(i + 1)) {
        if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) out.push(`${a.s} x ${b.s}`);
      }
    });
    return out;
  };
};

async function play(browser) {
  const { page, close } = await open(browser, '?test=1&mission=sealing');
  const programs = await page.evaluate(() => {
    window.__sh.setPaused(true);
    return window.__sh.getPrograms().map((p) => `${p.name} ${p.key.replace(/^\d+,\d+,/, '')}`);
  });
  const l1 = await page.evaluate(() => window.__sh.weapon.unlocked);
  check(l1.join() === 'pistol,smg', 'The Sealing starts with pistol and SMG', l1.join());

  const l2 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('scrubber:gallery_edge');
    const before = sh.weapon.unlocked;
    sh.teleport(429.4, 0, 0, -Math.PI / 2, 0);
    const short = __walk(432.2, 0);
    __run(0.75);
    sh.simulate({}, 1 / 60);
    return { before, short, w: sh.weapon, toast: sh.hud.unlockVisible && sh.hud.unlockName, saved: localStorage.getItem('sh-arsenal') };
  });
  check(l2.before.join() === 'pistol,smg' && l2.w.active === 'shotgun' && l2.w.ammo === 6, 'level 2: walking on hands over the shotgun, loaded and drawn', { before: l2.before, active: l2.w.active, ammo: l2.w.ammo, short: l2.short });
  check(/tollgate/i.test(l2.toast) && l2.saved === '["shotgun"]', 'level 2: unlock toast, and it is saved', { toast: l2.toast, saved: l2.saved });

  const blast = await page.evaluate(() => {
    const sh = window.__sh;
    const out = [];
    for (const cmd of [{ fire: true }, { fire: true }]) {
      sh.simulate(cmd, 1 / 60);
      out.push(sh.weapon.ammo);
      __run(1);
    }
    sh.simulate({ reload: true }, 1 / 60);
    __run(2.75);
    return { out, after: sh.weapon.ammo, reserve: sh.weapon.reserve };
  });
  check(blast.out.join() === '5,4' && blast.after === 6 && blast.reserve === 34, 'the shotgun fires, pumps and loads two shells', blast);

  const swap = await page.evaluate(() => {
    const sh = window.__sh;
    return [{ weapon1: true }, { weapon2: true }, { weapon4: true }, { weapon3: true }, { weaponLast: true }].map((cmd) => {
      sh.simulate(cmd, 1 / 60, 1 / 60, { renderNow: false });
      __run(0.75);
      return sh.weapon.active;
    });
  });
  check(swap.join() === 'pistol,smg,smg,shotgun,smg', 'keys 1 to 4 and last weapon; the unfound carbine is refused', swap.join());

  const bleed = await page.evaluate(() => {
    const sh = window.__sh;
    sh.setTimeline(1);
    sh.teleport(436.6, 0, 0, -Math.PI / 2, -0.1);
    const near = __run(1.5).shiftBleed;
    sh.simulate({}, 1 / 60);
    sh.simulate({ shift: true }, 1 / 60);
    const calm = __run(2).shiftFx.pushback;
    const pulses = [];
    for (let i = 0; i < 4; i++) {
      pulses.push(sh.simulate({ shift: true }, 1 / 60).shiftFx.pushback);
      sh.simulate({}, 0.3, 1 / 60);
    }
    return { near, calm, pulses, after: __run(1).shiftFx.pushback, count: sh.programCount };
  });
  check(bleed.near.cues.some((c) => c.kind === 'path' || c.kind === 'gap') && bleed.near.shown > 0, 'bleed: the broken catwalk shows the 2411 way across', bleed.near);
  check(bleed.calm === 0 && Math.max(...bleed.pulses) > 0.15 && bleed.after === 0, 'pushback: only hurried shifts, and it dies away', { calm: bleed.calm, pulses: bleed.pulses, after: bleed.after });

  const m2 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('scrubber:gallery_cross');
    __run(0.5);
    sh.setTimeline(0);
    return __lock('l2-gt4', 440, 0, -3);
  });
  check(m2.role === 'marksman' && m2.state === 'ATTACK' && m2.model === 'skinned', 'level 2: the marksman locks on from 22 m', m2);

  const l3 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('spine');
    const before = sh.weapon.unlocked;
    __run(0.5);
    sh.killAllEnemies({ renderNow: false });
    sh.teleport(817.8, 0, 0, -Math.PI / 2, 0);
    const short = __walk(820.4, 0);
    __run(0.75);
    sh.simulate({}, 1 / 60);
    return { before, short, w: sh.weapon, toast: sh.hud.unlockVisible && sh.hud.unlockName };
  });
  check(l3.before.join() === 'pistol,smg,shotgun' && l3.w.active === 'carbine' && l3.w.ammo === 15 && /meridian/i.test(l3.toast), 'level 3: shotgun carried in, carbine found', { before: l3.before, active: l3.w.active, toast: l3.toast, short: l3.short });

  const m3 = await page.evaluate(async () => {
    const sh = window.__sh;
    await sh.jump('spine:spillway_fight');
    __run(1);
    sh.setTimeline(1);
    const lock = __lock('l3-sa3', 878, 12, 6, 0.45); // before the blink
    sh.simulate({}, 1 / 60);
    const red = __red();
    let hurt = 0;
    for (let i = 0; i < 60; i++) {
      const hp = sh.player.health;
      sh.simulate({}, 1 / 60, 1 / 60, { renderNow: false });
      hurt = Math.max(hurt, hp - sh.player.health);
    }
    const man = sh.enemies.find((e) => e.id === 'l3-sa3');
    const fired = man.shotsFired;
    const muzzle = +(man.lastShotOrigin.y - man.position.y).toFixed(2);
    sh.simulate({}, 1 / 60);
    const after = __red();
    sh.killAllEnemies({ renderNow: false });
    __run(1.5);
    sh.simulate({}, 1 / 60);
    __run(8);
    sh.simulate({}, 1 / 60);
    return { lock, fired, hurt, muzzle, red, after };
  });
  check(m3.lock.role === 'marksman' && m3.fired === 1, 'level 3: he locks on, then fires a single round', m3);
  check(m3.muzzle > 0.95 && m3.muzzle < 1.7 && m3.red > m3.after + 15, 'level 3: rifle at the shoulder, and his laser shows from 26 m', { muzzle: m3.muzzle, red: m3.red, after: m3.after });

  const l1Again = await page.evaluate(async () => {
    await window.__sh.jump('sealing');
    return window.__sh.weapon.unlocked;
  });
  check(l1Again.join() === 'pistol,smg', 'The Sealing is clean again after both finds', l1Again.join());
  // Leaving a level frees its programs, so a smaller count is fine; a program not there before is a hitch.
  // A custom shader gets new ids when its level loads again, so those are left out and its name stands in.
  const end = await page.evaluate(() => window.__sh.getPrograms().map((p) => `${p.name} ${p.key.replace(/^\d+,\d+,/, '')}`));
  const fresh = end.filter((key) => !programs.includes(key));
  check(!fresh.length, 'no new shader programs after loading', `${programs.length} -> ${end.length}, ${fresh.length} new ${fresh.map((key) => key.slice(0, 60))}`);
  await close();
}

async function menu(browser) {
  const { page, close } = await open(browser, '?quality=low');
  await page.evaluate(() => window.__sh.setPaused(true)); // the title needs no moving picture behind it
  const cards = await page.evaluate(() => [...document.querySelectorAll('[data-progress]')].map((el) => el.textContent));
  check(cards.length >= 7 && cards.every((c) => c === 'Not cleared'), 'campaign panel starts empty', cards.join());
  await page.evaluate(() => {
    localStorage.setItem('sh-progress', JSON.stringify({ sealing: { completions: 2, bestSeconds: 754, bestKills: 31, bestAccuracy: 0.62 }, scrubber: { completions: 1, bestSeconds: null, bestKills: null, bestAccuracy: null } }));
  });
  await page.click('#settings-toggle');
  for (const [id, value] of [['sens', '1.5'], ['touch-sens', '2'], ['master', '50'], ['sfx', '40'], ['voice', '30']]) {
    await page.evaluate(([i, v]) => {
      const el = document.getElementById(`settings-${i}-slider`);
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, [id, value]);
  }
  await page.click('[data-quality-mode="Medium"]');
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  await page.evaluate(HELPERS);
  await page.evaluate(() => window.__sh.setPaused(true));
  const back = await page.evaluate(() => ({
    cards: [...document.querySelectorAll('[data-progress]')].map((el) => el.textContent),
    count: document.getElementById('campaign-count').textContent,
    s: window.__sh.getState().settings ?? null,
  }));
  check(back.cards[0] === '12:34 / 31 kills / 62% acc' && back.cards[1] === 'Cleared' && back.cards.slice(2).every((c) => c === 'Not cleared') && back.count === `2 / ${back.cards.length}`, 'campaign panel shows the saved record', back.cards.join('|'));
  for (const [width, height] of [[1280, 720], [844, 390], [667, 375]]) {
    await page.setViewportSize({ width, height });
    const title = await page.evaluate(() => __clashes(['#play-overlay .brand-kicker', '.mission-option', '#campaign-progress', '#play-cta', '#play-controls', '#settings-toggle']).concat([...document.querySelectorAll('.mission-option')].filter((b) => b.scrollWidth > b.clientWidth).map((b) => `${b.dataset.mission} text is cut`)));
    check(title.length === 0, `title fits ${width}x${height}`, title.join('; '));
    await page.click('#settings-toggle');
    const panel = await page.evaluate(() => {
      const body = document.querySelector('.settings-dialog') ?? document.querySelector('#settings-panel > *');
      return {
        clashes: __clashes(['#settings-close', '.settings-title', '.settings-section .settings-row', '.settings-section .settings-segmented', '.settings-section .settings-slider']).filter((c) => !c.endsWith('leaves the screen')),
        wide: [body, ...document.querySelectorAll('.settings-seg-btn')].every((el) => el.scrollWidth <= el.clientWidth + 1),
        close: document.getElementById('settings-close').getBoundingClientRect().height,
        values: ['quality-hint', 'sens-value', 'touch-sens-value', 'master-value', 'sfx-value', 'voice-value'].map((id) => document.getElementById(`settings-${id}`).textContent),
      };
    });
    check(panel.clashes.length === 0 && panel.wide && panel.close >= 44, `settings panel is clean at ${width}x${height}`, panel.clashes.join('; '));
    if (width === 1280) check(panel.values.join() === 'MEDIUM,1.50x,2.00x,50%,40%,30%', 'settings survive a reload', panel.values.join());
    await page.click('#settings-close');
  }
  await close();
}

async function touch(browser) {
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const { page, close } = await open(browser, '?test=1&mission=scrubber&low=1', { viewport: { width, height }, hasTouch: true, isMobile: true });
    const got = await page.evaluate(async () => {
      const sh = window.__sh;
      sh.setPaused(true);
      await sh.jump('scrubber:gallery_edge');
      __run(0.5);
      sh.teleport(429.4, 0, 0, -Math.PI / 2, 0);
      __walk(432.2, 0);
      sh.hudShow({ banner: ['THE GALLERY', 'Cross to the fan override'], hint: 'Tap SHIFT to cross' });
      sh.simulate({}, 0.3);
      const swap = [...document.querySelectorAll('.touch-btn')].find((b) => /swap/i.test(b.textContent + b.getAttribute('aria-label')));
      const r = swap?.getBoundingClientRect();
      return { toast: sh.hud.unlockVisible, swap: r && [r.width, r.height], clashes: __clashes(['.hud-unlock', '.hud-banner.show', '.hud-hint', '.touch-btn', '.hud-ammo-top', '.hud-radar', '.hud-compass', '.hud-mission', '.hud-vitals', '.hud-reticle-layer .hud-crosshair', '.hud-radio', '.hud-feed']).filter((c) => c.includes('unlock')) };
    });
    check(got.toast && got.clashes.length === 0, `unlock toast is clear of the touch HUD at ${width}x${height}`, got.clashes.join('; '));
    check(got.swap && Math.min(...got.swap) >= 44, 'SWAP is at least 44 px', got.swap?.join('x'));
    await close();
  }
}

async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const { page, close } = await open(browser, '?test=1&mission=scrubber&quality=high');
  await page.addStyleTag({ content: '#loading-screen { display: none !important; }' });
  const shoot = async (name, fn) => {
    const info = await page.evaluate(fn);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SHOTS_DIR, name), timeout: 120000 });
    console.log(name, JSON.stringify(info));
  };
  await page.evaluate(() => window.__sh.setPaused(true));
  await shoot('combat-shotgun.png', async () => {
    const sh = window.__sh;
    await sh.jump('scrubber:gallery_edge');
    __run(0.5);
    sh.teleport(429.4, 0, 0, -Math.PI / 2, 0);
    __walk(432.2, 0);
    __run(1);
    sh.simulate({}, 1 / 60);
    return { weapon: sh.weapon.active, toast: sh.hud.unlockName };
  });
  await shoot('combat-carbine.png', async () => {
    const sh = window.__sh;
    await sh.jump('spine');
    __run(0.5);
    sh.killAllEnemies({ renderNow: false });
    sh.teleport(817.8, 0, 0, -Math.PI / 2, 0);
    __walk(820.4, 0);
    __run(1);
    await sh.jump('spine:spillway_fight');
    __run(1);
    sh.setTimeline(1);
    sh.simulate({ weapon4: true }, 1 / 60, 1 / 60, { renderNow: false });
    __run(1);
    const lock = __lock('l3-sa3', 894.5, 12, 8.5, 0.45);
    if (!lock.role) throw new Error(JSON.stringify(lock));
    sh.teleport(894.5, 12, 8.5, sh.player.yaw - 0.1, sh.player.pitch - 0.03); // out from under the crosshair
    sh.simulate({}, 1 / 60);
    return { weapon: sh.weapon.active, lock };
  });
  await shoot('combat-settings.png', async () => {
    document.getElementById('settings-toggle').click();
    return window.__sh.hud.settingsOpen;
  });
  await close();
}

for (let i = 0; i < 100; i++) {
  if (await fetch(url).then((r) => r.ok, () => false)) break;
  await new Promise((r) => setTimeout(r, 150));
}
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
try {
  const parts = { play, menu, touch, shots };
  const asked = process.argv.slice(2).filter((a) => a in parts);
  for (const name of asked.length ? asked : ['play', 'menu', 'touch']) await parts[name](browser);
} catch (error) {
  failures.push(error.message);
  console.error(String(error.stack).split('\n').slice(0, 12).join('\n'));
} finally {
  await browser.close();
  server.kill();
}
check(errors.length === 0, 'no console or page errors', errors.slice(0, 6).join(' | '));
if (failures.length) {
  console.error(`\n${failures.length} failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nCombat verified.');
