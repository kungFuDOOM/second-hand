import * as THREE from 'three';
import { clamp, lerp } from '../core/math.js';

/**
 * The Verger-9 sidearm in first person. The gun (tools/blender/pistol_vm.py) sits beside the SMG in
 * the rig's centimetre space (+Z muzzle, +Y up, +X screen left); both arms are placed on it every
 * frame with two-bone IK, so every motion here is a procedural track that moves the gun first.
 */

/** Clip lengths in seconds. `draw` and `holster` are retimed by the weapon switch. */
export const PISTOL_CLIPS = Object.freeze({
  idle: 1,
  fire: 0.15,
  draw: 0.3,
  holster: 0.2,
  reload_tac: 1.2,
  reload_empty: 1.6,
  melee: 0.55,
});

export const PISTOL_RELOAD_BEATS = Object.freeze({
  reload_tac: Object.freeze([
    { time: 0.15, event: 'mag_release', commit: false },
    { time: 0.28, event: 'mag_out', commit: false },
    { time: 0.85, event: 'mag_in', commit: true },
  ]),
  reload_empty: Object.freeze([
    { time: 0.28, event: 'mag_out', commit: false },
    { time: 0.9, event: 'mag_in', commit: false },
    { time: 1.2, event: 'bolt_pull', commit: false },
    { time: 1.27, event: 'bolt_release', commit: true },
  ]),
});

// Where the gun rides (cm) and how it is turned (rad: pitch = muzzle up, yaw = muzzle left).
// `ads` puts the sight line (13.35 cm above the rig origin) on the centre of the screen.
const CARRY = Object.freeze({
  hip: { x: 11.5, y: 4.5, z: 5, pitch: 0.0, yaw: 0.05, roll: 0.04 },
  ads: { x: 0, y: 7.62, z: 12, pitch: 0, yaw: 0, roll: 0 },
});
const PIVOT = new THREE.Vector3(0, 4, 8); // middle of the grip
// Aiming drops the elbows so the forearms cover less of the view under the sights.
const ADS_ELBOW_DROP = 3;
const MAG_AXIS = new THREE.Vector3(0, -1, -0.27).normalize();
const SLIDE_TRAVEL = 3.4;
// Support hand: the right hand mirrored, pushed out, down and forward so its fingers wrap over it.
const SUPPORT_OFFSET = new THREE.Vector3(0.9, -1.3, 1.7);
const WRAP_SPREAD = 0.06; // how far the support fingers stay open around the other hand

const CHANNELS = ['gx', 'gy', 'gz', 'pitch', 'yaw', 'roll', 'lx', 'ly', 'lz', 'lroll', 'open', 'mag', 'magx', 'slide', 'trigger'];

