import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CollisionWorld } from '../world/collision.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS, MAX_AWAKE } from '../world/garrick/encounters.js';
import { BRANDT, CACHES, CONSOLE, CROSSINGS, DATE, GATES, NOW, ORIGIN_X, PARK, RIGS, ROWAN, SPAWNS, TERMINAL, THEN, TRIGGERS, addSolids } from '../world/garrick/layout.js';
import { TETHER, landingFor } from '../world/garrick/tether.js';
import { ORDER_SCENE } from '../cinematics/garrickScenes.js';
import { GARRICK_CHECKPOINT_KEY, GARRICK_PACING, GARRICK_STEPS, GARRICK_VOICE_IDS, STEP_START, createGarrickMission } from './garrick.js';
import { GARRICK_BARKS, GARRICK_LINES, pickGarrickBark } from './garrickLines.js';

const DT = 1 / 60;
const X = (x) => ORIGIN_X + x;

function emitter() {
  const handlers = {};
  return {
    on(name, fn) { (handlers[name] ??= []).push(fn); return () => (handlers[name] = handlers[name].filter((f) => f !== fn)); },
    emit(name, ev) { for (const f of handlers[name] ?? []) f(ev); },
    count: () => Object.values(handlers).reduce((n, l) => n + l.length, 0),
  };
}

/** The mission on the level's real collision, with everything else of the game faked. `shiftModes`: plain by default. */
function setup({ onComplete = null, cutscenes = null, modes = null, store = new Map() } = {}) {
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  let timeline = NOW;
  const log = { radio: [], hints: [], objectives: new Set(), banners: [], actors: 0, used: {}, mode: [] };
  const gates = {};
  const level = {
    armorSpecs: [], collision: { then: addSolids(new CollisionWorld('then'), THEN), now: addSolids(new CollisionWorld('now'), NOW) },
    setGateOpen: (id, on) => (gates[id] = on), isGateOpen: (id) => Boolean(gates[id]),
    setCacheUsed: (id, on) => (log.used[id] = on), setRigTaken() {},
  };
  const player = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, health: 100, maxHealth: 100, dead: false, height: 1.8, tuning: { radius: 0.38 }, grounded: true,
    teleport(x, y, z, yaw) { this.pos.set(x, y, z); if (yaw != null) this.yaw = yaw; },
    applyDamage(n) { this.health -= n; this.dead = this.health <= 0; },
    resetHealth() { this.health = 100; this.dead = false; }, resetArmor() {}, refillArmor() {},
  };
  const list = [];
  const enemies = {
    enemies: list,
    spawnGroup(groupId, specs) { for (const s of specs) list.push({ groupId, id: s.id, spec: s, pos: new THREE.Vector3(s.x, s.y, s.z), active: false, state: 'IDLE' }); },
    activateGroup(id) { for (const e of list) if (e.groupId === id) Object.assign(e, { active: true, state: 'IDLE' }); },
    deactivateGroup(id) { for (const e of list) if (e.groupId === id) e.active = false; },
    retreatGroup: (id) => (log.retreat = id),
  };
  const weapon = {
    ammo: 8, reserve: 40,
    setAmmo(a, r) { this.ammo = a; this.reserve = r; },
    restock() { const n = 56 - this.reserve; this.reserve = 56; return n; },
    reset() {},
  };
  const events = emitter();
  const shiftEvents = emitter();
  const shift = {
    solver: null, on: shiftEvents.on, setVehicleSolver(fn) { this.solver = fn; },
    get timeline() { return timeline; },
    attemptShift({ targetTimeline = 1 - timeline } = {}) {
      const ok = (this.solver?.({ from: timeline, to: targetTimeline }) ?? { ok: true }).ok;
      if (ok) { timeline = targetTimeline; shiftEvents.emit('shift', { to: timeline }); }
      return { ok };
    },
  };
  const shiftModes = modes ?? { setMode: (m) => log.mode.push(m), usesHold: true, on: () => () => {} };
  const actor = () => ({ root: new THREE.Group(), setPose() {}, play() {}, update() {} });
  const mission = createGarrickMission({
    level, player, enemies, weapon, events, shift, shiftModes, cutscenes, onComplete,
    cast: { acquireActor: () => ((log.actors += 1), actor()), releaseActor: () => (log.actors -= 1) },
    cameraRig: { addShakeTrauma() {}, snap() {} },
    hud: { radio: (who, text) => log.radio.push([who, text]), hint: (t) => log.hints.push(t), clearHint() {}, banner: (...a) => log.banners.push(...a), setMissionActive() {}, setObjective: (t) => log.objectives.add(t), sync() {} },
    lighting: { setZone: (z) => (log.zone = z) }, audio: { playVoice() {} },
    input: { activeDevice: 'kbm', setUseAvailable() {}, setShiftHoldMode: (on) => (log.hold = on) },
    applyTimeline: (t) => (timeline = t), getTimeline: () => timeline, getCollision: () => null,
  });
  const g = {
    mission, player, weapon, list, store, log, shift, gates, level, events, shiftEvents,
    get s() { return mission.getState(); },
    get era() { return timeline; },
    run: (seconds, cmd = null) => { for (let t = 0; t < seconds - 1e-6; t += DT) mission.tick(DT, cmd); },
    to: (x, y, z) => player.pos.set(x, y, z),
    /** Kills until `left` of a group stand. */
    kill: (id, left = 0) => {
      const up = list.filter((e) => e.active && e.state !== 'DEAD' && e.groupId === id);
      for (const e of up.slice(0, up.length - left)) { e.state = 'DEAD'; events.emit('kill', {}); }
    },
    awake: () => list.filter((e) => e.active && e.state !== 'DEAD').length,
    load: (id) => mission.skipTo(id, { renderNow: false }),
    /** Presses shift at the start of a crossing and walks it at his pace. Seconds taken. */
    cross(c) {
      const [a, ...rest] = c.points;
      g.to(a.x, 0, a.z);
      g.run(0.1);
      assert.ok(shift.attemptShift().ok && timeline === THEN, `${c.id}: crossed`);
      let t = 0;
      for (const p of rest) {
        while (Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 0.05) {
          const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
          const k = Math.min(1, (4.6 * DT) / d);
          player.pos.x += (p.x - player.pos.x) * k;
          player.pos.z += (p.z - player.pos.z) * k;
          g.run(DT);
          t += DT;
        }
      }
      return t;
    },
  };
  return g;
}

