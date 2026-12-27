import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS } from '../world/recovery/encounters.js';
import { CACHES, CONSOLE, DOORS, INTERLOCK, ORIGIN_X, RACK, VALVE } from '../world/recovery/layout.js';
import { RECOVERY_LINES } from './recoveryLines.js';
import {
  BLACKOUT_EMERGENCY, COPY_AT_HOLD, FALL_DAMAGE, RECOVERY_CHECKPOINT_KEY, RECOVERY_PACING, RECOVERY_STEPS, RECOVERY_VOICE_IDS, STEP_START,
  createRecoveryMission, lineSeconds,
} from './recovery.js';

function setup({ onComplete, full = true } = {}) {
  const store = new Map();
  globalThis.window = {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
  };
  let timeline = 1;
  const open = {};
  const level = {
    curtainOn: true, valve: false, interlock: false, taken: false, alarm: 0, breach: 0, armorSpecs: [],
    setDoorOpen: (id, on) => (open[id] = on),
    isDoorOpen: (id) => Boolean(open[id]),
    setCacheUsed() {},
    setCarbineTaken(on) { this.taken = on; },
    setCurtain(on) { this.curtainOn = on; },
    setValve(on) { this.valve = on; },
    setInterlock(on) { this.interlock = on; },
    setAlarm(k) { this.alarm = k; },
    setBreach(k) { this.breach = k; },
  };
  const dark = { level: 0, lighting: 0, fx: 0 };
  const shown = { copy: 0 };
  if (full) {
    level.setBlackout = (k) => (dark.level = k);
    level.setCopyProgress = (k) => (shown.copy = k);
  }
  const player = {
    pos: { x: 0, y: 0, z: 0 }, yaw: 0, health: 100, maxHealth: 100, dead: false, grounded: true, ads: false,
    teleport(x, y, z, yaw) { Object.assign(this.pos, { x, y, z }); if (yaw != null) this.yaw = yaw; },
    setLook(yaw) { this.yaw = yaw; },
    applyDamage(n) { this.health -= n; this.dead = this.health <= 0; },
    resetHealth() { this.health = 100; this.dead = false; },
    resetArmor() {}, refillArmor() {},
  };
  const list = [];
  const enemies = {
    enemies: list, armed: 0,
    spawnGroup(groupId, specs) { for (const s of specs) list.push({ groupId, spec: s, pos: { x: s.x, y: s.y, z: s.z }, timeline: s.timeline, active: false, state: 'IDLE', alertToward() { this.state = 'CHASE'; } }); },
    activateGroup(id) { for (const e of list) if (e.groupId === id) Object.assign(e, { active: true, state: 'IDLE', timeline: e.spec.timeline }); },
    deactivateGroup(id) { for (const e of list) if (e.groupId === id) e.active = false; },
  };
  if (full) enemies.armFirstCrossing = () => (enemies.armed += 1);
  const weapon = { arc: false, equipped: null, unlock(id, o) { this.arc = true; if (o?.equip) this.equipped = id; }, lock() { this.arc = false; }, has() { return this.arc; }, reset() {}, restock: () => 0 };
  const log = { radio: [], voices: [], stings: [], banners: [], hints: [], objectives: new Set(), picked: [], use: false, lit: null };
  const hud = {
    radio: (who, text) => log.radio.push([who, text]), hint: (t) => log.hints.push(t), clearHint() {}, banner: (a, b) => log.banners.push(a, b),
    setMissionActive() {}, setObjective: (t) => log.objectives.add(t), setWaypoint: (x, z) => (log.wp = [x, z]), sync() {},
  };
  const handlers = {};
  const events = {
    on(name, fn) { (handlers[name] ??= []).push(fn); return () => (handlers[name] = handlers[name].filter((f) => f !== fn)); },
    emit(name, ev) { if (name === 'pickup') log.picked.push(ev); for (const f of handlers[name] ?? []) f(ev); },
  };
  const deps = {
    level, player, enemies, hud, weapon, events,
    lighting: { setZone: (z) => (log.zone = z), ...(full ? { setBlackout: (k) => (dark.lighting = k) } : {}) },
    recoveryFx: full ? { setBlackout: (k) => (dark.fx = k), burst() {} } : null,
    audio: { playVoice: (id) => log.voices.push(id), playSting: (id) => (log.stings.push(id), full) },
    input: { activeDevice: 'kbm', setUseAvailable: (on) => (log.use = on), vibrate() {}, rumble() {} },
    applyTimeline: (t) => (timeline = t),
    getTimeline: () => timeline,
    getCollision: () => ({ floorAt: () => player.pos.y }),
    onComplete,
  };
  const mission = createRecoveryMission(deps);
  const g = {
    mission, level, player, list, enemies, store, open, deps, weapon, dark, shown, log, events,
    get s() { return mission.state; },
    era: (t) => (timeline = t),
    timeline: () => timeline,
    run: (s, cmd = null) => { for (let t = 0; t < s - 1e-6; t += 0.05) mission.tick(0.05, cmd); },
    kill: (n = Infinity) => { for (const e of list) if (e.active && e.state !== 'DEAD' && n-- > 0) e.state = 'DEAD'; },
    go: (x, z = 0, y = 0) => Object.assign(player.pos, { x: ORIGIN_X + x, y, z }),
    to: (s) => Object.assign(player.pos, { x: s.x, y: s.y, z: s.z }),
    out: (id) => list.filter((e) => e.active && e.groupId === id).length,
    load: (id) => mission.skipTo(id, { renderNow: false }),
  };
  return g;
}
const use = { usePressed: true };
const size = (...ids) => ids.reduce((n, id) => n + (ENEMY_SPECS[id]?.length ?? 0), 0);

