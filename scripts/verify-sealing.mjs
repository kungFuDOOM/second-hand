// Scripted playtest bot for Map 1: "The Sealing" (grows section by section).
// Currently plays Section 1 (NOW ration corridor tutorial -> sealed bulkhead)
// through window.__sh using real input where practical, verifies checkpoints,
// death respawn, shift gate/unlock, Low-tier draw calls, and captures seal-ration.png.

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
    { timeout: 60000 }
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
    // Part 1: Full S1 scripted playtest in 1280x720 + seal-ration.png capture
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

    // Step 1: Walk forward with real KeyW input, then finish the walk to the marked queue station.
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

    // Step 2: Aim and shoot all three S1 steel target plates.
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

    // Step 3: Reload using real KeyR input and wait for clip-synced reload commit.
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
        respawnCheck.weaponAfter.ammo === 30 &&
        respawnCheck.missionAfter.stepId === 'clear_ambush' &&
        respawnCheck.enemyAfter?.state !== 'DEAD' &&
        respawnCheck.enemyAfter?.health === 100,
      'S1 death respawns at last checkpoint with section reset (100 HP, full mag, enemy reset)',
      `step=${respawnCheck.missionAfter.stepId}, hp=${respawnCheck.playerAfter.health}, enemyHp=${respawnCheck.enemyAfter?.health}`
    );

    // Step 4: Let enemy step out of side door into corridor, aim and defeat salvage crew enemy.
    const afterAmbush = await page.evaluate(() => {
      const sh = window.__sh;
      // Advance 1.4 s so side door slides open and salvage enemy steps cleanly into the corridor.
      sh.simulate({}, 1.4, 1 / 60, { renderNow: false });
      const enemyBeforeShots = sh.enemies.find((e) => e.id === 'sealing-s1-salvage-1') || null;
      // Stand in corridor looking at the salvage enemy and fire aimed shots until killed.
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

    // Capture seal-ration.png (1280x720, corridor view with the bulkhead, LEDs, sodium pool, hatches, curfew sign).
    await page.evaluate(() => {
      const sh = window.__sh;
      // Let transient hitmarker and directional damage arc clear cleanly for the hero shot.
      sh.simulate({}, 0.95, 1 / 60, { renderNow: false });
      const v = sh.mission.state.spawns.screenshotVantage;
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
      sh.vm.seek('idle', 0.0, { renderNow: false });
      sh.vm.setPose('idle', { renderNow: true });
    });
    await page.screenshot({ path: SHOT_S1, type: 'png', timeout: 90000 });

    // Restore live viewmodel and walk forward to the sealed bulkhead (real KeyW + deterministic push).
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
      // Push forward against the sealed bulkhead to verify trigger AND solid collision stop.
      sh.simulate({ moveZ: 1 }, 1.2, 1 / 60, { renderNow: false });
      return {
        x: sh.player.x,
        timeline: sh.timeline,
        mission: sh.mission.state,
        storedCp: JSON.parse(window.sessionStorage.getItem('sh-sealing-checkpoint') || 'null'),
      };
    });

    assertCheck(
      failures,
      xAfterBulkheadKeyW > xBeforeBulkheadWalk + 0.15 &&
        afterBulkhead.mission.stepId === 'bulkhead_reached' &&
        afterBulkhead.mission.stepLabel === 'bulkhead reached' &&
        afterBulkhead.mission.escapementUnlocked === true &&
        afterBulkhead.mission.sectionComplete === true &&
        afterBulkhead.x < -20.2 &&
        afterBulkhead.storedCp?.stepId === 'bulkhead_reached' &&
        afterBulkhead.storedCp?.escapementUnlocked === true,
      'S1 step 5 reaches sealed bulkhead (solid collision), unlocks Escapement, and persists checkpoint',
      `x=${xBeforeBulkheadWalk.toFixed(2)}->${xAfterBulkheadKeyW.toFixed(2)}->${afterBulkhead.x.toFixed(2)}, label="${afterBulkhead.mission.stepLabel}", unlocked=${afterBulkhead.mission.escapementUnlocked}`
    );

    // Now press real KeyQ to confirm the Escapement unlocks cleanly into THEN open garden ground!
    await page.evaluate(() => {
      window.__sh.setPaused(false);
    });
    await page.keyboard.press('KeyQ');
    await page.waitForFunction(() => window.__sh.timeline === 0, null, { timeout: 60000 });
    await waitFrames(page, 2);

    const afterUnlockShift = await page.evaluate(() => ({
      timeline: window.__sh.timeline,
      player: window.__sh.player,
      programsEnd: window.__sh.programCount,
    }));

    assertCheck(
      failures,
      afterUnlockShift.timeline === 0 && afterUnlockShift.programsEnd === programsStart,
      'S1 unlocked Escapement shifts cleanly into THEN garden ground with 0 shader program growth',
      `tl=${afterUnlockShift.timeline}, programs=${programsStart}->${afterUnlockShift.programsEnd}`
    );

    // Verify debug mission API (skipTo, completeStep, checkpoint).
    const apiCheck = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setPaused(true);
      const sk = sh.mission.skipTo('move_to_spot');
      const c1 = sh.mission.completeStep();
      const cp = sh.mission.checkpoint();
      return {
        skipOk: sk.ok && sk.state.stepId === 'move_to_spot',
        completeOk: c1.ok && c1.state.stepId === 'shoot_targets',
        cpOk: Boolean(cp && cp.stepId === 'shoot_targets'),
      };
    });
    assertCheck(
      failures,
      apiCheck.skipOk && apiCheck.completeOk && apiCheck.cpOk,
      '__sh.mission debug API (state, skipTo, completeStep, checkpoint)',
      JSON.stringify(apiCheck)
    );

    await ctx.close();

    // -----------------------------------------------------------------------
    // Part 2: Low-tier draw call measurement (Merrow THEN/NOW + S1 Corridor NOW)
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
      const sv = sh.mission.state.spawns.screenshotVantage;
      sh.teleport(sv.x, sv.y, sv.z, sv.yaw, sv.pitch);
      const corridorNow = sh.getRenderInfo();
      sh.setTimeline(0);
      sh.teleport(sv.x, sv.y, sv.z, sv.yaw, sv.pitch);
      const corridorThen = sh.getRenderInfo();

      return {
        quality: sh.quality,
        merrowThenCalls: merrowThen.calls,
        merrowNowCalls: merrowNow.calls,
        corridorNowCalls: corridorNow.calls,
        corridorThenCalls: corridorThen.calls,
        programs: corridorNow.programs,
      };
    });

    // Baseline Low before S1: THEN=146, NOW=156. Budget: grow by no more than ~15 per section.
    assertCheck(
      failures,
      lowMetrics.quality === 'Low' &&
        lowMetrics.merrowThenCalls <= 161 &&
        lowMetrics.merrowNowCalls <= 171 &&
        lowMetrics.corridorNowCalls <= 171,
      'Low-tier draw calls stay within +15 budget of baseline (146 THEN / 156 NOW)',
      JSON.stringify(lowMetrics)
    );

    await lowCtx.close();

    assertCheck(failures, consoleErrors.length === 0, '0 console errors', consoleErrors.join(' | '));
    assertCheck(failures, pageErrors.length === 0, '0 page errors', pageErrors.join(' | '));
    assertCheck(failures, failedRequests.length === 0, '0 failed requests', failedRequests.join(' | '));

    console.log('\nSEALING S1 SUMMARY:');
    console.log(`  Screenshot: ${SHOT_S1}`);
    console.log(`  Low calls:  Merrow THEN=${lowMetrics.merrowThenCalls}, Merrow NOW=${lowMetrics.merrowNowCalls}, Corridor NOW=${lowMetrics.corridorNowCalls}, Corridor THEN=${lowMetrics.corridorThenCalls}`);
    console.log(`  Programs:   ${programsStart} -> ${afterUnlockShift.programsEnd}`);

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
