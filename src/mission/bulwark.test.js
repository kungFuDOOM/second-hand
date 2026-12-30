import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../combat/testHarness.js';
import { CollisionWorld } from '../world/collision.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS } from '../world/bulwark/encounters.js';
import { CACHES, GANTRY, JACKAL_SPOT, LANCE_RACK, NOW, ORIGIN_X, SPAWNS, SQUARE, THEN, TOWER } from '../world/bulwark/layout.js';
import { BULWARK_LINES } from './bulwarkLines.js';
const { BULWARK_CHECKPOINT_KEY, BULWARK_PACING, BULWARK_STEPS, STEP_START, createBulwarkMission } = await import('./bulwark.js');
const { createBulwarkFight } = await import('../combat/bulwark.js');

const DT = 1 / 60;
const X = (x) => ORIGIN_X + x;

function setup({ onComplete = null, cutscenes = null, seed = 7, collision = null } = {}) {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  let rnd = seed;
  const random = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  let timeline = NOW;
  const doors = {};
  const log = { radio: [], hints: [], objectives: new Set(), actors: 0, wheel: [] };
  const world = new CollisionWorld('now');
  world.addBox(X(-5), -1, -40, X(140), 0, 40, { id: 'floor', tag: 'floor' });
  let at = null;
  const level = {
    armorSpecs: [], coverPoints: [], collision: { now: world }, foam: { splat() {}, clearSplats() {} }, setBurn() {},
    bulwark: { group: new THREE.Group(), update: (w) => (at = w.pos), toWorld: (v) => v.add(at), muzzle: (v) => v.set(at.x - 14, at.y - 2, 0), aimAt() {}, setCharge() {}, flashJoint() {}, openCore() {}, setDead() {} },
    setDoorOpen: (id, on) => (doors[id] = on), isDoorOpen: (id) => Boolean(doors[id]), setCacheUsed() {}, setLanceTaken: (on) => (log.taken = on), setNotice: (m) => (log.notice = m),
    setWatching: (k) => (log.watching = k), setBleed: (k) => (log.bleed = k), setCrowdPlayer() {},
  };
  const player = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, health: 100, maxHealth: 100, dead: false,
    teleport(x, y, z, yaw) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); if (yaw != null) this.yaw = yaw; },
    setLook(yaw, pitch) { this.yaw = yaw; this.pitch = pitch ?? this.pitch; },
    applyDamage(n) { this.health -= n; this.dead = this.health <= 0; },
    resetHealth() { this.health = 100; this.dead = false; }, resetArmor() {}, refillArmor() {},
  };
  const list = [];
  const enemies = {
    enemies: list,
    spawnGroup(groupId, specs) {
      for (const s of specs) list.push({ groupId, spec: s, id: s.id, pos: new THREE.Vector3(s.x, s.y, s.z), timeline: s.timeline, active: false, state: 'IDLE', alertToward() {}, killImmediate() { this.state = 'DEAD'; }, carry(x, y, z) { this.pos.x += x; this.pos.y += y; this.pos.z += z; }, hit() { this.state = 'DEAD'; return { hit: true, killed: true }; } });
    },
    activateGroup(id) { for (const e of list) if (e.groupId === id) { Object.assign(e, { active: true, state: 'IDLE' }); e.pos.set(e.spec.x, e.spec.y, e.spec.z); } },
    deactivateGroup(id) { for (const e of list) if (e.groupId === id) e.active = false; },
    acquireActor: () => ((log.actors += 1), { root: {}, setPose() {}, play() {}, update() {} }),
    releaseActor: () => (log.actors -= 1),
  };
  const weapon = { owned: false, equipped: null, ammo: 100, reserve: 200, lance: 300, roundsOf(id) { return id === 'lance' ? this.lance : this.ammo + this.reserve; }, unlock(id, o) { this.owned = true; if (o?.equip) this.equipped = id; }, lock() { this.owned = false; }, has() { return this.owned; }, reset() {}, restock: () => 0 };
  const handlers = {};
  const events = {
    on(name, fn) { (handlers[name] ??= []).push(fn); return () => (handlers[name] = handlers[name].filter((f) => f !== fn)); },
    emit(name, ev) { for (const f of handlers[name] ?? []) f(ev); },
  };
  const shift = { solver: null, setVehicleSolver(fn) { this.solver = fn; }, setSurge() {}, on: (name, fn) => events.on(`shift:${name}`, fn) };
  const getTimeline = () => timeline;
  const fight = createBulwarkFight({ scene: new THREE.Scene(), level, player, enemies, events, random, getTimeline, getWeapon: () => 'lance' });
  const mission = createBulwarkMission({
    level, player, enemies, weapon, events, shift, fight, random, cutscenes, onComplete,
    cameraRig: { addShakeTrauma() {}, addViewPunch() {}, addShove() {}, snap() {} },
    hud: { radio: (who, text) => log.radio.push([who, text]), hint: (t) => log.hints.push(t), clearHint() {}, banner() {}, setMissionActive() {}, setObjective: (t) => log.objectives.add(t), setWaypoint() {}, sync() {} },
    lighting: { setZone: (z) => (log.zone = z) }, audio: { playVoice() {} },
    input: { activeDevice: 'kbm', setUseAvailable() {}, setDriving: (on) => log.wheel.push(on) },
    applyTimeline: (t) => (timeline = t), getTimeline, getCollision: () => collision,
  });
  /** main.js in short: the shift first, then the wheel, then the mission. */
  function frame(cmd = null) {
    if (cmd?.shiftPressed) {
      const to = 1 - timeline;
      if ((shift.solver ? shift.solver({ from: timeline, to }) : { ok: true }).ok) { timeline = to; events.emit('shift:shift', { timeline }); }
    }
    if (mission.driving) mission.tickDriving(DT, cmd);
    mission.tick(DT, cmd);
  }
  const g = {
    mission, fight, level, player, list, weapon, store, doors, log, shift, frame,
    get s() { return mission.getState(); },
    get era() { return timeline; },
    setEra: (t) => (timeline = t),
    run: (seconds, cmd = null) => { for (let t = 0; t < seconds - 1e-6; t += DT) frame(cmd); },
    to: (x, y, z) => player.pos.set(x, y, z),
    kill: () => { for (const e of list) if (e.active) e.state = 'DEAD'; },
    out: (id) => list.filter((e) => e.active && e.state !== 'DEAD' && e.groupId === id).length,
    load: (id) => mission.skipTo(id, { renderNow: false }),
  };
  return g;
}

