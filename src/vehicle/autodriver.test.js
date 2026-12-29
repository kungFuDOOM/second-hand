import test from 'node:test';
import assert from 'node:assert/strict';
import { autodrive, GATE_STOP_X, OVERLOOK_STOP_X, plan, roomAt } from './autodriver.js';
import { createJackal } from './jackal.js';
import { JACKAL_SPOTS, NOW, ORIGIN_X, THEN, TRAFFIC, TRIGGERS, tramMoving, tramX } from '../world/transit/layout.js';

const LOCKOUT = 0.18; // seconds between shifts, as world/shift.js

/** The mission's side of it: trams that start at their triggers, the shift lockout, the shared set of open blocks. */
function drive(spot, { dt = 1 / 60, seconds = 150, gateOpen = false, boost = false, until }) {
  const jackal = createJackal();
  jackal.reset(spot, { timeline: spot.timeline });
  const open = new Set(gateOpen ? ['bay', 'main'] : ['bay']);
  const since = TRAFFIC.map(() => -1);
  const trams = TRAFFIC.map((c) => ({ id: c.id, x: c.x0, z: c.z, len: c.len, half: c.half, moving: false, vx: 0 }));
  const view = { jackal, timeline: jackal.timeline, trams, open };
  const memory = {};
  const log = { shifts: 0, denied: 0, hardest: 0, hitId: null, airShifts: 0, landings: 0, velocityKept: true, top: 0, time: 0 };
  let lock = 0;
  for (let t = 0; t < seconds; t += dt) {
    TRAFFIC.forEach((c, i) => {
      if (since[i] < 0 && jackal.pos.x >= c.trigger) since[i] = 0;
      else if (since[i] >= 0) since[i] += dt;
      trams[i].x = tramX(c, since[i]);
      trams[i].moving = tramMoving(c, since[i]);
      trams[i].vx = trams[i].moving ? c.speed : 0;
    });
    const cmd = autodrive(view, memory, { boost });
    lock -= dt;
    if (cmd.shiftPressed && lock <= 0) {
      const { x: vx, y: vy, z: vz } = jackal.vel;
      const flying = !jackal.grounded;
      const res = jackal.tryShift(1 - view.timeline, view);
      if (res.ok) {
        view.timeline = 1 - view.timeline;
        lock = LOCKOUT;
        log.shifts += 1;
        if (flying) log.airShifts += 1;
        log.velocityKept &&= jackal.vel.x === vx && jackal.vel.y === vy && jackal.vel.z === vz;
      } else log.denied += 1;
    }
    jackal.tick(dt, { throttle: cmd.moveZ, steer: cmd.moveX, boost: cmd.sprint, handbrake: cmd.jump }, view);
    if (jackal.landed && jackal.landSpeed > 3) log.landings += 1;
    if (jackal.hitWall > log.hardest) {
      log.hardest = jackal.hitWall;
      log.hitId = `${jackal.hitId} at ${(jackal.pos.x - ORIGIN_X).toFixed(0)}`;
    }
    log.top = Math.max(log.top, jackal.speed);
    log.time = t;
    if (jackal.lost) break;
    if (until(jackal, view)) {
      log.done = true;
      break;
    }
  }
  return { jackal, view, log, x: jackal.pos.x - ORIGIN_X };
}
const stoppedAtGate = (j) => j.pos.x > TRIGGERS.gateStop.minX && j.pos.x < TRIGGERS.gateStop.maxX && Math.abs(j.speed) < 0.6;

for (const dt of [1 / 60, 1 / 30]) {
  for (const boost of [false, true]) {
    test(`bay to the gate without a wreck at ${Math.round(1 / dt)} Hz${boost ? ', boosting' : ''}`, () => {
      const r = drive(JACKAL_SPOTS.a1, { dt, boost, until: stoppedAtGate });
      assert.ok(r.log.done, `never got there: x ${r.x.toFixed(0)}, lost ${r.jackal.lost}, ${JSON.stringify(r.log)}`);
      assert.ok(r.log.hardest < 4, `hit ${r.log.hitId} at ${r.log.hardest.toFixed(1)} m/s`);
      assert.ok(r.log.shifts >= 8 && r.log.velocityKept, JSON.stringify(r.log));
      assert.ok(r.log.top > (boost ? 29 : 24));
      assert.equal(r.view.timeline, NOW);
    });
    test(`gate to the overlook, the jump and the shift in the air, at ${Math.round(1 / dt)} Hz${boost ? ', boosting' : ''}`, () => {
      const r = drive(JACKAL_SPOTS.b1, { dt, boost, gateOpen: true, until: (j) => j.pos.x > TRIGGERS.overlook.minX && Math.abs(j.speed) < 0.6 });
      assert.ok(r.log.done, `never got there: x ${r.x.toFixed(0)}, y ${r.jackal.pos.y.toFixed(1)}, lost ${r.jackal.lost}, ${JSON.stringify(r.log)}`);
      assert.ok(r.log.hardest < 4, `hit ${r.log.hitId} at ${r.log.hardest.toFixed(1)} m/s`);
      assert.equal(r.log.airShifts, 1);
      assert.ok(r.log.landings >= 1 && r.log.velocityKept);
      assert.equal(r.view.timeline, THEN);
      assert.ok(Math.abs(r.jackal.pos.x - OVERLOOK_STOP_X) < 6);
    });
  }
}

test('every checkpoint can be driven on from', () => {
  for (const id of ['a2', 'a3', 'a4']) {
    const r = drive(JACKAL_SPOTS[id], { until: stoppedAtGate });
    assert.ok(r.log.done && r.log.hardest < 4, `${id}: x ${r.x.toFixed(0)} ${JSON.stringify(r.log)}`);
  }
  for (const id of ['b2', 'b3']) {
    const r = drive(JACKAL_SPOTS[id], { gateOpen: true, until: (j) => j.pos.x > TRIGGERS.overlook.minX });
    assert.ok(r.log.done && r.log.hardest < 4, `${id}: x ${r.x.toFixed(0)} ${JSON.stringify(r.log)}`);
  }
});

test('it waits at the shut main gate and does not think the way is clear', () => {
  const r = drive(JACKAL_SPOTS.a4, { seconds: 40, until: () => false });
  assert.ok(Math.abs(r.jackal.pos.x - GATE_STOP_X) < 8 && !r.log.done, `${r.x}`);
});

test('room: walls, gaps, trams and what the mission has opened', () => {
  const view = { open: new Set(), trams: [{ id: 'c1', x: ORIGIN_X + 200, z: -4.2, len: 13, half: 1.3, moving: false }] };
  const at = (tl, x, z, s, pad) => roomAt(view, tl, ORIGIN_X + x, z, s, pad);
  assert.equal(at(NOW, 301, 0), false);
  assert.equal(at(THEN, 301, 0), true);
  assert.equal(at(NOW, 640, 0), false);
  assert.equal(at(THEN, 200, -4.2), false);
  assert.equal(at(THEN, 200, 0), true);
  assert.equal(at(NOW, 200, 6.5), false);
  assert.equal(at(NOW, 1761, 0), false);
  view.open.add('main');
  assert.equal(at(NOW, 1761, 0), true);
  const jackal = { pos: { x: ORIGIN_X + 1000, y: 0, z: 0 }, speed: 25 };
  const p = plan({ ...view, trams: [], jackal, timeline: NOW });
  assert.ok(p.ok && p.reach >= 140 && !p.shift);
});
