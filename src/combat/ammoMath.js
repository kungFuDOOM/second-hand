/**
 * Pure ammo reserve, pool allocation, and pickup geometry helpers (zero Three.js / DOM deps).
 */

export const AMMO_DROP_TUNING = Object.freeze({
  poolSize: 12,
  smgAmount: 30,
  pistolAmount: 12,
  radius: 2.0, // horizontal auto-pickup distance (m)
  reachY: 1.5, // vertical tolerance, so elevated drops are not taken from below
  despawnSeconds: 60.0,
  hoverY: 0.38,
  bobHeight: 0.06,
  bobRate: 2.6,
  spinRate: 1.1,
});

/**
 * Adds SMG and pistol reserve ammunition, capped at each weapon's max reserve.
 * Returns per-weapon deltas so callers leave a box on the floor when both reserves are full.
 */
export function computeReserveAddition({
  smgReserve = 0,
  smgMaxReserve = 240,
  pistolReserve = 0,
  pistolMaxReserve = 96,
  addSmg = 0,
  addPistol = 0,
} = {}) {
  const curSmg = Math.max(0, Math.floor(Number(smgReserve) || 0));
  const curPistol = Math.max(0, Math.floor(Number(pistolReserve) || 0));
  const maxSmg = Math.max(0, Math.floor(Number(smgMaxReserve) || 0));
  const maxPistol = Math.max(0, Math.floor(Number(pistolMaxReserve) || 0));
  const reqSmg = Math.max(0, Math.floor(Number(addSmg) || 0));
  const reqPistol = Math.max(0, Math.floor(Number(addPistol) || 0));

  const smgNext = Math.min(maxSmg, curSmg + reqSmg);
  const pistolNext = Math.min(maxPistol, curPistol + reqPistol);
  const smgAdded = Math.max(0, smgNext - curSmg);
  const pistolAdded = Math.max(0, pistolNext - curPistol);

  return {
    smgNext,
    pistolNext,
    smgAdded,
    pistolAdded,
    total: smgAdded + pistolAdded,
  };
}

/**
 * Picks an inactive pool slot first, or recycles the oldest active slot (smallest `ttl`)
 * so the pool size stays fixed with zero mid-fight allocations.
 */
export function allocateAmmoPoolSlot(slots) {
  if (!Array.isArray(slots) || slots.length === 0) return null;
  let oldest = slots[0];
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (!s.active) return s;
    if (s.ttl < oldest.ttl) oldest = s;
  }
  return oldest;
}

/** True when `playerPos` is in the active timeline and within auto-pickup range of `drop`. */
export function shouldAutoPickupAmmo(playerPos, drop, activeTimeline, tuning = AMMO_DROP_TUNING) {
  if (!playerPos || !drop || !drop.active) return false;
  const tl = activeTimeline === 1 || activeTimeline === 'NOW' ? 1 : 0;
  if (drop.timeline !== tl) return false;
  if (Math.abs(playerPos.y - drop.y) > tuning.reachY) return false;
  const dx = playerPos.x - drop.x;
  const dz = playerPos.z - drop.z;
  return dx * dx + dz * dz <= tuning.radius * tuning.radius;
}
