import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.js';
import { applyRecoilPullDown, smoothstep01, stepRecoilState } from '../core/feelMath.js';
import { PLAYER_TUNING } from './player.js';
import { SecondOrderSpring } from '../viewmodel/feel.js';
import { FEEL } from '../viewmodel/feelConfig.js';

const REF_ASPECT_16_9 = 16 / 9;

/**
 * Converts a horizontal FOV (degrees at 16:9 reference aspect) into Three.js vertical FOV (degrees).
 * 80 deg horizontal at 16:9 -> ~50.53 deg vertical (Hor+ scaling on ultrawide phones).
 */
export function horizontalToVerticalFov(hFovDeg, aspect = REF_ASPECT_16_9) {
  const safeAspect = Math.max(0.5, Number(aspect) || REF_ASPECT_16_9);
  const halfH = THREE.MathUtils.degToRad(clamp(hFovDeg, 30, 140) * 0.5);
  return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfH) / safeAspect));
}

/**
 * Converts Three.js vertical FOV (degrees) to horizontal FOV (degrees) at the given viewport aspect.
 */
export function verticalToHorizontalFov(vFovDeg, aspect = REF_ASPECT_16_9) {
  const safeAspect = Math.max(0.5, Number(aspect) || REF_ASPECT_16_9);
  const halfV = THREE.MathUtils.degToRad(clamp(vFovDeg, 20, 140) * 0.5);
  return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfV) * safeAspect));
}

// Smooth eye height settle over PLAYER_TUNING.crouchTransitionTime (~0.35 s -> >98% settled).
const EYE_DAMP_RATE = 4.0 / (PLAYER_TUNING.crouchTransitionTime || 0.35);
const STEP_SMOOTH_RATE = 11; // a single kerb glides; the further behind a stair run leaves the eye, the faster it catches up
const STEP_SMOOTH_CATCH_UP = 12;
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
const SHIFT_FOV_ATTACK_S = 0.055; // fast burst out to peak (+6 deg)
const SHIFT_FOV_DURATION_S = 0.3; // returns with eased overshoot over 0.3 s
const SHIFT_FOV_BACK_C1 = 1.25;
const SHIFT_FOV_BACK_C3 = SHIFT_FOV_BACK_C1 + 1.0;
const PITCH_BUMP_RATE = 18;
const SHIFT_DIP_RATE = 16;
const RECOIL_KICK_TARGET_RATE = 16;
const RECOIL_KICK_VIEW_RATE = 34;
const ROLL_RATE = 10;

// Trauma-based screenshake (game-feel.md pattern: trauma^2 curve, deterministic noise, hard cap).
const SHAKE_TRAUMA_MAX = 1.0;
const SHAKE_TRAUMA_DECAY = 2.5; // 0.62 trauma decays over ~0.25 s
const SHAKE_NOISE_FREQ = 27.0; // noise knots per second
const SHAKE_MAX_POS = 0.031;
const SHAKE_MAX_PITCH = 0.013;
const SHAKE_MAX_YAW = 0.0105;
const SHAKE_MAX_ROLL = 0.018;

const SHOVE_LIMIT = FEEL.shove.maxPos * 1.4; // several hits at once must not push the lens into a wall

const _aimEuler = new THREE.Euler(0, 0, 0, 'YXZ');

