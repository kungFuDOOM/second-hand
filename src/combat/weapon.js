import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.js';
import { PLAYER_TUNING } from '../player/player.js';
import { FEEL } from '../viewmodel/feelConfig.js';
import { computeReserveAddition } from './ammoMath.js';
import { STARTERS, WEAPON_ORDER, normalizeUnlocks, cycleWeapon, lastWeapon, damageFalloff, pelletPattern } from './arsenal.js';

/**
 * Explicit weapon state machine states (modeled after GASShooter state separation).
 */
export const WEAPON_STATES = Object.freeze({
  IDLE: 'IDLE',
  FIRING: 'FIRING',
  RELOADING: 'RELOADING',
  SPRINT_LOCK: 'SPRINT_LOCK',
  EQUIP: 'EQUIP',
});

/**
 * Sexton-45 submachine gun tuning (PLAN.md section 3 & U7 spec).
 */
export const WEAPON_TUNING = Object.freeze({
  name: 'Sexton-45',
  auto: true,
  reloadSoundRate: 1,
  magSize: 30,
  maxReserve: 240,
  fireInterval: 0.098, // ~612 RPM full auto
  maxRange: 120,
  // Damage model ported from the BVS rifle: body 25, head 56, each roll varies by 8 percent.
  damage: 25,
  headDamage: 56,
  damageVariance: 0.08,
  fireBufferSeconds: 0.25, // a trigger press during cooldown still fires as soon as it ends

  // Spread cone half-angle (radians): baseSpread * adsModifier + movement + bloom.
  hipSpreadBase: 0.008,
  adsSpreadBase: 0.0016,
  adsSpreadModifier: 0.2, // 0.008 * 0.2 = 0.0016
  moveSpreadBonus: 0.009,
  sprintSpreadBonus: 0.018,
  airSpreadBonus: 0.016,
  bloomPerShotHip: 0.0038,
  bloomPerShotAds: 0.0012,
  maxBloom: 0.044,
  bloomRecoveryRate: 7.5,

  // Camera recoil scaling in ADS and post-pattern cone bounds.
  adsRecoilScale: 0.54,
  postPatternPitchMin: 0.0105,
  postPatternPitchMax: 0.0135,
  postPatternYawHalfCone: 0.0042,

  // Legacy-compatible reference magnitudes for hip/ADS camera recoil.
  camKickPitchHip: 0.012,
  camKickPitchAds: 0.0065,
  camKickYawHip: 0.0045,
  camKickYawAds: 0.0022,
});

/**
 * Verger-9 pistol sidearm: semi-auto, about 40% of the SMG's damage per second.
 * Shared fields mean the same as in WEAPON_TUNING.
 */
export const PISTOL_TUNING = Object.freeze({
  ...WEAPON_TUNING,
  name: 'Verger-9',
  auto: false,
  magSize: 12,
  maxReserve: 96,
  fireInterval: 0.17,
  damage: 18,
  headDamage: 40,
  fireBufferSeconds: 0.15,
  reloadSoundRate: 1.15,

  hipSpreadBase: 0.009,
  bloomPerShotHip: 0.009,
  bloomPerShotAds: 0.003,

  adsRecoilScale: 0.6,
  postPatternPitchMin: 0.015,
  postPatternPitchMax: 0.019,
  postPatternYawHalfCone: 0.005,
});

/**
 * Tollgate-12 breaching shotgun (found in The Scrubber Halls): nine pellets, one shell at a time. A blast
 * that lands squarely inside 6 m puts an unarmoured trooper down; past 20 m it barely stings.
 */
export const SHOTGUN_TUNING = Object.freeze({
  ...WEAPON_TUNING,
  name: 'Tollgate-12',
  auto: false,
  pellets: 9,
  shellReload: true,
  dropAmount: 4,
  magSize: 6,
  maxReserve: 36,
  fireInterval: 0.74,
  maxRange: 60,
  damage: 14, // per pellet
  headDamage: 21,
  falloffStart: 6,
  falloffEnd: 20,
  falloffMin: 0.22,
  fireBufferSeconds: 0.3,

  // The cone is the pellet cloud itself, so aiming tightens it but never makes it a rifle.
  hipSpreadBase: 0.056,
  adsSpreadModifier: 0.68,
  moveSpreadBonus: 0.006,
  bloomPerShotHip: 0,
  bloomPerShotAds: 0,

  adsRecoilScale: 0.7,
  postPatternPitchMin: 0.052,
  postPatternPitchMax: 0.062,
  postPatternYawHalfCone: 0.012,
});

/**
 * Meridian DMR (found in The Spine): semi-auto marksman carbine. Two body shots or one head shot drop an
 * unarmoured trooper; it is close to exact when aimed and loose from the hip.
 */
export const CARBINE_TUNING = Object.freeze({
  ...WEAPON_TUNING,
  name: 'Meridian DMR',
  auto: false,
  dropAmount: 10,
  magSize: 15,
  maxReserve: 90,
  fireInterval: 0.21,
  maxRange: 200,
  damage: 56,
  headDamage: 154,
  damageVariance: 0.05,
  fireBufferSeconds: 0.18,

  hipSpreadBase: 0.015,
  adsSpreadModifier: 0.02,
  moveSpreadBonus: 0.012,
  bloomPerShotHip: 0.011,
  bloomPerShotAds: 0.0009,

  adsRecoilScale: 0.62,
  postPatternPitchMin: 0.022,
  postPatternPitchMax: 0.026,
  postPatternYawHalfCone: 0.005,
});

/**
 * Halden R-6 rail rifle (found in Old Harbour): a press charges the capacitors, then three rails go out
 * together. Slow and heavy: one burst on target drops a trooper, two a man in plate.
 */
