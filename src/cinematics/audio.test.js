import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CUTSCENES, sceneVoiceIds } from './scenes.js';
import { RECOVERY_LINES, RECOVERY_VOICE_IDS } from '../mission/recoveryLines.js';
import { createStings } from '../fx/stings.js';
import { createMusicDirector, recoveryCue } from '../fx/musicDirector.js';

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// The recordings level 5 asks for. The VO manifest is written from these two lists.
test('level 5 voice ids are complete: every id in the code has a line, every line is spoken', () => {
  const outro = sceneVoiceIds(CUTSCENES.l5_outro);
  const mission = source('../mission/recovery.js');
  const used = new Set(mission.match(/\bl5_(?!outro)[a-z]+_[a-z_]+\b/g));
  assert.deepEqual([...used].sort(), [...RECOVERY_VOICE_IDS].sort());
  const all = [...RECOVERY_VOICE_IDS, ...outro];
  assert.equal(new Set(all).size, all.length);
  for (const id of all) assert.match(id, /^l5_[a-z]+_[a-z0-9_]+$/);
  for (const id of outro) assert.match(id, /^l5_outro_[a-z]+_\d\d$/);
  assert.match(source('../main.js'), /recovery: \[\.\.\.RECOVERY_VOICE_IDS, \.\.\.sceneVoiceIds\(CUTSCENES\.l5_outro\)\]/);
});

test('level 5 lines: known speakers, plain text, no dashes', () => {
  const lines = [...Object.values(RECOVERY_LINES), ...CUTSCENES.l5_outro.subtitles];
  const speakers = new Set(['CONTROL', 'DR SATO', 'CPL OKAFOR', 'SPC BRANDT', 'COL GARRICK', 'ASF COL GARRICK', 'ASF PVT MARSH', 'LONGCASE LOG', 'CIVIL NOTICE']);
  for (const { speaker, text } of lines) {
    assert.ok(speakers.has(speaker), speaker);
    assert.match(text, /^[A-Z][A-Za-z0-9 ,.!?']+[.!?]$/, text);
    assert.doesNotMatch(text, /\b(god|pray|heaven|hell|soul|angel|star|planet|orbit|galaxy)s?\b/i);
  }
});

function fakeGraph() {
  const node = () => ({ gain: { value: 1 }, connect: (n) => n, disconnect() {} });
  const ctx = {
    state: 'running', currentTime: 0, createGain: node,
    createBufferSource: () => ({ connect: (n) => n, start() {}, stop() {} }),
    decodeAudioData: async () => ({ duration: 2 }),
  };
  return { ctx, bus: node() };
}

test('a sting without a file is never requested and play() says so', async () => {
  const graph = fakeGraph();
  const asked = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(url);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) };
  };
  try {
    const make = (files) => createStings({ assetUrl: (p) => p, getGraph: () => graph, createPanner: () => null, files });
    const without = make(['sfx-bulkhead-slam.mp3']);
    await without.preload();
    assert.deepEqual(asked, ['assets/audio/sfx-bulkhead-slam.mp3']);
    assert.equal(without.play('gridDown'), false);
    assert.equal(without.play('copyDone'), false);
    assert.equal(without.play('no_such_sting'), false);
    assert.equal(without.play('bulkheadSlam'), true);
    assert.equal(asked.length, 1);
    const having = make(['sfx-grid-down.mp3', 'sfx-copy-done.mp3']);
    await having.preload();
    assert.equal(having.play('gridDown'), true);
    assert.equal(having.play('copyDone'), true);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('level 5 music: tension, fights, silence for the log, a drop when the grid goes, silence at the end', () => {
  const cue = (stepId, more = {}, silence = 0) => recoveryCue({ stepId, ...more }, silence).state;
  assert.equal(cue('lab_arrive'), 'rimQuiet');
  assert.equal(cue('cells_fight'), 'auto');
  assert.equal(cue('core_files'), 'auto');
  assert.equal(cue('core_files', { copying: true }), 'off');
  assert.equal(cue('core_hold', { wave: 1 }), 'rimClimax');
  assert.equal(cue('core_hold', { wave: 1 }, 2), 'off');
  assert.equal(cue('core_escape', { ending: true }), 'off');

  const mission = { active: true, missionId: 'recovery', stepIndex: 9, stepId: 'core_hold', wave: 1, blackout: 0, ending: false };
  const enemies = [];
  let timeline = 1;
  let state = null;
  const director = createMusicDirector({
    audio: { setMusicState: (s) => (state = s) },
    player: { dead: false, pos: { x: 0, y: 0, z: 0 } },
    getEnemies: () => ({ getList: () => enemies }),
    getTimeline: () => timeline,
    getMission: () => ({ getState: () => mission }),
    isCinematic: () => false,
    isLive: () => true,
  });
  const run = (seconds) => {
    for (let i = 0; i < seconds * 20; i++) director.tick(0.05);
    return state;
  };
  assert.equal(run(1), 'rimClimax');
  mission.blackout = 1;
  assert.equal(run(1), 'off');
  mission.blackout = 0.8;
  assert.equal(run(5), 'rimClimax', 'it comes back with the second wave');
  // A checkpoint loaded in the dark has no drop.
  mission.blackout = 0;
  run(0.1);
  Object.assign(mission, { stepId: 'core_escape', blackout: 0.8 });
  assert.equal(run(0.1), 'rimClimax');
  // Fights follow the era Holt is in, like in the other levels.
  Object.assign(mission, { stepId: 'cells_fight', blackout: 0 });
  run(7);
  assert.equal(state, 'rimQuiet');
  enemies.push({ timeline: 0, state: 'COMBAT', position: { x: 5, z: 0 } });
  assert.equal(run(1), 'rimQuiet');
  timeline = 0;
  assert.equal(run(1), 'rimFight');
});

test('a line can come from a place in the room, and keeps it over a pause', async () => {
  const panners = [];
  const param = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} });
  const node = () => ({ gain: param(), connect: (n) => n, disconnect() {} });
  const ctx = {
    ...fakeGraph().ctx, createGain: node, addEventListener() {},
    createPanner: () => {
      const p = { ...node(), positionX: param(), positionY: param(), positionZ: param() };
      panners.push(p);
      return p;
    },
  };
  const kept = { window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch };
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  try {
    const { createMusicMixer } = await import('../fx/music.js');
    const mixer = createMusicMixer({ assetUrl: (p) => p });
    mixer.attach(ctx, node());
    assert.equal(await mixer.playVoice('l5_wren_intro'), true);
    assert.equal(panners.length, 0, 'the radio is in his ear');
    assert.equal(await mixer.playVoice('l5_log_transit', { at: { x: 1716.9, y: 1.4, z: 0 } }), true);
    assert.equal(panners.length, 1);
    assert.equal(panners[0].positionX.value, 1716.9);
    mixer.setCutscenePaused(true);
    mixer.setCutscenePaused(false);
    assert.equal(panners.length, 2);
    assert.equal(panners[1].positionX.value, 1716.9);
    mixer.dispose();
  } finally {
    Object.assign(globalThis, kept);
  }
});
