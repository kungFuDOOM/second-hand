import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_GROUPS, CREWS, DECK_COVER, DECK_WALK, ENEMY_SPECS } from './encounters.js';
import {
  ACTUATORS, ARMOR, BULWARK_ZONES, CACHES, COVER, COVER_POINTS, DECK, DECK_SOLIDS, DECK_Y, DOORS, FLIGHTS, FOOT_R, FOOT_Z, GANTRY, JACKAL_SPOT, NOW, ORIGIN_X, PATROLS, ROOFS, SPAWNS, SQUARE, STAIRS, TOWER,
  bulwarkZoneFor, isBulwarkX,
} from './layout.js';

const inside = (b, x, z, pad = 0) => x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad;

test('the way up in 2411 joins: stairs, loft, customs house, tower, gantry, each flight a walkable climb', () => {
  const [f1, f2, f3] = FLIGHTS;
  const [chandler, loft, customs] = ROOFS;
  assert.deepEqual([chandler.y, f1.y0, f1.y1, f2.y0, f2.y1, f3.y0, f3.y1], [6, 6, loft.y, loft.y, customs.y, customs.y, TOWER.y]);
  for (const f of FLIGHTS) assert.ok((f.y1 - f.y0) / f.steps <= 0.4, `${f.id} has steps he can take`);
  assert.ok(STAIRS.minX <= chandler.maxX + 0.5 && 6 / STAIRS.steps <= 0.4);
  assert.ok(Math.abs(GANTRY.minZ - TOWER.maxZ) < 0.01 && GANTRY.y === TOWER.y);
});

test('the deck passes right under the gantry, low enough to land on and with its legs clear of the tower', () => {
  const { from, to } = PATROLS.station;
  const mid = (GANTRY.minX + GANTRY.maxX) / 2 - ORIGIN_X;
  assert.ok(to - DECK.halfX < mid && from + DECK.halfX > mid, 'at both ends of its beat it is still under it');
  assert.ok(GANTRY.y - DECK_Y > 0.2 && GANTRY.y - DECK_Y < 2.5);
  assert.ok(GANTRY.maxZ < DECK.halfZ && GANTRY.maxZ - 3 > -DECK.halfZ);
});

test('nobody starts or takes cover inside something or in the lanes its feet come down in', () => {
  const blocked = (x, z, pad = 0.35) => COVER.find((c) => inside(c, x, z, pad));
  const lane = (z) => Math.abs(Math.abs(z) - FOOT_Z) < FOOT_R + 0.35;
  for (const g of ALL_GROUPS.filter((id) => !CREWS.includes(id))) for (const s of ENEMY_SPECS[g]) {
    assert.ok(!blocked(s.x, s.z), `${s.id} in ${blocked(s.x, s.z)?.id}`);
    assert.ok(!lane(s.z) && inside(s.bounds, s.x, s.z) && inside(SQUARE, s.x, s.z), s.id);
  }
  for (const c of COVER_POINTS) assert.ok(!blocked(c.x, c.z, 0.1), c.id);
  for (const g of CREWS) for (const s of ENEMY_SPECS[g]) {
    const [x, z] = [s.x - (s.bounds.minX - DECK_WALK.minX), s.z];
    assert.ok(!DECK_SOLIDS.some((d) => inside(d, x, z, 0.3)), s.id);
  }
  for (const c of DECK_COVER) assert.ok(!DECK_SOLIDS.some((d) => inside(d, c.x, c.z, 0.1)), c.id);
});

test('two joints a pair of legs, over the rail on either side, and what he needs is in the level once', () => {
  assert.equal(ACTUATORS.length, 6);
  assert.equal(ACTUATORS.filter((a) => a.z < -DECK.halfZ).length, 3);
  assert.equal(ACTUATORS.filter((a) => a.z > DECK.halfZ).length, 3);
  const ids = [...DOORS, ...CACHES, ...ARMOR, ...Object.values(ENEMY_SPECS).flat()].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(CACHES.some((c) => c.timeline === NOW) && !COVER.some((c) => inside(c, JACKAL_SPOT.x, JACKAL_SPOT.z, 2.4)));
});

test('zones cover the level, and it is nowhere near the others', () => {
  for (const sp of Object.values(SPAWNS)) assert.ok(BULWARK_ZONES.includes(bulwarkZoneFor(sp.x, sp.y)) && isBulwarkX(sp.x));
  assert.ok(!isBulwarkX(5000) && !isBulwarkX(0));
});
