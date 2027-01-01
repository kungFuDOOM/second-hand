/**
 * Level 9, OVERLAP: where everything stands. Pure data, shared by the builder, the mission, the unit tests and the
 * verifier. One way east, about 340 m: the stairwell of Block 17, the Tier 3 underways (2650) and, on the same ground,
 * the lanes of Merrow Old Town (2411). Local x runs from 0 in the stairwell to 340 behind the last gate.
 *
 * What stands in both eras stands in the same place in both, so a shift is rarely refused. Three things are in one era
 * only, and they are what the level is about: the floors over the two cuts, the houses that stick out into the lane,
 * and the two wheels of the last gate.
 */
import meta from '../../packs/overlap.meta.js';

export const THEN = 0;
export const NOW = 1;
export const ORIGIN_X = 6800;
/** The day it is in 2411, as the signs show it. One place: the card of the mission (packs/overlap.meta.js). */
export const THEN_DATE = meta.thenDate;
export const LENGTH = 340;
export const EAST = -Math.PI / 2; // the player's yaw that looks along +x
export const X = (x) => ORIGIN_X + x;

const freeze = Object.freeze;
const all = (list) => freeze(list.map((o) => freeze(o)));
const box = (x0, x1, z0, z1, more = {}) => freeze({ minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, ...more });

/** Rooms, west to east: half width, height of the ceiling in 2650, zone. One metre of wall between two of them. */
export const ROOMS = all([
  { id: 'stairs', x0: 0, x1: 30, half: 6, top: 11.5, zone: 'l9-stairs' },
  { id: 'alley', x0: 31, x1: 90, half: 5.5, top: 5.2, zone: 'l9-alley' },
  { id: 'pairs', x0: 91, x1: 140, half: 9, top: 6.6, zone: 'l9-pairs' },
  { id: 'locker', x0: 141, x1: 156, half: 5.5, top: 4.8, zone: 'l9-pairs' },
  { id: 'gauntlet', x0: 157, x1: 216, half: 9, top: 7, zone: 'l9-gallery' },
  { id: 'column', x0: 217, x1: 270, half: 6.5, top: 5.6, zone: 'l9-column' },
  { id: 'pumphall', x0: 271, x1: 312, half: 13, top: 10, zone: 'l9-pump' },
  { id: 'gate', x0: 313, x1: 340, half: 6, top: 5.6, zone: 'l9-gate' },
]);
export const OVERLAP_ZONES = freeze([...new Set(ROOMS.map((r) => r.zone))]);
export const roomAt = (x) => {
  const lx = x - ORIGIN_X;
  return ROOMS.find((r) => lx < r.x1 + 0.5) ?? ROOMS[ROOMS.length - 1];
};
export const overlapZoneFor = (x) => roomAt(x).zone;
export const isOverlapX = (x) => x > ORIGIN_X - 4 && x < ORIGIN_X + LENGTH + 4;

/** The way through a wall between two rooms. */
export const DOORWAY = freeze({ half: 2, h: 3.3 });
/** Shutters in those walls, the same leaf in both eras. They go up when the room is done. */
export const DOORS = all([
  { id: 'pairs', x: 140 },
  { id: 'gauntlet', x: 216 },
  { id: 'pumphall', x: 312 },
]);
export const GATE = freeze({ x: 330, half: 6, h: 5.6 });

/** The stairwell: the landing he wakes on, the cut, the far landing, and twenty steps down. */
export const PLATFORM_Y = 6;
export const STAIR = freeze({ x0: 20, x1: 30, steps: 20, half: 3.4 });
/**
 * The cuts. 2411 has the floor of the near half, 2650 that of the far half; the strip between belongs to nobody, and is
 * narrow enough to walk over while both are there. `hatch`: the catwalk that folds down after three falls.
 */
