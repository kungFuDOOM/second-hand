import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import '../combat/testHarness.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS } from '../world/transit/encounters.js';
import { CONSOLE, DOORS, EAST, NOW, OBSTACLES, ORIGIN_X, RACK, THEN, TRIGGERS } from '../world/transit/layout.js';
import { TRANSIT_LINES } from './transitLines.js';
const { STEP_START, TRANSIT_CHECKPOINT_KEY, TRANSIT_PACING, TRANSIT_STEPS, TRANSIT_VOICE_IDS, WAVES, createTransitMission } = await import('./transit.js');
const { createPursuit } = await import('../combat/pursuit.js');
const { autodrive } = await import('../vehicle/autodriver.js');

const DT = 1 / 60;
const X = (x) => ORIGIN_X + x;

function setup({ onComplete = null, cutscenes = null, seed = 7 } = {}) {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  let rnd = seed;
  const random = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  let timeline = NOW;
  const doors = {};
  const log = { voices: [], radio: [], banners: [], hints: [], objectives: new Set(), engine: 0, wheel: [], hud: null, trams: null, taken: false, console: false, block: false, gunner: false, stops: [] };
  const level = {
    armorSpecs: [],
    setDoorOpen: (id, on) => (doors[id] = on), isDoorOpen: (id) => Boolean(doors[id]),
    setCacheUsed() {}, setLauncherTaken: (on) => (log.taken = on), setConsole: (on) => (log.console = on), setAlarm() {}, setNotice: (m) => (log.notice = m),
    setTrams: (l) => (log.trams = l), setDrive() {}, setBlockDoor: (on) => (log.block = on),
  };
  const player = {
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, health: 100, maxHealth: 100, dead: false, grounded: true,
    teleport(x, y, z, yaw) { this.pos.set(x, y, z); this.vel.set(0, 0, 0); if (yaw != null) this.yaw = yaw; },
    setLook(yaw, pitch) { this.yaw = yaw; this.pitch = pitch ?? this.pitch; },
    applyDamage(n) { this.health -= n; this.dead = this.health <= 0; },
    resetHealth() { this.health = 100; this.dead = false; }, resetArmor() {}, refillArmor() {},
  };
  const list = [];
  const enemies = {
    enemies: list,
    spawnGroup(groupId, specs) { for (const s of specs) list.push({ groupId, spec: s, pos: { x: s.x, y: 0, z: s.z }, timeline: s.timeline, active: false, state: 'IDLE', alertToward() { this.state = 'CHASE'; } }); },
    activateGroup(id) { for (const e of list) if (e.groupId === id) Object.assign(e, { active: true, state: 'IDLE', timeline: e.spec.timeline }); },
    deactivateGroup(id) { for (const e of list) if (e.groupId === id) e.active = false; },
  };
  const weapon = { owned: false, equipped: null, ammo: 6, reserve: 18, unlock(id, o) { this.owned = true; if (o?.equip) this.equipped = id; }, lock() { this.owned = false; }, has() { return this.owned; }, reset() {}, restock: () => 0 };
  const handlers = {};
  const events = {
    on(name, fn) { (handlers[name] ??= []).push(fn); return () => (handlers[name] = handlers[name].filter((f) => f !== fn)); },
    emit(name, ev) { for (const f of handlers[name] ?? []) f(ev); },
  };
  const shift = {
    solver: null, surge: null, denied: 0,
    setVehicleSolver(fn) { this.solver = fn; }, setSurge(fn) { this.surge = fn; },
    on: (name, fn) => events.on(`shift:${name}`, fn),
  };
  const pursuit = createPursuit({
    scene: new THREE.Scene(), events, random, getTimeline: () => timeline,
    createModel: () => ({ group: new THREE.Group(), update() {}, setWreck() {}, dispose() {} }),
  });
  const mission = createTransitMission({
    level, player, enemies, weapon, events, shift, pursuit, random, cutscenes, onComplete,
    cameraRig: { addShakeTrauma() {}, addViewPunch() {}, addShove() {}, snap() {} },
    hud: {
      radio: (who, text) => log.radio.push([who, text]), hint: (t) => log.hints.push(t), clearHint() {}, banner: (a, b) => log.banners.push(a, b),
      setMissionActive() {}, setObjective: (t) => log.objectives.add(t), setWaypoint: (x, z) => (log.wp = [x, z]), sync() {},
    },
    lighting: { setZone: (z) => (log.zone = z) },
    time: { hitStop: (s) => log.stops.push(s), reset() {} },
    audio: { playVoice: (id) => log.voices.push(id), playSting: () => true },
    input: { activeDevice: 'kbm', setUseAvailable: (on) => (log.use = on), setDriving: (on) => log.wheel.push(on) },
    transitAudio: { startEngine: () => (log.engine = 1), stopEngine: () => (log.engine = 0) },
    jackalModel: { setGunner: (on) => (log.gunner = on), setDriver: (on) => (log.driver = on) },
    driveHud: { setVisible: (on) => (log.hudOn = on), update: (o) => (log.hud = { ...o, hazard: o.hazard && { ...o.hazard } }) },
    applyTimeline: (t) => (timeline = t), getTimeline: () => timeline, getCollision: () => null,
  });
  /** main.js in short: the shift first, then the wheel, then the mission. */
  function frame(cmd = null, dt = DT) {
    if (cmd?.shiftPressed) {
      const to = 1 - timeline;
      const res = shift.solver ? shift.solver({ from: timeline, to }) : { ok: true };
      if (res.ok) { timeline = to; events.emit('shift:shift', { timeline }); } else shift.denied += 1;
    }
    if (mission.driving) mission.tickDriving(dt, cmd);
    mission.tick(dt, cmd);
  }
  const g = {
    mission, level, player, list, weapon, pursuit, store, doors, log, events, shift, frame,
    get s() { return mission.getState(); },
    get era() { return timeline; },
    setEra: (t) => (timeline = t),
    run: (seconds, cmd = null) => { for (let t = 0; t < seconds - 1e-6; t += DT) frame(cmd); },
    to: (p, dx = 0, dz = 0) => player.pos.set(p.x + dx, 0, p.z + dz),
    kill: () => { for (const e of list) if (e.active) e.state = 'DEAD'; },
    out: (id) => list.filter((e) => e.active && e.groupId === id).length,
    load: (id) => mission.skipTo(id, { renderNow: false }),
    /** The autodriver at the wheel until `until()`; returns the seconds it took. */
    drive(until, seconds = 150, opts = {}) {
      const memory = {};
      let t = 0;
      while (t < seconds && !until(mission)) {
        frame(mission.driving ? autodrive(mission.driveView, memory, opts) : null);
        t += DT;
      }
      return t;
    },
  };
  return g;
}
const use = { usePressed: true };
const stepOf = (g) => TRANSIT_STEPS.findIndex((s) => s.id === g.s.stepId);

