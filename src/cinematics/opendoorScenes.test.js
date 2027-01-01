import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OPENDOOR_BARKS, OPENDOOR_LINES, OPENDOOR_VOICE_IDS, barkSpeaker, pickOpendoorBark } from '../mission/opendoorLines.js';
import meta from '../packs/opendoor.meta.js';
import { NOTICE, PATH, X } from '../world/opendoor/layout.js';
import { COLLISION_KEYS, L10_COLLISION, LIVE_SCENES, collisionCamera } from './opendoorScenes.js';

const subtitles = Object.values(LIVE_SCENES).flatMap((s) => s.subtitles.map((q) => ({ ...q, scene: s })));

test('twenty two lines to record, by the right people', () => {
  const by = {};
  for (const l of [...Object.values(OPENDOOR_LINES), ...subtitles]) by[l.speaker] = (by[l.speaker] ?? 0) + 1;
  assert.deepEqual(by, { CONTROL: 3, 'CPL OKAFOR': 3, 'ADMINISTRATOR HART': 1, 'INES MOREAU': 1, 'SPC BRANDT': 1, 'DR SATO': 6, 'COL GARRICK': 3, 'SGT HOLT': 2, 'NELL PRYCE': 1, 'ASF PVT MARSH': 1 });
  assert.equal(OPENDOOR_VOICE_IDS.length + subtitles.length, 22);
});

test('subtitles fit their scene, do not overlap, and are named after it', () => {
  for (const s of Object.values(LIVE_SCENES)) {
    let end = 0;
    for (const q of s.subtitles) {
      assert.ok(q.t >= end && q.t + q.dur <= s.dur, q.voice);
      assert.match(q.voice, new RegExp(`^${s.id}_[a-z]+_\\d\\d$`));
      end = q.t + q.dur;
    }
  }
});

test('no long dashes in any text of the level', () => {
  const files = ['../mission/opendoor.js', '../mission/opendoorLines.js', './opendoorScenes.js', '../packs/opendoor.js', '../packs/opendoor.meta.js', '../world/opendoor/layout.js', '../world/opendoor/dig.js', '../world/opendoor/park.js', '../combat/weapons/palisade.js', '../combat/garrickFight.js'];
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /[\u2013\u2014]/, f);
  assert.ok(NOTICE.text.includes('GATE 4: REFIT POSTPONED'));
  assert.equal(meta.number, 10);
});

test('barks go round, and have somebody who says them', () => {
  for (const [kind, list] of Object.entries(OPENDOOR_BARKS)) {
    assert.equal(pickOpendoorBark(kind, list.length), list[0]);
    assert.ok(barkSpeaker(kind));
  }
  assert.ok(Object.values(OPENDOOR_BARKS).flat().length >= 20);
  assert.equal(pickOpendoorBark('nobody'), '');
});

test('the camera of the collision starts and ends in his eyes, and keeps to the opening and under the roof', () => {
  const eye = [X(349), 1.62, 1];
  const ahead = [X(359), 1.62, 0];
  assert.deepEqual(collisionCamera(0, eye, ahead).pos, eye);
  assert.deepEqual(collisionCamera(L10_COLLISION.dur, eye, ahead).pos, eye);
  let last = eye;
  for (let t = 0; t <= 30; t += 0.1) {
    const { pos } = collisionCamera(t, eye, ahead);
    assert.ok(Math.hypot(...pos.map((v, i) => v - last[i])) < 1.2, `no jump at ${t.toFixed(1)}`);
    if (Math.abs(pos[0] - X(363.6)) < 0.9) assert.ok(pos[1] < 5.8 && Math.abs(pos[2]) < 5, `through the opening at ${t.toFixed(1)}`);
    assert.ok(pos[1] < 11 && Math.abs(pos[2]) < PATH.half);
    last = [...pos];
  }
  assert.ok(COLLISION_KEYS.every((k, i) => !i || k[0] > COLLISION_KEYS[i - 1][0]));
});
