/**
 * Level 5, RECOVERY: the plan. Pure data (no three.js), shared by the level builder, the lighting, the mission,
 * the debug hook and the unit tests.
 *
 * Runs east along +X from ORIGIN_X on one level, with galleries over the two big rooms. 2650 is the ASF's
 * Containment and Triage Wing, 2411 the Merrow Civic Archive and Clinic that was gutted to make it:
 *   intake  x   0..34   airlock, lockdown bulkhead, arms cage      | clinic reception, glass partition
 *   cells   x  34..74   holding cells and a riot barricade         | archive atrium, reading desks
 *   decon   x  74..104  two lanes, a bulkhead and a steam curtain  | treatment rooms, a crate stack, the vault
 *   core    x 104..140  containment vessel in its trench           | records rotunda
 *   lift    x 140..146  the Transit Spine elevator
 * What is shut in one era is open in the other, so every lock on the way is passed by shifting.
 */

export const ORIGIN_X = 1600;
const X = (x) => ORIGIN_X + x;
const THEN = 0;
const NOW = 1;

export const DOOR_HALF = 1.6;
export const DOOR_H = 3.4;
export const GALLERY_Y = 4.2; // archive galleries and cellblock catwalks
export const TRENCH_Y = -6; // the bottom of the core trench, never stood on

const room = (minX, maxX, halfZ, height) => Object.freeze({ minX: X(minX), maxX: X(maxX), halfZ, floorY: 0, height });
/** `height` is the world height of the ceiling. */
export const INTAKE = room(0, 34, 8, 8.5);
export const CELLS = room(34.6, 74, 15, 14);
export const DECON = room(74.6, 104, 10, 9);
export const CORE = room(104.6, 140, 16, 17);
export const LIFT = room(140.6, 146, 2.6, 3.8);

/** The open trench round the vessel (2650 only), and the vessel standing in it. */
export const TRENCH = Object.freeze({ minX: X(118), maxX: X(128), halfZ: 6 });
export const VESSEL = Object.freeze({ x: X(123), z: 0, half: 2.4 });

// ---------------------------------------------------------------------------------------------
// Walls that stand in one era only: this is what the shift gets Holt past.
// { id, timeline, minX, maxX, minZ, maxZ, h, kind }
// ---------------------------------------------------------------------------------------------
const wall = (id, timeline, x0, x1, z0, z1, h, kind) => Object.freeze({ id, timeline, minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, h, kind });
export const BLOCKS = Object.freeze([
  // Intake: the lockdown bulkhead (2650), then the archive shutter (2411).
  wall('intake-bulkhead', NOW, 17.0, 18.0, -8, 8, 8.5, 'bulkhead'),
  wall('intake-glass-n', THEN, 17.3, 17.5, -8, -1.5, 3.4, 'glass'),
  wall('intake-glass-s', THEN, 17.3, 17.5, 1.5, 8, 3.4, 'glass'),
  wall('intake-shutter', THEN, 26.4, 26.8, -8, 8, 8.5, 'shutter'),
  // Cells: the riot barricade leaves the middle open; the archive's glass closes the middle and leaves the sides.
  wall('riot-n', NOW, 55.4, 56.2, -11.2, -2.6, 2.7, 'riot'),
  wall('riot-s', NOW, 55.4, 56.2, 2.6, 11.2, 2.7, 'riot'),
  wall('reading-glass', THEN, 55.7, 55.9, -5.0, 5.0, 3.0, 'glass'),
  // Decon: north lane shut in 2650, south lane shut in 2411.
  wall('decon-bulkhead', NOW, 82.6, 83.6, -10, -0.5, 9, 'bulkhead'),
  wall('decon-glass-n', THEN, 83.0, 83.2, -10, -6.6, 3.4, 'glass'),
  wall('decon-glass-m', THEN, 83.0, 83.2, -3.8, -0.5, 3.4, 'glass'),
  wall('decon-crates', THEN, 80.8, 82.6, 0.5, 10, 3.6, 'crates'),
  wall('decon-vault', THEN, 94.0, 94.6, -10, 10, 9, 'vault'),
  // The wall between the lanes. In 2650 it stops short, so the lanes meet before the lock.
  wall('decon-spine-n', NOW, 79, 91, -0.5, 0.5, 9, 'spine'),
  wall('decon-spine-t', THEN, 79, 94, -0.5, 0.5, 9, 'spine'),
]);

