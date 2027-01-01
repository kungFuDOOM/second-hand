import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../combat/testHarness.js';
import { CollisionWorld } from '../world/collision.js';
import { createDoorRules } from '../world/opendoor/doorRules.js';
import { ALL_GROUPS, ENEMY_SPECS } from '../world/opendoor/encounters.js';
import { CATWALK, DOORS, GATES, GUN, NOW, PATH, SPAWNS, THEN, X, catwalkBox, fillWorlds, floorAt, leafBox } from '../world/opendoor/layout.js';
const { DOOR_START, FAMILY_GROUPS, OPENDOOR_CHECKPOINT_KEY, OPENDOOR_PACING, OPENDOOR_STEPS, STEP_START, createOpendoorMission, holdKey } = await import('./opendoor.js');

const DT = 1 / 30;
const HOLD = { shift: true };
const ACT2 = ['hold_line', 'garrick_one', 'garrick_two', 'last_family'];

/** The real collision of the level, with the doors and the catwalk in it. */
function makeLevel(log) {
  const then = new CollisionWorld('then');
  const now = new CollisionWorld('now');
  fillWorlds(then, now);
  const solid = new Map();
  const put = (id, on, box) => {
    if (on === solid.has(id)) return;
    if (on) solid.set(id, [then, now].map((w) => [w, w.addBox(...box, { id })]));
    else {
      for (const [w, b] of solid.get(id)) w.removeBox(b);
      solid.delete(id);
    }
  };
  for (const d of DOORS) put(d.id, true, leafBox(d));
  const crowd = (id) => ({ setProgress: (k) => (log.crowd[id] = k), setPlayer() {} });
  return {
    armorSpecs: [], collision: { then, now }, crowds: { descent: crowd('descent'), crossing: crowd('crossing'), last: crowd('last') },
    setDoorOpen: (id, on) => put(id, !on, leafBox(DOORS.find((d) => d.id === id))), isDoorOpen: (id) => !solid.has(id),
    setCatwalk: (on) => put('catwalk', Boolean(on), catwalkBox()), get catwalkOpen() { return solid.has('catwalk'); },
    setCollision: (k) => (log.collision = k), setSlip: (on) => (log.slip = on), runTram: () => (log.trams += 1), setGunTaken() {}, setCacheUsed() {}, setCrowd() {},
  };
}

