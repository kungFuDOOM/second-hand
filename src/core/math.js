import * as THREE from 'three';

/**
 * Clamp a scalar value to [min, max].
 */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/**
 * Linear interpolation between a and b by t.
 */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Frame-rate-independent exponential smoothing from `current` toward `target`.
 * Higher `lambda` converges faster; `dt` is in seconds.
 */
export function damp(current, target, lambda, dt) {
  if (dt <= 0) return current;
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/**
 * Frame-rate-independent angular smoothing along the shortest arc (radians).
 */
export function dampAngle(current, target, lambda, dt) {
  if (dt <= 0) return current;
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-lambda * dt));
}

/**
 * Two-stage spring for tactile FPS kicks (recoil climb, shift punch, landing dip,
 * Escapement chassis jolt).
 *
 * Stage 1 (`impulse`) decays rapidly at `attackDecay`, injecting energy into
 * Stage 2 (`value`), which relaxes smoothly toward `target` at `settleRate`.
 * Because both stages use exact exponential integration, feel is identical at
 * 30, 60, 144, or 240 Hz.
 */
export class TwoStageSpring {
  constructor({
    attackDecay = 28,
    settleRate = 14,
    value = 0,
    target = 0,
  } = {}) {
    this.attackDecay = attackDecay;
    this.settleRate = settleRate;
    this.impulse = 0;
    this.value = value;
    this.target = target;
  }

  /**
   * Add an immediate kick to the fast attack stage.
   */
  kick(amount) {
    this.impulse += amount;
  }

  /**
   * Set the resting target value for the settle stage.
   */
  setTarget(target) {
    this.target = target;
  }

  /**
   * Advance both stages by `dt` seconds and return the current output value.
   */
  step(dt) {
    if (dt <= 0) return this.value;
    // Fast stage transfers impulse cleanly before decaying to zero.
    const nextImpulse = damp(this.impulse, 0, this.attackDecay, dt);
    const transferred = this.impulse - nextImpulse;
    this.impulse = nextImpulse;

    // Settle stage absorbs the transferred kick and relaxes back to target.
    this.value = damp(this.value + transferred, this.target, this.settleRate, dt);
    return this.value;
  }

  /**
   * Hard-reset spring state.
   */
  reset(value = 0, target = value) {
    this.impulse = 0;
    this.value = value;
    this.target = target;
  }
}

/**
 * Shared scratch math objects for zero-allocation hot paths.
 * Callers must not hold references across function boundaries or frames.
 */
export const scratch = {
  v2a: new THREE.Vector2(),
  v2b: new THREE.Vector2(),
  v3a: new THREE.Vector3(),
  v3b: new THREE.Vector3(),
  v3c: new THREE.Vector3(),
  v3d: new THREE.Vector3(),
  v3e: new THREE.Vector3(),
  q1: new THREE.Quaternion(),
  q2: new THREE.Quaternion(),
  e1: new THREE.Euler(0, 0, 0, 'YXZ'),
  m4a: new THREE.Matrix4(),
  m4b: new THREE.Matrix4(),
  c1: new THREE.Color(),
};
