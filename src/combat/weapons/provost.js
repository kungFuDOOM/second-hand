/**
 * Provost-11, slot 9: the officer's sidearm. Eight heavy rounds, one press each, a climb that settles before the next.
 * Numbers only, no three.js: the model loads through viewmodel.loadWeapon.
 *
 * It rewards standing still. Aimed and at rest it is exact (`adsSpreadModifier` 0, all of the cone is movement and bloom),
 * and the first shot after a full brace staggers whoever it hits.
 */
const FULL_BRACE = 0.97;
const STAGGER_SHOVE = 0.24; // metres
const brace = { ready: false, armed: true };

const behaviour = Object.freeze({
  /** The shot that hits is judged before onFire lets go of the brace. */
  onHit({ ray, player, events }, result) {
    if (!brace.ready || !result?.hit) return;
    const body = ray?.enemy;
    if (body && !result.killed && player?.pos) {
      const [dx, dz] = [body.pos.x - player.pos.x, body.pos.z - player.pos.z];
      const d = Math.hypot(dx, dz) || 1;
      body.carry?.((dx / d) * STAGGER_SHOVE, 0, (dz / d) * STAGGER_SHOVE);
    }
    events?.emit?.('provostBraced', { killed: Boolean(result.killed), id: body?.id ?? null });
  },
  onFire() {
    brace.ready = false;
  },
  onTick({ player }) {
    const k = player?.braceBlend ?? 0;
    if (k < 0.5) {
      brace.ready = false;
      brace.armed = true; // he has moved: the next brace counts again
    } else if (k >= FULL_BRACE && brace.armed) {
      brace.ready = true;
      brace.armed = false;
    }
  },
});

export default {
  id: 'provost',
  label: 'Provost-11',
  tuning: {
    name: 'Provost-11',
    auto: false,
    magSize: 8,
    maxReserve: 56,
    dropAmount: 8,
    fireInterval: 0.32,
    fireBufferSeconds: 0.25,
    maxRange: 110,
    damage: 62,
    headDamage: 150,
    damageVariance: 0.04,
    falloffStart: 25,
    falloffEnd: 60,
    falloffMin: 0.7,
    hipSpreadBase: 0.0075,
    adsSpreadBase: 0,
    adsSpreadModifier: 0,
    moveSpreadBonus: 0.011,
    sprintSpreadBonus: 0.024,
    airSpreadBonus: 0.022,
    bloomPerShotHip: 0.012,
    bloomPerShotAds: 0.0045,
    maxBloom: 0.03,
    bloomRecoveryRate: 9,
    adsRecoilScale: 0.66,
    postPatternPitchMin: 0.034,
    postPatternPitchMax: 0.039,
    postPatternYawHalfCone: 0.006,
    camKickPitchHip: 0.03,
    camKickPitchAds: 0.02,
    camKickYawHip: 0.006,
    camKickYawAds: 0.003,
    reloadSoundRate: 0.86,
  },
  feel: {
    kick: { back: 0.075, pitch: 0.17, lift: 0.009, yaw: 0.014, roll: 0.03, adsScale: 0.62, camPunch: 0.009, camRoll: 0.005, shakeRoll: 0.007, shakePos: 0.006 },
    shove: 0.5,
    hitStop: 0.035,
  },
  reloadSeconds: { tac: 2.0, empty: 2.5 },
  unlockNote: 'Service pistol. Stand still and aim: the first shot goes where you look.',
  muzzleFlashScale: 1.25,
  sound: 'pistol',
  behaviour,
};
