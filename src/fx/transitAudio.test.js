import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransitAudio, engineHz } from './transitAudio.js';

/** A Web Audio stand in that counts what is connected and what has been let go. */
function fakeSynth() {
  const made = [];
  const param = (value = 0) => ({ value, setTargetAtTime(v) { this.value = v; }, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime() {}, exponentialRampToValueAtTime(v) { assert.ok(v > 0); } });
  const node = (kind, extra = {}) => {
    const n = { kind, connected: false, running: false, connect(d) { assert.ok(d, `${kind} into nothing`); this.connected = true; return d; }, disconnect() { this.connected = false; }, ...extra };
    made.push(n);
    return n;
  };
  const source = (kind, extra) => node(kind, { start() { this.running = true; }, stop(at) { if (at === undefined) this.running = false; }, ...extra });
  const ctx = {
    currentTime: 1,
    createGain: () => node('gain', { gain: param(1) }),
    createBiquadFilter: () => node('filter', { frequency: param(350), Q: param(1) }),
    createOscillator: () => source('osc', { frequency: param(440) }),
    createBufferSource: () => source('buffer', { playbackRate: param(1) }),
    createPanner: () => node('panner', { positionX: param(), positionY: param(), positionZ: param() }),
  };
  const bus = { bus: true };
  return { made, synth: { ctx, sfx: bus, world: bus, sting: bus, noise: { duration: 2 } } };
}
const everything = (a) => {
  const pos = { x: 1, y: 2, z: 3 };
  a.startEngine();
  a.setEngine({ speed: 20, throttle: 1, boost: true, slip: 0.4, grounded: true });
  a.pursuerEngines([{ pos, speed: 20 }, { position: pos, speed: 10, active: false }]);
  a.land(0.6, true); a.bump(0.3); a.scrape(0.5); a.crash(0.8); a.roofGun(pos); a.interceptorGun(pos); a.horn(pos); a.gateAlarm(pos); a.boardClunk();
  a.tick(0.016);
};

test('everything is a safe no op until the context exists, then the engine starts by itself', () => {
  let synth = null;
  const a = createTransitAudio({ audio: { getSynth: () => synth } });
  everything(a);
  assert.deepEqual(a.getState(), { engine: false, hz: 0, pursuers: 0, oneShots: 0 });
  synth = fakeSynth().synth;
  a.setEngine({ speed: 10, throttle: 1 });
  assert.equal(a.getState().engine, true);
  a.dispose();
  createTransitAudio({ audio: {} }).dispose();
});

test('dispose stops every source and disconnects every node, and later calls do nothing', () => {
  const { made, synth } = fakeSynth();
  const a = createTransitAudio({ audio: { getSynth: () => synth } });
  everything(a);
  assert.ok(made.length > 40 && a.getState().oneShots >= 8);
  a.dispose();
  assert.deepEqual(made.filter((n) => n.connected || n.running).map((n) => n.kind), []);
  const count = made.length;
  everything(a);
  assert.equal(made.length, count);
});

test('one shots end, are capped, and an engine that is stopped is let go', () => {
  const { made, synth } = fakeSynth();
  const a = createTransitAudio({ audio: { getSynth: () => synth } });
  a.startEngine();
  a.setEngine({ speed: 5 });
  for (let i = 0; i < 200; i++) a.roofGun();
  assert.ok(a.getState().oneShots <= 26);
  a.stopEngine();
  a.setEngine({ speed: 5 });
  assert.equal(a.getState().engine, false);
  for (let i = 0; i < 40; i++) a.tick(0.05);
  assert.equal(a.getState().oneShots, 0);
  assert.equal(made.filter((n) => n.connected).length, 0);
});

test('the engine goes quiet when nothing drives it (pause) and comes back at the same note', () => {
  const { made, synth } = fakeSynth();
  const a = createTransitAudio({ audio: { getSynth: () => synth } });
  a.startEngine();
  a.setEngine({ speed: 22, throttle: 1 });
  const { hz } = a.getState();
  const out = made.find((n) => n.kind === 'gain' && n.gain.value > 0.2 && n.gain.value < 0.32);
  for (let i = 0; i < 30; i++) a.tick(1 / 60);
  assert.equal(out.gain.value, 0);
  a.setEngine({ speed: 22, throttle: 1 });
  assert.equal(a.getState().hz, hz);
  assert.ok(out.gain.value > 0.2);
});

test('the note follows the speed through the gears', () => {
  assert.ok(engineHz(0) < 40);
  for (const [a, b] of [[1, 5], [7, 12], [14, 20], [21, 27], [27, 32]]) assert.ok(engineHz(b) > engineHz(a) + 5, `${a} to ${b}`);
  assert.ok(engineHz(13.1) < engineHz(12.9), 'drops at a gear change');
  assert.ok(engineHz(25, 1, true) > engineHz(25, 1, false));
  assert.ok(Number.isFinite(engineHz(NaN)) && Number.isFinite(engineHz(500)));
});
