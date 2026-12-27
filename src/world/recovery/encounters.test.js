import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecoveryWorlds } from '../../combat/testHarness.js';
import { ARC_TUNING } from '../../combat/weapon.js';
import { chooseArrival, standingY } from '../../combat/tether.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS } from './encounters.js';
import { CACHES, FLOORS, ORIGIN_X, SPAWNS, TRENCH } from './layout.js';

const level = await buildRecoveryWorlds();
for (const id of ['cells', 'decon', 'lock', 'core', 'serviceN', 'serviceS', 'arms']) level.setDoorOpen(id, true, { immediate: true });
level.setCurtain?.(false, { immediate: true });
const world = (era) => (era === 1 ? level.collision.now : level.collision.then);
const all = ALL_GROUPS.flatMap((g) => ENEMY_SPECS[g]);
const tethered = all.filter((s) => s.tether);
const RADIUS = 0.38;
const HEIGHT = 1.8;
const inside = (p, b) => p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ;
const spread = (b, n = 24) => Array.from({ length: n * n }, (_, i) => ({ x: b.minX + ((b.maxX - b.minX) * (i % n)) / (n - 1), z: b.minZ + ((b.maxZ - b.minZ) * Math.floor(i / n)) / (n - 1) }));

test('every group is there, with ids of its own and the size it is balanced for', () => {
  assert.equal(new Set(all.map((s) => s.id)).size, all.length);
  assert.ok(all.every((s) => s.id.startsWith('l5-')));
  const table = Object.fromEntries(Object.entries(GROUPS).map(([k, g]) => [k, [ENEMY_SPECS[g].length, ENEMY_SPECS[g].filter((s) => s.tether).length, ENEMY_SPECS[g].filter((s) => s.armored).length]]));
  assert.deepEqual(table, {
    guards: [3, 0, 0], cellsA: [5, 2, 0], cellsB: [5, 3, 1], ambush: [5, 3, 1],
    coreA: [6, 3, 0], coreB: [7, 4, 3], coreC: [5, 3, 1], escape: [4, 2, 0],
  });
  assert.deepEqual([GROUPS.coreC, GROUPS.escape], ['l5-core-c', 'l5-escape']);
});

test('everyone starts on his feet, inside his bounds, clear of walls, cover and each other', () => {
  for (const s of all) {
    assert.ok(inside(s, s.bounds), `${s.id} is outside his bounds`);
    const w = world(s.timeline);
    const floor = w.floorAt(s.x, s.z, s.y + 0.3, 0.05, 0.75);
    assert.ok(Math.abs(floor - s.y) < 0.05, `${s.id} has no floor (${floor})`);
    const hit = w.testOverlap(s.x, s.y + 0.02, s.z, RADIUS, HEIGHT);
    assert.equal(hit, null, `${s.id} stands in ${hit?.id}`);
  }
  for (const g of ALL_GROUPS) {
    const list = ENEMY_SPECS[g];
    for (const a of list) for (const b of list) if (a !== b && a.timeline === b.timeline && a.y === b.y) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.4, `${a.id} on ${b.id}`);
  }
});

test('the walk in from a post is free', () => {
  for (const s of all.filter((e) => e.route || e.patrol)) {
    const w = world(s.timeline);
    let from = s;
    for (const p of s.route ?? s.patrol) {
      const length = Math.hypot(p.x - from.x, p.z - from.z);
      for (let d = 0; d <= length; d += 0.2) {
        const x = from.x + ((p.x - from.x) * d) / length;
        const z = from.z + ((p.z - from.z) * d) / length;
        const hit = w.testOverlap(x, s.y + 0.02, z, RADIUS, HEIGHT);
        assert.equal(hit, null, `${s.id} walks into ${hit?.id} at ${(x - ORIGIN_X).toFixed(1)}, ${z.toFixed(1)}`);
      }
      assert.ok(inside(p, s.bounds), `${s.id} is sent out of his bounds`);
      from = p;
    }
  }
});

test('nobody in the guard room has a tether, and it is never on an armored man', () => {
  assert.ok(ENEMY_SPECS[GROUPS.guards].every((s) => !s.tether));
  assert.ok(tethered.every((s) => !s.armored));
  assert.ok(tethered.length >= all.length * 0.4 && tethered.length <= all.length * 0.6);
});

test('both boxes of a tether are on solid floor and away from the trench', () => {
  for (const s of tethered) {
    for (const era of [0, 1]) {
      const b = s.crossBounds[era];
      assert.ok(b && b.maxX - b.minX > 4 && b.maxZ - b.minZ > 4, `${s.id} box ${era}`);
      const floors = FLOORS.filter((f) => f.timeline === era && f.y === 0);
      for (const p of spread(b)) assert.ok(floors.some((f) => inside(p, f)), `${s.id} box ${era} has no floor at ${p.x - ORIGIN_X}, ${p.z}`);
      if (era === 1) assert.ok(b.minX >= TRENCH.maxX || b.maxX <= TRENCH.minX, `${s.id} could land in the trench`);
      const good = spread(b).filter((p) => standingY(world(era), p.x, p.z, 0, RADIUS, HEIGHT) !== null).length / 576;
      assert.ok(good > 0.5, `${s.id} box ${era}: only ${Math.round(good * 100)}% is free to land on`);
    }
  }
});

