/**
 * Procedural soldier legs: a distance-driven gait with world-locked planted feet (pure math),
 * and a bone applier that solves both legs with two-bone IK and places the Foot bones (which
 * hang from Root, not from the legs). No per-frame allocation.
 */
import * as THREE from 'three';

// Ground speed each authored cycle of enemy_soldier.glb covers (planted boot travel per second).
// Playback scales by speed / these so boots do not skate.
export const WALK_CLIP_SPEED = 1.36;
export const RUN_CLIP_SPEED = 2.96;

export const FOOT_SIDE = 0.12; // half stance width, metres (+X is soldier left)
const MAX_HIP_TURN = 1.22;
const MAX_STRAY = 0.75; // a planted foot further than this from home is replanted

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createGait() {
  const foot = (side) => ({
    side, x: 0, z: 0, ground: 0, lift: 0, yaw: 0, planted: true,
    fromX: 0, fromZ: 0, fromYaw: 0, stepT: 1, gaitSwing: false,
  });
  return { ready: false, phase: 0, hipYaw: 0, run: 0, speed: 0, moving: false, feet: [foot(1), foot(-1)] };
}

/** Home position of a foot under a root at (x, z) facing `yaw`; crouching staggers the feet. */
function home(out, side, x, z, yaw, crouch) {
  const lx = side * (FOOT_SIDE + 0.07 * crouch);
  const lz = (side > 0 ? 0.24 : -0.2) * crouch;
  out.x = x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
  out.z = z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
  return out;
}
const _home = { x: 0, z: 0 };

function beginSwing(f) {
  f.planted = false;
  f.fromX = f.x;
  f.fromZ = f.z;
  f.fromYaw = f.yaw;
}

function place(f, x, z, yaw, ground) {
  f.x = x;
  f.z = z;
  f.yaw = yaw;
  f.ground = ground;
  f.lift = 0;
  f.planted = true;
  f.gaitSwing = false;
  f.stepT = 1;
}

/**
 * Advances the gait. Input: root x, y, z, facing yaw, ground velocity vx, vz, crouch 0..1.
 * `groundAt(x, z)`, when given, is the floor height under a foot (steps and kerbs); else it is y.
 * Planted feet never move in world space; swing feet arc to the predicted landing spot.
 */
