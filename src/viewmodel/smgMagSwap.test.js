import test from 'node:test';
import assert from 'node:assert/strict';
import { SMG_MAG_SWAP, smgMagFall, smgMagHidden } from './smgMagSwap.js';

test('the real SMG magazine is hidden only between the drop and the new one coming up in the hand', () => {
  assert.equal(smgMagHidden(0.3), false);
  assert.equal(smgMagHidden(SMG_MAG_SWAP.drop), true);
  assert.equal(smgMagHidden(0.6), true);
  assert.equal(smgMagHidden(SMG_MAG_SWAP.out), false);
  assert.equal(smgMagHidden(1.07), false);
});

test('the dropped SMG magazine falls with gravity, tumbles and is gone once out of view', () => {
  const v = { x: 0, y: -0.77, z: 0 };
  const a = smgMagFall(0.1, v, {});
  const b = smgMagFall(0.25, v, {});
  assert.ok(a.show && b.show);
  assert.ok(b.y < a.y && a.y < 0);
  assert.ok(Math.abs(b.tx) > Math.abs(a.tx));
  assert.equal(smgMagFall(SMG_MAG_SWAP.hideAfter, v, {}).show, false);
  assert.equal(smgMagFall(0.6, v, {}).show, false, 'below the view floor');
});

test('the dropped SMG magazine separates from the gun at once and stays on screen through the drop beat', () => {
  const v = { x: 0, y: -0.77, z: 0 };
  const early = smgMagFall(0.05, v, {});
  assert.ok(Math.hypot(early.x, early.y, early.z) > 0.02, 'clearly apart from the magwell 50 ms after release');
  for (const ft of [0.13, 0.21, 0.3]) assert.ok(smgMagFall(ft, v, {}).show, `still visible ${ft} s into the fall`);
  assert.ok(smgMagFall(0.3, v, {}).z < SMG_MAG_SWAP.nearZ);
});
