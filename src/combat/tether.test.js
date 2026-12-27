import test from 'node:test';
import assert from 'node:assert/strict';
import { CollisionWorld } from '../world/collision.js';
import { ARRIVAL_TUNING, TETHER_TUNING as T, chooseArrival, createTether, createTetherGate, standingY } from './tether.js';

const DT = 1 / 60;
const yes = () => true;

/** One trooper in 2650 (1), Holt wherever `holt` says. */
function setup({ gate = createTetherGate(), id = 'a', random = () => 0.5 } = {}) {
  const tether = createTether(id, gate, { random });
  const s = { gate, tether, era: 1, holt: 0, engaged: true, find: yes, land: yes, clock: 0, log: [] };
  s.run = (seconds, until = null) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      const event = tether.step(DT, s.era, s.holt, s.engaged, s.find, s.land);
      s.clock += DT;
      if (!event) continue;
      s.log.push({ event, at: s.clock });
      if (event === 'arrive') s.era = 1 - s.era;
      if (event === until) return true;
    }
    return false;
  };
  return s;
}

test('he follows after a beat: 0.4 s of telegraph, then a rest before he may attack', () => {
  const s = setup();
  assert.ok(s.run(3, 'telegraph'));
  assert.ok(s.clock >= T.followMin && s.clock <= T.followMax + DT * 2);
  assert.ok(s.tether.busy && !s.tether.canAttack && s.gate.active === 1);
  const start = s.clock;
  assert.ok(s.run(2, 'arrive'));
  assert.ok(Math.abs(s.clock - start - 0.4) < DT * 2);
  assert.equal(s.era, 0);
  assert.equal(s.gate.active, 0);
  const landed = s.clock;
  while (!s.tether.canAttack) s.run(DT);
  assert.ok(s.clock - landed >= 0.55, `only ${s.clock - landed}`);
  assert.equal(s.tether.crossings, 1);
});

test('nobody follows in the same era, without a fight, or once Holt is back', () => {
  const same = setup();
  same.holt = 1;
  same.run(5);
  const calm = setup();
  calm.engaged = false;
  calm.run(5);
  const back = setup();
  back.run(0.3);
  back.holt = 1;
  back.run(3);
  assert.deepEqual([same.log, calm.log, back.log], [[], [], []]);
});

test('shifting back during the telegraph snaps it: he reels for a second where he was, then has to wait', () => {
  const s = setup();
  s.run(3, 'telegraph');
  s.run(0.2);
  s.holt = 1;
  assert.ok(s.run(DT, 'snap'));
  assert.deepEqual([s.era, s.tether.phase, s.tether.snaps, s.gate.active], [1, 'snapped', 1, 0]);
  const at = s.clock;
  while (s.tether.busy) s.run(DT);
  assert.ok(Math.abs(s.clock - at - 1) < DT * 2);
  s.holt = 0;
  s.log.length = 0;
  s.run(T.snapCooldown - 0.2);
  assert.deepEqual(s.log, []);
  assert.ok(s.run(3, 'telegraph'));
});

test('at most two telegraphs at once; an armed first one is long and alone', () => {
  const gate = createTetherGate();
  const men = ['a', 'b', 'c'].map((id) => setup({ gate, id }));
  let most = 0;
  for (let t = 0; t < 1; t += DT) {
    for (const m of men) m.run(DT);
    most = Math.max(most, men.filter((m) => m.tether.phase === 'telegraph').length);
  }
  assert.equal(most, 2);

  const armed = createTetherGate();
  armed.arm();
  const team = ['a', 'b'].map((id) => setup({ gate: armed, id }));
  let overlap = 0;
  const lengths = [];
  for (let t = 0; t < 4; t += DT) {
    for (const m of team) {
      m.run(DT);
      const last = m.log.at(-1);
      if (last?.event === 'telegraph' && !last.noted) lengths.push(m.tether.duration), (last.noted = true);
    }
    overlap = Math.max(overlap, team.filter((m) => m.tether.phase === 'telegraph').length);
  }
  assert.deepEqual([overlap, ...lengths], [1, T.firstTelegraph, T.telegraph]);
});

