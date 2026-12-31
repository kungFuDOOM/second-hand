import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './testHarness.js';
import { slotOf } from './arsenal.js';
import { ACTIONS } from '../core/input.js';
import { LANCE_TUNING, SWITCH_TIMES, WEAPON_TUNING, createWeapon, lanceDamage } from './weapon.js';
import { createLanceAudio } from './lanceAudio.js';
import { createLanceKit } from '../viewmodel/lanceKit.js';

const DT = 1 / 60;

/** A man, a plate of steel or a machine straight ahead at `z`, and the lance in hand. `aim.x` turns the eye off it. */
function setup({ z = -8, machine = false, wall = null, health = 100, provider = {}, head = false } = {}) {
  const events = [];
  const aim = { x: 0 };
  const calls = { bodyHits: 0, gunshots: 0 };
  const makeBody = (id, x) => ({
    id, active: true, state: 'ATTACK', timeline: 1, pos: { x, y: 0, z }, health, taken: [],
    hit(_p, _n, damage) {
      if (this.health <= 0) return { hit: false };
      this.health -= damage;
      this.taken.push(damage);
      if (this.health <= 0) this.state = 'DEAD';
      return { hit: true, targetId: id, killed: this.health <= 0 };
    },
  });
  const man = makeBody('s0', 0);
  const second = makeBody('s1', 3);
  const cast = (bodies, o, d, max) => {
    for (const b of bodies) {
      const k = (z - o.z) / d.z;
      const x = o.x + d.x * k;
      if (b.health > 0 && k > 0 && k <= max && Math.abs(x - b.pos.x) < 0.3) return { hit: true, distance: k, point: o.clone().addScaledVector(d, k), normal: new THREE.Vector3(0, 0, 1), enemy: b, isHead: head };
    }
    return null;
  };
  const player = { dead: false, canFire: true, adsBlend: 1, horizSpeed: 0, grounded: true, sprintBlend: 0, pos: { x: 0, y: 0, z: 0 } };
  const weapon = createWeapon({
    player,
    cameraRig: { getAimRay: (_p, o, d) => (o.set(0, 1.6, 0), d.set(aim.x, 0, z).normalize()), addRecoilKick() {}, addFireKick() {}, addShove() {}, addViewPunch() {} },
    getEnemies: () => ({ enemies: [man, second], raycast: (o, d, max) => (machine ? null : cast([man, second], o, d, max)) }),
    getCollision: () => ({ raycast: (o, d, max) => (wall && wall <= max ? { distance: wall, point: o.clone().addScaledVector(d, wall), normal: new THREE.Vector3(0, 0, 1) } : null) }),
    getTimeline: () => 1,
    audio: { playBodyHit: () => (calls.bodyHits += 1), playGunshot: () => (calls.gunshots += 1) },
    events: { emit: (name, ev) => events.push({ name, ...ev }) },
  });
  if (provider) weapon.setExtraTargets({ ...(machine ? { raycast: (o, d, max) => cast([man], o, d, max) } : {}), ...provider });
  const run = (seconds, cmd = null) => { for (let i = 0; i < Math.round(seconds / DT); i++) weapon.tick(DT, cmd); };
  weapon.unlock('lance');
  run(SWITCH_TIMES.holster + SWITCH_TIMES.draw + 0.05);
  const named = (name) => events.filter((e) => e.name === name);
  /** Holds the trigger until the man is down. */
  const timeToKill = () => {
    let t = 0;
    while (man.health > 0 && t < 20) {
      weapon.tick(DT, { fire: true, firePressed: t === 0 });
      t += DT;
    }
    return t;
  };
  return { weapon, man, second, aim, events, named, calls, run, player, timeToKill };
}
const HOLD = { fire: true };

test('the Cinder-8 is slot 8, comes full and burns a unit of fuel a tick', () => {
  assert.equal(slotOf('lance'), 8);
  assert.ok(ACTIONS.includes('weapon8'));
  assert.ok(ACTIONS.includes('weapon9') && ACTIONS.includes('weapon10') && ACTIONS.includes('weapon11') && ACTIONS.includes('weapon12'));
  const { weapon, run, calls } = setup({ health: 1e6 });
  assert.deepEqual([weapon.active, weapon.name, weapon.ammo, weapon.reserve, weapon.maxReserve], ['lance', 'Cinder-8', 100, 200, 300]);
  run(1.6, HOLD);
  assert.ok(Math.abs(100 - weapon.ammo - 1.6 / LANCE_TUNING.fireInterval) <= 1, `${weapon.ammo}`);
  assert.equal(calls.gunshots, 0, 'a beam is not a row of shots');
  run(0.5);
  weapon.tick(DT, { weapon1Pressed: true });
  run(0.6);
  weapon.tick(DT, { weapon8Pressed: true });
  run(0.6);
  assert.equal(weapon.active, 'lance');
});