// ---------------------------------------------------------------------------------------------
// Floors: { id, timeline, minX, maxX, minZ, maxZ, y, kind }. The top surface is at y.
// ---------------------------------------------------------------------------------------------
const slab = (id, timeline, x0, x1, z0, z1, y, kind) => Object.freeze({ id, timeline, minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, y, kind });
const both = (id, x0, x1, z0, z1) => [slab(`${id}-t`, THEN, x0, x1, z0, z1, 0, 'terrazzo'), slab(`${id}-n`, NOW, x0, x1, z0, z1, 0, 'deck')];
export const FLOORS = Object.freeze([
  ...both('intake', -0.6, 34.3, -8.6, 8.6),
  ...both('cells', 34.3, 74.3, -15.6, 15.6),
  ...both('decon', 74.3, 104.3, -10.6, 10.6),
  slab('core-t', THEN, 104.3, 140.3, -16.6, 16.6, 0, 'terrazzo'),
  slab('core-w', NOW, 104.3, 118, -16.6, 16.6, 0, 'deck'),
  slab('core-e', NOW, 128, 140.3, -16.6, 16.6, 0, 'deck'),
  slab('core-n', NOW, 118, 128, -16.6, -6, 0, 'deck'),
  slab('core-s', NOW, 118, 128, 6, 16.6, 0, 'deck'),
  slab('service-n', NOW, 129.8, 134.2, -21, -16.6, 0, 'deck'),
  slab('service-s', NOW, 129.8, 134.2, 16.6, 21, 0, 'deck'),
  ...both('lift', 140.3, 146, -2.6, 2.6),
  // Galleries. Each era has them, but each has its own stair.
  slab('cells-gal-n-t', THEN, 36, 74, -15, -11.2, GALLERY_Y, 'gallery'),
  slab('cells-gal-s-t', THEN, 36, 74, 11.2, 15, GALLERY_Y, 'gallery'),
  slab('cells-gal-n-n', NOW, 45, 74, -15, -11.2, GALLERY_Y, 'grate'),
  slab('cells-gal-s-n', NOW, 47, 74, 11.2, 15, GALLERY_Y, 'grate'),
  slab('cells-land-t', THEN, 45, 47.6, -11.2, -9, GALLERY_Y, 'gallery'),
  slab('cells-land-n', NOW, 47, 49.6, 9, 11.2, GALLERY_Y, 'grate'),
  slab('core-gal-n-t', THEN, 108, 139.4, -16, -12.4, GALLERY_Y, 'gallery'),
  slab('core-gal-s-t', THEN, 108, 139.4, 12.4, 16, GALLERY_Y, 'gallery'),
  slab('core-gal-n-n', NOW, 112, 129.4, -16, -12.4, GALLERY_Y, 'grate'),
  slab('core-gal-s-n', NOW, 112, 129.4, 12.4, 16, GALLERY_Y, 'grate'),
  slab('core-land-t', THEN, 116, 118.6, 10.2, 12.4, GALLERY_Y, 'gallery'),
]);