export function stepGait(g, dt, { x, y = 0, z, yaw, vx, vz, crouch = 0, groundAt = null }) {
  const speed = Math.hypot(vx, vz);
  const floor = (fx, fz) => (groundAt ? groundAt(fx, fz) : y);
  const settle = 1 - Math.exp(-20 * dt);
  g.speed = speed;
  g.run = clamp01((speed - 1.9) / 1.6);
  const moving = speed > 0.25;

  // Hips turn toward travel, reversed when backpedalling; the torso keeps aiming.
  let turn = 0;
  if (moving) {
    turn = wrap(Math.atan2(vx, vz) - yaw);
    if (Math.abs(turn) > 1.75) turn = wrap(turn - Math.PI);
    turn = Math.max(-MAX_HIP_TURN, Math.min(MAX_HIP_TURN, turn));
  }
  g.hipYaw += (turn - g.hipYaw) * (1 - Math.exp(-9 * dt));
  const legYaw = yaw + g.hipYaw;

  if (!g.ready) {
    g.ready = true;
    for (const f of g.feet) {
      home(_home, f.side, x, z, yaw, crouch);
      place(f, _home.x, _home.z, yaw, floor(_home.x, _home.z));
    }
  }

  const cycle = lerp(1.25, 2.15, g.run); // metres travelled per two steps
  const duty = lerp(0.6, 0.38, g.run); // share of the cycle each foot is planted
  // Setting off: lift one foot at once instead of dragging both behind the body.
  if (moving && !g.moving) g.phase = duty;
  g.moving = moving;
  if (moving) g.phase = (g.phase + (speed * dt) / cycle) % 1;

  for (let i = 0; i < 2; i++) {
    const f = g.feet[i];
    const other = g.feet[1 - i];
    if (moving) {
      const lp = (g.phase + i * 0.5) % 1;
      if (lp >= duty) {
        const s = (lp - duty) / (1 - duty);
        if (f.planted) {
          beginSwing(f);
          f.gaitSwing = true;
          f.swingStart = s;
        }
        const k = smooth(clamp01((s - f.swingStart) / Math.max(1e-3, 1 - f.swingStart)));
        // Where the body will be at touchdown, plus half of the coming stance.
        const ahead = ((1 - lp) * cycle + (duty * cycle) / 2) / speed;
        home(_home, f.side, x + vx * ahead, z + vz * ahead, legYaw, crouch);
        f.x = lerp(f.fromX, _home.x, k);
        f.z = lerp(f.fromZ, _home.z, k);
        f.yaw = f.fromYaw + wrap(legYaw - f.fromYaw) * k;
        f.lift = Math.sin(Math.PI * k) * lerp(0.11, 0.3, g.run);
        f.ground += (floor(f.x, f.z) - f.ground) * settle;
      } else if (!f.planted) {
        place(f, f.x, f.z, f.yaw, floor(f.x, f.z));
      }
      home(_home, f.side, x, z, legYaw, crouch);
      if (f.planted && Math.hypot(f.x - _home.x, f.z - _home.z) > MAX_STRAY) {
        place(f, _home.x, _home.z, legYaw, floor(_home.x, _home.z));
      }
    } else {
      // Standing: step one foot at a time to settle, turn in place or take up a crouch.
      home(_home, f.side, x, z, yaw, crouch);
      const off = Math.hypot(f.x - _home.x, f.z - _home.z);
      if (f.planted) {
        if (other.planted && (off > 0.13 || Math.abs(wrap(yaw - f.yaw)) > 0.6)) {
          beginSwing(f);
          f.stepT = 0;
        }
      } else {
        if (f.gaitSwing) {
          beginSwing(f);
          f.gaitSwing = false;
          f.stepT = 0;
        }
        f.stepT = Math.min(1, f.stepT + dt / 0.24);
        const k = smooth(f.stepT);
        f.x = lerp(f.fromX, _home.x, k);
        f.z = lerp(f.fromZ, _home.z, k);
        f.yaw = f.fromYaw + wrap(yaw - f.fromYaw) * k;
        f.lift = Math.sin(Math.PI * k) * 0.09;
        f.ground += (floor(f.x, f.z) - f.ground) * settle;
        if (f.stepT >= 1) place(f, _home.x, _home.z, yaw, floor(_home.x, _home.z));
      }
    }
  }
  return g;
}

/** Starts the gait from feet that are already on the ground, so taking over from a clip moves nothing. */
export function seedGait(g, feet) {
  for (let i = 0; i < 2; i++) place(g.feet[i], feet[i].x, feet[i].z, feet[i].yaw, feet[i].ground);
  g.ready = true;
  g.hipYaw = 0;
  g.moving = false;
  return g;
}

// A clip foot counts as standing while its ankle is this close to its flat-footed height.
const CONTACT_DOWN = 0.05;
const CONTACT_UP = 0.075;
const LOCK_STRAY = 0.3; // metres the clip may drift from a locked foot before it is let go
const LOCK_TURN = 1.3; // radians, same for its heading: a full hip turn into a strafe pivots on the boot
const RELOCK = 0.06; // a foot let go early steps to within this of the clip before it stands again

/**
 * Foot locks for clip-driven strides. Playback speed alone cannot stop skating: the authored stance
 * foot speeds up and slows down through each step, and starts, stops, turns and crossfades never match.
 * While a clip foot is on the ground it is pinned in world space; when it lifts, the correction fades.
 */
