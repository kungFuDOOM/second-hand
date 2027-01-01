import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../combat/testHarness.js';
import { CollisionWorld } from '../world/collision.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS, LINKS } from '../world/overlap/encounters.js';
import {
  CACHES, COLUMN_LENGTH, COLUMN_PATH, COVER, CUTS, DOORS, HOUSES, LOCKER, NOW, PARAPET, PLATFORM_Y, SHELTER_AT, SPAWNS, THEN, WHEELS, WHEEL_REACH, X,
  alongColumn, fillWorlds, gateBox, hatchBox, houseBox, leafBox, roomAt, roomBounds,
} from '../world/overlap/layout.js';
const { OVERLAP_CHECKPOINT_KEY, OVERLAP_PACING, OVERLAP_STEPS, STEP_START, createOverlapMission, holdKey } = await import('./overlap.js');

const DT = 1 / 60;

/** The real collision of the level, with everything that moves in it. */
function makeLevel(log) {
  const then = new CollisionWorld('then');
  const now = new CollisionWorld('now');
  fillWorlds(then, now);
  const solid = new Map();
  const put = (id, on, box, worlds) => {
    if (on === solid.has(id)) return;
    if (on) solid.set(id, worlds.map((w) => [w, w.addBox(...box, { id })]));
    else {
      for (const [w, b] of solid.get(id)) w.removeBox(b);
      solid.delete(id);
    }
  };
  const boxOf = (id) => (id === 'gate' ? gateBox() : leafBox(DOORS.find((d) => d.id === id)));
  for (const id of [...DOORS.map((d) => d.id), 'gate']) put(`door-${id}`, true, boxOf(id), [then, now]);
  return {
    armorSpecs: [], collision: { then, now }, crowd: { setProgress: (k) => (log.progress = k), setCrouch: (on) => (log.crouch = on), setPlayer() {} },
    setDoorOpen: (id, on) => put(`door-${id}`, !on, boxOf(id), [then, now]), isDoorOpen: (id) => !solid.has(`door-${id}`),
    setHatchOpen: (id, on) => put(`hatch-${id}`, Boolean(on), hatchBox(CUTS.find((c) => c.id === id)), [then, now]), isHatchOpen: (id) => solid.has(`hatch-${id}`),
    setHouse: (id, state) => { log.houses.push([id, state]); put(`house-${id}`, state === 'here', houseBox(HOUSES.find((h) => h.id === id)), [now]); },
    setWheel: (id, k) => (log.wheels[id] = k), setCacheUsed: (id, on) => (log.caches[id] = on), setTandemTaken: (on) => (log.taken = on), setFamilies: (on) => (log.families = on),
    setPost: (on) => (log.post = on), setTape: (on) => (log.tape = on), runTape() {},
  };
}

