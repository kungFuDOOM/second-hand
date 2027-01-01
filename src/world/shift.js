import * as THREE from 'three';
import { LAYER_SHARED } from './layers.js';

/**
 * What the shift modes need from the rest of the game. main.js hands createShiftModes and createEraGhost only
 * a little, so the makers of these parts (this file, bleedGhosts.js, post.js, escapement.js) put them here.
 */
export const eraLink = {};

// Shift contract constants (campaign sections 4.1, 4.2, 4.4, 13.3 + U13 surge).
export const SHIFT_TUNING = Object.freeze({
  inputBufferSeconds: 0.2,
  lockoutSeconds: 0.18,
  denialLockoutSeconds: 0.35,
  clearanceMaxPush: 0.6,
  denialWireframeDuration: 0.4,
  surgeDurationSeconds: 0.5,
  fovPunchDeg: 6,
  shiftShakeTrauma: 0.62,
  shiftDownPitchRad: -0.022,
  shiftDownDipM: 0.036,
  musicDuck: 0.15,
  shiftRumble: Object.freeze({ strong: 0.7, weak: 0.4, durationMs: 140 }),
  denyRumble: Object.freeze({ strong: 0.25, weak: 0.35, durationMs: 45 }),
});

/**
 * Builds a unit [-0.5, +0.5]^3 wireframe BufferGeometry with outer edges plus
 * architectural grid ribs on all 6 faces so a blocking AABB reads clearly even
 * when the camera is standing directly inside it.
 */
function createBlockingWireframeGeometry(divXZ = 4, divY = 8) {
  const verts = [];
  const pushSeg = (x1, y1, z1, x2, y2, z2) => {
    verts.push(x1, y1, z1, x2, y2, z2);
  };

  // Grid lines on +/-Z faces (vertical struts + horizontal ribs).
  for (const sz of [-0.5, 0.5]) {
    for (let i = 0; i <= divXZ; i++) {
      const x = -0.5 + i / divXZ;
      pushSeg(x, -0.5, sz, x, 0.5, sz);
    }
    for (let j = 0; j <= divY; j++) {
      const y = -0.5 + j / divY;
      pushSeg(-0.5, y, sz, 0.5, y, sz);
    }
    // Crisp corner-to-corner hazard diagonals across each vertical face.
    pushSeg(-0.5, -0.5, sz, 0.5, 0.5, sz);
    pushSeg(0.5, -0.5, sz, -0.5, 0.5, sz);
  }

  // Grid lines on +/-X faces.
  for (const sx of [-0.5, 0.5]) {
    for (let i = 0; i <= divXZ; i++) {
      const z = -0.5 + i / divXZ;
      pushSeg(sx, -0.5, z, sx, 0.5, z);
    }
    for (let j = 0; j <= divY; j++) {
      const y = -0.5 + j / divY;
      pushSeg(sx, y, -0.5, sx, y, 0.5);
    }
    pushSeg(sx, -0.5, -0.5, sx, 0.5, 0.5);
    pushSeg(sx, -0.5, 0.5, sx, 0.5, -0.5);
  }

  // Interior grid lines on +/-Y faces (outer edges already covered above).
  for (const sy of [-0.5, 0.5]) {
    for (let i = 1; i < divXZ; i++) {
      const t = -0.5 + i / divXZ;
      pushSeg(t, sy, -0.5, t, sy, 0.5);
      pushSeg(-0.5, sy, t, 0.5, sy, t);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  return geometry;
}

/**
 * Creates the prebuilt, shader-warmable red ghost AABB wireframe group used to
 * visualize the blocking geometry for 0.4 s whenever a shift is denied.
 */
function createDenialGhost(scene) {
  const group = new THREE.Group();
  group.name = 'shift-denial-ghost';
  group.visible = false;

  const wireGeom = createBlockingWireframeGeometry(4, 8);
  // Keep red high-chroma below the AgX desaturation knee so lines stay vivid crimson.
  const wireMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(1.0, 0.04, 0.04),
    transparent: true,
    opacity: 0.96,
    depthTest: true,
    depthWrite: false,
  });
  const wireLines = new THREE.LineSegments(wireGeom, wireMat);
  wireLines.name = 'shift-denial-wireframe';
  wireLines.frustumCulled = false;
  wireLines.renderOrder = 20;

  const shellGeom = new THREE.BoxGeometry(1, 1, 1);
  const shellMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.85, 0.02, 0.02),
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: false,
  });
  const shellMesh = new THREE.Mesh(shellGeom, shellMat);
  shellMesh.name = 'shift-denial-shell';
  shellMesh.frustumCulled = false;
  shellMesh.renderOrder = 19;
  // Kept hidden during gameplay so standing inside a blocking AABB never tints the whole viewport red.
  shellMesh.visible = false;

  group.add(shellMesh);
  group.add(wireLines);

  // Shared layer 0 so the ghost is visible regardless of which timeline is active.
  group.traverse((obj) => {
    obj.layers.set(LAYER_SHARED);
  });

  scene.add(group);

  return {
    group,
    wireLines,
    wireMat,
    shellMesh,
    shellMat,
    setBox(box) {
      const cx = (box.minX + box.maxX) * 0.5;
      const cy = (box.minY + box.maxY) * 0.5;
      const cz = (box.minZ + box.maxZ) * 0.5;
      const sx = Math.max(0.08, box.maxX - box.minX) + 0.02;
      const sy = Math.max(0.08, box.maxY - box.minY) + 0.02;
      const sz = Math.max(0.08, box.maxZ - box.minZ) + 0.02;
      group.position.set(cx, cy, cz);
      group.scale.set(sx, sy, sz);
    },
    setOpacityFactor(factor) {
      wireMat.opacity = 0.96 * factor;
      shellMat.opacity = 0.0;
    },
    dispose() {
      scene.remove(group);
      wireGeom.dispose();
      wireMat.dispose();
      shellGeom.dispose();
      shellMat.dispose();
    },
  };
}

