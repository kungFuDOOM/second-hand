import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.js';
import { BRACE, characterById } from './characters.js';
import {
  GAMEPAD_TUNING,
  applyExponentialFriction,
  smoothstep01,
  steerAir,
  stepAdsProgress,
  stepGroundVelocity,
  strideLength,
} from '../core/feelMath.js';

// SECOND HAND Source-style movement tuning (PLAN.md section 2, campaign section 13.2).
export const PLAYER_TUNING = Object.freeze({
  // Capsule dimensions and eye heights (meters).
  radius: 0.38,
  standHeight: 1.8,
  crouchHeight: 1.05,
  standEyeHeight: 1.64,
  crouchEyeHeight: 0.96,
  slideEyeHeight: 0.8,
  crouchTransitionTime: 0.35, // smooth eye-height settle time for crouch/uncrouch (s)

  // Target horizontal movement speeds (m/s).
  walkSpeed: 5.4,
  sprintSpeed: 8.8,
  crouchSpeed: 2.7,
  adsSpeed: 3.1,

  // Frame-rate independent ground movement rates (exponential damp tracking, matching BVS).
  groundFriction: 6.0,
  stopSpeed: 2.5,
  groundAccel: 11.0,
  ground: Object.freeze({
    startRate: 16.0, // off the mark and into a walk
    sprintRate: 7.5, // from a walk up to a sprint
    stopRate: 13.0,
    turnRate: 21.0, // pushing back against where he is going
    crisp: 5.0, // m/s2 on top, which finishes the job
    walkSpeed: 5.4,
  }),
  adsInTime: 0.2,
  adsOutTime: 0.17,

  // Quake/Source air movement: zero air friction, low wish-speed cap for curved air strafes.
  airAccel: 11.5, // air acceleration multiplier (10 to 12 range)
  airWishSpeedCap: 0.75, // low air wish-speed cap enabling curved air strafing (m/s)
  airControl: Object.freeze({ accel: 13.0, control: 4.2 }), // steering and braking in the air, up to this speed
  airSpeedCapMultiplier: 1.35, // hard air speed cap = sprintSpeed * 1.35 (~11.88 m/s)

  // Jump physics (~1.125 m apex), coyote grace window, and pre-land jump buffer.
  jumpSpeed: 6.0,
  gravity: 16.0,
  coyoteTime: 0.11, // grace window after walking off a ledge (s)
  jumpBufferTime: 0.12, // pre-landing jump buffer window (s)

  // Crouch slide: one-time boost from >=90% sprint speed, ramping friction, downhill gain.
  slideEntrySpeedRatio: 0.9, // minimum fraction of sprintSpeed required to initiate a slide
  slideBoostMultiplier: 1.35, // one-time entry speed boost multiplier
  slideMaxSpeed: 8.8 * 1.35, // hard cap on slide speed (~11.88 m/s)
  slideStartFriction: 0.6, // very low opening friction for slick initial glide
  slideEndFriction: 6.0, // normal ground friction reached by end of slide ramp
  slideFrictionRampTime: 0.85, // duration over which slide friction ramps up (s)
  slideSteerRate: 1.8, // gentle lateral steering rate during a slide (rad/s)
  slideDownhillFactor: 0.45, // gravitational drop converted into speed on downhill ramps
  slideBoostCooldown: 1.0, // cooldown before another slide boost can trigger (s)

  // Landing impact scaling fed into camera.js two-stage landing dip.
  landingMinSpeed: 1.2, // minimum downward fall speed to trigger a landing dip (m/s)
  landingImpactDivisor: 7.0, // impact = fallSpeed / 7.0 (campaign section 13.2)
  landingImpactMax: 2.4, // upper clamp on landing impact impulse

  // Weapon & traversal helpers.
  sprintToFireTime: 0.15,
  stepHeight: 0.35,
  groundSnap: 0.35,
  maxPitch: Math.PI * 0.49,
});

export const PLAYER_HEALTH_TUNING = Object.freeze({
  maxHealth: 100,
  regenDelay: 4.0, // seconds without damage before regen starts
  regenRate: 25.0, // HP/s regeneration rate
  lowHealthThreshold: 30,
  deathDuration: 1.2, // seconds of slow camera drop and fade before respawn
});

export const PLAYER_ARMOR_TUNING = Object.freeze({
  maxArmor: 100,
  startArmor: 50, // fresh mission, respawn, and the floor after a checkpoint restore
  absorb: 0.75, // share of each hit taken by armor until it is depleted
});

