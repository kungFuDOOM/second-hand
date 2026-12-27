import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EMITTER_TRAVEL, RECHARGE_SECONDS, createArcCarbine, createArcCarbineProp } from './arcCarbine.js';
import { ARC_TUNING } from '../combat/weapon.js';

const ctx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => ((o[k] = v), true) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };

const nodes = () => ({ baseNode: new THREE.Group(), clipNode: new THREE.Group(), boltNode: new THREE.Group() });
const run = (gun, seconds, reload = null) => { for (let i = 0; i < Math.round(seconds * 120); i++) gun.update(1 / 120, reload, 0); };

test('a shot empties the capacitors and throws the emitter back; both are ready for the next', () => {
  const gun = createArcCarbine(nodes());
  gun.reset();
  assert.equal(gun.getState().charge, 0, 'it comes up cold');
  run(gun, 0.7);
  assert.equal(gun.getState().charge, 1);
  gun.fire();
  gun.update(1 / 120);
  assert.ok(gun.getState().charge < 0.1 && gun.getState().emitter < -EMITTER_TRAVEL * 0.8);
  assert.ok(RECHARGE_SECONDS < ARC_TUNING.fireInterval);
  run(gun, ARC_TUNING.fireInterval);
  assert.equal(gun.getState().charge, 1);
  assert.ok(Math.abs(gun.getState().emitter) < 0.02);
  gun.dispose();
});

test('with the cell out it is dead, and it wakes with the new one', () => {
  const gun = createArcCarbine(nodes());
  run(gun, 1);
  run(gun, 0.4, 0.8);
  assert.ok(gun.getState().charge === 0 && gun.getState().emitter > 0.5);
  run(gun, 0.8, 1.2);
  assert.equal(gun.getState().charge, 1);
  gun.dispose();
});

test('the one in the rack is whole', () => {
  const m = new THREE.MeshStandardMaterial();
  const prop = createArcCarbineProp({ steel: m, carbon: m, trim: m, grip: m, ceramic: m, core: m, arc: m }, 2);
  const box = new THREE.Box3().setFromObject(prop.group);
  assert.ok(box.max.z > 0.6 && box.min.z < -0.3, 'the emitter is on it');
  prop.dispose();
});
