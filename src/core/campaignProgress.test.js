import test from 'node:test';
import assert from 'node:assert/strict';
import { PROGRESS_STORAGE_KEY, accuracyOf, createCampaignProgress, describeEntry, formatRunTime } from './campaignProgress.js';

const IDS = ['sealing', 'scrubber', 'spine', 'harbour', 'recovery'];
const memory = (seed = {}) => {
  const map = new Map(Object.entries(seed));
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
};

test('the best of each figure is kept, across visits', () => {
  const storage = memory();
  const c = createCampaignProgress(IDS, storage);
  assert.equal(c.completed, 0);
  c.record('sealing', { seconds: 400, kills: 20, shots: 100, hits: 40 });
  c.record('sealing', { seconds: 500, kills: 24, shots: 100, hits: 30 });
  const back = createCampaignProgress(IDS, storage);
  assert.deepEqual(back.get('sealing'), { completions: 2, bestSeconds: 400, bestKills: 24, bestAccuracy: 0.4 });
  assert.equal(back.completed, 1);
  assert.equal(back.get('spine'), null);
});

test('a run from a checkpoint clears the mission but sets no record', () => {
  const c = createCampaignProgress(IDS, memory());
  c.record('scrubber', { seconds: 12, kills: 1, shots: 1, hits: 1, full: false });
  assert.deepEqual(c.get('scrubber'), { completions: 1, bestSeconds: null, bestKills: null, bestAccuracy: null });
  assert.equal(describeEntry(c.get('scrubber')), 'Cleared');
});

test('bad or blocked storage starts clean and does not throw', () => {
  for (const raw of ['{oops', 'null', '[]', '{"sealing":{"completions":"x"}}', '{"sealing":5}']) {
    assert.equal(createCampaignProgress(IDS, memory({ [PROGRESS_STORAGE_KEY]: raw })).completed, 0);
  }
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const c = createCampaignProgress(IDS, blocked);
  c.record('spine', { seconds: 60, kills: 3 });
  assert.equal(c.completed, 1);
  assert.equal(c.record('nowhere', {}), null);
});

test('the card line', () => {
  assert.equal(describeEntry(null), 'Not cleared');
  assert.equal(describeEntry({ bestSeconds: 754.4, bestKills: 31, bestAccuracy: 0.624 }), '12:34 / 31 kills / 62% acc');
  assert.equal(formatRunTime(3725), '1:02:05');
  assert.equal(accuracyOf(0, 0), null);
  assert.equal(accuracyOf(4, 6), 1); // a blast that hit two men
});

test('a save from before the last mission existed keeps its records and gains the new one', () => {
  const old = Object.fromEntries(IDS.slice(0, 4).map((id, i) => [id, { completions: 1, bestSeconds: 300 + i, bestKills: 20, bestAccuracy: 0.5 }]));
  const storage = memory({ [PROGRESS_STORAGE_KEY]: JSON.stringify({ ...old, recovery: null }) });
  const c = createCampaignProgress(IDS, storage);
  assert.deepEqual([c.completed, c.total, c.get('recovery')], [4, 5, null]);
  c.record('recovery', { seconds: 420, kills: 36, shots: 200, hits: 90 });
  const back = createCampaignProgress(IDS, storage);
  assert.equal(back.completed, 5);
  assert.deepEqual(back.get('harbour'), old.harbour);
  assert.equal(back.get('recovery').bestSeconds, 420);
});