/** Stairs climb along x from `from` to `to`, `lo..hi` in z. */
const stair = (id, timeline, from, to, lo, hi, kind) => Object.freeze({ id, timeline, from: X(from), to: X(to), lo, hi, y0: 0, y1: GALLERY_Y, steps: 14, kind });
export const STAIRS = Object.freeze([
  stair('archive', THEN, 37, 45, -11.2, -9, 'gallery'),
  stair('cellblock', NOW, 39, 47, 9, 11.2, 'grate'),
  stair('rotunda', THEN, 108, 116, 10.2, 12.4, 'gallery'),
]);
/** The boxes of one stair: solid treads, thin enough to walk under. */
export function stairSteps(s) {
  const run = (s.to - s.from) / s.steps;
  return Array.from({ length: s.steps }, (_, i) => ({ minX: s.from + i * run, maxX: s.from + (i + 1) * run, minZ: s.lo, maxZ: s.hi, y: s.y0 + ((i + 1) * (s.y1 - s.y0)) / s.steps }));
}
/** Railings on the open side of the galleries: { id, timeline, x0, x1, z }. Gaps are places to drop down. */
const lip = (id, timeline, x0, x1, z) => Object.freeze({ id, timeline, x0: X(x0), x1: X(x1), z });
export const RAILS = Object.freeze([
  lip('cgn-t1', THEN, 36, 45, -11.2), lip('cgn-t2', THEN, 47.6, 66, -11.2), lip('cgn-t3', THEN, 69, 74, -11.2),
  lip('cgs-t1', THEN, 36, 66, 11.2), lip('cgs-t2', THEN, 69, 74, 11.2),
  lip('cgn-n1', NOW, 45, 66, -11.2), lip('cgn-n2', NOW, 69, 74, -11.2),
  lip('cgs-n1', NOW, 49.6, 66, 11.2), lip('cgs-n2', NOW, 69, 74, 11.2),
  lip('rgn-t', THEN, 108, 139.4, -12.4), lip('rgs-t1', THEN, 108, 116, 12.4), lip('rgs-t2', THEN, 118.6, 133, 12.4),
  lip('rgn-n', NOW, 112, 129.4, -12.4), lip('rgs-n', NOW, 112, 125, 12.4),
]);

/** `axis`: the way you walk through it. `now`: only stands in 2650. */
const door = (id, x, z, axis = 'x', now = false) => Object.freeze({ id, x: X(x), y: 0, z, axis, now });
export const DOORS = Object.freeze({
  airlock: door('airlock', 8.3, 0),
  arms: door('arms', 26.6, 0, 'x', true),
  cells: door('cells', 34.3, 0),
  decon: door('decon', 74.3, 0),
  lock: door('lock', 96.3, 0, 'x', true),
  core: door('core', 104.3, 0),
  serviceN: door('serviceN', 132, -16.3, 'z', true),
  serviceS: door('serviceS', 132, 16.3, 'z', true),
  lift: door('lift', 140.3, 0),
});
/** The live steam across the south lane, until the 2411 valve has been shut for 239 years. */
export const CURTAIN = Object.freeze({ x: X(88), minZ: 0.5, maxZ: 10, h: 4.4 });

const EAST = -Math.PI / 2; // player yaw that looks along +X
const spawn = (x, y, z, yaw = EAST, pitch = 0) => Object.freeze({ x: X(x), y, z, yaw, pitch });
export const SPAWNS = Object.freeze({
  airlock: spawn(2.2, 0, 0),
  corridor: spawn(10.4, 0, 0),
  arms: spawn(19.4, 0, 1.4),
  armsRack: spawn(21.4, 0, -2.0),
  cellsDoor: spawn(32.6, 0, 0),
  cells: spawn(37.2, 0, 2.4),
  decon: spawn(76.2, 0, 0),
  lock: spawn(93.4, 0, -3.4),
  coreDoor: spawn(102.2, 0, 0),
  core: spawn(107.0, 0, -3.0),
  console: spawn(115.2, 0, 0.0),
  coreHold: spawn(114.4, 0, 2.2),
  coreEast: spawn(131.0, 0, 7.6),
});

export const TRIGGERS = Object.freeze({
  bypass: Object.freeze({ minX: X(18.6) }),
  cells: Object.freeze({ minX: X(36.0) }),
  core: Object.freeze({ minX: X(106.2) }),
  lift: Object.freeze({ minX: X(142.4), halfZ: 2.6 }),
});

/** The rack the Kestrel-9 hangs in. */
export const RACK = Object.freeze({ id: 'kestrel-rack', x: X(22.2), y: 0, z: -6.6, timeline: NOW, reach: 2.5 });
/** Things with a USE prompt. `timeline` is the era where they work. */
export const INTERLOCK = Object.freeze({ id: 'interlock', x: X(88.4), y: 0, z: -8.9, timeline: NOW, reach: 2.3 });
export const VALVE = Object.freeze({ id: 'steam-valve', x: X(90.2), y: 0, z: 8.9, timeline: THEN, reach: 2.3 });
export const CONSOLE = Object.freeze({ id: 'core-console', x: X(116.9), y: 0, z: 0, timeline: NOW, reach: 2.3 });

