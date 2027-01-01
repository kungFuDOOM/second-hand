// The shift modes inside existing levels: the swap on the press tick, 100 shifts without a new program, draw calls
// with both eras open, a pause and a blur during a hold, touch, pad, reduced flash and linked pairs.
// Sections can be named on the command line. TONE=1 also takes the pair of tone mapping pictures.
import { createChecker, launchBrowser, open, padOf, runSections, samePrograms, shot, startPreview } from './lib/verify-kit.mjs';

const checker = createChecker();
const { check, failures, errors } = checker;
let url = process.env.BASE_URL;
let server = null;
if (!url) ({ url, server } = await startPreview());
const browser = await launchBrowser();

const ERA_CHUNK = /\/(shiftModesLive|eraGhostPass)[-.][^/]*js/;
const WIDE = { viewport: { width: 1600, height: 900 } };
const PHONE = { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true };
const BUDGET = { High: 1800, Medium: 1100, Low: 700 };
const TRIANGLES = { High: 4e6, Medium: 2e6, Low: 0.8e6 };

/** A level with the loop stopped, the modes loaded and the hold setting on plain holding. */
async function level(id, { quality = 'high', view = {}, extra = '', test = true } = {}) {
  const at = await open(browser, url, `?${test ? 'test=1' : 'eras=1&nocutscenes=1'}&mission=${id}&quality=${quality}${extra}`, view, errors);
  await at.page.evaluate(async () => {
    await window.__eras.modes.ready;
    await window.__eras.link.post.loadGhost();
    window.__eras.link.settings.setHoldToKeepOpen(false);
    window.__heard = [];
    for (const name of ['tetherCross', 'tetherWarn', 'tetherReturn', 'overlapStart', 'overlapEnd', 'doorOpen', 'doorSlip', 'doorRestore', 'doorClosed', 'doorRelease', 'doorEmpty', 'deadClick']) {
      window.__eras.modes.on(name, () => window.__heard.push(name));
    }
  });
  if (test) await at.page.evaluate(() => window.__sh.setPaused(true));
  return at;
}

async function title() {
  const { page, requests, close } = await open(browser, url, '?nocutscenes=1&quality=low', {}, errors);
  await page.waitForTimeout(1500);
  check(!requests.some((r) => ERA_CHUNK.test(r)), 'the title does not request the shift modes or the ghost', requests.filter((r) => ERA_CHUNK.test(r)));
  await close();
}

async function modes() {
  for (const id of ['scrubber', 'bulwark']) {
    const { page, close } = await level(id, { quality: 'low' });
    const r = await page.evaluate(() => {
      const sh = window.__sh;
      const { modes: m } = window.__eras;
      const out = {};
      const tick = (cmd, s = 1 / 60) => sh.simulate(cmd, s, 1 / 60, { renderNow: false });
      const heard = () => window.__heard.splice(0);
      for (const mode of ['tap', 'tether', 'overlap', 'door', 'dead']) {
        sh.setTimeline(1);
        sh.healPlayer();
        m.setMode(mode, { canCommit: () => window.__can ?? false });
        tick({}, 0.5);
        const row = { from: sh.timeline ?? sh.getState().timeline };
        tick({ shift: true });
        row.to = sh.getState().timeline;
        row.latency = sh.getState().shift.lastShiftLatencyFrames;
        tick(() => ({ shift: true }), 0.4);
        row.dual = m.isDual;
        row.eras = m.eras();
        tick({}, 0.1);
        row.afterDual = m.isDual;
        row.heard = heard();
        out[mode] = row;
        m.setMode('tap');
        heard();
      }
      sh.setTimeline(1);
      m.setMode('tether');
      tick({ shift: true });
      tick({}, 3.95);
      out.stillAway = sh.getState().timeline;
      tick({}, 0.1);
      out.home = sh.getState().timeline;
      const { x, y, z } = sh.player;
      out.room = sh.testClearance(1, x, y, z);
      m.setMode('tap');
      return out;
    });
    for (const mode of ['tap', 'tether', 'overlap', 'door']) {
      check(r[mode].from === 1 && r[mode].to === 0 && r[mode].latency === 0, `${id}: ${mode} swaps on the press tick`, r[mode]);
    }
    check(!r.tap.dual && !r.tether.dual && r.overlap.dual && r.door.dual && r.overlap.eras.length === 2, `${id}: only a held Overlap and the door open both eras`);
    check(!r.overlap.afterDual && r.overlap.heard.join() === 'overlapStart,overlapEnd', `${id}: Overlap ends on release`, r.overlap.heard);
    check(r.door.afterDual && r.door.heard.join() === 'doorOpen,doorSlip', `${id}: the door slips when let go too soon`, r.door.heard);
    check(r.dead.to === 1 && r.dead.heard.join() === 'deadClick', `${id}: a dead press clicks and nothing else`, r.dead);
    check(r.stillAway === 0 && r.home === 1 && r.room.ok, `${id}: the tether is home at 4.0 s, on free ground`, r.room);
    await close();
  }
}

