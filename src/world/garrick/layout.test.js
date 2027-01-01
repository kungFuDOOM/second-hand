import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from '../collision.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS, MAX_AWAKE } from './encounters.js';
import {
  ARMOR, CACHES, CONSOLE, COVER_POINTS, CROSSINGS, DATE, GARRICK_ZONES, GATES, HART, NOW, ORIGIN_X, RIGS, ROWAN, ROWAN_EXIT, SOLIDS, SPAWNS, STAIRS, TERMINAL, THEN, WALK_SPEED,
  addSolids, crossingLength, garrickZoneFor,
} from './layout.js';

const R = 0.38;
const H = 1.8;
const worlds = [addSolids(new CollisionWorld('then'), THEN), addSolids(new CollisionWorld('now'), NOW)];
const free = (era, x, y, z, r = R) => {
  const s = worlds[era].isSafeLanding(x, y, z, r, H);
  return s.ok && Math.abs(s.floorY - y) < 0.05;
};

test('everybody and everything he needs stands on free floor in its own era', () => {
  for (const [id, s] of Object.entries(SPAWNS)) assert.ok(free(NOW, s.x, s.y, s.z), `spawn ${id}`);
  for (const g of ALL_GROUPS) for (const s of ENEMY_SPECS[g]) {
    assert.ok(free(s.timeline, s.x, s.y, s.z), s.id);
    assert.ok(s.x > s.bounds.minX && s.x < s.bounds.maxX && s.z > s.bounds.minZ && s.z < s.bounds.maxZ, `${s.id} starts outside its bounds`);
  }
  for (const c of CACHES) assert.ok(free(c.timeline, c.x, c.y, c.z + c.face * 1.1), `locker ${c.id}`);
  for (const c of COVER_POINTS) assert.ok(free(NOW, c.x, c.y, c.z), c.id);
  for (const s of [...RIGS, TERMINAL, CONSOLE, HART, ROWAN, ...ARMOR]) assert.ok(free(NOW, s.x, s.y, s.z), s.id ?? 'person');
  for (const [x, z] of ROWAN_EXIT) assert.ok(free(NOW, x, 0, z), 'the way Rowan leaves');
});

test('every crossing the way on needs is at most 12 m and 2.8 s on foot, over free ground, and ends on free floor', () => {
  assert.ok(CROSSINGS.filter((c) => c.step === 'gallery').length === 2);
  assert.ok(CROSSINGS.find((c) => c.id === 'turn').points.length > 2, 'the second one has a turn in it');
  for (const c of CROSSINGS) {
    const d = crossingLength(c);
    assert.ok(d <= 12 && d / WALK_SPEED <= 2.8, `${c.id} is ${d.toFixed(1)} m`);
    const [a, b] = [c.points[0], c.points.at(-1)];
    for (const p of [a, b]) assert.ok(free(NOW, p.x, 0, p.z), `${c.id}: the ends are floor in 2650`);
    c.points.slice(1).forEach((p, i) => {
      for (let k = 0; k <= 40; k++) {
        const q = c.points[i];
        assert.ok(free(THEN, q.x + ((p.x - q.x) * k) / 40, 0, q.z + ((p.z - q.z) * k) / 40), `${c.id} is blocked in 2411`);
      }
    });
  }
});

test('in 2650 there is no way over the gaps, and the barred door is shut', () => {
  for (const [x, z] of [[60, 0], [77.5, 0], [78, 6]]) assert.ok(!worlds[NOW].isSafeLanding(ORIGIN_X + x, 0, z, R, H).ok, `floor at ${x}`);
  assert.ok(!free(NOW, ORIGIN_X + 118.25, 0, -7.5));
  assert.ok(free(THEN, ORIGIN_X + 118.25, 0, -7.5));
});

test('a closed gate cannot be walked round through 2411', () => {
  for (const g of GATES.filter((q) => q.id !== 'post')) for (let z = -14.4; z <= 14; z += 0.4) assert.ok(!free(THEN, g.x + 0.25, 0, z), `${g.id} at ${z}`);
});

test('at most five awake, eleven and Rowan\'s last three in all, and the stairs can be climbed', () => {
  assert.equal(ENEMY_SPECS[GROUPS.workshop].length, 5);
  assert.equal(ENEMY_SPECS[GROUPS.storesA].length + ENEMY_SPECS[GROUPS.storesB].length, 6);
  assert.equal(ENEMY_SPECS[GROUPS.standoff].length, 3);
  for (const g of ALL_GROUPS) assert.ok(ENEMY_SPECS[g].length <= MAX_AWAKE);
  assert.ok(3.2 / STAIRS.steps <= 0.35);
});

test('ids are unique, every zone is used, and signs carry plain dates', () => {
  const ids = [...SOLIDS.map((s) => `${s.timeline}-${s.id}`), ...Object.values(ENEMY_SPECS).flat().map((s) => s.id)];
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([20, 70, 110, 160, 200, 240].map((x) => garrickZoneFor(ORIGIN_X + x)), [...GARRICK_ZONES]);
  assert.doesNotMatch(Object.values(DATE).join(), /[\u2013\u2014]/);
});
