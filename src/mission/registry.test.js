import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSION_IDS, MISSIONS, RELEASED_IDS, endCardFor, isReleased, missionById, nextReleased, releasedIdsFor } from './registry.js';

test('eleven missions in campaign order, Levels 1 to 7 released', () => {
  assert.deepEqual([...MISSION_IDS], ['sealing', 'scrubber', 'spine', 'harbour', 'recovery', 'transit', 'bulwark', 'garrick', 'overlap', 'opendoor', 'threedays']);
  assert.deepEqual([...RELEASED_IDS], ['sealing', 'scrubber', 'spine', 'harbour', 'recovery', 'transit', 'bulwark']);
  assert.equal(missionById('harbour').thenDate, '2 OCT 2411');
  assert.equal(missionById('garrick').released, false);
  assert.equal(typeof missionById('garrick').loadPack, 'function');
});

test('a level counts as released only if every level before it is', () => {
  const list = MISSIONS.map((m) => ({ ...m, released: m.number <= 8 }));
  assert.deepEqual(releasedIdsFor(list), [...RELEASED_IDS, 'garrick']);
  const gap = MISSIONS.map((m) => ({ ...m, released: m.id !== 'spine' }));
  assert.deepEqual(releasedIdsFor(gap), ['sealing', 'scrubber']);
});

test('the last released level never wraps round to Level 1', () => {
  assert.equal(nextReleased('bulwark'), null);
  assert.equal(nextReleased('transit'), 'bulwark');
  assert.equal(isReleased('garrick'), false);
  const card = endCardFor('bulwark');
  assert.equal(card.nextTitle, 'TO BE CONTINUED');
  assert.equal(card.actions.some((a) => a.id === 'next'), false);
});
