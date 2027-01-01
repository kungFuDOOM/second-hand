/**
 * Level 8, GARRICK: where everything stands. Pure data, shared by the builder, the mission, the lights, the scenes, the
 * unit tests and the verifier. Local x runs east from the origin, z 0 is the middle, one floor level at y 0.
 *
 * 2650 is a string of rooms: command post (0 to 45), a cut gantry over the Dig (45 to 95), the LONGCASE workshop
 * (95 to 140), the rig stores on two floors (140 to 185), the head of the Dig (185 to 215), the pilot's room (215 to 250).
 * 2411 is one long park on the same ground: embankment path, boathouse, service yard, lawn.
 * The tether only ever gives four seconds of it, so every crossing the way on needs is short (CROSSINGS).
 */
export const ORIGIN_X = 6400;
export const THEN = 0;
export const NOW = 1;
export const EAST = -Math.PI / 2;
export const WEST = Math.PI / 2;
export const NORTH = 0;
export const SOUTH = Math.PI;
/** One date for every sign, board and card of the level. */
export const DATE = Object.freeze({ then: '9 OCTOBER 2411', now: '9 OCTOBER 2650', clock: '9 OCT 2411' });

const X = (x) => ORIGIN_X + x;
const freeze = Object.freeze;

/** Rooms of 2650: inner size and ceiling. */
const room = (id, x0, x1, halfZ, h) => freeze({ id, minX: X(x0), maxX: X(x1), minZ: -halfZ, maxZ: halfZ, h });
export const ROOMS = freeze({
  post: room('post', 0, 45, 11, 4.6),
  gallery: room('gallery', 45, 95, 30, 12),
  workshop: room('workshop', 95, 140, 13, 6.6),
  stores: room('stores', 140, 185, 13, 7.4),
  standoff: room('standoff', 185, 215, 13, 9),
  hall: room('hall', 215, 228, 2, 3.2),
  log: room('log', 228, 250, 7, 3.6),
});
export const PIT_Y = -20;
/** Lower than this he has gone over the edge. */
export const FALL_LIMIT = -5;
export const MEZZ = freeze({ minX: X(150), maxX: X(180), minZ: -13, maxZ: -5.5, y: 3.2 });
export const STAIRS = freeze({ minX: X(144), maxX: X(150), minZ: -9.2, maxZ: -6.6, steps: 10 });
/** The park of 2411, edge to edge. */
export const PARK = freeze({ minX: X(-3), maxX: X(252), minZ: -15, maxZ: 14.5 });

const box = (timeline, id, x0, x1, y0, y1, z0, z1, mat, extra = {}) =>
  freeze({ id, timeline, minX: X(x0), maxX: X(x1), minY: y0, maxY: y1, minZ: z0, maxZ: z1, mat, tag: 'wall', ...extra });
const now = (...a) => box(NOW, ...a);
const then = (...a) => box(THEN, ...a);
const floor = (id, x0, x1, z0, z1, mat, y = 0, t = 0.5) => now(id, x0, x1, y - t, y, z0, z1, mat, { tag: 'floor' });
/** A wall across the level at x, with openings [z0, z1, height]. */
const across = (make, id, x, h, half, mat, openings = [], t = 0.5, y0 = 0) => {
  const out = [];
  let z = -half;
  openings.forEach(([a, b, top], i) => {
    out.push(make(`${id}-${i}`, x, x + t, y0, h, z, a, mat));
    if (top < h) out.push(make(`${id}-${i}-lintel`, x, x + t, top, h, a, b, mat));
    z = b;
  });
  out.push(make(`${id}-end`, x, x + t, y0, h, z, half, mat));
  return out;
};
const sides = (id, x0, x1, h, half, mat, t = 0.5) => [
  now(`${id}-north`, x0, x1, 0, h, -half - t, -half, mat),
  now(`${id}-south`, x0, x1, 0, h, half, half + t, mat),
];
const rail = (id, x0, x1, z0, z1, y = 0) => now(id, x0, x1, y, y + 1.1, z0, z1, 'rail', { tag: 'rail', seeThrough: true });

