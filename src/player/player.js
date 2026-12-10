import * as THREE from 'three';
import { clamp, damp, lerp } from '../core/math.js';

// SECOND HAND movement tuning (campaign section 13.2 & PLAN.md section 2).
export const PLAYER_TUNING = Object.freeze({
  radius: 0.38,
  standHeight: 1.8,
  crouchHeight: 1.05,
  standEyeHeight: 1.64,
  crouchEyeHeight: 0.96,
  slideEyeHeight: 0.8,

  walkSpeed: 5.4,
  sprintSpeed: 8.8,
  crouchSpeed: 2.7,
  adsSpeed: 3.1,

  groundAccel: 12,
  airAccel: 4,
  slideAccel: 16,

  jumpSpeed: 6.0,
  gravity: 16.0,
  coyoteTime: 0.1,
  jumpBufferTime: 0.12,

  slideDuration: 0.7,
  slideStartSpeed: 11.5,
  slideEndSpeed: 4.5,
  slideCooldown: 0.25,
  slideMinEntrySpeed: 5.0,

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

function wrapAngle(rad) {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * Grounded military sci-fi first-person movement controller.
 * Nothing resets on a timeline shift (U4 swaps only the CollisionWorld passed to tick).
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

  let adsBlend = 0;
  let sprintBlend = 0;
  let coyoteTimer = 0;
  let jumpBufferTimer = 0;
  let slideTimer = 0;
  let slideCooldownTimer = 0;
  let slideDirX = 0;
  let slideDirZ = -1;
  let sprintToFireTimer = 0;
  let strafeInput = 0;

  // Per-tick collision & motion event signals consumed by camera.js / audio / tests.
  let lastLanded = false;
  let lastLandSpeed = 0;
  let lastHitWall = false;
  let lastHitCeiling = false;
  let lastSteppedUp = false;
  let lastStepDeltaY = 0;
  let lastBlockingBoxId = null;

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
    ads = false;
    adsBlend = 0;
    sprintBlend = 0;
    height = PLAYER_TUNING.standHeight;
    coyoteTimer = 0;
    jumpBufferTimer = 0;
    slideTimer = 0;
    slideCooldownTimer = 0;
    sprintToFireTimer = 0;
    strafeInput = 0;

    lastLanded = false;
    lastLandSpeed = 0;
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
    }

    return getState();
  }

  function applyDamage(amount, { sourcePos = null, sourceId = null, timeline = null } = {}) {
    const dmg = Math.max(0, Number(amount) || 0);
    if (dead || dmg <= 0) {
      return { applied: false, damage: 0, health, dead, yaw: 0 };
    }

    health = Math.max(0, health - dmg);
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
      sliding = false;
      ads = false;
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
      health: Number(health.toFixed(2)),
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

  function tick(dt, cmd, collision) {
    if (dt <= 0) return;

    // While dead, lock all player inputs and advance the 1.2 s camera drop & fade timer.
    if (dead) {
      deathTimer = Math.min(PLAYER_HEALTH_TUNING.deathDuration, deathTimer + dt);
      sprinting = false;
      sliding = false;
      ads = false;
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

    // 1. Raw 1:1 mouse/stick look (zero smoothing per campaign 13.1).
    const lookSens = sensBase * lerp(1.0, adsSensScale, adsBlend);
    if (input.lookX) {
      yaw = wrapAngle(yaw - input.lookX * lookSens);
    }
    if (input.lookY) {
      pitch = clamp(
        pitch - input.lookY * lookSens,
        -PLAYER_TUNING.maxPitch,
        PLAYER_TUNING.maxPitch
      );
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
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    // 3. Timers: coyote time, jump buffer, slide cooldown.
    if (grounded) {
      coyoteTimer = PLAYER_TUNING.coyoteTime;
    } else {
      coyoteTimer = Math.max(0, coyoteTimer - dt);
    }

    if (input.jumpPressed) {
      jumpBufferTimer = PLAYER_TUNING.jumpBufferTime;
    } else {
      jumpBufferTimer = Math.max(0, jumpBufferTimer - dt);
    }

    if (slideCooldownTimer > 0) {
      slideCooldownTimer = Math.max(0, slideCooldownTimer - dt);
    }

    // 4. Stance: ADS, slide trigger, crouch headroom, and sprint.
    ads = Boolean(input.ads && !sliding);
    adsBlend = damp(adsBlend, ads ? 1 : 0, 14, dt);

    const currentHorizSpeed = getHorizSpeed();
    const canStartSlide =
      !sliding &&
      grounded &&
      slideCooldownTimer <= 0 &&
      Boolean(input.crouchPressed) &&
      (sprinting || (Boolean(input.sprint) && currentHorizSpeed >= PLAYER_TUNING.slideMinEntrySpeed));

    if (canStartSlide) {
      sliding = true;
      crouching = true;
      sprinting = false;
      ads = false;
      slideTimer = PLAYER_TUNING.slideDuration;
      height = PLAYER_TUNING.crouchHeight;

      // Lock initial slide vector to current travel direction (or forward).
      if (currentHorizSpeed > 0.5) {
        slideDirX = vel.x / currentHorizSpeed;
        slideDirZ = vel.z / currentHorizSpeed;
      } else if (wishLen > 0.1) {
        slideDirX = wishX / wishLen;
        slideDirZ = wishZ / wishLen;
      } else {
        slideDirX = fwdX;
        slideDirZ = fwdZ;
      }

      // Immediate slide burst at 11.5 m/s.
      vel.x = slideDirX * PLAYER_TUNING.slideStartSpeed;
      vel.z = slideDirZ * PLAYER_TUNING.slideStartSpeed;
    }

    if (sliding) {
      slideTimer -= dt;
      const elapsed = PLAYER_TUNING.slideDuration - Math.max(0, slideTimer);
      const progress = clamp(elapsed / PLAYER_TUNING.slideDuration, 0, 1);
      const targetSlideSpeed = lerp(
        PLAYER_TUNING.slideStartSpeed,
        PLAYER_TUNING.slideEndSpeed,
        progress
      );

      // Allow subtle lateral steering while preserving slide momentum.
      if (wishLen > 0.1) {
        const steerRate = 1.6 * dt;
        slideDirX += wishX * steerRate;
        slideDirZ += wishZ * steerRate;
        const dirLen = Math.hypot(slideDirX, slideDirZ);
        if (dirLen > 1e-4) {
          slideDirX /= dirLen;
          slideDirZ /= dirLen;
        }
      }

      vel.x = damp(vel.x, slideDirX * targetSlideSpeed, PLAYER_TUNING.slideAccel, dt);
      vel.z = damp(vel.z, slideDirZ * targetSlideSpeed, PLAYER_TUNING.slideAccel, dt);

      const wallStalled = elapsed > 0.12 && getHorizSpeed() < 2.0;
      if (slideTimer <= 0 || wallStalled) {
        sliding = false;
        slideTimer = 0;
        slideCooldownTimer = PLAYER_TUNING.slideCooldown;
        const wantsStand = !input.crouch;
        const canStand =
          !collision ||
          collision.hasHeadroom(
            pos.x,
            pos.y,
            pos.z,
            PLAYER_TUNING.radius,
            PLAYER_TUNING.standHeight
          );
        crouching = !(wantsStand && canStand);
        height = crouching ? PLAYER_TUNING.crouchHeight : PLAYER_TUNING.standHeight;
      }
    } else {
      // Standard crouch / stand headroom transition.
      if (input.crouch) {
        crouching = true;
        height = PLAYER_TUNING.crouchHeight;
      } else if (crouching) {
        const canStand =
          !collision ||
          collision.hasHeadroom(
            pos.x,
            pos.y,
            pos.z,
            PLAYER_TUNING.radius,
            PLAYER_TUNING.standHeight
          );
        if (canStand) {
          crouching = false;
          height = PLAYER_TUNING.standHeight;
        }
      }

      // Sprint allowed when moving forward, standing, not ADSing, and not firing.
      const wantsSprint =
        Boolean(input.sprint) &&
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

    // 5. Horizontal acceleration (walk 5.4, sprint 8.8, crouch 2.7, ADS 3.1).
    if (!sliding) {
      let targetSpeed = PLAYER_TUNING.walkSpeed;
      if (crouching) {
        targetSpeed = PLAYER_TUNING.crouchSpeed;
      } else if (ads) {
        targetSpeed = PLAYER_TUNING.adsSpeed;
      } else if (sprinting) {
        targetSpeed = PLAYER_TUNING.sprintSpeed;
      }

      if (grounded) {
        const targetVx = wishX * targetSpeed;
        const targetVz = wishZ * targetSpeed;
        vel.x = damp(vel.x, targetVx, PLAYER_TUNING.groundAccel, dt);
        vel.z = damp(vel.z, targetVz, PLAYER_TUNING.groundAccel, dt);
        if (wishLen === 0 && Math.hypot(vel.x, vel.z) < 0.01) {
          vel.x = 0;
          vel.z = 0;
        }
      } else if (wishLen > 0.001) {
        // Air control at AIR_ACCEL = 4; slide-jump excess speed decays naturally at rate 4.
        const targetVx = wishX * targetSpeed;
        const targetVz = wishZ * targetSpeed;
        vel.x = damp(vel.x, targetVx, PLAYER_TUNING.airAccel, dt);
        vel.z = damp(vel.z, targetVz, PLAYER_TUNING.airAccel, dt);
      }
    }

    // 6. Jump execution (grounded or within 0.1 s coyote window, plus jump buffer).
    let wasGroundedForMove = grounded;
    if (jumpBufferTimer > 0 && (grounded || coyoteTimer > 0)) {
      if (sliding) {
        sliding = false;
        slideTimer = 0;
        slideCooldownTimer = PLAYER_TUNING.slideCooldown;
        const canStand =
          !collision ||
          collision.hasHeadroom(
            pos.x,
            pos.y,
            pos.z,
            PLAYER_TUNING.radius,
            PLAYER_TUNING.standHeight
          );
        if (canStand && !input.crouch) {
          crouching = false;
          height = PLAYER_TUNING.standHeight;
        }
      }
      vel.y = PLAYER_TUNING.jumpSpeed;
      grounded = false;
      wasGroundedForMove = false;
      coyoteTimer = 0;
      jumpBufferTimer = 0;
    }

    // 7. Vertical gravity integration (exact midpoint parabola -> ~1.125 m apex at any FPS).
    let dy = 0;
    if (!grounded) {
      dy = vel.y * dt - 0.5 * PLAYER_TUNING.gravity * dt * dt;
      vel.y -= PLAYER_TUNING.gravity * dt;
    }

    // 8. Swept capsule collision resolution against active CollisionWorld.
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
        pos.y = 0;
        vel.y = 0;
        grounded = true;
      } else {
        lastLanded = false;
        lastLandSpeed = 0;
        grounded = false;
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
      slideTimer: Number(slideTimer.toFixed(4)),
      height,
      targetEyeHeight: getTargetEyeHeight(),
      health: Number(health.toFixed(2)),
      maxHealth: PLAYER_HEALTH_TUNING.maxHealth,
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
      lastHitWall,
      lastSteppedUp,
      lastBlockingBoxId,
    };
  }

  return {
    pos,
    vel,
    tuning: PLAYER_TUNING,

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

    setLook(nextYaw, nextPitch) {
      if (typeof nextYaw === 'number' && !Number.isNaN(nextYaw)) {
        yaw = wrapAngle(nextYaw);
      }
      if (typeof nextPitch === 'number' && !Number.isNaN(nextPitch)) {
        pitch = clamp(nextPitch, -PLAYER_TUNING.maxPitch, PLAYER_TUNING.maxPitch);
      }
    },

    applyDamage,
    resetHealth,
    teleport,
    tick,
    getState,
  };
}