export const CUTS = all([
  { id: 'stairs', x0: 8, x1: 18, split: 13, strip: 0.4, y: PLATFORM_Y, bottom: -0.6, half: 6, fall: 3.6, back: freeze([5.6, PLATFORM_Y, 0]), hatch: freeze([3.6, 5.6]) },
  { id: 'alley', x0: 58, x1: 68, split: 63, strip: 0.4, y: 0, bottom: -3.6, half: 5.5, fall: -1.4, back: freeze([54.6, 0, 0]), hatch: freeze([3.2, 5.1]) },
]);

const cover = (id, x, z, w, d, h = 1.15, kind = 'crate') => ({ id, x, z, w, d, h, kind });
/** Cover, in both eras: a cart, a stall or a stack of barrels in 2411, a barrier, a plinth or a pump in 2650. */
export const COVER = all([
  cover('al1', 40, 3.6, 2.2, 1.2, 1.15, 'barrels'),
  cover('al2', 47, -3.7, 2.6, 1.1, 1.15, 'stall'),
  cover('al3', 76, 3.7, 2.2, 1.2, 1.15, 'crate'),
  cover('al4', 83, -3.6, 2.4, 1.2, 1.15, 'cart'),
  cover('pr1', 98, -4.4, 1.2, 3.2, 1.15, 'stall'),
  cover('pr2', 98, 4.4, 1.2, 3.2, 1.15, 'crate'),
  cover('pr3', 105, 0, 1.2, 3.6, 1.15, 'cart'),
  cover('pr4', 112, -5.6, 1.2, 2.8, 1.15, 'barrels'),
  cover('pr5', 112, 5.6, 1.2, 2.8, 1.15, 'stall'),
  cover('pr6', 120, 0, 1.4, 3.0, 1.15, 'crate'),
  cover('pr7', 128, -5.2, 1.2, 3.0, 1.15, 'cart'),
  cover('pr8', 128, 5.2, 1.2, 3.0, 1.15, 'barrels'),
  cover('ga1', 163, 0, 1.2, 3.6, 1.15, 'cart'),
  cover('ga2', 169, -5.4, 1.2, 3.2, 1.15, 'stall'),
  cover('ga3', 169, 5.4, 1.2, 3.2, 1.15, 'barrels'),
  cover('ga4', 177, 0, 1.4, 3.2, 1.15, 'crate'),
  cover('ga5', 185, -5.8, 1.2, 3.0, 1.15, 'cart'),
  cover('ga6', 185, 5.8, 1.2, 3.0, 1.15, 'stall'),
  cover('ga7', 193, 0, 1.2, 3.6, 1.15, 'barrels'),
  cover('ga8', 201, -5.0, 1.2, 3.0, 1.15, 'crate'),
  cover('ga9', 201, 5.0, 1.2, 3.0, 1.15, 'cart'),
  cover('co1', 236, 5.3, 2.4, 1.2, 1.15, 'crate'),
  cover('co2', 250, -5.3, 2.4, 1.2, 1.15, 'stall'),
  cover('pu1', 277, -1, 1.2, 3.6, 1.15, 'crate'),
  cover('pu2', 283, -8, 3.4, 3.4, 2.9, 'pump'),
  cover('pu3', 283, 4.4, 3.4, 3.4, 2.9, 'pump'),
  cover('pu4', 291, -2, 1.3, 3.4, 1.15, 'barrels'),
  cover('pu5', 299, -8, 3.4, 3.4, 2.9, 'pump'),
  cover('pu6', 299, 4.4, 3.4, 3.4, 2.9, 'pump'),
  cover('pu7', 306, -1.6, 1.2, 3.2, 1.15, 'crate'),
]);
/** The wall the families pass behind while he holds the pump hall: [x0, x1, z0, z1, height]. */
export const PARAPET = freeze({ x0: 276.5, x1: 307.5, z0: 8.6, z1: 9, h: 1.3 });

