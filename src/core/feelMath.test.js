import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAMEPAD_TUNING,
  RECOIL_TUNING,
  shapeStick,
  computeTriggerState,
  stepRimBoost,
  stepHorizontalVelocity,
  applyExponentialFriction,
  stepAdsProgress,
  smoothstep01,
  applyRecoilPullDown,
  stepRecoilState,
  stepViewmodelSway,
} from './feelMath.js';
import { buildPerformanceLadder, DynamicResolutionGovernor } from './dynamicRes.js';

test('shapeStick applies radial deadzone and smooth nonlinear curve without allocations', () => {
  const out = { x: 99, y: 99 };
  const ret = shapeStick(0, 0, 0.14, 1.9, out);
  assert.equal(ret, out);
  assert.equal(out.x, 0);
  assert.equal(out.y, 0);

  shapeStick(0.08, 0.08, 0.14, 1.9, out);
  assert.equal(out.x, 0);
  assert.equal(out.y, 0);

  shapeStick(1, 0, 0.14, 1.9, out);
  assert.ok(Math.abs(out.x - 1) < 1e-9);
  assert.equal(out.y, 0);

  shapeStick(-1, 0, 0.14, 1.9, out);
  assert.ok(Math.abs(out.x + 1) < 1e-9);

  const low = shapeStick(0.25, 0, 0.14, 1.9, { x: 0, y: 0 }).x;
  const mid = shapeStick(0.55, 0, 0.14, 1.9, { x: 0, y: 0 }).x;
  const high = shapeStick(0.85, 0, 0.14, 1.9, { x: 0, y: 0 }).x;
  assert.ok(low > 0 && low < mid && mid < high && high < 1);
  // Power > 1 keeps inner stick gentler than linear for fine aim precision
  assert.ok(mid < 0.5);
});

test('computeTriggerState enforces hysteresis cleanly without chatter', () => {
  assert.equal(computeTriggerState(0.25, false), false);
  assert.equal(computeTriggerState(0.4, false), true);
  // Once pressed, stays active above releaseThreshold (0.2) and releases at/below 0.2
  assert.equal(computeTriggerState(0.25, true), true);
  assert.equal(computeTriggerState(0.15, true), false);
});

test('stepRimBoost ramps up near stick rim and resets immediately on release', () => {
  let boost = 0;
  for (let i = 0; i < 30; i++) {
    boost = stepRimBoost(boost, 0.96, 1 / 60);
  }
  assert.ok(boost > 0.7, `expected boost > 0.7 after 0.5s at rim, got ${boost}`);
  assert.ok(boost <= 1);

  // Inside rim resets immediately so 180 turns never feel floaty
  boost = stepRimBoost(boost, 0.3, 1 / 60);
  assert.equal(boost, 0);
});

test('stepHorizontalVelocity is frame-rate independent across 30/60/120 Hz', () => {
  function runAtHz(hz) {
    const dt = 1 / hz;
    const steps = Math.round(0.2 * hz); // exact: 6, 12, 24 steps
    const vel = { x: 0, z: 0 };
    for (let i = 0; i < steps; i++) {
      stepHorizontalVelocity(vel, 0, -7.6, 14.0, dt);
    }
    return Math.hypot(vel.x, vel.z);
  }

  const s30 = runAtHz(30);
  const s60 = runAtHz(60);
  const s120 = runAtHz(120);

  assert.ok(Math.abs(s30 - s60) < 1e-6, `30Hz (${s30}) vs 60Hz (${s60}) mismatch`);
  assert.ok(Math.abs(s60 - s120) < 1e-6, `60Hz (${s60}) vs 120Hz (${s120}) mismatch`);
});

test('applyExponentialFriction is frame-rate independent across 30/60/120 Hz', () => {
  function decayAtHz(hz) {
    const dt = 1 / hz;
    const steps = Math.round(0.2 * hz);
    const vel = { x: 8.0, z: -6.0 };
    for (let i = 0; i < steps; i++) {
      applyExponentialFriction(vel, 10.0, dt);
    }
    return Math.hypot(vel.x, vel.z);
  }

  const d30 = decayAtHz(30);
  const d60 = decayAtHz(60);
  const d120 = decayAtHz(120);

  assert.ok(Math.abs(d30 - d60) < 1e-6);
  assert.ok(Math.abs(d60 - d120) < 1e-6);
});

test('stepAdsProgress and smoothstep01 stay bounded and frame-rate consistent', () => {
  let a = 0;
  for (let i = 0; i < 6; i++) a = stepAdsProgress(a, true, 1 / 60, 0.2, 0.17);
  let b = 0;
  for (let i = 0; i < 12; i++) b = stepAdsProgress(b, true, 1 / 120, 0.2, 0.17);
  assert.ok(Math.abs(a - b) < 1e-6);
  assert.equal(smoothstep01(0), 0);
  assert.equal(smoothstep01(1), 1);
  assert.equal(smoothstep01(0.5), 0.5);
});

