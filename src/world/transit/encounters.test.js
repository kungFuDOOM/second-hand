import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, CONSOLE, COUNTER, COVER, NOW, ORIGIN_X, PARTITION, ROOM, THEN, deckAt } from './layout.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS } from './encounters.js';

const all = ALL_GROUPS.flatMap((g) => ENEMY_SPECS[g]);
const RADIUS = 0.38;
const inside = (p, b, pad = 0) => p.x >= b.minX + pad && p.x <= b.maxX - pad && p.z >= b.minZ + pad && p.z <= b.maxZ - pad;
const solids = [...COVER, PARTITION, COUNTER, ...BLOCKS, { id: 'console', timeline: NOW, minX: CONSOLE.x - 1, maxX: CONSOLE.x + 1, minZ: CONSOLE.z - 0.6, maxZ: CONSOLE.z + 0.6 }];
const touching = (x, z, era) => solids.find((s) => s.timeline === era && Math.hypot(x - Math.min(s.maxX, Math.max(s.minX, x)), z - Math.min(s.maxZ, Math.max(s.minZ, z))) < RADIUS);
const onFloor = (x, z, era) => inside({ x, z }, ROOM, RADIUS) || deckAt(era, x, z) === 0;

test('three squads with ids of their own, two tethers behind the partition', () => {
  assert.equal(new Set(all.map((s) => s.id)).size, all.length);
  assert.ok(all.every((s) => s.id.startsWith('l6-')));
  const table = Object.fromEntries(Object.entries(GROUPS).map(([k, g]) => [k, [ENEMY_SPECS[g].length, ENEMY_SPECS[g].filter((s) => s.tether).length, ENEMY_SPECS[g].filter((s) => s.armored).length]]));
  assert.deepEqual(table, { roomA: [3, 0, 0], roomB: [6, 2, 1], deck: [5, 1, 1] });
  assert.ok(all.every((s) => !(s.tether && s.armored)));
});

test('everyone starts on a floor, inside his bounds, clear of cover and each other', () => {
  for (const s of all) {
    assert.ok(inside(s, s.bounds), `${s.id} is outside his bounds`);
    assert.ok(onFloor(s.x, s.z, s.timeline), `${s.id} has no floor`);
    assert.equal(touching(s.x, s.z, s.timeline)?.id, undefined, `${s.id} stands in something`);
    for (const o of all) if (o !== s && o.timeline === s.timeline) assert.ok(Math.hypot(o.x - s.x, o.z - s.z) > 1.4, `${s.id} on ${o.id}`);
  }
});

test('room squads stay on their side of the partition, so the east half is only reached through 2411', () => {
  for (const s of ENEMY_SPECS[GROUPS.roomA]) assert.ok(s.bounds.maxX <= PARTITION.minX - RADIUS);
  for (const s of ENEMY_SPECS[GROUPS.roomB].filter((e) => e.timeline === NOW)) assert.ok(s.bounds.minX >= PARTITION.maxX + RADIUS);
});

test('a tether has room to land in both eras, all of it on a floor', () => {
  for (const s of all.filter((e) => e.tether)) {
    assert.deepEqual(s.crossBounds[NOW], s.bounds);
    for (const era of [THEN, NOW]) {
      const b = s.crossBounds[era];
      let free = 0;
      for (let i = 0; i <= 20; i++) {
        for (let k = 0; k <= 20; k++) {
          const x = b.minX + ((b.maxX - b.minX) * i) / 20;
          const z = b.minZ + ((b.maxZ - b.minZ) * k) / 20;
          assert.ok(onFloor(x, z, era), `${s.id}: no floor at ${x - ORIGIN_X}, ${z} in ${era}`);
          if (!touching(x, z, era)) free += 1;
        }
      }
      assert.ok(free / 441 > 0.75, `${s.id} box ${era} is crowded`);
    }
  }
});
