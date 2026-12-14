import test from 'node:test';
import assert from 'node:assert/strict';
import { createGait, stepGait } from './soldierLocomotion.js';

for (const [name, vx, vz] of [['walk', 0, 1.6], ['strafe', 1.6, 0], ['backpedal', 0, -1.6], ['run', 0, 4]]) {
  test(`planted feet do not slide: ${name}`, () => {
    const g = createGait();
    let x = 0;
    let z = 0;
    const last = [null, null];
    let steps = 0;
    for (let i = 0; i < 300; i++) {
      x += vx / 60;
      z += vz / 60;
      stepGait(g, 1 / 60, { x, z, yaw: 0, vx, vz });
      g.feet.forEach((f, n) => {
        if (f.planted && last[n]) assert.ok(Math.hypot(f.x - last[n].x, f.z - last[n].z) < 0.02);
        if (f.planted && !last[n]) steps += 1;
        last[n] = f.planted ? { x: f.x, z: f.z } : null;
        assert.ok(Math.hypot(f.x - x, f.z - z) < 1.2);
      });
    }
    assert.ok(steps > 4);
  });
}
