/**
 * Held poses for cutscene actors that no authored clip covers: a man sitting hurt against a wall, a man
 * on one knee. Each pose is a set of targets in the actor's own space (metres, x to his left, y up,
 * z forward, feet at y = 0), solved onto the soldier skeleton every frame, so two poses blend without
 * the hands or the feet sliding through anything.
 *
 * hip [x, y, z]: between the hip joints. pelvis, chest, head [pitch, yaw, roll] in radians: pitch is
 * forward, yaw to his left. foot* { at, toe, knee }: sole joint, toe direction, the way the knee points.
 * handR { at, gun [yaw, pitch, roll], elbow }: the gun is part of the right hand. handL { at, dir, elbow }.
 * People with empty hands (src/cast) give handR a `dir` as well, and `roll` turns a hand about it. `look` [x, y, z] is a point in the world that the
 * head and the eyes turn to, as far as a neck goes: posed('sitGround', { look }) in a cue, or poser.look(point).
 */
import * as THREE from 'three';

const pose = (p) => Object.freeze(p);
const SIT = {
  hip: [0, 0.17, -0.02],
  pelvis: [-0.42, 0, 0],
  footL: { at: [0.3, 0.05, 0.8], toe: [0.5, 0.86, 0.2], knee: [0.45, 0.9, 0] },
  footR: { at: [-0.15, 0.03, 0.56], toe: [-0.12, 0.05, 1], knee: [-0.12, 1, 0.1] },
};

const STAND = {
  hip: [0, 0.92, 0],
  pelvis: [0, 0, 0],
  footL: { at: [0.13, 0.04, 0.06], toe: [0.25, 0, 1], knee: [0.15, 0, 1] },
  footR: { at: [-0.13, 0.04, -0.05], toe: [-0.28, 0, 1], knee: [-0.15, 0, 1] },
};

