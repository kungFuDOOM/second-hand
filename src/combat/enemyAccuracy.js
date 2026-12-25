import { clamp, lerp } from '../core/math.js';

/**
 * Enemy fire cadence, damage and hit chance. Kept free of rendering and level imports so
 * scripts/tools/enemy-fairness.mjs can run the exact same numbers and formula in plain node.
 * Spread into ENEMY_TUNING by enemies.js.
 */
export const ENEMY_FIRE_TUNING = Object.freeze({
  alertReactionDelay: 0.35,

  // Attack telegraph & burst fire
  telegraphDuration: 0.55,
  burstMinShots: 3,
  burstMaxShots: 5,
  burstShotInterval: 0.12,
  burstCooldownMin: 0.72,
  burstCooldownMax: 1.1,
  shotDamage: 5,

  // Hit chance against a player standing in the open
  hitChanceNear: 0.64,
  hitFalloffStart: 7.5, // metres
  hitFalloffPerMeter: 0.022,
  hitFocusStart: 0.25, // multiplier on first sight
  hitFocusFull: 0.93, // multiplier after aimFocusSeconds of continuous sight
  aimFocusSeconds: 4.5,
});

/**
 * Recovery Marksman: one heavy round after a long, visible lock-on, then a long pause. Distance costs
 * him little; breaking his line of sight during the lock cancels the shot, and moving fast halves it.
 */
export const MARKSMAN_FIRE_TUNING = Object.freeze({
  ...ENEMY_FIRE_TUNING,
  alertReactionDelay: 0.5,
  telegraphDuration: 1.25,
  burstMinShots: 1,
  burstMaxShots: 1,
  burstCooldownMin: 1.5,
  burstCooldownMax: 2.2,
  shotDamage: 30,
  hitChanceNear: 0.78,
  hitFalloffStart: 30,
  hitFalloffPerMeter: 0.01,
  hitFocusStart: 0.7,
  hitFocusFull: 1.0,
  aimFocusSeconds: 3.0,
});

/**
 * Width in metres of the aim laser at the muzzle, `t` (0 to 1) through the wind-up and `distance` metres
 * long. It swells, and blinks just before the first round. A marksman's never gets thinner than about a
 * pixel on screen, because at his range it is the only warning.
 */
export function laserWidth(t, distance, marksman = false) {
  const swell = 0.004 + 0.011 * t * t;
  const blink = t > 0.78 && Math.floor(t * 50) % 2 ? 0.35 : 1;
  return (marksman ? Math.max(swell * 1.7, Math.min(0.09, distance * (0.0022 + 0.0016 * t))) : swell) * blink;
}

/**
 * Chance that one enemy round hits: falls with distance, player speed and sliding, and climbs
 * the longer the shooter keeps the player in continuous sight.
 */
export function enemyHitChance({ distance, sightSeconds, speedRatio = 0, sliding = false, tuning: t = ENEMY_FIRE_TUNING }) {
  const falloff = Math.max(0, distance - t.hitFalloffStart) * t.hitFalloffPerMeter;
  const base = clamp(t.hitChanceNear - falloff, 0.16, 0.78);
  const focus = lerp(t.hitFocusStart, t.hitFocusFull, clamp(sightSeconds / t.aimFocusSeconds, 0, 1));
  const speedFactor = lerp(1.0, 0.52, clamp(speedRatio, 0, 1));
  const slideFactor = sliding ? 0.42 : 1.0;
  return clamp(base * speedFactor * slideFactor * focus, 0.06, 0.85);
}
