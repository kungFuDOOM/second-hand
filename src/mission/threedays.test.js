import test from 'node:test';
import assert from 'node:assert/strict';
import '../combat/testHarness.js';
import { CollisionWorld } from '../world/collision.js';
import { FLARE } from '../world/threedays/flare.js';
import { HIDDEN_DATE, OFFICE, ORIGIN_X, SPAWNS, THEN_DATE, TRAM_BOARD, TRIGGERS, X } from '../world/threedays/layout.js';
import { THREEDAYS_BARKS, THREEDAYS_LINES, WAIT_LINES } from './threedaysLines.js';
const { STEP_START, THREEDAYS_CHECKPOINT_KEY, THREEDAYS_PACING, THREEDAYS_STEPS, createThreedaysMission } = await import('./threedays.js');

const DT = 1 / 30;

function setup({ cutscenes = null, liveModes = false } = {}) {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  const log = { radio: [], voices: [], dates: [], actors: 0, most: 0, clicks: 0, shots: 0, done: [], caps: [], gate: null, mode: null, lowered: 0, note: 0, answers: 0, card: null };
  const handlers = {};
  const on = (name, fn) => ((handlers[name] ??= []).push(fn), () => (handlers[name] = handlers[name].filter((f) => f !== fn)));
  const emit = (name, ev) => (handlers[name] ?? []).forEach((f) => f(ev));
  const player = {
    pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, health: 100, maxHealth: 100, dead: false,
    teleport(x, y, z, yaw = 0, pitch = 0) { Object.assign(this.pos, { x, y, z }); this.yaw = yaw; this.pitch = pitch; },
    setSpeedCap: (c) => log.caps.push(c), resetHealth() { this.health = 100; this.dead = false; },
  };
  const weapon = {
    ammo: 0, reserve: 0, owned: [], reloading: false, left: 0,
    setUnlocked(ids) { this.owned = ids; this.reset(); },
    reset() { this.ammo = this.owned.length; this.reserve = this.owned.length * 2; this.reloading = false; },
    setAmmo(a, r) { this.ammo = a; this.reserve = r; },
    startReload() { if (this.reserve > 0 && !this.ammo) { this.reloading = true; this.left = 1.2; } },
    fire() { if (!this.ammo || this.reloading) return false; this.ammo = 0; emit('beaconFired', {}); return true; },
    tick(dt) { if (this.reloading && (this.left -= dt) <= 0) { this.reloading = false; this.ammo = 1; this.reserve -= 1; } },
  };
  const level = { hour: 0, collision: { then: new CollisionWorld('then') }, setHour(k) { this.hour = k; }, setFlare() {}, setAnswer: (v) => (log.answer = v), setCrowdPlayer() {}, trams: { tick() {}, onBell() {} } };
  const shiftModes = { setMode: (m) => (log.mode = m), on };
  const shift = { setGate: (fn) => (log.gate = fn), ...(liveModes ? { setDriver() {} } : {}) };
  const mission = createThreedaysMission({
    level, player, weapon, cutscenes, shiftModes, shift, events: { on, emit },
    enemies: { acquireActor: () => ((log.actors += 1), (log.most = Math.max(log.most, log.actors)), { setPose() {}, play() {}, update() {} }), releaseActor: () => (log.actors -= 1), deactivateGroup() {}, activateGroup() {} },
    hud: { radio: (who, text) => log.radio.push(text), setThenDate: (d) => log.dates.push(d), setObjective: (t) => (log.objective = t), setWaypoint() {} },
    audio: { playVoice: (id, o) => log.voices.push([id, o?.volume]) },
    sound: { click: () => (log.clicks += 1), shot: () => (log.shots += 1), burst() {}, tick() {}, quiet() {}, setDrone: (k) => (log.drone = k), lastNote: () => (log.note += 1), answer: () => (log.answers += 1) },
    getTimeline: () => 0, onComplete: (s) => log.done.push(s), setLowered: (k) => (log.lowered = k),
    card: { show: () => (log.card = 'clicks'), restore: () => (log.card = null) },
  });
  const frame = (cmd = {}) => { weapon.tick(DT); mission.tick(DT, cmd); };
  const g = {
    mission, player, weapon, store, log, level, emit, frame,
    get s() { return mission.getState(); },
    wait(seconds, cmd) { for (let t = 0; t < seconds; t += DT) frame(cmd); },
    until(fn, limit = 120) { let t = 0; for (; t < limit && !fn(); t += DT) frame(); assert.ok(fn(), `not within ${limit} s, at ${g.s.stepId}`); return t; },
    /** Walks straight there. */
    walk(x, z = 1, speed = 5.4) {
      for (;;) {
        const [dx, dz] = [x - player.pos.x, z - player.pos.z];
        const d = Math.hypot(dx, dz);
        if (d < 0.2) return;
        player.pos.x += (dx / d) * Math.min(d, speed * DT);
        player.pos.z += (dz / d) * Math.min(d, speed * DT);
        frame();
      }
    },
    lookAt(p) {
      const [dx, dy, dz] = [p.x - player.pos.x, p.y - player.pos.y - 1.62, p.z - player.pos.z];
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    },
  };
  return g;
}