export function createFootLock() {
  const foot = () => ({ x: 0, z: 0, yaw: 0, ground: 0, on: false, ax: 0, az: 0, ayaw: 0, ox: 0, oz: 0, oyaw: 0, lift: 0 });
  return { ready: false, feet: [foot(), foot()] };
}

/**
 * Advances one foot. (x, z, yaw) is where the clip puts it, `height` how far the ankle is above flat.
 * Afterwards f.x, f.z and f.yaw are where to draw it.
 */
export function stepFootLock(f, dt, { x, z, yaw, height }) {
  if (f.on) {
    const stray = Math.hypot(f.ax - x, f.az - z);
    if (height > CONTACT_UP || stray > LOCK_STRAY || Math.abs(wrap(f.ayaw - yaw)) > LOCK_TURN) f.on = false;
  } else if (height < CONTACT_DOWN && Math.hypot(f.ox, f.oz) < RELOCK) {
    f.on = true;
    f.ax = x + f.ox;
    f.az = z + f.oz;
    f.ayaw = yaw + f.oyaw;
  }
  if (f.on) {
    f.ox = f.ax - x;
    f.oz = f.az - z;
    f.oyaw = wrap(f.ayaw - yaw);
  } else {
    const keep = Math.exp(-dt / 0.07);
    f.ox *= keep;
    f.oz *= keep;
    f.oyaw *= keep;
  }
  // Catching up while the clip has the foot down is drawn as a short step, not a slide.
  f.lift = f.on ? 0 : Math.min(0.08, Math.hypot(f.ox, f.oz) * 0.7) * (1 - clamp01(height / 0.12));
  f.x = x + f.ox;
  f.z = z + f.oz;
  f.yaw = yaw + f.oyaw;
  return f;
}

/** Pins a lock to where a foot already stands. (x, z, yaw) is the clip's own placement. */
function holdFootLock(f, x, z, yaw, at) {
  f.on = true;
  f.ax = f.x = at.x;
  f.az = f.z = at.z;
  f.ayaw = f.yaw = at.yaw;
  f.ox = at.x - x;
  f.oz = at.z - z;
  f.oyaw = wrap(at.yaw - yaw);
  f.lift = 0;
  f.ground = at.ground;
}

const _qWorld = new THREE.Quaternion();
const _qR = new THREE.Quaternion();
const _qModel = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _side = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _ankle = new THREE.Vector3();
const _u = new THREE.Vector3();
const _w = new THREE.Vector3();
const _target = new THREE.Vector3();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _modelSide = new THREE.Vector3();
const _qBoot = new THREE.Quaternion();

function rotateWorld(bone, qR) {
  bone.getWorldQuaternion(_qWorld);
  bone.quaternion.multiply(_qDelta.copy(_qWorld).invert().multiply(qR).multiply(_qWorld));
  bone.updateMatrixWorld(true);
}

/** Two-bone solve: bend the knee about `side`, then swing the thigh so the ankle meets `target`. */
function solveLeg(leg, target, side) {
  leg.thigh.getWorldPosition(_hip);
  leg.shin.getWorldPosition(_knee);
  leg.end.getWorldPosition(_ankle);
  const l1 = _hip.distanceTo(_knee);
  const l2 = _knee.distanceTo(_ankle);
  const reach = Math.min(Math.max(_hip.distanceTo(target), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const wanted = Math.PI - Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + l2 * l2 - reach * reach) / (2 * l1 * l2))));
  for (let pass = 0; pass < 2; pass++) {
    leg.shin.getWorldPosition(_knee);
    leg.end.getWorldPosition(_ankle);
    _u.subVectors(_knee, _hip).normalize();
    _w.subVectors(_ankle, _knee).normalize();
    const now = Math.atan2(_v2.crossVectors(_u, _w).dot(side), _u.dot(_w));
    rotateWorld(leg.shin, _qR.setFromAxisAngle(side, wanted - now));
  }
  leg.end.getWorldPosition(_ankle);
  _u.subVectors(_ankle, _hip).normalize();
  _w.subVectors(target, _hip).normalize();
  rotateWorld(leg.thigh, _qR.setFromUnitVectors(_u, _w));
}