// Keys: unnamed channels are zero. Moves ease between neighbouring keys.
const TRACKS = Object.freeze({
  fire: [
    { t: 0 },
    { t: 0.035, slide: SLIDE_TRAVEL, trigger: 0.5 },
    { t: 0.11, slide: 0, trigger: 0.3 },
    { t: 0.15 },
  ],
  draw: [
    { t: 0, gx: -5, gy: -26, gz: -8, pitch: -0.7, roll: -0.5 },
    { t: 0.22, gy: 0.9, pitch: 0.07, roll: 0.03 },
    { t: 0.3 },
  ],
  holster: [{ t: 0 }, { t: 0.2, gx: -6, gy: -28, gz: -9, pitch: -0.8, roll: -0.55 }],
  melee: [
    { t: 0 },
    { t: 0.12, gx: -5, gy: 3, gz: -5, yaw: -0.3, roll: -0.3 },
    { t: 0.22, gx: 6, gy: 2, gz: 9, pitch: 0.12, yaw: 0.6, roll: 0.55 },
    { t: 0.34, gx: 5, gy: 1, gz: 6, yaw: 0.45, roll: 0.4 },
    { t: 0.55 },
  ],
  // Gun cants to show the magwell, the old magazine drops, the left hand brings the new one up.
  reload_tac: [
    { t: 0 },
    { t: 0.15, gx: -2, gy: 3, pitch: 0.2, roll: 0.42, lx: 1, ly: -3, open: 0.15 },
    { t: 0.28, gx: -2.4, gy: 3.4, pitch: 0.24, roll: 0.52, lx: 4, ly: -10, lz: -2, open: 0.5 },
    { t: 0.46, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.52, lx: 7, ly: -28, lz: -8, open: 0.55, mag: 26 },
    { t: 0.47, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.52, lx: 7, ly: -28, lz: -8, open: 0.55, mag: 20, magx: 6 },
    { t: 0.72, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.5, lx: -0.5, ly: -13, lz: -3, open: 0.35, mag: 5, magx: 0.6 },
    { t: 0.85, gx: -2.2, gy: 3.6, pitch: 0.27, roll: 0.46, lx: -1.5, ly: -8, lz: -2, open: 0.3 },
    { t: 0.93, gx: -2, gy: 2.4, pitch: 0.16, roll: 0.36, lx: -1, ly: -9, lz: -2, open: 0.4 },
    { t: 1.2 },
  ],
  // Same, then the support hand comes over the top and drops the locked slide.
  reload_empty: [
    { t: 0, slide: SLIDE_TRAVEL },
    { t: 0.16, gx: -2, gy: 3, pitch: 0.2, roll: 0.42, lx: 1, ly: -3, open: 0.15, slide: SLIDE_TRAVEL },
    { t: 0.3, gx: -2.4, gy: 3.4, pitch: 0.24, roll: 0.52, lx: 4, ly: -10, lz: -2, open: 0.5, slide: SLIDE_TRAVEL },
    { t: 0.5, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.52, lx: 7, ly: -28, lz: -8, open: 0.55, mag: 26, slide: SLIDE_TRAVEL },
    { t: 0.51, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.52, lx: 7, ly: -28, lz: -8, open: 0.55, mag: 20, magx: 6, slide: SLIDE_TRAVEL },
    { t: 0.77, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.5, lx: -0.5, ly: -13, lz: -3, open: 0.35, mag: 5, magx: 0.6, slide: SLIDE_TRAVEL },
    { t: 0.9, gx: -2.2, gy: 3.6, pitch: 0.27, roll: 0.46, lx: -1.5, ly: -8, lz: -2, open: 0.3, slide: SLIDE_TRAVEL },
    { t: 1.12, gx: -1, gy: 1.6, pitch: 0.12, roll: -0.12, lx: 0.5, ly: 7, lz: -8, open: 0.3, lroll: -0.5, slide: SLIDE_TRAVEL },
    { t: 1.2, gx: -1, gy: 1.4, gz: -0.6, pitch: 0.14, roll: -0.14, lx: 0.5, ly: 7, lz: -11, open: 0.35, lroll: -0.5, slide: SLIDE_TRAVEL },
    { t: 1.27, gx: -0.5, gy: 0.6, gz: 0.8, pitch: 0.02, roll: -0.05, lx: 2, ly: 5, lz: -10, open: 0.5, lroll: -0.4 },
    { t: 1.6 },
  ],
});

/** Evaluates a track at `time` into `out`, easing in and out of every key. */
function sampleTrack(track, time, out) {
  let i = 0;
  while (i < track.length - 2 && time > track[i + 1].t) i += 1;
  const a = track[i];
  const b = track[i + 1];
  const u = clamp((time - a.t) / Math.max(1e-5, b.t - a.t), 0, 1);
  const s = u * u * (3 - 2 * u);
  for (const c of CHANNELS) out[c] = lerp(a[c] || 0, b[c] || 0, s);
  return out;
}

/** 256 px grey wear map: brushed grain, speckle and a few scratches. Doubles as roughness. */
function createWearTexture() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rows = Array.from({ length: size }, () => rand());
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = 214 + rows[y] * 22 + rand() * 22;
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  for (let n = 0; n < 90; n++) {
    let x = rand() * size;
    let y = rand() * size;
    const dx = rand() - 0.5;
    const dy = (rand() - 0.5) * 0.35;
    const v = rand() < 0.6 ? 255 : 150;
    for (let k = 0, len = 4 + rand() * 30; k < len; k++) {
      data.set([v, v, v, 255], (((y | 0) & 255) * size + ((x | 0) & 255)) * 4);
      x += dx * 2;
      y += dy * 2;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Chamfer : flat brightness ratio of each material, matching tools/blender/pistol_vm.py.
const EDGE_GAIN = Object.freeze({ pistol_steel: 1.9, pistol_frame: 1.6, pistol_brass: 1.35 });

function dressMaterials(root, renderer) {
  const wear = createWearTexture();
  wear.anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 4);
  const done = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.frustumCulled = false;
    const mat = obj.material;
    if (done.has(mat)) return;
    done.add(mat);
    const colorWear = wear.clone();
    colorWear.colorSpace = THREE.SRGBColorSpace;
    colorWear.needsUpdate = true;
    mat.map = colorWear;
    mat.roughnessMap = wear;
    mat.roughness = Math.min(1, mat.roughness * 1.12);
    mat.color.multiplyScalar((EDGE_GAIN[mat.name] || 1) * 1.15);
    mat.envMapIntensity = 1.5;
    mat.needsUpdate = true;
  });
}

