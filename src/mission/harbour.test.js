import test from 'node:test';
import assert from 'node:assert/strict';
import { DOCK_Y, DOORS, ENEMY_SPECS, GALLERY_Y, LOCK_CONTROL, ORIGIN_X, RAIL_CRATE, SLUICE_WHEEL, WALK_Y } from '../world/harbour/layout.js';
import { FALL_DAMAGE, HARBOUR_CHECKPOINT_KEY, HARBOUR_STEPS, HARBOUR_VOICE_IDS, createHarbourMission } from './harbour.js';

function setup({ onComplete, playVoice } = {}) {
  const store = new Map();
  globalThis.window = {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  };
  let timeline = 1;
  const open = {};
  const level = {
    drain: 0, wheel: false, released: false, crate: true, armorSpecs: [],
    get drained() { return this.drain > 0.94; },
    setDoorOpen: (id, on) => (open[id] = on),
    isDoorOpen: (id) => Boolean(open[id]),
    setCacheUsed() {},
    setRailCrate(on) { this.crate = on; },
    setLockReleased(on) { this.released = on; },
    turnWheel(on) { this.wheel = on; },
    setDrain(on, { immediate = false } = {}) { this.draining = on; if (immediate || !on) this.drain = on ? 1 : 0; },
  };
  const player = {
    pos: { x: 0, y: 0, z: 0 }, health: 100, maxHealth: 100, dead: false, grounded: true,
    teleport(x, y, z) { Object.assign(this.pos, { x, y, z }); },
    applyDamage(n) { this.health -= n; this.dead = this.health <= 0; },
    resetHealth() { this.health = 100; this.dead = false; },
    resetArmor() {}, refillArmor() {},
  };
  const list = [];
  const enemies = {
    enemies: list,
    spawnGroup(groupId, specs) { for (const s of specs) list.push({ groupId, timeline: s.timeline, active: false, state: 'IDLE', alertToward() { this.state = 'ALERT'; } }); },
    activateGroup(id) { for (const e of list) if (e.groupId === id) Object.assign(e, { active: true, state: 'IDLE' }); },
    deactivateGroup(id) { for (const e of list) if (e.groupId === id) e.active = false; },
  };
  const weapon = { rail: false, equipped: null, unlock(id, o) { this.rail = true; if (o?.equip) this.equipped = id; }, lock() { this.rail = false; }, has() { return this.rail; }, reset() { this.rail = false; }, restock: () => 0 };
  const radio = [];
  const voices = [];
  const hud = { radio: (who, text) => radio.push([who, text]), hint() {}, clearHint() {}, banner() {}, setMissionActive() {}, setObjective() {}, sync() {} };
  const deps = {
    level, player, enemies, hud, weapon,
    audio: { playVoice: playVoice ?? ((id) => voices.push(id)), playSting: () => true },
    input: { activeDevice: 'kbm', setUseAvailable() {}, vibrate() {}, rumble() {} },
    applyTimeline: (t) => (timeline = t),
    getTimeline: () => timeline,
    getCollision: () => ({ floorAt: () => player.pos.y }),
    onComplete,
  };
  const mission = createHarbourMission(deps);
  return {
    mission, level, player, list, store, open, radio, voices, deps, weapon,
    era: (t) => (timeline = t),
    timeline: () => timeline,
    run: (s, cmd = null) => {
      for (let t = 0; t < s; t += 0.05) {
        if (level.draining) level.drain = Math.min(1, level.drain + 0.05 / 4.8);
        mission.tick(0.05, cmd);
      }
    },
    kill: () => { for (const e of list) if (e.active) e.state = 'DEAD'; },
    go: (x, y, z) => Object.assign(player.pos, { x: ORIGIN_X + x, y, z }),
    to: (s) => Object.assign(player.pos, { x: s.x, y: s.y, z: s.z }),
  };
}
const use = { usePressed: true };

