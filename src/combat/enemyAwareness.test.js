import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './testHarness.js';
import { CollisionWorld } from '../world/collision.js';
import { GROUPS as GUARDS, ENEMY_SPECS as L5 } from '../world/recovery/encounters.js';
import { buildRecoveryWorlds } from './testHarness.js';

const { createEnemies } = await import('./enemies.js');
const DT = 1 / 60;
const YARD = Object.freeze({ minX: -60, maxX: 60, minZ: -60, maxZ: 60 });
const man = (id, x, z, extra = {}) => ({ id, variant: 'asf', timeline: 1, x, y: 0, z, yaw: 0, bounds: YARD, coverInBounds: true, ...extra });

/** Open ground in both eras, Holt at the origin. `yaw` 0 faces +Z, so a man at z < 0 looks at him and one at z > 0 away. */
function field(specs, { now = null, coverPoints = [], era = 1, level = null } = {}) {
  const worlds = level?.collision ?? { now: now ?? new CollisionWorld('now'), then: new CollisionWorld('then') };
  if (!level) for (const w of [worlds.now, worlds.then]) w.addBox(-90, -1, -90, 90, 0, 90);
  const player = { pos: new THREE.Vector3(), yaw: 0, dead: false, horizSpeed: 0, targetEyeHeight: 1.64, hits: 0, applyDamage() { this.hits += 1; } };
  const enemies = createEnemies({ scene: new THREE.Scene(), getLevel: () => ({ collision: worlds, coverPoints }), player, specs: [] });
  enemies.spawnGroup('g', specs, { active: true });
  const f = { enemies, player, worlds, era, get: (id) => enemies.enemies.find((e) => e.id === id) };
  f.run = (seconds, until = () => false) => {
    for (let t = 0; t < seconds; t += DT) {
      enemies.tick(DT, f.era);
      if (until()) return t;
    }
    return null;
  };
  return f;
}
/** THE rule: in range, in the open, in his era, and he has fired within `seconds`. */
function mustFire(f, id, seconds, why) {
  const at = f.run(seconds, () => f.get(id).shotsFired > 0);
  assert.notEqual(at, null, `${why}: ${id} never fired in ${seconds} s, still ${f.get(id).state}`);
  return at;
}

test('nobody in range and in sight stays idle, whichever way he was facing', () => {
  for (const distance of [3, 8, 15, 22, 30, 37]) {
    for (let side = 0; side < 8; side++) {
      const a = (side / 8) * Math.PI * 2;
      const f = field([man('a', Math.sin(a) * distance, Math.cos(a) * distance)]);
      mustFire(f, 'a', 7.5, `${distance} m, side ${side}`);
    }
  }
});

test('coming up behind him still buys a moment, more of it from far off', () => {
  const seen = (z) => {
    const f = field([man('a', 0, z)]);
    return f.run(5, () => f.get('a').state !== 'IDLE');
  };
  assert.ok(seen(-10) < 0.05, 'in front he is seen at once');
  assert.ok(seen(6) > 0.3 && seen(30) > seen(6) + 0.5);
});

test('a man held back by the edge of his ground fires from there', () => {
  const ledge = { minX: -4, maxX: 4, minZ: -34, maxZ: -28 };
  const f = field([man('a', 0, -32, { bounds: ledge })]);
  mustFire(f, 'a', 5, 'on a ledge 28 m off');
  assert.ok(f.get('a').pos.z <= ledge.maxZ);
});

test('only the top of his head over cover is enough, since he can shoot from there', () => {
  const now = new CollisionWorld('now');
  now.addBox(-3, 0, -1.2, 3, 1.5, -0.8);
  mustFire(field([man('a', 0, -14)], { now }), 'a', 6, 'behind a 1.5 m wall');
});

test('a full wall hides Holt, but a shot is heard through it and the squad is told', () => {
  const now = new CollisionWorld('now');
  now.addBox(-50, 0, -6, 50, 6, -5);
  const f = field([man('a', -4, -14), man('far', 0, -50)], { now });
  f.run(3);
  assert.equal(f.get('a').state, 'IDLE');
  f.enemies.hearShot(f.player.pos, 1);
  f.run(1);
  assert.notEqual(f.get('a').state, 'IDLE');
  assert.equal(f.get('far').state, 'IDLE', 'out of earshot');
  f.enemies.hearShot(f.player.pos, 0);
});

