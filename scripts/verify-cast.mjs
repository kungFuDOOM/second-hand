// The shared cast: six named people and the crowd, in the real game, on both eras' light, High and Low.
// It builds the game with a small stage in place of the Level 11 pack (the same lazy load, warmup and shift as any
// mission), and for `memory` also builds origin/main to compare Levels 1 to 7 with.
//
//   node scripts/verify-cast.mjs [--only lazy,high,low,life,crowd,memory] [--jobs 2]
//
// One browser. Sections are independent pages, `--jobs` of them at a time. SHOTS_DIR: where the pictures go.
// DIST / BASE_DIST: folders with a stage build and a build of main, to skip building them.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { CAST_VARIANTS } from '../src/cast/index.js';
import { createChecker, freePort, launchBrowser, open, ROOT, samePrograms, shot } from './lib/verify-kit.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const only = arg('only', 'lazy,high,low,life,crowd,memory').split(',');
const jobs = Number(arg('jobs', 2));
const { check, failures, errors } = createChecker();
const MISSIONS = ['sealing', 'scrubber', 'spine', 'harbour', 'recovery', 'transit', 'bulwark'];
const KIT = /\/kit-[^/]*\.js/;

/** An open square in 2411, a concrete hall in 2650, and the handles the checks need. */
const STAGE = `
import * as THREE from 'three';
import { CollisionWorld } from '../world/collision.js';
import { LAYER_NOW, LAYER_THEN } from '../world/layers.js';
import { ACTOR_POSES, createPoser, posed } from '../cinematics/actorPoses.js';
const X = 7900;
const point = (x, y, z, color, intensity) => ({ position: [X + x, y, z], color, intensity, distance: 24, decay: 2 });
const shade = { shadowTarget: [X, 0, 0], shadowBounds: [-15, 15, 13, -13] };
const lights = {
  then: { stage: { ...shade, keyColor: '#ffd9a8', keyIntensity: 3.4, keyPosition: [-14, 19, 16], hemiSky: '#a9c3da', hemiGround: '#7a6a4c', hemiIntensity: 0.9, envIntensity: 0.8, fogColor: '#c9c3b4', fogDensity: 0.007,
    points: [point(-6, 4, -7, '#ffc98a', 30), point(6, 4, -7, '#ffc98a', 30), point(-9, 4, 5, '#ffd9a8', 8), point(9, 4, 5, '#ffd9a8', 8)] } },
  now: { stage: { ...shade, indoor: true, keyColor: '#cfe0f2', keyIntensity: 2.2, keyPosition: [8, 22, 13], hemiSky: '#7e93a8', hemiGround: '#5f564a', hemiIntensity: 0.95, envIntensity: 0.6, fogColor: '#39424c', fogDensity: 0.014,
    points: [point(-6, 5, -4, '#ff9a3c', 120), point(6, 5, -4, '#ff9a3c', 120), point(-7, 5, 7, '#a8d4ff', 90), point(7, 5, 7, '#a8d4ff', 90)] } },
  air: 'open',
};
export default {
  id: 'threedays', scenes: {}, zones: ['stage'], zoneFor: () => 'stage', lights, character: 'holt', loadout: () => [], endings: {},
  async build(ctx) {
    const t0 = performance.now();
    await ctx.cast.prepare(['ines', 'nell', 'sato', 'brandt', 'hart', 'rowan'], { crowd: ['then', 'now'] });
    const prepared = performance.now() - t0;
    const root = new THREE.Group();
    const then = new CollisionWorld('stage-then');
    const now = new CollisionWorld('stage-now');
    const mats = { stone: '#8d8272', brick: '#8a5a44', plaster: '#b3a58c', wood: '#5a4330', concrete: '#767b7d', dark: '#4c5256', steel: '#5f6a72' };
    for (const k in mats) mats[k] = new THREE.MeshStandardMaterial({ color: mats[k], roughness: 0.85 });
    const box = (world, layer, mat, x0, y0, z0, x1, y1, z1) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mats[mat]);
      mesh.position.set(X + (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      mesh.layers.set(layer);
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
      world.addBox(X + x0, y0, z0, X + x1, y1, z1, { tag: 'solid' });
    };
    box(then, LAYER_THEN, 'stone', -40, -0.3, -60, 40, 0, 30);
    for (let i = 0; i < 9; i++) {
      for (const s of [-1, 1]) {
        const z = -56 + i * 8;
        const x0 = s < 0 ? -20 : 10;
        box(then, LAYER_THEN, i % 2 ? 'brick' : 'plaster', x0, 0, z, x0 + 10, 7 + (i * 5) % 4, z + 7.8);
        box(then, LAYER_THEN, 'wood', s < 0 ? -10 : 9.8, 0, z + 1, s < 0 ? -9.8 : 10, 2.6, z + 6.8);
      }
    }
    box(now, LAYER_NOW, 'concrete', -40, -0.3, -60, 40, 0, 30);
    box(now, LAYER_NOW, 'dark', -12, 0, -60, -11, 9, 30);
    box(now, LAYER_NOW, 'dark', 11, 0, -60, 12, 9, 30);
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) box(now, LAYER_NOW, i % 2 ? 'concrete' : 'steel', s * 9.4 - 0.5, 0, -52 + i * 7, s * 9.4 + 0.5, 9, -51 + i * 7);
    ctx.scene.add(root);
    const level = {
      id: 'threedays', root, collision: { then, now }, spawn: { x: X, y: 0, z: 9, yaw: 0, pitch: 0 }, bounds: { minX: X - 40, maxX: X + 40, minZ: -60, maxZ: 30, lidY: 20 }, fogVolumes: [],
      setVisible(on) { root.visible = Boolean(on); }, setQuality() {}, setWarmupVisible() {}, tick() {},
      dispose() { root.removeFromParent(); root.traverse((o) => o.geometry?.dispose()); for (const k in mats) mats[k].dispose(); },
    };
    let active = false;
    const state = () => ({ missionId: 'threedays', stepId: 'stage', stepIndex: 0 });
    const mission = {
      get isActive() { return active; }, get state() { return state(); }, getState: state,
      start() { active = true; return state(); }, stop() { active = false; return state(); }, skipTo: () => ({ ok: true }),
      handleRespawn: () => false, clearCheckpoint() {}, tick() {}, dispose() { active = false; },
    };
    const people = new Map();
    window.__stage = {
      X, ctx, prepared, poses: Object.keys(ACTOR_POSES), people,
      put(name, x, z, yaw, pose = 'stand', look = null) {
        let p = people.get(name);
        if (!p) {
          const actor = ctx.enemies.acquireActor(name);
          actor.play('Idle_Gun', { fade: 0, timeScale: 0 });
          actor.update(0);
          people.set(name, (p = { actor, poser: createPoser(actor.root) }));
        }
        p.actor.setPose(X + x, 0, z, yaw);
        p.poser.set(look ? posed(pose, { look }) : pose, 0);
        for (let i = 0; i < 20; i++) p.poser.update(0.1);
        p.actor.root.updateMatrixWorld(true);
      },
      clear() { for (const p of people.values()) { p.poser.release(); ctx.enemies.releaseActor(p.actor); } people.clear(); },
      meshOf(actor) { let mesh = null; actor.root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; }); return mesh; },
      at(name, bone) { const v = new THREE.Vector3(); people.get(name).actor.root.getObjectByName(bone).getWorldPosition(v); return [v.x - X, v.y, v.z]; },
      crowd(options) { const c = ctx.cast.createCrowd(options); ctx.scene.add(c.mesh); return c; },
    };
    return { level, mission, setVisible: level.setVisible, setTimeline() {}, setQuality() {}, setWarmupVisible() {}, dispose() { window.__stage.clear(); level.dispose(); } };
  },
};`;

