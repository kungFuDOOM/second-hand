/**
 * Shared verifier helpers, taken from verify-level7.mjs: preview server, page, shader programs,
 * phone taps, radio clearance, pad, pictures, section runner.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SHOTS_DIR = process.env.SHOTS_DIR || './.shots';
export const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
export const CHROME_PATH = process.env.CHROME_PATH || '/usr/bin/google-chrome';

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

export async function startPreview(tries = 5) {
  let log = '';
  for (let n = 0; n < tries; n++) {
    const port = await freePort();
    const args = ['preview', ...(process.env.DIST ? ['--outDir', process.env.DIST] : []), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'];
    const child = spawn(path.join(ROOT, 'node_modules/.bin/vite'), args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let gone = false;
    log = '';
    const keep = (d) => (log = (log + d).slice(-2000));
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.once('error', (e) => {
      gone = true;
      keep(e.message);
    });
    child.once('exit', () => (gone = true));
    process.once('exit', () => child.kill());
    const base = `http://127.0.0.1:${port}/second-hand/`;
    for (let i = 0; i < 200 && !gone; i++) {
      if ((await fetch(base).then((r) => r.ok, () => false)) && !gone) return { url: base, server: child };
      await new Promise((r) => setTimeout(r, 150));
    }
    child.kill();
  }
  throw new Error(`vite preview did not start after ${tries} tries:\n${log}`);
}

export function createChecker() {
  const began = performance.now();
  const failures = [];
  const errors = [];
  let checks = 0;
  function check(ok, label, detail = '') {
    checks += 1;
    if (!ok) failures.push(label);
    console.log(`${((performance.now() - began) / 1000).toFixed(0).padStart(4)}s`, ok ? 'PASS' : 'FAIL', label, detail === '' ? '' : `(${typeof detail === 'string' ? detail : JSON.stringify(detail)})`);
  }
  return { check, failures, errors, get checks() { return checks; } };
}

export async function open(browser, url, query, options, errors) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1, ...options });
  const page = await ctx.newPage();
  const requests = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.stack || e.message}`));
  page.on('request', (r) => requests.push(r.url()));
  page.on('response', (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()}: ${r.url()}`));
  await page.goto(url + query, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  return { page, requests, close: () => ctx.close() };
}

export async function samePrograms(page, before, label, check) {
  const { count, fresh } = await page.evaluate(() => {
    const sh = window.__sh;
    sh.simulate({}, 0.1);
    const old = window.__programs ?? [];
    const keys = new Set(old.map((p) => p.key));
    const added = sh.getPrograms().filter((p) => !keys.has(p.key)).map((p) => ({ type: p.type, name: p.name }));
    return { count: sh.programCount, fresh: added };
  });
  check(before > 0 && count === before && fresh.length === 0, label, fresh.length ? { before, count, fresh } : `${before}->${count}`);
}

export async function radioClear(page, check, lines) {
  await page.evaluate(() => window.__sh.setPaused(true));
  for (const [width, height] of [[956, 440], [932, 430], [844, 390]]) {
    await page.setViewportSize({ width, height });
    for (const found of [false, true]) {
      const r = await page.evaluate(async ([said, unlock]) => {
        document.getElementById('hud-radio').replaceChildren();
        window.__sh.hudShow({ banner: ['FOUNDATION', 'WALK TO THE FAR DOOR', 60], radio: said, hint: 'Tap USE' });
        document.getElementById('hud').classList.toggle('has-unlock', unlock);
        await new Promise((done) => setTimeout(done, 100));
        const moving = document.getElementById('hud').getAnimations({ subtree: true }).filter((a) => Number.isFinite(a.effect.getComputedTiming().endTime));
        await Promise.all(moving.map((a) => a.finished.catch(() => {})));
        const box = (el) => {
          const q = el.getBoundingClientRect();
          return { l: q.left, t: q.top, r: q.right, b: q.bottom };
        };
        const radio = [...document.querySelectorAll('.hud-radio-line')].filter((el) => el.getBoundingClientRect().width > 1).map(box);
        const others = [...document.querySelectorAll('.hud-banner-title, .hud-banner-sub, .hud-hint, .hud-objective, .hud-vitals, .touch-btn, .touch-hint')].filter((el) => el.getBoundingClientRect().width > 1).map(box);
        const hits = radio.flatMap((a) => others.filter((b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b));
        return { lines: radio.length, hits: hits.length };
      }, [lines, found]);
      check(r.hits === 0, `phone ${width}x${height}${found ? ', a weapon just found' : ''}: radio lines clear of the banner, the prompt and the buttons`, r);
    }
  }
}

export function padOf(page) {
  const set = (buttons = {}, axes = [0, 0, 0, 0]) => page.evaluate(([b, a]) => {
    window.__pad ??= { index: 0, id: 'pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [window.__pad];
    window.__pad.axes = a;
    window.__pad.buttons = window.__pad.buttons.map((_, i) => ({ pressed: Boolean(b[i]), value: b[i] ? 1 : 0 }));
  }, [buttons, axes]);
  const frames = async (n) => {
    const f0 = await page.evaluate(() => window.__sh.getState().telemetry.frameCount);
    await page.waitForFunction((f) => window.__sh.getState().telemetry.frameCount > f, f0 + n, { timeout: 60000 });
  };
  const press = async (i, axes) => {
    await set({ [i]: 1 }, axes);
    await frames(2);
    await set({}, axes);
    await frames(4);
  };
  return { set, press };
}

export async function shot(page, name) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const file = path.join(SHOTS_DIR, name);
  await page.screenshot({ path: file });
  return file;
}

export async function launchBrowser() {
  return chromium.launch({ executablePath: CHROME_PATH, headless: true, args: CHROME_ARGS });
}

export async function runSections(SECTIONS, names, browser, check) {
  for (const name of names) {
    console.log(`-- ${name}`);
    try {
      await SECTIONS[name](browser);
    } catch (error) {
      check(false, `${name}: broke off`, String(error.message).split('\n').slice(0, 4).join(' / '));
    }
  }
}
