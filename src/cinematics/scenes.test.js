import test from 'node:test';
import assert from 'node:assert/strict';
import { CUTSCENES } from './scenes.js';

const ENDINGS = ['l2_outro', 'l3_outro'];
const length = (scene) => scene.shots.reduce((s, x) => s + x.dur, 0);

test('the level endings hand over to the end card under a fade', () => {
  for (const id of ENDINGS) {
    const s = CUTSCENES[id];
    assert.equal(s.id, id);
    assert.equal(s.handoff, 'fade');
    assert.ok(length(s) > 14 && length(s) < 30, `${id} lasts ${length(s)}`);
  }
});

test('ending subtitles stay inside the scene, one at a time, long enough to read', () => {
  for (const id of ENDINGS) {
    const s = CUTSCENES[id];
    const end = length(s);
    let last = 0;
    for (const line of s.subtitles) {
      assert.ok(line.t >= last - 1e-6, `${id}: "${line.text}" overlaps the line before`);
      last = line.t + line.dur;
      assert.ok(last <= end, `${id}: "${line.text}" runs past the end`);
      assert.ok(line.text.length / line.dur <= 24, `${id}: "${line.text}" is too fast`);
      assert.match(line.voice, new RegExp(`^${id}_[a-z]+_\\d\\d$`));
    }
    assert.equal(new Set(s.subtitles.map((l) => l.voice)).size, s.subtitles.length);
  }
});

test('ending cues only move actors that are on stage, within the actor pool', () => {
  for (const id of ENDINGS) {
    const s = CUTSCENES[id];
    const end = length(s);
    const steps = [
      ...s.actors.map((a) => ({ t: 0, ...a, type: 'spawn' })),
      ...s.cues,
    ].sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
    const on = new Set();
    for (const c of steps) {
      assert.ok(c.t <= end, `${id}: cue at ${c.t} is past the end`);
      if (c.type === 'spawn') on.add(c.id);
      else assert.ok(on.has(c.id), `${id}: ${c.type} ${c.id} at ${c.t} is off stage`);
      if (c.type === 'despawn') on.delete(c.id);
      assert.ok(on.size <= 8, `${id}: ${on.size} actors at ${c.t}`);
    }
    for (const e of s.events) assert.ok(e.t <= end, `${id}: ${e.name} at ${e.t} is past the end`);
  }
});

test('Garrick is introduced by name and look, Okafor and Sato by voice', () => {
  const l3 = CUTSCENES.l3_outro;
  assert.ok(l3.actors.some((a) => a.variant === 'garrick'));
  assert.ok(l3.actors.some((a) => a.variant === 'okafor'));
  assert.ok(l3.titles.some((t) => t.style === 'name' && /GARRICK/.test(t.title)));
  assert.ok(CUTSCENES.l2_outro.subtitles.some((l) => /SATO/.test(l.speaker)));
});
