// SECOND HAND mocap pipeline, stage 4: bake the extracted walk cycle onto the soldier skeleton.
//
// Reads walk_cycle.json (sagittal angles captured from the reference video with MediaPipe) and
// enemy_soldier.glb (the CC0 rig that drives every enemy). Starts from the authored Walk clip,
// which already has correct foot plants, knee lift and the gun-carry upper body, and replaces the
// sagittal swing of the thighs with the timing and shape captured from the video, adding part of
// the captured shin swing on top of the authored knee bend. Writes keyframe data
// (walk_mocap_clip.json) that the runtime turns into a THREE.AnimationClip named "Mocap_Walk".
//
// Usage (from the repo root): node tools/mocap/bake_walk.mjs <walk_cycle.json> <enemy_soldier.glb> <out.json>
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import fs from 'node:fs';

const [cyclePath, glbPath, outPath] = process.argv.slice(2);
const cycle = JSON.parse(fs.readFileSync(cyclePath, 'utf8'));
const buf = fs.readFileSync(glbPath);
const gltf = await new Promise((res, rej) => {
  new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej);
});
const root = gltf.scene;
const walk = gltf.animations.find((a) => a.name.endsWith('|Walk'));
const mixer = new THREE.AnimationMixer(root);
const act = mixer.clipAction(walk);

const N = cycle.keys.length - 1; // last key repeats the first
const duration = cycle.segmentSeconds;
const bones = ['UpperLegL', 'LowerLegL', 'UpperLegR', 'LowerLegR'];
const THIGH_GAIN = 1.6; // relaxed indoor walk scaled up to a purposeful soldier stride
const SHIN_GAIN = 0.5;  // keep most of the authored knee bend so feet still clear the ground

const pos = (n) => root.getObjectByName(n).getWorldPosition(new THREE.Vector3());
const sag = (a, b) => { const v = b.clone().sub(a); return Math.atan2(v.z, -v.y); };

function sampleWalk(phase) {
  mixer.stopAllAction();
  act.reset(); act.play();
  mixer.setTime(walk.duration * phase);
  root.updateMatrixWorld(true);
}

function rotateBoneWorldX(name, delta) {
  const bone = root.getObjectByName(name);
  const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  const worldQ = bone.getWorldQuaternion(new THREE.Quaternion());
  const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -delta);
  bone.quaternion.copy(parentQ.invert().multiply(rot.multiply(worldQ)));
  bone.updateMatrixWorld(true);
}

// pass 1: mean authored thigh angle per side, so the captured swing is centred the same way
const means = { L: 0, R: 0 };
for (let i = 0; i < N; i++) {
  sampleWalk(i / N);
  for (const s of ['L', 'R']) means[s] += sag(pos('UpperLeg' + s), pos('LowerLeg' + s)) / N;
}

// pass 2: apply the captured swing
const tracks = Object.fromEntries(bones.map((b) => [b, { times: [], values: [] }]));
const report = [];
for (let i = 0; i <= N; i++) {
  const phase = i / N;
  const k = cycle.keys[i];
  sampleWalk(phase % 1);
  for (const s of ['L', 'R']) {
    const thigh = 'UpperLeg' + s, shin = 'LowerLeg' + s, foot = 'Foot' + s;
    const baseThigh = sag(pos(thigh), pos(shin));
    const baseShin = sag(pos(shin), pos(foot));
    const kneeBend = baseShin - baseThigh;
    const targetThigh = means[s] + THREE.MathUtils.degToRad(k['thigh' + s] * THIGH_GAIN);
    rotateBoneWorldX(thigh, targetThigh - baseThigh);
    const shinNow = sag(pos(shin), pos(foot));
    const targetShin = targetThigh + kneeBend + THREE.MathUtils.degToRad(k['shin' + s] * SHIN_GAIN);
    rotateBoneWorldX(shin, targetShin - shinNow);
  }
  for (const b of bones) {
    tracks[b].times.push(+(duration * phase).toFixed(5));
    tracks[b].values.push(...root.getObjectByName(b).quaternion.toArray().map((v) => +v.toFixed(5)));
  }
  const fl = pos('FootL'), fr = pos('FootR');
  report.push([phase.toFixed(2), 'footL y', fl.y.toFixed(2), 'z', fl.z.toFixed(2), 'footR y', fr.y.toFixed(2), 'z', fr.z.toFixed(2)].join(' '));
}

// keep every other track of the authored Walk (hips bob, spine, arms, feet) retimed to the new duration
const scale = duration / walk.duration;
const extra = walk.tracks
  .filter((t) => !bones.some((b) => t.name === b + '.quaternion'))
  .map((t) => ({
    name: t.name,
    type: t.ValueTypeName,
    times: Array.from(t.times, (v) => +(v * scale).toFixed(5)),
    values: Array.from(t.values, (v) => +v.toFixed(5)),
  }));

const out = {
  name: 'Mocap_Walk',
  duration: +duration.toFixed(5),
  source: cycle.source,
  tracks: [
    ...bones.map((b) => ({ name: b + '.quaternion', type: 'quaternion', times: tracks[b].times, values: tracks[b].values })),
    ...extra,
  ],
};
fs.writeFileSync(outPath, JSON.stringify(out));
console.log('wrote', outPath, 'tracks', out.tracks.length, 'duration', out.duration);
console.log(report.join('\n'));
