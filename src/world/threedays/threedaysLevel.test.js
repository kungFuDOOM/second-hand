import '../../combat/testHarness.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { HOURS, SPAWNS } from './layout.js';

registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    return url.endsWith('/levelMerrow.js') ? { ...loaded, source: `${loaded.source}\nexport { GeometryBatcher };` } : loaded;
  },
});
const { GeometryBatcher } = await import('../levelMerrow.js');
const { buildThreedaysLevel } = await import('./threedaysLevel.js');
const { createThreedaysFx } = await import('../../fx/threedaysFx.js');

const palette = new Proxy({}, { get: (t, k) => (typeof k === 'symbol' ? undefined : (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) }))) });
const kit = { materials: palette, createBatcher: () => new GeometryBatcher(palette) };

test('the level is built whole, runs through its day and takes everything with it', () => {
  const scene = new THREE.Scene();
  const level = buildThreedaysLevel({ scene, kit, cast: null, quality: 'High' });
  let triangles = 0;
  let drawn = 0;
  scene.traverse((o) => {
    if (!o.isMesh && !o.isPoints) return;
    drawn += 1;
    const { index, attributes } = o.geometry;
    triangles += ((index ? index.count : attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
    assert.ok(attributes.position.array.every(Number.isFinite), `${o.name} has a hole in it`);
  });
  assert.ok(drawn > 20 && drawn < 400, `${drawn} meshes`);
  assert.ok(triangles < 1.5e6, `${Math.round(triangles)} triangles`);
  for (const s of Object.values(SPAWNS)) assert.equal(level.collision.then.getGroundHeight?.(s.x, s.z, 1) ?? 0, 0);
  for (const tier of ['High', 'Medium', 'Low', 'High']) level.setQuality(tier);
  for (const k of Object.values(HOURS)) {
    level.setHour(k);
    for (let i = 0; i < 40; i++) {
      level.trams.tick(1 / 20, SPAWNS.street);
      level.tick(1 / 20);
    }
  }
  assert.ok(level.hour > 0.15 && level.hour < 0.3, 'it gets later, slowly');
  level.setHour(1, { immediate: true });
  assert.equal(level.hour, 1);
  level.setFlare({ x: SPAWNS.ending.x, y: 30, z: 0 }, 1);
  level.setAnswer(true);
  level.updateView?.(new THREE.Vector3(SPAWNS.ending.x, 2, 0));
  level.setWarmupVisible(true);
  level.setWarmupVisible(false);
  level.dispose();
  assert.equal(scene.children.length, 0);
});

test('a flare climbs, burns under its parachute and goes out', () => {
  const scene = new THREE.Scene();
  const fx = createThreedaysFx({ scene, settings: { state: {} } });
  fx.launch({ x: 0, y: 1.6, z: 0, vx: 4, vy: 44, vz: 0 });
  let most = 0;
  let last = null;
  for (let i = 0; i < 20 * 30; i++) {
    last = fx.tick(1 / 30);
    if (last) most = Math.max(most, last.k);
  }
  assert.ok(most > 0.9);
  assert.ok(!last || last.k === 0);
  fx.dispose();
  assert.equal(scene.children.length, 0);
});