async function hundred() {
  for (const [id, quality] of [['spine', 'high'], ['bulwark', 'low']]) {
    // A small picture: nothing here depends on its size, and a software renderer draws it several hundred times.
    const { page, close } = await level(id, { quality, view: { viewport: { width: 320, height: 180 } } });
    const before = await page.evaluate(() => {
      const sh = window.__sh;
      const { modes: m } = window.__eras;
      sh.setTimeline(1);
      m.setMode('overlap');
      window.__round = () => {
        sh.healPlayer();
        sh.simulate({ shift: true }, 1 / 60, 1 / 60, { renderNow: true });
        sh.simulate(() => ({ shift: true }), 0.25, 1 / 60, { renderNow: true });
        sh.simulate({}, 0.2, 1 / 60, { renderNow: true });
      };
      sh.simulate({}, 0.3);
      window.__programs = sh.getPrograms(); // from here on nothing may compile, the first Overlap included
      const { geometries, textures } = sh.getRenderInfo();
      return { programs: sh.programCount, geometries, textures };
    });
    const after = await page.evaluate(() => {
      const { modes: m } = window.__eras;
      // The door gives one shift: pressed again this soon it is held on to, which is a press but no crossing.
      for (const [mode, presses] of [['overlap', 55], ['tether', 55], ['door', 20], ['dead', 10]]) {
        m.setMode(mode, { canCommit: () => false });
        for (let i = 0; i < presses; i++) window.__round();
      }
      m.setMode('tap');
      const { geometries, textures } = window.__sh.getRenderInfo();
      return { geometries, textures, shifts: window.__sh.getState().shift.shiftCount, heard: window.__heard.length };
    });
    check(after.shifts >= 100, `${id} ${quality}: at least 100 shifts were made`, after.shifts);
    await samePrograms(page, before.programs, `${id} ${quality}: those shifts in every mode compile nothing`, check);
    // What a level had not drawn yet may upload once; a leak would grow with every press.
    const more = await page.evaluate(() => {
      const { modes: m } = window.__eras;
      m.setMode('overlap');
      for (let i = 0; i < 40; i++) window.__round();
      m.setMode('tap');
      const { geometries, textures } = window.__sh.getRenderInfo();
      return { geometries, textures };
    });
    check(more.geometries <= after.geometries && more.textures <= after.textures, `${id} ${quality}: geometries and textures do not grow with the presses`, { before, after, more });
    await close();
  }
}

/** Opens Overlap's picture and holds it there, from era 1 or 0. */
const openDoor = (page, era = 0) => page.evaluate((to) => {
  const sh = window.__sh;
  const { modes: m } = window.__eras;
  sh.setTimeline(to === 0 ? 1 : 0);
  m.setMode(to === 0 ? 'door' : 'overlap', { canCommit: () => false });
  sh.simulate({ shift: true }, 1 / 60, 1 / 60, { renderNow: false });
  sh.simulate(() => ({ shift: true }), 0.7, 1 / 60, { renderNow: true });
  const { calls, triangles } = sh.getRenderInfo();
  return { calls, triangles, dual: m.isDual, era: sh.getState().timeline };
}, era);

