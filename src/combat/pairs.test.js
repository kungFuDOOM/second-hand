import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createPairs } from './pairs.js';
import { createWeapon } from './weapon.js';

const at = new THREE.Vector3(0, 1, -5);
const up = new THREE.Vector3(0, 0, 1);

const soldier = (id, timeline, health = 1000) => ({
  id, timeline, health, active: true, state: 'IDLE', pos: new THREE.Vector3(timeline * 2, 0, -5),
  hit(_p, _n, damage) {
    this.health = Math.max(0, this.health - damage);
    if (!this.health) this.state = 'DEAD';
    return { hit: true, targetId: this.id, killed: !this.health };
  },
});

function setup(health) {
  const link = { scene: new THREE.Scene(), events: { log: [], emit: (name, e) => link.events.log.push([name, e.targetId]) } };
  let filter = null;
  const weapon = { setDamageFilter: (fn) => (filter = fn) };
  const pairs = createPairs({ weapon, link });
  const a = soldier('a', 0, health);
  const b = soldier('b', 1, health);
  /** As weapon.strike does it: the filter is asked twice, then the body is hit once. */
  const strike = (body, amount, weaponId = 'smg') => {
    const damage = filter ? filter({ body, amount, weapon: weaponId }) : amount;
    filter?.({ body, amount, weapon: weaponId });
    return body.hit(at, up, damage, false, null);
  };
  return { pairs, a, b, strike, link, filter: () => filter };
}

test('alone each half takes 15 percent, of every weapon', () => {
  for (const kind of ['smg', 'shotgun', 'rail', 'arc', 'launcher', 'lance', 'melee', 'provost']) {
    const g = setup();
    g.pairs.link(g.a, g.b);
    g.strike(g.a, 100, kind);
    assert.equal(g.a.health, 985, kind);
    g.pairs.tick(0.6);
    g.strike(g.b, 100, kind);
    assert.equal(g.b.health, 985, kind);
    assert.equal(g.pairs.size, 1);
  }
});

test('both inside 0.5 s break the link, and the breaking hits count in full', () => {
  const g = setup();
  let broken = 0;
  g.pairs.link(g.a, g.b, { onBreak: () => (broken += 1) });
  g.strike(g.a, 100);
  g.pairs.tick(0.5);
  g.strike(g.b, 100);
  assert.equal(broken, 1);
  assert.deepEqual([g.a.health, g.b.health], [900, 900]);
  g.strike(g.a, 100);
  assert.equal(g.a.health, 800, 'full damage from then on');
  assert.equal(g.filter(), null, 'the filter is given back');
});

test('just outside the window it holds', () => {
  const g = setup();
  g.pairs.link(g.a, g.b);
  g.strike(g.a, 100);
  g.pairs.tick(0.52);
  g.strike(g.b, 100);
  assert.equal(g.pairs.size, 1);
  assert.equal(g.b.health, 985);
});

test('a half that dies of what it was owed is reported as a kill', () => {
  const g = setup(90);
  g.pairs.link(g.a, g.b);
  g.strike(g.a, 100);
  g.strike(g.b, 10);
  assert.equal(g.a.state, 'DEAD');
  assert.deepEqual(g.link.events.log, [['kill', 'a']]);
});

test('one half dead or taken away frees the other', () => {
  for (const lose of [(a) => (a.state = 'DEAD'), (a) => (a.active = false)]) {
    const g = setup();
    g.pairs.link(g.a, g.b);
    lose(g.a);
    g.pairs.tick(1 / 60);
    assert.equal(g.pairs.size, 0);
    g.strike(g.b, 100);
    assert.equal(g.b.health, 900);
  }
});

test('unlink and reset put the bodies back as they were', () => {
  const g = setup();
  const { hit } = g.a;
  g.pairs.link(g.a, g.b);
  assert.equal(g.pairs.link(g.a, soldier('c', 1)), false, 'a soldier has one partner');
  assert.ok(g.pairs.unlink(g.b, g.a));
  assert.equal(g.a.hit, hit);
  g.pairs.link(g.a, g.b);
  g.pairs.reset();
  assert.equal(g.pairs.size, 0);
  assert.equal(g.a.hit, hit);
});

test('one real shot through both eras breaks a pair', () => {
  const a = soldier('a', 0);
  const b = soldier('b', 1);
  const player = { adsBlend: 0, horizSpeed: 0, grounded: true, sprintBlend: 0, canFire: true, dead: false, braceBlend: 0 };
  const seen = (body) => ({ hit: true, distance: 5, point: at.clone(), normal: up.clone(), enemy: body, isHead: false });
  const weapon = createWeapon({
    player,
    cameraRig: { getAimRay: (_, o, d) => { o.set(0, 1, 0); d.set(0, 0, -1); }, addRecoilKick() {}, addFireKick() {}, addViewPunch() {} },
    getEnemies: () => ({ enemies: [a, b], raycast: (_o, _d, _r, era) => seen(era === 0 ? a : b) }),
    getCollision: () => null,
    getShiftModes: () => ({ eras: () => [0, 1] }),
  });
  weapon.setUnlocked(['smg']);
  const pairs = createPairs({ weapon, link: { scene: new THREE.Scene() } });
  pairs.link(a, b);
  weapon.fireRound({ spreadScale: 0 });
  assert.equal(pairs.size, 0);
  assert.ok(a.health <= 980 && b.health <= 980, `${a.health} ${b.health}`);
});

test('a half killed by the damage it owed is told as a kill, through the events it was given', () => {
  const log = [];
  const pairs = createPairs({ link: { scene: new THREE.Scene() }, events: { emit: (name, e) => log.push([name, e.targetId]) } });
  const a = soldier('a', 0, 100);
  const b = soldier('b', 1, 1000);
  pairs.link(a, b);
  a.hit(at, up, 120, false, null);
  assert.equal(a.health, 82);
  b.hit(at, up, 100, false, null);
  assert.equal(a.state, 'DEAD');
  assert.deepEqual(log, [['kill', 'a']]);
});
