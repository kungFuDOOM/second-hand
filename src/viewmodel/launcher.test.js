import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../combat/testHarness.js';
import { CHAMBERS, LAUNCHER_MUZZLE, TURN_SECONDS, createLauncher, createLauncherProp } from './launcher.js';
import { LAUNCHER_TUNING } from '../combat/weapon.js';

const nodes = () => ({ baseNode: new THREE.Group(), clipNode: new THREE.Group(), boltNode: new THREE.Group(), droppedMag: new THREE.Group() });
const run = (gun, seconds) => { for (let i = 0; i < Math.round(seconds * 120); i++) gun.update(1 / 120); };

test('each shot throws the barrel back and brings the next chamber up before the gun can fire again', () => {
  assert.equal(LAUNCHER_TUNING.magSize, CHAMBERS);
  assert.ok(TURN_SECONDS < LAUNCHER_TUNING.fireInterval);
  const gun = createLauncher(nodes());
  const drum = gun.groups.cell.children[0];
  gun.reset();
  gun.fire();
  gun.update(1 / 120);
  assert.ok(gun.getState().barrel < -2);
  run(gun, LAUNCHER_TUNING.fireInterval);
  assert.ok(Math.abs(gun.getState().barrel) < 0.01);
  assert.ok(Math.abs(drum.rotation.z + Math.PI / 3) < 1e-6, `${drum.rotation.z}`);
  gun.dispose();
});

test('hidden until it is dressed, whole, no NaN, and it takes everything with it when it goes', () => {
  const n = nodes();
  const gun = createLauncher(n);
  assert.ok(Object.values(gun.groups).every((g) => !g.visible));
  gun.setVisible(true);
  const box = new THREE.Box3().setFromObject(n.baseNode);
  assert.ok(Number.isFinite(box.min.x) && box.max.z > LAUNCHER_MUZZLE[2] - 1 && box.min.z < -30);
  let freed = 0;
  let meshes = 0;
  n.baseNode.traverse((o) => { if (o.isMesh) { meshes += 1; o.geometry.addEventListener('dispose', () => (freed += 1)); } });
  gun.dispose();
  assert.equal(freed, meshes);
  assert.deepEqual([n.baseNode, n.clipNode, n.boltNode, n.droppedMag].map((g) => g.children.length), [0, 0, 0, 0]);
});

test('the one on the rack is the same gun in metres on its own layer', () => {
  const prop = createLauncherProp(2);
  const box = new THREE.Box3().setFromObject(prop.group);
  assert.ok(box.max.z - box.min.z > 0.85 && box.max.z - box.min.z < 1.0);
  prop.group.traverse((o) => o.isMesh && assert.equal(o.layers.mask, 4));
  prop.dispose();
});
