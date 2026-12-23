// Scripted playtest bot for Map 1: "The Sealing" (grows section by section).
// Currently plays:
// - Section 1: NOW ration corridor cold open, two ASF groups, cornered at the bulkhead (seal-ration.png)
// - Section 2: First shift into THEN sunlit stone arcade -> market street exit (seal-arcade.png)
// - Section 3: THEN market fight, NOW flank passage, east gate to scrubber halls (seal-market.png)
// Verifies real input, checkpoints, death respawn, shift gate/unlock, surge, THEN market bed,
// guidance marker, mid-wall shift denial, safe landing check, 0 shader growth, and Low-tier draw calls.

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { S1_COVER_POINTS } from '../src/world/sealing/rationCorridor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = '/workspace/second-hand-shots';
const SHOT_S1 = path.join(SHOTS_DIR, 'seal-ration.png');
const SHOT_S2 = path.join(SHOTS_DIR, 'seal-arcade.png');
const SHOT_S3 = path.join(SHOTS_DIR, 'seal-market.png');

const CHROME_PATH = '/usr/bin/google-chrome';
const CHROME_ARGS = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required',
];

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
  const child = spawn(
    viteBin,
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'],
    { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  return {
    child,
    stop() {
      if (!child.killed) child.kill('SIGTERM');
    },
  };
}

function assertCheck(failures, ok, label, detail) {
  if (!ok) {
    failures.push(`${label}: ${detail}`);
  }
  console.log(ok ? 'PASS' : 'FAIL', label, detail ? `(${detail})` : '');
}

async function waitReady(page) {
  await page.waitForFunction(() => Boolean(window.__sh && window.__sh.ready === true), null, {
    timeout: 120000,
  });
}

async function waitFrames(page, deltaFrames = 3) {
  const start = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
  await page.waitForFunction(
    (target) => (window.__sh?.getState?.()?.telemetry?.frameCount ?? 0) >= target,
    start + deltaFrames,
    { timeout: 180000 }
  );
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });

  const port = await getFreePort();
  const preview = startPreviewServer(port);
  const baseUrl = `http://127.0.0.1:${port}/second-hand/`;
  await waitForHttp(baseUrl);

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const failures = [];

  let browser;
  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: CHROME_ARGS,
    });

    // -----------------------------------------------------------------------
    // Part 1: Full S1 + S2 scripted playtest in 1280x720 + screenshots
    // -----------------------------------------------------------------------
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message || String(err));
    });
    page.on('requestfailed', (req) => {
      failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
    });

    // Clear sessionStorage before boot so S1 starts cleanly at entrance.
    await page.addInitScript(() => {
      try {
        window.sessionStorage.removeItem('sh-sealing-checkpoint');
      } catch {}
    });

    const sealingUrl = `${baseUrl}?test=1&mission=sealing&nocutscenes=1`;
    await page.goto(sealingUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await waitFrames(page, 3);

    const programsStart = await page.evaluate(() => window.__sh.programCount);

    // Cold open boot state: awake in the NOW queue, gun in hand with a full magazine, ASF down the corridor.
    const initState = await page.evaluate(() => ({
      timeline: window.__sh.timeline,
      player: window.__sh.player,
      weapon: window.__sh.weapon,
      mission: window.__sh.mission.state,
      hud: window.__sh.hud,
      asf: window.__sh.enemies.filter((e) => e.id.startsWith('sealing-s1-asf')).map((e) => e.faction),
      plates: window.__sh.targets.list.filter((t) => t.id.startsWith('sealing-s1-target')).map((t) => t.active),
      storedCp: JSON.parse(window.sessionStorage.getItem('sh-sealing-checkpoint') || 'null'),
    }));

    assertCheck(
      failures,
      initState.timeline === 1 &&
        initState.mission?.active === true &&
        initState.mission?.stepId === 'wake' &&
        initState.mission?.escapementUnlocked === false &&
        initState.hud?.objectiveVisible === true &&
        initState.player?.armor === 50 &&
        initState.hud?.armor === 50 &&
        initState.weapon.ammo === 30 &&
        initState.weapon.reserve === 240 &&
        initState.storedCp?.stepId === 'wake',
      'S1 wakes in the NOW ration line with a full magazine, locked Escapement, objective and start checkpoint',
      `tl=${initState.timeline}, step=${initState.mission?.stepId}, ammo=${initState.weapon.ammo}/${initState.weapon.reserve}, obj="${initState.hud?.objective}"`
    );
    assertCheck(
      failures,
      initState.hud.bannerVisible &&
        initState.hud.bannerTitle === 'STASIS BAY' &&
        initState.hud.radioLines >= 1 &&
        initState.hud.waypoint?.x > -23 &&
        /WASD/.test(initState.hud.hint),
      'S1 wake-up beat shows the banner, a radio line, the bulkhead waypoint and the move prompt',
      JSON.stringify({ banner: initState.hud.bannerTitle, radio: initState.hud.radioLines, wp: initState.hud.waypoint, hint: initState.hud.hint })
    );
    assertCheck(
      failures,
      initState.asf.length === 3 &&
        initState.asf.every((f) => f === 'asf') &&
        initState.plates.length === 3 &&
        initState.plates.every((active) => active === false),
      'S1 first contact is three ASF troopers; the range plates stay registered but dormant',
      JSON.stringify({ asf: initState.asf, plates: initState.plates })
    );

    // Real keyboard Q press while locked must be denied with the on-screen message.
    await page.keyboard.down('KeyQ');
    await waitFrames(page, 2);
    await page.keyboard.up('KeyQ');
    await waitFrames(page, 1);

    const afterLockedShift = await page.evaluate(() => ({
      timeline: window.__sh.timeline,
      hud: window.__sh.hud,
      shift: window.__sh.getState().shift,
    }));
    assertCheck(
      failures,
      afterLockedShift.timeline === 1 &&
        afterLockedShift.shift.locked === true &&
        afterLockedShift.hud.denyMessage === 'The Escapement is locked. Fight through to the bulkhead.',
      'S1 gates shift during the raid with the deny message',
      `tl=${afterLockedShift.timeline}, msg="${afterLockedShift.hud.denyMessage}"`
    );

    // Real KeyW gets the player moving down the corridor.
    const xBeforeWalk = await page.evaluate(() => window.__sh.player.x);
    await page.keyboard.down('KeyW');
    await waitFrames(page, 4);
    await page.keyboard.up('KeyW');
    const xAfterRealKeyW = await page.evaluate(() => {
      window.__sh.setPaused(true);
      return window.__sh.player.x;
    });
    assertCheck(
      failures,
      xAfterRealKeyW > xBeforeWalk + 0.15,
      'S1 real KeyW walks away from the wake spot',
      `x ${xBeforeWalk.toFixed(2)}->${xAfterRealKeyW.toFixed(2)}`
    );

    // Scripted competent run through the real command path: turn at a human rate, fire bursts with
    // real spread and hitscan, reload when told to (after the fight, whenever the magazine is not full), walk on. Stops once cornered.
    const run = await page.evaluate(() => {
      const sh = window.__sh;
      const steps = [];
      const hints = {};
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const turn = (a) => Math.max(-0.05, Math.min(0.05, a * 0.25));
      let t = 0;
      const command = () => {
        const p = sh.player;
        const w = sh.weapon;
        const step = sh.mission.state.stepId;
        const foe =
          step === 'wake'
            ? null
            // The second wave is left alone until the corner, so all three must still be there to corner the player.
            : sh.enemies.find((e) => e.id.startsWith('sealing-s1-asf') && (step === 'bulkhead_corner' || !/asf-[346]$/.test(e.id)) && e.state !== 'DEAD' && e.hasLineOfSight);
        if (w.reloading) return foe ? { moveX: Math.sin(t * 3) } : {};
        if (w.ammo <= 5 || (!foe && step === 'push_through' && w.ammo < 30)) return { reload: true, reloadPressed: true };
        if (!foe) {
          // Waypoints round the hall dogleg and the kiosk to the atrium exit, then the bulkhead.
          const [goalX, goalZ] =
            p.x < -63.6 && p.z < 2.8 ? (p.x < -64.6 ? [-64.4, 0] : [-64.2, 3.8])
              : p.x < -61 ? [-60, 3.8]
                : p.x < -48 ? [-47, -2.5]
                  : p.x < -42.5 ? [-42, -2.5]
                    : p.x < -31 ? [-30, 0]
                      : p.x < -28.3 ? [-27.5, 0] : [-21, 0];
          const yawErr = wrap(Math.atan2(-(goalX - p.x), -(goalZ - p.z)) - p.yaw);
          return { lookX: -turn(yawErr), lookY: turn(p.pitch), moveZ: Math.abs(yawErr) < 0.6 ? 1 : 0 };
        }
        const dx = foe.aimPoint.x - p.x;
        const dz = foe.aimPoint.z - p.z;
        const yawErr = wrap(Math.atan2(-dx, -dz) - p.yaw);
        const pitchErr = Math.atan2(foe.aimPoint.y - (p.y + 1.64), Math.hypot(dx, dz)) - p.pitch;
        const fire = Math.abs(yawErr) < 0.03 && t % 0.9 < 0.4;
        return { lookX: -turn(yawErr), lookY: -turn(pitchErr), fire, firePressed: fire };
      };
      while (t < 60) {
        const m = sh.mission.state;
        if (steps[steps.length - 1] !== m.stepId) steps.push(m.stepId);
        const hint = sh.hud.hint;
        if (hint) (hints[m.stepId] ||= []).includes(hint) || hints[m.stepId].push(hint);
        if (m.stepId === 'bulkhead_corner' || sh.player.dead) break;
        sh.simulate(command, 1 / 60, 1 / 60, { renderNow: false });
        t += 1 / 60;
      }
      return { steps, hints, t, dead: sh.player.dead, hp: sh.player.health, x: sh.player.x, kills: sh.weapon.kills, reloads: sh.weapon.reloadCount, mission: sh.mission.state, stored: sh.mission.state.checkpoint };
    });
    const hintText = (step) => (run.hints[step] || []).join(' | ');
    assertCheck(
      failures,
      !run.dead &&
        run.steps.join() === 'wake,ration_contact,push_through,bulkhead_corner' &&
        run.kills >= 2 &&
        run.reloads >= 1 &&
        run.mission.sideDoorOpen === true &&
        run.mission.pushRemaining === 3 &&
        run.stored?.checkpointNumber === 1,
      'S1 scripted run breaks the first contact with real hitscan, reloads, and is cornered by the side door breach (checkpoint 1)',
      JSON.stringify({ steps: run.steps, t: Number(run.t.toFixed(1)), hp: run.hp, x: run.x, kills: run.kills, reloads: run.reloads, push: run.mission.pushRemaining, cp: run.stored?.checkpointNumber })
    );
    assertCheck(
      failures,
      /fire/.test(hintText('ration_contact')) && /reload/.test(hintText('ration_contact') + hintText('push_through')),
      'S1 fire and reload prompts appear when they matter',
      JSON.stringify(run.hints)
    );

    // Cornered, but the Escapement is still cycling: a real KeyQ is denied.
    await page.evaluate(() => window.__sh.setPaused(false));
    await page.keyboard.down('KeyQ');
    await waitFrames(page, 2);
    await page.keyboard.up('KeyQ');
    const cornerLocked = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      return { timeline: sh.timeline, step: sh.mission.state.stepId, msg: sh.hud.denyMessage, locked: sh.getState().shift.locked };
    });
    assertCheck(
      failures,
      cornerLocked.timeline === 1 &&
        cornerLocked.step === 'bulkhead_corner' &&
        cornerLocked.locked === true &&
        /cycling/.test(cornerLocked.msg),
      'S1 shift is still locked when the final push arrives',
      JSON.stringify(cornerLocked)
    );

    // Back up against the solid bulkhead until it unlocks, with the push still alive.
    const afterBulkhead = await page.evaluate(() => {
      const sh = window.__sh;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      for (let i = 0; i < 60 * 5 && sh.mission.state.stepId === 'bulkhead_corner'; i++) {
        sh.simulate({ lookX: wrap(sh.player.yaw + Math.PI / 2) * 0.2, moveZ: 1 }, 1 / 60, 1 / 60, { renderNow: false });
      }
      sh.simulate({ moveZ: 1 }, 0.1, 1 / 60, { renderNow: false });
      return {
        x: sh.player.x,
        dead: sh.player.dead,
        timeline: sh.timeline,
        mission: sh.mission.state,
        hud: sh.hud,
        storedCp: JSON.parse(window.sessionStorage.getItem('sh-sealing-checkpoint') || 'null'),
      };
    });

    assertCheck(
      failures,
      !afterBulkhead.dead &&
        afterBulkhead.x > -21.6 &&
        afterBulkhead.x < -20.2 &&
        afterBulkhead.mission.stepId === 'first_shift' &&
        afterBulkhead.mission.escapementUnlocked === true &&
        afterBulkhead.mission.pushRemaining === 3 &&
        afterBulkhead.hud.objective === 'Shift. The wall is a door in 2411.' &&
        afterBulkhead.hud.hint === 'Press Q to SHIFT' &&
        afterBulkhead.storedCp?.stepId === 'first_shift' &&
        afterBulkhead.storedCp?.checkpointNumber === 1 &&
        afterBulkhead.storedCp?.escapementUnlocked === true,
      'S1->S2: NOW bulkhead blocks the way, the Escapement unlocks with the SHIFT prompt, and checkpoint 1 is saved',
      `x=${afterBulkhead.x.toFixed(2)}, step=${afterBulkhead.mission.stepId}, hint="${afterBulkhead.hud.hint}", obj="${afterBulkhead.hud.objective}"`
    );

    // -----------------------------------------------------------------------
    // Section 2: First Shift through THEN Stone Arcade into Merrow Market Street
    // -----------------------------------------------------------------------
    // Press real KeyQ at the bulkhead: existing surge plays, THEN bed crossfades in,
    // guidance marker points through the open arcade, and safe landing check passes.
    await page.evaluate(() => {
      window.__sh.setPaused(false);
    });
    await page.keyboard.press('KeyQ');
    await page.waitForFunction(() => window.__sh.timeline === 0, null, { timeout: 60000 });

    const rightAfterFirstShift = await page.evaluate(() => {
      const sh = window.__sh;
      const st = sh.getState();
      const landing = sh.testClearance(0, sh.player.x, sh.player.y, sh.player.z, 0.01);
      return {
        timeline: sh.timeline,
        player: sh.player,
        mission: sh.mission.state,
        hud: sh.hud,
        shift: st.shift,
        timeScale: st.timeScale,
        audio: st.audio,
        landing,
      };
    });
    assertCheck(
      failures,
      rightAfterFirstShift.mission.openSeconds > 3 && rightAfterFirstShift.mission.openSeconds < 45,
      'Cold open from waking to the first shift stays under 45 s of mission time for a competent run',
      `${rightAfterFirstShift.mission.openSeconds} s`
    );

    // Wait a couple frames so the 25 ms equal-power THEN ambience crossfade completes cleanly.
    await waitFrames(page, 3);
    const afterBedCrossfade = await page.evaluate(() => window.__sh.getState().audio);

    assertCheck(
      failures,
      rightAfterFirstShift.timeline === 0 &&
        rightAfterFirstShift.mission.stepId === 'cross_arcade' &&
        rightAfterFirstShift.mission.firstShiftDone === true &&
        rightAfterFirstShift.mission.guidanceActive === true &&
        rightAfterFirstShift.shift.surgeActive === true &&
        rightAfterFirstShift.landing?.ok === true &&
        afterBedCrossfade.activeTimeline === 0 &&
        afterBedCrossfade.ambThenLoaded === true &&
        Math.abs(afterBedCrossfade.thenBedGain - 0.32) < 0.02, // amb-then bed gain set in PR 44
      'S2 first shift via real KeyQ plays surge, activates THEN market bed, shows arcade guidance marker, and lands safely',
      `tl=${rightAfterFirstShift.timeline}, step=${rightAfterFirstShift.mission.stepId}, guidance=${rightAfterFirstShift.mission.guidanceActive}, surge=${rightAfterFirstShift.shift.surgeActive}, thenBed=${afterBedCrossfade.thenBedGain}, obj="${rightAfterFirstShift.hud.objective}"`
    );

    // Capture seal-arcade.png (1280x720, sunlit THEN stone arcade view looking onto the market street).
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      // Let the 0.5 s shift surge finish so the hero screenshot is crisp and clear while guidance marker is visible.
      sh.simulate({}, 0.65, 1 / 60, { renderNow: false });
      const v = sh.mission.state.spawns.s2.screenshotVantage;
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_S2, type: 'png', timeout: 90000 });

    // Restore live viewmodel and walk into the mid-wall zone (x = -19.3, open in THEN, solid NOW wall -20.44..-18.20).
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.teleport(-21.2, 0.0, 0.0, -Math.PI * 0.5, 0.0);
      sh.simulate({ moveZ: 1 }, 0.36, 1 / 60, { renderNow: false }); // walks cleanly into x ~ -19.3 mid-wall
      sh.setPaused(false);
    });

    const midWallPreShift = await page.evaluate(() => ({
      x: window.__sh.player.x,
      timeline: window.__sh.timeline,
      denyBefore: window.__sh.getState().shift.denyCount,
    }));

    // Press real KeyQ while mid-wall inside the NOW bulkhead/west-seal wall -> MUST deny cleanly!
    await page.keyboard.press('KeyQ');
    await waitFrames(page, 2);

    const midWallPostDeny = await page.evaluate(() => {
      const sh = window.__sh;
      const st = sh.getState();
      return {
        x: sh.player.x,
        timeline: sh.timeline,
        shift: st.shift,
        nowClearance: sh.testClearance(1, sh.player.x, sh.player.y, sh.player.z),
        voidClearance: sh.testClearance(0, -120, 0, 0), // outside floor -> safe landing check rejects
      };
    });

    assertCheck(
      failures,
      midWallPreShift.x > -20.4 &&
        midWallPreShift.x < -18.2 &&
        midWallPostDeny.timeline === 0 &&
        midWallPostDeny.shift.denyCount > midWallPreShift.denyBefore &&
        midWallPostDeny.shift.denialActive === true &&
        midWallPostDeny.nowClearance?.ok === false &&
        midWallPostDeny.voidClearance?.ok === false,
      'S2 mid-wall shift to NOW triggers existing denial logic and safe landing check rejects geometry/void',
      `midX=${midWallPreShift.x.toFixed(2)}, tl=${midWallPostDeny.timeline}, denyCount=${midWallPostDeny.shift.denyCount}, box=${midWallPostDeny.shift.activeBlockingBoxId}, voidOk=${midWallPostDeny.voidClearance?.ok}`
    );

    // Continue walking East with real KeyW through the open THEN stone arcade to the market street exit (x >= -16.2).
    const xBeforeExitWalk = await page.evaluate(() => window.__sh.player.x);
    await page.keyboard.down('KeyW');
    await waitFrames(page, 5);
    await page.keyboard.up('KeyW');
    const xAfterExitKeyW = await page.evaluate(() => window.__sh.player.x);

    const afterArcadeExit = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      // Stop as soon as the step completes: slow frames make the real walk above longer, and a fixed
      // 1.2 s here could overshoot into the next trigger (wave 1).
      for (let i = 0; i < 12 && sh.mission.state.stepId === 'cross_arcade'; i++) {
        sh.simulate({ moveZ: 1 }, 0.1, 1 / 60, { renderNow: false });
      }
      return {
        x: sh.player.x,
        timeline: sh.timeline,
        mission: sh.mission.state,
        hud: sh.hud,
        programsEnd: sh.programCount,
        storedCp: JSON.parse(window.sessionStorage.getItem('sh-sealing-checkpoint') || 'null'),
      };
    });

    assertCheck(
      failures,
      xAfterExitKeyW > xBeforeExitWalk + 0.2 &&
        afterArcadeExit.x >= -16.2 &&
        afterArcadeExit.timeline === 0 &&
        afterArcadeExit.mission.stepId === 'arcade_exited' &&
        afterArcadeExit.mission.sectionComplete === true &&
        afterArcadeExit.mission.guidanceActive === false &&
        afterArcadeExit.storedCp?.stepId === 'arcade_exited' &&
        afterArcadeExit.storedCp?.checkpointNumber === 2 &&
        afterArcadeExit.storedCp?.timeline === 0 &&
        afterArcadeExit.programsEnd === programsStart,
      'S2 player walks through THEN arcade into market street, saves checkpoint 2, clears guidance, with 0 shader growth',
      `x=${xBeforeExitWalk.toFixed(2)}->${xAfterExitKeyW.toFixed(2)}->${afterArcadeExit.x.toFixed(2)}, step=${afterArcadeExit.mission.stepId}, cp=${afterArcadeExit.storedCp?.checkpointNumber}, programs=${programsStart}->${afterArcadeExit.programsEnd}`
    );

    // Verify death respawn at Checkpoint 2 restores player at THEN market street exit at 100 HP.
    const cp2Respawn = await page.evaluate(() => {
      const sh = window.__sh;
      sh.damagePlayer(200);
      sh.simulate({}, 1.35, 1 / 60, { renderNow: false });
      return {
        timeline: sh.timeline,
        player: sh.player,
        mission: sh.mission.state,
      };
    });

    assertCheck(
      failures,
      cp2Respawn.timeline === 0 &&
        cp2Respawn.player.dead === false &&
        cp2Respawn.player.health === 100 &&
        cp2Respawn.player.x >= -16.2 &&
        cp2Respawn.mission.stepId === 'arcade_exited',
      'S2 death respawn returns to checkpoint 2 in THEN market street at 100 HP',
      `tl=${cp2Respawn.timeline}, x=${cp2Respawn.player.x.toFixed(2)}, hp=${cp2Respawn.player.health}, step=${cp2Respawn.mission.stepId}`
    );

    // -----------------------------------------------------------------------
    // Section 3: THEN market fight (two waves, NOW flank passage, east gate, checkpoint 3)
    // -----------------------------------------------------------------------
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      sh.mission.skipTo('arcade_exited', { teleport: true, renderNow: false });
    });
    // Real input: walk east from the arcade mouth into the market until wave 1 triggers.
    await page.evaluate(() => window.__sh.setPaused(false));
    await page.keyboard.down('KeyW');
    await waitFrames(page, 4);
    await page.keyboard.up('KeyW');
    const s3Engage = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      if (sh.mission.state.stepId === 'arcade_exited') {
        sh.simulate({ moveZ: 1 }, 2.5, 1 / 60, { renderNow: false });
      }
      const m = sh.mission.state;
      const live = sh.enemies.filter((e) => e.id.startsWith('sealing-s3-asf') && e.active);
      return { step: m.stepId, w1: m.wave1Remaining, w2: m.wave2Remaining, activeAsf: live.length, obj: sh.hud.objective, tl: sh.timeline };
    });
    assertCheck(
      failures,
      s3Engage.step === 'market_wave1' &&
        s3Engage.tl === 0 &&
        s3Engage.w1 >= 2 &&
        s3Engage.activeAsf === s3Engage.w1 &&
        s3Engage.w2 === 0 &&
        /left/.test(s3Engage.obj),
      'S3 entering the market starts wave 1 only (ASF patrol), wave 2 held back, objective shows remaining count',
      `step=${s3Engage.step}, w1=${s3Engage.w1}, w2=${s3Engage.w2}, active=${s3Engage.activeAsf}, obj="${s3Engage.obj}"`
    );

    // Hero screenshot: THEN market mid fight.
    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.mission.state.spawns.s3.screenshotVantage;
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.setPaused(false);
    });
    await waitFrames(page, 4);
    await page.screenshot({ path: SHOT_S3 });
    await page.evaluate(() => window.__sh.setPaused(true));

    // Flank route: NOW service passage crosses the courtyard wall that is solid in THEN.
    const flank = await page.evaluate(() => {
      const sh = window.__sh;
      const sp = sh.mission.state.spawns.s3;
      return {
        thenMid: sh.testClearance(0, sp.flankMidWall.x, sp.flankMidWall.y, sp.flankMidWall.z),
        nowMid: sh.testClearance(1, sp.flankMidWall.x, sp.flankMidWall.y, sp.flankMidWall.z),
        thenGate: sh.testClearance(0, sp.gateMidWall.x, sp.gateMidWall.y, sp.gateMidWall.z),
        nowGate: sh.testClearance(1, sp.gateMidWall.x, sp.gateMidWall.y, sp.gateMidWall.z),
      };
    });
    assertCheck(
      failures,
      flank.thenMid.ok === false && flank.nowMid.ok === true && flank.thenGate.ok === false && flank.nowGate.ok === true,
      'S3 flank wall and east gate are solid in THEN and open in NOW (per timeline collision)',
      JSON.stringify({ thenMid: flank.thenMid.ok, nowMid: flank.nowMid.ok, thenGate: flank.thenGate.ok, nowGate: flank.nowGate.ok })
    );

    // Real shift into NOW at the passage mouth, walk through, shift back behind the defenders.
    await page.evaluate(() => {
      const sh = window.__sh;
      const sp = sh.mission.state.spawns.s3.flankApproach;
      sh.setTimeline(0);
      sh.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch);
      sh.simulate({}, 0.5, 1 / 60, { renderNow: false });
      sh.setPaused(false);
    });
    await page.keyboard.down('KeyQ');
    await waitFrames(page, 3);
    await page.keyboard.up('KeyQ');
    await waitFrames(page, 3);
    const flankShift = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      const startX = sh.player.x;
      const tl = sh.timeline;
      sh.simulate({ moveZ: 1 }, 1.6, 1 / 60, { renderNow: false });
      return { tl, startX, endX: sh.player.x, endTl: sh.timeline };
    });
    assertCheck(
      failures,
      flankShift.tl === 1 && flankShift.endX > flankShift.startX + 4.5,
      'S3 real KeyQ shift lets the player walk through the THEN-solid wall via the NOW service passage',
      `tl=${flankShift.tl}, x ${flankShift.startX.toFixed(2)} -> ${flankShift.endX.toFixed(2)}`
    );

    // Fight both waves with the hitscan weapon at close range.
    const fightWave = (stepId) =>
      page.evaluate((expected) => {
        const sh = window.__sh;
        sh.setTimeline(0);
        for (let burst = 0; burst < 80; burst++) {
          const live = sh.enemies.filter((e) => e.id.startsWith('sealing-s3-asf') && e.active && e.state !== 'DEAD');
          if (live.length === 0 || sh.mission.state.stepId !== expected) break;
          const t = live[0];
          sh.setPaused(true);
          sh.healPlayer();
          sh.teleport(t.position.x - 3, t.position.y, t.position.z, -Math.PI * 0.5, 0);
          const p = sh.player;
          const dx = t.aimPoint.x - p.x;
          const dy = t.aimPoint.y - (p.y + 1.64);
          const dz = t.aimPoint.z - p.z;
          sh.teleport(p.x, p.y, p.z, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
          sh.fire(2, { spreadScale: 0, renderNow: false });
          sh.simulate({}, 0.1, 1 / 60, { renderNow: false });
        }
        return { mission: sh.mission.state, hp: sh.player.health, dead: sh.player.dead };
      }, stepId);

    const wave1Done = await fightWave('market_wave1');
    assertCheck(
      failures,
      wave1Done.mission.stepId === 'market_wave2' && wave1Done.mission.wave2Remaining >= 2 && /reinforcements/i.test(wave1Done.mission.objective),
      'S3 clearing wave 1 launches the flanking wave 2 and updates the objective line',
      `step=${wave1Done.mission.stepId}, w2=${wave1Done.mission.wave2Remaining}, obj="${wave1Done.mission.objective}"`
    );

    const wave2Done = await fightWave('market_wave2');
    assertCheck(
      failures,
      wave2Done.mission.stepId === 'market_clear' && wave2Done.mission.exitGuideActive === true,
      'S3 clearing wave 2 ends the fight and shows the east gate guide',
      `step=${wave2Done.mission.stepId}, obj="${wave2Done.mission.objective}"`
    );

    // East gate: solid in THEN, shift to NOW at the gate, walk through to the scrubber entrance.
    await page.evaluate(() => {
      const sh = window.__sh;
      const sp = sh.mission.state.spawns.s3.gateApproach;
      sh.setTimeline(0);
      sh.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch);
      sh.simulate({}, 0.5, 1 / 60, { renderNow: false });
      sh.setPaused(false);
    });
    await page.keyboard.down('KeyQ');
    await waitFrames(page, 3);
    await page.keyboard.up('KeyQ');
    await waitFrames(page, 3);
    const gate = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      const tl = sh.timeline;
      // Far enough to enter the vestibule, short of the harbour pump gallery beyond it.
      sh.simulate({ moveZ: 1 }, 1.4, 1 / 60, { renderNow: false });
      return {
        tl,
        x: sh.player.x,
        mission: sh.mission.state,
        stored: JSON.parse(window.sessionStorage.getItem('sh-sealing-checkpoint') || 'null'),
        programsEnd: sh.programCount,
      };
    });
    assertCheck(
      failures,
      gate.tl === 1 && gate.mission.stepId === 'scrubber_entrance' && gate.stored?.stepId === 'scrubber_entrance',
      'S3 shifting through the east gate reaches the scrubber halls entrance and saves checkpoint 3',
      `tl=${gate.tl}, x=${gate.x.toFixed(2)}, step=${gate.mission.stepId}, stored=${gate.stored?.stepId}`
    );
    assertCheck(failures, gate.programsEnd === programsStart, 'S3 adds no shader programs after warmup', `${programsStart} -> ${gate.programsEnd}`);

    // Death during wave 1 respawns at the last checkpoint with the wave reset.
    const s3Respawn = await page.evaluate(() => {
      const sh = window.__sh;
      sh.mission.skipTo('arcade_exited', { teleport: true, renderNow: false });
      sh.mission.skipTo('market_wave1', { teleport: true, renderNow: false });
      sh.fire(2, { renderNow: false });
      sh.damagePlayer(200);
      sh.simulate({}, 1.35, 1 / 60, { renderNow: false });
      return { player: sh.player, mission: sh.mission.state, timeline: sh.timeline };
    });
    assertCheck(
      failures,
      s3Respawn.player.dead === false &&
        s3Respawn.player.health === 100 &&
        s3Respawn.mission.stepId === 'market_wave1' &&
        s3Respawn.mission.wave1Remaining >= 2,
      'S3 death respawns at the market checkpoint with wave 1 reset',
      `step=${s3Respawn.mission.stepId}, w1=${s3Respawn.mission.wave1Remaining}, hp=${s3Respawn.player.health}`
    );

    // Cold open fairness and checkpoints: nobody dies in the first seconds by standing still, death at
    // the start restarts the open, death at the bulkhead brings the final push back.
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.mission.start({ fresh: true });
      sh.simulate({}, 1.3, 1 / 60, { renderNow: false });
      const v = sh.mission.state.spawns.screenshotVantage;
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_S1, type: 'png', timeout: 90000 });

    const openCheck = await page.evaluate(() => {
      const sh = window.__sh;
      const quiet = { renderNow: false };
      const die = () => {
        sh.damagePlayer(400, quiet);
        const died = sh.player.dead;
        sh.simulate({}, 1.35, 1 / 60, quiet);
        const m = sh.mission.state;
        const p = sh.player;
        return { died, dead: p.dead, hp: p.health, armor: p.armor, ammo: sh.weapon.ammo, x: p.x, step: m.stepId, contact: m.contactRemaining, push: m.pushRemaining, door: m.sideDoorOpen };
      };
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.mission.start({ fresh: true });
      sh.healPlayer();
      sh.simulate({}, 5.0, 1 / 60, quiet);
      const still = { dead: sh.player.dead, hp: sh.player.health, step: sh.mission.state.stepId, hint: sh.hud.hint };
      const start = die();
      // Crouch prompt beside the first queue barriers while troopers are up.
      sh.mission.skipTo('ration_contact', quiet);
      sh.fire(1, quiet);
      sh.teleport(-57.4, 0, 3.5, -Math.PI / 2, 0);
      sh.simulate({}, 0.1, 1 / 60, quiet);
      const coverHint = sh.hud.hint;
      sh.simulate({ crouch: true }, 0.1, 1 / 60, quiet);
      const coverHintAfter = sh.hud.hint;
      sh.mission.skipTo('bulkhead_corner', quiet);
      const corner = die();
      return { still, start, corner, coverHint, coverHintAfter, programs: sh.programCount };
    });
    assertCheck(
      failures,
      openCheck.still.dead === false &&
        openCheck.still.step === 'wake' &&
        /WASD/.test(openCheck.still.hint),
      'S1 a player who stands still for 5 s after waking survives and stays on the wake beat (the raid starts at the doorway)',
      JSON.stringify(openCheck.still)
    );
    assertCheck(
      failures,
      /crouch/.test(openCheck.coverHint) && openCheck.coverHintAfter !== openCheck.coverHint,
      'S1 crouch prompt shows beside the queue barrier and goes away once the player crouches',
      JSON.stringify({ before: openCheck.coverHint, after: openCheck.coverHintAfter })
    );
    const respawned = (r) => r.died && !r.dead && r.hp > 60 && r.door === (r.step !== 'wake');
    assertCheck(
      failures,
      respawned(openCheck.start) &&
        openCheck.start.step === 'wake' &&
        openCheck.start.ammo === 30 &&
        openCheck.start.contact === 3 &&
        openCheck.start.push === 0 &&
        openCheck.start.x < -64 &&
        respawned(openCheck.corner) &&
        openCheck.corner.step === 'bulkhead_corner' &&
        openCheck.corner.ammo === 30 &&
        openCheck.corner.contact === 0 &&
        openCheck.corner.push === 3 &&
        openCheck.programs === programsStart,
      'S1 death restarts the open from its checkpoint, or the final push from the bulkhead checkpoint',
      JSON.stringify({ start: openCheck.start, corner: openCheck.corner, programs: openCheck.programs })
    );

    // Open layout: the push group breaches from the mezzanine and reaches the cornered player, the stair
    // is walkable, and the two timelines never let a shift land in a wall or outside a room.
    const flow = await page.evaluate(() => {
      const sh = window.__sh;
      const quiet = { renderNow: false };
      const push = () => sh.enemies.filter((e) => /^sealing-s1-asf-[346]$/.test(e.id));
      sh.mission.skipTo('bulkhead_corner', quiet);
      const pushStartY = push().map((e) => e.position.y);
      let sightAfter = -1;
      for (let t = 0.1; t <= 8 && sightAfter < 0; t += 0.1) {
        sh.healPlayer();
        sh.simulate({}, 0.1, 1 / 60, quiet);
        if (push().some((e) => e.hasLineOfSight)) sightAfter = Number(t.toFixed(1));
      }
      const pushAt = push().map((e) => [e.position.x, e.position.y, e.position.z]);
      sh.mission.skipTo('push_through', quiet);
      sh.killAllEnemies(quiet);
      const climb = (x, z) => {
        sh.teleport(x, 0, z, 0, 0);
        sh.simulate({ moveZ: 1 }, 2.4, 1 / 60, quiet);
        return { x: sh.player.x, y: sh.player.y, z: sh.player.z };
      };
      const stairTop = climb(-60.5, 2.4);
      const stairTopB = climb(-48.5, -8.6);
      // Walk hard into every rail and outer wall from the deck: nothing may drop or leave the room.
      const push8 = (x, z, yaw) => {
        sh.teleport(x, 4, z, yaw, 0);
        sh.simulate({ moveZ: 1 }, 2.0, 1 / 60, quiet);
        return [sh.player.x, sh.player.y, sh.player.z];
      };
      const railed = [
        push8(-41, -17, Math.PI), push8(-59, -7, -Math.PI / 2), push8(-31.5, -11, Math.PI / 2), push8(-58, -5.5, Math.PI),
      ];
      const walls = [
        push8(-45, -17, 0), push8(-60, -17, Math.PI / 2), push8(-31, -17, -Math.PI / 2),
      ];
      const ok = (tl, x, y, z) => sh.testClearance(tl, x, y, z).ok;
      return {
        pushStartY,
        sightAfter,
        pushAt,
        stairTop,
        stairTopB,
        railed,
        walls,
        thenAtrium: ok(0, -36, 0, 0) || ok(0, -55, 0, 10) || ok(0, -41, 4, -22),
        thenDeck: ok(0, -45, 4, -17),
        thenCourt: [ok(0, -22.5, 0, 4.4), ok(0, -22.5, 0, -4.4)],
        nowBeside: [ok(1, -22.5, 0, 6.4), ok(1, -22.5, 0, -6.4)],
      };
    });
    assertCheck(
      failures,
      flow.pushStartY.length === 3 && flow.pushStartY.every((y) => y > 3.8) && flow.sightAfter > 0,
      'S1 push group starts on the mezzanine level and sights the cornered player within 8 s',
      JSON.stringify({ startY: flow.pushStartY, sightAfter: flow.sightAfter, at: flow.pushAt })
    );
    assertCheck(
      failures,
      Math.abs(flow.stairTop.y - 4) < 0.05 && Math.abs(flow.stairTopB.y - 4) < 0.05,
      'S1 both mezzanine stairs are walkable to the deck',
      JSON.stringify([flow.stairTop, flow.stairTopB])
    );
    assertCheck(
      failures,
      [...flow.railed, ...flow.walls].every(([x, y, z]) => y > 3.9 && x > -62 && x < -29 && z > -20 && z < 16),
      'S1 the deck rails hold the player where there is no drop edge, and the outer walls are sealed',
      JSON.stringify({ railed: flow.railed, walls: flow.walls })
    );
    assertCheck(
      failures,
      !flow.thenAtrium && !flow.thenDeck && flow.thenCourt.every(Boolean) && flow.nowBeside.every((v) => !v),
      'S1/S2 shifts are denied from the atrium and from beside the vestibule, and land safely in the court',
      JSON.stringify({ atrium: flow.thenAtrium, deck: flow.thenDeck, court: flow.thenCourt, beside: flow.nowBeside })
    );

    // Atrium fairness: the deck is in the line of fire of the ground cover points (same ray and heights as
    // enemies.js), the cover points are usable, and the breach is telegraphed before the push drops East.
    const atrium = await page.evaluate((coverPoints) => {
      const sh = window.__sh;
      const quiet = { renderNow: false };
      const ids = (re) => sh.enemies.filter((e) => re.test(e.id));
      const sees = (cp, eye) => {
        const o = { x: cp.x, y: 1.56, z: cp.z };
        const d = { x: -48 - o.x, y: 4 + eye * 0.85 - o.y, z: -17 - o.z };
        return !sh.raycast(o, d, Math.hypot(d.x, d.y, d.z) - 0.35);
      };
      sh.mission.skipTo('ration_contact', quiet);
      const standing = coverPoints.filter((cp) => sees(cp, 1.64)).map((cp) => cp.id);
      const crouched = coverPoints.filter((cp) => sees(cp, 0.96)).map((cp) => cp.id);
      const blocked = coverPoints.filter((cp) => {
        const c = sh.testClearance(1, cp.x, cp.y, cp.z, 0.01);
        return !c.ok;
      }).map((cp) => cp.id);

      const aim = (id) => {
        const e = sh.enemies.find((en) => en.id === id);
        const p = sh.player;
        const dx = e.position.x - p.x;
        const dz = e.position.z - p.z;
        const dy = e.position.y + 1.3 - (p.y + 1.64);
        sh.teleport(p.x, p.y, p.z, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
        return e;
      };

      // Live: a player who camps on the deck and opens fire gets shot at from below.
      sh.teleport(-48, 4, -15.6, Math.PI, 0);
      aim('sealing-s1-asf-1');
      sh.fire(1, { spreadScale: 0, renderNow: false });
      for (let t = 0; t < 10; t += 0.1) {
        sh.healPlayer();
        sh.simulate({}, 0.1, 1 / 60, quiet);
      }
      const deckShots = ids(/^sealing-s1-asf-[125]$/).reduce((n, e) => n + e.shotsFired, 0);

      // A trooper hit twice in a row has to reach one of the cover points.
      const coverUsed = [];
      for (const id of ['sealing-s1-asf-1', 'sealing-s1-asf-2']) {
        const at = id.endsWith('1') ? [-44, -3] : [-42, 6];
        sh.mission.skipTo('ration_contact', quiet);
        // From mid room, with a clear line past the east barriers.
        sh.teleport(at[0], 0, at[1], -Math.PI / 2, 0);
        for (let i = 0; i < 3 && aim(id).state !== 'COVER'; i++) sh.fire(1, { spreadScale: 0, renderNow: false });
        for (let t = 0; t < 4; t += 0.1) {
          sh.healPlayer();
          sh.simulate({}, 0.1, 1 / 60, quiet);
          const e = sh.enemies.find((en) => en.id === id);
          const cp = coverPoints.find((c) => Math.hypot(c.x - e.position.x, c.z - e.position.z) < 0.7);
          if (e.state === 'COVER' && cp) {
            coverUsed.push(cp.id);
            break;
          }
        }
      }

      // Breach: warning first, door second, then both troopers leave the deck over its open East edge.
      const warned = () => sh.getState().audio.doorWarningSoundCount;
      sh.mission.skipTo('push_through', quiet);
      const before = { warning: sh.mission.state.breachWarning, sounds: warned() };
      let warnAt = -1;
      let doorAt = -1;
      for (let t = 0; t < 14 && doorAt < 0; t += 0.1) {
        sh.healPlayer();
        sh.simulate({}, 0.1, 1 / 60, quiet);
        const m = sh.mission.state;
        if (warnAt < 0 && m.breachWarning) warnAt = Number(t.toFixed(1));
        if (m.sideDoorOpen) doorAt = Number(t.toFixed(1));
      }
      const sounds = warned() - before.sounds;
      sh.mission.skipTo('bulkhead_corner', quiet);
      const leftDeck = {};
      const landed = {};
      for (let i = 0; i < 900; i++) {
        if (i % 30 === 0) sh.healPlayer();
        sh.simulate({}, 1 / 60, 1 / 60, quiet);
        for (const e of ids(/^sealing-s1-asf-[346]$/)) {
          if (leftDeck[e.id] === undefined && e.position.y < 3.95) leftDeck[e.id] = [e.position.x, e.position.z];
          if (e.position.y < 0.05) landed[e.id] = true;
        }
      }
      return { standing, crouched, blocked, deckShots, coverUsed, before, warnAt, doorAt, sounds, leftDeck, landed };
    }, S1_COVER_POINTS);
    assertCheck(
      failures,
      atrium.standing.length >= 3 &&
        atrium.crouched.length >= 1 &&
        atrium.deckShots > 0,
      'S1 a player at deck centre is in the line of fire of the ground cover points, and the contact troopers do shoot',
      JSON.stringify({ standing: atrium.standing, crouched: atrium.crouched, shots: atrium.deckShots })
    );
    assertCheck(
      failures,
      S1_COVER_POINTS.length === 8 && atrium.blocked.length === 0 && atrium.coverUsed.length === 2,
      'S1 all 8 atrium cover points are clear of solids and wounded contact troopers reach them',
      JSON.stringify({ blocked: atrium.blocked, used: atrium.coverUsed })
    );
    assertCheck(
      failures,
      atrium.before.warning === false &&
        atrium.warnAt >= 0 &&
        atrium.doorAt - atrium.warnAt >= 1.5 &&
        atrium.sounds === 1 &&
        Object.keys(atrium.landed).length === 3 &&
        Object.values(atrium.leftDeck).every(([x, z]) => x > -34.5 && z > -8.6),
      'S1 the mezzanine breach is telegraphed once before the door opens, and all three push troopers drop off the east wing edge',
      JSON.stringify({ warnAt: atrium.warnAt, doorAt: atrium.doorAt, sounds: atrium.sounds, leftDeck: atrium.leftDeck, landed: atrium.landed })
    );

    // Armor pickups: two per fight section in their own timeline, +25 each, back after any restore,
    // and a checkpoint restore tops armor up to at least 50 without lowering it.
    const armorCheck = await page.evaluate(() => {
      const sh = window.__sh;
      const quiet = { renderNow: false };
      const section = (groupId) => sh.pickups.filter((p) => p.groupId === groupId);
      const collect = (stepId, groupId) => {
        sh.mission.skipTo(stepId, { teleport: true, renderNow: false });
        sh.killAllEnemies(quiet);
        sh.setArmor(0);
        for (const p of section(groupId)) {
          sh.teleport(p.x + 0.4, p.y, p.z, 0, 0);
          sh.simulate({}, 0.05, 1 / 60, { renderNow: true });
        }
        return {
          timeline: sh.timeline,
          armor: sh.player.armor,
          plates: section(groupId).map((p) => [p.timeline, p.active, p.taken, p.visible]),
        };
      };
      const restore = (armor) => {
        sh.setArmor(armor);
        sh.mission.resetSection();
        return sh.player.armor;
      };
      const s1 = collect('push_through', 'sealing-s1-armor');
      const restored = { from10: restore(10), from80: restore(80) };
      const backAfterRestore = section('sealing-s1-armor').every((p) => p.active && !p.taken && p.visible);
      const s3 = collect('arcade_exited', 'sealing-s3-armor');
      sh.setArmor(0);
      sh.damagePlayer(200, quiet);
      sh.simulate({}, 1.35, 1 / 60, quiet);
      return {
        s1,
        restored,
        backAfterRestore,
        s3,
        afterDeath: sh.player.armor,
        s3Back: section('sealing-s3-armor').every((p) => p.active && !p.taken),
        sandboxOff: section('merrow').every((p) => !p.active && !p.visible),
        programs: sh.programCount,
      };
    });
    const collected = (c, tl) =>
      c.timeline === tl && c.armor === 50 && c.plates.length === 2 &&
      c.plates.every(([t, active, taken, visible]) => t === tl && active && taken && !visible);
    assertCheck(
      failures,
      collected(armorCheck.s1, 1) &&
        collected(armorCheck.s3, 0) &&
        armorCheck.restored.from10 === 50 &&
        armorCheck.restored.from80 === 80 &&
        armorCheck.backAfterRestore &&
        armorCheck.afterDeath === 50 &&
        armorCheck.s3Back &&
        armorCheck.sandboxOff &&
        armorCheck.programs === programsStart,
      'Armor pickups in S1 (NOW) and S3 (THEN) add 25 each, come back on restore, and restores leave at least 50 armor',
      JSON.stringify(armorCheck)
    );

    // Verify debug mission API (skipTo, completeStep, checkpoint) across S1 + S2.
    const apiCheck = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      const sk1 = sh.mission.skipTo('wake');
      const c1 = sh.mission.completeStep();
      const sk2 = sh.mission.skipTo('s2');
      const c2 = sh.mission.completeStep();
      const cp = sh.mission.checkpoint();
      return {
        skip1Ok: sk1.ok && sk1.state.stepId === 'wake',
        complete1Ok: c1.ok && c1.state.stepId === 'ration_contact',
        skip2Ok: sk2.ok && sk2.state.stepId === 'first_shift',
        complete2Ok: c2.ok && c2.state.stepId === 'cross_arcade',
        cpOk: Boolean(cp && cp.stepId === 'cross_arcade'),
      };
    });
    assertCheck(
      failures,
      apiCheck.skip1Ok &&
        apiCheck.complete1Ok &&
        apiCheck.skip2Ok &&
        apiCheck.complete2Ok &&
        apiCheck.cpOk,
      '__sh.mission debug API (state, skipTo, completeStep, checkpoint) across S1 and S2',
      JSON.stringify(apiCheck)
    );

    await ctx.close();

    // -----------------------------------------------------------------------
    // Part 2: Low-tier draw call measurement (Merrow THEN/NOW + S1 Corridor + S2 THEN Arcade)
    // -----------------------------------------------------------------------
    const lowCtx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const lowPage = await lowCtx.newPage();
    lowPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[low] ${msg.text()}`);
    });
    lowPage.on('pageerror', (err) => {
      pageErrors.push(`[low] ${err.stack || err.message || String(err)}`);
    });

    await lowPage.goto(`${baseUrl}?test=1&low=1&nocutscenes=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(lowPage);

    const lowMetrics = await lowPage.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      const v = sh.level.vantages.street;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      const merrowThen = sh.getRenderInfo();
      sh.setTimeline(1);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      const merrowNow = sh.getRenderInfo();

      sh.mission.start({ fresh: true, renderNow: true });
      const sv1 = sh.mission.state.spawns.screenshotVantage;
      sh.teleport(sv1.x, sv1.y, sv1.z, sv1.yaw, sv1.pitch);
      const corridorNow = sh.getRenderInfo();

      sh.mission.skipTo('cross_arcade', { teleport: true, renderNow: false });
      const sv2 = sh.mission.state.spawns.s2.screenshotVantage;
      sh.setTimeline(0);
      sh.teleport(sv2.x, sv2.y, sv2.z, sv2.yaw, sv2.pitch);
      const arcadeThen = sh.getRenderInfo();

      return {
        quality: sh.quality,
        merrowThenCalls: merrowThen.calls,
        merrowNowCalls: merrowNow.calls,
        corridorNowCalls: corridorNow.calls,
        arcadeThenCalls: arcadeThen.calls,
        programs: arcadeThen.programs,
      };
    });

    // Baseline Low before S2: Merrow THEN=146, Merrow NOW=156, Corridor NOW=142, Corridor THEN=143.
    // Budget: grow by no more than ~15 per section.
    assertCheck(
      failures,
      lowMetrics.quality === 'Low' &&
        lowMetrics.merrowThenCalls <= 161 &&
        lowMetrics.merrowNowCalls <= 171 &&
        lowMetrics.corridorNowCalls <= 171 &&
        lowMetrics.arcadeThenCalls <= 161,
      'Low-tier draw calls stay within +15 budget of pre-S2 baseline (146 THEN / 156 NOW)',
      JSON.stringify(lowMetrics)
    );

    await lowCtx.close();

    assertCheck(failures, consoleErrors.length === 0, '0 console errors', consoleErrors.join(' | '));
    assertCheck(failures, pageErrors.length === 0, '0 page errors', pageErrors.join(' | '));
    assertCheck(failures, failedRequests.length === 0, '0 failed requests', failedRequests.join(' | '));

    console.log('\nSEALING S1 + S2 + S3 SUMMARY:');
    console.log(`  Screenshots: ${SHOT_S1}, ${SHOT_S2}, ${SHOT_S3}`);
    console.log(
      `  Low calls:   Merrow THEN=${lowMetrics.merrowThenCalls}, Merrow NOW=${lowMetrics.merrowNowCalls}, Corridor NOW=${lowMetrics.corridorNowCalls}, Arcade THEN=${lowMetrics.arcadeThenCalls}`
    );
    console.log(`  Programs:    ${programsStart} -> ${afterArcadeExit.programsEnd}`);

    if (failures.length > 0) {
      console.error('FAILED:', failures);
      process.exitCode = 1;
    } else {
      console.log('verify-sealing OK');
    }
  } finally {
    if (browser) await browser.close();
    preview.stop();
  }
}

main().catch((err) => {
  console.error('verify-sealing crashed:', err);
  process.exit(1);
});
