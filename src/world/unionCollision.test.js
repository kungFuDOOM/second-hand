import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from './collision.js';
import { UnionCollision } from './unionCollision.js';

const RADIUS = 0.38;
const HEIGHT = 1.8;
const DT = 1 / 60;

function setup() {
  const then = new CollisionWorld('then');
  const now = new CollisionWorld('now');
  then.addBox(-10, -1, -10, 0, 0, 10); // THEN has the west floor, NOW the east
  now.addBox(0, -1, -10, 10, 0, 10);
  return { then, now, union: new UnionCollision() };
}

/** Walks a body at (vx, vz) for `seconds` with gravity. */
function walk(world, pos, vx, vz, seconds) {
  const vel = { x: vx, y: 0, z: vz };
  let grounded = true;
  for (let t = 0; t < seconds; t += DT) {
    vel.x = vx;
    vel.z = vz;
    if (!grounded) vel.y -= 16 * DT;
    grounded = world.moveCapsule(pos, vel, DT, { radius: RADIUS, height: HEIGHT, wasGrounded: grounded }).grounded;
  }
  return grounded;
}

test('either floor carries', () => {
  const { then, now, union } = setup();
  const pos = { x: -5, y: 0, z: 0 };
  union.open(then, now, pos, RADIUS, HEIGHT);
  assert.ok(walk(union, pos, 5, 0, 2));
  assert.ok(pos.x > 4 && Math.abs(pos.y) < 1e-6);
  const alone = { x: -5, y: 0, z: 0 };
  walk(then, alone, 5, 0, 2);
  assert.ok(alone.y < -1, 'THEN alone lets him fall');
});

test('walls of both eras stop him', () => {
  for (const era of ['then', 'now']) {
    const { then, now, union } = setup();
    ({ then, now })[era].addBox(2, 0, -10, 2.5, 3, 10);
    const pos = { x: -5, y: 0, z: 0 };
    union.open(then, now, pos, RADIUS, HEIGHT);
    walk(union, pos, 5, 0, 3);
    assert.ok(pos.x < 2 - RADIUS + 0.01, `${era}: ${pos.x}`);
  }
});

test('a wall of the other era he stands in lets him out, then stops him', () => {
  const { then, now, union } = setup();
  now.addBox(-6, 0, -1, -4, 3, 1);
  const pos = { x: -5, y: 0, z: 0 };
  union.open(then, now, pos, RADIUS, HEIGHT);
  walk(union, pos, 0, 0, 0.2);
  assert.deepEqual([pos.x, pos.z], [-5, 0], 'opening does not move him');
  walk(union, pos, -3, 0, 1);
  assert.ok(pos.x < -6.4);
  walk(union, pos, 3, 0, 2);
  assert.ok(pos.x < -6 - RADIUS + 0.01);
});

test('a door that opens while both are open is seen', () => {
  const { then, now, union } = setup();
  const door = now.addBox(2, 0, -10, 2.5, 3, 10);
  const pos = { x: 1, y: 0, z: 0 };
  union.open(then, now, pos, RADIUS, HEIGHT);
  walk(union, pos, 5, 0, 1);
  assert.ok(pos.x < 2);
  now.removeBox(door);
  walk(union, pos, 5, 0, 1);
  assert.ok(pos.x > 3);
});
