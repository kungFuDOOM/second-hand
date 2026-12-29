/**
 * Drives the Jackal down the Transit Spine by itself, for scripts and tests: looks at the road ahead in both eras
 * (layout.js and the trams), plans lanes and shifts as far as a player could see, and answers with the command a
 * player would give. It knows nothing the screen does not show, and it never touches the vehicle.
 */
import { BAY, COVER, DECK_HALF, GAPS, LANES, NOW, ORIGIN_X, RAMPS, SOLIDS, THEN, TRAFFIC, deckAt } from '../world/transit/layout.js';

const STEP = 4; // metres between the points of the plan
const HORIZON = 150;
const HALF_LEN = 2.4;
const HALF_WIDTH = 1.15;
const ROOM_AHEAD = 5; // extra metres kept free in front of and behind a shift
const MIN_BETWEEN_SHIFTS = 32;
const COST = { lane: 5, shift: 9, crowded: 0.4, early: 0.03, late: 6 };
const REACTION = 1.3; // seconds before a hazard it wants to have shifted: after the warning, not on the last metre
const BRAKING = 9; // m/s2 it counts on

/** Where it stops: in front of the main gate while that is shut, and on the overlook. */
export const GATE_STOP_X = ORIGIN_X + 1722;
export const OVERLOOK_STOP_X = ORIGIN_X + 3038;
const RAMP = RAMPS[0];
const SPAN = GAPS.find((g) => g.id === 'broken-span');
const LANDING = GAPS.find((g) => g.id === 'lift-span').maxX;
const RUN_UP = 96; // metres of boost before the ramp
/** The barriers of the gate squad stand on the deck too. */
const BLOCKING = [...SOLIDS, ...COVER.filter((c) => c.minZ < DECK_HALF)];
const SPEED_OF = new Map(TRAFFIC.map((c) => [c.id, c.speed]));

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Is there room for the Jackal at (x, z) in this era, `seconds` from now, with `pad` metres to spare along x? */
export function roomAt(view, timeline, x, z, seconds = 0, pad = 0) {
  const len = HALF_LEN + pad;
  if (deckAt(timeline, x, z) === -Infinity || deckAt(timeline, x + len, z) === -Infinity || deckAt(timeline, Math.max(BAY.minX, x - len), z) === -Infinity) return false;
  const side = x < BAY.maxX ? BAY.halfZ : DECK_HALF;
  if (Math.abs(z) > side - HALF_WIDTH) return false;
  for (const s of BLOCKING) {
    if (s.timeline !== timeline || x < s.minX - len || x > s.maxX + len || z < s.minZ - HALF_WIDTH || z > s.maxZ + HALF_WIDTH) continue;
    if (!view.open?.has(s.id)) return false;
  }
  if (timeline === THEN) {
    for (const t of view.trams ?? []) {
      const tx = t.x + (t.moving ? (SPEED_OF.get(t.id) ?? 0) * seconds : 0);
      if (Math.abs(x - tx) < t.len / 2 + len + 1.5 && Math.abs(z - t.z) < t.half + HALF_WIDTH) return false;
    }
  }
  return true;
}

/**
 * The cheapest way through the next stretch: { ok, reach, lane, shift, straight }. `lane` is the one to steer for now,
 * `shift` says to do it here, `straight` is how far the plan stays in its lane.
 */
export function plan(view, memory = {}) {
  const { jackal, timeline } = view;
  const x0 = jackal.pos.x;
  const speed = Math.max(10, jackal.speed);
  const change = Math.max(14, speed * 0.9); // metres a lane change takes
  const changeSteps = Math.ceil(change / STEP);
  const gateShut = !view.open?.has('main') && x0 < GATE_STOP_X + 20;
  const goal = gateShut ? GATE_STOP_X : x0 < RAMP.maxX ? RAMP.minX : OVERLOOK_STOP_X;
  const steps = Math.max(1, Math.min(HORIZON, goal - x0) / STEP) | 0;
  let here = 0;
  LANES.forEach((z, i) => {
    if (Math.abs(jackal.pos.z - z) < Math.abs(jackal.pos.z - LANES[here])) here = i;
  });
  const margin = Math.ceil((speed * REACTION) / STEP);
  const cache = new Map();
  const free = (era, i, lane, pad = 0) => {
    const key = ((i * 3 + lane) * 2 + era) * 2 + (pad ? 1 : 0);
    if (!cache.has(key)) cache.set(key, roomAt(view, era, x0 + i * STEP, LANES[lane], (i * STEP) / speed, pad));
    return cache.get(key);
  };
  const sinceShift = memory.shiftX === undefined ? HORIZON : Math.max(0, x0 - memory.shiftX);
  const startNode = { i: 0, lane: here, era: timeline, since: sinceShift, cost: 0, from: null, act: null };
  // Nodes by step; the best one per lane, era and "may shift again".
  const layers = Array.from({ length: steps + changeSteps + 1 }, () => new Map());
  const put = (node) => {
    const key = `${node.lane}${node.era}${Math.min(8, (node.since / STEP) | 0)}`;
    const old = layers[node.i].get(key);
    if (!old || node.cost < old.cost) layers[node.i].set(key, node);
  };
  put(startNode);
  let best = startNode;
  for (let i = 0; i < steps; i++) {
    for (const n of layers[i].values()) {
      const add = (o) => put({ i: i + 1, lane: n.lane, era: n.era, since: n.since + STEP, cost: n.cost, from: n, act: null, ...o });
      if (free(n.era, i + 1, n.lane)) add({ cost: n.cost + (n.lane === 1 ? 0 : COST.crowded) });
      const other = 1 - n.era;
      if (n.since >= MIN_BETWEEN_SHIFTS && free(other, i, n.lane, ROOM_AHEAD) && free(other, i + 1, n.lane)) add({ era: other, since: 0, cost: n.cost + COST.shift + (steps - i) * COST.early + (free(n.era, i + margin, n.lane) ? 0 : COST.late), act: 'shift' });
      for (const lane of [n.lane - 1, n.lane + 1]) {
        if (lane < 0 || lane > 2) continue;
        let clear = true;
        for (let k = 0; clear && k <= changeSteps; k++) clear = free(n.era, i + k, lane) && (k > changeSteps * 0.75 || free(n.era, i + k, n.lane));
        if (clear) put({ i: i + changeSteps, lane, era: n.era, since: n.since + changeSteps * STEP, cost: n.cost + COST.lane, from: n, act: 'lane' });
      }
    }
  }
  for (let i = layers.length - 1; i > 0 && best === startNode; i--) {
    for (const n of layers[i].values()) if (best === startNode || n.cost < best.cost) best = n;
  }
  let first = null;
  let straight = best.i * STEP;
  for (let n = best; n.from; n = n.from) {
    first = n;
    if (n.act === 'lane') straight = n.from.i * STEP;
  }
  // A lane change starts when the plan says so; what comes later than the next step is not acted on yet.
  return { ok: best.i >= steps, reach: best.i * STEP, lane: first?.act === 'lane' ? first.lane : here, shift: first?.act === 'shift', straight, shiftsAhead: countShifts(best) };
}
function countShifts(node) {
  let n = 0;
  for (let k = node; k?.from; k = k.from) if (k.act === 'shift') n += 1;
  return n;
}

