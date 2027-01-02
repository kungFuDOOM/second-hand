import { clamp, damp, lerp } from './math.js';

/**
 * Pure frame-rate independent feel math shared by input, player, camera, and viewmodel.
 * Kept side-effect-free and allocation-free so it can be unit-tested directly under node:test
 * and called in hot 60-120 Hz loops without creating GC pressure on iOS Safari.
 */

export const GAMEPAD_TUNING = Object.freeze({
  moveDeadzone: 0.16,
  moveCurve: 1.15,
  lookDeadzone: 0.13,
  lookCurve: 1.9,
  rimThreshold: 0.92,
  rimRampRate: 2.5,
  rimBoostMax: 0.35,
  yawSpeed: 3.1,
  pitchSpeed: 2.1,
  triggerPress: 0.35,
  triggerRelease: 0.2,
  adsStickScale: 0.75,
});

export const RECOIL_TUNING = Object.freeze({
  restMultiplier: 1.6,
  recoverActiveRate: 1.1,
  recoverRestRate: 8.0,
  viewChaseRate: 28.0,
});

/**
 * BVS radial deadzone + exponential response curve mapped smoothly to the unit disc.
 * Writes directly into `out` to avoid per-frame object allocations.
 */
export function shapeStick(x, y, deadzone = 0.15, curve = 1.0, out = { x: 0, y: 0 }) {
  const m = Math.hypot(x, y);
  if (!(m > deadzone)) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const span = Math.max(0.05, 0.97 - deadzone);
  const norm = Math.min(1, (m - deadzone) / span);
  const curved = curve === 1.0 ? norm : Math.pow(norm, curve);
  const k = curved / m;
  out.x = clamp(x * k, -1, 1);
  out.y = clamp(y * k, -1, 1);
  return out;
}

/**
 * Hysteresis threshold for analog triggers (LT/RT) so Bluetooth controllers
 * never double-trigger or drop input when held near the midpoint.
 */
export function computeTriggerState(
  value,
  wasDown,
  pressThreshold = GAMEPAD_TUNING.triggerPress,
  releaseThreshold = GAMEPAD_TUNING.triggerRelease
) {
  const v = Number(value) || 0;
  return v > (wasDown ? releaseThreshold : pressThreshold);
}

/**
 * Ramps rim turn boost while the right stick is pegged horizontally (> 0.92)
 * and resets immediately on release so quick 180 turns feel crisp without float.
 */
export function stepRimBoost(currentBoost, stickLookX, dt) {
  if (Math.abs(stickLookX) > GAMEPAD_TUNING.rimThreshold) {
    return Math.min(1, currentBoost + Math.max(0, dt) * GAMEPAD_TUNING.rimRampRate);
  }
  return 0;
}

/**
 * Frame-rate independent exponential horizontal velocity step (matches BVS's `damp` tracking).
 * Produces identical velocity trajectories at 30 Hz, 60 Hz, 120 Hz, and 240 Hz.
 */
export function stepHorizontalVelocity(vel, wishX, wishZ, rate, dt) {
  if (dt <= 0) return vel;
  vel.x = damp(vel.x, wishX, rate, dt);
  vel.z = damp(vel.z, wishZ, rate, dt);
  if (wishX === 0 && wishZ === 0 && vel.x * vel.x + vel.z * vel.z < 1e-4) {
    vel.x = 0;
    vel.z = 0;
  }
  return vel;
}

/**
 * Ground movement: an exponential approach plus a constant push, `v' = -rate * v - crisp`, solved exactly so every
 * frame rate walks the same curve. The push is what ends it: a stop has no creeping tail and a start reaches full speed.
 * Setting off and turning back are quickest; the last stretch from a walk up to a sprint takes longer, so it has weight.
 */
export function stepGroundVelocity(vel, wishX, wishZ, dt, { startRate, sprintRate, stopRate, turnRate, crisp, walkSpeed }) {
  if (dt <= 0) return vel;
  const wish = Math.hypot(wishX, wishZ);
  const speed = Math.hypot(vel.x, vel.z);
  let rate = stopRate;
  if (wish > 1e-4) {
    const along = (vel.x * wishX + vel.z * wishZ) / wish;
    rate = along < -0.1 * speed ? turnRate : wish > walkSpeed && along >= walkSpeed * 0.98 ? sprintRate : startRate;
  }
  const dx = vel.x - wishX;
  const dz = vel.z - wishZ;
  const gap = Math.hypot(dx, dz);
  if (gap < 1e-6) return vel;
  const left = Math.max(0, (gap + crisp / rate) * Math.exp(-rate * dt) - crisp / rate);
  vel.x = wishX + (dx / gap) * left;
  vel.z = wishZ + (dz / gap) * left;
  return vel;
}

/**
 * Steering in the air: pushes toward the wished velocity but never past the speed the jump already had (or `control`,
 * for a jump from a standstill), so it bends and brakes a jump without making it longer.
 */