test('plays from the terrace to the answer, every step in order', () => {
  let stats = null;
  const g = setup({ onComplete: (s) => (stats = s) });
  g.mission.start({ fresh: true });
  assert.equal(g.s.stepId, 'lance');
  assert.ok(!g.s.lanceUnlocked && g.fight.present);
  g.run(16);
  assert.ok(['l7_notice_shelter', 'l7_wren_bulwark', 'l7_nell_cutter'].every((id) => g.s.spokenLines.includes(id)));
  g.to(LANCE_RACK.x, LANCE_RACK.y, LANCE_RACK.z + 1.5);
  g.run(0.1);
  assert.ok(g.s.stepId === 'door' && g.weapon.equipped === 'lance' && g.log.taken);
  g.fight.damage(g.fight.plugs[0], 1e4);
  assert.ok(g.s.stepId === 'commons' && g.doors.nell);
  assert.equal(g.out(GROUPS.lineA), 4, 'they are down there already');
  g.to(X(47), 0, -24);
  g.run(0.1);
  assert.equal(g.s.stepId, 'legs');
  g.fight.breakJoint(1);
  g.run(0.1);
  assert.ok(g.out(GROUPS.lineB) > 0, 'the first joint brings the next squad');
  g.fight.breakJoint(4);
  assert.equal(g.s.stepId, 'climb');
  g.setEra(THEN);
  g.to(X(57.6), TOWER.y, -13);
  g.run(0.1);
  assert.equal(g.s.stepId, 'board');
  assert.equal(ALL_GROUPS.reduce((n, id) => n + g.out(id), 0), 0);
  g.to(X(60), GANTRY.y, 2);
  g.run(0.5);
  assert.ok(Math.abs(g.fight.walker.pos.x - X(60)) < 12, 'it is under the gantry whenever he gets there');
  g.frame({ shiftPressed: true });
  g.to(g.player.pos.x, g.fight.walker.pos.y, 2);
  g.run(0.1);
  assert.equal(g.s.stepId, 'deck');
  assert.equal(g.out(GROUPS.crewA), 3);
  g.kill();
  g.run(0.1);
  assert.equal(g.out(GROUPS.crewB), 3);
  for (let i = 0; i < 6; i++) g.fight.breakJoint(i);
  assert.ok(g.s.stepId === 'core' && g.fight.coreIsOpen);
  g.fight.breakCore();
  assert.equal(g.s.stepId, 'ride');
  g.run(3);
  assert.ok(g.s.bulwark.riding && g.player.health === 100);
  g.run(8);
  assert.ok(g.s.stepId === 'kneel' && g.log.actors === 6 && g.mission.handsDown && g.mission.walkScale < 0.5);
  g.run(3);
  assert.ok(g.s.spokenLines.includes('l7_kneel_garrick_01'));
  g.frame({ shiftPressed: true });
  assert.ok(g.s.answered && !stats);
  g.run(BULWARK_PACING.after + 2.5);
  assert.ok(stats && g.s.endShown && g.log.actors === 0);
  assert.equal(stats.shifts, 2);
});

