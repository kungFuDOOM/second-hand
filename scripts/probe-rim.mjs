// Probe: Outer Rim music state, track gain, filter and bus, through menu, intro and level 1 steps.
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUERY = process.argv[2] ?? '?nocutscenes=1';
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const preview = spawn(path.join(ROOT, 'node_modules', '.bin', 'vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
const base = 'http://127.0.0.1:' + port + '/second-hand/';
for (let i = 0; i < 100; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
let browser;
try {
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const reqs = [];
  page.on('request', (r) => { if (/outer-rim|music\/(explore|combat)/.test(r.url())) reqs.push(r.url().split('/audio/')[1]); });
  await page.addInitScript(() => {
    const edges = (window.__edges = []);
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) { edges.push([this, to]); return connect.call(this, to, ...rest); };
    window.__buses = () => {
      const limiter = edges.find(([, b]) => b instanceof DynamicsCompressorNode)?.[1];
      const master = edges.find(([, b]) => b === limiter)?.[0];
      const ins = edges.filter(([, b]) => b === master).map(([a]) => a);
      const musicBus = ins.find((n) => n instanceof GainNode && edges.some(([a, b]) => b === n && a instanceof GainNode && edges.some(([c, d]) => d === a && c instanceof BiquadFilterNode && c.type === 'lowpass' && edges.some(([e, f]) => f === c && e instanceof GainNode))));
      const duck = musicBus ? edges.find(([, b]) => b === musicBus)?.[0] : null;
      return { musicBus: musicBus ? +musicBus.gain.value.toFixed(3) : null, duck: duck?.gain ? +duck.gain.value.toFixed(3) : null };
    };
  });
  await page.goto(base + QUERY, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 120000 });
  const snap = async (label) => {
    const s = await page.evaluate(() => { const a = window.__sh.getState().audio; const m = window.__sh.mission?.getState?.(); return { cine: window.__sh.cinematics?.current ?? null, step: m?.stepId, mix: a.mix, buses: window.__buses(), overlay: !document.getElementById('play-overlay').classList.contains('hidden'), cta: document.getElementById('play-cta').textContent, lock: document.pointerLockElement !== null }; });
    const x = s.mix;
    console.log(label.padEnd(24), JSON.stringify({ cine: s.cine, step: s.step, overlay: s.overlay, cta: s.cta, lock: s.lock, state: x.musicState, rim: x.rimPlaying, gain: x.rimGain, cutoff: x.rimCutoff, pos: x.rimPos, voice: x.voicePlaying, ...s.buses }));
  };
  console.log('requests before tap', JSON.stringify(reqs));
  await snap('menu before tap');
  await page.click('#play-overlay', { force: true }); await page.waitForTimeout(2500); await snap('after first tap (sound)'); await page.click('#play-overlay', { force: true });
  for (const ms of [500, 1500, 2000]) { await page.waitForTimeout(ms); await snap('after tap +' + ms); }
  if (QUERY.includes('cutscenes=1')) {
    await page.evaluate(() => window.__sh.cinematics.skip());
    await page.waitForFunction(() => window.__sh.cinematics.current === null, null, { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(3000);
    await snap('after intro skip');
  }
  await page.keyboard.press('Escape'); await page.waitForTimeout(2500); await snap('pause overlay');
  await page.mouse.click(640, 360); await page.waitForTimeout(2500); await snap('resume click');
  for (const id of ['ration_contact', 'first_shift', 'cross_arcade', 'arcade_exited', 'market_wave1', 'market_wave2', 'market_clear']) {
    await page.evaluate((id) => window.__sh.mission.skipTo(id), id);
    await page.waitForTimeout(3500);
    await snap('step ' + id);
  }
  console.log('requests', JSON.stringify(reqs));
  console.log('errors', errs.slice(0, 5));
} finally { if (browser) await browser.close(); preview.kill('SIGTERM'); }
