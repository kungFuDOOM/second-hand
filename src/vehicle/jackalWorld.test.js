import test from 'node:test';
import assert from 'node:assert/strict';
import { createJackal } from './jackal.js';
import { DRIVE_WORLD, EAST, JACKAL_SPOT, NOW, ORIGIN_X, SOLIDS, SQUARE, THEN } from '../world/bulwark/layout.js';

const drive = (car, control, seconds) => {
  for (let t = 0; t < seconds; t += 1 / 60) car.tick(1 / 60, control, null);
};

test('on the Commons the Jackal drives anywhere, turns round, and stays inside the walls', () => {
  const car = createJackal({ world: DRIVE_WORLD });
  car.reset(JACKAL_SPOT, { timeline: NOW });
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let far = 0;
  for (let i = 0; i < 80; i++) {
    drive(car, { throttle: random() < 0.8 ? 1 : -1, steer: random() * 2 - 1, boost: random() < 0.3 }, 1.2);
    const { x, y, z } = car.pos;
    far = Math.max(far, Math.hypot(x - JACKAL_SPOT.x, z - JACKAL_SPOT.z));
    assert.ok(x > SQUARE.minX + 1 && x < SQUARE.maxX - 1 && z > SQUARE.minZ + 1 && z < SQUARE.maxZ - 1 && y === 0, `out at ${x} ${z}`);
    for (const s of SOLIDS[NOW]) assert.ok(!(x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ), `inside ${s.id}`);
  }
  assert.ok(far > 25);
});

test('open ground does not steer: hands off the wheel it keeps its heading', () => {
  const car = createJackal({ world: DRIVE_WORLD });
  car.reset({ x: ORIGIN_X + 80, z: 14, yaw: EAST + 0.5, speed: 12 }, { timeline: NOW });
  drive(car, { throttle: 0.4 }, 1);
  assert.ok(Math.abs(car.yaw - EAST - 0.5) < 0.02);
});

test('it can shift on the open street, and is refused inside a house', () => {
  const car = createJackal({ world: DRIVE_WORLD });
  car.reset({ x: ORIGIN_X + 82, z: 0, yaw: EAST }, { timeline: NOW });
  assert.equal(car.tryShift(THEN).ok, true);
  car.reset({ x: ORIGIN_X + 100, z: -28, yaw: EAST }, { timeline: NOW });
  const no = car.tryShift(THEN);
  assert.equal(no.ok, false);
  assert.equal(no.blockingBox.id, 'north');
});
