import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = process.env.SHOTS_DIR || './.shots';
const SHOT_MOBILE = path.join(SHOTS_DIR, 'u-mobile.png');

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

function assertCheck(failures, ok, label, detail) {
  if (!ok) {
    failures.push(`${label}: ${detail}`);
  }
}

function attachErrorCollectors(page, bucket, tag) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      bucket.consoleErrors.push(`[${tag}] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    bucket.pageErrors.push(`[${tag}] ${err.stack || err.message || String(err)}`);
  });
  page.on('requestfailed', (req) => {
    bucket.failedRequests.push(`[${tag}] ${req.url()} (${req.failure()?.errorText || 'failed'})`);
  });
}

async function waitReady(page) {
  await page.waitForFunction(() => Boolean(window.__sh && window.__sh.ready === true), null, {
    timeout: 120000,
  });
}

/** Play loads the level before it hands over control; warming its shaders takes software WebGL a minute and more. */
async function waitStarted(page) {
  await page.waitForFunction(
    () => window.__sh.getState().playing && document.getElementById('loading-screen').classList.contains('hidden'),
    null,
    { timeout: 240000 }
  );
}

async function waitFrames(page, deltaFrames = 3) {
  const startFrames = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
  await page.waitForFunction(
    (target) => (window.__sh?.getState?.()?.telemetry?.frameCount ?? 0) >= target,
    startFrames + deltaFrames,
    { timeout: 60000 }
  );
  return page.evaluate(() => window.__sh.getState().telemetry.frameCount);
}

/**
 * Performs a real browser touch drag via CDP Input.dispatchTouchEvent so Chromium
 * generates trusted PointerEvents with pointerType: 'touch'.
 */
async function cdpTouchDrag(cdp, page, { startX, startY, endX, endY, steps = 8, holdFrames = 0, id = 1 }) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: Math.round(startX), y: Math.round(startY), id, radiusX: 12, radiusY: 12, force: 1 }],
  });
  await waitFrames(page, 1);

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = startX + (endX - startX) * t;
    const y = startY + (endY - startY) * t;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.round(x), y: Math.round(y), id, radiusX: 12, radiusY: 12, force: 1 }],
    });
    await waitFrames(page, 1);
  }

  if (holdFrames > 0) {
    await waitFrames(page, holdFrames);
  }

  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await waitFrames(page, 1);
}

/** Software WebGL draws the high tier at 1280x720 about once a second. What the keys and sticks do is the same at the low one. */
function lowTier(rawUrl) {
  const u = new URL(rawUrl);
  if (!u.searchParams.has('low')) u.searchParams.set('low', '1');
  return u.toString();
}

async function runDesktopCheck(browser, baseUrl, errors, failures) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    hasTouch: false,
  });
  const page = await context.newPage();
  attachErrorCollectors(page, errors, 'desktop');

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await waitFrames(page, 2);

    const desktopInfo = await page.evaluate(() => {
      const sh = window.__sh;
      const overlay = document.getElementById('play-overlay');
      const cta = document.getElementById('play-cta')?.textContent?.trim() || '';
      const status = document.getElementById('play-status')?.textContent?.trim() || '';
      return {
        quality: sh.quality,
        input: sh.input,
        overlayVisible: overlay ? !overlay.classList.contains('hidden') : false,
        cta,
        status,
      };
    });

    assertCheck(failures, desktopInfo.quality === 'High', 'desktop default quality', `got ${desktopInfo.quality}`);
    assertCheck(
      failures,
      desktopInfo.input?.activeDevice === 'kbm',
      'desktop activeDevice',
      `got ${desktopInfo.input?.activeDevice}`
    );
    assertCheck(
      failures,
      desktopInfo.input?.touchUIVisible === false,
      'desktop touch UI hidden',
      `got ${desktopInfo.input?.touchUIVisible}`
    );
    assertCheck(
      failures,
      desktopInfo.overlayVisible && desktopInfo.cta === 'CLICK FOR SOUND',
      'desktop play overlay',
      `visible=${desktopInfo.overlayVisible}, cta="${desktopInfo.cta}"`
    );
    assertCheck(
      failures,
      desktopInfo.status.toLowerCase().includes('pointer lock'),
      'desktop pointer lock status',
      `got "${desktopInfo.status}"`
    );

    // Two step title: the first click only turns the sound on and offers PLAY.
    await page.mouse.click(640, 660);
    await waitFrames(page, 2);
    const afterSound = await page.evaluate(() => ({
      overlayVisible: !document.getElementById('play-overlay').classList.contains('hidden'),
      cta: document.getElementById('play-cta')?.textContent?.trim() || '',
      status: document.getElementById('play-status')?.textContent?.trim() || '',
      playing: window.__sh.getState().playing,
    }));
    assertCheck(
      failures,
      afterSound.overlayVisible && !afterSound.playing && afterSound.cta === 'PLAY' && afterSound.status.toLowerCase().includes('pointer lock'),
      'desktop first click turns the sound on, then offers PLAY',
      JSON.stringify(afterSound)
    );

    // Verify desktop test-mode keyboard shift still behaves identically.
    const testUrl = new URL(lowTier(baseUrl));
    testUrl.searchParams.set('test', '1');
    await page.goto(testUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await waitFrames(page, 2);

    // The Sealing opens with the Escapement locked, so the key is tried out on the block, where it is not.
    await page.evaluate(() => {
      window.__sh.teleport(-14, 0, 0.8, -Math.PI / 2, 0);
      window.__sh.simulate({}, 1, 1 / 60, { renderNow: false });
    });
    const startTimeline = await page.evaluate(() => window.__sh.timeline);
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', key: 'q', bubbles: true }));
    });
    await page.waitForFunction((prev) => window.__sh.timeline !== prev, startTimeline, {
      timeout: 30000,
    });
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ', key: 'q', bubbles: true }));
    });

    const postKeyInput = await page.evaluate(() => window.__sh.input);
    assertCheck(
      failures,
      postKeyInput.activeDevice === 'kbm' && postKeyInput.counts.shift >= 1,
      'desktop KeyQ shift',
      JSON.stringify(postKeyInput)
    );

    // Desktop KeyF inspect starts inspect, and mouse fire cancels it cleanly.
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', bubbles: true }));
    });
    await waitFrames(page, 2);
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF', key: 'f', bubbles: true }));
    });
    const inspectAfterKeyF = await page.evaluate(() => ({
      active: window.__sh.vm.getState().inspect.active,
      inspectCount: window.__sh.input.counts.inspect,
    }));
    assertCheck(
      failures,
      inspectAfterKeyF.active === true && inspectAfterKeyF.inspectCount >= 1,
      'desktop KeyF triggers weapon inspect',
      JSON.stringify(inspectAfterKeyF)
    );

    // Desktop shooting test: aim at THEN target via __sh.teleport and hold LMB on canvas.
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.setTimeline(0);
      sh.resetCombat();
      const t = sh.targets.list.find((item) => item.id === 'then-range-1');
      const sx = -2.0;
      const sz = -0.6;
      const dx = t.aimPoint.x - sx;
      const dy = t.aimPoint.y - 1.64;
      const dz = t.aimPoint.z - sz;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      sh.teleport(sx, 0, sz, yaw, pitch);
    });
    await waitFrames(page, 2);

    const desktopWeaponBefore = await page.evaluate(() => window.__sh.weapon);
    await page.mouse.move(640, 360);
    await page.mouse.down({ button: 'left' });
    await waitFrames(page, 6);
    await page.mouse.up({ button: 'left' });
    await waitFrames(page, 1);
    const desktopWeaponAfter = await page.evaluate(() => window.__sh.weapon);

    assertCheck(
      failures,
      desktopWeaponAfter.shotsFired > desktopWeaponBefore.shotsFired &&
        desktopWeaponAfter.ammo < desktopWeaponBefore.ammo &&
        desktopWeaponAfter.hits > desktopWeaponBefore.hits,
      'desktop mouse down fires, drops ammo, and hits target',
      `before=${JSON.stringify(desktopWeaponBefore)}, after=${JSON.stringify(desktopWeaponAfter)}`
    );

    return { desktopInfo, postKeyInput, desktopWeaponBefore, desktopWeaponAfter };
  } finally {
    await context.close();
  }
}

async function runMobileCheck(browser, baseUrl, errors, failures) {
  // iPhone 13/14 landscape viewport with touch enabled.
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  attachErrorCollectors(page, errors, 'mobile');

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await waitFrames(page, 2);

    const preTap = await page.evaluate(() => {
      const sh = window.__sh;
      const overlay = document.getElementById('play-overlay');
      const overlayText = overlay ? overlay.innerText : '';
      return {
        quality: sh.quality,
        input: sh.input,
        overlayVisible: overlay ? !overlay.classList.contains('hidden') : false,
        cta: document.getElementById('play-cta')?.textContent?.trim() || '',
        overlayText,
      };
    });

    assertCheck(
      failures,
      preTap.quality === 'Low',
      'mobile default Low quality',
      `expected Low, got ${preTap.quality}`
    );
    assertCheck(
      failures,
      preTap.overlayVisible && preTap.cta === 'TAP FOR SOUND',
      'mobile TAP FOR SOUND overlay',
      `visible=${preTap.overlayVisible}, cta="${preTap.cta}"`
    );
    assertCheck(
      failures,
      !preTap.overlayText.toLowerCase().includes('pointer lock'),
      'mobile overlay omits pointer lock wording',
      `overlayText="${preTap.overlayText}"`
    );
    assertCheck(
      failures,
      preTap.input.touchUIVisible === false,
      'mobile touch UI hidden behind play overlay',
      `got ${preTap.input.touchUIVisible}`
    );

    // First tap: sound only. The overlay stays up and offers PLAY.
    await page.tap('#play-cta'); // the middle of the overlay is a mission card
    await waitFrames(page, 2);
    const afterSound = await page.evaluate(() => ({
      overlayVisible: !document.getElementById('play-overlay').classList.contains('hidden'),
      cta: document.getElementById('play-cta')?.textContent?.trim() || '',
      overlayText: document.getElementById('play-overlay').innerText,
      playing: window.__sh.getState().playing,
      touchUIVisible: window.__sh.input.touchUIVisible,
    }));
    assertCheck(
      failures,
      afterSound.overlayVisible && !afterSound.playing && afterSound.cta === 'PLAY' && afterSound.touchUIVisible === false &&
        !afterSound.overlayText.toLowerCase().includes('pointer lock'),
      'mobile first tap turns the sound on, then offers PLAY',
      JSON.stringify(afterSound)
    );

    // Second tap: play.
    await page.tap('#play-cta'); // the middle of the overlay is a mission card
    await waitStarted(page);
    const framesBefore = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
    const framesAfter = await waitFrames(page, 4);

    const postTap = await page.evaluate(() => {
      const sh = window.__sh;
      const overlay = document.getElementById('play-overlay');
      const touchEl = document.getElementById('touch-controls');
      const style = touchEl ? window.getComputedStyle(touchEl) : null;
      const stickRect = document.getElementById('touch-stick')?.getBoundingClientRect() || null;
      return {
        overlayHidden: overlay ? overlay.classList.contains('hidden') : false,
        playing: sh.getState().playing,
        pointerLocked: sh.pointerLocked,
        input: sh.input,
        touchDisplay: style ? style.display : 'none',
        stickRect: stickRect
          ? {
              x: stickRect.x,
              y: stickRect.y,
              width: stickRect.width,
              height: stickRect.height,
            }
          : null,
      };
    });

    assertCheck(
      failures,
      postTap.overlayHidden && postTap.playing && !postTap.pointerLocked,
      'mobile tap starts without pointer lock',
      JSON.stringify({ overlayHidden: postTap.overlayHidden, playing: postTap.playing, pointerLocked: postTap.pointerLocked })
    );
    assertCheck(
      failures,
      framesAfter > framesBefore,
      'mobile loop running after tap',
      `frames ${framesBefore} -> ${framesAfter}`
    );
    assertCheck(
      failures,
      postTap.input.activeDevice === 'touch' &&
        postTap.input.touchUIVisible === true &&
        postTap.touchDisplay !== 'none',
      'mobile touch UI visible after tap',
      JSON.stringify({ activeDevice: postTap.input.activeDevice, touchUIVisible: postTap.input.touchUIVisible, touchDisplay: postTap.touchDisplay })
    );

    // Position at the Merrow street vantage and capture landscape mobile screenshot with touch UI visible.
    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
    });
    await waitFrames(page, 2);
    await page.screenshot({ path: SHOT_MOBILE, type: 'png' });

    // Scripted right-half touch drag -> confirm camera yaw changes (with zero jump on initial land).
    const yawBeforeLook = await page.evaluate(() => window.__sh.player.yaw);
    await cdpTouchDrag(cdp, page, {
      startX: 620,
      startY: 130,
      endX: 490,
      endY: 130,
      steps: 6,
      id: 1,
    });
    const yawAfterLook = await page.evaluate(() => window.__sh.player.yaw);
    const yawDelta = Math.abs(yawAfterLook - yawBeforeLook);
    assertCheck(
      failures,
      yawDelta > 0.15,
      'mobile right-half drag changes camera yaw',
      `yaw ${yawBeforeLook} -> ${yawAfterLook} (delta=${yawDelta.toFixed(4)})`
    );

    // Scripted left-stick drag -> confirm player moves.
    await page.evaluate(() => {
      const sh = window.__sh;
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
    });
    await waitFrames(page, 1);
    const posBeforeMove = await page.evaluate(() => ({
      x: window.__sh.player.x,
      z: window.__sh.player.z,
    }));

    // The stick is a floating one now (hidden until a thumb lands), so start the drag in open left-side space.
    const stickShown = Boolean(postTap.stickRect && postTap.stickRect.width > 2);
    const stickCenterX = stickShown ? postTap.stickRect.x + postTap.stickRect.width * 0.5 : 110;
    const stickCenterY = stickShown ? postTap.stickRect.y + postTap.stickRect.height * 0.5 : 300;

    await cdpTouchDrag(cdp, page, {
      startX: stickCenterX,
      startY: stickCenterY,
      endX: stickCenterX,
      endY: stickCenterY - 46,
      steps: 4,
      holdFrames: 8,
      id: 2,
    });

    const posAfterMove = await page.evaluate(() => ({
      x: window.__sh.player.x,
      z: window.__sh.player.z,
    }));
    const movedDist = Math.hypot(
      posAfterMove.x - posBeforeMove.x,
      posAfterMove.z - posBeforeMove.z
    );
    assertCheck(
      failures,
      movedDist > 0.25,
      'mobile left-stick drag moves player',
      `pos (${posBeforeMove.x}, ${posBeforeMove.z}) -> (${posAfterMove.x}, ${posAfterMove.z}), dist=${movedDist.toFixed(3)}`
    );

    // Touch FIRE button hold: aim at THEN target, hold FIRE continuously, and verify
    // shots fire, ammo drops, target hit registers, and multi-touch move still works.
    const touchFireSetup = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setTimeline(0);
      sh.resetCombat();
      const t = sh.targets.list.find((item) => item.id === 'then-range-1');
      const sx = -2.0;
      const sz = -0.6;
      const dx = t.aimPoint.x - sx;
      const dy = t.aimPoint.y - 1.64;
      const dz = t.aimPoint.z - sz;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      sh.teleport(sx, 0, sz, yaw, pitch);
      const fireBtn = document.querySelector('[data-touch-action="fire"]');
      const rect = fireBtn ? fireBtn.getBoundingClientRect() : null;
      return {
        weaponBefore: sh.weapon,
        posBefore: { x: sh.player.x, z: sh.player.z },
        fireRect: rect
          ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
          : null,
      };
    });
    await waitFrames(page, 2);

    const fireX = touchFireSetup.fireRect
      ? Math.round(touchFireSetup.fireRect.x + touchFireSetup.fireRect.width * 0.5)
      : 780;
    const fireY = touchFireSetup.fireRect
      ? Math.round(touchFireSetup.fireRect.y + touchFireSetup.fireRect.height * 0.5)
      : 325;

    // Hold FIRE finger down: first 3 frames aimed dead-center to register target hit,
    // then add a second finger dragging the left stick while STILL holding FIRE.
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: fireX, y: fireY, id: 10, radiusX: 14, radiusY: 14, force: 1 }],
    });
    await waitFrames(page, 4);

    // Add second simultaneous touch on left stick while keeping FIRE finger held.
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: fireX, y: fireY, id: 10, radiusX: 14, radiusY: 14, force: 1 },
        { x: Math.round(stickCenterX), y: Math.round(stickCenterY), id: 11, radiusX: 12, radiusY: 12, force: 1 },
      ],
    });
    await waitFrames(page, 1);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: fireX, y: fireY, id: 10, radiusX: 14, radiusY: 14, force: 1 },
        { x: Math.round(stickCenterX), y: Math.round(stickCenterY - 44), id: 11, radiusX: 12, radiusY: 12, force: 1 },
      ],
    });
    await waitFrames(page, 5);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
    await waitFrames(page, 1);

    const touchFireAfter = await page.evaluate(() => ({
      weapon: window.__sh.weapon,
      pos: { x: window.__sh.player.x, z: window.__sh.player.z },
    }));
    const touchFireMoveDist = Math.hypot(
      touchFireAfter.pos.x - touchFireSetup.posBefore.x,
      touchFireAfter.pos.z - touchFireSetup.posBefore.z
    );
    assertCheck(
      failures,
      touchFireAfter.weapon.shotsFired >= touchFireSetup.weaponBefore.shotsFired + 2 &&
        touchFireAfter.weapon.ammo <= touchFireSetup.weaponBefore.ammo - 2 &&
        touchFireAfter.weapon.hits >= touchFireSetup.weaponBefore.hits + 1 &&
        touchFireMoveDist > 0.1,
      'mobile touch FIRE hold fires continuously, drops ammo, hits target, and allows simultaneous move',
      `before=${JSON.stringify(touchFireSetup.weaponBefore)}, after=${JSON.stringify(touchFireAfter.weapon)}, moveDist=${touchFireMoveDist.toFixed(3)}`
    );

    // Confirm touch UI hides when keyboard becomes active and reappears on next touch.
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }));
    });
    await waitFrames(page, 1);
    const afterKbm = await page.evaluate(() => window.__sh.input);
    assertCheck(
      failures,
      afterKbm.activeDevice === 'kbm' && afterKbm.touchUIVisible === false,
      'touch UI hides when kbm becomes active',
      JSON.stringify({ activeDevice: afterKbm.activeDevice, touchUIVisible: afterKbm.touchUIVisible })
    );

    await page.touchscreen.tap(550, 140);
    await waitFrames(page, 1);
    const afterReturnTouch = await page.evaluate(() => window.__sh.input);
    assertCheck(
      failures,
      afterReturnTouch.activeDevice === 'touch' && afterReturnTouch.touchUIVisible === true,
      'touch UI reappears on next touch',
      JSON.stringify({ activeDevice: afterReturnTouch.activeDevice, touchUIVisible: afterReturnTouch.touchUIVisible })
    );

    // Verify ?low=0 overrides mobile Low default to High.
    const highUrl = new URL(baseUrl);
    highUrl.searchParams.set('low', '0');
    await page.goto(highUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    const overrideQuality = await page.evaluate(() => window.__sh.quality);
    assertCheck(
      failures,
      overrideQuality === 'High',
      'mobile ?low=0 quality override',
      `expected High, got ${overrideQuality}`
    );

    return {
      defaultQuality: preTap.quality,
      overrideQuality,
      yawDelta: Number(yawDelta.toFixed(4)),
      movedDist: Number(movedDist.toFixed(4)),
      touchShotsFired: touchFireAfter.weapon.shotsFired - touchFireSetup.weaponBefore.shotsFired,
      touchHits: touchFireAfter.weapon.hits - touchFireSetup.weaponBefore.hits,
      screenshot: SHOT_MOBILE,
    };
  } finally {
    await context.close();
  }
}

async function runGamepadCheck(browser, rawUrl, errors, failures) {
  const baseUrl = lowTier(rawUrl);
  const context = await browser.newContext({
    viewport: { width: 640, height: 360 }, // nothing here looks at the picture
    deviceScaleFactor: 1,
    hasTouch: false,
  });
  const page = await context.newPage();
  attachErrorCollectors(page, errors, 'gamepad');

  // Stub navigator.getGamepads with a mutable standard gamepad before app boot.
  await page.addInitScript(() => {
    const makeButtons = () =>
      Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 }));
    const fakePad = {
      id: 'SECOND HAND Virtual Standard Controller',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: makeButtons(),
      vibrationActuator: null,
    };
    window.__fakePad = fakePad;
    navigator.getGamepads = () => [fakePad, null, null, null];
  });

  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await waitFrames(page, 2);

    const overlayBefore = await page.evaluate(
      () => !document.getElementById('play-overlay').classList.contains('hidden')
    );
    assertCheck(failures, overlayBefore === true, 'gamepad initial overlay visible', `got ${overlayBefore}`);

    // Press A (button 0) to start game from play overlay without pointer lock.
    await page.evaluate(() => {
      window.__fakePad.buttons[0] = { pressed: true, touched: true, value: 1 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 2);
    await page.evaluate(() => {
      window.__fakePad.buttons[0] = { pressed: false, touched: false, value: 0 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitStarted(page);
    await waitFrames(page, 2);

    const afterStart = await page.evaluate(() => ({
      overlayHidden: document.getElementById('play-overlay').classList.contains('hidden'),
      playing: window.__sh.getState().playing,
      input: window.__sh.input,
    }));
    assertCheck(
      failures,
      afterStart.overlayHidden &&
        afterStart.playing &&
        afterStart.input.activeDevice === 'gamepad' &&
        afterStart.input.touchUIVisible === false,
      'gamepad button starts game from play overlay',
      JSON.stringify(afterStart)
    );

    // Move player to open lane and push left stick forward (axes[1] = -0.9).
    await page.evaluate(() => {
      window.__sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
    });
    await waitFrames(page, 1);
    const posBefore = await page.evaluate(() => ({
      x: window.__sh.player.x,
      z: window.__sh.player.z,
    }));

    await page.evaluate(() => {
      window.__fakePad.axes[1] = -0.9;
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 8);
    await page.evaluate(() => {
      window.__fakePad.axes[1] = 0;
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 1);

    const posAfter = await page.evaluate(() => ({
      x: window.__sh.player.x,
      z: window.__sh.player.z,
    }));
    const padMovedDist = Math.hypot(posAfter.x - posBefore.x, posAfter.z - posBefore.z);
    assertCheck(
      failures,
      padMovedDist > 0.25,
      'gamepad left stick moves player',
      `dist=${padMovedDist.toFixed(4)}`
    );

    // Push right stick right (axes[2] = 0.85) -> confirm camera yaw turns.
    const yawBefore = await page.evaluate(() => window.__sh.player.yaw);
    await page.evaluate(() => {
      window.__fakePad.axes[2] = 0.85;
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 8);
    await page.evaluate(() => {
      window.__fakePad.axes[2] = 0;
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 1);
    const yawAfter = await page.evaluate(() => window.__sh.player.yaw);
    const padYawDelta = Math.abs(yawAfter - yawBefore);
    assertCheck(
      failures,
      padYawDelta > 0.08,
      'gamepad right stick turns camera',
      `yaw ${yawBefore} -> ${yawAfter} (delta=${padYawDelta.toFixed(4)})`
    );

    // Hold RT (7) fire and LT (6) aim aimed directly at THEN target `then-range-1`:
    // confirm actions, shots fired, ammo drop, target hit, and player.ads.
    const padWeaponBefore = await page.evaluate(() => {
      const sh = window.__sh;
      sh.setTimeline(0);
      sh.resetCombat();
      const t = sh.targets.list.find((item) => item.id === 'then-range-1');
      const sx = -2.0;
      const sz = -0.6;
      const dx = t.aimPoint.x - sx;
      const dy = t.aimPoint.y - 1.64;
      const dz = t.aimPoint.z - sz;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      sh.teleport(sx, 0, sz, yaw, pitch);
      return sh.weapon;
    });
    await waitFrames(page, 2);

    await page.evaluate(() => {
      window.__fakePad.buttons[7] = { pressed: true, touched: true, value: 1 };
      window.__fakePad.buttons[6] = { pressed: true, touched: true, value: 1 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 6);
    const triggerState = await page.evaluate(() => ({
      input: window.__sh.input,
      playerAds: window.__sh.player.ads,
      weapon: window.__sh.weapon,
    }));
    await page.evaluate(() => {
      window.__fakePad.buttons[7] = { pressed: false, touched: false, value: 0 };
      window.__fakePad.buttons[6] = { pressed: false, touched: false, value: 0 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 2);

    // Also verify analog RT trigger value > 0.5 (without pressed boolean) fires.
    const shotsBeforeAnalogRt = triggerState.weapon.shotsFired;
    await page.evaluate(() => {
      window.__fakePad.buttons[7] = { pressed: false, touched: true, value: 0.75 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 3);
    const analogRtWeapon = await page.evaluate(() => window.__sh.weapon);
    await page.evaluate(() => {
      window.__fakePad.buttons[7] = { pressed: false, touched: false, value: 0 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 1);

    assertCheck(
      failures,
      triggerState.input.actions.fire === true && triggerState.input.counts.fire >= 1,
      'gamepad RT fire action and counter',
      JSON.stringify({ fire: triggerState.input.actions.fire, fireCount: triggerState.input.counts.fire })
    );
    assertCheck(
      failures,
      triggerState.weapon.shotsFired > padWeaponBefore.shotsFired &&
        triggerState.weapon.ammo < padWeaponBefore.ammo &&
        triggerState.weapon.hits > padWeaponBefore.hits &&
        analogRtWeapon.shotsFired > shotsBeforeAnalogRt,
      'gamepad RT fires, drops ammo, hits target, and responds to analog value > 0.5',
      `before=${JSON.stringify(padWeaponBefore)}, during=${JSON.stringify(triggerState.weapon)}, analog=${JSON.stringify(analogRtWeapon)}`
    );
    assertCheck(
      failures,
      triggerState.input.actions.aim === true &&
        triggerState.input.actions.ads === true &&
        triggerState.playerAds === true,
      'gamepad LT aim action',
      JSON.stringify({ aim: triggerState.input.actions.aim, playerAds: triggerState.playerAds })
    );

    // Press Y (3) shift -> confirm timeline shifts.
    const tlBefore = await page.evaluate(() => window.__sh.timeline);
    await page.evaluate(() => {
      window.__fakePad.buttons[3] = { pressed: true, touched: true, value: 1 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 2);
    await page.evaluate(() => {
      window.__fakePad.buttons[3] = { pressed: false, touched: false, value: 0 };
      window.__fakePad.timestamp = performance.now();
    });
    const tlAfter = await page.evaluate(() => window.__sh.timeline);
    assertCheck(
      failures,
      tlAfter !== tlBefore,
      'gamepad Y shift flips timeline',
      `timeline ${tlBefore} -> ${tlAfter}`
    );

    // Press D-pad Down (13) -> confirm weapon inspect starts cleanly.
    await page.evaluate(() => {
      window.__fakePad.buttons[13] = { pressed: true, touched: true, value: 1 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 2);
    await page.evaluate(() => {
      window.__fakePad.buttons[13] = { pressed: false, touched: false, value: 0 };
      window.__fakePad.timestamp = performance.now();
    });
    const padInspectState = await page.evaluate(() => ({
      active: window.__sh.vm.getState().inspect.active,
      inspectCount: window.__sh.input.counts.inspect,
    }));
    assertCheck(
      failures,
      padInspectState.active === true && padInspectState.inspectCount >= 1,
      'gamepad D-pad Down triggers weapon inspect',
      JSON.stringify(padInspectState)
    );

    // Press Start (9) pause -> confirm play overlay reopens with gamepad prompt.
    await page.evaluate(() => {
      window.__fakePad.buttons[9] = { pressed: true, touched: true, value: 1 };
      window.__fakePad.timestamp = performance.now();
    });
    await waitFrames(page, 2);
    await page.evaluate(() => {
      window.__fakePad.buttons[9] = { pressed: false, touched: false, value: 0 };
      window.__fakePad.timestamp = performance.now();
    });
    const afterPause = await page.evaluate(() => ({
      overlayVisible: !document.getElementById('play-overlay').classList.contains('hidden'),
      cta: document.getElementById('play-cta')?.textContent?.trim() || '',
      playing: window.__sh.getState().playing,
    }));
    assertCheck(
      failures,
      afterPause.overlayVisible &&
        !afterPause.playing &&
        afterPause.cta === 'PRESS ANY BUTTON TO PLAY',
      'gamepad Start pauses and shows controller overlay',
      JSON.stringify(afterPause)
    );

    return {
      padMovedDist: Number(padMovedDist.toFixed(4)),
      padYawDelta: Number(padYawDelta.toFixed(4)),
      fireCount: triggerState.input.counts.fire,
      shotsFired: analogRtWeapon.shotsFired - padWeaponBefore.shotsFired,
      hits: triggerState.weapon.hits - padWeaponBefore.hits,
      playerAds: triggerState.playerAds,
      shiftedTimeline: `${tlBefore} -> ${tlAfter}`,
    };
  } finally {
    await context.close();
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
  // Gameplay must start right after the tap: cutscenes are covered by verify-cutscenes.mjs.
  {
    const u = new URL(baseUrl);
    if (!u.searchParams.has('nocutscenes')) u.searchParams.set('nocutscenes', '1');
    baseUrl = u.toString();
  }

  const errors = {
    consoleErrors: [],
    pageErrors: [],
    failedRequests: [],
  };
  const failures = [];

  let browser;
  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: CHROME_ARGS,
    });

    // `node scripts/verify-input.mjs desktop|touch|pad` runs one part; without a name, all of them in turn.
    const parts = process.argv.slice(2).filter((a) => ['desktop', 'touch', 'pad'].includes(a));
    const wants = (part) => parts.length === 0 || parts.includes(part);
    const desktop = wants('desktop') ? await runDesktopCheck(browser, baseUrl, errors, failures) : null;
    const mobile = wants('touch') ? await runMobileCheck(browser, baseUrl, errors, failures) : null;
    const gamepad = wants('pad') ? await runGamepadCheck(browser, baseUrl, errors, failures) : null;

    const report = {
      url: baseUrl,
      desktop: desktop && {
        quality: desktop.desktopInfo.quality,
        activeDevice: desktop.desktopInfo.input.activeDevice,
        cta: desktop.desktopInfo.cta,
        shotsFired: desktop.desktopWeaponAfter.shotsFired - desktop.desktopWeaponBefore.shotsFired,
        hits: desktop.desktopWeaponAfter.hits - desktop.desktopWeaponBefore.hits,
      },
      mobile,
      gamepad,
      consoleErrors: errors.consoleErrors,
      pageErrors: errors.pageErrors,
      failedRequests: errors.failedRequests,
      failures,
    };

    console.log(JSON.stringify(report, null, 2));

    if (
      errors.consoleErrors.length > 0 ||
      errors.pageErrors.length > 0 ||
      errors.failedRequests.length > 0 ||
      failures.length > 0
    ) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close();
    if (preview) preview.stop();
  }
}

main().catch((err) => {
  console.error('verify-input failed:', err);
  process.exit(1);
});
