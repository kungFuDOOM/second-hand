/**
 * Tandem-2, slot 10: a survey gun with two barrels. Numbers and behaviour; the model loads through viewmodel.loadWeapon.
 * One pull fires both. Slug one is the gun's own shot. Slug two goes the same way in the same era, but while both eras
 * are open it bends to the nearest soldier of the other one within 6 degrees of the aim, if nothing stands between.
 */
const DEG = Math.PI / 180;
export const TANDEM = Object.freeze({
  damage: 44, headDamage: 96, range: 90,
  cone: 6 * DEG,
  /** Two reports, seconds apart. */
  gap: 0.018,
});
const CHEST = 1.18;
const HEAD = 1.62;

/**
 * Whom the second barrel takes: the nearest living soldier of `era` inside the cone who can be seen, or null.
 * @param q.origin, q.dir  the aim, `dir` of length 1
 * @param q.enemies        entities with { active, state, timeline, pos }
 * @param q.era            the era that is not the current one; null (one era only) finds nobody
 * @param q.clear          (origin, x, y, z) => is the line free in that era
 */
export function pickTandemTarget({ origin, dir, enemies, era, clear = null, cone = TANDEM.cone, range = TANDEM.range }, out = { x: 0, y: 0, z: 0, enemy: null, distance: 0, angle: 0 }) {
  out.enemy = null;
  if (era === null || era === undefined || !enemies) return null;
  const min = Math.cos(cone);
  let best = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.active || e.state === 'DEAD' || e.timeline !== era) continue;
    for (const h of [CHEST, HEAD]) {
      const dx = e.pos.x - origin.x;
      const dy = e.pos.y + h - origin.y;
      const dz = e.pos.z - origin.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 0.4 || d > range || d >= best) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
      if (dot < min) continue;
      if (clear && !clear(origin, e.pos.x, e.pos.y + h, e.pos.z)) continue;
      best = d;
      out.x = e.pos.x;
      out.y = e.pos.y + h;
      out.z = e.pos.z;
      out.enemy = e;
      out.distance = d;
      out.angle = Math.acos(Math.min(1, dot));
      break;
    }
  }
  return out.enemy ? out : null;
}

/**
 * What the level knows and the gun does not: the world of each era by itself (while both are open the active one is the
 * two together, and a wall of the near city must not stop a slug in the far one), and who shows the second slug.
 * { collision: { then, now }, aim() => { origin, dir }, onFire({ era, target, point }) }
 */
let link = null;
export function linkTandem(next) {
  link = next;
  return () => {
    if (link === next) link = null;
  };
}
export const worldOf = (era) => (link ? (era === 0 ? link.collision.then : link.collision.now) : null);

const _ray = { x: 0, y: 0, z: 0 };
const _pick = { x: 0, y: 0, z: 0, enemy: null, distance: 0, angle: 0 };
/** Nothing between the muzzle and (x, y, z) in the other era. */
export function clearIn(world, origin, x, y, z) {
  if (!world) return true;
  _ray.x = x - origin.x;
  _ray.y = y - origin.y;
  _ray.z = z - origin.z;
  const d = Math.hypot(_ray.x, _ray.y, _ray.z);
  if (d < 0.5) return true;
  _ray.x /= d;
  _ray.y /= d;
  _ray.z /= d;
  return !world.raycast(origin, _ray, d - 0.4);
}
/** The other era while both are open, else null. */
export const otherEra = (eras) => (eras && eras.length > 1 ? eras[1] : null);

/** Eye and aim of whoever fires, as vectors of the kind his position is made of. */
function aimOf(player) {
  const given = link?.aim?.();
  if (given) return given;
  const origin = player.pos.clone();
  origin.y += player.eyeHeight ?? 1.62;
  const [yaw, pitch] = [player.yaw, player.pitch ?? 0];
  return { origin, dir: player.pos.clone().set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)) };
}

/** The second barrel of one pull. Returns { era, target, struck }. */
export function fireSecondBarrel(ctx) {
  const { origin, dir } = aimOf(ctx.player);
  const eras = ctx.eras;
  const other = otherEra(eras);
  const target = pickTandemTarget({ origin, dir, enemies: ctx.enemies?.enemies, era: other, clear: (o, x, y, z) => clearIn(worldOf(other), o, x, y, z) }, _pick);
  const era = target ? other : eras[0];
  const aim = dir.clone();
  if (target) aim.set(target.x - origin.x, target.y - origin.y, target.z - origin.z).normalize();
  const world = worldOf(era);
  const { hit, category, door } = world ? ctx.castRay(aim, era, origin, TANDEM.range, world) : ctx.castRay(aim, era, origin, TANDEM.range);
  const soldier = category === 'enemy' || category === 'vehicle';
  const body = soldier ? hit.enemy : category === 'target' ? hit.target : null;
  const point = hit?.point ?? origin.clone().addScaledVector(aim, TANDEM.range);
  if (body) ctx.strike(body, soldier, hit.point, hit.normal, hit.isHead ? TANDEM.headDamage : TANDEM.damage, Boolean(hit.isHead), era);
  ctx.fx?.spawnShot?.({ hitPoint: point, hitNormal: hit?.normal ?? null, didHit: Boolean(hit), isTarget: Boolean(body), decal: !door, timeline: era, weapon: 'tandem', muzzle: false });
  link?.onFire?.({ era, target: target?.enemy ?? null, point });
  return { era, target: target?.enemy ?? null, struck: body };
}

/** Tandem-2, slot 10. */
export default {
  id: 'tandem',
  label: 'Tandem-2',
  tuning: {
    name: 'Tandem-2',
    auto: false,
    magSize: 14,
    maxReserve: 84,
    startReserve: 56,
    fireInterval: 0.42,
    maxRange: TANDEM.range,
    damage: TANDEM.damage,
    headDamage: TANDEM.headDamage,
    damageVariance: 0,
    fireBufferSeconds: 0.25,
    hipSpreadBase: 0.006,
    adsSpreadBase: 0.0008,
    adsSpreadModifier: 0.15,
    moveSpreadBonus: 0.008,
    sprintSpreadBonus: 0.02,
    airSpreadBonus: 0.018,
    bloomPerShotHip: 0.008,
    bloomPerShotAds: 0.002,
    maxBloom: 0.03,
    bloomRecoveryRate: 6,
    adsRecoilScale: 0.6,
    postPatternPitchMin: 0.024,
    postPatternPitchMax: 0.03,
    postPatternYawHalfCone: 0.005,
    camKickPitchHip: 0.026,
    camKickPitchAds: 0.015,
    camKickYawHip: 0.005,
    camKickYawAds: 0.0025,
    reloadSoundRate: 0.9,
  },
  feel: {
    kick: { back: 0.075, pitch: 0.12, lift: 0.006, yaw: 0.008, roll: 0.02, adsScale: 0.6, camPunch: 0.008, camRoll: 0.003, shakeRoll: 0.006, shakePos: 0.007 },
    shove: 0.5,
    hitStop: 0.03,
  },
  reloadSeconds: { tac: 2.2, empty: 2.7 },
  unlockNote: 'Survey gun. Two barrels: in Overlap the second one finds the other city.',
  muzzleFlashScale: 1.15,
  sound: 'carbine',
  behaviour: {
    onFire(ctx) {
      fireSecondBarrel(ctx);
    },
  },
};
