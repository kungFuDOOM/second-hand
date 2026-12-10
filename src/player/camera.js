import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.js';
import { PLAYER_TUNING } from './player.js';

const EYE_DAMP_RATE = 14;
const STEP_SMOOTH_RATE = 18;
const BOB_WEIGHT_RATE = 10;
const LAND_DIP_TARGET_RATE = 7;
const LAND_DIP_VIEW_RATE = 22;
const LAND_DIP_HEIGHT_SCALE = 0.14;
const LAND_DIP_PITCH_SCALE = 0.012;

const SPRINT_FOV_DEG = 7;
const SLIDE_FOV_DEG = 9;
const ADS_FOV_DELTA_DEG = -14;
const MOVE_FOV_RATE = 8;
const FALL_FOV_RATE = 5;
const ADS_FOV_RATE = 14;
const SHIFT_FOV_TARGET_RATE = 9;
const SHIFT_FOV_VIEW_RATE = 24;
const PITCH_BUMP_RATE = 18;
const RECOIL_KICK_TARGET_RATE = 16;
const RECOIL_KICK_VIEW_RATE = 34;
const ROLL_RATE = 10;

const _aimEuler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * First-person camera rig driving damped eye height, step-up smoothing,
 * figure-8 head bob, two-stage landing dip (rate 7/22), sprint (+7 deg),
 * slide (+9 deg), ADS, fall-speed, and shift FOV springs.
 */
