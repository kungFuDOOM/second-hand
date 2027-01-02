import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { ENEMY_FIRE_TUNING, enemyHitChance } from '../src/combat/enemyAccuracy.js';
import { createPlayer, PLAYER_ARMOR_TUNING } from '../src/player/player.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = process.env.SHOTS_DIR || './.shots';

const SHOT_THEN = path.join(SHOTS_DIR, 'u3-then.png');
const SHOT_NOW = path.join(SHOTS_DIR, 'u3-now.png');
const SHOT_THEN_WIDE = path.join(SHOTS_DIR, 'u3-then-wide.png');
const SHOT_NOW_WIDE = path.join(SHOTS_DIR, 'u3-now-wide.png');
const SHOT_SHIFT_SWEEP = path.join(SHOTS_DIR, 'u4-shift-sweep.png');
const SHOT_DENY = path.join(SHOTS_DIR, 'u4-deny.png');
const SHOT_U5B_IDLE = path.join(SHOTS_DIR, 'u5b-idle.png');
const SHOT_U5B_ADS = path.join(SHOTS_DIR, 'u5b-ads.png');
const SHOT_U5B_SPRINT = path.join(SHOTS_DIR, 'u5b-sprint.png');
const SHOT_U5B_RELOAD_EMPTY_04 = path.join(SHOTS_DIR, 'u5b-reload-empty-0.4.png');
const SHOT_U5B_RELOAD_10 = path.join(SHOTS_DIR, 'u5b-reload-1.0.png');
const SHOT_U5B_RELOAD_EMPTY_17 = path.join(SHOTS_DIR, 'u5b-reload-empty-1.7.png');
const SHOT_U5B_RELOAD_TAC_08 = path.join(SHOTS_DIR, 'u5b-reload-tac-0.8.png');
const SHOT_U6_CLOSE = path.join(SHOTS_DIR, 'u6-escapement-close.png');
const SHOT_U6_HIP = path.join(SHOTS_DIR, 'u6-escapement-hip.png');
const SHOT_U6_RELOAD_10 = path.join(SHOTS_DIR, 'u6-escapement-reload-1.0.png');
const SHOT_U6_RELOAD_17 = path.join(SHOTS_DIR, 'u6-escapement-reload-1.7.png');
const SHOT_U6_DENY = path.join(SHOTS_DIR, 'u6-escapement-deny.png');
const SHOT_U6B_IDLE = path.join(SHOTS_DIR, 'u6b-idle.png');
const SHOT_U6B_WRIST = path.join(SHOTS_DIR, 'u6b-wrist.png');
const SHOT_U6B_SHIFT = path.join(SHOTS_DIR, 'u6b-shift.png');
const SHOT_U6B_RELOAD_10 = path.join(SHOTS_DIR, 'u6b-reload-1.0.png');
const SHOT_U6B_RELOAD_17 = path.join(SHOTS_DIR, 'u6b-reload-1.7.png');
const SHOT_U7_TELEGRAPH = path.join(SHOTS_DIR, 'u7-enemy-telegraph.png');
const SHOT_U7_COMBAT = path.join(SHOTS_DIR, 'u7-combat.png');
const SHOT_U8_HUD = path.join(SHOTS_DIR, 'u8-hud.png');
const SHOT_U13_SURGE = path.join(SHOTS_DIR, 'u13-shift-surge.png');
const SHOT_U12_RELOAD_STRIP = path.join(SHOTS_DIR, 'u12-reload-strip.png');

