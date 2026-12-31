import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ACTIONS, KEY_TO_ACTION } from '../core/input.js';
import { createWeapon } from './weapon.js';
import { createShiftModes } from '../world/shiftModes.js';

test('Digit9, Digit0, Minus and Equal are weapon slots 9 to 12', () => {
  assert.equal(KEY_TO_ACTION.Digit9, 'weapon9');
  assert.equal(KEY_TO_ACTION.Digit0, 'weapon10');
  assert.equal(KEY_TO_ACTION.Minus, 'weapon11');
  assert.equal(KEY_TO_ACTION.Equal, 'weapon12');
  assert.ok(ACTIONS.includes('weapon9'));
  assert.ok(ACTIONS.includes('weapon10'));
  assert.ok(ACTIONS.includes('weapon11'));
  assert.ok(ACTIONS.includes('weapon12'));
});

function setup(extra = {}) {
  const player = { adsBlend: 0, horizSpeed: 0, grounded: true, sprintBlend: 0, canFire: true, dead: false, braceBlend: 0 };
  const hits = [];
  const soldier = {
    id: 'soldier', timeline: 1, pos: { x: 0, y: 0, z: -5 }, health: 100,
    hit(_p, _n, damage) {
      hits.push(damage);
      this.health -= damage;
      return { hit: true, targetId: this.id, killed: this.health <= 0 };
    },
  };
  const enemies = {
    enemies: [soldier],
    raycast(origin, dir, _range, timeline) {
      if (timeline !== 1 || dir.z >= 0) return null;
      const t = 5 / -dir.z;
      return { hit: true, distance: t, point: origin.clone().addScaledVector(dir, t), normal: new THREE.Vector3(0, 0, 1), enemy: soldier, isHead: false };
    },
  };
  const walls = {
    0: { raycast: () => ({ distance: 1, point: new THREE.Vector3(), normal: new THREE.Vector3(0, 0, 1), box: {} }) },
    1: { raycast: () => null },
  };
  const weapon = createWeapon({
    player,
    cameraRig: { getAimRay: (_, o, d) => { o.set(0, 1.6, 0); d.set(0, 0, -1); }, addRecoilKick() {}, addFireKick() {}, addViewPunch() {} },
    getViewmodel: () => ({ isReloading: false, currentClip: 'idle', setWeapon() {}, startReload() {}, cancelReloadForFire() {}, cancelReloadForSprint() {}, playFire() {}, triggerRecoil() {}, playHolster() {}, playDraw() {}, setSlideLocked() {}, play() {}, getState: () => ({ clip: 'idle' }), onBeat() {}, onReload() {} }),
    getEnemies: () => enemies,
    getTimeline: () => 0,
    getCollision: () => walls[0],
    getCollisionForEra: (era) => walls[era],
    getShiftModes: extra.getShiftModes,
  });
  return { weapon, hits, soldier };
}

test('a damage filter changes the amount strike applies', () => {
  const { weapon, hits } = setup({ getShiftModes: () => ({ eras: () => [1] }) });
  weapon.setUnlocked(['smg']);
  weapon.setDamageFilter(({ amount }) => Math.round(amount * 0.5));
  weapon.fireRound({ spreadScale: 0 });
  assert.ok(hits[0] > 0 && hits[0] < 20, String(hits[0]));
});

test('a shot is traced once per era, and a wall in one era does not stop the other', () => {
  const modes = { eras: () => [0, 1] };
  const { weapon, hits } = setup({ getShiftModes: () => modes });
  weapon.setUnlocked(['smg']);
  weapon.fireRound({ spreadScale: 0 });
  assert.equal(hits.length, 1);
});

test('tap shiftModes reports only the current era', () => {
  const modes = createShiftModes({ getTimeline: () => 1 });
  assert.deepEqual(modes.eras(), [1]);
  modes.setMode('overlap');
  modes.reset();
  assert.equal(modes.mode, 'tap');
});
