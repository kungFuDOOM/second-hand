import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WALK_CLIP_SPEED, RUN_CLIP_SPEED } from './soldierLocomotion.js';

// Plays the authored locomotion clips on the real soldier rig while moving the model at ground
// speed, and checks the boots stay on the ankles and the stance boot does not skate.
async function loadSoldier() {
  const buf = fs.readFileSync(new URL('../../public/assets/models/enemy_soldier.glb', import.meta.url));
  return new Promise((res, rej) =>
    new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej)
  );
}

const findClip = (gltf, name) => gltf.animations.find((c) => c.name === name || c.name.endsWith(`|${name}`));

function measure(gltf, clipName, clipSpeed, speed) {
  const root = gltf.scene;
  // Same height fit as soldierModel.js: 1.8 m tall in the gun idle.
  const idle = new THREE.AnimationMixer(root);
  idle.clipAction(findClip(gltf, 'Idle_Gun')).play();
  idle.update(0);
  root.scale.setScalar(1);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true);
  idle.stopAllAction();
  root.scale.setScalar(1.8 / (box.max.y - box.min.y));
  const scene = new THREE.Group();
  scene.add(root);
  const clip = findClip(gltf, clipName);
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.play();
  action.setEffectiveTimeScale(speed / clipSpeed);
  const feet = ['L', 'R'].map((s) => ({ foot: scene.getObjectByName(`Foot${s}`), ankle: scene.getObjectByName(`LowerLeg${s}_end`) }));
  const dt = 1 / 120;
  const p = new THREE.Vector3();
  const a = new THREE.Vector3();
  let gapMax = 0;
  const samples = feet.map(() => []);
  for (let i = 0; i < 480; i++) {
    mixer.update(dt);
    scene.position.z = speed * dt * i; // the rig walks toward its facing (+Z)
    scene.updateMatrixWorld(true);
    feet.forEach((f, k) => {
      f.foot.getWorldPosition(p);
      f.ankle.getWorldPosition(a);
      gapMax = Math.max(gapMax, p.distanceTo(a));
      samples[k].push(p.clone());
    });
  }
  // Stance: the boot is within 1.5 cm of its lowest height. Median ground speed over those frames.
  const speeds = [];
  for (const list of samples) {
    const minY = Math.min(...list.map((v) => v.y));
    for (let i = 61; i < list.length; i++) {
      if (list[i].y - minY < 0.015 && list[i - 1].y - minY < 0.015) {
        speeds.push(Math.hypot(list[i].x - list[i - 1].x, list[i].z - list[i - 1].z) / dt);
      }
    }
  }
  speeds.sort((x, y) => x - y);
  const slip = speeds[Math.floor(speeds.length / 2)];
  return { gapMax, slip };
}

test('authored walk and run clips keep boots on the ankles and the stance boot planted', async () => {
  const gltf = await loadSoldier();
  for (const [clip, clipSpeed, speed] of [['Walk', WALK_CLIP_SPEED, 1.75], ['Run', RUN_CLIP_SPEED, 3.85]]) {
    const { gapMax, slip } = measure(gltf, clip, clipSpeed, speed);
    console.log(`${clip} @ ${speed} m/s: boot-ankle gap max ${(gapMax * 100).toFixed(1)} cm, stance slip ${slip.toFixed(2)} m/s`);
    assert.ok(gapMax < 0.2, `${clip} boot detached from the ankle by ${gapMax}`);
    assert.ok(slip < speed * 0.3, `${clip} stance boot skates at ${slip} m/s`);
  }
});
