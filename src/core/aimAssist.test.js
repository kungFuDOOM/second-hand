import test from 'node:test';
import assert from 'node:assert/strict';
import { AIM_ASSIST_TUNING, createAimAssistState, stepAimAssist } from './aimAssist.js';

const DEG = Math.PI / 180;
const dt = 1 / 60;

function run(state, frames, makeArgs) {
  const outs = [];
  for (let i = 0; i < frames; i++) outs.push({ ...stepAimAssist(state, makeArgs(i)) });
  return outs;
}

test('follows part of a target crossing the crosshair while the player steers', () => {
  const s = createAimAssistState();
  // Target drifts left at 20 deg/s, crosshair on it.
  const outs = run(s, 10, (i) => ({ dt, viewYaw: i * dt * 20 * DEG, viewPitch: 0, steering: true, best: { id: 'a', yaw: i * dt * 20 * DEG, pitch: 0, distance: 12 } }));
  const step = outs[5].yaw;
  assert.ok(step > 0, 'turns the same way as the target');
  assert.ok(Math.abs(step - dt * 20 * DEG * AIM_ASSIST_TUNING.trackHip) < 1e-6, 'hip tracking fraction');
});

test('never turns the view while the player is idle', () => {
  const s = createAimAssistState();
  const outs = run(s, 10, (i) => ({ dt, viewYaw: 0, viewPitch: 0, steering: false, best: { id: 'a', yaw: i * 0.002, pitch: 0, distance: 10 } }));
  assert.ok(outs.every((o) => o.yaw === 0 && o.pitch === 0));
});

test('lets go outside the cone and fades with distance', () => {
  const s = createAimAssistState();
  const far = run(s, 3, (i) => ({ dt, viewYaw: 0, viewPitch: 0, steering: true, best: { id: 'a', yaw: 10 * DEG + i * 0.002, pitch: 0, distance: 10 } }));
  assert.equal(far[2].yaw, 0);
  const s2 = createAimAssistState();
  const longShot = run(s2, 3, (i) => ({ dt, viewYaw: 0, viewPitch: 0, steering: true, best: { id: 'b', yaw: i * 0.002, pitch: 0, distance: 45 } }));
  assert.equal(longShot[2].yaw, 0);
});

test('switching target never jerks the view on the switch frame', () => {
  const s = createAimAssistState();
  stepAimAssist(s, { dt, viewYaw: 0, viewPitch: 0, steering: true, best: { id: 'a', yaw: 0, pitch: 0, distance: 10 } });
  const o = stepAimAssist(s, { dt, viewYaw: 0, viewPitch: 0, steering: true, best: { id: 'b', yaw: 2 * DEG, pitch: 0, distance: 10 } });
  assert.equal(o.yaw, 0);
});

test('ADS snap eases part of the offset over the aim in time, then stops', () => {
  const s = createAimAssistState();
  const off = 5 * DEG;
  let total = 0;
  for (let i = 0; i < 30; i++) {
    const o = stepAimAssist(s, { dt, viewYaw: total, viewPitch: 0, adsBlend: Math.min(1, i / 12), steering: false, adsPressed: i === 0, best: { id: 'a', yaw: off, pitch: 0, distance: 10 } });
    total += o.yaw;
  }
  assert.ok(Math.abs(total - off * AIM_ASSIST_TUNING.snapFraction) < 1e-4, `snapped ${total / DEG} deg`);
});

test('no candidate means no assist and resets the snap', () => {
  const s = createAimAssistState();
  stepAimAssist(s, { dt, viewYaw: 0, viewPitch: 0, adsPressed: true, best: { id: 'a', yaw: 3 * DEG, pitch: 0, distance: 10 } });
  const o = stepAimAssist(s, { dt, viewYaw: 0, viewPitch: 0, best: null });
  assert.equal(o.yaw, 0);
  assert.equal(s.snapTime, 0);
});
