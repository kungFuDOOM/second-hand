import '../combat/testHarness.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';

const { CAST_VARIANTS, createCast } = await import('./index.js');
const { PEOPLE, figure } = await import('./people.js');
const { CROWD_LOOKS } = await import('./crowdLooks.js');
const { createCrowd, measurePath } = await import('./crowd.js');
const { DONORS, MAP_SIZE, PARTS } = await import('./partNames.js');
const { PART_RUNS } = await import('./parts.js');
const { shapeHead, scalp } = await import('./face.js');
const { ACTOR_POSES, posed } = await import('../cinematics/actorPoses.js');
const { CHARACTER_VARIANTS } = await import('../combat/soldierModel.js');
const { SOLDIER_LOOK_PROFILES } = await import('../combat/armoredSoldier.js');

const figures = (crowd) => crowd.mesh.children.find((m) => m.isInstancedMesh);
const placeOf = (mesh, i) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(mesh.instanceMatrix.array, i * 16));

test('the six are the ones the scenes ask for, and none of them is built with the soldiers', () => {
  assert.deepEqual([...CAST_VARIANTS].sort(), ['brandt', 'hart', 'ines', 'nell', 'rowan', 'sato']);
  for (const name of CAST_VARIANTS) {
    assert.ok(PEOPLE[name], name);
    assert.ok(!CHARACTER_VARIANTS.includes(name), `${name} would be built for every level`);
  }
});

