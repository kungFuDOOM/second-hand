import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecoveryWorlds } from '../../combat/testHarness.js';
import { STEP_START } from '../../mission/recovery.js';
import { ALL_GROUPS, ENEMY_SPECS } from './encounters.js';
import {
  ARMOR, BLOCKS, CACHES, CONSOLE, COVER, COVER_POINTS, CURTAIN, DOORS, FALL_LIMIT, FLOORS, FOG_VOLUMES, GALLERY_Y, INTERLOCK, LIFT, ORIGIN_X, RACK, RECOVERY_ZONES,
  SPAWNS, STAIRS, TRENCH, TRENCH_Y, TRIGGERS, VALVE, VESSEL, isRecoveryX, recoveryZoneFor, sectionFor, stairSteps,
} from './layout.js';
import { isOldHarbourX } from '../harbour/layout.js';

const RADIUS = 0.38;
const HEIGHT = 1.8;
const STEP_UP = 0.35;
const [THEN, NOW] = [0, 1];
const X = (x) => ORIGIN_X + x;

// The colliders the level is played with: walls, props and doors, not only what layout.js says.
const level = await buildRecoveryWorlds();
const worlds = [level.collision.then, level.collision.now];
const doors = (...open) => { for (const id of Object.keys(DOORS)) level.setDoorOpen(id, open.includes(id), { immediate: true }); };
const curtain = (on) => level.setCurtain(on, { immediate: true });

const floorUnder = (t, x, y, z) => worlds[t].floorAt(x, z, y + 0.3, 0.05, 100);
const isClear = (t, x, y, z) => Math.abs(floorUnder(t, x, y, z) - y) < 0.02 && worlds[t].testOverlap(x, y + 0.02, z, RADIUS, HEIGHT) === null;
const onFloor = (t, x, y, z, label) => {
  assert.ok(Math.abs(floorUnder(t, x, y, z) - y) < 0.02, `${label}: no floor at ${y} in era ${t}`);
  assert.equal(worlds[t].testOverlap(x, y + 0.02, z, RADIUS, HEIGHT)?.id, undefined, `${label}: stands inside something`);
};

/** Everywhere on the ground floor a man can walk to from (x, z), without a jump or a shift. x is local. */
function walk(t, x, z) {
  const G = 0.25;
  const key = (i, j) => i * 1000 + j + 500;
  const start = [Math.round(x / G), Math.round(z / G)];
  const seen = new Set([key(...start)]);
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const [i, j] = queue[q];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [a, b] = [i + di, j + dj];
      if (seen.has(key(a, b)) || !isClear(t, X(a * G), 0, b * G)) continue;
      seen.add(key(a, b));
      queue.push([a, b]);
    }
  }
  const cells = queue.map(([i, j]) => [i * G, j * G]);
  return {
    east: Math.max(...cells.map((c) => c[0])),
    west: Math.min(...cells.map((c) => c[0])),
    to: (px, pz, r = 0.5) => cells.some(([a, b]) => Math.hypot(a - px, b - pz) <= r),
    /** Within reach of a thing with a USE prompt. */
    use: (o) => cells.some(([a, b]) => Math.hypot(X(a) - o.x, b - o.z) <= o.reach),
  };
}

test('every step starts on clear floor in its own era', () => {
  doors();
  for (const [id, [s, t]] of Object.entries(STEP_START)) onFloor(t, s.x, s.y, s.z, id);
  for (const [id, s] of Object.entries(SPAWNS)) onFloor(NOW, s.x, s.y, s.z, id);
});