/** `overlap: false` is main as it is today: the shift can only be tapped and a link is a list. */
function setup({ overlap = true, cutscenes = null, onComplete = null, seed = 7 } = {}) {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  const log = { houses: [], wheels: {}, caches: {}, hints: [], banners: [], radio: [], caps: [], progress: 0 };
  let timeline = NOW;
  let dual = false;
  let rnd = seed;
  const bus = () => {
    const map = {};
    return { on: (n, f) => { (map[n] ??= new Set()).add(f); return () => map[n].delete(f); }, emit: (n, e) => { for (const f of map[n] ?? []) f(e); }, count: () => Object.values(map).reduce((n, s) => n + s.size, 0) };
  };
  const [events, shift, modes] = [bus(), bus(), bus()];
  const level = makeLevel(log);
  const world = () => (timeline === THEN ? level.collision.then : level.collision.now);
  const player = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, health: 100, maxHealth: 100, dead: false,
    teleport(x, y, z, yaw, pitch) { this.pos.set(x, y, z); if (yaw != null) this.yaw = yaw; if (pitch != null) this.pitch = pitch; },
    setSpeedCap: (cap) => log.caps.push(cap), resetHealth() { this.health = 100; this.dead = false; }, resetArmor() {}, refillArmor() {},
  };
  const list = [];
  const enemies = {
    enemies: list,
    spawnGroup: (groupId, specs) => { for (const s of specs) list.push({ groupId, spec: s, id: s.id, pos: new THREE.Vector3(s.x, s.y, s.z), timeline: s.timeline, active: false, state: 'IDLE' }); },
    activateGroup: (id) => { for (const e of list) if (e.groupId === id) { Object.assign(e, { active: true, state: 'COMBAT' }); e.pos.set(e.spec.x, e.spec.y, e.spec.z); } },
    deactivateGroup: (id) => { for (const e of list) if (e.groupId === id) e.active = false; },
  };
  const weapon = {
    active: 'smg', ammo: 30, reserve: 200, unlocked: ['pistol', 'smg'],
    unlock(id, o) { if (!this.unlocked.includes(id)) this.unlocked.push(id); if (o?.equip) this.active = id; },
    lock(id) { this.unlocked = this.unlocked.filter((w) => w !== id); }, reset() {}, restock() { const n = 200 - this.reserve; this.reserve = 200; return n; },
  };
  const links = [];
  const shiftModes = { mode: 'tap', get isDual() { return dual; }, eras: () => (dual ? [timeline, 1 - timeline] : [timeline]), setMode(m) { this.mode = m; }, reset() { this.mode = 'tap'; dual = false; }, on: modes.on };
  const mission = createOverlapMission({
    level, player, enemies, weapon, events, shift, shiftModes, cutscenes, onComplete, random: () => (rnd = (rnd * 16807) % 2147483647) / 2147483647,
    createPairs: () => ({ link: (a, b, { onBreak }) => links.push({ a, b, onBreak }), reset: () => (links.length = 0), tick() {}, get size() { return links.length; } }),
    cameraRig: { addShakeTrauma() {}, snap() {} },
    hud: { radio: (who, text) => log.radio.push(text), hint: (t) => log.hints.push(t), clearHint() {}, banner: (t) => log.banners.push(t), setMissionActive() {}, setObjective() {}, setWaypoint() {}, sync() {} },
    lighting: { setZone: (z) => (log.zone = z) }, audio: { playVoice() {} },
    input: { activeDevice: 'kbm', setUseAvailable() {}, setShiftHoldMode: (on) => (log.hold = on) },
    applyTimeline: (t) => (timeline = t), getTimeline: () => timeline, getCollision: world,
  });
  const g = {
    mission, player, level, list, links, weapon, store, log, shiftModes, events, world,
    bound: () => events.count() + shift.count() + modes.count(),
    get s() { return mission.getState(); },
    get era() { return timeline; },
    run(seconds, cmd = null) { for (let t = 0; t < seconds - 1e-6; t += DT) mission.tick(DT, cmd); },
    to(x, z = 0, y = 0) { player.pos.set(X(x), y, z); g.run(0.05); },
    tap() { timeline = 1 - timeline; shift.emit('shift', { timeline }); },
    hold() { if (!overlap) return; dual = true; modes.emit('overlapStart', {}); },
    letGo() { if (!dual) return; dual = false; modes.emit('overlapEnd', {}); },
    use() { mission.tick(DT, { usePressed: true }); },
    load: (id) => mission.skipTo(id, { renderNow: false }),
    out: () => list.filter((e) => e.active && e.state !== 'DEAD'),
    fight() {
      for (let i = 0; i < 200 && !g.s.cleared; i++) { g.run(0.5); for (const e of g.out()) e.state = 'DEAD'; }
      assert.ok(g.s.cleared, `${g.s.stepId} can be cleared`);
    },
  };
  return g;
}
const START = (g) => (g.mission.start({ fresh: true }), g);