/** Houses that stand out into the lane of 2411 for good, and in 2650 for a few seconds at a time. */
export const HOUSES = all([
  { id: 'h1', x0: 226, x1: 232, z0: 0.4, z1: 6.5, h: 5.4, free: -3.1 },
  { id: 'h2', x0: 240, x1: 246, z0: -6.5, z1: -0.4, h: 5.4, free: 3.1 },
  { id: 'h3', x0: 254, x1: 260, z0: 0.4, z1: 6.5, h: 5.4, free: -3.1 },
]);

/** Where the survey gun hangs, in both eras. */
export const LOCKER = freeze({ id: 'l9-tandem', x: X(148.5), y: 0, z: -4.5, reach: 2.1 });
/** The two wheels of the last gate, one in each era, both in reach of somebody who stands between them. */
export const WHEELS = all([
  { id: 'then', era: THEN, x: X(326.6), z: -1.25 },
  { id: 'now', era: NOW, x: X(326.6), z: 1.25 },
]);
export const WHEEL_REACH = 2.3;

const cache = (id, x, z, timeline) => ({ id, x: X(x), y: 0, z, timeline });
export const CACHES = all([
  cache('alley', 86.5, 4.7, NOW),
  cache('yard', 93, 8.1, THEN),
  cache('survey', 152.5, 4.7, NOW),
  cache('gallery', 159, -8.1, NOW),
  cache('lane', 181, 8.1, THEN),
  cache('column', 219.5, -5.7, NOW),
  cache('pump', 273, -12.1, NOW),
  cache('quay', 273, -9.6, THEN),
]);
export const ARMOR = all([
  { id: 'l9-armor-alley', x: X(88), y: 0, z: -4.4, timeline: THEN },
  { id: 'l9-armor-locker', x: X(154.4), y: 0, z: -4.4, timeline: NOW },
  { id: 'l9-armor-pump', x: X(274.5), y: 0, z: -12, timeline: NOW },
]);

const at = (x, z = 0, y = 0, yaw = EAST, pitch = 0) => freeze({ x: X(x), y, z, yaw, pitch });
/** Where each step begins when it is loaded, in 2650. */
export const SPAWNS = freeze({
  stairs: at(3.2, 0, PLATFORM_Y),
  alley: at(33.5),
  pairs: at(93),
  locker: at(143),
  gauntlet: at(158.6),
  column: at(219),
  pumphall: at(273, -3.6),
  gate: at(315),
});

/**
 * The way of the families, from the long gallery to behind the last gate: round the houses, behind the parapet of the
 * pump hall, under the gate. It keeps clear of every door by going through the middle of it and never stopping there.
 */
export const COLUMN_PATH = freeze([
  [196, 7.8], [209, 7.6], [213.5, 0], [219, 0], [223.5, -3.3], [234.5, -3.3], [237.8, 3.3], [248.2, 3.3], [251.5, -3.3], [262, -3.3], [266, 0], [272.6, 0.4], [275, 11], [309, 11],
  [310.6, 0], [314, 0], [338.6, 0],
].map(([x, z]) => freeze([X(x), 0, z])));
/** Shelters: where the head of the column waits for him (local x), and how far he has to be ahead of it for the next. */
export const SHELTERS = all([
  { id: 'yard', x: 207, z: 7.6 },
  { id: 'first', x: 223.5, z: -3.3 },
  { id: 'second', x: 237.8, z: 3.3 },
  { id: 'third', x: 251.5, z: -3.3 },
  { id: 'hall', x: 264.5, z: -1 },
  { id: 'pumps', x: 307, z: 11 },
  { id: 'gate', x: 322, z: 0 },
  { id: 'through', x: 338.6, z: 0 },
]);

/** A loudspeaker the notice comes out of, and the small paper on the wall of the alley that nobody remarks on. */
export const LOUDSPEAKER = freeze({ x: X(238), y: 4.6, z: -6.2 });
export const NOTICE = freeze({ x: X(51.6), y: 1.75, z: -5.42, text: freeze(['FLOOD BARRIER, GATE 4:', 'REFIT POSTPONED']) });
/** The screens in the shop windows: the storm has had a name since this morning. */
export const STORM = freeze(['STORM ALDER', 'WIND RISING, HARBOUR BULLETIN']);