test('plays from the command post to the end card, every step in order', () => {
  let stats = null;
  const g = setup({ onComplete: (s) => (stats = s) });
  g.mission.start({ fresh: true });
  assert.ok(g.s.stepId === 'post' && g.s.order === 0 && !g.gates.post && g.log.mode.at(-1) === 'tether' && g.log.hold);
  assert.deepEqual(g.s.people.sort(), ['brandt', 'hart']);
  g.to(TERMINAL.x, 0, TERMINAL.z);
  g.run(ORDER_SCENE.seconds + 0.5);
  assert.ok(g.s.listRead && g.gates.post && g.s.order === null);
  for (const [id] of ORDER_SCENE.lines) assert.ok(g.s.spokenLines.includes(id), id);
  g.to(TRIGGERS.gallery + 0.5, 0, 0);
  g.run(0.1);
  assert.equal(g.s.stepId, 'gallery');

  for (const c of CROSSINGS.filter((q) => q.step === 'gallery')) {
    assert.ok(g.cross(c) < TETHER.seconds - TETHER.warn, `${c.id} leaves a second`);
    g.run(TETHER.seconds);
    const end = c.points.at(-1);
    assert.ok(g.era === NOW && Math.hypot(g.player.pos.x - end.x, g.player.pos.z - end.z) < 0.1, `${c.id}: pulled back on the far side`);
  }
  g.to(TRIGGERS.workshop + 0.3, 0, 7.5);
  g.run(0.1);
  assert.ok(g.s.stepId === 'workshop' && g.awake() === 5 && g.log.actors === 0);
  g.kill(GROUPS.workshop, 2);
  g.run(0.1);
  assert.ok(g.log.retreat === GROUPS.workshop && g.gates.stores && g.s.stepId === 'workshop', 'the last two run for it');
  g.run(GARRICK_PACING.retreatLimit);
  assert.ok(g.s.stepId === 'stores' && g.awake() === 0);

  g.to(TRIGGERS.stores + 1, 0, 0);
  g.run(0.1);
  assert.equal(g.awake(), 3);
  g.kill(GROUPS.storesA, 1);
  g.run(0.1);
  assert.ok(g.s.wave === 2 && g.awake() <= MAX_AWAKE);
  for (const r of RIGS) {
    g.to(r.x, r.y, r.z);
    g.run(DT, { usePressed: true });
    g.run(GARRICK_PACING.rigSeconds + 0.1);
  }
  assert.ok(g.s.stepId === 'standoff' && g.gates.standoff && g.s.people.includes('rowan'));
  g.to(TRIGGERS.standoff + 1, 0, 0);
  g.run(0.1);
  assert.equal(g.awake(), 3);
  g.kill(GROUPS.standoff, 1);
  g.run(0.1);
  assert.ok(g.s.yielded && !g.s.letGo);
  g.run(GARRICK_PACING.cease + 0.1);
  assert.ok(g.s.stepId === 'log' && g.gates.log);
  g.to(CONSOLE.x, 0, CONSOLE.z);
  g.run(0.1);
  assert.match(g.s.usePrompt, /play the log/);
  g.run(DT, { usePressed: true });
  g.run(3);
  assert.ok(stats && g.s.endShown && g.awake() === 0 && g.log.actors === 0);
  assert.ok(stats.shifts === 4 && stats.kills === 7 && stats.deaths === 0);
});

