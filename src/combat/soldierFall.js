import * as THREE from 'three';
import { clamp } from '../core/math.js';

/**
 * Procedural falls: the topple itself, and the arm that lays the rifle on the floor.
 *
 * The weapon is part of the soldier mesh and rigid to the right wrist, so a toppled body would keep it
 * pointing wherever the standing pose held it, which is usually straight up. As the body lands, the right
 * arm reaches out along the floor and the wrist rolls until the rifle lies on its side.
 */

// Topple angle about the feet (x: + forward; z: - toward the soldier's left).
export const FALLS = Object.freeze({
  back: Object.freeze({ x: -1, z: 0, start: 0.1, dur: 0.55, buckle: 0.34 }),
  forward: Object.freeze({ x: 1, z: 0, start: 0.14, dur: 0.6, buckle: 0.38 }),
  left: Object.freeze({ x: 0, z: -1, start: 0.12, dur: 0.6, buckle: 0.36 }),
  right: Object.freeze({ x: 0, z: 1, start: 0.12, dur: 0.6, buckle: 0.36 }),
  knees: Object.freeze({ x: 1, z: 0, start: 0.48, dur: 0.6, buckle: 0.52 }),
});

const smooth01 = (t) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};

/** Tips the model over its feet. `k` is the fall's progress, `rebound` the bounce after landing (0 to 1). */
export function toppleModel(model, restPos, restRot, fall, k, rebound = 0) {
  const angle = k * k * 1.52 - Math.sin(rebound * Math.PI) * 0.07;
  model.rotation.x = restRot.x + fall.x * angle;
  model.rotation.z = restRot.z + fall.z * angle;
  model.position.y = restPos.y + 0.13 * k * k;
}

/** How far the rifle has been let down at fall progress `k`: done exactly as the body lands. */
export const weaponDropWeight = (k) => smooth01((k - 0.3) / 0.7);

const GRIP_HEIGHT = 0.042; // half the thickness of the widest weapon and the hand around it
const CLEAR_LENGTH = 1.05; // arm and rifle, stretched out from the shoulder
const PROBE_HEIGHT = 0.12;
// Directions to lay the arm, from straight out of the body (0) toward the feet (+) or the head (-).
// The last ones lay it along the leg, for a body that lands right beside a wall.
const REST_ANGLES = [0.85, 0.45, 1.15, 0.05, -0.4, -0.8, 1.35, 1.55];

const _s = new THREE.Vector3();
const _e = new THREE.Vector3();
const _w = new THREE.Vector3();
const _target = new THREE.Vector3();
const _elbow = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _probe = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _qWrist = new THREE.Quaternion();

function rotateWorld(bone, q) {
  bone.getWorldQuaternion(_qWorld);
  bone.quaternion.multiply(_qDelta.copy(_qWorld).invert().multiply(q).multiply(_qWorld));
  bone.updateMatrixWorld(true);
}