const mirrorQuat = (q) => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _qa = new THREE.Quaternion();
const _qe = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _elbow = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _elbowDrop = new THREE.Vector3();

/**
 * Two-bone arm solver in the space of the upper arm's parent. The idle pose supplies bone twist and
 * which way the elbow points; half of the wrist's twist is handed to the forearm.
 */
function createArm(upper, lower, wrist) {
  const shoulder = upper.position.clone();
  const refA = upper.quaternion.clone();
  const refE = refA.clone().multiply(lower.quaternion);
  const refW = refE.clone().multiply(wrist.quaternion);
  const lenA = lower.position.length();
  const lenB = wrist.position.length();
  const axisA = lower.position.clone().normalize();
  const axisB = wrist.position.clone().normalize();
  const idleElbow = lower.position.clone().applyQuaternion(refA);
  const idleWrist = wrist.position.clone().applyQuaternion(refE).add(idleElbow);
  const pole = idleElbow.clone();

  return {
    idle: { pos: idleWrist.add(shoulder), quat: refW },
    /** `elbow` shifts which way the elbow points (unit-less, added to the idle direction). */
    solve(target, targetQuat, elbow) {
      _dir.subVectors(target, shoulder);
      const dist = clamp(_dir.length(), Math.abs(lenA - lenB) + 0.5, lenA + lenB - 0.05);
      _dir.normalize();
      _bend.copy(pole).normalize();
      if (elbow) _bend.add(elbow);
      _bend.addScaledVector(_dir, -_bend.dot(_dir)).normalize();
      const cos = clamp((lenA * lenA + dist * dist - lenB * lenB) / (2 * lenA * dist), -1, 1);
      _elbow.copy(_dir).multiplyScalar(cos * lenA).addScaledVector(_bend, Math.sqrt(1 - cos * cos) * lenA);

      // Upper arm: swing the idle bone direction onto the elbow.
      _v.copy(axisA).applyQuaternion(refA);
      _q.setFromUnitVectors(_v, _axis.copy(_elbow).normalize());
      _qa.copy(_q).multiply(refA);
      // Forearm: carried by the upper arm, then swung onto the wrist target.
      _qe.copy(_qa).multiply(_q2.copy(refA).invert()).multiply(refE);
      _v.copy(axisB).applyQuaternion(_qe);
      _axis.copy(target).sub(shoulder).sub(_elbow).normalize();
      _qe.premultiply(_q.setFromUnitVectors(_v, _axis));
      // Share the wrist twist about the forearm so the cuff does not pinch.
      _qw.copy(_qe).multiply(_q2.copy(refE).invert()).multiply(refW);
      _q.copy(targetQuat).multiply(_qw.invert());
      if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
      const along = _q.x * _axis.x + _q.y * _axis.y + _q.z * _axis.z;
      _q.set(_axis.x * along, _axis.y * along, _axis.z * along, _q.w).normalize();
      _qe.premultiply(_q2.identity().slerp(_q, 0.5));

      upper.quaternion.copy(_qa);
      lower.quaternion.copy(_qa).invert().multiply(_qe);
      wrist.quaternion.copy(_qe).invert().multiply(targetQuat);
    },
  };
}

/**
 * Builds the pistol rig. `bindPose` maps bone name -> local quaternion before any clip has run
 * (the open hand); call `captureIdle` once the idle clip has posed the skeleton.
 */
