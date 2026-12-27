import test from 'node:test';
import assert from 'node:assert/strict';
import '../combat/testHarness.js';

const { bearingTo } = await import('./hud.js');

test('the tether tick points where the trooper will be: 0 ahead, clockwise to the right', () => {
  const at = (yaw, x, z) => Number(bearingTo({ pos: { x: 5, y: 0, z: 5 }, yaw }, 5 + x, 5 + z).toFixed(3));
  const quarter = Number((Math.PI / 2).toFixed(3));
  assert.equal(Math.abs(at(0, 0, -10)), 0);
  assert.deepEqual([at(0, 10, 0), at(0, -10, 0)], [quarter, -quarter]);
  assert.equal(Math.abs(at(-Math.PI / 2, 10, 0)), 0, 'looking east, the way the level runs');
  assert.equal(at(-Math.PI / 2, 0, 10), quarter);
  assert.equal(Math.abs(at(0, 0, 10)), Number(Math.PI.toFixed(3)));
});
