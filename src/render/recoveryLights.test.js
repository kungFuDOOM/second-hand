import test from 'node:test';
import assert from 'node:assert/strict';
import { blackoutBlend, cutFill, emergencyGain, fitShadowBounds, lampGain, RECOVERY_NOW_LIGHTS, RECOVERY_THEN_LIGHTS } from './recoveryLights.js';
import { CORE, RECOVERY_ZONES, VESSEL } from '../world/recovery/layout.js';

const lum = (l) => l.intensity;

test('both eras light every zone with the four pooled lamps, and 2650 has an emergency set', () => {
  for (const zone of RECOVERY_ZONES) {
    assert.equal(RECOVERY_NOW_LIGHTS[zone].points.length, 4);
    assert.equal(RECOVERY_NOW_LIGHTS[zone].blackout.points.length, 4);
    assert.equal(RECOVERY_THEN_LIGHTS[zone].points.length, 4);
    assert.equal(RECOVERY_THEN_LIGHTS[zone].blackout, undefined, '2411 keeps its daylight');
  }
});

test('the vessel is the brightest lamp of the core', () => {
  const [vessel, ...rest] = RECOVERY_NOW_LIGHTS['l5-core'].points;
  assert.deepEqual([vessel.position[0], vessel.position[2]], [VESSEL.x, VESSEL.z]);
  assert.ok(rest.every((l) => lum(l) < lum(vessel) * 0.6));
});

test('a blackout: the lamps go, the strips come up, and the cut itself is the darkest moment', () => {
  assert.equal(lampGain(0), 1);
  assert.equal(emergencyGain(0), 0);
  assert.equal(lampGain(0.5), 0);
  assert.equal(emergencyGain(0.5), 0, 'nothing jumps when the slots change hands');
  assert.equal(emergencyGain(0.85), 1);
  assert.ok(emergencyGain(1) > 0 && emergencyGain(1) < 0.35);
  assert.equal(cutFill(0.85), 1);
  assert.ok(cutFill(1) > 0.3 && cutFill(1) < 0.7, 'an outline is left');
  assert.equal(blackoutBlend(0.6), 1);
});

test('the shadow frustum holds the whole room', () => {
  const offset = [0.8, 27, -5.4];
  const target = [(CORE.minX + CORE.maxX) / 2, 0, 0];
  const [l, r, t, b] = fitShadowBounds(CORE, target, offset);
  assert.ok(r - l > 2 * CORE.halfZ && t - b > 2 * CORE.halfZ);
  assert.ok([l, r, t, b].every(Number.isFinite));
});