test('its fuel can be asked for with another gun in hand', () => {
  const { weapon, run } = setup({ health: 1e6 });
  assert.equal(weapon.roundsOf('lance'), 300);
  run(1.6, HOLD);
  const left = weapon.ammo + weapon.reserve;
  assert.ok(left < 300);
  weapon.tick(DT, { weapon1Pressed: true });
  run(SWITCH_TIMES.holster + SWITCH_TIMES.draw + 0.05);
  assert.deepEqual([weapon.active, weapon.roundsOf('lance'), weapon.roundsOf('pistol')], ['pistol', left, weapon.ammo + weapon.reserve]);
  weapon.lock('lance');
  assert.equal(weapon.roundsOf('lance'), 0, 'nothing in a gun he does not carry');
});

test('it burns hotter on the same body, up to 2.6 times, and holds there', () => {
  assert.equal(lanceDamage(0), 9);
  assert.ok(Math.abs(lanceDamage(1) / 9 - 2.6) < 0.06);
  const { man, weapon, run } = setup({ health: 1e6 });
  run(2, HOLD);
  const { taken } = man;
  assert.equal(taken[0], 9);
  assert.ok(taken.every((d, i) => i === 0 || d >= taken[i - 1]));
  assert.equal(taken.at(-1), lanceDamage(1));
  assert.equal(taken[Math.ceil(1.1 / 0.08) + 1], lanceDamage(1), 'after 1.1 s');
  assert.equal(weapon.getState().heat, 1);
});

test('the heat is gone 0.35 s after the trigger is let go, and never moves on to the next man', () => {
  const s = setup({ health: 1e6 });
  s.run(1.3, HOLD);
  s.run(0.1);
  s.run(0.02, HOLD);
  assert.ok(s.man.taken.at(-1) > 9 && s.man.taken.at(-1) < lanceDamage(1), 'still warm after a blink');
  s.run(0.4);
  s.run(0.02, HOLD);
  assert.equal(s.man.taken.at(-1), 9);
  s.run(1.3, HOLD);
  s.aim.x = 3;
  s.run(0.1, HOLD);
  assert.equal(s.second.taken[0], 9);
});

test('a lone trooper lasts 0.7 to 0.9 s, a head only a little less', () => {
  const body = setup().timeToKill();
  const head = setup({ head: true }).timeToKill();
  assert.ok(body >= 0.7 && body <= 0.9, `${body}`);
  assert.ok(head < body && head > body * 0.75, `${head}`);
});

test('a machine takes 1.8 times as much', () => {
  for (const heat of [0, 0.5, 1]) assert.ok(Math.abs(lanceDamage(heat, { vehicle: true }) / lanceDamage(heat) - 1.8) < 0.06);
  const s = setup({ machine: true, health: 1e6 });
  s.run(0.05, HOLD);
  assert.equal(s.man.taken[0], 16);
  assert.equal(s.weapon.getState().lastShot.hitCategory, 'vehicle');
  assert.equal(s.named('lanceBurn')[0].category, 'vehicle');
});

test('it reaches 26 m and no further', () => {
  const near = setup({ z: -25.5 });
  near.run(0.3, HOLD);
  assert.ok(near.man.taken.length > 0);
  const far = setup({ z: -27 });
  far.run(0.3, HOLD);
  assert.equal(far.man.taken.length, 0);
  assert.equal(far.named('lanceBurn').length, 0, 'thin air does not burn');
});

test('markers and thuds come no faster than the SMG makes them, and add up to the damage done', () => {
  const s = setup({ health: 1e6 });
  s.run(2, HOLD);
  assert.ok(s.calls.bodyHits <= 2 / WEAPON_TUNING.fireInterval, `${s.calls.bodyHits}`);
  assert.equal(s.named('hitmarker').length, s.calls.bodyHits);
  const done = s.man.taken.reduce((a, b) => a + b, 0);
  const seen = s.named('hit').reduce((a, e) => a + e.damage, 0);
  assert.ok(done - seen >= 0 && done - seen <= lanceDamage(1), `${done} ${seen}`);
});

test('lanceBurn: at most five a second, and the kill is one of them', () => {
  const s = setup();
  s.timeToKill();
  const burns = s.named('lanceBurn');
  assert.ok(burns.length >= 3 && burns.length <= 6, `${burns.length}`);
  const last = burns.at(-1);
  assert.deepEqual([last.hit, last.killed, last.category, last.timeline], [true, true, 'enemy', 1]);
  assert.ok(last.heat > 0.4 && last.heat <= 1);
  assert.equal(s.named('kill')[0].weapon, 'lance');
});

test('a wall it lingers on heats up too', () => {
  const s = setup({ z: -20, wall: 5, health: 1e6 });
  s.run(1.4, HOLD);
  const burns = s.named('lanceBurn');
  assert.equal(burns.at(-1).category, 'world');
  assert.equal(burns.at(-1).hit, false);
  assert.ok(burns.at(-1).heat > 0.9, `${burns.at(-1).heat}`);
});

