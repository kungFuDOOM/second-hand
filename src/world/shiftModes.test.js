import test from 'node:test';
import assert from 'node:assert/strict';
import { isGhostable } from '../render/eraGhostPass.js';
import * as THREE from 'three';
import { CollisionWorld } from './collision.js';
import { createShiftSystem, eraLink } from './shift.js';
import { createShiftModes, EVENTS } from './shiftModes.js';
import { createLiveModes } from './shiftModesLive.js';

const RATES = [30, 60, 120];

/** The real shift system and modes on two flat eras, with stand-ins for picture and sound. */
function setup({ rate = 60, toggle = false, start = 1, then = () => {}, now = () => {} } = {}) {
  const worlds = { then: new CollisionWorld('then'), now: new CollisionWorld('now') };
  for (const w of Object.values(worlds)) w.addBox(-20, -1, -20, 20, 0, 20);
  then(worlds.then);
  now(worlds.now);
  const level = { collision: worlds, spawn: { x: 15, y: 0, z: 15 }, bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 } };
  const s = { era: start, collision: null, swaps: 0, live: true, eras: null, log: [], cap: null, trauma: 0, hitStops: 0, aim: null };
  const player = {
    pos: new THREE.Vector3(0, 0, 0), height: 1.8, tuning: { radius: 0.38 }, grounded: true, dead: false,
    setSpeedCap: (cap) => (s.cap = cap),
  };
  const shift = createShiftSystem({
    scene: new THREE.Scene(), player, getLevel: () => level, initialTimeline: start,
    cameraRig: {
      punchFov() {}, getState: () => ({ shakeTrauma: s.trauma }), addShakeTrauma: (k) => (s.trauma += k),
      getAimRay: () => ({ origin: new THREE.Vector3(player.pos.x, 1.6, player.pos.z), dir: s.aim ?? new THREE.Vector3(0, 0, -1) }),
    },
    time: { scale: 1, triggerShiftSurge: () => (s.hitStops += 1) },
    applyTimelineSwap(to) {
      s.swaps += 1;
      s.era = to;
      s.collision = to === 0 ? level.collision.then : level.collision.now;
    },
  });
  s.collision = start === 0 ? worlds.then : worlds.now;
  const enemies = { enemies: [], setActiveEras: (eras) => (s.eras = eras) };
  Object.assign(eraLink, { settings: { state: { holdToKeepOpen: toggle } }, isLive: () => s.live, getEnemies: () => enemies, ghost: null, post: null, dial: null });
  const modes = createLiveModes({ getTimeline: () => s.era });
  for (const name of EVENTS) modes.on(name, (e) => s.log.push([name, e]));
  const dt = 1 / rate;
  let was = false;
  let frame = 0;
  /** Holds or frees the button for `seconds`, tick by tick. */
  const run = (held, seconds, press = held && !was) => {
    const n = Math.max(1, Math.round(seconds * rate));
    for (let i = 0; i < n; i++) {
      const cmd = { shift: held, shiftPressed: press && i === 0 };
      frame += 1;
      shift.tick(dt, player.dead ? null : cmd, frame);
      modes.tick(dt, cmd);
    }
    was = held;
  };
  const names = () => s.log.map(([name]) => name);
  return { s, shift, modes, player, level, worlds, enemies, run, names, dt };
}

const soldier = (timeline, x, z) => ({ active: true, state: 'IDLE', timeline, pos: new THREE.Vector3(x, 0, z) });

test('a tap never opens Overlap and always shifts on its own tick', () => {
  for (const rate of RATES) {
    for (const ms of [5, 60, 170]) {
      const g = setup({ rate });
      g.modes.setMode('overlap');
      g.run(true, g.dt);
      assert.equal(g.s.era, 0, 'the swap is on the press tick');
      if (ms / 1000 > g.dt * 1.5) g.run(true, Math.floor((ms / 1000) * rate) / rate - g.dt);
      g.run(false, 1);
      assert.deepEqual(g.names(), [], `${ms} ms at ${rate} Hz`);
      assert.equal(g.modes.isDual, false);
    }
  }
});

