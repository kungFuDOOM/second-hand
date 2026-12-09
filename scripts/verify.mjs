import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = '/workspace/second-hand-shots';
const U1_SHOT_PATH = path.join(SHOTS_DIR, 'u1-boot.png');
const U2_SHOT_PATH = path.join(SHOTS_DIR, 'u2-move.png');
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

function assertCheck(failures, ok, label, detail) {
  if (!ok) {
    failures.push(`${label}: ${detail}`);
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

  const targetUrl = appendTestQuery(baseUrl);
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const checkFailures = [];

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
    await page.screenshot({ path: U1_SHOT_PATH, type: 'png' });

    // U2 deterministic movement & collision checks via window.__sh.simulate.
    const movement = await page.evaluate(() => {
      const sh = window.__sh;

      // 1. Walk speed (~5.4 m/s) along open +X runway at z = 5.2.
      sh.teleport(-6.0, 0, 5.2, -Math.PI / 2, 0);
      const walk = sh.simulate({ moveZ: 1 }, 0.8);

      // 2. Sprint speed (~8.8 m/s) + sprint FOV (+7 deg).
      sh.teleport(-6.0, 0, 5.2, -Math.PI / 2, 0);
      const sprint = sh.simulate({ moveZ: 1, sprint: true }, 0.75);

      // 3. Slide speed curve (11.5 -> 4.5 m/s over 0.7 s) + slide FOV (+9 deg).
      const slideStart = sh.simulate(
        { moveZ: 1, sprint: true, crouch: true, crouchPressed: true },
        0.05
      );
      const slideTail = sh.simulate({ moveZ: 1, crouch: true }, 0.62);

      // 4. Crouch (2.7 m/s) and ADS (3.1 m/s) speeds + ADS FOV.
      sh.teleport(-5.0, 0, 5.2, -Math.PI / 2, 0);
      const crouch = sh.simulate({ moveZ: 1, crouch: true }, 0.65);

      sh.teleport(-5.0, 0, 5.2, -Math.PI / 2, 0);
      const ads = sh.simulate({ moveZ: 1, ads: true }, 0.65);

      // 5. Jump apex (~1.1 m) and landing back on floor.
      sh.teleport(0, 0, 5.2, 0, 0);
      const jump = sh.simulate({ jump: true }, 0.9);

      // 6. Wall box collision (cannot pass through central block or back wall).
      sh.teleport(0.2, 0, 2.2, 0, 0);
      const blockWall = sh.simulate({ moveZ: 1, sprint: true }, 0.75);

      sh.teleport(0.0, 0, -4.5, 0, 0);
      const backWall = sh.simulate({ moveZ: 1, sprint: true }, 0.6);

      // 7. Step-up (0.25 m risers <= 0.35 m) up onto the 0.75 m platform.
      sh.teleport(4.5, 0, 4.2, 0, -0.05);
      const stepUp = sh.simulate({ moveZ: 1 }, 0.78);

      // 8. Raycast check against the back wall (z = -6.0).
      const ray = sh.raycast({ x: 0, y: 1.5, z: 4.0 }, { x: 0, y: 0, z: -1 }, 20);

      // Frame final u2-move.png shot from atop the 0.75 m stepped platform looking across room.
      sh.simulate({ lookX: -0.78, lookY: 0.1 }, 1 / 60);

      return {
        walk,
        sprint,
        slideStart,
        slideTail,
        crouch,
        ads,
        jump,
        blockWall,
        backWall,
        stepUp,
        ray,
        finalPlayer: sh.player,
      };
    });

    await page.screenshot({ path: U2_SHOT_PATH, type: 'png' });

    assertCheck(
      checkFailures,
      movement.walk.end.horizSpeed >= 5.2 && movement.walk.end.horizSpeed <= 5.6,
      'walk speed',
      `expected ~5.4 m/s, got ${movement.walk.end.horizSpeed}`
    );
    assertCheck(
      checkFailures,
      movement.sprint.end.horizSpeed >= 8.5 && movement.sprint.end.horizSpeed <= 9.1,
      'sprint speed',
      `expected ~8.8 m/s, got ${movement.sprint.end.horizSpeed}`
    );
    assertCheck(
      checkFailures,
      movement.sprint.maxFov >= 86.0,
      'sprint FOV',
      `expected >= 86 deg (+7 over 80), got ${movement.sprint.maxFov}`
    );
    assertCheck(
      checkFailures,
      movement.slideStart.maxHorizSpeed >= 10.5 && movement.slideStart.maxHorizSpeed <= 11.8,
      'slide peak speed',
      `expected ~11.5 m/s, got ${movement.slideStart.maxHorizSpeed}`
    );
    assertCheck(
      checkFailures,
      movement.slideTail.end.horizSpeed >= 4.0 && movement.slideTail.end.horizSpeed <= 6.2,
      'slide tail speed',
      `expected decay toward ~4.5 m/s, got ${movement.slideTail.end.horizSpeed}`
    );
    assertCheck(
      checkFailures,
      movement.crouch.end.horizSpeed >= 2.5 && movement.crouch.end.horizSpeed <= 2.9,
      'crouch speed',
      `expected ~2.7 m/s, got ${movement.crouch.end.horizSpeed}`
    );
    assertCheck(
      checkFailures,
      movement.ads.end.horizSpeed >= 2.9 && movement.ads.end.horizSpeed <= 3.3,
      'ADS speed',
      `expected ~3.1 m/s, got ${movement.ads.end.horizSpeed}`
    );
    assertCheck(
      checkFailures,
      movement.jump.maxY >= 1.02 && movement.jump.maxY <= 1.22,
      'jump apex',
      `expected ~1.1 m, got ${movement.jump.maxY}`
    );
    assertCheck(
      checkFailures,
      movement.jump.landedCount >= 1 && movement.jump.end.grounded === true,
      'jump landing',
      `expected landed on floor, got landedCount=${movement.jump.landedCount}, grounded=${movement.jump.end.grounded}`
    );
    assertCheck(
      checkFailures,
      movement.blockWall.hitWallCount > 0 && movement.blockWall.end.z > 0.6,
      'wall box collision',
      `expected blocked in front of block-center (z > 0.6), got z=${movement.blockWall.end.z}, hits=${movement.blockWall.hitWallCount}`
    );
    assertCheck(
      checkFailures,
      movement.backWall.hitWallCount > 0 && movement.backWall.end.z >= -5.65,
      'back wall collision',
      `expected blocked at wall-back (z >= -5.65), got z=${movement.backWall.end.z}`
    );
    assertCheck(
      checkFailures,
      movement.stepUp.steppedUpCount >= 2 && movement.stepUp.end.y >= 0.7,
      'step-up traversal',
      `expected y >= 0.70 on top step, got y=${movement.stepUp.end.y}, steppedUpCount=${movement.stepUp.steppedUpCount}`
    );
    assertCheck(
      checkFailures,
      Boolean(movement.ray && movement.ray.hit && movement.ray.boxId === 'wall-back'),
      'raycast AABB',
      `expected hit wall-back, got ${JSON.stringify(movement.ray)}`
    );

    console.log('SECOND HAND verify summary:');
    console.log(`  URL:            ${targetUrl}`);
    console.log(`  Screenshots:    ${U1_SHOT_PATH}, ${U2_SHOT_PATH}`);
    console.log(`  Quality:        ${state.quality} (GTAO=${state.render.gtaoEnabled}, SMAA=${state.render.smaaEnabled})`);
    console.log(`  Frames:         ${state.telemetry.frameCount}`);
    console.log(`  Warmup:         ${state.warmup?.totalMs ?? 'n/a'} ms (${state.warmup?.programs ?? 0} programs)`);
    console.log(`  Render:         ${state.render.calls} calls, ${state.render.triangles} tris, ${state.render.programs} programs`);
    console.log(
      `  U2 Movement:    walk=${movement.walk.end.horizSpeed} m/s, sprint=${movement.sprint.end.horizSpeed} m/s (FOV ${movement.sprint.maxFov}), slide=${movement.slideStart.maxHorizSpeed}->${movement.slideTail.end.horizSpeed} m/s`
    );
    console.log(
      `  U2 Physics:     crouch=${movement.crouch.end.horizSpeed} m/s, ads=${movement.ads.end.horizSpeed} m/s, jumpApex=${movement.jump.maxY} m, wallZ=${movement.blockWall.end.z}, stepY=${movement.stepUp.end.y}`
    );
    console.log(`  Checks failed:  ${checkFailures.length}`);
    console.log(`  Console errors: ${consoleErrors.length}`);
    console.log(`  Page errors:    ${pageErrors.length}`);
    console.log(`  Failed reqs:    ${failedRequests.length}`);

    if (checkFailures.length > 0) {
      console.error('Movement check failures:\n' + checkFailures.map((e) => `  - ${e}`).join('\n'));
    }
    if (consoleErrors.length > 0) {
      console.error('Console errors:\n' + consoleErrors.map((e) => `  - ${e}`).join('\n'));
    }
    if (pageErrors.length > 0) {
      console.error('Page errors:\n' + pageErrors.map((e) => `  - ${e}`).join('\n'));
    }
    if (failedRequests.length > 0) {
      console.error('Failed requests:\n' + failedRequests.map((e) => `  - ${e}`).join('\n'));
    }

    if (
      checkFailures.length > 0 ||
      consoleErrors.length > 0 ||
      pageErrors.length > 0 ||
      failedRequests.length > 0
    ) {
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
