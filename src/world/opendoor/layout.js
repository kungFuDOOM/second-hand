/**
 * Level 10, OPEN DOOR: where everything stands. Pure data, shared by the builder, the mission, the unit tests and the
 * verifier. One way east and down, 464 m: the underway mouth, three tiers of four metres each, the chamber of Dig Nine
 * (2650) and, on the same ground, the garden terraces of Merrow Riverside Park (2411). The last hundred metres are the
 * path that stays open while the button is held.
 *
 * What stands in both eras stands in the same place in both, so a shift is rarely refused. In one era only: the floors
 * over the cuts of the first tier.
 */
import meta from '../../packs/opendoor.meta.js';

export const THEN = 0;
export const NOW = 1;
export const ORIGIN_X = 7200;
/** The day in 2411. One place: the card of the mission (packs/opendoor.meta.js). */
export const THEN_DATE = meta.thenDate;
export const LENGTH = 464;
export const EAST = -Math.PI / 2; // the player's yaw that looks along +x
export const X = (x) => ORIGIN_X + x;

const freeze = Object.freeze;
const all = (list) => freeze(list.map((o) => freeze(o)));

/** West to east: half width, floor, height of the ceiling over it in 2650. Stairs fall from y to y1. */
export const ROOMS = all([
  { id: 'gathering', x0: 0, x1: 50, half: 12.6, y: 12, y1: 12, top: 7, zone: 'l10-mouth' },
  { id: 'tier1', x0: 50, x1: 126, half: 9, y: 12, y1: 12, top: 8, zone: 'l10-tier1' },
  { id: 'stair1', x0: 126, x1: 138, half: 9, y: 12, y1: 8, top: 8, zone: 'l10-tier1', stair: true },
  { id: 'tier2', x0: 138, x1: 214, half: 9, y: 8, y1: 8, top: 8, zone: 'l10-tier2' },
  { id: 'stair2', x0: 214, x1: 226, half: 9, y: 8, y1: 4, top: 8, zone: 'l10-tier2', stair: true },
  { id: 'tier3', x0: 226, x1: 322, half: 9, y: 4, y1: 4, top: 7, zone: 'l10-tier3' },
  { id: 'stair3', x0: 322, x1: 334, half: 9, y: 4, y1: 0, top: 8, zone: 'l10-tier3', stair: true },
  { id: 'chamber', x0: 334, x1: 364, half: 14, y: 0, y1: 0, top: 12, zone: 'l10-chamber' },
  { id: 'path', x0: 364, x1: 464, half: 16, y: 0, y1: 0, top: 14, zone: 'l10-path' },
]);
export const OPENDOOR_ZONES = freeze([...new Set(ROOMS.map((r) => r.zone))]);
export const roomAt = (x) => ROOMS.find((r) => x - ORIGIN_X < r.x1) ?? ROOMS[ROOMS.length - 1];
export const opendoorZoneFor = (x) => roomAt(x).zone;
export const isOpendoorX = (x) => x > ORIGIN_X - 4 && x < ORIGIN_X + LENGTH + 4;
export const STEPS_PER_STAIR = 20;
/** The floor under x: the tiers and, on the stairs, the tread. */
export function floorAt(x) {
  const r = roomAt(x);
  if (!r.stair) return r.y;
  const i = Math.max(0, Math.min(STEPS_PER_STAIR - 1, Math.floor(((x - ORIGIN_X - r.x0) / (r.x1 - r.x0)) * STEPS_PER_STAIR)));
  return r.y + ((r.y1 - r.y) * (i + 1)) / STEPS_PER_STAIR;
}

/** The service gallery along the south side of the tiers, behind a fence: the way of the four hundred. */
export const GALLERY = freeze({ x0: 50, x1: 334, z0: 9.2, z1: 12.6, fence: 3.2 });

/** Walls across the way, with an opening in the middle. `door` shuts it until its step is done. */
export const WALLS = all([
  { id: 'mouth', x: 50, half: 2.4, h: 3.6 },
  { id: 'landing', x: 213, half: 2, h: 3.4, door: true },
  { id: 'drain1', x: 258, half: 2, h: 3.4, door: true },
  { id: 'drain2', x: 290, half: 2, h: 3.4, door: true },
  { id: 'tier3', x: 321, half: 2, h: 3.4, door: true },
  { id: 'bulkhead', x: 363.2, half: 5.2, h: 6, door: true },
]);
export const DOORS = freeze(WALLS.filter((w) => w.door));
const wallFoot = (w) => roomAt(X(w.x)).y;
export const leafBox = (w) => [X(w.x + 0.2), wallFoot(w), -w.half, X(w.x + 0.6), wallFoot(w) + w.h, w.half];

