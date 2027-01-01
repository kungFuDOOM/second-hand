import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { CollisionWorld } from '../world/collision.js';
import { NOW, ORIGIN_X, ROOMS, SPAWNS, addSolids } from '../world/garrick/layout.js';
import { ACTOR_POSES } from './actorPoses.js';
import { FEED_CROSS, GARRICK_SCENES, L8_INTRO, L8_OUTRO, LOG_CUT, ORDER_SCENE } from './garrickScenes.js';
import { GARRICK_LINES } from '../mission/garrickLines.js';

const length = (s) => s.shots.reduce((n, x) => n + x.dur, 0);
const ends = (v) => (Array.isArray(v[0]) ? v : [v]);
const along = (list, k) => {
  const pts = ends(list);
  const f = Math.min(k, 0.9999) * (pts.length - 1);
  const i = Math.floor(f);
  const b = pts[Math.min(i + 1, pts.length - 1)];
  return pts[i].map((v, j) => v + (b[j] - v) * (f - i));
};
const scenes = Object.entries(GARRICK_SCENES);

test('the opening is 30 s and blends into play, the ending 35 s and fades to the card', () => {
  for (const [id, s] of scenes) assert.equal(s.id, id);
  assert.ok(Math.abs(length(L8_INTRO) - 30) < 1e-6 && L8_INTRO.handoff === 'blend');
  assert.ok(Math.abs(length(L8_OUTRO) - 35) < 1e-6 && L8_OUTRO.handoff === 'fade');
  assert.equal(L8_INTRO.titles.length, 0, 'no title card on the opening');
});

test('subtitles stay inside their scene, one at a time, slow enough to read', () => {
  for (const [id, s] of scenes) {
    let last = 0;
    for (const l of s.subtitles) {
      assert.ok(l.t >= last - 1e-6, `"${l.text}" overlaps the line before`);
      last = l.t + l.dur;
      assert.ok(last <= length(s), `"${l.text}" runs past the end`);
      assert.ok(l.text.length / l.dur <= 18, `"${l.text}" is too fast`);
      assert.match(l.voice, new RegExp(`^${id}_[a-z]+_\\d\\d$`));
    }
    assert.equal(new Set(s.subtitles.map((l) => l.voice)).size, s.subtitles.length);
  }
});

test('ORDER SEVEN: every line is in the script, and none starts before the last can be read', () => {
  const { lines, seconds } = ORDER_SCENE;
  lines.forEach(([id, t], i) => {
    const l = GARRICK_LINES[id];
    assert.ok(l, id);
    assert.ok(t + l.text.length / 14 + 0.8 <= (lines[i + 1]?.[1] ?? seconds), id);
  });
});

test('cues and events are in time, move only who is on stage, and use poses that exist', () => {
  for (const [id, s] of scenes) {
    const end = length(s);
    const on = new Set(s.actors.map((a) => a.id));
    for (const a of s.actors) if (a.pose) assert.ok(ACTOR_POSES[a.pose], a.pose);
    for (const c of [...s.cues].sort((a, b) => a.t - b.t)) {
      assert.ok(c.t <= end, `${id}: cue at ${c.t}`);
      if (c.type === 'spawn') on.add(c.id);
      else assert.ok(on.has(c.id), `${id}: ${c.type} ${c.id} at ${c.t} is off stage`);
      if (c.type === 'despawn') on.delete(c.id);
      if (c.pose) assert.ok(ACTOR_POSES[c.pose], c.pose);
    }
    for (const e of s.events) assert.ok(e.t >= 0 && e.t + (e.name === 'lamp' ? e.dur : 0) <= end + 1e-6, `${id}: ${e.name} at ${e.t}`);
  }
});

test('the beats: Holt goes on the cut to the screens, and the recording stops in the middle of a sentence', () => {
  const hook = (s, id) => s.events.find((e) => e.id === id)?.t;
  assert.ok(hook(L8_INTRO, 'feed_cross') === FEED_CROSS && L8_INTRO.shots[0].dur === FEED_CROSS);
  assert.ok(L8_INTRO.cues.some((c) => c.type === 'despawn' && c.id === 'holt' && c.t === FEED_CROSS));
  const last = L8_OUTRO.subtitles.at(-1);
  assert.ok(last.text.endsWith('...') && Math.abs(last.t + last.dur - LOG_CUT) < 1e-6);
  assert.ok(hook(L8_OUTRO, 'log_play') < L8_OUTRO.subtitles[0].t && hook(L8_OUTRO, 'log_cut') === LOG_CUT && hook(L8_OUTRO, 'load_pistol') > LOG_CUT + 3, 'silence first');
});

test('the cameras in the rooms stay in the room and out of everything solid', () => {
  const world = addSolids(new CollisionWorld('now'), NOW);
  for (const [shots, r] of [[L8_INTRO.shots.slice(1), ROOMS.post], [L8_OUTRO.shots, ROOMS.log]]) {
    for (const shot of shots) for (let k = 0; k <= 20; k++) {
      const [x, y, z] = along(shot.cam.pos, k / 20);
      assert.ok(x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ && y > 0.2 && y < r.h, `camera at ${x - ORIGIN_X}, ${y}, ${z}`);
      assert.ok(!world.testOverlap(x, y - 0.1, z, 0.12, 0.2, 0.001), `camera in something solid at ${x - ORIGIN_X}, ${y}, ${z}`);
    }
  }
  const [x, , z] = L8_INTRO.shots.at(-1).cam.pos.at(-1);
  assert.ok(x === SPAWNS.post.x && z === SPAWNS.post.z, 'it ends in his eyes, where play begins');
});

test('the actors the pictures are about are in frame', () => {
  const seen = (shot, k, [x, y, z]) => {
    const cam = new THREE.PerspectiveCamera(along(shot.cam.fov.map((f) => [f]), k)[0], 16 / 9, 0.05, 200);
    cam.position.set(...along(shot.cam.pos, k));
    cam.lookAt(...along(shot.cam.look, k));
    cam.updateMatrixWorld();
    const p = new THREE.Vector3(x, y, z).project(cam);
    return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1;
  };
  const holt = L8_INTRO.actors.find((a) => a.id === 'holt').at;
  const him = L8_OUTRO.actors[0].at;
  for (const k of [0, 0.5, 1]) {
    assert.ok(seen(L8_INTRO.shots[0], k, [holt[0], 1.5, holt[2]]), 'Holt on the recording');
    for (const i of [0, 2, 3]) assert.ok(seen(L8_OUTRO.shots[i], k, [him[0], 1.62, him[2]]), `Garrick in shot ${i + 1} at ${k}`);
  }
});

test('no long dash in any file of the level, signs and screens included', () => {
  const src = new URL('../', import.meta.url);
  const files = ['cinematics/garrickScenes.js', 'mission/garrick.js', 'mission/garrickLines.js', 'packs/garrick.js', 'packs/garrick.meta.js', 'combat/weapons/provost.js', 'viewmodel/weapons/provost.js', 'viewmodel/tetherRig.js', 'render/garrickLights.js', 'fx/garrickFx.js', 'fx/garrickAudio.js',
    ...readdirSync(new URL('world/garrick/', src)).map((f) => `world/garrick/${f}`)];
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, src), 'utf8'), /[\u2013\u2014]/, f);
});