async function draws() {
  for (const id of ['spine', 'transit', 'bulwark']) {
    // Low is its own page: a phone loads lighter soldiers and surfaces from the start.
    for (const tiers of [['High', 'Medium'], ['Low']]) {
      const { page, close } = await level(id, { quality: tiers[0].toLowerCase(), view: tiers[0] === 'Low' ? PHONE : WIDE });
      for (const quality of tiers) {
        if (quality === 'Medium') await page.evaluate(() => window.__sh.setQuality('medium'));
        for (const era of [0, 1]) {
          const one = await page.evaluate((to) => {
            window.__eras.modes.setMode('tap');
            window.__sh.setTimeline(to);
            window.__sh.simulate({}, 0.2);
            return window.__sh.getRenderInfo().calls;
          }, era);
          const r = await openDoor(page, era);
          check(r.dual && r.calls > one && r.calls <= BUDGET[quality] && r.triangles <= TRIANGLES[quality], `${id} ${quality} from ${era ? 'NOW' : 'THEN'}: both eras inside ${BUDGET[quality]} draws and ${TRIANGLES[quality] / 1e6} M triangles`, { one, both: r.calls, triangles: r.triangles });
        }
      }
      await close();
    }
  }
}

async function holds() {
  const { page, close } = await level('scrubber', { quality: 'low' });
  await page.evaluate(() => {
    window.__sh.setTimeline(1);
    window.__eras.modes.setMode('door', { canCommit: () => false });
    window.__sh.setPaused(false);
  });
  const state = () => page.evaluate(() => {
    const el = document.getElementById('hud-hold-prompt');
    return { ...window.__eras.modes.door, prompt: el ? getComputedStyle(el).visibility : 'none', taps: el ? getComputedStyle(el).pointerEvents : 'none', heard: window.__heard.join() };
  });
  await page.keyboard.down('KeyQ');
  await page.waitForFunction(() => window.__eras.modes.door.open, null, { timeout: 20000 });
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => window.__eras.modes.door.waiting, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const blurred = await state();
  check(blurred.open && blurred.waiting && !blurred.slipping && blurred.prompt === 'visible' && blurred.taps === 'none', 'a blur during a hold keeps the door open and asks to HOLD', blurred);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.keyboard.up('KeyQ');
  await page.keyboard.down('KeyQ');
  await page.waitForFunction(() => !window.__eras.modes.door.waiting, null, { timeout: 20000 }).catch(() => {});
  const again = await state();
  check(again.open && !again.waiting && again.prompt === 'hidden' && again.heard === 'doorOpen', 'taking the hold up again carries on without a slip', again);
  await page.keyboard.up('KeyQ');
  await page.waitForFunction(() => window.__heard.includes('doorClosed'), null, { timeout: 30000 }).catch(() => {});
  const shut = await state();
  check(!shut.open && shut.heard === 'doorOpen,doorSlip,doorClosed', 'letting go of the key does slip', shut);
  await close();

  // The real pause overlay, outside the test sandbox.
  const real = await level('scrubber', { quality: 'low', test: false, view: PHONE });
  const p = real.page;
  const cta = await p.locator('#play-cta').boundingBox();
  for (let i = 0; i < 2; i++) await p.touchscreen.tap(cta.x + cta.width / 2, cta.y + cta.height / 2); // the sound, then play
  await p.waitForFunction(() => window.__sh.getState().playing, null, { timeout: 15000 });
  await p.evaluate(() => {
    window.__eras.link.shift.setGate(null);
    window.__sh.setTimeline(1);
    window.__eras.modes.setMode('door', { canCommit: () => false });
  });
  await p.keyboard.down('KeyQ');
  await p.waitForFunction(() => window.__eras.modes.door.heldSeconds > 0.1, null, { timeout: 20000 }); // its clock runs
  await p.keyboard.press('Escape');
  await p.waitForFunction(() => !window.__sh.getState().playing, null, { timeout: 20000 });
  const at = await p.evaluate(() => window.__eras.modes.door);
  await p.keyboard.up('KeyQ');
  await p.waitForTimeout(3000);
  const paused = await p.evaluate(() => window.__eras.modes.door);
  check(paused.open && !paused.slipping && Math.abs(paused.left - at.left) < 0.1, 'the pause overlay stops the door clock and is no slip', { at, paused });
  await real.close();
}

