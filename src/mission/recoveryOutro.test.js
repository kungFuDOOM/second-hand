import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecoveryMission } from './recovery.js';

const SCENE = 'l5_outro';

function setup({ enabled = true, accepts = true } = {}) {
  const store = new Map();
  globalThis.window = {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  };
  let timeline = 1;
  const open = {};
  const dark = {};
  const known = {
    armorSpecs: [], setDoorOpen: (id, on) => (open[id] = on), isDoorOpen: (id) => Boolean(open[id]),
    setBlackout: (k, o) => Object.assign(dark, { level: k, immediate: Boolean(o?.immediate) }),
  };
  const anyCall = (obj) => new Proxy(obj, { get: (t, k) => (k in t || typeof k === 'symbol' ? t[k] : () => {}) });
  const player = {
    pos: { x: 0, y: 0, z: 0 }, yaw: 0, health: 100, maxHealth: 100, dead: false, grounded: true,
    teleport(x, y, z) { Object.assign(this.pos, { x, y, z }); },
    applyDamage() {}, resetHealth() {}, resetArmor() {}, refillArmor() {},
  };
  const list = [];
  const played = new Set();
  const cine = {
    live: null, cancelled: 0,
    canPlay: (id) => enabled && !played.has(id),
    play(id, o) {
      if (!accepts) return false;
      played.add(id);
      this.live = { id, ...o };
      return true;
    },
    cancel() { this.live = null; this.cancelled++; },
    reset: () => played.clear(),
    end() { const s = this.live; this.live = null; s.onEnd(); },
  };
  const cards = [];
  const mission = createRecoveryMission({
    level: { ...known, ...Object.fromEntries(['setCacheUsed', 'setCarbineTaken', 'setCurtain', 'setInterlock', 'setValve', 'setAlarm', 'setBreach'].map((k) => [k, () => {}])) },
    player, hud: anyCall({}),
    enemies: anyCall({
      enemies: list,
      spawnGroup: (groupId, specs) => { for (const s of specs) list.push({ groupId, timeline: s.timeline, active: false, state: 'IDLE', pos: { x: s.x, z: s.z } }); },
      activateGroup: (id) => { for (const e of list) if (e.groupId === id) e.active = true; },
      deactivateGroup: (id) => { for (const e of list) if (e.groupId === id) e.active = false; },
    }),
    lighting: { setZone() {}, setBlackout: (k) => (dark.lighting = k) },
    audio: anyCall({}), input: anyCall({ activeDevice: 'kbm' }),
    applyTimeline: (t) => (timeline = t),
    getTimeline: () => timeline,
    getCollision: () => ({ floorAt: () => player.pos.y }),
    onComplete: (s) => cards.push(s),
    cutscenes: cine,
  });
  const reach = () => {
    mission.skipTo('core_escape', { renderNow: false });
    for (let i = 0; i < 60; i++) mission.tick(0.05); // the last squad is out and the lift is open
    player.teleport(1743, 0, 0);
    mission.tick(0.05);
  };
  return { mission, cine, cards, open, dark, list, reach, timeline: () => timeline, setTimeline: (t) => (timeline = t) };
}

test('the lift plays the ending with its door and lights, and its end shows the card once', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.reach();
  assert.equal(g.cine.live?.id, SCENE);
  assert.equal(g.cards.length, 0, 'no card during the scene');
  assert.ok(g.list.every((e) => !e.active), 'nobody is left to walk through the shot');
  g.cine.live.onEvent('lights_out');
  assert.deepEqual([g.dark.level, g.dark.immediate, g.dark.lighting], [1, true, 1]);
  g.cine.live.onEvent('emergency');
  assert.deepEqual([g.dark.level, g.dark.immediate, g.dark.lighting], [0.8, false, 0.8]);
  g.cine.live.onEvent('lift_slam');
  assert.equal(g.open.lift, false);
  g.cine.live.onEvent('lift_hold');
  assert.equal(g.open.lift, true);
  g.cine.live.onEvent('something_else');
  g.mission.tickCinematic(0.05);
  g.setTimeline(0); // skipped in the middle of a look back
  g.cine.end();
  assert.equal(g.cards.length, 1);
  assert.equal(g.timeline(), 1);
  assert.equal(g.open.lift, false);
  assert.equal(g.mission.wakeFade, 1, 'black under the card');
  for (let i = 0; i < 100; i++) g.mission.tick(0.05);
  assert.equal(g.cards.length, 1);
});

test('loading a step or leaving drops the ending without a card', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.reach();
  g.mission.skipTo(0, { renderNow: false });
  assert.equal(g.cine.cancelled, 1);
  assert.deepEqual([g.dark.level, g.dark.lighting], [0, 0], 'the lights are back on in the airlock');
  g.mission.start({ fresh: true });
  g.reach();
  assert.equal(g.cine.live?.id, SCENE, 'a fresh run plays it again');
  g.mission.stop();
  assert.equal(g.cine.cancelled, 2);
  assert.deepEqual([g.dark.level, g.dark.lighting], [0, 0]);
  assert.equal(g.cards.length, 0);
});

for (const [name, options] of [['cutscenes off', { enabled: false }], ['a scene that will not start', { accepts: false }]]) {
  test(`${name}: the door shuts and the level fades to the card`, () => {
    const g = setup(options);
    g.mission.start({ fresh: true });
    g.reach();
    assert.equal(g.cine.live, null);
    assert.equal(g.open.lift, false);
    assert.equal(g.cards.length, 0);
    for (let i = 0; i < 100; i++) g.mission.tick(0.05);
    assert.equal(g.cards.length, 1);
  });
}

test('the last step finished from the debug hook is the same ending', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.mission.skipTo('core_escape', { renderNow: false });
  g.setTimeline(0);
  g.mission.completeStep({ renderNow: false });
  assert.equal(g.cine.live?.id, SCENE);
  assert.equal(g.timeline(), 1);
  g.mission.completeStep({ renderNow: false });
  g.cine.end();
  assert.equal(g.cards.length, 1);
});
