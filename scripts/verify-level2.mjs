// Level 2 and the level 1 ending: mission switching, the four beats of THE SCRUBBER HALLS played through
// their real triggers, the title choice on mouse, keys, touch and pad, and no console errors.
// Parts can run side by side: `node scripts/verify-level2.mjs play|ending|title|touch|pad` (default: all of
// them in turn). `shots` writes six review images. Requires `npm run build` first (serves dist).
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

async function playThrough(browser) {
  const { page, close } = await open(browser, '?test=1&mission=scrubber');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const X = 400;
  const programs = await page.evaluate(() => window.__sh.programCount);

  const boot = await page.evaluate(() => ({ id: window.__sh.mission.id, s: window.__sh.mission.state, tl: window.__sh.timeline, x: window.__sh.player.x }));
  check(boot.id === 'scrubber' && boot.s.stepId === 'intake' && boot.tl === 1 && Math.abs(boot.x - X - 2.6) < 1, '?mission=scrubber starts level 2 in 2650', { id: boot.id, step: boot.s.stepId, x: boot.x });

  // Beat 1.
  const b1 = await page.evaluate(() => {
    const sh = window.__sh;
    __run(5);
    const a = sh.mission.state;
    const died = sh.player.dead;
    __clear();
    const b = sh.mission.state;
    __clear();
    const c = sh.mission.state;
    return { sprung: a.ambushSprung, foes: a.remaining, died, spoken: a.spokenLines, reinforced: b.reinforced, foesB: b.remaining, step: c.stepId, doors: c.doors };
  });
  check(b1.sprung && b1.foes === 3 && !b1.died && b1.spoken.includes('l2_wren_intro'), 'beat 1: ambush springs under the intro line', b1);
  check(b1.reinforced && b1.foesB === 3 && b1.step === 'gallery_edge' && b1.doors.gallery, 'beat 1: reinforcements, then the gallery door opens', { step: b1.step, doors: b1.doors });

  // Beat 2: on foot along the catwalk, round the pump, through the door to the broken edge.
  const b2 = await page.evaluate((X) => {
    const sh = window.__sh;
    const p1 = [__walk(X + 13, 0), __walk(X + 15, 1.05), __walk(X + 17, 0), __walk(X + 25.6, 0), __walk(X + 27, 2.0), __walk(X + 29, 0), __walk(X + 34.5, 0)];
    const edge = sh.mission.state;
    const cp = JSON.parse(sessionStorage.getItem('sh-scrubber-checkpoint'));
    const tape = __walk(X + 45, 0, 4);
    const shift = sh.shift({ renderNow: false });
    __clear();
    const across = [__walk(X + 45, 0), __walk(X + 60, 0)];
    const over = sh.mission.state;
    __run(0.5);
    sh.setTimeline(1);
    __walk(X + 61, -5.5);
    const dead = (__walk(X + 61, -6.8, 2), sh.mission.state.usePrompt);
    __use();
    const still = sh.mission.state.stepId;
    sh.setTimeline(0);
    __run(0.25);
    const prompt = sh.mission.state.usePrompt;
    __use();
    const after = sh.mission.state;
    return { p1, edge: edge.stepId, spoken: edge.spokenLines, cp: cp?.stepId, tape, shift: shift.ok, across, over: over.stepId, dead, still, prompt, after: after.stepId, doors: after.doors };
  }, X);
  check(b2.edge === 'gallery_cross' && b2.cp === 'gallery_cross' && b2.spoken.includes('l2_wren_shift_hint'), 'beat 2: the broken catwalk gives the shift hint and saves', { p1: b2.p1.at(-1), cp: b2.cp });
  check(b2.tape.x < X + 38.2 && b2.tape.y > -0.1, 'beat 2: the 2650 gap stops Holt', b2.tape);
  check(b2.shift && b2.across.every((p) => p.short < 0.5 && Math.abs(p.y) < 0.1) && b2.over === 'fan_override', 'beat 2: the 2411 glass walk crosses it', b2.across);
  check(/2650/.test(b2.dead) && b2.still === 'fan_override' && /Press E/.test(b2.prompt) && b2.after === 'core_enter' && b2.doors.core, 'beat 2: the override only works in 2411 and unseals the core', { dead: b2.dead, prompt: b2.prompt, after: b2.after });

  // Beat 3: the blades carry Holt over the pit in 2650.
  const b3 = await page.evaluate((X) => {
    const sh = window.__sh;
    const walkIn = [__walk(X + 63, 0), __walk(X + 70, 0)];
    const s0 = sh.mission.state;
    sh.setTimeline(1);
    __run(8);
    const said = sh.mission.state.spokenLines;
    const aliveA = sh.mission.state.remaining;
    __clear();
    __run(2);
    const s1 = sh.mission.state;
    const armored = sh.enemies.filter((e) => e.armored && e.state !== 'DEAD').length;
    const blades = [__walk(X + 77, 0), __walk(X + 84.6, 0), __walk(X + 85.0, 1.15), __walk(X + 87.2, 1.15), __walk(X + 88, 0), __walk(X + 96, 0)];
    __clear();
    __run(0.25);
    const s2 = sh.mission.state;
    return { walkIn, step: s0.stepId, doors: s0.doors, said, aliveA, wave2: s1.reinforced, armored, blades, after: s2.stepId, tier: s1.music };
  }, X);
  check(b3.step === 'core_fight' && !b3.doors.core && b3.aliveA === 5 && b3.said.includes('l2_voss_stalker') && b3.said.includes('l2_wren_core'), 'beat 3: the core locks, Voss and Wren speak, wave 1 is out', { step: b3.step, alive: b3.aliveA });
  check(b3.wave2 && b3.armored === 2 && b3.tier === 'climax' && b3.after === 'core_purge', 'beat 3: armored second wave, then the purge step', { armored: b3.armored, after: b3.after });
  check(b3.blades.every((p) => p.short < 0.5 && Math.abs(p.y) < 0.1), 'beat 3: the stalled blades bridge the pit in 2650', b3.blades);

  // Beat 4: the 2411 stair, round the ring, shift, valve, breach squad, airlock.
  const b4 = await page.evaluate((X) => {
    const sh = window.__sh;
    sh.setTimeline(0);
    const climb = [__walk(X + 95, 11.8), __walk(X + 84, 11.0), __walk(X + 74.9, 14.5), __walk(X + 85.3, 14.5), __walk(X + 85.3, 11.8), __walk(X + 97.8, 11.8), __walk(X + 97.8, 0.6)];
    const shift = sh.shift({ renderNow: false });
    __run(0.25);
    const prompt = sh.mission.state.usePrompt;
    __use();
    const s0 = sh.mission.state;
    __run(1.5);
    const purge = sh.mission.state.purge;
    __run(1.5);
    const s1 = sh.mission.state;
    __clear();
    const s2 = sh.mission.state;
    const down = [__walk(X + 97.8, -4.6), __walk(X + 100.2, -4.6), __walk(X + 102.6, 0), __walk(X + 108, 0)];
    const s3 = sh.mission.state;
    __run(3);
    const card = document.querySelector('#end-card');
    return { climb, shift: shift.ok, prompt, step: s0.stepId, purge, out: s1.breachOut, squad: s1.remaining, open: s1.doors.airlock, cleared: s2.stepId, said: s2.spokenLines, down, ending: s3.ending, shown: card?.classList.contains('show'), title: card?.querySelector('[data-k=title]').textContent, buttons: [...(card?.querySelectorAll('button') ?? [])].map((b) => b.textContent), stats: sh.mission.state.runStats, cp: sessionStorage.getItem('sh-scrubber-checkpoint') };
  }, X);
  check(b4.climb.every((p) => p.short < 0.5) && Math.abs(b4.climb.at(-1).y - 4) < 0.1 && b4.shift, 'beat 4: the 2411 stair and ring lead to the valve', b4.climb);
  check(/Press E/.test(b4.prompt) && b4.step === 'breach' && b4.purge > 0.8 && b4.said.includes('l2_wren_purge'), 'beat 4: the valve purges the core', { prompt: b4.prompt, purge: b4.purge });
  check(b4.out && b4.squad === 4 && b4.open && b4.cleared === 'relay_airlock' && b4.said.includes('l2_wren_clear'), 'beat 4: the airlock opens on the breach squad', { squad: b4.squad, step: b4.cleared });
  check(b4.ending && b4.shown && b4.title === 'THE SCRUBBER HALLS' && b4.buttons.length === 3 && /The Spine/.test(b4.buttons[0]) && b4.cp === null, 'beat 4: the airlock ends the level on its own card', { down: b4.down, buttons: b4.buttons, stats: b4.stats });

  check((await page.evaluate(() => window.__sh.programCount)) === programs, 'level 2 compiles no new shader programs');
  await close();
}