/**
 * Every solid of the level as [era or null for both, x0, y0, z0, x1, y1, z1, id, tag, extra], x local. The doors, the
 * hatches, the gate and the houses of a collision are added and removed by the level (overlapLevel.js).
 */
export function solids() {
  const out = [];
  const add = (era, x0, y0, z0, x1, y1, z1, id, tag = 'wall', extra = null) => out.push([era, x0, y0, z0, x1, y1, z1, id, tag, extra]);
  const both = (...a) => add(null, ...a);
  const TOP = 14;

  // Ground: one slab from the foot of the stairs, with the cut of the alley left out.
  const [upper, lower] = CUTS;
  both(-1, -2, -7, 8, upper.y, 7, 'landing-west', 'floor');
  both(8, -2, -7, 18, upper.bottom, 7, 'pit-upper', 'floor');
  both(18, -2, -7, STAIR.x0, upper.y, 7, 'landing-east', 'floor');
  const rise = PLATFORM_Y / STAIR.steps;
  const run = (STAIR.x1 - STAIR.x0) / STAIR.steps;
  for (let i = 0; i < STAIR.steps - 1; i++) both(STAIR.x0 + i * run, -2, -STAIR.half, STAIR.x0 + (i + 1) * run, PLATFORM_Y - (i + 1) * rise, STAIR.half, `step-${i}`, 'floor');
  for (const s of [-1, 1]) both(STAIR.x0, -2, Math.min(s * STAIR.half, s * 7), STAIR.x1, PLATFORM_Y + 1.1, Math.max(s * STAIR.half, s * 7), `stair-side${s}`, 'wall');
  both(STAIR.x1 - run, -2, -7, lower.x0, 0, 7, 'ground-a', 'floor');
  both(lower.x0, -5, -7, lower.x1, lower.bottom, 7, 'pit-lower', 'floor');
  both(lower.x1, -2, -14, LENGTH + 2, 0, 14, 'ground-b', 'floor');
  both(lower.x0 - 1, -5, -7, lower.x0, 0, 7, 'cut-west', 'wall');
  both(lower.x1, -5, -7, lower.x1 + 1, 0, 7, 'cut-east', 'wall');
  // The floors over the cuts: 2411 has the near one, 2650 the far one.
  for (const c of CUTS) {
    add(THEN, c.x0, c.y - 0.35, -c.half, c.split - c.strip, c.y, c.half, `floor-then-${c.id}`, 'floor');
    add(NOW, c.split + c.strip, c.y - 0.35, -c.half, c.x1, c.y, c.half, `floor-now-${c.id}`, 'floor');
  }

  // Walls of the rooms, and the walls with a doorway between them.
  for (const r of ROOMS) {
    for (const s of [-1, 1]) both(r.x0 - 1, -5, Math.min(s * r.half, s * (r.half + 1)), r.x1 + 1, TOP, Math.max(s * r.half, s * (r.half + 1)), `${r.id}-side${s}`);
  }
  both(-1, 0, -7, 0, TOP, 7, 'west');
  both(LENGTH, -1, -7, LENGTH + 1, TOP, 7, 'east');
  for (const r of ROOMS.slice(0, -1)) {
    const x = r.x1;
    for (const s of [-1, 1]) both(x, 0, Math.min(s * DOORWAY.half, s * 14), x + 1, TOP, Math.max(s * DOORWAY.half, s * 14), `wall-${r.id}${s}`);
    both(x, DOORWAY.h, -DOORWAY.half, x + 1, TOP, DOORWAY.half, `lintel-${r.id}`);
  }

  for (const c of COVER) both(c.x - c.w / 2, 0, c.z - c.d / 2, c.x + c.w / 2, c.h, c.z + c.d / 2, c.id, 'cover');
  const p = PARAPET;
  both(p.x0, 0, p.z0, p.x1, p.h, p.z1, 'parapet', 'cover');
  for (const h of HOUSES) add(THEN, h.x0, 0, h.z0, h.x1, h.h, h.z1, `house-${h.id}`, 'wall');
  // The locker, the wheels' stands and the supply lockers are thin enough to be walked up to from every side.
  both(147.4, 0, -5.5, 149.6, 2.3, -5.05, 'survey-locker', 'wall');
  return out;
}