async function touch() {
  const { page, close } = await level('bulwark', { quality: 'low', view: PHONE });
  await page.evaluate(() => {
    window.__sh.setTimeline(1);
    window.__eras.modes.setMode('overlap');
    window.__sh.setPaused(false);
  });
  const buttons = await page.evaluate(() => [...document.querySelectorAll('.touch-btn')].filter((el) => el.getBoundingClientRect().width > 0).map((el) => {
    const r = el.getBoundingClientRect();
    const mid = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { action: el.dataset.touchAction, x: r.left + r.width / 2, y: r.top + r.height / 2, free: mid === el || el.contains(mid) };
  }));
  check(buttons.every((b) => b.free), 'phone: nothing hidden lies over a button', buttons.filter((b) => !b.free));
  const shift = buttons.find((b) => b.action === 'shift');
  const fire = buttons.filter((b) => b.action === 'fire').sort((a, b) => a.x - b.x)[0];
  const cdp = await page.context().newCDPSession(page);
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const before = await page.evaluate(() => ({ yaw: window.__sh.player.yaw, shots: window.__sh.weapon.shotsFired }));
  await send('touchStart', [{ x: shift.x, y: shift.y, id: 1 }]);
  await page.waitForFunction(() => window.__eras.modes.isDual, null, { timeout: 20000 }).catch(() => {});
  await send('touchStart', [{ x: shift.x, y: shift.y, id: 1 }, { x: fire.x, y: fire.y, id: 2 }]);
  for (let i = 1; i <= 6; i++) await send('touchMove', [{ x: shift.x - i * 12, y: shift.y, id: 1 }, { x: fire.x, y: fire.y, id: 2 }]);
  await page.waitForFunction((n) => window.__sh.weapon.shotsFired > n, before.shots, { timeout: 20000 }).catch(() => {});
  const during = await page.evaluate(() => ({ yaw: window.__sh.player.yaw, shots: window.__sh.weapon.shotsFired, heard: window.__heard.join() }));
  check(during.heard.startsWith('overlapStart') && Math.abs(during.yaw - before.yaw) > 0.05 && during.shots > before.shots, 'phone: SHIFT held, the same finger turns, the left FIRE fires', { before, during });
  await send('touchEnd', []);
  await page.waitForFunction(() => !window.__eras.modes.isDual, null, { timeout: 20000 }).catch(() => {});
  check(await page.evaluate(() => window.__heard.at(-1) === 'overlapEnd'), 'phone: lifting the finger ends Overlap');
  await close();
}

async function pad() {
  const { page, close } = await level('scrubber', { quality: 'low' });
  await page.evaluate(() => {
    window.__sh.setTimeline(1);
    window.__eras.modes.setMode('door', { canCommit: () => false });
    window.__inspected = false;
    window.__sh.setPaused(false);
  });
  const p = padOf(page);
  await p.set({ 3: 1 });
  await page.waitForFunction(() => window.__eras.modes.door.heldSeconds > 1, null, { timeout: 40000 }).catch(() => {});
  const r = await page.evaluate(() => ({ door: window.__eras.modes.door, inspect: window.__sh.getState().input.counts.inspect, heard: window.__heard.join() }));
  check(r.door.open && r.door.heldSeconds > 1 && !r.inspect && r.heard === 'doorOpen', 'pad: Y held keeps the door open and never inspects the weapon', r);
  await p.set({ 4: 1 });
  await page.waitForTimeout(600);
  const lb = await page.evaluate(() => window.__eras.modes.door);
  check(lb.open && !lb.slipping, 'pad: LB holds it as well', lb);
  await p.set({});
  await close();
}