test('each change of era on the way through has room in both eras', () => {
  doors();
  curtain(false);
  // Round the bulkhead, back before the shutter, the two sides of the barricade, into the vault's far side, the
  // valve and back, and out over the trench in the hall.
  const both = [[10.4, 0], [15, 0], [19.4, 1.4], [24, 3.2], [37.2, 2.4], [53.6, 0], [58, 0], [72, 0], [76.2, 0], [78.4, -5.2], [85.2, -5.2], [86.9, 7.2], [102.2, 0], [107, -3], [114.4, 2.2], [115.2, 0], [131, 7.6]];
  for (const [x, z] of both) for (const t of [THEN, NOW]) {
    const r = worlds[t].findClearance(X(x), 0.02, z, RADIUS, HEIGHT, 0.6); // the nudge a shift gives him
    assert.ok(r.ok && isClear(t, r.x, 0, r.z), `handover ${x}, ${z} in era ${t}: ${r.blockingBox?.id}`);
  }
});

test('intake: the bulkhead shuts 2650, the shutter shuts 2411', () => {
  doors('airlock', 'arms', 'cells');
  const now = walk(NOW, 10.4, 0);
  const then = walk(THEN, 10.4, 0);
  assert.ok(now.east < 17, `2650 gets to ${now.east}`);
  assert.ok(then.to(19.4, 1.4) && then.east < 26.4, `2411 gets to ${then.east}`);
  const back = walk(NOW, 19.4, 1.4);
  assert.ok(back.west > 18 && back.to(32.6, 0) && back.use(RACK));
  doors('airlock', 'cells');
  assert.ok(walk(NOW, 19.4, 1.4).east < DOORS.arms.x - ORIGIN_X, 'the arms cage holds until it is opened');
});

test('cells: both eras can be walked end to end, by different ways', () => {
  doors('cells', 'decon');
  for (const t of [THEN, NOW]) assert.ok(walk(t, 37.2, 2.4).to(72.6, 0), `era ${t}`);
  assert.ok(!isClear(THEN, X(55.8), 0, 0) && isClear(NOW, X(55.8), 0, 0), 'the middle');
  assert.ok(isClear(THEN, X(55.8), 0, 7) && !isClear(NOW, X(55.8), 0, 7), 'the sides');
});

test('decon: the valve can only be reached by shifting past the bulkhead, and the interlock only once the steam is off', () => {
  doors('decon');
  curtain(true);
  const now = walk(NOW, 76.2, 0);
  assert.ok(now.to(86.9, 7.2) && !now.use(INTERLOCK), 'the south lane ends at the steam');
  assert.ok(now.east < CURTAIN.x - ORIGIN_X, `2650 gets to ${now.east}`);
  const then = walk(THEN, 76.2, 0);
  assert.ok(!then.use(VALVE), 'the south lane of 2411 is full of crates');
  assert.ok(then.east < 94, `2411 gets to ${then.east}`);
  const valve = walk(THEN, 86.9, 7.2);
  assert.ok(valve.use(VALVE), 'from past the crates');
  curtain(false);
  const open = walk(NOW, 76.2, 0);
  assert.ok(open.use(INTERLOCK) && open.to(93.4, -3.4), 'round the end of the wall');
  assert.ok(open.east < DOORS.lock.x - ORIGIN_X, 'and no further than the lock');
  doors('decon', 'lock');
  assert.ok(walk(NOW, 76.2, 0).to(102.2, 0));
});

test('core: the console, both sides and the lift are on foot, and the trench is there in 2650 only', () => {
  doors('core', 'lift', 'serviceN', 'serviceS');
  const now = walk(NOW, 107, -3);
  assert.ok(now.use(CONSOLE) && now.to(131, 7.6) && now.to(144, 0) && now.to(132, -18) && now.to(132, 18));
  assert.ok(walk(THEN, 107, -3).to(131, 7.6));
  const [cx, z] = [(TRENCH.minX + TRENCH.maxX) / 2, 4.4];
  assert.ok(floorUnder(NOW, cx, 0, z) < -3, 'open in 2650');
  onFloor(THEN, cx, 0, z, 'solid in 2411');
  assert.ok(TRENCH_Y < FALL_LIMIT && FLOORS.every((f) => f.y > FALL_LIMIT + 1));
  assert.ok(VESSEL.x - VESSEL.half > TRENCH.minX && VESSEL.x + VESSEL.half < TRENCH.maxX);
  const shift = worlds[NOW].findClearance(cx, 0.02, z, RADIUS, HEIGHT, 0.6);
  assert.ok(!shift.ok || floorUnder(NOW, shift.x, 0, shift.z) < -3, 'no ledge to land on over the trench');
});