/** Ammo and first aid lockers, one use each per run or respawn. */
const cache = (id, timeline, x, y, z) => Object.freeze({ id, timeline, x: X(x), y, z });
export const CACHES = Object.freeze([
  cache('arms', NOW, 24.6, 0, 7.0),
  cache('cells-now', NOW, 43.6, 0, -10.2),
  cache('cells-then', THEN, 70.6, 0, 10.2),
  cache('decon', NOW, 78.0, 0, -9.0),
  cache('lock', NOW, 100.4, 0, 8.8),
  cache('core-now', NOW, 107.4, 0, 13.6),
  cache('core-then', THEN, 131.4, 0, -10.8),
]);
export const ARMOR = Object.freeze([
  Object.freeze({ id: 'l5-armor-intake', timeline: NOW, x: X(23.4), y: 0, z: 4.0 }),
  Object.freeze({ id: 'l5-armor-gallery', timeline: THEN, x: X(52), y: GALLERY_Y, z: -13.2 }),
  Object.freeze({ id: 'l5-armor-catwalk', timeline: NOW, x: X(58), y: GALLERY_Y, z: 13.2 }),
  Object.freeze({ id: 'l5-armor-ward', timeline: THEN, x: X(92.2), y: 0, z: -8.4 }),
  Object.freeze({ id: 'l5-armor-core', timeline: NOW, x: X(110.4), y: 0, z: -13.4 }),
  Object.freeze({ id: 'l5-armor-rotunda', timeline: THEN, x: X(122), y: GALLERY_Y, z: 14.2 }),
]);

// ---------------------------------------------------------------------------------------------
// Enemies. Bounds keep every soldier on solid floor, clear of the walls (they have no pathfinding).
// ---------------------------------------------------------------------------------------------
export const GROUPS = Object.freeze({
  guards: 'l5-guards',
  cellsA: 'l5-cells-a',
  cellsB: 'l5-cells-b',
  ambush: 'l5-ambush',
  coreA: 'l5-core-a',
  coreB: 'l5-core-b',
});
export const ALL_GROUPS = Object.freeze(Object.values(GROUPS));

const box = (x0, x1, z0, z1) => Object.freeze({ minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1 });
const ZONES = {
  guard: box(27.6, 33.4, -7.2, 7.2),
  cellsNow: box(57.0, 73.2, -10.2, 10.2),
  cellsThen: box(57.0, 73.2, -10.2, 9.0),
  catwalkN: box(47.6, 65.4, -14.4, -11.9),
  gallerySouth: box(50, 65.4, 11.9, 14.4),
  lockBay: box(97.4, 103.4, -9.2, 7.6),
  joint: box(91.8, 103.4, -9.2, 7.6),
  wardN: box(84.0, 93.2, -9.2, -1.2),
  wardS: box(83.4, 93.2, 1.2, 7.6),
  coreEast: box(128.8, 139.2, -15.2, 15.2),
  coreNorth: box(108.6, 139.2, -11.4, -6.8),
  serviceN: box(118.4, 139.2, -20.2, -6.8),
  serviceS: box(118.4, 139.2, 6.8, 20.2),
  catwalkCore: box(113, 128.6, -15.4, -13.1),
  rotundaEast: box(126.6, 139.2, -11.6, 11.6),
};
const WEST_YAW = -Math.PI / 2; // soldier yaw that faces -X
const asf = (id, timeline, x, y, z, zone, extra = {}) =>
  Object.freeze({
    id: `l5-${id}`,
    variant: 'asf',
    timeline,
    x: X(x),
    y,
    z,
    yaw: WEST_YAW,
    bounds: ZONES[zone],
    coverInBounds: true,
    ...extra,
    ...(extra.route ? { route: extra.route.map(([rx, rz]) => Object.freeze({ x: X(rx), z: rz })) } : {}),
    ...(extra.patrol ? { patrol: extra.patrol.map(([rx, rz]) => Object.freeze({ x: X(rx), z: rz })) } : {}),
  });