test('every step loads by itself in 2650, and its checkpoint survives a reload', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  for (const [i, { id }] of GARRICK_STEPS.entries()) {
    assert.ok(g.load(id).ok);
    g.run(0.2);
    assert.ok(g.s.stepId === id && g.era === NOW && g.player.pos.x === STEP_START[id].x, id);
    assert.ok(g.awake() <= MAX_AWAKE);
    GATES.forEach((q, k) => assert.equal(Boolean(g.gates[q.id]), [1, 3, 4, 5][k] <= i, `gate ${q.id} at ${id}`));
    const later = setup({ store: g.store });
    later.mission.start();
    assert.equal(later.s.stepId, id, 'after a reload');
    globalThis.window = { localStorage: { getItem: (k) => g.store.get(k) ?? null, setItem: (k, v) => g.store.set(k, v), removeItem: (k) => g.store.delete(k) } };
  }
  g.mission.clearCheckpoint();
  assert.ok(!g.store.has(GARRICK_CHECKPOINT_KEY));
  g.store.set(GARRICK_CHECKPOINT_KEY, '{broken');
  assert.equal(g.mission.readCheckpoint(), null);
  assert.equal(g.mission.skipTo('nowhere').ok, false);
});

test('death in 2411 comes back in 2650 with a loaded pistol and the tether on', () => {
  const g = setup();
  g.load('stores');
  g.run(0.2);
  g.shift.attemptShift();
  g.weapon.setAmmo(0, 0);
  g.player.applyDamage(1000);
  g.run(0.5);
  assert.ok(g.mission.handleRespawn());
  assert.ok(g.era === NOW && !g.player.dead && g.s.stepId === 'stores' && g.weapon.ammo === 8 && g.weapon.reserve === 40);
  assert.ok(g.log.mode.at(-1) === 'tether' && g.s.runStats.deaths === 1);
  g.run(0.1);
  g.shift.attemptShift();
  g.run(TETHER.seconds + 0.1);
  assert.equal(g.era, NOW, 'the clock still runs after a respawn');
});