/**
 * Applies pelvis motion and leg IK on top of the mixer pose. Call undo() before mixer.update().
 * `model` must be at rest (no death tilt) when apply() runs. `sample(fn)` poses the skeleton in
 * the neutral standing clip while `fn` records the foot offsets.
 */
export function createLegRig(model, sample) {
  const get = (n) => model.getObjectByName(n);
  const body = get('Body');
  const legs = ['L', 'R'].map((s) => ({
    thigh: get(`UpperLeg${s}`),
    shin: get(`LowerLeg${s}`),
    end: get(`LowerLeg${s}_end`),
    foot: get(`Foot${s}`),
    offset: new THREE.Vector3(), // foot bone relative to the ankle, model space
    quat: new THREE.Quaternion(), // foot bone orientation, model space
    ankleY: 0.1,
    clipTarget: new THREE.Vector3(),
    clipSide: new THREE.Vector3(),
    clipOffset: new THREE.Vector3(),
    clipQuat: new THREE.Quaternion(),
  }));
  if (!body || legs.some((l) => !l.thigh || !l.shin || !l.end || !l.foot)) return null;

  sample(() => {
    model.updateMatrixWorld(true);
    model.getWorldQuaternion(_qModel).invert();
    for (const leg of legs) {
      leg.end.getWorldPosition(_ankle);
      leg.foot.getWorldPosition(_v);
      leg.offset.subVectors(_v, _ankle).applyQuaternion(_qModel);
      leg.quat.copy(_qModel).multiply(leg.foot.getWorldQuaternion(_qWorld));
      leg.ankleY = model.worldToLocal(_ankle).y * model.scale.y;
    }
  });

  const saved = [body, ...legs.flatMap((l) => [l.thigh, l.shin, l.foot])].map((bone) => ({
    bone,
    p: new THREE.Vector3(),
    q: new THREE.Quaternion(),
  }));
  let applied = false;

  function undo() {
    if (!applied) return;
    for (const s of saved) {
      s.bone.position.copy(s.p);
      s.bone.quaternion.copy(s.q);
    }
    applied = false;
  }

  const lock = createFootLock();
  let pelvisFloor = 0; // pelvis drop that lets the lower foot reach its step
  const _clipStep = { x: 0, z: 0, yaw: 0, height: 0 };

  /**
   * @param {number} drop pelvis drop in metres
   * @param {number} shiftX sideways pelvis shift, world X
   * @param {number} shiftZ sideways pelvis shift, world Z
   * @param {number} weight 0 keeps the clip's stride (with its feet locked), 1 the procedural stance
   * @param {number} step seconds since the last call
   * @param {number} rootY height the model is drawn at
   * @param {Function} groundAt floor height under a point, or null for level ground at rootY
   */
  function apply(gait, drop, shiftX, shiftZ, weight = 1, step = 0, rootY = 0, groundAt = null) {
    const w = weight < 0 ? 0 : weight > 1 ? 1 : weight;
    for (const s of saved) {
      s.p.copy(s.bone.position);
      s.q.copy(s.bone.quaternion);
    }
    applied = true;
    model.updateMatrixWorld(true);
    model.getWorldQuaternion(_qModel);
    _modelSide.set(1, 0, 0).applyQuaternion(_qModel);
    const modelYaw = Math.atan2(-_modelSide.z, _modelSide.x);

    // 1. Where the clip puts each leg, with its foot pinned while it stands.
    let lowest = 0;
    let give = 0;
    for (let i = 0; i < 2; i++) {
      const leg = legs[i];
      const f = lock.feet[i];
      leg.thigh.getWorldPosition(_hip);
      leg.shin.getWorldPosition(_knee);
      leg.end.getWorldPosition(_ankle);
      leg.clipSide.crossVectors(_u.subVectors(_knee, _hip).normalize(), _w.subVectors(_ankle, _knee).normalize());
      // Knee axis as the clip bends it (sideways runs swing the whole leg round); straight legs have none.
      if (leg.clipSide.lengthSq() > 0.004) leg.clipSide.normalize();
      else leg.clipSide.copy(_modelSide);
      const reach = _hip.distanceTo(_knee) + _knee.distanceTo(_ankle) - 0.003;
      leg.foot.getWorldPosition(leg.clipOffset).sub(_ankle);
      leg.foot.getWorldQuaternion(leg.clipQuat);
      // The boot is what must not slide, so the lock follows the boot; the ankle keeps its offset to it.
      const bootX = _ankle.x + leg.clipOffset.x;
      const bootZ = _ankle.z + leg.clipOffset.z;
      const height = _ankle.y - rootY - leg.ankleY;
      if (!lock.ready) {
        f.ground = groundAt ? groundAt(bootX, bootZ) : rootY;
        f.ox = f.oz = f.oyaw = f.lift = 0;
        f.on = false;
      }
      if (w > 0.98) {
        holdFootLock(f, bootX, bootZ, modelYaw, gait.feet[i]);
      } else {
        const was = f.on;
        _clipStep.x = bootX;
        _clipStep.z = bootZ;
        _clipStep.yaw = modelYaw;
        _clipStep.height = height;
        stepFootLock(f, step, _clipStep);
        if (!(was && f.on)) {
          const g = groundAt ? groundAt(f.x, f.z) : rootY;
          f.ground += (g - f.ground) * (1 - Math.exp(-22 * step));
        }
      }
      leg.clipOffset.applyAxisAngle(_up, f.oyaw);
      leg.clipTarget.set(f.x - leg.clipOffset.x, f.ground + leg.ankleY + height + f.lift, f.z - leg.clipOffset.z);
      if (f.on) {
        // A pinned foot can be further off than the clip's straight leg: give at the hips, not the boot.
        const flat = Math.hypot(leg.clipTarget.x - _hip.x, leg.clipTarget.z - _hip.z);
        const span = Math.sqrt(Math.max(0, reach * reach - flat * flat));
        give = Math.max(give, Math.min(0.09, _hip.y + pelvisFloor - leg.clipTarget.y - span));
      }
      lowest = Math.min(lowest, lerp(f.ground, gait.feet[i].ground, w) - rootY);
    }
    lock.ready = true;
    pelvisFloor += (lowest - pelvisFloor) * (1 - Math.exp(-14 * step));

    // 2. Pelvis.
    body.getWorldPosition(_v);
    _v.x += shiftX * w;
    _v.z += shiftZ * w;
    _v.y += pelvisFloor - Math.max(drop * w, give);
    body.position.copy(body.parent.worldToLocal(_v));
    body.updateMatrixWorld(true);
    if (Math.abs(gait.hipYaw * w) > 1e-3) rotateWorld(body, _qR.setFromAxisAngle(_up, gait.hipYaw * w));

    // 3. Legs and boots.
    for (let i = 0; i < 2; i++) {
      const leg = legs[i];
      const f = gait.feet[i];
      _side.set(1, 0, 0).applyAxisAngle(_up, f.yaw);
      _target.set(f.x, f.ground + leg.ankleY + f.lift, f.z).lerp(leg.clipTarget, 1 - w);
      // Boot: flat when planted, toe down as it swings.
      _qR.setFromAxisAngle(_side, f.lift * 2.2);
      _qYaw.setFromAxisAngle(_up, wrap(f.yaw - modelYaw));
      _fwd.copy(leg.offset).applyQuaternion(_qModel).applyQuaternion(_qYaw);
      _qBoot.copy(_qR).multiply(_qYaw).multiply(_qModel).multiply(leg.quat);
      _qYaw.setFromAxisAngle(_up, lock.feet[i].oyaw);
      _fwd.lerp(leg.clipOffset, 1 - w);
      _qBoot.slerp(_qR.copy(_qYaw).multiply(leg.clipQuat), 1 - w);
      _side.lerp(leg.clipSide.applyQuaternion(_qYaw), 1 - w).normalize();
      solveLeg(leg, _target, _side);

      leg.end.getWorldPosition(_ankle);
      leg.foot.position.copy(leg.foot.parent.worldToLocal(_fwd.add(_ankle)));
      leg.foot.parent.getWorldQuaternion(_qYaw);
      leg.foot.quaternion.copy(_qYaw.invert().multiply(_qBoot));
      leg.foot.updateMatrixWorld(true);
    }
  }

  /** Hands the feet as they were last drawn to the procedural stance. False when nothing was drawn yet. */
  function seed(gait) {
    if (!lock.ready) return false;
    seedGait(gait, lock.feet);
    return true;
  }

  function reset() {
    lock.ready = false;
    pelvisFloor = 0;
  }

  /** The floor under him moved: planted feet and pins go with it, so he does not step to catch up. */
  function carry(gait, dx, dy, dz) {
    for (const f of gait.feet) {
      f.x += dx;
      f.z += dz;
      f.fromX += dx;
      f.fromZ += dz;
      f.ground += dy;
    }
    for (const f of lock.feet) {
      f.x += dx;
      f.z += dz;
      f.ax += dx;
      f.az += dz;
      f.ground += dy;
    }
  }

  return { apply, undo, seed, reset, carry, lock };
}

