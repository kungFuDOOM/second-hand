import test from 'node:test';
import assert from 'node:assert/strict';
import { GARRICK, createGarrickBodies, createGarrickFight, familyInLine, flankSpot } from './garrickFight.js';

const fightOf = (random = () => 0) => {
  const log = [];
  const f = createGarrickFight({ emit: (n, p) => log.push([n, p]), random });
  return { f, log, names: () => log.map(([n]) => n), run: (s) => { for (let t = 0; t < s - 1e-6; t += 0.05) f.tick(0.05); } };
};

test('phase one: over after 6 to 9 s, telegraph 0.6, back after 4, open for 1', () => {
  const g = fightOf();
  g.f.start();
  g.run(5.9);
  assert.equal(g.f.state, 'home');
  g.run(0.2);
  assert.equal(g.f.state, 'telegraph');
  assert.deepEqual(g.f.eras, [1]);
  g.run(0.6);
  assert.deepEqual([g.f.state, g.f.eras], ['away', [0]]);
  g.run(4);
  assert.deepEqual([g.f.state, g.f.eras], ['open', [1]]);
  assert.equal(g.f.hit(1, 100), 150);
  g.run(1);
  assert.equal(g.f.state, 'home');
  assert.equal(g.f.hit(1, 100), 100);
  assert.equal(g.f.hp, 650);
});

test('900 points and his tether burns out: both eras', () => {
  const g = fightOf();
  g.f.start();
  for (let i = 0; i < 9; i++) g.f.hit(1, 100);
  assert.deepEqual([g.f.phase, g.f.eras], ['two', [0, 1]]);
  assert.ok(g.names().includes('overload'));
});

const two = (broken = 0) => {
  const g = fightOf();
  g.f.start({ phase: 'two', broken });
  return g;
};
test('phase two: both halves within half a second break a plate, later does not', () => {
  const g = two();
  g.f.hit(0, 30);
  g.run(0.45);
  g.f.hit(1, 30);
  assert.equal(g.f.broken, 1);
  g.run(1);
  g.f.hit(0, 30);
  g.run(0.6);
  g.f.hit(1, 30);
  assert.equal(g.f.broken, 1);
  for (let i = 0; i < 3; i++) (g.run(1), g.f.hit(0, 10), g.f.hit(1, 10));
  assert.equal(g.f.phase, 'down');
  assert.equal(g.log.at(-1)[0], 'down');
});

test('one gun in one era gets through at a quarter, and no gun at all takes 40 s a plate', () => {
  const g = two();
  let shots = 0;
  while (g.f.phase === 'two' && shots < 2000) (g.f.hit(1, 20), g.run(0.1), (shots += 1));
  assert.ok(g.f.phase === 'down' && shots < 300, `${shots} rounds`);
  const idle = two();
  idle.run(GARRICK.crack * 4 + 1);
  assert.equal(idle.f.phase, 'down');
  assert.ok(idle.log.filter(([n]) => n === 'plate').every(([, p]) => p.how === 'crack'));
});

test('a checkpoint brings back the phase and the plates', () => {
  const g = two(2);
  assert.deepEqual(g.f.save(), { phase: 'two', hp: 0, broken: 2 });
  const h = fightOf();
  h.f.start({ hp: 400 });
  assert.deepEqual(h.f.save(), { phase: 'one', hp: 400, broken: 0 });
});

test('he never fires through the families, and lands along the path', () => {
  const holt = { x: 400, z: -2.4 };
  const lane = Array.from({ length: 40 }, (_, i) => ({ x: 370 + i * 2, z: 2.6 }));
  const bounds = { minX: 367, maxX: 461 };
  assert.ok(familyInLine({ x: 400, z: 8 }, holt, lane));
  for (const side of [-1, 1]) assert.ok(!familyInLine(flankSpot(holt, side, bounds), holt, lane));
  assert.ok(flankSpot({ x: 370, z: -2 }, -1, bounds).x > 370, 'inside the path');
});

const soldiers = (roles) => {
  const list = [0, 1].map((era) => ({
    id: `g${era}`, groupId: 'g', timeline: era, active: false, downed: false, pos: { x: 0, y: 0, z: 0 },
    setActive(on) { this.active = on; }, goDown() { this.downed = true; return true; }, setPose(x, y, z) { Object.assign(this.pos, { x, y, z }); },
  }));
  const api = { enemies: list, activateGroup: () => list.forEach((e) => (e.active = true)), deactivateGroup: () => list.forEach((e) => (e.active = false)) };
  if (roles) api.registerRole = (id, role) => ((api.role = role), () => (api.role = null));
  return api;
};
test('the bodies follow the rules, with roles and without them', () => {
  for (const roles of [true, false]) {
    const enemies = soldiers(roles);
    const hits = new Set();
    const events = { on: (n, fn) => (hits.add(fn), () => hits.delete(fn)) };
    const g = fightOf();
    const b = createGarrickBodies({ enemies, events, player: { pos: { x: 400, y: 0, z: -2 } }, fight: g.f, role: 'r', group: 'g', ids: ['g0', 'g1'], bounds: { minX: 367, maxX: 461 } });
    const shoot = (era, damage) => (roles ? assert.equal(enemies.role.onHit(enemies.enemies[era], { damage }), 0) : hits.forEach((fn) => fn({ targetId: `g${era}`, damage })));
    g.f.start();
    b.enter();
    const on = () => enemies.enemies.map((e) => e.active);
    assert.deepEqual(on(), [false, true]);
    const was = enemies.enemies[1].pos.x;
    g.run(6.7);
    b.cross(0);
    assert.deepEqual(on(), [true, false]);
    assert.ok(Math.sign(enemies.enemies[0].pos.x - 400) !== Math.sign(was - 400), 'from the other side');
    shoot(0, 900);
    b.overload();
    assert.deepEqual(on(), [true, true]);
    enemies.enemies[0].pos.x = enemies.enemies[1].pos.x + 9;
    b.tick(0.1);
    assert.ok(Math.abs(enemies.enemies[0].pos.x - enemies.enemies[1].pos.x) <= GARRICK.apart + 1e-6);
    for (let i = 0; i < 4; i++) (g.run(1), shoot(0, 10), shoot(1, 10));
    assert.equal(g.f.phase, 'down');
    b.down();
    assert.ok(enemies.enemies[1].downed && enemies.enemies[1].active && !enemies.enemies[0].active);
    b.tick(3, { dragTo: { x: 366, z: -3 } });
    b.dispose();
    assert.deepEqual(on(), [false, false]);
    assert.equal(hits.size, 0);
  }
});
