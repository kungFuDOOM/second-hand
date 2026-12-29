import test from 'node:test';
import assert from 'node:assert/strict';
import { createRadioQueue, saySeconds } from './radioQueue.js';
import { RADIO, TRANSIT_BARKS, TRANSIT_LINES, TRANSIT_VOICE_IDS, pickBark } from './transitLines.js';

const LINES = {
  story: { speaker: 'A', text: 'A long story about the arc.', priority: 2, seconds: 4 },
  story2: { speaker: 'A', text: 'More of the story.', priority: 2, seconds: 3 },
  gate: { speaker: 'O', text: 'Gate!', priority: 4, seconds: 1, expires: 5, repeat: true },
  tram: { speaker: 'I', text: 'Tram.', priority: 1, seconds: 2, expires: 3 },
  cut: { speaker: 'O', text: 'Hole!', priority: 4, seconds: 1, expires: 5, cuts: true },
};
function setup(lines = LINES) {
  const shown = [];
  const voices = [];
  let now = 0;
  const radio = createRadioQueue({
    lines,
    hud: { radio: (speaker, text) => shown.push({ t: Math.round(now * 10) / 10, speaker, text }) },
    audio: { playVoice: (id, o) => voices.push([id, o]) },
  });
  const run = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 20); i++) {
      now += 0.05;
      radio.tick(0.05);
    }
  };
  return { radio, shown, voices, run };
}
const texts = (g) => g.shown.map((s) => s.text);

test('one line on the air at a time, in order, after its delay', () => {
  const g = setup();
  g.radio.say('story', { delay: 0.5 });
  g.radio.say('story2');
  g.run(0.2);
  assert.deepEqual(texts(g), [LINES.story2.text], 'the one that is due goes first');
  assert.equal(g.radio.quiet, false);
  g.run(2.7);
  assert.equal(g.shown.length, 1);
  g.run(1);
  assert.deepEqual(texts(g), [LINES.story2.text, LINES.story.text]);
  g.run(5);
  assert.equal(g.radio.quiet, true);
  assert.deepEqual([...g.radio.spoken], ['story2', 'story']);
});

test('a gate call cuts the queue and never talks over a line', () => {
  const g = setup();
  g.radio.say('story');
  g.run(0.1);
  g.radio.say('story2');
  g.radio.say('gate');
  g.run(3);
  assert.equal(g.shown.length, 1);
  g.run(1.2);
  assert.equal(texts(g)[1], 'Gate!');
  g.run(2);
  assert.equal(texts(g)[2], LINES.story2.text);
});

test('a call that cuts does not wait for a bark, but does for a voice', () => {
  const g = setup();
  g.radio.bark('Got one!');
  g.run(0.1);
  g.radio.say('story');
  g.run(0.1);
  assert.deepEqual(texts(g), ['Got one!'], 'a story line waits for the bark');
  g.radio.say('cut');
  g.run(0.1);
  assert.deepEqual(texts(g), ['Got one!', LINES.cut.text]);
  g.run(20);
  assert.equal(texts(g).at(-1), LINES.story.text);
  g.radio.say('story2');
  g.run(0.1);
  g.radio.say('cut');
  g.run(0.1);
  assert.equal(texts(g).at(-1), LINES.story2.text, 'never over a voice');
});

test('first goes ahead of a higher priority', () => {
  const g = setup();
  g.radio.say('gate');
  g.radio.say('story', { first: true });
  g.run(0.1);
  assert.deepEqual(texts(g), [LINES.story.text]);
});

test('a stale call is dropped; its time starts when it is due', () => {
  const g = setup();
  g.radio.say('story');
  g.run(0.1);
  g.radio.say('tram');
  g.run(6);
  assert.equal(g.shown.length, 1, 'the tram has gone by');
  assert.equal(g.radio.quiet, true);
  g.radio.say('tram', { delay: 5 });
  g.run(5.2);
  assert.equal(g.shown.length, 2);
  g.run(3);
  g.radio.say('story2', { expires: 0.5 });
  g.radio.say('gate', { first: true });
  g.run(3);
  assert.equal(g.shown.length, 3, 'expires can be given by the caller');
});

