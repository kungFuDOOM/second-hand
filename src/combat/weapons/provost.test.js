import test from 'node:test';
import assert from 'node:assert/strict';
import provost from './provost.js';
import { damageFalloff, WEAPON_ORDER } from '../arsenal.js';

const { tuning: t, behaviour: b } = provost;

test('the Provost-11 is slot 9 and has the numbers of an officer\'s sidearm', () => {
  assert.equal(WEAPON_ORDER.indexOf('provost'), 8);
  assert.deepEqual([t.auto, t.fireInterval, t.fireBufferSeconds, t.damage, t.headDamage, t.magSize, t.maxReserve], [false, 0.32, 0.25, 62, 150, 8, 56]);
  assert.deepEqual(provost.reloadSeconds, { tac: 2.0, empty: 2.5 });
  assert.equal(damageFalloff(25, t), 1);
  assert.ok(damageFalloff(60, t) >= 0.6 && damageFalloff(60, t) < 0.85);
  assert.ok(t.dropAmount >= 6, 'what the fallen leave is worth picking up');
});

test('aimed and at rest there is no spread left in the cone', () => {
  assert.equal(t.hipSpreadBase * t.adsSpreadModifier, 0);
  assert.ok(t.hipSpreadBase > 0);
});

test('only the first shot after a full brace staggers, and not one that kills', () => {
  const body = { id: 'x', pos: { x: 0, z: -5 }, moved: 0, carry(dx, _dy, dz) { this.moved += Math.hypot(dx, dz); } };
  const player = { pos: { x: 0, z: 0 }, braceBlend: 0 };
  const seen = [];
  const ctx = { ray: { enemy: body }, player, events: { emit: (name, ev) => seen.push([name, ev.killed]) } };
  const shoot = (killed = false) => {
    b.onHit(ctx, { hit: true, killed });
    b.onFire(ctx);
    b.onTick(ctx);
  };
  b.onTick(ctx);
  shoot();
  assert.equal(body.moved, 0, 'from the hip');
  player.braceBlend = 1;
  b.onTick(ctx);
  shoot();
  const once = body.moved;
  assert.ok(once > 0.1 && once < 0.5);
  shoot();
  assert.equal(body.moved, once, 'the second from the same brace');
  player.braceBlend = 0;
  b.onTick(ctx);
  player.braceBlend = 1;
  b.onTick(ctx);
  shoot(true);
  assert.equal(body.moved, once);
  assert.deepEqual(seen, [['provostBraced', false], ['provostBraced', true]]);
});

test('no dashes in what the HUD says about it', () => assert.doesNotMatch(`${provost.label}${provost.unlockNote}`.replace('Provost-11', ''), /[\u2013\u2014]/));
