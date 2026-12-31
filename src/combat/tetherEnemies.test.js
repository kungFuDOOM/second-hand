import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './testHarness.js';
import { CollisionWorld } from '../world/collision.js';
import { createEventBus } from '../core/events.js';
import { ARC_TUNING, SWITCH_TIMES, createWeapon } from './weapon.js';

const { createEnemies } = await import('./enemies.js');
const { LAYER_NOW, LAYER_THEN } = await import('../world/levelMerrow.js');
const DT = 1 / 60;
const BOX = Object.freeze({ minX: -14, maxX: 14, minZ: -20, maxZ: 6 });
const THEN_BOX = Object.freeze({ minX: -8, maxX: 8, minZ: -16, maxZ: 2 });

const trooper = (id, x, z, extra = {}) => ({ id, variant: 'asf', timeline: 1, x, y: 0, z, yaw: 0, bounds: BOX, tether: true, crossBounds: { 0: THEN_BOX, 1: BOX }, ...extra });

/** Two empty halls. 2411 has a block in it, so the two are not the same. Holt looks along -Z from the origin. */
function setup(specs, { holtEra = 1 } = {}) {
  const now = new CollisionWorld('now');
  const then = new CollisionWorld('then');
  for (const w of [now, then]) w.addBox(-40, -1, -40, 40, 0, 40);
  then.addBox(-1.5, 0, -11, 1.5, 3, -9);
  const player = { pos: new THREE.Vector3(0, 0, 0), yaw: 0, dead: false, horizSpeed: 0, targetEyeHeight: 1.62, damage: [], applyDamage(n, info) { this.damage.push(info); } };
  const log = [];
  const sounds = [];
  const events = createEventBus();
  for (const name of ['tetherTelegraph', 'tetherArrive', 'tetherSnap', 'tetherCancel', 'enemyTelegraph']) events.on(name, (ev) => log.push({ name, at: s.clock, ...ev }));
  const shots = [];
  const audio = {
    playTetherWhine: (pos, seconds) => (sounds.push(['whine', seconds]), { stop: () => sounds.push(['stop']) }),
    playTetherArrive: () => sounds.push(['arrive']),
    playTetherSnap: () => sounds.push(['snap']),
  };
  const enemies = createEnemies({ scene: new THREE.Scene(), getLevel: () => ({ collision: { now, then }, coverPoints: [] }), player, audio, events, specs: [], fx: { spawnEnemyShot: (e) => shots.push({ at: s.clock, ...e }) } });
  enemies.spawnGroup('g', specs, { active: true });
  const s = { enemies, player, events, log, sounds, shots, now, then, era: holtEra, clock: 0 };
  s.get = (id) => enemies.enemies.find((e) => e.id === id);
  s.run = (seconds, until = () => false) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      enemies.tick(DT, s.era);
      s.clock += DT;
      if (until()) return true;
    }
    return false;
  };
  s.names = () => log.filter((e) => e.name.startsWith('tether')).map((e) => e.name);
  s.telegraph = (id = 'a') => {
    s.get(id).alertToward(player.pos);
    s.era = 0;
    return s.run(4, () => s.get(id).getState().tether.phase === 'telegraph');
  };
  return s;
}

test('he crosses after Holt: era, layer, place and events all move with him', () => {
  const s = setup([trooper('a', 0, -10)]);
  assert.ok(s.telegraph());
  const a = s.get('a');
  const [ev] = s.log.filter((e) => e.name === 'tetherTelegraph');
  assert.deepEqual([ev.id, ev.from, ev.to, ev.seconds, ev.first], ['a', 1, 0, 0.4, false]);
  assert.deepEqual([a.timeline, a.getState().timeline], [1, 1], 'still where he was');
  assert.deepEqual(a.getState().tether.arrival, ev.pos);
  assert.equal(s.enemies.tetherGhosts.getState().ghosts.length, 1);
  assert.equal(s.then.testOverlap(ev.pos.x, 0.02, ev.pos.z, 0.38, 1.8), null, 'not in the block that is only there in 2411');
  assert.ok(s.run(1, () => a.timeline === 0));
  assert.deepEqual([a.layer, a.getState().timeline, a.getState().timelineLabel], [LAYER_THEN, 0, 'THEN']);
  a.group.traverse((o) => assert.ok(o.layers.isEnabled(LAYER_THEN) && !o.layers.isEnabled(LAYER_NOW), o.name));
  assert.ok(a.beam.layers.isEnabled(LAYER_THEN));
  assert.ok(Math.hypot(a.pos.x - ev.pos.x, a.pos.z - ev.pos.z) < 1e-3);
  assert.deepEqual(s.names(), ['tetherTelegraph', 'tetherArrive']);
  assert.deepEqual(s.sounds, [['whine', 0.4], ['arrive']]);
  const dir = new THREE.Vector3(a.pos.x, 0, a.pos.z).normalize();
  const eye = new THREE.Vector3(0, 1.1, 0);
  assert.equal(s.enemies.raycast(eye, dir, 60, 0)?.enemy, a);
  assert.equal(s.enemies.raycast(eye, dir, 60, 1), null);
});

