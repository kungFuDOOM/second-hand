import test from 'node:test';
import assert from 'node:assert/strict';
import { CUTSCENES, sceneVoiceIds } from './scenes.js';
import { L6_OUTRO, OUTRO_CROSS, OUTRO_JACKAL } from './transitOutro.js';
import { ACTOR_POSES } from './actorPoses.js';
import { STING_IDS } from '../fx/stings.js';
import { TRANSIT_LINES, TRANSIT_VOICE_IDS } from '../mission/transitLines.js';
import { DECK_HALF, NOW, ORIGIN_X, PARAPET_H, SOLIDS, THEN, TRIGGERS, deckAt, transitZoneFor } from '../world/transit/layout.js';

const scene = CUTSCENES.l6_outro;
const eraAt = (t) => (t < OUTRO_CROSS ? THEN : NOW);
const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
/** Distance from a point to the parked Jackal, taken as a box 4.8 by 2.4 by 2.6 m. */
const toJackal = ([x, y, z]) => Math.hypot(Math.max(Math.abs(x - OUTRO_JACKAL.x) - 2.4, 0), Math.max(y - 2.6, 0), Math.max(Math.abs(z - OUTRO_JACKAL.z) - 1.2, 0));

test('the ending is registered and is set where the drive ends', () => {
  assert.equal(scene, L6_OUTRO);
  assert.ok(OUTRO_JACKAL.x > TRIGGERS.overlook.minX);
  assert.equal(transitZoneFor(OUTRO_JACKAL.x), 'l6-bridge');
});

test('every mark and path is on deck that exists in that era, clear of the Jackal', () => {
  const where = new Map();
  const check = (p, t, what) => {
    assert.equal(p[1], 0, what);
    assert.equal(deckAt(eraAt(t), p[0], p[2]), 0, `${what} stands on nothing at ${p}`);
    assert.ok(Math.abs(p[2]) < DECK_HALF - 0.4, `${what} is in the parapet`);
    assert.ok(toJackal([p[0], 0.9, p[2]]) > 0.2, `${what} is in the Jackal at ${p}`);
    for (const s of SOLIDS) if (s.timeline === eraAt(t)) assert.ok(p[0] < s.minX - 0.5 || p[0] > s.maxX + 0.5 || p[2] < s.minZ - 0.5 || p[2] > s.maxZ + 0.5, `${what} is in ${s.id}`);
  };
  const steps = [...scene.actors.map((a) => ({ t: 0, ...a, type: 'spawn' })), ...scene.cues].sort((a, b) => a.t - b.t);
  for (const c of steps) {
    if (c.type === 'spawn') {
      check(c.at, c.t, `${c.id} at ${c.t}`);
      where.set(c.id, c.at);
    }
    for (const to of c.path ?? []) {
      const from = where.get(c.id);
      for (let k = 0; k <= 10; k++) check(lerp(from, to, k / 10), c.t, `${c.id} on the way at ${c.t}`);
      where.set(c.id, to);
    }
    if (c.pose) assert.ok(ACTOR_POSES[c.pose], `no pose ${c.pose}`);
  }
});

test('every camera is outside the Jackal and the parapet, and clear of the men', () => {
  let t = 0;
  for (const [i, shot] of scene.shots.entries()) {
    for (let k = 0; k <= 20; k++) {
      const p = lerp(shot.cam.pos[0], shot.cam.pos[1], k / 20);
      assert.ok(toJackal(p) > 0.4, `shot ${i + 1} is in the Jackal`);
      const z = Math.abs(p[2]);
      if (z > DECK_HALF - 0.3) assert.ok(p[1] > PARAPET_H + 0.3, `shot ${i + 1} is in the parapet`);
      else assert.ok(p[1] > 0.3, `shot ${i + 1} is in the deck`);
      if (eraAt(t) === NOW) assert.ok(z < DECK_HALF - 0.3 && p[0] < ORIGIN_X + 3083.5, `shot ${i + 1} leaves the spine`);
    }
    t += shot.dur;
  }
});

test('the beats are there in order: he wonders, he sees the city, they cross, the door', () => {
  const hooks = scene.events.filter((e) => e.name === 'hook').sort((a, b) => a.t - b.t).map((e) => e.id);
  assert.deepEqual(hooks, ['to_then', 'jackal_show', 'to_now', 'block_door']);
  const said = (re) => scene.subtitles.find((l) => re.test(l.voice)).t;
  assert.ok(said(/okafor_01/) < said(/okafor_02/) && said(/okafor_02/) < said(/holt_01/) && said(/holt_01/) < OUTRO_CROSS);
  assert.ok(said(/okafor_02/) - (said(/okafor_01/) + 4) > 3, 'the long silence');
  assert.ok(!scene.subtitles.some((l) => l.t > OUTRO_CROSS && /OKAFOR/.test(l.speaker)), 'Okafor does not speak again');
  assert.ok(said(/nell_01/) > scene.events.find((e) => e.id === 'block_door').t);
});

test('nobody explains it: the twist stays hidden', () => {
  const text = [...scene.subtitles, ...Object.values(TRANSIT_LINES)].map((l) => l.text).join(' ');
  assert.doesNotMatch(text, /ancest|descend|great.?grand|same (place|city|people)|anchor|because (you|he|I) (are|is|am)|1[01] oct|\b(god|heaven|hell|soul|angel|star|planet|galaxy)s?\b/i);
  assert.doesNotMatch(text, /[\u2013\u2014]/);
});

test('level 6 recordings: 15 radio lines and 5 of the ending, all named once', () => {
  const outro = sceneVoiceIds(scene);
  assert.equal(outro.length, scene.subtitles.length);
  const all = [...TRANSIT_VOICE_IDS, ...outro];
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.length >= 15 && all.length <= 20, String(all.length));
  for (const id of all) assert.match(id, /^l6_[a-z]+_[a-z0-9_]+$/);
  for (const l of scene.subtitles) assert.ok(l.dur >= 2 && l.text.length / l.dur <= 18, l.text);
  for (const s of scene.sfx) assert.ok(s.name === 'tick' || STING_IDS.includes(s.name), s.name);
});
