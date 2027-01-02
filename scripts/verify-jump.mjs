// Verifies jump on all three inputs (Space key, touch JUMP button, gamepad A) with real input events.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const LOW = '&low=1'; // the picture plays no part in how high he jumps, and software WebGL is slow: low tier, small window
const failures = [];
const errors = [];

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
async function serve() {
  const port = await freePort();
  const child = spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  return { child, url: `http://127.0.0.1:${port}/` };
}
const ready = (p) => p.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 120000 });
// Play loads the level before it hands over control.
const started = (p) => p.waitForFunction(() => window.__sh.getState().playing && document.getElementById('loading-screen').classList.contains('hidden'), null, { timeout: 240000 });
async function frames(p, n) {
  const f = await p.evaluate(() => window.__sh.getState().telemetry.frameCount);
  await p.waitForFunction((t) => window.__sh.getState().telemetry.frameCount >= t, f + n, { timeout: 60000 });
}
const track = (p, tag) => {
  p.on('console', (m) => m.type() === 'error' && errors.push(`[${tag}] ${m.text()}`));
  p.on('pageerror', (e) => errors.push(`[${tag}] ${e.message}`));
};
// Presses, then samples the max height reached over ~1.2 s of real frames.
async function peakAfter(p, press, release) {
  let released = false;
  const rel = async () => { if (release && !released) { released = true; await release(); } };
  const y0 = await p.evaluate(() => window.__sh.player.y);
  await press();
  let maxY = y0;
  for (let i = 0; i < 40; i++) {
    await frames(p, 1);
    maxY = Math.max(maxY, await p.evaluate(() => window.__sh.player.y));
    if (i === 3) await rel();
  }
  await rel();
  return { y0, rise: maxY - y0 };
}
function check(ok, label, detail) { if (!ok) failures.push(`${label}: ${detail}`); console.log(ok ? 'PASS' : 'FAIL', label, detail); }

const { child, url } = await serve();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ARGS });
try {
  // Desktop: real keyboard Space after the game is playing (pointer lock cannot be granted headless, so use test mode).
  {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
    track(page, 'desktop');
    await page.goto(`${url}?test=1&nocutscenes=1${LOW}`, { waitUntil: 'domcontentloaded' });
    await ready(page); await frames(page, 3);
    await page.evaluate(() => window.__sh.teleport(-14, 0, 0.8, -Math.PI / 2, 0));
    await frames(page, 20);
    const r = await peakAfter(page, () => page.keyboard.down('Space'), () => page.keyboard.up('Space'));
    check(r.rise > 0.9 && r.rise < 1.3, 'desktop Space jumps', `rise=${r.rise.toFixed(3)}`);
    // Tap (short press) while running.
    const r2 = await peakAfter(page, () => page.keyboard.press('Space'));
    check(r2.rise > 0.9, 'desktop Space tap jumps', `rise=${r2.rise.toFixed(3)}`);
    await page.close();
  }
  // Touch: real touch on the JUMP button.
  {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
    track(page, 'touch');
    await page.goto(`${url}?nocutscenes=1${LOW}`, { waitUntil: 'domcontentloaded' });
    await ready(page); await frames(page, 2);
    // Two step title: the first tap turns the sound on, the second one plays.
    const playing = () => page.evaluate(() => window.__sh.getState().playing);
    await page.tap('#play-cta'); await frames(page, 3); // the middle of the overlay is a mission card
    const afterSound = await playing();
    await page.tap('#play-cta'); await started(page); await frames(page, 5);
    const afterPlay = await playing();
    check(!afterSound && afterPlay, 'touch title: sound, then play', `playing ${afterSound} -> ${afterPlay}`);
    await page.evaluate(() => window.__sh.teleport(-14, 0, 0.8, -Math.PI / 2, 0));
    await frames(page, 20);
    const box = await page.evaluate(() => { const r = document.querySelector('.touch-btn-jump').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const tp = [{ x: Math.round(box.x), y: Math.round(box.y), id: 7, radiusX: 12, radiusY: 12, force: 1 }];
    const r = await peakAfter(page, () => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp }),
      () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
    check(r.rise > 0.9 && r.rise < 1.3, 'touch JUMP button jumps', `rise=${r.rise.toFixed(3)}`);
    await ctx.close();
  }
  // Gamepad A.
  {
    const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
    track(page, 'pad');
    await page.addInitScript(() => {
      const pad = { id: 'Virtual', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
      window.__fakePad = pad; navigator.getGamepads = () => [pad, null, null, null];
    });
    await page.goto(`${url}?nocutscenes=1${LOW}`, { waitUntil: 'domcontentloaded' });
    await ready(page); await frames(page, 2);
    const setA = (v) => page.evaluate((v) => { window.__fakePad.buttons[0] = { pressed: !!v, touched: !!v, value: v }; window.__fakePad.timestamp = performance.now(); }, v);
    await setA(1); await frames(page, 2); await setA(0); await started(page); await frames(page, 3); // starts the game
    await page.evaluate(() => window.__sh.teleport(-14, 0, 0.8, -Math.PI / 2, 0));
    await frames(page, 20);
    const r = await peakAfter(page, () => setA(1), () => setA(0));
    check(r.rise > 0.9 && r.rise < 1.3, 'gamepad A jumps', `rise=${r.rise.toFixed(3)}`);
    await page.close();
  }
} finally {
  await browser.close(); child.kill('SIGTERM');
}
check(errors.length === 0, 'no console or page errors', errors.join(' | '));
if (failures.length) { console.error('FAILED', failures); process.exit(1); }
console.log('verify-jump OK');
