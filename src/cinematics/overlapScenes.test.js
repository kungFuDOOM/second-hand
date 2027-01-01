import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTOR_POSES } from './actorPoses.js';
import { LIVE_SCENES, L9_BOTH, L9_INTRO, L9_OUTRO, OVERLAP_SCENES, POST, TAPE_PATH } from './overlapScenes.js';
import { CollisionWorld } from '../world/collision.js';
import { HOUSES, NOTICE, STORM, X, fillWorlds, houseBox } from '../world/overlap/layout.js';
import { OVERLAP_BARKS, OVERLAP_LINES } from '../mission/overlapLines.js';
import { OVERLAP_STEPS } from '../mission/overlap.js';
import meta from '../packs/overlap.meta.js';

const all = [L9_INTRO, L9_BOTH, L9_OUTRO];
const length = (s) => s.dur ?? s.shots.reduce((sum, q) => sum + q.dur, 0);
const inPost = ([x, , z]) => Math.abs(x - X(POST.x)) < 4.7 && Math.abs(z - POST.z) < 4.1;
const now = new CollisionWorld('now');
fillWorlds(new CollisionWorld('then'), now);
for (const h of HOUSES) if (h.id === 'h2') now.addBox(...houseBox(h), { id: 'visit' });

test('three scenes as long as they are meant to be', () => {
  assert.deepEqual(all.map((s) => [s.id, Math.round(length(s) * 10) / 10]), [['l9_intro', 40], ['l9_both', 15], ['l9_outro', 45]]);
  assert.deepEqual(Object.keys(OVERLAP_SCENES), ['l9_outro'], 'the live ones are not for the director');
  for (const [id, s] of Object.entries({ ...OVERLAP_SCENES, ...LIVE_SCENES })) assert.equal(s.id, id);
});

test('lines are named after their scene, in order, and end inside it', () => {
  const ids = all.flatMap((s) => s.subtitles.map((q) => q.voice));
  assert.equal(ids.length, 10);
  assert.equal(new Set([...ids, ...Object.keys(OVERLAP_LINES)]).size, 22, 'the whole script, no id twice');
  for (const s of all) {
    let free = 0;
    for (const q of s.subtitles) {
      assert.match(q.voice, new RegExp(`^${s.id}_[a-z]+_\\d\\d$`));
      assert.ok(q.t >= free, `${q.voice} talks over the line before it`);
      free = q.t + q.dur;
      assert.ok(free <= length(s), `${q.voice} ends after the scene`);
    }
  }
});

test('the prompt comes on the word, and the two cities take turns', () => {
  const word = L9_INTRO.subtitles.find((q) => q.voice === 'l9_intro_sato_02');
  assert.ok(L9_INTRO.hold >= word.t + word.dur - 0.5 && L9_INTRO.hold <= word.t + word.dur + 1);
  assert.deepEqual(L9_BOTH.subtitles.map((q) => Math.sign(q.side)), [-1, 1, -1, 1]);
  assert.equal(L9_BOTH.subtitles[2].text, L9_BOTH.subtitles[3].text);
});

test('everybody in the last scene stands and walks on free floor', () => {
  const where = new Map();
  const free = (p, what) => {
    if (inPost(p)) return;
    assert.ok(p[2] < 20, `${what} is in neither place`);
    assert.ok(!now.testOverlap(p[0], p[1] + 0.3, p[2], 0.3, 1.4), `${what} is in a wall at ${p}`);
  };
  const steps = [...L9_OUTRO.actors.map((a) => ({ t: 0, type: 'spawn', ...a })), ...L9_OUTRO.cues];
  for (const c of steps) {
    if (c.type === 'spawn') where.set(c.id, c.at), free(c.at, c.id);
    if (c.type === 'despawn') assert.ok(where.delete(c.id), `${c.id} was not there`);
    if (c.type === 'move' || c.type === 'pose') assert.ok(where.has(c.id), `${c.id} is not on stage at ${c.t}`);
    for (const to of c.path ?? []) {
      const from = where.get(c.id);
      for (let k = 0; k <= 1; k += 0.1) free(from.map((v, i) => v + (to[i] - v) * k), `${c.id} on the way at ${c.t}`);
      where.set(c.id, to);
    }
    if (c.pose) assert.ok(ACTOR_POSES[c.pose], `no pose ${c.pose}`);
  }
  for (const p of TAPE_PATH) free(p, 'the column');
});

test('every camera is in a room and out of the walls', () => {
  for (const [i, shot] of L9_OUTRO.shots.entries()) {
    for (const p of shot.cam.pos) {
      assert.ok(inPost(p) || Math.abs(p[2]) < 6.4, `shot ${i + 1} is outside`);
      assert.ok(!now.testOverlap(p[0], p[1] - 0.05, p[2], 0.1, 0.1), `shot ${i + 1} is in a wall`);
    }
  }
});

test('the hooks come in order, and every one the scene needs is there', () => {
  const hooks = L9_OUTRO.events.filter((e) => e.name === 'hook');
  assert.deepEqual(hooks.map((e) => e.id), ['cctv_1', 'ghost_on', 'cctv_2', 'house_on', 'post', 'cctv_3', 'dead']);
  for (let i = 1; i < hooks.length; i++) assert.ok(hooks[i].t > hooks[i - 1].t);
});

test('no em or en dash in any text of the level, and not a word about the notice', () => {
  const said = [...all.flatMap((s) => s.subtitles.map((q) => q.text)), ...Object.values(OVERLAP_LINES).map((l) => l.text), ...Object.values(OVERLAP_BARKS).flat()];
  const shown = [...NOTICE.text, ...STORM, ...Object.values(meta).flat().map(String), ...OVERLAP_STEPS.flatMap((s) => [s.label, s.sectionTitle])];
  for (const text of [...said, ...shown]) assert.doesNotMatch(text, /[\u2013\u2014]/, text);
  for (const text of said) assert.doesNotMatch(text, /gate 4/i);
  assert.equal(NOTICE.text.join(' '), 'FLOOD BARRIER, GATE 4: REFIT POSTPONED');
  // And in the source: whatever is painted on a sign or said in a hint is in one of these.
  for (const file of ['../mission/overlap.js', '../mission/overlapLines.js', '../world/overlap/underways.js', '../world/overlap/oldtown.js', '../world/overlap/layout.js', '../world/overlap/overlapLevel.js', '../fx/overlapFx.js', '../combat/weapons/tandem.js', './overlapScenes.js', '../packs/overlap.js'])
    assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), 'utf8'), /[\u2013\u2014]/, file);
});
