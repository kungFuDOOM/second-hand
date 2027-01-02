import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildLevelWorlds } from './testHarness.js';
import { CollisionWorld } from '../world/collision.js';
import { ENEMY_SPECS as L2, GROUPS } from '../world/scrubber/layout.js';

const { createEnemies, ENEMY_TUNING } = await import(process.env.ENEMIES_MODULE ?? './enemies.js');
const DT = 1 / 60;

let dice = 1;
Math.random = () => (dice = (dice * 16807) % 2147483647) / 2147483647;
test.beforeEach(() => (dice = 7919)); // the same fights every run
const YARD = Object.freeze({ minX: -60, maxX: 60, minZ: -60, maxZ: 60 });
const man = (extra = {}) => ({ id: 'a', variant: 'asf', timeline: 1, x: 0, y: 0, z: 14, yaw: 0, bounds: YARD, coverInBounds: true, ...extra });

function field(specs, { level = null, holt = [0, 0, 0], floorY = 0, era = 1, seconds = 0 } = {}) {
  const worlds = level?.collision ?? { now: new CollisionWorld('now'), then: new CollisionWorld('then') };
  if (!level) for (const w of [worlds.now, worlds.then]) w.addBox(-90, floorY - 1, -90, 90, floorY, 90);
  const player = { pos: new THREE.Vector3(...holt), yaw: 0, dead: false, horizSpeed: 0, targetEyeHeight: 1.64, applyDamage() {} };
  const enemies = createEnemies({ scene: new THREE.Scene(), getLevel: () => ({ collision: worlds, coverPoints: level?.coverPoints ?? [] }), player, specs: [] });
  enemies.spawnGroup('g', specs, { active: true });
  const f = { enemies, player, worlds, get: (id) => enemies.enemies.find((e) => e.id === id) };
  f.run = (time, each = () => false) => {
    for (let t = 0; t < time; t += DT) {
      enemies.tick(DT, era);
      if (each(t)) return t;
    }
    return null;
  };
  f.shoot = (id, damage = 24) => {
    const e = f.get(id);
    return e.hit({ x: e.pos.x, y: e.pos.y + 1.2, z: e.pos.z }, null, damage, false, player.pos);
  };
  f.facing = (id) => {
    const e = f.get(id);
    const a = Math.atan2(player.pos.x - e.pos.x, player.pos.z - e.pos.z) - e.getState().yaw;
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  };
  f.run(seconds);
  return f;
}

/** THE rule: one hit, and he is alert at once, turns on Holt and fires back. */
function mustAnswer(f, id, why) {
  f.shoot(id);
  assert.ok(['ALERT', 'ATTACK', 'COVER'].includes(f.get(id).state), `${why}: ${f.get(id).state} right after the hit`);
  const turned = f.run(1.2, () => f.facing(id) < 0.35);
  assert.notEqual(turned, null, `${why}: never turned, off by ${f.facing(id)}`);
  const before = f.get(id).shotsFired;
  assert.notEqual(f.run(3.5, () => f.get(id).shotsFired > before), null, `${why}: never fired back, ${f.get(id).state}`);
}

test('a hit answers itself whatever he was doing', () => {
  const up = { y: 3 };
  const jammed = { ...up, route: [{ x: 0, z: 30 }] };
  const cases = {
    'back turned': [man()],
    'on patrol': [man({ patrol: [{ x: 0, z: 14 }, { x: 0, z: 30 }] })],
    'out of sight range': [man({ z: 75, bounds: undefined })],
    'walking his scripted way in': [man(jammed), { floorY: 3, holt: [0, 3, 0] }],
  };
  for (const [why, [spec, options]] of Object.entries(cases)) mustAnswer(field([spec], { ...options, seconds: 0.2 }), 'a', why);
});

test('a man jammed against a crate on his scripted way in does not run on the spot while he is shot', () => {
  const f = field([man({ y: 3, route: [{ x: 0, z: 30 }] })], { floorY: 3, holt: [0, 3, 0] });
  f.worlds.now.addBox(-4, 3, 16, 4, 4, 17);
  f.run(0.8);
  mustAnswer(f, 'a', 'jammed');
});