export const RAIL_TUNING = Object.freeze({
  ...WEAPON_TUNING,
  name: 'Halden R-6',
  auto: false,
  dropAmount: 6,
  magSize: 18,
  maxReserve: 90,
  startReserve: 54,
  fireInterval: 0.58, // from the last rail of a burst to the next charge
  burst: Object.freeze({ count: 3, charge: 0.17, interval: 0.07 }),
  maxRange: 160,
  damage: 54,
  headDamage: 118,
  fireBufferSeconds: 0.3,
  reloadSoundRate: 0.78,

  hipSpreadBase: 0.0105,
  moveSpreadBonus: 0.012,
  bloomPerShotHip: 0.004,
  bloomPerShotAds: 0.0008,

  adsRecoilScale: 0.6,
  postPatternPitchMin: 0.016,
  postPatternPitchMax: 0.02,
  postPatternYawHalfCone: 0.0045,
});

/**
 * Kestrel-9 heavy arc carbine (level 5): slow automatic fire that hits like a rifle and jumps from the man it
 * hits to the next one standing close. Locked until it is taken out of its rack.
 */
export const ARC_TUNING = Object.freeze({
  ...WEAPON_TUNING,
  name: 'Kestrel-9',
  magSize: 24,
  maxReserve: 120,
  startReserve: 72,
  dropAmount: 8, // rounds in every ammo drop once the carbine is owned
  fireInterval: 0.172, // about 350 RPM
  maxRange: 140,
  damage: 46,
  headDamage: 104,
  fireBufferSeconds: 0.25,
  reloadSoundRate: 0.86,
  chain: Object.freeze({ radius: 3.4, share: 0.45 }), // the arc's second jump

  hipSpreadBase: 0.0092,
  bloomPerShotHip: 0.0052,
  bloomPerShotAds: 0.0014,

  adsRecoilScale: 0.56,
  postPatternPitchMin: 0.0145,
  postPatternPitchMax: 0.018,
  postPatternYawHalfCone: 0.0052,
});

export const WEAPONS = Object.freeze({
  smg: WEAPON_TUNING,
  pistol: PISTOL_TUNING,
  shotgun: SHOTGUN_TUNING,
  carbine: CARBINE_TUNING,
  rail: RAIL_TUNING,
  arc: ARC_TUNING,
});

/** Weapon switch: put one gun away, bring the other up (seconds). */
export const SWITCH_TIMES = Object.freeze({ holster: 0.18, draw: 0.3 });

/**
 * Fixed, learnable 10-shot recoil pattern for the Sexton-45 (radians at hip fire):
 * Mostly upward climb (+pitch) with a slight rightward drift (-yaw) for shots 1-5,
 * transitioning smoothly into a slight leftward drift (+yaw) for shots 6-10.
 * Scaled down in ADS via `adsRecoilScale`.
 */
export const RECOIL_PATTERN = Object.freeze([
  Object.freeze({ pitch: 0.0110, yaw: -0.0012 }),
  Object.freeze({ pitch: 0.0118, yaw: -0.0022 }),
  Object.freeze({ pitch: 0.0124, yaw: -0.0030 }),
  Object.freeze({ pitch: 0.0128, yaw: -0.0034 }),
  Object.freeze({ pitch: 0.0126, yaw: -0.0020 }),
  Object.freeze({ pitch: 0.0122, yaw: 0.0014 }),
  Object.freeze({ pitch: 0.0120, yaw: 0.0028 }),
  Object.freeze({ pitch: 0.0118, yaw: 0.0035 }),
  Object.freeze({ pitch: 0.0115, yaw: 0.0030 }),
  Object.freeze({ pitch: 0.0112, yaw: 0.0022 }),
]);

/** Rolls one shot of damage: head 56 or body 25, varied by +/- 8 percent. */
export function rollDamage(isHead, tuning = WEAPON_TUNING) {
  const base = isHead ? tuning.headDamage : tuning.damage;
  const v = tuning.damageVariance;
  return Math.round(base * (1 - v + Math.random() * 2 * v));
}

// Scratch vectors for zero-allocation firing rays.
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _aimDir = new THREE.Vector3();
const _spreadRight = new THREE.Vector3();
const _spreadUp = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _fallbackUp = new THREE.Vector3(1, 0, 0);
const _farPoint = new THREE.Vector3();
const _chainFrom = new THREE.Vector3();
const _chainTo = new THREE.Vector3();
const _chainDir = new THREE.Vector3();

/**
 * Creates the weapon state machine controller (up to six carried weapons, each with its own
 * ammo; `switchTo` holsters one and draws the other under EQUIP):
 * - Explicit states: IDLE, FIRING, RELOADING, SPRINT_LOCK, EQUIP
 * - Cancelable tactical reload (sprint or fire with ammo left cancels; before mag-in
 *   beat keeps old magazine count, after beat counts as done)
 * - Base spread * ADS modifier + movement/air + per-shot bloom up to max, recovering when idle
 * - Deterministic 10-shot recoil pattern (climb + right then left drift), then small cone,
 *   scaled down in ADS
 * - Local hitscan against active timeline collision, range targets, and enemies, emitting
 *   `hit`, `hitmarker`, and `kill` events
 */
