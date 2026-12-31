import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ARC_TUNING, SWITCH_TIMES, createWeapon } from './weapon.js';
import { FEEL } from '../viewmodel/feelConfig.js';
import { WEAPON_ORDER } from './arsenal.js';

const DT = 1 / 60;

/** Soldiers at the given spots; the first is the one in the crosshair. `wall` blocks every world ray. */
function setup(spots = [[0, -10]], { wall = false } = {}) {
  const events = [];
  const jumps = [];
  const shots = [];
  const soldiers = spots.map(([x, z, timeline = 1], i) => ({
    id: `s${i}`, active: true, state: 'ATTACK', timeline, pos: { x, y: 0, z }, health: 100, taken: [],
    hit(point, normal, damage) {
      this.health -= damage;
      this.taken.push(damage);
      return { hit: true, targetId: this.id, killed: this.health <= 0 };
    },
  }));
  const enemies = {
    enemies: soldiers,
    raycast: (origin, dir) => ({ hit: true, distance: 10, point: origin.clone().addScaledVector(dir, 10), normal: new THREE.Vector3(0, 0, 1), enemy: soldiers[0], isHead: false }),
  };
  // Nothing stands between the muzzle and the first man; `wall` is only in the way of the jump.
  const collision = { raycast: (origin, dir, range) => (wall && range < ARC_TUNING.maxRange ? { distance: 0.1 } : null) };
  const weapon = createWeapon({
    player: { dead: false, canFire: true, adsBlend: 0, horizSpeed: 0, grounded: true, sprintBlend: 0 },
    cameraRig: { getAimRay: (_p, o, d) => (o.set(0, 1.6, 0), d.set(0, 0, -1)), addRecoilKick() {}, addFireKick() {}, addShove() {}, addViewPunch() {} },
    getEnemies: () => enemies,
    getCollision: () => collision,
    getFx: () => ({ spawnShot: (s) => shots.push(s), spawnArcJump: (j) => jumps.push(j) }),
    getTimeline: () => 1,
    events: { emit: (name, ev) => events.push({ name, ...ev }) },
  });
  const run = (seconds, cmd = null, held = null) => { for (let i = 0; i < Math.round(seconds / DT); i++) weapon.tick(DT, i === 0 ? { ...held, ...cmd } : held); };
  const draw = () => { weapon.unlock('arc'); run(SWITCH_TIMES.holster + SWITCH_TIMES.draw + 0.05); };
  return { weapon, soldiers, events, jumps, shots, run, draw };
}

test('the Kestrel-9 is refused until it is found, then sits in slot 6 with its first load', () => {
  const { weapon, run, draw } = setup();
  run(0.7, { weapon6Pressed: true });
  assert.equal(weapon.active, 'smg');
  assert.equal(weapon.has('arc'), false);
  draw();
  assert.deepEqual([weapon.active, weapon.ammo, weapon.reserve, weapon.has('arc')], ['arc', ARC_TUNING.magSize, ARC_TUNING.startReserve, true]);
  run(0.7, { weapon1Pressed: true });
  run(0.7, { weapon6Pressed: true });
  assert.equal(weapon.active, 'arc');
  weapon.lock('arc');
  assert.deepEqual([weapon.active, weapon.has('arc')], ['smg', false]);
});

test('holding fire repeats, and every shot reports itself as an arc', () => {
  const { weapon, events, shots, run, draw } = setup();
  draw();
  run(1, { firePressed: true }, { fire: true });
  assert.ok(weapon.getState().shotsFired >= 5 && weapon.getState().shotsFired <= 7);
  assert.equal(events.filter((e) => e.name === 'arcShot').length, weapon.getState().shotsFired);
  assert.ok(shots.length > 0 && shots.every((s) => s.weapon === 'arc'));
});

test('a hit jumps once, to the nearest man close by in the same era', () => {
  const { weapon, soldiers, events, jumps, draw } = setup([[0, -10], [3, -10], [1.5, -10], [1, -10, 0], [9, -10]]);
  draw();
  weapon.fireRound();
  assert.deepEqual(soldiers.map((s) => s.taken.length), [1, 0, 1, 0, 0]);
  assert.equal(soldiers[2].taken[0], Math.round(soldiers[0].taken[0] * ARC_TUNING.chain.share));
  assert.equal(jumps.length, 1);
  assert.equal(events.find((e) => e.name === 'arcShot').chained, true);
  assert.deepEqual(events.filter((e) => e.name === 'hit').map((e) => [e.targetId, e.weapon]), [['s0', 'arc'], ['s2', 'arc']]);
});

test('a wall stops the jump, and the other guns never jump', () => {
  const walled = setup([[0, -10], [1.5, -10]], { wall: true });
  walled.draw();
  walled.weapon.fireRound();
  assert.deepEqual(walled.soldiers.map((s) => s.taken.length), [1, 0]);
  assert.equal(walled.events.find((e) => e.name === 'arcShot').chained, false);
  const smg = setup([[0, -10], [1.5, -10]]);
  smg.weapon.fireRound();
  assert.deepEqual(smg.soldiers.map((s) => s.taken.length), [1, 0]);
});

test('ammo drops and caches fill it once it is owned', () => {
  const { weapon, draw } = setup();
  assert.equal(weapon.addReserve({ smg: 10 }).arcAdded, undefined);
  draw();
  assert.equal(weapon.addReserve({ smg: 10 }).arcAdded, ARC_TUNING.dropAmount);
  weapon.restock();
  assert.equal(weapon.reserve, ARC_TUNING.maxReserve);
});

test('every feel number the shot reads is there', () => {
  assert.ok(FEEL.kick.arc && FEEL.shove.arc > 0 && FEEL.hitStop.arc > 0);
  assert.ok(FEEL.kick.rail && FEEL.shove.rail > 0 && FEEL.hitStop.rail > 0);
});

test('all twelve slots: by number, by stepping either way (wheel, LB, D-pad, touch SWAP) and back to the last one', () => {
  const { weapon, run } = setup();
  for (const id of WEAPON_ORDER) weapon.unlock(id, { equip: false });
  const press = (name) => (run(SWITCH_TIMES.holster + SWITCH_TIMES.draw + 0.1, { [name]: true }), weapon.active);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => press(`weapon${n}Pressed`)), WEAPON_ORDER);
  assert.deepEqual(WEAPON_ORDER.map(() => press('weaponNextPressed')), WEAPON_ORDER); // from the last slot round to it again
  assert.deepEqual(WEAPON_ORDER.map(() => press('weaponPrevPressed')), ['palisade', 'tandem', 'provost', 'lance', 'launcher', 'arc', 'rail', 'carbine', 'shotgun', 'smg', 'pistol', 'beacon']);
  press('weapon3Pressed');
  assert.deepEqual([press('weaponLastPressed'), press('weaponLastPressed')], ['beacon', 'shotgun']);
  // Two quick flicks of the wheel while the first swap is still under way go two slots on.
  run(0.05, { weaponNextPressed: true });
  assert.equal(press('weaponNextPressed'), 'rail');
});