export const ACTOR_POSES = Object.freeze({
  // Down against a wall behind him, chin on his chest, the gun across his lap.
  slumped: pose({
    ...SIT, chest: [-0.12, 0.05, 0.14], head: [0.62, 0.1, 0.2],
    handR: { at: [-0.2, 0.3, 0.3], gun: [0.95, 0.1, 0.5], elbow: [-1, -0.3, -0.3] },
    handL: { at: [0.33, 0.07, 0.22], dir: [0.3, -0.35, 0.9], elbow: [0.9, 0.2, -0.5] },
  }),
  // The gun comes up one handed, not very far.
  wary: pose({
    ...SIT, chest: [-0.02, -0.1, 0.05], head: [0.02, 0.06, 0.04],
    handR: { at: [-0.2, 0.52, 0.36], gun: [0.12, -0.3, 0.12], elbow: [-1, -0.5, -0.2] },
    handL: { at: [0.33, 0.07, 0.2], dir: [0.3, -0.35, 0.9], elbow: [0.9, 0.2, -0.5] },
  }),
  // Left hand up to the seal of his helmet.
  unmask: pose({
    ...SIT, chest: [-0.06, 0.05, 0.02], head: [0.3, 0.12, 0.1],
    handR: { at: [-0.2, 0.31, 0.32], gun: [0.8, 0.12, 0.35], elbow: [-1, -0.3, -0.3] },
    handL: { at: [0.13, 0.74, 0.2], dir: [-0.6, 0.6, -0.5], elbow: [0.9, -0.5, 0.1] },
  }),
  // Head back on the wall, looking up at whoever stands over him. The left arm holds his ribs.
  spent: pose({
    ...SIT, chest: [-0.1, 0.02, 0.06], head: [-0.3, 0.3, 0.08],
    handR: { at: [-0.2, 0.3, 0.3], gun: [0.95, 0.1, 0.5], elbow: [-1, -0.3, -0.3] },
    handL: { at: [0.06, 0.42, 0.22], dir: [-0.9, -0.1, 0.25], elbow: [0.9, -0.4, 0.1] },
  }),
  // The same, watching someone walk off to his left.
  watching: pose({
    ...SIT, chest: [-0.1, 0.16, 0.04], head: [-0.06, 0.85, 0.02],
    handR: { at: [-0.2, 0.33, 0.32], gun: [0.8, 0.02, 0.4], elbow: [-1, -0.3, -0.3] },
    handL: { at: [0.06, 0.42, 0.22], dir: [-0.9, -0.1, 0.25], elbow: [0.9, -0.4, 0.1] },
  }),
  // On the right knee, the left hand out to a man on the floor in front of him, head bowed to him.
  kneel: pose({
    hip: [0, 0.52, -0.05], pelvis: [0.12, 0, 0], chest: [0.24, -0.12, 0], head: [0.3, 0, 0],
    footL: { at: [0.14, 0.02, 0.3], toe: [0.12, 0, 1], knee: [0.15, 0.4, 1] },
    footR: { at: [-0.13, 0.1, -0.52], toe: [0, -0.9, 0.35], knee: [-0.2, -0.6, 1] },
    handR: { at: [-0.24, 0.55, 0.26], gun: [-0.25, 0.95, 0], elbow: [-1, 0.1, -0.4] },
    handL: { at: [0.1, 0.66, 0.56], dir: [-0.1, -0.35, 1], elbow: [0.9, -0.6, -0.2] },
  }),
  // On his feet, at ease, the gun hanging from his right hand.
  standing: pose({
    ...STAND, chest: [0.04, 0, 0], head: [0.02, 0, 0],
    handR: { at: [-0.3, 0.84, 0.12], gun: [0.15, 1.05, 0], elbow: [-0.6, 0.1, -1] },
    handL: { at: [0.3, 0.8, 0.08], dir: [0, -1, 0.1], elbow: [0.6, 0.1, -1] },
  }),
  // One hand on a parapet in front of him, looking out over it.
  atRail: pose({
    ...STAND, chest: [0.1, 0.08, 0], head: [-0.02, 0.06, 0.02],
    handR: { at: [-0.3, 0.84, 0.12], gun: [0.15, 1.05, 0], elbow: [-0.6, 0.1, -1] },
    handL: { at: [0.24, 1.24, 0.46], dir: [-0.05, -0.12, 1], elbow: [0.9, -0.6, -0.4] },
  }),
  // The same, head back: there is no roof.
  gazeUp: pose({
    ...STAND, chest: [-0.05, 0.06, 0], head: [-0.42, 0.14, 0.05],
    handR: { at: [-0.31, 0.84, 0.08], gun: [0.15, 1.1, 0], elbow: [-0.6, 0.1, -1] },
    handL: { at: [0.27, 1.02, 0.3], dir: [-0.05, -0.5, 0.85], elbow: [0.9, -0.4, -0.5] },
  }),
  // At ease, his head turned to the man on his left.
  aside: pose({
    ...STAND, chest: [0.04, 0.16, 0], head: [0, 0.7, 0.02],
    handR: { at: [-0.3, 0.84, 0.12], gun: [0.15, 1.05, 0], elbow: [-0.6, 0.1, -1] },
    handL: { at: [0.3, 0.8, 0.08], dir: [0, -1, 0.1], elbow: [0.6, 0.1, -1] },
  }),
  // The left wrist up in front of his chest, the right hand on its way to it, eyes on the cuff.
  cuff: pose({
    ...STAND, chest: [0.1, -0.06, 0], head: [0.42, 0.12, 0],
    handR: { at: [-0.08, 1.14, 0.3], gun: [0.9, 0.2, 0.4], elbow: [-1, -0.5, -0.2] },
    handL: { at: [0.06, 1.24, 0.32], dir: [-0.95, 0.1, 0.2], elbow: [0.9, -0.6, 0] },
  }),

  // --- Empty hands: the cast and the people around them ---
  // On both feet, the weight a little on the left one, arms down.
  stand: pose({
    ...STAND, hip: [0.025, 0.92, 0], chest: [0.02, 0.03, 0], head: [0, 0, 0],
    handR: { at: [-0.27, 0.83, 0.07], dir: [0.05, -1, 0.16], elbow: [-0.5, 0.1, -1], roll: -1.3 },
    handL: { at: [0.29, 0.83, 0.05], dir: [-0.05, -1, 0.16], elbow: [0.5, 0.1, -1], roll: 1.3 },
  }),
  // Down on the grass, knees up, forearms over them.
  sitGround: pose({
    hip: [0, 0.13, -0.12], pelvis: [-0.2, 0, 0], chest: [0.3, 0, 0], head: [0.06, 0, 0],
    footL: { at: [0.17, 0.04, 0.44], toe: [0.22, 0, 1], knee: [0.12, 1, 0.1] },
    footR: { at: [-0.15, 0.04, 0.5], toe: [-0.25, 0, 1], knee: [-0.14, 1, 0.1] },
    handR: { at: [-0.06, 0.5, 0.4], dir: [0.5, -0.5, 0.6], elbow: [-1, -0.2, -0.1], roll: -1.3 },
    handL: { at: [0.1, 0.47, 0.38], dir: [-0.6, -0.4, 0.6], elbow: [1, -0.2, -0.1], roll: 1.3 },
  }),
  // On the right knee, both hands on the rim of a bucket in front (BUCKET).
  kneelBucket: pose({
    hip: [0, 0.5, -0.06], pelvis: [0.2, 0, 0], chest: [0.5, 0, 0], head: [0.42, 0, 0],
    footL: { at: [0.18, 0.04, 0.28], toe: [0.16, 0, 1], knee: [0.3, 0.4, 1] },
    footR: { at: [-0.13, 0.1, -0.5], toe: [0, -0.9, 0.35], knee: [-0.2, -0.6, 1] },
    handR: { at: [-0.16, 0.43, 0.46], dir: [0.12, -0.75, 0.6], elbow: [-1, 0, -0.5], roll: -1.3 },
    handL: { at: [0.16, 0.43, 0.46], dir: [-0.12, -0.75, 0.6], elbow: [1, 0, -0.5], roll: 1.3 },
  }),
  // Forearms on a rail 1.05 m up and 0.42 m in front, weight on them, one foot back.
  leanRail: pose({
    hip: [0, 0.88, -0.13], pelvis: [0.2, 0, 0], chest: [0.42, 0, 0], head: [0.06, 0, 0],
    footL: { at: [0.13, 0.04, 0.06], toe: [0.2, 0, 1], knee: [0.12, 0, 1] },
    footR: { at: [-0.12, 0.05, -0.3], toe: [-0.2, -0.15, 1], knee: [-0.12, 0, 1] },
    handR: { at: [-0.07, 1.12, 0.47], dir: [0.8, -0.25, 0.5], elbow: [-1, -0.5, -0.1], roll: -1.3 },
    handL: { at: [0.09, 1.14, 0.49], dir: [-0.8, -0.3, 0.5], elbow: [1, -0.5, -0.1], roll: 1.3 },
  }),
  // A sheaf of papers in both hands at reading height (PAPERS).
  holdPapers: pose({
    ...STAND, chest: [0.06, 0, 0], head: [0.3, 0, 0],
    handR: { at: [-0.13, 1.1, 0.3], dir: [0.35, 0.25, 0.9], elbow: [-0.7, -0.8, -0.2], roll: -0.01 },
    handL: { at: [0.13, 1.1, 0.3], dir: [-0.35, 0.25, 0.9], elbow: [0.7, -0.8, -0.2], roll: 0.01 },
  }),
});

