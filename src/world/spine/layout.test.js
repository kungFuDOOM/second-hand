import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from '../collision.js';
import {
  ALL_GROUPS, ARMOR, BASIN, CACHES, COVER, DOORS, ENEMY_SPECS, FLOORS, FOG_VOLUMES, MANIFOLD, ORIGIN_X, OVERRIDE, SPAWNS, STAIRS, WEAPON_PICKUP,
  fallLimitFor, isSpineX, mistFloorFor, sectionFor, spineZoneFor, stairSteps,
} from './layout.js';
import { isScrubberX } from '../scrubber/layout.js';
import { STEP_START } from '../../mission/spine.js';

const RADIUS = 0.38;
const HEIGHT = 1.8;
const STEP_UP = 0.35;

/** The two eras as the level builds them: slabs, treads and cover. */
const worlds = [0, 1].map((timeline) => {
  const world = new CollisionWorld(`spine-${timeline}`);
  for (const f of FLOORS) if (f.timeline === timeline) world.addBox(f.minX, f.y - 0.3, f.minZ, f.maxX, f.y, f.maxZ);
  for (const s of STAIRS) if (s.timeline === timeline) for (const b of stairSteps(s)) world.addBox(b.minX, b.y - 0.14, b.minZ, b.maxX, b.y, b.maxZ);
  for (const c of COVER) if (c.timeline === timeline) world.addBox(c.minX, c.y, c.minZ, c.maxX, c.y + c.h, c.maxZ);
  return world;
});
const X = (x) => ORIGIN_X + x;
const floorUnder = (t, x, y, z) => worlds[t].floorAt(x, z, y + 0.3, 0.05, 100);
const onFloor = (t, x, y, z, label) => {
  assert.ok(Math.abs(floorUnder(t, x, y, z) - y) < 0.01, `${label}: no floor at ${y} in era ${t}`);
  assert.equal(worlds[t].testOverlap(x, y + 0.02, z, RADIUS, HEIGHT), null, `${label}: stands inside something`);
};

test('every step starts on clear floor in its own era', () => {
  for (const [id, [s, t]] of Object.entries(STEP_START)) onFloor(t, s.x, s.y, s.z, id);
  assert.equal(new Set(Object.values(STEP_START).map(([s]) => s)).size, Object.keys(SPAWNS).length);
});

test('soldiers, supplies and consoles stand on floor, and bounds and routes stay on it', () => {
  for (const id of ALL_GROUPS) {
    for (const e of ENEMY_SPECS[id]) {
      onFloor(e.timeline, e.x, e.y, e.z, e.id);
      for (const p of [...(e.route ?? []), ...(e.patrol ?? [])]) {
        assert.ok(Math.abs(floorUnder(e.timeline, p.x, e.y, p.z) - e.y) < 0.01, `${e.id}: route leaves the floor`);
        const b = e.bounds;
        assert.ok(p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ, `${e.id}: route leaves its bounds`);
      }
    }
  }
  for (const c of [...CACHES, ...ARMOR, WEAPON_PICKUP]) assert.ok(Math.abs(floorUnder(c.timeline, c.x, c.y, c.z) - c.y) < 0.01, c.id);
  for (const u of [OVERRIDE, MANIFOLD]) assert.ok(Math.abs(floorUnder(u.timeline, u.x, u.y, u.z) - u.y) < 0.01, u.id);
});

test('nobody can be walked off a ledge by their bounds', () => {
  for (const id of ALL_GROUPS) {
    for (const e of ENEMY_SPECS[id]) {
      const b = e.bounds;
      for (let x = b.minX; x <= b.maxX; x += 0.4) {
        for (let z = b.minZ; z <= b.maxZ; z += 0.4) {
          if (id === 'l3-breach' && Math.abs(z) > 13) continue; // the service locks: walls either side
          assert.ok(floorUnder(e.timeline, x, e.y, z) >= e.y - 0.01, `${e.id}: hole at ${(x - ORIGIN_X).toFixed(1)}, ${z.toFixed(1)}`);
        }
      }
    }
  }
});

