import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from './collision.js';
import { BLEED_TUNING, PUSHBACK_TUNING, createBleedVoice, createEraDiff, createPushback, nearestThreat } from './shiftBleed.js';

/** Two eras with a common floor west of x = 4 and one beyond x = 8. */
function worlds() {
  const then = new CollisionWorld('then');
  const now = new CollisionWorld('now');
  for (const w of [then, now]) {
    w.addBox(-10, -1, -5, 4, 0, 5);
    w.addBox(8, -1, -5, 20, 0, 5);
  }
  return { then, now };
}
const at = (x, z = 0) => ({ x, y: 0, z });

test('eras that match say nothing', () => {
  const { then, now } = worlds();
  assert.deepEqual(createEraDiff().probe(then, now, 1, at(3)), []);
});

test('a bridge that only stands in 2411 is a path from 2650 and nothing from its own era', () => {
  const { then, now } = worlds();
  then.addBox(4, -0.3, -1, 8, 0, 1);
  const diff = createEraDiff();
  const cues = diff.probe(then, now, 1, at(3));
  assert.deepEqual(cues.map((c) => c.kind), ['path']);
  assert.ok(Math.abs(cues[0].distance - 1) < 1e-6);
  assert.deepEqual(diff.probe(then, now, 0, at(3)), []);
  assert.deepEqual(diff.probe(then, now, 1, at(-4)), [], 'too far off');
});

test('a wall of rubble open in the other era is a gap; a low crate there is cover', () => {
  const { then, now } = worlds();
  now.addBox(1.5, 0, -2, 2.5, 3, 2);
  assert.deepEqual(createEraDiff().probe(then, now, 1, at(0)).map((c) => c.kind), ['gap']);
  assert.deepEqual(createEraDiff().probe(then, now, 0, at(0)), [], 'a wall there is no help from here');
  const crate = worlds();
  crate.now.addBox(1, 0, -0.5, 2, 1.1, 0.5);
  assert.deepEqual(createEraDiff().probe(crate.then, crate.now, 0, at(0)).map((c) => c.kind), ['cover']);
});

test('one floor cut up differently is not a difference', () => {
  const then = new CollisionWorld('then');
  const now = new CollisionWorld('now');
  then.addBox(-5, -1, -5, 5, 0, 5);
  now.addBox(-5, -1, -5, 1, 0, 5);
  now.addBox(1, -1, -5, 5, 0, 5);
  assert.deepEqual(createEraDiff().probe(then, now, 1, at(0)), []);
});

test('a door that opens is noticed', () => {
  const { then, now } = worlds();
  const door = now.addBox(1.5, 0, -2, 2, 3, 2);
  const diff = createEraDiff();
  assert.equal(diff.probe(then, now, 1, at(0)).length, 1);
  now.removeBox(door);
  assert.equal(diff.probe(then, now, 1, at(0)).length, 0);
});

test('only live soldiers of the other era, near and on this level, are a threat', () => {
  const man = (id, x, extra = {}) => ({ id, active: true, timeline: 0, state: 'IDLE', pos: at(x), ...extra });
  const list = [man('far', 30), man('near', 9), man('dead', 2, { state: 'DEAD' }), man('mine', 3, { timeline: 1 }), man('above', 4, { pos: { x: 4, y: 6, z: 0 } })];
  assert.equal(nearestThreat(list, 1, at(0)).key, 'threat:near');
  assert.equal(nearestThreat([], 1, at(0)), null);
});

test('cues sound one at a time and do not nag', () => {
  const voice = createBleedVoice();
  const [a, b] = [{ key: 'a' }, { key: 'b' }];
  assert.equal(voice.pick([a, b]), a);
  assert.equal(voice.pick([a, b]), null);
  voice.tick(BLEED_TUNING.soundGap + 0.1);
  assert.equal(voice.pick([a, b]), b);
  voice.tick(BLEED_TUNING.soundGap + 0.1);
  assert.equal(voice.pick([a, b]), null);
  voice.tick(BLEED_TUNING.repeatGap);
  assert.equal(voice.pick([a, b]), a);
});

test('only hurried shifts are pushed back, harder each time and harder in 2650', () => {
  const p = createPushback();
  assert.equal(p.shift(1), 0);
  p.tick(2);
  assert.equal(p.shift(0), 0, 'an unhurried shift');
  const pulses = [];
  for (let i = 0; i < 6; i++) {
    p.tick(0.4);
    pulses.push(p.shift(1));
  }
  assert.ok(pulses[0] > 0 && pulses[1] > pulses[0]);
  assert.equal(pulses.at(-1), 1);
  p.tick(0.4);
  assert.equal(p.shift(0), PUSHBACK_TUNING.thenShare);
});

test('a pulse dies away smoothly and the heat goes with it', () => {
  const p = createPushback();
  p.shift(0);
  p.tick(0.3);
  p.shift(1);
  let previous = p.level;
  assert.ok(previous > 0.3);
  for (let t = 0; t < 0.7; t += 1 / 60) {
    p.tick(1 / 60);
    assert.ok(Math.abs(p.level - previous) < 0.08, 'no jumps');
    previous = p.level;
  }
  assert.equal(p.level, 0);
  for (let t = 0; t < 3; t += 1 / 60) p.tick(1 / 60);
  assert.equal(p.heat, 0);
});