test('it can be played from the grass to the card, and every line of the story is heard', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  assert.equal(g.s.stepId, 'park');
  g.walk(X(25), 3, 3.2);
  g.wait(12);
  g.walk(X(44), -3, 3.2);
  g.until(() => g.s.stepId === 'meet_ines', 60);
  g.walk(X(82), 1, 3.2);
  g.wait(16);
  for (let x = 96; x < 340; x += 6) { g.walk(X(x), 1); g.until(() => g.s.people.ines.x > g.player.pos.x - 12, 30); }
  g.walk(X(352), 1.2);
  g.walk(X(375.6), 2);
  g.walk(X(375.6), -4);
  g.wait(12);
  g.lookAt(TRAM_BOARD);
  g.until(() => g.s.stepId === 'barrier', 40);
  assert.ok(g.s.found, 'he found it himself');
  g.walk(X(375.6), 2.6);
  g.walk(X(418), 3);
  g.until(() => g.s.beacon.given, 30);
  g.walk(X(450), 2);
  g.until(() => g.log.done.length, 90);
  assert.equal(g.log.card, 'clicks');
  const missing = Object.keys(THREEDAYS_LINES).filter((id) => id !== 'l11_sato_click' && !g.s.spokenLines.includes(id));
  assert.deepEqual(missing, []);
  assert.ok(g.log.most <= 5, `${g.log.most} actors at once`);
  assert.equal(g.log.note, 1, 'one last note');
});

test('he can run through it all without stopping, and nothing waits for him', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  g.walk(X(351), 1, 6.4);
  g.until(() => g.s.stepId === 'barrier', 130);
  g.walk(X(448), 2, 6.4);
  g.until(() => g.log.done.length, 180);
});

test('the quarrel goes on by itself, as loud as he is near', () => {
  const near = setup();
  near.mission.skipTo('argue');
  near.player.teleport(X(48), 0, -2);
  near.wait(50);
  assert.ok(near.s.heard.length > 6);
  const far = setup();
  far.mission.skipTo('argue');
  far.player.teleport(X(20), 0, 18);
  far.wait(51);
  assert.equal(far.s.heard.length, 0);
  assert.equal(far.s.stepId, 'meet_ines', 'it ends without him');
});

test('the cuff clicks and nothing else, and Sato says it once', () => {
  const g = setup();
  g.mission.start({ fresh: true });
  assert.equal(g.log.mode, 'dead');
  assert.equal(g.log.gate().locked, true);
  for (let i = 0; i < 4; i++) { g.frame({ shiftPressed: true }); g.wait(2); }
  assert.equal(g.log.clicks, 4);
  assert.equal(g.s.runStats.shifts, 4);
  g.wait(6);
  assert.equal(g.log.radio.filter((t) => t === THREEDAYS_LINES.l11_sato_click.text).length, 1);
  g.mission.stop();
  assert.equal(g.log.gate, null);
  assert.equal(g.log.mode, 'tap');
});

test('when the shift modes answer the press, the mission does not click over them', () => {
  const g = setup({ liveModes: true });
  g.mission.start({ fresh: true });
  assert.equal(g.log.gate, null);
  g.emit('deadClick');
  g.frame({ shiftPressed: true });
  assert.equal(g.log.clicks, 0);
  assert.equal(g.s.runStats.clicks, 1);
});

test('the date stays hidden until it is said: by looking, or by waiting', () => {
  const g = setup();
  g.mission.skipTo('office');
  assert.equal(g.log.dates.at(-1), HIDDEN_DATE);
  g.player.teleport(X(374), 0, -5);
  g.lookAt({ x: X(378), y: 1, z: -8 });
  g.wait(10);
  assert.equal(g.s.dated, false);
  const t = g.until(() => g.s.dated, 60);
  assert.ok(t > 30, 'told after a while');
  assert.equal(g.s.found, false);
  assert.equal(g.log.dates.at(-1), THEN_DATE);
  assert.equal(g.log.drone, 1);
  const quick = setup();
  quick.mission.skipTo('office');
  quick.player.teleport((OFFICE.minX + OFFICE.maxX) / 2, 0, -5);
  quick.lookAt(TRAM_BOARD);
  assert.ok(quick.until(() => quick.s.dated, 10) < 6);
  for (const d of g.log.dates.slice(0, g.log.dates.indexOf(THEN_DATE))) assert.equal(d, HIDDEN_DATE);
});

