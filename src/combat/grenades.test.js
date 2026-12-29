import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SHELL_TUNING, createShells, holdOver, splashShare } from './grenades.js';
import { LAUNCHER_TUNING, SWITCH_TIMES, createWeapon } from './weapon.js';
import { hitStopSeconds, FEEL } from '../viewmodel/feelConfig.js';

const DT = 1 / 60;

/** Boxes and men for the shells to find. The launcher is in hand and the eye is at 1.6 m, looking down -z. */
function setup({ men = [[0, -14]], walls = [], pitch = 0, era = 1, extra = null } = {}) {
  const events = [];
  const world = { era };
  const soldiers = men.map(([x, z, timeline = 1], i) => ({
    id: `s${i}`, active: true, state: 'ATTACK', timeline, pos: { x, y: 0, z }, health: 100, taken: [],
    hit(point, normal, damage) {
      this.health -= damage;
      this.taken.push(damage);
      if (this.health <= 0) this.state = 'DEAD';
      return { hit: true, targetId: this.id, killed: this.health <= 0 };
    },
  }));
  const ray = new THREE.Ray();
  const box = new THREE.Box3();
  const cast = (list, o, d, max) => {
    let best = null;
    for (const [data, a, b] of list) {
      ray.set(o, d);
      box.min.set(...a);
      box.max.set(...b);
      const p = ray.intersectBox(box, new THREE.Vector3());
      const distance = p ? p.distanceTo(o) : Infinity;
      if (distance <= max && (!best || distance < best.distance)) best = { distance, point: p, normal: d.clone().negate(), data };
    }
    return best;
  };
  const floor = ['floor', [-200, -1, -200], [200, 0, 200]];
  const collision = { raycast: (o, d, max) => cast([floor, ...walls.map((w) => ['wall', ...w])], o, d, max) };
  const enemies = {
    enemies: soldiers,
    raycast(o, d, max, timeline) {
      const hit = cast(soldiers.filter((s) => s.timeline === timeline && s.state !== 'DEAD').map((s) => [s, [s.pos.x - 0.3, 0, s.pos.z - 0.3], [s.pos.x + 0.3, 1.8, s.pos.z + 0.3]]), o, d, max);
      return hit ? { ...hit, hit: true, enemy: hit.data } : null;
    },
  };
  const dir = new THREE.Vector3(0, Math.sin(pitch), -Math.cos(pitch));
  const weapon = createWeapon({
    player: { dead: false, canFire: true, adsBlend: 1, horizSpeed: 0, grounded: true, sprintBlend: 0, pos: { x: 0, y: 0, z: 0 } },
    cameraRig: { getAimRay: (_p, o, d) => (o.set(0, 1.6, 0), d.copy(dir)), addRecoilKick() {}, addFireKick() {}, addShove() {}, addViewPunch() {} },
    getEnemies: () => enemies,
    getCollision: () => collision,
    getTimeline: () => world.era,
    events: { emit: (name, ev) => events.push({ name, ...ev }) },
  });
  if (extra) weapon.setExtraTargets(extra);
  const run = (seconds, cmd = null) => { for (let i = 0; i < Math.round(seconds / DT); i++) weapon.tick(DT, i === 0 ? cmd : null); };
  weapon.unlock('launcher');
  run(SWITCH_TIMES.holster + SWITCH_TIMES.draw + 0.05);
  const fire = (wait = 2) => run(wait, { firePressed: true });
  const bursts = () => events.filter((e) => e.name === 'grenadeBurst');
  return { weapon, soldiers, events, run, fire, bursts, world };
}

test('the Breach-40 comes loaded, holds six and fires one a press', () => {
  const { weapon, run } = setup();
  assert.deepEqual([weapon.active, weapon.name, weapon.ammo, weapon.reserve], ['launcher', 'Breach-40', 6, LAUNCHER_TUNING.startReserve]);
  run(1.5, { firePressed: true, fire: true });
  assert.equal(weapon.ammo, 5);
});

test('a shell takes time to get there, then kills the man it strikes', () => {
  const s = setup({ men: [[0, -20]] });
  s.run(0.1, { firePressed: true });
  assert.equal(s.soldiers[0].taken.length, 0, 'still in the air');
  assert.equal(s.weapon.getState().shellsFlying, 1);
  s.run(1);
  assert.equal(s.soldiers[0].state, 'DEAD');
  assert.equal(s.soldiers[0].taken.length, 1, 'shell and blast land as one hit');
  assert.ok(s.soldiers[0].taken[0] >= 250);
  const kill = s.events.find((e) => e.name === 'kill');
  assert.equal(kill.weapon, 'launcher');
  assert.equal(s.bursts()[0].killed, true);
});

test('the blast takes the men beside him, less the further out', () => {
  const s = setup({ men: [[0, -14], [1.6, -14], [3.6, -14], [7, -14]] });
  s.fire();
  const [direct, near, far, clear] = s.soldiers.map((m) => m.taken[0] ?? 0);
  assert.ok(direct > near && near > far && far > 0, `${direct} ${near} ${far}`);
  assert.equal(clear, 0);
});

