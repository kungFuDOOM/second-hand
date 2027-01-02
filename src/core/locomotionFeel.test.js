import test from 'node:test';
import assert from 'node:assert/strict';
import { steerAir, stepGroundVelocity, strideLength, touchLookAccel } from './feelMath.js';
import { PLAYER_TUNING, createPlayer } from '../player/player.js';
import { CollisionWorld } from '../world/collision.js';

const T = PLAYER_TUNING.ground;
const run = (hz, seconds, from, wish) => {
  const vel = { x: 0, z: from };
  for (let i = 0; i < Math.round(seconds * hz); i++) stepGroundVelocity(vel, 0, wish, 1 / hz, T);
  return vel.z;
};

test('starting, stopping and turning back are quick, finish cleanly and do not depend on the frame rate', () => {
  for (const [seconds, from, wish] of [[0.1, 0, 5.4], [0.1, 5.4, 0], [0.1, 5.4, -5.4]]) {
    const at = [30, 60, 120].map((hz) => run(hz, seconds, from, wish));
    assert.ok(Math.max(...at) - Math.min(...at) < 0.25, `${at}`);
  }
  assert.ok(run(60, 0.05, 0, 5.4) < 4.5, 'not a velocity snap');
  assert.equal(run(60, 0.3, 0, 5.4), 5.4);
  assert.equal(run(60, 0.3, 5.4, 0), 0, 'a stop is a stop');
  assert.ok(run(60, 0.25, 0, 8.8) < 8.6 && run(60, 0.6, 0, 8.8) > 8.7, 'a sprint is run up to');
});

test('a jump can be bent, braked and nudged off a standstill, and never made faster', () => {
  const air = (vel, x, z, seconds) => {
    for (let i = 0; i < seconds * 120; i++) steerAir(vel, x, z, 1, 1 / 120, PLAYER_TUNING.airControl);
    return vel;
  };
  const bent = air({ x: 0, z: -8.8 }, 1, 0, 0.3);
  assert.ok(bent.x > 2 && Math.hypot(bent.x, bent.z) <= 8.8 + 1e-9);
  assert.ok(Math.abs(air({ x: 0, z: -8.8 }, 0, 1, 0.3).z) < 5.5);
  assert.ok(Math.abs(air({ x: 0, z: 0 }, 0, -1, 0.3).z) > 3);
  assert.equal(air({ x: 0, z: -8.8 }, 0, -1, 0.3).z, -8.8);
});

test('steps fall by distance: a longer stride and a quicker cadence at speed', () => {
  const steps = (cmd) => {
    const world = new CollisionWorld('flat');
    world.addBox(-90, -1, -90, 90, 0, 90);
    const heard = [];
    const player = createPlayer({ events: { emit: (name, ev) => name === 'footstep' && heard.push({ ...ev }) }, spawn: { x: 0, y: 0, z: 80 } });
    for (let i = 0; i < 180; i++) player.tick(1 / 60, cmd, world);
    return heard.filter((e) => e.kind === 'step').length / 3;
  };
  const [crouch, walk, sprint] = [{ moveZ: 1, crouch: true }, { moveZ: 1 }, { moveZ: 1, sprint: true }].map(steps);
  assert.ok(crouch > 1.2 && crouch < walk && walk > 2.2 && walk < sprint && sprint < 3.8, `${crouch} ${walk} ${sprint}`);
  assert.ok(strideLength(8.8) > strideLength(5.4));
  assert.equal(steps({}), 0);
});

test('a slow thumb aims finer than 1:1, a flick turns further, with no jump between', () => {
  assert.ok(touchLookAccel(0) < 0.8 && touchLookAccel(2200) === 1.6);
  for (let v = 0; v < 2500; v += 10) assert.ok(touchLookAccel(v + 10) >= touchLookAccel(v) && touchLookAccel(v + 10) - touchLookAccel(v) < 0.02);
});

test('touch look slows over an enemy, mouse look does not', () => {
  const turn = (touchLook) => {
    const p = createPlayer({});
    p.tick(1 / 60, { lookX: 0.1, touchLook }, null, { getAimFriction: () => 0.6 });
    return Math.abs(p.yaw);
  };
  assert.ok(Math.abs(turn(true) - 0.06) < 1e-6 && Math.abs(turn(false) - 0.1) < 1e-6);
});
