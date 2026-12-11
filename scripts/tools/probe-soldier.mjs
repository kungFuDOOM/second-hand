// Dev probe: builds the enemy soldier asset in node with the same code the game uses
// (buildSoldierAsset + createSoldierCrouch) and prints measurements used to fit hit volumes,
// the weapon mount and the cover crouch. Exits non-zero when a sanity check fails.
// Usage: node scripts/tools/probe-soldier.mjs [public/assets/models/enemy_soldier.glb]
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { buildSoldierAsset, createSoldierCrouch, findSoldierMesh } from '../../src/combat/soldierModel.js';

const file = process.argv[2] || 'public/assets/models/enemy_soldier.glb';
const buf = fs.readFileSync(file);
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(ab, '', resolve, reject));
const asset = buildSoldierAsset(gltf, { height: 1.8 });

const model = cloneSkinned(asset.template);
const mesh = findSoldierMesh(model);
const mixer = new THREE.AnimationMixer(model);
const crouch = createSoldierCrouch(model, asset.rig);
const failures = [];
const check = (ok, label) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) failures.push(label);
};
const v = (n) => model.getObjectByName(n).getWorldPosition(new THREE.Vector3());
const fmt = (p) => p.toArray().map((c) => c.toFixed(3)).join(',');

function pose(clipName, t) {
  mixer.stopAllAction();
  crouch.undo();
  mixer.clipAction(asset.clips.get(clipName)).reset().play();
  mixer.setTime(t);
  model.updateMatrixWorld(true);
}

console.log('merged mesh groups', mesh.geometry.groups.length, 'bones', mesh.skeleton.bones.length, 'scale', asset.scale.toFixed(3));
pose('Idle_Gun', 0);
const box = new THREE.Box3().setFromObject(model, true);
console.log('Idle_Gun box', fmt(box.min), '..', fmt(box.max));
check(Math.abs(box.max.y - box.min.y - 1.8) < 0.01 && Math.abs(box.min.y) < 0.01, 'idle pose is 1.8 m tall with feet at y = 0');

pose('Idle_Gun_Pointing', 0);
const mount = model.getObjectByName('enemy-weapon-mount');
const mountPos = mount.getWorldPosition(new THREE.Vector3());
const mountFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(mount.getWorldQuaternion(new THREE.Quaternion()));
console.log('pointing mount', fmt(mountPos), 'forward', fmt(mountFwd));
check(mountFwd.z > 0.99 && mountPos.y > 1.2 && mountPos.z > 0.4 && mountPos.x < 0, 'weapon mount points forward from the right hand while aiming');

const headIdle = v('Head');
const ankleL = v('LowerLegL_end');
const ankleR = v('LowerLegR_end');
crouch.apply(0.34);
model.updateMatrixWorld(true);
const headC = v('Head');
const ankleLC = v('LowerLegL_end');
const ankleRC = v('LowerLegR_end');
const kneeC = v('LowerLegL');
console.log('crouch head', fmt(headIdle), '->', fmt(headC));
console.log('crouch ankle L', fmt(ankleL), '->', fmt(ankleLC), 'R', fmt(ankleR), '->', fmt(ankleRC), 'knee L', fmt(kneeC));
check(Math.abs(headIdle.y - headC.y - 0.34) < 0.03, 'crouch lowers the head by ~0.34 m (matches the cover hit volume drop)');
check(ankleL.distanceTo(ankleLC) < 0.03 && ankleR.distanceTo(ankleRC) < 0.03, 'crouch keeps both ankles planted');
check(kneeC.z > headC.z, 'knees fold forward');
crouch.undo();
model.updateMatrixWorld(true);
check(v('Head').distanceTo(headIdle) < 1e-4 && v('LowerLegL_end').distanceTo(ankleL) < 1e-4, 'crouch undo restores the pose exactly');

// Mesh part bounds per clip (for hit volume fitting).
for (const name of ['Idle_Gun', 'Run', 'Walk']) {
  pose(name, asset.clips.get(name).duration * 0.25);
  const b = new THREE.Box3().setFromObject(model, true);
  console.log(name.padEnd(10), 'bounds', fmt(b.min), '..', fmt(b.max), 'head', fmt(v('Head')));
}

if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exit(1);
}