test('wherever Holt fights them there is a place to land, in the open and at a fair distance', () => {
  // [group, era he shifts to, where he stands]
  const stands = [
    [GROUPS.cellsA, 0, SPAWNS.cells], [GROUPS.cellsB, 0, { ...SPAWNS.cells, x: ORIGIN_X + 52 }], [GROUPS.cellsB, 1, { ...SPAWNS.cells, x: ORIGIN_X + 54, z: 0 }],
    [GROUPS.ambush, 0, { ...SPAWNS.lock, x: ORIGIN_X + 86, z: -7.8 }], [GROUPS.ambush, 1, { ...SPAWNS.lock, x: ORIGIN_X + 85.4, z: -3 }],
    [GROUPS.coreA, 0, SPAWNS.core], [GROUPS.coreB, 0, SPAWNS.coreHold], [GROUPS.coreB, 1, SPAWNS.coreHold], [GROUPS.coreC, 0, SPAWNS.console], [GROUPS.escape, 0, { ...SPAWNS.coreHold, x: ORIGIN_X + 122, z: 6 }],
  ];
  for (const [group, to, holt] of stands) {
    const hunters = ENEMY_SPECS[group].filter((s) => s.tether && s.timeline !== to);
    assert.ok(hunters.length > 0, `${group} has nobody to send to ${to}`);
    let landed = 0;
    let seen = 0;
    for (const s of hunters) {
      const out = {};
      if (!chooseArrival({ collision: world(to), bounds: s.crossBounds[to], from: s, holt }, out)) continue;
      landed += 1;
      seen += out.seen ? 1 : 0;
      const d = Math.hypot(out.x - holt.x, out.z - holt.z);
      assert.ok(d >= 5.5 && d <= 26, `${s.id} lands ${d.toFixed(1)} m away`);
      assert.ok(inside(out, s.crossBounds[to]));
    }
    assert.ok(landed > 0, `${group}: nobody finds a place in ${to}`);
    assert.ok(seen > 0, `${group}: nobody can be seen arriving in ${to}`);
  }
});

test('the cells cannot be cleared without a crossing: each era has somebody who follows Holt out of it', () => {
  const b = ENEMY_SPECS[GROUPS.cellsB].filter((s) => s.tether);
  assert.deepEqual([...new Set(b.map((s) => s.timeline))].sort(), [0, 1]);
  assert.ok(ENEMY_SPECS[GROUPS.cellsA].filter((s) => s.tether).every((s) => s.timeline === 1), 'the first ones follow him into 2411');
  assert.ok(ENEMY_SPECS[GROUPS.cellsA].some((s) => s.timeline === 0 && !s.tether));
});

test('the Kestrel finds pairs to chain in every fight it is meant for', () => {
  for (const g of [GROUPS.guards, GROUPS.cellsB, GROUPS.ambush, GROUPS.coreB, GROUPS.coreC, GROUPS.escape]) {
    const list = ENEMY_SPECS[g];
    const paired = list.some((a) => list.some((b) => a !== b && a.timeline === b.timeline && Math.hypot(a.x - b.x, a.z - b.z) < ARC_TUNING.chain.radius));
    assert.ok(paired, g);
  }
});

test('Kestrel ammunition lasts the level without giving it away', () => {
  const HIT_RATE = 0.45; // of a middling player
  const body = ARC_TUNING.damage;
  const shots = (hp) => Math.ceil(hp / body);
  let have = ARC_TUNING.magSize + ARC_TUNING.startReserve;
  let lowest = have;
  // Lockers in the order the groups are met; each fills him up.
  const lockers = { [GROUPS.cellsB]: ['cells-now', 'cells-then'], [GROUPS.ambush]: ['decon'], [GROUPS.coreA]: ['lock'], [GROUPS.coreB]: ['core-now'], [GROUPS.coreC]: ['core-then'] };
  for (const g of ALL_GROUPS) {
    if (lockers[g]) {
      assert.ok(lockers[g].every((id) => CACHES.some((c) => c.id === id)));
      have = ARC_TUNING.magSize + ARC_TUNING.maxReserve;
    }
    for (const s of ENEMY_SPECS[g]) {
      have += ARC_TUNING.dropAmount - shots(s.health ?? 100) / HIT_RATE;
      lowest = Math.min(lowest, have);
    }
  }
  assert.ok(lowest > ARC_TUNING.magSize, `down to ${lowest.toFixed(0)} rounds`);
  const spent = all.reduce((sum, s) => sum + shots(s.health ?? 100) / HIT_RATE, 0);
  assert.ok(spent > ARC_TUNING.magSize + ARC_TUNING.maxReserve, 'one load does not do for the whole level');
});
