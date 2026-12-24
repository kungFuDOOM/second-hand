import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildSoldierAsset } from './soldierModel.js';
import { FALLS, createWeaponRest, toppleModel, weaponDropWeight } from './soldierFall.js';

// Extents of the carbine around the weapon mount (tools/blender/weapons.py).
const RIFLE = new THREE.Box3(new THREE.Vector3(-0.03, -0.085, -0.19), new THREE.Vector3(0.03, 0.165, 0.43));

async function createBody(clip) {
  const buf = fs.readFileSync(new URL('../../public/assets/models/enemy_soldier.glb', import.meta.url));
  const gltf = await new Promise((res, rej) =>
    new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej)
  );
  const asset = buildSoldierAsset(gltf, { height: 1.8 });
  const model = asset.template;
  const holder = new THREE.Group();
  holder.add(model);
  const mixer = new THREE.AnimationMixer(model);
  mixer.clipAction(asset.clips.get(clip)).play();
  mixer.update(0);
  return { holder, model, rest: createWeaponRest(model), mount: model.getObjectByName('enemy-weapon-mount') };
}

function rifle(mount) {
  mount.updateWorldMatrix(true, false);
  let min = Infinity;
  let max = -Infinity;
  const p = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? RIFLE.max.x : RIFLE.min.x, i & 2 ? RIFLE.max.y : RIFLE.min.y, i & 4 ? RIFLE.max.z : RIFLE.min.z);
    p.applyMatrix4(mount.matrixWorld);
    min = Math.min(min, p.y);
    max = Math.max(max, p.y);
  }
  return { min, max, barrel: new THREE.Vector3(0, 0, 1).transformDirection(mount.matrixWorld) };
}

const REST_POS = new THREE.Vector3();
const REST_ROT = new THREE.Euler();

for (const clip of ['Idle_Gun', 'Idle_Gun_Pointing', 'Run']) {
  test(`the rifle lies flat on the floor after every fall (${clip})`, async () => {
    const { holder, model, rest, mount } = await createBody(clip);
    const floor = 1.4;
    for (const [name, fall] of Object.entries(FALLS)) {
      for (const yaw of [0, 2.1]) {
        holder.position.set(3, floor, -2);
        holder.rotation.y = yaw;
        toppleModel(model, REST_POS, REST_ROT, fall, 1);
        rest.plan(fall, floor);
        rest.apply(weaponDropWeight(1), floor);
        const r = rifle(mount);
        const label = `${name} yaw ${yaw}: ${JSON.stringify(r)}`;
        if (process.env.DEBUG) console.log(label);
        assert.ok(Math.abs(r.barrel.y) < 0.02, `barrel level, ${label}`);
        assert.ok(r.min > floor - 0.005 && r.min < floor + 0.03, `touches the floor, ${label}`);
        assert.ok(r.max < floor + 0.1, `lies on its side, ${label}`);
        rest.reset();
      }
    }
  });
}

test('the rifle comes down with the body without a jump or going through the floor', async () => {
  const { model, rest, mount } = await createBody('Idle_Gun');
  for (const [name, fall] of Object.entries(FALLS)) {
    toppleModel(model, REST_POS, REST_ROT, fall, 1);
    rest.plan(fall, 0);
    const last = new THREE.Vector3();
    const p = new THREE.Vector3();
    const steps = Math.round(fall.dur * 60);
    let worst = 0;
    let low = Infinity;
    for (let i = 0; i <= steps; i++) {
      rest.undo();
      toppleModel(model, REST_POS, REST_ROT, fall, i / steps);
      rest.apply(weaponDropWeight(i / steps), 0);
      low = Math.min(low, rifle(mount).min);
      p.set(0, 0.06, 0.43).applyMatrix4(mount.matrixWorld); // muzzle
      if (i > 0) worst = Math.max(worst, p.distanceTo(last));
      last.copy(p);
    }
    if (process.env.DEBUG) console.log(name, 'step', worst.toFixed(3), 'low', low.toFixed(3));
    assert.ok(worst < 0.2, `${name}: muzzle jumps ${worst.toFixed(3)} m in a frame`);
    assert.ok(low > -0.06, `${name}: rifle dips to ${low.toFixed(3)} m`);
    rest.reset();
  }
});

test('undo restores the arm exactly, and walls turn the rifle away', async () => {
  const { model, rest, mount } = await createBody('Idle_Gun');
  const arm = ['UpperArmR', 'LowerArmR', 'WristR'].map((n) => model.getObjectByName(n));
  toppleModel(model, REST_POS, REST_ROT, FALLS.back, 1);
  const before = arm.map((b) => b.quaternion.toArray());
  rest.plan(FALLS.back, 0);
  assert.deepEqual(arm.map((b) => b.quaternion.toArray()), before);
  rest.apply(1, 0);
  const open = rifle(mount).barrel;
  rest.undo();
  assert.deepEqual(arm.map((b) => b.quaternion.toArray()), before);
  rest.plan(FALLS.back, 0, (origin, dir, length) => (dir.dot(open) > 0.98 ? 0.3 : length));
  rest.apply(1, 0);
  assert.ok(rifle(mount).barrel.dot(open) < 0.98);
});

test('a body landing right beside a wall keeps its rifle on this side of it', async () => {
  const { model, rest, mount } = await createBody('Idle_Gun');
  const wall = -0.5; // the soldier faces +Z and falls back, so its right hand is toward -X
  toppleModel(model, REST_POS, REST_ROT, FALLS.back, 1);
  rest.plan(FALLS.back, 0, (origin, dir, length) => (dir.x < -1e-6 ? Math.min(length, (wall - origin.x) / dir.x) : length));
  rest.apply(1, 0);
  const muzzle = new THREE.Vector3(0, 0.06, 0.43).applyMatrix4(mount.matrixWorld);
  assert.ok(muzzle.x > wall, `muzzle at ${muzzle.x.toFixed(2)}`);
  assert.ok(Math.abs(rifle(mount).barrel.y) < 0.02);
});