/** A pose with fields changed or added, for a cue: posed('leanRail', { look: [x, y, z] }). */
export const posed = (name, extra) => ({ ...ACTOR_POSES[name], ...extra });

const V = () => new THREE.Vector3();
const _x = V();
const _y = V();
const _z = V();
const _a = V();
const _b = V();
const _c = V();
const _d = V();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _root = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YXZ');

const SPINE = ['Body', 'Hips', 'Abdomen', 'Torso', 'Chest', 'Neck', 'Head'];
const LIMBS = ['UpperLegL', 'LowerLegL', 'FootL', 'UpperLegR', 'LowerLegR', 'FootR', 'UpperArmL', 'LowerArmL', 'WristL', 'UpperArmR', 'LowerArmR', 'WristR'];
// How the right hand sits in the aiming clip, where the barrel points straight ahead: Y along the hand.
const GRIP = (() => {
  const y = new THREE.Vector3(-0.02, -0.04, 1).normalize();
  const z = new THREE.Vector3(-0.98, 0.18, 0);
  z.addScaledVector(y, -z.dot(y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
})();

/** `b` mixed into `a` by k, for two poses with the same fields. */
function blend(a, b, k) {
  if (typeof a === 'number') return a + (b - a) * k;
  if (Array.isArray(a)) return a.map((v, i) => blend(v, b[i], k));
  if (!a || typeof a !== 'object') return b; // a field only the new pose has
  return Object.fromEntries(Object.keys(b).map((key) => [key, blend(a[key], b[key], k)]));
}

/** Drives one actor's skeleton. `root` is the actor's holder; its own animation must be a still clip. */
export function createPoser(root) {
  const bones = Object.fromEntries([...SPINE, ...LIMBS].map((name) => [name, root.getObjectByName(name)]));
  if (Object.values(bones).some((b) => !b)) return null;
  // Not every bone here has a track in the clips, so the mixer would not put them all back.
  const saved = Object.values(bones).map((b) => [b, b.position.clone(), b.quaternion.clone()]);
  let from = null;
  let to = null;
  let age = 0;
  let dur = 0;
  let time = 0;
  // Where he looks: a held point, how far head and eyes have come round to it, the eyeballs of a cast face.
  let point = null;
  const gaze = { yaw: 0, pitch: 0, on: 0 };
  let eyes = null;
  let mesh = null;
  root.traverse((o) => {
    if (o.isSkinnedMesh) mesh ??= o;
  });
  const _eye = V();
  function turnHead(p, dt) {
    const target = point ?? p.look;
    const ease = 1 - Math.exp(-dt * 5);
    gaze.on += ((target ? 1 : 0) - gaze.on) * ease;
    if (target) {
      root.worldToLocal(_eye.fromArray(target)).sub(at(bones.Head, _a));
      const yaw = Math.atan2(_eye.x, _eye.z);
      const pitch = -Math.atan2(_eye.y - 0.08, Math.hypot(_eye.x, _eye.z));
      gaze.yaw += (Math.max(-1.25, Math.min(1.25, yaw)) - gaze.yaw) * ease;
      gaze.pitch += (Math.max(-0.6, Math.min(0.6, pitch)) - gaze.pitch) * ease;
    }
    if (gaze.on < 1e-3) {
      eyes?.set(0, 0);
      return p.head;
    }
    // The head comes most of the way, the eyes do the rest. A glance to the side now and then.
    const pose = p.head.map((v, i) => blend(v, [gaze.pitch * 0.75, gaze.yaw * 0.8, v * 0.5][i], gaze.on));
    const dart = Math.sin(time * 0.7) * Math.sin(time * 1.9) > 0.8 ? 0.06 : 0;
    const limit = (v, k) => Math.max(-k, Math.min(k, v)) * gaze.on;
    eyes?.set(limit(gaze.yaw - pose[1] + dart, 0.45), limit(pose[0] - gaze.pitch, 0.25));
    return pose;
  }

  /** Turns a bone so that its axes in the actor's space are the given ones. */
  function orient(bone, q) {
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(_r).invert();
    bone.quaternion.copy(_r).multiply(_root).multiply(q);
  }
  const basis = (y, z) => {
    _y.copy(y).normalize();
    _z.copy(z).addScaledVector(_y, -z.dot(_y)).normalize();
    return _q.setFromRotationMatrix(_m.makeBasis(_x.crossVectors(_y, _z), _y, _z));
  };
  const at = (bone, out) => {
    bone.updateWorldMatrix(true, false);
    return root.worldToLocal(out.setFromMatrixPosition(bone.matrixWorld));
  };
  function moveTo(bone, point) {
    bone.parent.updateWorldMatrix(true, false);
    bone.position.copy(bone.parent.worldToLocal(root.localToWorld(_d.copy(point))));
  }
  const euler = ([pitch, yaw, roll]) => _q.setFromEuler(_e.set(pitch, yaw, roll));

  /** Two bone limb: turns `upper` and `lower` so the chain ends at `target`, the joint bending toward `hint`. */
  function reach(upper, lower, end, target, hint, axes) {
    const start = at(upper, _a);
    const l1 = at(lower, _b).distanceTo(start);
    const l2 = at(end, _c).distanceTo(_b);
    const dir = _c.copy(target).sub(start);
    const span = Math.min(dir.length(), (l1 + l2) * 0.998);
    dir.normalize();
    const along = (l1 * l1 - l2 * l2 + span * span) / (2 * span);
    const bend = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const side = _d.fromArray(hint).normalize();
    side.addScaledVector(dir, -side.dot(dir)).normalize();
    const joint = _b.copy(start).addScaledVector(dir, along).addScaledVector(side, bend);
    const tip = V().copy(start).addScaledVector(dir, span);
    const u = V().subVectors(joint, start).normalize();
    const f = V().subVectors(tip, joint).normalize();
    const [zu, zl] = axes(u, f, side.clone());
    orient(upper, basis(u, zu));
    orient(lower, basis(f, zl));
    return tip;
  }

  function apply(p, dt) {
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(_root);
    // The spine: pelvis at the bottom, chest pitch shared out going up, the head on its own.
    const breath = Math.sin(time * 1.9) * 0.018;
    bones.Body.quaternion.identity();
    orient(bones.Body, euler(p.pelvis));
    orient(bones.Hips, euler(p.pelvis));
    const hips = at(bones.UpperLegL, _a).add(at(bones.UpperLegR, _b)).multiplyScalar(0.5);
    const body = at(bones.Body, _c);
    moveTo(bones.Body, V().fromArray(p.hip).sub(hips).add(body));
    [['Abdomen', 0.3], ['Torso', 0.7], ['Chest', 1]].forEach(([name, k]) => {
      const mixIn = p.pelvis.map((v, i) => v + (p.chest[i] - v) * k);
      mixIn[0] -= breath * k;
      orient(bones[name], euler(mixIn));
    });
    const head = turnHead(p, dt);
    orient(bones.Neck, euler(p.chest.map((v, i) => v + (head[i] - v) * 0.45)));
    orient(bones.Head, euler([head[0] + breath * 0.6, head[1], head[2]]));
    // Legs: thigh Z points at the other leg, shin Z backward.
    for (const [s, foot] of [['L', p.footL], ['R', p.footR]]) {
      const m = s === 'L' ? -1 : 1;
      const heel = V().fromArray(foot.at);
      const tip = reach(bones[`UpperLeg${s}`], bones[`LowerLeg${s}`], bones[`LowerLeg${s}`].getObjectByName(`LowerLeg${s}_end`), heel, foot.knee,
        (u, f, side) => [V().crossVectors(u, side).multiplyScalar(-m), side.clone().negate()]);
      moveTo(bones[`Foot${s}`], tip);
      const toe = V().fromArray(foot.toe).normalize();
      const down = V().crossVectors(V().crossVectors(toe, V().subVectors(heel, at(bones[`LowerLeg${s}`], _a))), toe);
      orient(bones[`Foot${s}`], basis(toe, down));
    }
    // Arms: Z of both arm bones points away from the body, across the bend of the elbow.
    for (const [s, hand] of [['L', p.handL], ['R', p.handR]]) {
      const m = s === 'L' ? -1 : 1;
      const wrist = V().fromArray(hand.at);
      const lower = bones[`LowerArm${s}`];
      reach(bones[`UpperArm${s}`], lower, bones[`Wrist${s}`], wrist, hand.elbow, (u, f) => {
        const n = V().crossVectors(u, f).multiplyScalar(m);
        return [n, n];
      });
      if (hand.gun) {
        const [yaw, pitch, roll] = hand.gun;
        orient(bones.WristR, _q.setFromEuler(_e.set(pitch + Math.sin(time * 2.7) * 0.012, yaw + Math.sin(time * 1.7) * 0.012, roll)).multiply(GRIP));
      } else {
        lower.updateWorldMatrix(true, false);
        const e = lower.matrixWorld.elements;
        const out = V().set(e[8], e[9], e[10]).normalize().applyQuaternion(_r.copy(_root).invert());
        if (hand.roll) out.applyAxisAngle(_d.fromArray(hand.dir).normalize(), hand.roll);
        orient(bones[`Wrist${s}`], basis(V().fromArray(hand.dir), out));
      }
    }
  }

  let shown = null;
  return {
    /** Goes to a pose, by name or as an object of the same shape, over `seconds` (0: at once). False for a name it does not know. */
    set(name, seconds = 0) {
      const next = typeof name === 'string' ? ACTOR_POSES[name] : name;
      if (!next) return false;
      from = shown ?? next;
      to = next;
      age = 0;
      dur = shown ? seconds : 0;
      return true;
    },
    update(dt) {
      if (!to) return;
      age += dt;
      time += dt;
      const u = dur > 0 ? Math.min(1, age / dur) : 1;
      shown = u >= 1 ? to : blend(from, to, u * u * (3 - 2 * u));
      eyes = mesh?.material[1]?.userData.gaze ?? null;
      apply(shown, dt);
    },
    /** Head and eyes turn to a point in the world, [x, y, z], over the pose. Null: back to the pose. */
    look(at) {
      point = at;
    },
    release() {
      for (const [b, p, q] of saved) {
        b.position.copy(p);
        b.quaternion.copy(q);
      }
      eyes?.set(0, 0);
    },
  };
}