const command = { moveX: 0, moveZ: 0, sprint: false, jump: false, shift: false, shiftPressed: false };

/**
 * The next command. `view`: { jackal, timeline, trams, open }, `memory`: an object kept from call to call, `boost`: use
 * it on the straights too, not only before the jump. The answer is one shared object, good until the next call.
 */
export function autodrive(view, memory, { boost = false } = {}) {
  const { jackal, timeline } = view;
  const { x, z } = jackal.pos;
  const out = Object.assign(command, { moveX: 0, moveZ: 1, sprint: false, jump: false, shift: false, shiftPressed: false });
  const shiftNow = () => {
    if (memory.triedX !== undefined && Math.abs(x - memory.triedX) < 3 && memory.triedFrom === timeline) return;
    memory.triedX = x;
    memory.triedFrom = timeline;
    out.shift = out.shiftPressed = true;
  };
  if (memory.era !== timeline) {
    if (memory.era !== undefined) memory.shiftX = x;
    memory.era = timeline;
    memory.planX = undefined;
  }

  // Set piece 7.5: off the ramp in 2650, down in 2411.
  const onRamp = timeline === NOW && x > RAMP.minX - STEP && x <= RAMP.maxX;
  const airborne = x > RAMP.maxX && x < SPAN.maxX && !jackal.grounded;
  if (airborne) {
    if (timeline === NOW && x > RAMP.maxX + 5) shiftNow();
    out.sprint = true;
    memory.lane = 1;
  } else if (onRamp) {
    memory.lane = 1;
    memory.plan = null;
  } else {
    if (memory.planX === undefined || Math.abs(x - memory.planX) > 2.5 || jackal.speed < 3) {
      memory.plan = plan(view, memory);
      memory.planX = x;
      // Keep to a lane change once it has begun.
      if (memory.lane === undefined || Math.abs(z - LANES[memory.lane]) < 0.9 || !roomAt(view, timeline, x + jackal.speed * 0.6, LANES[memory.lane])) memory.lane = memory.plan.lane;
    }
    if (memory.plan.shift && roomAt(view, 1 - timeline, x, z, 0, 2)) shiftNow();
    // The gate and its control room are places of 2650: arrive there.
    if (timeline === THEN && x > GATE_STOP_X - 60 && x < GATE_STOP_X + 20 && roomAt(view, NOW, x, z, 0, 2)) shiftNow();
  }

  // Steering: aim at a point ahead in the lane, less eagerly the faster it goes.
  const target = LANES[memory.lane ?? 1];
  const heading = Math.atan2(-Math.cos(jackal.yaw), -Math.sin(jackal.yaw)); // 0 is east, positive to the right (+z)
  const wanted = clamp(Math.atan2(target - z, 9 + jackal.speed * 0.75), -0.34, 0.34);
  const turn = heading - (memory.heading ?? heading);
  memory.heading = heading;
  out.moveX = clamp((wanted - heading) * 3.4 - turn * 14, -1, 1);

  // Throttle: flat out, except for a stop ahead or a road that ends with no way round yet.
  const gateShut = !view.open?.has('main') && x < GATE_STOP_X + 20;
  const stopX = gateShut ? GATE_STOP_X : x > LANDING ? OVERLOOK_STOP_X : Infinity;
  let limit = Math.sqrt(2 * BRAKING * Math.max(0, stopX - x));
  if (!airborne && memory.plan && !memory.plan.ok) limit = Math.min(limit, Math.sqrt(2 * BRAKING * Math.max(0, memory.plan.reach - 6)));
  if (jackal.speed > limit + 0.5) out.moveZ = jackal.speed > 1 ? -1 : 0;
  else if (limit < 1) out.moveZ = 0;
  out.jump = out.moveZ === 0 && jackal.speed < 4;
  const toRamp = RAMP.maxX - x;
  if (toRamp > 0 && toRamp < RUN_UP) out.sprint = out.moveZ > 0;
  else if (boost && !airborne && memory.plan) out.sprint = out.moveZ > 0 && memory.plan.ok && memory.plan.straight > 60 && stopX - x > 140 && !(toRamp > 0 && toRamp < 420); // the jump wants a full tank
  return out;
}
