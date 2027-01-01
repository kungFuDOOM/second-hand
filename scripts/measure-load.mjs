// Load-time meter for title, Levels 1, 5, 6 and 8 to 11 on a phone-sized profile and a desktop profile.
// Usage: npm run build && node scripts/measure-load.mjs
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'];

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

async function startPreview() {
  const port = await freePort();
  const child = spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/second-hand/`;
  for (let i = 0; i < 80; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return { url, child };
    await new Promise((r) => setTimeout(r, 150));
  }
  child.kill();
  throw new Error('preview did not start');
}

function gpuEstimate(page) {
  return page.evaluate(() => {
    const sh = window.__sh;
    const info = sh.getRenderInfo();
    const seen = new Set();
    let texBytes = 0;
    let canvasBytes = 0;
    const addTex = (tex) => {
      if (!tex || seen.has(tex)) return;
      seen.add(tex);
      const img = tex.image;
      const w = img?.width || tex.source?.data?.width || 0;
      const h = img?.height || tex.source?.data?.height || 0;
      if (w && h) texBytes += w * h * 4;
      if (img instanceof HTMLCanvasElement) canvasBytes += img.width * img.height * 4;
    };
    const walk = (obj) => {
      if (!obj) return;
      const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
      for (const m of mats) {
        if (!m) continue;
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'envMap']) addTex(m[key]);
      }
    };
    // The debug hook does not expose the scene; walk via renderer.info plus known canvases.
    document.querySelectorAll('canvas').forEach((c) => {
      if (c.id !== 'viewport') canvasBytes += c.width * c.height * 4;
    });
    return {
      geometries: info.geometries,
      textures: info.textures,
      programs: info.programs,
      pixelRatio: info.pixelRatio,
      shadowMapSize: info.shadowMapSize,
      quality: info.quality,
      gtaoEnabled: info.gtaoEnabled,
      texBytesMB: +(texBytes / 1048576).toFixed(1),
      canvasBytesMB: +(canvasBytes / 1048576).toFixed(1),
      heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    };
  });
}

async function measureProfile(browser, url, name, contextOptions, cpuRate) {
  const ctx = await browser.newContext(contextOptions);
  const page = await ctx.newPage();
  const client = await ctx.newCDPSession(page);
  if (cpuRate > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });

  const t0 = Date.now();
  await page.goto(`${url}?nocutscenes=1&released=11`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction(() => window.__sh?.ready === true, null, { timeout: 180000 });
  const titleMs = Date.now() - t0;
  const title = await gpuEstimate(page);
  const overlay = await page.evaluate(() => !document.getElementById('play-overlay').classList.contains('hidden'));

  const startMission = async (id) => {
    const t = Date.now();
    await page.evaluate(async (mission) => {
      const sh = window.__sh;
      const loaded = sh.mission.load(mission, { fresh: true });
      if (loaded && typeof loaded.then === 'function') await loaded;
    }, id);
    await page.waitForFunction((mission) => window.__sh.mission.id === mission, id, { timeout: 180000 });
    return { ms: Date.now() - t, info: await gpuEstimate(page) };
  };

  const l1 = await startMission('sealing');
  const l5 = await startMission('recovery');
  const l6 = await startMission('transit');
  const late = {};
  for (const [key, id] of [['l8', 'garrick'], ['l9', 'overlap'], ['l10', 'opendoor'], ['l11', 'threedays']]) late[key] = await startMission(id);
  await ctx.close();
  return { name, titleMs, overlay, title, l1, l5, l6, ...late };
}

const { url, child } = await startPreview();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: CHROME_ARGS });
try {
  // One after the other: side by side they would slow each other down and the numbers would mean nothing.
  const mobile = await measureProfile(browser, url, 'mobile', {
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  }, 2);
  const desktop = await measureProfile(browser, url, 'desktop', {
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
  }, 1);
  console.log(JSON.stringify({ mobile, desktop }, null, 2));
} finally {
  await browser.close();
  child.kill();
}