// Slow sideways and backward moves walk instead of playing a slowed run: the hips turn toward the
// travel direction (folded into +-HIP_TURN_MAX), travel toward the back half plays Walk in reverse,
// and the upper body counter twists by the same amount so aim is kept. Runs take over above the jog
// speed (with hysteresis), with the hips square again.
export const WALK_TO_RUN = 2.35;
export const RUN_TO_WALK = 2.1;
export const HIP_TURN_MAX = 1.22; // rad, about 70 degrees

/**
 * @param speed, fwdSpeed, rightSpeed  ground speed and its split in the soldier's facing frame (m/s)
 * @param prev  { running, back } from the last call (hysteresis), updated in place
 * @returns { clip: 'Walk' | 'Run' | 'Run_Left' | 'Run_Right' | 'Run_Back' | null, reverse, hipTurn }
 */
export function chooseLocomotion({ speed, fwdSpeed, rightSpeed }, prev, out = {}) {
  prev.running = prev.running ? speed > RUN_TO_WALK : speed >= WALK_TO_RUN;
  // Travel angle from facing: 0 ahead, +PI/2 to the right.
  const angle = Math.atan2(rightSpeed, fwdSpeed);
  // Back half (with hysteresis around +-90 degrees so it does not flip on a pure strafe).
  const back = Math.abs(angle) > (prev.back ? Math.PI / 2 - 0.18 : Math.PI / 2 + 0.18);
  prev.back = back;
  out.reverse = false;
  out.hipTurn = 0;
  if (prev.running) {
    const lateral = Math.abs(rightSpeed) > Math.abs(fwdSpeed) * 1.15;
    if (lateral && Math.abs(rightSpeed) > 0.5) out.clip = rightSpeed > 0 ? 'Run_Right' : 'Run_Left';
    else if (fwdSpeed < -0.5) out.clip = 'Run_Back';
    else out.clip = null; // forward: the caller's Run / Run_Shoot
    return out;
  }
  out.clip = 'Walk';
  out.reverse = back;
  // Face the hips along travel (or straight away from it when backing up). Positive turns right.
  let turn = back ? angle - Math.sign(angle || 1) * Math.PI : angle;
  turn = Math.max(-HIP_TURN_MAX, Math.min(HIP_TURN_MAX, turn));
  out.hipTurn = turn;
  return out;
}