/**
 * Shift state machine implementing the full SECOND HAND shift contract
 * (PLAN.md U4; campaign sections 4, 13.1, 13.3):
 * - Runs at the start of the tick before movement (zero wind-up, same-frame swap)
 * - 0.2 s input buffer and 0.18 s re-shift lockout
 * - Nothing on the player resets on shift
 * - 0.6 m clearance solver (horizontal push-out, short lift, 16-dir ring search)
 * - Loud denial: 110 Hz square buzz + bandpass click, 0.35 s lockout, 0.4 s red ghost wireframe, 'deny' event
 * - Full multi-channel `shiftEffects(to)` + 'shift' event for viewmodel and HUD
 */
export function createShiftSystem({
  scene,
  player,
  cameraRig,
  post,
  audio,
  input,
  time = null,
  getLevel,
  getFrame,
  applyTimelineSwap,
  initialTimeline = 0,
}) {
  const listeners = {
    shift: new Set(),
    deny: new Set(),
    surgeEnd: new Set(),
    lockoutReady: new Set(),
    sync: new Set(),
  };

  const denialGhost = createDenialGhost(scene);

  let timeline = initialTimeline === 1 ? 1 : 0;
  let bufferTimer = 0;
  let lockoutTimer = 0;
  let lockoutDuration = SHIFT_TUNING.lockoutSeconds;
  let lockoutCuePending = false;

  let surgeActive = false;
  let surgeTimer = 0;
  let surgeFirstFrame = false;

  let denialTimer = 0;
  let denialFirstFrame = false;
  let activeBlockingBoxId = null;

  let shiftCount = 0;
  let denyCount = 0;
  let lastRequestFrame = -1;
  let lastShiftFrame = -1;
  let lastShiftRequestFrame = -1;
  let lastShiftLatencyFrames = 0;
  let lastDenyFrame = -1;
  let gateFn = null;
  let vehicleSolver = null; // a vehicle Holt sits in finds its own room in the other era
  let surgeFn = null; // overrides for the camera's part of the surge
  let driver = null; // a shift mode that answers presses itself

  function setGate(fn) {
    gateFn = typeof fn === 'function' ? fn : null;
  }

  /**
   * While set, a shift asks `fn({ from, to })` for room instead of testing Holt's own capsule. It moves the vehicle
   * itself and answers { ok, pushed, pushDist, blockingBox }. Not ok is the usual loud denial.
   */
  function setVehicleSolver(fn) {
    vehicleSolver = typeof fn === 'function' ? fn : null;
  }

  /** `fn()` gives { fovDeg, trauma } for the next shift's punch: it grows with speed. Null puts the defaults back. */
  function setSurge(fn) {
    surgeFn = typeof fn === 'function' ? fn : null;
  }

  /**
   * A shift mode's hooks, both optional: `press()` sees a press on its tick and returns true when it has answered
   * it, `fire()` runs in place of the plain shift once the lockout allows one, `sound(to)` in place of its sound.
   */
  function setDriver(next) {
    driver = next ?? null;
    if (driver) bufferTimer = 0;
  }

  function isLocked() {
    if (!gateFn) return false;
    const res = gateFn({ from: timeline, to: 1 - timeline });
    return Boolean(res && res.locked);
  }

  function emit(eventName, payload) {
    const set = listeners[eventName];
    if (!set) return;
    for (const cb of set) {
      cb(payload);
    }
  }

  function on(eventName, callback) {
    const set = listeners[eventName];
    if (!set) {
      throw new Error(`Unknown shift event: ${eventName}`);
    }
    set.add(callback);
    return () => set.delete(callback);
  }

  function clearDenialGhost() {
    denialTimer = 0;
    denialFirstFrame = false;
    activeBlockingBoxId = null;
    denialGhost.group.visible = false;
  }

  function showDenialGhost(box) {
    if (!box) return;
    denialGhost.setBox(box);
    denialGhost.setOpacityFactor(1.0);
    denialGhost.group.visible = true;
    denialTimer = SHIFT_TUNING.denialWireframeDuration;
    denialFirstFrame = true;
    activeBlockingBoxId = box.id ?? null;
  }

  /**
   * Fires every channel of the 0.5 s SHIFT SURGE together (campaign 4.2 + U13):
   * - Global timeScale: 3-frame hitstop (0) then 0.3 s slow-mo (0.35 -> 1.0) on world systems
   * - GradePass: 0.35 s radial shockwave ring + CA spike + 12 edge ticks (4 hard steps) +
   *   edge-only destination tint (peak 0.12, zero full-screen flash)
   * - Camera: +6 deg FOV punch (0.3 s eased overshoot, world camera only) + trauma noise shake
   *   (~0.25 s, scaled by Screen shake & photosensitivity) + downward kick
   * - Audio: dry/full shift-impact sample + sub thump + escapement tick + 25 ms ambience xfade
   *   + immediate world-bus lowpass/pitch sync
   * - Haptics: mobile vibrate [18, 30, 40] + gamepad dual-rumble (140 ms, 0.7 / 0.4)
   * - 'shift' event for viewmodel (Escapement 360 spin + ring glow) and HUD
   */
  function shiftEffects(to, meta = {}) {
    if (meta.hitStop !== false) time?.triggerShiftSurge();
    if (time) {
      audio?.setTimeScale?.(time.scale);
    }
    post?.triggerShiftEffects(to);
    const surge = surgeFn?.() ?? null;
    if (cameraRig?.triggerShiftSurge) {
      cameraRig.triggerShiftSurge({
        fovDeg: surge?.fovDeg ?? SHIFT_TUNING.fovPunchDeg,
        trauma: surge?.trauma ?? SHIFT_TUNING.shiftShakeTrauma,
        downPitchRad: SHIFT_TUNING.shiftDownPitchRad,
        downDipM: SHIFT_TUNING.shiftDownDipM,
      });
    } else {
      cameraRig?.punchFov(SHIFT_TUNING.fovPunchDeg);
    }
    if (!driver?.sound?.(to, meta)) audio?.playShift(to);
    audio?.duck(SHIFT_TUNING.musicDuck);
    if (input?.triggerShiftHaptics) {
      input.triggerShiftHaptics();
    } else {
      input?.rumble(
        SHIFT_TUNING.shiftRumble.strong,
        SHIFT_TUNING.shiftRumble.weak,
        SHIFT_TUNING.shiftRumble.durationMs
      );
    }

    surgeActive = true;
    surgeTimer = SHIFT_TUNING.surgeDurationSeconds;
    surgeFirstFrame = true;

    const payload = {
      type: 'shift',
      from: meta.from ?? (1 - to),
      to,
      fromLabel: (meta.from ?? (1 - to)) === 0 ? 'THEN' : 'NOW',
      toLabel: to === 0 ? 'THEN' : 'NOW',
      pushed: Boolean(meta.pushed),
      pushDist: meta.pushDist ?? 0,
      lockout: SHIFT_TUNING.lockoutSeconds,
      frame: meta.frame ?? lastShiftFrame,
      requestFrame: meta.requestFrame ?? lastShiftRequestFrame,
      latencyFrames: meta.latencyFrames ?? lastShiftLatencyFrames,
      auto: Boolean(meta.auto), // nobody pressed for this one
      timestamp: performance.now(),
    };
    if (!meta.still) emit('shift', payload);
    return payload;
  }

  /**
   * Attempts a shift immediately on the given frame.
   * Clearance is always tested against the destination CollisionWorld.
   * Nothing on the player (velocity, aim, stance, timers) is reset.
   */
  function attemptShift({
    targetTimeline = null,
    frame = getFrame ? getFrame() : 0,
    requestFrame = frame,
    respectLockout = true,
    auto = false,
  } = {}) {
    if (respectLockout && lockoutTimer > 0) {
      return {
        ok: false,
        denied: false,
        lockedOut: true,
        lockoutRemaining: Number(lockoutTimer.toFixed(4)),
        timeline,
        frame,
        lastShiftFrame,
      };
    }

    const from = timeline;
    const to =
      targetTimeline === null || targetTimeline === undefined
        ? 1 - from
        : targetTimeline === 1 || targetTimeline === 'NOW'
          ? 1
          : 0;

    if (to === from) {
      return {
        ok: true,
        denied: false,
        noop: true,
        timeline,
        from,
        to,
        frame,
        requestFrame,
        latencyFrames: 0,
        lastShiftFrame,
      };
    }

    // Mission shift gate (e.g. Escapement locked until the S1 bulkhead beat).
    if (gateFn) {
      const gateResult = gateFn({ from, to });
      if (gateResult && gateResult.locked) {
        const message = gateResult.message || 'The Escapement is locked.';
        lockoutTimer = SHIFT_TUNING.denialLockoutSeconds;
        lockoutDuration = SHIFT_TUNING.denialLockoutSeconds;
        lockoutCuePending = true;
        bufferTimer = 0;
        denyCount += 1;
        lastDenyFrame = frame;

        clearDenialGhost();
        audio?.playDeny();
        if (input?.triggerDenyHaptics) {
          input.triggerDenyHaptics();
        } else {
          input?.rumble(
            SHIFT_TUNING.denyRumble.strong,
            SHIFT_TUNING.denyRumble.weak,
            SHIFT_TUNING.denyRumble.durationMs
          );
        }

        emit('deny', {
          type: 'deny',
          reason: 'locked',
          message,
          from,
          to,
          fromLabel: from === 0 ? 'THEN' : 'NOW',
          toLabel: to === 0 ? 'THEN' : 'NOW',
          blockingBox: null,
          blockingBoxId: null,
          duration: SHIFT_TUNING.denialWireframeDuration,
          messageDuration: gateResult.messageDuration ?? 2.4,
          lockout: SHIFT_TUNING.denialLockoutSeconds,
          frame,
          requestFrame,
          timestamp: performance.now(),
        });

        return {
          ok: false,
          denied: true,
          locked: true,
          reason: 'locked',
          message,
          lockedOut: false,
          timeline: from,
          from,
          to,
          blockingBoxId: null,
          lockout: SHIFT_TUNING.denialLockoutSeconds,
          frame,
          requestFrame,
          lastShiftFrame,
        };
      }
    }

    const level = getLevel ? getLevel() : null;
    const destCollision = level ? (to === 0 ? level.collision.then : level.collision.now) : null;

    let pushed = false;
    let pushDist = 0;

    if (vehicleSolver || (destCollision && player)) {
      const room = vehicleSolver ? vehicleSolver({ from, to }) : null;
      const clearance = room ?? destCollision.findClearance(
        player.pos.x,
        player.pos.y,
        player.pos.z,
        player.tuning.radius,
        player.height,
        SHIFT_TUNING.clearanceMaxPush
      );

      // Final safe landing check so a shift can never place the player inside destination geometry.
      const landingCheck =
        !room && clearance.ok && typeof destCollision.isSafeLanding === 'function'
          ? destCollision.isSafeLanding(
              clearance.x,
              clearance.y,
              clearance.z,
              player.tuning.radius,
              player.height
            )
          : { ok: clearance.ok, blockingBox: clearance.blockingBox };

      if (!clearance.ok || !landingCheck.ok) {
        // Denial: refuse loudly, flash blocking AABB ghost wireframe for 0.4 s, set 0.35 s lockout.
        const blockingBox = clearance.blockingBox || landingCheck.blockingBox || null;
        lockoutTimer = SHIFT_TUNING.denialLockoutSeconds;
        lockoutDuration = SHIFT_TUNING.denialLockoutSeconds;
        lockoutCuePending = true;
        bufferTimer = 0;
        denyCount += 1;
        lastDenyFrame = frame;

        showDenialGhost(blockingBox);
        audio?.playDeny();
        if (input?.triggerDenyHaptics) {
          input.triggerDenyHaptics();
        } else {
          input?.rumble(
            SHIFT_TUNING.denyRumble.strong,
            SHIFT_TUNING.denyRumble.weak,
            SHIFT_TUNING.denyRumble.durationMs
          );
        }

        const blockingBoxId = blockingBox ? blockingBox.id : null;
        emit('deny', {
          type: 'deny',
          from,
          to,
          fromLabel: from === 0 ? 'THEN' : 'NOW',
          toLabel: to === 0 ? 'THEN' : 'NOW',
          blockingBox,
          blockingBoxId,
          duration: SHIFT_TUNING.denialWireframeDuration,
          lockout: SHIFT_TUNING.denialLockoutSeconds,
          frame,
          requestFrame,
          timestamp: performance.now(),
        });

        return {
          ok: false,
          denied: true,
          lockedOut: false,
          timeline: from,
          from,
          to,
          blockingBoxId,
          lockout: SHIFT_TUNING.denialLockoutSeconds,
          wireframeDuration: SHIFT_TUNING.denialWireframeDuration,
          frame,
          requestFrame,
          lastShiftFrame,
        };
      }

      if (room) {
        pushed = Boolean(room.pushed);
        pushDist = room.pushDist ?? 0;
      } else {
        // Apply minimal clearance push-out to position only; preserve all player motion/state.
        const dx = clearance.x - player.pos.x;
        const dy = clearance.y - player.pos.y;
        const dz = clearance.z - player.pos.z;
        pushDist = Math.hypot(dx, dy, dz);
        if (pushDist > 1e-6) {
          player.pos.set(clearance.x, clearance.y, clearance.z);
          pushed = true;
        }
      }
    }

    return commit(to, { pushed, pushDist, frame, requestFrame, auto });
  }

  /** Swaps the eras on this frame and fires every channel of the arrival. */
  function commit(to, { pushed = false, pushDist = 0, frame, requestFrame = frame, auto = false, hitStop = true, loud = false }) {
    const from = timeline;
    clearDenialGhost();
    timeline = to;
    lockoutTimer = SHIFT_TUNING.lockoutSeconds;
    lockoutDuration = SHIFT_TUNING.lockoutSeconds;
    lockoutCuePending = true;
    bufferTimer = 0;
    shiftCount += 1;
    lastShiftFrame = frame;
    lastShiftRequestFrame = requestFrame;
    lastShiftLatencyFrames = Math.max(0, frame - requestFrame);

    // Layer flip + active CollisionWorld swap + lighting.setTimeline + fog/env + AO reset.
    if (applyTimelineSwap) {
      applyTimelineSwap(to);
    }

    // Fire all post-swap visual, camera, audio, haptic, and event channels.
    shiftEffects(to, {
      from,
      to,
      pushed,
      pushDist: Number(pushDist.toFixed(4)),
      frame,
      requestFrame,
      latencyFrames: lastShiftLatencyFrames,
      auto,
      hitStop,
      loud,
    });

    return {
      ok: true,
      denied: false,
      lockedOut: false,
      timeline: to,
      from,
      to,
      pushed,
      pushDist: Number(pushDist.toFixed(4)),
      lockout: SHIFT_TUNING.lockoutSeconds,
      frame,
      requestFrame,
      latencyFrames: lastShiftLatencyFrames,
      lastShiftFrame,
    };
  }

  /**
   * A shift that cannot fail, for a tether that pulls its wearer home. It lands where he stands if there is room,
   * else on the nearest free floor within `reach`, else on the last of `fallbacks` that is safe.
   */
  function forceShift(to, { reach = 3, fallbacks = [], frame = getFrame ? getFrame() : 0, ...meta } = {}) {
    if (to === timeline) return { ok: true, noop: true, timeline, frame };
    const level = getLevel ? getLevel() : null;
    const world = level ? (to === 0 ? level.collision.then : level.collision.now) : null;
    let pushDist = 0;
    if (world && player && !vehicleSolver?.({ from: timeline, to })?.ok) {
      const { radius } = player.tuning;
      const { x, y, z } = player.pos;
      let spot = world.findSafe(x, y, z, radius, player.height, { reach, bounds: level.bounds });
      for (const f of spot ? [] : [...fallbacks, level.spawn]) {
        if (!f) continue;
        spot = world.findSafe(f.x, f.y, f.z, radius, player.height, { reach: 1, bounds: level.bounds });
        if (spot) break;
      }
      spot ??= level.spawn;
      if (spot) {
        pushDist = Math.hypot(spot.x - x, spot.y - y, spot.z - z);
        if (pushDist > 1e-6) player.pos.set(spot.x, spot.y, spot.z);
      }
    }
    return commit(to, { frame, pushed: pushDist > 1e-6, pushDist, ...meta });
  }

  /** The arrival pass without a swap: it says which era the player is in now that both were open. */
  function arrive(meta = {}) {
    shiftEffects(timeline, { from: timeline, auto: true, still: true, frame: getFrame ? getFrame() : 0, ...meta });
  }

  /** Changes era with no effects at all, for a respawn. */
  function swapSilently(to) {
    if (to === timeline) return;
    applyTimelineSwap?.(to);
    post?.setTimeline?.(to);
    audio?.setTimelineImmediate?.(to);
    syncTimeline(to);
  }

  /**
   * Called at the very start of every tick BEFORE player movement.
   * Buffers shift presses for 0.2 s and fires immediately when lockout is 0.
   */
  function tick(dt, cmd, frame = getFrame ? getFrame() : 0) {
    let lockoutJustEnded = false;
    if (dt > 0) {
      if (lockoutTimer > 0) {
        lockoutTimer = Math.max(0, lockoutTimer - dt);
        if (lockoutTimer <= 0 && lockoutCuePending) {
          lockoutJustEnded = true;
          lockoutCuePending = false;
        }
      }
      if (bufferTimer > 0) {
        bufferTimer = Math.max(0, bufferTimer - dt);
      }
    }

    if (cmd && cmd.shiftPressed && !driver?.press?.(frame)) {
      bufferTimer = SHIFT_TUNING.inputBufferSeconds;
      lastRequestFrame = frame;
    }

    if (bufferTimer > 0 && lockoutTimer <= 0) {
      const reqFrame = lastRequestFrame >= 0 ? lastRequestFrame : frame;
      bufferTimer = 0;
      if (driver?.fire?.(frame)) return null;
      return attemptShift({
        targetTimeline: 1 - timeline,
        frame,
        requestFrame: reqFrame,
        respectLockout: true,
      });
    }

    // Softer exit cue when shift lockout expires and a new shift is ready.
    if (lockoutJustEnded) {
      audio?.playLockoutReadyTick?.();
      post?.triggerExitCue?.(false);
      emit('lockoutReady', { timeline, frame });
    }

    return null;
  }

  /**
   * Advances time-based surge exit cue and denial wireframe decay during presentation.
   * Preserves full intensity on the exact frame of shift or denial.
   */
  function tickEffects(dt) {
    if (surgeActive) {
      if (surgeFirstFrame) {
        surgeFirstFrame = false;
      } else if (dt > 0) {
        surgeTimer = Math.max(0, surgeTimer - dt);
        if (surgeTimer <= 0) {
          surgeActive = false;
          audio?.playSurgeExitTock?.();
          post?.triggerExitCue?.(true);
          cameraRig?.settleShiftFov?.();
          emit('surgeEnd', { timeline });
        }
      }
    }

    if (denialTimer <= 0) return;

    if (denialFirstFrame) {
      denialFirstFrame = false;
      return;
    }

    if (dt <= 0) return;
    denialTimer = Math.max(0, denialTimer - dt);
    if (denialTimer <= 0) {
      clearDenialGhost();
      return;
    }

    const norm = denialTimer / SHIFT_TUNING.denialWireframeDuration;
    // Hold crisp readability for the first half of the 0.4 s window, then fade out cleanly.
    const fade = norm > 0.5 ? 1.0 : norm * 2.0;
    const pulse = 0.88 + 0.12 * Math.sin(norm * Math.PI * 10);
    denialGhost.setOpacityFactor(fade * pulse);
  }

  /**
   * Keeps shift state synced when debug `setTimeline()` forces a silent swap.
   */
  function syncTimeline(nextTimeline) {
    timeline = nextTimeline === 1 || nextTimeline === 'NOW' ? 1 : 0;
    lockoutCuePending = false;
    surgeActive = false;
    surgeTimer = 0;
    surgeFirstFrame = false;
    clearDenialGhost();
    emit('sync', { timeline });
  }

  /**
   * Temporarily shows the denial ghost inside the camera frustum during startup
   * shader warmup so its wireframe and shell materials compile before gameplay.
   */
  function setWarmupVisible(visible, camera) {
    if (visible && camera) {
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      denialGhost.group.position.copy(camera.position).addScaledVector(forward, 3.0);
      denialGhost.group.scale.set(1.0, 1.0, 1.0);
      denialGhost.setOpacityFactor(0.5);
      denialGhost.group.visible = true;
    } else {
      denialGhost.group.visible = false;
      denialGhost.setOpacityFactor(1.0);
    }
  }

  function getState() {
    return {
      timeline,
      timelineLabel: timeline === 0 ? 'THEN' : 'NOW',
      bufferTimer: Number(bufferTimer.toFixed(4)),
      lockoutTimer: Number(lockoutTimer.toFixed(4)),
      lockoutDuration: Number(lockoutDuration.toFixed(4)),
      lockoutProgress:
        lockoutDuration > 0 ? Number((1 - lockoutTimer / lockoutDuration).toFixed(4)) : 1,
      denialActive: denialTimer > 0,
      denialTimer: Number(denialTimer.toFixed(4)),
      locked: isLocked(),
      surgeActive,
      surgeTimer: Number(surgeTimer.toFixed(4)),
      activeBlockingBoxId,
      shiftCount,
      denyCount,
      lastShiftFrame,
      lastShiftRequestFrame,
      lastShiftLatencyFrames,
      lastDenyFrame,
    };
  }

  function dispose() {
    listeners.shift.clear();
    listeners.deny.clear();
    listeners.surgeEnd.clear();
    listeners.lockoutReady.clear();
    listeners.sync.clear();
    denialGhost.dispose();
  }

  const api = {
    tuning: SHIFT_TUNING,
    denialGhost,
    get timeline() {
      return timeline;
    },
    get lastShiftFrame() {
      return lastShiftFrame;
    },
    get lastShiftLatencyFrames() {
      return lastShiftLatencyFrames;
    },
    get lockoutTimer() {
      return lockoutTimer;
    },
    get bufferTimer() {
      return bufferTimer;
    },
    on,
    setGate,
    setVehicleSolver,
    setSurge,
    setDriver,
    isLocked,
    forceShift,
    arrive,
    swapSilently,
    tick,
    tickEffects,
    attemptShift,
    shiftEffects,
    syncTimeline,
    setWarmupVisible,
    getState,
    dispose,
  };
  Object.assign(eraLink, { shift: api, scene, player, cameraRig, post, audio, input, getLevel, applyTimelineSwap });
  return api;
}
