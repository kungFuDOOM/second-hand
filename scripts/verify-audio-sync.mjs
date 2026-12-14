// Audio sync verification: with frames held below 20 fps (scene time runs slow) the intro score stays on
// scene time, a voice line requested while the context is suspended plays after a touchend unlock, and
// explore.mp3 waits for the intro score. Requires `npm run build` first (serves dist with vite preview).
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
// One 1/30 s step per 66 ms of wall time: scene time at half speed, as a 10 fps device runs it (dt is capped).
const STEP_MS = 66;
const failures = [];
const check = (ok, label, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${detail}`); if (!ok) failures.push(label + ': ' + detail); };
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const preview = spawn(path.join(ROOT, 'node_modules', '.bin', 'vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/second-hand/`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
let browser;
try {
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
  const page = await (await browser.newContext({ viewport: { width: 384, height: 216 } })).newPage();
  const errors = [];
  const music = []; // request / finished order of the music files
  const note = (what, r) => { const m = r.url().match(/audio\/music\/(\w+)\.mp3/); if (m) music.push(`${what} ${m[1]}`); };
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => note('get', r));
  page.on('requestfinished', (r) => note('got', r));
  await page.addInitScript(() => {
    try { sessionStorage.removeItem('sh-sealing-checkpoint'); } catch {}
    const Context = window.AudioContext;
    window.AudioContext = class extends Context { constructor(o) { super(o); window.__ctx = this; } };
    // Lets the test hold the live loop, so render speed does not decide how fast scene time runs.
    const raf = window.requestAnimationFrame.bind(window);
    const gate = (cb) => (window.__hold ? setTimeout(() => gate(cb), 100) : raf(cb));
    window.requestAnimationFrame = gate;
  });
  await page.goto(base + '?cutscenes=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 120000 });
  check(music.includes('got intro'), 'intro score fetched during boot', music.join(', '));
  await page.click('#play-overlay');
  await page.waitForFunction(() => window.__sh.cinematics.current === 'intro', null, { timeout: 60000 });

  await page.evaluate((ms) => {
    window.__hold = true;
    window.__slow = setInterval(() => window.__sh.cinematics.advance(1 / 30, { renderNow: false }), ms);
  }, STEP_MS);
  const sample = () => page.evaluate(() => ({ ...window.__sh.getState().audio.mix, elapsed: window.__sh.cinematics.elapsed, wall: performance.now() }));
  await page.waitForTimeout(1000); // the first correction
  const first = await sample();
  let last = first;
  let worst = 0;
  let silent = 0;
  const deadline = Date.now() + 45000;
  while (last.elapsed < 15.5 && Date.now() < deadline) {
    await page.waitForTimeout(500);
    last = await sample();
    if (last.scorePos === null || !last.musicPlaying) silent += 1;
    else worst = Math.max(worst, Math.abs(last.scorePos - last.sceneTime));
  }
  await page.evaluate(() => { clearInterval(window.__slow); window.__hold = false; });
  const speed = (last.elapsed - first.elapsed) / ((last.wall - first.wall) / 1000);
  check(speed < 0.9, 'scene runs in slow motion', `speed=${speed.toFixed(2)}`);
  check(last.elapsed >= 15, 'scene reached 15 s', `elapsed=${last.elapsed}`);
  check(worst <= 0.5, 'score stays within 0.5 s of scene time', `worst=${worst.toFixed(3)} rate=${last.scoreRate?.toFixed(2)}`);
  check(silent === 0 && last.musicTrack === 'cutscene', 'score still playing at 15 s', `silent=${silent} scorePos=${last.scorePos?.toFixed(2)}`);

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__sh.cinematics.current === null, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  check(!music.includes('get explore'), 'explore drone bed is not fetched after the intro', music.join(', '));
  check(await page.evaluate(() => window.__sh.getState().audio.mix.musicPlaying) === false, 'no music bed plays in gameplay after the intro');

  // A scene line requested while the context is suspended (decoded then too), then a touchend unlock.
  await page.evaluate(async () => {
    window.__hold = true;
    await window.__ctx.suspend();
    window.__sh.cinematics.play('spotted', { force: true });
    window.__sh.cinematics.advance(0.4);
  });
  await page.waitForFunction(() => window.__sh.getState().audio.mix.voiceLoaded.includes('spot_pike_01'), null, { timeout: 10000, polling: 100 });
  const held = await page.evaluate(() => ({ state: window.__ctx.state, started: window.__sh.getState().audio.mix.voiceStarted }));
  check(held.state === 'suspended' && !held.started.includes('spot_pike_01'), 'line held while suspended', held.state);
  await page.evaluate(() => window.dispatchEvent(new Event('touchend')));
  await page.waitForFunction(() => window.__ctx.state === 'running', null, { timeout: 5000, polling: 100 }).catch(() => {});
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ state: window.__ctx.state, started: window.__sh.getState().audio.mix.voiceStarted }));
  check(after.state === 'running', 'touchend resumes the context', after.state);
  check(after.started.includes('spot_pike_01'), 'held line plays after resume', after.started.join(','));
  check(errors.length === 0, 'no console errors', errors.slice(0, 4).join(' | '));
} catch (e) { failures.push('script error: ' + (e.stack || e.message)); console.error(e); }
finally { if (browser) await browser.close(); preview.kill('SIGTERM'); }
if (failures.length) { console.error('FAILED', failures); process.exit(1); }
console.log('All audio sync checks passed.');