test('plays from the crown lift to the Harbour Bulkhead', () => {
  let stats = null;
  const g = setup({ onComplete: (s) => (stats = s) });
  const step = () => g.mission.state.stepId;
  const saved = () => JSON.parse(g.store.get(HARBOUR_CHECKPOINT_KEY)).stepId;
  g.mission.start({ fresh: true });
  assert.equal(step(), 'quay_arrive');
  g.run(1);
  assert.ok(!g.weapon.rail && g.level.crate);
  g.to(RAIL_CRATE); g.run(0.1);
  assert.equal(step(), 'quay_patrol');
  assert.ok(g.weapon.rail && g.weapon.equipped === 'rail' && !g.level.crate);
  g.run(1); g.kill(); g.run(0.1);
  assert.equal(step(), 'quay_cross');
  g.go(32, 0, 0); g.run(0.1);
  assert.equal(step(), 'quay_cross', 'the gate stays shut while the 2411 patrol lives');
  g.kill(); g.run(0.1);
  assert.equal(step(), 'docks_climb');
  assert.ok(g.open.docks);
  g.go(52, WALK_Y, 9.3); g.player.grounded = false; g.run(0.1);
  assert.equal(step(), 'docks_climb', 'mid air does not count');
  g.player.grounded = true; g.run(0.1);
  assert.equal(step(), 'docks_cross');
  assert.equal(saved(), 'docks_cross');
  g.go(66.4, 0, -2); g.run(0.1);
  assert.equal(step(), 'docks_clear');
  g.kill(); g.run(0.1);
  assert.equal(step(), 'lock_fight');
  assert.ok(g.open.lock);
  g.go(77, 0, 0); g.run(0.1);
  assert.ok(!g.open.lock, 'the lock gate shuts behind Holt');
  g.kill(); g.run(20);
  assert.equal(g.mission.state.reinforced, true);
  assert.equal(g.mission.state.music, 'climax');
  g.kill(); g.run(0.1);
  assert.equal(step(), 'lock_controls');
  g.to(LOCK_CONTROL); g.era(1); g.run(0.05, use);
  assert.equal(step(), 'sluice_enter');
  assert.ok(g.open.sluice && g.level.released);
  g.go(102, 0, 0); g.run(0.1);
  assert.equal(step(), 'sluice_gate');
  g.to(SLUICE_WHEEL); g.era(0); g.run(0.05, use);
  assert.equal(step(), 'breach');
  assert.ok(g.level.wheel && !g.level.draining, 'nothing drains in 2411');
  g.run(3);
  assert.equal(g.mission.state.drain, 0);
  g.era(1); g.run(3);
  assert.ok(g.level.draining && !g.mission.state.breachOut);
  g.run(4);
  assert.ok(g.mission.state.drained && g.mission.state.breachOut && g.open.pump && g.open.sluice);
  assert.ok(g.mission.state.remaining >= ENEMY_SPECS['l4-breach'].length);
  g.kill(); g.run(0.1);
  assert.equal(step(), 'harbour_bulkhead');
  assert.ok(g.open.bulkhead);
  g.go(130, 0, 0); g.run(0.1);
  assert.equal(g.mission.state.ending, false, 'not from the quay above the tunnel');
  g.go(130, DOCK_Y, 0); g.era(0); g.run(0.1);
  assert.equal(g.mission.state.ending, false, 'the way out is in 2650');
  g.era(1); g.run(3);
  assert.ok(stats && g.mission.state.endShown);
  assert.deepEqual([...new Set(g.voices)].sort(), [...HARBOUR_VOICE_IDS].sort());
  assert.ok(HARBOUR_VOICE_IDS.every((id) => id.startsWith('l4_')));
});

test('radio lines still show when a voice file is missing', () => {
  const g = setup({ playVoice: () => null });
  g.mission.start({ fresh: true });
  g.run(1.5);
  assert.ok(g.radio.some(([, text]) => /Old Harbour/.test(text)));
});