test('plays from the airlock to the lift', () => {
  let stats = null;
  const g = setup({ onComplete: (s) => (stats = s) });
  const saved = () => JSON.parse(g.store.get(RECOVERY_CHECKPOINT_KEY)).stepId;
  g.mission.start({ fresh: true });
  assert.equal(g.s.stepId, 'lab_arrive');
  assert.equal(g.s.music, 'off');
  assert.ok(!g.open.airlock && g.s.remaining === 0);
  g.run(3);
  assert.ok(g.open.airlock);
  assert.match(g.s.objective, /^Shift to 2411/);
  g.go(12); g.run(12);
  assert.ok(g.log.voices.includes('l5_sato_lab'));
  g.era(0); g.run(0.1);
  assert.doesNotMatch(g.s.objective, /Shift/);
  g.go(20); g.run(0.1);
  assert.equal(g.s.stepId, 'lab_arm');
  assert.match(g.s.objective, /^Shift to 2650/);
  g.to(RACK); g.run(0.2);
  assert.equal(g.s.stepId, 'lab_arm', 'the rack is only there in 2650');
  g.era(1); g.run(0.1);
  assert.equal(g.s.stepId, 'lab_guards');
  assert.ok(g.weapon.arc && g.weapon.equipped === 'arc' && g.level.taken);
  assert.deepEqual([g.log.picked[0].kind, g.log.picked[0].weapon], ['weapon', 'arc']);
  assert.match(g.log.hints.at(-1), /6 or the wheel/);
  assert.ok(!g.open.arms);
  g.run(RECOVERY_PACING.guardDoor + 0.1);
  assert.ok(g.open.arms);
  assert.equal(g.s.remaining, size(GROUPS.guards));
  g.kill(); g.run(0.1);
  assert.equal(g.s.stepId, 'cells_fight');
  assert.ok(g.open.cells && !g.open.decon);
  assert.equal(g.enemies.armed, 0);
  g.go(37); g.run(0.1);
  assert.equal(g.enemies.armed, 1);
  assert.ok(g.list.filter((e) => e.groupId === GROUPS.cellsA).every((e) => e.state === 'CHASE'));
  g.kill(); g.run(5);
  assert.equal(g.s.wave, 1, 'a fast player still gets a breath');
  g.run(5);
  assert.equal(g.s.wave, 2);
  assert.ok(g.open.decon);
  assert.equal(g.out(GROUPS.cellsB), size(GROUPS.cellsB));
  g.kill(); g.run(10);
  assert.equal(g.s.stepId, 'decon_valve');
  g.to(VALVE); g.era(0); g.run(0.05, use);
  assert.equal(g.s.stepId, 'decon_interlock');
  g.to(INTERLOCK); g.era(1); g.run(0.05, use);
  assert.equal(g.s.stepId, 'decon_ambush');
  assert.ok(g.level.interlock && !g.open.lock);
  g.run(RECOVERY_PACING.lock + 0.1);
  assert.ok(g.open.lock && g.out(GROUPS.ambush) === size(GROUPS.ambush));
  g.run(8);
  g.kill(); g.run(0.1);
  assert.equal(g.s.stepId, 'core_fight');
  assert.ok(g.open.core);
  g.go(107); g.run(0.1);
  assert.ok(!g.open.core, 'the core door shuts behind Holt');
  g.kill(); g.run(0.1);
  assert.equal(g.s.stepId, 'core_files');
  g.run(10);
  g.to(CONSOLE); g.run(0.05, use);
  assert.ok(g.s.copying && g.s.music === 'off');
  g.run(8);
  assert.equal(g.s.stepId, 'core_files');
  assert.ok(g.s.remaining === 0 && g.s.copy > 0, 'nobody shoots while the log plays');
  while (g.s.stepId === 'core_files' && g.s.stepTime < 60) g.run(0.05);
  assert.ok(Math.abs(g.s.copy - COPY_AT_HOLD) < 1e-6);
  assert.equal(g.s.stepId, 'core_hold');
  assert.ok(g.log.voices.includes('l5_sato_redacted'));
  assert.ok(!g.open.serviceN);
  g.run(RECOVERY_PACING.holdLead + 0.1);
  assert.ok(g.open.serviceN && g.open.serviceS && g.level.breach === 1 && g.s.music === 'climax');
  g.kill(); g.run(RECOVERY_PACING.blackoutMin + 0.1);
  assert.equal(g.dark.level, 1);
  assert.ok(g.log.stings.includes('gridDown'));
  g.run(RECOVERY_PACING.darkWave + 0.1);
  assert.equal(g.s.wave, 2);
  assert.deepEqual(g.dark, { level: BLACKOUT_EMERGENCY, lighting: BLACKOUT_EMERGENCY, fx: BLACKOUT_EMERGENCY });
  g.kill(); g.run(5);
  assert.equal(g.s.stepId, 'core_hold', 'the copy is not done');
  g.run(RECOVERY_PACING.copy);
  assert.equal(g.s.stepId, 'core_escape');
  assert.ok(g.log.stings.includes('copyDone') && g.shown.copy === 1);
  assert.equal(saved(), 'core_escape');
  g.run(3);
  assert.ok(g.open.lift);
  assert.equal(g.out(GROUPS.escape), size(GROUPS.escape));
  assert.equal(g.s.blackout, BLACKOUT_EMERGENCY, 'still dark');
  g.run(12);
  g.go(143); g.era(0); g.run(0.1);
  assert.equal(g.s.ending, false, 'the lift goes from 2650');
  g.era(1); g.run(3);
  assert.ok(stats && g.s.endShown && !g.open.lift && g.s.remaining === 0);
  const skipped = ['l5_okafor_followed', 'l5_okafor_snap'];
  assert.deepEqual([...new Set(g.log.voices)].sort(), RECOVERY_VOICE_IDS.filter((id) => !skipped.includes(id)).sort());
  assert.equal(new Set(g.log.voices).size, g.log.voices.length, 'no line is said twice');
});