test('a hit on one man, or his death, wakes the squad around him', () => {
  for (const damage of [20, 500]) {
    const now = new CollisionWorld('now');
    now.addBox(-50, 0, -6, 50, 6, -5);
    const f = field([man('a', -4, -14), man('b', 6, -18), man('other', 5, -16)].map((s) => s), { now });
    f.enemies.spawnGroup('elsewhere', [man('c', 0, -20)], { active: true });
    f.get('a').hit({ x: -4, y: 1.2, z: -14 }, null, damage, false, f.player.pos);
    f.run(1.5);
    for (const id of ['b', 'other']) assert.notEqual(f.get(id).state, 'IDLE', `${id} after ${damage}`);
    assert.equal(f.get('c').state, 'IDLE', 'another group keeps its own counsel');
  }
});

test('he does not run on the spot for cover he cannot get to', () => {
  const now = new CollisionWorld('now');
  now.addBox(-20, 0, -13.2, 20, 1.1, -12.8); // waist high: he sees over it and cannot cross it
  const f = field([man('a', 0, -10)], { now, coverPoints: [{ x: 0, y: 0, z: -16, timeline: 1 }] });
  now.addBox(-1, 0, -15.4, 1, 3, -15.2);
  f.run(1);
  f.get('a').hit({ x: 0, y: 1.2, z: -10 }, null, 60, false, f.player.pos);
  const before = f.get('a').shotsFired;
  assert.notEqual(f.run(7, () => f.get('a').shotsFired > before), null, `still ${f.get('a').state}`);
});

test('shifting away and back does not leave him standing: he picks Holt up again', () => {
  const f = field([man('a', 0, -12)]);
  mustFire(f, 'a', 5, 'first contact');
  f.era = 0;
  f.run(8); // longer than he remembers
  const before = f.get('a').shotsFired;
  f.era = 1;
  f.player.pos.set(9, 0, -24); // behind him
  assert.notEqual(f.run(4, () => f.get('a').shotsFired > before), null, `still ${f.get('a').state}`);
});

test('having lost Holt he works his own ground instead of freezing', () => {
  const now = new CollisionWorld('now');
  const f = field([man('a', 0, -12, { bounds: { minX: -8, maxX: 8, minZ: -18, maxZ: -8 } })], { now });
  mustFire(f, 'a', 5, 'first contact');
  f.player.pos.set(0, 0, 80);
  f.run(6);
  const a = f.get('a');
  const from = a.pos.clone();
  let moved = 0;
  f.run(8, () => ((moved = Math.max(moved, a.pos.distanceTo(from))), false));
  assert.ok(moved > 1, `moved ${moved}`);
  assert.ok(Math.abs(a.pos.x) <= 8 && a.pos.z >= -18 && a.pos.z <= -8);
});

test('level 5 as it is built: every guard of its first fights answers Holt from anywhere he can be seen', async () => {
  const level = await buildRecoveryWorlds();
  let tried = 0;
  for (const spec of [...L5[GUARDS.guards], ...L5[GUARDS.cellsA]]) {
    const world = spec.timeline === 1 ? level.collision.now : level.collision.then;
    const eye = new THREE.Vector3(spec.x, spec.y + 1.56, spec.z);
    for (let side = 0; side < 8; side++) {
      const x = spec.x + Math.sin((side / 8) * Math.PI * 2) * 9;
      const z = spec.z + Math.cos((side / 8) * Math.PI * 2) * 9;
      const y = world.floorAt(x, z, spec.y + 0.3, 0.38, 8);
      if (!(y > spec.y - 7) || world.testOverlap(x, y + 0.02, z, 0.4, 1.8)) continue;
      const dir = new THREE.Vector3(x, y + 1.64, z).sub(eye);
      const reach = dir.length();
      if (world.raycast(eye, dir.normalize(), reach - 0.35)) continue;
      const f = field([{ ...spec, tether: undefined, crossBounds: undefined }], { level, era: spec.timeline });
      f.player.pos.set(x, y, z);
      mustFire(f, spec.id, 9, `side ${side}`);
      tried += 1;
    }
  }
  assert.ok(tried > 15, `${tried} places tried`);
});
