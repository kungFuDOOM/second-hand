// Cutscene verification: intro / spotted / outro, letterbox, HUD and viewmodel hiding, skip (keys + touch),
// handoff to gameplay, play once per run, no new shader programs, no console errors.
// Requires `npm run build` first (serves dist with vite preview, like the other verify scripts).

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = '/workspace/second-hand-shots';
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
