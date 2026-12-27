import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CARBINE_TUNING, SHOTGUN_TUNING, WEAPONS, createWeapon, rollDamage } from './weapon.js';

const STEP = 1 / 60;

/** The weapon with a player standing still, and one soldier `distance` metres ahead. */
function setup({ distance = 5, ads = 0, height = 0.9, head = false } = {}) {
  const events = [];
  const player = { adsBlend: ads, horizSpeed: 0, grounded: true, sprintBlend: 0, canFire: true, dead: false };
  const soldier = {
    id: 'soldier', pos: { x: 0, y: 0, z: -distance }, health: 100, hitsTaken: [],
    hit(point, normal, damage, isHead) {
      this.health -= damage;
      this.hitsTaken.push({ damage, isHead });
      return { hit: true, targetId: this.id, killed: this.health <= 0 };
    },
  };
  const enemies = {
    raycast(origin, dir) {
      if (dir.z >= 0) return null;
      const t = distance / -dir.z;
      if (Math.abs(dir.x * t) > 0.28 || Math.abs(dir.y * t) > height) return null;
      return { hit: true, distance: t, point: origin.clone().addScaledVector(dir, t), normal: new THREE.Vector3(0, 0, 1), enemy: soldier, isHead: head };
    },
  };
  const vm = { isReloading: false, currentClip: 'idle', shells: 0, shown: 'smg', setWeapon(id) { this.shown = id; }, startReload(kind, { shells }) { this.isReloading = true; this.kind = kind; this.shells = shells; }, cancelReloadForFire() { this.isReloading = false; }, cancelReloadForSprint() { this.isReloading = false; }, playFire() {}, triggerRecoil() {}, playHolster() {}, playDraw() {}, setSlideLocked(on) { this.locked = on; }, play() {}, getState: () => ({ clip: 'idle', reloading: false }), onBeat(fn) { this.beat = fn; }, onReload(fn) { this.ended = fn; } };
  const kicks = [];
  const weapon = createWeapon({
    player,
    cameraRig: { getAimRay: (_, o, d) => { o.set(0, 1.6, 0); d.set(0, 0, -1); }, addRecoilKick: (pitch) => kicks.push(pitch), addFireKick() {}, addViewPunch() {} },
    getViewmodel: () => vm,
    getEnemies: () => enemies,
    getTimeline: () => 1,
    events: { emit: (name, payload) => events.push({ name, ...payload }) },
  });
  weapon.attachViewmodel(vm);
  const run = (seconds, cmd = {}) => {
    weapon.tick(STEP, cmd);
    for (let t = STEP; t < seconds; t += STEP) weapon.tick(STEP, {});
  };
  return { weapon, soldier, events, vm, player, kicks, run };
}

const equip = (s, id) => {
  s.weapon.unlock(id);
  s.run(0.7);
  assert.equal(s.weapon.getState().active, id);
};

test('slots 1 to 6 switch, and a weapon not found yet is refused', () => {
  const s = setup();
  assert.equal(s.weapon.getState().active, 'smg');
  s.run(0.7, { weapon3Pressed: true });
  assert.equal(s.weapon.getState().active, 'smg');
  s.weapon.setUnlocked(['shotgun', 'carbine', 'rail', 'arc']);
  for (const [slot, id] of ['pistol', 'smg', 'shotgun', 'carbine', 'rail', 'arc'].entries()) {
    s.run(0.7, { [`weapon${slot + 1}Pressed`]: true });
    assert.equal(s.weapon.getState().active, id);
    assert.equal(s.vm.shown, id);
  }
  s.run(0.7, { weaponLastPressed: true });
  assert.equal(s.weapon.getState().active, 'rail');
  s.run(0.7, { weaponLastPressed: true });
  assert.equal(s.weapon.getState().active, 'arc');
  s.run(0.7, { weaponNextPressed: true });
  assert.equal(s.weapon.getState().active, 'pistol');
});

test('an unlock draws the weapon loaded, once, and each keeps its own ammunition', () => {
  const s = setup();
  equip(s, 'shotgun');
  assert.equal(s.weapon.unlock('shotgun'), false);
  assert.equal(s.weapon.getState().ammo, SHOTGUN_TUNING.magSize);
  s.weapon.fireRound();
  s.run(0.7, { weapon2Pressed: true });
  s.run(0.7, { weapon3Pressed: true });
  assert.equal(s.weapon.getState().ammo, SHOTGUN_TUNING.magSize - 1);
});

