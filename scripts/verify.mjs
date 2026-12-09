import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = '/workspace/second-hand-shots';
const SHOT_PATH = path.join(SHOTS_DIR, 'u1-boot.png');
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
    ['preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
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

function appendTestQuery(rawUrl) {
  const u = new URL(rawUrl);
  if (!u.searchParams.has('test')) {
    u.searchParams.set('test', '1');
  }
  return u.toString();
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

  const targetUrl = appendTestQuery(baseUrl);
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  let browser;
  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: CHROME_ARGS,
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.stack || err.message || String(err));
    });
    page.on('requestfailed', (req) => {
      failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
    });

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

    // Generous wait for SwiftShader shader compilation, warmup, and initial live frames.
    await page.waitForFunction(
      () => Boolean(window.__sh && window.__sh.ready === true),
      null,
      { timeout: 90000 }
    );

    await page.waitForFunction(
      () => {
        const state = window.__sh?.getState?.();
        return Boolean(state && state.telemetry && state.telemetry.frameCount >= 3);
      },
      null,
      { timeout: 60000 }
    );

    const state = await page.evaluate(() => window.__sh.getState());
    await page.screenshot({ path: SHOT_PATH, type: 'png' });

    console.log('SECOND HAND verify summary:');
    console.log(`  URL:            ${targetUrl}`);
    console.log(`  Screenshot:     ${SHOT_PATH}`);
    console.log(`  Quality:        ${state.quality} (GTAO=${state.render.gtaoEnabled}, SMAA=${state.render.smaaEnabled})`);
    console.log(`  Frames:         ${state.telemetry.frameCount}`);
    console.log(`  Warmup:         ${state.warmup?.totalMs ?? 'n/a'} ms (${state.warmup?.programs ?? 0} programs)`);
    console.log(`  Render:         ${state.render.calls} calls, ${state.render.triangles} tris, ${state.render.programs} programs`);
    console.log(`  Console errors: ${consoleErrors.length}`);
    console.log(`  Page errors:    ${pageErrors.length}`);
    console.log(`  Failed reqs:    ${failedRequests.length}`);

    if (consoleErrors.length > 0) {
      console.error('Console errors:\n' + consoleErrors.map((e) => `  - ${e}`).join('\n'));
    }
    if (pageErrors.length > 0) {
      console.error('Page errors:\n' + pageErrors.map((e) => `  - ${e}`).join('\n'));
    }
    if (failedRequests.length > 0) {
      console.error('Failed requests:\n' + failedRequests.map((e) => `  - ${e}`).join('\n'));
    }

    if (consoleErrors.length > 0 || pageErrors.length > 0 || failedRequests.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close();
    if (preview) preview.stop();
  }
}

main().catch((err) => {
  console.error('Verify harness failed:', err);
  process.exit(1);
});