test('plays from the bay to the overlook, every step in order, with the autodriver at the wheel', () => {
  let stats = null;
  const g = setup({ onComplete: (s) => (stats = s) });
  const seen = [];
  const note = () => { if (seen.at(-1) !== g.s.stepId) seen.push(g.s.stepId); };
  g.mission.start({ fresh: true });
  note();
  assert.equal(g.s.music, 'off');
  assert.equal(g.log.notice, 'deserter');
  assert.ok(!g.s.driving && !g.log.gunner);
  g.run(1);
  g.player.pos.x = TRIGGERS.bayMid.minX + 0.5; g.run(0.1); note();
  assert.ok(g.log.gunner, 'Okafor is on the gun');
  g.to(g.mission.jackal.pos, 0, 2.6); g.run(0.1);
  assert.match(g.s.usePrompt, /^Press E to get in/);
  g.run(DT, use); note();
  assert.ok(g.s.driving && g.doors.bay && g.shift.solver && g.log.hudOn && g.log.engine);
  assert.equal(g.log.wheel.at(-1), true);

  g.drive(() => { note(); return g.s.stepId === 'gate_stop'; });
  assert.equal(g.s.stepId, 'gate_stop');
  assert.equal(g.s.wrecks, 0, 'a clean drive never wrecks');
  assert.ok(g.s.shiftsAtSpeed >= 6, `${g.s.shiftsAtSpeed} shifts at speed`);
  assert.ok(g.s.gunnerShots > 20);
  for (const id of ['l6_okafor_drive', 'l6_okafor_crossed', 'l6_okafor_pursuit', 'l6_garrick_order', 'l6_ines_tram_01']) assert.ok(g.s.spokenLines.includes(id), id);
  assert.ok(g.s.spokenLines.indexOf('l6_okafor_drive') < g.s.spokenLines.indexOf('l6_okafor_crossed'));
  g.drive(() => Math.abs(g.mission.jackal.speed) < 0.5 && g.s.usePrompt !== '', 20);
  assert.equal(g.era, NOW);
  assert.match(g.s.usePrompt, /to get out$/);
  g.run(DT, use); note();
  assert.ok(!g.s.driving && !g.shift.solver && !g.log.engine && !g.log.hudOn);
  assert.equal(g.s.stepId, 'gate_arm');
  assert.ok(g.doors.room && !g.doors.main);

  g.to(DOORS.room, 0, 2); g.run(0.2);
  assert.ok(g.list.filter((e) => e.groupId === GROUPS.roomA).every((e) => e.state === 'CHASE'));
  g.setEra(THEN); g.to(RACK, 0, -1); g.run(0.1);
  assert.equal(g.s.stepId, 'gate_arm', 'the rack is only there in 2650');
  g.setEra(NOW); g.run(0.1); note();
  assert.ok(g.weapon.equipped === 'launcher' && g.log.taken && g.s.launcherUnlocked);
  assert.match(g.log.hints.at(-1), /^Breach-40.*7 or the wheel/);
  assert.match(g.s.objective, /^Shift to 2411/);
  g.player.pos.set(X(1732), 0, 14); g.run(0.1);
  assert.ok(g.s.entered);
  g.kill(); g.run(0.1); note();
  g.to(CONSOLE, 0, 1.2); g.run(0.1);
  assert.match(g.s.usePrompt, /override$/);
  g.run(DT, use); note();
  assert.ok(g.doors.main && g.log.console && g.mission.driveView.open.has('main'));

  g.run(TRANSIT_PACING.deck + 0.2);
  assert.equal(g.out(GROUPS.deck), ENEMY_SPECS[GROUPS.deck].length);
  assert.equal(g.s.pursuit.filter((p) => p.alive).length, 1, 'the roadblock');
  g.kill(); g.to(g.mission.jackal.pos, 0, 2.6); g.run(0.1, use);
  assert.equal(g.s.stepId, 'gate_board', 'not with the roadblock standing');
  assert.match(g.s.objective, /Destroy the parked interceptor/);
  g.pursuit.damage(g.s.pursuit.find((p) => p.alive).index, 999, 'launcher'); g.run(0.1);
  g.run(DT, use); note();
  assert.ok(g.s.driving);

  g.drive(() => { note(); return g.s.ending; });
  assert.deepEqual(seen, TRANSIT_STEPS.map((s) => s.id));
  assert.equal(g.era, THEN);
  assert.equal(g.s.wrecks, 0);
  assert.ok(g.mission.jackal.pos.x >= TRIGGERS.overlook.minX);
  g.run(2.5);
  assert.ok(g.s.endShown && stats && stats.shifts >= 14 && stats.kills >= 1);
});