test('what stands in one era is out of the way in the other', () => {
  doors('arms');
  curtain(false);
  for (const id of ['intake-bulkhead', 'intake-shutter', 'decon-bulkhead', 'decon-crates', 'decon-vault']) {
    const b = BLOCKS.find((o) => o.id === id);
    const x = (b.minX + b.maxX) / 2;
    let free = 0;
    for (let z = b.minZ + 0.5; z <= b.maxZ - 0.5; z += 0.25) {
      assert.ok(!isClear(b.timeline, x, 0, z), `${id}: a hole at ${z}`);
      if (isClear(1 - b.timeline, x, 0, z)) free += 0.25;
    }
    assert.ok(free > 1.5, `${id}: ${free} m of way through in the other era`);
  }
});

test('stairs rise in walkable steps from floor to gallery', () => {
  for (const s of STAIRS) {
    assert.ok((s.y1 - s.y0) / s.steps <= STEP_UP, s.id);
    const mid = (s.lo + s.hi) / 2;
    assert.equal(stairSteps(s).at(-1).y, s.y1, s.id);
    onFloor(s.timeline, s.from - 0.5, s.y0, mid, `${s.id}: foot`);
    onFloor(s.timeline, s.to + 0.5, s.y1, mid, `${s.id}: head`);
    for (const z of [s.lo + 0.45, mid, s.hi - 0.45]) {
      const pos = { x: s.from - 0.5, y: s.y0, z };
      for (let i = 0; i < 240 && pos.x < s.to + 0.5; i++) worlds[s.timeline].moveCapsule(pos, { x: 4.5, y: -1, z: 0 }, 1 / 60, { wasGrounded: true });
      assert.ok(pos.x >= s.to + 0.5 && Math.abs(pos.y - s.y1) < 0.05, `${s.id}: he sticks at ${(pos.x - ORIGIN_X).toFixed(1)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}`);
    }
  }
});

test('supplies and things to use stand on floor where Holt can get at them', () => {
  doors('airlock', 'arms', 'cells', 'decon', 'lock', 'core');
  curtain(false);
  for (const o of [...CACHES, ...ARMOR, RACK, INTERLOCK, VALVE, CONSOLE]) {
    assert.ok(Math.abs(floorUnder(o.timeline, o.x, o.y, o.z) - o.y) < 1.3, `${o.id}: no floor`); // it may stand on its own box
    let near = false;
    for (let a = 0; a < 16 && !near; a++) near = [0.7, 1.1, 1.5].some((r) => isClear(o.timeline, o.x + Math.cos(a * 0.3927) * r, o.y, o.z + Math.sin(a * 0.3927) * r));
    assert.ok(near, `${o.id}: nowhere to stand by it`);
  }
  assert.ok(ARMOR.filter((a) => a.y === GALLERY_Y).length >= 2, 'something to climb for');
});

test('cover stands inside the rooms, apart, and has a place to crouch behind it', () => {
  doors();
  curtain(false);
  const rooms = [[0, 34, 8], [34.6, 74, 15], [74.6, 104, 10], [104.6, 140, 16]];
  for (const c of COVER) {
    const r = rooms[sectionFor(c.minX)];
    assert.ok(c.minX > X(r[0]) && c.maxX < X(r[1]) && c.minZ > -r[2] && c.maxZ < r[2], `${c.id} is in a wall`);
    for (const o of COVER) if (o !== c && o.timeline === c.timeline) assert.ok(o.minX >= c.maxX || o.maxX <= c.minX || o.minZ >= c.maxZ || o.maxZ <= c.minZ, `${c.id} on ${o.id}`);
  }
  for (const p of COVER_POINTS) onFloor(p.timeline, p.x, p.y, p.z, p.id);
  assert.equal(new Set(COVER_POINTS.map((p) => p.id)).size, COVER_POINTS.length);
});

