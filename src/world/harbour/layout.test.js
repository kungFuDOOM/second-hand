import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from '../collision.js';
import {
  ALL_GROUPS, ARMOR, CACHES, COVER, DOCK_EMPTY_Y, DOCK_FULL_Y, DOCK_Y, DOORS, ENEMY_SPECS, FLOORS, FOG_VOLUMES, GALLERY_Y, HARBOUR_ZONES, LOCK_CONTROL,
  ORIGIN_X, RAIL_CRATE, SEA_Y, SLUICE_WHEEL, SPAWNS, STAIRS, TRIGGERS, WALK_Y,
  fallLimitFor, isOldHarbourX, oldHarbourZoneFor, sectionFor, stairSteps,
} from './layout.js';
import { isScrubberX } from '../scrubber/layout.js';
import { isSpineX } from '../spine/layout.js';
import { STEP_START } from '../../mission/harbour.js';

const RADIUS = 0.38;
const HEIGHT = 1.8;
const STEP_UP = 0.35;

/** One era as the level builds it: slabs, treads and cover, with or without what lies under the dock water. */
function build(timeline, drained) {
  const world = new CollisionWorld(`harbour-${timeline}`);
  const wet = (o) => o.drained && !drained;
  for (const f of FLOORS) if (f.timeline === timeline && !wet(f)) world.addBox(f.minX, f.y - 0.3, f.minZ, f.maxX, f.y, f.maxZ);
  for (const s of STAIRS) if (s.timeline === timeline && !wet(s)) for (const b of stairSteps(s)) world.addBox(b.minX, b.y - 0.14, b.minZ, b.maxX, b.y, b.maxZ);
  for (const c of COVER) if (c.timeline === timeline && !(timeline === 1 && c.y < -1 && !drained)) world.addBox(c.minX, c.y, c.minZ, c.maxX, c.y + c.h, c.maxZ);
  return world;
}
const worlds = [build(0, true), build(1, true)];
const flooded = build(1, false);
const X = (x) => ORIGIN_X + x;
const floorUnder = (t, x, y, z) => worlds[t].floorAt(x, z, y + 0.3, 0.05, 100);
const onFloor = (t, x, y, z, label) => {
  assert.ok(Math.abs(floorUnder(t, x, y, z) - y) < 0.01, `${label}: no floor at ${y} in era ${t}`);
  assert.equal(worlds[t].testOverlap(x, y + 0.02, z, RADIUS, HEIGHT), null, `${label}: stands inside something`);
};
const everyone = ALL_GROUPS.flatMap((id) => ENEMY_SPECS[id]);

test('every step starts on clear floor in its own era', () => {
  for (const [id, [s, t]] of Object.entries(STEP_START)) onFloor(t, s.x, s.y, s.z, id);
  assert.equal(new Set(Object.values(STEP_START).map(([s]) => s)).size, Object.keys(SPAWNS).length);
});

test('soldiers, supplies and things to use stand on floor, and routes stay on it and in bounds', () => {
  for (const e of everyone) {
    onFloor(e.timeline, e.x, e.y, e.z, e.id);
    for (const p of [...(e.route ?? []), ...(e.patrol ?? [])]) {
      assert.ok(Math.abs(floorUnder(e.timeline, p.x, e.y, p.z) - e.y) < 0.01, `${e.id}: route leaves the floor`);
      const b = e.bounds;
      assert.ok(p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ, `${e.id}: route leaves its bounds`);
    }
  }
  for (const o of [...CACHES, ...ARMOR, RAIL_CRATE, LOCK_CONTROL, SLUICE_WHEEL]) assert.ok(Math.abs(floorUnder(o.timeline, o.x, o.y, o.z) - o.y) < 0.01, o.id);
});

