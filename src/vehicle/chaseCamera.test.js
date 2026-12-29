import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../combat/testHarness.js';
import { BLOCKS, EAST, NOW, ORIGIN_X } from '../world/transit/layout.js';
const { createChaseCamera, speedFov, CHASE_TUNING } = await import('./chaseCamera.js');
const { horizontalToVerticalFov } = await import('../player/camera.js');

const DT = 1 / 60;
const car = (x = 200, speed = 27) => ({ pos: { x: ORIGIN_X + x, y: 0, z: 0 }, vel: { x: speed, y: 0, z: 0 }, yaw: EAST, speed, roll: 0, dip: 0, boosting: false, braking: false });
/** The camera as the first person rig leaves it. */
function rig(c, kick = 0) {
  const camera = new THREE.PerspectiveCamera(horizontalToVerticalFov(80), 16 / 9);
  camera.position.set(c.pos.x, 1.6, c.pos.z);
  camera.quaternion.setFromEuler(new THREE.Euler(kick, EAST, 0, 'YXZ'));
  return camera;
}
const see = { riderYaw: EAST, riderPitch: 0, timeline: NOW };
const forward = (camera) => new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);

test('rides behind and above, looking down the road', () => {
  const c = car();
  const chase = createChaseCamera();
  chase.snap(c);
  chase.setActive(true, { cut: true });
  const camera = rig(c);
  assert.ok(chase.apply(DT, camera, c, see));
  assert.ok(Math.abs(c.pos.x - camera.position.x - CHASE_TUNING.distance) < 0.01);
  assert.ok(camera.position.y > 3);
  assert.ok(forward(camera).x > 0.98);
});

test('speed opens the view by 5 to 9 degrees, standing still by none', () => {
  assert.equal(speedFov(0, false), 0);
  assert.ok(speedFov(22, false) >= 5 && speedFov(27, false) <= 7);
  assert.equal(speedFov(32, true), 9);
});

test('boarding blends in over 0.8 s and getting out leaves the first person camera alone', () => {
  const c = car(200, 0);
  const chase = createChaseCamera();
  chase.snap(c);
  chase.setActive(true);
  let last = 0;
  for (let t = 0; t < 0.85; t += DT) {
    const camera = rig(c);
    chase.apply(DT, camera, c, see);
    const back = c.pos.x - camera.position.x;
    assert.ok(back >= last - 1e-6 && back - last < 0.5, 'no jump');
    last = back;
  }
  assert.ok(last > CHASE_TUNING.distance - 0.01);
  chase.setActive(false);
  let camera;
  for (let t = 0; t < 0.6; t += DT) chase.apply(DT, (camera = rig(c)), c, see);
  assert.equal(camera.position.y, 1.6);
  assert.equal(chase.blend, 0);
});

test('looking round turns the view, and it comes back by itself', () => {
  const c = car();
  const chase = createChaseCamera();
  chase.snap(c);
  chase.look(1.2, 0.2, DT);
  assert.ok(Math.abs(chase.yaw - (EAST - 1.2)) < 1e-6, 'right is a smaller yaw');
  assert.ok(chase.pitch > CHASE_TUNING.pitch);
  for (let t = 0; t < 0.9; t += DT) chase.look(0, 0, DT);
  assert.ok(Math.abs(chase.yaw - (EAST - 1.2)) < 1e-6, 'holds while he aims');
  for (let t = 0; t < 3; t += DT) chase.look(0, 0, DT);
  assert.ok(Math.abs(chase.yaw - EAST) < 0.03);
});

test('never inside the gate the car has just shifted past', () => {
  const gate = BLOCKS.find((b) => b.id === 'g1');
  const chase = createChaseCamera();
  chase.setActive(true, { cut: true });
  for (let x = gate.maxX + 1.2; x < gate.maxX + 14; x += 0.4) {
    const c = car(x - ORIGIN_X);
    chase.snap(c);
    const camera = rig(c);
    chase.apply(DT, camera, c, see);
    assert.ok(camera.position.x > gate.maxX + 0.4 || camera.position.x > c.pos.x - 0.7, `inside at ${x - ORIGIN_X}`);
    assert.ok(camera.position.x < c.pos.x);
  }
});

test('the kick of the first person rig comes along', () => {
  const c = car();
  const chase = createChaseCamera();
  chase.snap(c);
  chase.setActive(true, { cut: true });
  const still = rig(c);
  const kicked = rig(c, 0.05);
  chase.apply(DT, still, c, see);
  chase.apply(DT, kicked, c, see);
  assert.ok(Math.abs(forward(kicked).angleTo(forward(still)) - 0.05) < 1e-3);
});
