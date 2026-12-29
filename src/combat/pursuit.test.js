import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { NOW, ORIGIN_X, THEN, EAST, GAPS, BLOCKS } from '../world/transit/layout.js';
import { LAUNCHER_TUNING } from './weapon.js';
import { PURSUIT_TUNING as T, createPursuit } from './pursuit.js';

const DT = 1 / 60;
const X = (x) => ORIGIN_X + x;
function setup({ x = 100, speed = 26, z = 0, luck = 0.5 } = {}) {
  let timeline = NOW;
  const log = { hits: [], tells: [], kills: [], horns: 0, disposed: 0, shots: 0 };
  const scene = new THREE.Scene();
  const pursuit = createPursuit({
    scene, getTimeline: () => timeline, random: () => luck,
    createModel: () => ({ group: new THREE.Group(), wreck: false, update() {}, setWreck(on) { this.wreck = on; }, dispose() { log.disposed += 1; } }),
    transitAudio: { horn: () => (log.horns += 1), interceptorGun: () => (log.shots += 1), pursuerEngines() {} },
    events: { emit: (name, ev) => name === 'kill' && log.kills.push(ev) },
  });
  const jackal = { pos: { x: X(x), y: 0, z }, vel: { x: speed, y: 0, z: 0 }, speed, kicks: 0, kick() { this.kicks += 1; } };
  pursuit.onHitJackal((amount, _pos, kind) => log.hits.push([kind, amount]));
  pursuit.onTelegraph((kind) => log.tells.push(kind));
  const g = {
    pursuit, jackal, log, scene, era: (t) => (timeline = t),
    /** `drive(jackal, t)` runs before each step. */
    run(seconds, drive = null, more = {}) {
      for (let t = 0; t < seconds; t += DT) {
        drive?.(jackal, t);
        jackal.pos.x += jackal.speed * DT;
        pursuit.tick(DT, { jackal, driving: true, timeline, ...more });
      }
    },
  };
  return g;
}
const treadmill = (g) => (j) => { j.pos.x -= j.speed * DT; for (const v of g.pursuit.list) v.pos.x -= j.speed * DT; };

test('a wave comes in from behind, one after the other, and settles behind the Jackal without touching anything', () => {
  const g = setup();
  g.pursuit.startWave({ id: 'w', count: 3 });
  g.run(0.1);
  assert.equal(g.pursuit.aliveCount, 1);
  assert.ok(g.jackal.pos.x - g.pursuit.list[0].pos.x > 50, 'never pops up next to him');
  g.pursuit.setAggression(0.3);
  g.run(7);
  assert.equal(g.pursuit.aliveCount, 3);
  for (const v of g.pursuit.list) {
    const back = g.jackal.pos.x - v.pos.x;
    assert.ok(back > 4 && back < 40, `${v.id} is ${back.toFixed(1)} m back`);
    assert.ok(Math.abs(v.pos.z) < 6);
    for (const o of g.pursuit.list) if (o !== v) assert.ok(Math.abs(o.pos.x - v.pos.x) > 2 || Math.abs(o.pos.z - v.pos.z) > 1.6, 'on top of each other');
  }
});

test('they stop short of a shut gate, and others take over once Holt is well past it', () => {
  const g = setup({ x: 200 });
  const gate = BLOCKS.find((b) => b.id === 'g1');
  g.pursuit.startWave({ id: 'w', count: 1 });
  let nearest = Infinity;
  g.era(THEN);
  g.run(5.5, () => {
    const v = g.pursuit.list[0];
    if (v.alive && v.pos.x < gate.minX) nearest = Math.min(nearest, gate.minX - v.pos.x);
    if (v.alive) assert.ok(v.pos.x < gate.minX - 2 || v.pos.x > gate.maxX + 2, 'inside the gate');
  });
  assert.ok(nearest > 2 && nearest < 40, `stopped ${nearest.toFixed(1)} m short`);
  g.run(4);
  assert.ok(g.pursuit.list[0].pos.x > gate.maxX, 'the next one is past it');
  assert.ok(GAPS.every((h) => h.timeline !== NOW || g.pursuit.list[0].pos.x < h.minX || g.pursuit.list[0].pos.x > h.maxX));
});

test('a ram is announced for 0.8 s, hurts a car that keeps its line and misses one that moves over', () => {
  for (const dodge of [false, true]) {
    const g = setup({ x: 2000, speed: 24 });
    g.pursuit.startWave({ id: 'w', count: 1 });
    let told = -1;
    let hitAt = -1;
    g.run(14, (j, t) => {
      treadmill(g)(j);
      if (told < 0 && g.log.tells.length) told = t;
      if (hitAt < 0 && g.log.hits.length) hitAt = t;
      if (told < 0 || g.log.tells.length > 1) return;
      // Holds the line until 0.75 s into the warning, then a lane change.
      if (dodge && t - told > 0.75) {
        const to = g.pursuit.list[0].pos.z > j.pos.z ? -4.2 : 4.2;
        j.vel.z = Math.sign(to - j.pos.z) * Math.min(8, Math.abs(to - j.pos.z) * 6);
        j.pos.z += j.vel.z * DT;
      }
    });
    assert.equal(g.log.tells[0], 'ram');
    assert.ok(g.log.horns >= 1);
    const rams = g.log.hits.filter(([k]) => k === 'ram');
    if (dodge) assert.equal(rams.length === 0 || hitAt - told > 3, true, 'the dodge works');
    else {
      assert.equal(rams[0]?.[1], T.ram.damage);
      assert.ok(hitAt - told >= T.ram.tell, `hit ${(hitAt - told).toFixed(2)} s after the warning`);
      assert.ok(g.jackal.kicks >= 1);
    }
  }
});