test('every step loads by itself, in its own era and place, and its checkpoint brings it back', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  for (const { id } of BULWARK_STEPS) {
    assert.ok(g.load(id).ok, id);
    g.run(0.2);
    assert.equal(g.s.stepId, id);
    assert.equal(g.era, STEP_START[id][1], id);
    assert.equal(g.s.lanceUnlocked, id !== 'lance');
    const saved = JSON.parse(g.store.get(BULWARK_CHECKPOINT_KEY)).stepId;
    assert.equal(saved, id === 'ride' ? 'core' : id, 'the fall itself is no place to come back to');
    assert.equal(g.mission.readCheckpoint().stepId, saved);
  }
  g.load('board');
  g.player.dead = true;
  g.mission.handleRespawn();
  assert.ok(g.s.stepId === 'board' && g.era === THEN && !g.player.dead && Math.abs(g.player.pos.y - SPAWNS.gantry.y) < 0.01);
});

test('over the rail or down in 2411, he comes back on deck a little the worse for it', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('deck');
  g.kill();
  g.to(g.fight.walker.pos.x, 2, 12);
  g.run(0.05);
  assert.ok(g.s.bulwark.riding || g.fight.overDeck(g.player.pos));
  assert.equal(g.player.health, 100 - BULWARK_PACING.fallDamage);
  g.setEra(THEN);
  g.to(g.fight.walker.pos.x, 0, 0);
  g.run(0.05);
  assert.ok(g.era === NOW && g.fight.overDeck(g.player.pos) && g.s.falls === 2);
});

test('the Jackal: USE gets him in and out, what hits him hits it, and it comes back from a wreck', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('legs');
  g.kill();
  g.to(JACKAL_SPOT.x, 0, JACKAL_SPOT.z + 2);
  g.run(0.1);
  assert.match(g.s.usePrompt, /Jackal/);
  g.frame({ usePressed: true });
  assert.ok(g.mission.driving && g.shift.solver);
  g.player.health = 60;
  g.run(0.1);
  assert.equal(g.player.health, 100);
  assert.ok(g.s.jackal.integrity < 100);
  g.run(1.5, { moveZ: 1 });
  assert.ok(g.s.jackal.speed > 5);
  g.player.health = -400;
  g.run(0.05);
  assert.ok(!g.mission.driving && g.s.jackal.down > 0 && g.player.health > 0, 'thrown clear');
  for (let t = 0; t < BULWARK_PACING.repair + 0.5; t += 0.5) (g.run(0.5), g.player.resetHealth()); // the cannon goes on
  assert.ok(g.s.jackal.down === 0 && g.s.jackal.integrity === 100);
});

