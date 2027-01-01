import test from 'node:test';
import assert from 'node:assert/strict';
import { SPAWNS, TREES, WALLS, X } from '../world/threedays/layout.js';
import { L11_ARGUE, L11_BRIDGE, L11_INTRO, THREEDAYS_SCENES } from './threedaysScenes.js';

const scenes = Object.values(THREEDAYS_SCENES);
const length = (s) => s.shots.reduce((n, shot) => n + shot.dur, 0);

test('two scenes with a camera, as long as they should be', () => {
  assert.deepEqual(scenes.map((s) => s.id).sort(), ['l11_bridge', 'l11_intro']);
  assert.equal(length(L11_INTRO), 20);
  assert.equal(length(L11_BRIDGE), 40);
  for (const s of scenes) for (const e of [...s.events, ...s.cues, ...s.subtitles]) assert.ok(e.t <= length(s), `${s.id} at ${e.t}`);
});

test('both end where he stands, so nothing jumps', () => {
  for (const [s, sp] of [[L11_INTRO, SPAWNS.park], [L11_BRIDGE, SPAWNS.far]]) {
    const end = s.shots.at(-1).cam.pos.at(-1);
    assert.ok(Math.hypot(end[0] - sp.x, end[2] - sp.z) < 0.3, s.id);
  }
});

test('the camera goes through no wall and no tree', () => {
  for (const s of scenes) {
    for (const { cam } of s.shots) {
      for (let i = 1; i < cam.pos.length; i++) {
        for (let k = 0; k <= 1; k += 0.05) {
          const [x, y, z] = cam.pos[i].map((v, n) => cam.pos[i - 1][n] + (v - cam.pos[i - 1][n]) * k);
          for (const w of WALLS) assert.ok(!(x > w.minX && x < w.maxX && z > w.minZ && z < w.maxZ && y > w.y0 && y < w.y0 + w.h), `${s.id} in ${w.id}`);
          for (const t of TREES) assert.ok(Math.hypot(x - t.x, z - t.z) > 0.5, `${s.id} in a tree`);
        }
      }
    }
  }
});

test('the quarrel can be read: no line over the next, no dashes, done within fifty seconds', () => {
  const lines = [...L11_ARGUE.subtitles, ...scenes.flatMap((s) => s.subtitles)];
  for (const l of lines) {
    assert.ok(!/[\u2013\u2014]/.test(l.text), l.text);
    assert.ok(l.text.length / l.dur < 22, `${l.voice} is too fast`);
  }
  const q = L11_ARGUE.subtitles;
  for (let i = 1; i < q.length; i++) assert.ok(q[i].t >= q[i - 1].t + q[i - 1].dur - 0.01, q[i].voice);
  assert.ok(q.at(-1).t + q.at(-1).dur <= L11_ARGUE.length && L11_ARGUE.length <= 50);
  assert.ok(X(0) > 0);
});