test('every step restores its doors, steam, carbine, copy, dark and enemies on load, reload and respawn', () => {
  // [doors open], valve, interlock, carbine, copy, blackout, soldiers
  const lab = ['airlock'];
  const cells = [...lab, 'arms', 'cells'];
  const decon = [...cells, 'decon'];
  const core = [...decon, 'lock'];
  const want = {
    lab_arrive: [[], 0, 0, 0, 0, 0, 0],
    lab_arm: [lab, 0, 0, 0, 0, 0, 0],
    lab_guards: [lab, 0, 0, 1, 0, 0, 0],
    cells_fight: [cells, 0, 0, 1, 0, 0, size(GROUPS.cellsA)],
    decon_valve: [decon, 0, 0, 1, 0, 0, 0],
    decon_interlock: [decon, 1, 0, 1, 0, 0, 0],
    decon_ambush: [decon, 1, 1, 1, 0, 0, 0],
    core_fight: [[...core, 'core'], 1, 1, 1, 0, 0, size(GROUPS.coreA)],
    core_files: [core, 1, 1, 1, 0, 0, 0],
    core_hold: [core, 1, 1, 1, COPY_AT_HOLD, 0, 0],
    core_escape: [[...core, 'serviceN', 'serviceS'], 1, 1, 1, 1, BLACKOUT_EMERGENCY, 0],
  };
  assert.deepEqual(Object.keys(want), RECOVERY_STEPS.map((s) => s.id));
  const g = setup();
  const look = (id, how) => {
    const [doors, valve, interlock, carbine, copy, blackout, soldiers] = want[id];
    assert.deepEqual(Object.keys(DOORS).filter((d) => g.open[d]).sort(), [...doors].sort(), `${id} doors, ${how}`);
    assert.deepEqual(
      [g.level.valve, g.level.curtainOn, g.level.interlock, g.level.taken, g.weapon.arc, g.shown.copy, g.dark.level, g.dark.lighting, g.s.remaining],
      [!!valve, !valve, !!interlock, !!carbine, !!carbine, copy, blackout, blackout, soldiers], `${id} state, ${how}`);
    const [spawn, tl] = STEP_START[id];
    assert.deepEqual([g.player.pos.x, g.player.pos.y, g.player.pos.z, g.timeline()], [spawn.x, spawn.y, spawn.z, tl], `${id} place, ${how}`);
    assert.equal(g.s.checkpoint.stepId, id);
  };
  const ids = Object.keys(want);
  for (const id of ids) {
    g.load(ids[(ids.indexOf(id) + 6) % ids.length]); // from somewhere quite different
    g.run(3);
    g.load(id);
    look(id, 'jump');
    g.era(0); g.run(12);
    g.player.dead = true;
    g.mission.handleRespawn();
    look(id, 'respawn');
    g.mission.stop({ restoreSandbox: false });
    g.mission.start();
    look(id, 'reload');
  }
});