test('stairs rise in walkable steps from floor to floor', () => {
  for (const s of STAIRS) {
    assert.ok((s.y1 - s.y0) / s.steps <= STEP_UP, s.id);
    const mid = (s.lo + s.hi) / 2;
    const dir = Math.sign(s.to - s.from);
    const at = (d, y) => (s.axis === 'x' ? floorUnder(s.timeline, d, y, mid) : floorUnder(s.timeline, mid, y, d));
    assert.ok(Math.abs(at(s.from - dir * 0.3, s.y0) - s.y0) < 0.01, `${s.id}: foot`);
    assert.ok(Math.abs(at(s.to + dir * 0.3, s.y1) - s.y1) < 0.01, `${s.id}: head`);
  }
});

test('each change of era on the way up has floor in both eras', () => {
  const both = [[8, 0, 0], [15.4, 0, 0], [24.3, 0, 0], [49, 3, 7.3], [52.1, 6, -7.3], [37, 9, 7.3], [57, 12, 7.2], [96, 15.4, 14], [116.4, 18.4, 0]];
  for (const [x, y, z] of both) for (const t of [0, 1]) onFloor(t, X(x), y, z, `handover ${x}`);
});

test('neither era has the whole climb', () => {
  // 2650 has no way up to the first gantry, 2411 none from the first scaffold on.
  assert.equal(floorUnder(1, X(42), 1.5, 7.3), 0);
  assert.equal(floorUnder(0, X(52), 4.5, -1), 0);
  assert.equal(floorUnder(0, X(36.5), 7.5, -1), 0);
  assert.equal(floorUnder(1, X(44), 10.5, 7.3), 0);
});

test('the boards to gantry gap is a jump, not a step', () => {
  const planks = FLOORS.find((f) => f.id === 'shaft-t6');
  const gantry = FLOORS.find((f) => f.id === 'shaft-n6-nw');
  const gap = planks.minX - gantry.maxX;
  assert.ok(gap > 2 * RADIUS + 1 && gap <= 3.2, `gap ${gap}`); // a walking jump carries about 4 m
});

test('a shift is refused over open water and allowed in the shaft', () => {
  const shift = (t, x, y, z) => worlds[t].findClearance(X(x), y, z, RADIUS, HEIGHT, 0.6);
  const denied = (r) => !r || r.ok === false;
  assert.ok(denied(shift(1, 11.6, 0.02, 0)), 'sump');
  assert.ok(denied(shift(0, 20, 0.02, 0)), 'footing');
  assert.ok(denied(shift(1, 83, 12.02, 5)), 'basin');
  assert.ok(!denied(shift(1, 43, 6.8, -7.3)), 'mid air in the shaft');
});

test('the water is below every floor of its section', () => {
  for (const f of FLOORS) assert.ok(f.y > fallLimitFor((f.minX + f.maxX) / 2) + 2, f.id);
  for (const s of [BASIN.minX, X(12)]) assert.ok(Number.isFinite(fallLimitFor(s)));
});

test('zones, sections and level bounds agree', () => {
  assert.deepEqual([10, 50, 90, 120].map((x) => sectionFor(X(x))), [0, 1, 2, 3]);
  assert.deepEqual([10, 50, 90, 120].map((x) => spineZoneFor(X(x))), ['spine-atrium', 'spine-shaft', 'spine-spillway', 'spine-crown']);
  assert.deepEqual([10, 60, 120].map((x) => mistFloorFor(X(x))), [0, 12, 18.4]);
  assert.ok(isSpineX(X(10)) && !isSpineX(410) && isScrubberX(410) && !isScrubberX(X(10)));
  assert.ok(FOG_VOLUMES.length <= 8);
  assert.equal(Object.keys(DOORS).length, 5);
});
