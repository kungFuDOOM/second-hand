import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from '../collision.js';
import {
  CAMP, FLOORS, INES_PATH, OFFICE, OFFICE_DOOR, OFFICE_EXIT, OFFICE_WINDOW, PEOPLE, RAIL_PATH, SATO_DESK, SPAWNS, THREEDAYS_ZONES, TOWNSFOLK, TRAM, TRAM_BOARD, TRAM_PATH, TRIGGERS, WALKS, WALLS, X,
  blockedAt, inBounds, safeSpot, threedaysZoneFor,
} from './layout.js';

const segments = (path) => path.slice(1).map((b, i) => [path[i], b]);
function walkable(path, pad) {
  for (const [a, b] of segments(path)) {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
    for (let i = 0; i <= n; i++) {
      const [x, z] = [a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n];
      assert.ok(!blockedAt(x, z, pad), `blocked at ${(x - X(0)).toFixed(1)}, ${z.toFixed(1)}`);
      assert.ok(inBounds(x, z), `off the map at ${(x - X(0)).toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
}

test('the whole way is open from the grass to the rail, in and out of the office', () => {
  walkable([SPAWNS.park, ...INES_PATH], 0.45);
  walkable([INES_PATH.at(-1), ...OFFICE_EXIT, ...RAIL_PATH], 0.45);
  walkable([INES_PATH.at(-2), SATO_DESK], 0.3);
});

test('every spawn and person stands on free ground', () => {
  for (const [id, s] of Object.entries({ ...SPAWNS, ...PEOPLE })) {
    assert.ok(inBounds(s.x, s.z), id);
    assert.ok(!blockedAt(s.x, s.z, 0.3), id);
  }
  for (const p of [...CAMP, ...TOWNSFOLK]) assert.ok(inBounds(p.x, p.z) && !blockedAt(p.x, p.z, 0.2), JSON.stringify(p));
  assert.ok(CAMP.length >= 90);
  assert.ok(CAMP.every((p) => Math.abs(p.z) > 2.5), 'nobody sits on the path');
});

test('no gap in the edge: from any spot at a rail he cannot step off the map', () => {
  const world = new CollisionWorld('test');
  for (const w of WALLS) world.addBox(w.minX, w.y0, w.minZ, w.maxX, w.y0 + w.h, w.maxZ);
  const solid = (x, z) => WALLS.some((w) => x > w.minX - 0.38 && x < w.maxX + 0.38 && z > w.minZ - 0.38 && z < w.maxZ + 0.38);
  // Flood the floor in steps smaller than any wall is thick with his radius.
  const seen = new Set();
  const queue = [[SPAWNS.park.x, SPAWNS.park.z]];
  while (queue.length) {
    const [x, z] = queue.pop();
    const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
    if (seen.has(key) || solid(x, z)) continue;
    seen.add(key);
    assert.ok(inBounds(x, z), `he can leave at ${x - X(0)}, ${z}`);
    for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) queue.push([x + dx, z + dz]);
  }
  assert.ok(seen.has(`${Math.round(SPAWNS.ending.x * 2)},${SPAWNS.ending.z * 2}`));
  for (const s of Object.values(SPAWNS)) assert.ok(FLOORS.some((f) => s.x > f.minX && s.x < f.maxX && s.z > f.minZ && s.z < f.maxZ));
});

test('the board can be read through the office window and not from the way in', () => {
  const board = TRAM_BOARD;
  assert.ok(board.x < OFFICE.minX && board.z > OFFICE_WINDOW.minZ && board.z < OFFICE_WINDOW.maxZ);
  for (const [x, z] of [[372, -5], [369, -3], [375.6, -3.5]]) { // the line of sight crosses the glass
    const k = (OFFICE_WINDOW.x - X(x)) / (board.x - X(x));
    const [zw, yw] = [z + (board.z - z) * k, 1.62 + (board.y - 1.62) * k];
    assert.ok(zw > OFFICE_WINDOW.minZ && zw < OFFICE_WINDOW.maxZ && yw > OFFICE_WINDOW.y0 && yw < OFFICE_WINDOW.y1, `${x} ${z}: ${zw} ${yw}`);
  }
  assert.ok(OFFICE_DOOR.maxX - OFFICE_DOOR.minX >= 1.6);
});

test('steps come in order along the way, zones cover it, and a fall goes back and never forward', () => {
  const t = TRIGGERS;
  const xs = [t.argue, t.meet, t.street, t.bridge, t.scene, t.office, t.barrier, t.ending];
  assert.deepEqual([...xs].sort((a, b) => a - b), xs);
  const met = new Set();
  for (let x = 1; x < 480; x++) for (const z of [0, -5]) met.add(threedaysZoneFor(X(x), z));
  assert.deepEqual([...met].sort(), [...THREEDAYS_ZONES].sort());
  for (const x of [0, 50, 200, 300, 470]) assert.ok(safeSpot(X(x)).x <= Math.max(X(x) + 1, SPAWNS.park.x));
});

test('trams keep off the walks and the quay', () => {
  for (const w of WALKS) for (const [, , z] of w.path) for (const p of TRAM_PATH) if (Math.sign(p.z) === Math.sign(z)) assert.ok(Math.abs(z) - w.width / 2 > p.z + TRAM.half || w.path[0][0] >= X(232), `${z}`);
});
