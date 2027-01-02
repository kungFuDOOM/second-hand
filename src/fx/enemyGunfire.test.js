import test from 'node:test';
import assert from 'node:assert/strict';
import { ENEMY_GUN_PROFILES, MAX_ENEMY_VOICES, createEnemyGunfire, distanceGain, enemyGunFor, gunfireAtDistance, renderShot, renderTail } from './enemyGunfire.js';

const RATE = 32000;
const names = Object.keys(ENEMY_GUN_PROFILES);
const energy = (d, from, to) => d.subarray(Math.round(from * RATE), Math.round(to * RATE)).reduce((a, v) => a + v * v, 0);
/** Share of the energy below `hz`, through a one pole filter. */
function lowShare(d, hz) {
  const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE);
  let lp = 0, low = 0, all = 0;
  for (const v of d) { lp += k * (v - lp); low += lp * lp; all += v * v; }
  return low / all;
}

test('every round is a shot: a hard front, no clipping, gone in a third of a second and never a held note', () => {
  for (const name of names) {
    const d = renderShot(name, 0);
    const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(peak > 0.85 && peak < 0.95, `${name} ${peak}`);
    const first = d.findIndex((v) => Math.abs(v) > 0.45 * peak) / RATE;
    assert.ok(first < 0.008, `${name} starts after ${first} s`);
    assert.ok(energy(d, 0, 0.09) > 0.7 * energy(d, 0, 0.34), name);
    assert.ok(energy(d, 0.28, 0.34) < 0.002 * energy(d, 0, 0.34), name);
    assert.ok(Math.abs(d.reduce((a, v) => a + v, 0) / d.length) < 0.01, `${name} has an offset`);
  }
});

test('four variants of each class differ, and the classes differ more', () => {
  const apart = (a, b) => { let s = 0, t = 0; for (let i = 0; i < a.length; i++) { s += (a[i] - b[i]) ** 2; t += a[i] ** 2 + b[i] ** 2; } return s / t; };
  for (const name of names) for (let v = 1; v < 4; v++) assert.ok(apart(renderShot(name, 0), renderShot(name, v)) > 0.05);
  assert.ok(lowShare(renderShot('heavy', 0), 250) > lowShare(renderShot('sidearm', 0), 250) + 0.05, 'the heavy gun has the weight');
});

test('distance darkens the hit, weakens it and leaves the tail', () => {
  let last = gunfireAtDistance(0);
  for (const d of [10, 25, 45, 80]) {
    const here = gunfireAtDistance(d);
    assert.ok(here.cutoff < last.cutoff && here.dry <= last.dry && here.tail >= last.tail && distanceGain(d) < distanceGain(0));
    last = here;
  }
  assert.ok(gunfireAtDistance(5).cutoff > 10000 && gunfireAtDistance(60).cutoff < 1500);
  assert.ok(gunfireAtDistance(40, ENEMY_GUN_PROFILES.marksman).cutoff > 2 * gunfireAtDistance(40).cutoff, 'a marksman carries');
});

test('the gun goes with what he carries', () => {
  assert.deepEqual([{ role: 'marksman', variant: 'asf' }, { armored: true, variant: 'asf' }, { variant: 'asf' }, { variant: 'voss' }, {}].map(enemyGunFor), ['marksman', 'heavy', 'carbine', 'sidearm', 'salvage']);
});

function fakeContext({ panner = true } = {}) {
  const live = new Set();
  const made = { buffers: 0, pans: [] };
  const param = (value = 0) => ({ value, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime() {}, cancelScheduledValues() {} });
  const node = (extra = {}) => { const n = { connect() { live.add(n); }, disconnect() { live.delete(n); }, ...extra }; return n; };
  const ctx = {
    currentTime: 0,
    createGain: () => node({ gain: param(1) }),
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createBufferSource: () => node({ playbackRate: param(1), start() {}, stop() { this.stopped = true; } }),
    createStereoPanner: () => { const n = node({ pan: param() }); made.pans.push(n.pan); return n; },
    createBuffer: (_c, length) => { made.buffers += 1; const d = new Float32Array(length); return { getChannelData: () => d }; },
    ...(panner ? { createPanner: () => node({ positionX: param(), positionY: param(), positionZ: param() }) } : {}),
  };
  return { ctx, live, made };
}

test('a long firefight keeps to the voice cap, makes no new buffers and lets every node go', () => {
  const { ctx, live, made } = fakeContext();
  const guns = createEnemyGunfire({ ctx, destination: {} });
  const voices = [];
  for (let i = 0; i < 200; i++) voices.push(guns.play({ x: i % 9, y: 1, z: -12 }, { profile: 'carbine' }));
  const s = guns.getState();
  assert.equal(s.voices, MAX_ENEMY_VOICES);
  assert.equal(s.maxVoices, MAX_ENEMY_VOICES);
  assert.equal(s.stolen, 200 - MAX_ENEMY_VOICES);
  assert.equal(made.buffers, 5, 'four rounds and a tail');
  for (const v of voices) v.sources[1].onended?.();
  assert.equal(guns.getState().voices, 0);
  assert.equal(live.size, 3, 'only the bus, its compressor and the trim are left');
  guns.dispose();
  assert.equal(live.size, 0);
});

test('without a panner node left is left and right is right', () => {
  const { ctx, made } = fakeContext({ panner: false });
  const guns = createEnemyGunfire({ ctx, destination: {} });
  guns.setListener({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
  guns.play({ x: 10, y: 0, z: 0 });
  guns.play({ x: -10, y: 0, z: 0 });
  guns.setListener({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  guns.play({ x: 0, y: 0, z: 10 }); // facing +X, +Z is to the right
  assert.ok(made.pans[0].value > 0.5 && made.pans[1].value < -0.5 && made.pans[2].value > 0.5);
});

test('everything it ever keeps in memory is under two megabytes', () => {
  const bytes = 4 * (names.length * 4 * renderShot('carbine').length + renderTail('indoor').length + renderTail('open').length);
  assert.ok(bytes < 2e6, `${bytes}`);
});