test('applyRecoilPullDown cancels active climb before pitching camera down', () => {
  const state = { kickP: 0.08, kickY: 0.02, recP: 0.08, recY: 0.02, sinceShot: 0 };
  // Partial pull-down absorbed completely by active recoil
  const rem1 = applyRecoilPullDown(0.03, state);
  assert.equal(rem1, 0);
  assert.ok(Math.abs(state.kickP - 0.05) < 1e-9);
  assert.ok(Math.abs(state.recP - 0.05) < 1e-9);

  // Larger pull-down cancels remaining recoil and passes excess to camera pitch
  const rem2 = applyRecoilPullDown(0.08, state);
  assert.equal(state.kickP, 0);
  assert.equal(state.recP, 0);
  assert.ok(Math.abs(rem2 - 0.03) < 1e-9);
});

test('stepRecoilState recovers slowly while spraying and snaps back after release', () => {
  const state = { kickP: 0.1, kickY: -0.04, recP: 0.1, recY: -0.04, sinceShot: 0 };
  // During active fire window (< fireInterval * 1.6), recoil holds mostly up
  stepRecoilState(state, 0.05, 0.1);
  assert.ok(state.kickP > 0.09);

  // After trigger release, kick and view chase cleanly back to 0 without oscillation
  for (let i = 0; i < 80; i++) {
    stepRecoilState(state, 1 / 60, 0.1);
  }
  assert.ok(Math.abs(state.kickP) < 1e-3);
  assert.ok(Math.abs(state.recP) < 1e-3);
  assert.ok(Math.abs(state.kickY) < 1e-3);
  assert.ok(Math.abs(state.recY) < 1e-3);
});

test('stepViewmodelSway clamps spikes and attenuates in ADS', () => {
  const hip = { x: 0, y: 0 };
  const ads = { x: 0, y: 0 };
  stepViewmodelSway(hip, 0.5, -0.5, 0, 1 / 60);
  stepViewmodelSway(ads, 0.5, -0.5, 1, 1 / 60);
  assert.ok(Math.abs(hip.x) <= 0.042);
  assert.ok(Math.abs(hip.y) <= 0.036);
  assert.ok(Math.abs(ads.x) < Math.abs(hip.x) * 0.25);
});

test('buildPerformanceLadder enforces mobile DPR cap, direct render, and baked shadows', () => {
  const mobile = buildPerformanceLadder({
    devicePixelRatio: 3.0,
    isMobile: true,
  });
  assert.ok(mobile.auto.length >= 3);
  for (const rung of mobile.auto) {
    assert.ok(rung.ratio <= 1.5, `expected mobile Auto DPR <= 1.5, got ${rung.ratio}`);
    assert.equal(rung.gtao, false);
    assert.equal(rung.bloom, false);
    assert.equal(rung.smaa, false);
    assert.equal(rung.directRender, true);
    assert.equal(rung.shadowEvery, 0);
  }
  assert.ok(mobile.auto[0].ratio > mobile.auto[mobile.auto.length - 1].ratio);
  assert.ok(mobile.high[0].ratio <= 1.75, `expected forced High mobile DPR <= 1.75, got ${mobile.high[0].ratio}`);
});

test('DynamicResolutionGovernor steps down on slow windows, ignores stalls, climbs back, and bans flapping', () => {
  let changes = 0;
  const gov = new DynamicResolutionGovernor({
    devicePixelRatio: 3.0,
    isMobile: true,
    onChange: () => {
      changes += 1;
    },
  });

  // Stall frame (>= 0.5s) must be completely ignored
  assert.equal(gov.adapt(0.9), false);
  assert.equal(gov.level, 0);

  // Settle (1.5s) + 2 slow windows (2 x 1.5s) at ~30fps (0.033s) -> step down
  for (let i = 0; i < 180; i++) gov.adapt(0.033);
  assert.ok(gov.level >= 1, `expected step down to >= 1, got ${gov.level}`);
  assert.ok(changes >= 1);

  const steppedLevel = gov.level;
  // Settle (1.5s) + 8s+ of sustained 60fps headroom (0.016s) -> climb back up 1 rung
  for (let i = 0; i < 800; i++) gov.adapt(0.016);
  assert.equal(gov.level, steppedLevel - 1);

  // Immediate regression within 15s probation -> steps back down and bans the higher rung
  for (let i = 0; i < 180; i++) gov.adapt(0.033);
  assert.equal(gov.level, steppedLevel);
  assert.ok(gov.getState().banned.includes(steppedLevel - 1));
});

test('DynamicResolutionGovernor starts software renderer on fast rung and skips adapt', () => {
  const swGov = new DynamicResolutionGovernor({
    devicePixelRatio: 1.0,
    isMobile: false,
    isSoftwareRenderer: true,
  });
  const initialLevel = swGov.level;
  assert.equal(swGov.rung.gtao, false);
  assert.equal(swGov.rung.bloom, false);

  for (let i = 0; i < 200; i++) {
    assert.equal(swGov.adapt(0.08), false);
  }
  assert.equal(swGov.level, initialLevel);
});

test('GAMEPAD_TUNING and RECOIL_TUNING expose expected constants', () => {
  assert.ok(GAMEPAD_TUNING.lookDeadzone > 0.08 && GAMEPAD_TUNING.lookDeadzone < 0.25);
  assert.ok(GAMEPAD_TUNING.moveDeadzone > 0.08 && GAMEPAD_TUNING.moveDeadzone < 0.25);
  assert.ok(GAMEPAD_TUNING.adsStickScale > 0.4 && GAMEPAD_TUNING.adsStickScale < 0.9);
  assert.ok(RECOIL_TUNING.recoverRestRate > RECOIL_TUNING.recoverActiveRate);
});
