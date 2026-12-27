import test from 'node:test';
import assert from 'node:assert/strict';
import { FEEL, hitStopSeconds, tetherTrauma } from './feelConfig.js';
import { TIME_TUNING, createTimeController } from '../core/time.js';

test('what lands holds the world, and a kill holds longest', () => {
  const h = FEEL.hitStop;
  assert.equal(hitStopSeconds('arcShot', { hit: false }), 0);
  assert.equal(hitStopSeconds('arcShot', { hit: true }), h.arc);
  assert.equal(hitStopSeconds('arcShot', { hit: true, chained: true }), h.chain);
  assert.equal(hitStopSeconds('arcShot', { hit: true, killed: true }), 0, 'the kill event speaks for it');
  assert.equal(hitStopSeconds('railShot', { hit: true }), h.rail);
  assert.equal(hitStopSeconds('kill', { weapon: 'smg' }), h.kill);
  assert.equal(hitStopSeconds('kill', { weapon: 'shotgun' }), h.shotgun);
  assert.equal(hitStopSeconds('kill', { weapon: 'carbine', isHead: true }), h.carbineHead);
  assert.equal(hitStopSeconds('tetherSnap'), h.snap);
  assert.equal(hitStopSeconds('hit', { hit: true }), 0);
  for (const s of Object.values(h)) assert.ok(s <= TIME_TUNING.impactMaxSeconds);
});

test('a hit stop slows the world and never stops it, so a tick still sees every press', () => {
  const time = createTimeController();
  for (let i = 0; i < 5; i++) time.hitStop(hitStopSeconds('tetherSnap'));
  let held = 0;
  while (time.scaleDt(1) < 1) {
    assert.ok(time.scaleDt(1 / 120) > 0);
    time.advance(1 / 120);
    held += 1 / 120;
  }
  assert.ok(held <= TIME_TUNING.impactMaxSeconds + 1 / 120);
});

test('a tether shakes the view close by and not across the hall', () => {
  assert.ok(tetherTrauma('tetherSnap', 2) > tetherTrauma('tetherArrive', 2));
  assert.equal(tetherTrauma('tetherSnap', 40), 0);
  assert.equal(tetherTrauma('tetherTelegraph', 0), 0);
});
