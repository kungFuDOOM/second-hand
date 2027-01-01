import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CollisionWorld } from '../../world/collision.js';
import tandem, { TANDEM, clearIn, fireSecondBarrel, linkTandem, otherEra, pickTandemTarget, worldOf } from './tandem.js';

const DEG = Math.PI / 180;
const eye = new THREE.Vector3(0, 1.62, 0);
const east = new THREE.Vector3(1, 0, 0);
/** A soldier `degrees` off the aim, `d` metres away, chest at eye height. */
const man = (d, degrees = 0, extra = {}) => ({ active: true, state: 'COMBAT', timeline: 0, pos: new THREE.Vector3(Math.cos(degrees * DEG) * d, 1.62 - 1.18, Math.sin(degrees * DEG) * d), ...extra });
const pick = (enemies, extra = {}) => pickTandemTarget({ origin: eye, dir: east, enemies, era: 0, ...extra });

/** What weapon.js hands to a behaviour, with a ray that hits whom it is told to. */
function pull({ enemies = [], eras = [1], wallIn = null } = {}) {
  const log = { rays: [], strikes: [], shots: [], fired: [] };
  const collision = { then: new CollisionWorld('then'), now: new CollisionWorld('now') };
  if (wallIn !== null) collision[wallIn === 0 ? 'then' : 'now'].addBox(4, 0, -5, 4.5, 4, 5, { id: 'wall' });
  const unlink = linkTandem({ collision, aim: () => ({ origin: eye.clone(), dir: east.clone() }), onFire: (e) => log.fired.push(e) });
  const ctx = {
    eras, enemies: { enemies }, player: { pos: new THREE.Vector3(), yaw: 0, pitch: 0 },
    castRay(dir, era, origin, range, world) {
      log.rays.push({ dir: dir.clone(), era, range, world });
      const enemy = enemies.find((e) => e.timeline === era && e.active && e.pos.clone().setY(1.62).sub(origin).normalize().dot(dir) > 0.999);
      return enemy ? { category: 'enemy', hit: { enemy, point: enemy.pos.clone(), normal: east.clone(), isHead: Boolean(enemy.head) } } : { category: 'none', hit: null };
    },
    strike: (body, soldier, point, normal, damage, isHead, era) => log.strikes.push({ body, damage, isHead, era }),
    fx: { spawnShot: (s) => log.shots.push(s) },
  };
  const result = fireSecondBarrel(ctx);
  unlink();
  return { ...log, result, collision };
}

test('the numbers are those of the brief', () => {
  const t = tandem.tuning;
  assert.deepEqual([t.damage, t.headDamage, t.magSize, t.maxReserve, t.startReserve, t.fireInterval, t.fireBufferSeconds, t.auto], [44, 96, 14, 84, 56, 0.42, 0.25, false]);
  assert.deepEqual(tandem.reloadSeconds, { tac: 2.2, empty: 2.7 });
  assert.equal(TANDEM.gap, 0.018);
  assert.equal(tandem.id, 'tandem');
});

test('the cone is 6 degrees wide to each side', () => {
  for (const a of [0, 3, -5.9]) assert.ok(pick([man(20, a)]), `${a} degrees is in it`);
  for (const a of [6.2, -7, 40, 180]) assert.equal(pick([man(20, a)]), null, `${a} degrees is not`);
  assert.ok(Math.abs(pick([man(20, 4)]).angle - 4 * DEG) < 0.002);
});

test('it takes the nearest living soldier of the other era, in range', () => {
  const near = man(12, 4);
  const far = man(25);
  assert.equal(pick([far, near]).enemy, near);
  assert.equal(pick([man(8, 0, { state: 'DEAD' }), man(9, 0, { active: false }), man(10, 0, { timeline: 1 }), far]).enemy, far);
  assert.equal(pick([man(TANDEM.range + 2)]), null);
});

test('a wall in his own era hides him, a wall in the near one does not', () => {
  const world = new CollisionWorld('then');
  const clear = (o, x, y, z) => clearIn(world, o, x, y, z);
  assert.ok(pick([man(20)], { clear }));
  world.addBox(8, 0, -2, 8.5, 4, 2, { id: 'wall' });
  assert.equal(pick([man(20)], { clear }), null);
  assert.ok(pull({ enemies: [man(20)], eras: [1, 0], wallIn: 1 }).result.target, 'the wall of 2650 is not in 2411');
  assert.equal(pull({ enemies: [man(20)], eras: [1, 0], wallIn: 0 }).result.target, null);
});

test('over low cover he is taken by the head', () => {
  const world = new CollisionWorld('then');
  world.addBox(18, 0, -2, 18.5, 1.35, 2, { id: 'crate' });
  const standing = man(20, 0, { pos: new THREE.Vector3(20, 0, 0) });
  const got = pick([standing], { clear: (o, x, y, z) => clearIn(world, o, x, y, z) });
  assert.ok(got && Math.abs(got.y - 1.62) < 1e-9);
});

test('with one era open nobody is looked for and both slugs go the same way', () => {
  assert.equal(otherEra([1]), null);
  assert.equal(pick([man(20)], { era: null }), null);
  const r = pull({ enemies: [man(20, 4)], eras: [1] });
  assert.equal(r.result.target, null);
  assert.equal(r.rays.length, 1);
  assert.ok(r.rays[0].era === 1 && r.rays[0].dir.distanceTo(east) < 1e-9);
  assert.equal(r.strikes.length, 0);
  assert.ok(pull({ enemies: [man(20, 0, { timeline: 1 })], eras: [1] }).strikes.length === 1, 'slug two hits here as well');
});

test('in Overlap slug two bends into the other era', () => {
  assert.equal(otherEra([1, 0]), 0);
  const him = man(20, 4);
  const r = pull({ enemies: [him, man(10, 0, { timeline: 1 })], eras: [1, 0] });
  assert.equal(r.result.target, him);
  assert.deepEqual(r.strikes.map((s) => [s.body, s.damage, s.era]), [[him, 44, 0]]);
  assert.equal(r.rays[0].world, r.collision.then, 'traced in the world of that era alone');
  assert.ok(r.shots[0].timeline === 0 && r.shots[0].weapon === 'tandem' && r.shots[0].muzzle === false);
  assert.equal(r.fired[0].era, 0);
  assert.equal(pull({ enemies: [man(20, 0, { head: true })], eras: [1, 0] }).strikes[0].damage, 96);
  // Nobody there: it goes where the first one went.
  const alone = pull({ eras: [1, 0] });
  assert.ok(alone.rays[0].era === 1 && !alone.result.struck);
});

test('leaving the level takes the worlds away again', () => {
  const off = linkTandem({ collision: { then: 'a', now: 'b' } });
  assert.deepEqual([worldOf(0), worldOf(1)], ['a', 'b']);
  const next = linkTandem({ collision: { then: 'c', now: 'd' } });
  off();
  assert.equal(worldOf(0), 'c', 'an old link does not take the new one with it');
  next();
  assert.equal(worldOf(0), null);
  assert.ok(clearIn(null, eye, 9, 1, 0));
});
