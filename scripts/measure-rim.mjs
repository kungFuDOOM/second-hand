// Diagnostic: Outer Rim music levels (tap on the music bus) per state.
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const URLBASE = process.argv[2] || null;
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
let preview = null;
let base = URLBASE;
if (!base) {
  preview = spawn(path.join(ROOT, 'node_modules', '.bin', 'vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
  base = 'http://127.0.0.1:' + port + '/second-hand/';
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
}
let browser;
try {
  browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  const audioReqs = [];
  page.on('response', (r) => { if (/assets\/audio\/[^/]*\.(mp3|m4a|ogg)/.test(r.url())) audioReqs.push(r.url().split('/second-hand/')[1] + ' ' + r.status()); });
  await page.addInitScript(() => {
    const edges = (window.__edges = []);
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      edges.push([this, to]);
      if (to instanceof DynamicsCompressorNode && !this.context.__tapReady) {
        this.context.__tapReady = true;
        const ctx = this.context;
        window.__recAll = [];
        const code = "class T extends AudioWorkletProcessor{constructor(){super();this.b=[]}process(i){const c=i[0];if(c&&c.length){const o=new Float32Array(c[0].length);for(let k=0;k<o.length;k++){let s=0;for(const ch of c)s+=ch[k];o[k]=s/c.length}this.b.push(o);if(this.b.length>=8){const n=this.b.reduce((a,x)=>a+x.length,0);const m=new Float32Array(n);let q=0;for(const x of this.b){m.set(x,q);q+=x.length}this.port.postMessage(m,[m.buffer]);this.b=[]}}return true}}registerProcessor('tap', T);";
        ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(() => {
          const node = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
          node.port.onmessage = (e) => window.__recAll.push(e.data);
          window.__mctx = ctx;
          const sink = ctx.createGain(); sink.gain.value = 0;
          connect.call(to, node); connect.call(node, sink); connect.call(sink, ctx.destination);
        });
      }
      return connect.call(this, to, ...rest);
    };
    const starts = AudioBufferSourceNode.prototype.start;
    window.__loops = [];
    AudioBufferSourceNode.prototype.start = function (...a) { if (this.loop) window.__loops.push({ dur: this.buffer?.duration, t: this.context.currentTime }); return starts.apply(this, a); };
    window.__measure = () => {
      const chunks = window.__recAll; window.__recAll = [];
      let n = 0; for (const c of chunks) n += c.length; const x = new Float32Array(n); let q = 0; for (const c of chunks) { x.set(c, q); q += c.length; }
      let pk = 0, s = 0; for (const v of x) { pk = Math.max(pk, Math.abs(v)); s += v * v; }
      const db = (v) => +(20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);
      // band shares via FFT
      const N = 8192; const re = new Float64Array(N), im = new Float64Array(N); const avg = new Float64Array(N / 2);
      const fft = (re, im) => { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const wr = Math.cos(ang * k), wi = Math.sin(ang * k); const ur = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi, ui = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr; re[i + k + len / 2] = re[i + k] - ur; im[i + k + len / 2] = im[i + k] - ui; re[i + k] += ur; im[i + k] += ui; } } };
      for (let off = 0; off + N <= x.length; off += N / 2) { for (let i = 0; i < N; i++) { re[i] = x[off + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; } fft(re, im); for (let k = 0; k < N / 2; k++) avg[k] += re[k] * re[k] + im[k] * im[k]; }
      const B = { '<150': 0, '150-1k': 0, '1k-4k': 0, '>4k': 0 }; let tot = 0;
      for (let k = 1; k < N / 2; k++) { const f = k * 48000 / N; if (f < 20) continue; const p = avg[k]; tot += p; if (f < 150) B['<150'] += p; else if (f < 1000) B['150-1k'] += p; else if (f < 4000) B['1k-4k'] += p; else B['>4k'] += p; }
      const bands = Object.fromEntries(Object.entries(B).map(([b, p]) => [b, +(10 * Math.log10(p / (tot || 1) + 1e-12)).toFixed(1)]));
      // 100 ms RMS envelope spread (audible pumping / loop pulses)
      const w = 4800; const env = []; for (let i = 0; i + w <= x.length; i += w) { let ss = 0; for (let k = i; k < i + w; k++) ss += x[k] * x[k]; env.push(db(Math.sqrt(ss / w))); }
      env.sort((a, b) => a - b);
      return { sec: +(x.length / 48000).toFixed(1), peakDb: db(pk), rmsDb: db(Math.sqrt(s / Math.max(1, x.length))), bands, envP10: env[Math.floor(env.length * 0.1)], envP90: env[Math.floor(env.length * 0.9)] };
    };
    window.__loopsInfo = () => {
      const limiter = edges.find(([, b]) => b instanceof DynamicsCompressorNode)?.[1];
      const master = edges.find(([, b]) => b === limiter)?.[0];
      const amb = edges.filter(([, b]) => b === master);
      // ambience bus: gain feeding world bus that feeds lowpass feeding master
      const lp = edges.find(([a, b]) => a instanceof BiquadFilterNode && b === master)?.[0];
      const world = edges.find(([, b]) => b === lp)?.[0];
      const ambBus = edges.filter(([a, b]) => b === world && a instanceof GainNode && Math.abs(a.gain.value - 0.55) < 0.3).map(([a]) => a)[0];
      const inputs = ambBus ? edges.filter(([, b]) => b === ambBus).map(([a]) => ({ g: +a.gain.value.toFixed(4), src: edges.filter(([, b]) => b === a).map(([n]) => n.constructor.name + (n.buffer ? ':' + n.buffer.duration.toFixed(1) : '') + (n instanceof BiquadFilterNode ? ':' + n.type : '')).join(',') })) : null;
      return { ambBusGain: ambBus ? +ambBus.gain.value.toFixed(3) : null, inputs, loopsStarted: window.__loops };
    };
  });
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    const attach = () => {
      const edges = window.__edges; const ctx = window.__mctx; if (!ctx || window.__mbus) return;
      const limiter = edges.find(([, b]) => b instanceof DynamicsCompressorNode)?.[1];
      const master = edges.find(([, b]) => b === limiter)?.[0];
      const bus = edges.filter(([, b]) => b === master).map(([a]) => a).find((n) => n instanceof GainNode && edges.some(([a, b]) => b === n && a instanceof GainNode && edges.some(([c, d]) => d === a && c instanceof BiquadFilterNode && edges.some(([e, f]) => f === c && e instanceof GainNode && edges.some(([g, h]) => h === e && g instanceof AudioBufferSourceNode && g.loop && g.buffer && Math.abs(g.buffer.duration - 136.852) < 0.2)))));
      if (!bus) return;
      window.__mbus = bus;
      const node = new AudioWorkletNode(ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      node.port.onmessage = (e) => window.__mrec.push(e.data);
      const sink = ctx.createGain(); sink.gain.value = 0;
      connect.call(bus, node); connect.call(node, sink); connect.call(sink, ctx.destination);
    };
    window.__mrec = [];
    window.__mmeasure = () => {
      attach();
      const chunks = window.__mrec; window.__mrec = [];
      let n = 0; for (const c of chunks) n += c.length; const x = new Float32Array(n); let q = 0; for (const c of chunks) { x.set(c, q); q += c.length; }
      let pk = 0, s = 0; for (const v of x) { pk = Math.max(pk, Math.abs(v)); s += v * v; }
      const db = (v) => +(20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);
      return { tapped: !!window.__mbus, sec: +(x.length / 48000).toFixed(1), peakDb: db(pk), rmsDb: db(Math.sqrt(s / Math.max(1, x.length))) };
    };
  });
  await page.goto(base + '?nocutscenes=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__sh && window.__sh.ready === true, null, { timeout: 120000 });
  await page.click('#play-overlay', { force: true }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__sh.cinematics?.skip?.());
  await page.waitForFunction(() => window.__sh.cinematics.current === null, null, { timeout: 30000 }).catch(() => {});
  const st = () => page.evaluate(() => { const x = window.__sh.getState().audio.mix; return { step: window.__sh.mission?.getState?.()?.stepId, state: x.musicState, gain: x.rimGain, cutoff: x.rimCutoff, voice: x.voicePlaying, pos: x.rimPos }; });
  const spot = async (label, setup, secs = 6) => {
    if (setup) await page.evaluate(setup);
    await page.waitForTimeout(3500);
    await page.evaluate(() => { window.__mmeasure(); window.__measure(); });
    await page.waitForTimeout(secs * 1000);
    const m = await page.evaluate(() => window.__mmeasure());
    const o = await page.evaluate(() => window.__measure());
    console.log(label.padEnd(24), JSON.stringify(await st()), 'music', JSON.stringify(m), 'master', JSON.stringify({ peakDb: o.peakDb, rmsDb: o.rmsDb }));
  };
  const waitState = async (want, ms = 25000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = (await st()).state; if (want.includes(s)) return s; await page.waitForTimeout(300); } return (await st()).state; };
  await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
  await spot('menu (pause overlay)', null, 8);
  await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  console.log('after resume', JSON.stringify(await st()));
  await page.evaluate(() => window.__sh.mission.skipTo('cross_arcade'));
  console.log('cross_arcade reached', await waitState(['rimQuiet', 'rimFight']));
  for (const [label, id] of [['cross_arcade', null], ['market_wave1', 'market_wave1'], ['market_wave2', 'market_wave2']]) {
    if (id) await page.evaluate((id) => window.__sh.mission.skipTo(id), id);
    for (let k = 0; k < 2; k++) await spot(label + ' window ' + k, null, 4);
  }
  for (const id of ['market_wave1', 'market_wave2']) {
    await page.evaluate((id) => window.__sh.mission.skipTo(id), id);
    await page.waitForTimeout(3000);
    await page.evaluate(() => { window.__mmeasure(); window.__measure(); });
    for (let k = 0; k < 3; k++) { await page.evaluate(() => window.__sh.fire(1)); await page.waitForTimeout(1200); }
    const m = await page.evaluate(() => window.__mmeasure());
    const o = await page.evaluate(() => window.__measure());
    console.log(('pistol shots at ' + id).padEnd(24), JSON.stringify(await st()), 'music', JSON.stringify(m), 'master', JSON.stringify({ peakDb: o.peakDb, rmsDb: o.rmsDb }));
  }
  console.log('errors', errs.slice(0, 4));
} finally { if (browser) await browser.close(); preview?.kill('SIGTERM'); }
