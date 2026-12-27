import test from 'node:test';
import assert from 'node:assert/strict';
import { PISTOL_TUNING, RAIL_TUNING, SWITCH_TIMES, WEAPON_TUNING, createWeapon } from './weapon.js';

const DT = 1 / 60;
function setup() {
  const shots = [];
  const player = { dead: false, canFire: true, adsBlend: 0, sprinting: false };
  const weapon = createWeapon({
    player,
    cameraRig: { getAimRay: (_p, o, d) => (o.set(0, 1.6, 0), d.set(1, 0, 0)), addRecoilKick() {}, addFireKick() {}, addShove() {}, addViewPunch() {} },
    events: { emit: (name, ev) => name === 'railShot' && shots.push(ev) },
  });
  const run = (seconds, cmd = null) => { for (let i = 0; i < Math.round(seconds / DT); i++) weapon.tick(DT, i === 0 ? cmd : null); };
  const draw = () => { weapon.unlock('rail', { equip: true }); run(SWITCH_TIMES.holster + SWITCH_TIMES.draw + 0.05); };
  return { weapon, player, shots, run, draw };
}

test('the rail rifle stays locked until it is found, and can be taken away again', () => {
  const { weapon, run, draw } = setup();
  assert.equal(weapon.switchTo('rail').ok, false);
  run(0.1, { weapon5Pressed: true });
  assert.equal(weapon.active, 'smg');
  draw();
  assert.equal(weapon.active, 'rail');
  assert.equal(weapon.ammo, RAIL_TUNING.magSize);
  assert.equal(weapon.reserve, RAIL_TUNING.startReserve);
  weapon.lock('rail');
  assert.equal(weapon.active, 'smg');
  assert.deepEqual(weapon.getState().unlocked, ['pistol', 'smg']);
});

test('one press charges, then sends three rails', () => {
  const { weapon, shots, run, draw } = setup();
  draw();
  weapon.tick(DT, { firePressed: true, fire: true });
  assert.ok(weapon.getState().charging);
  run(RAIL_TUNING.burst.charge * 0.6);
  assert.equal(shots.length, 0, 'still charging');
  run(0.5);
  assert.deepEqual(shots.map((s) => s.burstShot), [0, 1, 2]);
  assert.equal(weapon.ammo, RAIL_TUNING.magSize - 3);
  run(1);
  assert.equal(shots.length, 3, 'one press is one burst');
});

test('a press during the pause is buffered into the next burst', () => {
  const { shots, run, draw } = setup();
  draw();
  run(RAIL_TUNING.burst.charge + 2 * RAIL_TUNING.burst.interval + RAIL_TUNING.fireInterval - 0.15, { firePressed: true });
  assert.equal(shots.length, 3);
  run(1, { firePressed: true });
  assert.equal(shots.length, 6);
});

test('a burst is the same number of rails at 30 and 144 Hz', () => {
  for (const hz of [30, 144]) {
    const { weapon, shots, draw } = setup();
    draw();
    for (let i = 0; i < hz; i++) weapon.tick(1 / hz, i === 0 ? { firePressed: true } : null);
    assert.equal(shots.length, 3, `${hz} Hz`);
  }
});

test('switching away or sprinting drops the charge without spending a rail', () => {
  const a = setup();
  a.draw();
  a.run(0.05, { firePressed: true });
  a.run(1, { weapon2Pressed: true });
  assert.equal(a.shots.length, 0);
  assert.equal(a.weapon.active, 'smg');
  const b = setup();
  b.draw();
  b.run(0.05, { firePressed: true });
  b.player.canFire = false;
  b.run(0.5);
  assert.equal(b.shots.length, 0);
  assert.equal(b.weapon.ammo, RAIL_TUNING.magSize);
});

test('next and previous cycle through what Holt carries', () => {
  const { weapon, run, draw } = setup();
  run(1, { weaponNextPressed: true });
  assert.equal(weapon.active, 'pistol');
  run(1, { weaponNextPressed: true });
  assert.equal(weapon.active, 'smg');
  draw();
  run(1, { weaponNextPressed: true });
  assert.equal(weapon.active, 'pistol');
  run(1, { weaponPrevPressed: true });
  assert.equal(weapon.active, 'rail');
});

test('the starters are never taken away, and a respawn keeps the rifle with its first load', () => {
  const { weapon, run, draw } = setup();
  assert.equal(weapon.lock('smg'), false);
  assert.equal(weapon.lock('rail'), false);
  draw();
  run(1, { firePressed: true });
  weapon.reset();
  assert.equal(weapon.active, 'smg');
  run(1, { weapon5Pressed: true });
  assert.deepEqual([weapon.active, weapon.ammo, weapon.reserve], ['rail', RAIL_TUNING.magSize, RAIL_TUNING.startReserve]);
});

test('a reset in the middle of a burst stops it', () => {
  const { weapon, shots, run, draw } = setup();
  draw();
  run(RAIL_TUNING.burst.charge + 0.04, { firePressed: true });
  assert.equal(shots.length, 1);
  weapon.reset();
  run(1);
  assert.equal(shots.length, 1);
  assert.equal(weapon.getState().burstLeft, 0);
});

test('ammo drops carry rails only once the rifle is owned', () => {
  const { weapon, draw } = setup();
  assert.equal(weapon.addReserve({ smg: 10, pistol: 5 }).railAdded ?? 0, 0);
  draw();
  assert.equal(weapon.addReserve({ smg: 10, pistol: 5 }).railAdded, RAIL_TUNING.dropAmount);
  weapon.restock();
  assert.equal(weapon.reserve, RAIL_TUNING.maxReserve);
});

test('it hits far harder per round than the other two, and slower', () => {
  assert.ok(RAIL_TUNING.damage > 2 * WEAPON_TUNING.damage && RAIL_TUNING.damage > 2 * PISTOL_TUNING.damage);
  assert.ok(RAIL_TUNING.fireInterval > PISTOL_TUNING.fireInterval);
});