test('a shift ends the attack, nobody can touch him in 2411, and they are still there when he comes back', () => {
  const g = setup({ x: 2000 });
  g.pursuit.startWave({ id: 'w', count: 2 });
  let left = 30;
  while (!g.log.tells.length && left > 0) { g.run(0.1, treadmill(g)); left -= 0.1; }
  g.era(THEN);
  const before = g.log.hits.length;
  g.run(6, treadmill(g));
  assert.equal(g.log.hits.length, before);
  assert.equal(g.pursuit.raycast(new THREE.Vector3(g.jackal.pos.x, 1.5, 0), new THREE.Vector3(-1, 0, 0), 200, THEN), null);
  assert.equal(g.pursuit.aliveCount, 2);
  g.era(NOW);
  const tells = g.log.tells.length;
  g.run(1, treadmill(g));
  assert.equal(g.log.tells.length, tells, 'a breath after coming back');
  g.run(8, treadmill(g));
  assert.ok(g.log.tells.length > tells);
});

test('called off, they fall back and are gone without another shot', () => {
  const g = setup({ x: 2000 });
  g.pursuit.startWave({ id: 'w', count: 3 });
  g.run(1.5, treadmill(g));
  g.pursuit.breakOff();
  const hits = g.log.hits.length;
  g.run(9.5, treadmill(g));
  assert.equal(g.pursuit.aliveCount, 0);
  assert.equal(g.pursuit.waiting, 0);
  assert.equal(g.log.hits.length, hits);
  assert.equal(g.log.kills.length, 0);
});

test('rays hit the hull where it is, turned as it is', () => {
  const g = setup();
  g.pursuit.parkBlockade({ x: X(1766), z: 1, yaw: -EAST });
  const from = new THREE.Vector3(X(1740), 1, 1);
  const hit = g.pursuit.raycast(from, new THREE.Vector3(1, 0, 0), 100, NOW);
  assert.ok(Math.abs(hit.distance - (26 - T.length / 2)) < 0.01);
  assert.ok(hit.normal.x < -0.99);
  assert.equal(g.pursuit.raycast(from.clone().setZ(1 + T.halfWidth + 0.1), new THREE.Vector3(1, 0, 0), 100, NOW), null);
  assert.equal(g.pursuit.raycast(from, new THREE.Vector3(1, 0, 0), 20, NOW), null, 'out of range');
  assert.equal(g.pursuit.raycast(from, new THREE.Vector3(-1, 0, 0), 100, NOW), null, 'behind the shooter');
});

test('Okafor needs a dozen rounds for one, a Breach-40 shell one, and a kill counts once', () => {
  const g = setup();
  g.pursuit.startWave({ id: 'w', count: 1 });
  g.run(5);
  const v = g.pursuit.list[0];
  const from = new THREE.Vector3(g.jackal.pos.x, 2.2, g.jackal.pos.z);
  const dir = new THREE.Vector3(v.pos.x, 1, v.pos.z).sub(from).normalize();
  let rounds = 0;
  while (v.alive && rounds < 50) { assert.ok(g.pursuit.gunnerFire(from, dir).hit); rounds += 1; }
  assert.ok(rounds >= 10 && rounds <= 16, `${rounds} rounds`);
  assert.equal(g.log.kills.length, 1);
  assert.equal(g.log.kills[0].position, undefined);
  assert.ok(v.model.wreck);
  g.run(T.wreckSeconds + 0.2);
  assert.equal(v.state, 'off');

  const b = g.pursuit.parkBlockade({ x: X(1766), z: 0, yaw: -EAST });
  let shells = 0;
  while (b.alive && shells < 9) {
    b.hit(null, null, LAUNCHER_TUNING.damage);
    g.pursuit.applySplash(b.pos.clone().setX(b.pos.x - T.length / 2).setY(1), 4.8, LAUNCHER_TUNING.shell.damage, NOW, LAUNCHER_TUNING.shell);
    shells += 1;
  }
  assert.equal(shells, 2, 'the roadblock takes two');
});

test('the roadblock shoots at Holt on foot only with a clear line, and never into 2411', () => {
  const g = setup();
  g.pursuit.parkBlockade({ x: X(1766), z: 0, yaw: -EAST });
  const player = { pos: { x: X(1735), y: 0, z: 0 }, vel: { x: 0, z: 0 }, dead: false, taken: 0, applyDamage(n) { this.taken += n; } };
  const wall = { raycast: () => ({ distance: 5 }) };
  const on = (collision, more = {}) => ({ driving: false, player, collision, ...more });
  g.run(8, null, on(wall));
  assert.equal(player.taken, 0);
  g.run(8, null, on({ raycast: () => null }, { timeline: THEN }));
  assert.equal(player.taken, 0);
  g.run(8, null, on({ raycast: () => null }));
  assert.ok(player.taken > 0 && player.taken < 60, `${player.taken} in 8 s`);
});

test('dispose gives back every model and leaves the scene empty', () => {
  const g = setup();
  g.pursuit.startWave({ id: 'w', count: 2 });
  g.run(3);
  g.pursuit.dispose();
  assert.equal(g.log.disposed, 3);
  assert.equal(g.scene.children.length, 0);
});