async function flash() {
  const { page, close } = await level('spine', { quality: 'high' });
  const r = await page.evaluate(() => {
    const sh = window.__sh;
    const { modes: m, link } = window.__eras;
    link.settings.setReducedFlash(true);
    const u = link.post.uniforms;
    let worst = 0;
    const look = () => {
      const w = u.uWash.value;
      worst = Math.max(worst, u.uFlash.value * u.uFlashScale.value, w.r, w.g, w.b, u.uPushback.value);
    };
    for (const [mode, can] of [['tether', false], ['overlap', false], ['door', false], ['door', true], ['dead', false]]) {
      sh.setTimeline(1);
      m.setMode(mode, { canCommit: () => can });
      for (let i = 0; i < 280; i++) {
        sh.simulate({ shift: i < 40, shiftPressed: i === 0 }, 1 / 60, 1 / 60, { renderNow: false });
        look();
      }
    }
    m.setMode('tap');
    return { worst, heard: [...new Set(window.__heard)] };
  });
  check(r.worst === 0 && r.heard.includes('doorRelease') && r.heard.includes('tetherReturn'), 'reduced flash: no flash, wash or glitch in any mode', r);
  await close();
}

/** Two soldiers of the level's own, one from each era, side by side in front of the player. */
const stagePair = (page) => page.evaluate(() => {
  const { link, createPairs } = window.__eras;
  const enemies = link.getEnemies();
  const { pos, yaw } = link.player;
  const spot = (side, ahead) => ({ x: pos.x - Math.sin(yaw) * ahead + Math.cos(yaw) * side, y: pos.y, z: pos.z - Math.cos(yaw) * ahead - Math.sin(yaw) * side });
  const box = { minX: pos.x - 30, maxX: pos.x + 30, minZ: pos.z - 30, maxZ: pos.z + 30 };
  enemies.spawnGroup('pair', [
    { id: 'pair-then', variant: 'asf', timeline: 0, yaw: yaw, bounds: box, ...spot(-1.9, 6.5) },
    { id: 'pair-now', variant: 'salvage', timeline: 1, yaw: yaw, bounds: box, ...spot(0.75, 6.5) },
  ], { active: true });
  const [a, b] = ['pair-then', 'pair-now'].map((id) => enemies.enemies.find((e) => e.id === id));
  window.__pairs = createPairs({ enemies });
  window.__broken = 0;
  return window.__pairs.link(a, b, { onBreak: () => (window.__broken += 1) });
});