/** From the landing to the last wheel, the way main plays it today or with the button held. */
function playTo(g, held) {
  const cross = (c) => {
    if (held) {
      g.to(c.x0 - 1, 0, c.y);
      g.hold();
      g.to(c.split, 0, c.y);
      g.to(c.x1 + 1, 0, c.y);
      g.letGo();
    } else {
      for (let i = 0; i < OVERLAP_PACING.tries; i++) g.to(c.x0 + 6, 0, c.fall - 0.5);
      assert.ok(g.s.hatches[c.id], 'the slower way is open');
      g.to(c.x1 + 1, 4.4, c.y);
    }
  };
  g.run(21);
  cross(CUTS[0]);
  g.to(30.6);
  assert.equal(g.s.stepId, 'alley');
  cross(CUTS[1]);
  g.to(72);
  g.to(91.5);
  assert.equal(g.s.stepId, 'pairs');
  g.to(98);
  g.fight();
  g.to(141.5);
  assert.equal(g.s.stepId, 'locker');
  g.to(148.5, LOCKER.z + 1.5);
  assert.ok(g.s.stepId === 'gauntlet' && g.weapon.active === 'tandem' && g.log.taken);
  g.to(164);
  g.fight();
  g.to(217.5);
  assert.ok(g.s.stepId === 'column' && g.log.families);
  for (const x of [224, 236, 244, 252, 262]) { g.to(x, x === 244 ? 3.3 : -3.3); g.run(2); for (const e of g.out()) e.state = 'DEAD'; }
  g.to(272);
  assert.equal(g.s.stepId, 'pumphall');
  g.fight();
  g.to(314);
  assert.equal(g.s.stepId, 'gate');
  g.to(326);
  if (held) {
    g.hold();
    g.use();
    g.letGo();
  } else {
    for (let i = 0; i < OVERLAP_PACING.tries; i++) { g.use(); g.run(OVERLAP_PACING.wheelHold + 0.1); }
    assert.ok(g.s.wheels.held, 'after three tries a wheel stays where it is');
    g.use();
    g.tap();
    g.use();
  }
  assert.ok(g.s.wheels.done && g.s.doors.gate);
}

for (const held of [true, false]) {
  test(`plays from the landing to the end card ${held ? 'with the button held' : 'with the plain shift of today'}`, () => {
    let stats = null;
    const g = START(setup({ overlap: held, onComplete: (s) => (stats = s) }));
    assert.equal(g.s.stepId, 'stairs');
    playTo(g, held);
    g.run(30);
    assert.ok(stats && g.s.endShown && stats.deaths === 0);
    assert.ok(g.s.column.d >= COLUMN_LENGTH - 0.6, `he was fast, and still every one of them is under the gate: ${g.s.column.d}`);
    assert.equal(stats.shifts, held ? 0 : 1);
  });
}

test('every room, door and start is where somebody can stand', () => {
  const { level } = setup();
  const { then, now } = level.collision;
  for (const [id, sp] of Object.entries(SPAWNS)) for (const w of [then, now]) assert.ok(w.isSafeLanding(sp.x, sp.y + 0.01, sp.z, 0.38, 1.8, { maxFloorDrop: 0.5 }).ok, `${id} in ${w.name}`);
  for (const [list, what] of [[Object.values(ENEMY_SPECS).flat(), 'soldier'], [CACHES, 'cache']])
    for (const p of list) assert.ok(!(p.timeline === THEN ? then : now).testOverlap(p.x, 0.3, p.z, what === 'cache' ? 0.1 : 0.4, 1.4), `${what} ${p.id} is in a wall`);
  for (const s of Object.values(ENEMY_SPECS).flat()) {
    assert.ok(s.x >= s.bounds.minX && s.x <= s.bounds.maxX && s.z >= s.bounds.minZ && s.z <= s.bounds.maxZ, `${s.id} starts outside his bounds`);
    assert.ok(!s.crossBounds);
  }
  assert.ok(WHEELS.every((w) => Math.hypot(w.x - X(326), w.z) < WHEEL_REACH), 'both wheels are in reach of one place');
});