test('the valve is refused in 2650, works in 2411 and kills the curtain; the interlock waits for it', () => {
  const g = setup();
  g.load('decon_valve');
  assert.ok(g.level.curtainOn);
  g.to(INTERLOCK); g.run(0.1, use);
  assert.match(g.s.usePrompt, /Shut the valve/);
  assert.ok(!g.log.use);
  g.to(VALVE); g.run(0.05, use);
  assert.match(g.s.usePrompt, /Shift to 2411/);
  g.era(0); g.run(0.05);
  assert.equal(g.s.stepId, 'decon_valve', 'a refused press is spent');
  assert.ok(g.log.use, 'the touch button lights up');
  g.run(0.05, use);
  assert.equal(g.s.stepId, 'decon_interlock');
  assert.ok(g.level.valve && !g.level.curtainOn && !g.log.use);
  g.to(INTERLOCK); g.run(0.1, use);
  assert.match(g.s.usePrompt, /Shift to 2650/);
  assert.equal(g.level.interlock, false);
  g.era(1); g.player.pos.z += 4; g.run(0.05, use);
  g.to(INTERLOCK); g.run(0.05);
  assert.equal(g.s.stepId, 'decon_ambush', 'a press just out of reach still counts');
});

test('a crossing is explained once, turns Holt gently, and gives way to his own look', () => {
  const g = setup();
  g.load('cells_fight');
  g.go(40); g.player.yaw = -Math.PI / 2; g.run(0.1);
  const behind = { x: ORIGIN_X + 36, y: 0, z: 1 };
  g.events.emit('tetherTelegraph', { pos: behind, seconds: 0.8, first: true });
  g.run(0.2);
  assert.ok(Math.abs(g.player.yaw + Math.PI / 2) > 0.3, 'nudged');
  const yaw = g.player.yaw;
  g.run(0.2, { lookX: 0.01 });
  assert.equal(g.player.yaw, yaw, 'cancelled by the mouse');
  g.events.emit('tetherSnap', { pos: behind, timeline: 1 });
  g.events.emit('tetherArrive', { pos: behind, timeline: 1 });
  g.events.emit('tetherArrive', { pos: behind, timeline: 1 });
  g.run(20);
  assert.deepEqual([g.s.crossings, g.s.snaps], [2, 1]);
  for (const id of ['l5_okafor_followed', 'l5_okafor_snap']) assert.equal(g.log.radio.filter(([, t]) => t === RECOVERY_LINES[id].text).length, 1);
});