/** `live`: the door of the real shift modes. Without it: main as it is today, where the level does the counting. */
function setup({ live = false, toggle = false, onComplete = null } = {}) {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  const log = { crowd: {}, trams: 0, hints: [], radio: [], objectives: [], caps: [], dial: [], slip: false, ghost: null };
  let timeline = NOW;
  let seed = 7;
  const bus = () => {
    const map = {};
    return { on: (n, f) => { (map[n] ??= new Set()).add(f); return () => map[n].delete(f); }, emit: (n, e) => { for (const f of [...(map[n] ?? [])]) f(e); }, count: () => Object.values(map).reduce((n, s) => n + s.size, 0) };
  };
  const [events, shift, modes] = [bus(), bus(), bus()];
  const level = makeLevel(log);
  const player = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, health: 100, maxHealth: 100, dead: false,
    teleport(x, y, z, yaw, pitch) { this.pos.set(x, y, z); if (yaw != null) this.yaw = yaw; if (pitch != null) this.pitch = pitch; },
    setSpeedCap: (cap) => log.caps.push(cap), resetHealth() { this.health = 100; this.dead = false; }, resetArmor() {}, refillArmor() {},
    applyDamage(n) { this.health -= n; },
  };
  const list = [];
  const enemies = {
    enemies: list,
    spawnGroup: (groupId, specs) => { for (const s of specs) list.push({ groupId, spec: s, id: s.id, pos: new THREE.Vector3(s.x, s.y, s.z), timeline: s.timeline, active: false, state: 'IDLE', setActive(on) { this.active = on; }, alertToward() {}, stagger() {} }); },
    activateGroup: (id) => { for (const e of list) if (e.groupId === id) { Object.assign(e, { active: true, state: 'COMBAT' }); e.pos.set(e.spec.x, e.spec.y, e.spec.z); } },
    deactivateGroup: (id) => { for (const e of list) if (e.groupId === id) e.active = false; },
  };
  const weapon = {
    active: 'smg', ammo: 30, reserve: 200, unlocked: ['pistol', 'smg'],
    unlock(id, o) { if (!this.unlocked.includes(id)) this.unlocked.push(id); if (o?.equip) this.active = id; },
    lock(id) { this.unlocked = this.unlocked.filter((w) => w !== id); }, reset() {}, restock() { const n = 200 - this.reserve; this.reserve = 200; this.ammo = 30; return n; },
  };
  const settings = { state: { holdToKeepOpen: toggle } };
  const own = createDoorRules({ toggles: () => toggle, emit: (n, e) => { if (n === 'doorOpen') timeline = THEN; modes.emit(n, e); } });
  const doorNow = { get open() { return own.door.open; }, get heldSeconds() { return own.door.heldSeconds; }, get left() { return own.door.left; }, get slipping() { return own.door.slipping; }, waiting: false };
  const shiftModes = live
    ? { door: doorNow, get mode() { return own.mode; }, get isDual() { return own.door.open; }, setMode: own.setMode, reset: () => own.setMode('tap'), on: modes.on }
    : { mode: 'tap', isDual: false, door: {}, setMode(m) { this.mode = m; }, reset() { this.mode = 'tap'; }, on: modes.on };
  const actor = () => ({ setPose() {}, play() {}, update() {}, root: { visible: true } });
  const mission = createOpendoorMission({
    level, player, enemies, weapon, events, shift, shiftModes, settings, onComplete, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    createPairs: () => ({ link() {}, reset() {}, tick() {} }), cast: { acquireActor: actor, releaseActor() {} },
    eraGhost: { setAmount: (k) => (log.ghost = k) }, viewmodel: { setDial: (d) => log.dial.push(d) },
    cameraRig: { addShakeTrauma() {}, snap() {} },
    hud: { radio: (who, text) => log.radio.push(text), hint: (t) => log.hints.push(t), clearHint() {}, banner() {}, setMissionActive() {}, setObjective: (t) => log.objectives.push(t), setWaypoint() {}, sync() {} },
    lighting: { setZone: (z) => (log.zone = z) }, audio: { playVoice() {}, setMusicState: (s) => (log.music = s) },
    input: { activeDevice: 'kbm', setUseAvailable() {}, setShiftHoldMode() {} },
    applyTimeline: (t) => (timeline = t), getTimeline: () => timeline, getCollision: () => (timeline === THEN ? level.collision.then : level.collision.now),
  });
  let down = false;
  const g = {
    mission, player, level, list, weapon, store, log, events,
    bound: () => events.count() + shift.count() + modes.count(),
    get s() { return mission.getState(); },
    get era() { return timeline; },
    set era(t) { timeline = t; },
    step(cmd = {}) {
      const c = { shift: down, shiftPressed: false, ...cmd };
      if (c.shift && !down) {
        c.shiftPressed = true;
        if (!live) timeline = 1 - timeline; // what every press does on main today
      }
      down = c.shift;
      if (live) own.tick(DT, c);
      mission.tick(DT, c);
    },
    run(seconds, cmd) { for (let t = 0; t < seconds - 1e-6; t += DT) g.step(cmd); },
    until(what, seconds, cmd) { for (let t = 0; t < seconds; t += DT) { if (what()) return true; g.step(cmd); } return what(); },
    to(x, z = 0, y = floorAt(X(x))) { player.pos.set(X(x), y, z); g.run(0.1); },
    press() { g.step({ shift: false }); g.step({ shift: true }); },
    kill() { for (const e of list) if (e.active && !e.groupId.includes('garrick')) e.state = 'DEAD'; },
    load: (id) => { down = false; return mission.skipTo(id, { renderNow: false }); },
  };
  return g;
}
const both = (name, fn) => {
  for (const live of [false, true]) test(`${name} (${live ? 'the real door' : 'main as it is'})`, () => fn((o) => setup({ live, ...o })));
};
/** To `id`, with the door held and every soldier falling as he comes. */
function holdTo(g, id, seconds = 400) {
  const ok = g.until(() => {
    g.kill();
    return g.s.stepId === id;
  }, seconds, HOLD);
  assert.ok(ok, `${id} is reached, not ${g.s.stepId} at ${g.s.cross}`);
}