test('one close blast drops a trooper as one hit; the same blast far off does not', () => {
  const near = setup({ distance: 3 });
  equip(near, 'shotgun');
  near.weapon.fireRound();
  assert.equal(near.soldier.hitsTaken.length, 1, 'the pellets are one hit');
  assert.ok(near.soldier.health <= 0);
  assert.equal(near.events.filter((e) => e.name === 'kill')[0].weapon, 'shotgun');
  let dealt = 0;
  for (let i = 0; i < 40; i++) {
    const far = setup({ distance: 18 });
    equip(far, 'shotgun');
    far.weapon.fireRound();
    dealt += 100 - far.soldier.health;
  }
  assert.ok(dealt / 40 < 30, `${dealt / 40} average at 18 m`);
});

test('the pump paces the shotgun, and a press during the cycle is kept', () => {
  const s = setup({ distance: 3 });
  equip(s, 'shotgun');
  const fire = () => s.weapon.getState().shotsFired;
  s.run(STEP, { firePressed: true, fire: true });
  s.run(0.1, { firePressed: true, fire: true });
  assert.equal(fire(), 1);
  s.run(0.4);
  s.run(0.3, { firePressed: true, fire: true });
  assert.equal(fire(), 2);
});

test('the shotgun loads shell by shell, and firing stops it with what is in', () => {
  const s = setup();
  equip(s, 'shotgun');
  s.weapon.setAmmo(2, 3);
  assert.equal(s.weapon.startReload().ok, true);
  assert.equal(s.vm.shells, 3); // only three left
  s.vm.beat({ event: 'shell_in', clip: 'reload_tac', commit: true });
  s.vm.beat({ event: 'shell_in', clip: 'reload_tac', commit: true });
  assert.deepEqual([s.weapon.getState().ammo, s.weapon.getState().reserve], [4, 1]);
  s.run(STEP, { firePressed: true, fire: true });
  assert.deepEqual([s.weapon.getState().ammo, s.weapon.getState().reloading], [3, false]);
});

test('the carbine is close to exact when aimed and loose from the hip', () => {
  const aimed = setup({ ads: 1, distance: 60 });
  equip(aimed, 'carbine');
  const shot = aimed.weapon.fireRound();
  assert.ok(shot.spreadRad < 0.0006, `${shot.spreadRad}`);
  assert.equal(shot.hitCategory, 'enemy');
  const hip = setup({ ads: 0 });
  equip(hip, 'carbine');
  assert.ok(hip.weapon.fireRound().spreadRad > shot.spreadRad * 20);
  assert.ok(aimed.kicks[0] < hip.kicks[0], 'aiming steadies the kick');
});

test('one carbine round to the head kills a trooper, and two to the body', () => {
  const head = setup({ ads: 1, distance: 40, head: true });
  equip(head, 'carbine');
  head.weapon.fireRound();
  assert.ok(head.soldier.health <= 0 && head.soldier.hitsTaken[0].isHead);
  const body = setup({ ads: 1, distance: 40 });
  equip(body, 'carbine');
  body.weapon.fireRound();
  assert.ok(body.soldier.health > 0);
  body.weapon.fireRound();
  assert.ok(body.soldier.health <= 0);
  for (let i = 0; i < 200; i++) assert.ok(rollDamage(true, CARBINE_TUNING) / rollDamage(false, CARBINE_TUNING) > 2.3);
});

test('the carbine is semi-automatic, and its magazine goes in at the commit beat', () => {
  const s = setup({ ads: 1, distance: 40 });
  equip(s, 'carbine');
  for (let t = 0; t < 1; t += STEP) s.weapon.tick(STEP, { fire: true, firePressed: t === 0 });
  assert.equal(s.weapon.getState().shotsFired, 1, 'holding the trigger fires once');
  s.weapon.setAmmo(0, 20);
  assert.equal(s.vm.locked, true, 'bolt held back');
  assert.equal(s.weapon.startReload().kind, 'empty');
  assert.equal(s.weapon.getState().ammo, 0);
  s.vm.beat({ event: 'mag_in', clip: 'reload_empty', commit: true });
  assert.deepEqual([s.weapon.getState().ammo, s.weapon.getState().reserve], [15, 5]);
});

test('a mission reset puts the SMG back and refills everything carried', () => {
  const s = setup();
  s.weapon.setUnlocked(['shotgun']);
  s.run(0.7, { weapon3Pressed: true });
  s.weapon.fireRound();
  s.weapon.reset();
  assert.equal(s.weapon.getState().active, 'smg');
  s.run(0.7, { weapon3Pressed: true });
  assert.equal(s.weapon.getState().ammo, WEAPONS.shotgun.magSize);
});
