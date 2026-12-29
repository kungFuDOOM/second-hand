import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './testHarness.js';
import { CollisionWorld } from '../world/collision.js';
import { ACTUATORS, DECK, DOORS, NOW, ORIGIN_X, PATROLS, THEN } from '../world/bulwark/layout.js';
import { CREWS, DECK_REF, ENEMY_SPECS, GROUPS } from '../world/bulwark/encounters.js';
const { BULWARK_TUNING: T, createBulwarkFight } = await import('./bulwark.js');

const DT = 1 / 60;

function setup() {
  let rnd = 11;
  const random = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  const now = new CollisionWorld('now');
  now.addBox(ORIGIN_X - 5, -1, -40, ORIGIN_X + 140, 0, 40, { id: 'floor', tag: 'floor' });
  const log = { splats: [], burn: {}, told: [], shake: 0 };
  let at = null;
  const bulwark = {
    group: new THREE.Group(), update: (w) => (at = w.pos), toWorld: (v) => v.add(at), muzzle: (v) => v.set(at.x - 14, at.y - 2, 0),
    aimAt() {}, setCharge() {}, flashJoint() {}, openCore() {}, setDead() {},
  };
  const level = { bulwark, collision: { now }, coverPoints: [], foam: { splat: (...p) => log.splats.push(p) }, setBurn: (id, k) => (log.burn[id] = k) };
  const player = { pos: new THREE.Vector3(ORIGIN_X + 60, 0, 0), vel: new THREE.Vector3(), health: 100, dead: false, applyDamage(n, why) { this.health -= n; this.last = why; } };
  const list = Object.entries(ENEMY_SPECS).filter(([g]) => CREWS.includes(g)).flatMap(([groupId, specs]) => specs.map((s) => ({
    groupId, spec: s, pos: new THREE.Vector3(s.x, s.y, s.z), active: false, state: 'IDLE',
    carry(x, y, z) { this.pos.x += x; this.pos.y += y; this.pos.z += z; }, alertToward() {},
  })));
  const enemies = { enemies: list, activateGroup(id) { for (const e of list) if (e.groupId === id) { e.active = true; e.pos.set(e.spec.x, e.spec.y, e.spec.z); } } };
  const state = { era: NOW, weapon: 'lance' };
  const fight = createBulwarkFight({
    scene: new THREE.Scene(), level, player, enemies, random, getTimeline: () => state.era, getWeapon: () => state.weapon,
    cameraRig: { addShakeTrauma: (k) => (log.shake += k), addShove() {} },
  });
  for (const e of ['joint', 'core', 'plug', 'charge', 'foamed', 'hitJackal']) fight.on(e, (...a) => log.told.push([e, ...a]));
  const run = (seconds, each = null) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      each?.();
      fight.tick(DT);
    }
  };
  return { fight, player, state, log, run, now, list, level, told: (e) => log.told.filter((x) => x[0] === e) };
}
const aimAt = (from, to) => new THREE.Vector3(to.x - from.x, to.y - from.y, to.z - from.z).normalize();

test('all six joints can be hit from the ground beside it and over the rail, and break one by one', () => {
  const { fight, told } = setup();
  fight.setup({ patrol: PATROLS.hunt });
  const w = fight.walker.pos;
  for (const a of ACTUATORS) {
    const at = fight.jointAt(a.index, new THREE.Vector3());
    for (const eye of [new THREE.Vector3(at.x, 1.65, Math.sign(a.z) * 20), new THREE.Vector3(at.x, w.y + 1.65, w.z + Math.sign(a.z) * 5.6)]) {
      const hit = fight.raycast(eye, aimAt(eye, at), 60, NOW);
      assert.equal(hit?.enemy.id, `l7-joint-${a.index}`);
      assert.equal(fight.raycast(eye, aimAt(eye, at), 60, THEN), null, 'nothing of it in 2411');
    }
    assert.equal(fight.damage(fight.joints[a.index], T.joint - 1), false);
    assert.equal(fight.damage(fight.joints[a.index], 1), true);
    assert.equal(fight.walker.legs[a.index].alive, false);
  }
  assert.deepEqual(told('joint').map((e) => e[2]), [5, 4, 3, 2, 1, 0]);
});

test('the core only takes damage once it is open', () => {
  const { fight, told } = setup();
  fight.setup({ patrol: PATROLS.core });
  const w = fight.walker.pos;
  const eye = new THREE.Vector3(w.x + 6, w.y + 1.6, 0);
  const dir = new THREE.Vector3(-1, 0, 0);
  assert.equal(fight.raycast(eye, dir, 20, NOW), null);
  fight.openCore(true);
  const hit = fight.raycast(eye, dir, 20, NOW);
  assert.equal(hit.enemy.id, 'l7-core');
  assert.equal(hit.enemy.hit(hit.point, hit.normal, T.core).killed, true);
  assert.equal(told('core').length, 1);
  assert.equal(fight.breakCore(), false, 'once');
});

