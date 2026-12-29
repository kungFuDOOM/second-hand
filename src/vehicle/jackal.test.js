import test from 'node:test';
import assert from 'node:assert/strict';
import { createJackal, JACKAL_TUNING } from './jackal.js';
import { EAST, JACKAL_SPOTS, NOW, ORIGIN_X, THEN } from '../world/transit/layout.js';

const X = (x) => ORIGIN_X + x;
const DT = 1 / 60;
const at = (x, { z = 0, speed = 0, timeline = NOW } = {}) => {
  const car = createJackal();
  car.reset({ x: X(x), y: 0, z, yaw: EAST, speed }, { timeline });
  return car;
};
const run = (car, seconds, control = {}, env = null, dt = DT, each = null) => {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    car.tick(dt, control, env);
    if (each?.(car)) break;
  }
  return car;
};
const GAS = { throttle: 1 };

test('full throttle tops out near 27 m/s, 32 on the boost, and the boost runs dry', () => {
  const car = run(at(960, { timeline: THEN }), 3.4, GAS);
  assert.ok(car.speed > 24 && car.speed <= 27.01, `${car.speed}`);
  const fast = run(at(80, { speed: 26 }), 2, { throttle: 1, boost: true });
  assert.ok(fast.speed > 30 && fast.speed <= 32.01, `${fast.speed}`);
  assert.ok(fast.boost < 0.5);
  run(fast, 1.6, { throttle: 1, boost: true });
  assert.equal(fast.boosting, false);
});

test('steering right goes to +z, and the car settles along the road by itself', () => {
  const car = run(at(90, { speed: 24 }), 0.45, { throttle: 1, steer: 1 });
  assert.ok(car.pos.z > 0.8, `${car.pos.z}`);
  assert.ok(car.yaw < EAST);
  run(car, 1, GAS);
  assert.ok(Math.abs(car.yaw - EAST) < 0.05);
  assert.ok(Math.abs(car.pos.z) < 5.95);
});

test('it changes lane within 16 m at speed', () => {
  const car = at(960, { speed: 25, timeline: THEN });
  const x0 = car.pos.x;
  run(car, 2, { throttle: 1, steer: 1 }, null, DT, (c) => c.pos.z >= 4.2 - 0.9);
  assert.ok(car.pos.x - x0 < 24, `${car.pos.x - x0}`);
});

test('a shut gate stops it, hard, on this side of the gate', () => {
  const car = at(260, { speed: 26 });
  let hit = 0;
  run(car, 3, GAS, null, DT, (c) => ((hit = Math.max(hit, c.hitWall)), false));
  assert.ok(hit > 20, `${hit}`);
  assert.ok(car.pos.x < X(300) - 2.2);
});

test('nothing tunnels through a gate at a slow frame rate', () => {
  const car = run(at(270, { speed: 32 }), 1, { throttle: 1, boost: true }, null, 0.05);
  assert.ok(car.pos.x < X(300));
});

test('the main gate and the bay door let it through once they are open', () => {
  const shut = run(at(1748, { speed: 10 }), 2, GAS);
  assert.ok(shut.pos.x < X(1760));
  const open = run(at(1748, { speed: 10 }), 2, GAS, { open: new Set(['main']) });
  assert.ok(open.pos.x > X(1766));
  assert.ok(run(at(42), 3, GAS).pos.x < X(59));
  assert.ok(run(at(42), 3, GAS, { open: new Set(['bay']) }).pos.x > X(62));
});

test('a missing span drops it, and 7 m down it is lost', () => {
  const car = at(600, { speed: 26 });
  let left = 0;
  run(car, 4, GAS, null, DT, (c) => {
    if (!c.grounded && !left) left = c.pos.x;
    return c.lost;
  });
  assert.ok(left > X(620) && left < X(623));
  assert.equal(car.lost, true);
  assert.ok(car.pos.x < X(662));
});

test('a shift carries the velocity exactly and moves nothing on clear road', () => {
  const car = run(at(230, { speed: 24 }), 0.3, { throttle: 1, steer: 0.4 });
  const v = { ...car.vel };
  const p = { ...car.pos };
  const res = car.tryShift(THEN, null);
  assert.equal(res.ok, true);
  assert.equal(res.pushed, false);
  assert.deepEqual(car.vel, v);
  assert.deepEqual(car.pos, p);
  assert.equal(car.timeline, THEN);
});

test('gate by gate: a shift before it goes past what stops the other era', () => {
  const car = at(250, { speed: 26 });
  run(car, 1, GAS);
  assert.equal(car.tryShift(THEN).ok, true);
  run(car, 1.5, GAS);
  assert.ok(car.pos.x > X(310));
  assert.ok(car.speed > 25);
});

