import test from 'node:test';
import assert from 'node:assert/strict';

import { createTimeController, TIME_TUNING } from './time.js';

const DT = 1 / 60;

test('a kill hit stop slows only the scaled world step, then lets go', () => {
  const time = createTimeController();
  time.hitStop(0.035);
  assert.equal(time.scale, 1, 'audio pitch and the shift read scale, which must not move');
  assert.equal(time.isHitstop, false);
  assert.ok(time.scaleDt(DT) > 0 && time.scaleDt(DT) < DT * 0.1);
  for (let i = 0; i < 3; i++) time.advance(DT);
  assert.equal(time.scaleDt(DT), DT);
});

test('kills in quick succession never stack past the cap', () => {
  const time = createTimeController();
  for (let i = 0; i < 10; i++) time.hitStop(1);
  assert.ok(time.getState().impactLeft <= TIME_TUNING.impactMaxSeconds);
});

test('the shift freeze keeps its three frames through a kill hit stop, and reset clears both', () => {
  const time = createTimeController();
  time.hitStop(0.06);
  time.triggerShiftSurge();
  for (let i = 0; i < TIME_TUNING.hitstopFrames; i++) {
    assert.equal(time.scaleDt(DT), 0);
    time.advance(DT);
  }
  assert.equal(time.phase, 'slow');
  time.hitStop(0.06);
  time.reset();
  assert.equal(time.scaleDt(DT), DT);
});