test('getting out: beside the Jackal, and never through the edge of the square, in a wall or over a hole', () => {
  const world = new CollisionWorld('edges');
  world.addBox(X(-2), -3, -36, X(132), 0, 36, { id: 'floor', tag: 'floor' });
  // The walls round the Commons, the terrace and the corner block west of it (world/bulwark/commons.js).
  world.addBox(X(-2), -1, -36, X(0), 46, 36, { id: 'west' });
  world.addBox(X(130), -1, -36, X(132), 46, 36, { id: 'east' });
  world.addBox(X(-1), -1, -36, X(131), 46, -34, { id: 'north' });
  world.addBox(X(-1), -1, 34, X(131), 46, 36, { id: 'south' });
  world.addBox(X(0), -1, -35, X(34), 6, -20, { id: 'terrace' });
  world.addBox(X(-1), 0, -35, X(4), 14, -20, { id: 'corner' });
  const g = setup({ collision: world });
  g.mission.start({ fresh: true });
  const leave = (x, z, yaw) => {
    g.load('legs');
    g.kill();
    g.to(JACKAL_SPOT.x, 0, JACKAL_SPOT.z + 2);
    g.run(0.1);
    g.frame({ usePressed: true });
    assert.ok(g.mission.driving);
    g.mission.jackal.reset({ x: X(x), y: 0, z, yaw, speed: 0 }, { timeline: NOW });
    g.frame({ usePressed: true });
    assert.ok(!g.mission.driving);
    return g.player.pos;
  };
  const open = leave(60, -24, 0);
  assert.ok(Math.abs(open.x - X(62.1)) < 0.1 && Math.abs(open.z + 24) < 0.1, 'in the open: on its right, as ever');
  for (const [x, z] of [[2.4, -26.27], [2.4, 0], [1.3, 32.6], [127.6, 0], [128.6, 32.6], [128.6, -32.6], [60, 32.6], [60, -32.6]]) {
    for (let yaw = 0; yaw < 6.2; yaw += Math.PI / 4) {
      const p = leave(x, z, yaw);
      const at = `from ${x}, ${z} facing ${yaw.toFixed(1)}: ${(p.x - ORIGIN_X).toFixed(2)}, ${p.z.toFixed(2)}`;
      assert.ok(p.x > SQUARE.minX && p.x < SQUARE.maxX && p.z > SQUARE.minZ && p.z < SQUARE.maxZ, at);
      assert.ok(world.isSafeLanding(p.x, 0, p.z, 0.38, 1.8, { maxFloorDrop: 0.5 }).ok, at);
    }
  }
  // No floor on the side he would step out on.
  world.boxes.splice(world.boxes.findIndex((b) => b.id === 'floor'), 1);
  world.addBox(X(-2), -3, -36, X(61), 0, 36, { id: 'floor', tag: 'floor' });
  assert.ok(leave(60, 0, 0).x < X(61));
});

test('killed at the wheel, he is back at the checkpoint on foot', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('legs');
  g.to(JACKAL_SPOT.x, 0, JACKAL_SPOT.z + 2);
  g.run(0.1);
  g.frame({ usePressed: true });
  assert.ok(g.mission.driving);
  g.player.applyDamage(1000);
  g.run(0.1);
  assert.ok(g.player.dead, 'the wheel does not bring him back to life');
  assert.ok(g.mission.handleRespawn());
  assert.ok(!g.mission.driving && !g.shift.solver && g.log.wheel.at(-1) === false && !g.player.dead && g.player.health === 100);
  assert.ok(g.s.stepId === 'legs' && g.s.runStats.deaths === 1 && Math.abs(g.player.pos.x - SPAWNS.square.x) < 0.01);
});