function noiseKnot(i, seed) {
  const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Deterministic value noise in [-1, 1] keyed by accumulated game time and axis seed. Smooth between its
 * knots, so a shake is the same motion at 30, 60 and 120 fps instead of new static every frame.
 */
function pseudoNoise(t, seed) {
  const i = Math.floor(t);
  const f = t - i;
  return lerp(noiseKnot(i, seed), noiseKnot(i + 1, seed), f * f * (3 - 2 * f));
}

function easeOutBack(t) {
  const u = t - 1;
  return 1 + SHIFT_FOV_BACK_C3 * u * u * u + SHIFT_FOV_BACK_C1 * u * u;
}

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
  let shiftFovActive = false;
  let shiftFovElapsed = 0;
  let shiftFovPeak = 0;
  let shiftFovTarget = 0;
  let shiftFovView = 0;

  // Shift downward kick, trauma-based noise shake, weapon recoil kick, damage flinch, & roll.
  let pitchBump = 0;
  let shiftDip = 0;
  let shakeTrauma = 0;
  let shakeTime = 0;
  let lastShakePitch = 0;
  let lastShakeYaw = 0;
  let lastShakeRoll = 0;
  const recoilState = {
    kickP: 0,
    recP: 0,
    kickY: 0,
    recY: 0,
    sinceShot: 9,
  };
  let recoilFireInterval = 0.098;
  const damagePitch = new SecondOrderSpring(FEEL.damage.camera);
  const damageRoll = new SecondOrderSpring(FEEL.damage.camera);
  let roll = 0;
  // Visual-only punches (fire kick, reload dip). Never read by getAimRay, so aim is unchanged.
  const punchPitch = new SecondOrderSpring(FEEL.camera);
  const punchRoll = new SecondOrderSpring(FEEL.camera);
  const firePitch = new SecondOrderSpring(FEEL.fireCamera);
  const fireRoll = new SecondOrderSpring(FEEL.fireCamera);
  // Fire shake: roll and a few millimetres of travel, never pitch or yaw.
  let fireShake = 0;
  let fireShakeRoll = 0;
  let fireShakePos = 0;
  // World space shove away from blasts and hits. View only, like the shake.
  const shoveX = new SecondOrderSpring(FEEL.shove.spring);
  const shoveZ = new SecondOrderSpring(FEEL.shove.spring);
  let viewTilt = 0; // weapon inspect follow, view only

  function getShakeScale() {
    if (!settings?.state) return 1.0;
    const slider = clamp(Number(settings.state.screenShake ?? 1.0), 0, 1);
    const photoScale = settings.state.reducedFlash
      ? 0.0
      : clamp(Number(settings.state.flashIntensity ?? 1.0), 0, 1);
    return slider * photoScale;
  }

  function applyTransform(player) {
    const baseHFov = settings?.state?.fov ?? 80;
    const effectiveHFov = clamp(
      baseHFov + moveFovOffset + fallFovOffset + adsFovOffset + shiftFovView,
      52,
      115
    );
    const nextFov = horizontalToVerticalFov(effectiveHFov, REF_ASPECT_16_9);
    if (Math.abs(camera.fov - nextFov) > 1e-4) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    const bobVert = Math.sin(bobPhase * 2) * 0.032 * bobWeight;
    const bobSide = Math.cos(bobPhase) * 0.022 * bobWeight;

    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);

    const dipOffset = dipView * LAND_DIP_HEIGHT_SCALE + shiftDip;
    const dipPitch = dipView * LAND_DIP_PITCH_SCALE;

    // Trauma^2 deterministic camera shake (scaled by screenShake slider & photosensitivity).
    let shakePosX = 0;
    let shakePosY = 0;
    lastShakePitch = 0;
    lastShakeYaw = 0;
    lastShakeRoll = 0;
    if (shakeTrauma > 0.001) {
      const intensity = shakeTrauma * shakeTrauma * getShakeScale();
      if (intensity > 1e-5) {
        const freq = shakeTime * SHAKE_NOISE_FREQ;
        shakePosX = SHAKE_MAX_POS * intensity * pseudoNoise(freq, 1.0);
        shakePosY = SHAKE_MAX_POS * intensity * pseudoNoise(freq, 2.0);
        lastShakePitch = SHAKE_MAX_PITCH * intensity * pseudoNoise(freq, 3.0);
        lastShakeYaw = SHAKE_MAX_YAW * intensity * pseudoNoise(freq, 4.0);
        lastShakeRoll = SHAKE_MAX_ROLL * intensity * pseudoNoise(freq, 5.0);
      }
    }

    let fireShakeAngle = 0;
    if (fireShake > 0) {
      const intensity = fireShake * fireShake * getShakeScale();
      const freq = shakeTime * SHAKE_NOISE_FREQ;
      shakePosX += fireShakePos * intensity * pseudoNoise(freq, 6.0);
      shakePosY += fireShakePos * intensity * pseudoNoise(freq, 7.0);
      fireShakeAngle = fireShakeRoll * intensity * pseudoNoise(freq, 8.0);
    }

    // Slow camera drop and side collapse roll during the 1.2 s death sequence.
    const deathP = player.dead ? clamp(player.deathProgress || 0, 0, 1) : 0;
    const deathEase = deathP * deathP * (3 - 2 * deathP);
    const activeEyeY = lerp(
      eyeHeight + stepSmoothOffset + bobVert - dipOffset + shakePosY,
      0.24,
      deathEase
    );
    const deathPitchOffset = -0.26 * deathEase;
    const deathRollOffset = 0.54 * deathEase;

    camera.position.set(
      player.pos.x + rightX * (bobSide + shakePosX) + clamp(shoveX.value, -SHOVE_LIMIT, SHOVE_LIMIT),
      player.pos.y + activeEyeY,
      player.pos.z + rightZ * (bobSide + shakePosX) + clamp(shoveZ.value, -SHOVE_LIMIT, SHOVE_LIMIT)
    );

    const finalPitch = clamp(
      player.pitch -
        dipPitch +
        pitchBump +
        recoilState.recP +
        damagePitch.value +
        lastShakePitch +
        punchPitch.value +
        firePitch.value +
        viewTilt +
        deathPitchOffset,
      -PLAYER_TUNING.maxPitch,
      PLAYER_TUNING.maxPitch
    );
    camera.rotation.set(
      finalPitch,
      player.yaw + recoilState.recY + lastShakeYaw,
      roll +
        damageRoll.value +
        lastShakeRoll +
        punchRoll.value +
        fireRoll.value +
        fireShakeAngle +
        deathRollOffset
    );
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
    shiftFovActive = false;
    shiftFovElapsed = 0;
    shiftFovPeak = 0;
    shiftFovTarget = 0;
    shiftFovView = 0;
    pitchBump = 0;
    shiftDip = 0;
    shakeTrauma = 0;
    lastShakePitch = 0;
    lastShakeYaw = 0;
    lastShakeRoll = 0;
    recoilState.kickP = 0;
    recoilState.recP = 0;
    recoilState.kickY = 0;
    recoilState.recY = 0;
    recoilState.sinceShot = 9;
    damagePitch.reset(0);
    damageRoll.reset(0);
    roll = 0;
    punchPitch.reset(0);
    punchRoll.reset(0);
    firePitch.reset(0);
    fireRoll.reset(0);
    fireShake = 0;
    shoveX.reset(0);
    shoveZ.reset(0);
    viewTilt = 0;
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
    stepSmoothOffset = damp(stepSmoothOffset, 0, STEP_SMOOTH_RATE + STEP_SMOOTH_CATCH_UP * (Math.abs(stepSmoothOffset) / 0.45), dt);

    // Grounded head bob (attenuated to 20% in ADS, suppressed during slide/air).
    const horizSpeed = player.horizSpeed;
    if (player.grounded && !player.sliding && horizSpeed > 0.25) {
      bobPhase = player.stridePhase ?? bobPhase; // the player's own stride, so head, gun and footsteps agree
      const targetWeight =
        clamp(horizSpeed / PLAYER_TUNING.walkSpeed, 0, 1.35) *
        lerp(1.0, 0.2, player.adsBlend);
      bobWeight = damp(bobWeight, targetWeight, BOB_WEIGHT_RATE, dt);
    } else {
      bobWeight = damp(bobWeight, 0, BOB_WEIGHT_RATE, dt);
    }

    // Two-stage landing dip fed by player.lastLandImpact (scaled by fall speed).
    if (player.lastLanded) {
      const impact =
        typeof player.lastLandImpact === 'number'
          ? player.lastLandImpact
          : player.lastLandSpeed > 1.2
            ? player.lastLandSpeed / 7
            : 0;
      if (impact > 0) {
        dipTarget = clamp(dipTarget + impact, 0, PLAYER_TUNING.landingImpactMax ?? 2.4);
      }
    }
    dipTarget = damp(dipTarget, 0, LAND_DIP_TARGET_RATE, dt);
    dipView = damp(dipView, dipTarget, LAND_DIP_VIEW_RATE, dt);

    // Damped FOV springs: sprint (+7 deg), slide (+9 deg), fall-speed, ADS, shift punch.
    let targetMoveFov = 0;
    if (player.sliding) {
      targetMoveFov = SLIDE_FOV_DEG;
    } else if (player.sprinting) {
      // Opens with the speed itself, so running into a wall or off the mark never pops it.
      targetMoveFov = SPRINT_FOV_DEG * smoothstep01((horizSpeed - 3.5) / 4.0);
    }
    moveFovOffset = damp(moveFovOffset, targetMoveFov, MOVE_FOV_RATE, dt);

    const targetFallFov =
      !player.grounded && player.fallSpeed > 7.0
        ? clamp((player.fallSpeed - 7.0) * 0.4, 0, 4.0)
        : 0;
    fallFovOffset = damp(fallFovOffset, targetFallFov, FALL_FOV_RATE, dt);

    adsFovOffset = damp(adsFovOffset, player.ads ? ADS_FOV_DELTA_DEG : 0, ADS_FOV_RATE, dt);

    // Analytical +6 deg shift FOV punch: rapid burst out (~55 ms) then eased overshoot settle over 0.3 s.
    if (shiftFovActive) {
      shiftFovElapsed += dt;
      if (shiftFovElapsed < SHIFT_FOV_ATTACK_S) {
        const u = clamp(shiftFovElapsed / SHIFT_FOV_ATTACK_S, 0, 1);
        const eased = 1 - (1 - u) * (1 - u);
        shiftFovView = shiftFovPeak * (0.28 + 0.72 * eased);
        shiftFovTarget = shiftFovPeak;
      } else if (shiftFovElapsed < SHIFT_FOV_DURATION_S) {
        const r = clamp(
          (shiftFovElapsed - SHIFT_FOV_ATTACK_S) / (SHIFT_FOV_DURATION_S - SHIFT_FOV_ATTACK_S),
          0,
          1
        );
        shiftFovView = shiftFovPeak * (1 - easeOutBack(r));
        shiftFovTarget = 0;
      } else {
        shiftFovActive = false;
        shiftFovElapsed = 0;
        shiftFovPeak = 0;
        shiftFovTarget = 0;
        shiftFovView = 0;
      }
    }

    // Trauma-based screenshake decay (real time).
    shakeTime += dt;
    if (shakeTrauma > 0) {
      shakeTrauma = Math.max(0, shakeTrauma - SHAKE_TRAUMA_DECAY * dt);
    }

    pitchBump = damp(pitchBump, 0, PITCH_BUMP_RATE, dt);
    shiftDip = damp(shiftDip, 0, SHIFT_DIP_RATE, dt);
    stepRecoilState(recoilState, dt, recoilFireInterval);
    damagePitch.step(0, dt);
    damageRoll.step(0, dt);

    // Subtle camera roll on slide and strafe (suppressed during ADS).
    const sideways = player.vel ? player.vel.x * Math.cos(player.yaw) - player.vel.z * Math.sin(player.yaw) : player.strafeInput * PLAYER_TUNING.walkSpeed;
    const strafeRoll = -clamp(sideways / PLAYER_TUNING.walkSpeed, -1.2, 1.2) * 0.016 * (1 - player.adsBlend);
    const targetRoll = player.sliding ? -0.042 : strafeRoll;
    roll = damp(roll, targetRoll, ROLL_RATE, dt);
    punchPitch.step(0, dt);
    punchRoll.step(0, dt);
    firePitch.step(0, dt);
    fireRoll.step(0, dt);
    shoveX.step(0, dt);
    shoveZ.step(0, dt);
    fireShake = Math.max(0, fireShake - dt / FEEL.fireShakeSeconds);

    applyTransform(player);
  }

  /**
   * Shift FOV punch (+6 deg out then back with an eased overshoot over 0.3 s, world camera only).
   */
  function punchFov(degrees = 6) {
    shiftFovActive = true;
    shiftFovElapsed = 0;
    shiftFovPeak = clamp(degrees, -10, 10);
    shiftFovTarget = shiftFovPeak;
    shiftFovView = shiftFovPeak * 0.28;
  }

  function settleShiftFov() {
    shiftFovActive = false;
    shiftFovElapsed = 0;
    shiftFovPeak = 0;
    shiftFovTarget = 0;
    shiftFovView = 0;
  }

  /**
   * Adds trauma to the deterministic camera shake rig (capped at 1.0).
   */
  function addShakeTrauma(amount = 0.62) {
    shakeTrauma = clamp(shakeTrauma + amount, 0, SHAKE_TRAUMA_MAX);
  }

  /**
   * Shoves the view from a world position (a blast, a shooter): the lens is thrown away from it and
   * springs back. `strength` is 0..1. Off when the Screen shake setting is zero.
   */
  function addShove(fromPos, player, strength = 1) {
    if (!fromPos || !player) return;
    const dx = player.pos.x - fromPos.x;
    const dz = player.pos.z - fromPos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return;
    const push = FEEL.shove.maxPos * clamp(strength, 0, 1) * getShakeScale();
    shoveX.punch((dx / d) * push);
    shoveZ.punch((dz / d) * push);
  }

  /**
   * Fires the full U13 shift camera feel channels: +6 deg FOV punch (0.3 s with eased overshoot),
   * short trauma-based noise shake (~0.25 s, scaled by Screen shake & photosensitivity),
   * and a downward camera kick.
   */
  function triggerShiftSurge({ fovDeg = 6, trauma = 0.62, downPitchRad = -0.022, downDipM = 0.036 } = {}) {
    punchFov(fovDeg);
    addShakeTrauma(trauma);
    const kickScale = 0.35 + 0.65 * getShakeScale();
    pitchBump = clamp(pitchBump + downPitchRad * kickScale, -0.045, 0.03);
    shiftDip = clamp(shiftDip + downDipM * kickScale, 0, 0.065);
  }

  /**
   * Subtle pitch bump hook.
   */
  function addPitchBump(radians = -0.018) {
    pitchBump = clamp(pitchBump + radians, -0.045, 0.03);
  }

  /**
   * Adds weapon-fire camera kick using BVS dual-rate recoil recovery (slow while spraying,
   * crisp snap-back on release).
   */
  function addRecoilKick(pitchRad = 0.012, yawRad = 0, fireInterval = recoilFireInterval) {
    recoilFireInterval = Math.max(0.05, Number(fireInterval) || 0.098);
    recoilState.kickP = clamp(recoilState.kickP + pitchRad, -0.06, 0.12);
    recoilState.kickY = clamp(recoilState.kickY + yawRad, -0.05, 0.05);
    recoilState.sinceShot = 0;
  }

  /**
   * BVS pull-down recoil compensation: cancels active upward recoil first before rotating
   * player pitch downward, so releasing the trigger never yanks aim below the target.
   */
  function consumeRecoilPullDown(dy) {
    return applyRecoilPullDown(dy, recoilState);
  }

  /**
   * Springy view-only kick: tilts the rendered camera without moving the aim ray.
   * Softened by the Screen shake setting, like the shift kick.
   */
  function addViewPunch(pitchRad = 0, rollRad = 0) {
    const scale = 0.35 + 0.65 * getShakeScale();
    punchPitch.punch(pitchRad * scale);
    punchRoll.punch(rollRad * scale);
  }

  /**
   * Holds the rendered view tilted (up positive) without moving the aim ray. Softened like the
   * other view-only motion by the Screen shake setting.
   */
  function setViewTilt(radians = 0) {
    viewTilt = radians * (0.35 + 0.65 * getShakeScale());
  }

  /**
   * One shot's view kick and shake. `scale` shrinks both in ADS; `rollDir` (-1..1) leans the roll.
   * The punch is softened by the Screen shake setting, and the shake is off when that is zero.
   */
  function addFireKick({ camPunch, camRoll, shakeRoll, shakePos }, scale = 1, rollDir = 0) {
    const soften = (0.35 + 0.65 * getShakeScale()) * scale;
    firePitch.punch(camPunch * soften);
    fireRoll.punch(camRoll * rollDir * soften);
    fireShake = 1;
    fireShakeRoll = shakeRoll * scale;
    fireShakePos = shakePos * scale;
  }

  /**
   * Adds a brief directional damage flinch punch and optional trauma shake (view-only).
   */
  function addDamageKick(pitchRad = FEEL.damage.pitchBase, rollRad = FEEL.damage.rollBase, opts = null) {
    const shakeScale = getShakeScale();
    const scale = 0.35 + 0.65 * shakeScale;
    const maxPitch = Math.abs(FEEL.damage.pitchMax);
    const maxRoll = Math.abs(FEEL.damage.rollMax);
    damagePitch.punch(clamp(pitchRad * scale, -maxPitch, maxPitch));
    damageRoll.punch(clamp(rollRad * scale, -maxRoll, maxRoll));
    const trauma = opts && opts.trauma ? opts.trauma : 0;
    if (trauma > 0 && shakeScale > 0) {
      addShakeTrauma(clamp(trauma, 0, FEEL.damage.traumaMax));
    }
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
      player.pitch - dipPitch + pitchBump + recoilState.recP,
      -PLAYER_TUNING.maxPitch,
      PLAYER_TUNING.maxPitch
    );
    _aimEuler.set(finalPitch, player.yaw + recoilState.recY, 0, 'YXZ');
    dirOut.set(0, 0, -1).applyEuler(_aimEuler).normalize();
    return { origin: originOut, dir: dirOut };
  }

  function getState() {
    return {
      fov: Number(camera.fov.toFixed(3)),
      hFov: Number(verticalToHorizontalFov(camera.fov, camera.aspect || REF_ASPECT_16_9).toFixed(3)),
      eyeHeight: Number(eyeHeight.toFixed(4)),
      dipTarget: Number(dipTarget.toFixed(4)),
      dipView: Number(dipView.toFixed(4)),
      moveFovOffset: Number(moveFovOffset.toFixed(3)),
      adsFovOffset: Number(adsFovOffset.toFixed(3)),
      shiftFovTarget: Number(shiftFovTarget.toFixed(3)),
      shiftFovView: Number(shiftFovView.toFixed(3)),
      shakeTrauma: Number(shakeTrauma.toFixed(4)),
      pitchBump: Number(pitchBump.toFixed(5)),
      shiftDip: Number(shiftDip.toFixed(5)),
      recoilPitch: Number(recoilState.recP.toFixed(5)),
      recoilYaw: Number(recoilState.recY.toFixed(5)),
      roll: Number(roll.toFixed(4)),
      damagePitch: Number(damagePitch.value.toFixed(5)),
      damageRoll: Number(damageRoll.value.toFixed(5)),
      punchPitch: Number(punchPitch.value.toFixed(5)),
      firePunchPitch: Number(firePitch.value.toFixed(5)),
      viewTilt: Number(viewTilt.toFixed(5)),
    };
  }

  return {
    snap,
    tick,
    punchFov,
    settleShiftFov,
    addShakeTrauma,
    addShove,
    triggerShiftSurge,
    addPitchBump,
    addRecoilKick,
    consumeRecoilPullDown,
    addViewPunch,
    setViewTilt,
    addFireKick,
    addDamageKick,
    getAimRay,
    getState,
    /** Footstep clock shared with the viewmodel bob. */
    get bobPhase() {
      return bobPhase;
    },
  };
}