test('recordings play once, a repeat call every time, a place goes along', () => {
  const g = setup();
  for (let i = 0; i < 2; i++) {
    g.radio.say('gate');
    g.run(3);
    g.radio.say('story', { at: { x: 1, y: 2, z: 3 } });
    g.run(6);
  }
  assert.equal(g.shown.length, 4);
  assert.deepEqual(g.voices, [['gate', undefined], ['story', { at: { x: 1, y: 2, z: 3 } }], ['gate', undefined]]);
  g.radio.reset();
  g.radio.say('story');
  g.run(0.1);
  assert.equal(g.voices.length, 4);
});

test('unknown and double lines are refused, barks are text only, clear empties the air', () => {
  const g = setup();
  assert.equal(g.radio.say('nobody'), false);
  assert.equal(g.radio.say('story'), true);
  assert.equal(g.radio.say('story'), false);
  g.run(0.1);
  assert.equal(g.radio.say('story'), false, 'it is on the air');
  g.radio.clear();
  assert.equal(g.radio.quiet, true);
  assert.equal(g.radio.bark('Clear!'), true);
  assert.equal(g.radio.bark(''), false);
  g.run(0.1);
  assert.deepEqual([g.shown.at(-1).speaker, g.shown.at(-1).text], ['CPL OKAFOR', 'Clear!']);
  assert.equal(g.voices.length, 1);
  assert.equal(createRadioQueue({ lines: LINES }).say('story'), true, 'works with no HUD and no sound');
});

// --- The script ----------------------------------------------------------------------------------------------
const PLAIN = /^[A-Z][A-Za-z0-9 ,.!?'-]+[.!?]$/;
test('level 6 lines: known speakers, plain text, no dashes, nothing given away', () => {
  const speakers = new Set(['CONTROL', 'CIVIL NOTICE', 'CPL OKAFOR', 'INES MOREAU', 'COL GARRICK']);
  assert.deepEqual(TRANSIT_VOICE_IDS, Object.keys(TRANSIT_LINES));
  for (const [id, { speaker, text, priority }] of Object.entries(TRANSIT_LINES)) {
    assert.match(id, /^l6_(?!outro)[a-z]+_[a-z0-9_]+$/);
    assert.ok(speakers.has(speaker), speaker);
    assert.ok(Object.values(RADIO).includes(priority), id);
    assert.ok(saySeconds({ text }) < 11, `${id} is too long to say while driving`);
  }
  const all = [...Object.values(TRANSIT_LINES).map((l) => l.text), ...Object.values(TRANSIT_BARKS).flat()];
  for (const text of all) {
    assert.match(text, PLAIN);
    assert.doesNotMatch(text, /[\u2013\u2014]|\s-\s|--/);
    assert.doesNotMatch(text, /\b(god|pray|heaven|hell|soul|angel|star|planet|ancestor|october|closure|same place|anchor|future|past)s?\b/i);
  }
  assert.equal(new Set(all).size, all.length);
});

test('calls about the road beat the story, expire, and can be heard again', () => {
  for (const id of ['l6_okafor_gate_01', 'l6_okafor_gate_02', 'l6_okafor_gap_01']) {
    const l = TRANSIT_LINES[id];
    assert.ok(l.priority > RADIO.story && l.repeat && l.expires < 3 && saySeconds(l) < 3.4, id);
  }
  for (const id of ['l6_ines_tram_01', 'l6_ines_tram_02']) assert.ok(TRANSIT_LINES[id].priority < RADIO.story && TRANSIT_LINES[id].expires <= 4);
  assert.equal(pickBark('gate', 5), TRANSIT_BARKS.gate[1]);
  assert.equal(pickBark('nothing'), '');
});
