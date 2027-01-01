import test from 'node:test';
import assert from 'node:assert/strict';
import '../../combat/testHarness.js';
import { CollisionWorld } from '../collision.js';
import { ALL_GROUPS, ENEMY_SPECS, LINKS } from './encounters.js';
import { createDoorRules } from './doorRules.js';
import { ARMOR, CACHES, CATWALK, COVER, COVER_POINTS, CROSSING_PATH, DESCENT_PATH, DOORS, GUN, LENGTH, NOW, PADS, PATH, PIT, ROOMS, SPAWNS, THEN, WALLS, X, fillWorlds, floorAt, leafBox, onRoughGround, padBehind, pathLength, roomAt } from './layout.js';

const worlds = () => {
  const w = [new CollisionWorld('then'), new CollisionWorld('now')];
  fillWorlds(...w);
  return w;
};
const safe = (w, x, y, z) => w.isSafeLanding(x, y + 0.01, z, 0.38, 1.8, { maxFloorDrop: 0.5 }).ok;

test('the rooms join up and only ever go down', () => {
  ROOMS.forEach((r, i) => {
    if (i) assert.ok(r.x0 === ROOMS[i - 1].x1 && r.y === ROOMS[i - 1].y1, r.id);
    assert.ok(r.y1 <= r.y);
  });
  assert.equal(ROOMS.at(-1).x1, LENGTH);
  assert.equal(floorAt(X(137.9)), 8);
});

test('every spawn, locker, plate and gun stands on free floor', () => {
  const w = worlds();
  for (const [id, s] of Object.entries(SPAWNS)) for (const era of [THEN, NOW]) assert.ok(safe(w[era], s.x, s.y, s.z), `${id} in ${era}`);
  for (const a of ARMOR) assert.ok(safe(w[a.timeline], a.x, a.y, a.z), a.id);
  for (const c of CACHES) assert.ok(safe(w[c.timeline], c.x, c.y, c.z - Math.sign(c.z) * 1.2), c.id);
  assert.ok(safe(w[NOW], GUN.x, GUN.y, GUN.z + 1.2));
});

test('nobody starts inside a wall, and everybody starts in his own place', () => {
  const w = worlds();
  for (const id of ALL_GROUPS) for (const s of ENEMY_SPECS[id]) {
    assert.ok(safe(w[s.timeline], s.x, s.y, s.z), s.id);
    const b = s.bounds;
    assert.ok(s.x >= b.minX && s.x <= b.maxX && s.z >= b.minZ && s.z <= b.maxZ, `${s.id} in bounds`);
  }
  const ids = Object.values(ENEMY_SPECS).flat().map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const list of Object.values(LINKS)) for (const two of list) for (const id of two) assert.ok(ids.includes(id), id);
  for (const c of COVER_POINTS) assert.ok(safe(w[c.timeline], c.x, c.y, c.z), c.id);
});

test('the first tier: no gap over 5 m, and the eras take turns', () => {
  const w = worlds();
  PADS.forEach((p, i) => {
    if (i) assert.ok(p.x0 - PADS[i - 1].x1 <= 5 && p.x0 > PADS[i - 1].x1);
    const mid = X((p.x0 + p.x1) / 2);
    for (const era of [THEN, NOW]) assert.equal(safe(w[era], mid, 12, 0), p.era === null || p.era === era, `${p.id} in ${era}`);
    assert.ok(safe(w[p.back[1]], X(p.back[0]), 12, 0));
  });
  assert.ok(PIT.fall < 12 && PIT.fall > PIT.floor && CATWALK.x0 < PIT.x0 && CATWALK.x1 > PIT.x1);
  assert.equal(padBehind(77).id, 'terrace1');
});

test('the path: the lane of the families is clear, and the ground beside it is not safe', () => {
  for (const c of COVER.filter((q) => q.x > PATH.x0)) assert.ok(c.z + c.d / 2 < PATH.lane - PATH.laneHalf || c.z - c.d / 2 > PATH.half, c.id);
  assert.ok(!onRoughGround(X(400), 0) && onRoughGround(X(400), -8) && !onRoughGround(X(350), -8));
  assert.ok(pathLength(CROSSING_PATH) > 360 && pathLength(DESCENT_PATH) > 400);
  for (const d of DOORS) assert.ok(leafBox(d)[1] === roomAt(X(d.x)).y);
  assert.ok(WALLS.every((q) => q.half >= 2));
});

test('the door rules: held, slipped, caught, shut, let go, and run dry', () => {
  const log = [];
  let done = false;
  const d = createDoorRules({ emit: (n) => log.push(n) });
  const run = (s, held) => { for (let t = 0; t < s - 1e-6; t += 0.05) d.tick(0.05, { shift: held }); };
  const set = (startAt = 0) => d.setMode('door', { seconds: 240, slipSeconds: 1.5, floorSeconds: 20, startAt, canCommit: () => done });
  set();
  run(5, true);
  assert.ok(d.door.open && Math.abs(d.door.heldSeconds - 4.95) < 0.1);
  run(1, false);
  assert.ok(d.door.slipping);
  run(0.5, true);
  run(2, false);
  assert.deepEqual(log, ['doorOpen', 'doorSlip', 'doorRestore', 'doorSlip', 'doorClosed']);
  set(230);
  run(40, true);
  assert.equal(d.door.left, 20, 'it does not run out on him');
  done = true;
  run(21, true);
  assert.equal(log.at(-1), 'doorEmpty');
  set(100);
  run(1, true);
  run(0.1, false);
  assert.equal(log.at(-1), 'doorRelease');
  run(0.1, true);
  assert.equal(log.at(-1), 'deadClick');
});

test('soldiers are what the enemy pool can build: a body it has, and a place for each era they can cross to', () => {
  const bodies = ['asf', 'voss', 'watch', 'salvage', 'holt']; // SOLDIER_VARIANTS; the Colonel's looks come with his role
  for (const s of Object.values(ENEMY_SPECS).flat()) {
    assert.ok(bodies.includes(s.variant), `${s.id}: ${s.variant}`);
    if (s.crossBounds) assert.ok([0, 1].every((era) => Number.isFinite(s.crossBounds[era].minX)), s.id);
  }
});
