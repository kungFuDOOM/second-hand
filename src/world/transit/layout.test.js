import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCKS, COVER, DECK_HALF, GAPS, JACKAL_SPOTS, LANES, NOW, OBSTACLES, ORIGIN_X, RAMPS, SOLIDS, THEN, TRAFFIC, TRANSIT_ZONES,
  deckAt, nextHazard, tramX, transitZoneFor,
} from './layout.js';

const CAR = { len: 4.6, half: 1.1 };
const open = (tl, x, z, ignore = []) =>
  deckAt(tl, x, z) > -Infinity &&
  !SOLIDS.some((s) => s.timeline === tl && !ignore.includes(s.id) && x > s.minX - CAR.len / 2 && x < s.maxX + CAR.len / 2 && z > s.minZ - CAR.half && z < s.maxZ + CAR.half);

/** Can the Jackal get from x0 to x1? It changes lane over 14 m, and shifts at most once every 40 m. */
function reaches(x0, x1, start, ignore) {
  const STEP = 2;
  let front = new Map([[`${start}|1`, 40]]); // era|lane -> metres since the last shift
  for (let x = x0; x < x1; x += STEP) {
    const next = new Map();
    const put = (tl, lane, since) => {
      const key = `${tl}|${lane}`;
      if (since > (next.get(key) ?? -1)) next.set(key, since);
    };
    for (const [key, since] of front) {
      const [tl, lane] = key.split('|').map(Number);
      if (open(tl, x + STEP, LANES[lane], ignore)) put(tl, lane, since + STEP);
      if (since >= 40 && open(1 - tl, x + STEP, LANES[lane], ignore)) put(1 - tl, lane, 0);
      if (x % 14 !== 0) continue;
      for (const to of [lane - 1, lane + 1]) {
        if (to < 0 || to > 2) continue;
        let clear = true;
        for (let d = 0; d <= 14; d += 2) clear &&= open(tl, x + d, LANES[lane], ignore) && open(tl, x + d, LANES[to], ignore);
        if (clear) put(tl, to, since);
      }
    }
    if (next.size === 0) return x - ORIGIN_X;
    front = next;
  }
  return true;
}

test('the drive to the gate and the spine run can both be driven by shifting', () => {
  assert.equal(reaches(ORIGIN_X + 60, ORIGIN_X + 1744, NOW, []), true);
  assert.equal(reaches(ORIGIN_X + 1768, ORIGIN_X + 2872, NOW, ['main']), true);
});

test('neither era can be driven alone', () => {
  for (const tl of [THEN, NOW]) {
    const shut = [...BLOCKS, ...GAPS].filter((b) => b.timeline === tl && b.minX < ORIGIN_X + 1700);
    assert.ok(shut.length >= 4, `era ${tl}`);
  }
});

test('blocks of the two eras are far enough apart to shift between them at speed', () => {
  const shut = [...BLOCKS, ...GAPS].filter((b) => !['main', 't-lift', 'leaf', 'broken-span', 'lift-span'].includes(b.id)).sort((a, b) => a.minX - b.minX);
  for (let i = 1; i < shut.length; i++) {
    if (shut[i].timeline === shut[i - 1].timeline) continue;
    assert.ok(shut[i].minX - shut[i - 1].maxX >= 78, `${shut[i - 1].id} to ${shut[i].id}: ${shut[i].minX - shut[i - 1].maxX}`);
  }
});

test('trams keep to the side lanes, start and stop on open deck and never cross a full block', () => {
  for (const c of TRAFFIC) {
    assert.notEqual(c.lane, 0, c.id);
    const [lo, hi] = [Math.min(c.x0, c.x1) - c.len / 2, Math.max(c.x0, c.x1) + c.len / 2];
    for (const b of [...BLOCKS, ...GAPS].filter((h) => h.timeline === THEN)) assert.ok(hi <= b.minX || lo >= b.maxX, `${c.id} runs into ${b.id}`);
    assert.equal(tramX(c, 0), c.x0);
    assert.equal(tramX(c, 1e4), c.x1);
  }
});

test('checkpoints stand on clear deck', () => {
  for (const [id, s] of Object.entries(JACKAL_SPOTS)) assert.ok(open(s.timeline, s.x, s.z, []), id);
});

test('the ramp leads to the broken span and the next hazard is found from anywhere', () => {
  const jump = RAMPS[0];
  assert.equal(deckAt(NOW, jump.maxX, 0), jump.rise);
  assert.equal(deckAt(NOW, jump.maxX + 1, 0), -Infinity);
  assert.equal(deckAt(THEN, ORIGIN_X + 2910, 0), 0);
  assert.equal(nextHazard(NOW, ORIGIN_X + 61).id, 'g1');
  assert.equal(nextHazard(THEN, ORIGIN_X + 61).id, 't1');
  assert.equal(nextHazard(NOW, ORIGIN_X + 1750, new Set(['main'])).id, 'g3');
});

test('the middle lane past the gate barriers is wide enough for the Jackal', () => {
  for (const c of COVER.filter((k) => k.kind === 'barrier' && k.minZ < DECK_HALF)) assert.ok(c.minZ >= CAR.half + 0.8 || c.maxZ <= -CAR.half - 0.8, c.id);
});

test('ids are unique, everything is on the deck and every zone is used', () => {
  const ids = [...SOLIDS, ...GAPS, ...COVER, ...TRAFFIC].map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const o of OBSTACLES) assert.ok(o.minZ >= -DECK_HALF && o.maxZ <= DECK_HALF, o.id);
  assert.deepEqual([10, 400, 1720, 2000, 2900].map((x) => transitZoneFor(ORIGIN_X + x)), [...TRANSIT_ZONES]);
});