test('every step loads by itself in the state a played run has there', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  for (const { id } of TRANSIT_STEPS) {
    g.load(id);
    const [spot, era] = STEP_START[id];
    const i = stepOf(g);
    const at = (name) => TRANSIT_STEPS.findIndex((s) => s.id === name);
    assert.equal(g.s.stepId, id);
    assert.equal(g.era, era, id);
    assert.ok(Math.abs(g.player.pos.x - spot.x) < 0.01, id);
    assert.equal(g.s.driving, 'speed' in spot, id);
    assert.equal(Boolean(g.shift.solver), g.s.driving);
    assert.deepEqual([g.s.doors.bay, g.s.doors.room, g.s.doors.main], [i >= at('drive_a1'), i >= at('gate_arm'), i >= at('gate_board')], id);
    assert.equal(g.weapon.owned, i > at('gate_arm'), id);
    assert.equal(g.log.gunner, i >= at('bay_board'), id);
    if (g.s.driving) assert.ok(Math.abs(g.mission.jackal.speed - spot.speed) < 0.01);
    assert.equal(JSON.parse(g.store.get(TRANSIT_CHECKPOINT_KEY)).stepId, id);
    assert.ok(g.s.objective.length > 5);
    g.run(0.3);
    assert.ok(!g.s.wrecking, `${id} starts in a wreck`);
  }
});

