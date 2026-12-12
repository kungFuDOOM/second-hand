// Audio verification: voice and music load (no 404s), intro cutscene plays its score and voice lines, music state moves to explore after skip.
// Requires `npm run build` first (serves dist with vite preview).
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const failures = [];
const check = (ok, label, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${ok ? '' : detail}`); if (!ok) failures.push(label + ': ' + detail); };
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const preview = spawn(path.join(ROOT, 'node_modules', '.bin', 'vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
const base = `http://127.0.0.1:${port}/second-hand/`;
for (let i = 0; i < 100; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
let browser;
try {
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  const audioReq = {};
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => { if (/assets\/audio\/(voice|music)\//.test(r.url())) audioReq[r.url().split('/audio/')[1]] = r.status(); });
  await page.addInitScript(() => { try { sessionStorage.removeItem('sh-sealing-checkpoint'); } catch {} });
  await page.goto(base + '?cutscenes=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 120000 });
  await page.click('#play-overlay');
  await page.waitForFunction(() => window.__sh.cinematics.current === 'intro', null, { timeout: 60000 });
  const mix = () => page.evaluate(() => window.__sh.getState().audio.mix);
  await page.evaluate(() => window.__sh.cinematics.advance(13.5));
  await page.waitForTimeout(1500);
  const m = await mix();
  console.log(JSON.stringify(m));
  check(m.musicState === 'cutscene' && m.musicTrack === 'cutscene' && m.musicPlaying === true, 'intro score is playing', JSON.stringify(m));
  check(m.voiceRequested.includes('intro_wren_01') && m.voiceLoaded.includes('intro_wren_01'), 'Wren intro line loaded');
  check(m.voiceLoaded.includes('intro_voss_01') && m.lastVoiceId === 'intro_voss_01', 'Voss line fired at 12.2 s', 'last=' + m.lastVoiceId);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__sh.cinematics.current === null, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const m2 = await mix();
  console.log(JSON.stringify(m2));
  check(m2.musicState === 'explore' && m2.musicTrack === 'explore' && m2.musicPlaying === true, 'explore bed after skip', JSON.stringify(m2));
  const bad = Object.entries(audioReq).filter(([, s]) => s !== 200);
  check(Object.keys(audioReq).length >= 3 && bad.length === 0, 'audio files served with 200', JSON.stringify({ n: Object.keys(audioReq).length, bad }));
  check(errors.length === 0, 'no console errors', errors.slice(0, 4).join(' | '));
} catch (e) { failures.push('script error: ' + (e.stack || e.message)); console.error(e); }
finally { if (browser) await browser.close(); preview.kill('SIGTERM'); }
if (failures.length) { console.error('FAILED', failures); process.exit(1); }
console.log('All audio checks passed.');