test('soldiers start on clear floor and nothing they are free to walk to has a hole in it', () => {
  doors('airlock', 'arms', 'cells', 'decon', 'lock', 'core', 'serviceN', 'serviceS');
  curtain(false);
  const boxes = [];
  for (const e of ALL_GROUPS.flatMap((id) => ENEMY_SPECS[id])) {
    onFloor(e.timeline, e.x, e.y, e.z, e.id);
    boxes.push([e.id, e.timeline, e.y, e.bounds]);
    for (const [t, b] of Object.entries(e.crossBounds ?? {})) boxes.push([`${e.id} across`, Number(t), 0, b]);
    for (const p of [...(e.route ?? []), ...(e.patrol ?? [])]) onFloor(e.timeline, p.x, e.y, p.z, `${e.id}: route`);
  }
  for (const [id, t, y, b] of boxes) {
    for (let x = b.minX; x <= b.maxX; x += 0.4) {
      for (let z = b.minZ; z <= b.maxZ; z += 0.4) {
        // Behind the service doors there are only the two locks, with walls either side.
        if (Math.abs(z) > 16 && Math.abs(x - DOORS.serviceN.x) > 2.2) continue;
        // The strip beside the trench is railed off, so a box may lap over it.
        if (floorUnder(t, x, y, z) < y - 0.02) assert.ok(t === NOW && y === 0 && x > TRENCH.minX && x < TRENCH.maxX && Math.abs(z) < TRENCH.halfZ, `${id}: hole at ${(x - ORIGIN_X).toFixed(1)}, ${z.toFixed(1)}`);
      }
    }
  }
});

test('triggers lie past what they wait for', () => {
  const x = (t) => t.minX - ORIGIN_X;
  assert.ok(x(TRIGGERS.bypass) > 18 && x(TRIGGERS.bypass) < 19.4 + RADIUS, 'past the bulkhead');
  assert.ok(TRIGGERS.cells.minX > DOORS.cells.x + 1 && TRIGGERS.cells.minX < SPAWNS.cells.x);
  assert.ok(TRIGGERS.core.minX > DOORS.core.x + 1 && TRIGGERS.core.minX < SPAWNS.core.x);
  assert.ok(TRIGGERS.lift.minX > LIFT.minX + 1 && TRIGGERS.lift.minX < LIFT.maxX - 1);
  assert.ok(isClear(NOW, TRIGGERS.lift.minX + 0.6, 0, 0));
});

test('zones, sections and level bounds agree', () => {
  const at = [10, 50, 90, 120, 143];
  assert.deepEqual(at.map((x) => sectionFor(X(x))), [0, 1, 2, 3, 3]);
  assert.deepEqual(at.map((x) => recoveryZoneFor(X(x))), [...RECOVERY_ZONES, 'l5-core']);
  assert.ok(isRecoveryX(X(0)) && !isRecoveryX(1210) && !isOldHarbourX(X(10)));
  assert.ok(FOG_VOLUMES.length <= 8);
});

test('what the mission drives the level with is there and takes any value', () => {
  assert.deepEqual([level.consolePos.x, level.consolePos.y, level.consolePos.z], [CONSOLE.x + 0.3, 1.4, 0]);
  for (const k of [0, 0.8, 1, 5, -1, NaN]) level.setBlackout(k, { immediate: true });
  assert.equal(level.blackout, 0);
  level.setBlackout(0.8, { immediate: true });
  assert.equal(level.blackout, 0.8);
  for (const k of [0, 0.5, 1, 7, NaN, 0]) level.setCopyProgress(k);
  level.setBlackout(0, { immediate: true });
});