test('the wheel is refused in 2650 and buffered in 2411', () => {
  const g = setup();
  g.mission.skipTo('sluice', { renderNow: false });
  g.to(SLUICE_WHEEL); g.era(1);
  g.mission.tick(0.05, use);
  assert.match(g.mission.state.usePrompt, /2411/);
  g.era(0);
  g.mission.tick(0.05);
  assert.equal(g.mission.state.stepId, 'sluice_gate', 'a refused press is spent');
  g.player.pos.z = 6;
  g.mission.tick(0.05, use);
  g.player.pos.z = SLUICE_WHEEL.z;
  g.mission.tick(0.05);
  assert.equal(g.mission.state.stepId, 'breach');
});

test('the lock controls need Holt up on the gantry', () => {
  const g = setup();
  g.mission.skipTo('lock_controls', { renderNow: false });
  g.go(95.4, 0, 12.2); g.era(1); g.run(0.1, use);
  assert.equal(g.mission.state.stepId, 'lock_controls');
  g.go(95.4, GALLERY_Y, 12.2); g.run(0.1, use);
  assert.equal(g.mission.state.stepId, 'sluice_enter');
});

test('falling in the harbour hurts and returns Holt to his last footing and era', () => {
  const g = setup();
  g.mission.skipTo('quay_cross', { renderNow: false });
  g.go(12, 0, 1); g.era(1); g.run(0.3);
  g.player.grounded = false;
  g.go(16, -3, 0); g.mission.tick(0.05);
  assert.equal(g.player.health, 100 - FALL_DAMAGE);
  assert.deepEqual([g.player.pos.x - ORIGIN_X, g.player.pos.y, g.player.pos.z, g.timeline()], [12, 0, 1, 1]);
  assert.equal(g.mission.wakeFade, 1);
  g.player.health = 10; g.go(16, -3, 0); g.mission.tick(0.05);
  assert.ok(g.player.dead);
  g.mission.handleRespawn();
  assert.equal(g.mission.state.stepId, 'quay_cross');
  assert.equal(g.player.dead, false);
  assert.ok(g.weapon.rail, 'the rifle comes back with the checkpoint');
  assert.equal(g.mission.state.runStats.deaths, 1);
});

test('the dock drowns Holt until it has drained', () => {
  const g = setup();
  g.mission.skipTo('sluice_gate', { renderNow: false });
  g.go(110, DOCK_Y, 0); g.era(1); g.mission.tick(0.05);
  assert.equal(g.mission.state.falls, 1);
  g.mission.skipTo('harbour_bulkhead', { renderNow: false });
  g.go(110, DOCK_Y, 0); g.era(1); g.mission.tick(0.05);
  assert.equal(g.mission.state.falls, 1);
});

test('the checkpoint in localStorage survives a reload; a bad one starts over', () => {
  const g = setup();
  g.mission.skipTo('breach', { renderNow: false });
  assert.ok(g.level.drained);
  g.mission.stop({ restoreSandbox: false });
  assert.equal(g.mission.isActive, false);
  assert.ok(g.list.every((e) => !e.active) && Object.keys(DOORS).every((id) => !g.open[id]) && !g.level.drained && !g.weapon.rail && g.level.crate);
  const again = createHarbourMission({ ...g.deps });
  assert.equal(again.start().stepId, 'breach');
  g.store.set(HARBOUR_CHECKPOINT_KEY, '{broken');
  assert.equal(createHarbourMission({ ...g.deps }).start().stepId, 'quay_arrive');
});

test('every step can be loaded and finished from the debug hook', () => {
  const g = setup();
  for (const s of HARBOUR_STEPS) assert.equal(g.mission.skipTo(s.id, { renderNow: false }).state.stepId, s.id);
  assert.equal(g.mission.skipTo('nonsense').ok, false);
  g.mission.skipTo(0, { renderNow: false });
  for (let i = 1; i < HARBOUR_STEPS.length; i++) assert.equal(g.mission.completeStep({ renderNow: false }).state.stepId, HARBOUR_STEPS[i].id);
});
