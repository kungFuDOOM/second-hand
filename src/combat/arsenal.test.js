import test from 'node:test';
import assert from 'node:assert/strict';
import { FOUND_IN, WEAPON_ORDER, createArsenalStore, cycleWeapon, damageFalloff, lastWeapon, loadoutFor, normalizeUnlocks, pelletPattern, slotOf } from './arsenal.js';
import { SHOTGUN_TUNING } from './weapon.js';

const memory = (seed = {}) => {
  const map = new Map(Object.entries(seed));
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), map };
};
/** Repeatable stand-in for Math.random. */
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

test('slots 1 to 12 are the eight shipped guns, then Provost-11, Tandem-2, Palisade-60 and Beacon-3', () => {
  assert.deepEqual(WEAPON_ORDER.map(slotOf), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual([...WEAPON_ORDER], ['pistol', 'smg', 'shotgun', 'carbine', 'rail', 'arc', 'launcher', 'lance', 'provost', 'tandem', 'palisade', 'beacon']);
});

test('each mission starts with the weapons of those before it, and its own once found', () => {
  assert.deepEqual(loadoutFor('sealing', ['shotgun', 'carbine']), ['pistol', 'smg']);
  assert.deepEqual(loadoutFor('scrubber', []), ['pistol', 'smg']);
  assert.deepEqual(loadoutFor('scrubber', ['shotgun']), ['pistol', 'smg', 'shotgun']);
  assert.deepEqual(loadoutFor('spine', []), ['pistol', 'smg', 'shotgun']); // straight from the mission select
  assert.deepEqual(loadoutFor('spine', ['carbine']), ['pistol', 'smg', 'shotgun', 'carbine']);
  assert.deepEqual(loadoutFor('harbour', []), ['pistol', 'smg', 'shotgun', 'carbine']);
  assert.deepEqual(loadoutFor('harbour', ['rail']), ['pistol', 'smg', 'shotgun', 'carbine', 'rail']);
  assert.deepEqual(loadoutFor('recovery', []), ['pistol', 'smg', 'shotgun', 'carbine', 'rail']);
  assert.deepEqual(loadoutFor('recovery', ['arc']), WEAPON_ORDER.slice(0, 6));
  assert.deepEqual(loadoutFor('transit', []), WEAPON_ORDER.slice(0, 6));
  assert.deepEqual(loadoutFor('transit', ['launcher']), WEAPON_ORDER.slice(0, 7));
  assert.deepEqual(loadoutFor('bulwark', []), WEAPON_ORDER.slice(0, 7));
  assert.deepEqual(loadoutFor('bulwark', ['lance']), WEAPON_ORDER.slice(0, 8));
  assert.deepEqual(loadoutFor('garrick', []), ['provost']);
  assert.deepEqual(loadoutFor('threedays', []), []);
  assert.ok(loadoutFor('overlap', []).includes('launcher') && loadoutFor('overlap', []).includes('lance'));
  assert.deepEqual(loadoutFor('nowhere', ['rail']), ['pistol', 'smg']);
  assert.deepEqual(normalizeUnlocks(['carbine', 'railgun', 'carbine']), ['pistol', 'smg', 'carbine']);
});

test('a weapon found later never shows up in an earlier mission', () => {
  const all = [...WEAPON_ORDER];
  const early = ['sealing', 'scrubber', 'spine', 'harbour', 'recovery', 'transit', 'bulwark'];
  const slots = early.map((id) => loadoutFor(id, all).length);
  assert.deepEqual(slots, [2, 3, 4, 5, 6, 7, 8]);
});

test('cycling wraps and skips what is not carried', () => {
  const carried = ['pistol', 'smg', 'carbine'];
  assert.equal(cycleWeapon('smg', carried, 1), 'carbine');
  assert.equal(cycleWeapon('carbine', carried, 1), 'pistol');
  assert.equal(cycleWeapon('pistol', carried, -1), 'carbine');
});

test('last weapon goes back, or on to the next slot when there is nothing to go back to', () => {
  const carried = ['pistol', 'smg', 'shotgun'];
  assert.equal(lastWeapon('shotgun', 'pistol', carried), 'pistol');
  assert.equal(lastWeapon('smg', null, carried), 'shotgun');
  assert.equal(lastWeapon('smg', 'carbine', carried), 'shotgun');
});

test('a blast is an even cloud inside its cone', () => {
  const cone = SHOTGUN_TUNING.hipSpreadBase;
  for (let seed = 1; seed < 60; seed++) {
    const pellets = pelletPattern(SHOTGUN_TUNING.pellets, cone, seeded(seed * 7919));
    assert.equal(pellets.length, 9);
    const reach = Math.tan(cone) + 1e-9;
    assert.ok(pellets.every((p) => Math.hypot(p.x, p.y) <= reach));
    assert.ok(Math.hypot(pellets[0].x, pellets[0].y) <= reach * 0.25, 'one pellet near the middle');
    // The ring never bunches on one side.
    const mx = pellets.reduce((s, p) => s + p.x, 0) / 9;
    const my = pellets.reduce((s, p) => s + p.y, 0) / 9;
    assert.ok(Math.hypot(mx, my) < reach * 0.4);
  }
});

test('shotgun damage falls away from 6 m to 20 m', () => {
  assert.equal(damageFalloff(2, SHOTGUN_TUNING), 1);
  assert.equal(damageFalloff(6, SHOTGUN_TUNING), 1);
  assert.ok(Math.abs(damageFalloff(13, SHOTGUN_TUNING) - 0.61) < 1e-9);
  assert.ok(Math.abs(damageFalloff(40, SHOTGUN_TUNING) - SHOTGUN_TUNING.falloffMin) < 1e-9);
  assert.equal(damageFalloff(500, {}), 1);
});

test('found weapons are kept between visits, and a bad save is ignored', () => {
  const storage = memory();
  const first = createArsenalStore(storage);
  assert.equal(first.unlock('carbine'), true);
  assert.equal(first.unlock('carbine'), false);
  assert.equal(first.unlock('smg'), false);
  first.unlock('shotgun');
  assert.deepEqual(createArsenalStore(storage).found, ['shotgun', 'carbine']);
  assert.deepEqual(createArsenalStore(memory({ 'sh-arsenal': '{oops' })).found, []);
  assert.deepEqual(createArsenalStore(null).found, []);
});