test('voices never talk over each other', () => {
  const g = setup();
  let clock = 0;
  let free = 0;
  const heard = [];
  g.deps.audio.playVoice = (id) => {
    assert.ok(clock >= free - 0.06, `${id} cuts in`);
    free = clock + lineSeconds(id);
    heard.push(id);
  };
  g.mission.start({ fresh: true });
  const run = (s) => { for (let t = 0; t < s; t += 0.05) { clock += 0.05; g.run(0.05); } };
  run(RECOVERY_PACING.airlock + 0.1); // nobody is out before the airlock opens, and by then Wren is talking
  g.era(0); g.go(20); run(0.1);
  g.era(1); g.to(RACK); run(12);
  g.kill(); run(0.1); g.go(38);
  g.events.emit('tetherArrive', { pos: g.player.pos });
  g.events.emit('tetherSnap', { pos: g.player.pos });
  run(60);
  assert.deepEqual(heard, ['l5_wren_intro', 'l5_wren_kestrel', 'l5_okafor_followed', 'l5_garrick_tethers', 'l5_okafor_snap']);
  assert.ok(free > 30);
});

test('the tip on snapping a tether comes once, for the device in hand, and not to someone who has done it', () => {
  const tips = (g) => g.log.hints.filter((t) => /snaps his tether/.test(t));
  for (const [device, words] of [['kbm', /^Press Q/], ['gamepad', /^Press Y/], ['touch', /^Tap SHIFT/]]) {
    const g = setup();
    g.deps.input.activeDevice = device;
    g.mission.start({ fresh: true });
    g.load('cells_fight');
    g.go(40); g.run(0.1);
    const arrive = () => g.events.emit('tetherArrive', { pos: g.player.pos, timeline: 1 });
    arrive(); g.run(1); arrive();
    assert.equal(tips(g).length, 0, 'not on top of the banner');
    g.player.dead = true; g.mission.handleRespawn(); // before he could read it
    g.go(40); g.run(6);
    assert.equal(tips(g).length, 0);
    arrive(); g.run(6); arrive(); g.run(6);
    assert.equal(tips(g).length, 1);
    assert.match(tips(g)[0], words);
    assert.equal(g.log.banners.filter((t) => t === 'THEY CAN FOLLOW YOU').length, 1);
  }
  const g = setup();
  g.load('cells_fight');
  g.go(40); g.run(0.1);
  g.events.emit('tetherSnap', { pos: g.player.pos, timeline: 1 });
  assert.equal(g.enemies.armed, 2, 'the slowed crossing is owed until one has come through');
  g.events.emit('tetherArrive', { pos: g.player.pos, timeline: 1 });
  g.run(8);
  assert.equal(tips(g).length, 0);
});

test('nobody is told to shift over the trench', () => {
  const g = setup();
  g.load('core_escape');
  g.era(0);
  for (const [x, z, over] of [[114, 2, false], [123, 0, true], [118, 5.9, true], [123, 8, false], [131, 0, false]]) {
    g.go(x, z); g.run(0.05);
    if (over) assert.match(g.s.objective, /^The trench/);
    else assert.match(g.s.objective, /^Shift to 2650/);
  }
});