test('from every checkpoint at the wheel the drive can be finished', () => {
  for (const id of Object.keys(STEP_START).filter((k) => 'speed' in STEP_START[k][0])) {
    const g = setup({ seed: 11 });
    g.mission.start({ fresh: true });
    g.load(id);
    const first = stepOf(g) <= TRANSIT_STEPS.findIndex((s) => s.id === 'gate_stop');
    const done = () => (first ? g.s.stepId === 'gate_stop' && g.s.usePrompt !== '' && g.mission.jackal.speed < 1 : g.s.ending);
    const t = g.drive(done, 130);
    assert.ok(done(), `${id}: still ${g.s.stepId} at ${g.mission.jackal.pos.x - ORIGIN_X} after ${t.toFixed(0)} s`);
    assert.equal(g.s.wrecks, 0, id);
  }
});

test('a shift at speed keeps every bit of the velocity and counts', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('drive_a1');
  g.run(3, { moveZ: 1 });
  const before = { ...g.mission.jackal.vel };
  const shifts = g.s.shiftsAtSpeed;
  assert.ok(before.x > 18);
  const surge = g.shift.surge();
  assert.ok(surge.fovDeg > 7 && surge.fovDeg <= 9);
  g.frame({ moveZ: 0, shiftPressed: true }, 1e-6);
  assert.equal(g.era, THEN);
  assert.ok(Math.abs(g.mission.jackal.vel.x - before.x) < 1e-3);
  assert.equal(g.s.shiftsAtSpeed, shifts + 1);
});

test('a shut gate is called out 2 to 3 seconds ahead, and hitting it hurts but does not end the drive', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('drive_a1');
  let called = null;
  for (let t = 0; t < 14 && !called; t += DT) {
    g.frame({ moveZ: 1 });
    if (g.log.hud.hazard && g.log.radio.some(([, text]) => text === TRANSIT_LINES.l6_okafor_gate_01.text)) called = g.log.hud.hazard;
  }
  assert.equal(called.id, 'g1');
  assert.ok(called.seconds >= 2 && called.seconds <= 3, `${called.seconds} s`);
  assert.ok(called.shift);
  assert.match(g.log.hints.at(-1), /SHIFT.*2411/);
  g.run(4, { moveZ: 1 });
  assert.equal(g.s.wrecks, 0);
  assert.ok(g.s.jackal.integrity > 20 && g.s.jackal.integrity < 100, `${g.s.jackal.integrity} left`);
  g.frame({ moveZ: 1, shiftPressed: true });
  assert.equal(g.era, THEN, 'a late shift still gets him past it');
  g.run(3, { moveZ: 1 });
  assert.ok(g.s.jackal.x > X(310));
  g.run(18);
  assert.equal(g.s.jackal.integrity, 100, 'the hull patches itself up');
});

test('driving into a gap costs a few seconds, not the level: back at the checkpoint, whole', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('drive_a2');
  let black = 0;
  for (let t = 0; t < 12 && g.s.wrecks === 0; t += DT) g.frame({ moveZ: 1, moveX: 0 });
  assert.equal(g.s.wrecks, 1);
  assert.ok(g.s.wrecking);
  for (let t = 0; t < 2; t += DT) { g.frame({ moveZ: 1 }); black = Math.max(black, g.mission.wakeFade); }
  assert.ok(black > 0.95);
  assert.ok(!g.s.wrecking && g.s.driving);
  assert.equal(g.s.stepId, 'drive_a2');
  assert.equal(g.s.jackal.integrity, 100);
  assert.ok(g.s.jackal.x < X(560));
  assert.match(g.log.hints.at(-1), /checkpoint/);
});

