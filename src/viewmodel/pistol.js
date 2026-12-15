import * as THREE from 'three';
import { clamp, lerp } from '../core/math.js';
import { samplePistolInspect } from './pistolInspect.js';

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
  reload_tac: 2.2,
  reload_empty: 2.3,
  melee: 0.55,
});

export const PISTOL_RELOAD_BEATS = Object.freeze({
  reload_tac: Object.freeze([
    { time: 0.16, event: 'mag_release', commit: false },
    { time: 0.34, event: 'mag_out', commit: false },
    { time: 0.98, event: 'mag_in', commit: true },
    { time: 1.5, event: 'bolt_pull', commit: false },
    { time: 1.6, event: 'bolt_release', commit: false },
  ]),
  reload_empty: Object.freeze([
    { time: 0.16, event: 'mag_release', commit: false },
    { time: 0.34, event: 'mag_out', commit: false },
    { time: 0.98, event: 'mag_in', commit: false },
    { time: 1.5, event: 'bolt_pull', commit: false },
    { time: 1.6, event: 'bolt_release', commit: true },
  ]),
});

// Where the gun rides (cm) and how it is turned (rad: pitch = muzzle up, yaw = muzzle left).
// `ads` puts the sight line (13.35 cm above the rig origin) on the centre of the screen.
const CARRY = Object.freeze({
  hip: { x: 11.5, y: 4.5, z: 5, pitch: 0.0, yaw: 0.05, roll: 0.04 },
  ads: { x: 0, y: 7.62, z: 9, pitch: 0, yaw: 0, roll: 0 },
});
const PIVOT = new THREE.Vector3(0, 4, 8); // middle of the grip
// Aiming holds both hands lower on the grip and places the arms by direction (rig space, wrist to
// elbow to shoulder) instead of from the hip shoulders, so the forearms leave the bottom of the
// screen rather than running back along the line of sight.
const ADS_HAND_DROP = 1.2;
const unit = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const ADS_ARMS = Object.freeze({
  right: { forearm: unit(-0.6, -0.65, -0.45), upper: unit(-0.2, -0.3, -1) },
  left: { forearm: unit(0.7, -0.65, -0.35), upper: unit(0.2, -0.3, -1) },
});
const MAG_AXIS = new THREE.Vector3(0, -1, -0.27).normalize();
const SLIDE_TRAVEL = 3.4;
// Support hand: the right hand mirrored, pushed out, down and forward so its fingers wrap over it.
const SUPPORT_OFFSET = new THREE.Vector3(0.9, -1.3, 1.7);
const WRAP_SPREAD = 0.06; // how far the support fingers stay open around the other hand
const COM = new THREE.Vector3(0, 9, 10); // the gun flips about this point
const MAG_CENTRE = new THREE.Vector3(0, 1.8, 5.8);
const FLOAT_MAG_GROW = 0.35; // the inspect's free magazine reads larger over the left palm
const CANCEL_SECONDS = 0.08; // a cancelled inspect is home within 0.1 s
const FINGER_LAG = 0.022; // each finger closes a little after the one before it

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
  // Reload, both kinds: the gun cants to show the magwell, the old magazine drops out, the left hand
  // brings the new one up and seats it, then the gun rolls left about 45 degrees and pitches the muzzle
  // up about 20 degrees while the left hand comes over the top and racks the slide fully back. The slide
  // snaps forward on release and the gun returns to ready. Tactical and empty share the motion; the
  // empty gun holds its locked slide back until the rack releases it.
  reload_tac: [
    { t: 0 },
    { t: 0.16, gx: -2, gy: 3, pitch: 0.2, roll: 0.42, lx: 1, ly: -3, open: 0.15 },
    { t: 0.34, gx: -2.4, gy: 3.4, pitch: 0.24, roll: 0.52, lx: 4, ly: -10, lz: -2, open: 0.5 },
    { t: 0.54, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.52, lx: 7, ly: -28, lz: -8, open: 0.55, mag: 26 },
    { t: 0.56, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.52, lx: 7, ly: -28, lz: -8, open: 0.55, mag: 20, magx: 6 },
    { t: 0.84, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.5, lx: -0.5, ly: -13, lz: -3, open: 0.35, mag: 5, magx: 0.6 },
    { t: 0.98, gx: -2.2, gy: 3.6, pitch: 0.27, roll: 0.46, lx: -1.5, ly: -8, lz: -2, open: 0.3 },
    { t: 1.08, gx: -2, gy: 2.6, pitch: 0.18, roll: 0.38, lx: -1, ly: -9, lz: -2, open: 0.4 },
    // Overhand rack.
    { t: 1.32, gx: -1.2, gy: 3, pitch: 0.35, roll: 0.8, lx: 0.5, ly: 7, lz: -7, open: 0.3, lroll: -0.5 },
    { t: 1.5, gx: -1.2, gy: 2.8, gz: -0.6, pitch: 0.35, roll: 0.8, lx: 0.5, ly: 7, lz: -11, open: 0.35, lroll: -0.5, slide: SLIDE_TRAVEL },
    { t: 1.6, gx: -0.6, gy: 1.4, gz: 0.6, pitch: 0.12, roll: 0.3, lx: 1.5, ly: 4, lz: -8, open: 0.45, lroll: -0.3 },
    { t: 1.9, gx: -0.2, gy: 0.4, pitch: 0.03, roll: 0.08, lx: 0.4, ly: 0.5, lz: -2, open: 0.15 },
    { t: 2.2 },
  ],
  reload_empty: [
    { t: 0, slide: SLIDE_TRAVEL },
    { t: 0.16, gx: -2, gy: 3, pitch: 0.2, roll: 0.42, lx: 1, ly: -3, open: 0.15, slide: SLIDE_TRAVEL },
    { t: 0.34, gx: -2.4, gy: 3.4, pitch: 0.24, roll: 0.52, lx: 4, ly: -10, lz: -2, open: 0.5, slide: SLIDE_TRAVEL },
    { t: 0.54, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.52, lx: 7, ly: -28, lz: -8, open: 0.55, mag: 26, slide: SLIDE_TRAVEL },
    { t: 0.56, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.52, lx: 7, ly: -28, lz: -8, open: 0.55, mag: 20, magx: 6, slide: SLIDE_TRAVEL },
    { t: 0.84, gx: -2.4, gy: 3.2, pitch: 0.24, roll: 0.5, lx: -0.5, ly: -13, lz: -3, open: 0.35, mag: 5, magx: 0.6, slide: SLIDE_TRAVEL },
    { t: 0.98, gx: -2.2, gy: 3.6, pitch: 0.27, roll: 0.46, lx: -1.5, ly: -8, lz: -2, open: 0.3, slide: SLIDE_TRAVEL },
    { t: 1.08, gx: -2, gy: 2.6, pitch: 0.18, roll: 0.38, lx: -1, ly: -9, lz: -2, open: 0.4, slide: SLIDE_TRAVEL },
    // Overhand rack: the hand pulls the locked slide back and lets it go.
    { t: 1.32, gx: -1.2, gy: 3, pitch: 0.35, roll: 0.8, lx: 0.5, ly: 7, lz: -7, open: 0.3, lroll: -0.5, slide: SLIDE_TRAVEL },
    { t: 1.5, gx: -1.2, gy: 2.8, gz: -0.6, pitch: 0.35, roll: 0.8, lx: 0.5, ly: 7, lz: -11, open: 0.35, lroll: -0.5, slide: SLIDE_TRAVEL },
    { t: 1.6, gx: -0.6, gy: 1.4, gz: 0.6, pitch: 0.12, roll: 0.3, lx: 1.5, ly: 4, lz: -8, open: 0.45, lroll: -0.3 },
    { t: 1.9, gx: -0.2, gy: 0.4, pitch: 0.03, roll: 0.08, lx: 0.4, ly: 0.5, lz: -2, open: 0.15 },
    { t: 2.3 },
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
    // The rebuilt pistol (tools/blender/pistol_gfx) carries its own baked PBR textures.
    if (mat.map || mat.normalMap) {
      for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) {
        if (t) t.anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 4);
      }
    } else if (!done.has(mat)) {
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
    }
  });
}