/** The first tier: pads of floor and which era has them (null: both). Three metres of nothing between two of them. */
export const PADS = all([
  { id: 'west', x0: 50, x1: 62, era: null, back: freeze([60, NOW]) },
  { id: 'terrace1', x0: 65, x1: 75, era: THEN, back: freeze([67, THEN]) },
  { id: 'slab', x0: 78, x1: 88, era: NOW, back: freeze([80, NOW]) },
  { id: 'terrace2', x0: 91, x1: 101, era: THEN, back: freeze([93, THEN]) },
  { id: 'east', x0: 104, x1: 126, era: null, back: freeze([106, NOW]) },
]);
export const PIT = freeze({ x0: 62, x1: 104, floor: 7.4, fall: 10.2 });
/** The maintenance catwalk that folds down over the whole cut after three falls. */
export const CATWALK = freeze({ x0: 61, x1: 105, z0: -8.9, z1: -7 });
export const catwalkBox = () => [X(CATWALK.x0), 11.84, CATWALK.z0, X(CATWALK.x1), 12, CATWALK.z1];
/** The pad he was last over, for putting him back. */
export const padBehind = (lx) => [...PADS].reverse().find((p) => lx >= p.x0) ?? PADS[0];

/** The path through the collapse. People walk on `lane`, he holds the rest. Outside `half` the ground is not safe. */
export const PATH = freeze({ x0: 364, x1: 464, half: 5.2, lane: 2.6, laneHalf: 1.7 });
export const onRoughGround = (x, z) => x > X(PATH.x0 + 1) && Math.abs(z) > PATH.half;

const cover = (id, x, z, w, d, h = 1.15, kind = 'crate') => ({ id, x, z, w, d, h, kind });
/** In both eras: a planter, a bench or a cart in 2411, a barrier, a plinth or a spoil box in 2650. */
export const COVER = all([
  cover('t1a', 112, -4, 2.4, 1.2), cover('t1b', 119, 3.6, 2.4, 1.2, 1.15, 'planter'),
  cover('t2a', 144, 0, 1.2, 3.6, 1.15, 'planter'), cover('t2b', 151, -5.4, 1.2, 3), cover('t2c', 151, 5.2, 1.2, 3, 1.15, 'cart'),
  cover('t2d', 162, 0.4, 1.4, 3.2), cover('t2e', 172, -5.6, 1.2, 3, 1.15, 'cart'), cover('t2f', 172, 5.4, 1.2, 3, 1.15, 'planter'),
  cover('t2g', 184, 0, 1.2, 3.6), cover('t2h', 196, -5, 1.2, 3.2, 1.15, 'planter'), cover('t2i', 196, 5, 1.2, 3.2), cover('t2j', 205, 0, 1.2, 3, 1.15, 'cart'),
  cover('t3a', 235, -4.6, 1.2, 3), cover('t3b', 242, 3.6, 1.2, 3.2, 1.15, 'planter'), cover('t3c', 251, -3, 1.2, 3),
  cover('t3d', 266, 4, 1.2, 3.2, 1.15, 'cart'), cover('t3e', 273, -3.6, 1.2, 3.2), cover('t3f', 282, 2.6, 1.2, 3, 1.15, 'planter'),
  cover('t3g', 298, -4.6, 1.2, 3), cover('t3h', 305, 3.4, 1.2, 3.2, 1.15, 'cart'), cover('t3i', 313, -3, 1.2, 3),
  // On the path, on his side of it.
  cover('p1', 374, -3.4, 2.4, 1.1), cover('p2', 390, -3.6, 2.4, 1.1, 1.15, 'planter'), cover('p3', 407, -3.4, 2.4, 1.1), cover('p4', 424, -3.6, 2.4, 1.1, 1.15, 'cart'), cover('p5', 442, -3.4, 2.4, 1.1),
  // Off it: what the company stands behind.
  cover('n1', 381, -9.4, 3, 1.2), cover('n2', 399, -10, 3, 1.2, 1.15, 'planter'), cover('n3', 417, -9.4, 3, 1.2), cover('n4', 436, -10, 3, 1.2, 1.15, 'cart'),
  cover('s1', 385, 9.4, 3, 1.2, 1.15, 'planter'), cover('s2', 404, 10, 3, 1.2), cover('s3', 422, 9.4, 3, 1.2, 1.15, 'cart'), cover('s4', 441, 10, 3, 1.2),
]);