export async function createPistol({ parent, bones, bindPose, loader, renderer, url }) {
  const gltf = await loader.loadAsync(url('assets/models/vm_pistol.glb'));
  const group = gltf.scene;
  group.name = 'vm-pistol';
  group.visible = false;
  dressMaterials(group, renderer);
  parent.add(group);

  const part = (name) => group.getObjectByName(name);
  const slide = part('pistol_slide');
  const mag = part('pistol_mag');
  const trigger = part('pistol_trigger');

  const anchor = (x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    group.add(o);
    return o;
  };
  const muzzleAnchor = anchor(0, 11, 24);
  const ejectAnchor = anchor(-1.7, 11.6, 12);

  const find = (prefix) => bones.find((b) => b.name.startsWith(prefix));
  const FINGERS = ['thumb', 'point', 'middle', 'ring', 'pink'];
  let arms = null;
  let rightFingers = [];
  let leftFingers = [];
  const supportPos = new THREE.Vector3();
  const supportQuat = new THREE.Quaternion();

  function captureIdle() {
    const chain = (s) => [find(`${s}_arm_`), find(`${s}_elbow_`), find(`${s}_wrist_`)];
    arms = { right: createArm(...chain('R')), left: createArm(...chain('L')) };
    const finger = (s, name, joint) => find(`${s}_${name}${joint}_`);
    rightFingers = [];
    leftFingers = [];
    for (const name of FINGERS) {
      for (let j = 1; j <= 3; j++) {
        const right = finger('R', name, j);
        const left = finger('L', name, j);
        rightFingers.push({ bone: right, grip: right.quaternion.clone() });
        // The support index wraps like a middle finger instead of reaching for the trigger.
        const source = name === 'point' ? finger('R', 'middle', j) : right;
        leftFingers.push({ bone: left, grip: mirrorQuat(source.quaternion), open: bindPose.get(left.name) });
      }
    }
    const rightPalm = find('R_palm_');
    const leftPalm = find('L_palm_');
    rightFingers.push({ bone: rightPalm, grip: rightPalm.quaternion.clone() });
    leftFingers.push({ bone: leftPalm, grip: mirrorQuat(rightPalm.quaternion), open: bindPose.get(leftPalm.name) });

    const idle = arms.right.idle;
    supportPos.set(-idle.pos.x, idle.pos.y, idle.pos.z).add(SUPPORT_OFFSET);
    supportQuat.copy(mirrorQuat(idle.quat));
  }

  const pose = {};
  const from = {};
  let blend = 0; // weight of the pose an interrupted move is easing out of
  const gunPos = new THREE.Vector3();
  const gunQuat = new THREE.Quaternion();
  const handPos = new THREE.Vector3();
  const handQuat = new THREE.Quaternion();
  const carry = {};

  /**
   * Poses the gun and both arms.
   * @param clip    name of a PISTOL_CLIPS entry
   * @param time    seconds into the clip
   * @param ads     hip -> ADS blend
   * @param locked  slide held back on an empty magazine
   */
  function apply({ clip = 'idle', time = 0, ads = 0, locked = false }) {
    const track = TRACKS[clip];
    if (track) sampleTrack(track, time, pose);
    else for (const c of CHANNELS) pose[c] = 0;
    if (blend > 0) {
      const w = blend * blend * (3 - 2 * blend);
      for (const c of CHANNELS) pose[c] = lerp(pose[c], from[c], w);
    }

    for (const k in CARRY.hip) carry[k] = lerp(CARRY.hip[k], CARRY.ads[k], ads);
    _euler.set(-(carry.pitch + pose.pitch), carry.yaw + pose.yaw, carry.roll + pose.roll, 'YXZ');
    gunQuat.setFromEuler(_euler);
    // Turn about the grip, then carry it into place.
    gunPos.copy(PIVOT).applyQuaternion(gunQuat).multiplyScalar(-1).add(PIVOT);
    gunPos.x += carry.x + pose.gx;
    gunPos.y += carry.y + pose.gy;
    gunPos.z += carry.z + pose.gz;
    group.position.copy(gunPos);
    group.quaternion.copy(gunQuat);

    let back = pose.slide;
    if (locked && clip !== 'reload_empty') back = SLIDE_TRAVEL;
    slide.position.z = -back;
    trigger.position.z = -pose.trigger;
    mag.position.copy(MAG_AXIS).multiplyScalar(pose.mag);
    mag.position.x += pose.magx;
    mag.visible = pose.mag < 25;

    // Right hand: rigid on the grip.
    handPos.copy(arms.right.idle.pos).applyQuaternion(gunQuat).add(gunPos);
    handQuat.copy(gunQuat).multiply(arms.right.idle.quat);
    _elbowDrop.set(0, -ADS_ELBOW_DROP * ads, 0);
    arms.right.solve(handPos, handQuat, _elbowDrop);

    // Left hand: the support grip plus the track's offset, in gun space.
    handPos.copy(supportPos);
    handPos.x += pose.lx;
    handPos.y += pose.ly;
    handPos.z += pose.lz;
    handPos.applyQuaternion(gunQuat).add(gunPos);
    _euler.set(0, 0, pose.lroll, 'YXZ');
    handQuat.copy(gunQuat).multiply(_q.setFromEuler(_euler)).multiply(supportQuat);
    arms.left.solve(handPos, handQuat, _elbowDrop);

    for (const f of rightFingers) f.bone.quaternion.copy(f.grip);
    const open = clamp(WRAP_SPREAD + pose.open, 0, 1);
    for (const f of leftFingers) f.bone.quaternion.copy(f.grip).slerp(f.open, open);
  }

  /** Call when a reload or melee is cut short: the next 0.12 s ease out of the current pose. */
  function beginBlend() {
    Object.assign(from, pose);
    blend = 1;
  }

  function advance(dt) {
    blend = Math.max(0, blend - dt / 0.12);
  }

  function clearBlend() {
    blend = 0;
  }

  return { group, muzzleAnchor, ejectAnchor, captureIdle, apply, beginBlend, advance, clearBlend };
}
