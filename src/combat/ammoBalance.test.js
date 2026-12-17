import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AMMO_DROP_TUNING,
  allocateAmmoPoolSlot,
  computeReserveAddition,
  shouldAutoPickupAmmo,
} from './ammoMath.js';

test('AMMO_DROP_TUNING keeps compact fixed pool and expected pickup values', () => {
  assert.equal(AMMO_DROP_TUNING.poolSize, 12);
  assert.equal(AMMO_DROP_TUNING.smgAmount, 30);
  assert.equal(AMMO_DROP_TUNING.pistolAmount, 12);
  assert.equal(AMMO_DROP_TUNING.radius, 2.0);
  assert.equal(AMMO_DROP_TUNING.despawnSeconds, 60.0);
});

test('computeReserveAddition tops reserves up to 240 SMG / 96 pistol caps cleanly', () => {
  // Partial addition within caps
  const a = computeReserveAddition({
    smgReserve: 150,
    smgMaxReserve: 240,
    pistolReserve: 60,
    pistolMaxReserve: 96,
    addSmg: 30,
    addPistol: 12,
  });
  assert.deepEqual(a, {
    smgNext: 180,
    pistolNext: 72,
    smgAdded: 30,
    pistolAdded: 12,
    total: 42,
  });

  // Clamped at cap when nearly full
  const b = computeReserveAddition({
    smgReserve: 225,
    smgMaxReserve: 240,
    pistolReserve: 90,
    pistolMaxReserve: 96,
    addSmg: 30,
    addPistol: 12,
  });
  assert.deepEqual(b, {
    smgNext: 240,
    pistolNext: 96,
    smgAdded: 15,
    pistolAdded: 6,
    total: 21,
  });

  // Full reserves yield total 0 so drop remains unconsumed on ground
  const full = computeReserveAddition({
    smgReserve: 240,
    smgMaxReserve: 240,
    pistolReserve: 96,
    pistolMaxReserve: 96,
    addSmg: 30,
    addPistol: 12,
  });
  assert.equal(full.total, 0);
  assert.equal(full.smgAdded, 0);
  assert.equal(full.pistolAdded, 0);

  // Pistol-only space still triggers pickup
  const pistolOnly = computeReserveAddition({
    smgReserve: 240,
    smgMaxReserve: 240,
    pistolReserve: 84,
    pistolMaxReserve: 96,
    addSmg: 30,
    addPistol: 12,
  });
  assert.equal(pistolOnly.smgAdded, 0);
  assert.equal(pistolOnly.pistolAdded, 12);
  assert.equal(pistolOnly.total, 12);
});

test('allocateAmmoPoolSlot reuses inactive slots and recycles oldest active slot when full', () => {
  const slots = Array.from({ length: 3 }, (_, i) => ({
    id: `slot-${i}`,
    active: false,
    ttl: 0,
  }));

  const s0 = allocateAmmoPoolSlot(slots);
  assert.equal(s0.id, 'slot-0');
  s0.active = true;
  s0.ttl = 55;

  const s1 = allocateAmmoPoolSlot(slots);
  assert.equal(s1.id, 'slot-1');
  s1.active = true;
  s1.ttl = 18; // oldest remaining ttl

  const s2 = allocateAmmoPoolSlot(slots);
  assert.equal(s2.id, 'slot-2');
  s2.active = true;
  s2.ttl = 40;

  // All 3 active -> must recycle slot-1 (lowest ttl)
  const recycled = allocateAmmoPoolSlot(slots);
  assert.equal(recycled.id, 'slot-1');
});

test('shouldAutoPickupAmmo enforces active timeline, 2m horizontal radius, and vertical reach', () => {
  const drop = { active: true, timeline: 1, x: 10, y: 0, z: -4 };

  assert.equal(shouldAutoPickupAmmo({ x: 11.4, y: 0, z: -4 }, drop, 1), true);
  assert.equal(shouldAutoPickupAmmo({ x: 12.0, y: 0, z: -4 }, drop, 1), true);
  assert.equal(shouldAutoPickupAmmo({ x: 12.05, y: 0, z: -4 }, drop, 1), false);
  // Wrong timeline must not pick up
  assert.equal(shouldAutoPickupAmmo({ x: 10.2, y: 0, z: -4 }, drop, 0), false);
  // Elevated gantry/deck difference (> 1.5m) must not pick up from below
  assert.equal(shouldAutoPickupAmmo({ x: 10.2, y: 3.6, z: -4 }, drop, 1), false);
});
