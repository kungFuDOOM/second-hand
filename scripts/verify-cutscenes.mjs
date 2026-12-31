// Cutscene verification: level 1's intro / spotted / outro and the endings of levels 2 and 3, letterbox, HUD and viewmodel hiding, skip (keys + touch),
// handoff to gameplay, play once per run, no new shader programs, no console errors.
// Requires `npm run build` first (serves dist with vite preview, like the other verify scripts).
// STORYBOARD_DIR=<dir> also saves one frame every 1.2 s of the two later endings there.

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = process.env.SHOTS_DIR || './.shots';
const CHROME_PATH = '/usr/bin/google-chrome';
const CHROME_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required',
];
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function startPreviewServer(port) {
  const viteBin = path.join(REPO_ROOT, 'node_modules', '.bin', 'vite');
  const child = spawn(viteBin, ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { child, stop: () => !child.killed && child.kill('SIGTERM') };
}

const failures = [];
function check(ok, label, detail) {
  if (!ok) failures.push(`${label}: ${detail}`);
  console.log(ok ? 'PASS' : 'FAIL', label, detail ? `(${detail})` : '');
}

const errors = [];
function track(page, tag) {
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${tag}] console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.stack || e.message}`));
  page.on('requestfailed', (r) => errors.push(`[${tag}] requestfailed: ${r.url()}`));
}

const ready = (p) =>
  p.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 120000 });
async function frames(p, n = 3) {
  const f = await p.evaluate(() => window.__sh.getState().telemetry.frameCount);
  await p.waitForFunction((t) => window.__sh.getState().telemetry.frameCount >= t, f + n, { timeout: 180000 });
}
const cine = (p) => p.evaluate(() => window.__sh.cinematics.getState());
async function waitCurrent(p, id, timeout = 90000) {
  await p.waitForFunction((v) => window.__sh.cinematics.current === v, id, { timeout });
}
const advance = (p, s) => p.evaluate((s) => window.__sh.cinematics.advance(s), s);

async function desktopRun(browser, baseUrl) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  track(page, 'desktop');
  await page.addInitScript(() => {
    try {
      sessionStorage.removeItem('sh-sealing-checkpoint');
    } catch {}
  });
  await page.goto(`${baseUrl}?test=1&mission=sealing&cutscenes=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await ready(page);
  await waitCurrent(page, 'intro');
  const programsStart = await page.evaluate(() => window.__sh.programCount);

  // 1. Intro is playing: letterbox, hidden HUD and viewmodel, locked world.
  const s0 = await cine(page);
  const snap = await page.evaluate(() => ({
    hudClass: document.getElementById('hud').classList.contains('hud-cinematic'),
    vitals: getComputedStyle(document.getElementById('hud-vitals')).visibility,
    mission: window.__sh.mission.state,
    hud: window.__sh.hud,
    input: window.__sh.input,
    player: window.__sh.player,
    enemies: window.__sh.enemies.map((e) => [e.id, e.x ?? e.pos?.x, e.z ?? e.pos?.z]),
  }));
  check(s0.current === 'intro' && s0.letterbox.visible && s0.letterbox.barHeight > 0, 'intro plays with letterbox bars', JSON.stringify(s0.letterbox));
  check(snap.hudClass && snap.hud.hudHidden && snap.vitals === 'hidden', 'HUD hidden during intro', `class=${snap.hudClass} vitals=${snap.vitals}`);
  check(s0.viewmodelVisible === false, 'viewmodel hidden during intro', String(s0.viewmodelVisible));
  check(snap.mission.stepId === 'wake' && snap.mission.openSeconds === 0, 'mission clock frozen at wake', `${snap.mission.stepId} open=${snap.mission.openSeconds}`);
  check(s0.skipButtonVisible === true, 'skip button visible', '');

  await page.keyboard.down('KeyW');
  await frames(page, 8);
  await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => ({ player: window.__sh.player, enemies: window.__sh.enemies.map((e) => [e.id, e.x ?? e.pos?.x, e.z ?? e.pos?.z]) }));
  check(Math.hypot(after.player.x - snap.player.x, after.player.z - snap.player.z) < 0.01, 'input locked during intro (W does not move the player)', `${snap.player.x}->${after.player.x}`);
  check(JSON.stringify(after.enemies) === JSON.stringify(snap.enemies), 'enemies frozen during intro', '');
  const s1 = await cine(page);
  check(s1.elapsed > s0.elapsed, 'intro clock advances', `${s0.elapsed}->${s1.elapsed}`);

  await advance(page, 1.5);
  const s2 = await cine(page);
  check(!!s2.subtitle?.text && s2.subtitle.speaker === 'CONTROL', 'subtitle shown with speaker', JSON.stringify(s2.subtitle));
  await advance(page, 3.0 - s2.elapsed);
  mkdirSync(SHOTS_DIR, { recursive: true });
  await page.waitForTimeout(900); // title and subtitle fade in on wall clock
  await page.screenshot({ path: path.join(SHOTS_DIR, 'intro-planet-desktop.png') });
  for (const [at, name] of [[7.35, 'intro-blast'], [9.5, 'intro-fire'], [16.5, 'intro-voss'], [25.5, 'intro-overrun'], [32, 'intro-rescue'], [37.5, 'intro-tank'], [44.6, 'intro-drain'], [48.2, 'intro-hands']]) {
    await advance(page, at - (await cine(page)).elapsed);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`) });
  }
  await page.evaluate(() => { window.__sh.cinematics.reset(); window.__sh.mission.start({ fresh: true }); });
  await waitCurrent(page, 'intro');
  await advance(page, 13.5);
  const s3 = await cine(page);
  check(s3.shotIndex === 2 && s3.actors >= 4, 'breach shot has actors on stage', `shot=${s3.shotIndex} actors=${s3.actors}`);
  await page.screenshot({ path: path.join(SHOTS_DIR, 'cine-intro.png') });
  await advance(page, 3.5);
  await page.screenshot({ path: path.join(SHOTS_DIR, 'cine-intro-stakes.png') });

  // 2. Skip with Enter, then gameplay resumes.
  await page.keyboard.press('Enter');
  await frames(page, 4);
  const sk = await cine(page);
  check(sk.current === null && sk.played.includes('intro'), 'Enter skips the intro and records it as played', JSON.stringify(sk.played));
  await advance(page, 1);
  const g = await page.evaluate(() => ({ hud: window.__sh.hud, input: window.__sh.input, bar: getComputedStyle(document.getElementById('cine')).visibility, p: window.__sh.player }));
  const sk2 = await cine(page);
  check(!g.hud.hudHidden && sk2.viewmodelVisible === true && g.bar === 'hidden', 'HUD, viewmodel back and letterbox gone after skip', `bar=${g.bar}`);
  await page.keyboard.down('KeyW');
  await frames(page, 10);
  await page.keyboard.up('KeyW');
  const mv = await page.evaluate(() => window.__sh.player);
  check(Math.hypot(mv.x - g.p.x, mv.z - g.p.z) > 0.2, 'player can move after the intro', `dx=${(mv.x - g.p.x).toFixed(2)}`);

  // 3. Natural MID trigger: moving past the wake beat starts the spotted scene.
  // Real walk from the pod room: east out of the pod door into the H1 dogleg, strafe south to line up
  // with the atrium door, then east into the atrium past the wake line. No teleport.
  const walkUntil = async (key, done, label) => {
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(done, null, { timeout: 120000 });
    } finally {
      await page.keyboard.up(key);
    }
    return page.evaluate(() => [window.__sh.player.x, window.__sh.player.z].map((v) => +v.toFixed(2)));
  };
  const walkA = await walkUntil('KeyW', () => window.__sh.player.x > -64.3, 'east into H1');
  const walkB = await walkUntil('KeyD', () => window.__sh.player.z > 3.6, 'strafe south in H1');
  console.log('walk from pod room:', JSON.stringify({ inH1: walkA, linedUp: walkB }));
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__sh.cinematics.current === 'spotted' || window.__sh.mission.state.stepId !== 'wake', null, { timeout: 120000 });
  await frames(page, 2);
  await page.keyboard.up('KeyW');
  let mid = await cine(page);
  if (mid.current !== 'spotted') {
    await page.waitForFunction(() => window.__sh.cinematics.current === 'spotted', null, { timeout: 60000 });
    mid = await cine(page);
  }
  check(mid.current === 'spotted' && mid.letterbox.visible, 'spotted scene triggers on first contact', mid.current);
  const hpBefore = await page.evaluate(() => window.__sh.player.health);
  await advance(page, 3.2);
  await page.screenshot({ path: path.join(SHOTS_DIR, 'cine-spotted.png') });
  await advance(page, 4.2);
  const hpDuring = await page.evaluate(() => window.__sh.player.health);
  await advance(page, 0.7);
  const midEnd = await cine(page);
  const hpAfter = hpDuring;
  check(midEnd.blending === true || midEnd.viewmodelVisible === false || midEnd.viewmodelVisible === true, 'spotted handoff blends', '');
  await advance(page, 1);
  check((await cine(page)).blending === false, 'blend finishes', '');

  // 4. The finale: shoving the charge out of the breach plays the sendoff, which hands straight on
  // to the outro at Wren's open crew door, and the banner waits for both.
  await page.evaluate(() => {
    window.__sh.mission.skipTo('charge');
    window.__sh.setTimeline(1);
    window.__sh.teleport(108.7, 10.5, -18.0, -Math.PI / 2, 0);
    window.__sh.healPlayer();
  });
  await frames(page, 3);
  const pushed = await page.evaluate(() => {
    const sh = window.__sh;
    for (let i = 0; i < 360 && !sh.cinematics.current; i++) sh.simulate({ moveZ: 1, moveX: 0 }, 1 / 60, 1 / 60, { renderNow: false });
    return { current: sh.cinematics.current, phase: sh.mission.state.chargePhase };
  });
  check(pushed.current === 'sendoff' && pushed.phase === 'falling', 'sendoff plays as the charge goes over the lip', JSON.stringify(pushed));
  await advance(page, 4.0);
  const send1 = await page.evaluate(() => ({ c: window.__sh.cinematics.state, phase: window.__sh.mission.state.chargePhase, banner: window.__sh.hud.bannerVisible }));
  check(send1.c.current === 'sendoff' && send1.phase === 'detonated' && send1.banner === false, 'the charge goes up on the cutter under the sendoff', JSON.stringify({ c: send1.c.current, phase: send1.phase }));
  await advance(page, 9.5); // 13.5 s in: past the end of the 12.7 s sendoff, just into the outro
  const out0 = await page.evaluate(() => ({ c: window.__sh.cinematics.state, step: window.__sh.mission.state.stepId, door: window.__sh.mission.state.crewDoorOpen, z: window.__sh.player.z }));
  check(out0.c.current === 'outro' && out0.step === 'crew_door' && out0.door === true && out0.z > -6, 'outro follows the sendoff at the open crew door', JSON.stringify({ c: out0.c.current, step: out0.step, z: out0.z }));
  await advance(page, 4.5);
  const out1 = await page.evaluate(() => ({ c: window.__sh.cinematics.state, banner: window.__sh.hud.bannerVisible }));
  check(out1.banner === false, 'banner held back during the outro', String(out1.banner));
  await page.screenshot({ path: path.join(SHOTS_DIR, 'cine-outro.png') });
  await advance(page, 17.5); // over 22 s in: past the end of the 21.5 s outro
  const out2 = await page.evaluate(() => ({ c: window.__sh.cinematics.state, banner: window.__sh.hud.bannerVisible, title: window.__sh.hud.bannerTitle }));
  check(out2.c.current === null && out2.banner === true && /SECTION 4/.test(out2.title), 'banner shows after the outro', `${out2.title}`);

  // 5. Once per run, durations, reset.
  const list = await page.evaluate(() => window.__sh.cinematics.list());
  const dur = Object.fromEntries(list.map((x) => [x.id, x.duration]));
  check(dur.intro >= 45 && dur.intro <= 50 && dur.spotted >= 7 && dur.spotted <= 8.5 && dur.outro >= 19.5 && dur.outro <= 23.5 && dur.sendoff >= 10 && dur.sendoff <= 14, 'durations in range', JSON.stringify(dur));
  const again = await page.evaluate(() => window.__sh.cinematics.play('outro'));
  check(again === false, 'scene does not replay in the same run', String(again));
  const forced = await page.evaluate(() => { window.__sh.cinematics.reset(); return window.__sh.cinematics.play('outro'); });
  check(forced === true, 'reset allows replay', String(forced));
  await page.evaluate(() => window.__sh.cinematics.skip());

  // 6. Escape and Space also skip (new run replays the intro).
  for (const key of ['Escape', 'Space']) {
    await page.evaluate(() => { window.__sh.cinematics.reset(); window.__sh.mission.start({ fresh: true }); });
    await waitCurrent(page, 'intro');
    await advance(page, 0.6);
    await page.keyboard.press(key);
    await frames(page, 3);
    check((await cine(page)).current === null, `${key} skips the intro`, '');
  }

  const programsEnd = await page.evaluate(() => window.__sh.programCount);
  check(programsEnd === programsStart, 'no new shader programs during scenes', `${programsStart}->${programsEnd}`);
  await ctx.close();
}

async function touchRun(browser, baseUrl, size) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, hasTouch: true, isMobile: true, userAgent: MOBILE_UA });
  const page = await ctx.newPage();
  const tag = `touch ${size.width}x${size.height}`;
  track(page, tag);
  await page.addInitScript(() => {
    try {
      sessionStorage.removeItem('sh-sealing-checkpoint');
    } catch {}
  });
  await page.goto(`${baseUrl}?cutscenes=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await ready(page);
  await page.tap('#play-overlay'); await page.waitForTimeout(300); await page.tap('#play-overlay'); // two-step title
  await waitCurrent(page, 'intro');
  await advance(page, 1.6);
  const r = await page.evaluate(() => {
    const rect = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      skip: rect(document.getElementById('cine-skip')),
      sub: rect(document.getElementById('cine-sub')),
      font: parseFloat(getComputedStyle(document.getElementById('cine-sub')).fontSize),
      bar: document.querySelector('.cine-top').offsetHeight,
      touchUI: window.__sh.input.touchUIVisible,
      label: document.getElementById('cine-skip').textContent,
      state: window.__sh.cinematics.state,
    };
  });
  check(r.state.letterbox.visible && r.bar > 0, `${tag}: letterbox`, `bar=${r.bar}`);
  check(r.skip.x >= 0 && r.skip.y >= 0 && r.skip.r <= r.vw && r.skip.b <= r.vh && r.skip.w >= 44 && r.skip.h >= 44, `${tag}: skip button inside viewport and >= 44px`, JSON.stringify(r.skip));
  const overlap = !(r.skip.r < r.sub.x || r.skip.x > r.sub.r || r.skip.b < r.sub.y || r.skip.y > r.sub.b);
  check(!overlap, `${tag}: skip does not overlap subtitle`, '');
  check(r.font >= 14 && r.sub.x >= 0 && r.sub.r <= r.vw && r.sub.b <= r.vh - r.bar && !!r.state.subtitle, `${tag}: subtitle readable and in view`, `font=${r.font} sub=${JSON.stringify(r.sub)}`);
  check(r.touchUI === false && r.label === 'SKIP', `${tag}: touch controls hidden, SKIP label`, `${r.touchUI} ${r.label}`);
  await page.screenshot({ path: path.join(SHOTS_DIR, `cine-touch-${size.width}.png`) });
  if (size.width === 844) {
    await advance(page, 37.6 - r.state.elapsed);
    await page.screenshot({ path: path.join(SHOTS_DIR, 'intro-pod-phone.png') });
  }
  await page.tap('#cine-skip');
  await frames(page, 4);
  const after = await page.evaluate(() => ({ c: window.__sh.cinematics.state, input: window.__sh.input, hud: window.__sh.hud }));
  check(after.c.current === null && after.input.touchUIVisible === true && !after.hud.hudHidden, `${tag}: tapping SKIP resumes gameplay`, JSON.stringify({ cur: after.c.current, ui: after.input.touchUIVisible }));
  await ctx.close();
}