test('the tether: four seconds, home early on a second press, and a landing from every metre of the park', () => {
  const g = setup();
  g.load('gallery');
  g.run(0.1);
  g.shift.attemptShift();
  g.run(3);
  assert.ok(g.era === THEN && Math.abs(g.s.tether.left - 1) < 0.05);
  g.run(1.1);
  assert.ok(g.era === NOW && g.s.tether.left === 0);
  g.shift.attemptShift();
  g.run(0.5);
  g.shift.attemptShift();
  assert.equal(g.era, NOW);

  const { then, now } = g.level.collision;
  const home = g.s.tether.home;
  let near = 0;
  let sent = 0;
  for (let x = PARK.minX + 1; x < PARK.maxX; x += 1) for (let z = PARK.minZ + 1; z < PARK.maxZ; z += 1) {
    if (!then.isSafeLanding(x, 0, z, 0.38, 1.8).ok) continue;
    g.to(home.x, home.y, home.z);
    g.run(DT);
    g.shift.attemptShift();
    g.to(x, 0, z);
    g.shift.attemptShift();
    const p = g.player.pos;
    assert.ok(g.era === NOW && now.isSafeLanding(p.x, p.y, p.z, 0.38, 1.8, { maxFloorDrop: 0.6 }).ok, `from ${x - ORIGIN_X}, ${z}`);
    if (Math.hypot(p.x - x, p.z - z) <= TETHER.reach + 0.01) near += 1;
    else {
      sent += 1;
      assert.ok(Math.hypot(p.x - home.x, p.z - home.z) < 0.01, 'too far from any floor: back where he left');
    }
  }
  assert.ok(near > 3000 && sent > 0, `${near} near, ${sent} sent home`);
  assert.equal(landingFor(now, { x: X(60), y: 0, z: 0 }), null, 'the middle of the gap has no floor in reach');
});

test('once the shared modes run the clock, the mission only listens', () => {
  const bus = emitter();
  const g = setup({ modes: { setMode() {}, usesHold: true, on: bus.on } });
  g.load('gallery');
  g.run(0.1);
  g.shift.attemptShift();
  bus.emit('tetherCross', { seconds: 4 });
  assert.ok(g.s.tether.shared);
  g.run(5);
  assert.equal(g.era, THEN, 'no second clock');
  g.shift.attemptShift({ targetTimeline: NOW });
  bus.emit('tetherReturn', { reason: 'time' });
  assert.equal(g.s.tether.left, 0);
  g.mission.dispose();
  assert.ok(bus.count() === 0 && g.events.count() === 0 && g.shiftEvents.count() === 0 && g.shift.solver === null);
});

test('he can leave while Hart is talking, and she stops', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.run(5);
  g.to(TRIGGERS.postDoor + 1, 0, 0);
  g.run(0.1);
  assert.ok(g.gates.post && g.s.order === null);
  g.run(30);
  assert.ok(!g.s.spokenLines.includes('l8_order_hart_04'));
});

test('a rig keeps its progress when the tether or the fight takes him away', () => {
  const g = setup();
  g.load('stores');
  const r = RIGS[0];
  g.to(r.x, r.y, r.z);
  g.run(DT, { usePressed: true });
  g.run(0.7);
  const t = g.s.work.t;
  assert.ok(t > 0.6);
  g.to(r.x - 6, 0, 0);
  g.run(1);
  assert.equal(g.s.work.t, t);
  g.to(r.x, r.y, r.z);
  g.run(0.7);
  assert.ok(g.s.rigs[r.id] && g.s.rigsLeft === 2);
});