export function createCameraRig({ camera, settings }) {
  camera.rotation.order = 'YXZ';

  let eyeHeight = PLAYER_TUNING.standEyeHeight;
  let stepSmoothOffset = 0;

  let bobPhase = 0;
  let bobWeight = 0;

  // Two-stage landing dip (campaign 13.2: falling / 7, target rate 7, view chase 22).
  let dipTarget = 0;
  let dipView = 0;

  // Damped FOV channels.
  let moveFovOffset = 0;
  let fallFovOffset = 0;
  let adsFovOffset = 0;
  let shiftFovTarget = 0;
  let shiftFovView = 0;

  // Subtle shift pitch bump, weapon camera recoil kick, damage flinch, & slide/strafe roll.
  let pitchBump = 0;
  let recoilPitchTarget = 0;
  let recoilPitchView = 0;
  let recoilYawTarget = 0;
  let recoilYawView = 0;
  let damagePitch = 0;
  let damageRoll = 0;
  let roll = 0;

  function applyTransform(player) {
    const baseFov = settings?.state?.fov ?? 80;
    const nextFov = clamp(
      baseFov + moveFovOffset + fallFovOffset + adsFovOffset + shiftFovView,
      50,
      115
    );
    if (Math.abs(camera.fov - nextFov) > 1e-4) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    const bobVert = Math.sin(bobPhase * 2) * 0.032 * bobWeight;
    const bobSide = Math.cos(bobPhase) * 0.022 * bobWeight;

    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);

    const dipOffset = dipView * LAND_DIP_HEIGHT_SCALE;
    const dipPitch = dipView * LAND_DIP_PITCH_SCALE;

    // Slow camera drop and side collapse roll during the 1.2 s death sequence.
    const deathP = player.dead ? clamp(player.deathProgress || 0, 0, 1) : 0;
    const deathEase = deathP * deathP * (3 - 2 * deathP);
    const activeEyeY = lerp(eyeHeight + stepSmoothOffset + bobVert - dipOffset, 0.24, deathEase);
    const deathPitchOffset = -0.26 * deathEase;
    const deathRollOffset = 0.54 * deathEase;

    camera.position.set(
      player.pos.x + rightX * bobSide,
      player.pos.y + activeEyeY,
      player.pos.z + rightZ * bobSide
    );

    const finalPitch = clamp(
      player.pitch - dipPitch + pitchBump + recoilPitchView + damagePitch + deathPitchOffset,
      -PLAYER_TUNING.maxPitch,
      PLAYER_TUNING.maxPitch
    );
    camera.rotation.set(finalPitch, player.yaw + recoilYawView, roll + damageRoll + deathRollOffset);
  }

  function snap(player) {
    eyeHeight = player.targetEyeHeight;
    stepSmoothOffset = 0;
    bobWeight = 0;
    dipTarget = 0;
    dipView = 0;
    moveFovOffset = 0;
    fallFovOffset = 0;
    adsFovOffset = player.ads ? ADS_FOV_DELTA_DEG : 0;
    shiftFovTarget = 0;
    shiftFovView = 0;
    pitchBump = 0;
    recoilPitchTarget = 0;
    recoilPitchView = 0;
    recoilYawTarget = 0;
    recoilYawView = 0;
    damagePitch = 0;
    damageRoll = 0;
    roll = 0;
    applyTransform(player);
  }

  function tick(dt, player) {
    if (dt <= 0) {
      applyTransform(player);
      return;
    }

    // Smooth eye height across stand / crouch / slide transitions.
    eyeHeight = damp(eyeHeight, player.targetEyeHeight, EYE_DAMP_RATE, dt);

    // Smooth discrete step-up or step-down snaps so stairs never pop.
    if (player.lastStepDeltaY !== 0) {
      stepSmoothOffset = clamp(stepSmoothOffset - player.lastStepDeltaY, -0.45, 0.45);
    }
    stepSmoothOffset = damp(stepSmoothOffset, 0, STEP_SMOOTH_RATE, dt);

    // Grounded head bob (attenuated to 20% in ADS, suppressed during slide/air).
    const horizSpeed = player.horizSpeed;
    if (player.grounded && !player.sliding && horizSpeed > 0.25) {
      const speedNorm = clamp(horizSpeed / PLAYER_TUNING.walkSpeed, 0.35, 1.65);
      const freq = player.sprinting ? 10.6 : 7.8;
      bobPhase = (bobPhase + dt * freq * speedNorm) % (Math.PI * 2);
      const targetWeight =
        clamp(horizSpeed / PLAYER_TUNING.walkSpeed, 0, 1.35) *
        lerp(1.0, 0.2, player.adsBlend);
      bobWeight = damp(bobWeight, targetWeight, BOB_WEIGHT_RATE, dt);
    } else {
      bobWeight = damp(bobWeight, 0, BOB_WEIGHT_RATE, dt);
    }

    // Two-stage landing dip: falling / 7, target decays at 7, view chases at 22.
    if (player.lastLanded && player.lastLandSpeed > 1.2) {
      dipTarget = clamp(dipTarget + player.lastLandSpeed / 7, 0, 2.4);
    }
    dipTarget = damp(dipTarget, 0, LAND_DIP_TARGET_RATE, dt);
    dipView = damp(dipView, dipTarget, LAND_DIP_VIEW_RATE, dt);

    // Damped FOV springs: sprint (+7 deg), slide (+9 deg), fall-speed, ADS, shift punch.
    let targetMoveFov = 0;
    if (player.sliding) {
      targetMoveFov = SLIDE_FOV_DEG;
    } else if (player.sprinting && horizSpeed > 3.5) {
      targetMoveFov = SPRINT_FOV_DEG;
    }
    moveFovOffset = damp(moveFovOffset, targetMoveFov, MOVE_FOV_RATE, dt);

    const targetFallFov =
      !player.grounded && player.fallSpeed > 7.0
        ? clamp((player.fallSpeed - 7.0) * 0.4, 0, 4.0)
        : 0;
    fallFovOffset = damp(fallFovOffset, targetFallFov, FALL_FOV_RATE, dt);

    adsFovOffset = damp(adsFovOffset, player.ads ? ADS_FOV_DELTA_DEG : 0, ADS_FOV_RATE, dt);

    shiftFovTarget = damp(shiftFovTarget, 0, SHIFT_FOV_TARGET_RATE, dt);
    shiftFovView = damp(shiftFovView, shiftFovTarget, SHIFT_FOV_VIEW_RATE, dt);

    pitchBump = damp(pitchBump, 0, PITCH_BUMP_RATE, dt);
    recoilPitchTarget = damp(recoilPitchTarget, 0, RECOIL_KICK_TARGET_RATE, dt);
    recoilPitchView = damp(recoilPitchView, recoilPitchTarget, RECOIL_KICK_VIEW_RATE, dt);
    recoilYawTarget = damp(recoilYawTarget, 0, RECOIL_KICK_TARGET_RATE, dt);
    recoilYawView = damp(recoilYawView, recoilYawTarget, RECOIL_KICK_VIEW_RATE, dt);
    damagePitch = damp(damagePitch, 0, 14, dt);
    damageRoll = damp(damageRoll, 0, 12, dt);

    // Subtle camera roll on slide and strafe (suppressed during ADS).
    const strafeRoll = -player.strafeInput * 0.014 * (1 - player.adsBlend);
    const targetRoll = player.sliding ? -0.042 : strafeRoll;
    roll = damp(roll, targetRoll, ROLL_RATE, dt);

    applyTransform(player);
  }

  /**
   * Shift FOV punch hook for U4 (campaign 4.2: +5 deg, rate 9 / 24).
   * Clamped so rapid debug shifting never pushes FOV out of bounds.
   */
  function punchFov(degrees = 5) {
    shiftFovTarget = clamp(shiftFovTarget + degrees, -8, 8);
  }

  /**
   * Subtle pitch bump hook for U4 shift arrival (campaign 4.2: 0.01 rad, no roll, no shake).
   */
  function addPitchBump(radians = 0.01) {
    pitchBump = clamp(pitchBump + radians, -0.025, 0.025);
  }

  /**
   * Adds a small damped weapon-fire camera kick (pitch up, subtle horizontal jitter).
   */
  function addRecoilKick(pitchRad = 0.012, yawRad = 0) {
    recoilPitchTarget = clamp(recoilPitchTarget + pitchRad, -0.06, 0.09);
    recoilYawTarget = clamp(recoilYawTarget + yawRad, -0.04, 0.04);
  }

  /**
   * Adds a brief directional damage flinch punch (distinct from shift, which never shakes).
   */
  function addDamageKick(pitchRad = -0.018, rollRad = 0.025) {
    damagePitch = clamp(damagePitch + pitchRad, -0.05, 0.05);
    damageRoll = clamp(damageRoll + rollRad, -0.07, 0.07);
  }

  /**
   * Computes the current frame's eye origin and crosshair forward ray directly from
   * player state + active camera kick, so combat hitscans match the exact tick aim
   * even before presentation runs.
   */
  function getAimRay(player, originOut = new THREE.Vector3(), dirOut = new THREE.Vector3()) {
    const bobVert = Math.sin(bobPhase * 2) * 0.032 * bobWeight;
    const bobSide = Math.cos(bobPhase) * 0.022 * bobWeight;
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);
    const dipOffset = dipView * LAND_DIP_HEIGHT_SCALE;
    const dipPitch = dipView * LAND_DIP_PITCH_SCALE;

    originOut.set(
      player.pos.x + rightX * bobSide,
      player.pos.y + eyeHeight + stepSmoothOffset + bobVert - dipOffset,
      player.pos.z + rightZ * bobSide
    );

    const finalPitch = clamp(
      player.pitch - dipPitch + pitchBump + recoilPitchView,
      -PLAYER_TUNING.maxPitch,
      PLAYER_TUNING.maxPitch
    );
    _aimEuler.set(finalPitch, player.yaw + recoilYawView, 0, 'YXZ');
    dirOut.set(0, 0, -1).applyEuler(_aimEuler).normalize();
    return { origin: originOut, dir: dirOut };
  }

  function getState() {
    return {
      fov: Number(camera.fov.toFixed(3)),
      eyeHeight: Number(eyeHeight.toFixed(4)),
      dipTarget: Number(dipTarget.toFixed(4)),
      dipView: Number(dipView.toFixed(4)),
      moveFovOffset: Number(moveFovOffset.toFixed(3)),
      adsFovOffset: Number(adsFovOffset.toFixed(3)),
      shiftFovTarget: Number(shiftFovTarget.toFixed(3)),
      shiftFovView: Number(shiftFovView.toFixed(3)),
      pitchBump: Number(pitchBump.toFixed(5)),
      recoilPitch: Number(recoilPitchView.toFixed(5)),
      recoilYaw: Number(recoilYawView.toFixed(5)),
      roll: Number(roll.toFixed(4)),
    };
  }

  return {
    snap,
    tick,
    punchFov,
    addPitchBump,
    addRecoilKick,
    addDamageKick,
    getAimRay,
    getState,
  };
}