test('the span is jumped from 2650 and landed in 2411; without the shift it is a fall', () => {
  for (const shifts of [true, false]) {
    const g = setup();
    g.mission.start({ fresh: true });
    g.load('run_jump');
    const top = [];
    for (let t = 0; t < 12 && g.s.wrecks === 0 && g.s.stepId === 'run_jump'; t += DT) {
      const { jackal } = g.mission;
      top.push(jackal.pos.y);
      g.frame({ moveZ: 1, shiftPressed: shifts && g.era === NOW && jackal.pos.x > X(2880) });
    }
    assert.ok(Math.max(...top) > 4.5, 'off the ramp');
    if (shifts) assert.deepEqual([g.s.stepId, g.era, g.s.wrecks], ['overlook', THEN, 0]);
    else assert.deepEqual([g.s.stepId, g.s.wrecks], ['run_jump', 1]);
  }
});

test('the waves come where they should, and Okafor fires faster on the trigger', () => {
  const shots = (cmd) => {
    const g = setup({ seed: 3 });
    g.mission.start({ fresh: true });
    g.load('drive_a2');
    g.run(2.2, { moveZ: 0.5 });
    assert.ok(g.s.pursuit.some((p) => p.alive));
    assert.equal(g.pursuit.waiting + g.pursuit.aliveCount, WAVES.drive_a2);
    for (const v of g.pursuit.list) if (v.alive) v.pos.x = g.mission.jackal.pos.x - 14;
    const n = g.s.gunnerShots;
    g.run(1.8, { moveZ: 0.5, ...cmd });
    return g.s.gunnerShots - n;
  };
  const alone = shots({});
  const held = shots({ fire: true });
  assert.ok(alone >= 3, `${alone} by himself`);
  assert.ok(held > alone, `${held} against ${alone}`);
});

test('the ending scene gets its stage, and a skip before the crossing still ends in 2650', () => {
  for (const skipAt of ['jackal_show', 'block_door']) {
    let stats = null;
    const scene = { canPlay: (id) => id === 'l6_outro', play(id, h) { this.h = h; this.id = id; h.onEvent('to_then'); h.onEvent('jackal_show'); return true; }, reset() {}, cancel() {} };
    const g = setup({ cutscenes: scene, onComplete: (s) => (stats = s) });
    g.mission.start({ fresh: true });
    g.load('overlook');
    g.mission.completeStep({ renderNow: false });
    assert.equal(scene.id, 'l6_outro');
    assert.ok(g.s.ending && !g.s.driving && !g.log.gunner && !g.log.driver);
    assert.equal(g.era, THEN);
    assert.deepEqual([g.s.jackal.x, g.s.jackal.z, g.s.jackal.speed], [X(3036), 0, 0]);
    assert.ok(Math.abs(g.player.pos.x - X(3036)) < 4);
    assert.equal(g.log.block, false);
    if (skipAt === 'block_door') { scene.h.onEvent('to_now'); assert.equal(g.era, NOW); scene.h.onEvent('block_door'); assert.ok(g.log.block); }
    scene.h.onEnd();
    assert.equal(g.era, NOW);
    assert.ok(g.log.block && g.s.endShown && stats);
  }
});

test('a saved drive comes back at its checkpoint, rolling; a broken save starts over', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('run_b2');
  g.mission.stop({ restoreSandbox: false });
  assert.ok(!g.mission.driving && !g.shift.solver && !g.shift.surge && g.log.wheel.at(-1) === false);
  g.mission.start();
  assert.deepEqual([g.s.stepId, g.s.driving, g.s.jackal.speed], ['run_b2', true, STEP_START.run_b2[0].speed]);
  g.store.set(TRANSIT_CHECKPOINT_KEY, '{"stepId":"nowhere"}');
  g.mission.start();
  assert.equal(g.s.stepId, 'bay_walk');
});

test('dying on foot reloads the step, and the squads with it', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.load('gate_fight');
  g.kill();
  g.list.find((e) => e.groupId === GROUPS.roomB).state = 'IDLE';
  g.player.applyDamage(500);
  g.run(0.1);
  assert.ok(g.mission.handleRespawn());
  assert.equal(g.s.stepId, 'gate_fight');
  assert.equal(g.player.health, 100);
  assert.equal(g.out(GROUPS.roomB), ENEMY_SPECS[GROUPS.roomB].length);
  assert.ok(g.weapon.owned);
});