test('a hold opens Overlap at 0.18 s, from the era arrived in', () => {
  for (const rate of RATES) {
    const g = setup({ rate });
    g.modes.setMode('overlap');
    let ticks = 0;
    g.run(true, g.dt);
    while (!g.modes.isDual && ticks < 100) {
      g.run(true, g.dt);
      ticks += 1;
    }
    assert.equal(ticks, Math.ceil(0.18 * rate - 1e-6), `${rate} Hz`);
    assert.deepEqual(g.modes.eras(), [0, 1]);
    assert.deepEqual(g.s.eras, [0, 1]);
    assert.equal(g.s.collision.constructor.name, 'UnionCollision');
    g.run(false, g.dt);
    assert.equal(g.s.eras, null);
    assert.equal(g.s.collision, g.worlds.then);
    assert.equal(g.level.collision.then, g.worlds.then, 'the level keeps its own worlds');
    assert.deepEqual(g.names(), ['overlapStart', 'overlapEnd']);
  }
});

test('Overlap drains in 2.5 s and refills in 6 s at any frame rate', () => {
  for (const rate of RATES) {
    const g = setup({ rate });
    g.modes.setMode('overlap');
    g.run(true, 0.3);
    assert.ok(g.modes.isDual);
    let t = 0;
    while (g.modes.isDual && t < 5) {
      g.run(true, g.dt);
      t += g.dt;
    }
    const open = t + 0.3 - 0.18;
    assert.ok(Math.abs(open - 2.5) < 2.5 / rate + 0.02, `${rate} Hz: open for ${open}`);
    assert.equal(g.s.log.at(-1)[1].reason, 'empty');
    assert.equal(g.modes.meter.state, 'empty');
    g.run(true, 0.5);
    assert.equal(g.modes.isDual, false, 'the same press does not open it again');
    g.run(false, 2.5);
    assert.ok(Math.abs(g.modes.meter.value - 0.5) < 0.02, String(g.modes.meter.value));
    g.run(false, 3.1);
    assert.equal(g.modes.meter.value, 1);
  }
});

test('Overlap opens with a part charge, but not with none', () => {
  const g = setup();
  g.modes.setMode('overlap');
  g.run(true, 3);
  g.run(false, 0.1);
  g.run(true, 0.4);
  assert.equal(g.modes.isDual, false);
  g.run(false, 2);
  g.run(true, 0.4);
  assert.equal(g.modes.isDual, true);
});

test('with the toggle a hold opens Overlap, letting go keeps it, the next press ends it', () => {
  const g = setup({ toggle: true });
  g.modes.setMode('overlap');
  g.run(true, 0.3);
  g.run(false, 0.5);
  assert.ok(g.modes.isDual);
  g.run(true, g.dt);
  assert.equal(g.modes.isDual, false);
  assert.equal(g.s.era, 0);
});

test('Overlap lands in the era of the soldier last aimed at, if there is room', () => {
  const g = setup();
  g.modes.setMode('overlap');
  g.enemies.enemies.push(soldier(1, 0, -8));
  g.run(true, 0.5);
  g.run(false, g.dt);
  assert.equal(g.s.era, 1);
  assert.equal(g.s.log.at(-1)[1].swapped, true);

  const nobody = setup();
  nobody.modes.setMode('overlap');
  nobody.run(true, 0.5);
  nobody.run(false, g.dt);
  assert.equal(nobody.s.era, 0, 'aimed at nobody: stays');
});

test('Overlap stays where it is when the aimed era is blocked, without a denial', () => {
  const g = setup();
  g.modes.setMode('overlap');
  let denied = 0;
  g.shift.on('deny', () => (denied += 1));
  g.run(true, 0.3);
  g.enemies.enemies.push(soldier(1, 0, -8));
  g.worlds.now.addBox(-3, 0, 0.5, 3, 4, 3);
  g.run(true, 0.1);
  g.worlds.now.addBox(-3, 0, -3, 3, 4, 3);
  g.run(false, g.dt);
  assert.equal(g.s.era, 0);
  assert.equal(denied, 0);
  assert.equal(g.s.collision, g.worlds.then);
});

test('the tether crosses at once and returns by itself at 4.0 s', () => {
  for (const rate of RATES) {
    const g = setup({ rate });
    g.modes.setMode('tether');
    g.run(true, g.dt);
    assert.equal(g.s.era, 0);
    let t = 0;
    while (g.s.era === 0 && t < 6) {
      g.run(false, g.dt);
      t += g.dt;
      if (g.names().includes('tetherWarn') && !g.warnAt) g.warnAt = t;
    }
    assert.ok(Math.abs(t - 4) < 1e-6 + g.dt / 2, `${rate} Hz: ${t}`);
    assert.ok(Math.abs(g.warnAt - 3) < g.dt + 1e-6, `warned at ${g.warnAt}`);
    assert.deepEqual(g.names(), ['tetherCross', 'tetherWarn', 'tetherReturn']);
  }
});

