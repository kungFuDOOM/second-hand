import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHOTS_DIR = '/workspace/second-hand-shots';

const SHOT_THEN = path.join(SHOTS_DIR, 'u3-then.png');
const SHOT_NOW = path.join(SHOTS_DIR, 'u3-now.png');
const SHOT_THEN_WIDE = path.join(SHOTS_DIR, 'u3-then-wide.png');
const SHOT_NOW_WIDE = path.join(SHOTS_DIR, 'u3-now-wide.png');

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

    // Generous wait for SwiftShader HDRI PMREM prefiltering, PBR upload, and shader warmup.
    await page.waitForFunction(
      () => Boolean(window.__sh && window.__sh.ready === true),
      null,
      { timeout: 120000 }
    );

    await page.waitForFunction(
      () => {
        const state = window.__sh?.getState?.();
        return Boolean(state && state.telemetry && state.telemetry.frameCount >= 3);
      },
      null,
      { timeout: 60000 }
    );

    // 1. Capture initial boot state (must start in THEN) and street-level THEN/NOW pair.
    const bootState = await page.evaluate(() => window.__sh.getState());

    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
    });
    await page.screenshot({ path: SHOT_THEN, type: 'png' });
    const thenRender = await page.evaluate(() => window.__sh.getRenderInfo());

    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.street;
      sh.setTimeline(1);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
    });
    await page.screenshot({ path: SHOT_NOW, type: 'png' });
    const nowRender = await page.evaluate(() => window.__sh.getRenderInfo());

    // 2. Capture elevated wide THEN/NOW pair from the exact same upper-walkway vantage.
    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.wide;
      sh.setTimeline(0);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
    });
    await page.screenshot({ path: SHOT_THEN_WIDE, type: 'png' });

    await page.evaluate(() => {
      const sh = window.__sh;
      const v = sh.level.vantages.wide;
      sh.setTimeline(1);
      sh.teleport(v.x, v.y, v.z, v.yaw, v.pitch);
    });
    await page.screenshot({ path: SHOT_NOW_WIDE, type: 'png' });

    // 3. Verify timeline swap invariance, denial zones, and movement/collision in Merrow.
    const checks = await page.evaluate(() => {
      const sh = window.__sh;

      // Test shift-denial spots: clear in THEN, denied inside NOW concrete bulkheads.
      const denialResults = sh.level.denialSpots.map((spot) => ({
        id: spot.id,
        thenClear: sh.testClearance(0, spot.x, spot.y, spot.z),
        nowClear: sh.testClearance(1, spot.x, spot.y, spot.z),
      }));

      // Confirm 0 shader program growth across multiple timeline swaps.
      const programsBefore = sh.getRenderInfo().programs;
      sh.setTimeline(0);
      sh.setTimeline(1);
      sh.setTimeline(0);
      const programsAfter = sh.getRenderInfo().programs;

      // Movement & collision smoke tests along the open central tramway lane (z = +0.8).
      sh.setTimeline(0);
      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      const walk = sh.simulate({ moveZ: 1 }, 0.8);

      sh.teleport(-14.0, 0, 0.8, -Math.PI / 2, 0);
      const sprint = sh.simulate({ moveZ: 1, sprint: true }, 0.75);

      const slideStart = sh.simulate(
        { moveZ: 1, sprint: true, crouch: true, crouchPressed: true },
        0.05
      );
      const slideTail = sh.simulate({ moveZ: 1, crouch: true }, 0.62);

      sh.teleport(-10.0, 0, 0.8, -Math.PI / 2, 0);
      const jump = sh.simulate({ jump: true }, 0.9);

      // Exterior stairs step-up from North arcade (y = 0.16) onto the upper walkway stairs.
      sh.teleport(-18.2, 0.16, -9.15, -Math.PI / 2, 0);
      const stairClimb = sh.simulate({ moveZ: 1 }, 0.8);

      // Raycast in NOW hits Ration Block 17 bulkhead; in THEN passes cleanly past x = 4.2.
      sh.setTimeline(0);
      const rayThen = sh.raycast({ x: -2.0, y: 1.6, z: -3.2 }, { x: 1, y: 0, z: 0 }, 30);
      sh.setTimeline(1);
      const rayNow = sh.raycast({ x: -2.0, y: 1.6, z: -3.2 }, { x: 1, y: 0, z: 0 }, 30);

      // Leave app in THEN at default spawn.
      sh.setTimeline(0);
      const s = sh.level.spawn;
      sh.teleport(s.x, s.y, s.z, s.yaw, s.pitch);

      return {
        denialResults,
        programsBefore,
        programsAfter,
        walk,
        sprint,
        slideStart,
        slideTail,
        jump,
        stairClimb,
        rayThen,
        rayNow,
      };
    });

    // Assertions
    assertCheck(
      checkFailures,
      bootState.timeline === 0 && bootState.timelineLabel === 'THEN',
      'initial timeline',
      `expected THEN (0), got ${bootState.timeline} (${bootState.timelineLabel})`
    );
    assertCheck(
      checkFailures,
      bootState.lights?.directional === 1 &&
        bootState.lights?.hemisphere === 1 &&
        bootState.lights?.point === 4,
      'fixed light pool',
      `expected 1 dir + 1 hemi + 4 point, got ${JSON.stringify(bootState.lights)}`
    );
    assertCheck(
      checkFailures,
      thenRender.calls > 0 && thenRender.calls <= 300,
      'THEN draw calls',
      `expected 1..300 draw calls, got ${thenRender.calls}`
    );
    assertCheck(
      checkFailures,
      nowRender.calls > 0 && nowRender.calls <= 300,
      'NOW draw calls',
      `expected 1..300 draw calls, got ${nowRender.calls}`
    );
    assertCheck(
      checkFailures,
      checks.programsAfter === checks.programsBefore,
      'shader program invariance',
      `programs grew from ${checks.programsBefore} to ${checks.programsAfter}`
    );

    for (const d of checks.denialResults) {
      assertCheck(
        checkFailures,
        d.thenClear?.ok === true && d.nowClear?.ok === false && Boolean(d.nowClear?.blockingBoxId),
        `denial spot ${d.id}`,
        `expected clear in THEN and blocked in NOW, got then=${JSON.stringify(d.thenClear)}, now=${JSON.stringify(d.nowClear)}`
      );
    }

    assertCheck(
      checkFailures,
      Boolean(checks.rayNow?.hit && checks.rayNow.boxId === 'now-bulkhead-ration17'),
      'NOW bulkhead raycast',
      `expected hit now-bulkhead-ration17, got ${JSON.stringify(checks.rayNow)}`
    );
    assertCheck(
      checkFailures,
      Boolean(checks.rayThen?.hit && checks.rayThen.distance > (checks.rayNow?.distance ?? 0) + 6),
      'THEN open lane raycast',
      `expected THEN ray to travel well past NOW bulkhead, got then=${JSON.stringify(checks.rayThen)} vs now=${JSON.stringify(checks.rayNow)}`
    );

    // Core U2 movement assertions preserved on real Merrow geometry
    assertCheck(
      checkFailures,
      checks.walk.end.horizSpeed >= 5.2 && checks.walk.end.horizSpeed <= 5.6,
      'walk speed',
      `expected ~5.4 m/s, got ${checks.walk.end.horizSpeed}`
    );
    assertCheck(
      checkFailures,
      checks.sprint.end.horizSpeed >= 8.5 && checks.sprint.end.horizSpeed <= 9.1,
      'sprint speed',
      `expected ~8.8 m/s, got ${checks.sprint.end.horizSpeed}`
    );
    assertCheck(
      checkFailures,
      checks.slideStart.maxHorizSpeed >= 10.5 && checks.slideStart.maxHorizSpeed <= 11.8,
      'slide peak speed',
      `expected ~11.5 m/s, got ${checks.slideStart.maxHorizSpeed}`
    );
    assertCheck(
      checkFailures,
      checks.jump.maxY >= 1.02 && checks.jump.maxY <= 1.22 && checks.jump.end.grounded,
      'jump apex and landing',
      `expected ~1.1 m & grounded, got maxY=${checks.jump.maxY}, grounded=${checks.jump.end.grounded}`
    );
    assertCheck(
      checkFailures,
      checks.stairClimb.steppedUpCount >= 3 && checks.stairClimb.end.y >= 1.2,
      'Merrow stair climb',
      `expected stair step-up >= 1.2 m, got y=${checks.stairClimb.end.y}, steppedUpCount=${checks.stairClimb.steppedUpCount}`
    );

    console.log('SECOND HAND verify summary (U3 Merrow Block):');
    console.log(`  URL:            ${targetUrl}`);
    console.log(`  Screenshots:    ${SHOT_THEN}, ${SHOT_NOW}, ${SHOT_THEN_WIDE}, ${SHOT_NOW_WIDE}`);
    console.log(`  Quality:        ${bootState.quality} (GTAO=${bootState.render.gtaoEnabled}, SMAA=${bootState.render.smaaEnabled})`);
    console.log(`  Warmup:         ${bootState.warmup?.totalMs ?? 'n/a'} ms (${bootState.warmup?.programs ?? 0} programs)`);
    console.log(`  Merrow meshes:  ${bootState.level?.stats?.mergedMeshCount} merged + ${bootState.level?.stats?.signMeshCount} signage`);
    console.log(`  Collision:      THEN ${bootState.level?.stats?.thenBoxCount} AABBs, NOW ${bootState.level?.stats?.nowBoxCount} AABBs`);
    console.log(`  Render THEN:    ${thenRender.calls} calls, ${thenRender.triangles} tris, ${thenRender.programs} programs`);
    console.log(`  Render NOW:     ${nowRender.calls} calls, ${nowRender.triangles} tris, ${nowRender.programs} programs`);
    console.log(`  Lights:         dir=${bootState.lights?.directional}, hemi=${bootState.lights?.hemisphere}, point=${bootState.lights?.point}`);
    console.log(
      `  Denial spots:   ${checks.denialResults.map((d) => `${d.id}(THEN:${d.thenClear.ok},NOW:${d.nowClear.ok}/${d.nowClear.blockingBoxId})`).join(', ')}`
    );
    console.log(
      `  Movement:       walk=${checks.walk.end.horizSpeed} m/s, sprint=${checks.sprint.end.horizSpeed} m/s, slide=${checks.slideStart.maxHorizSpeed}->${checks.slideTail.end.horizSpeed} m/s, jump=${checks.jump.maxY} m, stairsY=${checks.stairClimb.end.y} m`
    );
    console.log(`  Checks failed:  ${checkFailures.length}`);
    console.log(`  Console errors: ${consoleErrors.length}`);
    console.log(`  Page errors:    ${pageErrors.length}`);
    console.log(`  Failed reqs:    ${failedRequests.length}`);

    if (checkFailures.length > 0) {
      console.error('Verification check failures:\n' + checkFailures.map((e) => `  - ${e}`).join('\n'));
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