test('the parked Jackal is solid on foot', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  const { pos } = g.mission.jackal;
  g.to(pos, 0.4, 0.3); g.run(DT);
  const d = [Math.abs(g.player.pos.x - pos.x), Math.abs(g.player.pos.z - pos.z)];
  assert.ok(d[0] >= 2.6 || d[1] >= 1.4, `still inside at ${d}`);
});

test('voices are known lines and no text has a dash in it', () => {
  assert.ok(TRANSIT_VOICE_IDS.every((id) => TRANSIT_LINES[id]));
  const g = setup();
  g.mission.start({ fresh: true });
  for (const { id } of TRANSIT_STEPS) { for (const era of [NOW, THEN]) { g.load(id); g.setEra(era); g.run(0.1); } }
  for (const text of [...g.log.objectives, ...g.log.hints, ...g.log.banners]) assert.doesNotMatch(text, /[\u2013\u2014]/);
  assert.ok(g.log.voices.every((id) => TRANSIT_LINES[id]));
  assert.ok(ALL_GROUPS.length === 3 && EAST < 0);
});

/**
 * A new player, more or less: does what the HUD calls out, late and by a different amount each time, steers round
 * what is right in front of him (a tram too), never looks at the other era before he shifts, never boosts.
 */
function novice(g, random) {
  const m = { late: 0.9, id: '', lane: 0, wait: 0 };
  return (dt) => {
    const { jackal: car, trams, timeline } = g.mission.driveView;
    const h = g.s.hazard;
    m.wait -= dt;
    const cmd = { moveX: 0, moveZ: 1, shiftPressed: false };
    if (h && h.id !== m.id) { m.id = h.id; m.late = 0.35 + random() * 1.5; }
    if (h?.shift && m.wait <= 0 && h.seconds < m.late) { cmd.shiftPressed = true; m.wait = 0.45; }
    if (h && !h.shift && h.kind === 'mainGate') cmd.moveZ = h.distance < 38 ? -1 : 0.6;
    const inWay = (minX, maxX, z, half) => maxX > car.pos.x && minX - car.pos.x < 30 && Math.abs(z - car.pos.z) < half + 1.3;
    let box = OBSTACLES.find((o) => o.timeline === timeline && inWay(o.minX, o.maxX, (o.minZ + o.maxZ) / 2, 1.5));
    if (!box && timeline === THEN) { const t = trams.find((c) => inWay(c.x - c.len / 2, c.x + c.len / 2, c.z, c.half)); if (t) box = { lane: Math.sign(t.z) }; }
    if (box) m.lane = box.lane === 0 ? (car.pos.z > 0 ? 1 : -1) : 0;
    const heading = Math.atan2(-Math.cos(car.yaw), -Math.sin(car.yaw));
    cmd.moveX = Math.max(-1, Math.min(1, ((m.lane * 4.2 - car.pos.z) * 0.09 - heading) * 3));
    return cmd;
  };
}
test('a new player who reacts late still finishes both runs, with a wreck or two at most', () => {
  let wrecks = 0;
  const report = [];
  for (const seed of [5, 23, 91, 140]) {
    for (const from of ['drive_a1', 'run_b1']) {
      const g = setup({ seed });
      let n = seed * 7919;
      const drive = novice(g, () => (n = (n * 16807) % 2147483647) / 2147483647);
      g.mission.start({ fresh: true });
      g.load(from);
      const done = () => (from === 'drive_a1' ? g.s.stepId === 'gate_stop' : g.s.ending);
      let t = 0;
      let low = 100;
      for (; t < 300 && !done(); t += DT) { g.frame(drive(DT)); low = Math.min(low, g.s.jackal.integrity); }
      report.push(`${from}/${seed}: ${t.toFixed(0)} s, ${g.s.wrecks} wrecks, hull down to ${low}, ${g.s.stepId}, ${g.shift.denied} denied`);
      assert.ok(done(), report.at(-1));
      wrecks += g.s.wrecks;
    }
  }
  if (process.env.REPORT) console.log(report.join('\n'));
  assert.ok(wrecks <= 4, `${wrecks} wrecks in 8 runs\n${report.join('\n')}`);
});