const temp = mkdtempSync(path.join(tmpdir(), 'verify-cast-'));
process.once('exit', () => rmSync(temp, { recursive: true, force: true }));

async function buildStage() {
  if (process.env.DIST) return path.resolve(process.env.DIST);
  const outDir = path.join(temp, 'stage');
  const pack = path.join(ROOT, 'src/packs/threedays.js');
  await build({ root: ROOT, logLevel: 'error', build: { outDir, emptyOutDir: true }, plugins: [{ name: 'cast-stage', enforce: 'pre', load: (id) => (id === pack ? STAGE : null) }] });
  return outDir;
}

function buildMain() {
  if (process.env.BASE_DIST) return path.resolve(process.env.BASE_DIST);
  const src = path.join(temp, 'main');
  mkdirSync(src);
  const sha = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: ROOT }).toString().trim();
  execFileSync('tar', ['-x', '-C', src], { input: execFileSync('git', ['archive', sha], { cwd: ROOT, maxBuffer: 1 << 30 }) });
  symlinkSync(path.join(ROOT, 'node_modules'), path.join(src, 'node_modules'));
  return new Promise((done, fail) => {
    spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['build', '--logLevel', 'error'], { cwd: src, stdio: 'inherit' }).once('exit', (code) => (code ? fail(new Error('main does not build')) : done(path.join(src, 'dist'))));
  });
}