export const SOLIDS = freeze([
  // --- Command post ------------------------------------------------------------------------------------------------
  floor('post-floor', -0.5, 45, -11, 11, 'deck'),
  now('post-west', -0.5, 0, 0, 4.6, -11.5, 11.5, 'wall'),
  ...sides('post', 0, 45, 4.6, 11, 'wall'),
  ...across(now, 'post-east', 45, 12, 30, 'wall', [[-1.5, 1.5, 3]]),
  now('post-row-a', 11, 15, 0, 1.05, -2.2, -0.9, 'desk', { cover: true }),
  now('post-row-b', 19, 23, 0, 1.05, -2.2, -0.9, 'desk', { cover: true }),
  now('post-plot', 27.6, 31.4, 0, 0.95, 3.2, 5.6, 'desk'),
  now('post-desk', 5, 7.4, 0, 0.85, 4.4, 5.8, 'timber'),
  now('post-list', 35.4, 36.4, 0, 1.3, -8.9, -7.3, 'desk'),
  // --- Gantry over the Dig --------------------------------------------------------------------------------------------
  floor('deck-a', 45, 56, -5, 5, 'grate', 0, 0.3),
  floor('deck-b', 64, 75, -5, 5, 'grate', 0, 0.3),
  floor('deck-c', 80, 95, 3, 12, 'grate', 0, 0.3),
  rail('rail-a-n', 45.5, 56, -5.08, -4.96), rail('rail-a-s', 45.5, 56, 4.96, 5.08),
  rail('rail-b-n', 64, 75, -5.08, -4.96), rail('rail-b-s', 64, 75, 4.96, 5.08),
  rail('rail-c-n', 82.4, 95, 2.92, 3.04), rail('rail-c-s', 80, 95, 11.96, 12.08),
  ...across(now, 'work-west', 95, 12, 30, 'wall', [[6, 9, 3]]),
  // --- Tether workshop --------------------------------------------------------------------------------------------------
  floor('halls-floor', 95, 215, -13, 13, 'deck'),
  ...sides('work', 95, 140, 6.6, 13, 'wall'),
  ...across(now, 'work-mid', 118, 6.6, 13, 'wall', [[-9, -6, 3], [4, 8, 3.4]]),
  now('barred', 118.1, 118.4, 0, 3, -9, -6, 'barred', { tag: 'door' }),
  now('bench-1', 101, 104, 0, 1.1, -4, -2.6, 'bench', { cover: true }),
  now('bench-2', 105, 108, 0, 1.1, 5, 6.4, 'bench', { cover: true }),
  now('bench-3', 110.6, 113.6, 0, 1.1, 0, 1.4, 'bench', { cover: true }),
  now('bench-4', 103, 106, 0, 1.1, -11.4, -10, 'bench', { cover: true }),
  now('bench-5', 123, 126, 0, 1.1, -3.6, -2.2, 'bench', { cover: true }),
  now('bench-6', 124, 127, 0, 1.1, 3, 4.4, 'bench', { cover: true }),
  now('bench-7', 131, 134, 0, 1.1, -0.7, 0.7, 'bench', { cover: true }),
  ...across(now, 'stores-west', 140, 7.4, 13, 'wall', [[-2, 2, 3.2]]),
  // --- Rig stores -------------------------------------------------------------------------------------------------------
  ...sides('stores', 140.5, 185, 7.4, 13, 'wall'),
  now('mezz', 150, 180, 2.95, 3.2, -13, -5.5, 'grate', { tag: 'floor' }),
  rail('rail-mezz-s', 150, 180, -5.56, -5.44, 3.2),
  rail('rail-mezz-e', 179.94, 180.06, -13, -5.5, 3.2),
  rail('rail-mezz-w1', 149.94, 150.06, -13, -9.2, 3.2), rail('rail-mezz-w2', 149.94, 150.06, -6.6, -5.5, 3.2),
  ...Array.from({ length: 10 }, (_, i) => now(`step-${i}`, 144 + i * 0.6, 150, i * 0.32, (i + 1) * 0.32, -9.2, -6.6, 'stair', { tag: 'floor' })),
  ...[155, 162.5, 170, 177.5].map((x, i) => now(`mezz-post-${i}`, x - 0.15, x + 0.15, 0, 2.95, -5.9, -5.6, 'steel')),
  now('crate-1', 148, 151, 0, 1.15, 1, 2.2, 'crate', { cover: true }),
  now('crate-2', 155, 158, 0, 1.15, -2.2, -1, 'crate', { cover: true }),
  now('crate-3', 162, 165, 0, 1.15, 5, 6.2, 'crate', { cover: true }),
  now('crate-4', 166.5, 169.5, 0, 1.15, -2, -0.8, 'crate', { cover: true }),
  now('crate-5', 173.4, 176.4, 0, 1.15, 0.6, 1.8, 'crate', { cover: true }),
  now('shelf-1', 152, 160, 0, 2.8, 11.4, 12.8, 'shelf'),
  now('shelf-2', 165, 176, 0, 2.8, 11.4, 12.8, 'shelf'),
  now('stand-mezz', 171.4, 172.6, 3.2, 4.1, -12.6, -11.8, 'crate'),
  now('stand-floor', 179, 180, 0, 0.9, 5.4, 6.6, 'crate'),
  ...across(now, 'head-west', 185, 9, 13, 'wall', [[-2, 2, 3.2]]),
  // --- Head of the Dig -----------------------------------------------------------------------------------------------------
  now('head-south', 185.5, 215, 0, 9, 13, 13.5, 'wall'),
  now('head-north-a', 185.5, 198, 0, 9, -13.5, -13, 'wall'),
  now('head-north-b', 201, 215, 0, 9, -13.5, -13, 'wall'),
  now('head-north-lintel', 198, 201, 3, 9, -13.5, -13, 'wall'),
  floor('side-floor', 198, 207, -17, -13, 'deck'),
  now('side-west', 197.5, 198, 0, 3, -17, -13.5, 'wall'),
  now('side-north', 197.5, 207.5, 0, 3, -17.5, -17, 'wall'),
  now('side-south', 201, 207.5, 0, 3, -14, -13.5, 'wall'),
  now('side-east', 207, 207.5, 0, 3, -17, -14, 'barred', { tag: 'door' }),
  now('block-1', 192, 195, 0, 1.15, -4.2, -3, 'crate', { cover: true }),
  now('block-2', 193, 196, 0, 1.15, 4, 5.2, 'crate', { cover: true }),
  now('block-3', 202, 205, 0, 1.15, -1.2, 0, 'crate', { cover: true }),
  now('block-4', 201, 204, 0, 1.15, 6.6, 7.8, 'crate', { cover: true }),
  now('headframe', 208.6, 212.6, 0, 5, -12, -8, 'steel'),
  ...across(now, 'log-west', 215, 9, 13, 'wall', [[-1.5, 1.5, 2.8]]),
  // --- Pilot's room ----------------------------------------------------------------------------------------------------------
  floor('log-floor', 215, 250.5, -7, 7, 'deck'),
  ...sides('hall', 215.5, 228, 3.2, 2, 'wall'),
  ...across(now, 'room-west', 228, 3.6, 7, 'wall', [[-1, 1, 2.6]]),
  ...sides('log', 228, 250, 3.6, 7, 'wall'),
  now('room-east', 250, 250.5, 0, 3.6, -7.5, 7.5, 'wall'),
  now('console', 243.4, 244.8, 0, 1.0, -2, 2, 'desk'),
  now('chair', 241.4, 242.1, 0, 0.5, 1.7, 2.4, 'timber'),
  now('bunk', 231, 233.2, 0, 0.55, -6.9, -5.8, 'timber'),
  now('lockers', 238, 240.4, 0, 2, 6.2, 6.9, 'steel'),

  // ============================================ 2411 ============================================
  then('lawn', -6, 256, -0.6, 0, -34, 34, 'grass', { tag: 'floor' }),
  then('hedge-north', -4, 253, 0, 3.4, -16, -15, 'hedge'),
  then('parapet', -4, 253, 0, 1, 14.5, 15, 'stone', { top: 4 }),
  then('hedge-west', -4, -3, 0, 3.4, -15, 14.5, 'hedge'),
  then('hedge-east', 252, 253, 0, 3.4, -15, 14.5, 'hedge'),
  then('yard-wall-n', 76, 76.5, 0, 2.6, -15, -3, 'brick'),
  then('yard-wall-s', 76, 76.5, 0, 2.6, 0, 14.5, 'brick'),
  then('boat-west', 95, 95.5, 0, 5, -15, 14.5, 'brick'),
  then('boat-mid-n', 118, 118.5, 0, 5, -15, -9.6, 'brick'),
  then('boat-mid-s', 118, 118.5, 0, 5, -5.4, 14.5, 'brick'),
  then('boat-lintel', 118, 118.5, 3.4, 5, -9.6, -5.4, 'brick'),
  then('boat-east', 140, 140.5, 0, 5, -15, 14.5, 'brick'),
  then('yard-east', 185, 185.5, 0, 2.8, -15, 14.5, 'brick', { top: 5 }),
  then('garden-east', 215, 216, 0, 3.4, -15, 14.5, 'hedge'),
  then('boat-1', 101, 107, 0, 1.3, -2.6, -0.8, 'boat'),
  then('boat-2', 127, 133, 0, 1.3, 2.4, 4.2, 'boat'),
  then('kiosk', 24, 27, 0, 2.7, -14, -11.4, 'timber'),
  then('bench-park', 196, 198, 0, 0.5, 10.4, 11, 'timber'),
  then('barrels', 160, 162, 0, 1.1, 8, 9.4, 'timber'),
]);