export function steerAir(vel, dirX, dirZ, amount, dt, { accel, control }) {
  if (dt <= 0 || amount <= 0) return vel;
  const before = Math.hypot(vel.x, vel.z);
  const limit = Math.max(before, control * amount);
  const along = vel.x * dirX + vel.z * dirZ;
  const want = control * amount;
  if (along < want) {
    const push = Math.min(accel * amount * dt, want - along);
    vel.x += dirX * push;
    vel.z += dirZ * push;
    const after = Math.hypot(vel.x, vel.z);
    if (after > limit) {
      vel.x *= limit / after;
      vel.z *= limit / after;
    }
  }
  return vel;
}

/** Metres between footfalls: short and careful crouched, long in a sprint. Cadence is speed over this. */
export function strideLength(speed) {
  return clamp(0.95 + speed * 0.19, 1.1, 2.65);
}

/** Gain on a touch look drag by finger speed (CSS px/s): slow is finer than 1:1 for aiming, a flick turns further. */
export function touchLookAccel(speed) {
  return speed < 320 ? lerp(0.78, 1, smoothstep01(speed / 320)) : lerp(1, 1.6, smoothstep01((speed - 320) / 1700));
}

/**
 * Frame-rate independent exponential speed decay (used for slide friction ramp).
 */
export function applyExponentialFriction(vel, friction, dt) {
  if (dt <= 0 || friction <= 0) return vel;
  const factor = Math.exp(-friction * dt);
  vel.x *= factor;
  vel.z *= factor;
  if (vel.x * vel.x + vel.z * vel.z < 1e-4) {
    vel.x = 0;
    vel.z = 0;
  }
  return vel;
}

/**
 * Smoothstep ADS blend curve (0.20 s into sights, 0.17 s back to hip, matching BVS).
 */
export function stepAdsProgress(adsT, aiming, dt, inTime = 0.2, outTime = 0.17) {
  if (dt <= 0) return adsT;
  const delta = aiming ? dt / inTime : -dt / outTime;
  return clamp(adsT + delta, 0, 1);
}

export function smoothstep01(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * BVS recoil pull-down compensation: pulling down (`dy > 0`) cancels active upward
 * recoil (`kickP` and `recP`) before pitching the camera downward, preventing recovery
 * from overshooting below the player's aim point.
 * Returns the remaining `dy` to apply to player pitch.
 */
export function applyRecoilPullDown(dy, state) {
  if (dy > 0 && state.kickP > 0) {
    const activeView = state.recP > 0 ? state.recP : 0;
    const used = Math.min(dy, state.kickP, activeView);
    if (used > 0) {
      state.kickP -= used;
      state.recP -= used;
      return dy - used;
    }
  }
  return dy;
}

/**
 * BVS dual-rate recoil recovery: slow recovery while spraying, crisp snap-back
 * once the trigger is released (`sinceShot > fireInterval * 1.6`).
 */
export function stepRecoilState(state, dt, fireInterval = 0.1) {
  if (dt <= 0) return state;
  state.sinceShot += dt;
  const resting = state.sinceShot > fireInterval * RECOIL_TUNING.restMultiplier;
  const targetRate = resting ? RECOIL_TUNING.recoverRestRate : RECOIL_TUNING.recoverActiveRate;
  state.kickP = damp(state.kickP, 0, targetRate, dt);
  state.kickY = damp(state.kickY, 0, targetRate, dt);
  state.recP = damp(state.recP, state.kickP, RECOIL_TUNING.viewChaseRate, dt);
  state.recY = damp(state.recY, state.kickY, RECOIL_TUNING.viewChaseRate, dt);
  if (Math.abs(state.kickP) < 1e-6 && Math.abs(state.recP) < 1e-6) {
    state.kickP = 0;
    state.recP = 0;
  }
  if (Math.abs(state.kickY) < 1e-6 && Math.abs(state.recY) < 1e-6) {
    state.kickY = 0;
    state.recY = 0;
  }
  return state;
}

/**
 * Frame-rate independent viewmodel look sway (replaces jittery `lookDelta / dt` division).
 * Directly damps clamped look deltas so 60<->120 Hz ProMotion jitter never twitches the weapon.
 */
export function stepViewmodelSway(swayState, lookX, lookY, adsBlend, dt, { maxX = 0.042, maxY = 0.036, gain = 1.15, rate = 11 } = {}) {
  if (dt <= 0) return swayState;
  const free = lerp(1.0, 0.18, clamp(adsBlend, 0, 1));
  const targetX = clamp(-lookX * gain, -maxX, maxX) * free;
  const targetY = clamp(lookY * gain, -maxY, maxY) * free;
  swayState.x = damp(swayState.x, targetX, rate, dt);
  swayState.y = damp(swayState.y, targetY, rate, dt);
  return swayState;
}