test('Holt has at least 0.55 s before he even takes aim, and he stays in the box of that era', () => {
  const s = setup([trooper('a', 0, -10)]);
  s.telegraph();
  s.run(1, () => s.get('a').timeline === 0);
  const landed = s.clock;
  assert.ok(s.run(8, () => s.shots.length > 0), 'he does fight');
  const aim = s.log.find((e) => e.name === 'enemyTelegraph' && e.at >= landed);
  assert.ok(aim.at - landed >= 0.55, `aimed after ${aim.at - landed}`);
  assert.equal(aim.timeline, 0);
  assert.ok(s.shots[0].at - landed >= 1.05);
  assert.ok(s.shots.every((e) => e.timeline === 0));
  s.player.pos.set(20, 0, -10);
  for (let i = 0; i < 60; i++) {
    s.run(0.1);
    const { x, z } = s.get('a').pos;
    assert.ok(x >= THEN_BOX.minX && x <= THEN_BOX.maxX && z >= THEN_BOX.minZ && z <= THEN_BOX.maxZ);
  }
});

test('shifting back snaps the tether: he reels on the spot for a second and can be shot', () => {
  const s = setup([trooper('a', 0, -10)]);
  s.telegraph();
  const a = s.get('a');
  s.run(0.2);
  const at = a.pos.clone();
  s.era = 1;
  s.run(DT);
  assert.deepEqual([a.timeline, a.getState().tether.phase], [1, 'snapped']);
  assert.deepEqual(s.names(), ['tetherTelegraph', 'tetherSnap']);
  assert.equal(s.log.at(-1).timeline, 1);
  assert.deepEqual(s.sounds, [['whine', 0.4], ['stop'], ['snap']]);
  const before = s.log.length;
  s.run(0.9);
  assert.ok(a.pos.distanceTo(at) < 0.05, 'he stands still');
  assert.equal(s.shots.length, 0);
  assert.equal(s.log.length, before);
  const hit = s.enemies.raycast(new THREE.Vector3(0, 1.1, 0), new THREE.Vector3(0, 0, -1), 60, 1);
  assert.equal(hit?.enemy, a);
  assert.ok(s.run(6, () => s.shots.length > 0), 'then he picks the fight up again');
});

test('killed, switched off or reset mid telegraph he leaves nothing behind', () => {
  for (const end of [(s) => s.get('a').hit(null, null, 500), (s) => s.enemies.killAll(), (s) => s.enemies.deactivateGroup('g'), (s) => s.enemies.resetGroup('g'), (s) => { s.player.dead = true; s.run(DT); }]) {
    const s = setup([trooper('a', 0, -10)]);
    assert.ok(s.telegraph());
    end(s);
    assert.deepEqual(s.enemies.tetherGhosts.getState().ghosts, []);
    assert.deepEqual(s.names(), ['tetherTelegraph', 'tetherCancel']);
    assert.deepEqual(s.sounds.at(-1), ['stop']);
    s.run(0.6);
    assert.equal(s.get('a').timeline, 1);
    assert.ok(!s.names().includes('tetherArrive'));
  }
});

test('a reset puts him back in the era and place of his spec', () => {
  const s = setup([trooper('a', 3, -12)]);
  s.telegraph();
  s.run(3, () => s.get('a').timeline === 0);
  s.run(1);
  s.enemies.activateGroup('g');
  const a = s.get('a');
  assert.deepEqual([a.timeline, a.layer, a.pos.x, a.pos.z, a.getState().tether.crossings], [1, LAYER_NOW, 3, -12, 0]);
  a.group.traverse((o) => assert.ok(o.layers.isEnabled(LAYER_NOW) && !o.layers.isEnabled(LAYER_THEN)));
});