test('an empty gun in a fight opens the lockers again', () => {
  const g = setup();
  g.load('core_hold');
  g.weapon.restock = () => 60;
  Object.assign(g.weapon, { ammo: 0, reserve: 0 });
  const locker = CACHES.find((c) => c.id === 'core-now');
  g.to(locker); g.run(0.1);
  assert.ok(g.s.cachesUsed['core-now']);
  g.go(114); g.run(4);
  assert.ok(g.s.cachesUsed['core-now'], 'not while nobody is there');
  g.run(8);
  assert.ok(!g.s.cachesUsed['core-now']);
  g.to(locker); g.run(0.1);
  g.weapon.ammo = 24;
  g.go(114); g.run(10);
  assert.ok(g.s.cachesUsed['core-now'], 'and not for a gun with rounds in it');
});

test('the copy only runs inside the core, stops at the door, and picks up again', () => {
  const g = setup();
  g.load('core_hold');
  g.run(3);
  const before = g.s.copy;
  assert.ok(before > COPY_AT_HOLD);
  g.go(100); g.run(6);
  assert.equal(g.s.copy, before);
  assert.match(g.s.objective, /Get back to the core/);
  assert.ok(g.open.core, 'the core door never locks Holt out');
  g.go(110); g.era(0); g.run(1);
  assert.ok(g.s.copy > before, 'either era of the core will do');
  assert.ok(!g.open.core);
  assert.match(g.s.objective, /percent/);
});

test('the hold always ends: the dark comes on its own, and the last men are pointed out', () => {
  const g = setup();
  g.load('core_hold');
  g.run(RECOVERY_PACING.holdLead + RECOVERY_PACING.blackoutMax - 1);
  assert.equal(g.dark.level, 0, 'a slow fight keeps the lights a while');
  g.run(1.5);
  assert.equal(g.dark.level, 1);
  g.run(RECOVERY_PACING.darkWave + RECOVERY_PACING.copy);
  assert.equal(g.s.copy, 1);
  assert.equal(g.s.stepId, 'core_hold', 'not before they are down');
  const alive = g.list.filter((e) => e.active && e.state !== 'DEAD');
  assert.equal(alive.length, size(GROUPS.coreB, GROUPS.coreC));
  g.kill(alive.length - 1);
  const last = g.list.find((e) => e.active && e.state !== 'DEAD');
  last.timeline = 0;
  g.era(1); g.run(0.1);
  assert.match(g.s.objective, /^Shift to 2411/);
  assert.deepEqual(g.log.wp, [last.pos.x, last.pos.z]);
  g.kill(); g.run(0.1);
  assert.equal(g.s.stepId, 'core_escape');
});

test('without the newer systems nothing throws and the quiet beat still ends', () => {
  const g = setup({ full: false });
  g.deps.audio.playVoice = () => null;
  g.load('cells_fight');
  g.go(38); g.run(0.2);
  g.events.emit('tetherArrive', {});
  g.events.emit('tetherSnap', undefined);
  g.load('core_files');
  g.to(CONSOLE); g.run(0.05, use);
  assert.ok(g.s.copying);
  g.run(RECOVERY_PACING.filesMax + 0.2);
  assert.equal(g.s.stepId, 'core_hold');
  for (let i = 0; i < 40 && g.s.stepId === 'core_hold'; i++) { g.run(5); g.kill(); }
  assert.equal(g.s.stepId, 'core_escape');
  assert.ok(g.log.radio.some(([, t]) => t === RECOVERY_LINES.l5_log_transit.text));
});

test('the trench hurts and gives Holt back his footing and era', () => {
  const g = setup();
  g.load('core_files');
  g.go(117, 7); g.era(1); g.run(0.3);
  g.player.grounded = false;
  g.go(121, 0, -3.5); g.run(0.05);
  assert.equal(g.player.health, 100 - FALL_DAMAGE);
  assert.deepEqual([g.player.pos.x - ORIGIN_X, g.player.pos.y, g.player.pos.z, g.timeline()], [117, 0, 7, 1]);
  assert.equal(g.mission.wakeFade, 1);
  g.player.health = 10; g.go(121, 0, -3.5); g.run(0.05);
  assert.ok(g.player.dead);
  g.mission.handleRespawn();
  assert.deepEqual([g.s.stepId, g.player.dead, g.s.runStats.deaths, g.s.falls], ['core_files', false, 1, 2]);
});

