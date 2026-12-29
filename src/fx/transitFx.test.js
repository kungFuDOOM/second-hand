import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BURST_KINDS, POOL, createTransitFx, fxDensity } from './transitFx.js';

const at = { x: 2400, y: 0, z: 1 };
const make = (quality = 'High', state = {}) => {
  const scene = new THREE.Scene();
  const fx = createTransitFx({ scene, settings: { quality, state } });
  const [pool, air] = ['transit-pool', 'transit-air'].map((n) => fx.object.getObjectByName(n));
  return { scene, fx, pool, air };
};

test('two draws at most, one while nothing is thrown, none in the depth pass', () => {
  const { scene, fx, pool, air } = make();
  assert.equal(fx.object.visible, false);
  fx.setVisible(true);
  assert.deepEqual([pool.visible, air.visible], [false, true]);
  assert.equal(fx.burst('nonsense', at), false);
  assert.equal(fx.burst('toString', at), false);
  for (const kind of BURST_KINDS) assert.equal(fx.burst(kind, at), true, kind);
  assert.equal(pool.visible, true);
  fx.setDepthProxy(true);
  assert.equal(fx.object.visible, false);
  fx.setDepthProxy(false);
  for (let i = 0; i < 300; i++) fx.tick(1 / 60);
  assert.equal(pool.visible, false, 'everything thrown is gone after five seconds');
  fx.dispose();
  assert.equal(scene.children.length, 0);
});

test('nothing thrown between two ticks is forgotten, and the ring wraps', () => {
  const { fx, pool } = make();
  const buffer = pool.geometry.attributes.aBorn.data;
  fx.setVisible(true);
  pool.onAfterRender();
  fx.tick(1 / 60);
  const before = buffer.version;
  fx.burst('sparks', at);
  assert.ok(buffer.version > before, 'on its way to the GPU at once');
  assert.ok(buffer.updateRanges[0].count < buffer.array.length / 4);
  for (let i = 0; i < 40; i++) fx.burst('explosion', at);
  assert.equal(buffer.updateRanges[0].count, POOL * 12);
  assert.ok(buffer.array.every(Number.isFinite));
});

test('the Jackal throws dust as it drives, flames only on boost, less on Low', () => {
  const run = (quality, extra = {}) => {
    const { fx } = make(quality);
    fx.setVisible(true);
    const car = { pos: { x: 2100, y: 0, z: 0 }, vel: { x: 27, y: 0, z: 0 }, yaw: -Math.PI / 2, speed: 27, slip: 0, grounded: true, timeline: 1, ...extra };
    for (let i = 0; i < 60; i++) {
      fx.tick(1 / 60);
      car.pos.x += 27 / 60;
      fx.drive(car);
    }
    return fx.getState().thrown;
  };
  const high = run('High');
  assert.ok(high > 15 && high < 90, String(high));
  assert.ok(run('Low') < high * 0.6);
  assert.ok(run('High', { boosting: true }) > high + 50);
  assert.ok(run('High', { grounded: false }) < high);
  assert.ok(fxDensity('Low') < fxDensity('High', 'Medium'));
});
