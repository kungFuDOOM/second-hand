import test from 'node:test';
import assert from 'node:assert/strict';
import { dropMagPose, DROP_MAG, PISTOL_RELOAD_BEATS } from './pistol.js';

test('old pistol magazine is hidden before the release and after it falls out of view', () => {
  const out = {};
  assert.equal(dropMagPose(0.1, out).show, false);
  assert.equal(dropMagPose(0.2, out).show, true);
  assert.equal(dropMagPose(DROP_MAG.hideAfter, out).show, false);
});

test('old pistol magazine slides along the magwell, then falls with gravity and tumbles', () => {
  const out = {};
  dropMagPose(0.2, out);
  assert.ok(out.axis > 0 && out.axis < DROP_MAG.slide);
  assert.equal(out.fy, 0);
  const a = dropMagPose(0.34, {});
  const b = dropMagPose(0.5, {});
  assert.ok(a.show && b.show, 'still visible through the mag_out beat');
  assert.ok(b.fy < a.fy && a.fy < 0, 'falls further over time');
  assert.ok(Math.abs(b.tx) > Math.abs(a.tx), 'tumbles');
});

test('pistol reload beats keep their times', () => {
  for (const beats of Object.values(PISTOL_RELOAD_BEATS)) {
    assert.deepEqual(beats.map((b) => b.time), [0.16, 0.34, 0.98, 1.5, 1.6]);
  }
});