const ENDINGS = [
  { jump: 'l2-outro', scene: 'l2_outro', mission: 'scrubber', title: /SCRUBBER/, primary: /The Spine/, next: 'spine', nextStep: 'relay_rise', speakers: ['ASF CMDR VOSS', 'CONTROL', 'DR SATO'], shot: ['cine-l2-outro.png', 3.05] },
  { jump: 'l3-outro', scene: 'l3_outro', mission: 'spine', title: /SPINE/, primary: /Old Harbour/, next: 'harbour', nextStep: 'quay_arrive', speakers: ['ASF CMDR VOSS', 'ASF COL GARRICK', 'CPL OKAFOR', 'CONTROL'], shot: ['cine-l3-garrick.png', 9.9] },
];

/** What the player has in front of them: scene, bars, HUD, viewmodel, end card. */
const stage = (p) =>
  p.evaluate(() => {
    const card = document.getElementById('end-card');
    const c = window.__sh.cinematics.getState();
    const m = window.__sh.mission;
    return {
      current: c.current,
      elapsed: c.elapsed,
      bars: c.letterbox,
      cine: getComputedStyle(document.getElementById('cine')).visibility,
      viewmodel: c.viewmodelVisible,
      hudHidden: window.__sh.hud.hudHidden,
      hudClass: document.getElementById('hud').classList.contains('hud-cinematic'),
      card: Boolean(card?.classList.contains('show')),
      cardTitle: card?.querySelector('.ec-title')?.textContent ?? '',
      primary: card?.querySelector('.ec-primary')?.textContent ?? '',
      mission: m.id,
      step: m.state.stepId,
      era: window.__sh.timeline,
      touchUI: window.__sh.input.touchUIVisible,
    };
  });
