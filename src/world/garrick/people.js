/**
 * The people of level 8 who are not fought: Hart at the window, Brandt at her desk, Kit Rowan. They are actors from the
 * shared pool, never in the enemy list, so a shot at one of them does nothing. The mission puts them there and ticks them.
 */
import * as THREE from 'three';

const _q = new THREE.Quaternion();
const _p = new THREE.Quaternion();
const _root = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

/** Turns a limb bone so that it points along (x, y, z) in the actor's space, `k` of the way from where its clip has it. */
function point(root, bone, x, y, z, k) {
  if (!bone?.parent) return;
  _y.set(x, y, z).normalize();
  _z.set(0, 0, 1).addScaledVector(_y, -_y.z).normalize();
  _q.setFromRotationMatrix(_m.makeBasis(_x.crossVectors(_y, _z), _y, _z));
  root.updateWorldMatrix(true, false);
  bone.parent.updateWorldMatrix(true, false);
  root.getWorldQuaternion(_root);
  bone.parent.getWorldQuaternion(_p).invert();
  bone.quaternion.slerp(_p.multiply(_root).multiply(_q), k);
}

/** One person. `place` is { x, y, z }, yaw as actors have it (sin yaw, cos yaw). Null without a free body. */
export function createPerson({ cast, variant, place, yaw = 0, clip = 'Idle_Gun' }) {
  const actor = cast?.acquireActor?.(variant) ?? null;
  if (!actor) return null;
  const pos = { x: place.x, y: place.y, z: place.z };
  let facing = yaw;
  let hands = 0;
  let handsTo = 0;
  let route = null;
  const bones = Object.fromEntries(['UpperArmL', 'LowerArmL', 'UpperArmR', 'LowerArmR'].map((n) => [n, actor.root?.getObjectByName?.(n)]));
  actor.setPose(pos.x, pos.y, pos.z, facing);
  actor.play(clip, { fade: 0 });
  return {
    pos,
    /** Turns towards a point at a walking man's pace. */
    face(x, z, dt, rate = 2.4) {
      const d = Math.atan2(x - pos.x, z - pos.z) - facing;
      const turn = Math.atan2(Math.sin(d), Math.cos(d));
      facing += Math.max(-rate * dt, Math.min(rate * dt, turn));
    },
    setHandsUp: (on) => (handsTo = on ? 1 : 0),
    /** Walks the points and is gone at the last of them. */
    leave(points) {
      route = points.map(([x, z]) => ({ x, z }));
      handsTo = 0;
      actor.play('Walk', { fade: 0.3 });
    },
    get leaving() {
      return Boolean(route);
    },
    /** False once he has left. */
    tick(dt, shown = true) {
      if (route) {
        const to = route[0];
        if (!to) return false;
        this.face(to.x, to.z, dt, 5);
        const d = Math.hypot(to.x - pos.x, to.z - pos.z);
        const step = Math.min(d, 1.55 * dt);
        if (d < 0.1) route.shift();
        else {
          pos.x += ((to.x - pos.x) / d) * step;
          pos.z += ((to.z - pos.z) / d) * step;
        }
      }
      if (actor.root) actor.root.visible = shown;
      actor.setPose(pos.x, pos.y, pos.z, facing);
      actor.update?.(dt);
      hands += Math.sign(handsTo - hands) * Math.min(Math.abs(handsTo - hands), dt * 2.2);
      if (hands > 0 && actor.root) {
        const k = hands * hands * (3 - 2 * hands);
        for (const [s, side] of [['L', 1], ['R', -1]]) {
          point(actor.root, bones[`UpperArm${s}`], side * 0.85, 0.42, 0.3, k);
          point(actor.root, bones[`LowerArm${s}`], side * 0.12, 1, 0.16, k);
        }
      }
      return true;
    },
    release: () => cast?.releaseActor?.(actor),
  };
}
