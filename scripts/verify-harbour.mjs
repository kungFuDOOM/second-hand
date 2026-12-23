// Scripted playtest for The Sealing, Section 4 (the Harbour Works). Walks the route with real
// collision and checks every shift rule, the doors, the crew cache, the lighthouse stair,
// checkpoints, the fall safety net, zone culling, console errors and shader programs.
// Usage: npm run build && node scripts/verify-harbour.mjs

import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const free = () => new Promise((res, rej) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  s.on('error', rej);
});

const failures = [];
function check(ok, label, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
  if (!ok) failures.push(label);
}

const port = await free();
const baseUrl = `http://127.0.0.1:${port}/second-hand/`;
const preview = spawn(path.join(REPO_ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: REPO_ROOT, stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(baseUrl)).ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 296 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => { try { sessionStorage.removeItem('sh-sealing-checkpoint'); } catch {} });
  await page.goto(`${baseUrl}?test=1&mission=sealing&nocutscenes=1&low=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 180000 });

  // Page side helpers: walk with a fixed east facing yaw by steering the move stick.
  await page.evaluate(() => {
    const sh = window.__sh;
    sh.setPaused(true);
    window.__walk = (tx, tz, seconds = 8) => {
      const steps = Math.ceil(seconds * 60);
      for (let i = 0; i < steps; i++) {
        const p = sh.player;
        const dx = tx - p.x;
        const dz = tz - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.25) break;
        // yaw -PI/2 faces +X: forward is +X, right is +Z.
        sh.simulate({ moveZ: dx / d, moveX: dz / d }, 1 / 60, 1 / 60, { renderNow: false });
      }
      const p = sh.player;
      return { x: p.x, y: p.y, z: p.z, step: sh.mission.state.stepId, tl: sh.timeline };
    };
    window.__face = () => {
      const p = sh.player;
      sh.teleport(p.x, p.y, p.z, -Math.PI / 2, 0.02);
    };
    window.__shift = () => sh.shift({ renderNow: false });
    window.__at = (sp, tl) => {
      sh.setTimeline(tl);
      sh.teleport(sp.x, sp.y, sp.z, -Math.PI / 2, 0.02);
      sh.simulate({}, 0.2, 1 / 60, { renderNow: false });
    };
  });

  const programsStart = await page.evaluate(() => window.__sh.programCount);

  // 1. Vestibule to the pump gallery: the door shuts behind, checkpoint 4 saves.
  const gallery = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('scrubber_entrance', { teleport: true, renderNow: false });
    const before = sh.mission.state.backDoorShut;
    window.__face();
    const end = window.__walk(30.0, 0.4, 6);
    sh.simulate({}, 1.0, 1 / 60, { renderNow: false });
    const st = sh.mission.state;
    // Try to walk back out through the shut door.
    const back = window.__walk(22.0, 0.4, 3);
    return { before, end, step: st.stepId, shut: st.backDoorShut, stored: JSON.parse(sessionStorage.getItem('sh-sealing-checkpoint') || 'null'), backX: back.x };
  });
  check(gallery.before === false && gallery.step === 'pump_gallery' && gallery.shut === true, 'walking into the pump gallery shuts the vestibule door', `before=${gallery.before} step=${gallery.step} shut=${gallery.shut}`);
  check(gallery.stored?.stepId === 'pump_gallery' && gallery.stored?.checkpointNumber === 4, 'pump gallery saves checkpoint 4', JSON.stringify(gallery.stored?.stepId));
  check(gallery.backX > 26.3, 'the shut door stops the walk back west', `x=${gallery.backX.toFixed(2)}`);

  // 2. Crew cache tops up both weapons once.
  const cache = await page.evaluate(() => {
    const sh = window.__sh;
    sh.fire(30, { renderNow: false });
    sh.reload({ renderNow: false });
    sh.simulate({}, 3.0, 1 / 60, { renderNow: false });
    const spent = sh.getState().weapon.reserve;
    window.__walk(30.2, 3.4, 4);
    const after = sh.getState().weapon.reserve;
    return { spent, after, used: sh.mission.state.cacheUsed };
  });
  check(cache.used === true && cache.spent < cache.after && cache.after === 240, 'the crew cache restocks ammunition', `reserve ${cache.spent} -> ${cache.after}`);

  // 3. The shutter: solid in NOW, open quay in THEN.
  const shutter = await page.evaluate(() => {
    const sh = window.__sh;
    window.__walk(38.6, 0.4, 3);
    const blocked = window.__walk(43.0, 0.4, 3);
    const shift = window.__shift();
    const through = window.__walk(44.0, 0.4, 4);
    return { blockedX: blocked.x, shiftOk: shift.ok, throughX: through.x, step: sh.mission.state.stepId };
  });
  check(shutter.blockedX < 39.7, 'the jammed shutter blocks the way in NOW', `x=${shutter.blockedX.toFixed(2)}`);
  check(shutter.shiftOk && shutter.throughX > 43.5 && shutter.step === 'intake_cross', 'shifting to 2411 walks through the shutter onto the quay', `ok=${shutter.shiftOk} x=${shutter.throughX.toFixed(2)} step=${shutter.step}`);

  // 4. The trench: NOW rails stop the player, the 2411 pier crosses, no shift onto the pier.
  const trench = await page.evaluate(() => {
    const sh = window.__sh;
    const sp = sh.mission.state.spawns.s4;
    window.__at({ x: 46.0, y: 0, z: 0.0 }, 1);
    const railed = window.__walk(55.0, 0.0, 4);
    const nowWater = sh.testClearance(1, 53.0, 0, 0.0);
    window.__at(sp.pierMid, 0);
    const pierShift = window.__shift();
    const tlAfterDeny = sh.timeline;
    const across = window.__walk(58.4, 0.0, 4);
    const east = window.__shift();
    return { railedX: railed.x, nowWater: nowWater.ok, pierDenied: pierShift.denied === true, tlAfterDeny, acrossX: across.x, eastOk: east.ok, tl: sh.timeline, y: across.y };
  });
  check(trench.railedX < 49.4, 'the trench rail stops the walk across in NOW', `x=${trench.railedX.toFixed(2)}`);
  check(trench.nowWater === false && trench.pierDenied && trench.tlAfterDeny === 0, 'a shift from the pier into the open trench is refused', `clear=${trench.nowWater}`);
  check(trench.acrossX > 57.5 && Math.abs(trench.y) < 0.05 && trench.eastOk && trench.tl === 1, 'the 2411 fish pier crosses the inlet and the east floor takes the shift back', `x=${trench.acrossX.toFixed(2)} shift=${trench.eastOk}`);

  // 5. Into the culvert: breakwater checkpoint; the breach and the shutter rules.
  const culvert = await page.evaluate(() => {
    const sh = window.__sh;
    window.__walk(66.5, -12.0, 6);
    const mouth = window.__walk(70.0, -12.0, 3);
    const step = sh.mission.state.stepId;
    const stored = JSON.parse(sessionStorage.getItem('sh-sealing-checkpoint') || 'null');
    // THEN: the breach lip stops the walk, a shift over the breach water is refused.
    window.__at({ x: 72.0, y: 0, z: -12.0 }, 0);
    const lip = window.__walk(79.0, -12.0, 4);
    const thenWater = sh.testClearance(0, 78.0, 0, -12.0);
    // NOW: the culvert floor crosses the breach, the shutter stops it, THEN is open past it.
    window.__at({ x: 75.0, y: 0, z: -12.0 }, 1);
    const crossed = window.__walk(85.0, -12.0, 5);
    const shut = window.__walk(90.0, -12.0, 2);
    const s = window.__shift();
    const past = window.__walk(93.0, -12.0, 4);
    return { mouthX: mouth.x, step, stored: stored?.stepId, cp: stored?.checkpointNumber, lipX: lip.x, thenWater: thenWater.ok, crossedX: crossed.x, shutX: shut.x, shiftOk: s.ok, pastX: past.x };
  });
  check(culvert.step === 'breakwater' && culvert.stored === 'breakwater' && culvert.cp === 5, 'reaching the culvert mouth saves checkpoint 5', `step=${culvert.step} cp=${culvert.cp}`);
  check(culvert.lipX < 75.6 && culvert.thenWater === false, 'in 2411 the breach lip stops the walk and the open sea refuses a shift', `x=${culvert.lipX.toFixed(2)}`);
  check(culvert.crossedX > 84.5 && culvert.shutX < 85.9, 'the 2650 culvert floor crosses the breach and the shutter stops it', `crossed=${culvert.crossedX.toFixed(2)} shut=${culvert.shutX.toFixed(2)}`);
  check(culvert.shiftOk && culvert.pastX > 92.5, 'shifting to 2411 passes the jammed shutter on the open breakwater', `x=${culvert.pastX.toFixed(2)}`);

  // 6. The Lamp Stack and the lighthouse: checkpoint 6, the 2411 stair climbs to the 2650 deck.
  const tower = await page.evaluate(() => {
    const sh = window.__sh;
    window.__walk(96.6, -12.0, 4);
    const step = sh.mission.state.stepId;
    const cp = JSON.parse(sessionStorage.getItem('sh-sealing-checkpoint') || 'null')?.checkpointNumber;
    // Climb: in at the west door, round the stair to the top door, out onto the balcony.
    sh.setTimeline(0);
    const path = [[100.4, -12.0], [102.2, -12.0], [102.6, -10.6], [105.6, -10.2], [105.8, -13.6], [102.4, -13.8], [102.1, -10.2], [105.5, -10.2], [105.7, -13.7], [107.9, -13.7]];
    let p = null;
    const trace = [];
    for (const [x, z] of path) {
      p = window.__walk(x, z, 5);
      trace.push(`${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`);
    }
    const top = { ...p };
    const s = window.__shift();
    sh.simulate({}, 0.5, 1 / 60, { renderNow: false });
    const deck = sh.player;
    return { step, cp, top, trace, shiftOk: s.ok, deckY: deck.y, deckX: deck.x, tl: sh.timeline };
  });
  check(tower.step === 'lamp_stack' && tower.cp === 6, 'entering the Lamp Stack saves checkpoint 6', `step=${tower.step} cp=${tower.cp}`);
  check(Math.abs(tower.top.y - 10.5) < 0.1 && tower.top.x > 107.2, 'the 2411 lighthouse stair climbs to the balcony', `top=${tower.top.x.toFixed(2)},${tower.top.y.toFixed(2)}  trace=${tower.trace.join(' ')}`);
  check(tower.shiftOk && tower.tl === 1 && Math.abs(tower.deckY - 10.5) < 0.1, 'shifting on the balcony lands on the 2650 lamp deck', `y=${tower.deckY.toFixed(2)} x=${tower.deckX.toFixed(2)}`);

  // 7. Zone culling: the city is skipped in the sealed NOW harbour, kept in 2411 and before the door.
  const culling = await page.evaluate(() => {
    const sh = window.__sh;
    window.__at({ x: 60.0, y: 0, z: 0.0 }, 1);
    sh.simulate({}, 2 / 60, 1 / 60, { renderNow: true });
    const nowHidden = sh.level.cityHidden;
    window.__at({ x: 60.0, y: 0, z: 0.0 }, 0);
    sh.simulate({}, 2 / 60, 1 / 60, { renderNow: true });
    const thenHidden = sh.level.cityHidden;
    return { nowHidden, thenHidden };
  });
  check(culling.nowHidden === true && culling.thenHidden === false, 'the city block is culled in the sealed NOW harbour only', JSON.stringify(culling));

  // 8. The finale. Reaching Wren's door starts the last stand: hold, the breach, the boarders, the
  // second wave, then the ASF pull out and the charge is found.
  const stand = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('lamp_stack', { teleport: true, renderNow: false });
    window.__walk(110.8, -5.0, 5);
    window.__walk(110.8, -2.6, 3);
    const st0 = sh.mission.state;
    const start = { step: st0.stepId, door: st0.crewDoorOpen, left: st0.stackRemaining, obj: st0.objective, breached: st0.breached };
    const explosions0 = sh.getState().audio.explosionSoundCount;
    // Hold by the door (kept alive) until the wall goes.
    let banner = '';
    for (let i = 0; i < 31 * 4 && !sh.mission.state.breached; i++) {
      sh.healPlayer();
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    }
    const st1 = sh.mission.state;
    banner = sh.hud.bannerTitle;
    const deckUp = sh.enemies.filter((e) => e.groupId === 'sealing-s4-stack-deck' && e.active).length;
    const breach = { breached: st1.breached, at: st1.breachAt, deckUp, banner, boom: sh.getState().audio.explosionSoundCount - explosions0 };
    for (let i = 0; i < 10 * 4; i++) {
      sh.healPlayer();
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    }
    const wave2 = sh.mission.state.standWave2Released;
    // Hold to the end of the clock: whoever is left breaks off and falls back.
    for (let i = 0; i < 80 * 4 && sh.mission.state.revealAt < 0; i++) {
      sh.healPlayer();
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    }
    const retreating = sh.enemies.filter((e) => e.groupId && e.groupId.startsWith('sealing-s4-stack') && e.active && e.retreating).length;
    const st2 = sh.mission.state;
    const reveal = { at: st2.revealAt, retreating, obj: st2.objective };
    for (let i = 0; i < 9 * 4 && sh.mission.state.stepId === 'last_stand'; i++) {
      sh.healPlayer();
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    }
    const st3 = sh.mission.state;
    const stored = JSON.parse(sessionStorage.getItem('sh-sealing-checkpoint') || 'null');
    const chargeStep = { step: st3.stepId, cp: stored?.checkpointNumber, phase: st3.chargePhase, left: st3.chargeLeft, wp: sh.hud.waypoint };
    return { start, breach, wave2, reveal, chargeStep };
  });
  check(stand.start.step === 'last_stand' && stand.start.door === false && stand.start.left === 3 && /Hold/.test(stand.start.obj) && !stand.start.breached, "reaching Wren's door starts the last stand with the door still shut", JSON.stringify(stand.start));
  check(stand.breach.breached && stand.breach.at >= 18 && stand.breach.at <= 30.5 && stand.breach.deckUp === 3 && /BREACH/.test(stand.breach.banner) && stand.breach.boom >= 1, 'the cutter blows the east wall and boarders take the lamp deck', JSON.stringify(stand.breach));
  check(stand.wave2 === true, 'a second wave comes out of the culvert after the breach', String(stand.wave2));
  check(stand.reveal.at > 0 && stand.reveal.retreating >= 1 && /pulling out/.test(stand.reveal.obj), 'at the end of the clock the ASF break off and fall back', JSON.stringify(stand.reveal));
  check(stand.chargeStep.step === 'charge' && stand.chargeStep.cp === 7 && stand.chargeStep.phase === 'armed' && stand.chargeStep.left > 40, 'the charge is found, checkpoint 7 saved, the fuse running', JSON.stringify(stand.chargeStep));

  // The climb and the shove: up the 2411 stair, shift onto the 2650 deck, push the cart out of the hole.
  const shove = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('charge', { teleport: true, renderNow: false });
    const wpGround = sh.hud.waypoint ? { ...sh.hud.waypoint } : null;
    sh.setTimeline(0);
    const path = [[100.4, -12.0], [102.2, -12.0], [102.6, -10.6], [105.6, -10.2], [105.8, -13.6], [102.4, -13.8], [102.1, -10.2], [105.5, -10.2], [105.7, -13.7], [107.9, -13.7]];
    for (const [x, z] of path) window.__walk(x, z, 5);
    const s = window.__shift();
    sh.simulate({}, 0.3, 1 / 60, { renderNow: false });
    const onDeck = { ok: s.ok, y: sh.player.y, tl: sh.timeline };
    window.__walk(108.7, -16.0, 3);
    window.__walk(108.7, -18.0, 3);
    const wpDeck = sh.hud.waypoint ? { ...sh.hud.waypoint } : null;
    const usedFuse = 45 - sh.mission.state.chargeLeft;
    // Lean on it: straight east into the cart.
    let pushed = false;
    for (let i = 0; i < 6 * 60 && sh.mission.state.chargePhase === 'armed'; i++) {
      sh.simulate({ moveZ: 1, moveX: 0 }, 1 / 60, 1 / 60, { renderNow: false });
      pushed = pushed || sh.mission.state.chargePushing;
    }
    const launched = { phase: sh.mission.state.chargePhase, x: sh.mission.state.chargeX, px: sh.player.x, py: sh.player.y };
    // Keep walking into the hole: the lip holds Holt on the deck.
    for (let i = 0; i < 60; i++) sh.simulate({ moveZ: 1, moveX: 0 }, 1 / 60, 1 / 60, { renderNow: false });
    const held = { x: sh.player.x, y: sh.player.y };
    const boom0 = sh.getState().audio.explosionSoundCount;
    for (let i = 0; i < 3 * 4; i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    const blown = { phase: sh.mission.state.chargePhase, boom: sh.getState().audio.explosionSoundCount - boom0 };
    for (let i = 0; i < 9 * 4 && sh.mission.state.stepId === 'charge'; i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    const st = sh.mission.state;
    const end = { step: st.stepId, door: st.crewDoorOpen, complete: st.sectionComplete, x: sh.player.x, z: sh.player.z, y: sh.player.y, tl: sh.timeline, cutterGone: st.cutterGone };
    // Through the door and down the crew passage.
    sh.teleport(sh.player.x, sh.player.y, sh.player.z, -Math.PI / 2, 0.02);
    const hatchObj = sh.mission.state.objective;
    const hatchWp = sh.hud.waypoint ? { ...sh.hud.waypoint } : null;
    const walked = window.__walk(110.8, 3.6, 4);
    for (let i = 0; i < 10; i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    const card = document.querySelector('#end-card');
    const endCard = {
      shown: Boolean(card && card.classList.contains('show')),
      time: card?.querySelector('[data-k="time"]')?.textContent,
      stats: sh.mission.state.runStats,
      endShown: sh.mission.state.endShown,
      fade: sh.mission.state.endFade,
    };
    return { wpGround, onDeck, wpDeck, usedFuse, pushed, launched, held, blown, end, walkedZ: walked.z, hatchObj, hatchWp, endCard };
  });
  check(shove.wpGround && shove.wpGround.x < 101.5 && shove.wpDeck && Math.abs(shove.wpDeck.x - 110.0) < 0.5, 'the waypoint leads to the old lighthouse door, then to the charge once on the deck', JSON.stringify({ g: shove.wpGround, d: shove.wpDeck }));
  check(shove.onDeck.ok && shove.onDeck.tl === 1 && Math.abs(shove.onDeck.y - 10.5) < 0.1 && shove.usedFuse < 30, 'the 2411 stair and a shift put Holt on the lamp deck with fuse to spare', JSON.stringify({ ...shove.onDeck, used: shove.usedFuse.toFixed(1) }));
  check(shove.pushed && shove.launched.phase !== 'armed' && shove.launched.x >= 114.0, 'walking into the cart shoves it out of the breach', JSON.stringify(shove.launched));
  check(shove.held.x < 114.0 && Math.abs(shove.held.y - 10.5) < 0.1, 'Holt stays on the deck behind the lip', JSON.stringify(shove.held));
  check(shove.blown.phase === 'detonated' && shove.blown.boom >= 1, 'the charge lands on the cutter and goes up', JSON.stringify(shove.blown));
  check(shove.end.step === 'crew_door' && shove.end.door && shove.end.complete && shove.end.tl === 1 && shove.end.y < 0.5 && shove.end.z > -6 && shove.end.cutterGone, 'the cutter sinks and Holt is at the open crew door, section complete', JSON.stringify(shove.end));
  check(shove.walkedZ > 3.0, 'the crew passage behind the door is walkable', `z=${shove.walkedZ.toFixed(2)}`);
  check(/hatch/.test(shove.hatchObj) && shove.hatchWp && shove.hatchWp.z > 4, 'the objective and waypoint lead down the passage to the hatch', JSON.stringify({ o: shove.hatchObj, wp: shove.hatchWp }));
  check(shove.endCard.shown && shove.endCard.time !== '0:00' && shove.endCard.endShown && shove.endCard.fade >= 0.99 && shove.endCard.stats.shifts >= 1, 'the hatch fades out to the end card with the run stats', JSON.stringify(shove.endCard));

  // The fuse runs out: the stack comes down, Holt respawns at checkpoint 7 with the charge armed again.
  const fuse = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('charge', { teleport: true, renderNow: false });
    let died = false;
    for (let i = 0; i < 50 * 4 && !died; i++) {
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
      died = died || sh.player.dead;
    }
    for (let i = 0; i < 8 * 4 && sh.player.dead; i++) sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
    const st = sh.mission.state;
    return { died, dead: sh.player.dead, step: st.stepId, phase: st.chargePhase, left: st.chargeLeft, x: sh.player.x, y: sh.player.y };
  });
  check(fuse.died && !fuse.dead && fuse.step === 'charge' && fuse.phase === 'armed' && fuse.left > 40 && Math.abs(fuse.x - 98.4) < 0.6, 'if the fuse runs out Holt dies and the charge step restarts', JSON.stringify(fuse));

  const respawn = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('breakwater', { teleport: true, renderNow: false });
    // Fall out of the world: the safety net kills and the checkpoint brings the player back.
    sh.setTimeline(0);
    sh.teleport(78.0, -2.0, -12.0, -Math.PI / 2, 0);
    sh.simulate({}, 4.0, 1 / 60, { renderNow: false });
    const p = sh.player;
    return { dead: p.dead, x: p.x, y: p.y, step: sh.mission.state.stepId, tl: sh.timeline };
  });
  check(!respawn.dead && respawn.step === 'breakwater' && Math.abs(respawn.x - 69.6) < 0.6 && respawn.y > -0.1, 'falling into the sea respawns at the breakwater checkpoint', JSON.stringify(respawn));

  // 9. Encounters: the intake hall fights in both eras, the reserve comes up, the breakwater pair.
  const intake = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('intake_cross', { teleport: true, renderNow: false });
    const st0 = sh.mission.state;
    const start = { then: st0.intakeThenRemaining, now: st0.intakeNowRemaining, reinf: st0.reinfRemaining, obj: st0.objective };
    // Stand on the pier in 2411 and let the quay fight for a while (kept alive).
    sh.setTimeline(0);
    sh.teleport(53.0, 0, 0.0, -Math.PI / 2, 0.02);
    const shotsBefore = sh.enemies.reduce((n, e) => n + (e.shotsFired || 0), 0);
    let fighting = 0;
    let respawns = 0;
    const off = sh.on('playerRespawned', () => { respawns += 1; });
    for (let i = 0; i < 32; i++) {
      sh.healPlayer();
      sh.simulate({}, 0.25, 1 / 60, { renderNow: false });
      fighting = Math.max(fighting, sh.enemies.filter((e) => e.active && e.timeline === 0 && e.state !== 'IDLE' && e.state !== 'DEAD').length);
    }
    const list = sh.enemies.filter((e) => e.groupId && e.groupId.startsWith('sealing-s4'));
    const thenShots = list.filter((e) => e.timeline === 0).reduce((n, e) => n + (e.shotsFired || 0), 0);
    const nowShots = list.filter((e) => e.timeline === 1).reduce((n, e) => n + (e.shotsFired || 0), 0);
    // Thin the hall out: the reserve comes up from the breakwater and the culvert.
    sh.killAllEnemies({ renderNow: false });
    sh.simulate({}, 0.2, 1 / 60, { renderNow: false });
    const st1 = sh.mission.state;
    const reinf = { released: st1.reinfReleased, left: st1.reinfRemaining, banner: sh.hud.bannerTitle };
    sh.killAllEnemies({ renderNow: false });
    sh.simulate({}, 0.2, 1 / 60, { renderNow: false });
    const clearObj = sh.mission.state.objective;
    const detail = list.map((e) => `${e.id.slice(-2)}:${e.state}/${e.attackPhase}/${e.shotsFired}/${e.hasLineOfSight}`).join(' ') + ` dead=${sh.player.dead} respawns=${respawns} tl=${sh.timeline}`;
    if (typeof off === 'function') off();
    return { start, thenShots, nowShots, fighting, reinf, clearObj, shotsBefore, detail };
  });
  check(intake.start.then === 3 && intake.start.now === 4 && intake.start.reinf === 0 && /2411/.test(intake.start.obj), 'the intake hall wakes 3 ASF in 2411 and 4 in 2650, counted per era', JSON.stringify(intake.start));
  check(intake.thenShots > 0 && intake.nowShots === 0 && intake.fighting >= 2, 'the 2411 quay fights the player on the pier, the 2650 hall stays out of it', `then=${intake.thenShots} now=${intake.nowShots} fighting=${intake.fighting} ${intake.detail}`);
  check(intake.reinf.released && intake.reinf.left === 4 && /REINFORCEMENTS/.test(intake.reinf.banner || ''), 'thinning the hall brings the reserve up the breakwater and culvert', JSON.stringify(intake.reinf));
  check(/Hall clear/.test(intake.clearObj), 'clearing the hall updates the objective', intake.clearObj);

  const bw = await page.evaluate(() => {
    const sh = window.__sh;
    sh.mission.skipTo('breakwater', { teleport: true, renderNow: false });
    const st = sh.mission.state;
    return { bw: st.breakwaterRemaining, intake: st.intakeThenRemaining + st.intakeNowRemaining + st.reinfRemaining };
  });
  check(bw.bw === 4 && bw.intake === 0, 'the breakwater checkpoint wakes its own pair in each era and nothing from the hall', JSON.stringify(bw));

  const programsEnd = await page.evaluate(() => window.__sh.programCount);
  check(programsEnd === programsStart, 'the harbour adds no shader programs after warmup', `${programsStart} -> ${programsEnd}`);
  check(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
} finally {
  if (browser) await browser.close();
  preview.kill('SIGTERM');
}
if (failures.length) {
  console.log(`\n${failures.length} harbour check(s) failed.`);
  process.exit(1);
}
console.log('\nAll harbour checks passed.');
