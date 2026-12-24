import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildSoldierAsset } from './soldierModel.js';
import { createClipBlender, matchStride, LEFT_STANCE } from './soldierClipBlend.js';
import { createFootLock, createGait, createLegRig, stepFootLock, stepGait, WALK_CLIP_SPEED, RUN_CLIP_SPEED } from './soldierLocomotion.js';

const DT = 1 / 60;

async function createRig() {
  const buf = fs.readFileSync(new URL('../../public/assets/models/enemy_soldier.glb', import.meta.url));
  const gltf = await new Promise((res, rej) =>
    new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej)
  );
  const asset = buildSoldierAsset(gltf, { height: 1.8 });
  const model = asset.template;
  const holder = new THREE.Group();
  holder.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const n of ['Idle_Gun', 'Walk', 'Run', 'Run_Left', 'Run_Right', 'Run_Back']) actions[n] = mixer.clipAction(asset.clips.get(n));
  const legs = createLegRig(model, (record) => {
    actions.Idle_Gun.play();
    mixer.update(0);
    record();
    mixer.stopAllAction();
  });
  const clips = createClipBlender(actions);
  return { holder, model, mixer, clips, legs, gait: createGait(), feet: ['L', 'R'].map((s) => model.getObjectByName(`Foot${s}`)) };
}

/** Moves the soldier for `seconds`; plan(t) gives { clip, vx, vz, yaw }. Returns the worst boot slip in m/s. */
function walk(rig, seconds, plan, { groundAt = null, locked = true } = {}) {
  const pos = { x: 0, z: 0 };
  let weight = 1;
  const last = [null, null];
  const slips = [];
  const jumps = [];
  const heights = [];
  const p = new THREE.Vector3();
  for (let i = 0; i < seconds / DT; i++) {
    const { clip, vx = 0, vz = 0, yaw = 0 } = plan(i * DT);
    pos.x += vx * DT;
    pos.z += vz * DT;
    const speed = Math.hypot(vx, vz);
    const y = groundAt ? groundAt(pos.x, pos.z) : 0;
    rig.legs.undo();
    const rate = clip === 'Idle_Gun' ? 1 : speed / (clip === 'Walk' ? WALK_CLIP_SPEED : RUN_CLIP_SPEED);
    rig.clips.play(clip, 0.2, { timeScale: rate });
    rig.clips.update(DT);
    rig.mixer.update(DT);
    rig.holder.position.set(pos.x, y, pos.z);
    rig.holder.rotation.y = yaw;
    if (locked) {
      const target = speed > 0.3 ? 0 : 1;
      weight += (target - weight) * (1 - Math.exp(-DT / 0.09));
      if (weight < 0.02) weight = 0;
      if (weight > 0.995) weight = 1;
      if (weight > 0) {
        if (!rig.gait.ready) rig.legs.seed(rig.gait);
        stepGait(rig.gait, DT, { x: pos.x, y, z: pos.z, yaw, vx, vz, groundAt });
      } else rig.gait.ready = false;
      rig.legs.apply(rig.gait, 0.02, 0, 0, weight, DT, y, groundAt);
    }
    rig.holder.updateMatrixWorld(true);
    rig.feet.forEach((f, k) => {
      f.getWorldPosition(p);
      const h = p.y - (groundAt ? groundAt(p.x, p.z) : 0);
      const down = h < 0.045;
      if (last[k]) {
        const d = Math.hypot(p.x - last[k].x, p.z - last[k].z);
        if (i > 20) jumps.push(p.distanceTo(last[k].p));
        if (i > 20 && down && last[k].down) slips.push(d / DT);
      }
      if (down) heights.push(h);
      last[k] = { x: p.x, z: p.z, p: p.clone(), down };
    });
  }
  slips.sort((a, b) => a - b);
  return {
    mean: slips.reduce((a, b) => a + b, 0) / slips.length,
    p90: slips[Math.floor(slips.length * 0.9)],
    jump: Math.max(...jumps),
    count: slips.length,
  };
}

const MOVES = [
  ['walk', { clip: 'Walk', vz: 1.75 }],
  ['slow walk', { clip: 'Walk', vz: 0.6 }],
  ['run', { clip: 'Run', vz: 3.85 }],
  ['sprint', { clip: 'Run', vz: 4.4 }],
  ['strafe left', { clip: 'Run_Left', vx: 2.8 }],
  ['strafe right', { clip: 'Run_Right', vx: -2.8 }],
  ['backpedal', { clip: 'Run_Back', vz: -2.8 }],
];