test('armFirstCrossing: one long telegraph on its own, then the usual two at a time', () => {
  const s = setup([trooper('a', -6, -12), trooper('b', 0, -14), trooper('c', 6, -12), trooper('d', 4, -6)]);
  s.enemies.armFirstCrossing();
  for (const e of s.enemies.enemies) e.alertToward(s.player.pos);
  s.era = 0;
  let most = 0;
  let duringFirst = 0;
  s.run(6, () => {
    const n = s.enemies.getList().filter((e) => e.tether.phase === 'telegraph').length;
    most = Math.max(most, n);
    if (!s.names().includes('tetherArrive')) duringFirst = Math.max(duringFirst, n);
    return false;
  });
  const starts = s.log.filter((e) => e.name === 'tetherTelegraph');
  assert.deepEqual(starts.map((e) => [e.seconds, e.first]).slice(0, 2), [[0.8, true], [0.4, false]]);
  assert.equal(duringFirst, 1);
  assert.ok(most <= 2);
  const here = s.enemies.enemies.filter((e) => e.timeline === 0);
  assert.equal(here.length, 4);
  for (const a of here) for (const b of here) if (a !== b) assert.ok(a.pos.distanceTo(b.pos) > 0.9);
});

test('he does not land on Holt who has run onto the spot', () => {
  const s = setup([trooper('a', 0, -13)]);
  s.telegraph();
  const { arrival } = s.get('a').getState().tether;
  s.player.pos.set(arrival.x, 0, arrival.z);
  s.run(0.7);
  assert.equal(s.get('a').timeline, 1);
  assert.ok(s.run(4, () => s.get('a').timeline === 0));
  assert.ok(s.get('a').pos.distanceTo(s.player.pos) > 2);
});

test('a soldier without a tether never leaves his era and reports none', () => {
  const s = setup([trooper('a', 0, -10, { tether: undefined, crossBounds: undefined })]);
  s.get('a').alertToward(s.player.pos);
  s.era = 0;
  s.run(8);
  assert.deepEqual([s.get('a').timeline, s.get('a').getState().tether, s.names()], [1, null, []]);
});

test('the Kestrel follows him: its arc chains to men who crossed, and only within one era', () => {
  const s = setup([trooper('a', 5, -12), trooper('b', 5, -12.1, { timeline: 0, tether: undefined, crossBounds: undefined }), trooper('c', 7, -12, { tether: undefined, crossBounds: undefined })]);
  s.telegraph();
  s.run(2, () => s.get('a').timeline === 0);
  const [a, b, c] = ['a', 'b', 'c'].map(s.get);
  b.pos.set(a.pos.x + 2, 0, a.pos.z);
  c.pos.set(a.pos.x + 0.6, 0, a.pos.z);
  const shots = [];
  const events = { emit: (name, ev) => name === 'arcShot' && shots.push(ev) };
  const weapon = createWeapon({
    player: { dead: false, canFire: true, adsBlend: 1, horizSpeed: 0, grounded: true, sprintBlend: 0 },
    cameraRig: { getAimRay: (_p, o, d) => (o.set(0, 1.1, 0), d.set(a.pos.x, 0, a.pos.z).normalize()), addRecoilKick() {}, addFireKick() {}, addShove() {} },
    getEnemies: () => s.enemies,
    getCollision: () => null,
    getTimeline: () => s.era,
    events,
  });
  weapon.unlock('arc');
  for (let t = 0; t < SWITCH_TIMES.holster + SWITCH_TIMES.draw + 0.1; t += DT) weapon.tick(DT, null);
  const health = [a, b, c].map((e) => e.health);
  weapon.fireRound();
  const lost = [a, b, c].map((e, i) => health[i] - e.health);
  assert.ok(lost[0] > 40, `${lost}`);
  assert.equal(lost[1], Math.round(lost[0] * ARC_TUNING.chain.share));
  assert.equal(lost[2], 0, 'the man next to him is still in 2650');
  assert.equal(shots[0].chained, true);
});

