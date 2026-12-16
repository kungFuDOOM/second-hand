import { clamp, lerp } from './math.js';

/**
 * Controller and touch aim assist, on top of the stick aim slowdown.
 *
 * Tracking: while the player is steering (stick, move or touch look) and a live enemy sits close to
 * the crosshair, the view follows part of that enemy's angular motion, so strafing past a soldier or
 * tracking one that runs keeps the crosshair on him. It never turns the view on its own while the
 * player is idle, and it lets go as soon as the crosshair leaves the cone.
 *
 * ADS snap: pulling the aim trigger with an enemy just off the crosshair eases part of the way onto
 * him over the aim in time.
 *
 * Pure angle math; the caller supplies candidates (yaw, pitch, distance) and does the line of sight.
 */
export const AIM_ASSIST_TUNING = Object.freeze({
  coneHipRad: (4.5 * Math.PI) / 180,
  coneAdsRad: (6.5 * Math.PI) / 180,
  fullInsideRad: (1.4 * Math.PI) / 180,
  trackHip: 0.38,
  trackAds: 0.55,
  pitchScale: 0.6,
  maxDistance: 40,
  falloffStart: 26,
  maxStepRad: 0.05, // per frame cap, so a teleport or target swap never jerks the view
  snapConeRad: (8 * Math.PI) / 180,
  snapFraction: 0.45,
  snapTime: 0.18,
  touchScale: 0.6,
});

export function wrapPi(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

export function createAimAssistState() {
  return {
    targetId: null,
    lastYaw: 0,
    lastPitch: 0,
    snapLeftYaw: 0,
    snapLeftPitch: 0,
    snapTime: 0,
    out: { yaw: 0, pitch: 0, targetId: null, weight: 0 },
  };
}

/**
 * One step. `best` is the chosen candidate ({ id, yaw, pitch, distance }) or null, where yaw and pitch
 * are the view angles that would put the crosshair on it (player yaw convention: + turns left).
 * Returns state.out with the yaw and pitch to add this frame.
 */
export function stepAimAssist(state, { dt, viewYaw, viewPitch, adsBlend = 0, steering = false, adsPressed = false, scale = 1, best = null }) {
  const t = AIM_ASSIST_TUNING;
  const out = state.out;
  out.yaw = 0;
  out.pitch = 0;
  out.weight = 0;
  out.targetId = best ? best.id : null;
  if (!best || !(dt > 0) || scale <= 0) {
    state.targetId = null;
    state.snapTime = 0;
    return out;
  }

  const offYaw = wrapPi(best.yaw - viewYaw);
  const offPitch = best.pitch - viewPitch;
  const off = Math.hypot(offYaw, offPitch);
  const cone = lerp(t.coneHipRad, t.coneAdsRad, clamp(adsBlend, 0, 1));
  const sameTarget = state.targetId === best.id;

  // ADS snap: starts on the aim press, eases a fraction of the offset over the aim in time.
  if (adsPressed && off < t.snapConeRad && off > t.fullInsideRad * 0.5) {
    state.snapLeftYaw = offYaw * t.snapFraction * scale;
    state.snapLeftPitch = offPitch * t.snapFraction * scale;
    state.snapTime = t.snapTime;
  }

  let weight = 0;
  if (off < cone) {
    weight = off <= t.fullInsideRad ? 1 : 1 - (off - t.fullInsideRad) / (cone - t.fullInsideRad);
    const d = best.distance;
    if (d > t.falloffStart) weight *= clamp(1 - (d - t.falloffStart) / (t.maxDistance - t.falloffStart), 0, 1);
  }

  if (sameTarget && steering && weight > 0) {
    const strength = lerp(t.trackHip, t.trackAds, clamp(adsBlend, 0, 1)) * weight * scale;
    out.yaw = clamp(wrapPi(best.yaw - state.lastYaw) * strength, -t.maxStepRad, t.maxStepRad);
    out.pitch = clamp((best.pitch - state.lastPitch) * strength * t.pitchScale, -t.maxStepRad, t.maxStepRad);
  }

  if (state.snapTime > 0) {
    const k = Math.min(1, dt / state.snapTime);
    const sy = state.snapLeftYaw * k;
    const sp = state.snapLeftPitch * k;
    out.yaw += sy;
    out.pitch += sp;
    state.snapLeftYaw -= sy;
    state.snapLeftPitch -= sp;
    state.snapTime = Math.max(0, state.snapTime - dt);
  }

  out.weight = weight;
  state.targetId = best.id;
  state.lastYaw = best.yaw;
  state.lastPitch = best.pitch;
  return out;
}