test('the kit hears every frame of the beam and exactly one end to it, however it ends', () => {
  const ends = {
    release: (s) => s.run(0.05),
    sprint: (s) => { s.player.canFire = false; s.run(0.05, HOLD); },
    death: (s) => { s.player.dead = true; s.run(0.05, HOLD); },
    holster: (s) => { s.weapon.tick(DT, { fire: true, weapon1Pressed: true }); s.run(0.1, HOLD); },
    empty: (s) => { s.weapon.setAmmo(0); s.run(0.05, HOLD); },
    reset: (s) => { s.weapon.reset(); s.run(0.05); },
    'level gone': (s) => s.weapon.setExtraTargets(null),
  };
  for (const [name, end] of Object.entries(ends)) {
    const log = { beam: 0, stop: 0 };
    const s = setup({ health: 1e6, provider: { lance: { beam: () => (log.beam += 1), stop: () => (log.stop += 1) } } });
    s.run(0.5, HOLD);
    assert.equal(log.beam, 30, name);
    end(s);
    assert.equal(log.stop, 1, name);
    assert.equal(s.weapon.getState().burning, false, name);
  }
});

test('no provider, an empty one, or one with only a launcher: it still burns', () => {
  for (const provider of [null, {}, { launcher: {} }]) assert.ok(setup({ provider }).timeToKill() < 1);
});

test('the kit draws beam, cut and hot metal in the era it is fired in, and cools to nothing', () => {
  const scene = new THREE.Scene();
  const lights = [];
  const late = new Set();
  const fx = { addLate: (f) => (late.add(f), () => late.delete(f)), getWorldMuzzlePosition: (o) => o.set(0.1, 1.4, -0.6), spawnBurn: () => (fx.burns = (fx.burns ?? 0) + 1) };
  const settings = { quality: 'High', state: { reducedFlash: false } };
  const kit = createLanceKit({ scene, audio: null, fx, settings, getTimeline: () => 1 });
  kit.bind({ lighting: { setMuzzleFlashLight: (pos, k) => lights.push(pos ? k : 0) }, camera: new THREE.PerspectiveCamera() });
  const frame = (n) => { for (let i = 0; i < n; i++) for (const draw of late) draw(DT, DT); };
  const to = new THREE.Vector3(0, 1.5, -6);
  const normal = new THREE.Vector3(0, 0, 1);
  const [then, now] = kit.root.children;
  frame(2);
  assert.deepEqual([then.visible, now.visible], [false, false]);
  for (let i = 0; i < 60; i++) {
    to.x = i * 0.01;
    kit.beam(to, normal, i / 60, 'world', 1);
    frame(1);
  }
  assert.deepEqual([then.visible, now.visible], [false, true]);
  assert.ok(now.count > 6 && now.count <= now.instanceMatrix.count, `${now.count}`);
  assert.ok(now.instanceMatrix.array.every(Number.isFinite));
  assert.equal(now.layers.mask, 4);
  assert.ok(fx.burns > 5 && fx.burns < 60);
  assert.ok(lights.at(-1) > 0.5);
  const bright = lights.at(-1);
  settings.state.reducedFlash = true;
  frame(1);
  assert.ok(lights.at(-1) < bright * 0.6);
  kit.stop();
  frame(20);
  assert.equal(lights.at(-1), 0);
  assert.ok(now.visible, 'the metal is still hot');
  frame(300);
  assert.equal(now.visible, false);
  kit.setWarmupVisible(true, new THREE.PerspectiveCamera());
  assert.deepEqual([then.count, then.layers.mask], [3, 1]);
  kit.setWarmupVisible(false);
  assert.deepEqual([then.visible, then.layers.mask], [false, 2]);
  kit.dispose();
  assert.deepEqual([scene.children.length, late.size], [0, 0]);
});

test('its sound is one loop that ends with the beam, and silence without an audio context', () => {
  assert.doesNotThrow(() => { const s = createLanceAudio({ audio: null }); s.burn(1, true); s.gutter(); s.reloadBeat('mag_in'); s.pickup(); s.dispose(); });
  let loops = 0;
  let stopped = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(), frequency: param(), Q: param(), playbackRate: param(), start: (at) => (loops += at === undefined ? 1 : 0), stop: () => (stopped += 1) });
  const ctx = { currentTime: 0, createGain: node, createOscillator: node, createBufferSource: node, createBiquadFilter: node };
  const sound = createLanceAudio({ audio: { getSynth: () => ({ ctx, sfx: {}, world: {}, noise: {} }) } });
  for (let i = 0; i < 120; i++) { ctx.currentTime += DT; sound.burn(i / 120, true); }
  assert.equal(loops, 3, 'three layers, lit once');
  assert.ok(sound.burning);
  const before = stopped;
  sound.gutter();
  sound.gutter();
  assert.ok(!sound.burning && stopped - before === 6);
  sound.dispose();
});
