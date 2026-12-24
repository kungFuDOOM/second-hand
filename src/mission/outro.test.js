import test from 'node:test';
import assert from 'node:assert/strict';
import { createScrubberMission } from './scrubberHalls.js';
import { createSpineMission } from './spine.js';

const LEVELS = [
  { name: 'level 2', create: createScrubberMission, scene: 'l2_outro', step: 'relay_airlock', door: 'airlock', at: [508, 0, 0], launch: 'lift_launch', slam: 'airlock_slam' },
  { name: 'level 3', create: createSpineMission, scene: 'l3_outro', step: 'crown_lift', door: 'lift', at: [933, 18.4, 0], launch: 'lift_drop', slam: 'lift_slam' },
];

function setup(L, { enabled = true } = {}) {
  const store = new Map();
  globalThis.window = {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  };
  let timeline = 1;
  const open = {};
  const shaft = { running: false, launch() { this.running = true; }, update() { this.moved = true; }, stop() { this.running = false; } };
  const known = { armorSpecs: [], liftShaft: shaft, setDoorOpen: (id, on) => (open[id] = on), isDoorOpen: (id) => Boolean(open[id]), setPurge(k) { this.purge = k; } };
  const anyCall = (obj) => new Proxy(obj, { get: (t, k) => (k in t || typeof k === 'symbol' ? t[k] : () => {}) });
  const player = {
    pos: { x: 0, y: 0, z: 0 }, health: 100, maxHealth: 100, dead: false, grounded: true,
    teleport(x, y, z) { Object.assign(this.pos, { x, y, z }); },
    applyDamage() {}, resetHealth() {}, resetArmor() {}, refillArmor() {},
  };
  const played = new Set();
  const cine = {
    live: null, cancelled: 0,
    canPlay: (id) => enabled && !played.has(id),
    play(id, o) { played.add(id); this.live = { id, ...o }; return true; },
    cancel() { this.live = null; this.cancelled++; },
    reset: () => played.clear(),
    end() { const s = this.live; this.live = null; s.onEnd(); },
  };
  const cards = [];
  const mission = L.create({
    level: anyCall(known), player, hud: anyCall({}),
    enemies: anyCall({ enemies: [] }),
    audio: anyCall({}), input: anyCall({ activeDevice: 'kbm' }),
    applyTimeline: (t) => (timeline = t),
    getTimeline: () => timeline,
    getCollision: () => ({ floorAt: () => player.pos.y }),
    onComplete: (s) => cards.push(s),
    cutscenes: cine,
  });
  const reach = () => {
    mission.skipTo(L.step, { renderNow: false });
    player.teleport(...L.at);
    mission.tick(0.05);
  };
  return { mission, cine, cards, open, shaft, reach, timeline: () => timeline, setTimeline: (t) => (timeline = t) };
}

for (const L of LEVELS) {
  test(`${L.name}: the lift plays the ending, and its end shows the card once`, () => {
    const g = setup(L);
    g.mission.start({ fresh: true });
    g.reach();
    assert.equal(g.cine.live?.id, L.scene);
    assert.equal(g.cards.length, 0, 'no card during the scene');
    g.cine.live.onEvent(L.slam);
    assert.equal(g.open[L.door], false);
    g.cine.live.onEvent(L.launch);
    g.mission.tickCinematic(0.05);
    assert.ok(g.shaft.running && g.shaft.moved);
    g.setTimeline(0); // skipped in the middle of the flash
    g.cine.end();
    assert.equal(g.cards.length, 1);
    assert.equal(g.timeline(), 1);
    assert.equal(g.shaft.running, false);
    assert.equal(g.open[L.door], false);
    for (let i = 0; i < 100; i++) g.mission.tick(0.05);
    assert.equal(g.cards.length, 1);
  });

  test(`${L.name}: loading a step or leaving drops the ending without a card`, () => {
    const g = setup(L);
    g.mission.start({ fresh: true });
    g.reach();
    g.mission.skipTo(0, { renderNow: false });
    assert.equal(g.cine.cancelled, 1);
    g.mission.start({ fresh: true });
    g.reach();
    assert.equal(g.cine.live?.id, L.scene, 'a fresh run plays it again');
    g.mission.stop();
    assert.equal(g.cine.cancelled, 2);
    assert.equal(g.cards.length, 0);
  });

  test(`${L.name}: without cutscenes the door shuts and the level fades to the card`, () => {
    const g = setup(L, { enabled: false });
    g.mission.start({ fresh: true });
    g.reach();
    assert.equal(g.cine.live, null);
    assert.equal(g.open[L.door], false);
    for (let i = 0; i < 100; i++) g.mission.tick(0.05);
    assert.equal(g.cards.length, 1);
  });
}
