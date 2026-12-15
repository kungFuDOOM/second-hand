import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseLocomotion, HIP_TURN_MAX } from './soldierLocomotion.js';

test('slow strafe walks with the hips turned toward travel', () => {
  const prev = {};
  const r = chooseLocomotion({ speed: 1.2, fwdSpeed: 0, rightSpeed: 1.2 }, prev);
  assert.equal(r.clip, 'Walk');
  assert.ok(r.hipTurn > 1 && r.hipTurn <= HIP_TURN_MAX);
  const l = chooseLocomotion({ speed: 1.2, fwdSpeed: 0.1, rightSpeed: -1.2 }, {});
  assert.ok(l.hipTurn < -1);
});

test('slow backpedal plays Walk reversed with square hips', () => {
  const r = chooseLocomotion({ speed: 1, fwdSpeed: -1, rightSpeed: 0 }, {});
  assert.equal(r.clip, 'Walk');
  assert.equal(r.reverse, true);
  assert.ok(Math.abs(r.hipTurn) < 1e-6);
});

test('fast moves use the directional runs with hysteresis', () => {
  const prev = {};
  assert.equal(chooseLocomotion({ speed: 3, fwdSpeed: 0, rightSpeed: 3 }, prev).clip, 'Run_Right');
  assert.equal(chooseLocomotion({ speed: 2.2, fwdSpeed: 0, rightSpeed: 2.2 }, prev).clip, 'Run_Right');
  assert.equal(chooseLocomotion({ speed: 2.0, fwdSpeed: 0, rightSpeed: 2.0 }, prev).clip, 'Walk');
  assert.equal(chooseLocomotion({ speed: 3, fwdSpeed: -3, rightSpeed: 0 }, {}).clip, 'Run_Back');
});
