import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.js';
import { PLAYER_TUNING } from '../player/player.js';

/**
 * Sexton-45 submachine gun tuning (PLAN.md section 3 & U7a spec).
 */
export const WEAPON_TUNING = Object.freeze({
  name: 'Sexton-45',
  magSize: 30,
  maxReserve: 120,
  fireInterval: 0.098, // ~612 RPM full auto
  maxRange: 120,
  damage: 24,
  headshotMultiplier: 1.75,

  // Spread cone half-angle (radians).
  hipSpreadBase: 0.008,
  adsSpreadBase: 0.0016,
  moveSpreadBonus: 0.009,
  sprintSpreadBonus: 0.018,
  airSpreadBonus: 0.016,
  bloomPerShotHip: 0.0038,
  bloomPerShotAds: 0.0012,
  maxBloom: 0.044,
  bloomRecoveryRate: 7.5,

  // Camera kick (radians) and viewmodel recoil impulses per shot.
  camKickPitchHip: 0.012,
  camKickPitchAds: 0.0065,
  camKickYawHip: 0.0045,
  camKickYawAds: 0.0022,
  vmKickZ: 0.026,
  vmKickPitch: 0.038,
  vmKickYaw: 0.012,
  vmKickRoll: 0.024,
});

// Scratch vectors for zero-allocation firing rays.
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _spreadRight = new THREE.Vector3();
const _spreadUp = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _fallbackUp = new THREE.Vector3(1, 0, 0);
const _farPoint = new THREE.Vector3();

/**
 * Creates the Sexton-45 weapon controller:
 * - 30-round magazine + 120 reserve, full auto at 0.098 s per shot (first shot on press frame)
 * - Hitscan from camera through crosshair with stance/movement/bloom spread cone
 * - Raycasts against active timeline collision world AND hittable targets (closer hit wins)
 * - 0.15 s sprint-to-fire delay (firing cancels sprint via player.js)
 * - Dry fire click at 0 ammo + auto-reload on next press when empty and reserve remains
 * - Clip-beat-synced tactical & empty reload via viewmodel.onBeat / viewmodel.onReload
 */