const armored = { health: 220, armored: true };

export const ENEMY_SPECS = Object.freeze({
  // Behind the arms cage door: what the Kestrel is for.
  [GROUPS.guards]: Object.freeze([
    asf('g1', NOW, 29.4, 0, -2.6, 'guard'),
    asf('g2', NOW, 30.6, 0, 3.0, 'guard'),
    asf('g3', NOW, 32.6, 0, 0.2, 'guard'),
  ]),
  // The cellblock: a line behind the barricade and one on the catwalk; in 2411 a pair among the desks.
  [GROUPS.cellsA]: Object.freeze([
    asf('ca1', NOW, 60.4, 0, -4.6, 'cellsNow'),
    asf('ca2', NOW, 61.0, 0, 4.2, 'cellsNow'),
    asf('ca3', NOW, 58.6, GALLERY_Y, -13.2, 'catwalkN', { patrol: [[58.6, -13.2], [49, -13.2]] }),
    asf('ca4', THEN, 61.6, 0, -6.2, 'cellsThen', { patrol: [[61.6, -6.2], [61.6, 5]] }),
    asf('ca5', THEN, 60.0, GALLERY_Y, 13.2, 'gallerySouth', { patrol: [[60, 13.2], [52, 13.2]] }),
  ]),
  [GROUPS.cellsB]: Object.freeze([
    asf('cb1', NOW, 71.6, 0, 1.0, 'cellsNow', armored),
    asf('cb2', NOW, 71.8, 0, -7.2, 'cellsNow'),
    asf('cb3', NOW, 71.8, 0, 7.0, 'cellsNow'),
    asf('cb4', THEN, 71.4, 0, -2.4, 'cellsThen'),
    asf('cb5', THEN, 71.4, 0, 4.4, 'cellsThen'),
  ]),
  // The lock opens and they come through it; two more walk the wards of 2411.
  [GROUPS.ambush]: Object.freeze([
    asf('am1', NOW, 99.0, 0, 0.4, 'joint', { route: [[96.3, 0], [94.0, -3.6]] }),
    asf('am2', NOW, 100.6, 0, -0.8, 'joint', { route: [[96.3, 0], [94.0, 4.0]] }),
    asf('am3', NOW, 102.0, 0, 2.4, 'lockBay', armored),
    asf('am4', THEN, 92.0, 0, -4.8, 'wardN'),
    asf('am5', THEN, 85.2, 0, 4.6, 'wardS'),
  ]),
  // Garrick's strike squad: the core as Holt finds it.
  [GROUPS.coreA]: Object.freeze([
    asf('ka1', NOW, 130.4, 0, -4.0, 'coreEast'),
    asf('ka2', NOW, 130.8, 0, 4.4, 'coreEast'),
    asf('ka3', NOW, 121.0, GALLERY_Y, -14.4, 'catwalkCore', { patrol: [[121, -14.4], [114, -14.4]] }),
    asf('ka4', NOW, 124.0, 0, -9.0, 'coreNorth'),
    asf('ka5', THEN, 129.4, 0, 3.6, 'rotundaEast', { patrol: [[129.4, 3.6], [129.4, -5]] }),
    asf('ka6', THEN, 131.0, 0, -6.6, 'rotundaEast'),
  ]),
  // Then the heavies, by both service locks, with a pair waiting in 2411 for anyone who runs.
  [GROUPS.coreB]: Object.freeze([
    asf('kb1', NOW, 132.0, 0, -18.4, 'serviceN', { ...armored, route: [[132, -14], [128.6, -9.4]] }),
    asf('kb2', NOW, 132.0, 0, -20.0, 'serviceN', { route: [[132, -14], [122, -9.0]] }),
    asf('kb3', NOW, 132.0, 0, 18.4, 'serviceS', { ...armored, route: [[132, 14], [128.6, 9.4]] }),
    asf('kb4', NOW, 132.0, 0, 20.0, 'serviceS', { route: [[132, 14], [122, 9.0]] }),
    asf('kb5', NOW, 137.4, 0, 0.6, 'coreEast'),
    asf('kb6', THEN, 131.4, 0, 2.6, 'rotundaEast', armored),
    asf('kb7', THEN, 133.0, 0, -5.4, 'rotundaEast'),
  ]),
});

