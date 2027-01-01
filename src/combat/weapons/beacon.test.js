import test from 'node:test';
import assert from 'node:assert/strict';
import beacon from './beacon.js';
import { createWeapon } from '../weapon.js';
import { WEAPON_ORDER, loadoutFor } from '../arsenal.js';
import { FLARE, flareAt, launch, wouldCover } from '../../world/threedays/flare.js';

const eye = { x: 0, y: 1.62, z: 0 };

test('the Beacon-3 is slot 12: one in the barrel, two in the pocket, and no harm in it', () => {
  const t = beacon.tuning;
  assert.equal(WEAPON_ORDER.indexOf('beacon'), 11);
  assert.equal(t.magSize + t.maxReserve, FLARE.count);
  assert.deepEqual([t.damage, t.headDamage, t.auto], [0, 0, false]);
  assert.ok(t.maxRange < 0.38, 'the ray ends inside his own reach');
});

test('no mission before or after hands it out', () => {
  for (const id of ['sealing', 'scrubber', 'spine', 'harbour', 'recovery', 'transit', 'bulwark', 'garrick', 'overlap', 'opendoor']) assert.ok(!loadoutFor(id, ['beacon']).includes('beacon'), id);
});

test('a flare climbs for 1.6 s, drifts for 14 s and goes out, however flat he holds it', () => {
  for (const pitch of [-1.2, 0, 0.5, 1.5]) {
    const shot = launch(eye, -Math.PI / 2, pitch);
    const top = flareAt(shot, FLARE.climb);
    assert.ok(top.y > 20 && top.y < 45, `${pitch}: ${top.y}`);
    assert.ok(top.x > 0, 'the way he looks');
    let last = 0;
    for (let t = 0; t < FLARE.climb; t += 0.05) {
      const p = flareAt(shot, t);
      assert.ok(p.y >= last && p.phase === 'climb');
      last = p.y;
    }
    assert.equal(flareAt(shot, 1.7).phase, 'drift');
    assert.ok(flareAt(shot, 15.5).y > 1, 'it goes out over the water, not in it');
    assert.deepEqual([flareAt(shot, 15.7).phase, flareAt(shot, 15.7).light], ['out', 0]);
  }
});

test('it bursts at once, or swells with reduced flashing', () => {
  const shot = launch(eye, 0, 1);
  const [loud, calm] = [false, true].map((c) => flareAt(shot, FLARE.climb + 0.2, {}, c).light);
  assert.ok(loud === 1 && calm < 0.2);
  for (let t = FLARE.climb, was = 0.12; t < FLARE.climb + 1.6; t += 1 / 60) {
    const { light } = flareAt(shot, t, {}, true);
    assert.ok(light - was < 0.03);
    was = light;
  }
});

test('it is not raised at anybody: 25 degrees, 40 metres', () => {
  const east = -Math.PI / 2;
  const at = (x, z) => [{ x, y: 0, z }];
  assert.ok(wouldCover(eye, east, 0, at(10, 0)));
  assert.ok(wouldCover(eye, east, 0, at(10, 4)));
  assert.ok(!wouldCover(eye, east, 0, at(10, 6)));
  assert.ok(!wouldCover(eye, east, 0, at(41, 0)) && wouldCover(eye, east, 0, at(39, 0)));
  assert.ok(!wouldCover(eye, east, 1, at(10, 0)), 'over their heads');
  assert.ok(!wouldCover(eye, east, 0, at(-3, 0)) && !wouldCover(eye, east, 0, []));
});

test('in the hand: a shot, a dry click without one, and nobody hurt', () => {
  const log = [];
  const body = { id: 'x', timeline: 0, pos: { x: 0, y: 0, z: -5 }, hit: () => log.push('hurt') };
  const weapon = createWeapon({
    player: { adsBlend: 0, horizSpeed: 0, grounded: true, sprintBlend: 0, canFire: true, dead: false, braceBlend: 0 },
    cameraRig: { getAimRay: (_, o, d) => { o.set(0, 1.6, 0); d.set(0, 0, -1); }, addRecoilKick() {}, addFireKick() {}, addViewPunch() {} },
    getEnemies: () => ({ enemies: [body], raycast: (o, d, range) => (range < 5 ? null : { hit: true, distance: 5, point: o.clone(), normal: d.clone(), enemy: body }) }),
    getTimeline: () => 0,
    getCollision: () => ({ raycast: () => null }),
    events: { on: () => () => {}, emit: (name) => log.push(name) },
    audio: { playDryClick: () => log.push('click'), playGunshot() {} },
  });
  weapon.setUnlocked([]);
  weapon.reset();
  weapon.setUnlocked(['beacon']); // from empty hands there is nothing to holster first
  assert.equal(weapon.active, 'beacon');
  weapon.fireRound();
  assert.equal(log.filter((e) => e === 'beaconFired').length, 1);
  assert.ok(!log.includes('hurt') && !log.includes('hit'));
  weapon.setAmmo(0, 0);
  for (let i = 0; i < 90; i++) weapon.tick(1 / 60, {});
  weapon.tick(1 / 60, { fire: true, firePressed: true });
  assert.ok(log.includes('click'));
});