const CHROME_PATH = '/usr/bin/google-chrome';
const CHROME_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required',
];

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function startPreviewServer(port) {
  const viteBin = path.join(REPO_ROOT, 'node_modules', '.bin', 'vite');
  const child = spawn(
    viteBin,
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'],
    {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  return {
    child,
    getStderr: () => stderr,
    stop() {
      if (!child.killed) {
        child.kill('SIGTERM');
      }
    },
  };
}

function parseTargetUrl() {
  const arg = process.argv.slice(2).find((a) => a.startsWith('http://') || a.startsWith('https://'));
  if (arg) return arg;
  if (process.env.VERIFY_URL) return process.env.VERIFY_URL;
  return null;
}

function appendTestQuery(rawUrl) {
  const u = new URL(rawUrl);
  if (!u.searchParams.has('test')) {
    u.searchParams.set('test', '1');
  }
  // Gameplay must start immediately here; cutscenes have their own script (verify-cutscenes.mjs).
  if (!u.searchParams.has('nocutscenes')) u.searchParams.set('nocutscenes', '1');
  return u.toString();
}

function assertCheck(failures, ok, label, detail) {
  if (!ok) {
    failures.push(`${label}: ${detail}`);
  }
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });

  const explicitUrl = parseTargetUrl();
  let preview = null;
  let baseUrl = explicitUrl;

  if (!baseUrl) {
    const port = await getFreePort();
    preview = startPreviewServer(port);
    baseUrl = `http://127.0.0.1:${port}/second-hand/`;
    await waitForHttp(baseUrl);
  }

  const targetUrl = appendTestQuery(baseUrl);
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const checkFailures = [];

  let browser;
  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: CHROME_ARGS,
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message || String(err));
    });
    page.on('requestfailed', (req) => {
      failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
    });

    // A screenshot waits for every frame still queued before it, and software WebGL can be minutes behind.
    page.setDefaultTimeout(180000);
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

    // Generous wait for SwiftShader HDRI PMREM prefiltering, PBR upload, and shader warmup.
    await page.waitForFunction(
      () => Boolean(window.__sh && window.__sh.ready === true),
      null,
      { timeout: 120000 }
    );

    await page.waitForFunction(
      () => {
        const state = window.__sh?.getState?.();
        return Boolean(state && state.telemetry && state.telemetry.frameCount >= 3);
      },
      null,
      { timeout: 60000 }
    );

    // Test mode boots into The Sealing since missions load lazily. Everything below is written for the Merrow
    // sandbox with its six salvage soldiers, which is what is left once the mission is stopped.
    await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.mission.stop();
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.resetCombat();
    });

    // 1. Capture the sandbox in THEN and the street-level THEN/NOW pair.
    const bootState = await page.evaluate(() => window.__sh.getState());

    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_THEN, type: 'png' });
    const thenRender = await page.evaluate(() => window.__sh.getRenderInfo());

    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setTimeline(1);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_NOW, type: 'png' });
    const nowRender = await page.evaluate(() => window.__sh.getRenderInfo());

    // 1b. Capture all 7 U5b viewmodel framing screenshots at the Merrow street vantage (THEN 2411).
    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U5B_IDLE, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('ads', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U5B_ADS, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('sprint', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U5B_SPRINT, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.setPose('idle', { renderNow: false });
      sh.vm.seek('reload_empty', 0.4, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U5B_RELOAD_EMPTY_04, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.seek('reload_empty', 1.0, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U5B_RELOAD_10, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.seek('reload_empty', 1.7, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U5B_RELOAD_EMPTY_17, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.seek('reload_tac', 0.8, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U5B_RELOAD_TAC_08, type: 'png' });

    // 1c. Capture U6 Escapement (LONGCASE ESC-2) screenshots: hip, close-up, reload 1.0, reload 1.7, deny.
    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.inspectEscapement(false, { renderNow: false });
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U6_HIP, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.inspectEscapement(true, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U6_CLOSE, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.inspectEscapement(false, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: false });
      sh.vm.seek('reload_empty', 1.0, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U6_RELOAD_10, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.seek('reload_empty', 1.7, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U6_RELOAD_17, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      const spot = sh.level.denialSpots[0];
      sh.setTimeline(0);
      sh.teleport(spot.x, spot.y, spot.z, -0.88, 0.08);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: false });
      sh.inspectEscapement(true, { renderNow: false });
      sh.shift({ renderNow: true });
    });
    await page.screenshot({ path: SHOT_U6_DENY, type: 'png' });

    // 1d. Capture U6b Escapement polish screenshots: idle hip, close-up wrist, reload 1.0 s & 1.7 s,
    // and post-shift ring lit in NOW 2650.
    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.inspectEscapement(false, { renderNow: false });
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: false });
      sh.simulate({}, 0.3, 1 / 60); // drain any prior deny/shift flash cleanly
    });
    await page.screenshot({ path: SHOT_U6B_IDLE, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.inspectEscapement(true, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U6B_WRIST, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.inspectEscapement(false, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: false });
      sh.vm.seek('reload_empty', 1.0, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U6B_RELOAD_10, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.seek('reload_empty', 1.7, { renderNow: true });
    });
    await page.screenshot({ path: SHOT_U6B_RELOAD_17, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.inspectEscapement(false, { renderNow: false });
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: false });
      sh.shift({ renderNow: false });
      // Step 65 ms so the GradePass flash clears enough to show NOW lighting while the
      // Escapement teal ring blazes brightly and the sweep hand snaps clockwise.
      sh.simulate({}, 0.065, 1 / 120);
    });
    await page.screenshot({ path: SHOT_U6B_SHIFT, type: 'png' });

    await page.evaluate(() => {
      window.__sh.simulate({}, 0.25, 1 / 60);
    });

    // Restore live viewmodel & camera state for subsequent wide/shift/denial shots and checks.
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.inspectEscapement(false, { renderNow: false });
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.setPaused(false);
    });

    // 2. Capture elevated wide THEN/NOW pair from the exact same upper-walkway vantage.
    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.wide;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
    });
    await page.screenshot({ path: SHOT_THEN_WIDE, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.wide;
      sh.setTimeline(1);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
    });
    await page.screenshot({ path: SHOT_NOW_WIDE, type: 'png' });

    // 2b. Capture U4 shift mid-sweep (gold/teal clockwise edge sweep + CA spike + FOV punch)
    // and U4 shift denial red ghost wireframe inside a NOW bulkhead.
    const u4Shots = await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setPaused(true);

      // Shift THEN -> NOW from street vantage and advance 55 ms into the 120 ms sweep.
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      const shiftRes = sh.shift({ renderNow: false });
      const midSweepSim = sh.simulate({}, 0.055, 1 / 60);
      const midSweepFx = sh.getState().shiftFx;
      const midSweepPlayer = sh.player;

      return { shiftRes, midSweepSim, midSweepFx, midSweepPlayer };
    });
    await page.screenshot({ path: SHOT_SHIFT_SWEEP, type: 'png' });

    const u4DenyShot = await page.evaluate(() => {
      const sh = window.__sh;
      const spot = sh.level.denialSpots[0]; // ration-17-bulkhead (x=6.2, y=0, z=-3.2)
      sh.setTimeline(0);
      // Look diagonally inside the NOW concrete bulkhead so interior corner + grid wireframe frame the view.
      sh.teleport(spot.x, spot.y, spot.z, -0.88, 0.08);
      const denyRes = sh.shift({ renderNow: true });
      const denyState = sh.getState().shift;
      return { denyRes, denyState };
    });
    await page.screenshot({ path: SHOT_DENY, type: 'png' });

    // Resume live rAF loop for real-frame shift latency verification.
    await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.setPaused(false);
    });

    // 3. Verify U4 shift contract: 20 rapid shifts with 0 program growth, same-frame resolution,
    // lockout + 0.2 s input buffer, state continuity, clearance push-out, denial, and audio.
    const u4Checks = await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);

      const shiftEvents = [];
      const denyEvents = [];
      const unsubShift = sh.onShift((ev) => shiftEvents.push(ev));
      const unsubDeny = sh.onDeny((ev) => denyEvents.push(ev));

      // A. 20 rapid __sh.shift() calls: 0 errors, 0 shader program growth after warmup.
      const programsBefore20 = sh.programCount;
      const rapidResults = [];
      for (let i = 0; i < 20; i++) {
        rapidResults.push(sh.shift({ renderNow: true }));
      }
      const programsAfter20 = sh.programCount;

      // B. Same-frame resolution via tick input (`shiftPressed` on frame N resolves on frame N).
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      // Clear any residual lockout before testing clean same-frame input.
      sh.simulate({}, 0.25, 1 / 60);
      const frameBeforeReq = sh.getState().telemetry.frameCount;
      const sameFrameSim = sh.simulate({ shiftPressed: true }, 1 / 60, 1 / 60);
      const expectedFrame = frameBeforeReq + 1;
      const sameFrameShift = sh.lastShiftFrame;
      const sameFrameLatency = sameFrameSim.shift.lastShiftLatencyFrames;
      const sameFrameFx = sameFrameSim.shiftFx;
      const sameFrameTimeline = sh.timeline;

      // C. Re-shift lockout (0.18 s) + 0.2 s input buffer: press shift 60 ms into lockout,
      // confirm it stays queued during lockout and fires automatically once 0.18 s expires.
      sh.simulate({}, 0.06, 1 / 60); // 60 ms elapsed, ~120 ms lockout left
      const bufferedPress = sh.simulate({ shiftPressed: true }, 1 / 60, 1 / 60);
      const timelineDuringLockout = sh.timeline;
      const bufferAfterPress = bufferedPress.shift.bufferTimer;
      // Advance 0.14 s so lockout finishes; buffered shift must fire automatically!
      const afterLockout = sh.simulate({}, 0.14, 1 / 60);
      const timelineAfterBuffer = sh.timeline;

      // D. Player state continuity across shift (velocity, vy, crouch/sprint/aim never reset).
      sh.setTimeline(0);
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0.05);
      sh.simulate({}, 0.25, 1 / 60); // clear lockout
      sh.simulate({ moveZ: 1, sprint: true }, 0.4, 1 / 60);
      sh.simulate({ moveZ: 1, sprint: true, jump: true, jumpPressed: true }, 0.1, 1 / 60);
      const preShiftPlayer = sh.player;
      sh.simulate({ moveZ: 1, sprint: true, shiftPressed: true }, 1 / 60, 1 / 60);
      const postShiftPlayer = sh.player;

      // E. Clearance push-out <= 0.6 m: stand 0.02 m past NOW bulkhead west face (x = 4.2 -> 4.22,
      // requiring 0.40 m push-out with 0.38 m capsule radius) while in THEN and shift -> must succeed.
      sh.setTimeline(0);
      sh.teleport(4.22, 0, -3.2, -Math.PI / 2, 0);
      const pushOutRes = sh.shift({ renderNow: false });

      // F. Denial deep inside NOW bulkhead while in THEN.
      const spot = sh.level.denialSpots[0];
      sh.setTimeline(0);
      sh.teleport(spot.x, spot.y, spot.z, -0.88, 0.08);
      const denyRes = sh.shift({ renderNow: true });
      const denyStateImmediate = sh.getState().shift;
      // Advance 0.45 s so 0.4 s wireframe and 0.35 s lockout expire cleanly.
      const denyAfter = sh.simulate({}, 0.45, 1 / 60);
      const programsAfterDeny = sh.programCount;

      const audioState = sh.getState().audio;

      unsubShift();
      unsubDeny();

      return {
        programsBefore20,
        programsAfter20,
        programsAfterDeny,
        rapidCount: rapidResults.length,
        rapidAllOk: rapidResults.every((r) => r.ok && !r.denied),
        rapidAlternated: rapidResults.every((r, idx) => r.timeline === ((idx + 1) % 2)),
        expectedFrame,
        sameFrameShift,
        sameFrameLatency,
        sameFrameTimeline,
        sameFrameFx,
        timelineDuringLockout,
        bufferAfterPress,
        timelineAfterBuffer,
        afterLockoutShift: afterLockout.shift,
        preShiftPlayer,
        postShiftPlayer,
        pushOutRes,
        denyRes,
        denyStateImmediate,
        denyAfterShift: denyAfter.shift,
        shiftEventCount: shiftEvents.length,
        denyEventCount: denyEvents.length,
        audioState,
      };
    });

    // Real rAF keyboard shift test (`KeyQ` resolves on the very next rAF frame with 0-frame latency).
    await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      // Dispatch synthetic keydown while paused so the very first resumed live rAF consumes it cleanly.
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', bubbles: true }));
      sh.setPaused(false);
    });
    await page.waitForFunction(() => window.__sh.timeline === 1, null, {
      timeout: 60000,
      polling: 100,
    });
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ', key: 'q', bubbles: true }));
    });
    const rafKeyShift = await page.evaluate(() => ({
      timeline: window.__sh.timeline,
      lastShiftFrame: window.__sh.lastShiftFrame,
      shiftState: window.__sh.getState().shift,
    }));

    // 3b. Verify U5 viewmodel clips, reload beats, shift continuity during reload, sprint cancel, and kicks.
    const u5Checks = await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.vm.resume();

      const clips = sh.vm.getClips();
      const programsBefore = sh.programCount;

      // Test draw finishes cleanly into idle.
      sh.vm.play('draw', { fade: 0, renderNow: false });
      const drawStart = sh.vm.getState();
      sh.simulate({}, 1.35, 1 / 60);
      const drawEnd = sh.vm.getState();

      // Test reload_empty beats + shift mid-reload continuity (action time never resets!).
      const emptyBeats = [];
      const unsubEmpty = sh.vm.onBeat((b) => emptyBeats.push(b));
      sh.vm.startReload('empty');
      sh.simulate({}, 0.8, 1 / 60);
      const beforeShiftReload = sh.vm.getState();
      sh.simulate({ shiftPressed: true }, 1 / 60, 1 / 60);
      const afterShiftReload = sh.vm.getState();
      sh.simulate({}, 1.85, 1 / 60);
      const emptyEnd = sh.vm.getState();
      unsubEmpty();

      // Test reload_tac beats.
      sh.setTimeline(0);
      const tacBeats = [];
      const unsubTac = sh.vm.onBeat((b) => tacBeats.push(b));
      sh.vm.startReload('tac');
      sh.simulate({}, 1.75, 1 / 60);
      const tacEnd = sh.vm.getState();
      unsubTac();

      // Test sprint cancel BEFORE commit (0.45 s into reload_tac -> cancelled, ammoKept false).
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      sh.vm.startReload('tac');
      sh.simulate({}, 0.45, 1 / 60);
      sh.simulate({ moveZ: 1, sprint: true }, 0.1, 1 / 60);
      const preCommitCancel = sh.vm.getState();

      // Test sprint cancel AFTER commit (1.15 s into reload_tac -> ammoKept true).
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      sh.vm.startReload('tac');
      sh.simulate({}, 1.15, 1 / 60);
      sh.simulate({ moveZ: 1, sprint: true }, 0.1, 1 / 60);
      const postCommitCancel = sh.vm.getState();

      // Test recoil & deny jolt procedural impulses.
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.vm.triggerRecoil({ kickZ: 0.03, pitch: 0.045 });
      sh.simulate({}, 1 / 60, 1 / 60);
      const afterRecoil = sh.vm.getState();

      const programsAfter = sh.programCount;
      sh.vm.resume();
      sh.setPaused(false);

      return {
        clips,
        programsBefore,
        programsAfter,
        drawStart,
        drawEnd,
        emptyBeats,
        beforeShiftReload,
        afterShiftReload,
        emptyEnd,
        tacBeats,
        tacEnd,
        preCommitCancel,
        postCommitCancel,
        afterRecoil,
      };
    });

    // 3c. Verify U6 Escapement (LONGCASE ESC-2) mount, sweep hand overshoot, lockout fill,
    // timeline colors, red deny jolt, inspect camera toggle, and 0 shader program growth.
    const u6Checks = await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.simulate({}, 0.4, 1 / 60); // settle springs and lockout

      const programsBefore = sh.programCount;
      const initial = sh.getState().escapement;

      // Shift THEN -> NOW: teal ring, hand target steps -30 deg, lockout fill resets, kick spikes.
      sh.shift({ renderNow: true });
      const afterShiftNowImmediate = sh.getState().escapement;
      sh.simulate({}, 0.09, 1 / 60); // halfway through 0.18 s lockout
      const midLockoutNow = sh.getState().escapement;
      sh.simulate({}, 0.25, 1 / 60); // past lockout, hand settled
      const settledNow = sh.getState().escapement;

      // Shift NOW -> THEN: gold ring, hand target steps another -30 deg.
      sh.shift({ renderNow: true });
      const afterShiftThenImmediate = sh.getState().escapement;
      sh.simulate({}, 0.3, 1 / 60);
      const settledThen = sh.getState().escapement;

      // Deny inside NOW bulkhead: ring flashes vivid red (#ff3535), lateral jolt spikes, shiftIndex unchanged.
      const spot = sh.level.denialSpots[0];
      sh.teleport(spot.x, spot.y, spot.z, -0.88, 0.08);
      const preDenyIndex = sh.getState().escapement.shiftIndex;
      sh.shift({ renderNow: true });
      const duringDeny = sh.getState().escapement;
      sh.simulate({}, 0.5, 1 / 60);
      const afterDeny = sh.getState().escapement;

      // Inspect camera toggle on/off.
      const inspectOn = sh.inspectEscapement(true, { renderNow: true });
      const inspectOff = sh.inspectEscapement(false, { renderNow: true });
      const programsAfter = sh.programCount;

      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.setPaused(false);

      return {
        programsBefore,
        programsAfter,
        initial,
        afterShiftNowImmediate,
        midLockoutNow,
        settledNow,
        afterShiftThenImmediate,
        settledThen,
        preDenyIndex,
        duringDeny,
        afterDeny,
        inspectOn,
        inspectOff,
      };
    });

    // 3d. Verify U7a Sexton-45 combat core: 30-round mag empties, dry-fire + auto-reload on beat,
    // tactical reload on beat, sprint-to-fire 0.15 s delay, THEN/NOW target hits + 3 s pop-up,
    // and 0 shader program growth.
    const u7aChecks = await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.resetCombat();
      sh.simulate({}, 0.25, 1 / 60);

      const programsBefore = sh.programCount;
      const initialWeapon = sh.weapon;

      // Aim directly at THEN target `then-range-1` from (-2.0, 0, -0.6).
      const thenTarget = sh.targets.list.find((t) => t.id === 'then-range-1');
      const dxThen = thenTarget.aimPoint.x - -2.0;
      const dyThen = thenTarget.aimPoint.y - 1.64;
      const dzThen = thenTarget.aimPoint.z - -0.6;
      const yawThen = Math.atan2(-dxThen, -dzThen);
      const pitchThen = Math.atan2(dyThen, Math.hypot(dxThen, dzThen));
      sh.teleport(-2.0, 0, -0.6, yawThen, pitchThen);

      const singleShotThen = sh.fire(1, { spreadScale: 0 });
      const thenTargetAfterHit = sh.targets.list.find((t) => t.id === 'then-range-1');

      // Advance 3.2 s so target pops back up after 3.0 s.
      sh.simulate({}, 3.2, 1 / 60);
      const thenTargetAfterReset = sh.targets.list.find((t) => t.id === 'then-range-1');

      // Shift to NOW and hit NOW-only target `now-range-1` from (-2.0, 0, 0.9).
      sh.setTimeline(1);
      const nowTarget = sh.targets.list.find((t) => t.id === 'now-range-1');
      const dxNow = nowTarget.aimPoint.x - -2.0;
      const dyNow = nowTarget.aimPoint.y - 1.64;
      const dzNow = nowTarget.aimPoint.z - 0.9;
      const yawNow = Math.atan2(-dxNow, -dzNow);
      const pitchNow = Math.atan2(dyNow, Math.hypot(dxNow, dzNow));
      sh.teleport(-2.0, 0, 0.9, yawNow, pitchNow);
      const singleShotNow = sh.fire(1, { spreadScale: 0 });
      const nowTargetAfterHit = sh.targets.list.find((t) => t.id === 'now-range-1');

      // Verify sprint-to-fire 0.15 s delay (firing cancels sprint and waits 0.15 s before firing).
      sh.setTimeline(0);
      sh.resetCombat();
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      sh.simulate({ moveZ: 1, sprint: true }, 0.3, 1 / 60);
      const ammoBeforeSprintFire = sh.weapon.ammo;
      const sprintCancelEarly = sh.simulate(
        { moveZ: 1, sprint: true, fire: true, firePressed: true },
        0.05,
        1 / 60
      );
      const ammoDuringDelay = sh.weapon.ammo;
      const sprintingAfterFirePress = sh.player.sprinting;
      sh.simulate({ moveZ: 1, fire: true }, 0.16, 1 / 60);
      const ammoAfterDelay = sh.weapon.ammo;

      // Fire 30 rounds empties the mag (30 -> 0).
      sh.resetCombat();
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      const before30 = sh.weapon;
      const fire30Res = sh.fire(30);
      const after30 = sh.weapon;

      // Next press at 0 ammo triggers dry fire click and auto-starts empty reload.
      sh.simulate({ fire: true, firePressed: true }, 1 / 60, 1 / 60);
      const afterDryPress = sh.weapon;

      // Before reload_empty commit beat (1.93 s): ammo must still be 0.
      sh.simulate({}, 1.5, 1 / 60);
      const reloadBeforeBeat = sh.weapon;

      // Past reload_empty commit beat (1.93 s -> ~2.08 s): ammo commits to 30, reserve drops to 90.
      sh.simulate({}, 0.56, 1 / 60);
      const reloadAfterBeat = sh.weapon;

      // Past clip end (2.43 s): reloading finishes cleanly.
      sh.simulate({}, 0.5, 1 / 60);
      const reloadComplete = sh.weapon;

      // Tactical reload (ammo > 0): fire 5 rounds (25/90), reload commits at 1.07 s beat -> 30/85.
      sh.fire(5);
      const beforeTacReload = sh.weapon;
      sh.reload();
      sh.simulate({}, 0.7, 1 / 60);
      const tacBeforeBeat = sh.weapon;
      sh.simulate({}, 0.5, 1 / 60);
      const tacAfterBeat = sh.weapon;
      sh.simulate({}, 0.6, 1 / 60);
      const tacComplete = sh.weapon;

      const audioAfterCombat = sh.getState().audio;
      const fxAfterCombat = sh.getState().fx;
      const programsAfter = sh.programCount;

      sh.resetCombat();
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.setPaused(false);

      return {
        programsBefore,
        programsAfter,
        initialWeapon,
        singleShotThen,
        thenTargetAfterHit,
        thenTargetAfterReset,
        singleShotNow,
        nowTargetAfterHit,
        ammoBeforeSprintFire,
        ammoDuringDelay,
        sprintingAfterFirePress,
        ammoAfterDelay,
        sprintCancelEarly: sprintCancelEarly.end,
        before30,
        fire30Res,
        after30,
        afterDryPress,
        reloadBeforeBeat,
        reloadAfterBeat,
        reloadComplete,
        beforeTacReload,
        tacBeforeBeat,
        tacAfterBeat,
        tacComplete,
        audioAfterCombat,
        fxAfterCombat,
      };
    });

    // 3e. Verify U7b enemies, telegraph, timeline-isolated enemy damage, regen, death/respawn,
    // hitmarker/kill events, weapon state machine, cancelable reload, deterministic 10-shot recoil,
    // and sample-based gun audio. Also capture u7-enemy-telegraph.png and u7-combat.png.
    const u7bSetup = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      sh.setTimeline(1); // NOW (4 salvage crew enemies)
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.resetCombat();

      const programsBefore = sh.programCount;
      const initialEnemies = sh.enemies;
      const nowCount = initialEnemies.filter((e) => e.timeline === 1).length;
      const thenCount = initialEnemies.filter((e) => e.timeline === 0).length;

      const target = initialEnemies.find((e) => e.id === 'now-salvage-1');
      const initialState = target?.state;

      // Position player at (7.8, 0, 2.8) with unobstructed sightline to now-salvage-1 at (11.4, 0, -2.4).
      const vantageX = 7.8;
      const vantageZ = 2.8;
      const aimAt = (pt) => {
        const dx = pt.x - vantageX;
        const dy = pt.y - 1.64;
        const dz = pt.z - vantageZ;
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, Math.hypot(dx, dz));
        sh.teleport(vantageX, 0, vantageZ, yaw, pitch);
      };
      aimAt(target.aimPoint);

      const telegraphEvents = [];
      const unsubTele = sh.on('enemyTelegraph', (ev) => telegraphEvents.push(ev));

      // Step 0.15 s -> enemy must perceive player and move IDLE -> ALERT.
      sh.simulate({}, 0.15, 1 / 60, { renderNow: false });
      const alertSnap = sh.enemies.find((e) => e.id === 'now-salvage-1');

      // Step 0.45 s more -> ALERT (0.35 s) completes and enemy is mid-telegraph (~0.25 s into the 0.55 s windup).
      sh.simulate({}, 0.45, 1 / 60, { renderNow: false });
      const telegraphSnap = sh.enemies.find((e) => e.id === 'now-salvage-1');

      // Re-aim directly at enemy's current position and render once for crisp telegraph framing.
      if (telegraphSnap) {
        aimAt(telegraphSnap.aimPoint);
      }

      unsubTele();

      return {
        programsBefore,
        enemyCount: initialEnemies.length,
        sandbox: {
          missionActive: sh.mission.state.active,
          hintVisible: sh.hud.hintVisible,
          corridorPlates: sh.targets.list.filter((t) => t.id.startsWith('sealing-s1-target')).map((t) => t.active),
        },
        nowCount,
        thenCount,
        initialState,
        alertState: alertSnap?.state,
        telegraphSnap,
        telegraphEventsCount: telegraphEvents.length,
      };
    });
    await page.screenshot({ path: SHOT_U7_TELEGRAPH, type: 'png' });

    // Capture u7-combat.png: firing directly at now-salvage-1 with muzzle flash & tracer live.
    const u7bCombatShot = await page.evaluate(() => {
      const sh = window.__sh;
      const curEnemy = sh.enemies.find((e) => e.id === 'now-salvage-1');
      if (curEnemy) {
        const dx = curEnemy.aimPoint.x - sh.player.x;
        const dy = curEnemy.aimPoint.y - (sh.player.y + 1.64);
        const dz = curEnemy.aimPoint.z - sh.player.z;
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, Math.hypot(dx, dz));
        sh.teleport(sh.player.x, sh.player.y, sh.player.z, yaw, pitch);
      }
      const res = sh.fire(1, { spreadScale: 0, renderNow: true });
      return {
        shot: res,
        fx: sh.getState().fx,
      };
    });
    await page.screenshot({ path: SHOT_U7_COMBAT, type: 'png' });

    // Run full U7b behavioral assertions.
    const u7bChecks = await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setPaused(true);
      sh.setTimeline(1);
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.resetCombat();

      // 1. Enemy shots reduce player health in active timeline; shifting away stops damage; regen recovers HP.
      const damagedEvents = [];
      const unsubDmg = sh.on('playerDamaged', (ev) => damagedEvents.push(ev));
      const e1 = sh.enemies.find((e) => e.id === 'now-salvage-1');
      const dx1 = e1.aimPoint.x - 7.8;
      const dy1 = e1.aimPoint.y - 1.64;
      const dz1 = e1.aimPoint.z - 2.8;
      sh.teleport(7.8, 0, 2.8, Math.atan2(-dx1, -dz1), Math.atan2(dy1, Math.hypot(dx1, dz1)));

      const healthStart = sh.player.health;
      for (let i = 0; i < 40; i++) {
        sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
        if (sh.player.health < healthStart) break;
      }
      const healthAfterEnemyFire = sh.player.health;
      const enemyShotsInNow = sh.enemies.find((e) => e.id === 'now-salvage-1')?.shotsFired || 0;

      // Shift away to THEN -> NOW enemies must stop damaging player!
      // The THEN crew hunt on their own account, so the NOW crew's shots are what must stop.
      const shotsBy = (era) => sh.enemies.filter((e) => e.timeline === era).reduce((n, e) => n + e.shotsFired, 0);
      const nowShotsAtShift = shotsBy(1);
      const thenShotsAtShift = shotsBy(0);
      sh.shift({ renderNow: false });
      const timelineAfterShiftAway = sh.timeline;
      sh.simulate({}, 2.4, 1 / 60, { renderNow: false });
      const healthAfterShiftAway = sh.player.health;
      const nowShotsAway = shotsBy(1) - nowShotsAtShift;
      const thenShotsAway = shotsBy(0) - thenShotsAtShift;

      // With nobody left to shoot, wait past the 4.0 s regen delay, whenever the last hit was.
      sh.killAllEnemies({ renderNow: false });
      const healthBeforeRegen = sh.player.health;
      sh.simulate({}, 4.2, 1 / 60, { renderNow: false });
      const healthAfterRegen = sh.player.health;
      sh.simulate({}, 3.0, 1 / 60, { renderNow: false });
      const healthAfterFullRegen = sh.player.health;
      unsubDmg();

      // 2. __sh.damagePlayer(200) -> death, input lock during 1.2 s drop, respawn at 100 HP & full ammo, enemies reset.
      sh.setTimeline(1);
      sh.resetCombat();
      sh.fire(6, { renderNow: false }); // drop mag to 24/120
      const ammoBeforeDeath = sh.weapon.ammo;
      const diedEvents = [];
      const respawnEvents = [];
      let enemiesResetAtRespawn = false;
      const unsubDied = sh.on('playerDied', (ev) => diedEvents.push(ev));
      const unsubRespawn = sh.on('playerRespawned', (ev) => {
        respawnEvents.push(ev);
        const snap = sh.enemies;
        enemiesResetAtRespawn =
          snap.length === 6 && snap.every((e) => e.state === 'IDLE' && e.health === 100);
      });

      sh.damagePlayer(200, { renderNow: false });
      const stateRightAfterDeath = sh.player;
      // Mid-death input lock test (0.5 s into 1.2 s drop).
      sh.simulate({ moveZ: 1, shiftPressed: true, fire: true }, 0.5, 1 / 60, { renderNow: false });
      const midDeathPlayer = sh.player;
      const midDeathTimeline = sh.timeline;
      const midDeathAmmo = sh.weapon.ammo;
      // Finish 1.2 s death timer -> auto-respawn.
      sh.simulate({}, 0.9, 1 / 60, { renderNow: false });
      const postRespawnPlayer = sh.player;
      const postRespawnWeapon = sh.weapon;
      const postRespawnEnemies = sh.enemies;
      unsubDied();
      unsubRespawn();

      // 3. Killing an enemy via aimed __sh.fire emits hitmarker & kill and reaches DEAD.
      sh.setTimeline(1);
      sh.resetCombat();
      const hitmarkers = [];
      const kills = [];
      const unsubHm = sh.on('hitmarker', (ev) =>
        hitmarkers.push({
          isHead: ev.isHead,
          killed: ev.killed,
          damage: ev.damage,
          targetId: ev.targetId,
          kind: ev.kind,
        })
      );
      const unsubKill = sh.on('kill', (ev) =>
        kills.push({
          targetId: ev.targetId,
          isHead: ev.isHead,
          timeline: ev.timeline,
          position: ev.position,
        })
      );

      const enemyMaxHealths = sh.enemies.map((e) => e.health);
      for (let shot = 0; shot < 6; shot++) {
        const target = sh.enemies.find((e) => e.id === 'now-salvage-1');
        if (!target || target.state === 'DEAD') break;
        const pt = target.headAimPoint;
        const dx = pt.x - 7.8;
        const dy = pt.y - 1.64;
        const dz = pt.z - 2.8;
        sh.teleport(7.8, 0, 2.8, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
        sh.fire(1, { spreadScale: 0, renderNow: false });
      }
      const killedEnemy = sh.enemies.find((e) => e.id === 'now-salvage-1');
      unsubHm();
      unsubKill();

      // Test __sh.killAllEnemies().
      const killAllRes = sh.killAllEnemies({ renderNow: false });
      const allDeadAfterKillAll = sh.enemies.every((e) => e.state === 'DEAD');

      // 4. Weapon state machine + cancelable tactical reload before mag-in beat keeps old count.
      sh.setTimeline(0);
      sh.resetCombat();
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      const idleWeaponState = sh.weapon.state;

      // Tactical reload cancelled by SPRINT before 1.07 s mag-in beat keeps old count (24).
      sh.fire(6, { renderNow: false });
      sh.reload({ renderNow: false });
      const reloadingWeaponState = sh.weapon.state;
      sh.simulate({}, 0.45, 1 / 60, { renderNow: false });
      sh.simulate({ moveZ: 1, sprint: true }, 0.1, 1 / 60, { renderNow: false });
      const afterSprintCancelWeapon = sh.weapon;

      // Tactical reload cancelled by FIRE before 1.07 s mag-in beat keeps old count (24 -> fires 1 -> 23).
      sh.resetCombat();
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      sh.fire(6, { renderNow: false }); // 24 ammo
      sh.reload({ renderNow: false });
      sh.simulate({}, 0.45, 1 / 60, { renderNow: false });
      sh.simulate({ fire: true, firePressed: true }, 1 / 60, 1 / 60, { renderNow: false });
      const afterFireCancelWeapon = sh.weapon;

      // 5. First 10 shot recoil pattern is deterministic (two bursts match identically, right then left drift, ADS scaled down).
      const runBurst10 = (ads = false) => {
        sh.resetCombat();
        sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
        if (ads) {
          sh.simulate({ ads: true }, 0.4, 1 / 60, { renderNow: false });
        }
        const seq = [];
        for (let i = 0; i < 10; i++) {
          const r = sh.fire(1, { spreadScale: 0, renderNow: false });
          seq.push(r.lastShot.recoil);
        }
        return seq;
      };
      const recoilRunA = runBurst10(false);
      const recoilRunB = runBurst10(false);
      const recoilAds = runBurst10(true);

      const audioState = sh.getState().audio;
      const programsAfter = sh.programCount;

      sh.resetCombat();
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.setPaused(false);

      return {
        healthStart,
        healthAfterEnemyFire,
        enemyShotsInNow,
        damagedEventCount: damagedEvents.length,
        firstDamageEvent: damagedEvents[0] || null,
        timelineAfterShiftAway,
        healthBeforeRegen,
        nowShotsAway,
        thenShotsAway,
        healthAfterShiftAway,
        healthAfterRegen,
        healthAfterFullRegen,
        ammoBeforeDeath,
        diedCount: diedEvents.length,
        respawnCount: respawnEvents.length,
        stateRightAfterDeath,
        midDeathPlayer,
        midDeathTimeline,
        midDeathAmmo,
        postRespawnPlayer,
        postRespawnWeapon,
        allEnemiesResetOnRespawn:
          enemiesResetAtRespawn &&
          postRespawnEnemies.length === 6 &&
          postRespawnEnemies.every((e) => e.state === 'IDLE' && e.health === 100),
        hitmarkers,
        enemyMaxHealths,
        kills,
        killedEnemy,
        killAllCount: killAllRes.killedCount,
        allDeadAfterKillAll,
        idleWeaponState,
        reloadingWeaponState,
        afterSprintCancelWeapon,
        afterFireCancelWeapon,
        recoilRunA,
        recoilRunB,
        recoilAds,
        audioState,
        programsAfter,
      };
    });

    // 3e2. Animated soldier models: every enemy is a skinned instance driven by its own mixer, and the
    // AI state maps to authored clips (telegraph aim, per-shot restarted shoot clip, hit flinch that
    // hands back, Death played once and clamped), with shots leaving from the weapon in the right hand.
    const soldierChecks = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      sh.setTimeline(1);
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.resetCombat();
      const programsBefore = sh.programCount;

      const all = sh.enemies;
      const models = all.map((e) => ({
        id: e.id,
        model: e.model,
        bones: e.bones,
        clip: e.anim?.clip,
        faction: e.faction,
      }));

      const find = () => sh.enemies.find((e) => e.id === 'now-salvage-1');
      const aimFromVantage = (pt) => {
        const dx = pt.x - 7.8;
        const dy = pt.y - 1.64;
        const dz = pt.z - 2.8;
        sh.teleport(7.8, 0, 2.8, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
      };

      // 1. Hit flinch: one body shot on an unaware enemy plays a HitRecieve one-shot, then hands back.
      aimFromVantage(find().aimPoint);
      const flinchShot = sh.fire(1, { spreadScale: 0, renderNow: false });
      sh.simulate({}, 1 / 60, 1 / 60, { renderNow: false });
      const flinchClip = find().anim.clip;
      sh.simulate({}, 0.6, 1 / 60, { renderNow: false });
      const afterFlinchClip = find().anim.clip;

      // 2. Attack: telegraph pose, then a shoot clip restarted on every shot of the burst.
      sh.resetCombat();
      aimFromVantage(find().aimPoint);
      let telegraphClip = null;
      const shots = [];
      for (let i = 0; i < 300 && shots.length < 3; i++) {
        sh.simulate({}, 1 / 60, 1 / 60, { renderNow: false });
        const e = find();
        if (!telegraphClip && e.state === 'ATTACK' && e.attackPhase === 'telegraph') {
          telegraphClip = e.anim.clip;
        }
        if (e.shotsFired > shots.length) {
          const dx = e.lastShotOrigin.x - e.position.x;
          const dz = e.lastShotOrigin.z - e.position.z;
          shots.push({
            clip: e.anim.clip,
            time: e.anim.time,
            originHeight: Number((e.lastShotOrigin.y - e.position.y).toFixed(3)),
            originForward: Number((dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)).toFixed(3)),
            originRight: Number((-dx * Math.cos(e.yaw) + dz * Math.sin(e.yaw)).toFixed(3)),
          });
        }
      }

      // 3. Death: Death clip plays once and clamps on its last frame; corpse holds then fades out.
      sh.killAllEnemies({ renderNow: false });
      sh.simulate({}, 0.1, 1 / 60, { renderNow: true });
      const dying = find().anim;
      sh.simulate({}, 1.4, 1 / 60, { renderNow: false });
      const dead = find().anim;
      const deadVisibleAtHold = find().visible;
      sh.simulate({}, 8.5, 1 / 30, { renderNow: true });
      const fadedVisible = find().visible;
      const programsAfter = sh.programCount;

      sh.resetCombat();
      sh.setTimeline(0);
      const s = sh.level.spawn;
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.setPaused(false);

      return {
        programsBefore,
        programsAfter,
        models,
        flinchHit: flinchShot?.lastShot?.isEnemyHit === true,
        flinchClip,
        afterFlinchClip,
        telegraphClip,
        shots,
        dying,
        dead,
        deadVisibleAtHold,
        fadedVisible,
      };
    });

    // 3e3. Player armor, the sandbox armor pickup and the HUD armor bar.
    const armorChecks = await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      const row = document.getElementById('hud-armor');
      const text = () => document.getElementById('hud-armor-value').textContent.trim();
      const fill = () => Number(/scaleX\(([\d.]+)\)/.exec(document.getElementById('hud-armor-fill').style.transform)?.[1]);
      const plate = () => sh.pickups.find((p) => p.id === 'merrow-armor-barrier');
      const quiet = { renderNow: false };
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.resetCombat();
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      const programsBefore = sh.programCount;

      const start = { armor: sh.player.armor, maxArmor: sh.player.maxArmor, text: text() };
      const hits = [40, 40, 10].map((amount) => {
        const r = sh.damagePlayer(amount, quiet);
        return {
          absorbed: r.absorbed,
          armor: r.armor,
          health: r.health,
          hudArmor: sh.hud.armor,
          text: text(),
          fill: fill(),
          flash: row.classList.contains('is-absorb'),
          empty: row.classList.contains('is-empty'),
          visible: row.getBoundingClientRect().width > 20,
        };
      });
      sh.simulate({}, 8, 1 / 60, quiet);
      const afterRegen = { armor: sh.player.armor, health: sh.player.health };

      const standOnPlate = (armor, timeline) => {
        sh.setTimeline(timeline);
        sh.resetCombat();
        sh.setArmor(armor);
        const p = plate();
        sh.teleport(p.x + 0.5, p.y, p.z, 0, 0);
        sh.simulate({}, 0.05, 1 / 60, { renderNow: true });
        return { armor: sh.player.armor, taken: plate().taken, visible: plate().visible };
      };
      const wrongTimeline = standOnPlate(40, 0);
      sh.setTimeline(1);
      sh.resetCombat();
      sh.teleport(-7.8, 0, -0.25, -1.2, 0);
      sh.simulate({}, 0.05, 1 / 60, { renderNow: true });
      const radarPickups = sh.hud.radarPickups;
      const soundsBefore = sh.getState().audio.armorPickupSoundCount;
      const pickup = {
        ...standOnPlate(40, 1),
        text: text(),
        pickupFlash: row.classList.contains('is-pickup'),
        popup: document.querySelector('#hud-popups .is-armor')?.textContent || '',
        sound: sh.getState().audio.armorPickupSoundCount - soundsBefore,
      };
      const capped = standOnPlate(90, 1);
      const full = standOnPlate(100, 1);
      const programsAfter = sh.programCount;

      sh.resetCombat();
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.setPaused(false);
      return { start, hits, afterRegen, wrongTimeline, radarPickups, pickup, capped, full, programsBefore, programsAfter };
    });

    // 3f. Verify U8 HUD elements exist and update dynamically: ammo, timeline shift + denial vignette,
    // health damage/regen, hitmarker & killmarker, AREA CLEAR banner, death/respawn screen, settings,
    // and capture u8-hud.png (1280x720, mid-fight with an enemy in view and hitmarker visible).
    const u8Checks = await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.resetCombat();
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });

      const requiredIds = [
        'hud',
        'hud-shift',
        'hud-timeline-tag',
        'hud-timeline-sub',
        'hud-shift-lockout-fill',
        'hud-combat-strip',
        'hud-kills',
        'hud-score',
        'hud-area-clear',
        'hud-crosshair',
        'hud-crosshair-pip',
        'hud-hitmarker',
        'hud-health',
        'hud-health-value',
        'hud-health-fill',
        'hud-armor',
        'hud-armor-fill',
        'hud-armor-value',
        'hud-ammo',
        'hud-ammo-mag',
        'hud-ammo-reserve',
        'hud-reload-prompt',
        'hud-death-screen',
        'settings-toggle',
        'settings-panel',
      ];
      const missingIds = requiredIds.filter((id) => !document.getElementById(id));

      // 1. Timeline label & crosshair pip change on shift (THEN -> NOW).
      const thenTag = document.getElementById('hud-timeline-tag')?.textContent?.trim();
      const thenSub = document.getElementById('hud-timeline-sub')?.textContent?.trim();
      const thenXhairClass = document.getElementById('hud-crosshair')?.classList.contains('is-then');

      sh.shift({ renderNow: false });
      const nowTag = document.getElementById('hud-timeline-tag')?.textContent?.trim();
      const nowSub = document.getElementById('hud-timeline-sub')?.textContent?.trim();
      const nowXhairClass = document.getElementById('hud-crosshair')?.classList.contains('is-now');

      // 2. Denied shift triggers shift meter denied class and subtle red vignette (<= 0.16 alpha).
      const spot = sh.level.denialSpots[0];
      sh.setTimeline(0);
      sh.teleport(spot.x, spot.y, spot.z, -0.88, 0.08);
      sh.shift({ renderNow: false });
      const denyHudFlag = document.getElementById('hud-shift')?.classList.contains('is-denied');
      const denyVigOpacity = parseFloat(
        document.getElementById('hud-vignette-deny')?.style.opacity || '0'
      );
      sh.simulate({}, 0.45, 1 / 60, { renderNow: false });

      // 3. Ammo drops when firing and shows device-correct RELOAD prompt when empty.
      sh.setTimeline(1);
      sh.resetCombat();
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      const ammoBefore = document.getElementById('hud-ammo-mag')?.textContent?.trim();
      sh.fire(3, { renderNow: false });
      const ammoAfter3 = document.getElementById('hud-ammo-mag')?.textContent?.trim();
      sh.fire(27, { renderNow: false });
      const ammoEmpty = document.getElementById('hud-ammo-mag')?.textContent?.trim();
      const reloadPromptEl = document.getElementById('hud-reload-prompt');
      const reloadPromptVisible = reloadPromptEl ? !reloadPromptEl.hidden : false;
      const reloadPromptText = reloadPromptEl?.textContent?.trim() || '';

      // 4. Health changes on damage, directional damage arc shows, and death screen shows on death then hides on respawn.
      sh.resetCombat();
      const healthBefore = document.getElementById('hud-health-value')?.textContent?.trim();
      sh.damagePlayer(30, { sourcePos: { x: s.x + 6, y: 1.5, z: s.z }, renderNow: false });
      // 50 armor takes 75 percent of the 30, so 7.5 reaches health (92.5, shown as 93).
      const healthAfter30 = document.getElementById('hud-health-value')?.textContent?.trim();
      const visibleDamageArcs = Array.from(document.querySelectorAll('.hud-damage-arc')).filter(
        (el) => !el.hidden
      ).length;

      sh.damagePlayer(200, { renderNow: false });
      const deathScreenVisible = !document.getElementById('hud-death-screen')?.hidden;
      sh.simulate({}, 1.35, 1 / 60, { renderNow: false });
      const deathScreenAfterRespawn = !document.getElementById('hud-death-screen')?.hidden;
      const healthAfterRespawn = document.getElementById('hud-health-value')?.textContent?.trim();

      // 5. Hitmarker on enemy hit, red X on kill, and AREA CLEAR when all enemies in both timelines die.
      sh.setTimeline(1);
      sh.resetCombat();
      const e1 = sh.enemies.find((e) => e.id === 'now-salvage-1');
      const aimEnemy = (pt) => {
        const dx = pt.x - 7.8;
        const dy = pt.y - 1.64;
        const dz = pt.z - 2.8;
        sh.teleport(7.8, 0, 2.8, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
      };
      aimEnemy(e1.aimPoint);
      sh.fire(1, { spreadScale: 0, renderNow: false });
      const hmEl = document.getElementById('hud-hitmarker');
      const hitmarkerVisibleOnHit = Boolean(
        hmEl && !hmEl.hidden && window.getComputedStyle(hmEl).display !== 'none'
      );
      const hitmarkerKillOnFirstShot = hmEl ? hmEl.classList.contains('is-kill') : false;

      // Kill remaining HP with headshots to verify red X killmarker.
      for (let i = 0; i < 4; i++) {
        const cur = sh.enemies.find((e) => e.id === 'now-salvage-1');
        if (!cur || cur.state === 'DEAD') break;
        aimEnemy(cur.headAimPoint);
        sh.fire(1, { spreadScale: 0, renderNow: false });
      }
      const killmarkerVisible = Boolean(
        hmEl &&
          !hmEl.hidden &&
          window.getComputedStyle(hmEl).display !== 'none' &&
          hmEl.classList.contains('is-kill')
      );
      const killsAfterOne = document.getElementById('hud-kills')?.textContent?.trim();
      const scoreAfterOne = document.getElementById('hud-score')?.textContent?.trim();

      // Kill all remaining enemies across both timelines -> AREA CLEAR banner appears.
      sh.killAllEnemies({ renderNow: false });
      const areaClearVisible = !document.getElementById('hud-area-clear')?.hidden;

      // 6. Settings panel controls update quality (Auto/High/Low), photosensitivity sliders, and sensitivity.
      const toggleBtn = document.getElementById('settings-toggle');
      const panelEl = document.getElementById('settings-panel');
      toggleBtn?.click();
      const settingsOpened = panelEl ? !panelEl.hidden : false;
      const lowBtn = panelEl?.querySelector('[data-quality-mode="Low"]');
      lowBtn?.click();
      const qualityAfterLowClick = sh.getState().settings.quality;
      const autoBtn = panelEl?.querySelector('[data-quality-mode="Auto"]');
      autoBtn?.click();
      const qualityModeAfterAutoClick = sh.getState().settings.qualityMode;
      const qualityAfterAutoClick = sh.getState().settings.quality;

      const flashSlider = document.getElementById('settings-flash-slider');
      if (flashSlider) {
        flashSlider.value = '50';
        flashSlider.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const flashAfterSlider = sh.getState().settings.flashIntensity;
      if (flashSlider) {
        flashSlider.value = '100';
        flashSlider.dispatchEvent(new Event('input', { bubbles: true }));
      }

      const closeBtn = document.getElementById('settings-close');
      closeBtn?.click();
      const settingsClosed = panelEl ? panelEl.hidden : false;

      // 7. Stage crisp mid-fight HUD screenshot: NOW timeline, enemy clearly in view,
      // partial health + ammo used + active white hitmarker + muzzle flash.
      sh.setTimeline(1);
      sh.resetCombat();
      const stageEnemy = sh.enemies.find((e) => e.id === 'now-salvage-1');
      if (stageEnemy) {
        aimEnemy(stageEnemy.aimPoint);
      }
      // Take a light graze from enemy direction so health bar + damage indicator show mid-fight state.
      sh.damagePlayer(22, { sourcePos: stageEnemy.position, renderNow: false });
      sh.simulate({}, 0.2, 1 / 60, { renderNow: false });
      // Re-aim straight at now-salvage-1 from (7.8, 0, 2.8) and fire a crisp hit with hitmarker live.
      const liveEnemy = sh.enemies.find((e) => e.id === 'now-salvage-1');
      if (liveEnemy) {
        aimEnemy(liveEnemy.aimPoint);
      }
      sh.fire(1, { spreadScale: 0, renderNow: true });
      const shotHudState = sh.hud;

      return {
        missingIds,
        thenTag,
        thenSub,
        thenXhairClass,
        nowTag,
        nowSub,
        nowXhairClass,
        denyHudFlag,
        denyVigOpacity,
        ammoBefore,
        ammoAfter3,
        ammoEmpty,
        reloadPromptVisible,
        reloadPromptText,
        healthBefore,
        healthAfter30,
        visibleDamageArcs,
        deathScreenVisible,
        deathScreenAfterRespawn,
        healthAfterRespawn,
        hitmarkerVisibleOnHit,
        hitmarkerKillOnFirstShot,
        killmarkerVisible,
        killsAfterOne,
        scoreAfterOne,
        areaClearVisible,
        settingsOpened,
        qualityAfterLowClick,
        qualityModeAfterAutoClick,
        qualityAfterAutoClick,
        flashAfterSlider,
        settingsClosed,
        shotHudState,
      };
    });
    await page.screenshot({ path: SHOT_U8_HUD, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.resetCombat();
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.setPaused(false);
    });

    // 3g. Capture U13 mid-surge screenshot (radial shockwave ring + 12 edge clock ticks visible,
    // readable, not blinding, no full-screen teal wash) and run U13 shift surge assertions.
    const u13ShotMeta = await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: false });
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
      sh.shift({ renderNow: false });
      // Advance ~0.11 s into the 0.35 s shockwave & 0.5 s surge so ring is mid-screen and ticks are crisp.
      sh.simulate({}, 0.11, 1 / 60, { renderNow: true });
      return {
        shiftFx: sh.getState().shiftFx,
        timeScale: sh.timeScale,
        player: sh.player,
      };
    });
    await page.screenshot({ path: SHOT_U13_SURGE, type: 'png' });

    // Trigger a trusted pointer gesture so navigator.vibrate gesture guard passes realistically.
    await page.mouse.click(640, 360);

    const u13Checks = await page.evaluate(() => {
      const sh = window.__sh;
      const s = sh.level.spawn;
      sh.setPaused(true);
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.simulate({}, 0.55, 1 / 60, { renderNow: false });

      const programsBefore = sh.programCount;
      const audioBefore = sh.getState().audio;

      // Stub navigator.vibrate and a connected gamepad vibrationActuator.playEffect.
      const origVibrate = navigator.vibrate;
      const origGetGamepads = navigator.getGamepads;
      const vibrateCalls = [];
      const rumbleCalls = [];
      navigator.vibrate = (pattern) => {
        vibrateCalls.push(Array.isArray(pattern) ? [...pattern] : pattern);
        return true;
      };
      const fakePad = {
        id: 'U13 Verify Controller',
        index: 0,
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: [],
        vibrationActuator: {
          playEffect(type, params) {
            rumbleCalls.push({ type, params: { ...params } });
            return Promise.resolve('complete');
          },
        },
      };
      navigator.getGamepads = () => [fakePad];

      // 1. Shift and trace timeScale, FOV punch, shockwave uniform, and audio world bus over 0.55 s.
      const shiftRes = sh.shift({ renderNow: false });
      const tsImmediate = sh.timeScale;
      const shockStart = sh.getState().shiftFx.shockwaveProgress;
      const audioAtHitstop = sh.getState().audio;

      const tsFrames = [];
      const fovSamples = [sh.player.shiftFovView];
      const shockSamples = [shockStart];
      let tsAt015 = null;
      let audioAtSlow = null;
      let tsAt040 = null;
      let fovAt040 = null;
      let shockMax = shockStart;

      // Step 33 frames (~0.55 s) at 1/60 s each.
      for (let i = 1; i <= 33; i++) {
        sh.simulate({}, 1 / 60, 1 / 60, { renderNow: false });
        const ts = sh.timeScale;
        const fov = sh.player.shiftFovView;
        const sw = sh.getState().shiftFx.shockwaveProgress;
        tsFrames.push(ts);
        fovSamples.push(fov);
        shockSamples.push(sw);
        if (sw > shockMax) shockMax = sw;
        if (i === 9) {
          tsAt015 = ts;
          audioAtSlow = sh.getState().audio;
        }
        if (i === 24) {
          tsAt040 = ts;
          fovAt040 = fov;
        }
      }

      const audioAfterSurge = sh.getState().audio;
      const maxShiftFov = Math.max(...fovSamples);
      const minShiftFov = Math.min(...fovSamples);

      const shiftVibrateCalls = [...vibrateCalls];
      const shiftRumbleCalls = [...rumbleCalls];
      vibrateCalls.length = 0;
      rumbleCalls.length = 0;

      // 2. Denial haptics check inside NOW bulkhead.
      const spot = sh.level.denialSpots[0];
      sh.setTimeline(0);
      sh.teleport(spot.x, spot.y, spot.z, -0.88, 0.08);
      const denyRes = sh.shift({ renderNow: false });
      const denyVibrateCalls = [...vibrateCalls];
      const denyRumbleCalls = [...rumbleCalls];

      // 3. Settings UI check: Screen shake slider & Haptics toggle (turning Haptics off suppresses calls).
      const toggleBtn = document.getElementById('settings-toggle');
      const panelEl = document.getElementById('settings-panel');
      toggleBtn?.click();
      const shakeSlider = document.getElementById('settings-shake-slider');
      if (shakeSlider) {
        shakeSlider.value = '40';
        shakeSlider.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const shakeAfterSlider = sh.getState().settings.screenShake;
      const hapticsOffBtn = panelEl?.querySelector('[data-haptics="off"]');
      hapticsOffBtn?.click();
      const hapticsAfterOff = sh.getState().settings.haptics;

      vibrateCalls.length = 0;
      rumbleCalls.length = 0;
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.shift({ renderNow: false });
      const vibrateCountWhenOff = vibrateCalls.length;
      const rumbleCountWhenOff = rumbleCalls.length;

      // Restore defaults in settings UI.
      if (shakeSlider) {
        shakeSlider.value = '100';
        shakeSlider.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const hapticsOnBtn = panelEl?.querySelector('[data-haptics="on"]');
      hapticsOnBtn?.click();
      document.getElementById('settings-close')?.click();

      // Restore navigator APIs.
      navigator.vibrate = origVibrate;
      navigator.getGamepads = origGetGamepads;

      // 4. Verify 20 rapid shifts keep shader program count completely flat.
      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      const programsBefore20 = sh.programCount;
      for (let i = 0; i < 20; i++) {
        sh.shift({ renderNow: true });
      }
      const programsAfter20 = sh.programCount;

      sh.setTimeline(0);
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
      sh.simulate({}, 0.55, 1 / 60, { renderNow: false });
      sh.setPaused(false);

      return {
        programsBefore,
        programsBefore20,
        programsAfter20,
        shiftOk: shiftRes.ok,
        denyBlocked: denyRes.denied,
        tsImmediate,
        tsFrame1: tsFrames[0],
        tsFrame2: tsFrames[1],
        tsFrame3: tsFrames[2],
        tsAt015,
        tsAt040,
        maxShiftFov,
        minShiftFov,
        fovAt040,
        shockStart,
        shockMid: shockSamples[6],
        shockMax,
        audioBefore,
        audioAtHitstop,
        audioAtSlow,
        audioAfterSurge,
        shiftVibrateCalls,
        shiftRumbleCalls,
        denyVibrateCalls,
        denyRumbleCalls,
        shakeAfterSlider,
        hapticsAfterOff,
        vibrateCountWhenOff,
        rumbleCountWhenOff,
      };
    });

    // 4. Verify timeline swap invariance, denial zones, and movement/collision in Merrow.
    const checks = await page.evaluate(() => {
      const sh = window.__sh;

      // Test shift-denial spots: clear in THEN, denied inside NOW concrete bulkheads.
      const denialResults = sh.level.denialSpots.map((spot) => ({
        id: spot.id,
        thenClear: sh.testClearance(0, spot.x, spot.y, spot.z),
        nowClear: sh.testClearance(1, spot.x, spot.y, spot.z),
      }));

      // Confirm 0 shader program growth across multiple timeline swaps.
      const programsBefore = sh.getRenderInfo().programs;
      sh.setTimeline(0);
      sh.setTimeline(1);
      sh.setTimeline(0);
      const programsAfter = sh.getRenderInfo().programs;

      // U9 Source-style movement & collision verification on real Merrow geometry.
      sh.setTimeline(0);

      // 1. Walk speed (5.2 to 5.6 m/s), crisp start/stop, and __sh.player.debug shape.
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      const walkRamp = sh.simulate({ moveZ: 1 }, 0.14, 1 / 60, { renderNow: false });
      const walk = sh.simulate({ moveZ: 1 }, 0.66, 1 / 60, { renderNow: false });
      const walkDebug = sh.player.debug;
      const walkStop = sh.simulate({}, 0.32, 1 / 60, { renderNow: false });

      // 2. Sprint speed (8.5 to 9.1 m/s).
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      const sprint = sh.simulate({ moveZ: 1, sprint: true }, 0.75, 1 / 60, { renderNow: false });

      // 3. Crouch slide: one-time ~1.35x boost (capped), ramping friction decay, ends below crouch speed.
      const slideStart = sh.simulate(
        { moveZ: 1, sprint: true, crouch: true, crouchPressed: true },
        0.05,
        1 / 60,
        { renderNow: false }
      );
      const slideDebug = sh.player.debug;
      const slideTail = sh.simulate({ moveZ: 1, crouch: true }, 0.62, 1 / 60, { renderNow: false });
      const slideFinish = sh.simulate({ moveZ: 1, crouch: true }, 0.35, 1 / 60, { renderNow: false });

      // 3b. Deferred air-crouch slide: press crouch in mid-air while moving at sprint speed -> slides on land.
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      sh.simulate({ moveZ: 1, sprint: true }, 0.35, 1 / 60, { renderNow: false });
      sh.simulate({ moveZ: 1, sprint: true, jump: true, jumpPressed: true }, 0.2, 1 / 60, {
        renderNow: false,
      });
      sh.simulate({ moveZ: 1, crouch: true, crouchPressed: true }, 0.05, 1 / 60, {
        renderNow: false,
      });
      const deferredSlideSim = sh.simulate({ moveZ: 1, crouch: true }, 0.6, 1 / 60, {
        renderNow: false,
      });

      // 3c. Smooth crouch eye-height transition (~0.35 s settle).
      sh.teleport(-10.0, 0, 0.8, -Math.PI / 2, 0);
      const crouchMid = sh.simulate({ crouch: true }, 0.1, 1 / 60, { renderNow: false });
      const crouchSettled = sh.simulate({ crouch: true }, 0.3, 1 / 60, { renderNow: false });

      // 4. Jump height (1.0 to 1.25 m) and landing impact feeding camera landing dip.
      sh.teleport(-10.0, 0, 0.8, -Math.PI / 2, 0);
      const jump = sh.simulate({ jump: true }, 0.9, 1 / 60, { renderNow: false });
      sh.teleport(-10.0, 0, 0.8, -Math.PI / 2, 0);
      const jumpLandSnap = sh.simulate({ jump: true }, 0.78, 1 / 60, { renderNow: false });

      // 5. Buffered jump pressed 0.08 s before landing fires cleanly without landing-frame friction.
      // Exact jump flight time = 2 * 6.0 / 16.0 = 0.75 s (45 ticks @ 60 Hz); press at t = 0.67 s (0.08 s early).
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      sh.simulate({ moveZ: 1, sprint: true }, 0.3, 1 / 60, { renderNow: false });
      const speedBeforeBufferJump = sh.player.horizSpeed;
      let bufferedAtPress = 0;
      let speedAcrossLandingMin = Infinity;
      let secondJumpMaxY = 0;
      sh.simulate(
        (elapsed, stepIdx) => {
          if (stepIdx === 0) {
            return { moveZ: 1, sprint: true, jump: true, jumpPressed: true };
          }
          if (stepIdx === 40) {
            return { moveZ: 1, sprint: true, jump: true, jumpPressed: true };
          }
          return { moveZ: 1, sprint: true };
        },
        0.7,
        1 / 60,
        { renderNow: false }
      );
      bufferedAtPress = sh.player.debug.buffered;
      for (let step = 0; step < 36; step++) {
        sh.simulate({ moveZ: 1, sprint: true }, 1 / 60, 1 / 60, { renderNow: false });
        const st = sh.player;
        if (step < 8 && st.horizSpeed < speedAcrossLandingMin) {
          speedAcrossLandingMin = st.horizSpeed;
        }
        if (step >= 3 && st.y > secondJumpMaxY) {
          secondJumpMaxY = st.y;
        }
      }

      // 6. Coyote jump works 0.06 s after walking off the upper walkway west ledge (y = 3.50 m, z = -7.35).
      sh.teleport(-11.4, 3.5, -7.35, Math.PI / 2, 0);
      let leftLedge = false;
      let coyoteAtEdge = 0;
      let yAtEdge = 3.5;
      for (let i = 0; i < 40; i++) {
        sh.simulate({ moveZ: 1 }, 1 / 60, 1 / 60, { renderNow: false });
        if (!sh.player.grounded) {
          leftLedge = true;
          coyoteAtEdge = sh.player.debug.coyote;
          yAtEdge = sh.player.y;
          break;
        }
      }
      // Wait 0.06 s after leaving ledge (still within 0.1 s coyote window).
      sh.simulate({ moveZ: 1 }, 0.06, 0.015, { renderNow: false });
      const coyoteBeforeJump = sh.player.debug.coyote;
      const groundedBeforeCoyoteJump = sh.player.grounded;
      const coyoteJump = sh.simulate(
        { moveZ: 1, jump: true, jumpPressed: true },
        0.5,
        1 / 60,
        { renderNow: false }
      );

      // 7. Scripted air strafe: yaw turning with right strafe curves the path and respects sprintSpeed * 1.35 cap.
      sh.teleport(-15.0, 0, 0.2, -Math.PI / 2, 0);
      sh.simulate({ moveZ: 1, sprint: true }, 0.3, 1 / 60, { renderNow: false });
      const airStart = sh.player;
      const airStrafe = sh.simulate(
        (_elapsed, stepIdx) => ({
          moveX: 1,
          moveZ: 0,
          lookX: 0.022,
          jump: stepIdx === 0,
          jumpPressed: stepIdx === 0,
        }),
        0.7,
        1 / 60,
        { renderNow: false }
      );
      const airStartAngle = Math.atan2(airStart.vz, airStart.vx);
      const airEndAngle = Math.atan2(airStrafe.end.vz, airStrafe.end.vx);
      const airTurnRad = Math.abs(airEndAngle - airStartAngle);

      // 7b. High-speed slide-jump air strafe cap test: must never exceed sprintSpeed * 1.35 (~11.88 m/s).
      sh.teleport(-15.0, 0, 0.2, -Math.PI / 2, 0);
      sh.simulate({ moveZ: 1, sprint: true }, 0.35, 1 / 60, { renderNow: false });
      sh.simulate({ moveZ: 1, sprint: true, crouch: true, crouchPressed: true }, 1 / 60, 1 / 60, {
        renderNow: false,
      });
      const airCapStrafe = sh.simulate(
        (_elapsed, stepIdx) => ({
          moveX: 1,
          moveZ: 0,
          lookX: 0.022,
          jump: stepIdx === 0,
          jumpPressed: stepIdx === 0,
        }),
        0.7,
        1 / 60,
        { renderNow: false }
      );

      // Exterior stairs step-up from North arcade (y = 0.16) onto the upper walkway stairs.
      sh.teleport(-18.2, 0.16, -9.15, -Math.PI / 2, 0);
      const stairClimb = sh.simulate({ moveZ: 1 }, 0.8, 1 / 60, { renderNow: false });

      // Raycast in NOW hits Ration Block 17 bulkhead; in THEN passes cleanly past x = 4.2.
      sh.setTimeline(0);
      const rayThen = sh.raycast({ x: -2.0, y: 1.6, z: -3.2 }, { x: 1, y: 0, z: 0 }, 30);
      sh.setTimeline(1);
      const rayNow = sh.raycast({ x: -2.0, y: 1.6, z: -3.2 }, { x: 1, y: 0, z: 0 }, 30);

      // Leave app in THEN at default spawn.
      sh.setTimeline(0);
      const s = sh.level.spawn;
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);

      return {
        denialResults,
        programsBefore,
        programsAfter,
        walkRamp,
        walk,
        walkDebug,
        walkStop,
        sprint,
        slideStart,
        slideDebug,
        slideTail,
        slideFinish,
        deferredSlideSim,
        crouchMid,
        crouchSettled,
        jump,
        jumpLandSnap,
        bufferedJump: {
          speedBeforeBufferJump,
          bufferedAtPress,
          speedAcrossLandingMin: Number(speedAcrossLandingMin.toFixed(4)),
          secondJumpMaxY: Number(secondJumpMaxY.toFixed(4)),
        },
        coyote: {
          leftLedge,
          coyoteAtEdge,
          yAtEdge: Number(yAtEdge.toFixed(4)),
          coyoteBeforeJump,
          groundedBeforeCoyoteJump,
          maxY: coyoteJump.maxY,
        },
        airStrafe: {
          startZ: airStart.z,
          endZ: airStrafe.end.z,
          startSpeed: airStart.horizSpeed,
          maxHorizSpeed: airStrafe.maxHorizSpeed,
          endVz: airStrafe.end.vz,
          turnRad: Number(airTurnRad.toFixed(4)),
          capTestMaxSpeed: airCapStrafe.maxHorizSpeed,
        },
        stairClimb,
        rayThen,
        rayNow,
      };
    });

    // 4. U12 Reload & Handling Motion Pass verification + 4-frame reload strip capture (0.2, 0.6, 1.0, 1.6 s).
    const u12Setup = await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setPaused(true);
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.inspectEscapement(false, { renderNow: false });
      sh.vm.resume();
      sh.resetCombat();
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });

      const programsBefore = sh.programCount;
      const audioBefore = sh.getState().audio;

      // Empty magazine cleanly, then trigger live empty reload so spring curves, beat jolts,
      // and 100 ms left-arm follow-lag run deterministically across the four strip timestamps.
      sh.fire(30, { renderNow: false });
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
      const reloadStartRes = sh.reload({ renderNow: false });
      return {
        programsBefore,
        audioBefore,
        reloadStartRes,
      };
    });

    const reloadStripTimes = [0.2, 0.6, 1.0, 1.6];
    const reloadStripFrames = [];
    let u12Elapsed = 0;
    let u12EmptyPeakRoll = 0;
    let u12EmptyMaxLeftLagDeg = 0;

    for (const targetTime of reloadStripTimes) {
      const delta = targetTime - u12Elapsed;
      const sample = await page.evaluate((dtSpan) => {
        const sh = window.__sh;
        const stepDt = 1 / 60;
        const steps = Math.max(1, Math.round(dtSpan / stepDt));
        let peakRoll = 0;
        let maxArmDeg = 0;
        for (let i = 0; i < steps; i++) {
          sh.simulate({}, stepDt, stepDt, { renderNow: i === steps - 1 });
          const vm = sh.vm.getState();
          if (vm.handling.absRollDeg > peakRoll) peakRoll = vm.handling.absRollDeg;
          if (vm.handling.leftArmOffsetDeg > maxArmDeg) maxArmDeg = vm.handling.leftArmOffsetDeg;
        }
        return {
          peakRoll,
          maxArmDeg,
          vm: sh.vm.getState(),
          weapon: sh.weapon,
        };
      }, delta);

      u12Elapsed = targetTime;
      if (sample.peakRoll > u12EmptyPeakRoll) u12EmptyPeakRoll = sample.peakRoll;
      if (sample.maxArmDeg > u12EmptyMaxLeftLagDeg) u12EmptyMaxLeftLagDeg = sample.maxArmDeg;
      const pngBuffer = await page.screenshot({ type: 'png' });
      reloadStripFrames.push({
        label: `${targetTime.toFixed(1)}s`,
        rollDeg: sample.vm.handling.rollDeg,
        dataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}`,
      });
    }

    // Stitch the 4 captured 1280x720 reload frames side-by-side (640x360 each -> 2560x360 strip).
    const stripBase64 = await page.evaluate(async (frames) => {
      const panelW = 640;
      const panelH = 360;
      const canvas = document.createElement('canvas');
      canvas.width = panelW * frames.length;
      canvas.height = panelH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0b0d10';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < frames.length; i++) {
        const img = new Image();
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = frames[i].dataUrl;
        });
        const ox = i * panelW;
        ctx.drawImage(img, ox, 0, panelW, panelH);

        // Subtle panel divider and crisp timestamp pill in open top-right corner.
        if (i > 0) {
          ctx.fillStyle = 'rgba(10, 14, 20, 0.9)';
          ctx.fillRect(ox - 1, 0, 2, panelH);
        }
        ctx.fillStyle = 'rgba(10, 14, 20, 0.82)';
        ctx.fillRect(ox + panelW - 166, 10, 156, 24);
        ctx.strokeStyle = 'rgba(244, 185, 66, 0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(ox + panelW - 166, 10, 156, 24);
        ctx.fillStyle = '#f4b942';
        ctx.font = 'bold 13px ui-monospace, Menlo, monospace';
        ctx.fillText(`t=${frames[i].label}  roll ${frames[i].rollDeg}d`, ox + panelW - 160, 26);
      }

      return canvas.toDataURL('image/png').split(',')[1];
    }, reloadStripFrames);
    writeFileSync(SHOT_U12_RELOAD_STRIP, Buffer.from(stripBase64, 'base64'));

    const u12Checks = await page.evaluate(
      ({ initialPeakRoll, initialMaxArmDeg, programsBefore, audioBefore }) => {
        const sh = window.__sh;
        const stepDt = 1 / 60;
        let emptyPeakRoll = initialPeakRoll;
        let emptyMaxArmDeg = initialMaxArmDeg;

        const stepTrack = (seconds) => {
          const steps = Math.max(1, Math.round(seconds / stepDt));
          for (let i = 0; i < steps; i++) {
            sh.simulate({}, stepDt, stepDt, { renderNow: false });
            const vm = sh.vm.getState();
            if (vm.handling.absRollDeg > emptyPeakRoll) emptyPeakRoll = vm.handling.absRollDeg;
            if (vm.handling.leftArmOffsetDeg > emptyMaxArmDeg) {
              emptyMaxArmDeg = vm.handling.leftArmOffsetDeg;
            }
          }
        };

        // Finish empty reload: check ammo still 0 at 1.85 s, commits to 30 past 1.93 s, settles < 0.5 deg after end.
        stepTrack(0.25); // 1.6 -> 1.85 s (before 1.93 s bolt_release commit beat)
        const emptyAmmoBeforeCommit = sh.weapon.ammo;
        stepTrack(0.2); // 1.85 -> 2.05 s (past 1.93 s commit beat)
        const emptyAmmoAfterCommit = sh.weapon.ammo;
        stepTrack(0.75); // 2.05 -> 2.80 s (past 2.43 s end + spring settle)
        const emptyAfterVm = sh.vm.getState();
        const audioAfterEmpty = sh.getState().audio;

        // Tactical reload: peak roll 15..35 deg, commits on 1.07 s beat, NO bolt sample played, settles < 0.5 deg.
        sh.fire(6, { renderNow: false });
        sh.simulate({}, 0.2, stepDt, { renderNow: false });
        const tacBoltBefore = sh.getState().audio.reloadBoltPlayCount;
        const tacMagOutBefore = sh.getState().audio.reloadMagOutPlayCount;
        const tacMagInBefore = sh.getState().audio.reloadMagInPlayCount;
        sh.reload({ renderNow: false });
        let tacPeakRoll = 0;
        let tacAmmoBeforeBeat = -1;
        let tacAmmoAfterBeat = -1;
        for (let i = 0; i < 120; i++) {
          sh.simulate({}, stepDt, stepDt, { renderNow: false });
          const t = (i + 1) * stepDt;
          const vm = sh.vm.getState();
          if (vm.handling.absRollDeg > tacPeakRoll) tacPeakRoll = vm.handling.absRollDeg;
          if (Math.abs(t - 0.9) < stepDt * 0.6) tacAmmoBeforeBeat = sh.weapon.ammo;
          if (Math.abs(t - 1.15) < stepDt * 0.6) tacAmmoAfterBeat = sh.weapon.ammo;
        }
        const tacAfterVm = sh.vm.getState();
        const audioAfterTac = sh.getState().audio;

        // Cancelled reload smooth 0.12 s blend back.
        sh.fire(5, { renderNow: false });
        sh.simulate({}, 0.2, stepDt, { renderNow: false });
        sh.reload({ renderNow: false });
        sh.simulate({}, 0.55, stepDt, { renderNow: false });
        const rollBeforeCancel = sh.vm.getState().handling.absRollDeg;
        sh.simulate({ fire: true, firePressed: true }, stepDt, stepDt, { renderNow: false });
        const midCancelSim = sh.simulate({}, 0.05, stepDt, { renderNow: false });
        const rollMidCancel = sh.vm.getState().handling.absRollDeg;
        sh.simulate({}, 0.1, stepDt, { renderNow: false });
        const rollAfterCancel = sh.vm.getState().handling.absRollDeg;

        // Inspect action start + mid-loop presentation + Escapement attachment + cancel on fire within 0.1 s.
        sh.resetCombat();
        sh.simulate({}, 0.25, stepDt, { renderNow: false });
        sh.simulate({ inspect: true, inspectPressed: true }, stepDt, stepDt, { renderNow: false });
        const inspectStarted = sh.vm.getState().inspect.active;
        sh.simulate({}, 2.4, stepDt, { renderNow: false });
        const inspectMid = sh.vm.getState();

        const ammoBeforeFireCancel = sh.weapon.ammo;
        sh.simulate({ fire: true, firePressed: true }, stepDt, stepDt, { renderNow: false });
        const inspectImmediateAfterFire = sh.vm.getState().inspect;
        const ammoAfterFireCancel = sh.weapon.ammo;
        sh.simulate({}, 0.083, stepDt, { renderNow: false }); // total <= 0.10 s from fire
        const inspectRollAt010 = sh.vm.getState().handling.absRollDeg;

        // Verify ADS, sprint, reload, and shift also cancel inspect immediately.
        const cancelResults = {};
        for (const [label, cancelCmd] of [
          ['ads', { ads: true, adsPressed: true }],
          ['sprint', { moveZ: 1, sprint: true, sprintPressed: true }],
          ['reload', { reload: true, reloadPressed: true }],
          ['shift', { shift: true, shiftPressed: true }],
        ]) {
          sh.setTimeline(0);
          sh.resetCombat();
          if (label === 'reload') sh.fire(3, { renderNow: false });
          sh.simulate({}, 0.25, stepDt, { renderNow: false });
          sh.simulate({ inspect: true, inspectPressed: true }, stepDt, stepDt, { renderNow: false });
          sh.simulate({}, 1.6, stepDt, { renderNow: false });
          const wasActive = sh.vm.getState().inspect.active;
          sh.simulate(cancelCmd, stepDt, stepDt, { renderNow: false });
          const activeAfter = sh.vm.getState().inspect.active;
          const reason = sh.vm.getState().inspect.lastCancelReason;
          cancelResults[label] = { wasActive, activeAfter, reason };
        }

        const programsAfter = sh.programCount;

        // Restore clean THEN state at spawn.
        sh.setTimeline(0);
        sh.resetCombat();
        const s = sh.level.spawn;
        sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
        sh.setPaused(false);

        return {
          programsBefore,
          programsAfter,
          emptyPeakRoll: Number(emptyPeakRoll.toFixed(2)),
          emptyMaxArmDeg: Number(emptyMaxArmDeg.toFixed(2)),
          emptyAmmoBeforeCommit,
          emptyAmmoAfterCommit,
          emptyAfterRoll: emptyAfterVm.handling.absRollDeg,
          emptyAfterReloading: emptyAfterVm.reloading,
          audioLoaded: {
            magOut: audioAfterEmpty.reloadMagOutLoaded,
            magIn: audioAfterEmpty.reloadMagInLoaded,
            bolt: audioAfterEmpty.reloadBoltLoaded,
          },
          emptyFoleyDeltas: {
            magOut: audioAfterEmpty.reloadMagOutPlayCount - audioBefore.reloadMagOutPlayCount,
            magIn: audioAfterEmpty.reloadMagInPlayCount - audioBefore.reloadMagInPlayCount,
            bolt: audioAfterEmpty.reloadBoltPlayCount - audioBefore.reloadBoltPlayCount,
          },
          tacPeakRoll: Number(tacPeakRoll.toFixed(2)),
          tacAmmoBeforeBeat,
          tacAmmoAfterBeat,
          tacAfterRoll: tacAfterVm.handling.absRollDeg,
          tacAfterReloading: tacAfterVm.reloading,
          tacFoleyDeltas: {
            magOut: audioAfterTac.reloadMagOutPlayCount - tacMagOutBefore,
            magIn: audioAfterTac.reloadMagInPlayCount - tacMagInBefore,
            bolt: audioAfterTac.reloadBoltPlayCount - tacBoltBefore,
          },
          rollBeforeCancel,
          rollMidCancel,
          rollAfterCancel,
          midCancelWeaponAmmo: midCancelSim.weapon.ammo,
          inspectStarted,
          inspectMidActive: inspectMid.inspect.active,
          inspectMidRoll: inspectMid.handling.absRollDeg,
          inspectMidYaw: inspectMid.handling.yawDeg,
          inspectEscapementMount: inspectMid.escapement.mountedTo,
          inspectImmediateAfterFire,
          inspectFireAmmoDropped: ammoAfterFireCancel < ammoBeforeFireCancel,
          inspectRollAt010,
          cancelResults,
        };
      },
      {
        initialPeakRoll: u12EmptyPeakRoll,
        initialMaxArmDeg: u12EmptyMaxLeftLagDeg,
        programsBefore: u12Setup.programsBefore,
        audioBefore: u12Setup.audioBefore,
      }
    );

    // Assertions
    assertCheck(
      checkFailures,
      bootState.timeline === 0 && bootState.timelineLabel === 'THEN',
      'initial timeline',
      `expected THEN (0), got ${bootState.timeline} (${bootState.timelineLabel})`
    );
    assertCheck(
      checkFailures,
      bootState.lights?.directional === 1 &&
        bootState.lights?.hemisphere === 1 &&
        bootState.lights?.point === 4,
      'fixed light pool',
      `expected 1 dir + 1 hemi + 4 point, got ${JSON.stringify(bootState.lights)}`
    );
    assertCheck(
      checkFailures,
      thenRender.calls > 0 && thenRender.calls <= 300,
      'THEN draw calls',
      `expected 1..300 draw calls, got ${thenRender.calls}`
    );
    assertCheck(
      checkFailures,
      nowRender.calls > 0 && nowRender.calls <= 300,
      'NOW draw calls',
      `expected 1..300 draw calls, got ${nowRender.calls}`
    );
    assertCheck(
      checkFailures,
      checks.programsAfter === checks.programsBefore,
      'shader program invariance',
      `programs grew from ${checks.programsBefore} to ${checks.programsAfter}`
    );

    for (const d of checks.denialResults) {
      assertCheck(
        checkFailures,
        d.thenClear?.ok === true && d.nowClear?.ok === false && Boolean(d.nowClear?.blockingBoxId),
        `denial spot ${d.id}`,
        `expected clear in THEN and blocked in NOW, got then=${JSON.stringify(d.thenClear)}, now=${JSON.stringify(d.nowClear)}`
      );
    }

    assertCheck(
      checkFailures,
      Boolean(checks.rayNow?.hit && checks.rayNow.boxId === 'now-bulkhead-ration17'),
      'NOW bulkhead raycast',
      `expected hit now-bulkhead-ration17, got ${JSON.stringify(checks.rayNow)}`
    );
    assertCheck(
      checkFailures,
      Boolean(checks.rayThen?.hit && checks.rayThen.distance > (checks.rayNow?.distance ?? 0) + 6),
      'THEN open lane raycast',
      `expected THEN ray to travel well past NOW bulkhead, got then=${JSON.stringify(checks.rayThen)} vs now=${JSON.stringify(checks.rayNow)}`
    );

    // U4 shift contract assertions
    assertCheck(
      checkFailures,
      u4Checks.rapidCount === 20 && u4Checks.rapidAllOk && u4Checks.rapidAlternated,
      '20 rapid __sh.shift() calls',
      `expected 20 alternating OK shifts, got count=${u4Checks.rapidCount}, allOk=${u4Checks.rapidAllOk}, alternated=${u4Checks.rapidAlternated}`
    );
    assertCheck(
      checkFailures,
      u4Checks.programsAfter20 === u4Checks.programsBefore20 &&
        u4Checks.programsAfterDeny === u4Checks.programsBefore20,
      'zero shader program growth after warmup',
      `programs changed: before=${u4Checks.programsBefore20}, after20=${u4Checks.programsAfter20}, afterDeny=${u4Checks.programsAfterDeny}`
    );
    assertCheck(
      checkFailures,
      u4Checks.sameFrameTimeline === 1 &&
        u4Checks.sameFrameShift === u4Checks.expectedFrame &&
        u4Checks.sameFrameLatency === 0,
      'same-frame shift resolution',
      `expected frame=${u4Checks.expectedFrame}, got lastShiftFrame=${u4Checks.sameFrameShift}, latency=${u4Checks.sameFrameLatency}, timeline=${u4Checks.sameFrameTimeline}`
    );
    assertCheck(
      checkFailures,
      rafKeyShift.timeline === 1 &&
        rafKeyShift.shiftState.lastShiftLatencyFrames === 0 &&
        rafKeyShift.lastShiftFrame > 0,
      'rAF KeyQ same-frame shift',
      `expected timeline=1 & latency=0, got ${JSON.stringify(rafKeyShift)}`
    );
    assertCheck(
      checkFailures,
      u4Checks.sameFrameFx.flash >= 0.08 &&
        u4Checks.sameFrameFx.flash <= 0.15 &&
        u4Checks.sameFrameFx.sweepIntensity >= 0.35 &&
        u4Checks.sameFrameFx.sweepIntensity <= 0.6 &&
        u4Checks.sameFrameFx.chromaticFringe > u4Checks.sameFrameFx.baseChromaticFringe * 3.5,
      'shift arrival GradePass channels',
      `unexpected shiftFx on frame 0: ${JSON.stringify(u4Checks.sameFrameFx)}`
    );
    assertCheck(
      checkFailures,
      u4Shots.midSweepFx.sweepIntensity >= 0.35 &&
        u4Shots.midSweepFx.sweepIntensity <= 0.6 &&
        u4Shots.midSweepFx.sweepProgress >= 0.3 &&
        u4Shots.midSweepFx.sweepProgress <= 0.85 &&
        u4Shots.midSweepPlayer.shiftFovView > 1.5,
      'mid-sweep screenshot state',
      `expected active mid-sweep + FOV spring, got fx=${JSON.stringify(u4Shots.midSweepFx)}, shiftFovView=${u4Shots.midSweepPlayer.shiftFovView}`
    );
    assertCheck(
      checkFailures,
      u4Checks.timelineDuringLockout === 1 &&
        u4Checks.bufferAfterPress > 0.1 &&
        u4Checks.timelineAfterBuffer === 0,
      '0.18 s lockout + 0.2 s input buffer',
      `expected queued during lockout then fired, got during=${u4Checks.timelineDuringLockout}, buffer=${u4Checks.bufferAfterPress}, after=${u4Checks.timelineAfterBuffer}`
    );
    assertCheck(
      checkFailures,
      Math.abs(u4Checks.postShiftPlayer.horizSpeed - u4Checks.preShiftPlayer.horizSpeed) < 0.6 &&
        u4Checks.postShiftPlayer.sprinting === u4Checks.preShiftPlayer.sprinting &&
        !u4Checks.postShiftPlayer.grounded &&
        Math.abs(u4Checks.postShiftPlayer.yaw - u4Checks.preShiftPlayer.yaw) < 0.001,
      'player continuity across shift',
      `player state reset unexpectedly: pre=${JSON.stringify(u4Checks.preShiftPlayer)}, post=${JSON.stringify(u4Checks.postShiftPlayer)}`
    );
    assertCheck(
      checkFailures,
      u4Checks.pushOutRes.ok === true &&
        u4Checks.pushOutRes.pushed === true &&
        u4Checks.pushOutRes.pushDist > 0.1 &&
        u4Checks.pushOutRes.pushDist <= 0.61,
      '0.6 m clearance push-out',
      `expected push-out <= 0.6 m, got ${JSON.stringify(u4Checks.pushOutRes)}`
    );
    assertCheck(
      checkFailures,
      u4Checks.denyRes.ok === false &&
        u4Checks.denyRes.denied === true &&
        u4Checks.denyRes.blockingBoxId === 'now-bulkhead-ration17' &&
        u4Checks.denyStateImmediate.denialActive === true &&
        u4Checks.denyStateImmediate.lockoutTimer >= 0.34 &&
        u4Checks.denyAfterShift.denialActive === false &&
        u4Checks.denyAfterShift.lockoutTimer === 0,
      'shift denial inside NOW bulkhead',
      `unexpected denial result: res=${JSON.stringify(u4Checks.denyRes)}, imm=${JSON.stringify(u4Checks.denyStateImmediate)}, after=${JSON.stringify(u4Checks.denyAfterShift)}`
    );
    assertCheck(
      checkFailures,
      u4DenyShot.denyRes.denied === true && u4DenyShot.denyState.denialActive === true,
      'u4-deny screenshot state',
      `expected active denial wireframe, got ${JSON.stringify(u4DenyShot)}`
    );
    assertCheck(
      checkFailures,
      u4Checks.shiftEventCount >= 22 && u4Checks.denyEventCount >= 1,
      'shift and deny events emitted',
      `expected >=22 shift events & >=1 deny event, got shift=${u4Checks.shiftEventCount}, deny=${u4Checks.denyEventCount}`
    );
    assertCheck(
      checkFailures,
      u4Checks.audioState.initialized === true &&
        u4Checks.audioState.shiftSoundCount >= 22 &&
        u4Checks.audioState.denySoundCount >= 1,
      'Web Audio shift & deny playback',
      `unexpected audio state: ${JSON.stringify(u4Checks.audioState)}`
    );
    assertCheck(
      checkFailures,
      u4Checks.audioState.shiftSampleLoaded === true &&
        u4Checks.audioState.shiftSampleDuration >= 1.0 &&
        u4Checks.audioState.shiftSampleDuration <= 1.4 &&
        u4Checks.audioState.shiftSampleVoiceCount >= 22 &&
        u4Checks.audioState.maxActiveShiftVoices >= 1 &&
        u4Checks.audioState.maxActiveShiftVoices <= 2,
      'U10 shift impact sample decoded (~1.15 s) and shift starts sample voice (max 2 voices)',
      `unexpected shift sample state: ${JSON.stringify(u4Checks.audioState)}`
    );

    // U5 viewmodel assertions
    const expectedClips = ['fire', 'reload_empty', 'reload_tac', 'holster', 'draw', 'idle', 'melee'];
    assertCheck(
      checkFailures,
      expectedClips.every((name) => u5Checks.clips?.[name]?.duration > 0 && u5Checks.clips[name].tracks === 70),
      'U5 all 7 subclips with 70 tracks',
      `unexpected clips metadata: ${JSON.stringify(u5Checks.clips)}`
    );
    assertCheck(
      checkFailures,
      u5Checks.drawStart.clip === 'draw' && u5Checks.drawEnd.clip === 'idle',
      'U5 draw transitions to idle',
      `expected draw -> idle, got start=${u5Checks.drawStart.clip}, end=${u5Checks.drawEnd.clip}`
    );
    assertCheck(
      checkFailures,
      u5Checks.emptyBeats.map((b) => b.event).join(',') === 'mag_out,mag_in,bolt_pull,bolt_release' &&
        u5Checks.emptyBeats[3]?.commit === true &&
        u5Checks.emptyEnd.clip === 'idle',
      'U5 reload_empty beats and completion',
      `unexpected empty beats: ${JSON.stringify(u5Checks.emptyBeats)}, end=${u5Checks.emptyEnd.clip}`
    );
    assertCheck(
      checkFailures,
      u5Checks.afterShiftReload.reloading === true &&
        u5Checks.afterShiftReload.clip === 'reload_empty' &&
        u5Checks.afterShiftReload.time > u5Checks.beforeShiftReload.time &&
        u5Checks.afterShiftReload.shiftKick > 0.05,
      'U5 reload continuity and shift kick across shift',
      `before=${JSON.stringify(u5Checks.beforeShiftReload)}, after=${JSON.stringify(u5Checks.afterShiftReload)}`
    );
    assertCheck(
      checkFailures,
      u5Checks.tacBeats.map((b) => b.event).join(',') === 'mag_release,mag_out,mag_in' &&
        u5Checks.tacBeats[2]?.commit === true &&
        u5Checks.tacEnd.clip === 'idle',
      'U5 reload_tac beats and completion',
      `unexpected tac beats: ${JSON.stringify(u5Checks.tacBeats)}, end=${u5Checks.tacEnd.clip}`
    );
    assertCheck(
      checkFailures,
      u5Checks.preCommitCancel.reloading === false &&
        u5Checks.preCommitCancel.lastCancelResult?.cancelled === true &&
        u5Checks.preCommitCancel.lastCancelResult?.ammoKept === false,
      'U5 sprint cancel before commit',
      `unexpected pre-commit cancel: ${JSON.stringify(u5Checks.preCommitCancel.lastCancelResult)}`
    );
    assertCheck(
      checkFailures,
      u5Checks.postCommitCancel.reloading === false &&
        u5Checks.postCommitCancel.lastCancelResult?.cancelled === false &&
        u5Checks.postCommitCancel.lastCancelResult?.ammoKept === true,
      'U5 sprint cancel after commit keeps ammo',
      `unexpected post-commit cancel: ${JSON.stringify(u5Checks.postCommitCancel.lastCancelResult)}`
    );
    assertCheck(
      checkFailures,
      u5Checks.afterRecoil.recoilZ > 0.005 && u5Checks.programsAfter === u5Checks.programsBefore,
      'U5 procedural recoil & 0 shader growth',
      `recoilZ=${u5Checks.afterRecoil.recoilZ}, programs ${u5Checks.programsBefore} -> ${u5Checks.programsAfter}`
    );

    // U6 Escapement assertions
    assertCheck(
      checkFailures,
      u6Checks.initial?.mountedTo === 'L_wrist_03' && u6Checks.initial?.ringColor === '#f4b942',
      'U6 Escapement mounted on L_wrist_03 with THEN gold ring',
      `got initial=${JSON.stringify(u6Checks.initial)}`
    );
    assertCheck(
      checkFailures,
      u6Checks.afterShiftNowImmediate.ringColor === '#46d8d2' &&
        u6Checks.afterShiftNowImmediate.ringIntensity > 2.0 &&
        u6Checks.afterShiftNowImmediate.lockoutFill < 0.2 &&
        u6Checks.afterShiftNowImmediate.kickValue > 0.1 &&
        u6Checks.midLockoutNow.lockoutFill > 0.3 &&
        u6Checks.midLockoutNow.lockoutFill < 0.85 &&
        u6Checks.settledNow.lockoutFill >= 0.99 &&
        Math.abs(
          u6Checks.settledNow.handAngleDeg - (u6Checks.initial.handTargetDeg - 360)
        ) < 2.0,
      'U6 shift to NOW teal flash, 0.18 s lockout fill, kick & full-turn sweep hand spin',
      `imm=${JSON.stringify(u6Checks.afterShiftNowImmediate)}, mid=${JSON.stringify(u6Checks.midLockoutNow)}, settled=${JSON.stringify(u6Checks.settledNow)}`
    );
    assertCheck(
      checkFailures,
      u6Checks.afterShiftThenImmediate.ringColor === '#f4b942' &&
        Math.abs(
          u6Checks.settledThen.handAngleDeg - (u6Checks.initial.handTargetDeg - 720)
        ) < 2.0,
      'U6 shift back to THEN gold flash & second full-turn sweep hand spin',
      `imm=${JSON.stringify(u6Checks.afterShiftThenImmediate)}, settled=${JSON.stringify(u6Checks.settledThen)}`
    );
    assertCheck(
      checkFailures,
      u6Checks.duringDeny.denyActive === true &&
        u6Checks.duringDeny.ringColor === '#ff3535' &&
        u6Checks.duringDeny.denyJoltAmp > 0.5 &&
        u6Checks.duringDeny.shiftIndex === u6Checks.preDenyIndex &&
        u6Checks.afterDeny.denyActive === false,
      'U6 deny red ring flash, lateral jolt, no hand step, clean settle',
      `during=${JSON.stringify(u6Checks.duringDeny)}, after=${JSON.stringify(u6Checks.afterDeny)}`
    );
    assertCheck(
      checkFailures,
      u6Checks.inspectOn?.ok === true &&
        u6Checks.inspectOn?.enabled === true &&
        u6Checks.inspectOff?.enabled === false &&
        u6Checks.programsAfter === u6Checks.programsBefore,
      'U6 inspectEscapement toggle & 0 shader program growth',
      `inspectOn=${JSON.stringify(u6Checks.inspectOn)}, inspectOff=${JSON.stringify(u6Checks.inspectOff)}, programs ${u6Checks.programsBefore}->${u6Checks.programsAfter}`
    );

    // U7a Sexton-45 combat & target assertions
    assertCheck(
      checkFailures,
      u7aChecks.initialWeapon?.ammo === 30 &&
        u7aChecks.initialWeapon?.reserve === 240 &&
        u7aChecks.initialWeapon?.reloading === false,
      'U7a initial Sexton-45 30/240 ammo state',
      `got ${JSON.stringify(u7aChecks.initialWeapon)}`
    );
    assertCheck(
      checkFailures,
      u7aChecks.singleShotThen?.ok === true &&
        u7aChecks.singleShotThen?.hits === 1 &&
        u7aChecks.thenTargetAfterHit?.down === true &&
        u7aChecks.thenTargetAfterReset?.down === false,
      'U7a THEN target hit flips down and pops up after 3 s',
      `shot=${JSON.stringify(u7aChecks.singleShotThen)}, afterHit=${JSON.stringify(u7aChecks.thenTargetAfterHit)}, afterReset=${JSON.stringify(u7aChecks.thenTargetAfterReset)}`
    );
    assertCheck(
      checkFailures,
      u7aChecks.singleShotNow?.ok === true &&
        u7aChecks.singleShotNow?.hits === 1 &&
        u7aChecks.nowTargetAfterHit?.down === true,
      'U7a NOW target hit flips down in NOW timeline',
      `shot=${JSON.stringify(u7aChecks.singleShotNow)}, afterHit=${JSON.stringify(u7aChecks.nowTargetAfterHit)}`
    );
    assertCheck(
      checkFailures,
      u7aChecks.sprintingAfterFirePress === false &&
        u7aChecks.ammoDuringDelay === u7aChecks.ammoBeforeSprintFire &&
        u7aChecks.ammoAfterDelay < u7aChecks.ammoBeforeSprintFire,
      'U7a sprint cancel and 0.15 s sprint-to-fire delay',
      `sprinting=${u7aChecks.sprintingAfterFirePress}, ammo ${u7aChecks.ammoBeforeSprintFire}->${u7aChecks.ammoDuringDelay}->${u7aChecks.ammoAfterDelay}`
    );
    assertCheck(
      checkFailures,
      u7aChecks.fire30Res?.fired === 30 &&
        u7aChecks.after30?.ammo === 0 &&
        u7aChecks.after30?.reloading === false &&
        u7aChecks.after30?.shotsFired >= u7aChecks.before30.shotsFired + 30,
      'U7a firing 30 rounds empties magazine',
      `fire30=${JSON.stringify(u7aChecks.fire30Res)}, after30=${JSON.stringify(u7aChecks.after30)}`
    );
    assertCheck(
      checkFailures,
      u7aChecks.afterDryPress?.dryFireCount >= 1 &&
        u7aChecks.afterDryPress?.reloading === true &&
        u7aChecks.afterDryPress?.reloadType === 'reload_empty' &&
        u7aChecks.reloadBeforeBeat?.ammo === 0 &&
        u7aChecks.reloadAfterBeat?.ammo === 30 &&
        u7aChecks.reloadAfterBeat?.reserve === 210 &&
        u7aChecks.reloadComplete?.reloading === false,
      'U7a dry fire click + empty auto-reload commits on beat',
      `dry=${JSON.stringify(u7aChecks.afterDryPress)}, beforeBeat=${JSON.stringify(u7aChecks.reloadBeforeBeat)}, afterBeat=${JSON.stringify(u7aChecks.reloadAfterBeat)}, complete=${JSON.stringify(u7aChecks.reloadComplete)}`
    );
    assertCheck(
      checkFailures,
      u7aChecks.beforeTacReload?.ammo === 25 &&
        u7aChecks.tacBeforeBeat?.ammo === 25 &&
        u7aChecks.tacAfterBeat?.ammo === 30 &&
        u7aChecks.tacAfterBeat?.reserve === 205 &&
        u7aChecks.tacComplete?.reloading === false,
      'U7a tactical reload commits on beat',
      `before=${JSON.stringify(u7aChecks.beforeTacReload)}, mid=${JSON.stringify(u7aChecks.tacBeforeBeat)}, after=${JSON.stringify(u7aChecks.tacAfterBeat)}, done=${JSON.stringify(u7aChecks.tacComplete)}`
    );
    assertCheck(
      checkFailures,
      u7aChecks.programsAfter === u7aChecks.programsBefore &&
        u7aChecks.audioAfterCombat?.shotSoundCount >= 35 &&
        u7aChecks.audioAfterCombat?.dryClickCount >= 1 &&
        u7aChecks.audioAfterCombat?.targetHitSoundCount >= 2 &&
        u7aChecks.fxAfterCombat?.shotsSpawned >= 35,
      'U7a audio, FX pools, and 0 shader program growth',
      `programs ${u7aChecks.programsBefore}->${u7aChecks.programsAfter}, audio=${JSON.stringify(u7aChecks.audioAfterCombat)}, fx=${JSON.stringify(u7aChecks.fxAfterCombat)}`
    );

    // Player armor, armor pickup, HUD armor bar, enemy round damage and unchanged enemy toughness.
    const near = (a, b) => Math.abs(a - b) < 0.02;
    const [hitA, hitB, hitC] = armorChecks.hits;
    assertCheck(
      checkFailures,
      armorChecks.start.armor === 50 &&
        armorChecks.start.maxArmor === 100 &&
        armorChecks.start.text === '50' &&
        near(hitA.absorbed, 30) && near(hitA.armor, 20) && near(hitA.health, 90) &&
        near(hitB.absorbed, 20) && near(hitB.armor, 0) && near(hitB.health, 70) &&
        near(hitC.absorbed, 0) && near(hitC.armor, 0) && near(hitC.health, 60) &&
        armorChecks.afterRegen.armor === 0 &&
        armorChecks.afterRegen.health === 100,
      'Armor absorbs 75 percent of a hit, spills over to health when depleted, never goes negative or regenerates',
      JSON.stringify({ start: armorChecks.start, hits: armorChecks.hits, regen: armorChecks.afterRegen })
    );
    assertCheck(
      checkFailures,
      hitA.text === '20' && near(hitA.fill, 0.2) && hitA.flash && !hitA.empty &&
        hitC.text === '0' && hitC.fill === 0 && hitC.empty && hitC.hudArmor === 0 && hitC.visible &&
        armorChecks.pickup.text === '65' && armorChecks.pickup.pickupFlash,
      'HUD armor bar follows the value, flashes on absorb and pickup, and stays visible but greyed at 0',
      JSON.stringify({ hitA, hitC, pickup: armorChecks.pickup })
    );
    assertCheck(
      checkFailures,
      armorChecks.wrongTimeline.armor === 40 &&
        armorChecks.radarPickups === 1 &&
        near(armorChecks.pickup.armor, 65) &&
        armorChecks.pickup.taken &&
        !armorChecks.pickup.visible &&
        armorChecks.pickup.popup === '+25 ARMOR' &&
        armorChecks.pickup.sound === 1 &&
        armorChecks.capped.armor === 100 &&
        armorChecks.capped.taken &&
        armorChecks.full.armor === 100 &&
        !armorChecks.full.taken &&
        armorChecks.programsAfter === armorChecks.programsBefore,
      'Armor pickup is timeline bound, adds 25, caps at 100, is left alone at full armor, respawns on reset, 0 shader growth',
      JSON.stringify(armorChecks)
    );
    assertCheck(
      checkFailures,
      u7bChecks.firstDamageEvent?.amount === ENEMY_FIRE_TUNING.shotDamage &&
        near(u7bChecks.firstDamageEvent?.absorbed, ENEMY_FIRE_TUNING.shotDamage * PLAYER_ARMOR_TUNING.absorb),
      `Enemy burst rounds deal the tuned shotDamage (${ENEMY_FIRE_TUNING.shotDamage}), armor taking 75 percent`,
      JSON.stringify(u7bChecks.firstDamageEvent)
    );

    // Fairness pins: real player damage code, node side, so a tuning slip fails here.
    const hitsToKill = (armor) => {
      const p = createPlayer();
      p.resetArmor(armor);
      let hits = 0;
      for (; !p.dead && hits < 200; hits++) p.applyDamage(ENEMY_FIRE_TUNING.shotDamage);
      return hits;
    };
    const fairness = {
      shotDamage: ENEMY_FIRE_TUNING.shotDamage,
      hitChanceNear: ENEMY_FIRE_TUNING.hitChanceNear,
      firstShot10m: enemyHitChance({ distance: 10, sightSeconds: 0 }),
      focused16m: enemyHitChance({ distance: 16, sightSeconds: ENEMY_FIRE_TUNING.aimFocusSeconds }),
      hitsNoArmor: hitsToKill(0),
      hitsArmor50: hitsToKill(50),
    };
    assertCheck(
      checkFailures,
      fairness.shotDamage === 5 &&
        fairness.hitChanceNear === 0.64 &&
        fairness.firstShot10m < 0.16 &&
        fairness.focused16m < 0.45 &&
        fairness.hitsNoArmor >= 20 &&
        fairness.hitsArmor50 >= 30,
      'Enemy fire stays fair: 5 damage rounds, weak first shots and far shots, 20 hits to kill (30 with 50 armor)',
      JSON.stringify(fairness)
    );
    assertCheck(
      checkFailures,
      u7bSetup.sandbox.missionActive === false &&
        u7bSetup.sandbox.hintVisible === false &&
        u7bSetup.sandbox.corridorPlates.length === 3 &&
        u7bSetup.sandbox.corridorPlates.every((active) => active === false),
      'sandbox runs without the mission cold open or its prompts, corridor plates registered but dormant',
      JSON.stringify(u7bSetup.sandbox)
    );
    assertCheck(
      checkFailures,
      u7bChecks.enemyMaxHealths.every((h) => h === 100) &&
        u7bChecks.hitmarkers.length === 2 &&
        u7bChecks.hitmarkers.every((h) => h.isHead === true && h.damage >= 51 && h.damage <= 61) &&
        u7bChecks.hitmarkers[0].killed === false &&
        u7bChecks.hitmarkers[1].killed === true,
      'Enemy health is still 100 and a soldier still takes exactly two headshots (56 each)',
      JSON.stringify({ healths: u7bChecks.enemyMaxHealths, hits: u7bChecks.hitmarkers })
    );

    // U7b Enemies, player health/death/respawn, weapon state machine, recoil pattern, and sample gun audio assertions
    assertCheck(
      checkFailures,
      u7bSetup.enemyCount === 6 && u7bSetup.nowCount === 4 && u7bSetup.thenCount === 2,
      'U7b enemies spawn 4 NOW and 2 THEN',
      `got total=${u7bSetup.enemyCount}, NOW=${u7bSetup.nowCount}, THEN=${u7bSetup.thenCount}`
    );
    assertCheck(
      checkFailures,
      u7bSetup.initialState === 'IDLE' &&
        u7bSetup.alertState === 'ALERT' &&
        u7bSetup.telegraphSnap?.state === 'ATTACK' &&
        u7bSetup.telegraphSnap?.telegraphActive === true &&
        u7bSetup.telegraphSnap?.shotsFired === 0 &&
        u7bSetup.telegraphEventsCount >= 1,
      'U7b enemy moves IDLE -> ALERT -> ATTACK and emits telegraph before first shot',
      `setup=${JSON.stringify(u7bSetup)}`
    );
    assertCheck(
      checkFailures,
      u7bCombatShot.shot?.ok === true &&
        u7bCombatShot.shot?.lastShot?.isEnemyHit === true &&
        u7bCombatShot.fx?.muzzleFlashActive === true,
      'U7b combat shot hits enemy with active muzzle flash',
      `combatShot=${JSON.stringify(u7bCombatShot)}`
    );

    // Animated soldier model assertions.
    assertCheck(
      checkFailures,
      soldierChecks.models.length === 6 &&
        soldierChecks.models.every((m) => m.model === 'skinned' && m.bones >= 20) &&
        soldierChecks.models.every((m) => m.faction === 'salvage') &&
        soldierChecks.models.every((m) => ['Idle_Gun', 'Walk'].includes(m.clip)),
      'Soldiers: every Merrow enemy is a skinned salvage-crew model starting on an idle/patrol clip',
      `models=${JSON.stringify(soldierChecks.models)}`
    );
    assertCheck(
      checkFailures,
      soldierChecks.flinchHit &&
        /^HitRecieve/.test(soldierChecks.flinchClip) &&
        !/^HitRecieve/.test(soldierChecks.afterFlinchClip),
      'Soldiers: a non-lethal hit plays a HitRecieve flinch that hands back to the state clip',
      `hit=${soldierChecks.flinchHit}, clip=${soldierChecks.flinchClip} -> ${soldierChecks.afterFlinchClip}`
    );
    const soldierShots = soldierChecks.shots;
    assertCheck(
      checkFailures,
      ['Idle_Gun_Pointing', 'Run_Shoot', 'Walk_Aim'].includes(soldierChecks.telegraphClip) &&
        soldierShots.length >= 2 &&
        // Walk_Aim: firing on a sidestep, rifle held on target over walking legs.
        soldierShots.every((sh) => ['Idle_Gun_Shoot', 'Run_Shoot', 'Walk_Aim'].includes(sh.clip)) &&
        soldierShots
          .filter((sh) => sh.clip === 'Idle_Gun_Shoot')
          .every((sh) => sh.time <= 0.3),
      'Soldiers: telegraph aims, every burst shot plays a shoot clip (restarted per shot when standing)',
      `telegraph=${soldierChecks.telegraphClip}, shots=${JSON.stringify(soldierShots)}`
    );
    assertCheck(
      checkFailures,
      soldierShots.length >= 1 &&
        soldierShots.every(
          (sh) =>
            sh.originHeight > 1.0 &&
            sh.originHeight < 1.75 &&
            sh.originForward > 0.25 &&
            sh.originForward < 1.2 &&
            sh.originRight > -0.1 &&
            sh.originRight < 0.6
        ),
      'Soldiers: enemy shots leave from the weapon in the right hand',
      `shots=${JSON.stringify(soldierShots)}`
    );
    assertCheck(
      checkFailures,
      soldierChecks.dying?.clip === 'Death' &&
        soldierChecks.dead?.clip === 'Death' &&
        soldierChecks.dead?.finished === true &&
        soldierChecks.deadVisibleAtHold === true &&
        soldierChecks.fadedVisible === false &&
        soldierChecks.programsAfter === soldierChecks.programsBefore,
      'Soldiers: Death plays once and clamps, corpse holds then fades, 0 shader program growth',
      `dying=${JSON.stringify(soldierChecks.dying)}, dead=${JSON.stringify(soldierChecks.dead)}, hold=${soldierChecks.deadVisibleAtHold}, faded=${!soldierChecks.fadedVisible}, programs ${soldierChecks.programsBefore}->${soldierChecks.programsAfter}`
    );
    assertCheck(
      checkFailures,
      u7bChecks.healthAfterEnemyFire < u7bChecks.healthStart &&
        u7bChecks.enemyShotsInNow >= 1 &&
        u7bChecks.damagedEventCount >= 1 &&
        typeof u7bChecks.firstDamageEvent?.yaw === 'number' &&
        u7bChecks.timelineAfterShiftAway === 0 &&
        u7bChecks.nowShotsAway === 0 &&
        (u7bChecks.healthAfterShiftAway === u7bChecks.healthAfterEnemyFire || u7bChecks.thenShotsAway > 0),
      'U7b enemy shots reduce player health only in active timeline (shift away stops damage)',
      `hp ${u7bChecks.healthStart}->${u7bChecks.healthAfterEnemyFire}->${u7bChecks.healthAfterShiftAway}, tl=${u7bChecks.timelineAfterShiftAway}, shots after the shift NOW=${u7bChecks.nowShotsAway} THEN=${u7bChecks.thenShotsAway}, dmgEvents=${u7bChecks.damagedEventCount}`
    );
    assertCheck(
      checkFailures,
      u7bChecks.healthAfterRegen > u7bChecks.healthBeforeRegen &&
        u7bChecks.healthAfterFullRegen === 100,
      'U7b player health regenerates after 4 s delay at 25 HP/s',
      `hp shift=${u7bChecks.healthBeforeRegen} -> regen=${u7bChecks.healthAfterRegen} -> full=${u7bChecks.healthAfterFullRegen}`
    );
    assertCheck(
      checkFailures,
      u7bChecks.stateRightAfterDeath.dead === true &&
        u7bChecks.stateRightAfterDeath.health === 0 &&
        u7bChecks.diedCount === 1 &&
        u7bChecks.midDeathPlayer.dead === true &&
        u7bChecks.midDeathTimeline === 1 &&
        u7bChecks.midDeathAmmo === u7bChecks.ammoBeforeDeath &&
        u7bChecks.respawnCount === 1 &&
        u7bChecks.postRespawnPlayer.dead === false &&
        u7bChecks.postRespawnPlayer.health === 100 &&
        u7bChecks.postRespawnPlayer.armor === 50 &&
        u7bChecks.postRespawnWeapon.ammo === 30 &&
        u7bChecks.postRespawnWeapon.reserve === 240 &&
        u7bChecks.allEnemiesResetOnRespawn === true,
      'U7b __sh.damagePlayer(200) locks input during death drop then respawns with 100 HP, full ammo, and reset enemies',
      `death=${JSON.stringify(u7bChecks.stateRightAfterDeath)}, mid=${JSON.stringify(u7bChecks.midDeathPlayer)}, respawn=${JSON.stringify(u7bChecks.postRespawnPlayer)}, weapon=${JSON.stringify(u7bChecks.postRespawnWeapon)}, enemiesReset=${u7bChecks.allEnemiesResetOnRespawn}`
    );
    assertCheck(
      checkFailures,
      u7bChecks.killedEnemy?.state === 'DEAD' &&
        u7bChecks.killedEnemy?.health === 0 &&
        u7bChecks.hitmarkers.length >= 2 &&
        u7bChecks.hitmarkers.some((h) => h.killed === true && h.isHead === true) &&
        u7bChecks.kills.some((k) => k.targetId === 'now-salvage-1') &&
        u7bChecks.allDeadAfterKillAll === true,
      'U7b aimed __sh.fire kills enemy, emits hitmarker & kill, reaches DEAD, and killAllEnemies works',
      `killedEnemy=${JSON.stringify(u7bChecks.killedEnemy)}, hitmarkers=${u7bChecks.hitmarkers.length}, kills=${JSON.stringify(u7bChecks.kills)}`
    );
    assertCheck(
      checkFailures,
      u7bChecks.idleWeaponState === 'IDLE' &&
        u7bChecks.reloadingWeaponState === 'RELOADING' &&
        u7bChecks.afterSprintCancelWeapon.reloading === false &&
        u7bChecks.afterSprintCancelWeapon.ammo === 24 &&
        u7bChecks.afterSprintCancelWeapon.state === 'SPRINT_LOCK' &&
        u7bChecks.afterFireCancelWeapon.reloading === false &&
        u7bChecks.afterFireCancelWeapon.ammo === 23 &&
        u7bChecks.afterFireCancelWeapon.state === 'FIRING',
      'U7b weapon state machine & tactical reload cancelled before mag-in beat keeps old ammo count',
      `idle=${u7bChecks.idleWeaponState}, reload=${u7bChecks.reloadingWeaponState}, sprintCancel=${JSON.stringify(u7bChecks.afterSprintCancelWeapon)}, fireCancel=${JSON.stringify(u7bChecks.afterFireCancelWeapon)}`
    );
    const recoilDeterministic =
      u7bChecks.recoilRunA.length === 10 &&
      u7bChecks.recoilRunB.length === 10 &&
      u7bChecks.recoilRunA.every(
        (r, i) =>
          r.deterministic === true &&
          r.pitch > 0 &&
          r.pitch === u7bChecks.recoilRunB[i].pitch &&
          r.yaw === u7bChecks.recoilRunB[i].yaw
      ) &&
      u7bChecks.recoilRunA[1].yaw < 0 &&
      u7bChecks.recoilRunA[7].yaw > 0 &&
      u7bChecks.recoilAds[0].pitch < u7bChecks.recoilRunA[0].pitch;
    assertCheck(
      checkFailures,
      recoilDeterministic,
      'U7b first 10 shot recoil pattern is deterministic, drifts right then left, and scales down in ADS',
      `runA=${JSON.stringify(u7bChecks.recoilRunA)}, runB=${JSON.stringify(u7bChecks.recoilRunB)}, ads0=${JSON.stringify(u7bChecks.recoilAds[0])}`
    );
    assertCheck(
      checkFailures,
      u7bChecks.audioState?.gunSampleLoaded === true &&
        u7bChecks.audioState?.gunSampleDuration > 0 &&
        u7bChecks.audioState?.gunSampleVoiceCount >= 1 &&
        u7bChecks.audioState?.maxActiveGunVoices <= 6 &&
        u7bChecks.audioState?.bodyHitSampleLoaded === true &&
        u7bChecks.audioState?.enemyShotSampleLoaded === true &&
        u7bChecks.audioState?.bodyHitSoundCount >= 3 &&
        u7bChecks.audioState?.enemyShotSoundCount >= 1 &&
        u7bChecks.audioState?.telegraphSoundCount >= 1 &&
        u7bChecks.programsAfter === u7bSetup.programsBefore,
      'U7b gun/body/enemy samples decoded, shot starts sample voice (cap 6), and 0 shader program growth',
      `programs ${u7bSetup.programsBefore}->${u7bChecks.programsAfter}, audio=${JSON.stringify(u7bChecks.audioState)}`
    );

    // U8 HUD assertions
    assertCheck(
      checkFailures,
      u8Checks.missingIds.length === 0,
      'U8 all HUD & settings DOM elements exist',
      `missingIds=${JSON.stringify(u8Checks.missingIds)}`
    );
    assertCheck(
      checkFailures,
      u8Checks.thenTag === 'THEN' &&
        u8Checks.thenSub === '26 SEP 2411' &&
        u8Checks.thenXhairClass === true &&
        u8Checks.nowTag === 'NOW' &&
        u8Checks.nowSub === 'MERROW ARC 2650' &&
        u8Checks.nowXhairClass === true,
      'U8 timeline label & crosshair pip update on shift',
      `then=${u8Checks.thenTag}/${u8Checks.thenSub} (${u8Checks.thenXhairClass}), now=${u8Checks.nowTag}/${u8Checks.nowSub} (${u8Checks.nowXhairClass})`
    );
    assertCheck(
      checkFailures,
      u8Checks.denyHudFlag === true &&
        u8Checks.denyVigOpacity > 0.02 &&
        u8Checks.denyVigOpacity <= 0.16,
      'U8 denied shift flashes shift meter and subtle red edge vignette (<= 0.15 alpha)',
      `denyHudFlag=${u8Checks.denyHudFlag}, denyVigOpacity=${u8Checks.denyVigOpacity}`
    );
    assertCheck(
      checkFailures,
      u8Checks.ammoBefore === '30' &&
        u8Checks.ammoAfter3 === '27' &&
        u8Checks.ammoEmpty === '0' &&
        u8Checks.reloadPromptVisible === true &&
        u8Checks.reloadPromptText.includes('R'),
      'U8 ammo readout drops when firing and shows device-correct RELOAD prompt when empty',
      `ammo ${u8Checks.ammoBefore}->${u8Checks.ammoAfter3}->${u8Checks.ammoEmpty}, prompt=${u8Checks.reloadPromptVisible} ("${u8Checks.reloadPromptText}")`
    );
    assertCheck(
      checkFailures,
      u8Checks.healthBefore === '100' &&
        u8Checks.healthAfter30 === '93' &&
        u8Checks.visibleDamageArcs >= 1 &&
        u8Checks.deathScreenVisible === true &&
        u8Checks.deathScreenAfterRespawn === false &&
        u8Checks.healthAfterRespawn === '100',
      'U8 health bar, directional damage arc, death screen on death, and clean respawn reset',
      `hp ${u8Checks.healthBefore}->${u8Checks.healthAfter30}->${u8Checks.healthAfterRespawn}, arcs=${u8Checks.visibleDamageArcs}, death=${u8Checks.deathScreenVisible}->${u8Checks.deathScreenAfterRespawn}`
    );
    assertCheck(
      checkFailures,
      u8Checks.hitmarkerVisibleOnHit === true &&
        u8Checks.hitmarkerKillOnFirstShot === false &&
        u8Checks.killmarkerVisible === true &&
        u8Checks.killsAfterOne === '1 / 6' &&
        Number(u8Checks.scoreAfterOne) >= 100 &&
        u8Checks.areaClearVisible === true &&
        u8Checks.shotHudState?.hitmarkerVisible === true,
      'U8 hitmarker on enemy hit, red X on kill, score/kills update, AREA CLEAR banner, and u8-hud.png hitmarker',
      `hit=${u8Checks.hitmarkerVisibleOnHit}, kill=${u8Checks.killmarkerVisible}, kills="${u8Checks.killsAfterOne}", score="${u8Checks.scoreAfterOne}", clear=${u8Checks.areaClearVisible}, shotHm=${u8Checks.shotHudState?.hitmarkerVisible}`
    );
    assertCheck(
      checkFailures,
      u8Checks.settingsOpened === true &&
        u8Checks.qualityAfterLowClick === 'Low' &&
        u8Checks.qualityModeAfterAutoClick === 'Auto' &&
        u8Checks.qualityAfterAutoClick === 'High' &&
        Math.abs(u8Checks.flashAfterSlider - 0.5) < 0.01 &&
        u8Checks.settingsClosed === true,
      'U8 settings drawer toggles quality (Auto/High/Low) and photosensitivity sliders',
      `open=${u8Checks.settingsOpened}, low=${u8Checks.qualityAfterLowClick}, auto=${u8Checks.qualityModeAfterAutoClick}/${u8Checks.qualityAfterAutoClick}, flash=${u8Checks.flashAfterSlider}, closed=${u8Checks.settingsClosed}`
    );

    // U13 Shift Surge assertions
    assertCheck(
      checkFailures,
      u13Checks.tsImmediate === 0 &&
        u13Checks.tsFrame1 === 0 &&
        u13Checks.tsFrame2 === 0 &&
        Math.abs(u13Checks.tsFrame3 - 0.35) < 0.02 &&
        u13Checks.tsAt015 > 0.35 &&
        u13Checks.tsAt015 < 1.0 &&
        u13Checks.tsAt040 === 1.0,
      'U13 shift hitstop (3 frames at 0) then 0.35x ramping to 1.0 within 0.4 s',
      `imm=${u13Checks.tsImmediate}, f1=${u13Checks.tsFrame1}, f2=${u13Checks.tsFrame2}, f3=${u13Checks.tsFrame3}, t0.15=${u13Checks.tsAt015}, t0.40=${u13Checks.tsAt040}`
    );
    assertCheck(
      checkFailures,
      u13Checks.maxShiftFov >= 5.0 &&
        u13Checks.maxShiftFov <= 7.0 &&
        Math.abs(u13Checks.fovAt040) < 0.1,
      'U13 FOV punch peaks (~+6 deg) and returns within 0.4 s',
      `max=${u13Checks.maxShiftFov}, min=${u13Checks.minShiftFov}, at0.40=${u13Checks.fovAt040}`
    );
    assertCheck(
      checkFailures,
      u13Checks.shockStart === 0 &&
        u13Checks.shockMid > 0.2 &&
        u13Checks.shockMid < 0.9 &&
        u13Checks.shockMax >= 0.98 &&
        u13ShotMeta.shiftFx.shockwaveProgress > 0.3 &&
        u13ShotMeta.shiftFx.surgeIntensity > 0.5,
      'U13 shockwave uniform runs 0 -> 1 and mid-surge shot captures ring + ticks',
      `start=${u13Checks.shockStart}, mid=${u13Checks.shockMid}, max=${u13Checks.shockMax}, shotFx=${JSON.stringify(u13ShotMeta.shiftFx)}`
    );
    assertCheck(
      checkFailures,
      u13Checks.audioAfterSurge.ambThenLoaded === true &&
        u13Checks.audioAtHitstop.worldLowpassHz <= 950 &&
        Math.abs(u13Checks.audioAtHitstop.worldPlaybackRate - 0.85) < 0.02 &&
        u13Checks.audioAfterSurge.worldLowpassHz >= 19500 &&
        Math.abs(u13Checks.audioAfterSurge.worldPlaybackRate - 1.0) < 0.01 &&
        u13Checks.audioAfterSurge.surgeExitTockCount > u13Checks.audioBefore.surgeExitTockCount &&
        u13Checks.audioAfterSurge.lockoutTickCount > u13Checks.audioBefore.lockoutTickCount,
      'U13 ambience loops loaded, world bus lowpass/pitch follow timeScale, and exit/lockout cues fire',
      `hitstop=${JSON.stringify({ lp: u13Checks.audioAtHitstop.worldLowpassHz, rate: u13Checks.audioAtHitstop.worldPlaybackRate })}, after=${JSON.stringify({ ambThen: u13Checks.audioAfterSurge.ambThenLoaded, ambNow: u13Checks.audioAfterSurge.ambNowLoaded, lp: u13Checks.audioAfterSurge.worldLowpassHz, rate: u13Checks.audioAfterSurge.worldPlaybackRate, tocks: u13Checks.audioAfterSurge.surgeExitTockCount, ticks: u13Checks.audioAfterSurge.lockoutTickCount })}`
    );
    const shiftVibOk =
      u13Checks.shiftVibrateCalls.length >= 1 &&
      JSON.stringify(u13Checks.shiftVibrateCalls[0]) === '[18,30,40]';
    const denyVibOk =
      u13Checks.denyVibrateCalls.length >= 1 &&
      JSON.stringify(u13Checks.denyVibrateCalls[0]) === '[10,20,10,20,10]';
    const shiftRumbleOk =
      u13Checks.shiftRumbleCalls.length >= 1 &&
      u13Checks.shiftRumbleCalls[0].type === 'dual-rumble' &&
      u13Checks.shiftRumbleCalls[0].params.duration === 140 &&
      Math.abs(u13Checks.shiftRumbleCalls[0].params.strongMagnitude - 0.7) < 0.01 &&
      Math.abs(u13Checks.shiftRumbleCalls[0].params.weakMagnitude - 0.4) < 0.01;
    const denyRumbleOk =
      u13Checks.denyRumbleCalls.length >= 1 &&
      u13Checks.denyRumbleCalls[0].type === 'dual-rumble';
    assertCheck(
      checkFailures,
      shiftVibOk &&
        denyVibOk &&
        shiftRumbleOk &&
        denyRumbleOk &&
        Math.abs(u13Checks.shakeAfterSlider - 0.4) < 0.01 &&
        u13Checks.hapticsAfterOff === false &&
        u13Checks.vibrateCountWhenOff === 0 &&
        u13Checks.rumbleCountWhenOff === 0,
      'U13 haptics (vibrate + gamepad dual-rumble) on shift & denial, plus Screen shake and Haptics settings',
      `shiftVib=${JSON.stringify(u13Checks.shiftVibrateCalls)}, denyVib=${JSON.stringify(u13Checks.denyVibrateCalls)}, shiftRumble=${JSON.stringify(u13Checks.shiftRumbleCalls)}, denyRumble=${JSON.stringify(u13Checks.denyRumbleCalls)}, shake=${u13Checks.shakeAfterSlider}, offCounts=${u13Checks.vibrateCountWhenOff}/${u13Checks.rumbleCountWhenOff}`
    );
    assertCheck(
      checkFailures,
      u13Checks.programsAfter20 === u13Checks.programsBefore20,
      'U13 program count flat across 20 rapid shifts',
      `programs ${u13Checks.programsBefore20} -> ${u13Checks.programsAfter20}`
    );

    // U9 Source-style movement assertions on real Merrow geometry
    assertCheck(
      checkFailures,
      checks.walk.end.horizSpeed >= 5.2 &&
        checks.walk.end.horizSpeed <= 5.6 &&
        checks.walkRamp.end.horizSpeed >= 4.8 &&
        checks.walkStop.end.horizSpeed < 0.05 &&
        typeof checks.walkDebug?.speed === 'number' &&
        checks.walkDebug?.grounded === true &&
        checks.walkDebug?.sliding === false &&
        typeof checks.walkDebug?.coyote === 'number' &&
        typeof checks.walkDebug?.buffered === 'number',
      'U9 walk speed, responsiveness, and __sh.player.debug',
      `walk=${checks.walk.end.horizSpeed}, ramp=${checks.walkRamp.end.horizSpeed}, stop=${checks.walkStop.end.horizSpeed}, debug=${JSON.stringify(checks.walkDebug)}`
    );
    assertCheck(
      checkFailures,
      checks.sprint.end.horizSpeed >= 8.5 && checks.sprint.end.horizSpeed <= 9.1,
      'U9 sprint speed',
      `expected 8.5..9.1 m/s, got ${checks.sprint.end.horizSpeed}`
    );
    const maxAllowedSpeedCap = 8.8 * 1.35 + 0.05;
    assertCheck(
      checkFailures,
      checks.slideStart.end.sliding === true &&
        checks.slideDebug?.sliding === true &&
        checks.slideStart.maxHorizSpeed >= 10.5 &&
        checks.slideStart.maxHorizSpeed <= maxAllowedSpeedCap &&
        checks.slideTail.end.horizSpeed < checks.slideStart.maxHorizSpeed - 3.0 &&
        checks.slideFinish.end.sliding === false &&
        checks.deferredSlideSim.maxHorizSpeed >= 10.5 &&
        checks.crouchMid.end.eyeHeight < 1.55 &&
        checks.crouchMid.end.eyeHeight > 1.0 &&
        checks.crouchSettled.end.eyeHeight <= 1.02,
      'U9 slide boost then decay, deferred air-crouch slide, and smooth crouch eye height',
      `slidePeak=${checks.slideStart.maxHorizSpeed}, tail=${checks.slideTail.end.horizSpeed}, finishSliding=${checks.slideFinish.end.sliding}, deferredPeak=${checks.deferredSlideSim.maxHorizSpeed}, eye=${checks.crouchMid.end.eyeHeight}->${checks.crouchSettled.end.eyeHeight}`
    );
    assertCheck(
      checkFailures,
      checks.jump.maxY >= 1.0 &&
        checks.jump.maxY <= 1.25 &&
        checks.jump.end.grounded &&
        checks.jumpLandSnap.end.dipTarget > 0.2,
      'U9 jump height (1.0..1.25 m) and landing impact camera dip',
      `maxY=${checks.jump.maxY}, grounded=${checks.jump.end.grounded}, dipTarget=${checks.jumpLandSnap.end.dipTarget}`
    );
    assertCheck(
      checkFailures,
      checks.bufferedJump.bufferedAtPress > 0.05 &&
        checks.bufferedJump.secondJumpMaxY >= 1.0 &&
        checks.bufferedJump.speedAcrossLandingMin >= checks.bufferedJump.speedBeforeBufferJump - 0.3,
      'U9 buffered jump (0.08 s pre-land) fires without landing-frame friction',
      JSON.stringify(checks.bufferedJump)
    );
    assertCheck(
      checkFailures,
      checks.coyote.leftLedge === true &&
        checks.coyote.coyoteAtEdge > 0.05 &&
        checks.coyote.groundedBeforeCoyoteJump === false &&
        checks.coyote.coyoteBeforeJump > 0 &&
        checks.coyote.maxY >= checks.coyote.yAtEdge + 0.85,
      'U9 coyote jump works 0.06 s after leaving ledge',
      JSON.stringify(checks.coyote)
    );
    assertCheck(
      checkFailures,
      checks.airStrafe.turnRad >= 0.15 &&
        checks.airStrafe.endVz > 1.0 &&
        checks.airStrafe.endZ - checks.airStrafe.startZ > 0.4 &&
        checks.airStrafe.maxHorizSpeed <= maxAllowedSpeedCap &&
        checks.airStrafe.capTestMaxSpeed <= maxAllowedSpeedCap,
      'U9 scripted air strafe curves path and respects speed cap',
      JSON.stringify(checks.airStrafe)
    );
    assertCheck(
      checkFailures,
      checks.stairClimb.steppedUpCount >= 3 && checks.stairClimb.end.y >= 1.2,
      'Merrow stair climb',
      `expected stair step-up >= 1.2 m, got y=${checks.stairClimb.end.y}, steppedUpCount=${checks.stairClimb.steppedUpCount}`
    );

    // U12 Reload & Handling Motion assertions
    assertCheck(
      checkFailures,
      u12Checks.emptyPeakRoll >= 15 &&
        u12Checks.emptyPeakRoll <= 35 &&
        u12Checks.emptyAfterReloading === false &&
        u12Checks.emptyAfterRoll < 0.5 &&
        u12Checks.emptyAmmoBeforeCommit === 0 &&
        u12Checks.emptyAmmoAfterCommit === 30 &&
        u12Checks.emptyMaxArmDeg > 0.2,
      'U12 empty reload peak roll (15..35 deg), <0.5 deg settle, authored beat ammo commit, and left-arm follow-lag',
      JSON.stringify({
        peakRoll: u12Checks.emptyPeakRoll,
        afterRoll: u12Checks.emptyAfterRoll,
        reloading: u12Checks.emptyAfterReloading,
        ammo: `${u12Checks.emptyAmmoBeforeCommit}->${u12Checks.emptyAmmoAfterCommit}`,
        leftArmDeg: u12Checks.emptyMaxArmDeg,
      })
    );
    assertCheck(
      checkFailures,
      u12Checks.tacPeakRoll >= 15 &&
        u12Checks.tacPeakRoll <= 35 &&
        u12Checks.tacAfterReloading === false &&
        u12Checks.tacAfterRoll < 0.5 &&
        u12Checks.tacAmmoBeforeBeat === 24 &&
        u12Checks.tacAmmoAfterBeat === 30 &&
        u12Checks.rollBeforeCancel >= 15 &&
        u12Checks.rollMidCancel > 0.2 &&
        u12Checks.rollMidCancel < u12Checks.rollBeforeCancel &&
        u12Checks.rollAfterCancel < 0.5,
      'U12 tactical reload peak roll (15..35 deg), authored beat commit, <0.5 deg settle, and 0.12 s cancel blend',
      JSON.stringify({
        tacPeakRoll: u12Checks.tacPeakRoll,
        tacAfterRoll: u12Checks.tacAfterRoll,
        tacAmmo: `${u12Checks.tacAmmoBeforeBeat}->${u12Checks.tacAmmoAfterBeat}`,
        cancel: `${u12Checks.rollBeforeCancel}->${u12Checks.rollMidCancel}->${u12Checks.rollAfterCancel}`,
      })
    );
    assertCheck(
      checkFailures,
      u12Checks.audioLoaded.magOut === true &&
        u12Checks.audioLoaded.magIn === true &&
        u12Checks.audioLoaded.bolt === true &&
        u12Checks.emptyFoleyDeltas.magOut >= 1 &&
        u12Checks.emptyFoleyDeltas.magIn >= 1 &&
        u12Checks.emptyFoleyDeltas.bolt >= 1 &&
        u12Checks.tacFoleyDeltas.magOut >= 1 &&
        u12Checks.tacFoleyDeltas.magIn >= 1 &&
        u12Checks.tacFoleyDeltas.bolt === 0,
      'U12 reload foley samples loaded and played on authored beats (bolt only on empty reload)',
      JSON.stringify({
        loaded: u12Checks.audioLoaded,
        emptyDeltas: u12Checks.emptyFoleyDeltas,
        tacDeltas: u12Checks.tacFoleyDeltas,
      })
    );
    const allInspectCancelsOk = Object.values(u12Checks.cancelResults).every(
      (r) => r.wasActive === true && r.activeAfter === false
    );
    assertCheck(
      checkFailures,
      u12Checks.inspectStarted === true &&
        u12Checks.inspectMidActive === true &&
        u12Checks.inspectMidRoll >= 12 &&
        u12Checks.inspectMidYaw >= 15 &&
        u12Checks.inspectEscapementMount === 'L_wrist_03' &&
        u12Checks.inspectImmediateAfterFire.active === false &&
        u12Checks.inspectFireAmmoDropped === true &&
        u12Checks.inspectRollAt010 < 0.5 &&
        allInspectCancelsOk &&
        u12Checks.programsAfter === u12Checks.programsBefore,
      'U12 inspect starts on action, presents gun with Escapement attached, cancels on fire/ADS/sprint/reload/shift within 0.1 s, and 0 program growth',
      JSON.stringify({
        started: u12Checks.inspectStarted,
        mid: {
          active: u12Checks.inspectMidActive,
          roll: u12Checks.inspectMidRoll,
          yaw: u12Checks.inspectMidYaw,
          mount: u12Checks.inspectEscapementMount,
        },
        fireCancel: u12Checks.inspectImmediateAfterFire,
        rollAt010: u12Checks.inspectRollAt010,
        cancelResults: u12Checks.cancelResults,
        programs: `${u12Checks.programsBefore}->${u12Checks.programsAfter}`,
      })
    );

    console.log('SECOND HAND verify summary (U12 Reload/Handling, U13 Shift Surge, HUD, Settings & Combat Verification):');
    console.log(
      `  U12 Handling:   emptyPeak=${u12Checks.emptyPeakRoll}deg->${u12Checks.emptyAfterRoll}deg (ammo ${u12Checks.emptyAmmoBeforeCommit}->${u12Checks.emptyAmmoAfterCommit}, armLag=${u12Checks.emptyMaxArmDeg}deg), tacPeak=${u12Checks.tacPeakRoll}deg->${u12Checks.tacAfterRoll}deg (cancel ${u12Checks.rollBeforeCancel}->${u12Checks.rollMidCancel}->${u12Checks.rollAfterCancel}), foley=empty(${u12Checks.emptyFoleyDeltas.magOut}/${u12Checks.emptyFoleyDeltas.magIn}/${u12Checks.emptyFoleyDeltas.bolt})/tac(${u12Checks.tacFoleyDeltas.magOut}/${u12Checks.tacFoleyDeltas.magIn}/${u12Checks.tacFoleyDeltas.bolt}), inspect=mid(roll ${u12Checks.inspectMidRoll}deg, yaw ${u12Checks.inspectMidYaw}deg)->fireCancel(${u12Checks.inspectRollAt010}deg@0.1s), strip=${SHOT_U12_RELOAD_STRIP}`
    );
    console.log(
      `  U13 Surge:      timeScale=${u13Checks.tsImmediate}/${u13Checks.tsFrame1}/${u13Checks.tsFrame2}->${u13Checks.tsFrame3}->${u13Checks.tsAt015}->${u13Checks.tsAt040}, fovPeak=+${u13Checks.maxShiftFov.toFixed(2)}deg->${u13Checks.fovAt040.toFixed(2)}deg, shockwave=${u13Checks.shockStart}->${u13Checks.shockMid}->${u13Checks.shockMax}, worldAudio=${u13Checks.audioAtHitstop.worldLowpassHz}Hz@${u13Checks.audioAtHitstop.worldPlaybackRate}x->${u13Checks.audioAfterSurge.worldLowpassHz}Hz@${u13Checks.audioAfterSurge.worldPlaybackRate}x, ambLoaded=${u13Checks.audioAfterSurge.ambThenLoaded}/${u13Checks.audioAfterSurge.ambNowLoaded}, haptics=shift(${shiftVibOk}/${shiftRumbleOk})/deny(${denyVibOk}/${denyRumbleOk}), programs=${u13Checks.programsBefore20}->${u13Checks.programsAfter20}, shot=${SHOT_U13_SURGE}`
    );
    console.log(
      `  U8 HUD:         timeline=${u8Checks.thenTag}->${u8Checks.nowTag}, ammo=${u8Checks.ammoBefore}->${u8Checks.ammoAfter3}->${u8Checks.ammoEmpty} (${u8Checks.reloadPromptText}), hp=${u8Checks.healthBefore}->${u8Checks.healthAfter30}, hitmarker=${u8Checks.hitmarkerVisibleOnHit}/kill=${u8Checks.killmarkerVisible}, areaClear=${u8Checks.areaClearVisible}, death=${u8Checks.deathScreenVisible}->${u8Checks.deathScreenAfterRespawn}, denyVig=${u8Checks.denyVigOpacity}, shot=${SHOT_U8_HUD}`
    );
    console.log(
      `  U7b Enemies:    total=${u7bSetup.enemyCount} (NOW=${u7bSetup.nowCount}, THEN=${u7bSetup.thenCount}), ${u7bSetup.initialState}->${u7bSetup.alertState}->${u7bSetup.telegraphSnap?.state} (telegraph=${u7bSetup.telegraphSnap?.telegraphActive}, shotsBefore=${u7bSetup.telegraphSnap?.shotsFired}), killed=${u7bChecks.killedEnemy?.state}, programs ${u7bSetup.programsBefore}->${u7bChecks.programsAfter}`
    );
    console.log(
      `  U7b Health:     hp=${u7bChecks.healthStart}->${u7bChecks.healthAfterEnemyFire} (shiftAway=${u7bChecks.healthAfterShiftAway})->regen=${u7bChecks.healthAfterRegen}->${u7bChecks.healthAfterFullRegen}, death->respawn=${u7bChecks.postRespawnPlayer.health} HP / ${u7bChecks.postRespawnWeapon.ammo}/${u7bChecks.postRespawnWeapon.reserve}`
    );
    console.log(
      `  Soldiers:       ${soldierChecks.models.filter((m) => m.model === 'skinned').length}/${soldierChecks.models.length} skinned, telegraph=${soldierChecks.telegraphClip}, shots=${soldierShots.map((sh) => sh.clip).join('/')}, flinch=${soldierChecks.flinchClip}, death=${soldierChecks.dead?.clip}${soldierChecks.dead?.finished ? ' (clamped)' : ''}, programs ${soldierChecks.programsBefore}->${soldierChecks.programsAfter}`
    );
    console.log(
      `  U7b Weapon/SFX: states=${u7bChecks.idleWeaponState}/${u7bChecks.reloadingWeaponState}/${u7bChecks.afterSprintCancelWeapon.state}/${u7bChecks.afterFireCancelWeapon.state}, tacCancelAmmo=${u7bChecks.afterSprintCancelWeapon.ammo}, recoil10Det=${recoilDeterministic}, gunSample=${u7bChecks.audioState.gunSampleDuration}s (voices=${u7bChecks.audioState.gunSampleVoiceCount}, max=${u7bChecks.audioState.maxActiveGunVoices}), shots=${SHOT_U7_TELEGRAPH}, ${SHOT_U7_COMBAT}`
    );
    console.log(
      `  U7a Combat:     30->${u7aChecks.after30.ammo} rounds, dryClick=${u7aChecks.afterDryPress.dryFireCount}, emptyReload=${u7aChecks.reloadBeforeBeat.ammo}->${u7aChecks.reloadAfterBeat.ammo}/${u7aChecks.reloadAfterBeat.reserve}, tacReload=${u7aChecks.tacBeforeBeat.ammo}->${u7aChecks.tacAfterBeat.ammo}/${u7aChecks.tacAfterBeat.reserve}, targets(THEN=${u7aChecks.thenTargetAfterHit.down}->${u7aChecks.thenTargetAfterReset.down}, NOW=${u7aChecks.nowTargetAfterHit.down}), programs ${u7aChecks.programsBefore}->${u7aChecks.programsAfter}`
    );
    console.log(`  URL:            ${targetUrl}`);
    console.log(
      `  U6 Shots:       ${SHOT_U6_CLOSE}, ${SHOT_U6_HIP}, ${SHOT_U6_RELOAD_10}, ${SHOT_U6_RELOAD_17}, ${SHOT_U6_DENY}`
    );
    console.log(
      `  U6b Shots:      ${SHOT_U6B_IDLE}, ${SHOT_U6B_WRIST}, ${SHOT_U6B_SHIFT}, ${SHOT_U6B_RELOAD_10}, ${SHOT_U6B_RELOAD_17}`
    );
    console.log(
      `  U6 Escapement:  mount=${u6Checks.initial.mountedTo}, NOW=${u6Checks.afterShiftNowImmediate.ringColor} (fill ${u6Checks.afterShiftNowImmediate.lockoutFill}->${u6Checks.midLockoutNow.lockoutFill}->${u6Checks.settledNow.lockoutFill}), hand=${u6Checks.initial.handAngleDeg}->${u6Checks.settledNow.handAngleDeg}->${u6Checks.settledThen.handAngleDeg} deg, deny=${u6Checks.duringDeny.ringColor} (jolt=${u6Checks.duringDeny.denyJoltAmp}), programs ${u6Checks.programsBefore}->${u6Checks.programsAfter}`
    );
    console.log(
      `  U5b Shots:      ${SHOT_U5B_IDLE}, ${SHOT_U5B_ADS}, ${SHOT_U5B_SPRINT}, ${SHOT_U5B_RELOAD_EMPTY_04}, ${SHOT_U5B_RELOAD_10}, ${SHOT_U5B_RELOAD_EMPTY_17}, ${SHOT_U5B_RELOAD_TAC_08}`
    );
    console.log(
      `  U5 Clips:       ${Object.entries(u5Checks.clips).map(([k, v]) => `${k}(${v.duration}s)`).join(', ')}`
    );
    console.log(
      `  U5 Reload:      empty=[${u5Checks.emptyBeats.map((b) => `${b.event}@${b.actionTime}s`).join(', ')}], tac=[${u5Checks.tacBeats.map((b) => `${b.event}@${b.actionTime}s`).join(', ')}]`
    );
    console.log(
      `  U5 Shift/Can:   reloadTime ${u5Checks.beforeShiftReload.time}s -> ${u5Checks.afterShiftReload.time}s (kick=${u5Checks.afterShiftReload.shiftKick}), preCancel=${u5Checks.preCommitCancel.lastCancelResult?.cancelled}, postKeep=${u5Checks.postCommitCancel.lastCancelResult?.ammoKept}`
    );
    console.log(`  Quality:        ${bootState.quality} (GTAO=${bootState.render.gtaoEnabled}, SMAA=${bootState.render.smaaEnabled})`);
    console.log(`  Warmup:         ${bootState.warmup?.totalMs ?? 'n/a'} ms (${bootState.warmup?.programs ?? 0} programs)`);
    console.log(
      `  U4 20x shifts:  ok=${u4Checks.rapidAllOk}, programs ${u4Checks.programsBefore20} -> ${u4Checks.programsAfter20} -> ${u4Checks.programsAfterDeny} (delta 0)`
    );
    console.log(
      `  U4 latency:     sim frame=${u4Checks.sameFrameShift} (0 frames), rAF KeyQ frame=${rafKeyShift.lastShiftFrame} (${rafKeyShift.shiftState.lastShiftLatencyFrames} frames)`
    );
    console.log(
      `  U4 mid-sweep:   progress=${u4Shots.midSweepFx.sweepProgress}, intensity=${u4Shots.midSweepFx.sweepIntensity}, flash=${u4Shots.midSweepFx.flash}, fovPunch=+${u4Shots.midSweepPlayer.shiftFovView} deg`
    );
    console.log(
      `  U4 clearance:   pushOut=${u4Checks.pushOutRes.pushDist} m, deny=${u4Checks.denyRes.blockingBoxId} (lockout=${u4Checks.denyRes.lockout}s, wire=${u4Checks.denyRes.wireframeDuration}s)`
    );
    console.log(
      `  U4 audio:       state=${u4Checks.audioState.contextState}, shifts=${u4Checks.audioState.shiftSoundCount}, denies=${u4Checks.audioState.denySoundCount}, sample=${u4Checks.audioState.shiftSampleDuration}s, voices=${u4Checks.audioState.shiftSampleVoiceCount} (max=${u4Checks.audioState.maxActiveShiftVoices}), filter=${u4Checks.audioState.lastShiftFilterHz}Hz`
    );
    console.log(`  Merrow meshes:  ${bootState.level?.stats?.mergedMeshCount} merged + ${bootState.level?.stats?.signMeshCount} signage`);
    console.log(`  Collision:      THEN ${bootState.level?.stats?.thenBoxCount} AABBs, NOW ${bootState.level?.stats?.nowBoxCount} AABBs`);
    console.log(`  Render THEN:    ${thenRender.calls} calls, ${thenRender.triangles} tris, ${thenRender.programs} programs`);
    console.log(`  Render NOW:     ${nowRender.calls} calls, ${nowRender.triangles} tris, ${nowRender.programs} programs`);
    console.log(`  Lights:         dir=${bootState.lights?.directional}, hemi=${bootState.lights?.hemisphere}, point=${bootState.lights?.point}`);
    console.log(
      `  Denial spots:   ${checks.denialResults.map((d) => `${d.id}(THEN:${d.thenClear.ok},NOW:${d.nowClear.ok}/${d.nowClear.blockingBoxId})`).join(', ')}`
    );
    console.log(
      `  U9 Movement:    walk=${checks.walk.end.horizSpeed} m/s (ramp=${checks.walkRamp.end.horizSpeed}, stop=${checks.walkStop.end.horizSpeed}), sprint=${checks.sprint.end.horizSpeed} m/s, slide=${checks.slideStart.maxHorizSpeed}->${checks.slideTail.end.horizSpeed} m/s (deferred=${checks.deferredSlideSim.maxHorizSpeed}), jump=${checks.jump.maxY} m (dip=${checks.jumpLandSnap.end.dipTarget}), bufJump=${checks.bufferedJump.secondJumpMaxY} m (landSpd=${checks.bufferedJump.speedAcrossLandingMin}), coyote=${checks.coyote.maxY} m, airStrafe=turn ${checks.airStrafe.turnRad} rad / peak ${checks.airStrafe.maxHorizSpeed} / cap ${checks.airStrafe.capTestMaxSpeed} m/s, stairsY=${checks.stairClimb.end.y} m`
    );
    console.log(`  Checks failed:  ${checkFailures.length}`);
    console.log(`  Console errors: ${consoleErrors.length}`);
    console.log(`  Page errors:    ${pageErrors.length}`);
    console.log(`  Failed reqs:    ${failedRequests.length}`);

    if (checkFailures.length > 0) {
      console.error('Verification check failures:\n' + checkFailures.map((e) => `  - ${e}`).join('\n'));
    }
    if (consoleErrors.length > 0) {
      console.error('Console errors:\n' + consoleErrors.map((e) => `  - ${e}`).join('\n'));
    }
    if (pageErrors.length > 0) {
      console.error('Page errors:\n' + pageErrors.map((e) => `  - ${e}`).join('\n'));
    }
    if (failedRequests.length > 0) {
      console.error('Failed requests:\n' + failedRequests.map((e) => `  - ${e}`).join('\n'));
    }

    if (
      checkFailures.length > 0 ||
      consoleErrors.length > 0 ||
      pageErrors.length > 0 ||
      failedRequests.length > 0
    ) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close();
    if (preview) preview.stop();
  }
}

main().catch((err) => {
  console.error('Verify harness failed:', err);
  process.exit(1);
});