test('a second press brings the tether home early, and it may go again', () => {
  const g = setup();
  g.modes.setMode('tether');
  g.run(true, g.dt);
  g.run(false, 1);
  g.run(true, g.dt);
  assert.equal(g.s.era, 1);
  assert.equal(g.s.log.at(-1)[1].reason, 'press');
  g.run(false, 0.2);
  g.run(true, g.dt);
  assert.equal(g.s.era, 0);
});

test('the tether returns from inside a wall, from inside a block and from outside the map', () => {
  const safe = (g) => {
    const { x, y, z } = g.player.pos;
    assert.equal(g.s.era, 1);
    assert.ok(g.worlds.now.isSafeLanding(x, y, z, 0.38, 1.8).ok, `${x} ${y} ${z}`);
    assert.ok(Math.abs(x) < 20 && Math.abs(z) < 20, 'inside the bounds');
  };
  for (const [half, limit] of [[0.3, 1], [2, 3.01], [9, 14]]) {
    const g = setup({ now: (w) => w.addBox(5 - half, -1, -half, 5 + half, 30, half) });
    g.player.pos.set(-6, 0, 0);
    g.modes.setMode('tether');
    g.run(false, 0.1);
    g.run(true, g.dt);
    g.player.pos.set(5, 0, 0);
    g.run(false, 4.1);
    safe(g);
    assert.ok(Math.hypot(g.player.pos.x - 5, g.player.pos.z) <= limit, `half ${half}: moved ${g.player.pos.x}`);
  }
  const out = setup({ then: (w) => w.addBox(20, -1, -20, 60, 0, 20) });
  out.modes.setMode('tether');
  out.run(false, 0.1);
  out.run(true, out.dt);
  out.player.pos.set(50, 0, 0);
  out.run(false, 4.1);
  safe(out);
});

test('the tether stands still in a pause', () => {
  const g = setup();
  g.modes.setMode('tether');
  g.run(true, g.dt);
  g.run(false, 1);
  g.s.live = false;
  g.run(false, 10);
  assert.equal(g.s.era, 0);
  g.s.live = true;
  g.run(false, 2.9);
  assert.equal(g.s.era, 0);
  g.run(false, 0.2);
  assert.equal(g.s.era, 1);
});

const openDoor = (options = {}, more = {}) => {
  const g = setup(more);
  g.can = false;
  g.modes.setMode('door', { seconds: 240, slipSeconds: 1.5, floorSeconds: 20, canCommit: () => g.can, ...options });
  g.run(true, g.dt);
  return g;
};

test('the door opens on the press tick, holds both eras and slows him down', () => {
  const g = openDoor();
  assert.equal(g.s.era, 0);
  assert.ok(g.modes.door.open && g.modes.isDual);
  assert.deepEqual(g.s.cap, { walk: 3.1, sprint: 3.1, slide: false });
  g.run(true, 10);
  assert.ok(Math.abs(g.modes.door.left - 230) < 0.05);
  assert.ok(g.s.trauma > 0.14);
});

test('letting go too soon slips; a press restores it, silence closes it', () => {
  const g = openDoor();
  g.run(true, 1);
  g.run(false, 1);
  assert.ok(g.modes.door.slipping && g.modes.door.open);
  assert.ok(g.s.trauma < 1e-9, 'the tremor stops dead');
  g.run(true, 1);
  assert.ok(g.modes.door.open && !g.modes.door.slipping);
  g.run(false, 1.6);
  assert.deepEqual(g.names(), ['doorOpen', 'doorSlip', 'doorRestore', 'doorSlip', 'doorClosed']);
  assert.equal(g.modes.isDual, false);
  assert.equal(g.s.cap, null);
});

test('no commit before canCommit; after it, letting go releases into THEN without a hit stop', () => {
  const g = openDoor();
  g.run(false, 0.5);
  assert.ok(!g.names().includes('doorRelease'));
  g.run(true, 0.5);
  g.can = true;
  const stops = g.s.hitStops;
  g.run(false, g.dt);
  assert.equal(g.names().at(-1), 'doorRelease');
  assert.equal(g.s.era, 0);
  assert.equal(g.s.hitStops, stops);
  assert.equal(g.modes.isDual, false);
  g.run(true, g.dt);
  assert.equal(g.names().at(-1), 'deadClick', 'a press after it still answers');
});

