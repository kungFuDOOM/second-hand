import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../combat/testHarness.js';
import { LANCE_MUZZLE, createLance, createLanceProp } from './lance.js';

const nodes = () => ({ baseNode: new THREE.Group(), clipNode: new THREE.Group(), boltNode: new THREE.Group(), droppedMag: new THREE.Group() });
const run = (gun, seconds, reload = null) => { for (let i = 0; i < Math.round(seconds * 120); i++) gun.update(1 / 120, reload); };

test('the ceramic follows the cut up, and lets go of the heat slowly', () => {
  const gun = createLance(nodes());
  gun.reset();
  assert.equal(gun.materials.ceramic.emissiveIntensity, 0);
  gun.setBurn(true, 0.2, 1);
  run(gun, 1);
  const warm = gun.materials.ceramic.emissiveIntensity;
  gun.setBurn(true, 1, 0.5);
  run(gun, 1);
  const hot = gun.materials.ceramic.emissiveIntensity;
  assert.ok(hot > warm * 1.8 && warm > 0.1, `${warm} ${hot}`);
  gun.setBurn(false, 0, 0.5);
  run(gun, 0.4);
  assert.equal(gun.getState().jet, 0);
  assert.ok(gun.materials.ceramic.emissiveIntensity > 0.2, 'still glowing');
  run(gun, 6);
  assert.equal(gun.materials.ceramic.emissiveIntensity, 0);
  gun.dispose();
});

test('the gauge reads the canister, and drops to the pin while the bottles are off', () => {
  const gun = createLance(nodes());
  gun.setBurn(false, 0, 0.25);
  run(gun, 1.5);
  assert.ok(Math.abs(gun.getState().needle - 0.25) < 0.01);
  run(gun, 0.6, 0.8);
  assert.ok(gun.getState().needle < 0.02);
  gun.setBurn(false, 0, 1);
  run(gun, 1.5);
  assert.ok(gun.getState().needle > 0.98);
  gun.dispose();
});

test('hidden until it is dressed, whole, no NaN, and it takes everything with it when it goes', () => {
  const n = nodes();
  const gun = createLance(n);
  assert.ok(Object.values(gun.groups).every((g) => !g.visible));
  gun.setVisible(true);
  const box = new THREE.Box3().setFromObject(n.baseNode);
  assert.ok(Number.isFinite(box.min.x) && box.max.z > LANCE_MUZZLE[2] - 1 && box.min.z < -30);
  let freed = 0;
  let meshes = 0;
  // Names decide which gun owns a mesh in the dropped magazine (viewmodel.js).
  n.droppedMag.traverse((o) => o !== n.droppedMag && assert.match(o.name, /^vm-lance-/));
  n.baseNode.traverse((o) => {
    if (!o.isMesh) return;
    assert.ok(o.geometry.attributes.position.array.every(Number.isFinite), o.name);
    meshes += 1;
    o.geometry.addEventListener('dispose', () => (freed += 1));
  });
  gun.dispose();
  assert.equal(freed, meshes);
  assert.deepEqual([n.baseNode, n.clipNode, n.boltNode, n.droppedMag].map((g) => g.children.length), [0, 0, 0, 0]);
});

test('the one on the rack is the same gun in metres on its own layer', () => {
  const prop = createLanceProp(2);
  const box = new THREE.Box3().setFromObject(prop.group);
  assert.ok(box.max.z - box.min.z > 0.85 && box.max.z - box.min.z < 1.0);
  prop.group.traverse((o) => o.isMesh && assert.equal(o.layers.mask, 4));
  prop.dispose();
});