test('each cut needs both eras, and the catwalk needs neither', () => {
  const { level } = setup();
  const { then, now } = level.collision;
  const floor = (w, x, z, y) => w.isSafeLanding(x, y + 0.01, z, 0.38, 1.8, { maxFloorDrop: 0.3 }).ok;
  for (const c of CUTS) {
    const [a, b] = [X(c.x0 + 2), X(c.x1 - 2)];
    assert.deepEqual([floor(then, a, 0, c.y), floor(now, a, 0, c.y), floor(then, b, 0, c.y), floor(now, b, 0, c.y)], [true, false, false, true], c.id);
    assert.ok(2 * c.strip < 2 * 0.38 + 0.2, 'the strip between them is walked over');
    level.setHatchOpen(c.id, true);
    for (const w of [then, now]) for (let x = c.x0; x <= c.x1; x++) assert.ok(floor(w, X(x), (c.hatch[0] + c.hatch[1]) / 2, c.y), `${c.id} catwalk at ${x}`);
  }
});

test('the way of the families is clear of walls, cover and standing houses', () => {
  const { level } = setup();
  for (const d of [...DOORS.map((q) => q.id), 'gate']) level.setDoorOpen(d, true);
  for (const h of HOUSES) level.setHouse(h.id, 'here');
  const p = { x: 0, z: 0 };
  for (let d = 0; d <= COLUMN_LENGTH; d += 0.25) {
    alongColumn(d, p);
    assert.ok(!level.collision.now.testOverlap(p.x, 0.3, p.z, 0.3, 1.3), `blocked at ${d.toFixed(1)} m: ${p.x - X(0)}, ${p.z}`);
  }
  for (let i = 1; i < SHELTER_AT.length; i++) assert.ok(SHELTER_AT[i] > SHELTER_AT[i - 1]);
  assert.ok(COLUMN_PATH.length > 10 && PARAPET.h > 1 && COVER.length > 20);
  for (const h of HOUSES) assert.ok(13 - (h.z1 - h.z0) > 4, 'there is a way past a house');
});

test('a fall costs nothing; the third one opens the slower way', () => {
  const g = START(setup());
  g.run(21);
  for (let i = 1; i <= 3; i++) {
    g.to(12, 0, 2);
    assert.ok(Math.abs(g.player.pos.x - X(5.6)) < 0.01 && g.player.pos.y === PLATFORM_Y && g.player.health === 100);
    assert.equal(g.s.hatches.stairs, i === 3);
  }
  g.load('alley');
  g.to(50);
  g.run(OVERLAP_PACING.idleTry * 3 + 16); // l9_both plays meanwhile, and does not count
  assert.ok(g.s.hatches.alley, 'so does not knowing what to do');
});

test('the prompt comes on the word, USE skips to it, and a hold ends the scene', () => {
  const g = START(setup());
  assert.ok(g.s.live.id === 'l9_intro' && g.log.caps.at(-1).walk === 0);
  const taught = () => g.log.hints.some((h) => /^Hold Q/.test(h));
  g.run(19);
  assert.ok(!taught());
  g.run(2);
  assert.ok(taught() && g.log.caps.at(-1) === null);
  for (const how of ['use', 'hold']) {
    const h = START(setup());
    h.run(2);
    h[how]();
    h.run(1.5);
    assert.ok(!h.s.live && h.log.caps.at(-1) === null && h.weapon.unlocked.includes('provost') && h.s.spokenLines.includes('l9_okafor_provost'), how);
  }
  assert.deepEqual([holdKey('Press Q to SHIFT'), holdKey('Tap SHIFT'), holdKey('')], ['Q', 'SHIFT', 'SHIFT']);
});