/** Puts them into the two worlds. Ids begin with l9-. */
export function fillWorlds(then, now) {
  for (const [era, x0, y0, z0, x1, y1, z1, id, tag, extra] of solids()) {
    const meta9 = { id: `l9-${id}`, tag, ...extra };
    if (era !== NOW) then.addBox(X(x0), y0, z0, X(x1), y1, z1, { ...meta9 });
    if (era !== THEN) now.addBox(X(x0), y0, z0, X(x1), y1, z1, { ...meta9 });
  }
}
export const leafBox = (d) => [X(d.x + 0.3), 0, -DOORWAY.half, X(d.x + 0.7), DOORWAY.h, DOORWAY.half];
export const gateBox = () => [X(GATE.x), 0, -GATE.half, X(GATE.x + 0.5), GATE.h, GATE.half];
export const hatchBox = (c) => [X(c.x0 - 0.3), c.y - 0.12, c.hatch[0], X(c.x1 + 0.3), c.y, c.hatch[1]];
export const houseBox = (h) => [X(h.x0), 0, h.z0, X(h.x1), h.h, h.z1];

const spot = (c, side) => ({ id: `l9-cv-${c.id}-${side > 0 ? 'e' : 'w'}`, x: X(c.x + side * (c.w / 2 + 0.6)), y: 0, z: c.z });
/** Behind each piece of cover, on both sides of it, for the soldiers of both eras. */
export const COVER_POINTS = all(
  COVER.filter((c) => c.x > 92).flatMap((c) => [THEN, NOW].flatMap((timeline) => [1, -1].map((s) => ({ ...spot(c, s), id: `${spot(c, s).id}-${timeline}`, timeline })))),
);

/** Where he may stand in a room, for anything that puts him somewhere. */
export function roomBounds(r) {
  return box(r.x0 + 0.4, r.x1 - 0.4, -r.half + 0.5, r.half - 0.5);
}
/** Haze lies knee deep in the underways; on the landing of the stairwell it lies on the landing. */
export const mistFloorFor = (x) => (x - ORIGIN_X < 20 ? PLATFORM_Y : 0);

/** A place on the way of the families `d` metres along it, written to `out` as { x, z }. */
export function alongColumn(d, out = { x: 0, z: 0 }) {
  let left = Math.max(0, d);
  for (let i = 1; i < COLUMN_PATH.length; i++) {
    const [a, b] = [COLUMN_PATH[i - 1], COLUMN_PATH[i]];
    const run = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (left <= run || i === COLUMN_PATH.length - 1) {
      const k = Math.min(1, left / run);
      out.x = a[0] + (b[0] - a[0]) * k;
      out.z = a[2] + (b[2] - a[2]) * k;
      return out;
    }
    left -= run;
  }
  return out;
}
export const COLUMN_LENGTH = COLUMN_PATH.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - COLUMN_PATH[i][0], p[2] - COLUMN_PATH[i][2]), 0);
/** How far along it the way passes closest to (x, z), x in world metres. */
export function distanceAlong(x, z) {
  let best = Infinity;
  let found = 0;
  const p = { x: 0, z: 0 };
  for (let d = 0; d <= COLUMN_LENGTH; d += 0.5) {
    alongColumn(d, p);
    const q = Math.hypot(p.x - x, p.z - z);
    if (q < best) {
      best = q;
      found = d;
    }
  }
  return found;
}
export const SHELTER_AT = freeze(SHELTERS.map((s) => distanceAlong(X(s.x), s.z)));