test('everybody is dressed in garments that exist, from donors with a part map', () => {
  for (const spec of [...Object.values(PEOPLE), ...CROWD_LOOKS.then, ...CROWD_LOOKS.now]) {
    assert.ok(DONORS[spec.body], spec.id);
    assert.ok(SOLDIER_LOOK_PROFILES[spec.face.donor], spec.id);
    for (const [part, colour] of Object.entries(spec.wear)) {
      assert.ok(part === 'hands' || PARTS.includes(part), `${spec.id}: ${part}`);
      assert.match(colour, /^#[0-9a-f]{6}$/);
    }
    assert.ok(spec.height > 0.9 && spec.height <= 1, spec.id);
  }
});

test('the part maps cover the atlas and hold every garment they name', () => {
  for (const [donor, rules] of Object.entries(DONORS)) {
    let cells = 0;
    const seen = new Set();
    for (const [, letter, run] of PART_RUNS[donor].matchAll(/([A-Z])([0-9a-z]*)/g)) {
      cells += run ? parseInt(run, 36) : 1;
      seen.add(PARTS[letter.charCodeAt(0) - 65]);
    }
    assert.equal(cells, MAP_SIZE * MAP_SIZE, donor);
    for (const [part] of rules) assert.ok(seen.has(part), `${donor} has lost its ${part}`);
  }
});

test('reshaping keeps a face symmetric and a figure in one piece', () => {
  const field = shapeHead({ soft: 1, age: 0.5 });
  for (const [x, h, f] of [[0.03, 1.67, 0.13], [0.06, 1.56, 0.08], [0.02, 1.6, 0.15]]) {
    const a = field(new THREE.Vector3(x, h, f));
    const b = field(new THREE.Vector3(-x, h, f));
    assert.ok(Math.abs(a.x + b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.z - b.z) < 1e-6);
  }
  assert.ok(scalp(0, 1.78, 0.03) > 0.99 && scalp(0, 1.65, 0.15) < 0.01);
  const shape = figure({ slim: 1 });
  const p = new THREE.Vector3(0.3, 1.47, 0.06);
  shape(p, 'sleeve');
  assert.ok(p.y < 1.47 && p.y > 1.42);
});

test('a path is walked at an even pace, round its corners, without leaving its width', () => {
  const way = measurePath([[0, 0, 0], [10, 1, 0], { x: 10, y: 1, z: 8 }]);
  assert.equal(way.length, 18);
  const at = [0, 0, 0, 0];
  let last = null;
  for (let d = 0; d <= 18; d += 0.1) {
    way.at(d, 0, at);
    if (last) {
      assert.ok(Math.abs(Math.hypot(at[0] - last[0], at[2] - last[2]) - 0.1) < 0.045, `at ${d}`);
      assert.ok(Math.abs(Math.atan2(Math.sin(at[3] - last[3]), Math.cos(at[3] - last[3]))) < 0.2, `turns at ${d}`);
    }
    last = [...at];
  }
});

test('a crowd draws 100, 70 and 40 percent, one draw, and cannot be hit', () => {
  const crowd = createCrowd({ count: 400, era: 'now', path: [[0, 0, 0], [0, 0, 90]], seed: 2 });
  const mesh = figures(crowd);
  for (const [tier, n] of [['High', 400], ['Medium', 280], ['Low', 160], [true, 160], [false, 400]]) {
    crowd.setLow(tier);
    assert.equal(mesh.count, n, String(tier));
  }
  assert.equal(crowd.mesh.children.length, 1);
  assert.equal(crowd.raycast, undefined);
  crowd.dispose();
});

test('the same seed gives the same people', () => {
  const make = () => createCrowd({ count: 40, era: 'then', path: [[0, 0, 0], [0, 0, 40]], seed: 5 });
  const [a, b] = [make(), make()];
  assert.deepEqual(figures(a).instanceMatrix.array, figures(b).instanceMatrix.array);
});

test('a column follows its progress, stops when it has arrived, and never jumps', () => {
  const crowd = createCrowd({ count: 60, era: 'now', path: [[0, 0, 0], [0, 0, 60]], seed: 3, width: 3 });
  const mesh = figures(crowd);
  crowd.setProgress(0);
  crowd.tick(1 / 30);
  const front = () => Math.max(...Array.from({ length: 60 }, (_, i) => placeOf(mesh, i).z));
  const start = front();
  crowd.setProgress(1);
  let before = placeOf(mesh, 7);
  for (let i = 0; i < 3000; i++) {
    crowd.tick(1 / 30);
    const now = placeOf(mesh, 7);
    assert.ok(now.distanceTo(before) < 0.09, 'nobody runs or jumps');
    before = now;
  }
  assert.ok(start < 50 && front() > 58, `${start} to ${front()}`);
  const gait = mesh.geometry.attributes.aGait;
  assert.ok(gait.getY(7) < 0.05, 'legs at rest when they stand');
});

test('places keep people where they are put, children among them', () => {
  const places = [{ x: 1, y: 2, z: 3, yaw: 1 }, { x: 4, y: 0, z: 5, yaw: 0, s: 0.66 }];
  const crowd = createCrowd({ places, era: 0 });
  const mesh = figures(crowd);
  for (let i = 0; i < 60; i++) crowd.tick(1 / 30);
  const spots = [0, 1].map((i) => placeOf(mesh, i).toArray().join());
  assert.deepEqual(spots.sort(), ['1,2,3', '4,0,5']);
});

function stage() {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const log = [];
  const enemies = {
    root,
    acquireActor: (variant) => ({ variant, root: new THREE.Group(), setVariant: (v) => log.push(v) }),
    releaseActor: () => log.push('released'),
    setQuality: (q) => log.push(q),
  };
  return { enemies, log };
}

test('a cast leaves soldiers alone, stands in for bodies it has not got, and gives actors back in uniform', () => {
  const { enemies, log } = stage();
  const cast = createCast({ enemies });
  assert.equal(enemies.acquireActor('garrick').variant, 'garrick');
  const soldier = enemies.acquireActor('asf');
  enemies.releaseActor(soldier);
  assert.deepEqual(log, ['released']);
  const actor = enemies.acquireActor('nell');
  assert.ok(actor, 'somebody is there even without a body');
  enemies.releaseActor(actor);
  assert.deepEqual(log.slice(1), ['released', 'holt', 'asf']);
  enemies.setQuality('Low');
  assert.equal(log.at(-1), 'Low');
  cast.tick(0.016);
  cast.dispose();
});

test('poses for empty hands stand on the ground and can be given somewhere to look', () => {
  for (const name of ['stand', 'sitGround', 'kneelBucket', 'leanRail', 'holdPapers']) {
    const p = ACTOR_POSES[name];
    assert.ok(p.handR.dir && p.handL.dir && !p.handR.gun, name);
    assert.ok(Math.min(p.footL.at[1], p.footR.at[1]) <= 0.05, `${name} floats`);
  }
  const p = posed('stand', { look: [1, 2, 3] });
  assert.deepEqual(p.look, [1, 2, 3]);
  assert.equal(ACTOR_POSES.stand.look, undefined);
});

test('no long dashes anywhere in the cast', () => {
  const dir = new URL('./', import.meta.url);
  for (const file of readdirSync(dir)) assert.doesNotMatch(readFileSync(new URL(file, dir), 'utf8'), /[\u2013\u2014]/, file);
});