/** The mount the Palisade-60 comes off, and the lockers: two per era in the chamber, one on every landing before it. */
export const GUN = freeze({ id: 'l10-palisade', x: X(168), y: 8, z: -2.6, reach: 2.2 });
const cache = (id, x, z, timeline, serves = null) => ({ id, x: X(x), y: roomAt(X(x)).y, z, timeline, serves });
export const CACHES = all([
  cache('tier1', 122, -8.3, NOW), cache('landing', 141, -8.3, NOW), cache('terrace', 141, 8.1, THEN),
  cache('drains', 229, -8.3, NOW), cache('gardens', 294, 8.1, THEN), cache('drains2', 294, -8.3, NOW),
  cache('dig1', 346, -13.2, NOW, 'chamber'), cache('dig2', 357, -13.2, NOW, 'chamber'), cache('park1', 346, 13.2, THEN, 'chamber'), cache('park2', 357, 13.2, THEN, 'chamber'),
  // The same lockers carried to the edge of the path, so that holding it never runs dry.
  cache('path1', 383, -4.6, NOW, 'path'), cache('path2', 415, -4.6, THEN, 'path'), cache('path3', 433, -4.6, NOW, 'path'),
]);
export const ARMOR = all([
  { id: 'l10-armor-1', x: X(121), y: 12, z: 7.6, timeline: THEN },
  { id: 'l10-armor-2', x: X(143), y: 8, z: -7.6, timeline: NOW },
  { id: 'l10-armor-3', x: X(262), y: 4, z: 7.6, timeline: THEN },
  { id: 'l10-armor-4', x: X(340), y: 0, z: -12, timeline: NOW },
  { id: 'l10-armor-5', x: X(340), y: 0, z: -9, timeline: NOW },
]);

const at = (x, z = 0, yaw = EAST, pitch = 0) => freeze({ x: X(x), y: roomAt(X(x)).y, z, yaw, pitch });
/** Where each step begins when it is loaded. */
export const SPAWNS = freeze({
  gathering: at(41, 4.6, Math.PI / 2), tier_one: at(53), tier_two: at(139.4), tier_three: at(227.4), chamber: at(337),
  hold_line: at(368, -2.4), garrick_one: at(398, -2.4), garrick_two: at(398, -2.4), last_family: at(376, -2.4), let_go: at(380, -2.4), dead_click: at(420, -2.4),
});
/** Where 2411 takes him when nothing nearer is free. */
export const SAFE_LAWN = at(420, -2.4);

/** Park gates that Ines opens in 2411. In 2650 what stood in the way behind them goes as well. */
export const GATES = all([
  { id: 'drain1', x: 258, ines: freeze([X(255.6), -3.6]) },
  { id: 'drain2', x: 290, ines: freeze([X(287.6), -3.6]) },
]);
export const LOUDSPEAKER = freeze({ x: X(156), y: 13, z: -8.4 });
/** By the park gate, in passing. */
export const NOTICE = freeze({ x: X(361.4), y: 1.9, z: -8.6, text: freeze(['STORM ALDER: WARNING IN FORCE', 'GATE 4: REFIT POSTPONED']) });

/** The way down of the four hundred: the folded queue at the mouth, then the gallery, to the foot of the last stairs. */
export const DESCENT_PATH = freeze([
  [4, 12, -10], [44, 12, -10], [45, 12, -5.5], [4, 12, -5], [3.4, 12, -0.6], [34, 12, 0], [44, 12, 8.6], [52, 12, 10.9], [126, 12, 10.9], [138, 8, 10.9], [214, 8, 10.9], [226, 4, 10.9], [322, 4, 10.9], [334, 0, 10.9], [350, 0, 10], [360, 0, 3],
].map(([x, y, z]) => freeze([X(x), y, z])));
/** And across: down the last stairs, over the path, and out on the grass. */
export const CROSSING_PATH = freeze([
  [226, 4, 10.9], [322, 4, 10.9], [334, 0, 10.9], [345, 0, 9.4], [357, 0, 2.6], [462, 0, 2.6], [480, 0, 12], [478, 0, 30], [440, 0, 38], [400, 0, 42], [360, 0, 44], [330, 0, 52],
].map(([x, y, z]) => freeze([X(x), y, z])));
export const LAST_PATH = freeze([[336, 0, 10.9], [345, 0, 9.4], [357, 0, 2.6], [462, 0, 2.6], [482, 0, 12]].map(([x, y, z]) => freeze([X(x), y, z])));
export const pathLength = (path) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - path[i][0], p[2] - path[i][2]), 0);

/**
 * Every solid that never moves as [era or null for both, x0, y0, z0, x1, y1, z1, id, tag], x local. Doors and the catwalk
 * are added and removed by the level.
 */
