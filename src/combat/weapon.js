import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.js';
import { PLAYER_TUNING } from '../player/player.js';
import { FEEL } from '../viewmodel/feelConfig.js';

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
  magSize: 30,
  maxReserve: 120,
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
export function rollDamage(isHead) {
  const base = isHead ? WEAPON_TUNING.headDamage : WEAPON_TUNING.damage;
  const v = WEAPON_TUNING.damageVariance;
  return Math.round(base * (1 - v + Math.random() * 2 * v));
}

// Scratch vectors for zero-allocation firing rays.
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _spreadRight = new THREE.Vector3();
const _spreadUp = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _fallbackUp = new THREE.Vector3(1, 0, 0);
const _farPoint = new THREE.Vector3();

/**
 * Creates the Sexton-45 weapon state machine controller:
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
  let ammo = WEAPON_TUNING.magSize;
  let reserve = WEAPON_TUNING.maxReserve;
  let fireCooldown = 0;
  let fireBuffer = 0;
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
      audio?.playReloadBeat?.(beat.event, beat.clip);
      if (reloading) feelReloadBeat(beat.event);
      if (reloading && beat.commit && !reloadCommitted) {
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
    const beat =
      event === 'mag_in' ? FEEL.reload.magIn : event === 'bolt_pull' ? FEEL.reload.boltPull : null;
    if (!beat) return;
    getViewmodel?.()?.triggerReloadJolt?.(event);
    cameraRig.addViewPunch(beat.camPitch, beat.camRoll);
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
    ammo = clamp(Math.floor(Number(nextAmmo)), 0, WEAPON_TUNING.magSize);
    reserve = clamp(Math.floor(Number(nextReserve)), 0, WEAPON_TUNING.maxReserve);
    return { ammo, reserve };
  }

  /**
   * Computes current spread cone half-angle in radians:
   * `baseSpread * adsModifier` plus stance/movement penalties and per-shot bloom.
   */
  function computeCurrentSpread() {
    const adsBlend = player ? player.adsBlend : 0;
    const adsMod = lerp(1.0, WEAPON_TUNING.adsSpreadModifier, adsBlend);
    const base = WEAPON_TUNING.hipSpreadBase * adsMod;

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
   * Samples recoil pitch & yaw (radians) for the given 0-based shot index in the burst.
   * First 10 shots follow the fixed learnable pattern; subsequent shots sample a small cone.
   */
  function sampleRecoil(shotIndex, adsBlend) {
    const adsScale = lerp(1.0, WEAPON_TUNING.adsRecoilScale, adsBlend);
    if (shotIndex < RECOIL_PATTERN.length) {
      const step = RECOIL_PATTERN[shotIndex];
      return {
        pitch: step.pitch * adsScale,
        yaw: step.yaw * adsScale,
        deterministic: true,
      };
    }

    const randPitch = lerp(
      WEAPON_TUNING.postPatternPitchMin,
      WEAPON_TUNING.postPatternPitchMax,
      Math.random()
    );
    const randYaw = (Math.random() * 2 - 1) * WEAPON_TUNING.postPatternYawHalfCone;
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
    if (ammo >= WEAPON_TUNING.magSize) return { ok: false, reason: 'mag_full' };
    if (reserve <= 0) return { ok: false, reason: 'no_reserve' };

    const vm = getViewmodel ? getViewmodel() : null;
    if (!vm) return { ok: false, reason: 'no_viewmodel' };

    const kind = ammo === 0 ? 'empty' : 'tac';
    reloading = true;
    reloadType = kind === 'empty' ? 'reload_empty' : 'reload_tac';
    reloadCommitted = false;
    lastReloadCancel = null;
    setState(WEAPON_STATES.RELOADING);
    vm.startReload(kind);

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

  /**
   * Executes one hitscan round from the camera through the crosshair.
   */
  function fireRound({ spreadScale = 1.0 } = {}) {
    if (player?.dead) {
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
    const collision = getCollision ? getCollision() : null;
    const targets = getTargets ? getTargets() : null;
    const enemies = getEnemies ? getEnemies() : null;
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
    applySpread(_rayDir, spreadRad);

    // 2. Raycast against active timeline collision world, steel range targets, and enemies.
    const worldHit = collision
      ? collision.raycast(_rayOrigin, _rayDir, WEAPON_TUNING.maxRange)
      : null;
    const targetHit = targets
      ? targets.raycast(_rayOrigin, _rayDir, WEAPON_TUNING.maxRange, timeline)
      : null;
    const enemyHit = enemies
      ? enemies.raycast(_rayOrigin, _rayDir, WEAPON_TUNING.maxRange, timeline)
      : null;

    let chosenHit = worldHit;
    let hitCategory = worldHit ? 'world' : 'none';

    if (targetHit && (!chosenHit || targetHit.distance <= chosenHit.distance)) {
      chosenHit = targetHit;
      hitCategory = 'target';
    }
    if (enemyHit && (!chosenHit || enemyHit.distance <= chosenHit.distance)) {
      chosenHit = enemyHit;
      hitCategory = 'enemy';
    }

    let hitResult = null;
    let damageDealt = 0;
    let killed = false;
    const isHead = Boolean(chosenHit?.isHead);

    if (hitCategory === 'enemy' && chosenHit?.enemy) {
      damageDealt = rollDamage(isHead);
      hitResult = chosenHit.enemy.hit(
        chosenHit.point,
        chosenHit.normal,
        damageDealt,
        isHead,
        _rayOrigin
      );
      if (hitResult?.hit) {
        hits += 1;
        killed = Boolean(hitResult.killed);
        if (killed) {
          kills += 1;
        }
        audio?.playBodyHit?.(isHead);
        if (killed) audio?.playKillConfirm?.();

        const hitPayload = {
          target: chosenHit.enemy,
          targetId: chosenHit.enemy.id,
          kind: 'enemy',
          point: chosenHit.point.clone(),
          normal: chosenHit.normal.clone(),
          isHead,
          damage: damageDealt,
          killed,
          timeline,
        };
        events?.emit('hit', hitPayload);
        events?.emit('hitmarker', {
          isHead,
          killed,
          damage: damageDealt,
          targetId: chosenHit.enemy.id,
          kind: 'enemy',
        });
        if (killed) {
          events?.emit('kill', {
            target: chosenHit.enemy,
            targetId: chosenHit.enemy.id,
            isHead,
            timeline,
            position: {
              x: Number(chosenHit.enemy.pos.x.toFixed(3)),
              y: Number(chosenHit.enemy.pos.y.toFixed(3)),
              z: Number(chosenHit.enemy.pos.z.toFixed(3)),
            },
          });
        }
      }
    } else if (hitCategory === 'target' && chosenHit?.target) {
      damageDealt = rollDamage(isHead);
      hitResult = chosenHit.target.hit(
        chosenHit.point,
        chosenHit.normal,
        damageDealt,
        isHead
      );
      if (hitResult?.hit) {
        hits += 1;
        audio?.playTargetHit?.(isHead);

        const hitPayload = {
          target: chosenHit.target,
          targetId: chosenHit.target.id,
          kind: 'steel-plate',
          point: chosenHit.point.clone(),
          normal: chosenHit.normal.clone(),
          isHead,
          damage: damageDealt,
          killed: false,
          timeline,
        };
        events?.emit('hit', hitPayload);
        events?.emit('hitmarker', {
          isHead,
          killed: false,
          damage: damageDealt,
          targetId: chosenHit.target.id,
          kind: 'steel-plate',
        });
      }
    }

    if (hitCategory === 'world' && Math.random() < 0.35) {
      audio?.playRicochet?.();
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
      isTarget: hitCategory === 'target' || hitCategory === 'enemy',
      timeline,
    });

    // 4. Sample-based gunshot audio + optional gamepad haptic pulse.
    audio?.playGunshot?.({ timeline });
    if (input?.activeDevice === 'gamepad') {
      input.rumble(0.12, 0.3, 35);
    }

    // 5. Deterministic 10-shot recoil pattern (scaled down in ADS) -> post-10 cone.
    const adsBlend = player ? player.adsBlend : 0;
    const recoil = sampleRecoil(shotIndex, adsBlend);
    const vmYawDir = recoil.yaw >= 0 ? 1 : -1;
    const vmYawNorm = clamp(Math.abs(recoil.yaw) / 0.0035, 0.35, 1.0) * vmYawDir;

    if (vm) {
      vm.playFire();
      vm.triggerRecoil({ yawNorm: vmYawNorm });
    }

    cameraRig.addRecoilKick(recoil.pitch, recoil.yaw);
    const { camPunch, camRoll, adsScale } = FEEL.kick.smg;
    const punchScale = lerp(1, adsScale, adsBlend);
    cameraRig.addViewPunch(camPunch * punchScale, camRoll * vmYawNorm * punchScale);

    // 6. Add per-shot spread bloom up to maxBloom.
    const bloomAdd = lerp(WEAPON_TUNING.bloomPerShotHip, WEAPON_TUNING.bloomPerShotAds, adsBlend);
    bloom = clamp(bloom + bloomAdd, 0, WEAPON_TUNING.maxBloom);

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
      distance: chosenHit ? Number(chosenHit.distance.toFixed(3)) : WEAPON_TUNING.maxRange,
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
    const vmState = vm ? vm.getState() : null;

    // Keep weapon reload flag synced if viewmodel finished or was interrupted externally.
    if (reloading && vmState && !vmState.reloading) {
      reloading = false;
      reloadType = null;
    }

    // Step timers and recover bloom when not actively firing.
    if (dt > 0) {
      if (fireCooldown > 0) {
        fireCooldown = Math.max(0, fireCooldown - dt);
      }
      if (fireBuffer > 0) {
        fireBuffer = Math.max(0, fireBuffer - dt);
      }
      if (burstResetTimer > 0) {
        burstResetTimer = Math.max(0, burstResetTimer - dt);
        if (burstResetTimer <= 0) {
          burstIndex = 0;
        }
      }
      if (!c.fire || reloading || ammo === 0 || player?.dead) {
        bloom = damp(bloom, 0, WEAPON_TUNING.bloomRecoveryRate, dt);
        if (bloom < 1e-5) bloom = 0;
      } else {
        bloom = damp(bloom, 0, WEAPON_TUNING.bloomRecoveryRate * 0.25, dt);
      }
    }

    // Lock weapon while player is dead.
    if (player?.dead) {
      fireBuffer = 0;
      if (reloading) {
        cancelReload('sprint');
      }
      setState(WEAPON_STATES.IDLE);
      return;
    }

    // EQUIP state while authored draw clip is playing.
    if (!reloading && vmState && vmState.clip === 'draw') {
      setState(WEAPON_STATES.EQUIP);
      return;
    } else if (state === WEAPON_STATES.EQUIP) {
      setState(WEAPON_STATES.IDLE);
    }

    // Manual reload press (`R`, gamepad `X`, touch `RLD`).
    if (c.reloadPressed && !reloading) {
      startReload();
    }

    // RELOADING state: cancelable by sprinting or by firing with ammo left.
    if (reloading) {
      setState(WEAPON_STATES.RELOADING);

      if (player?.sprinting) {
        cancelReload('sprint');
        return;
      }

      const wantsFireCancel = Boolean(c.firePressed || c.fire);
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
      setState(WEAPON_STATES.SPRINT_LOCK);
      return;
    }

    // Dry fire click at 0 ammo + auto-reload on next press when empty and reserve remains.
    if (ammo === 0) {
      setState(WEAPON_STATES.IDLE);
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
    if (c.firePressed) fireBuffer = WEAPON_TUNING.fireBufferSeconds;
    const wantsFire = Boolean(c.fire || c.firePressed || fireBuffer > 0);
    if (wantsFire) {
      setState(WEAPON_STATES.FIRING);
      if (fireCooldown <= 0) {
        fireRound();
        fireCooldown = WEAPON_TUNING.fireInterval;
        fireBuffer = 0;
      }
    } else if (fireCooldown > 0) {
      setState(WEAPON_STATES.FIRING);
    } else {
      setState(WEAPON_STATES.IDLE);
    }
  }

  function reset({ nextAmmo = WEAPON_TUNING.magSize, nextReserve = WEAPON_TUNING.maxReserve } = {}) {
    state = WEAPON_STATES.IDLE;
    ammo = clamp(nextAmmo, 0, WEAPON_TUNING.magSize);
    reserve = clamp(nextReserve, 0, WEAPON_TUNING.maxReserve);
    fireCooldown = 0;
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
      name: WEAPON_TUNING.name,
      state,
      ammo,
      reserve,
      magSize: WEAPON_TUNING.magSize,
      maxReserve: WEAPON_TUNING.maxReserve,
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
    tuning: WEAPON_TUNING,
    states: WEAPON_STATES,
    recoilPattern: RECOIL_PATTERN,
    attachViewmodel,
    startEquip,
    startReload,
    cancelReload,
    fireRound,
    setAmmo,
    tick,
    reset,
    getState,
    dispose,
  };
}
