import test from 'node:test';
import assert from 'node:assert/strict';
import { BREACHER, createBreacher, familyBehind, registerBreacherRoles } from './breacher.js';

const DT = 1 / 60;
/** Runs the clock and lists [what, when] each time it does something new. */
function watch(b, seconds, view = { distance: 6, sees: true }) {
  const out = [];
  for (let i = 0, t = 0; t < seconds; i++, t = i * DT) {
    const act = b.step(DT, typeof view === 'function' ? view(t) : view);
    if (act !== 'hold' && act !== 'wait') out.push([act, t]);
  }
  return out;
}
const at = (list, what) => list.filter(([a]) => a === what).map(([, t]) => t);

test('walks in to 7 m and does not start again before the gap is wide', () => {
  const b = createBreacher();
  assert.equal(b.step(DT, { distance: 20, sees: true }), 'walk');
  assert.equal(b.step(DT, { distance: 7.1, sees: true }), 'walk');
  assert.equal(b.step(DT, { distance: 6.9, sees: true }), 'raise');
  watch(b, 0.6);
  assert.notEqual(b.step(DT, { distance: 8, sees: true }), 'walk', 'a step back does not make him dance');
  watch(b, 1.5);
  assert.equal(createBreacher().step(DT, { distance: BREACHER.resume + 1, sees: true }), 'walk');
});

test('raises the barrel for 0.45 s before every shot, and fires every 1.3 s', () => {
  const b = createBreacher();
  const log = watch(b, 7);
  const [raises, shots] = [at(log, 'raise'), at(log, 'fire')];
  assert.ok(shots.length >= 5 && b.shots === shots.length);
  shots.forEach((t, i) => assert.ok(Math.abs(t - raises[i] - BREACHER.raise) < 2.5 * DT, `shot ${i} after ${t - raises[i]} s`));
  for (let i = 1; i < shots.length; i++) assert.ok(Math.abs(shots[i] - shots[i - 1] - BREACHER.every) < 3.5 * DT, `${shots[i] - shots[i - 1]} s apart`);
});

test('the timing does not depend on the frame rate', () => {
  for (const dt of [1 / 30, 1 / 120]) {
    const b = createBreacher();
    for (let t = 0; t < 10; t += dt) b.step(dt, { distance: 5, sees: true });
    assert.ok(b.shots >= 7 && b.shots <= 8, `${b.shots} shots at ${dt}`);
  }
});

test('a broken link costs him the shot', () => {
  const b = createBreacher();
  watch(b, 0.3);
  assert.equal(b.phase, 'raise');
  b.stagger();
  const shots = at(watch(b, 3), 'fire');
  assert.ok(shots[0] >= BREACHER.every - 3 * DT, `fires ${shots[0]} s after it`);
});

test('behind cover early in the raise he looks for Holt, late in it he fires', () => {
  const early = createBreacher();
  watch(early, 0.1);
  assert.equal(early.step(DT, { distance: 6, sees: false }), 'search');
  const late = createBreacher();
  watch(late, 0.35);
  assert.equal(at(watch(late, 0.3, { distance: 6, sees: false }), 'fire').length, 1);
});

test('a family behind Holt is seen, one beside or in front of him is not', () => {
  const soldier = { x: 20, z: 0 };
  const holt = { x: 10, z: 0 };
  const sees = (x, z) => familyBehind(soldier, holt, [{ x, z }]);
  assert.ok(sees(4, 0) && sees(0, 1.2) && sees(2, -4));
  assert.ok(!sees(16, 0) && !sees(30, 0) && !sees(4, 12) && !sees(-30, 0));
  assert.ok(!familyBehind(soldier, holt, []) && !familyBehind(soldier, soldier, [{ x: 0, z: 0 }]));
});

function roles(families = () => []) {
  const defs = {};
  const log = { off: 0, held: 0 };
  const enemies = { registerRole: (id, def) => ((defs[id] = def), () => (log.off += 1)) };
  const off = registerBreacherRoles(enemies, { breacher: 'b', line: 'l', families, onHold: () => (log.held += 1) });
  return { defs, log, off };
}
function world(distance, extra = {}) {
  const log = { fired: 0, raised: 0, moves: [] };
  return {
    log, memory: 1, sees: true, distance, player: { pos: { x: 0, z: 0 } }, lastKnown: { x: 0, z: 0 },
    face() {}, raise: () => (log.raised += 1), fire: () => (log.fired += 1), move: (x, z, speed) => log.moves.push([x, z, speed]), ...extra,
  };
}

test('the breacher role walks at 2.6 m/s and fires a whole shell', () => {
  const { defs, off, log } = roles();
  const enemy = { pos: { x: 20, z: 0 } };
  const far = world(20);
  assert.equal(defs.b.think(enemy, DT, far), true);
  assert.deepEqual(far.log.moves, [[0, 0, 2.6]]);
  const near = world(6);
  for (let i = 0; i < 40; i++) defs.b.think(enemy, DT, near);
  assert.deepEqual([near.log.raised, near.log.fired], [1, BREACHER.pellets]);
  assert.equal(defs.b.think(enemy, DT, world(6, { sees: false, memory: 0 })), false);
  off();
  assert.equal(log.off, 2);
});

test('a line soldier holds his fire and moves while a family is behind Holt', () => {
  let people = [{ x: -4, z: 0 }];
  const { defs, log } = roles(() => people);
  const enemy = { pos: { x: 15, z: 0 } };
  const w = world(15);
  assert.equal(defs.l.think(enemy, DT, w), true);
  assert.ok(w.log.fired === 0 && w.log.moves.length === 1 && log.held === 1);
  people = [];
  for (let i = 0; i < 40; i++) defs.l.think(enemy, DT, w);
  assert.equal(defs.l.think(enemy, DT, w), false, 'then he is an ordinary soldier again');
});

test('without roles in this build nothing is registered', () => {
  assert.equal(registerBreacherRoles({}, { breacher: 'b', line: 'l' }), null);
});