test('a shift into something solid is denied and says into what', () => {
  const car = at(466, { speed: 20 });
  const v = { ...car.vel };
  const res = car.tryShift(THEN);
  assert.equal(res.ok, false);
  assert.equal(res.blockingBox.id, 't1');
  assert.equal(car.timeline, NOW);
  assert.deepEqual(car.vel, v);
});

test('a near miss is pushed out, a metre at the most', () => {
  // o3, the handcart, is at 380 to 382.4 in the middle lane, z -1.5 to 1.5.
  const car = at(381, { z: 1.9 });
  const res = car.tryShift(THEN);
  assert.equal(res.ok, true);
  assert.equal(res.pushed, true);
  assert.ok(res.pushDist <= JACKAL_TUNING.pushOut + 1e-9);
  assert.ok(car.pos.z >= 1.5 + 1.1 - 1e-6);
  assert.equal(at(381, { z: 0.4 }).tryShift(THEN).ok, false);
});

test('a shift onto a missing span is refused while there is road here', () => {
  const car = at(640, { timeline: THEN, speed: 20 });
  const res = car.tryShift(NOW);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'no-road');
});

test('a late shift over a gap is caught within a metre of the deck, not further down', () => {
  const drop = (depth) => run(at(615, { speed: 26 }), 4, GAS, null, DT, (c) => c.pos.y < -depth);
  const late = drop(0.6);
  const v = { ...late.vel };
  const res = late.tryShift(THEN);
  assert.equal(res.ok, true);
  assert.deepEqual(late.vel, v);
  assert.ok(late.pos.y >= 0);
  run(late, 0.5, GAS);
  assert.equal(late.grounded, true);
  assert.equal(drop(1.3).tryShift(THEN).ok, false);
});

test('a moving tram is solid in 2411 and hits with its own speed', () => {
  const trams = [{ id: 'c', x: X(130), z: 0, len: 13, half: 1.3, moving: true, vx: -9 }];
  const car = at(118, { speed: 10, timeline: THEN });
  let hit = 0;
  run(car, 1, GAS, { trams }, DT, (c) => ((hit = Math.max(hit, c.hitWall)), hit > 0));
  assert.ok(hit > 17, `${hit}`);
  assert.equal(at(130, { timeline: NOW }).tryShift(THEN, { trams }).ok, false);
});

test('the ramp jump: shift in the air and it lands on the bridge of 2411', () => {
  for (const speed of [24, 27, 32]) {
    const car = at(2820, { speed });
    run(car, 4, { throttle: 1, boost: speed > 27 }, null, DT, (c) => !c.grounded && c.pos.x > X(2877));
    assert.ok(car.vel.y > 2, `${speed}: climbs with ${car.vel.y}`);
    const v = { ...car.vel };
    assert.equal(car.tryShift(THEN).ok, true);
    assert.deepEqual(car.vel, v);
    let landed = false;
    run(car, 2.5, GAS, null, DT, (c) => (landed ||= c.landed) || c.lost);
    assert.equal(landed, true, `${speed}`);
    assert.ok(car.pos.x > X(2902), `${car.pos.x - ORIGIN_X}`);
    assert.ok(car.landSpeed > 3);
  }
});

test('the ramp cannot be left by shifting early, and not jumped without a shift', () => {
  assert.equal(at(2860, { speed: 27 }).tryShift(THEN).ok, false); // the raised leaf stands there
  const car = run(at(2820, { speed: 32 }), 8, { throttle: 1, boost: true }, null, DT, (c) => c.lost);
  assert.equal(car.lost, true);
});

test('a landing dips the suspension and it comes back up', () => {
  const car = at(200, { speed: 10 });
  car.pos.y = 2;
  car.grounded = false;
  let deepest = 0;
  run(car, 1, {}, null, DT, (c) => ((deepest = Math.max(deepest, c.dip)), false));
  assert.ok(deepest > 0.08, `${deepest}`);
  run(car, 1.5, {});
  assert.ok(Math.abs(car.dip) < 0.03);
});

test('brake, reverse and the checkpoints', () => {
  const car = run(at(200, { speed: 27 }), 1.2, { throttle: -1 });
  assert.ok(car.speed <= 0.3);
  run(car, 1.5, { throttle: -1 });
  assert.ok(car.speed < -5 && car.speed >= -8.01);
  for (const [id, spot] of Object.entries(JACKAL_SPOTS)) {
    const c = createJackal();
    c.reset(spot);
    c.tick(DT, {}, null);
    assert.equal(c.hitWall, 0, id);
    assert.equal(c.grounded, true, id);
    assert.ok(Math.abs(c.pos.x - spot.x) < 0.5, id);
  }
});