both('played from the mouth to the card', (make) => {
  let done = null;
  const g = make({ onComplete: (s) => (done = s) });
  g.mission.start({ fresh: true });
  assert.equal(g.s.live.id, 'l10_intro');
  g.run(36);
  assert.equal(g.s.live, null);
  g.to(52);
  assert.equal(g.s.stepId, 'tier_one');
  g.to(139.4);
  assert.equal(g.s.stepId, 'tier_two');
  g.to(168, GUN.z);
  assert.equal(g.weapon.active, 'palisade');
  assert.ok(g.until(() => (g.kill(), g.s.cleared), 60) && g.s.doors.landing);
  g.to(228);
  assert.equal(g.s.stepId, 'tier_three');
  for (const x of [232, 262, 294]) {
    g.to(x);
    g.until(() => (g.kill(), false), 20);
  }
  assert.ok(g.s.cleared && g.s.doors.drain1 && g.s.doors.drain2 && g.s.doors.tier3);
  g.to(336);
  assert.equal(g.s.stepId, 'chamber');
  g.to(349);
  g.run(3);
  assert.ok(g.s.hint.startsWith('Hold Q'), g.s.hint);
  g.press();
  g.step(HOLD);
  assert.ok(g.s.door.open && g.s.doors.bulkhead && g.era === THEN);
  assert.equal(g.s.live.id, 'l10_collision');
  assert.ok(g.mission.handsDown && g.mission.walkScale === 0);
  g.run(31, HOLD);
  assert.equal(g.s.stepId, 'hold_line');
  assert.equal(g.log.trams, 1);
  g.to(372, -2.4);
  holdTo(g, 'garrick_one', 120);
  assert.equal(g.s.groups, 4);
  for (let i = 0; i < 40; i++) g.mission.fight.hit(NOW, 30);
  holdTo(g, 'garrick_two', 3);
  holdTo(g, 'last_family', 260);
  assert.ok(g.s.garrick.phase === 'down' && g.s.garrick.broken === 4);
  holdTo(g, 'let_go', 45);
  assert.equal(g.s.groups, FAMILY_GROUPS);
  g.run(1, HOLD);
  assert.equal(g.s.objective, '', 'nothing tells him to');
  g.step({ shift: false });
  g.step({ shift: false });
  assert.deepEqual([g.s.stepId, g.s.released, g.era, g.s.remaining], ['dead_click', 'let go', THEN, 0]);
  assert.equal(g.log.music, 'off');
  for (let i = 0; i < 3; i++) { g.press(); g.run(0.3, { shift: false }); }
  assert.ok(g.s.clicks === 3 && g.s.spent && g.era === THEN);
  assert.ok(g.until(() => done, 20, { shift: false }));
  assert.ok(g.s.endShown);
});

both('a slip can be caught, and one that is not goes back to the last group with the door shut', (make) => {
  const g = make();
  g.load('hold_line');
  g.run(2);
  assert.equal(g.s.door.open, false);
  assert.equal(g.s.remaining, 0, 'nobody shoots before he presses');
  g.press();
  g.run(60, HOLD);
  assert.equal(g.s.groups, 2);
  const { cross } = g.s;
  g.run(0.6, { shift: false });
  assert.ok(g.s.door.slipping && g.log.slip);
  g.run(0.2, HOLD);
  assert.ok(g.s.door.open && !g.s.door.slipping && !g.log.slip && g.s.cross >= cross);
  g.run(2, { shift: false });
  assert.deepEqual([g.s.door.open, g.s.stepId, g.s.groups, g.s.remaining, g.era], [false, 'hold_line', 2, 0, NOW]);
  assert.ok(g.s.cross <= cross && g.log.objectives.at(-1).startsWith('Hold'));
  g.press();
  g.run(2, HOLD);
  assert.ok(g.s.door.open && g.s.cross >= 0.25);
});