export function createWeapon({
  player,
  cameraRig,
  getViewmodel,
  getCollision,
  getTargets,
  getEnemies = null,
  getFx,
  audio,
  events = null,
  input = null,
  getTimeline = () => 0,
}) {
  let state = WEAPON_STATES.IDLE;
  let active = 'smg';
  let tuning = WEAPONS[active];
  let ammo = tuning.magSize; // of the active weapon; the other one waits in `stowed`
  let reserve = tuning.maxReserve;
  const stowed = {};
  let switching = null; // { to, phase: 'holster' | 'draw', t }
  let previous = null; // the weapon carried before this one, for the last weapon key
  let unlocked = normalizeUnlocks([]);
  const fullLoad = (id) => ({ ammo: WEAPONS[id].magSize, reserve: WEAPONS[id].startReserve ?? WEAPONS[id].maxReserve });
  const refillStowed = () => {
    for (const id of WEAPON_ORDER) if (id !== active) stowed[id] = fullLoad(id);
  };
  refillStowed();
  let burst = null; // a rail burst under way: { left, t } with t seconds to the next rail
  let chargeLeft = 0; // seconds until the first rail of it
  let fireCooldown = 0;
  let fireBuffer = 0;
  let reloadBuffer = 0;
  let bloom = 0;
  let burstIndex = 0;
  let burstResetTimer = 0;

  let reloading = false;
  let reloadType = null; // 'reload_tac' | 'reload_empty' | null
  let reloadCommitted = false;
  let lastReloadCancel = null;

  // Counters and recent-shot diagnostics.
  let shotsFired = 0;
  let hits = 0;
  let kills = 0;
  let dryFireCount = 0;
  let reloadCount = 0;
  let lastShot = null;

  let unsubBeat = null;
  let unsubReload = null;

  function setState(nextState) {
    state = nextState;
  }

  function attachViewmodel(vm) {
    if (unsubBeat) unsubBeat();
    if (unsubReload) unsubReload();
    unsubBeat = null;
    unsubReload = null;
    if (!vm) return;

    unsubBeat = vm.onBeat((beat) => {
      audio?.playReloadBeat?.(beat.event, beat.clip, { rate: tuning.reloadSoundRate });
      if (active === 'rail') audio?.playRailReloadBeat?.(beat.event);
      if (active === 'arc') audio?.playArcReloadBeat?.(beat.event);
      if (reloading || beat.clip === 'fire') feelReloadBeat(beat.event);
      if (reloading && beat.commit && (!reloadCommitted || tuning.shellReload)) {
        commitReloadAmmo();
      }
    });

    unsubReload = vm.onReload((ev) => {
      if (
        ev.type === 'complete' ||
        ev.type === 'sprint_finish' ||
        ev.type === 'sprint_cancel' ||
        ev.type === 'fire_finish' ||
        ev.type === 'fire_cancel'
      ) {
        const wasCommitted = reloadCommitted;
        reloading = false;
        reloadType = null;
        if (ev.type !== 'complete') {
          lastReloadCancel = {
            reason: ev.reason || (ev.type.startsWith('sprint') ? 'sprint' : 'fire'),
            beforeCommit: !wasCommitted,
            ammoKept: wasCommitted,
            ammo,
            reserve,
          };
        }
        if (state === WEAPON_STATES.RELOADING) {
          setState(player && !player.canFire ? WEAPON_STATES.SPRINT_LOCK : WEAPON_STATES.IDLE);
        }
      }
    });
  }

  /** Camera dip and gun jolt as the magazine seats and the bolt is pulled. */
  function feelReloadBeat(event) {
    const beat = {
      mag_in: FEEL.reload.magIn,
      bolt_pull: FEEL.reload.boltPull,
      shell_in: FEEL.reload.shellIn,
      pump_back: FEEL.reload.pump,
    }[event];
    if (!beat) return;
    getViewmodel?.()?.triggerReloadJolt?.(event);
    cameraRig.addViewPunch(beat.camPitch, beat.camRoll);
  }

  function commitReloadAmmo() {
    if (reloadCommitted && !tuning.shellReload) return false;
    const needed = tuning.shellReload ? Math.min(1, tuning.magSize - ammo) : tuning.magSize - ammo;
    if (needed <= 0 || reserve <= 0) {
      reloadCommitted = true;
      return false;
    }
    const taken = Math.min(needed, reserve);
    ammo += taken;
    reserve -= taken;
    if (!reloadCommitted) reloadCount += 1;
    reloadCommitted = true;
    events?.emit('weaponReloaded', {
      ammo,
      reserve,
      reloadCount,
      reloadType,
    });
    return true;
  }

  /**
   * Adjusts magazine/reserve counts directly (used by mission drills such as the
   * S1 low-mag reload beat) without clearing weapon counters.
   */
  function setAmmo(nextAmmo, nextReserve = reserve) {
    ammo = clamp(Math.floor(Number(nextAmmo)), 0, tuning.magSize);
    reserve = clamp(Math.floor(Number(nextReserve)), 0, tuning.maxReserve);
    syncSlide();
    return { ammo, reserve };
  }

  /** Tops every carried weapon's reserve back up (a resupply cache). Returns the rounds added. */
  function restock() {
    let added = 0;
    for (const id of unlocked) added += addTo(id, WEAPONS[id].maxReserve);
    return added;
  }

  /** Puts up to `count` rounds in one weapon's reserve; returns how many fitted. */
  function addTo(id, count) {
    const current = id === active ? reserve : stowed[id].reserve;
    const next = Math.min(WEAPONS[id].maxReserve, current + count);
    if (id === active) reserve = next;
    else stowed[id].reserve = next;
    return next - current;
  }

  /** Adds rounds to SMG and pistol reserves, and a few for each found weapon, up to every cap. */
  function addReserve({ smg = 0, pistol = 0 } = {}) {
    const res = computeReserveAddition({
      smgReserve: active === 'smg' ? reserve : stowed.smg.reserve,
      smgMaxReserve: WEAPON_TUNING.maxReserve,
      pistolReserve: active === 'pistol' ? reserve : stowed.pistol.reserve,
      pistolMaxReserve: PISTOL_TUNING.maxReserve,
      addSmg: smg,
      addPistol: pistol,
    });
    if (res.smgAdded) addTo('smg', res.smgAdded);
    if (res.pistolAdded) addTo('pistol', res.pistolAdded);
    const extra = {};
    for (const id of unlocked) {
      const { dropAmount } = WEAPONS[id];
      if (dropAmount) extra[`${id}Added`] = addTo(id, dropAmount);
    }
    return { ...res, ...extra, total: Object.values(extra).reduce((sum, n) => sum + n, res.total) };
  }

  /** The pistol's slide and the DMR's bolt stay back while the magazine is empty. */
  function syncSlide() {
    getViewmodel?.()?.setSlideLocked?.((active === 'pistol' || active === 'carbine') && ammo === 0);
  }

  /** Swaps which weapon's magazine and tuning are live. */
  function activate(id) {
    if (id === active) return;
    stowed[active] = { ammo, reserve };
    previous = active;
    active = id;
    tuning = WEAPONS[active];
    ({ ammo, reserve } = stowed[active]);
    bloom = 0;
    burstIndex = 0;
    burstResetTimer = 0;
    fireCooldown = 0;
  }

  /** Sets which weapons are carried. Call before `reset`, which puts the SMG back in hand. */
  function setUnlocked(ids) {
    unlocked = normalizeUnlocks(ids);
    if (!unlocked.includes(active)) reset();
    return [...unlocked];
  }

  /** Hands over a found weapon, fully loaded, and draws it. Returns false when it is already carried. */
  function unlock(id, { equip = true } = {}) {
    if (!WEAPONS[id] || unlocked.includes(id)) return false;
    unlocked = normalizeUnlocks([...unlocked, id]);
    stowed[id] = fullLoad(id);
    if (equip) switchTo(id);
    return true;
  }

  /** Takes a found weapon away again (a mission that hands it over itself). The starters are always carried. */
  function lock(id) {
    if (STARTERS.includes(id) || !unlocked.includes(id)) return false;
    if (active === id || switching?.to === id) {
      cancelBurst();
      switching = null;
      reloading = false;
      reloadType = null;
      reloadCommitted = false;
      activate('smg');
      getViewmodel?.()?.setWeapon?.('smg');
      setState(WEAPON_STATES.IDLE);
    }
    unlocked = unlocked.filter((w) => w !== id);
    return true;
  }

  function cancelBurst() {
    if (!burst) return;
    if (chargeLeft > 0) audio?.stopRailCharge?.();
    else fireCooldown = Math.max(fireCooldown, tuning.fireInterval); // rails already gone still cost the pause
    burst = null;
    chargeLeft = 0;
    getViewmodel?.()?.setRailCharge?.(0);
  }

  /** Runs a burst: capacitors up, then the rails. Whole rails even when one frame spans several. */
  function stepBurst(dt) {
    const { charge, interval } = tuning.burst;
    const vm = getViewmodel ? getViewmodel() : null;
    if (chargeLeft > 0) {
      chargeLeft -= dt;
      vm?.setRailCharge?.(clamp(1 - chargeLeft / charge, 0, 1));
      if (chargeLeft > 0) return;
      burst.t = chargeLeft; // the rest of this frame
      chargeLeft = 0;
    } else {
      burst.t -= dt;
    }
    while (burst && burst.t <= 0 && burst.left > 0) {
      fireRound({ burstShot: tuning.burst.count - burst.left });
      if (!burst) return;
      burst.left = ammo > 0 ? burst.left - 1 : 0;
      burst.t += interval;
      vm?.setRailCharge?.(burst.left / tuning.burst.count);
    }
    if (burst.left <= 0) {
      burst = null;
      vm?.setRailCharge?.(0);
      fireCooldown = tuning.fireInterval;
    }
  }

  /** Holster the current weapon and draw `id`. Cancels a reload first; locked weapons are refused. */
  function switchTo(id) {
    if (!unlocked.includes(id) || player?.dead) return { ok: false };
    if (switching ? switching.to === id : active === id) return { ok: false };
    const vm = getViewmodel ? getViewmodel() : null;
    cancelBurst();
    if (reloading) cancelReload('switch');
    fireBuffer = 0;
    reloadBuffer = 0;
    setState(WEAPON_STATES.EQUIP);
    if (switching?.phase === 'holster' && id === active) {
      // Changed their mind before the gun was away.
      switching = { to: id, phase: 'draw', t: SWITCH_TIMES.draw };
      vm?.playDraw?.(SWITCH_TIMES.draw);
    } else {
      switching = { to: id, phase: 'holster', t: SWITCH_TIMES.holster };
      vm?.playHolster?.(SWITCH_TIMES.holster);
    }
    return { ok: true, to: id };
  }

  function stepSwitch(dt) {
    setState(WEAPON_STATES.EQUIP);
    switching.t -= dt;
    if (switching.t > 0) return;
    if (switching.phase === 'holster') {
      const vm = getViewmodel ? getViewmodel() : null;
      activate(switching.to);
      vm?.setWeapon?.(active);
      syncSlide();
      vm?.playDraw?.(SWITCH_TIMES.draw);
      switching = { to: active, phase: 'draw', t: SWITCH_TIMES.draw };
    } else {
      switching = null;
      setState(WEAPON_STATES.IDLE);
    }
  }

  /**
   * Computes current spread cone half-angle in radians:
   * `baseSpread * adsModifier` plus stance/movement penalties and per-shot bloom.
   */
  function computeCurrentSpread() {
    const adsBlend = player ? player.adsBlend : 0;
    const adsMod = lerp(1.0, tuning.adsSpreadModifier, adsBlend);
    const base = tuning.hipSpreadBase * adsMod;

    let moveFactor = 0;
    let sprintFactor = 0;
    let airBonus = 0;
    if (player) {
      moveFactor = clamp(player.horizSpeed / PLAYER_TUNING.walkSpeed, 0, 1.4);
      sprintFactor = player.sprintBlend || 0;
      if (!player.grounded) {
        airBonus = tuning.airSpreadBonus * lerp(1.0, 0.45, adsBlend);
      }
    }

    const moveBonus =
      tuning.moveSpreadBonus * moveFactor * lerp(1.0, 0.3, adsBlend);
    const sprintBonus =
      tuning.sprintSpreadBonus * sprintFactor * (1 - adsBlend);

    return base + moveBonus + sprintBonus + airBonus + bloom;
  }

  /**
   * Turns `dir` by an offset on the plane one metre ahead (see pelletPattern).
   */
  function applyOffset(dir, offset) {
    const upRef = Math.abs(dir.y) < 0.95 ? _worldUp : _fallbackUp;
    _spreadRight.crossVectors(dir, upRef).normalize();
    _spreadUp.crossVectors(_spreadRight, dir).normalize();
    return dir.addScaledVector(_spreadRight, offset.x).addScaledVector(_spreadUp, offset.y).normalize();
  }

  /**
   * Applies a uniformly distributed angular spread perturbation within `coneRad`.
   */
  function applySpread(dir, coneRad) {
    if (coneRad <= 1e-6) return dir;
    const upRef = Math.abs(dir.y) < 0.95 ? _worldUp : _fallbackUp;
    _spreadRight.crossVectors(dir, upRef).normalize();
    _spreadUp.crossVectors(_spreadRight, dir).normalize();

    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * Math.tan(coneRad);
    dir
      .addScaledVector(_spreadRight, Math.cos(angle) * radius)
      .addScaledVector(_spreadUp, Math.sin(angle) * radius)
      .normalize();
    return dir;
  }

  /**
   * Samples recoil pitch & yaw (radians) for the given 0-based shot index in the burst.
   * First 10 shots follow the fixed learnable pattern; subsequent shots sample a small cone.
   */
  function sampleRecoil(shotIndex, adsBlend) {
    const adsScale = lerp(1.0, tuning.adsRecoilScale, adsBlend);
    // The pistol has no learnable pattern: every shot is one kick inside a small cone.
    if (active === 'smg' && shotIndex < RECOIL_PATTERN.length) {
      const step = RECOIL_PATTERN[shotIndex];
      return {
        pitch: step.pitch * adsScale,
        yaw: step.yaw * adsScale,
        deterministic: true,
      };
    }

    const randPitch = lerp(
      tuning.postPatternPitchMin,
      tuning.postPatternPitchMax,
      Math.random()
    );
    const randYaw = (Math.random() * 2 - 1) * tuning.postPatternYawHalfCone;
    return {
      pitch: randPitch * adsScale,
      yaw: randYaw * adsScale,
      deterministic: false,
    };
  }

  /**
   * Transitions into EQUIP state (synced to viewmodel `draw` subclip).
   */
  function startEquip() {
    switching = null;
    reloading = false;
    reloadType = null;
    reloadCommitted = false;
    fireCooldown = 0;
    setState(WEAPON_STATES.EQUIP);
    const vm = getViewmodel ? getViewmodel() : null;
    vm?.playDraw?.();
    return getState();
  }

  /**
   * Initiates a clip-synced tactical or empty reload (empty when mag === 0, tac otherwise).
   */
  function startReload() {
    if (player?.dead) return { ok: false, reason: 'player_dead' };
    if (reloading) return { ok: false, reason: 'already_reloading' };
    if (switching) return { ok: false, reason: 'switching' };
    if (ammo >= tuning.magSize) return { ok: false, reason: 'mag_full' };
    if (reserve <= 0) return { ok: false, reason: 'no_reserve' };

    const vm = getViewmodel ? getViewmodel() : null;
    if (!vm) return { ok: false, reason: 'no_viewmodel' };

    cancelBurst();
    const kind = ammo === 0 ? 'empty' : 'tac';
    reloading = true;
    reloadType = kind === 'empty' ? 'reload_empty' : 'reload_tac';
    reloadCommitted = false;
    lastReloadCancel = null;
    setState(WEAPON_STATES.RELOADING);
    vm.startReload(kind, { shells: Math.min(tuning.magSize - ammo, reserve) });

    return {
      ok: true,
      kind,
      reloadType,
      ammo,
      reserve,
      state,
    };
  }

  /**
   * Cancels an active reload due to sprinting or firing with ammo left.
   * Before the commit beat, old ammo count stays untouched; after the beat,
   * the already-committed magazine count is preserved.
   */
  function cancelReload(reason = 'fire') {
    if (!reloading) return { cancelled: false, ammoKept: false, ammo, reserve };
    const vm = getViewmodel ? getViewmodel() : null;
    const wasCommitted = reloadCommitted;

    if (vm) {
      if (reason === 'sprint') {
        vm.cancelReloadForSprint();
      } else {
        vm.cancelReloadForFire();
      }
    }
    audio?.stopReloadFoley?.();

    reloading = false;
    reloadType = null;
    lastReloadCancel = {
      reason,
      beforeCommit: !wasCommitted,
      ammoKept: wasCommitted,
      ammo,
      reserve,
    };
    setState(reason === 'sprint' ? WEAPON_STATES.SPRINT_LOCK : WEAPON_STATES.IDLE);

    return {
      cancelled: !wasCommitted,
      ammoKept: wasCommitted,
      reason,
      ammo,
      reserve,
    };
  }

  /** One hit on a body: damage, counters, sound and the events the HUD and the mission listen to. */
  function strike(body, isEnemy, point, normal, damage, isHead, timeline) {
    const result = body.hit(point, normal, damage, isHead, _rayOrigin);
    if (!result?.hit) return result;
    const killed = isEnemy && Boolean(result.killed);
    hits += 1;
    if (killed) kills += 1;
    if (isEnemy) {
      audio?.playBodyHit?.(isHead);
      if (killed) audio?.playKillConfirm?.();
    } else {
      audio?.playTargetHit?.(isHead);
    }
    const kind = isEnemy ? 'enemy' : 'steel-plate';
    events?.emit('hit', {
      target: body,
      targetId: body.id,
      kind,
      point: point.clone(),
      normal: normal.clone(),
      isHead,
      damage,
      killed,
      timeline,
      weapon: active,
    });
    events?.emit('hitmarker', { isHead, killed, damage, targetId: body.id, kind });
    if (killed) {
      events?.emit('kill', {
        target: body,
        targetId: body.id,
        isHead,
        weapon: active,
        timeline,
        position: {
          x: Number(body.pos.x.toFixed(3)),
          y: Number(body.pos.y.toFixed(3)),
          z: Number(body.pos.z.toFixed(3)),
        },
      });
    }
    return result;
  }

  /** The Kestrel's second jump: from the man it hit to the nearest one it can see close by. True when it jumped. */
  function chainArc(first, point, damage, timeline) {
    const { radius, share } = tuning.chain;
    const enemies = getEnemies ? getEnemies() : null;
    const collision = getCollision ? getCollision() : null;
    const fx = getFx ? getFx() : null;
    let next = null;
    let best = radius;
    for (const e of enemies?.enemies ?? []) {
      if (e === first || !e.active || e.state === 'DEAD' || e.timeline !== timeline) continue;
      const d = Math.hypot(e.pos.x - first.pos.x, e.pos.y - first.pos.y, e.pos.z - first.pos.z);
      if (d < best) {
        best = d;
        next = e;
      }
    }
    if (!next) return false;
    _chainFrom.copy(point);
    _chainTo.set(next.pos.x, next.pos.y + 1.2, next.pos.z);
    _chainDir.subVectors(_chainTo, _chainFrom);
    const reach = _chainDir.length();
    if (reach < 0.05) return false;
    _chainDir.divideScalar(reach);
    const wall = collision?.raycast(_chainFrom, _chainDir, reach);
    if (wall && wall.distance < reach - 0.3) return false;
    _chainDir.negate();
    strike(next, true, _chainTo, _chainDir, Math.max(1, Math.round(damage * share)), false, timeline);
    fx?.spawnArcJump?.({ from: _chainFrom, to: _chainTo, normal: _chainDir, timeline });
    return true;
  }

  /**
   * What one ray hits first: the active timeline's world, a range target or an enemy.
   */
  function castRay(dir, timeline) {
    const collision = getCollision ? getCollision() : null;
    const targets = getTargets ? getTargets() : null;
    const enemies = getEnemies ? getEnemies() : null;
    const worldHit = collision ? collision.raycast(_rayOrigin, dir, tuning.maxRange) : null;
    const targetHit = targets ? targets.raycast(_rayOrigin, dir, tuning.maxRange, timeline) : null;
    const enemyHit = enemies ? enemies.raycast(_rayOrigin, dir, tuning.maxRange, timeline) : null;
    let hit = worldHit;
    let category = worldHit ? 'world' : 'none';
    if (targetHit && (!hit || targetHit.distance <= hit.distance)) {
      hit = targetHit;
      category = 'target';
    }
    if (enemyHit && (!hit || enemyHit.distance <= hit.distance)) {
      hit = enemyHit;
      category = 'enemy';
    }
    return { hit, category, door: worldHit?.box?.tag === 'door' };
  }

  /**
   * Fires one round from the camera through the crosshair: a single ray, or a cloud of pellets whose
   * damage is added up per body, so each victim takes one hit and gives one hitmarker.
   */
  function fireRound({ spreadScale = 1.0, burstShot = 0 } = {}) {
    if (player?.dead || switching) {
      return { fired: false, ammo, reserve, state };
    }

    // Firing with ammo left during a tactical reload (or post-commit empty reload) cancels reload.
    if (reloading) {
      if (ammo > 0 && (reloadType === 'reload_tac' || reloadCommitted)) {
        cancelReload('fire');
      } else {
        return { fired: false, ammo, reserve, state };
      }
    }

    if (ammo <= 0) {
      return { fired: false, ammo, reserve, state };
    }

    const timeline = getTimeline();
    const vm = getViewmodel ? getViewmodel() : null;
    const fx = getFx ? getFx() : null;

    setState(WEAPON_STATES.FIRING);

    // Consume 1 round and advance burst/spread state.
    const shotIndex = burstIndex;
    ammo -= 1;
    shotsFired += 1;
    burstIndex += 1;
    burstResetTimer = 0.28;

    // 1. Compute hitscan ray from current frame eye position through crosshair.
    cameraRig.getAimRay(player, _rayOrigin, _rayDir);
    const spreadRad = computeCurrentSpread() * spreadScale;
    const pellets = tuning.pellets ?? 1;
    const pattern = pellets > 1 ? pelletPattern(pellets, spreadRad) : null;
    _aimDir.copy(_rayDir);

    // 2. Trace every pellet, spawn its FX, and add up the damage per victim.
    const victims = [];
    let primary = null;
    for (let p = 0; p < pellets; p++) {
      if (pattern) applyOffset(_rayDir.copy(_aimDir), pattern[p]);
      else applySpread(_rayDir, spreadRad);
      const ray = castRay(_rayDir, timeline);
      const body = ray.category === 'enemy' ? ray.hit.enemy : ray.category === 'target' ? ray.hit.target : null;
      if (body) {
        let v = victims.find((entry) => entry.body === body);
        if (!v) {
          v = { body, category: ray.category, hit: ray.hit, damage: 0, count: 0, heads: 0 };
          victims.push(v);
        }
        v.damage += rollDamage(Boolean(ray.hit.isHead), tuning) * damageFalloff(ray.hit.distance, tuning);
        v.count += 1;
        if (ray.hit.isHead) v.heads += 1;
      }
      if (!primary || (body && primary.category !== 'enemy' && primary.category !== 'target')) primary = ray;

      // Pooled FX: one muzzle flash per shot, a tracer and an impact per pellet.
      fx?.spawnShot({
        hitPoint: ray.hit ? ray.hit.point : _farPoint.copy(_rayOrigin).addScaledVector(_rayDir, tuning.maxRange),
        hitNormal: ray.hit ? ray.hit.normal : null,
        didHit: Boolean(ray.hit),
        isTarget: Boolean(body),
        decal: !ray.door,
        timeline,
        weapon: active,
        muzzle: p === 0,
        dense: pellets > 1,
      });
    }

    const chosenHit = primary.hit;
    const hitCategory = primary.category;
    let hitResult = null;
    let damageDealt = 0;
    let killed = false;
    let chained = false;
    let isHead = Boolean(chosenHit?.isHead);

    // 3. Resolve each victim once. An arc jumps on from the man it hit.
    for (const v of victims) {
      const head = v.heads * 2 >= v.count;
      const damage = Math.max(1, Math.round(v.damage));
      const enemyHit = v.category === 'enemy';
      const result = strike(v.body, enemyHit, v.hit.point, v.hit.normal, damage, head, timeline);
      if (v === victims[0]) {
        hitResult = result;
        damageDealt = damage;
        isHead = head;
      }
      if (!result?.hit) continue;
      killed ||= enemyHit && Boolean(result.killed);
      if (enemyHit && tuning.chain && chainArc(v.body, v.hit.point, damage, timeline)) chained = true;
    }

    if (hitCategory === 'world' && Math.random() < 0.35) {
      audio?.playRicochet?.();
    }

    // 4. Sample-based gunshot audio + crisp gamepad haptic pulse (stronger on hits/kills).
    audio?.playGunshot?.({ timeline, weapon: active, burstShot });
    if (input?.activeDevice === 'gamepad') {
      if (active === 'rail') {
        input.rumble(killed ? 0.95 : 0.75, 0.8, killed ? 130 : 80);
      } else if (active === 'arc') {
        input.rumble(killed ? 0.85 : 0.6, 0.75, killed ? 120 : 70);
      } else if (killed) {
        input.rumble(0.45, 0.72, 95);
      } else if (hitCategory === 'enemy' || hitCategory === 'target') {
        input.rumble(0.24, 0.48, 55);
      } else {
        input.rumble(0.14, 0.34, 38);
      }
    }

    // 5. Deterministic 10-shot recoil pattern (scaled down in ADS) -> post-10 cone.
    const adsBlend = player ? player.adsBlend : 0;
    const recoil = sampleRecoil(shotIndex, adsBlend);
    const vmYawDir = recoil.yaw >= 0 ? 1 : -1;
    const vmYawNorm = clamp(Math.abs(recoil.yaw) / 0.0035, 0.35, 1.0) * vmYawDir;

    if (vm) {
      vm.playFire();
      vm.triggerRecoil({ yawNorm: vmYawNorm });
      syncSlide();
    }

    cameraRig.addRecoilKick(recoil.pitch, recoil.yaw, tuning.fireInterval);
    const kick = FEEL.kick[active];
    cameraRig.addFireKick(kick, lerp(1, kick.adsScale, adsBlend), vmYawNorm);
    if (active === 'rail') {
      // The whole view is pushed back along the bore, hardest on the first rail.
      _farPoint.copy(_rayOrigin).add(_aimDir);
      cameraRig.addShove?.(_farPoint, player, FEEL.shove.rail * (burstShot === 0 ? 1 : 0.55) * lerp(1, 0.6, adsBlend));
      events?.emit('railShot', { burstShot, hit: hitCategory === 'enemy', killed, isHead, timeline });
    } else if (active === 'arc') {
      _farPoint.copy(_rayOrigin).add(_aimDir);
      cameraRig.addShove?.(_farPoint, player, FEEL.shove.arc * lerp(1, 0.6, adsBlend));
      events?.emit('arcShot', { hit: hitCategory === 'enemy', killed, isHead, chained, timeline });
    }

    // 6. Add per-shot spread bloom up to maxBloom.
    const bloomAdd = lerp(tuning.bloomPerShotHip, tuning.bloomPerShotAds, adsBlend);
    bloom = clamp(bloom + bloomAdd, 0, tuning.maxBloom);

    lastShot = {
      fired: true,
      timeline,
      state,
      ammo,
      reserve,
      didHit: Boolean(chosenHit),
      hitCategory,
      isTargetHit: hitCategory === 'target',
      isEnemyHit: hitCategory === 'enemy',
      targetId: hitResult?.targetId || null,
      isHead,
      damage: damageDealt,
      killed,
      distance: chosenHit ? Number(chosenHit.distance.toFixed(3)) : tuning.maxRange,
      spreadRad: Number(spreadRad.toFixed(5)),
      shotIndex,
      recoil: {
        pitch: Number(recoil.pitch.toFixed(6)),
        yaw: Number(recoil.yaw.toFixed(6)),
        deterministic: recoil.deterministic,
      },
    };

    return lastShot;
  }

  /**
   * Per-frame combat state machine update (stage 4, after shift and player movement).
   */
  function tick(dt, cmd) {
    const c = cmd || {};
    const vm = getViewmodel ? getViewmodel() : null;
    const vmReloading = vm ? Boolean(vm.isReloading) : false;
    const vmClip = vm ? vm.currentClip : null;

    // Keep weapon reload flag synced if viewmodel finished or was interrupted externally.
    if (reloading && vm && !vmReloading) {
      reloading = false;
      reloadType = null;
    }

    // Step timers and recover bloom when not actively firing.
    let cooldownCarry = 0;
    if (dt > 0) {
      if (fireCooldown > 0) {
        fireCooldown -= dt;
        if (fireCooldown <= 0) {
          cooldownCarry = Math.min(-fireCooldown, tuning.fireInterval * 0.5);
          fireCooldown = 0;
        }
      }
      if (fireBuffer > 0) {
        fireBuffer = Math.max(0, fireBuffer - dt);
      }
      if (reloadBuffer > 0) {
        reloadBuffer = Math.max(0, reloadBuffer - dt);
      }
      if (burstResetTimer > 0) {
        burstResetTimer = Math.max(0, burstResetTimer - dt);
        if (burstResetTimer <= 0) {
          burstIndex = 0;
        }
      }
      if (!c.fire || reloading || ammo === 0 || player?.dead) {
        bloom = damp(bloom, 0, tuning.bloomRecoveryRate, dt);
        if (bloom < 1e-5) bloom = 0;
      } else {
        bloom = damp(bloom, 0, tuning.bloomRecoveryRate * 0.25, dt);
      }
    }

    // Lock weapon while player is dead.
    if (player?.dead) {
      cancelBurst();
      fireBuffer = 0;
      reloadBuffer = 0;
      if (reloading) {
        cancelReload('sprint');
      }
      setState(WEAPON_STATES.IDLE);
      return;
    }

    // Weapon select: 1 to 6 by slot, X for the last weapon, and the mouse wheel, LB, D-pad or touch
    // SWAP button to step through what is carried.
    if (c.weapon1Pressed) switchTo(WEAPON_ORDER[0]);
    else if (c.weapon2Pressed) switchTo(WEAPON_ORDER[1]);
    else if (c.weapon3Pressed) switchTo(WEAPON_ORDER[2]);
    else if (c.weapon4Pressed) switchTo(WEAPON_ORDER[3]);
    else if (c.weapon5Pressed) switchTo(WEAPON_ORDER[4]);
    else if (c.weapon6Pressed) switchTo(WEAPON_ORDER[5]);
    else if (c.weaponLastPressed) switchTo(lastWeapon(switching?.to ?? active, switching ? active : previous, unlocked));
    else if (c.weaponNextPressed) switchTo(cycleWeapon(switching?.to ?? active, unlocked, 1));
    else if (c.weaponPrevPressed) switchTo(cycleWeapon(switching?.to ?? active, unlocked, -1));

    // Latched before the busy states below, so a press just ahead of the end of a switch, draw or
    // sprint lock still counts.
    if (c.firePressed) fireBuffer = tuning.fireBufferSeconds;
    if (c.reloadPressed) reloadBuffer = FEEL.inputBufferSeconds;

    syncSlide();
    if (switching) {
      stepSwitch(dt);
      return;
    }

    // EQUIP state while authored draw clip is playing.
    if (!reloading && vmClip === 'draw') {
      setState(WEAPON_STATES.EQUIP);
      return;
    } else if (state === WEAPON_STATES.EQUIP) {
      setState(WEAPON_STATES.IDLE);
    }

    // Manual reload press (`R`, gamepad `X`, touch `RLD`).
    if (reloadBuffer > 0) {
      reloadBuffer = 0;
      if (!reloading) startReload();
    }

    // RELOADING state: cancelable by sprinting or by firing with ammo left.
    if (reloading) {
      setState(WEAPON_STATES.RELOADING);

      if (player?.sprinting) {
        cancelReload('sprint');
        return;
      }

      // A held trigger must not stop a shell-by-shell reload after its first shell.
      const wantsFireCancel = Boolean(c.firePressed || (c.fire && !tuning.shellReload));
      if (wantsFireCancel && ammo > 0 && (reloadType === 'reload_tac' || reloadCommitted)) {
        cancelReload('fire');
        // Fall through to fire immediately if ready.
      } else {
        return;
      }
    }

    // SPRINT_LOCK state: respects sprint and 0.15 s sprint-to-fire delay.
    const canFire = player ? player.canFire : true;
    if (!canFire) {
      cancelBurst();
      setState(WEAPON_STATES.SPRINT_LOCK);
      return;
    }

    if (burst) {
      setState(WEAPON_STATES.FIRING);
      stepBurst(dt);
      return;
    }

    // Dry fire click at 0 ammo + snappy auto-reload when empty and reserve remains.
    if (ammo === 0) {
      setState(WEAPON_STATES.IDLE);
      if (c.firePressed) {
        dryFireCount += 1;
        audio?.playDryClick?.();
        if (reserve > 0) {
          startReload();
        }
      } else if (tuning.auto && c.fire && fireCooldown <= 0 && reserve > 0) {
        startReload();
      }
      return;
    }

    // The SMG and the Kestrel repeat while fire is held; the others need a press per shot. Both fire on the press frame.
    const wantsFire = Boolean((tuning.auto && c.fire) || c.firePressed || fireBuffer > 0);
    if (wantsFire) {
      setState(WEAPON_STATES.FIRING);
      if (fireCooldown <= 0 && tuning.burst) {
        burst = { left: Math.min(tuning.burst.count, ammo), t: 0 };
        chargeLeft = tuning.burst.charge;
        fireBuffer = 0;
        audio?.playRailCharge?.(tuning.burst.charge);
      } else if (fireCooldown <= 0) {
        fireRound();
        // Carry sub-frame remainder on held full-auto so RPM stays exact at 60/120 Hz.
        fireCooldown = Math.max(0.01, tuning.fireInterval - (tuning.auto && c.fire ? cooldownCarry : 0));
        fireBuffer = 0;
      }
    } else if (fireCooldown > 0) {
      setState(WEAPON_STATES.FIRING);
    } else {
      setState(WEAPON_STATES.IDLE);
    }
  }

  /** Back to the SMG with `nextAmmo` / `nextReserve`; every other weapon is refilled. */
  function reset({ nextAmmo = WEAPON_TUNING.magSize, nextReserve = WEAPON_TUNING.maxReserve } = {}) {
    state = WEAPON_STATES.IDLE;
    switching = null;
    cancelBurst();
    activate('smg');
    previous = null;
    refillStowed();
    getViewmodel?.()?.setWeapon?.('smg');
    ammo = clamp(nextAmmo, 0, WEAPON_TUNING.magSize);
    reserve = clamp(nextReserve, 0, WEAPON_TUNING.maxReserve);
    fireCooldown = 0;
    fireBuffer = 0;
    reloadBuffer = 0;
    bloom = 0;
    burstIndex = 0;
    burstResetTimer = 0;
    reloading = false;
    reloadType = null;
    reloadCommitted = false;
    lastReloadCancel = null;
    const vm = getViewmodel ? getViewmodel() : null;
    const vmSt = vm ? vm.getState() : null;
    if (vm && vmSt && (vmSt.clip === 'draw' || vmSt.reloading)) {
      vm.play('idle', { fade: 0 });
    }
    return getState();
  }

  function getState() {
    return {
      name: tuning.name,
      active,
      unlocked: [...unlocked],
      charging: chargeLeft > 0,
      burstLeft: burst?.left ?? 0,
      switchingTo: switching?.to ?? null,
      state,
      ammo,
      reserve,
      magSize: tuning.magSize,
      maxReserve: tuning.maxReserve,
      shotsFired,
      hits,
      kills,
      burstIndex,
      reloading,
      reloadType,
      reloadCommitted,
      lastReloadCancel,
      dryFireCount,
      reloadCount,
      fireCooldown: Number(fireCooldown.toFixed(4)),
      spread: Number(computeCurrentSpread().toFixed(5)),
      bloom: Number(bloom.toFixed(5)),
      canFire: player ? player.canFire : true,
      lastShot,
    };
  }

  function dispose() {
    if (unsubBeat) unsubBeat();
    if (unsubReload) unsubReload();
    unsubBeat = null;
    unsubReload = null;
  }

  return {
    get tuning() {
      return tuning;
    },
    get ammo() {
      return ammo;
    },
    get reserve() {
      return reserve;
    },
    get magSize() {
      return tuning.magSize;
    },
    get maxReserve() {
      return tuning.maxReserve;
    },
    get active() {
      return active;
    },
    get name() {
      return tuning.name;
    },
    get state() {
      return state;
    },
    get reloading() {
      return reloading;
    },
    get spread() {
      return computeCurrentSpread();
    },
    get unlocked() {
      return unlocked;
    },
    setUnlocked,
    unlock,
    lock,
    switchTo,
    has: (id) => unlocked.includes(id),
    states: WEAPON_STATES,
    recoilPattern: RECOIL_PATTERN,
    attachViewmodel,
    startEquip,
    startReload,
    cancelReload,
    fireRound,
    setAmmo,
    restock,
    addReserve,
    tick,
    reset,
    getState,
    dispose,
  };
}