test('only the lance finds the sealant on a door', () => {
  const { fight, state, told, log } = setup();
  fight.setup({ patrol: PATROLS.arrive });
  const d = DOORS[0];
  const eye = new THREE.Vector3(d.x, d.y + 1.6, d.z + d.out * 6);
  const dir = new THREE.Vector3(0, 0, -d.out);
  state.weapon = 'smg';
  assert.equal(fight.raycast(eye, dir, 20, NOW), null);
  state.weapon = 'lance';
  const hit = fight.raycast(eye, dir, 20, NOW);
  assert.equal(hit.enemy.id, `l7-plug-${d.id}`);
  hit.enemy.hit(hit.point, hit.normal, T.plug / 2);
  assert.equal(log.burn[d.id], 0.5);
  hit.enemy.hit(hit.point, hit.normal, T.plug);
  assert.deepEqual(told('plug'), [['plug', d.id]]);
  assert.equal(fight.raycast(eye, dir, 20, NOW), null, 'gone');
});

test('the deck carries the player, the crew and their cover, and he leaves it with its speed', () => {
  const { fight, player, run, list, level } = setup();
  fight.setup({ patrol: PATROLS.deck });
  const w = fight.walker.pos;
  player.pos.set(w.x + 5, w.y, 4);
  fight.boardCrew(GROUPS.crewA, ENEMY_SPECS[GROUPS.crewA]);
  const rel = () => [player.pos, ...list.filter((e) => e.active).map((e) => e.pos), level.coverPoints[0]].map((p) => [p.x - w.x, p.y - w.y, p.z - w.z]);
  const [before, x0] = [rel(), w.x];
  const spec = ENEMY_SPECS[GROUPS.crewA][0];
  assert.ok(Math.abs(list[0].pos.x - w.x - (spec.x - DECK_REF.x)) < 1e-6, 'aboard where the plan has him, wherever the deck is');
  run(4);
  assert.ok(Math.abs(w.x - x0) > 1, 'it walked');
  rel().forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - before[i][k]) < 1e-6)));
  assert.ok(Math.abs(spec.bounds.minX - w.x - (-8.6)) < 1e-6, 'their bounds went with it');
  assert.equal(fight.riding, true);
  player.vel.set(0, 0, 0);
  const vx = fight.walker.velocity.x;
  player.pos.z = DECK.halfZ + 3;
  run(DT);
  assert.equal(fight.riding, false);
  assert.ok(Math.abs(player.vel.x - fight.walker.velocity.x) < 0.2 && Math.sign(player.vel.x) === Math.sign(vx || -1));
});

test('the cannon says where it will land: who stands still is hit, who leaves the ring is not, and 2411 is safe', () => {
  const still = setup();
  still.fight.setup({ patrol: PATROLS.hunt, cannon: true });
  still.player.pos.set(ORIGIN_X + 60, 0, 0);
  let ring = 0;
  still.run(9, () => (ring += still.fight.charging ? DT : 0));
  assert.ok(ring > 1.3, 'more than a second of warning');
  assert.equal(still.log.splats.length, 1);
  assert.ok(still.player.health < 70 && still.player.health > 40, `${still.player.health}`);

  const quick = setup();
  quick.fight.setup({ patrol: PATROLS.hunt, cannon: true });
  quick.player.pos.set(ORIGIN_X + 60, 0, 0);
  quick.run(9, () => {
    // Runs once the ring stops following him.
    if (quick.fight.charging || quick.fight.ringAt) quick.player.pos.z += 6 * DT;
  });
  assert.equal(quick.player.health, 100);

  const away = setup();
  away.fight.setup({ patrol: PATROLS.hunt, cannon: true });
  away.state.era = THEN;
  away.run(12);
  assert.equal(away.log.splats.length + away.told('charge').length, 0);
});

test('the fall ends on the ground with the deck still under him, and clearing takes its boxes out of the world', () => {
  const { fight, player, run, now } = setup();
  const boxes = now.boxes.length;
  fight.setup({ patrol: PATROLS.core, dead: [0, 1, 2, 3, 4, 5], open: true });
  const w = fight.walker.pos;
  player.pos.set(w.x + 8, w.y, 0);
  fight.breakCore();
  fight.fall();
  const y0 = w.y;
  let t = 0;
  while (fight.walker.state !== 'down' && t < 12) (run(0.25), (t += 0.25));
  assert.ok(t > 5 && t < 9, `${t}`);
  assert.ok(w.y < y0 - 6 && Math.abs(player.pos.y - w.y) < 0.01);
  fight.clear();
  assert.equal(now.boxes.length, boxes);
  assert.equal(fight.present, false);
});