test('Rowan: a shot starts the two seconds again, and walking up to her ends it at once', () => {
  const yieldNow = () => {
    const g = setup();
    g.load('standoff');
    g.to(TRIGGERS.standoff + 1, 0, 0);
    g.run(0.1);
    g.kill(GROUPS.standoff, 1);
    g.run(0.1);
    assert.ok(g.s.yielded);
    return g;
  };
  const a = yieldNow();
  a.run(1.5);
  a.weapon.ammo -= 1;
  a.run(1.5);
  assert.equal(a.s.stepId, 'standoff', 'he fired');
  a.run(0.7);
  assert.equal(a.s.stepId, 'log');
  const b = yieldNow();
  b.to(ROWAN.x - 2, 0, ROWAN.z);
  b.run(0.7);
  assert.equal(b.s.stepId, 'log');
});

test('an empty pistol never strands him, and the lockers open again', () => {
  const g = setup();
  g.load('workshop');
  const c = CACHES[0];
  g.weapon.setAmmo(0, 0);
  g.to(c.x, 0, c.z - 1);
  g.run(0.1);
  assert.ok(g.weapon.reserve === 56 && g.log.used[c.id]);
  g.to(c.x + 8, 0, 8);
  g.weapon.setAmmo(0, 0);
  g.run(3.8);
  assert.ok(g.log.used[c.id]);
  g.run(0.4);
  assert.ok(!g.log.used[c.id]);
});

test('over the edge he comes back to the deck a little hurt, and dies only of the last one', () => {
  const g = setup();
  g.load('gallery');
  g.to(X(55), 0, 0);
  g.run(0.1);
  g.to(X(57.5), -6, 0);
  g.run(DT);
  assert.ok(g.player.pos.y === 0 && Math.abs(g.player.pos.x - X(54.1)) < 0.01 && g.player.health === 100 - GARRICK_PACING.fallDamage && g.s.falls === 1);
  g.player.health = 4;
  g.to(X(57.5), -6, 0);
  g.run(DT);
  assert.ok(g.player.dead && g.mission.handleRespawn() && g.player.pos.y === 0);
});

test('the scenes: the opening hands over to ORDER SEVEN, the ending to the card, and leaving cancels', () => {
  const calls = [];
  let hooks = null;
  const cutscenes = { canPlay: () => true, play: (id, h) => (calls.push(id), (hooks = h), true), cancel: () => calls.push('cancel'), reset() {} };
  let done = 0;
  const g = setup({ cutscenes, onComplete: () => (done += 1) });
  g.mission.start({ fresh: true });
  assert.ok(calls.at(-1) === 'l8_intro' && g.s.order === null);
  hooks.onEnd();
  assert.ok(g.s.order === 0 && g.s.scene === '');
  g.load('log');
  g.mission.completeStep({ renderNow: false });
  assert.equal(calls.at(-1), 'l8_outro');
  hooks.onEnd();
  hooks.onEnd();
  assert.equal(done, 1);
  g.load('log');
  g.mission.completeStep({ renderNow: false });
  g.mission.stop({ restoreSandbox: false });
  assert.ok(calls.at(-1) === 'cancel' && !g.mission.isActive && g.log.actors === 0);
});

test('the script: every line is there, nobody writes a long dash, and every shout has a text', () => {
  assert.equal(GARRICK_VOICE_IDS.length, 16);
  for (const [id, l] of Object.entries(GARRICK_LINES)) assert.ok(l.speaker && l.text && /^l8_[a-z]+_/.test(id), id);
  for (const kind of Object.keys(GARRICK_BARKS)) for (let n = 0; n < 4; n++) assert.ok(pickGarrickBark(kind, n));
  assert.equal(pickGarrickBark('none'), '');
  const g = setup();
  for (const { id } of GARRICK_STEPS) {
    g.load(id);
    g.run(1);
  }
  const shown = [GARRICK_LINES, GARRICK_BARKS, GARRICK_STEPS, DATE, g.log.banners, g.log.hints, [...g.log.objectives], ALL_GROUPS.map((q) => ENEMY_SPECS[q])];
  assert.doesNotMatch(JSON.stringify(shown), /[\u2013\u2014]/);
  assert.ok(BRANDT.x < SPAWNS.post.x);
});