test('men falling back turn and fire when shot, then go on falling back', () => {
  const f = field([man()], { seconds: 0.2 });
  f.get('a').orderRetreat([[0, 50]]);
  f.run(0.5);
  assert.equal(f.get('a').shotsFired, 0);
  mustAnswer(f, 'a', 'falling back');
  f.run(ENEMY_TUNING.provokedSeconds);
  const z = f.get('a').pos.z;
  f.run(2);
  assert.ok(f.get('a').pos.z > z + 4, 'he goes on with the order');
});

test('the hit shows: caught out he is thrown harder than a man who is already fighting', () => {
  const thrown = (prepare) => {
    const f = field([man()], { seconds: 0.1 });
    prepare(f);
    f.shoot('a', 5);
    f.run(0.1);
    return f.get('a').getState().flinch;
  };
  const surprised = thrown(() => {});
  const fighting = thrown((f) => {
    f.enemies.activateGroup('g', { alertPlayer: true });
    f.run(0.6);
  });
  assert.ok(fighting > 0.1 && surprised > fighting * 1.2, `${surprised} against ${fighting}`);
});

test('the clip: the last man of the level 2 intake, shot from behind on the side deck', async () => {
  const level = await buildLevelWorlds('scrubber');
  const spec = L2[GROUPS.intakeB].find((s) => s.id === 'l2-ib2');
  const f = field([spec], { level, holt: [spec.x + 1.5, 0, spec.z], seconds: 0 });
  mustAnswer(f, 'l2-ib2', 'level 2 intake');
});

test('level 2 in both eras: soldiers change places between bursts instead of standing like turrets', async () => {
  const level = await buildLevelWorlds('scrubber');
  for (const [group, holt] of [[GROUPS.galleryThen, [436, 0, 0]], [GROUPS.coreB, [474, 0, 0]], [GROUPS.intakeA, [412, 0, 0]]]) {
    const era = group === GROUPS.intakeA ? 1 : 0;
    const specs = L2[group].filter((s) => s.timeline === era);
    const f = field(specs, { level, era, holt, seconds: 4 });
    const last = new Map(specs.map((s) => [s.id, f.get(s.id).pos.clone()]));
    const walked = new Map(specs.map((s) => [s.id, 0]));
    let covered = 0;
    f.run(25, () => {
      for (const s of specs) {
        const { pos } = f.get(s.id);
        walked.set(s.id, walked.get(s.id) + pos.distanceTo(last.get(s.id)));
        last.get(s.id).copy(pos);
        if (f.get(s.id).state === 'COVER' && !f.get(s.id).destination) covered += DT;
        assert.ok(pos.y > s.y - 0.5, `${s.id} fell`);
      }
    });
    if (group === GROUPS.galleryThen) assert.ok(covered > 1, `turbine hall: ${covered.toFixed(1)} s in cover`);
    for (const s of specs) {
      assert.ok(f.get(s.id).shotsFired > 0, `${s.id} fired`);
      if (s.role !== 'marksman') assert.ok(walked.get(s.id) > 24, `${s.id} walked ${walked.get(s.id).toFixed(1)} m`);
    }
  }
});

test('a crate nobody marked as cover is used, and left again once Holt has come round it', () => {
  const f = field([man({ z: 16 })], {});
  f.worlds.now.addBox(-1.5, 0, 12, 1.5, 1.2, 13);
  const inCover = () => f.get('a').state === 'COVER' && !f.get('a').destination;
  assert.notEqual(f.run(40, inCover), null, 'never took cover');
  const spot = f.get('a').pos.clone();
  assert.ok(spot.z > 13, `behind the crate, seen from Holt: ${spot.z}`);
  f.player.pos.set(spot.x + 12, 0, spot.z + 1); // flanked
  const before = f.get('a').shotsFired;
  assert.notEqual(f.run(3, () => f.get('a').pos.distanceTo(spot) > 1), null, 'stayed where he was flanked');
  assert.notEqual(f.run(6, () => f.get('a').shotsFired > before), null, 'never fired again');
});
