import test from 'node:test';
import assert from 'node:assert/strict';
import { approachVelocity, turnToward, pickStrafeSign, MAX_TURN_RATE } from './soldierMotion.js';

const DT = 1 / 60;

test('speed changes have weight: acceleration is capped and reaches the wanted speed', () => {
  const v = { x: 0, z: 0 };
  let last = 0;
  for (let i = 0; i < 90; i++) {
    approachVelocity(v, 0, 3.85, 8, 13, DT);
    assert.ok(v.z - last <= 13 * DT + 1e-9);
    last = v.z;
  }
  assert.ok(Math.abs(v.z - 3.85) < 0.05);
});

test('turns wind up, stay under the rate cap, take the short way and settle without overshoot', () => {
  const t = { yaw: 3.0, rate: 0 };
  const target = -2.0; // 1.28 rad away across the wrap
  let last = t.yaw;
  let first = null;
  let peak = 0;
  for (let i = 0; i < 90; i++) {
    turnToward(t, target, 9, DT);
    const d = Math.atan2(Math.sin(t.yaw - last), Math.cos(t.yaw - last));
    assert.ok(d >= -1e-6, 'never turns back');
    first ??= d;
    peak = Math.max(peak, d);
    last = t.yaw;
  }
  assert.ok(first < peak * 0.6, 'starts slower than it peaks');
  assert.ok(peak / DT <= MAX_TURN_RATE + 1e-6);
  assert.ok(Math.abs(t.yaw - target) < 0.01);
});

test('squad mates strafe apart around their target', () => {
  const target = { x: 0, z: 0 };
  const a = { x: 0.5, z: 10 };
  const b = { x: -0.5, z: 10 };
  const step = (p, sign) => {
    const yaw = Math.atan2(target.x - p.x, target.z - p.z);
    return { x: p.x + Math.cos(yaw) * sign, z: p.z - Math.sin(yaw) * sign };
  };
  const a2 = step(a, pickStrafeSign(a, target, [b], 1));
  const b2 = step(b, pickStrafeSign(b, target, [a], 1));
  assert.ok(a2.x - b2.x > 2.5, 'the gap opens');
  assert.equal(pickStrafeSign(a, target, [], -1), -1);
});