const FINGERS = ['thumb', 'point', 'middle', 'ring', 'pink'];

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
const _aimed = new THREE.Vector3();
const _restQuat = new THREE.Quaternion();
const _freePos = new THREE.Vector3();
const _freeQuat = new THREE.Quaternion();
const _magQuat = new THREE.Quaternion();
const _inverse = new THREE.Quaternion();
const _centre = new THREE.Vector3();
const _basis = new THREE.Matrix4();

// Where the free left hand points its fingers and faces its palm while the magazine floats over it
// (rig space: +X screen left, +Y up, +Z away from the eye).
const CUP = Object.freeze({ fingers: [-0.75, 0.3, 0.6], palm: [0, 0.75, -0.66] });

/** Rotation whose X axis runs along `fingers` and whose Y axis leans toward `palm`. */
function handFrame(fingers, palm) {
  const x = fingers.clone().normalize();
  const y = palm.clone().addScaledVector(x, -palm.dot(x)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(_basis.makeBasis(x, y, x.clone().cross(y)));
}

/** Everything a frame poses, so an interrupted inspect can ease out of exactly what was on screen. */
const createRigPose = () => ({
  gunPos: new THREE.Vector3(),
  gunQuat: new THREE.Quaternion(),
  rightPos: new THREE.Vector3(),
  rightQuat: new THREE.Quaternion(),
  leftPos: new THREE.Vector3(),
  leftQuat: new THREE.Quaternion(),
  magPos: new THREE.Vector3(), // gun space
  magQuat: new THREE.Quaternion(), // gun space
  magShow: true,
  magScale: 1,
  slide: 0,
  trigger: 0,
  rightOpen: FINGERS.map(() => 0),
  leftOpen: 0,
});

function blendRigPose(out, from, w) {
  for (const key in out) {
    const value = out[key];
    if (value?.isVector3) value.lerp(from[key], w);
    else if (value?.isQuaternion) value.slerp(from[key], w);
    else if (Array.isArray(value)) value.forEach((v, i) => (value[i] = lerp(v, from[key][i], w)));
    else if (typeof value === 'number') out[key] = lerp(value, from[key], w);
  }
  out.magShow = out.magShow || from.magShow;
}

function copyRigPose(out, from) {
  for (const key in from) {
    if (from[key]?.isVector3 || from[key]?.isQuaternion) out[key].copy(from[key]);
    else out[key] = Array.isArray(from[key]) ? [...from[key]] : from[key];
  }
}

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
    /** Puts the shoulder back; the clips of the other weapon do not animate it. */
    reset() {
      upper.position.copy(shoulder);
    },
    /** `aim` (with weight `w`) moves the shoulder so the forearm and upper arm run its way. */
    solve(target, targetQuat, aim, w) {
      upper.position.copy(shoulder);
      if (w > 0) {
        _aimed.copy(target).addScaledVector(aim.forearm, lenB).addScaledVector(aim.upper, lenA);
        upper.position.lerp(_aimed, w);
      }
      _dir.subVectors(target, upper.position);
      const dist = clamp(_dir.length(), Math.abs(lenA - lenB) + 0.5, lenA + lenB - 0.05);
      _dir.normalize();
      _bend.copy(pole).normalize();
      if (w > 0) _bend.lerp(_axis.copy(aim.upper).negate(), w);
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
      _axis.copy(target).sub(upper.position).sub(_elbow).normalize();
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
  const slideStop = part('pistol_slide_stop');
  const magRelease = part('pistol_mag_release');
  const slideStopRest = slideStop ? slideStop.rotation.x : 0;
  const magReleaseRest = magRelease ? magRelease.position.x : 0;

  const anchor = (x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    group.add(o);
    return o;
  };
  const muzzleAnchor = anchor(0, 11, 24);
  const ejectAnchor = anchor(-1.7, 11.6, 12);

  const find = (prefix) => bones.find((b) => b.name.startsWith(prefix));
  let arms = null;
  let rightFingers = [];
  let leftFingers = [];
  const supportPos = new THREE.Vector3();
  const supportQuat = new THREE.Quaternion();
  const cupQuat = new THREE.Quaternion();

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
        rightFingers.push({ bone: right, grip: right.quaternion.clone(), open: bindPose.get(right.name), digit: FINGERS.indexOf(name) });
        // The support index wraps like a middle finger instead of reaching for the trigger.
        const source = name === 'point' ? finger('R', 'middle', j) : right;
        leftFingers.push({ bone: left, grip: mirrorQuat(source.quaternion), open: bindPose.get(left.name) });
      }
    }
    const rightPalm = find('R_palm_');
    const leftPalm = find('L_palm_');
    rightFingers.push({ bone: rightPalm, grip: rightPalm.quaternion.clone(), open: bindPose.get(rightPalm.name), digit: 2 });
    leftFingers.push({ bone: leftPalm, grip: mirrorQuat(rightPalm.quaternion), open: bindPose.get(leftPalm.name) });

    const idle = arms.right.idle;
    supportPos.set(-idle.pos.x, idle.pos.y, idle.pos.z).add(SUPPORT_OFFSET);
    supportQuat.copy(mirrorQuat(idle.quat));

    // The support hand's own finger and palm directions: the gripping right hand, mirrored.
    const space = find('R_arm_').parent;
    space.updateWorldMatrix(true, true);
    const at = (bone) => space.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
    const knuckle = at(finger('R', 'middle', 1));
    const fingers = knuckle.clone().sub(at(find('R_wrist_')));
    const palm = at(finger('R', 'middle', 3)).sub(knuckle); // the fingers curl toward the palm
    fingers.x *= -1;
    palm.x *= -1;
    const rest = handFrame(fingers, palm).invert();
    cupQuat.copy(handFrame(new THREE.Vector3(...CUP.fingers), new THREE.Vector3(...CUP.palm)));
    cupQuat.multiply(rest).multiply(supportQuat);
  }

  const pose = {};
  const from = {};
  let blend = 0; // weight of the pose an interrupted move is easing out of
  const rig = createRigPose(); // what is on screen
  const held = createRigPose(); // snapshot taken when an inspect is cancelled
  let release = 0; // weight of that snapshot
  const inspect = {};
  const curl = {};
  const carry = {};

  /** Left hand on its support grip, offset by (x, y, z) and rolled, all in gun space. */
  function supportGrip(x, y, z, roll) {
    rig.leftPos.copy(supportPos);
    rig.leftPos.x += x;
    rig.leftPos.y += y;
    rig.leftPos.z += z;
    rig.leftPos.applyQuaternion(rig.gunQuat).add(rig.gunPos);
    _euler.set(0, 0, roll, 'YXZ');
    rig.leftQuat.copy(rig.gunQuat).multiply(_q.setFromEuler(_euler)).multiply(supportQuat);
  }

  /** Clip pose: the gun moves first and both hands stay on it. */
  function poseClip(clip, time, ads, locked) {
    const track = TRACKS[clip];
    if (track) sampleTrack(track, time, pose);
    else for (const c of CHANNELS) pose[c] = 0;
    if (blend > 0) {
      const w = blend * blend * (3 - 2 * blend);
      for (const c of CHANNELS) pose[c] = lerp(pose[c], from[c], w);
    }

    for (const k in CARRY.hip) carry[k] = lerp(CARRY.hip[k], CARRY.ads[k], ads);
    _euler.set(-(carry.pitch + pose.pitch), carry.yaw + pose.yaw, carry.roll + pose.roll, 'YXZ');
    rig.gunQuat.setFromEuler(_euler);
    // Turn about the grip, then carry it into place.
    rig.gunPos.copy(PIVOT).applyQuaternion(rig.gunQuat).multiplyScalar(-1).add(PIVOT);
    rig.gunPos.x += carry.x + pose.gx;
    rig.gunPos.y += carry.y + pose.gy;
    rig.gunPos.z += carry.z + pose.gz;

    rig.slide = locked && clip !== 'reload_empty' ? SLIDE_TRAVEL : pose.slide;
    rig.trigger = pose.trigger;
    rig.magPos.copy(MAG_AXIS).multiplyScalar(pose.mag);
    rig.magPos.x += pose.magx;
    rig.magQuat.identity();
    rig.magShow = pose.mag < 25;
    rig.magScale = 1;
    if (clip === 'reload_tac' || clip === 'reload_empty') reloadMag(time);

    // Right hand: rigid on the grip.
    rig.rightPos.copy(arms.right.idle.pos).applyQuaternion(rig.gunQuat).add(rig.gunPos);
    rig.rightQuat.copy(rig.gunQuat).multiply(arms.right.idle.quat);
    supportGrip(pose.lx, pose.ly, pose.lz, pose.lroll);
    rig.rightPos.y -= ADS_HAND_DROP * ads;
    rig.leftPos.y -= ADS_HAND_DROP * ads;

    rig.rightOpen.fill(0);
    rig.leftOpen = clamp(WRAP_SPREAD + pose.open, 0, 1);
  }

  // Old magazine: free fall out of the grip with a slight tumble, gone once out of view.
  // New magazine: rides in the off hand (hand offset fixed to the seat pose) until it seats at 0.98 s.
  const MAG_DROP_AT = 0.18;
  const MAG_GRAB_AT = 0.56;
  const MAG_SEAT_AT = 0.98;
  const MAG_GRAVITY = 980; // cm/s^2, gun space
  const SEAT_HAND = (() => {
    const out = {};
    sampleTrack(TRACKS.reload_tac, MAG_SEAT_AT, out);
    return { x: out.lx, y: out.ly, z: out.lz };
  })();
  function reloadMag(time) {
    if (time >= MAG_DROP_AT && time < MAG_GRAB_AT) {
      const t = time - MAG_DROP_AT;
      const fall = 8 * t + 0.5 * MAG_GRAVITY * t * t;
      rig.magPos.copy(MAG_AXIS).multiplyScalar(Math.min(fall, 60));
      rig.magPos.x += 9 * t;
      _euler.set(2.2 * t, 0, -3.5 * t, 'XYZ');
      rig.magQuat.setFromEuler(_euler);
      rig.magShow = fall < 45;
    } else if (time >= MAG_GRAB_AT && time < MAG_SEAT_AT) {
      rig.magPos.set(pose.lx - SEAT_HAND.x, pose.ly - SEAT_HAND.y, pose.lz - SEAT_HAND.z);
      rig.magShow = true;
    }
  }

  /** Trick inspect (pistolInspect.js): gun, hands and magazine each move on their own. */
  function poseInspect(time, locked) {
    samplePistolInspect(time, inspect);
    const p = inspect;
    for (const c of CHANNELS) pose[c] = 0;
    const hip = CARRY.hip;
    _euler.set(-hip.pitch, hip.yaw, hip.roll, 'YXZ');
    _restQuat.setFromEuler(_euler);
    _euler.set(-(hip.pitch + p.pitch), hip.yaw + p.yaw, hip.roll + p.roll, 'YXZ');
    rig.gunQuat.setFromEuler(_euler);
    // The offset places the centre of mass, so the flip turns about it.
    rig.gunPos.copy(PIVOT).applyQuaternion(_restQuat).multiplyScalar(-1).add(PIVOT);
    rig.gunPos.add(_v.copy(COM).applyQuaternion(_restQuat));
    rig.gunPos.x += hip.x + p.cx;
    rig.gunPos.y += hip.y + p.cy;
    rig.gunPos.z += hip.z + p.cz;
    rig.gunPos.sub(_v.copy(COM).applyQuaternion(rig.gunQuat));

    // An empty gun ends with its slide held back again.
    const relock = locked ? SLIDE_TRAVEL * (time < 1.2 ? 1 : clamp((time - 7.3) / 0.3, 0, 1)) : 0;
    rig.slide = Math.max(p.slide, relock);
    rig.trigger = 0;

    // Right hand: on the grip, or free beneath the spinning gun.
    _freePos.copy(arms.right.idle.pos).applyQuaternion(_restQuat);
    _freePos.x += hip.x + PIVOT.x;
    _freePos.y += hip.y + PIVOT.y + p.ry;
    _freePos.z += hip.z + PIVOT.z + p.rz;
    _freePos.sub(_v.copy(PIVOT).applyQuaternion(_restQuat));
    _euler.set(-p.rpitch, 0, 0, 'YXZ');
    _freeQuat.setFromEuler(_euler).multiply(_restQuat).multiply(arms.right.idle.quat);
    rig.rightPos.copy(arms.right.idle.pos).applyQuaternion(rig.gunQuat).add(rig.gunPos);
    rig.rightPos.lerp(_freePos, 1 - p.held);
    rig.rightQuat.copy(rig.gunQuat).multiply(arms.right.idle.quat).slerp(_freeQuat, 1 - p.held);

    // Left hand: on the gun, or out on its own with the magazine.
    _freePos.copy(supportPos).applyQuaternion(_restQuat).add(_v.set(hip.x, hip.y, hip.z));
    _freePos.add(_v.copy(PIVOT).applyQuaternion(_restQuat).multiplyScalar(-1).add(PIVOT));
    _freePos.x += p.lx;
    _freePos.y += p.ly;
    _freePos.z += p.lz;
    _euler.set(-p.lpitch, 0, p.lroll, 'YXZ');
    _freeQuat.setFromEuler(_euler).multiply(_restQuat).multiply(supportQuat).slerp(cupQuat, p.cup);
    supportGrip(p.gx, p.gy, p.gz, 0);
    rig.leftPos.lerp(_freePos, 1 - p.lheld);
    rig.leftQuat.slerp(_freeQuat, 1 - p.lheld);

    // Magazine: in (or falling from) the gun, or floating over the left hand. Blend its centre.
    _centre.copy(MAG_AXIS).multiplyScalar(p.mag).add(MAG_CENTRE).applyQuaternion(rig.gunQuat).add(rig.gunPos);
    _centre.y -= p.drop;
    _v.set(rig.leftPos.x + p.fx, rig.leftPos.y + p.fy, rig.leftPos.z + p.fz);
    _centre.lerp(_v, p.float);
    _euler.set(-p.mpitch, p.myaw, p.mroll, 'YXZ');
    _magQuat.copy(rig.gunQuat).slerp(_q.setFromEuler(_euler), p.float);
    _inverse.copy(rig.gunQuat).invert();
    rig.magQuat.copy(_inverse).multiply(_magQuat);
    rig.magScale = 1 + FLOAT_MAG_GROW * p.float;
    rig.magPos.copy(_centre).sub(_v.copy(MAG_CENTRE).multiplyScalar(rig.magScale).applyQuaternion(_magQuat)).sub(rig.gunPos);
    rig.magPos.applyQuaternion(_inverse);
    rig.magShow = p.magShow > 0.5;

    for (let i = 0; i < FINGERS.length; i++) {
      // The thumb closes last, over the other four.
      const order = i === 0 ? FINGERS.length : i;
      rig.rightOpen[i] = samplePistolInspect(time - order * FINGER_LAG, curl).ropen;
    }
    rig.leftOpen = clamp(WRAP_SPREAD + p.lopen, 0, 1);
  }

  /**
   * Poses the gun and both arms.
   * @param clip       name of a PISTOL_CLIPS entry
   * @param time       seconds into the clip
   * @param ads        hip -> ADS blend
   * @param locked     slide held back on an empty magazine
   * @param inspecting seconds into the trick inspect, or null
   */
  function apply({ clip = 'idle', time = 0, ads = 0, locked = false, inspecting = null }) {
    if (inspecting === null) poseClip(clip, time, ads, locked);
    else poseInspect(inspecting, locked);
    if (release > 0) blendRigPose(rig, held, release * release * (3 - 2 * release));

    group.position.copy(rig.gunPos);
    group.quaternion.copy(rig.gunQuat);
    slide.position.z = -rig.slide;
    trigger.position.z = -rig.trigger;
    mag.position.copy(rig.magPos);
    mag.quaternion.copy(rig.magQuat);
    mag.visible = rig.magShow;
    mag.scale.setScalar(rig.magScale);
    // Slide stop rides up while the slide is held back; the mag release dips in as the magazine drops.
    if (slideStop) {
      slideStop.rotation.x = slideStopRest - 0.3 * clamp((rig.slide - SLIDE_TRAVEL * 0.6) / (SLIDE_TRAVEL * 0.4), 0, 1);
    }
    if (magRelease) {
      const reloading = inspecting === null && (clip === 'reload_tac' || clip === 'reload_empty');
      const press = reloading ? clamp(1 - Math.abs(time - 0.2) / 0.14, 0, 1) : 0;
      magRelease.position.x = magReleaseRest - 0.22 * press;
    }

    arms.right.solve(rig.rightPos, rig.rightQuat, ADS_ARMS.right, ads);
    arms.left.solve(rig.leftPos, rig.leftQuat, ADS_ARMS.left, ads);

    for (const f of rightFingers) f.bone.quaternion.copy(f.grip).slerp(f.open, rig.rightOpen[f.digit]);
    for (const f of leftFingers) f.bone.quaternion.copy(f.grip).slerp(f.open, rig.leftOpen);
  }

  /** Call when a reload or melee is cut short: the next 0.12 s ease out of the current pose. */
  function beginBlend() {
    Object.assign(from, pose);
    blend = 1;
  }

  /** Call when the inspect is cut short: gun, hands, magazine and slide ease home from where they are. */
  function endInspect() {
    copyRigPose(held, rig);
    release = 1;
    blend = 0;
  }

  function advance(dt) {
    blend = Math.max(0, blend - dt / 0.12);
    release = Math.max(0, release - dt / CANCEL_SECONDS);
  }

  /** Call when the pistol is put away. */
  function restoreArms() {
    arms.right.reset();
    arms.left.reset();
  }

  function clearBlend() {
    blend = 0;
    release = 0;
  }

  const round = (v) => Number(v.toFixed(3));
  const getState = () => ({
    gun: rig.gunPos.toArray().map(round),
    rightHand: rig.rightPos.toArray().map(round),
    leftHand: rig.leftPos.toArray().map(round),
    mag: rig.magPos.toArray().map(round),
    magShow: rig.magShow,
    slide: round(rig.slide),
  });

  return { getState, group, muzzleAnchor, ejectAnchor, captureIdle, apply, beginBlend, endInspect, advance, clearBlend, restoreArms };
}
