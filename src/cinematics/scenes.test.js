import test from 'node:test';
import assert from 'node:assert/strict';
import { CUTSCENES, sceneVoiceIds } from './scenes.js';
import { ACTOR_POSES } from './actorPoses.js';
import { STING_IDS } from '../fx/stings.js';
import { CORE, COVER, DOOR_H, DOOR_HALF, FLOORS, LIFT, ORIGIN_X } from '../world/recovery/layout.js';

const ENDINGS = ['l2_outro', 'l3_outro', 'l5_outro', 'l6_outro', 'l7_outro'];
/** Seconds a level ending may last. */
const SPAN = { l2_outro: [14, 30], l3_outro: [14, 30], l5_outro: [24, 38], l6_outro: [30, 45], l7_outro: [35, 50] };
const length = (scene) => scene.shots.reduce((s, x) => s + x.dur, 0);

test('the level endings hand over to the end card under a fade', () => {
  for (const id of ENDINGS) {
    const s = CUTSCENES[id];
    assert.equal(s.id, id);
    assert.equal(s.handoff, 'fade');
    const [min, max] = SPAN[id];
    assert.ok(length(s) > min && length(s) < max, `${id} lasts ${length(s)}`);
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

// --- Level 5 -----------------------------------------------------------------------------------------------
const l5 = CUTSCENES.l5_outro;
/** What stands in 2650 at the east end of the core, as boxes in world space (the door is open or shut by the scene). */
const wall = (minX, maxX, minY, maxY, minZ, maxZ) => ({ minX, maxX, minY, maxY, minZ, maxZ });
const SOLID = [
  ...COVER.filter((c) => c.timeline === 1).map((c) => wall(c.minX, c.maxX, 0, c.h, c.minZ, c.maxZ)),
  wall(CORE.maxX, LIFT.minX, 0, CORE.height, -CORE.halfZ, -DOOR_HALF),
  wall(CORE.maxX, LIFT.minX, 0, CORE.height, DOOR_HALF, CORE.halfZ),
  wall(CORE.maxX, LIFT.minX, DOOR_H, CORE.height, -DOOR_HALF, DOOR_HALF),
];
const inRoom = (r, [x, y, z], d) => x > r.minX + d && x < r.maxX - d && Math.abs(z) < r.halfZ - d && y > r.floorY && y < r.height - d;
const gap = (b, [x, y, z]) => Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minY - y, 0, y - b.maxY), Math.max(b.minZ - z, 0, z - b.maxZ));

test('level 5 ending: every camera is in the core or the lift, clear of the walls and the cover', () => {
  l5.shots.forEach((shot, i) => {
    const [a, b = a] = shot.cam.pos;
    for (let k = 0; k <= 20; k++) {
      const p = a.map((v, j) => v + ((b[j] - v) * k) / 20);
      assert.ok(inRoom(CORE, p, 0.3) || inRoom(LIFT, p, 0.3), `shot ${i + 1} leaves the room at ${p}`);
      for (const box of SOLID) assert.ok(gap(box, p) > 0.3, `shot ${i + 1} is ${gap(box, p)} from something solid at ${p}`);
    }
  });
});

test('level 5 ending: every mark and every path is on the deck and clear of what stands there', () => {
  const deck = FLOORS.filter((f) => f.timeline === 1 && f.y === 0);
  const check = (p, what) => {
    assert.equal(p[1], 0, `${what} is off the floor`);
    assert.ok(deck.some((f) => p[0] > f.minX && p[0] < f.maxX && p[2] > f.minZ && p[2] < f.maxZ), `${what} stands on nothing at ${p}`);
    for (const box of SOLID) assert.ok(gap(box, [p[0], 0.9, p[2]]) > 0.3, `${what} is in something solid at ${p}`);
  };
  const at = new Map();
  const steps = [...l5.actors.map((a) => ({ t: 0, ...a, type: 'spawn' })), ...l5.cues].sort((a, b) => a.t - b.t);
  for (const c of steps) {
    if (c.type === 'spawn') {
      check(c.at, `${c.id} at ${c.t}`);
      at.set(c.id, c.at);
    } else if (c.type === 'move') {
      for (const to of c.path) {
        const from = at.get(c.id);
        for (let k = 0; k <= 12; k++) check(from.map((v, j) => v + ((to[j] - v) * k) / 12), `${c.id} on the way at ${c.t}`);
        at.set(c.id, to);
      }
    }
    if (c.pose) assert.ok(ACTOR_POSES[c.pose], `no pose ${c.pose}`);
  }
  for (const s of l5.sfx) if (s.at) assert.ok(s.at[0] > ORIGIN_X, `${s.name} is not in this level`);
});

test('level 5 ending: the beats are there, in order', () => {
  const hooks = l5.events.filter((e) => e.name === 'hook').sort((a, b) => a.t - b.t).map((e) => e.id);
  assert.deepEqual(hooks, ['lift_hold', 'lights_out', 'emergency', 'lift_slam', 'lights_out']);
  const said = (re) => l5.subtitles.find((l) => re.test(l.voice)).t;
  const dark = l5.events.find((e) => e.id === 'lights_out').t;
  const face = l5.cues.find((c) => c.variant === 'marsh').t;
  assert.ok(dark < face && face < said(/marsh_02/), 'the mask is off before he gives the order');
  assert.ok(said(/marsh_02/) < said(/notice/) && said(/notice/) < said(/garrick_01/) && said(/garrick_02/) < said(/wren/));
  assert.ok(l5.titles.some((t) => t.style === 'name' && /MARSH/.test(t.title)));
  assert.ok(l5.titles.some((t) => t.style === 'sting' && t.place === 'NEXT SHIFT'));
  assert.ok(!l5.subtitles.some((l) => /HOLT/.test(l.speaker)), 'Holt does not talk about it');
});

test('level 5 ending: slow enough to read, and every sound has a synth or a sample behind it', () => {
  for (const l of l5.subtitles) assert.ok(l.dur >= 2 && l.text.length / l.dur <= 18, `"${l.text}" is too fast`);
  assert.equal(sceneVoiceIds(l5).length, l5.subtitles.length);
  const synth = ['enemyShot', 'telegraph', 'tick', 'deny', 'bodyHit', 'explosion', 'chargeBeep'];
  for (const s of l5.sfx) assert.ok(synth.includes(s.name) || STING_IDS.includes(s.name), `unknown sound ${s.name}`);
});
