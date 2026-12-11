// Scripted playtest bot for Map 1: "The Sealing" (grows section by section).
// Currently plays:
// - Section 1: NOW ration corridor tutorial -> sealed bulkhead (seal-ration.png)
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
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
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

    const sealingUrl = `${baseUrl}?test=1&mission=sealing`;
    await page.goto(sealingUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await waitFrames(page, 3);

    const programsStart = await page.evaluate(() => window.__sh.programCount);

    // Check S1 initial boot state: NOW timeline, locked Escapement, objective line active.
    const initState = await page.evaluate(() => ({
      timeline: window.__sh.timeline,
      player: window.__sh.player,
      mission: window.__sh.mission.state,
      hud: window.__sh.hud,
      storedCp: window.sessionStorage.getItem('sh-sealing-checkpoint'),
    }));

    assertCheck(
      failures,
      initState.timeline === 1 &&
        initState.mission?.active === true &&
        initState.mission?.stepId === 'move_to_spot' &&
        initState.mission?.escapementUnlocked === false &&
        initState.hud?.objectiveVisible === true &&
        initState.player?.armor === 50 &&
        initState.hud?.armor === 50 &&
        Boolean(initState.storedCp),
      'S1 boots in NOW ration corridor with locked Escapement, objective line, and sessionStorage checkpoint',
      `tl=${initState.timeline}, step=${initState.mission?.stepId}, obj="${initState.hud?.objective}"`
    );

    // Real keyboard Q press while locked must be denied with exact on-screen message.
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
        afterLockedShift.hud.denyMessage === 'The Escapement is locked. Reach the bulkhead.',
      'S1 gates shift before bulkhead with exact deny message',
      `tl=${afterLockedShift.timeline}, msg="${afterLockedShift.hud.denyMessage}"`
    );

    // S1 Step 1: Walk forward with real KeyW input, then finish the walk to the marked queue station.
    const xBeforeWalk = await page.evaluate(() => window.__sh.player.x);
    await page.keyboard.down('KeyW');
    await waitFrames(page, 4);
    await page.keyboard.up('KeyW');
    const xAfterRealKeyW = await page.evaluate(() => window.__sh.player.x);

    const afterMove = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      if (sh.mission.state.stepId === 'move_to_spot') {
        sh.simulate({ moveZ: 1 }, 1.2, 1 / 60, { renderNow: false });
      }
      // Settle remaining equip draw animation so weapon is ready to fire.
      sh.simulate({}, 0.6, 1 / 60, { renderNow: false });
      return {
        x: sh.player.x,
        mission: sh.mission.state,
      };
    });
    assertCheck(
      failures,
      xAfterRealKeyW > xBeforeWalk + 0.15 &&
        afterMove.mission.stepId === 'shoot_targets' &&
        afterMove.x > -42.0,
      'S1 step 1 (move to marked spot) advances via real KeyW walk',
      `x ${xBeforeWalk.toFixed(2)}->${xAfterRealKeyW.toFixed(2)}->${afterMove.x.toFixed(2)}, step=${afterMove.mission.stepId}`
    );

    // S1 Step 2: Aim and shoot all three S1 steel target plates.
    const targetResults = await page.evaluate(() => {
      const sh = window.__sh;
      const ids = ['sealing-s1-target-1', 'sealing-s1-target-2', 'sealing-s1-target-3'];
      const shots = [];
      for (const id of ids) {
        const t = sh.targets.list.find((item) => item.id === id);
        if (!t) continue;
        const p = sh.player;
        const dx = t.aimPoint.x - p.x;
        const dy = t.aimPoint.y - (p.y + 1.64);
        const dz = t.aimPoint.z - p.z;
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, Math.hypot(dx, dz));
        sh.teleport(p.x, p.y, p.z, yaw, pitch);
        const res = sh.fire(1, { spreadScale: 0 });
        shots.push({ id, ok: res.ok, hitId: res.lastShot?.targetId });
        sh.simulate({}, 0.12, 1 / 60);
      }
      return {
        shots,
        mission: sh.mission.state,
        weapon: sh.weapon,
      };
    });

    assertCheck(
      failures,
      targetResults.shots.length === 3 &&
        targetResults.shots.every((s) => s.ok && s.hitId === s.id) &&
        targetResults.mission.stepId === 'reload_weapon' &&
        targetResults.weapon.ammo <= 4,
      'S1 step 2 (three target plates) advances to reload step and forces low mag',
      `step=${targetResults.mission.stepId}, ammo=${targetResults.weapon.ammo}/${targetResults.weapon.reserve}`
    );

    // S1 Step 3: Reload using real KeyR input and wait for clip-synced reload commit.
    await page.evaluate(() => {
      window.__sh.setPaused(false);
    });
    await page.keyboard.press('KeyR');
    await waitFrames(page, 2);

    // Advance deterministically through the 1.6 s tactical reload beat so SwiftShader stays fast.
    const afterReload = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      const midReload = sh.weapon.reloading;
      sh.simulate({}, 1.85, 1 / 60);
      return {
        midReload,
        weapon: sh.weapon,
        mission: sh.mission.state,
        enemies: sh.enemies,
      };
    });

    assertCheck(
      failures,
      afterReload.midReload === true &&
        afterReload.weapon.ammo === 30 &&
        afterReload.mission.stepId === 'clear_ambush' &&
        afterReload.mission.sideDoorOpen === true &&
        afterReload.enemies.some((e) => e.id === 'sealing-s1-salvage-1' && e.active),
      'S1 step 3 (real KeyR reload) commits ammo, opens side door, and activates salvage crew enemy',
      `step=${afterReload.mission.stepId}, door=${afterReload.mission.sideDoorOpen}, ammo=${afterReload.weapon.ammo}`
    );

    // Verify death respawn returns to the saved checkpoint with section combat reset.
    const respawnCheck = await page.evaluate(() => {
      const sh = window.__sh;
      sh.fire(5);
      const ammoBeforeDeath = sh.weapon.ammo;
      sh.damagePlayer(200);
      const died = sh.player.dead;
      sh.simulate({}, 1.35, 1 / 60); // past 1.2 s death drop -> respawn at checkpoint
      return {
        died,
        ammoBeforeDeath,
        playerAfter: sh.player,
        weaponAfter: sh.weapon,
        missionAfter: sh.mission.state,
        enemyAfter: sh.enemies.find((e) => e.id === 'sealing-s1-salvage-1'),
      };
    });

    assertCheck(
      failures,
      respawnCheck.died === true &&
        respawnCheck.playerAfter.dead === false &&
        respawnCheck.playerAfter.health === 100 &&
        respawnCheck.playerAfter.armor === 50 &&
        respawnCheck.weaponAfter.ammo === 30 &&
        respawnCheck.missionAfter.stepId === 'clear_ambush' &&
        respawnCheck.enemyAfter?.state !== 'DEAD' &&
        respawnCheck.enemyAfter?.health === 100,
      'S1 death respawns at last checkpoint with section reset (100 HP, full mag, enemy reset)',
      `step=${respawnCheck.missionAfter.stepId}, hp=${respawnCheck.playerAfter.health}, enemyHp=${respawnCheck.enemyAfter?.health}`
    );

    // S1 Step 4: Let enemy step out of side door into corridor, aim and defeat salvage crew enemy.
    const afterAmbush = await page.evaluate(() => {
      const sh = window.__sh;
      sh.simulate({}, 1.4, 1 / 60, { renderNow: false });
      const enemyBeforeShots = sh.enemies.find((e) => e.id === 'sealing-s1-salvage-1') || null;
      sh.teleport(-34.8, 0.0, 0.2, -Math.PI * 0.5, 0.0);
      for (let burst = 0; burst < 10; burst++) {
        const enemy = sh.enemies.find((e) => e.id === 'sealing-s1-salvage-1');
        if (!enemy || enemy.state === 'DEAD') break;
        const p = sh.player;
        const dx = enemy.aimPoint.x - p.x;
        const dy = enemy.aimPoint.y - (p.y + 1.64);
        const dz = enemy.aimPoint.z - p.z;
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(dy, Math.hypot(dx, dz));
        sh.teleport(p.x, p.y, p.z, yaw, pitch);
        sh.fire(2, { spreadScale: 0, renderNow: false });
        sh.simulate({}, 0.15, 1 / 60, { renderNow: false });
      }
      return {
        mission: sh.mission.state,
        enemyBeforeShots,
        enemy: sh.enemies.find((e) => e.id === 'sealing-s1-salvage-1') || null,
      };
    });

    assertCheck(
      failures,
      afterAmbush.mission.stepId === 'reach_bulkhead',
      'S1 step 4 (defeat salvage crew ambush) advances to reach_bulkhead',
      `step=${afterAmbush.mission.stepId}, posBefore=${JSON.stringify(afterAmbush.enemyBeforeShots?.position)}, stateBefore=${afterAmbush.enemyBeforeShots?.state}`
    );

    // Capture seal-ration.png (1280x720, NOW ration corridor view with sealed bulkhead).
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.simulate({}, 0.95, 1 / 60, { renderNow: false });
      const v = sh.mission.state.spawns.screenshotVantage;
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_S1, type: 'png', timeout: 90000 });

    // S1 Step 5 -> S2 Start: Walk forward to the sealed bulkhead in NOW (must be blocked by solid bulkhead).
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.vm.resume();
      sh.vm.play('idle', { fade: 0, renderNow: false });
      sh.teleport(-24.2, 0.0, 0.0, -Math.PI * 0.5, 0.0);
      sh.setPaused(false);
    });

    const xBeforeBulkheadWalk = await page.evaluate(() => window.__sh.player.x);
    await page.keyboard.down('KeyW');
    await waitFrames(page, 4);
    await page.keyboard.up('KeyW');
    const xAfterBulkheadKeyW = await page.evaluate(() => window.__sh.player.x);

    const afterBulkhead = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      // Push directly against the NOW sealed bulkhead to confirm solid blocking collision.
      sh.simulate({ moveZ: 1 }, 1.2, 1 / 60, { renderNow: false });
      return {
        x: sh.player.x,
        timeline: sh.timeline,
        mission: sh.mission.state,
        hud: sh.hud,
        storedCp: JSON.parse(window.sessionStorage.getItem('sh-sealing-checkpoint') || 'null'),
      };
    });

    assertCheck(
      failures,
      xAfterBulkheadKeyW > xBeforeBulkheadWalk + 0.15 &&
        afterBulkhead.x < -20.2 &&
        afterBulkhead.mission.stepId === 'first_shift' &&
        afterBulkhead.mission.escapementUnlocked === true &&
        afterBulkhead.hud.objective === 'Shift. The wall is a door in 2411.' &&
        afterBulkhead.storedCp?.stepId === 'first_shift' &&
        afterBulkhead.storedCp?.escapementUnlocked === true,
      'S1->S2: NOW bulkhead blocks walking through, unlocks Escapement with exact one-time objective, and saves checkpoint 1',
      `x=${xBeforeBulkheadWalk.toFixed(2)}->${xAfterBulkheadKeyW.toFixed(2)}->${afterBulkhead.x.toFixed(2)}, step=${afterBulkhead.mission.stepId}, obj="${afterBulkhead.hud.objective}"`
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
        afterBedCrossfade.thenBedGain > 0.85,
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
      sh.simulate({ moveZ: 1 }, 3.0, 1 / 60, { renderNow: false });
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
      const s1 = collect('move_to_spot', 'sealing-s1-armor');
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
      const sk1 = sh.mission.skipTo('move_to_spot');
      const c1 = sh.mission.completeStep();
      const sk2 = sh.mission.skipTo('s2');
      const c2 = sh.mission.completeStep();
      const cp = sh.mission.checkpoint();
      return {
        skip1Ok: sk1.ok && sk1.state.stepId === 'move_to_spot',
        complete1Ok: c1.ok && c1.state.stepId === 'shoot_targets',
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

    await lowPage.goto(`${baseUrl}?test=1&low=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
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