test('three flares and no more, and he lowers it in front of a person', () => {
  const g = setup();
  g.mission.skipTo('ending');
  assert.deepEqual(g.weapon.owned, ['beacon']);
  g.wait(1);
  g.player.yaw = Math.PI / 2; // back the way he came: nobody
  g.player.pitch = 0.9;
  g.wait(1);
  for (let i = 0; i < FLARE.count; i++) { assert.equal(g.weapon.fire(), true, `flare ${i + 1}`); g.wait(3); }
  assert.equal(g.weapon.fire(), false);
  assert.equal(g.log.shots, 3);
  g.wait(6);
  assert.ok(g.log.answers > 0, 'somebody answers');
  const a = setup();
  a.mission.skipTo('ending');
  a.wait(0.5);
  a.lookAt({ ...a.mission.people.brandt.pos, y: 1.2 });
  a.wait(0.5);
  assert.equal(a.s.beacon.lowered, true);
  assert.ok(a.log.lowered > 0.9);
  assert.equal(a.weapon.fire(), false);
  a.player.yaw = Math.PI / 2;
  a.player.pitch = 0.9;
  a.wait(0.5);
  assert.equal(a.weapon.ammo + a.weapon.reserve, 3, 'none lost');
  assert.equal(a.weapon.fire(), true);
});

test('left behind, Ines waits; after a minute she calls, and the objective says so', () => {
  const g = setup();
  g.mission.skipTo('street');
  g.wait(20);
  assert.ok(g.s.people.ines.x - g.player.pos.x < 14, 'she stays near');
  g.player.teleport(X(60), 0, 1);
  g.wait(THREEDAYS_PACING.lost + 8);
  assert.ok(g.log.radio.some((t) => WAIT_LINES.includes(t)));
  assert.equal(g.log.objective, 'Ines is waiting for you.');
  assert.equal(g.s.active, true);
});

test('each step can be saved, loaded and finished; a fall puts him back on the way', () => {
  for (const { id } of THREEDAYS_STEPS) {
    const g = setup();
    assert.equal(g.mission.skipTo(id).ok, true);
    assert.equal(JSON.parse(g.store.get(THREEDAYS_CHECKPOINT_KEY)).stepId, id);
    g.mission.stop();
    g.mission.start();
    assert.equal(g.s.stepId, id);
    assert.deepEqual([g.player.pos.x, g.player.pos.z], [STEP_START[id].x, STEP_START[id].z]);
    g.player.dead = true;
    assert.equal(g.mission.handleRespawn(), true);
    assert.equal(g.s.stepId, id);
    g.player.pos.y = -9;
    g.frame();
    assert.equal(g.player.pos.y, 0);
    assert.equal(g.s.stepId, id);
    assert.equal(g.mission.completeStep().ok, true);
    g.mission.stop();
    assert.equal(g.log.actors, 0, 'every actor given back');
  }
});

test('the scene on the bridge hands him over once, skipped or not, and is not needed', () => {
  let opts = null;
  const cutscenes = { canPlay: (id) => id === 'l11_bridge', play: (_id, o) => ((opts = o), true), cancel() {}, reset() {} };
  const g = setup({ cutscenes });
  g.mission.skipTo('bridge');
  g.walk(TRIGGERS.scene + 1, 1);
  g.frame();
  assert.equal(g.s.scene, 'l11_bridge');
  assert.ok(g.log.actors <= 3, 'room for the actors of the scene');
  opts.onEvent('far_end');
  opts.onEnd();
  assert.ok(Math.abs(g.player.pos.x - SPAWNS.far.x) < 1);
  assert.equal(g.s.people.ines.present, true);
  g.walk(X(352), 1);
  assert.equal(g.s.stepId, 'office');
});

test('the words: plain, short enough, no dashes', () => {
  const all = [...Object.values(THREEDAYS_LINES).map((l) => l.text), ...WAIT_LINES, ...THREEDAYS_BARKS.flatMap((b) => b.lines.flat())];
  for (const text of all) {
    assert.ok(!/[\u2013\u2014]/.test(text), text);
    assert.ok(text.length < 90, text);
  }
  for (const b of THREEDAYS_BARKS) assert.ok(X(b.x) > ORIGIN_X);
});
