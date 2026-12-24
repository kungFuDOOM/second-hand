import test from 'node:test';
import assert from 'node:assert/strict';
import { DOORS, ENEMY_SPECS, MANIFOLD, ORIGIN_X, OVERRIDE } from '../world/spine/layout.js';
import { FALL_DAMAGE, SPINE_CHECKPOINT_KEY, SPINE_STEPS, SPINE_VOICE_IDS, createSpineMission } from './spine.js';

function setup({ onComplete } = {}) {
  const store = new Map();
  globalThis.window = {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  };
  let timeline = 1;
  const open = {};
  const level = {
    purge: 0,
    sluice: false,
    armorSpecs: [],
    setDoorOpen: (id, on) => (open[id] = on),
    isDoorOpen: (id) => Boolean(open[id]),
    setSluice(on) { this.sluice = on; },
    setPurge(k) { this.purge = k; },
    turnValve() {},
    setCacheUsed() {},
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
  const radio = [];
  const voices = [];
  const hud = { radio: (who, text) => radio.push([who, text]), hint() {}, clearHint() {}, banner() {}, setMissionActive() {}, setObjective() {}, sync() {} };
  const deps = {
    level, player, enemies, hud,
    audio: { playVoice: (id) => voices.push(id), playSting: () => true },
    input: { activeDevice: 'kbm', setUseAvailable() {}, vibrate() {}, rumble() {} },
    applyTimeline: (t) => (timeline = t),
    getTimeline: () => timeline,
    getCollision: () => ({ floorAt: () => player.pos.y }),
    onComplete,
  };
  const mission = createSpineMission(deps);
  return {
    mission, level, player, list, store, open, radio, voices, deps,
    era: (t) => (timeline = t),
    timeline: () => timeline,
    run: (s, cmd = null) => { for (let t = 0; t < s; t += 0.05) mission.tick(0.05, cmd); },
    kill: () => { for (const e of list) if (e.active) e.state = 'DEAD'; },
    go: (x, y, z) => Object.assign(player.pos, { x: ORIGIN_X + x, y, z }),
  };
}
const use = { usePressed: true };

test('plays from the relay lift to the crown lift', () => {
  let stats = null;
  const g = setup({ onComplete: (s) => (stats = s) });
  const step = () => g.mission.state.stepId;
  const saved = () => JSON.parse(g.store.get(SPINE_CHECKPOINT_KEY)).stepId;
  g.mission.start({ fresh: true });
  assert.equal(step(), 'relay_rise');
  g.run(4);
  assert.ok(g.mission.state.ambushSprung);
  g.kill(); g.run(0.1);
  assert.equal(step(), 'atrium_cross');
  g.go(30, 0, 0); g.run(0.1);
  assert.equal(step(), 'atrium_cross', 'the shaft stays shut while scouts live');
  assert.ok(!g.open.shaft);
  g.kill(); g.run(0.1);
  assert.equal(step(), 'shaft_climb');
  assert.ok(g.open.shaft);
  g.go(36.5, 9, 7); g.player.grounded = false; g.run(0.1);
  assert.equal(step(), 'shaft_climb', 'mid air does not count');
  g.player.grounded = true; g.run(0.1);
  assert.equal(step(), 'shaft_upper');
  g.go(56, 12, 7); g.run(0.1);
  assert.equal(step(), 'sluice_override');
  Object.assign(g.player.pos, OVERRIDE);
  g.era(1); g.run(0.05, use);
  assert.equal(step(), 'spillway_enter');
  assert.ok(g.open.bulkhead && g.level.sluice);
  g.go(70, 12, 0); g.run(0.1);
  assert.equal(step(), 'spillway_fight');
  assert.equal(saved(), 'spillway_fight');
  assert.ok(!g.open.bulkhead);
  g.kill(); g.run(1);
  assert.equal(g.mission.state.reinforced, false, 'the second wave leaves a breather');
  g.run(9);
  assert.equal(g.mission.state.reinforced, true);
  assert.equal(g.mission.state.music, 'climax');
  g.kill(); g.run(0.1);
  assert.equal(step(), 'crown_climb');
  g.go(108.6, 18.4, -4.6); g.run(0.1);
  assert.equal(step(), 'crown_release');
  Object.assign(g.player.pos, { x: MANIFOLD.x, y: MANIFOLD.y, z: MANIFOLD.z });
  g.run(0.05, use);
  assert.equal(step(), 'breach');
  assert.ok(!g.open.breachN);
  g.run(3.2);
  assert.ok(g.open.breachN && g.open.breachS && g.mission.state.breachOut);
  assert.equal(g.mission.state.remaining, ENEMY_SPECS['l3-breach'].length);
  g.kill(); g.run(0.1);
  assert.equal(step(), 'crown_lift');
  assert.ok(g.open.lift);
  g.go(133, 18.4, 0); g.era(0); g.run(0.1);
  assert.equal(g.mission.state.ending, false, 'the lift is in 2650');
  g.era(1); g.run(3);
  assert.ok(stats && g.mission.state.endShown);
  assert.deepEqual([...g.voices].sort(), [...SPINE_VOICE_IDS].sort());
});

test('USE is refused in the wrong era and buffered in the right one', () => {
  const g = setup();
  g.mission.skipTo('sluice', { renderNow: false });
  Object.assign(g.player.pos, { x: OVERRIDE.x, y: OVERRIDE.y, z: OVERRIDE.z });
  g.era(0);
  g.mission.tick(0.05, use);
  assert.match(g.mission.state.usePrompt, /2650/);
  g.era(1);
  g.mission.tick(0.05);
  assert.equal(g.mission.state.stepId, 'sluice_override', 'a refused press is spent');
  // Pressed out of reach, 0.1 s early.
  g.player.pos.z = 0;
  g.mission.tick(0.05, use);
  g.player.pos.z = OVERRIDE.z;
  g.mission.tick(0.05);
  assert.equal(g.mission.state.stepId, 'spillway_enter');
});

test('a USE press during freeze frames still lands, and a stale one does not', () => {
  const g = setup();
  g.mission.skipTo('crown_release', { renderNow: false });
  g.mission.tick(0, use);
  g.run(0.4);
  Object.assign(g.player.pos, { x: MANIFOLD.x, y: MANIFOLD.y, z: MANIFOLD.z });
  g.run(0.1);
  assert.equal(g.mission.state.stepId, 'crown_release');
  g.mission.tick(0, use);
  g.mission.tick(0.05);
  assert.equal(g.mission.state.stepId, 'breach');
});

test('falling hurts and returns Holt to his last footing and era', () => {
  const g = setup();
  g.mission.skipTo('shaft_climb', { renderNow: false });
  g.go(8, 0, 1); g.era(1); g.run(0.3);
  g.player.grounded = false; g.era(0);
  g.go(12, -8, 0); g.mission.tick(0.05);
  assert.equal(g.player.health, 100 - FALL_DAMAGE);
  assert.deepEqual([g.player.pos.x - ORIGIN_X, g.player.pos.y, g.player.pos.z, g.timeline()], [8, 0, 1, 1]);
  assert.equal(g.mission.wakeFade, 1);
  g.player.health = 10; g.go(12, -8, 0); g.mission.tick(0.05);
  assert.ok(g.player.dead);
  g.mission.handleRespawn();
  assert.equal(g.mission.state.stepId, 'shaft_climb');
  assert.equal(g.player.dead, false);
  assert.equal(g.mission.state.runStats.deaths, 1);
});

test('the checkpoint in localStorage survives a reload; a bad one starts over', () => {
  const g = setup();
  g.mission.skipTo('crown_climb', { renderNow: false });
  g.mission.stop({ restoreSandbox: false });
  assert.equal(g.mission.isActive, false);
  assert.ok(g.list.every((e) => !e.active) && Object.keys(DOORS).every((id) => !g.open[id]) && !g.level.sluice && g.level.purge === 0);
  const again = createSpineMission({ ...g.deps });
  assert.equal(again.start().stepId, 'crown_climb');
  g.store.set(SPINE_CHECKPOINT_KEY, '{broken');
  assert.equal(createSpineMission({ ...g.deps }).start().stepId, 'relay_rise');
});

test('every step can be loaded and finished from the debug hook', () => {
  const g = setup();
  for (const s of SPINE_STEPS) assert.equal(g.mission.skipTo(s.id, { renderNow: false }).state.stepId, s.id);
  assert.equal(g.mission.skipTo('nonsense').ok, false);
  g.mission.skipTo(0, { renderNow: false });
  for (let i = 1; i < SPINE_STEPS.length; i++) assert.equal(g.mission.completeStep({ renderNow: false }).state.stepId, SPINE_STEPS[i].id);
});