const guard = (id, timeline, extra = {}) => ({ id, variant: 'asf', timeline, x: 0, y: 0, z: -6, yaw: 0, bounds: BOX, ...extra });

test('with both eras active soldiers of both see and shoot him, and otherwise only those of his own', () => {
  const s = setup([guard('near', 1), guard('far', 0, { x: 4 })]);
  s.run(4);
  assert.ok(s.get('near').shotsFired > 0);
  assert.equal(s.get('far').shotsFired, 0);
  s.enemies.setActiveEras([0, 1]);
  assert.ok(s.get('far').beam.layers.isEnabled(0), 'his aim laser shows in both eras');
  s.run(4);
  assert.ok(s.get('far').shotsFired > 0);
  assert.ok(s.shots.every((e) => e.timeline === 1), 'tracers are drawn in the era Holt is in');
  s.enemies.setActiveEras(null);
  const before = s.get('far').shotsFired;
  s.run(4);
  assert.equal(s.get('far').shotsFired, before);
  assert.ok(!s.get('far').beam.layers.isEnabled(0));
});

test('a registered role brings its own numbers, thinking and answer to a hit, on a shipped soldier', () => {
  const s = setup([]);
  let ticks = 0;
  const off = s.enemies.registerRole('ram', {
    base: 'armored',
    tuning: { maxHealth: 300 },
    think(enemy, dt, world) {
      ticks += 1;
      world.face(world.player.pos.x, world.player.pos.z);
      if (world.distance > 5) world.move(world.player.pos.x, world.player.pos.z, 2.6);
      else {
        world.move(enemy.pos.x, enemy.pos.z, 0);
        if (enemy.getState().attackPhase !== 'telegraph' && enemy.shotsFired === 0) world.raise(0.45);
        else if (enemy.shotsFired === 0 && world.telegraphLeft <= 0) world.fire();
      }
      return true;
    },
    onHit: (_enemy, { damage, isHead }) => (isHead ? damage : damage / 2),
  });
  s.enemies.spawnGroup('g', [guard('r', 1, { role: 'ram', z: -10 }), guard('plain', 0)], { active: true });
  const r = s.get('r');
  assert.deepEqual([r.role, r.health, r.getState().armored], ['ram', 300, true]);
  assert.equal(s.get('plain').health, 100);
  s.run(1);
  assert.ok(r.pos.z > -8 && r.pos.z < -7, `walked 2.6 m/s: ${r.pos.z}`);
  s.run(2.5);
  assert.equal(r.shotsFired, 1);
  assert.ok(ticks > 100);
  r.hit(r.pos.clone(), new THREE.Vector3(), 40, false, null);
  assert.equal(r.health, 280);
  const { z } = r.pos;
  ticks = 0;
  r.stagger(0.5);
  s.run(0.4);
  assert.equal(ticks, 0, 'no thinking while he reels');
  assert.ok(Math.abs(r.pos.z - z) < 0.3);
  off();
  s.enemies.spawnGroup('h', [guard('late', 1, { role: 'ram' })], { active: true });
  assert.equal(s.get('late').health, 100);
});

test('a role that is downed goes down alive: no kill, no target, no fading, and he can be carried', () => {
  const s = setup([]);
  const heard = [];
  for (const name of ['enemyDowned', 'kill']) s.events.on(name, (e) => heard.push([name, e.targetId]));
  s.enemies.registerRole('colonel', { base: 'asf', downed: true });
  s.enemies.spawnGroup('g', [guard('c', 1, { role: 'colonel' })], { active: true });
  const c = s.get('c');
  const result = c.hit(c.pos.clone(), new THREE.Vector3(), 500, false, null);
  assert.deepEqual([result.hit, result.killed, c.downed, c.health], [true, false, true, 1]);
  assert.deepEqual(heard, [['enemyDowned', 'c']]);
  assert.equal(c.isHittable(), false);
  s.run(15);
  assert.ok(c.group.visible, 'he does not fade like a body');
  assert.ok(c.setPose(3, 0.5, -2, 1));
  s.run(DT);
  assert.ok(Math.abs(c.group.position.x - 3) < 1e-6);
  c.reset();
  assert.deepEqual([c.downed, c.health, c.state], [false, 100, 'IDLE']);
  assert.equal(c.setPose(0, 0, 0), false);
});