test('nobody can be walked off a quay by their bounds', () => {
  for (const e of everyone) {
    const b = e.bounds;
    for (let x = b.minX; x <= b.maxX; x += 0.4) {
      for (let z = b.minZ; z <= b.maxZ; z += 0.4) {
        if (z < -14 && Math.abs(x - DOORS.pump.x) > 2.2) continue; // the pump house: walls either side
        assert.ok(floorUnder(e.timeline, x, e.y, z) >= e.y - 0.01, `${e.id}: hole at ${(x - ORIGIN_X).toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
  }
});

test('stairs rise in walkable steps from floor to floor', () => {
  for (const s of STAIRS) {
    assert.ok(Math.abs(s.y1 - s.y0) / s.steps <= STEP_UP, s.id);
    const mid = (s.lo + s.hi) / 2;
    const dir = Math.sign(s.to - s.from);
    const at = (d, y) => (s.axis === 'x' ? floorUnder(s.timeline, d, y, mid) : floorUnder(s.timeline, mid, y, d));
    assert.ok(Math.abs(at(s.from - dir * 0.3, s.y0) - s.y0) < 0.01, `${s.id}: foot`);
    assert.ok(Math.abs(at(s.to + dir * 0.3, s.y1) - s.y1) < 0.01, `${s.id}: head`);
  }
});

test('each change of era on the way through has floor in both eras', () => {
  const both = [[12, 0, 0], [21, 0, -3], [40, 0, 0], [52.4, WALK_Y, 9.3], [60, 0, -2], [70, 0, 0], [96, 0, 3], [103, 0, 0], [115.5, 0, 2.6]];
  for (const [x, y, z] of both) for (const t of [0, 1]) onFloor(t, X(x), y, z, `handover ${x}`);
});

test('neither era has the whole crossing', () => {
  const open = (t, x, y, z, label) => assert.ok(floorUnder(t, X(x), y, z) < y - 1, label);
  open(1, 16.5, 0, 0, '2650 is breached');
  open(0, 26.5, 0, 0, '2411 has the ferry slip');
  open(1, 48, WALK_Y, 9.3, 'no gantry at the stair head');
  open(0, 56, WALK_Y, 9.3, 'the crane walkway stops half way');
  open(1, 63.6, 0, -2, 'no jetty in 2650');
});

test('the gap in the gantry is a jump, not a step', () => {
  const [a, b] = ['walk-n1', 'walk-n2'].map((id) => FLOORS.find((f) => f.id === id));
  const gap = b.minX - a.maxX;
  assert.ok(gap > 2 * RADIUS + 1 && gap <= 3.2, `gap ${gap}`); // a walking jump carries about 4 m
});

test('a shift is refused over open water, and over the dry dock until it drains', () => {
  const shift = (world, x, y, z) => world.findClearance(X(x), y, z, RADIUS, HEIGHT, 0.6);
  const denied = (r) => !r || r.ok === false;
  assert.ok(denied(shift(worlds[1], 16.5, 0.02, 0)), 'breach');
  assert.ok(denied(shift(worlds[0], 26.5, 0.02, 0)), 'slip');
  assert.ok(denied(shift(flooded, 110, DOCK_Y + 0.02, 0)), 'flooded dock');
  assert.ok(!denied(shift(worlds[1], 110, DOCK_Y + 0.02, 0)), 'drained dock');
  assert.ok(!denied(shift(flooded, 115.5, 0.02, 2.6)), 'catwalk');
});

test('the water kills only where there is water', () => {
  for (const f of FLOORS) {
    const [x, z] = [(f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2];
    assert.ok(f.y > fallLimitFor(x, z, f.timeline, true) + 1, f.id);
  }
  assert.ok(DOCK_Y < fallLimitFor(X(110), 0, 1, false), 'flooded');
  assert.ok(DOCK_Y > fallLimitFor(X(110), 0, 0, false), 'dry in 2411');
  assert.ok(DOCK_FULL_Y < 0 && DOCK_EMPTY_Y < DOCK_Y && SEA_Y > DOCK_Y);
});

test('the extraction trigger is on the tunnel floor behind the bulkhead', () => {
  const t = TRIGGERS.bulkhead;
  assert.ok(t.minX > DOORS.bulkhead.x + 2 && Math.abs(floorUnder(1, t.minX + 0.5, DOCK_Y, 0) - DOCK_Y) < 0.01);
  assert.ok(t.maxY < -1, 'not from the quay above');
  assert.ok(LOCK_CONTROL.y === GALLERY_Y);
});

test('zones, sections and level bounds agree', () => {
  assert.deepEqual([10, 50, 90, 120].map((x) => sectionFor(X(x))), [0, 1, 2, 3]);
  assert.deepEqual([10, 50, 90, 120].map((x) => oldHarbourZoneFor(X(x))), HARBOUR_ZONES);
  assert.ok(isOldHarbourX(X(10)) && !isOldHarbourX(930) && isSpineX(930) && !isSpineX(X(10)) && !isScrubberX(X(10)));
  assert.ok(FOG_VOLUMES.length <= 8);
  assert.equal(Object.keys(DOORS).length, 5);
});