/** Doors that the mission opens. They go up into the lintel. Closed they are solid. */
const gate = (id, x, half, h) => freeze({ id, x: X(x), minX: X(x + 0.1), maxX: X(x + 0.4), minZ: -half, maxZ: half, h });
export const GATES = freeze([gate('post', 45, 1.5, 3), gate('stores', 140, 2, 3.2), gate('standoff', 185, 2, 3.2), gate('log', 215, 1.5, 2.8)]);

/** The ways through 2411 that the level needs: a corner at every turn, all on foot. */
const way = (id, step, ...points) => freeze({ id, step, points: freeze(points.map(([x, z]) => freeze({ x: X(x), z }))) });
export const CROSSINGS = freeze([
  way('gap', 'gallery', [55.3, 0], [64.9, 0]),
  way('turn', 'gallery', [74.3, -1.5], [77.2, -1.5], [81, 4.2]),
  way('flank', 'workshop', [116.6, -7.5], [120.2, -7.5]),
]);
export const WALK_SPEED = 4.6;
export const crossingLength = (c) => c.points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - c.points[i].x, p.z - c.points[i].z), 0);

const spawn = (x, y, z, yaw) => freeze({ x: X(x), y, z, yaw, pitch: 0 });
export const SPAWNS = freeze({
  post: spawn(17, 0, -5.4, NORTH),
  gallery: spawn(47.6, 0, 0, EAST),
  workshop: spawn(92.6, 0, 7.5, EAST),
  stores: spawn(142, 0, 0, EAST),
  standoff: spawn(187, 0, 0, EAST),
  log: spawn(217.4, 0, 0, EAST),
});

