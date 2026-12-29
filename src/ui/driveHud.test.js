import test from 'node:test';
import assert from 'node:assert/strict';
import { CALLS, callFor } from './driveHud.js';
import { BLOCKS, GAPS } from '../world/transit/layout.js';

test('everything that can shut the road has its own words', () => {
  for (const h of [...BLOCKS, ...GAPS]) assert.ok(CALLS[h.kind], h.kind);
  for (const words of Object.values(CALLS)) for (const w of words) assert.doesNotMatch(w, /[–—]/);
});

test('the call says SHIFT only when a shift is the way through', () => {
  assert.equal(callFor(null), null);
  const gate = callFor({ kind: 'gate', distance: 43, seconds: 2, shift: true });
  assert.deepEqual([gate.action, gate.metres, gate.urgent], ['SHIFT', 45, false]);
  assert.ok(callFor({ kind: 'gate', distance: 20, seconds: 0.9, shift: true }).urgent);
  assert.equal(callFor({ kind: 'mainGate', distance: 30, seconds: 1, shift: false }).action, 'STOP HERE');
  assert.equal(callFor({ kind: 'jump', distance: 30, seconds: 1, shift: false }).action, 'FLAT OUT');
  assert.equal(callFor({ kind: 'something new', distance: 9, seconds: 1, shift: true }).what, 'ROAD SHUT');
});