for (const [name, plan] of MOVES) {
  test(`standing boots do not skate on the real rig: ${name}`, async () => {
    const free = walk(await createRig(), 4, () => plan, { locked: false });
    const held = walk(await createRig(), 4, () => plan);
    console.log(`${name}: mean slip ${free.mean.toFixed(3)} -> ${held.mean.toFixed(3)} m/s, p90 ${held.p90.toFixed(3)}, ${held.count} frames`);
    assert.ok(held.count > 30, 'boots reach the ground');
    assert.ok(held.p90 < 0.12, `90th percentile slip ${held.p90}`);
    assert.ok(held.mean < Math.max(0.12, free.mean * 0.5), `mean slip ${held.mean}, was ${free.mean}`);
  });
}

test('starting, changing gait, turning and stopping neither skate nor pop', async () => {
  const plan = (t) => {
    const ramp = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
    const speed = 3.6 * ramp(0.6, 1.0) * (1 - ramp(3.4, 3.7));
    const yaw = 1.4 * ramp(1.6, 2.4) + 1.6 * ramp(4.2, 4.8);
    const clip = speed < 0.3 ? 'Idle_Gun' : speed < 2.3 ? 'Walk' : 'Run';
    return { clip, vx: speed * Math.sin(yaw), vz: speed * Math.cos(yaw), yaw };
  };
  const r = walk(await createRig(), 6, plan);
  console.log(`start/turn/stop: mean slip ${r.mean.toFixed(3)} m/s, p90 ${r.p90.toFixed(3)}, largest step ${(r.jump * 100).toFixed(1)} cm per frame`);
  assert.ok(r.p90 < 0.25, `90th percentile slip ${r.p90}`);
  assert.ok(r.jump < 0.3, `a boot jumped ${r.jump} m in one frame`);
});

test('standing boots rest on the step under each of them', async () => {
  const rig = await createRig();
  const groundAt = (x) => (x > 0 ? 0.16 : 0);
  walk(rig, 1.5, () => ({ clip: 'Idle_Gun' }), { groundAt });
  const p = new THREE.Vector3();
  const [left, right] = rig.feet.map((f) => f.getWorldPosition(p).y);
  assert.ok(Math.abs(left - 0.184) < 0.03, `left boot at ${left}`);
  assert.ok(Math.abs(right - 0.024) < 0.03, `right boot at ${right}`);
});

test('a foot lock holds while down, lets go when it lifts and gives up on a runaway clip', () => {
  const f = createFootLock().feet[0];
  stepFootLock(f, DT, { x: 0, z: 0, yaw: 0, height: 0 });
  assert.equal(f.on, true);
  stepFootLock(f, DT, { x: 0.1, z: 0, yaw: 0.2, height: 0.01 });
  assert.ok(Math.abs(f.x) < 1e-9 && Math.abs(f.yaw) < 1e-9);
  stepFootLock(f, DT, { x: 0.1, z: 0, yaw: 0.2, height: 0.2 });
  assert.equal(f.on, false);
  assert.ok(f.x > 0 && f.x < 0.1, 'the correction fades instead of snapping');
  const g = createFootLock().feet[0];
  stepFootLock(g, DT, { x: 0, z: 0, yaw: 0, height: 0 });
  stepFootLock(g, DT, { x: 0.5, z: 0, yaw: 0, height: 0 });
  assert.equal(g.on, false);
});

test('interrupted crossfades keep a full, continuous blend', async () => {
  const { clips, mixer } = await createRig();
  clips.play('Idle_Gun', 0);
  let last = { ...clips.weights };
  const order = ['Walk', 'Run', 'Idle_Gun', 'Walk', 'Run_Left'];
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) clips.play(order[(i / 5) % order.length], 0.2);
    clips.update(DT);
    mixer.update(DT);
    const total = Object.values(clips.weights).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 1) < 1e-6, `weights add up to ${total}`);
    for (const n in last) assert.ok(Math.abs(clips.weights[n] - last[n]) < 0.12, `${n} jumped`);
    last = { ...clips.weights };
  }
});

test('gait changes land on the same foot', () => {
  const t = matchStride('Walk', LEFT_STANCE.Walk * 1.333, 1.333, 'Run', 0.792);
  assert.ok(Math.abs(t / 0.792 - LEFT_STANCE.Run) < 1e-6);
});