export function createWeapon({
  player,
  cameraRig,
  getViewmodel,
  getCollision,
  getTargets,
  getFx,
  audio,
  input = null,
  getTimeline = () => 0,
}) {
  let ammo = WEAPON_TUNING.magSize;
  let reserve = WEAPON_TUNING.maxReserve;
  let fireCooldown = 0;
  let bloom = 0;
  let burstIndex = 0;
  let burstResetTimer = 0;

  let reloading = false;
  let reloadType = null; // 'reload_tac' | 'reload_empty' | null
  let reloadCommitted = false;

  // Counters and recent-shot diagnostics.
  let shotsFired = 0;
  let hits = 0;
  let dryFireCount = 0;
  let reloadCount = 0;
  let lastShot = null;

  // Bind reload beat & lifecycle listeners once the viewmodel is ready.
  let unsubBeat = null;
  let unsubReload = null;

  function attachViewmodel(vm) {
    if (unsubBeat) unsubBeat();
    if (unsubReload) unsubReload();
    unsubBeat = null;
    unsubReload = null;
    if (!vm) return;

    unsubBeat = vm.onBeat((beat) => {
      audio?.playReloadBeat?.(beat.event);
      if (reloading && beat.commit && !reloadCommitted) {
        commitReloadAmmo();
      }
    });

    unsubReload = vm.onReload((ev) => {
      if (
        ev.type === 'complete' ||
        ev.type === 'sprint_finish' ||
        ev.type === 'sprint_cancel'
      ) {
        reloading = false;
        reloadType = null;
      }
    });
  }

  function commitReloadAmmo() {
    if (reloadCommitted) return false;
    const needed = WEAPON_TUNING.magSize - ammo;
    if (needed <= 0 || reserve <= 0) {
      reloadCommitted = true;
      return false;
    }
    const taken = Math.min(needed, reserve);
    ammo += taken;
    reserve -= taken;
    reloadCommitted = true;
    reloadCount += 1;
    return true;
  }

  /**
   * Computes current spread cone half-angle in radians based on ADS, movement,
   * sprint-exit, airborne stance, and per-shot bloom.
   */
  function computeCurrentSpread() {
    const adsBlend = player ? player.adsBlend : 0;
    const base = lerp(WEAPON_TUNING.hipSpreadBase, WEAPON_TUNING.adsSpreadBase, adsBlend);

    let moveFactor = 0;
    let sprintFactor = 0;
    let airBonus = 0;
    if (player) {
      moveFactor = clamp(player.horizSpeed / PLAYER_TUNING.walkSpeed, 0, 1.4);
      sprintFactor = player.sprintBlend || 0;
      if (!player.grounded) {
        airBonus = WEAPON_TUNING.airSpreadBonus * lerp(1.0, 0.45, adsBlend);
      }
    }

    const moveBonus =
      WEAPON_TUNING.moveSpreadBonus * moveFactor * lerp(1.0, 0.3, adsBlend);
    const sprintBonus =
      WEAPON_TUNING.sprintSpreadBonus * sprintFactor * (1 - adsBlend);

    return base + moveBonus + sprintBonus + airBonus + bloom;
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
   * Initiates a clip-synced tactical or empty reload (empty when mag === 0, tac otherwise).
   */
  function startReload() {
    if (reloading) return { ok: false, reason: 'already_reloading' };
    if (ammo >= WEAPON_TUNING.magSize) return { ok: false, reason: 'mag_full' };
    if (reserve <= 0) return { ok: false, reason: 'no_reserve' };

    const vm = getViewmodel ? getViewmodel() : null;
    if (!vm) return { ok: false, reason: 'no_viewmodel' };

    const kind = ammo === 0 ? 'empty' : 'tac';
    reloading = true;
    reloadType = kind === 'empty' ? 'reload_empty' : 'reload_tac';
    reloadCommitted = false;
    vm.startReload(kind);

    return {
      ok: true,
      kind,
      reloadType,
      ammo,
      reserve,
    };
  }

  /**
   * Executes one hitscan round from the camera through the crosshair.
   */
  function fireRound({ spreadScale = 1.0 } = {}) {
    if (ammo <= 0 || reloading) {
      return { fired: false, ammo, reserve };
    }

    const timeline = getTimeline();
    const vm = getViewmodel ? getViewmodel() : null;
    const collision = getCollision ? getCollision() : null;
    const targets = getTargets ? getTargets() : null;
    const fx = getFx ? getFx() : null;

    // Consume 1 round and advance burst/spread state.
    ammo -= 1;
    shotsFired += 1;
    burstIndex += 1;
    burstResetTimer = 0.24;

    // 1. Compute hitscan ray from current frame eye position through crosshair.
    cameraRig.getAimRay(player, _rayOrigin, _rayDir);
    const spreadRad = computeCurrentSpread() * spreadScale;
    applySpread(_rayDir, spreadRad);

    // 2. Raycast against active timeline's collision world AND hittable targets.
    const worldHit = collision
      ? collision.raycast(_rayOrigin, _rayDir, WEAPON_TUNING.maxRange)
      : null;
    const targetHit = targets
      ? targets.raycast(_rayOrigin, _rayDir, WEAPON_TUNING.maxRange, timeline)
      : null;

    let chosenHit = null;
    let isTargetHit = false;
    if (targetHit && (!worldHit || targetHit.distance <= worldHit.distance)) {
      chosenHit = targetHit;
      isTargetHit = true;
    } else if (worldHit) {
      chosenHit = worldHit;
      isTargetHit = false;
    }

    let hitResult = null;
    if (isTargetHit && chosenHit?.target) {
      const dmg = chosenHit.isHead
        ? Math.round(WEAPON_TUNING.damage * WEAPON_TUNING.headshotMultiplier)
        : WEAPON_TUNING.damage;
      hitResult = chosenHit.target.hit(
        chosenHit.point,
        chosenHit.normal,
        dmg,
        Boolean(chosenHit.isHead)
      );
      if (hitResult?.hit) {
        hits += 1;
        audio?.playTargetHit?.(Boolean(chosenHit.isHead));
      }
    }

    // 3. Spawn pooled FX (muzzle flash sprite + borrowed light, tracer, sparks, dust, decal).
    const hitPoint = chosenHit
      ? chosenHit.point
      : _farPoint.copy(_rayOrigin).addScaledVector(_rayDir, WEAPON_TUNING.maxRange);
    const hitNormal = chosenHit ? chosenHit.normal : null;

    fx?.spawnShot({
      hitPoint,
      hitNormal,
      didHit: Boolean(chosenHit),
      isTarget: isTargetHit,
      timeline,
    });

    // 4. Audio gunshot + optional gamepad haptic pulse.
    audio?.playGunshot?.({ timeline });
    if (input?.activeDevice === 'gamepad') {
      input.rumble(0.12, 0.3, 35);
    }

    // 5. Trigger authored viewmodel fire subclip, viewmodel recoil spring, and small camera kick.
    const adsBlend = player ? player.adsBlend : 0;
    const yawSign = burstIndex % 2 === 0 ? 1 : -1;
    const yawJitter = (0.35 + Math.random() * 0.65) * yawSign;

    if (vm) {
      vm.playFire();
      vm.triggerRecoil({
        kickZ: WEAPON_TUNING.vmKickZ,
        pitch: WEAPON_TUNING.vmKickPitch,
        yaw: WEAPON_TUNING.vmKickYaw * yawJitter,
        roll: WEAPON_TUNING.vmKickRoll * yawJitter,
      });
    }

    const camPitch = lerp(WEAPON_TUNING.camKickPitchHip, WEAPON_TUNING.camKickPitchAds, adsBlend);
    const camYaw =
      lerp(WEAPON_TUNING.camKickYawHip, WEAPON_TUNING.camKickYawAds, adsBlend) * yawJitter;
    cameraRig.addRecoilKick(camPitch, camYaw);

    // 6. Add per-shot spread bloom.
    const bloomAdd = lerp(WEAPON_TUNING.bloomPerShotHip, WEAPON_TUNING.bloomPerShotAds, adsBlend);
    bloom = clamp(bloom + bloomAdd, 0, WEAPON_TUNING.maxBloom);

    lastShot = {
      fired: true,
      timeline,
      ammo,
      reserve,
      didHit: Boolean(chosenHit),
      isTargetHit,
      targetId: hitResult?.targetId || null,
      isHead: Boolean(chosenHit?.isHead),
      distance: chosenHit ? Number(chosenHit.distance.toFixed(3)) : WEAPON_TUNING.maxRange,
      spreadRad: Number(spreadRad.toFixed(5)),
    };

    return lastShot;
  }

  /**
   * Per-frame combat stage update (called in stage 4 after shift and player movement).
   */
  function tick(dt, cmd) {
    const c = cmd || {};

    // Keep weapon reload flag in sync if an external action (e.g. melee) interrupted the clip.
    const vm = getViewmodel ? getViewmodel() : null;
    if (reloading && vm && !vm.getState().reloading) {
      reloading = false;
      reloadType = null;
    }

    // Step timers and recover bloom when not actively firing.
    if (dt > 0) {
      if (fireCooldown > 0) {
        fireCooldown = Math.max(0, fireCooldown - dt);
      }
      if (burstResetTimer > 0) {
        burstResetTimer = Math.max(0, burstResetTimer - dt);
        if (burstResetTimer <= 0) {
          burstIndex = 0;
        }
      }
      if (!c.fire || reloading || ammo === 0) {
        bloom = damp(bloom, 0, WEAPON_TUNING.bloomRecoveryRate, dt);
        if (bloom < 1e-5) bloom = 0;
      } else {
        // Gentle partial bloom bleed even between shots.
        bloom = damp(bloom, 0, WEAPON_TUNING.bloomRecoveryRate * 0.25, dt);
      }
    }

    // Manual reload press (`R`, gamepad `X`, touch `RLD`).
    if (c.reloadPressed && !reloading) {
      startReload();
    }

    if (reloading) {
      return;
    }

    // Respect sprint-to-fire delay (0.15 s managed by player.js when exiting sprint).
    const canFire = player ? player.canFire : true;
    if (!canFire) {
      return;
    }

    // Dry fire click at 0 ammo + auto-reload on next press when empty and reserve remains.
    if (ammo === 0) {
      if (c.firePressed) {
        dryFireCount += 1;
        audio?.playDryClick?.();
        if (reserve > 0) {
          startReload();
        }
      }
      return;
    }

    // Full-auto firing at 0.098 s per shot while fire is held; first shot fires on press frame.
    const wantsFire = Boolean(c.fire || c.firePressed);
    if (wantsFire && fireCooldown <= 0) {
      fireRound();
      fireCooldown = WEAPON_TUNING.fireInterval;
    }
  }

  function reset({ nextAmmo = WEAPON_TUNING.magSize, nextReserve = WEAPON_TUNING.maxReserve } = {}) {
    ammo = clamp(nextAmmo, 0, WEAPON_TUNING.magSize);
    reserve = clamp(nextReserve, 0, WEAPON_TUNING.maxReserve);
    fireCooldown = 0;
    bloom = 0;
    burstIndex = 0;
    burstResetTimer = 0;
    reloading = false;
    reloadType = null;
    reloadCommitted = false;
    return getState();
  }

  function getState() {
    return {
      name: WEAPON_TUNING.name,
      ammo,
      reserve,
      magSize: WEAPON_TUNING.magSize,
      maxReserve: WEAPON_TUNING.maxReserve,
      shotsFired,
      hits,
      reloading,
      reloadType,
      reloadCommitted,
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
    tuning: WEAPON_TUNING,
    attachViewmodel,
    startReload,
    fireRound,
    tick,
    reset,
    getState,
    dispose,
  };
}