// ---------------------------------------------------------------------------------------------
// Cover: low boxes { timeline, minX, maxX, minZ, maxZ, y, h, kind }.
// ---------------------------------------------------------------------------------------------
const cover = (id, timeline, x0, z0, x1, z1, kind, h = 1.15) => Object.freeze({ id, timeline, minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, y: 0, h, kind });
export const COVER = Object.freeze([
  // Intake.
  cover('i1', NOW, 12.4, -5.4, 13.2, -3.0, 'barrier'),
  cover('i2', NOW, 13.0, 3.2, 13.8, 5.6, 'barrier'),
  cover('i3', NOW, 23.6, -2.8, 24.4, -0.6, 'barrier'),
  cover('i4', NOW, 29.8, 1.6, 30.6, 3.8, 'barrier'),
  cover('i5', NOW, 30.2, -4.2, 31.0, -2.0, 'barrier'),
  cover('i6', THEN, 10.6, -6.6, 14.6, -5.4, 'desk', 1.05),
  cover('i7', THEN, 11.2, 4.2, 13.8, 6.4, 'planter', 0.95),
  cover('i8', THEN, 21.4, -3.6, 23.0, -1.4, 'cabinet'),
  // Cells.
  cover('c1', NOW, 40.4, -4.6, 41.2, -2.2, 'barrier'),
  cover('c2', NOW, 40.4, 3.0, 41.2, 5.4, 'barrier'),
  cover('c3', NOW, 47.6, -1.2, 48.4, 1.2, 'barrier'),
  cover('c4', NOW, 51.4, -7.8, 52.2, -5.4, 'barrier'),
  cover('c5', NOW, 51.4, 4.6, 52.2, 7.0, 'barrier'),
  cover('c6', NOW, 60.8, -1.2, 61.6, 1.2, 'barrier'),
  cover('c7', NOW, 64.4, -7.4, 65.2, -5.0, 'barrier'),
  cover('c8', NOW, 64.4, 5.0, 65.2, 7.4, 'barrier'),
  cover('c9', NOW, 68.6, -1.4, 69.4, 1.4, 'barrier'),
  cover('c10', THEN, 41.0, -6.4, 42.6, -2.0, 'desk', 1.05),
  cover('c11', THEN, 41.0, 2.0, 42.6, 6.4, 'desk', 1.05),
  cover('c12', THEN, 48.0, -7.4, 49.6, -3.0, 'desk', 1.05),
  cover('c13', THEN, 48.0, 3.0, 49.6, 7.4, 'desk', 1.05),
  cover('c14', THEN, 47.2, -1.3, 49.8, 1.3, 'planter', 0.95),
  cover('c15', THEN, 60.6, -8.8, 62.0, -6.8, 'cabinet'),
  cover('c16', THEN, 60.4, -2.2, 62.0, 2.2, 'desk', 1.05),
  cover('c17', THEN, 60.6, 6.4, 62.0, 8.6, 'cabinet'),
  cover('c18', THEN, 67.0, -5.6, 68.6, -2.0, 'desk', 1.05),
  cover('c19', THEN, 67.0, 2.0, 68.6, 5.6, 'desk', 1.05),
  // Decon.
  cover('d1', NOW, 85.4, 3.6, 86.2, 5.8, 'barrier'),
  cover('d2', NOW, 90.4, -6.0, 91.2, -3.8, 'barrier'),
  cover('d3', NOW, 90.6, 4.0, 91.4, 6.2, 'barrier'),
  cover('d4', NOW, 98.6, -4.6, 99.4, -2.4, 'barrier'),
  cover('d5', NOW, 98.6, 2.6, 99.4, 4.8, 'barrier'),
  cover('d6', THEN, 87.0, -6.8, 89.2, -5.4, 'cabinet'),
  cover('d7', THEN, 86.6, 3.0, 88.8, 4.4, 'cabinet'),
  // Core.
  cover('k1', NOW, 109.6, -5.4, 110.4, -3.0, 'barrier'),
  cover('k2', NOW, 109.6, 3.0, 110.4, 5.4, 'barrier'),
  cover('k3', NOW, 113.8, -9.6, 114.6, -7.2, 'barrier'),
  cover('k4', NOW, 113.8, 7.2, 114.6, 9.6, 'barrier'),
  cover('k5', NOW, 121.6, -10.4, 122.4, -8.0, 'barrier'),
  cover('k6', NOW, 121.6, 8.0, 122.4, 10.4, 'barrier'),
  cover('k7', NOW, 129.4, -3.4, 130.2, -1.0, 'barrier'),
  cover('k8', NOW, 129.4, 1.0, 130.2, 3.4, 'barrier'),
  cover('k9', NOW, 134.6, -5.6, 135.4, -3.2, 'barrier'),
  cover('k10', NOW, 134.6, 3.2, 135.4, 5.6, 'barrier'),
  cover('k11', THEN, 110.4, -6.4, 112.0, -2.0, 'desk', 1.05),
  cover('k12', THEN, 110.4, 2.0, 112.0, 6.4, 'desk', 1.05),
  cover('k13', THEN, 117.0, -10.4, 119.6, -8.4, 'planter', 0.95),
  cover('k14', THEN, 126.4, -10.4, 129.0, -8.4, 'planter', 0.95),
  cover('k15', THEN, 127.6, -1.8, 129.0, 1.8, 'desk', 1.05),
  cover('k16', THEN, 132.4, -4.6, 133.8, -1.8, 'cabinet'),
  cover('k17', THEN, 132.4, 4.2, 133.8, 7.0, 'cabinet'),
]);

