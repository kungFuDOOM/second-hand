import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MARKSMAN_MUZZLE, buildMarksmanGeometry, gunToRest } from './marksmanKit.js';
import { ENEMY_FIRE_TUNING, MARKSMAN_FIRE_TUNING, enemyHitChance, laserWidth } from './enemyAccuracy.js';
import { ENEMY_SPECS as L2 } from '../world/scrubber/layout.js';
import { ENEMY_SPECS as L3 } from '../world/spine/layout.js';

const chance = (distance, extra) => enemyHitChance({ distance, sightSeconds: 1.75, tuning: MARKSMAN_FIRE_TUNING, ...extra });

test('one heavy round after a long lock-on, never enough to kill from full health', () => {
  const t = MARKSMAN_FIRE_TUNING;
  assert.equal(t.burstMaxShots, 1);
  assert.ok(t.telegraphDuration >= ENEMY_FIRE_TUNING.telegraphDuration * 2);
  assert.ok(t.shotDamage > ENEMY_FIRE_TUNING.shotDamage * 4 && t.shotDamage * 3 < 100);
});

test('he is dangerous at range, and moving is the answer', () => {
  assert.ok(chance(30) > 2.5 * enemyHitChance({ distance: 30, sightSeconds: 1.75 }));
  assert.ok(chance(30, { speedRatio: 1 }) < chance(30) * 0.6);
  assert.ok(chance(30, { speedRatio: 1, sliding: true }) < 0.25);
});

test('his laser can be seen from the far end of his range', () => {
  const pixels = (d, t) => (laserWidth(t, d, true) / d) * (360 / Math.tan((80 * Math.PI) / 360)); // 720p, 80 degrees
  for (const d of [8, 16, 24, 34]) {
    assert.ok(pixels(d, 0) > 0.85 && pixels(d, 0.75) > 1.1, `${pixels(d, 0)} at ${d} m`);
    assert.ok(pixels(d, 0.75) < 4);
  }
  assert.equal(laserWidth(0.5, 30), laserWidth(0.5, 5), 'the troopers keep theirs');
});

test('two in each of Levels 2 and 3, in both eras between them, none of them armored', () => {
  for (const level of [L2, L3]) {
    const men = Object.values(level).flat().filter((s) => s.role === 'marksman');
    assert.equal(men.length, 2);
    assert.deepEqual(new Set(men.map((s) => s.timeline)).size, 2);
    assert.ok(men.every((s) => !s.armored && s.variant === 'asf'));
  }
});

test('the kit adds a sound, rigid mesh at both tiers, with the barrel ending at the muzzle', () => {
  const bones = ['Head', 'Chest', 'WristR'].map((name) => Object.assign(new THREE.Bone(), { name }));
  const skeleton = new THREE.Skeleton(bones);
  const base = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const count = base.attributes.position.count;
  base.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(count * 4), 4));
  base.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  const mount = new THREE.Object3D();
  const place = gunToRest(skeleton, new THREE.Matrix4(), mount, 1);
  for (const low of [false, true]) {
    const g = buildMarksmanGeometry(base, skeleton, 1, place, low);
    const added = (g.index.count - base.index.count) / 3;
    assert.ok(added > 500 && added < (low ? 2200 : 6500), `${added} triangles`);
    const { position, normal, skinIndex, skinWeight } = g.attributes;
    let tip = -Infinity;
    for (let i = count; i < position.count; i++) {
      assert.ok([position.getX(i), position.getY(i), position.getZ(i)].every(Number.isFinite));
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3);
      assert.equal(skinWeight.getX(i), 1);
      if (skinIndex.getX(i) === 2) tip = Math.max(tip, position.getZ(i));
    }
    assert.ok(Math.abs(tip - MARKSMAN_MUZZLE.z) < 0.005, `barrel ends at ${tip}`);
  }
});