function wrapAngle(rad) {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * Grounded military sci-fi first-person movement controller with Quake/Source
 * ground friction, projection-clamped acceleration, curved air strafing,
 * jump buffering, coyote time, and friction-ramped crouch sliding.
 * Nothing resets on a timeline shift (shift swaps only the CollisionWorld passed to tick).
 */
export function createPlayer({
  settings,
  events = null,
  spawn = { x: 0, y: 0, z: 5.2, yaw: 0, pitch: 0 },
} = {}) {
  const pos = new THREE.Vector3(spawn.x ?? 0, spawn.y ?? 0, spawn.z ?? 5.2);
  const vel = new THREE.Vector3(0, 0, 0);

  let yaw = wrapAngle(spawn.yaw ?? 0);
  let pitch = clamp(spawn.pitch ?? 0, -PLAYER_TUNING.maxPitch, PLAYER_TUNING.maxPitch);

  // Health, regeneration, and death/respawn state (never reset by timeline shift).
  let health = PLAYER_HEALTH_TUNING.maxHealth;
  let armor = PLAYER_ARMOR_TUNING.startArmor; // never regenerates, only pickups add to it
  let dead = false;
  let deathTimer = 0;
  let timeSinceDamage = PLAYER_HEALTH_TUNING.regenDelay;
  let lastDamageYaw = 0;
  let lastDamageAmount = 0;

  let grounded = true;
  let crouching = false;
  let sliding = false;
  let sprinting = false;
  let ads = false;
  let height = PLAYER_TUNING.standHeight;

  let adsProgress = 0;
  let adsBlend = 0;
  let sprintBlend = 0;
  let sprintLock = false;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let deferredSlide = false;
  let slideElapsed = 0;
  let slideBoostCooldownTimer = 0;
  let sprintToFireTimer = 0;
  let strafeInput = 0;
  // World XZ direction the player is trying to move this frame, scaled by stick or key amount.
  const wish = { x: 0, z: 0 };

  // Per-tick collision & motion event signals consumed by camera.js / audio / tests.
  let lastLanded = false;
  let lastLandSpeed = 0;
  let lastLandImpact = 0;
  let lastHitWall = false;
  let lastHitCeiling = false;
  let lastSteppedUp = false;
  let lastStepDeltaY = 0;
  let lastBlockingBoxId = null;
  let character = characterById('holt');
  let speedCap = null;
  let braceHold = 0;
  let braceBlend = 0;
  let stridePhase = 0; // 0..2 pi over a left and a right step; the head and the gun bob on it
  let stepsTaken = 0;
  const stepEvent = { kind: 'step', speed: 0, strength: 0, left: false };

  /** A boot on the floor ('step', 'land' or 'slide'), for the sound of it. `strength` 0..1. */
  function footfall(kind, strength) {
    stepEvent.kind = kind;
    stepEvent.speed = getHorizSpeed();
    stepEvent.strength = clamp(strength, 0, 1);
    stepEvent.left = stepsTaken % 2 === 0;
    stepsTaken += 1;
    events?.emit('footstep', stepEvent);
  }

  /** Steps fall by distance walked, so the cadence always fits the speed. The bob is lowest as the foot lands. */
  function walkStride(dt) {
    const speed = getHorizSpeed();
    if (!grounded || sliding || speed < 0.5) return;
    const foot = (phase) => Math.floor((phase - Math.PI * 0.75) / Math.PI);
    const next = stridePhase + (Math.PI * speed * dt) / strideLength(speed);
    const fell = foot(next) !== foot(stridePhase);
    stridePhase = next % (Math.PI * 2);
    if (fell) footfall('step', (crouching ? 0.3 : 0.55) * clamp(speed / PLAYER_TUNING.walkSpeed, 0.4, 1.6));
  }

  function getHorizSpeed() {
    return Math.hypot(vel.x, vel.z);
  }

  function getSpeed() {
    return Math.hypot(vel.x, vel.y, vel.z);
  }

  function getTargetEyeHeight() {
    if (sliding) return PLAYER_TUNING.slideEyeHeight;
    if (crouching) return PLAYER_TUNING.crouchEyeHeight;
    return PLAYER_TUNING.standEyeHeight;
  }

  function getMaxAirSpeed() {
    return (speedCap?.sprint ?? character.sprint) * PLAYER_TUNING.airSpeedCapMultiplier;
  }

  function computeLandingImpact(fallSpeed) {
    if (fallSpeed <= PLAYER_TUNING.landingMinSpeed) return 0;
    return clamp(
      fallSpeed / PLAYER_TUNING.landingImpactDivisor,
      0,
      PLAYER_TUNING.landingImpactMax
    );
  }

  function canStandAtCurrentPos(collision) {
    return (
      !collision ||
      collision.hasHeadroom(
        pos.x,
        pos.y,
        pos.z,
        PLAYER_TUNING.radius,
        PLAYER_TUNING.standHeight
      )
    );
  }

  /**
   * Classic Quake/Source ground friction: scales drop by max(speed, stopSpeed)
   * so low speeds come to a crisp halt without long exponential tails.
   */
  function applyGroundFriction(friction, dt) {
    const speed = getHorizSpeed();
    if (speed < 1e-4) {
      vel.x = 0;
      vel.z = 0;
      return;
    }

    const control = speed < PLAYER_TUNING.stopSpeed ? PLAYER_TUNING.stopSpeed : speed;
    const drop = control * friction * dt;
    let newSpeed = speed - drop;
    if (newSpeed < 0) newSpeed = 0;

    const scale = newSpeed / speed;
    vel.x *= scale;
    vel.z *= scale;
  }

  /**
   * Classic Quake/Source ground acceleration: projects current horizontal velocity
   * onto wishDir (currentspeed vs addspeed) so strafing and direction changes snap cleanly.
   */
  function accelerateGround(wishDirX, wishDirZ, wishSpeed, dt) {
    if (wishSpeed <= 0) return;
    const currentSpeed = vel.x * wishDirX + vel.z * wishDirZ;
    const addSpeed = wishSpeed - currentSpeed;
    if (addSpeed <= 0) return;

    let accelSpeed = PLAYER_TUNING.groundAccel * wishSpeed * dt;
    if (accelSpeed > addSpeed) {
      accelSpeed = addSpeed;
    }

    vel.x += accelSpeed * wishDirX;
    vel.z += accelSpeed * wishDirZ;
  }

  /**
   * Frame-rate independent curved air strafing (substepped <= 1/120 s so trajectories
   * stay identical across 30/60/120 Hz ProMotion refresh rates).
   */
  function accelerateAir(wishDirX, wishDirZ, wishSpeed, dt) {
    if (wishSpeed <= 0 || dt <= 0) return;
    const subSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const stepDt = dt / subSteps;
    const cappedWishSpeed = Math.min(wishSpeed, PLAYER_TUNING.airWishSpeedCap);
    const maxAirSpeed = getMaxAirSpeed();
    for (let s = 0; s < subSteps; s++) {
      const currentSpeed = vel.x * wishDirX + vel.z * wishDirZ;
      const addSpeed = cappedWishSpeed - currentSpeed;
      if (addSpeed <= 0) break;
      let accelSpeed = PLAYER_TUNING.airAccel * wishSpeed * stepDt;
      if (accelSpeed > addSpeed) accelSpeed = addSpeed;
      vel.x += accelSpeed * wishDirX;
      vel.z += accelSpeed * wishDirZ;
      const speedAfter = getHorizSpeed();
      if (speedAfter > maxAirSpeed) {
        const capScale = maxAirSpeed / speedAfter;
        vel.x *= capScale;
        vel.z *= capScale;
      }
    }
  }

  /**
   * Starts a crouch slide along the current horizontal velocity vector, applying
   * a one-time 1.35x speed boost (capped at slideMaxSpeed) when boost cooldown is ready.
   */
  function beginSlide(currentSpeed, wishDirX, wishDirZ, wishLen, fwdX, fwdZ) {
    sliding = true;
    footfall('slide', currentSpeed / PLAYER_TUNING.slideMaxSpeed);
    crouching = true;
    sprinting = false;
    ads = false;
    deferredSlide = false;
    slideElapsed = 0;
    height = PLAYER_TUNING.crouchHeight;

    let dirX = fwdX;
    let dirZ = fwdZ;
    if (currentSpeed > 0.25) {
      dirX = vel.x / currentSpeed;
      dirZ = vel.z / currentSpeed;
    } else if (wishLen > 0.1) {
      dirX = wishDirX;
      dirZ = wishDirZ;
    }

    if (slideBoostCooldownTimer <= 0) {
      const boostedSpeed = Math.min(
        currentSpeed * PLAYER_TUNING.slideBoostMultiplier,
        PLAYER_TUNING.slideMaxSpeed
      );
      vel.x = dirX * boostedSpeed;
      vel.z = dirZ * boostedSpeed;
      slideBoostCooldownTimer = PLAYER_TUNING.slideBoostCooldown;
    }
  }

  function endSlide(wantsStand, collision) {
    sliding = false;
    slideElapsed = 0;
    if (wantsStand && canStandAtCurrentPos(collision)) {
      crouching = false;
      height = PLAYER_TUNING.standHeight;
    } else {
      crouching = true;
      height = PLAYER_TUNING.crouchHeight;
    }
  }

  function getDebugSnapshot() {
    return {
      speed: Number(getHorizSpeed().toFixed(4)),
      grounded,
      sliding,
      coyote: grounded ? 0 : Number(coyoteTimer.toFixed(4)),
      buffered: Number(jumpBufferTimer.toFixed(4)),
    };
  }

  function teleport(x, y, z, nextYaw = null, nextPitch = null, collision = null) {
    pos.set(x, y, z);
    vel.set(0, 0, 0);
    if (typeof nextYaw === 'number' && !Number.isNaN(nextYaw)) {
      yaw = wrapAngle(nextYaw);
    }
    if (typeof nextPitch === 'number' && !Number.isNaN(nextPitch)) {
      pitch = clamp(nextPitch, -PLAYER_TUNING.maxPitch, PLAYER_TUNING.maxPitch);
    }

    crouching = false;
    sliding = false;
    sprinting = false;
    sprintLock = false;
    ads = false;
    adsProgress = 0;
    adsBlend = 0;
    sprintBlend = 0;
    height = PLAYER_TUNING.standHeight;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    deferredSlide = false;
    slideElapsed = 0;
    slideBoostCooldownTimer = 0;
    sprintToFireTimer = 0;
    strafeInput = 0;

    lastLanded = false;
    lastLandSpeed = 0;
    lastLandImpact = 0;
    lastHitWall = false;
    lastHitCeiling = false;
    lastSteppedUp = false;
    lastStepDeltaY = 0;
    lastBlockingBoxId = null;

    if (collision) {
      const floorY = collision.floorAt(pos.x, pos.z, pos.y + 0.05, PLAYER_TUNING.radius, 0.1);
      if (floorY > -Infinity && Math.abs(pos.y - floorY) <= 0.06) {
        pos.y = floorY;
        grounded = true;
        coyoteTimer = PLAYER_TUNING.coyoteTime;
      } else {
        grounded = false;
      }
    } else {
      grounded = y <= 0.02;
      if (grounded) coyoteTimer = PLAYER_TUNING.coyoteTime;
    }

    return getState();
  }

  function applyDamage(amount, { sourcePos = null, sourceId = null, timeline = null } = {}) {
    const dmg = Math.max(0, Number(amount) || 0);
    if (dead || dmg <= 0) {
      return { applied: false, damage: 0, absorbed: 0, health, armor, dead, yaw: 0 };
    }

    // Armor soaks its share first; whatever it cannot cover spills over to health.
    const absorbed = Math.min(armor, dmg * PLAYER_ARMOR_TUNING.absorb);
    armor = Math.max(0, armor - absorbed);
    if (armor < 1e-6) armor = 0;
    health = Math.max(0, health - (dmg - absorbed));
    timeSinceDamage = 0;

    // Direction bearing relative to player's current yaw (0 = front, +PI/2 = right, -PI/2 = left).
    let worldYaw = yaw;
    let relYaw = 0;
    if (sourcePos && typeof sourcePos.x === 'number' && typeof sourcePos.z === 'number') {
      const dx = sourcePos.x - pos.x;
      const dz = sourcePos.z - pos.z;
      if (dx * dx + dz * dz > 1e-6) {
        worldYaw = Math.atan2(-dx, -dz);
        relYaw = wrapAngle(yaw - worldYaw);
      }
    }
    lastDamageYaw = relYaw;
    lastDamageAmount = dmg;

    const lowHealth = health > 0 && health <= PLAYER_HEALTH_TUNING.lowHealthThreshold;
    events?.emit('playerDamaged', {
      amount: dmg,
      absorbed: Number(absorbed.toFixed(2)),
      armor: Number(armor.toFixed(2)),
      yaw: Number(relYaw.toFixed(4)),
      worldYaw: Number(worldYaw.toFixed(4)),
      health: Number(health.toFixed(2)),
      maxHealth: PLAYER_HEALTH_TUNING.maxHealth,
      lowHealth,
      sourcePos: sourcePos
        ? {
            x: Number(sourcePos.x.toFixed(3)),
            y: Number((sourcePos.y ?? 0).toFixed(3)),
            z: Number(sourcePos.z.toFixed(3)),
          }
        : null,
      sourceId,
      timeline,
    });

    if (health <= 0) {
      dead = true;
      deathTimer = 0;
      sprinting = false;
      sprintLock = false;
      sliding = false;
      deferredSlide = false;
      ads = false;
      adsProgress = 0;
      vel.x *= 0.25;
      vel.z *= 0.25;
      events?.emit('playerDied', {
        health: 0,
        respawnDelay: PLAYER_HEALTH_TUNING.deathDuration,
        timeline,
      });
    }

    return {
      applied: true,
      damage: dmg,
      absorbed: Number(absorbed.toFixed(2)),
      health: Number(health.toFixed(2)),
      armor: Number(armor.toFixed(2)),
      dead,
      lowHealth,
      yaw: Number(relYaw.toFixed(4)),
    };
  }

  function resetHealth() {
    health = PLAYER_HEALTH_TUNING.maxHealth;
    dead = false;
    deathTimer = 0;
    timeSinceDamage = PLAYER_HEALTH_TUNING.regenDelay;
    lastDamageYaw = 0;
    lastDamageAmount = 0;
  }

  /** Sets armor to the starting amount (or an explicit value). */
  function resetArmor(value = PLAYER_ARMOR_TUNING.startArmor) {
    armor = clamp(Number(value) || 0, 0, PLAYER_ARMOR_TUNING.maxArmor);
    return armor;
  }

  /** Checkpoint restore: a death starts over at 50, otherwise armor is topped up to at least 50. */
  function refillArmor() {
    return resetArmor(dead ? undefined : Math.max(armor, PLAYER_ARMOR_TUNING.startArmor));
  }

  /** Adds armor up to the cap and returns the amount actually gained. */
  function addArmor(amount) {
    const before = armor;
    if (!dead) resetArmor(armor + Math.max(0, Number(amount) || 0));
    return armor - before;
  }

  function tick(dt, cmd, collision, helpers = null) {
    if (dt <= 0) return;

    // While dead, lock all player inputs and advance the 1.2 s camera drop & fade timer.
    if (dead) {
      deathTimer = Math.min(PLAYER_HEALTH_TUNING.deathDuration, deathTimer + dt);
      sprinting = false;
      sprintLock = false;
      sliding = false;
      deferredSlide = false;
      // One frame events: left set, a death on a landing or a step would feed the camera every frame.
      lastLanded = false;
      lastLandSpeed = 0;
      lastLandImpact = 0;
      lastStepDeltaY = 0;
      ads = false;
      adsProgress = 0;
      adsBlend = damp(adsBlend, 0, 12, dt);
      sprintBlend = damp(sprintBlend, 0, 12, dt);
      strafeInput = 0;
      vel.x = damp(vel.x, 0, 8, dt);
      vel.z = damp(vel.z, 0, 8, dt);

      let dy = 0;
      if (!grounded) {
        dy = vel.y * dt - 0.5 * PLAYER_TUNING.gravity * dt * dt;
        vel.y -= PLAYER_TUNING.gravity * dt;
      }
      if (collision) {
        const res = collision.moveCapsule(pos, vel, dt, {
          radius: PLAYER_TUNING.radius,
          height,
          stepHeight: 0,
          groundSnap: PLAYER_TUNING.groundSnap,
          wasGrounded: grounded,
          dyOverride: dy,
        });
        grounded = res.grounded;
      } else {
        pos.y = Math.max(0, pos.y + dy);
        if (pos.y <= 0) {
          vel.y = 0;
          grounded = true;
        }
      }
      return;
    }

    // Health regeneration: starts after 4 s without damage at 25 HP/s.
    timeSinceDamage += dt;
    if (health < PLAYER_HEALTH_TUNING.maxHealth && timeSinceDamage >= PLAYER_HEALTH_TUNING.regenDelay) {
      health = Math.min(
        PLAYER_HEALTH_TUNING.maxHealth,
        health + PLAYER_HEALTH_TUNING.regenRate * dt
      );
    }

    const input = cmd || {};
    const sensBase = settings?.state?.sensitivity ?? 1.0;
    const adsSensScale = settings?.state?.adsSensitivityScale ?? 0.6;

    // 1. Direct 1:1 mouse/touch look + shaped gamepad stick look (with subtle BVS stick aim friction).
    const lookSens = sensBase * lerp(1.0, adsSensScale, adsBlend);
    let totalLookX = (input.lookX || 0) * lookSens;
    let totalLookY = (input.lookY || 0) * lookSens;

    // A thumb on glass and a thumb on a stick both slow down over an enemy; a mouse never does.
    const aimFriction = (input.touchLook || input.padX || input.padY) && helpers?.getAimFriction ? helpers.getAimFriction() : 1.0;
    if (input.touchLook) {
      totalLookX *= aimFriction;
      totalLookY *= aimFriction;
    }
    if (input.padX || input.padY) {
      const stickAds = lerp(1.0, GAMEPAD_TUNING.adsStickScale, adsBlend);
      const padScale = sensBase * stickAds * aimFriction;
      totalLookX += (input.padX || 0) * padScale;
      totalLookY += (input.padY || 0) * padScale;
    }

    if (totalLookX) {
      yaw = wrapAngle(yaw - totalLookX);
    }
    if (totalLookY) {
      // Pull-down cancels active upward recoil first so recoil recovery never overshoots below target.
      let pitchDelta = totalLookY;
      if (pitchDelta > 0 && helpers?.consumeRecoilPullDown) {
        pitchDelta = helpers.consumeRecoilPullDown(pitchDelta);
      }
      if (pitchDelta) {
        pitch = clamp(
          pitch - pitchDelta,
          -PLAYER_TUNING.maxPitch,
          PLAYER_TUNING.maxPitch
        );
      }
    }

    // 2. Movement wish direction in world XZ from yaw (yaw = 0 faces -Z).
    const moveX = clamp(input.moveX || 0, -1, 1);
    const moveZ = clamp(input.moveZ || 0, -1, 1);
    strafeInput = moveX;

    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let wishX = fwdX * moveZ + rightX * moveX;
    let wishZ = fwdZ * moveZ + rightZ * moveX;
    const rawWishLen = Math.hypot(wishX, wishZ);
    const wishScale = Math.min(1, rawWishLen);
    let wishDirX = 0;
    let wishDirZ = 0;
    if (rawWishLen > 1e-5) {
      wishDirX = wishX / rawWishLen;
      wishDirZ = wishZ / rawWishLen;
    }
    wish.x = wishDirX * wishScale;
    wish.z = wishDirZ * wishScale;

    // 3. Timers: coyote time, jump buffer, slide boost cooldown.
    if (grounded) {
      coyoteTimer = PLAYER_TUNING.coyoteTime;
    } else {
      coyoteTimer = Math.max(0, coyoteTimer - dt);
    }

    if (input.jumpPressed) {
      jumpBufferTimer = PLAYER_TUNING.jumpBufferTime;
    }

    if (slideBoostCooldownTimer > 0) {
      slideBoostCooldownTimer = Math.max(0, slideBoostCooldownTimer - dt);
    }

    // 4. Jump check BEFORE ground friction: a jump on the landing frame (or buffered)
    // leaves the ground immediately without applying ground friction that frame.
    let jumpedThisTick = false;
    if (jumpBufferTimer > 0 && (grounded || coyoteTimer > 0)) {
      if (sliding) {
        endSlide(!input.crouch, collision);
      }
      deferredSlide = false;
      vel.y = PLAYER_TUNING.jumpSpeed;
      grounded = false;
      coyoteTimer = 0;
      jumpBufferTimer = 0;
      jumpedThisTick = true;
    } else if (jumpBufferTimer > 0 && !input.jumpPressed) {
      jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);
    }

    // 5. Stance: BVS smoothstep ADS (0.20s in / 0.17s out), crouch headroom, slide, and L3 sprint toggle.
    ads = Boolean(input.ads && !sliding);
    adsProgress = stepAdsProgress(adsProgress, ads, dt, PLAYER_TUNING.adsInTime, PLAYER_TUNING.adsOutTime);
    adsBlend = smoothstep01(adsProgress);

    const sprintSpeed = speedCap?.sprint ?? character.sprint;
    const walkSpeed = speedCap?.walk ?? character.walk;
    const allowSlide = character.slide && speedCap?.slide !== false;
    const minSlideEntrySpeed = sprintSpeed * PLAYER_TUNING.slideEntrySpeedRatio;
    const currentHorizSpeed = getHorizSpeed();

    // Pressing crouch in the air queues a slide for the landing frame.
    if (!grounded && input.crouchPressed) {
      deferredSlide = true;
    }

    const wantsGroundSlide =
      !sliding &&
      grounded &&
      !jumpedThisTick &&
      currentHorizSpeed >= minSlideEntrySpeed &&
      (deferredSlide ||
        (Boolean(input.crouchPressed) && (sprinting || Boolean(input.sprint) || sprintLock)));

    if (wantsGroundSlide && allowSlide) {
      sprintLock = false;
      beginSlide(currentHorizSpeed, wishDirX, wishDirZ, rawWishLen, fwdX, fwdZ);
    } else if (grounded && deferredSlide) {
      // Landed too slowly to slide: consume deferred request cleanly.
      deferredSlide = false;
    }

    if (!sliding) {
      // Standard crouch / uncrouch with low-ceiling capsule headroom test.
      if (input.crouch) {
        crouching = true;
        sprintLock = false;
        height = PLAYER_TUNING.crouchHeight;
      } else if (crouching && canStandAtCurrentPos(collision)) {
        crouching = false;
        height = PLAYER_TUNING.standHeight;
      }

      // L3 controller sprint toggle: activates while pushing forward; cancels on stop/crouch/ADS/fire.
      if (input.sprintToggle && moveZ > 0.1 && !crouching && !ads && !input.fire) {
        sprintLock = !sprintLock;
      }
      if (moveZ <= 0.1 || crouching || ads || input.fire) {
        sprintLock = false;
      }

      // Sprint allowed when moving forward, standing, not ADSing, and not firing.
      const wantsSprint =
        (Boolean(input.sprint) || sprintLock) &&
        moveZ > 0.1 &&
        !crouching &&
        !ads &&
        !input.fire;

      sprinting = grounded ? wantsSprint : sprinting && wantsSprint;
    }

    sprintBlend = damp(sprintBlend, sprinting ? 1 : 0, 10, dt);

    // Sprint-to-fire delay (0.15 s).
    if (sprinting) {
      sprintToFireTimer = PLAYER_TUNING.sprintToFireTime;
    } else if (sprintToFireTimer > 0) {
      sprintToFireTimer = Math.max(0, sprintToFireTimer - dt);
    }

    // 6. Horizontal velocity update (Quake/Source ground friction + accel, slide ramp, or air strafe).
    let targetSpeed = walkSpeed;
    if (crouching) {
      targetSpeed = character.crouch;
    } else if (ads) {
      targetSpeed = character.ads;
    } else if (sprinting) {
      targetSpeed = sprintSpeed;
    }

    const still = grounded && getHorizSpeed() < 0.2;
    if (character.brace && still && (crouching || ads)) braceHold += dt;
    else braceHold = 0;
    const braceTarget = braceHold >= BRACE.holdSeconds ? 1 : 0;
    braceBlend = damp(braceBlend, braceTarget, braceTarget ? 10 : 18, dt);
    if (braceBlend < 1e-3) braceBlend = 0;

    if (sliding && grounded) {
      slideElapsed += dt;
      // Frame-rate independent exponential friction ramp over the slide.
      const rampT = clamp(slideElapsed / PLAYER_TUNING.slideFrictionRampTime, 0, 1);
      const slideFriction = lerp(
        PLAYER_TUNING.slideStartFriction,
        PLAYER_TUNING.slideEndFriction,
        rampT * rampT
      );
      applyExponentialFriction(vel, slideFriction, dt);

      // Gentle lateral steering along slide direction without adding free forward speed.
      const spd = getHorizSpeed();
      if (spd > 0.25 && rawWishLen > 0.05) {
        const curDirX = vel.x / spd;
        const curDirZ = vel.z / spd;
        const cross = curDirX * wishDirZ - curDirZ * wishDirX;
        const turnAngle = clamp(cross, -1, 1) * PLAYER_TUNING.slideSteerRate * dt;
        const cosA = Math.cos(turnAngle);
        const sinA = Math.sin(turnAngle);
        const nextDirX = curDirX * cosA - curDirZ * sinA;
        const nextDirZ = curDirX * sinA + curDirZ * cosA;
        vel.x = nextDirX * spd;
        vel.z = nextDirZ * spd;
      }
    } else if (grounded) {
      const wishSpeed = targetSpeed * wishScale;
      stepGroundVelocity(vel, wishDirX * wishSpeed, wishDirZ * wishSpeed, dt, PLAYER_TUNING.ground);
    } else {
      // Air: steering that bends and brakes the jump, then the substepped low wish-speed cap for curved air strafes.
      steerAir(vel, wishDirX, wishDirZ, wishScale, dt, PLAYER_TUNING.airControl);
      accelerateAir(wishDirX, wishDirZ, targetSpeed * wishScale, dt);
    }

    // 7. Vertical gravity integration (exact midpoint parabola -> ~1.125 m apex at any FPS).
    const wasGroundedForMove = grounded;
    const prevY = pos.y;
    let dy = 0;
    if (!grounded) {
      dy = vel.y * dt - 0.5 * PLAYER_TUNING.gravity * dt * dt;
      vel.y -= PLAYER_TUNING.gravity * dt;
    }

    // 8. Swept capsule collision resolution against active CollisionWorld (stairs/step-up unchanged).
    if (collision) {
      const result = collision.moveCapsule(pos, vel, dt, {
        radius: PLAYER_TUNING.radius,
        height,
        stepHeight: PLAYER_TUNING.stepHeight,
        groundSnap: PLAYER_TUNING.groundSnap,
        wasGrounded: wasGroundedForMove,
        dyOverride: dy,
      });

      grounded = result.grounded;
      lastLanded = result.landed;
      lastLandSpeed = result.landSpeed;
      lastLandImpact = result.landed ? computeLandingImpact(result.landSpeed) : 0;
      lastHitWall = result.hitWall;
      lastHitCeiling = result.hitCeiling;
      lastSteppedUp = result.steppedUp;
      lastStepDeltaY = result.stepDeltaY;
      lastBlockingBoxId = result.blockingBox ? result.blockingBox.id : null;
    } else {
      pos.x += vel.x * dt;
      pos.y += dy;
      pos.z += vel.z * dt;
      lastHitWall = false;
      lastHitCeiling = false;
      lastSteppedUp = false;
      lastStepDeltaY = 0;
      lastBlockingBoxId = null;
      if (pos.y <= 0) {
        lastLanded = !wasGroundedForMove && vel.y < 0;
        lastLandSpeed = lastLanded ? -vel.y : 0;
        lastLandImpact = lastLanded ? computeLandingImpact(lastLandSpeed) : 0;
        pos.y = 0;
        vel.y = 0;
        grounded = true;
      } else {
        lastLanded = false;
        lastLandSpeed = 0;
        lastLandImpact = 0;
        grounded = false;
      }
    }

    if (lastLandImpact > 0) footfall('land', lastLandImpact / 1.4);
    walkStride(dt);

    // 9. Post-move slide updates: downhill ramp gain, slide exit, and deferred landing slide.
    if (sliding) {
      if (!grounded) {
        // Slid off a ledge: exit ground slide while carrying momentum cleanly into the air.
        endSlide(!input.crouch, collision);
      } else {
        // Slight downhill speed gain on ramps/descents via gravitational potential conversion.
        const verticalDrop = prevY - pos.y;
        const spdNow = getHorizSpeed();
        if (wasGroundedForMove && verticalDrop > 0.0005 && spdNow > 0.25) {
          const gainedSpeed = Math.min(
            PLAYER_TUNING.slideMaxSpeed,
            Math.sqrt(
              spdNow * spdNow +
                2 * PLAYER_TUNING.gravity * PLAYER_TUNING.slideDownhillFactor * verticalDrop
            )
          );
          const scale = gainedSpeed / spdNow;
          vel.x *= scale;
          vel.z *= scale;
        }

        // Slide ends naturally once horizontal speed drops below crouch walk speed.
        if (getHorizSpeed() < PLAYER_TUNING.crouchSpeed) {
          endSlide(!input.crouch, collision);
        }
      }
    } else if (lastLanded && deferredSlide && jumpBufferTimer <= 0) {
      // Crouch was pressed in the air: trigger deferred slide immediately on landing frame.
      const landingHorizSpeed = getHorizSpeed();
      if (landingHorizSpeed >= minSlideEntrySpeed) {
        beginSlide(landingHorizSpeed, wishDirX, wishDirZ, rawWishLen, fwdX, fwdZ);
      } else {
        deferredSlide = false;
      }
    }
  }

  function getState() {
    const horizSpeed = getHorizSpeed();
    const speed = getSpeed();
    return {
      x: Number(pos.x.toFixed(4)),
      y: Number(pos.y.toFixed(4)),
      z: Number(pos.z.toFixed(4)),
      vx: Number(vel.x.toFixed(4)),
      vy: Number(vel.y.toFixed(4)),
      vz: Number(vel.z.toFixed(4)),
      horizSpeed: Number(horizSpeed.toFixed(4)),
      speed: Number(speed.toFixed(4)),
      yaw: Number(yaw.toFixed(4)),
      pitch: Number(pitch.toFixed(4)),
      grounded,
      crouching,
      sliding,
      sprinting,
      ads,
      adsBlend: Number(adsBlend.toFixed(3)),
      sprintBlend: Number(sprintBlend.toFixed(3)),
      canFire: !dead && !sprinting && sprintToFireTimer <= 0,
      sprintToFireTimer: Number(sprintToFireTimer.toFixed(4)),
      coyoteTimer: Number(coyoteTimer.toFixed(4)),
      jumpBufferTimer: Number(jumpBufferTimer.toFixed(4)),
      slideElapsed: Number(slideElapsed.toFixed(4)),
      slideBoostCooldown: Number(slideBoostCooldownTimer.toFixed(4)),
      deferredSlide,
      height,
      targetEyeHeight: getTargetEyeHeight(),
      health: Number(health.toFixed(2)),
      maxHealth: PLAYER_HEALTH_TUNING.maxHealth,
      armor: Number(armor.toFixed(2)),
      maxArmor: PLAYER_ARMOR_TUNING.maxArmor,
      dead,
      lowHealth: health > 0 && health <= PLAYER_HEALTH_TUNING.lowHealthThreshold,
      deathTimer: Number(deathTimer.toFixed(4)),
      deathProgress: Number(
        clamp(deathTimer / PLAYER_HEALTH_TUNING.deathDuration, 0, 1).toFixed(4)
      ),
      timeSinceDamage: Number(timeSinceDamage.toFixed(3)),
      lastDamageYaw: Number(lastDamageYaw.toFixed(4)),
      lastDamageAmount,
      lastLanded,
      lastLandSpeed: Number(lastLandSpeed.toFixed(4)),
      lastLandImpact: Number(lastLandImpact.toFixed(4)),
      lastHitWall,
      lastSteppedUp,
      lastBlockingBoxId,
      debug: getDebugSnapshot(),
    };
  }

  return {
    pos,
    vel,
    tuning: PLAYER_TUNING,
    wish,

    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    get grounded() {
      return grounded;
    },
    get crouching() {
      return crouching;
    },
    get sliding() {
      return sliding;
    },
    get sprinting() {
      return sprinting;
    },
    get ads() {
      return ads;
    },
    get adsBlend() {
      return adsBlend;
    },
    get stridePhase() {
      return stridePhase;
    },
    get braceBlend() {
      return braceBlend;
    },
    get characterId() {
      return character.id;
    },
    get sprintBlend() {
      return sprintBlend;
    },
    get height() {
      return height;
    },
    get targetEyeHeight() {
      return getTargetEyeHeight();
    },
    get horizSpeed() {
      return getHorizSpeed();
    },
    get speed() {
      return getSpeed();
    },
    get fallSpeed() {
      return grounded ? 0 : Math.max(0, -vel.y);
    },
    get canFire() {
      return !dead && !sprinting && sprintToFireTimer <= 0;
    },
    get health() {
      return health;
    },
    get maxHealth() {
      return PLAYER_HEALTH_TUNING.maxHealth;
    },
    get armor() {
      return armor;
    },
    get maxArmor() {
      return PLAYER_ARMOR_TUNING.maxArmor;
    },
    get dead() {
      return dead;
    },
    get lowHealth() {
      return health > 0 && health <= PLAYER_HEALTH_TUNING.lowHealthThreshold;
    },
    get deathTimer() {
      return deathTimer;
    },
    get deathProgress() {
      return clamp(deathTimer / PLAYER_HEALTH_TUNING.deathDuration, 0, 1);
    },
    get readyToRespawn() {
      return dead && deathTimer >= PLAYER_HEALTH_TUNING.deathDuration;
    },
    get timeSinceDamage() {
      return timeSinceDamage;
    },
    get sprintToFireTimer() {
      return sprintToFireTimer;
    },
    get strafeInput() {
      return strafeInput;
    },
    get lastLanded() {
      return lastLanded;
    },
    get lastLandSpeed() {
      return lastLandSpeed;
    },
    get lastLandImpact() {
      return lastLandImpact;
    },
    get lastHitWall() {
      return lastHitWall;
    },
    get lastHitCeiling() {
      return lastHitCeiling;
    },
    get lastSteppedUp() {
      return lastSteppedUp;
    },
    get lastStepDeltaY() {
      return lastStepDeltaY;
    },
    get lastBlockingBoxId() {
      return lastBlockingBoxId;
    },
    get debug() {
      return getDebugSnapshot();
    },

    setLook(nextYaw, nextPitch) {
      if (typeof nextYaw === 'number' && !Number.isNaN(nextYaw)) {
        yaw = wrapAngle(nextYaw);
      }
      if (typeof nextPitch === 'number' && !Number.isNaN(nextPitch)) {
        pitch = clamp(nextPitch, -PLAYER_TUNING.maxPitch, PLAYER_TUNING.maxPitch);
      }
    },

    setCharacter(id) {
      character = characterById(id);
      braceHold = 0;
      braceBlend = 0;
      return character.id;
    },
    setSpeedCap(cap) {
      speedCap = cap && typeof cap === 'object' ? { ...cap } : null;
    },
    applyDamage,
    resetHealth,
    resetArmor,
    refillArmor,
    addArmor,
    teleport,
    tick,
    getState,
  };
}