async function pairs() {
  const { page, close } = await level('scrubber', { quality: 'high', view: WIDE });
  await page.evaluate(() => {
    const sh = window.__sh;
    sh.setTimeline(1);
    window.__eras.modes.setMode('overlap');
    window.__eras.link.settings.setHoldToKeepOpen(true);
    sh.simulate({}, 0.1);
    window.__programs = sh.getPrograms();
    window.__before = sh.programCount;
  });
  const linked = await stagePair(page);
  const r = await page.evaluate(() => {
    const sh = window.__sh;
    const enemies = window.__eras.link.getEnemies().enemies;
    const [a, b] = ['pair-then', 'pair-now'].map((id) => enemies.find((e) => e.id === id));
    sh.simulate({ shift: true }, 0.4);
    const hit = (e, n) => e.hit(e.getWorldAimPoint(), e.pos.clone().set(0, 0, 1), n, false, window.__eras.link.player.pos);
    const ghosted = window.__eras.link.ghost.amount;
    hit(a, 40);
    const alone = a.health;
    window.__pairs.tick(0.05);
    return { linked: window.__pairs.size, alone, ghosted, b: b.health };
  });
  check(linked && r.linked === 1 && r.alone === 94 && r.ghosted === 1, 'a hit on one half is worth 15 percent', r);
  await page.evaluate(() => {
    window.__pairs.tick(0.03);
    window.__eras.link.post.render(1 / 60);
  });
  console.log('     picture', await shot(page, 'e-pair-link.png'));
  const seen = await page.evaluate(() => {
    const { link } = window.__eras;
    const { composer } = link.post;
    const ghost = composer.passes.find((p) => p.masks);
    const his = link.getEnemies().enemies.find((e) => e.id === 'pair-now').visualRoot;
    const count = () => {
      link.post.render(1 / 60);
      const { width, height } = ghost.target;
      const pixels = new Uint16Array(width * height * 4);
      composer.renderer.readRenderTargetPixels(ghost.target, 0, 0, width, height, pixels);
      return pixels;
    };
    const there = count();
    his.visible = false;
    const away = count();
    his.visible = true;
    let differs = 0;
    for (let i = 0; i < there.length; i += 4) if (there[i] !== away[i] || there[i + 3] !== away[i + 3]) differs += 1;
    return differs;
  });
  check(seen > 500, 'the soldier of the other era is drawn in the ghost', `${seen} pixels`);
  const done = await page.evaluate(() => {
    const enemies = window.__eras.link.getEnemies().enemies;
    const [a, b] = ['pair-then', 'pair-now'].map((id) => enemies.find((e) => e.id === id));
    b.hit(b.getWorldAimPoint(), b.pos.clone().set(0, 0, 1), 40, false, null);
    window.__sh.simulate({}, 0.1);
    return { a: a.health, b: b.health, broken: window.__broken, size: window.__pairs.size };
  });
  check(done.a === 60 && done.b === 60 && done.broken === 1 && done.size === 0, 'both inside the window break the link and count in full', done);
  await samePrograms(page, await page.evaluate(() => window.__before), 'the link and both soldiers compile nothing', check);
  await close();
}

async function pictures() {
  const views = { overlap: ['bulwark', 1], door: ['spine', 0] };
  for (const [name, [id, era]] of Object.entries(views)) {
    const { page, close } = await level(id, { quality: 'high', view: WIDE });
    const r = await openDoor(page, era);
    check(r.dual, `picture: ${name} in ${id}`, r);
    console.log('     picture', await shot(page, name === 'door' ? 'e-door-held.png' : 'e-overlap.png'));
    if (name === 'door') {
      await page.evaluate(() => {
        const sh = window.__sh;
        sh.setTimeline(1);
        window.__eras.modes.setMode('tether');
        sh.simulate({ shift: true }, 1 / 60);
        sh.simulate({}, 3.4);
      });
      const warn = await page.evaluate(() => window.__eras.modes.meter);
      check(warn.state === 'warn' && warn.value < 0.2, 'picture: the tether warns before it pulls', warn);
      console.log('     picture', await shot(page, 'e-tether-warn.png'));
    }
    await close();
  }
  const phone = await level('bulwark', { quality: 'low', view: PHONE });
  const r = await openDoor(phone.page, 1);
  check(r.dual, 'picture: Overlap on a phone', r);
  console.log('     picture', await shot(phone.page, 'e-overlap-phone.png'));
  await phone.close();
}

async function tone() {
  const { page, close } = await level('bulwark', { quality: 'high', view: WIDE });
  for (const name of ['agx', 'aces']) {
    await page.evaluate((which) => {
      const { post } = window.__eras.link;
      post.composer.renderer.toneMapping = which === 'aces' ? 4 : 6; // THREE.ACESFilmicToneMapping, THREE.AgXToneMapping
      window.__sh.simulate({}, 1 / 60);
    }, name);
    console.log('     picture', await shot(page, `e-tone-${name}.png`));
  }
  await close();
}

const SECTIONS = { title, modes, hundred, draws, holds, touch, pad, flash, pairs, pictures };
if (process.env.TONE) SECTIONS.tone = tone;
const asked = process.argv.slice(2).filter((n) => SECTIONS[n]);
try {
  await runSections(SECTIONS, asked.length ? asked : Object.keys(SECTIONS), browser, check);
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
console.log('Eras verified.');