async function ending(browser) {
  const { page, close } = await open(browser, '?test=1&mission=scrubber');
  await page.evaluate(() => window.__sh.setPaused(true));
  await page.evaluate(HELPERS);
  const X = 400;
  const programs = await page.evaluate(() => window.__sh.programCount);

  // Death and falls come back to the checkpoint.
  const fall = await page.evaluate((X) => {
    const sh = window.__sh;
    sh.jump('scrubber:core_fight');
    sh.setTimeline(1);
    sh.teleport(X + 82, 0.2, 4, 0, 0);
    for (let i = 0; i < 24; i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    return { step: sh.mission.state.stepId, x: sh.player.x, y: sh.player.y, dead: sh.player.dead, deaths: sh.mission.state.runStats.deaths };
  }, X);
  check(fall.step === 'core_fight' && !fall.dead && fall.deaths >= 1 && Math.abs(fall.y) < 0.2, 'falling into the pit respawns at the core checkpoint', fall);

  // Back to level 1 and through its ending to the card's Next shift button.
  const l1 = await page.evaluate(() => {
    const sh = window.__sh;
    const send = sh.jump('sendoff');
    sh.cinematics.advance(5, { renderNow: false });
    const mid = sh.mission.state.chargePhase;
    const out = sh.jump('outro');
    sh.cinematics.advance(22, { renderNow: false });
    const after = { cine: sh.cinematics.current, step: sh.mission.state.stepId };
    sh.jump('l1-end');
    __run(3);
    const card = document.querySelector('#end-card');
    return { send: send.ok, mid, out: out.ok, after, id: sh.mission.id, shown: card.classList.contains('show'), primary: card.querySelector('.ec-primary')?.textContent, zone: sh.level.cityHidden };
  });
  check(l1.send && l1.mid === 'detonated' && l1.out && l1.after.cine === null && l1.after.step === 'crew_door', 'level 1 sendoff and outro run after level 2', l1);
  check(l1.id === 'sealing' && l1.shown && /SCRUBBER HALLS/i.test(l1.primary), 'level 1 end card offers the next shift', l1.primary);
  await page.waitForTimeout(900);
  await page.click('#end-card .ec-primary');
  const next = await page.evaluate(() => ({ id: window.__sh.mission.id, step: window.__sh.mission.state.stepId, stats: window.__sh.mission.state.runStats, card: document.querySelector('#end-card').classList.contains('show') }));
  check(next.id === 'scrubber' && next.step === 'intake' && !next.card && next.stats.kills === 0, 'Next shift starts level 2 in place', next);
  const after = await page.evaluate(() => {
    window.__sh.simulate({}, 0.5);
    window.__sh.shift();
    return window.__sh.programCount;
  });
  check(after === programs, 'no new shader programs across both levels', `${programs}->${after}`);
  await close();
}

const state = (p) => p.evaluate(() => ({ sel: document.querySelector('#mission-select [aria-checked=true]').dataset.mission, cta: document.getElementById('play-cta').textContent, id: window.__sh.mission.id, hidden: document.getElementById('play-overlay').classList.contains('hidden'), playing: window.__sh.getState().playing }));

async function title(browser) {
  // Mouse and keyboard.
  const a = await open(browser, '?nocutscenes=1&quality=low');
  await a.page.mouse.click(640, 660);
  await a.page.keyboard.press('ArrowRight');
  const picked = await state(a.page);
  await a.page.keyboard.press('Enter');
  await a.page.waitForFunction(() => window.__sh.mission.id === 'scrubber', null, { timeout: 60000 });
  await a.page.waitForFunction(() => window.__sh.getState().playing, null, { timeout: 60000 }).catch(() => {});
  const run = await state(a.page);
  check(picked.sel === 'scrubber' && picked.id === 'sealing' && run.id === 'scrubber' && run.playing && run.hidden, 'title: arrow and Enter start mission 2', { picked, run });
  await a.page.reload();
  await a.page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const re = await state(a.page);
  await a.page.click('[data-mission=sealing]'); // chooses it (and turns the sound on)
  const mouse = await state(a.page);
  await a.page.click('[data-mission=sealing]'); // the chosen one again: play
  await a.page.waitForFunction(() => window.__sh.mission.id === 'sealing', null, { timeout: 60000 }).catch(() => {});
  const m2 = await state(a.page);
  check(re.sel === 'scrubber' && re.id === 'scrubber' && mouse.sel === 'sealing' && !mouse.playing && m2.id === 'sealing', 'title: a reload keeps the mission, the mouse picks another', { re: re.id, mouse, m2 });
  await a.close();

}

async function touch(browser) {
  // Phone sizes: both choices and the play button are on screen, and the middle of the title still plays.
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const b = await open(browser, '?nocutscenes=1&quality=low', { viewport: { width, height }, hasTouch: true, isMobile: true });
    const boxes = await b.page.evaluate(() => ['.brand-kicker', '[data-mission=sealing]', '[data-mission=scrubber]', '#play-cta', '#play-controls', '#settings-toggle'].map((s) => {
      const r = document.querySelector(`#play-overlay ${s}`).getBoundingClientRect();
      return [s, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
    }));
    const inside = boxes.every(([, l, t, r, btm]) => l >= 0 && t >= 0 && r <= width && btm <= height);
    await b.page.tap('#play-overlay');
    await b.page.tap('[data-mission=scrubber]');
    const sel = await state(b.page);
    await b.page.tap('#play-cta');
    await b.page.waitForFunction(() => window.__sh.mission.id === 'scrubber', null, { timeout: 60000 }).catch(() => {});
    const on = await state(b.page);
    check(inside && sel.sel === 'scrubber' && on.id === 'scrubber' && on.playing, `title: touch at ${width}x${height}`, inside ? on : boxes);
    if (width === 844) {
      const use = await b.page.evaluate(() => {
        window.__sh.jump('scrubber:fan_override');
        window.__sh.teleport(461, 0, -6.6, 0, 0);
        window.__sh.simulate({}, 0.2);
        const el = document.querySelector('.touch-btn-use');
        const r = el.getBoundingClientRect();
        return { shown: getComputedStyle(el).display !== 'none', on: el.classList.contains('available'), l: r.left, t: r.top, r: r.right, b: r.bottom, prompt: window.__sh.mission.state.usePrompt };
      });
      check(use.shown && use.on && /Tap USE/.test(use.prompt) && use.l > 0 && use.r <= width && use.b <= height, 'touch USE button shows at the override', use);
      const c = { x: (use.l + use.r) / 2, y: (use.t + use.b) / 2 };
      await b.page.touchscreen.tap(c.x, c.y);
      await b.page.waitForFunction(() => window.__sh.mission.state.stepId === 'core_enter', null, { timeout: 30000 }).catch(() => {});
      check((await b.page.evaluate(() => window.__sh.mission.state.stepId)) === 'core_enter', 'tapping USE trips the override');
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
  const d = await state(g.page);
  await press(0);
  const go = await state(g.page);
  check(d.sel === 'scrubber' && !d.hidden && !d.playing && go.id === 'scrubber' && go.hidden && go.playing, 'title: d-pad chooses, A plays', { d, go });
  await g.close();
}

async function shots(browser) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const { page, close } = await open(browser, '?test=1&mission=sealing&cutscenes=1&quality=high', { viewport: { width: 1600, height: 900 } });
  await page.evaluate(() => {
    window.__sh.setPaused(true);
    window.__sh.setQuality('High');
  });
  await page.evaluate(HELPERS);
  const shoot = async (name, fn) => {
    const info = await page.evaluate(fn);
    await page.waitForTimeout(700); // DOM transitions (bars, card, banners)
    const file = path.join(SHOTS_DIR, name);
    await page.screenshot({ path: file });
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
  await shoot('l1-sendoff.png', () => {
    window.__sh.jump('sendoff');
    window.__sh.cinematics.advance(4.1);
    return window.__sh.cinematics.state;
  });
  await shoot('l1-outro-voss.png', () => {
    window.__sh.jump('outro');
    window.__sh.cinematics.advance(11.6);
    return window.__sh.cinematics.state;
  });
  await shoot('l1-endcard.png', () => {
    window.__sh.jump('l1-end');
    __run(3);
    return new Promise((r) => setTimeout(() => r(window.__sh.mission.state.endShown), 2000));
  });
  await shoot('l2-intake-now.png', () => {
    window.__sh.jump('scrubber');
    __run(4.5);
    window.__sh.teleport(405.2, 0, 1.0, -Math.PI / 2 + 0.05, 0.02);
    window.__sh.simulate({}, 0.4);
    return window.__sh.getRenderInfo();
  });
  await shoot('l2-biogallery-then.png', () => {
    window.__sh.jump('scrubber:gallery_cross');
    window.__sh.setTimeline(0);
    window.__sh.teleport(436.4, 0, 1.4, -Math.PI / 2 + 0.08, 0.02);
    window.__sh.simulate({}, 1.2);
    return window.__sh.getRenderInfo();
  });
  await shoot('l2-turbine-core.png', () => {
    window.__sh.jump('scrubber:core_fight');
    __run(1.5);
    window.__sh.teleport(475.2, 0, 1.2, -Math.PI / 2 + 0.06, 0.02);
    window.__sh.simulate({}, 0.4);
    return window.__sh.getRenderInfo();
  });
  await close();
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
try {
  const parts = { play: playThrough, ending, title, touch, pad, shots };
  const asked = process.argv.slice(2).filter((a) => a in parts);
  for (const name of asked.length ? asked : ['play', 'ending', 'title', 'touch', 'pad']) await parts[name](browser);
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
console.log('\nLevel 2 verified.');
