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
 * Chance that one enemy round hits: falls with distance, player speed and sliding, and climbs
 * the longer the shooter keeps the player in continuous sight.
 */
export function enemyHitChance({ distance, sightSeconds, speedRatio = 0, sliding = false }) {
  const t = ENEMY_FIRE_TUNING;
  const falloff = Math.max(0, distance - t.hitFalloffStart) * t.hitFalloffPerMeter;
  const base = clamp(t.hitChanceNear - falloff, 0.16, 0.78);
  const focus = lerp(t.hitFocusStart, t.hitFocusFull, clamp(sightSeconds / t.aimFocusSeconds, 0, 1));
  const speedFactor = lerp(1.0, 0.52, clamp(speedRatio, 0, 1));
  const slideFactor = sliding ? 0.42 : 1.0;
  return clamp(base * speedFactor * slideFactor * focus, 0.06, 0.85);
}