test('the dial never goes under its floor until canCommit, then empties', () => {
  const g = openDoor({ seconds: 30, startAt: 5 });
  assert.equal(g.modes.door.left, 25);
  g.run(true, 40);
  assert.equal(g.modes.door.left, 20);
  assert.ok(g.modes.door.open);
  g.can = true;
  g.run(true, 19.9);
  assert.ok(g.modes.door.open);
  g.run(true, 0.2);
  assert.equal(g.names().at(-1), 'doorEmpty');
  assert.ok(!g.names().includes('doorRelease'));
  assert.equal(g.s.era, 0);
});

test('a pause during a hold is not a slip: he gets 1.5 s to take it up again', () => {
  const g = openDoor();
  g.run(true, 1);
  const { left } = g.modes.door;
  g.s.live = false;
  g.run(false, 20);
  g.s.live = true;
  g.run(false, 1.4);
  assert.ok(g.modes.door.waiting && !g.names().includes('doorSlip'));
  assert.equal(g.modes.door.left, left, 'the clock stood still');
  g.run(true, 1);
  assert.ok(g.modes.door.open && !g.modes.door.waiting);
  assert.deepEqual(g.names(), ['doorOpen']);
});

test('with the toggle one press opens the door and one lets go', () => {
  const g = openDoor({}, { toggle: true });
  g.run(false, 3);
  assert.ok(g.modes.door.open && !g.modes.door.slipping);
  g.run(true, g.dt);
  assert.ok(g.modes.door.slipping);
  g.run(false, 0.5);
  g.run(true, g.dt);
  assert.ok(!g.modes.door.slipping);
  g.can = true;
  g.run(false, 0.1);
  g.run(true, g.dt);
  assert.equal(g.names().at(-1), 'doorRelease');
});

test('death ends every mode cleanly, and the respawn keeps the mode', () => {
  for (const mode of ['tether', 'overlap', 'door', 'dead']) {
    const g = setup();
    g.modes.setMode(mode, { startAt: 30 });
    g.run(true, 0.5);
    g.player.dead = true;
    g.run(true, 1);
    assert.equal(g.modes.isDual, false, mode);
    assert.equal(g.s.cap, null);
    assert.equal(g.s.eras, null);
    g.modes.reset();
    g.player.dead = false;
    assert.equal(g.modes.mode, mode);
    if (mode === 'tether') assert.equal(g.s.era, 1, 'he wakes in NOW');
    if (mode === 'door') assert.equal(g.modes.door.left, 210);
    assert.equal(g.s.collision.constructor.name, 'CollisionWorld');
    const log = g.names().length;
    g.run(false, 5);
    assert.equal(g.names().length, log, `${mode}: nothing left running`);
    g.modes.reset();
    assert.equal(g.modes.mode, 'tap');
  }
});

test('a dead press answers 100 times out of 100, even behind a gate, and never shifts', () => {
  const g = setup();
  g.shift.setGate(() => ({ locked: true }));
  g.modes.setMode('dead');
  const { swaps } = g.s;
  for (let i = 0; i < 100; i++) {
    g.run(true, g.dt);
    g.run(false, g.dt);
  }
  assert.equal(g.names().filter((n) => n === 'deadClick').length, 100);
  assert.equal(g.s.swaps, swaps);
  assert.equal(g.shift.getState().denyCount, 0);
});

test('a mission that swaps the eras itself closes what was open', () => {
  const g = openDoor();
  g.shift.syncTimeline(0);
  assert.equal(g.modes.isDual, false);
  assert.equal(g.modes.door.open, false);
});

test('modes asked for before their code is here start when it arrives', async () => {
  const g = setup();
  const modes = createShiftModes({ getTimeline: () => g.s.era });
  let clicks = 0;
  const off = modes.on('deadClick', () => (clicks += 1));
  modes.setMode('dead');
  assert.equal(modes.mode, 'dead');
  await modes.ready;
  g.shift.tick(1 / 60, { shiftPressed: true }, 1);
  assert.equal(clicks, 1);
  off();
  g.shift.tick(1 / 60, { shiftPressed: true }, 2);
  assert.equal(clicks, 1);
  modes.dispose();
});

test('the ghost draws every soldier, also those with a cut-out material, and no leaves', () => {
  const geometry = new THREE.BufferGeometry();
  const cut = new THREE.MeshStandardMaterial({ alphaTest: 0.5 });
  assert.equal(isGhostable(new THREE.SkinnedMesh(geometry, [cut, new THREE.MeshStandardMaterial({ transparent: true })])), true);
  assert.equal(isGhostable(new THREE.Mesh(geometry, cut)), false);
  assert.equal(isGhostable(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial())), true);
  assert.equal(isGhostable(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ transparent: true }))), false);
});