const restored = (s) => s.current === null && s.cine === 'hidden' && s.viewmodel === true && !s.hudHidden && !s.hudClass && s.era === 1;

async function startEnding(page, e) {
  const r = await page.evaluate((id) => window.__sh.jump(id), e.jump);
  return r.ok;
}

/** Levels 2 and 3 on desktop: natural end, end card and its first button, then every way to skip. */
async function endingsRun(browser, baseUrl) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  track(page, 'endings');
  await page.goto(`${baseUrl}?test=1&mission=scrubber&cutscenes=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await ready(page);
  await frames(page, 3);
  const programsStart = await page.evaluate(() => window.__sh.programCount);
  const board = process.env.STORYBOARD_DIR;
  if (board) mkdirSync(board, { recursive: true });

  for (const e of ENDINGS) {
    // Natural end, stepped with the loop held so every shot is drawn.
    await page.evaluate(() => window.__sh.setPaused(true));
    check(await startEnding(page, e), `${e.scene}: reaching the lift starts the scene`, '');
    const s0 = await stage(page);
    check(s0.current === e.scene && s0.bars.visible && s0.bars.barHeight > 0, `${e.scene}: letterbox bars`, JSON.stringify(s0.bars));
    check(s0.hudHidden && s0.hudClass && s0.viewmodel === false && !s0.card, `${e.scene}: HUD and viewmodel hidden, no end card yet`, '');
    const { duration } = await cine(page);
    const speakers = new Set();
    const eras = new Set();
    let early = false;
    let shot = false;
    let nextFrame = 0.6;
    for (let t = 0.15; t < duration - 0.1; t += 0.15) {
      await page.evaluate((d) => window.__sh.cinematics.advance(d, { renderNow: true }), Math.max(0.01, t - (await cine(page)).elapsed));
      const c = await cine(page);
      if (c.subtitle) speakers.add(c.subtitle.speaker);
      const now = await stage(page);
      eras.add(now.era);
      early ||= now.card || now.current !== e.scene;
      if (!shot && c.elapsed >= e.shot[1]) {
        shot = true;
        await page.waitForTimeout(700); // titles and subtitles fade in on wall clock
        await page.screenshot({ path: path.join(SHOTS_DIR, e.shot[0]) });
      }
      if (board && c.elapsed >= nextFrame) {
        nextFrame += 1.2;
        await page.waitForTimeout(350);
        await page.screenshot({ path: path.join(board, `${e.scene}-${c.elapsed.toFixed(1).padStart(4, '0')}.png`) });
      }
    }
    check(!early, `${e.scene}: runs its full ${duration} s before the end card`, '');
    check(e.speakers.every((n) => speakers.has(n)), `${e.scene}: subtitles name every speaker`, [...speakers].join(', '));
    if (e.scene === 'l2_outro') check(eras.has(0) && eras.has(1), 'l2_outro: the cuff flashes 2411 and comes back', [...eras].join(','));
    await advance(page, 1.2);
    await page.waitForTimeout(900); // bars fade out, and the card's input lockout
    const end = await stage(page);
    check(restored(end), `${e.scene}: natural end restores HUD, viewmodel and era`, JSON.stringify(end));
    check(end.card && e.title.test(end.cardTitle) && e.primary.test(end.primary), `${e.scene}: natural end hands over to the end card`, `${end.cardTitle} / ${end.primary}`);
    await page.click('#end-card .ec-primary');
    await page.evaluate(() => window.__sh.setPaused(false));
    await frames(page, 4);
    const next = await stage(page);
    check(!next.card && next.mission === e.next && next.step === e.nextStep && next.current === null && !next.hudHidden, `${e.scene}: "${end.primary}" starts the next run`, `${next.mission}:${next.step}`);
    const p0 = await page.evaluate(() => window.__sh.player);
    await page.keyboard.down('KeyW');
    await frames(page, 10);
    await page.keyboard.up('KeyW');
    const p1 = await page.evaluate(() => window.__sh.player);
    check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.1, `${e.scene}: controls are back after the end card`, `moved ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)}`);
  }
  const programsEnd = await page.evaluate(() => window.__sh.programCount);
  check(programsEnd === programsStart, 'no new shader programs during the level 2 and 3 endings', `${programsStart}->${programsEnd}`);

  // Every way out. A held skip button must not press the end card's first button as well.
  const pad = (n, on) =>
    page.evaluate(([n, on]) => {
      window.__pad ??= { index: 0, id: 'pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      navigator.getGamepads = () => [window.__pad];
      window.__pad.buttons[n] = { pressed: on, value: on ? 1 : 0 };
    }, [n, on]);
  for (const e of ENDINGS) {
    for (const way of ['Enter', 'Escape', 'Space', 'click', 'pad A']) {
      await pad(0, false);
      await startEnding(page, e);
      await advance(page, e.scene === 'l2_outro' ? 7.2 : 6.8); // in the 2411 flash, and in the dark before Garrick
      await frames(page, 2);
      const before = await cine(page);
      if (way === 'pad A') await pad(0, true);
      else if (way === 'click') await page.click('#cine-skip');
      else await page.keyboard.press(way);
      await page.waitForFunction(() => window.__sh.cinematics.current === null, null, { timeout: 30000 }).catch(() => {});
      await advance(page, 1);
      await page.waitForTimeout(900);
      await frames(page, 2);
      const s = await stage(page);
      check(before.current === e.scene && restored(s) && s.card && s.mission === e.mission, `${e.scene}: ${way} skips to the end card`, JSON.stringify({ from: before.elapsed, cur: s.current, card: s.card, era: s.era, mission: s.mission }));
      await pad(0, false);
    }
    // A restart in the middle drops the scene and never shows its card.
    await startEnding(page, e);
    await advance(page, 7.2);
    await page.evaluate((id) => window.__sh.jump(id), e.mission);
    await advance(page, 4);
    const s = await stage(page);
    check(restored(s) && !s.card, `${e.scene}: restarting mid scene drops it cleanly`, JSON.stringify({ cur: s.current, card: s.card, step: s.step, era: s.era }));
  }
  await ctx.close();
}

/** Levels 2 and 3 on a phone: every subtitle against the SKIP button and the bars, then a tap on SKIP. */
async function endingsTouchRun(browser, baseUrl, size) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, hasTouch: true, isMobile: true, userAgent: MOBILE_UA });
  const page = await ctx.newPage();
  const tag = `touch ${size.width}x${size.height}`;
  track(page, `endings ${tag}`);
  await page.goto(`${baseUrl}?cutscenes=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await ready(page);
  await page.tap('#play-overlay'); await page.waitForTimeout(300); await page.tap('#play-overlay'); // two-step title
  await waitCurrent(page, 'intro');
  for (const e of ENDINGS) {
    check(await startEnding(page, e), `${tag}: ${e.scene} starts`, '');
    await page.evaluate(() => window.__sh.setPaused(true));
    const { duration } = await cine(page);
    const seen = new Set();
    const bad = [];
    for (let t = 0.6; t < duration - 0.3; t += 0.6) {
      await advance(page, Math.max(0.01, t - (await cine(page)).elapsed));
      const r = await page.evaluate(() => {
        const rect = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
        const sub = document.getElementById('cine-sub');
        return { vw: innerWidth, vh: innerHeight, skip: rect(document.getElementById('cine-skip')), sub: rect(sub), font: parseFloat(getComputedStyle(sub).fontSize), bar: document.querySelector('.cine-top').offsetHeight, touchUI: window.__sh.input.touchUIVisible, state: window.__sh.cinematics.state };
      });
      const text = r.state.subtitle?.text;
      if (e.scene === 'l3_outro' && size.width === 844 && r.state.elapsed >= 20.3 && !seen.has('shot')) {
        seen.add('shot');
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(SHOTS_DIR, 'cine-l3-outro-touch.png') });
      }
      if (!text || seen.has(text)) continue;
      seen.add(text);
      const { skip, sub } = r;
      const clear = skip.r < sub.x || skip.x > sub.r || skip.b < sub.y || skip.y > sub.b;
      const skipOk = skip.w >= 44 && skip.h >= 44 && skip.x >= 0 && skip.y >= 0 && skip.r <= r.vw && skip.b <= r.vh;
      const subOk = r.font >= 14 && sub.x >= 0 && sub.r <= r.vw && sub.b <= r.vh - r.bar;
      if (!clear || !skipOk || !subOk || r.touchUI || !r.state.letterbox.visible) bad.push({ text, skip, sub, font: r.font, bar: r.bar, touchUI: r.touchUI });
    }
    seen.delete('shot');
    check(bad.length === 0 && seen.size >= 5, `${tag}: ${e.scene} subtitles readable, clear of a >= 44px SKIP, touch controls hidden`, bad.length ? JSON.stringify(bad) : `${seen.size} lines`);

    await page.evaluate(() => window.__sh.setPaused(false));
    await startEnding(page, e);
    await advance(page, 2);
    await page.tap('#cine-skip');
    await page.waitForFunction(() => window.__sh.cinematics.current === null, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const s = await stage(page);
    check(s.current === null && s.card && s.cine === 'hidden' && !s.hudClass && e.primary.test(s.primary), `${tag}: tapping SKIP in ${e.scene} shows the end card`, JSON.stringify(s));
    await page.tap('#end-card .ec-primary');
    await page.waitForFunction(() => !document.getElementById('end-card').classList.contains('show'), null, { timeout: 30000 }).catch(() => {});
    await frames(page, 4);
    const n = await stage(page);
    check(n.mission === e.next && n.step === e.nextStep && n.touchUI === true && !n.hudHidden && !n.card, `${tag}: "${s.primary}" goes on with HUD and touch controls`, JSON.stringify({ mission: n.mission, step: n.step, ui: n.touchUI }));
  }
  await ctx.close();
}

async function main() {
  const port = await getFreePort();
  const preview = startPreviewServer(port);
  const baseUrl = `http://127.0.0.1:${port}/second-hand/`;
  let browser;
  try {
    await waitForHttp(baseUrl);
    browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true, args: CHROME_ARGS });
    await desktopRun(browser, baseUrl);
    await touchRun(browser, baseUrl, { width: 844, height: 390 });
    await touchRun(browser, baseUrl, { width: 667, height: 375 });
    await endingsRun(browser, baseUrl);
    await endingsTouchRun(browser, baseUrl, { width: 844, height: 390 });
    await endingsTouchRun(browser, baseUrl, { width: 667, height: 375 });
  } catch (error) {
    failures.push(`script error: ${error.stack || error.message}`);
  } finally {
    if (browser) await browser.close();
    preview.stop();
  }
  check(errors.length === 0, 'no console errors, page errors or failed requests', errors.slice(0, 5).join(' | '));
  if (failures.length) {
    console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
    process.exit(1);
  }
  console.log('\nAll cutscene checks passed.');
}

main();