/** Null when the model has no weapon arm. Call undo() before the pose below it changes. */
export function createWeaponRest(model) {
  const get = (n) => model.getObjectByName(n);
  const upper = get('UpperArmR');
  const lower = get('LowerArmR');
  const wrist = get('WristR');
  const mount = get('enemy-weapon-mount');
  if (!upper || !lower || !wrist || !mount) return null;

  const bones = [upper, lower, wrist];
  const saved = bones.map(() => new THREE.Quaternion());
  const mountInverse = mount.quaternion.clone().invert();
  const dir = new THREE.Vector3(); // where the arm and barrel point, level
  const head = new THREE.Vector3(); // from the feet to the head of the fallen body, level
  let side = 1; // which side of the rifle faces up
  let planned = false;
  let applied = false;

  function restore() {
    for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(saved[i]);
    upper.updateMatrixWorld(true);
  }

  /** Puts the arm and rifle on the floor. Returns how far the wrist had to turn, in radians. */
  function solve(floorY) {
    upper.getWorldPosition(_s);
    lower.getWorldPosition(_e);
    wrist.getWorldPosition(_w);
    const l1 = _s.distanceTo(_e);
    const l2 = _e.distanceTo(_w);

    // Rifle on its side, barrel along `dir`; that fixes the wrist.
    _x.set(0, side, 0);
    _y.crossVectors(dir, _x);
    _qWrist.setFromRotationMatrix(_m.makeBasis(_x, _y, dir)).multiply(mountInverse);
    _u.copy(mount.position).multiply(wrist.getWorldScale(_scale)).applyQuaternion(_qWrist);
    const y = floorY + GRIP_HEIGHT - _u.y;
    const reach = (l1 + l2) * 0.95;
    const fallHeight = clamp(_s.y - y, -reach * 0.98, reach * 0.98);
    _target.copy(_s).addScaledVector(dir, Math.sqrt(reach * reach - fallHeight * fallHeight));
    _target.y = _s.y - fallHeight;

    // Elbow bent level, toward the head, so it does not dig into the floor.
    _u.subVectors(_target, _s).normalize();
    _pole.copy(head).addScaledVector(_u, -head.dot(_u)).normalize();
    const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
    _elbow.copy(_s).addScaledVector(_u, along).addScaledVector(_pole, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    rotateWorld(upper, _q.setFromUnitVectors(_u.subVectors(_e, _s).normalize(), _v.subVectors(_elbow, _s).normalize()));
    lower.getWorldPosition(_e);
    wrist.getWorldPosition(_w);
    rotateWorld(lower, _q.setFromUnitVectors(_u.subVectors(_w, _e).normalize(), _v.subVectors(_target, _e).normalize()));

    // The forearm takes half of the roll, or the sleeve would wring at the wrist.
    _q.copy(_qWrist).multiply(wrist.getWorldQuaternion(_qWorld).invert());
    if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
    const turn = 2 * Math.acos(clamp(_q.w, -1, 1));
    const roll = Math.atan2(_q.x * _v.x + _q.y * _v.y + _q.z * _v.z, _q.w); // half the twist angle
    rotateWorld(lower, _q.setFromAxisAngle(_v, roll));
    lower.getWorldQuaternion(_qWorld);
    wrist.quaternion.copy(_qWorld.invert().multiply(_qWrist));
    wrist.updateMatrixWorld(true);
    return turn;
  }

  function save() {
    for (let i = 0; i < bones.length; i++) saved[i].copy(bones[i].quaternion);
  }

  /**
   * Decides once per death where the rifle will lie. The model must be posed as it will land.
   * `clearance(origin, dir, length)` returns the free distance along a level ray.
   */
  function plan(fall, floorY, clearance = null) {
    model.updateWorldMatrix(true, true);
    // Toward the head: the way the body tips. Out of the body: its right, or its front when on a side.
    model.parent.getWorldQuaternion(_q);
    head.set(-fall.z, 0, fall.x).applyQuaternion(_q).setY(0).normalize();
    _x.set(fall.x ? -1 : 0, 0, fall.x ? 0 : 1).applyQuaternion(_q).setY(0).normalize();
    upper.getWorldPosition(_probe).setY(floorY + PROBE_HEIGHT);
    let best = -1;
    for (const a of REST_ANGLES) {
      _v.copy(_x).multiplyScalar(Math.cos(a)).addScaledVector(head, -Math.sin(a));
      const free = clearance ? Math.min(CLEAR_LENGTH, clearance(_probe, _v, CLEAR_LENGTH)) : CLEAR_LENGTH;
      if (free > best + 0.02) {
        best = free;
        dir.copy(_v);
      }
      if (free >= CLEAR_LENGTH) break;
    }
    save();
    side = 1;
    const turn = solve(floorY);
    restore();
    side = -1;
    if (solve(floorY) > turn) side = 1;
    restore();
    planned = true;
  }

  function apply(weight, floorY) {
    if (!planned || weight <= 0) return;
    model.updateWorldMatrix(true, true);
    save();
    applied = true;
    solve(floorY);
    if (weight < 1) {
      for (let i = 0; i < bones.length; i++) {
        _q.copy(bones[i].quaternion);
        bones[i].quaternion.copy(saved[i]).slerp(_q, weight);
      }
      upper.updateMatrixWorld(true);
    }
  }

  function undo() {
    if (applied) restore();
    applied = false;
  }

  function reset() {
    undo();
    planned = false;
  }

  return {
    plan,
    apply,
    undo,
    reset,
    get planned() {
      return planned;
    },
  };
}