test('a wall stops the blast, low cover does not', () => {
  const behindWall = setup({ men: [[0, -14], [2.2, -14]], walls: [[[0.9, 0, -16], [1.1, 3, -12]]] });
  behindWall.fire();
  assert.equal(behindWall.soldiers[1].taken.length, 0);
  const behindDesk = setup({ men: [[0, -14], [2.2, -14]], walls: [[[0.9, 0, -16], [1.1, 1.0, -12]]] });
  behindDesk.fire();
  assert.equal(behindDesk.soldiers[1].taken.length, 1);
});

test('it falls: level fire is short of the horizon, and the ladder in the sight is right', () => {
  for (const range of [20, 35]) {
    const s = setup({ men: [], pitch: holdOver(range) });
    s.fire(3);
    const [b] = s.bursts();
    // Fired from eye height, so it carries a little past where it crosses the sight line.
    const eye = 1.6;
    const t = range / (SHELL_TUNING.speed * Math.cos(holdOver(range)));
    const y = eye + SHELL_TUNING.speed * Math.sin(holdOver(range)) * t - 0.5 * SHELL_TUNING.gravity * t * t;
    assert.ok(Math.abs(y - eye) < 0.05, `${range}: ${y}`);
    assert.ok(-b.pos.z > range && -b.pos.z < range + 28);
  }
});

test('a shell stays in the era it was fired in', () => {
  const s = setup({ men: [[0, -20, 1], [0, -20, 0]] });
  s.run(0.1, { firePressed: true });
  s.world.era = 0;
  s.run(1);
  assert.equal(s.soldiers[0].state, 'DEAD');
  assert.equal(s.soldiers[1].taken.length, 0);
  assert.equal(s.bursts()[0].seen, false);
  assert.equal(hitStopSeconds('grenadeBurst', s.bursts()[0]), 0, 'nothing stops for a blast nobody sees');
});

test('it hits machines a level puts in its way, with the shell and with the blast', () => {
  const machine = { id: 'v', pos: { x: 0, y: 0, z: -18 }, taken: 0, hit(_p, _n, damage) { this.taken += damage; return { hit: true, targetId: 'v', killed: false }; } };
  const splash = [];
  const extra = {
    raycast: (o, d, max) => {
      const k = (-17 - o.z) / d.z;
      return k >= 0 && k <= max ? { distance: k, point: o.clone().addScaledVector(d, k), normal: new THREE.Vector3(0, 0, 1), enemy: machine } : null;
    },
    applySplash: (pos, radius, damage) => (splash.push({ z: pos.z, radius, damage }), 1),
  };
  const s = setup({ men: [], extra });
  s.fire();
  assert.ok(machine.taken >= 160);
  assert.equal(splash.length, 1);
  assert.ok(Math.abs(splash[0].z + 17) < 0.3);
  assert.equal(hitStopSeconds('grenadeBurst', s.bursts()[0]), FEEL.hitStop.blast);
});

test('rifles hit those machines too', () => {
  const machine = { id: 'v', pos: { x: 0, y: 0, z: -18 }, taken: 0, hit(_p, _n, damage) { this.taken += damage; return { hit: true, targetId: 'v', killed: false }; } };
  const extra = { raycast: (o, d) => ({ distance: 17, point: o.clone().addScaledVector(d, 17), normal: new THREE.Vector3(0, 0, 1), enemy: machine }) };
  const s = setup({ men: [[0, -30]], extra });
  s.run(0.7, { weapon2Pressed: true });
  s.run(0.3, { firePressed: true });
  assert.ok(machine.taken > 20);
  assert.equal(s.soldiers[0].taken.length, 0, 'it stood in the way');
});

test('splash: all of it at the core, the rim value just inside the edge, nothing beyond', () => {
  const s = LAUNCHER_TUNING.shell;
  assert.equal(splashShare(0.5, s), 1);
  assert.ok(Math.abs(splashShare(s.radius - 1e-6, s) - s.min) < 1e-3);
  assert.equal(splashShare(s.radius, s), 0);
});

test('a shell that meets nothing goes off by itself, once, and the pool is reused', () => {
  const shells = createShells({ ...SHELL_TUNING, gravity: 0 });
  let bursts = 0;
  for (let i = 0; i < SHELL_TUNING.pool; i++) shells.launch({ origin: { x: 0, y: 5, z: 0 }, dir: { x: 1, y: 0, z: 0 }, timeline: 1, trace: () => null, burst: () => (bursts += 1) });
  for (let t = 0; t < SHELL_TUNING.life + 0.2; t += 1 / 30) shells.tick(1 / 30);
  assert.equal(bursts, SHELL_TUNING.pool);
  assert.equal(shells.flying, 0);
});
