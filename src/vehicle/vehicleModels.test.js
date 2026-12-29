import '../combat/testHarness.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const { createJackalModel } = await import('./jackalModel.js');
const { createInterceptorModel } = await import('./interceptorModel.js');
const settings = { quality: 'High', state: {} };
const near = (a, b, d, what) => assert.ok(Math.abs(a - b) < d, `${what}: ${a} is not ${b}`);
const car = (extra = {}) => ({ pos: { x: 2100, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, steer: 0, dip: 0, grounded: true, timeline: 1, wheels: [], ...extra });
const count = (group) => {
  let tris = 0;
  let draws = 0;
  group.traverse((o) => {
    if (!o.isMesh) return;
    draws += 1;
    const g = o.geometry;
    tris += ((g.index?.count ?? g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return { tris, draws };
};

test('the Jackal is as big as the driving code thinks, stands on the deck and looks along -Z', () => {
  const jackal = createJackalModel({ settings });
  jackal.update(0, car());
  jackal.group.updateMatrixWorld(true);
  const hull = new THREE.Box3().setFromObject(jackal.group.getObjectByName('jackal-hull'));
  const size = hull.getSize(new THREE.Vector3());
  near(size.x, 2.2, 0.12, 'width');
  near(size.z, 4.7, 0.2, 'length');
  const wheels = new THREE.Box3().setFromObject(jackal.group.getObjectByName('jackal-wheels'));
  near(wheels.min.y, 0, 0.03, 'tyres on the deck');
  const muzzle = jackal.muzzleWorld(new THREE.Vector3());
  assert.ok(muzzle.z < -0.6 && muzzle.y > 1.6, 'the gun points over the nose');
  const { tris, draws } = count(jackal.group);
  assert.ok(draws <= 9, `${draws} draws`);
  assert.ok(tris < 60000, `${tris} triangles`);
  jackal.dispose();
});

test('the roof gun aims in the world, whichever way the car points', () => {
  const jackal = createJackalModel({ settings });
  const out = new THREE.Vector3();
  for (const yaw of [0, -Math.PI / 2, 2.4]) {
    jackal.aimGun(-Math.PI / 2, 0); // east
    for (let i = 0; i < 90; i++) jackal.update(1 / 60, car({ yaw }));
    jackal.muzzleWorld(out);
    const ring = new THREE.Vector3(0, 0, 0.9).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    assert.ok(out.x - 2100 - ring.x > 1.5, `east of the ring at yaw ${yaw}`);
    near(out.z - ring.z, 0, 0.03, 'and nowhere else');
  }
  const y = out.y;
  jackal.aimGun(-Math.PI / 2, 0.5);
  for (let i = 0; i < 90; i++) jackal.update(1 / 60, car());
  assert.ok(jackal.muzzleWorld(out).y > y + 0.4, 'pitch up is up');
  jackal.dispose();
});

test('the crew comes from the pool and goes back to it', () => {
  const lent = new Set();
  const acquireActor = (variant) => {
    const actor = { variant, root: new THREE.Group(), play() {}, update() {} };
    lent.add(actor);
    return actor;
  };
  const jackal = createJackalModel({ settings, acquireActor, releaseActor: (a) => lent.delete(a) });
  const who = () => [...lent].map((a) => a.variant).sort().join();
  jackal.setGunner(true);
  jackal.update(1 / 60, car());
  assert.equal(who(), 'okafor');
  const okafor = [...lent][0].root;
  near(okafor.position.x, 2100, 0.1, 'in the ring');
  near(okafor.position.y, 0.61, 0.02, 'on the floor of the well');
  assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(okafor.quaternion).z < -0.99, 'facing the way the gun does');
  jackal.setDriver(true);
  assert.equal(who(), 'holt,okafor');
  jackal.setVisible(false);
  assert.equal(who(), '');
  jackal.setVisible(true);
  assert.equal(who(), 'holt,okafor');
  jackal.setDriver(false);
  jackal.setGunner(false);
  assert.equal(who(), '');
  jackal.setGunner(true);
  jackal.dispose();
  assert.equal(who(), '');
});

test('interceptors share their geometry until the last one is gone', () => {
  const [a, b] = [0, 1].map(() => createInterceptorModel({ settings }));
  const hull = (m) => m.group.getObjectByName('interceptor-hull');
  assert.equal(hull(a).geometry, hull(b).geometry);
  assert.notEqual(hull(a).material, hull(b).material);
  let freed = 0;
  hull(a).geometry.addEventListener('dispose', () => (freed += 1));
  b.setWreck(true);
  b.update(1 / 60, { speed: 20, steer: 0.4, telegraph: 1, damage: 1 });
  b.setWreck(false);
  a.dispose();
  assert.equal(freed, 0);
  b.dispose();
  assert.equal(freed, 1);
  const { tris, draws } = count(createInterceptorModel({ settings }).group);
  assert.ok(draws <= 4 && tris < 40000, `${draws} draws, ${tris} triangles`);
});
