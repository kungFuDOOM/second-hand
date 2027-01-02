// Audio verification: voice and music load (no 404s), intro cutscene plays its score and voice lines, music state moves to explore after skip.
// Requires `npm run build` first (serves dist with vite preview).
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];
const failures = [];
const check = (ok, label, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label} ${ok ? '' : detail}`); if (!ok) failures.push(label + ': ' + detail); };
// Fakes the page being hidden or shown. A headless tab never really hides, so the game loop keeps
// running meanwhile, which is the harder case.
const setHidden = (page, hidden) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const audioIs = (page, state) => page.waitForFunction((s) => window.__sh.getState().audio.contextState === s, state, { timeout: 5000 }).then(() => true, () => false);
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const preview = spawn(path.join(ROOT, 'node_modules', '.bin', 'vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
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
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } });
    const edges = (window.__audioEdges = new Map());
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      edges.set(this, to);
      return connect.call(this, to, ...rest);
    };
  });
  await page.goto(base + '?cutscenes=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 120000 });
  await page.click('#play-cta'); await page.waitForTimeout(300); await page.click('#play-cta'); // two-step title: sound, then Play. The middle of the overlay is a mission card.
  await page.waitForFunction(() => window.__sh.cinematics.current === 'intro', null, { timeout: 240000 }); // Play loads the level first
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
  check(m2.musicState === 'off' && m2.musicPlaying === false, 'no gameplay music bed after skip (drone beds removed)', JSON.stringify(m2));
  const bad = Object.entries(audioReq).filter(([, s]) => s !== 200);
  check(Object.keys(audioReq).length >= 3 && bad.length === 0, 'audio files served with 200', JSON.stringify({ n: Object.keys(audioReq).length, bad }));

  // Storm mix: rain, wind and thunder sit on the ambience bus, well under voice and music.
  // The bus is found by walking the live graph from the storm filters: filter -> gain -> bus.
  const ambience = await page.evaluate(async () => {
    const edges = window.__audioEdges;
    const busOf = (type, freqLow, freqHigh, q) => {
      const filters = [...edges.keys()].filter((n) => n instanceof BiquadFilterNode && n.type === type
        && n.frequency.value >= freqLow && n.frequency.value <= freqHigh && Math.abs(n.Q.value - q) < 0.001);
      return filters.length === 1 ? edges.get(edges.get(filters[0])) : null;
    };
    // Rain is highpass 2400 Hz Q 0.5: filter -> gain -> muffle lowpass -> shared highpass -> duck -> ambience bus.
    const rainGain = (() => { const f = [...edges.keys()].filter((n) => n instanceof BiquadFilterNode && n.type === 'highpass' && Math.abs(n.frequency.value - 2400) < 1 && Math.abs(n.Q.value - 0.5) < 0.001); return f.length === 1 ? edges.get(f[0]) : null; })();
    const up = (n, k) => { for (let i = 0; i < k && n; i++) n = edges.get(n); return n; };
    const bus = rainGain ? up(rainGain, 4) : null;
    const windFilter = [...edges.keys()].filter((n) => n instanceof BiquadFilterNode && n.type === 'bandpass' && Math.abs(n.frequency.value - 600) < 1 && Math.abs(n.Q.value - 0.8) < 0.001);
    const windBus = windFilter.length === 1 ? up(edges.get(windFilter[0]), 4) : null;
    if (!bus) return { found: false };
    const loops = [...edges.keys()].filter((n) => n instanceof AudioBufferSourceNode && n.loop).length;
    const settle = () => new Promise((r) => setTimeout(r, 500));
    const before = bus.gain.value;
    const slider = document.querySelector('#settings-ambience-slider');
    const drag = (v) => { slider.value = String(v); slider.dispatchEvent(new Event('input', { bubbles: true })); };
    drag(50);
    await settle();
    const half = bus.gain.value;
    const stored = Object.values(localStorage).some((v) => /"ambienceVolume":0\.5/.test(v));
    drag(100);
    await settle();
    return { found: true, windShares: windBus === bus, loops, before, half, after: bus.gain.value, stored, setting: window.__sh.getState().settings.ambienceVolume };
  });
  const close = (a, b) => Math.abs(a - b) < 0.005;
  // At least three gains feed the bus: the amb-then loop plus rain and wind (thunder comes and goes).
  check(ambience.found && ambience.windShares && ambience.loops >= 3, 'rain and wind share the ambience bus with the loops', JSON.stringify(ambience));
  check(close(ambience.before, 0.55) && close(ambience.after, 0.55), 'ambience bus gain is 0.55 by default', JSON.stringify(ambience));
  check(close(ambience.half, 0.275) && ambience.stored && ambience.setting === 1, 'ambience slider drives the bus and persists', JSON.stringify(ambience));

  // Renders the storm module offline with seeded noise, so the numbers repeat exactly.
  const stormSource = readFileSync(path.join(ROOT, 'src/world/stormAudio.js'), 'utf8');
  const gunSource = readFileSync(path.join(ROOT, 'src/fx/enemyGunfire.js'), 'utf8');
  const db = await page.evaluate(async ({ source, gunSource, busGain, root }) => {
    const { createStormAudioBed, stormLevels } = await import(URL.createObjectURL(new Blob([source], { type: 'text/javascript' })));
    const RATE = 48000;
    // RMS over the 50 ms windows within 30 dB of the loudest one, so pauses in speech do not count.
    const activeRms = (data) => {
      const size = RATE / 20;
      const power = [];
      for (let i = 0; i + size <= data.length; i += size) {
        let sum = 0;
        for (let k = i; k < i + size; k++) sum += data[k] * data[k];
        power.push(sum / size);
      }
      const floor = Math.max(...power) / 1000;
      const on = power.filter((p) => p > floor);
      return 10 * Math.log10(on.reduce((a, b) => a + b, 0) / on.length);
    };
    const storm = async (run, from, seconds) => {
      const ctx = new OfflineAudioContext(1, RATE * (from + seconds), RATE);
      const bus = ctx.createGain();
      bus.gain.value = busGain;
      bus.connect(ctx.destination);
      const random = Math.random;
      let s = 777;
      Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
      // Only the ambience bus is offered: a bed routed anywhere else renders silence and fails below.
      try { run(createStormAudioBed({ getAmbienceBus: () => ({ ctx, bus }) })); } finally { Math.random = random; }
      return activeRms((await ctx.startRendering()).getChannelData(0).subarray(RATE * from));
    };
    const file = async (name, gain) => {
      const raw = await (await fetch(`${root}assets/audio/${name}.mp3`)).arrayBuffer();
      const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(raw);
      return activeRms(buffer.getChannelData(0)) + 20 * Math.log10(gain);
    };
    // A carbine burst from 8 m, through the same code the game plays it with. Peaks are checked with nine rifles at once.
    const { createEnemyGunfire } = await import(URL.createObjectURL(new Blob([gunSource], { type: 'text/javascript' })));
    const guns = async (shots, gain) => {
      const ctx = new OfflineAudioContext(2, RATE * 2, RATE);
      const out = ctx.createGain();
      out.gain.value = gain;
      out.connect(ctx.destination);
      const fire = createEnemyGunfire({ ctx, destination: out });
      for (const [at, x, z, profile] of shots) fire.play({ x, y: 0, z }, { at, profile });
      const sound = await ctx.startRendering();
      let peak = 0;
      for (let c = 0; c < 2; c++) for (const v of sound.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
      return { rms: activeRms(sound.getChannelData(0)), peak };
    };
    const burst = await guns([0, 1, 2, 3].map((i) => [0.05 + i * 0.12, 0, -8, 'carbine']), 0.36);
    const crowd = await guns(Array.from({ length: 24 }, (_, i) => [0.05 + i * 0.015, (i % 7) - 3, -4, i % 2 ? 'heavy' : 'carbine']), 1);
    const max = stormLevels(1, 1.35);
    const min = stormLevels(0, 0.05);
    return {
      rainMax: await storm((b) => b.set(max.rain, 0, 517), 3, 3),
      rainMin: await storm((b) => b.set(min.rain, 0, 517), 3, 3),
      windMax: await storm((b) => b.set(0, max.wind, 517), 3, 3),
      thunder: await storm((b) => { b.set(0, 0, 517); b.thunder(0); }, 0, 4),
      voice: await file('voice/radio_wake', 1),
      music: await file('music/explore', 0.35 * 0.6),
      combat: await file('music/combat', 0.35 * 0.6),
      enemyShot: burst.rms,
      crowdPeak: crowd.peak,
    };
  }, { source: stormSource, gunSource, busGain: ambience.before ?? 1, root: base });
  const dbText = JSON.stringify(db, (k, v) => (typeof v === 'number' ? Number(v.toFixed(1)) : v));
  console.log('storm mix, dB RMS ' + dbText);
  check(db.rainMax <= db.voice - 12 && db.rainMax <= -30, 'rain max at least 12 dB under voice', dbText);
  check(db.rainMax <= db.enemyShot - 6 && db.windMax <= db.enemyShot - 6, 'rain and wind max at least 6 dB under enemy gunfire', dbText);
  check(db.crowdPeak > 0.1 && db.crowdPeak < 1, 'a crowd firing at once stays under full scale before the mix turns it down', dbText);
  check(db.rainMax > -60 && db.windMax > -70, 'storm bed is not silent', dbText);
  check(db.thunder <= db.voice - 12 && db.thunder <= db.enemyShot - 6, 'thunder under voice and gunfire', dbText);

  // Hidden page: the context is suspended and stays so, then picks up where it was.
  const sound = () => page.evaluate(() => {
    const edges = [...window.__audioEdges];
    const { contextState, mix } = window.__sh.getState().audio;
    return {
      state: contextState,
      session: navigator.audioSession.type,
      music: mix.musicPlaying,
      loops: edges.filter(([n]) => n instanceof AudioBufferSourceNode && n.loop).length,
      master: edges.find(([, to]) => to instanceof DynamicsCompressorNode)[0].gain.value,
    };
  });
  const shown = await sound();
  check(shown.state === 'running' && shown.session === 'playback', 'audio runs while the page is visible', JSON.stringify(shown));
  for (const how of ['visibilitychange', 'pagehide']) {
    if (how === 'pagehide') await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    else await setHidden(page, true);
    const suspended = await audioIs(page, 'suspended');
    // main.js answers 'click' with audio.unlock(), the same call every sound effect makes.
    await page.evaluate(() => window.dispatchEvent(new Event('click')));
    await page.waitForTimeout(800);
    const gone = await sound();
    check(suspended && gone.state === 'suspended' && gone.session === 'auto', `${how}: context suspended and stays suspended`, JSON.stringify(gone));
    if (how === 'pagehide') await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    else await setHidden(page, false);
    const resumed = await audioIs(page, 'running');
    await page.waitForTimeout(800);
    const back = await sound();
    check(resumed && back.state === 'running' && back.session === 'playback' && back.master > 0.95 && back.loops === shown.loops,
      `${how}: audio resumes on return without doubled loops`, JSON.stringify({ shown, back }));
  }
  // Shown again while the suspend is still pending: must not end up stuck.
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));
  });
  await page.waitForTimeout(500);
  check((await sound()).state === 'running', 'quick hide and show leaves audio running');

  // Gunfire sidechain: a shot dips the music and the ambience at once, and both come back up
  // between bursts. The music has to be playing, or the browser never runs its idle gain stage.
  await page.evaluate(() => window.__sh.setMusicState('rimFight'));
  await page.waitForFunction(() => window.__sh.getState().audio.mix.musicPlaying, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
  const duck = await page.evaluate(async () => {
    const sh = window.__sh;
    const read = () => ({ music: sh.getState().audio.mix.shotDuck, amb: sh.getState().audio.ambienceShotDuck });
    const rest = read();
    const shots0 = sh.getState().audio.shotSoundCount;
    sh.simulate({ fire: true }, 1 / 60, 1 / 60, { renderNow: false });
    const shots = sh.getState().audio.shotSoundCount - shots0;
    await new Promise((r) => setTimeout(r, 60));
    const dipped = read();
    sh.simulate({}, 1 / 60, 1 / 60, { renderNow: false });
    await new Promise((r) => setTimeout(r, 1500));
    return { rest, dipped, back: read(), shots, playing: sh.getState().audio.mix.musicPlaying };
  });
  console.log('shot duck ' + JSON.stringify(duck));
  check(duck.shots === 1 && duck.rest.amb > 0.97 && duck.dipped.amb < 0.85 && duck.back.amb > 0.95, 'a gunshot dips the ambience for a moment, then it recovers', JSON.stringify(duck));
  check(duck.rest.music > 0.97 && duck.dipped.music < 0.85 && duck.back.music > 0.95, 'a gunshot dips the music for a moment, then it recovers', JSON.stringify(duck));
  await page.evaluate(() => window.__sh.setMusicState('off'));

  // Older iOS: the silent keepalive element pauses with the page.
  await page.close(); // two software-rendered games at once starve each other
  const phone = await (await browser.newContext({
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
  })).newPage();
  phone.on('pageerror', (e) => errors.push(String(e)));
  await phone.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await phone.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 120000 });
  await phone.tap('#play-overlay'); await phone.waitForTimeout(300); await phone.tap('#play-overlay'); // two-step title
  const loopPaused = () => phone.evaluate(() => window.__sh.getState().audio.silentLoopPaused);
  const on = (await audioIs(phone, 'running')) && (await loopPaused()) === false;
  await setHidden(phone, true);
  const off = (await audioIs(phone, 'suspended')) && (await loopPaused()) === true;
  await phone.waitForTimeout(500);
  const stillOff = (await loopPaused()) === true;
  await setHidden(phone, false);
  const onAgain = (await audioIs(phone, 'running')) && (await loopPaused()) === false;
  check(on && off && stillOff && onAgain, 'silent loop pauses while hidden and restarts', JSON.stringify({ on, off, stillOff, onAgain }));

  check(errors.length === 0, 'no console errors', errors.slice(0, 4).join(' | '));
} catch (e) { failures.push('script error: ' + (e.stack || e.message)); console.error(e); }
finally { if (browser) await browser.close(); preview.kill('SIGTERM'); }
if (failures.length) { console.error('FAILED', failures); process.exit(1); }
console.log('All audio checks passed.');
