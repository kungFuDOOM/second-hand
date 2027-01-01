/**
 * Palisade-60, slot 11: a company machine gun taken off its mount. Numbers and behaviour; the model loads through
 * viewmodel.loadWeapon. What sets it apart is suppression: rounds that pass close by keep a man down.
 */
export const SUPPRESSION = Object.freeze({
  radius: 1.2, // metres from the line of a round
  need: 0.4, // seconds of fire close by
  memory: 0.7, // seconds without a round before it is forgotten
  hold: 1.5, // seconds he stays down
  heavy: 0.3, // a man in plate only loses his stride
  reach: 70,
});
const CHEST = 1.1;
/** Colonels are not impressed. */
const DEAF = new Set(['l10-garrick']);

/** How near the line from `origin` along `dir` (length 1) passes to a man, or Infinity when he is behind it or beyond `range`. */
export function missDistance(origin, dir, pos, range = SUPPRESSION.reach) {
  const x = pos.x - origin.x;
  const y = pos.y + CHEST - origin.y;
  const z = pos.z - origin.z;
  const along = x * dir.x + y * dir.y + z * dir.z;
  if (along < 0.5 || along > range + 1) return Infinity;
  return Math.hypot(x - dir.x * along, y - dir.y * along, z - dir.z * along);
}

/** Counts the rounds that go past each soldier. */
export function createSuppression({ interval = 0.1, t = SUPPRESSION } = {}) {
  const marks = new WeakMap();
  let clock = 0;
  return {
    tick(dt) {
      clock += dt;
    },
    /** One round. `range` is how far it flew. Returns how many went down because of it. */
    round({ origin, dir, enemies, eras, range = t.reach }) {
      let n = 0;
      for (const e of enemies ?? []) {
        if (!e.active || e.state === 'DEAD' || !eras.includes(e.timeline) || DEAF.has(e.role)) continue;
        if (missDistance(origin, dir, e.pos, range) > t.radius) continue;
        let m = marks.get(e);
        if (!m) marks.set(e, (m = { sum: 0, last: -Infinity, until: -Infinity }));
        m.sum = clock - m.last > t.memory ? interval : m.sum + interval;
        m.last = clock;
        if (m.sum < t.need - 1e-6 || clock < m.until) continue;
        const seconds = (e.armored ?? e.getState?.().armored) ? t.heavy : t.hold;
        m.until = clock + seconds;
        m.sum = 0;
        e.stagger?.(seconds);
        n += 1;
      }
      return n;
    },
  };
}

const suppression = createSuppression();
/** Eye and aim of whoever fires, as plain numbers. */
const _origin = { x: 0, y: 0, z: 0 };
const _dir = { x: 0, y: 0, z: 0 };
function aimOf(player) {
  const [yaw, pitch] = [player.yaw, player.pitch ?? 0];
  _origin.x = player.pos.x;
  _origin.y = player.pos.y + (player.eyeHeight ?? 1.62);
  _origin.z = player.pos.z;
  _dir.x = -Math.sin(yaw) * Math.cos(pitch);
  _dir.y = Math.sin(pitch);
  _dir.z = -Math.cos(yaw) * Math.cos(pitch);
}

export default {
  id: 'palisade',
  label: 'Palisade-60',
  tuning: {
    name: 'Palisade-60',
    auto: true,
    magSize: 120,
    maxReserve: 360,
    startReserve: 240,
    fireInterval: 0.1,
    maxRange: 90,
    damage: 30,
    headDamage: 60,
    damageVariance: 0.06,
    fireBufferSeconds: 0.25,
    hipSpreadBase: 0.014,
    adsSpreadBase: 0.0035,
    adsSpreadModifier: 0.3,
    moveSpreadBonus: 0.012,
    sprintSpreadBonus: 0.024,
    airSpreadBonus: 0.02,
    bloomPerShotHip: 0.0012,
    bloomPerShotAds: 0.0005,
    maxBloom: 0.012,
    bloomRecoveryRate: 8,
    adsRecoilScale: 0.5,
    // A steady push and next to no climb.
    postPatternPitchMin: 0.003,
    postPatternPitchMax: 0.0045,
    postPatternYawHalfCone: 0.003,
    camKickPitchHip: 0.005,
    camKickPitchAds: 0.003,
    camKickYawHip: 0.0025,
    camKickYawAds: 0.0014,
    reloadSoundRate: 0.62,
  },
  feel: {
    kick: { back: 0.034, pitch: 0.014, lift: 0.001, yaw: 0.007, roll: 0.014, adsScale: 0.7, camPunch: 0.0024, camRoll: 0.0016, shakeRoll: 0.003, shakePos: 0.0036 },
    shove: 0.24,
    hitStop: 0.016,
  },
  reloadSeconds: { tac: 4.2, empty: 4.2 },
  unlockNote: 'Company machine gun. Rounds close by keep them down.',
  muzzleFlashScale: 1.3,
  sound: 'carbine',
  behaviour: {
    onFire(ctx) {
      aimOf(ctx.player);
      suppression.round({ origin: _origin, dir: _dir, enemies: ctx.enemies?.enemies, eras: ctx.eras ?? [0, 1], range: ctx.ray?.distance ?? SUPPRESSION.reach });
    },
    onTick(ctx, dt) {
      suppression.tick(dt);
    },
  },
};
