import test from 'node:test';
import assert from 'node:assert/strict';
import { createWalker, solveLeg, WALKER_TUNING } from './walker.js';
import { ACTUATORS, COVER, DECK, DECK_SOLIDS, DECK_Y, DOORS, FOOT_R, FOOT_Z, GANTRY, HIPS, ORIGIN_X, PATROLS, SPAWNS, STALLS, TOWER, WRECK } from './layout.js';

const run = (w, seconds, each = () => {}, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) {
    w.tick(dt);
    each(t);
  }
};
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('leg IK keeps both bones their length, with the knee above the hip', () => {
  const out = { knee: { x: 0, y: 0, z: 0 } };
  const hip = { x: 0, y: 13, z: 7 };
  for (const x of [-5, -2, 0, 3, 5]) for (const y of [0, 1.5, 3.4]) {
    const foot = { x, y, z: 13 };
    solveLeg(hip, foot, out);
    assert.ok(Math.abs(length(hip, out.knee) - WALKER_TUNING.femur) < 1e-6);
    assert.ok(Math.abs(length(out.knee, foot) - WALKER_TUNING.tibia) < 1e-6);
    assert.ok(out.knee.y > hip.y + 2, `knee at ${out.knee.y}`);
  }
});

test('it walks its patrol to and fro, three feet on the ground at any time, and planted feet never slide', () => {
  const w = createWalker();
  w.place(ORIGIN_X + PATROLS.hunt.start);
  w.setPatrol(PATROLS.hunt);
  let falls = 0;
  let turned = 0;
  let dir = w.dir;
  const last = w.legs.map((l) => ({ x: l.foot.x, up: false }));
  run(w, 90, () => {
    assert.ok(w.legs.filter((l) => l.swing < 0).length >= 3);
    w.legs.forEach((l, i) => {
      if (l.swing < 0 && !last[i].up) assert.ok(Math.abs(l.foot.x - last[i].x) < 1e-9, 'a planted foot moved');
      last[i].x = l.foot.x;
      last[i].up = l.swing >= 0;
      assert.ok(l.reach < 0.98, `leg ${i} is stretched to ${l.reach}`);
      assert.ok(length(l.knee, l.foot) < WALKER_TUNING.tibia + 0.01);
    });
    falls += w.footfalls.length;
    if (w.dir !== dir) turned += 1;
    dir = w.dir;
    assert.ok(w.pos.x > w.patrol.to - 3 && w.pos.x < w.patrol.from + 3, `off its patrol at ${w.pos.x - ORIGIN_X}`);
    assert.ok(Math.abs(w.pos.y - DECK_Y) < 0.9);
  });
  assert.ok(falls > 60, `${falls} footfalls`);
  assert.ok(turned >= 2);
});

test('the velocity it reports is what the deck did, so whoever rides it stays put', () => {
  const w = createWalker();
  w.place(ORIGIN_X + PATROLS.deck.start);
  w.setPatrol(PATROLS.deck);
  let x = w.pos.x + 5;
  let y = w.pos.y;
  run(w, 20, () => {
    x += w.velocity.x / 60;
    y += w.velocity.y / 60;
  });
  assert.ok(Math.abs(x - w.pos.x - 5) < 1e-6 && Math.abs(y - w.pos.y) < 1e-6);
});

test('at its station the deck is always under the gantry, clear of the core and what stands on it', () => {
  for (const dead of [[], [0, 1], [2, 5]]) {
    const w = createWalker();
    w.place(ORIGIN_X + PATROLS.station.start, { dead });
    w.setPatrol(PATROLS.station);
    run(w, 60, () => {
      const x0 = GANTRY.minX - w.pos.x + 0.4;
      const x1 = GANTRY.maxX - w.pos.x - 0.4;
      assert.ok(x0 > -DECK.halfX + 0.5 && x1 < DECK.halfX - 0.5, `gantry over the edge: ${x0} ${x1}`);
      const drop = GANTRY.y - w.pos.y;
      assert.ok(drop > 0.05 && drop < 2.2, `a drop of ${drop}`);
      for (const s of DECK_SOLIDS) if (s.kind !== 'winch') assert.ok(s.maxX < x0 || s.minX > x1, `${s.id} is in the landing lane`);
    });
  }
});

test('losing legs slows it and it sags; losing the core brings it down on the wreck height', () => {
  const w = createWalker();
  w.place(ORIGIN_X + 60);
  w.setPatrol(PATROLS.deck);
  for (let i = 0; i < 6; i++) {
    assert.equal(w.breakLeg(i), true);
    assert.equal(w.breakLeg(i), false);
    run(w, 2);
  }
  assert.ok(w.pos.y < DECK_Y - 0.4);
  w.fall();
  let most = 0;
  run(w, WALKER_TUNING.fallSeconds + 1, () => (most = Math.max(most, -w.velocity.y)));
  assert.equal(w.state, 'down');
  assert.ok(Math.abs(w.pos.y - WRECK.deckY) < 1.1, `lies at ${w.pos.y}`);
  assert.ok(most > 5 && most < 16, `fell at ${most} m/s: a player stays on it`);
});

test('the plan: feet clear of cover and terrace, joints outside the rail, the last stand clear in both eras', () => {
  for (const c of COVER) for (const s of [-1, 1]) {
    const z = s * FOOT_Z;
    assert.ok(c.maxZ < z - FOOT_R + 0.3 || c.minZ > z + FOOT_R - 0.3, `${c.id} is in a foot lane`);
  }
  for (const a of ACTUATORS) assert.ok(Math.abs(a.z) - a.r > DECK.halfZ - 0.2);
  assert.equal(HIPS.length, 6);
  assert.equal(DOORS.length, 5);
  const { x, z } = SPAWNS.stand;
  for (const b of [...COVER, ...STALLS, { id: 'tower', ...TOWER }]) assert.ok(Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ)) > 1.4, `${b.id} at the last stand`);
  assert.ok(x - WRECK.x > DECK.halfX + 6);
});