both('a death keeps what is across and the plates that are broken', (make) => {
  const g = make();
  g.load('garrick_two');
  g.press();
  g.run(2, HOLD);
  g.mission.fight.hit(THEN, 20);
  g.mission.fight.hit(NOW, 20);
  assert.equal(g.s.garrick.broken, 1);
  const { cross } = g.s.checkpoint;
  g.player.dead = true;
  g.step({ shift: false });
  assert.ok(g.mission.handleRespawn());
  assert.deepEqual([g.s.stepId, g.s.door.open, g.s.remaining, g.player.dead], ['garrick_two', false, 0, false]);
  assert.ok(Math.abs(g.s.cross - cross) < 0.02);
  g.press();
  g.run(1, HOLD);
  assert.deepEqual([g.s.garrick.phase, g.s.garrick.broken], ['two', 1]);
});

both('the dial cannot run out before the last of them is through, and then it does', (make) => {
  const g = make();
  g.load('garrick_one');
  g.press();
  g.run(150, HOLD); // he does nothing at all
  assert.ok(g.s.door.open && g.s.door.left >= OPENDOOR_PACING.floor - 0.1);
  g.load('last_family');
  g.press();
  holdTo(g, 'let_go', 50);
  assert.ok(g.until(() => g.s.stepId === 'dead_click', 30, HOLD));
  assert.equal(g.s.released, 'ran out');
  g.run(12, { shift: false });
  assert.ok(g.s.spent && g.s.clicks === 0, 'without a press as well');
  assert.ok(g.s.spokenLines.includes('l10_sato_spent_alt'));
});

both('let go from twenty places: on his feet, in 2411, on free ground', (make) => {
  const g = make();
  for (let i = 0; i < 20; i++) {
    g.load('let_go');
    g.press();
    g.run(0.5, HOLD);
    const x = 366 + (i * 97) % 96;
    const z = -14 + ((i * 5.3) % 28);
    g.player.pos.set(X(x), i % 7 === 3 ? -6 : 0, z);
    g.step({ shift: false });
    g.step({ shift: false });
    const { x: px, y, z: pz } = g.player.pos;
    assert.equal(g.s.stepId, 'dead_click');
    assert.equal(g.era, THEN);
    assert.ok(g.level.collision.then.isSafeLanding(px, y + 0.01, pz, 0.3, 1.8, { maxFloorDrop: 0.5 }).ok, `${i}: ${x}, ${z}`);
    assert.ok(px > X(PATH.x0 - 30) && px < X(PATH.x1));
  }
});

both('pressed once it stays open, pressed again it slips, and a third time catches it', (make) => {
  const g = make({ toggle: true });
  g.load('hold_line');
  assert.ok(g.s.hint.startsWith('Press Q'), g.s.hint);
  g.press();
  g.run(3, { shift: false });
  assert.ok(g.s.door.open && !g.s.door.slipping);
  g.press();
  g.step({ shift: false });
  assert.ok(g.s.door.slipping);
  g.press();
  g.run(1, { shift: false });
  assert.ok(g.s.door.open && !g.s.door.slipping && g.era === THEN);
  g.load('let_go');
  g.press();
  g.run(1, { shift: false });
  g.press();
  g.step({ shift: false });
  assert.deepEqual([g.s.stepId, g.s.released], ['dead_click', 'let go']);
});

test('twenty presses of a spent cuff: twenty clicks and no crossing', () => {
  const g = setup();
  g.load('dead_click');
  for (let i = 0; i < 20; i++) { g.press(); assert.equal(g.era, THEN); }
  assert.equal(g.s.clicks, 20);
});

test('into the cut: back to the last floor and its era, and after three the catwalk', () => {
  const g = setup();
  g.load('tier_one');
  for (const [x, back, era] of [[77, 67, THEN], [89.5, 80, NOW], [103, 93, THEN]]) {
    g.era = 1 - era;
    g.player.pos.set(X(x), 9, 0);
    g.step();
    assert.ok(Math.abs(g.player.pos.x - X(back)) < 0.01 && g.player.pos.y === 12 && g.era === era, `from ${x}`);
  }
  assert.ok(g.s.catwalk && g.s.falls === 3);
  for (const w of Object.values(g.level.collision)) assert.ok(w.isSafeLanding(X(83), 12.01, (CATWALK.z0 + CATWALK.z1) / 2, 0.38, 1.8, { maxFloorDrop: 0.5 }).ok);
});