test('killed mid telegraph he lets go of his place, and the first crossing is still owed', () => {
  const s = setup();
  s.gate.arm();
  s.run(3, 'telegraph');
  assert.equal(s.tether.first, true);
  assert.equal(s.tether.abort(), true);
  assert.deepEqual([s.gate.active, s.gate.armed, s.tether.phase, s.tether.charge], [0, true, 'idle', 0]);
  assert.equal(s.tether.abort(), false);
});

test('with Holt on the spot he waits, then gives up and picks another; with no spot he keeps trying', () => {
  const s = setup();
  s.land = () => false;
  s.gate.arm();
  assert.ok(s.run(5, 'cancel'));
  assert.deepEqual([s.gate.active, s.gate.armed, s.era], [0, true, 1]);
  s.land = yes;
  assert.ok(s.run(3, 'arrive'));

  const lost = setup();
  lost.find = () => false;
  lost.run(3);
  assert.deepEqual([lost.log, lost.gate.active], [[], 0]);
  lost.find = yes;
  assert.ok(lost.run(1, 'telegraph'));
});

// --- Where he lands -------------------------------------------------------------------------------
const bounds = { minX: -12, maxX: 12, minZ: -20, maxZ: 0 };
const holt = { x: 0, y: 0, z: 0, yaw: 0 }; // looks along -Z
function hall() {
  const w = new CollisionWorld('hall');
  w.addBox(-30, -1, -30, 30, 0, 30);
  return w;
}
const pick = (collision, from, extra = {}) => {
  const out = {};
  return chooseArrival({ collision, bounds, from, holt, ...extra }, out) ? out : null;
};

test('in the open he lands where he stood, facing Holt', () => {
  const at = pick(hall(), { x: 2, y: 0, z: -11 });
  assert.deepEqual([at.x, at.y, at.z, at.seen], [2, 0, -11, true]);
  assert.ok(Math.abs(Math.sin(at.yaw) + 2 / Math.hypot(2, 11)) < 1e-6 && Math.cos(at.yaw) > 0);
});

test('never on top of Holt, inside something, over a hole or on another soldier', () => {
  const near = pick(hall(), { x: 0, y: 0, z: -1 });
  assert.ok(Math.hypot(near.x, near.z) >= ARRIVAL_TUNING.minDistance && near.seen);

  const crate = hall();
  crate.addBox(-2, 0, -12, 2, 1.2, -10);
  const beside = pick(crate, { x: 0, y: 0, z: -11 });
  assert.equal(crate.testOverlap(beside.x, 0.02, beside.z, 0.38, 1.8), null);

  const holed = new CollisionWorld('holed');
  holed.addBox(-30, -1, -9, 30, 0, 30);
  const edge = pick(holed, { x: 0, y: 0, z: -12 });
  assert.ok(edge.z >= -9 + ARRIVAL_TUNING.footing - 1e-6);
  assert.equal(standingY(holed, 0, -12, 0, 0.38, 1.8), null);

  const crowd = pick(hall(), { x: 2, y: 0, z: -11 }, { taken: [{ x: 2, z: -11 }] });
  assert.ok(Math.hypot(crowd.x - 2, crowd.z + 11) >= ARRIVAL_TUNING.spacing);
});

test('he stays in his box, and gives up when there is nothing in it', () => {
  const small = { minX: 6, maxX: 9, minZ: -12, maxZ: -8 };
  const at = pick(hall(), { x: -8, y: 0, z: -11 }, { bounds: small });
  assert.ok(at.x >= 6 && at.x <= 9 && at.z >= -12 && at.z <= -8);
  assert.equal(pick(hall(), { x: 0, y: 0, z: -11 }, { bounds: null }), null);
  assert.equal(pick(new CollisionWorld('void'), { x: 0, y: 0, z: -11 }), null);
  assert.equal(pick(hall(), { x: 0, y: 0, z: -1 }, { bounds: { minX: -1, maxX: 1, minZ: -2, maxZ: 0 } }), null);
});