test("Nell's door: with the lance and the terrace locker both spent, the lockers open again", () => {
  const terrace = CACHES.find((c) => c.id === 'terrace');
  const g = setup();
  g.weapon.restock = function () { const n = 300 - this.lance; this.lance = 300; return n; };
  g.mission.start({ fresh: true });
  g.load('door');
  g.weapon.lance = 0; // while the gun in hand has plenty
  g.run(6);
  assert.ok(!g.log.hints.some((t) => /open again/.test(t)), 'the terrace locker still has some');
  g.to(terrace.x, terrace.y, terrace.z + 1);
  g.run(0.1);
  assert.ok(g.weapon.lance === 300 && g.s.cachesUsed.terrace);
  g.to(SPAWNS.door.x, SPAWNS.door.y, SPAWNS.door.z);
  g.weapon.lance = 5;
  g.run(6);
  assert.ok(g.s.cachesUsed.terrace, 'not while there is fuel left');
  Object.assign(g.weapon, { ammo: 0, reserve: 0 }); // another gun, empty: no business of the door's
  g.run(6);
  assert.ok(g.s.cachesUsed.terrace);
  Object.assign(g.weapon, { ammo: 30, reserve: 90, lance: 0 });
  g.run(5);
  assert.ok(!g.s.cachesUsed.terrace && g.log.hints.some((t) => /open again/.test(t)));
  g.to(terrace.x, terrace.y, terrace.z + 1);
  g.run(0.1);
  assert.equal(g.weapon.lance, 300);
});

test('Okafor breaks a joint by himself if he is driven round it', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('legs');
  g.to(JACKAL_SPOT.x, 0, JACKAL_SPOT.z + 2);
  g.run(0.1);
  g.frame({ usePressed: true });
  let t = 0;
  while (g.s.bulwark.jointsLeft === 6 && t < 60) (g.kill(), g.run(0.5), (t += 0.5), (g.mission.jackal.integrity = 100));
  assert.ok(t < 60, 'within a minute, with nobody steering');
});

test('both scenes: the intro hands over on the terrace, the outro ends on the card, a restart drops either', () => {
  let playing = null;
  let ends = 0;
  const cutscenes = {
    get isActive() { return Boolean(playing); },
    canPlay: () => true, reset() {},
    play: (id, o) => ((playing = { id, ...o }), true),
    cancel: () => (playing = null),
  };
  const finish = () => { const p = playing; playing = null; p.onEnd(); };
  const g = setup({ cutscenes, onComplete: () => (ends += 1) });
  g.mission.start({ fresh: true });
  assert.equal(playing.id, 'l7_intro');
  playing.onEvent('to_then');
  assert.equal(g.era, THEN);
  playing.onEvent('to_now');
  playing.onEvent('bulwark_enter');
  g.mission.tickCinematic(DT);
  finish();
  assert.ok(g.era === NOW && g.s.scene === '' && g.s.stepId === 'lance');
  g.load('kneel');
  g.run(1);
  g.frame({ shiftPressed: true });
  g.run(BULWARK_PACING.after + 0.1);
  assert.equal(playing.id, 'l7_outro');
  finish();
  assert.ok(ends === 1 && g.era === NOW);
  g.load('kneel');
  g.frame({ shiftPressed: true });
  g.run(BULWARK_PACING.after + 0.1);
  g.load('legs');
  assert.ok(playing === null && ends === 1 && g.s.stepId === 'legs');
});

test('leaving takes everything with it', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('deck');
  g.mission.stop({ restoreSandbox: false });
  assert.ok(!g.mission.isActive && !g.fight.present && !g.weapon.owned && !g.mission.driving);
  assert.equal(ALL_GROUPS.reduce((n, id) => n + g.out(id), 0), 0);
  assert.ok(Object.keys(ENEMY_SPECS).length === ALL_GROUPS.length && Object.keys(BULWARK_LINES).length === 15);
});
