import test from 'node:test';
import assert from 'node:assert/strict';
import palisade, { SUPPRESSION, createSuppression, missDistance } from './palisade.js';

const origin = { x: 0, y: 1.1, z: 0 };
const dir = { x: 1, y: 0, z: 0 };
const man = (x, z, extra = {}) => ({ active: true, state: 'COMBAT', timeline: 1, pos: { x, y: 0, z }, downs: [], stagger(s) { this.downs.push(s); }, ...extra });
const burst = (enemies, n, { eras = [1], range } = {}) => {
  const s = createSuppression();
  let down = 0;
  for (let i = 0; i < n; i++) {
    s.tick(0.1);
    down += s.round({ origin, dir, enemies, eras, range });
  }
  return down;
};

test('the numbers are those of the brief', () => {
  const t = palisade.tuning;
  assert.deepEqual([t.damage, t.headDamage, t.magSize, t.maxReserve, t.startReserve, t.fireInterval, t.auto], [30, 60, 120, 360, 240, 0.1, true]);
  assert.deepEqual(palisade.reloadSeconds, { tac: 4.2, empty: 4.2 });
});

test('four rounds close by put a man down for 1.5 s, three do not', () => {
  const e = man(20, 1);
  assert.equal(burst([e], 3), 0);
  assert.equal(burst([e], 4), 1);
  assert.deepEqual(e.downs, [SUPPRESSION.hold]);
});

test('he is not put down again while he is down, and plate only slows', () => {
  const [a, b] = [man(20, 0.5), man(22, -0.5, { armored: true })];
  burst([a, b], 12);
  assert.equal(a.downs.length, 1);
  assert.ok(b.downs.length >= 1 && b.downs.every((s) => s === SUPPRESSION.heavy));
});

test('not those wide of it, behind the gun, past the wall, in the other era, or the Colonel', () => {
  const list = [man(20, 1.4), man(-5, 0), man(20, 0, { timeline: 0 }), man(20, 0, { role: 'l10-garrick' }), man(20, 0, { state: 'DEAD' }), man(40, 0)];
  assert.equal(burst(list, 20, { range: 30 }), 0);
  assert.equal(burst([list[2]], 5, { eras: [1, 0] }), 1, 'both eras while both are open');
  assert.equal(missDistance(origin, dir, { x: -3, y: 0, z: 0 }), Infinity);
});

test('a pause in the fire is a new start', () => {
  const e = man(15, 0);
  const s = createSuppression();
  for (let i = 0; i < 6; i++) {
    s.tick(i === 3 ? 1 : 0.1);
    s.round({ origin, dir, enemies: [e], eras: [1] });
  }
  assert.equal(e.downs.length, 0);
});

test('the behaviour fires with what weapon.js hands over', () => {
  const e = man(0, -12);
  const ctx = { player: { pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 }, enemies: { enemies: [e] }, eras: [1], ray: null };
  for (let i = 0; i < 5; i++) (palisade.behaviour.onTick(ctx, 0.1), palisade.behaviour.onFire(ctx));
  assert.equal(e.downs.length, 1);
});