export function solids() {
  const out = [];
  const add = (era, x0, y0, z0, x1, y1, z1, id, tag = 'wall') => out.push([era, x0, y0, z0, x1, y1, z1, id, tag]);
  const both = (...a) => add(null, ...a);
  const TOP = 26;
  const G = GALLERY;
  for (const r of ROOMS) {
    if (r.stair) {
      const run = (r.x1 - r.x0) / STEPS_PER_STAIR;
      for (let i = 0; i < STEPS_PER_STAIR; i++) both(r.x0 + i * run, r.y1 - 3, -r.half - 1, r.x0 + (i + 1) * run, r.y + ((r.y1 - r.y) * (i + 1)) / STEPS_PER_STAIR, G.z1 + 1, `${r.id}-${i}`, 'floor');
    } else if (r.id === 'tier1') {
      for (const p of PADS) add(p.era, p.x0, p.era === null ? 4 : 11.5, -r.half - 1, p.x1, 12, p.era === null ? G.z1 + 1 : G.z0, `pad-${p.id}`, 'floor');
      both(PIT.x0, 4, -r.half - 1, PIT.x1, PIT.floor, G.z0, 'pit', 'floor');
      both(PIT.x0, 4, G.z0, PIT.x1, 12, G.z1 + 1, 'gallery-deck', 'floor');
    } else both(r.x0 - (r.id === 'gathering' ? 1 : 0), r.y - 4, -r.half - 1, r.x1 + (r.id === 'path' ? 1 : 0), r.y, Math.max(r.half, G.z1) + 1, `floor-${r.id}`, 'floor');
    const foot = Math.min(r.y, r.y1) - 5;
    both(r.x0, foot, -r.half - 1, r.x1, TOP, -r.half, `${r.id}-north`);
    const tier = r.half === 9;
    if (tier) both(r.x0, foot + 1, r.half, r.x1, TOP, G.z0, `${r.id}-fence`, 'fence');
    both(r.x0, foot, tier ? G.z1 : r.half, r.x1, TOP, (tier ? G.z1 : r.half) + 1, `${r.id}-south`);
  }
  both(-1, 10, -14, 0, TOP, 14, 'west');
  both(LENGTH, -1, -17, LENGTH + 1, TOP, 17, 'east');
  for (const x of [G.x0, G.x1]) both(x - 0.2, -1, G.z0 - 0.2, x, TOP, G.z1 + 0.4, `gallery-end-${x}`);
  both(G.x1 - 0.5, -1, -15, G.x1, TOP, -9, 'chamber-west');
  both(PATH.x0 - 0.5, -1, -17, PATH.x0, TOP, -14, 'path-west-n');
  both(PATH.x0 - 0.5, -1, 14, PATH.x0, TOP, 17, 'path-west-s');
  for (const w of WALLS) {
    const y = wallFoot(w);
    const r = roomAt(X(w.x));
    for (const s of [-1, 1]) both(w.x, y, Math.min(s * w.half, s * r.half), w.x + 0.8, TOP, Math.max(s * w.half, s * r.half), `wall-${w.id}${s}`);
    both(w.x, y + w.h, -w.half, w.x + 0.8, TOP, w.half, `lintel-${w.id}`);
  }
  for (const c of COVER) {
    const y = roomAt(X(c.x)).y;
    both(c.x - c.w / 2, y, c.z - c.d / 2, c.x + c.w / 2, y + c.h, c.z + c.d / 2, c.id, 'cover');
  }
  return out;
}
/** Puts them into the two worlds. Ids begin with l10-. */
export function fillWorlds(then, now) {
  for (const [era, x0, y0, z0, x1, y1, z1, id, tag] of solids()) {
    if (era !== NOW) then.addBox(X(x0), y0, z0, X(x1), y1, z1, { id: `l10-${id}`, tag });
    if (era !== THEN) now.addBox(X(x0), y0, z0, X(x1), y1, z1, { id: `l10-${id}`, tag });
  }
}

/** Behind each piece of cover, for the soldiers of both eras: along x on the tiers, across it beside the path. */
export const COVER_POINTS = all(COVER.filter((c) => c.x > 140).flatMap((c) => [THEN, NOW].flatMap((timeline) => [1, -1].map((s) => {
  const across = c.w > c.d;
  return { id: `l10-cv-${c.id}-${s}-${timeline}`, x: X(c.x + (across ? 0 : s * (c.w / 2 + 0.6))), y: roomAt(X(c.x)).y, z: c.z + (across ? s * (c.d / 2 + 0.6) : 0), timeline };
}))));
/** Where he may stand in a room, for anything that puts him somewhere. */
export const roomBounds = (r) => freeze({ minX: X(r.x0 + 1.2), maxX: X(r.x1 - 1.2), minZ: -r.half + 0.6, maxZ: r.half - 0.6 });