/** Soldiers take cover on the east side of a piece: Holt always comes from the west. */
export const COVER_POINTS = Object.freeze(COVER.map((c) => Object.freeze({ id: `l5-cp-${c.id}`, timeline: c.timeline, x: c.maxX + 0.75, y: 0, z: (c.minZ + c.maxZ) / 2 })));

/** Glow pools for the height fog pass (render/fogVolumes.js, at most 8). */
export const FOG_VOLUMES = Object.freeze([
  { x: X(4.4), y: 2.6, z: 0, r: 4.6, color: [0.5, 0.05, 0.02], strength: 0.34 },
  { x: X(17), y: 4.6, z: 0, r: 5.0, color: [0.52, 0.2, 0.03], strength: 0.3 },
  { x: X(55.8), y: 4.4, z: 0, r: 7.5, color: [0.14, 0.24, 0.3], strength: 0.3 },
  { x: X(72), y: 4.2, z: 0, r: 6.0, color: [0.54, 0.22, 0.03], strength: 0.3 },
  { x: X(88), y: 2.2, z: 5, r: 5.0, color: [0.5, 0.12, 0.03], strength: 0.36 },
  { x: X(96), y: 3.2, z: 0, r: 4.4, color: [0.5, 0.05, 0.02], strength: 0.3 },
  { x: X(123), y: 1.0, z: 0, r: 8.0, color: [0.05, 0.3, 0.36], strength: 0.4 },
  { x: X(138), y: 4.6, z: 0, r: 6.0, color: [0.52, 0.1, 0.02], strength: 0.3 },
]);

/** Lighting zone (render/recoveryLights.js) for a world x inside this level. */
export function recoveryZoneFor(x) {
  if (x < X(34.3)) return 'l5-intake';
  if (x < X(74.3)) return 'l5-cells';
  if (x < X(104.3)) return 'l5-decon';
  return 'l5-core';
}
export const RECOVERY_ZONES = Object.freeze(['l5-intake', 'l5-cells', 'l5-decon', 'l5-core']);
/** Which of the four built sections a world x is in, for culling. */
export const sectionFor = (x) => (x < X(34.3) ? 0 : x < X(74.3) ? 1 : x < X(104.3) ? 2 : 3);
/** The walking level the ground mist lies on. */
export const mistFloorFor = () => 0;
/** Below this Holt has gone into the trench. */
export const FALL_LIMIT = -3.2;

export const isRecoveryX = (x) => x > ORIGIN_X - 40;