const spot = (id, x, y, z, reach = 1.9) => freeze({ id, x: X(x), y, z, reach });
export const TERMINAL = spot('list', 34.4, 0, -8.1);
export const RIGS = freeze([spot('shelf', 156, 0, 10.2), spot('mezzanine', 172, 3.2, -10.9), spot('bench', 178, 0, 6)]);
export const CONSOLE = spot('console', 242.3, 0, 0, 2);
/** Supply lockers, all in 2650 and against a wall; `face` is the way their doors look (z). */
const cache = (id, x, z, face) => freeze({ id, timeline: NOW, x: X(x), y: 0, z, face });
export const CACHES = freeze([cache('workshop', 98, 12.2, -1), cache('stores', 143.4, 12.2, -1), cache('standoff', 189, 12.2, -1)]);

/** Where the people stand who are not soldiers. */
export const HART = freeze({ x: X(21), y: 0, z: 9.6 });
export const BRANDT = freeze({ x: X(13), y: 0, z: -3.0 });
export const ROWAN = freeze({ x: X(208), y: 0, z: 2.4 });
export const ROWAN_EXIT = freeze([[X(199.5), -11.6], [X(199.5), -15.4], [X(205.6), -15.4]].map(freeze));

export const TRIGGERS = freeze({ gallery: X(46.4), workshop: X(96.6), stores: X(141.2), standoff: X(186.4), postDoor: X(41) });

export const COVER = freeze(SOLIDS.filter((s) => s.cover && s.minX > X(95)));
export const COVER_POINTS = freeze(COVER.flatMap((c) => [[c.minX - 0.75, 'w'], [c.maxX + 0.75, 'e']].map(([x, k]) => freeze({ id: `l8-cp-${c.id}-${k}`, timeline: NOW, x, y: 0, z: (c.minZ + c.maxZ) / 2 }))));
export const ARMOR = freeze([
  freeze({ id: 'l8-armor-workshop', timeline: NOW, x: X(137.6), y: 0, z: -11.4 }),
  freeze({ id: 'l8-armor-stores', timeline: NOW, x: X(182.6), y: 0, z: -11.4 }),
]);

export const GARRICK_ZONES = freeze(['l8-post', 'l8-gallery', 'l8-workshop', 'l8-stores', 'l8-standoff', 'l8-log']);
export function garrickZoneFor(x) {
  const lx = x - ORIGIN_X;
  if (lx < 45) return 'l8-post';
  if (lx < 95) return 'l8-gallery';
  if (lx < 140) return 'l8-workshop';
  if (lx < 185) return 'l8-stores';
  return lx < 215 ? 'l8-standoff' : 'l8-log';
}
export const isGarrickX = (x) => x > ORIGIN_X - 10 && x < ORIGIN_X + 260;
export const mistFloorFor = () => 0;

/** Every solid of one era into a CollisionWorld, closed gates left to whoever moves them. */
export function addSolids(world, timeline) {
  for (const s of SOLIDS) {
    if (s.timeline !== timeline) continue;
    world.addBox(s.minX, s.minY, s.minZ, s.maxX, s.top ?? s.maxY, s.maxZ, { id: `l8-${s.id}`, tag: s.tag, seeThrough: Boolean(s.seeThrough || s.top) });
  }
  return world;
}