test('beside the path it warns first, and then it hurts', () => {
  const g = setup();
  g.load('hold_line');
  g.press();
  g.run(0.5, HOLD);
  g.player.pos.set(X(390), 0, -7);
  g.run(1, HOLD);
  assert.ok(g.player.health === 100 && g.log.hints.includes('Off the path. Get back on it.'));
  g.run(1.2, HOLD);
  assert.ok(g.player.health < 100 && g.player.vel.z > 0);
  g.player.pos.z = -2;
  const { health } = g.player;
  g.run(1, HOLD);
  assert.equal(g.player.health, health);
});

test('the collision can be skipped with FIRE, is not shown twice, and a slip ends it', () => {
  const g = setup();
  g.load('chamber');
  g.to(349);
  g.press();
  g.run(2, HOLD);
  g.step({ shift: false });
  g.step({ shift: false });
  assert.equal(g.s.live, null);
  g.run(2, { shift: false });
  assert.equal(g.s.stepId, 'chamber');
  g.press();
  g.run(0.2, HOLD);
  assert.equal(g.s.stepId, 'hold_line');
  g.load('chamber');
  g.to(349);
  g.press();
  g.run(3, HOLD);
  g.step({ shift: true, firePressed: true });
  g.step(HOLD);
  assert.deepEqual([g.s.stepId, g.s.door.open], ['hold_line', true]);
});

test('every step loads on free ground, and saves what it was', () => {
  const g = setup();
  for (const { id } of OPENDOOR_STEPS) {
    assert.ok(g.load(id).ok);
    const world = g.era === THEN ? g.level.collision.then : g.level.collision.now;
    const { x, y, z } = g.player.pos;
    assert.ok(world.isSafeLanding(x, y + 0.01, z, 0.38, 1.8, { maxFloorDrop: 0.5 }).ok, id);
    assert.equal(g.era, STEP_START[id][1]);
    const saved = JSON.parse(g.store.get(OPENDOOR_CHECKPOINT_KEY));
    assert.deepEqual([saved.stepId, saved.held, saved.cross], [id, DOOR_START[id]?.held, DOOR_START[id]?.cross]);
    g.mission.stop();
    g.mission.start();
    assert.equal(g.s.stepId, id);
    g.player.dead = true;
    g.mission.handleRespawn();
    assert.equal(g.s.stepId, id, 'a death stays in the step');
  }
  assert.deepEqual(Object.keys(SPAWNS), OPENDOOR_STEPS.map((s) => s.id));
});

test('a broken save starts at the beginning, half of one is filled in', () => {
  const g = setup();
  g.store.set(OPENDOOR_CHECKPOINT_KEY, '{"stepId":"nowhere"}');
  assert.equal(g.mission.readCheckpoint(), null);
  g.store.set(OPENDOOR_CHECKPOINT_KEY, '{"stepId":"garrick_two","held":"x","spawn":{"x":3}}');
  const cp = g.mission.readCheckpoint();
  assert.deepEqual([cp.held, cp.cross, cp.spawn.x], [DOOR_START.garrick_two.held, DOOR_START.garrick_two.cross, SPAWNS.garrick_two.x]);
});

test('no guns left never stops him', () => {
  const g = setup();
  g.load('hold_line');
  g.press();
  g.run(0.5, HOLD);
  Object.assign(g.weapon, { ammo: 0, reserve: 0 });
  g.run(5, HOLD);
  assert.ok(g.weapon.reserve > 0);
});

test('it goes as it came: no listeners, nobody left, the gun given back', () => {
  const g = setup();
  const list = g.list.length;
  assert.equal(list, ALL_GROUPS.reduce((n, id) => n + ENEMY_SPECS[id].length, 0));
  for (const id of ACT2) { g.load(id); g.press(); g.run(1, HOLD); }
  g.mission.dispose();
  assert.equal(g.bound(), 0);
  assert.ok(g.list.every((e) => !e.active) && g.s.people === 0);
  assert.equal(g.log.dial.at(-1), null);
  assert.ok(GATES.length === 2 && holdKey('Press Q to SHIFT') === 'Q' && holdKey(undefined) === 'SHIFT');
});