const servers = [];
async function serve(dir) {
  const port = await freePort();
  const child = spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['preview', '--outDir', dir, '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
  servers.push(child);
  process.once('exit', () => child.kill());
  const url = `http://127.0.0.1:${port}/second-hand/`;
  for (let i = 0; i < 200; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return url;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('preview did not start');
}

let stageUrl;
let mainUrl;

const PHONE = { viewport: { width: 956, height: 440 }, hasTouch: true, isMobile: true };
async function openStage(browser, quality, options = { viewport: { width: 1600, height: 900 } }) {
  const view = await open(browser, stageUrl, `?test=1&mission=threedays&preview=1&quality=${quality}`, options, errors);
  await view.page.evaluate(() => {
    const sh = window.__sh;
    sh.setPaused(true);
    window.__stage.ctx.vmScene.visible = false;
    window.__programs = sh.getPrograms();
  });
  await view.page.addStyleTag({ content: '#hud, #play-overlay, [id^="touch"], .touch-btn { visibility: hidden !important; }' });
  return { ...view, programs: await view.page.evaluate(() => window.__sh.programCount) };
}
/** Draws one frame from a place on the stage. */
const look = (page, era, pos, at, fov = 30, seconds = 1 / 30) => page.evaluate(([e, p, a, f, s]) => {
  const sh = window.__sh;
  const { X, ctx } = window.__stage;
  if (sh.getState().timeline !== e) sh.setTimeline(e);
  sh.simulate({}, s, 1 / 30, { renderNow: false });
  const { camera } = ctx;
  camera.position.set(X + p[0], p[1], p[2]);
  camera.fov = f;
  camera.updateProjectionMatrix();
  camera.lookAt(X + a[0], a[1], a[2]);
  camera.updateMatrixWorld(true);
  ctx.deps.lighting.invalidateShadows();
  ctx.deps.post.resetTemporalHistory();
  ctx.deps.post.render(1 / 60);
  return sh.getRenderInfo();
}, [era, pos, at, fov, seconds]);

/** Spread of brightness in a PNG, decoded in the page: 0 for an empty picture. */
const spread = (page, png) => page.evaluate(async (b64) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const canvas = new OffscreenCanvas(160, 90);
  const g = canvas.getContext('2d');
  g.drawImage(image, 0, 0, 160, 90);
  const { data } = g.getImageData(0, 0, 160, 90);
  let [sum, sq] = [0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const l = (data[i] + data[i + 1] + data[i + 2]) / 3;
    sum += l;
    sq += l * l;
  }
  const n = data.length / 4;
  return Math.sqrt(sq / n - (sum / n) ** 2);
}, png.toString('base64'));
async function picture(page, name) {
  await shot(page, name);
  const s = await spread(page, await page.screenshot());
  check(s > 6, `${name} is not blank`, s.toFixed(1));
}

async function light(browser, quality) {
  const { page, close, programs } = await openStage(browser, quality);
  const made = await page.evaluate(() => Math.round(window.__stage.prepared));
  console.log(`      ${quality}: bodies for the cast and both crowds made in ${made} ms`);
  for (const era of [0, 1]) {
    for (const [view, yaw] of [['front', 0], ['three quarters', 0.8]]) {
      const seen = [];
      for (const name of CAST_VARIANTS) {
        const bare = await look(page, era, [0, 1.3, 4], [0, 0.95, 0], 32);
        await page.evaluate(([n, y]) => window.__stage.put(n, 0, 0, y), [name, yaw]);
        const info = await look(page, era, [0, 1.3, 4], [0, 0.95, 0], 32);
        const on = await page.evaluate((n) => {
          const s = window.__stage;
          const mesh = s.meshOf(s.people.get(n).actor);
          return mesh.geometry.name;
        }, name);
        const s = await spread(page, await page.screenshot({ clip: { x: 500, y: 100, width: 600, height: 750 } }));
        seen.push({ name, on, tris: info.triangles - bare.triangles, s: Number(s.toFixed(1)) });
        await page.evaluate(() => window.__stage.clear());
      }
      const tier = quality === 'low' ? 'Low' : 'High';
      check(seen.every((v) => v.on === `cast-${v.name}-${tier}` && v.tris > 2000 && v.s > 6), `${quality}, ${era ? '2650' : '2411'}, ${view}: all six drawn in their own bodies`, seen.map((v) => `${v.name} ${v.tris} ${v.s}`).join(', '));
    }
  }
  await samePrograms(page, programs, `${quality}: no new shader program after warmup`, check);

  // Poses: nobody floats, nobody sinks, and the eyes find whoever speaks.
  const feet = await page.evaluate(() => {
    const s = window.__stage;
    const out = {};
    for (const pose of ['stand', 'sitGround', 'kneelBucket', 'leanRail', 'holdPapers']) {
      s.put('sato', 0, 0, 0, pose);
      const before = ['FootL', 'FootR'].map((b) => s.at('sato', b));
      const p = s.people.get('sato');
      for (let i = 0; i < 90; i++) p.poser.update(1 / 30);
      p.actor.root.updateMatrixWorld(true);
      const after = ['FootL', 'FootR'].map((b) => s.at('sato', b));
      out[pose] = { low: Math.min(before[0][1], before[1][1]), slide: Math.max(...before.map((v, i) => Math.hypot(...v.map((q, k) => q - after[i][k])))) };
    }
    s.put('sato', 0, 0, 0, 'stand', [s.X + 3, 1.5, 3]);
    const head = s.people.get('sato').actor.root.getObjectByName('Head').matrixWorld.elements;
    out.turn = Math.atan2(head[8], head[10]);
    out.eyes = s.meshOf(s.people.get('sato').actor).material[1].userData.gaze.x;
    s.clear();
    return out;
  });
  const { turn, eyes, ...poses } = feet;
  check(Object.values(poses).every((p) => p.low > -0.02 && p.low < 0.12 && p.slide < 0.004), `${quality}: feet planted in every pose`, poses);
  check(turn > 0.4 && turn < 0.9 && eyes > 0.02, `${quality}: head and eyes turn to a speaker 45 degrees to the left`, { turn, eyes });

  if (quality === 'high') {
    const LINE = [['ines', 'stand'], ['nell', 'stand'], ['sato', 'holdPapers'], ['brandt', 'stand'], ['hart', 'stand'], ['rowan', 'stand']];
    await page.evaluate((line) => line.forEach(([n, p], i) => window.__stage.put(n, (i - 2.5) * 0.92, 0.25 * Math.abs(i - 2.5) ** 1.2, -0.12 * (i - 2.5) + 0.25, p)), LINE);
    await look(page, 0, [0, 1.35, 7.4], [0, 0.93, 0], 29, 0.2);
    await picture(page, 'c-cast-lineup.png');
    await look(page, 1, [0, 1.35, 7.4], [0, 0.93, 0], 29, 0.2);
    await picture(page, 'c-cast-lineup-now.png');
    await page.evaluate(() => {
      const s = window.__stage;
      s.clear();
      const speaker = [s.X + 0.1, 1.55, 0.2];
      [['nell', -2.0, 0.5, 0.9, 'kneelBucket'], ['brandt', -0.95, 0.1, 0.5, 'sitGround', speaker], ['sato', 0.1, 0.1, 0.1, 'holdPapers'], ['rowan', 1.1, 0.4, -0.6, 'sitGround', speaker], ['ines', 2.1, 0, -0.7, 'leanRail', speaker]].forEach((a) => s.put(...a));
    });
    await look(page, 0, [0.4, 1.5, 6.2], [0, 0.72, 0], 32, 0.2);
    await picture(page, 'c-cast-poses.png');
  }
  await close();
}

const SECTIONS = {
  async lazy(browser) {
    const { page, requests, close } = await open(browser, stageUrl, '?nocutscenes=1&quality=low', {}, errors);
    check(!requests.some((r) => KIT.test(r)), 'the title requests nothing of the cast');
    await page.evaluate(() => window.__sh.mission.load('scrubber', { fresh: true }));
    check(!requests.some((r) => KIT.test(r)), 'a level without a cast requests nothing of it');
    await close();
  },

  high: (browser) => light(browser, 'high'),
  low: (browser) => light(browser, 'low'),

  /** Borrowing and giving back, a stage without preparation, and a cast that leaves with its mission. */
  async life(browser) {
    const { page, requests, close, programs } = await openStage(browser, 'low', {});
    check(requests.some((r) => KIT.test(r)), 'a mission with a cast loads it');
    const back = await page.evaluate(() => {
      const s = window.__stage;
      const { enemies } = s.ctx;
      const soldier = enemies.acquireActor('asf');
      const uniform = s.meshOf(soldier).geometry.name;
      enemies.releaseActor(soldier);
      const names = ['ines', 'hart', 'nell', 'rowan'].map((n) => {
        const a = enemies.acquireActor(n);
        const r = [s.meshOf(a).geometry.name, a.root.scale.x < 1];
        enemies.releaseActor(a);
        return r;
      });
      const again = enemies.acquireActor('asf');
      const r = { uniform, again: s.meshOf(again).geometry.name, scale: again.root.scale.x, names };
      enemies.releaseActor(again);
      return r;
    });
    check(back.uniform === back.again && back.scale === 1 && back.names.every(([n, small]) => n.startsWith('cast-') && small), 'an actor given back is a soldier again', back);
    check(await page.evaluate(() => window.__sh.stageActor?.('ines') ?? window.__sh.cinematics.stageActor('ines', [window.__stage.X, 0, 0])), 'a scene can cast one of the six by name');
    await samePrograms(page, programs, 'life: no new shader program', check);
    await page.evaluate(() => window.__stage.ctx.enemies.setQuality('High'));
    await page.waitForFunction(() => {
      const s = window.__stage;
      s.ctx.cast.tick(0);
      let found = false;
      s.ctx.scene.traverse((o) => (found ||= o.geometry?.name === 'cast-ines-High'));
      return found;
    }, null, { timeout: 60000 });
    check(true, 'a quality change puts the other body on');
    await close();

    const second = await openStage(browser, 'low', {});
    const counts = [];
    for (let i = 0; i < 2; i++) {
      await second.page.evaluate(() => window.__sh.mission.load('scrubber', { fresh: true }));
      counts.push(await second.page.evaluate(() => {
        let cast = 0;
        window.__stage.ctx.scene.traverse((o) => (cast += /^cast-/.test(o.geometry?.name ?? '') ? 1 : 0));
        return { cast, geometries: window.__sh.getRenderInfo().geometries, textures: window.__sh.getRenderInfo().textures };
      }));
      if (i === 0) await second.page.evaluate(() => window.__sh.mission.load('threedays', { fresh: true }));
    }
    check(counts.every((c) => c.cast === 0) && counts[1].geometries <= counts[0].geometries && counts[1].textures <= counts[0].textures, 'the cast leaves with its mission, and nothing piles up', counts);
    await second.close();
  },

  async crowd(browser) {
    const { page, close, programs } = await openStage(browser, 'high');
    const before = await page.evaluate(() => window.__stage.ctx.enemies.enemies.length);
    const WALK = { count: 150, path: [[-3, 0, 10], [-1, 0, -12], [2, 0, -50]], width: 8, seed: 11 };
    const shape = (o) => ({ ...o, path: o.path.map(([x, y, z]) => [7900 + x, y, z]) });
    const start = (o, at) => page.evaluate(([options, p, seconds]) => {
      const s = window.__stage;
      s.now?.dispose();
      s.now = s.crowd(options);
      s.now.setPlayer({ x: s.X + p[0], y: p[1], z: p[2] });
      for (let i = 0; i < seconds * 30; i++) s.ctx.cast.tick(1 / 30);
    }, [shape(o), at, 2]);
    const load = (label, info) => console.log(`      ${label}: ${info.calls} draws, ${info.triangles} triangles`);

    await start(WALK, [0, 0, 8]);
    const t = await page.evaluate(() => {
      const s = window.__stage;
      const times = [];
      for (let i = 0; i < 240; i++) {
        const t0 = performance.now();
        s.ctx.cast.tick(1 / 60);
        times.push(performance.now() - t0);
      }
      return { median: times.sort((a, b) => a - b)[120], state: s.now.getState() };
    });
    check(t.state.near === 24 && t.state.shown === 150, 'the nearest 24 have skinned bodies', t.state);
    console.log(`      a tick of 150 passers-by with 24 bodies: ${t.median.toFixed(2)} ms here`);
    load('2411 crowd', await look(page, 0, [3.2, 1.75, 9.5], [-1.4, 1.1, -6], 52, 0.2));
    await picture(page, 'c-crowd-then.png');
    await samePrograms(page, programs, 'crowd in 2411: no new shader program', check);

    const COLUMN = { count: 400, era: 'now', path: [[1, 0, 9], [0, 0, -55]], width: 6.5, seed: 4 };
    await start(COLUMN, [0, 0, 8]);
    await page.evaluate(() => {
      const s = window.__stage;
      s.now.setProgress(0);
      s.ctx.cast.tick(1 / 30);
      s.now.setProgress(1);
      for (let i = 0; i < 45; i++) s.ctx.cast.tick(1 / 30);
    });
    const info = await look(page, 1, [4.6, 2.1, 9.8], [0, 0.95, -4], 50, 0.1);
    load('2650 column of 400', info);
    check(info.calls < 1200 && info.triangles < 4e6, 'the column is inside the High budget', { calls: info.calls, triangles: info.triangles });
    await picture(page, 'c-crowd-now.png');
    await samePrograms(page, programs, 'crowd in 2650: no new shader program', check);

    const shares = await page.evaluate(() => ['High', 'Medium', 'Low'].map((tier) => {
      window.__stage.now.setLow(tier);
      window.__stage.ctx.cast.tick(1 / 30);
      return window.__stage.now.getState();
    }));
    check(shares.map((s) => s.shown).join() === '400,280,160' && shares[1].near <= 16 && shares[2].near <= 8, 'tiers draw 100, 70 and 40 percent', shares);
    const hit = await page.evaluate(() => {
      const s = window.__stage;
      const hits = [];
      for (let i = 0; i < 40; i++) hits.push(s.ctx.enemies.raycast({ x: s.X + (i - 20) * 0.2, y: 1.2, z: 9 }, { x: 0, y: 0, z: -1 }, 60, 1));
      return { hits: hits.filter(Boolean).length, enemies: s.ctx.enemies.enemies.length };
    });
    check(hit.hits === 0 && hit.enemies === before, 'shots pass through a crowd and no enemy list knows it', hit);
    await close();

    const phone = await openStage(browser, 'low', PHONE);
    await phone.page.evaluate((o) => {
      const s = window.__stage;
      const c = s.crowd(o);
      c.setLow(true);
      c.setPlayer({ x: s.X, y: 0, z: 8 });
      for (let i = 0; i < 60; i++) s.ctx.cast.tick(1 / 30);
    }, shape({ ...WALK, count: 200 }));
    const low = await look(phone.page, 0, [3.2, 1.75, 9.5], [-1.4, 1.1, -6], 46, 0.2);
    load('Low', low);
    check(low.calls < 500 && low.triangles < 8e5, 'the crowd is inside the Low budget', { calls: low.calls, triangles: low.triangles });
    await picture(phone.page, 'c-crowd-low.png');
    await samePrograms(phone.page, phone.programs, 'crowd on a phone: no new shader program', check);
    await phone.close();
  },

  /** Levels 1 to 7 hold exactly what they hold on main. One page per level, this branch and main side by side. */
  async memory(browser) {
    const count = async (url, id) => {
      const view = await open(browser, url, `?test=1&mission=${id}&quality=high`, { viewport: { width: 320, height: 180 } }, errors);
      const info = await view.page.evaluate(() => {
        window.__sh.setPaused(true);
        const r = window.__sh.getRenderInfo();
        return [r.geometries, r.textures, r.programs].join('/');
      });
      const clean = !view.requests.some((r) => KIT.test(r));
      await view.close();
      return { info, clean };
    };
    for (const id of MISSIONS) {
      const [here, main] = await Promise.all([count(stageUrl, id), count(mainUrl, id)]);
      check(here.info === main.info && here.clean, `${id}: geometries, textures and programs as on main`, `${here.info}, main ${main.info}`);
    }
  },
};

[stageUrl, mainUrl] = await Promise.all([buildStage().then(serve), only.includes('memory') ? buildMain().then(serve) : null]);
const browser = await launchBrowser();
const queue = [...only];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  while (queue.length) {
    const name = queue.shift();
    console.log(`-- ${name}`);
    try {
      await SECTIONS[name](browser);
    } catch (error) {
      check(false, `${name}: broke off`, String(error.message).split('\n').slice(0, 4).join(' / '));
    }
  }
}));
check(errors.length === 0, 'no console errors, page errors or failed requests', errors.slice(0, 5));
await browser.close();
for (const s of servers) s.kill();
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall checks passed');
process.exit(failures.length ? 1 : 0);