test('the pairs are linked by group, and the next wave waits for the last one', () => {
  const g = setup();
  START(g).load('pairs');
  g.to(98);
  assert.deepEqual([g.out().length, g.s.links, g.s.wave], [2, 1, 1]);
  const [a] = g.links;
  assert.deepEqual([a.a.timeline, a.b.timeline], [NOW, THEN]);
  a.onBreak(a.a, a.b);
  assert.equal(g.s.broken, 1);
  for (const e of g.out()) e.state = 'DEAD';
  g.run(1.6);
  assert.deepEqual([g.out().length, g.s.wave, g.s.cleared], [4, 2, false]);
  g.out()[0].state = 'DEAD';
  g.run(5);
  assert.ok(!g.s.cleared && !g.s.doors.pairs, 'one half left is still a fight');
  g.fight();
  assert.ok(g.s.doors.pairs);
  assert.equal(Object.values(LINKS).flat().length, 11);
  assert.equal(LINKS[GROUPS.order].length, 0);
  for (const [one, two] of Object.values(LINKS).flat()) assert.ok(g.list.some((e) => e.id === one) && g.list.some((e) => e.id === two));
});

test('a house that comes through puts him on free floor and is gone again', () => {
  const g = START(setup());
  g.load('column');
  const h = HOUSES[0];
  const [x, z] = [(h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2];
  let stays = 0;
  let warned = 0;
  let came = false;
  for (let i = 0; i < 60 * 12; i++) {
    if (!came) g.player.pos.set(X(x), 0, z);
    g.mission.tick(DT);
    if (g.s.house?.state === 'coming') warned += DT;
    if (g.s.house?.state !== 'here') continue;
    came = true;
    stays += DT;
    assert.ok(!g.level.collision.now.testOverlap(g.player.pos.x, 0.3, g.player.pos.z, 0.37, 1.4), 'he stands in the wall of it');
    if (g.s.house.left < 0.05) break;
  }
  assert.ok(came && g.player.health === 100);
  assert.ok(Math.abs(warned - OVERLAP_PACING.telegraph) < 0.1, `${warned} s of warning`);
  assert.ok(stays > 3 && stays < 6, `${stays} s in 2650`);
  assert.ok(g.s.spokenLines.includes('l9_okafor_house'));
});

test('an Overlap that closes in a wall puts him on free floor, in every room', () => {
  const g = START(setup());
  for (const { id } of OVERLAP_STEPS) {
    g.load(id);
    const room = roomAt(g.player.pos.x);
    const c = COVER.find((q) => q.x > room.x0 && q.x < room.x1);
    const spots = [[c?.x ?? room.x0 + 3, c?.z ?? room.half + 0.4], [room.x0 + 3, -room.half - 0.5]];
    for (const [x, z] of spots) {
      g.hold();
      g.player.pos.set(X(x), id === 'stairs' ? PLATFORM_Y : 0, z);
      g.letGo();
      g.run(0.1);
      const { x: px, y, z: pz } = g.player.pos;
      assert.ok(g.world().isSafeLanding(px, y + 0.01, pz, 0.38, 1.8, { maxFloorDrop: 0.5 }).ok, `${id} leaves him at ${px - X(0)}, ${y}, ${pz}`);
      const b = roomBounds(room);
      assert.ok(px >= b.minX - 0.1 && px <= b.maxX + 0.1, `${id} keeps him in the room`);
    }
  }
});

test('the families follow from shelter to shelter, stop for shots and never lose anyone', () => {
  const g = START(setup());
  g.load('column');
  assert.ok(g.log.families && g.mission.families().length === 6);
  const d0 = g.s.column.d;
  g.run(3);
  assert.equal(g.s.column.d, d0, 'they wait for him');
  g.to(230, -3.3);
  g.run(2);
  const d1 = g.s.column.d;
  assert.ok(d1 > d0);
  g.events.emit('shot', {});
  g.run(1);
  assert.ok(g.log.crouch && g.s.column.d - d1 < 0.1, 'down while there is shooting');
  g.run(3);
  assert.ok(!g.log.crouch && g.s.column.d > d1);
  const [first] = g.mission.families();
  g.player.pos.set(first.x + 5, 0, first.z);
  assert.ok(g.mission.behindHolt({ x: first.x + 20, z: first.z }), 'a shot from the front would go on into them');
  assert.ok(!g.mission.behindHolt({ x: first.x - 20, z: first.z }));
});

test('every step loads in its own place, and dying there brings him back to it', () => {
  const g = START(setup());
  for (const { id } of OVERLAP_STEPS) {
    assert.ok(g.load(id).ok, id);
    g.run(1);
    const [sp, era] = STEP_START[id];
    assert.ok(g.s.stepId === id && g.era === era && g.shiftModes.mode === 'overlap' && g.log.hold, id);
    assert.equal(g.weapon.unlocked.includes('tandem'), OVERLAP_STEPS.findIndex((s) => s.id === id) > 3, `${id}: the Tandem-2`);
    g.hold(); // dead with both eras open
    g.player.dead = true;
    g.run(0.2);
    g.shiftModes.reset(); // main.js, before it asks the mission
    assert.ok(g.mission.handleRespawn());
    g.run(0.1);
    assert.ok(!g.player.dead && g.s.stepId === id && !g.shiftModes.isDual && Math.abs(g.player.pos.x - sp.x) < 0.5, `${id}: back at its start`);
  }
  assert.equal(g.s.runStats.deaths, OVERLAP_STEPS.length);
  assert.equal(g.load('nowhere').ok, false);
});

test('a checkpoint is read again, and nonsense in it does no harm', () => {
  const g = START(setup());
  g.load('pumphall');
  assert.equal(JSON.parse(g.store.get(OVERLAP_CHECKPOINT_KEY)).stepId, 'pumphall');
  g.mission.start({});
  assert.equal(g.s.stepId, 'pumphall');
  g.store.set(OVERLAP_CHECKPOINT_KEY, JSON.stringify({ stepId: 'gate', spawn: { x: 3, y: 0, z: 0 }, timeline: 9 }));
  const cp = g.mission.readCheckpoint();
  assert.ok(cp.spawn.x === SPAWNS.gate.x && cp.timeline === NOW);
  for (const bad of ['{', '{"stepId":"x"}', 'null']) {
    g.store.set(OVERLAP_CHECKPOINT_KEY, bad);
    assert.equal(g.mission.readCheckpoint(), null);
  }
  g.mission.clearCheckpoint();
  assert.ok(!g.store.has(OVERLAP_CHECKPOINT_KEY));
});

test('out of ammunition the lockers open again', () => {
  const g = START(setup());
  g.load('gauntlet');
  g.to(164);
  Object.assign(g.weapon, { ammo: 0, reserve: 0 });
  g.run(4.2);
  assert.ok(g.log.hints.some((h) => /open again|bag of magazines/.test(h)));
  g.to(159, -7.4);
  assert.ok(g.weapon.reserve > 0);
});

test('the last scene gets its rooms and gives them back, and leaving takes everything along', () => {
  let scene = null;
  let ended = 0;
  const g = START(setup({ onComplete: () => (ended += 1), cutscenes: { canPlay: () => true, play: (id, o) => ((scene = { id, ...o }), true), cancel: () => (scene = null), reset() {} } }));
  assert.ok(g.mission.skipTo('outro', { renderNow: false }).ok);
  assert.ok(scene.id === 'l9_outro' && g.era === NOW && !g.shiftModes.isDual);
  scene.onEvent('cctv_1');
  assert.ok(g.log.tape && !g.log.post);
  scene.onEvent('post');
  assert.ok(g.log.post);
  scene.onEnd();
  assert.ok(!g.log.tape && !g.log.post && ended === 1);
  assert.ok(HOUSES.every((h) => g.log.houses.findLast(([id]) => id === h.id)[1] === 'away'));
  g.mission.stop({ restoreSandbox: false });
  assert.ok(!g.log.hold && g.shiftModes.mode === 'tap' && !g.log.families);
  assert.equal(ALL_GROUPS.some((id) => g.list.some((e) => e.groupId === id && e.active)), false);
  g.mission.dispose();
  assert.equal(g.bound(), 0);
});
