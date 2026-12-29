import '../../combat/testHarness.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { BLOCKS, CONSOLE, COVER_POINTS, DECK_HALF, DOORS, GAPS, LANES, NOW, OBSTACLES, ORIGIN_X, RACK, SPAWNS, THEN, TRAFFIC } from './layout.js';

registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    return url.endsWith('/levelMerrow.js') ? { ...loaded, source: `${loaded.source}\nexport { GeometryBatcher };` } : loaded;
  },
});
const { GeometryBatcher } = await import('../levelMerrow.js');
const { buildTransitLevel } = await import('./transitLevel.js');

const palette = new Proxy({}, { get: (t, k) => (typeof k === 'symbol' ? undefined : (t[k] ??= new THREE.MeshStandardMaterial({ name: String(k) }))) });
const kit = { materials: palette, createBatcher: () => new GeometryBatcher(palette) };
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#cdb48e', 0.007);
const level = buildTransitLevel({ scene, kit, quality: 'Low', settings: { state: {} } });
level.setVisible(true);
const worlds = { [THEN]: level.collision.then, [NOW]: level.collision.now };
const X = (x) => ORIGIN_X + x;
const free = (era, x, z, y = 0) => !worlds[era].testOverlap(x, y + 0.02, z, 0.36, 1.8);
const visible = (layer) => {
  let draws = 0;
  let tris = 0;
  level.root.traverseVisible((o) => {
    if (!o.isMesh || !(o.layers.mask & (1 << layer)) || (o.isInstancedMesh && !o.count)) return;
    draws += 1;
    tris += ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return { draws, tris };
};

test('nobody starts, takes cover or reaches for a thing inside a wall', () => {
  for (const [name, s] of Object.entries(SPAWNS)) assert.ok(free(NOW, s.x, s.z, s.y), `spawn ${name}`);
  for (const p of COVER_POINTS) assert.ok(free(p.timeline, p.x, p.z), p.id);
  for (const thing of [RACK, CONSOLE]) {
    let near = false;
    for (let a = 0; a < 6.28; a += 0.2) near ||= free(NOW, thing.x + Math.cos(a) * thing.reach * 0.7, thing.z + Math.sin(a) * thing.reach * 0.7);
    assert.ok(near, thing.id);
  }
});

test('what the car runs into, a man runs into, and gaps have no floor', () => {
  for (const s of [...BLOCKS, ...OBSTACLES]) assert.ok(!free(s.timeline, (s.minX + s.maxX) / 2, (s.minZ + s.maxZ) / 2), s.id);
  for (const g of GAPS) {
    const hit = worlds[g.timeline].raycast(new THREE.Vector3((g.minX + g.maxX) / 2, 3, 0), new THREE.Vector3(0, -1, 0), 5);
    assert.ok(!hit, `${g.id} is open`);
  }
  for (const era of [THEN, NOW]) {
    const hit = worlds[era].raycast(new THREE.Vector3(X(200), 3, 0), new THREE.Vector3(0, -1, 0), 5);
    assert.ok(hit && Math.abs(hit.distance - 3) < 0.05, 'the deck is at y 0');
  }
});

test('doors shut, open and take their boxes with them', () => {
  for (const [id, d] of Object.entries(DOORS)) {
    assert.equal(level.isDoorOpen(id), false, id);
    level.setDoorOpen(id, true, { immediate: true });
    assert.equal(level.isDoorOpen(id), true, id);
    assert.ok(free(NOW, d.x, d.z), `${id} lets him through`);
    level.setDoorOpen(id, false, { immediate: true });
    assert.ok(!free(NOW, d.x, d.z), `${id} is shut again`);
  }
});

test('the stage of the ending is clear', () => {
  for (let x = 3026; x <= 3046; x += 1) for (const z of [-6, -3, 0, 3, 6]) assert.ok(free(THEN, X(x), z), `2411 ${x} ${z}`);
  for (let x = 3026; x <= 3083; x += 1) for (const z of [-3.6, 0, 3.6]) assert.ok(free(NOW, X(x), z), `2650 ${x} ${z}`);
  assert.ok(!free(NOW, X(3084.2), 0), 'Block 17 is shut');
  level.setBlockDoor(true, { immediate: true });
  assert.ok(free(NOW, X(3084.2), 0), 'and opens');
  level.setBlockDoor(false, { immediate: true });
});

test('every stretch stays inside the budget of draws and triangles', () => {
  for (let x = 20; x < 3080; x += 45) {
    level.updateView(new THREE.Vector3(X(x), 2, 0));
    for (const layer of [1, 2]) {
      const { draws, tris } = visible(layer);
      assert.ok(draws > 5, `something to see at ${x}`);
      assert.ok(draws < 190 && tris < 260000, `${x} layer ${layer}: ${draws} draws, ${Math.round(tris)} triangles`);
    }
  }
});

test('trams, warnings and warmup leave everything as it was', () => {
  level.updateView(new THREE.Vector3(X(250), 2, 0));
  const before = visible(2);
  level.setWarmupVisible(true);
  level.setWarmupVisible(false);
  level.setDepthProxy(true);
  assert.ok(visible(2).draws < before.draws);
  level.setDepthProxy(false);
  level.updateView(new THREE.Vector3(X(250), 2, 0));
  assert.deepEqual(visible(2), before);
  level.setTrams(TRAFFIC.map((t, i) => ({ x: X(100 + i * 60), moving: true })));
  level.setDrive({ x: X(240), speed: 27, timeline: NOW });
  level.tick(1 / 60);
  assert.equal(LANES.length, 3);
  assert.ok(DECK_HALF > 6);
});

test('nothing is left behind', () => {
  level.dispose();
  assert.ok(!scene.children.includes(level.root));
});