test('stop puts everything back, the lights and the carbine too', () => {
  const g = setup();
  g.load('core_escape');
  g.run(4);
  g.mission.stop({ restoreSandbox: false });
  assert.equal(g.mission.isActive, false);
  assert.ok(g.list.every((e) => !e.active) && Object.keys(DOORS).every((id) => !g.open[id]));
  assert.deepEqual(g.dark, { level: 0, lighting: 0, fx: 0 });
  assert.deepEqual([g.level.valve, g.level.curtainOn, g.level.interlock, g.level.taken, g.level.breach, g.weapon.arc, g.shown.copy], [false, true, false, false, 0, false, 0]);
  g.events.emit('tetherArrive', { pos: g.player.pos });
  assert.equal(g.s.crossings, 0, 'and it stays asleep');
  g.store.set(RECOVERY_CHECKPOINT_KEY, '{broken');
  assert.equal(createRecoveryMission({ ...g.deps }).start().stepId, 'lab_arrive');
});

test('every step can be loaded and finished from the debug hook, wherever Holt stands', () => {
  let cards = 0;
  const g = setup({ onComplete: () => cards++ });
  for (const s of RECOVERY_STEPS) assert.equal(g.load(s.id).state.stepId, s.id);
  assert.equal(g.load('nonsense').ok, false);
  g.load(0);
  for (let i = 1; i < RECOVERY_STEPS.length; i++) {
    g.run(0.3);
    assert.equal(g.mission.completeStep({ renderNow: false }).state.stepId, RECOVERY_STEPS[i].id);
  }
  assert.ok(g.weapon.arc && g.level.interlock && !g.level.curtainOn && g.shown.copy === 1);
  assert.ok(g.s.ending === false && g.mission.completeStep({ renderNow: false }).state.ending);
  g.run(3);
  assert.equal(cards, 1);
});

test('every step has an objective and a way to go in both eras, and the text keeps to plain punctuation', () => {
  const g = setup();
  for (const s of RECOVERY_STEPS) {
    g.load(s.id);
    for (const x of [2, 12, 22, 30, 50, 77, 80, 86, 92, 95.3, 101, 110, 116.5, 123, 131, 138]) {
      for (const z of [-8.9, 0, 8.9]) {
        for (const tl of [0, 1]) {
          if (g.s.stepId !== s.id) g.load(s.id);
          g.go(x, z); g.era(tl); g.run(0.05);
          assert.ok(g.s.objective.length > 8, `${s.id} at ${x}, ${z}`);
        }
      }
    }
  }
  // In the wrong era the objective says so.
  for (const [id, tl, year] of [['lab_arrive', 1, 2411], ['lab_arm', 0, 2650], ['core_files', 0, 2650], ['core_escape', 0, 2650]]) {
    g.load(id);
    g.run(2.3); g.era(tl); g.run(0.05);
    assert.match(g.s.objective, new RegExp(`^Shift to ${year}`), id);
  }
  const texts = [...g.log.objectives, ...g.log.banners, ...g.log.hints, ...g.log.radio.map(([, t]) => t), ...RECOVERY_STEPS.flatMap((s) => [s.label, s.sectionTitle])];
  for (const t of texts) assert.doesNotMatch(t.replace(/D-pad/g, ''), /[-\u2013\u2014;!]|undefined|NaN/, t);
});

test('the steps, saves and voices line up with the rest of the game', () => {
  assert.equal(RECOVERY_CHECKPOINT_KEY, 'sh-recovery-checkpoint');
  assert.deepEqual(Object.keys(STEP_START), RECOVERY_STEPS.map((s) => s.id));
  assert.ok(RECOVERY_VOICE_IDS.every((id) => id.startsWith('l5_')));
  assert.ok(ALL_GROUPS.every((id) => id.startsWith('l5-')));
});
