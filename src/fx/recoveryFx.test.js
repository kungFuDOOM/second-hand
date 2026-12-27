import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { AIR, KIND, LAMP_WELLS, airDensity, airOrder, createRecoveryFx, pickSlot } from './recoveryFx.js';

const at = { x: 1720, y: 0, z: 2 };

test('a thinned field keeps some of every kind', () => {
  for (const kinds of Object.values(AIR)) {
    const order = airOrder(kinds);
    assert.equal(order.length, Object.values(kinds).reduce((n, [count]) => n + count, 0));
    const low = order.slice(0, Math.ceil(order.length * airDensity('Low')));
    for (const [name, [count]] of Object.entries(kinds)) {
      assert.ok(name in KIND);
      assert.ok(Math.abs(low.filter((p) => p.name === name).length - count * 0.4) <= 1, name);
    }
  }
  assert.ok(airDensity('Low') < airDensity('High', 'Medium') && airDensity('High', 'Medium') < airDensity('High'));
});

test('bursts take a free slot, else the oldest', () => {
  assert.equal(pickSlot([0.2, -1, 0.4]), 1);
  assert.equal(pickSlot([0.2, 0.9, 0.4]), 1);
});

test('the dust knows the lamp wells that are cut in the roof', () => {
  const source = readFileSync(new URL('../world/recovery/recoveryLevel.js', import.meta.url), 'utf8');
  const block = /const WELLS = \[([\s\S]*?)\n\];/.exec(source)?.[1];
  assert.ok(block, 'recoveryLevel.js has its WELLS table');
  const rows = new Function('INTAKE', 'CELLS', 'DECON', 'CORE', `return [${block}\n];`)();
  assert.deepEqual(rows.flatMap(([, wells]) => wells.flatMap(([x0, x1, holes]) => holes.map(([z0, z1]) => [x0, x1, z0, z1]))), LAMP_WELLS.map((w) => [...w]));
});

test('one draw per era, one more while a burst lives, and none in the depth pass', () => {
  const scene = new THREE.Scene();
  const fx = createRecoveryFx({ scene, settings: { quality: 'High', state: {} } });
  const [then, now, bursts] = fx.object.children;
  const drawn = () => fx.object.children.filter((m) => fx.object.visible && m.visible);
  assert.equal(fx.object.visible, false);
  fx.setVisible(true);
  assert.deepEqual(drawn(), [then]);
  fx.setTimeline(1);
  assert.deepEqual(drawn(), [now]);
  assert.equal(fx.burst('nonsense', at), false);
  fx.burst('glitch', at);
  assert.deepEqual(drawn(), [now, bursts]);
  fx.setDepthProxy(true);
  assert.deepEqual(drawn(), []);
  fx.setDepthProxy(false);
  for (let i = 0; i < 60; i++) fx.tick(1 / 60);
  assert.deepEqual(drawn(), [now]);
  fx.setVisible(false);
  fx.setWarmupVisible(true);
  assert.equal(drawn().length, 3, 'every program is drawn behind the loading card');
  fx.setWarmupVisible(false);
  assert.deepEqual(drawn(), []);
  fx.dispose();
  assert.equal(scene.children.length, 0);
});
