/**
 * Level 4, OLD HARBOUR: the plan. Pure data (no three.js), shared by the level builder, the mission, the
 * debug hook and the unit tests. Floors and stairs live here, so the tests can prove the way through works.
 *
 * Runs east along +X from ORIGIN_X, the sea wall on the north side (-Z) and open water on the south:
 *   quay    x   0..36   2650 a broken concrete quay           | 2411 the ferry promenade, open at the slip
 *   docks   x  36..74   2650 gantries over a drowned dock     | 2411 crane walkway and a timber jetty
 *   lock    x  74..100  2650 control gantry on the south side | 2411 lock terrace and the north gallery
 *   sluice  x 100..133  2650 dry dock, flooded to the coping  | 2411 the same dock, dry, with the sluice wheel
 * The wheel only turns in 2411. Once it has, 2650 has had 239 years to drain: the water goes down, and the
 * dock floor with the Harbour Bulkhead on it can be walked. Until then a shift over the dock is refused.
 */

export const ORIGIN_X = 1200;
const X = (x) => ORIGIN_X + x;
const THEN = 0;
const NOW = 1;

export const DOOR_HALF = 1.6;
export const DOOR_H = 3.4;
export const HALF = 14; // the quays run z -14..14
export const WALL_H = 7;
export const SEA_Y = -2.4;
export const WALK_Y = 4; // crane walkways
export const GALLERY_Y = 3.4;
export const DOCK_Y = -4.2; // floor of the dry dock
export const DOCK_FULL_Y = -0.7; // its water before the sluice is opened
export const DOCK_EMPTY_Y = -4.55; // and after: only the gullies are wet

const area = (minX, maxX, minZ, maxZ) => Object.freeze({ minX: X(minX), maxX: X(maxX), minZ, maxZ });
/** Open water inside the quays: [NOW] the breach and the drowned dock, [THEN] the slip and the basin. */
export const BREACH = area(14, 19, -HALF, HALF);
export const SLIP = area(24, 29, -HALF, HALF);
export const BASIN = area(45, 65, -HALF, HALF);
export const CHANNEL = area(84, 91, -5, 5);
export const DOCK = area(106, 126, -7, 7);
export const TUNNEL = area(126, 133, -2.4, 2.4);
export const LEVEL_END = X(133);

// ---------------------------------------------------------------------------------------------
// Floors: { id, timeline, minX, maxX, minZ, maxZ, y, kind, drained }. The top surface is at y. `drained`
// floors are under water in 2650 until the sluice has been opened.
// ---------------------------------------------------------------------------------------------
const slab = (id, timeline, minX, maxX, minZ, maxZ, y, kind, drained = false) => Object.freeze({ id, timeline, ...area(minX, maxX, minZ, maxZ), y, kind, drained });
const both = (id, ...rest) => [slab(`${id}-t`, THEN, ...rest), slab(`${id}-n`, NOW, ...rest)];

export const FLOORS = Object.freeze([
  // 1. Outer quay.
  slab('quay-w', NOW, -0.6, 14, -HALF, HALF, 0, 'quay'),
  slab('quay-e', NOW, 19, 36.6, -HALF, HALF, 0, 'quay'),
  slab('prom-w', THEN, -0.6, 24, -HALF, HALF, 0, 'quay'),
  slab('prom-e', THEN, 29, 36.6, -HALF, HALF, 0, 'quay'),
  // 2. Gantry dry docks: up and over in two eras, then across at water level.
  ...both('apron-w', 36.6, 45, -HALF, HALF, 0, 'quay'),
  slab('walk-t', THEN, 46, 54.2, 8, 10.6, WALK_Y, 'plank'),
  slab('walk-n1', NOW, 50.4, 55.4, 8, 10.6, WALK_Y, 'grate'),
  slab('walk-n2', NOW, 57.4, 62, 8, 10.6, WALK_Y, 'grate'),
  slab('caisson', NOW, 55.6, 62.4, -5, 1, 0, 'pier'),
  slab('jetty', THEN, 57.4, 65, -4, 0, 0, 'plank'),
  ...both('apron-e', 65, 74.6, -HALF, HALF, 0, 'quay'),
  // 3. Lock approach. In 2411 the channel is decked over.
  slab('lock-floor', THEN, 74.6, 100.6, -HALF, HALF, 0, 'quay'),
  slab('lock-w', NOW, 74.6, 84, -HALF, HALF, 0, 'quay'),
  slab('lock-e', NOW, 91, 100.6, -HALF, HALF, 0, 'quay'),
  slab('lock-n', NOW, 84, 91, -HALF, -5, 0, 'quay'),
  slab('lock-s', NOW, 84, 91, 5, HALF, 0, 'quay'),
  slab('gallery', THEN, 82, 98.4, -13.6, -10.4, GALLERY_Y, 'deck'),
  slab('control', NOW, 84, 98.4, 10.4, 13.6, GALLERY_Y, 'grate'),
  // 4. The Sluice: coping round the dock, the catwalk over it, the dock floor and the bulkhead tunnel.
  ...both('coping-w', 100.6, 106, -HALF, HALF, 0, 'quay'),
  ...both('coping-n', 106, 126, -HALF, -7, 0, 'quay'),
  ...both('coping-s', 106, 126, 7, HALF, 0, 'quay'),
  ...both('coping-e', 126, 133, -HALF, HALF, 0, 'bridge'),
  slab('catwalk-t', THEN, 114, 117, -7, 7, 0, 'plank'),
  slab('catwalk-n', NOW, 114, 117, -7, 7, 0, 'grate'),
  slab('dock-t', THEN, 106, 126, -7, 7, DOCK_Y, 'dock'),
  slab('dock-n', NOW, 106, 126, -7, 7, DOCK_Y, 'dock', true),
  slab('tunnel-t', THEN, 126, 133, -2.4, 2.4, DOCK_Y, 'dock'),
  slab('tunnel-n', NOW, 126, 133, -2.4, 2.4, DOCK_Y, 'dock', true),
  slab('pump-lock', NOW, 119.8, 124.2, -18.6, -HALF, 0, 'quay'),
]);

/** Stairs climb along `axis` from `from` to `to` (which may run backwards), `lo..hi` on the other axis. */
const stair = (id, timeline, axis, from, to, lo, hi, y0, y1, steps, kind, drained = false) =>
  Object.freeze({ id, timeline, axis, from: axis === 'x' ? X(from) : from, to: axis === 'x' ? X(to) : to, lo: axis === 'x' ? lo : X(lo), hi: axis === 'x' ? hi : X(hi), y0, y1, steps, kind, drained });
export const STAIRS = Object.freeze([
  stair('crane-up', THEN, 'x', 38.4, 46, 8, 10.6, 0, WALK_Y, 12, 'plank'),
  stair('gantry-down', NOW, 'z', 1, 8, 59.4, 62, 0, WALK_Y, 12, 'grate'),
  stair('gallery-up', THEN, 'x', 75.6, 82, -13.6, -11.2, 0, GALLERY_Y, 11, 'deck'),
  stair('control-up', NOW, 'x', 77.6, 84, 11.2, 13.6, 0, GALLERY_Y, 11, 'grate'),
  stair('dock-t', THEN, 'x', 112.3, 106, 4.4, 6.8, DOCK_Y, 0, 14, 'stone'),
  stair('dock-n', NOW, 'x', 112.3, 106, 4.4, 6.8, DOCK_Y, 0, 14, 'stone', true),
]);
/** The boxes of one stair: solid treads, thin enough to walk under. */
export function stairSteps(s) {
  const out = [];
  const run = (s.to - s.from) / s.steps;
  for (let i = 0; i < s.steps; i++) {
    const a = s.from + i * run;
    const b = a + run;
    const y = s.y0 + ((i + 1) * (s.y1 - s.y0)) / s.steps;
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
    out.push(s.axis === 'x' ? { minX: lo, maxX: hi, minZ: s.lo, maxZ: s.hi, y } : { minX: s.lo, maxX: s.hi, minZ: lo, maxZ: hi, y });
  }
  return out;
}

/** `axis`: the way you walk through it. */
const door = (id, x, y, z, axis = 'x') => Object.freeze({ id, x: X(x), y, z, axis });
export const DOORS = Object.freeze({
  docks: door('docks', 36.3, 0, 0),
  lock: door('lock', 74.3, 0, 0),
  sluice: door('sluice', 100.3, 0, 0),
  pump: door('pump', 122, 0, -HALF - 0.3, 'z'),
  bulkhead: door('bulkhead', 126.4, DOCK_Y, 0),
});

const EAST = -Math.PI / 2; // player yaw that looks along +X
const spawn = (x, y, z, yaw = EAST, pitch = 0) => Object.freeze({ x: X(x), y, z, yaw, pitch });
export const SPAWNS = Object.freeze({
  lift: spawn(2.4, 0, 0),
  crate: spawn(9.6, 0, 0),
  quayEdge: spawn(12.2, 0, -4),
  docks: spawn(38.2, 0, 2),
  walkway: spawn(52.4, WALK_Y, 9.3),
  apronEast: spawn(66.6, 0, -2),
  lock: spawn(76.4, 0, 0),
  controls: spawn(80.4, 0, 6),
  sluiceGate: spawn(97.6, 0, 0),
  sluice: spawn(102, 0, 0),
  wheel: spawn(115.5, 0, 2.6, 0),
  bulkhead: spawn(108, DOCK_Y, 0),
});

export const TRIGGERS = Object.freeze({
  patrol: Object.freeze({ minX: X(11.5) }),
  docksGate: Object.freeze({ minX: X(31) }),
  docks: Object.freeze({ minX: X(37.4) }),
  walkway: Object.freeze({ minX: X(50.6), minY: WALK_Y - 0.4 }),
  apronEast: Object.freeze({ minX: X(65.6) }),
  lock: Object.freeze({ minX: X(75.8) }),
  sluice: Object.freeze({ minX: X(101.6) }),
  bulkhead: Object.freeze({ minX: X(129.4), maxY: DOCK_Y + 1, halfZ: 2.4 }),
});

/** The Recovery case with the rail rifle, on the lift landing where Holt cannot miss it. */
export const RAIL_CRATE = Object.freeze({ id: 'l4-rail-rifle', x: X(7.4), y: 0, z: -1.9, timeline: NOW, reach: 1.7 });
/** Things with a USE prompt. `timeline` is the era where they work. */
export const LOCK_CONTROL = Object.freeze({ id: 'lock-control', x: X(95.4), y: GALLERY_Y, z: 12.2, timeline: NOW, reach: 2.2 });
export const SLUICE_WHEEL = Object.freeze({ id: 'sluice-wheel', x: X(115.5), y: 0, z: -0.4, timeline: THEN, reach: 2.2 });

/** Ammo and first aid lockers, one use each per run or respawn. */
const cache = (id, timeline, x, y, z) => Object.freeze({ id, timeline, x: X(x), y, z });
export const CACHES = Object.freeze([
  cache('quay', NOW, 11.4, 0, -12.6),
  cache('docks-west', THEN, 41, 0, -12.6),
  cache('docks-east', NOW, 72, 0, -12.6),
  cache('lock-now', NOW, 77.4, 0, -12.6),
  cache('lock-then', THEN, 97.6, 0, 12.6),
  cache('sluice-now', NOW, 103, 0, -12.6),
  cache('sluice-then', THEN, 103, 0, 12.6),
]);
const armor = (id, timeline, x, y, z) => Object.freeze({ id: `l4-armor-${id}`, timeline, x: X(x), y, z });
export const ARMOR = Object.freeze([
  armor('quay', THEN, 20.4, 0, -10),
  armor('walk', NOW, 61, WALK_Y, 9.3),
  armor('gallery', THEN, 96, GALLERY_Y, -12),
  armor('lock', NOW, 87.5, 0, -11),
  armor('sluice', NOW, 129.6, 0, 8),
  armor('dock', THEN, 109, DOCK_Y, -5),
]);

// ---------------------------------------------------------------------------------------------
// Enemies. Bounds keep every soldier on solid floor (they have no pathfinding).
// ---------------------------------------------------------------------------------------------
export const GROUPS = Object.freeze({
  patrolNow: 'l4-patrol-now',
  patrolThen: 'l4-patrol-then',
  dockWalk: 'l4-dock-walk',
  dockEast: 'l4-dock-east',
  lockA: 'l4-lock-a',
  lockB: 'l4-lock-b',
  sluiceGuard: 'l4-sluice-guard',
  breach: 'l4-breach',
});
export const ALL_GROUPS = Object.freeze(Object.values(GROUPS));

const ZONES = {
  quayEast: area(20, 35.4, -12.6, 12.6),
  promWest: area(10, 23.2, -12.6, 12.6),
  promEast: area(29.8, 35.4, -12.6, 12.6),
  walkThen: area(47, 53.6, 8.7, 9.9),
  walkNow: area(58, 61.4, 8.7, 9.9),
  caisson: area(56.2, 61.8, -4.4, 0.4),
  apronEast: area(66, 73.4, -12, 12.6),
  lockWestNow: area(85, 99.4, -12.6, -5.8),
  lockEastNow: area(91.8, 99.4, -12.6, 9.6),
  lockThen: area(80, 99.4, -9.6, 11.6),
  galleryThen: area(82.8, 97.8, -13, -11),
  controlNow: area(85, 97.8, 11, 13),
  copingNorth: area(107, 131.4, -12.8, -7.8),
  copingEast: area(127, 131.4, -12.8, 12.8),
  copingSouth: area(107, 131.4, 7.8, 12.8),
  dock: area(106.8, 125.0, -6.2, 3.6),
  pump: area(107, 131.4, -17.8, -7.8),
  gate: area(94, 105.2, -11.4, 11.4),
};
const WEST_YAW = -Math.PI / 2; // soldier yaw that faces -X
const path = (points) => points.map(([x, z]) => Object.freeze({ x: X(x), z }));
const asf = (id, timeline, x, y, z, zone, extra = {}) =>
  Object.freeze({
    id: `l4-${id}`,
    variant: 'asf',
    timeline,
    x: X(x),
    y,
    z,
    yaw: WEST_YAW,
    bounds: ZONES[zone],
    coverInBounds: true,
    ...extra,
    ...(extra.route ? { route: path(extra.route) } : {}),
    ...(extra.patrol ? { patrol: path(extra.patrol) } : {}),
  });
const armored = { health: 220, armored: true };

export const ENEMY_SPECS = Object.freeze({
  // The first patrol works the far side of the breach, the second the promenade.
  [GROUPS.patrolNow]: Object.freeze([
    asf('pn1', NOW, 24.0, 0, -3.6, 'quayEast', { patrol: [[24, -3.6], [24, 4.6]] }),
    asf('pn2', NOW, 26.4, 0, 6.2, 'quayEast', { patrol: [[26.4, 6.2], [32, 6.2]] }),
    asf('pn3', NOW, 31.0, 0, -1.0, 'quayEast'),
  ]),
  [GROUPS.patrolThen]: Object.freeze([
    asf('pt1', THEN, 21.6, 0, 6.8, 'promWest', { patrol: [[21.6, 6.8], [21.6, -3]] }),
    asf('pt2', THEN, 32.4, 0, -3.0, 'promEast', { patrol: [[32.4, -3], [32.4, 6]] }),
  ]),
  // One on each leg of the way over the dock.
  [GROUPS.dockWalk]: Object.freeze([
    asf('dw1', THEN, 52.6, WALK_Y, 9.3, 'walkThen', { patrol: [[52.6, 9.3], [48.4, 9.3]] }),
    asf('dw2', NOW, 60.6, WALK_Y, 9.3, 'walkNow'),
    asf('dw3', NOW, 58.0, 0, -2.6, 'caisson'),
  ]),
  [GROUPS.dockEast]: Object.freeze([
    asf('de1', NOW, 70.4, 0, -4.6, 'apronEast'),
    asf('de2', NOW, 71.0, 0, 5.4, 'apronEast'),
    asf('de3', THEN, 70.0, 0, 1.8, 'apronEast', { patrol: [[70, 1.8], [70, 8.6]] }),
    asf('de4', THEN, 71.6, 0, -6.4, 'apronEast'),
  ]),
  // Lock approach, first wave: across the channel and up on both galleries.
  [GROUPS.lockA]: Object.freeze([
    asf('la1', NOW, 93.6, 0, -3.6, 'lockEastNow'),
    asf('la2', NOW, 94.2, 0, 4.4, 'lockEastNow'),
    asf('la3', NOW, 92.0, GALLERY_Y, 12.0, 'controlNow', { patrol: [[92, 12], [87, 12]] }),
    asf('la4', THEN, 92.4, 0, 3.4, 'lockThen', { route: [[86, 6]] }),
    asf('la5', THEN, 90.0, GALLERY_Y, -12.0, 'galleryThen', { patrol: [[90, -12], [84, -12]] }),
  ]),
  [GROUPS.lockB]: Object.freeze([
    asf('lb1', NOW, 97.6, 0, 1.2, 'lockEastNow', armored),
    asf('lb2', NOW, 97.8, 0, -9.0, 'lockWestNow', { route: [[91, -9.4], [86.4, -9.4]] }),
    asf('lb3', THEN, 97.4, 0, -1.4, 'lockThen', armored),
    asf('lb4', THEN, 98.0, 0, 8.0, 'lockThen', { route: [[88, 8.6]] }),
  ]),
  [GROUPS.sluiceGuard]: Object.freeze([
    asf('sg1', NOW, 119.0, 0, -10.2, 'copingNorth', { patrol: [[119, -10.2], [111, -10.2]] }),
    asf('sg2', NOW, 128.6, 0, 3.0, 'copingEast', { patrol: [[128.6, 3], [128.6, -5]] }),
    asf('sg3', THEN, 119.4, 0, 10.4, 'copingSouth', { patrol: [[119.4, 10.4], [110, 10.4]] }),
  ]),
  // The breach squad: through the pump house, up behind through the gate, and two waiting in 2411.
  [GROUPS.breach]: Object.freeze([
    asf('br1', NOW, 122.0, 0, -15.8, 'pump', { ...armored, route: [[122, -11], [117.6, -9.4]] }),
    asf('br2', NOW, 122.0, 0, -17.2, 'pump', { route: [[122, -11], [128, -9.6]] }),
    asf('br3', NOW, 97.4, 0, 0.0, 'gate', { ...armored, route: [[102.6, 0]] }),
    asf('br4', NOW, 97.0, 0, 1.9, 'gate', { route: [[102.4, 0.4], [103.4, 7.4]] }),
    asf('br5', NOW, 123.4, DOCK_Y, -3.6, 'dock'),
    asf('br6', THEN, 129.0, 0, -2.4, 'copingEast', armored),
    asf('br7', THEN, 121.0, 0, 10.6, 'copingSouth'),
  ]),
});

// ---------------------------------------------------------------------------------------------
// Cover: low boxes { timeline, minX, maxX, minZ, maxZ, y, h, kind }.
// ---------------------------------------------------------------------------------------------
const cover = (id, timeline, x0, z0, x1, z1, kind, h = 1.15, y = 0) => Object.freeze({ id, timeline, ...area(x0, x1, z0, z1), y, h, kind });
export const COVER = Object.freeze([
  cover('q1', NOW, 10.4, -7.6, 11.1, -5.2, 'sandbags'),
  cover('q2', NOW, 10.4, 3.0, 11.1, 5.4, 'barrier'),
  cover('q3', NOW, 21.4, -8.6, 22.1, -6.2, 'cast'),
  cover('q4', NOW, 21.6, 0.4, 22.3, 2.8, 'barrier'),
  cover('q5', NOW, 28.6, -5.2, 31.0, -3.8, 'crate', 1.25),
  cover('q6', NOW, 28.4, 8.4, 29.1, 10.8, 'sandbags'),
  cover('q7', THEN, 6.0, -8.8, 7.6, -4.6, 'planter', 0.95),
  cover('q8', THEN, 6.0, 4.6, 7.6, 8.8, 'planter', 0.95),
  cover('q9', THEN, 15.6, -2.0, 17.2, 1.4, 'timber'),
  cover('q10', THEN, 18.0, 8.4, 19.6, 11.6, 'planter', 0.95),
  cover('q11', THEN, 30.4, 1.0, 31.4, 3.4, 'timber'),
  cover('d1', NOW, 42.4, -5.6, 43.1, -3.2, 'barrier'),
  cover('d2', NOW, 42.4, 2.6, 43.1, 5.0, 'cast'),
  cover('d3', THEN, 41.4, -6.4, 43.4, -4.6, 'timber'),
  cover('d4', THEN, 40.4, 2.4, 42.0, 5.4, 'planter', 0.95),
  cover('d5', NOW, 68.0, -6.8, 68.7, -4.4, 'winch'),
  cover('d6', NOW, 68.0, 3.0, 68.7, 5.4, 'barrier'),
  cover('d7', THEN, 67.8, -9.6, 69.4, -6.2, 'planter', 0.95),
  cover('d8', THEN, 67.6, 3.6, 68.8, 6.4, 'timber'),
  cover('l1', NOW, 81.2, -4.0, 81.9, -1.6, 'cast'),
  cover('l2', NOW, 81.2, 2.2, 81.9, 4.6, 'sandbags'),
  cover('l3', NOW, 86.4, -8.4, 87.1, -6.0, 'barrier'),
  cover('l4', NOW, 86.4, 6.2, 88.6, 7.6, 'crate', 1.25),
  cover('l5', NOW, 92.0, -6.2, 92.7, -4.2, 'cast'),
  cover('l6', NOW, 92.2, 5.2, 92.9, 7.6, 'winch'),
  cover('l7', NOW, 95.4, -1.2, 96.1, 1.2, 'barrier'),
  cover('l8', THEN, 80.0, -6.8, 81.6, -3.4, 'planter', 0.95),
  cover('l9', THEN, 80.0, 3.4, 81.6, 6.8, 'planter', 0.95),
  cover('l10', THEN, 86.4, -1.6, 88.2, 0.4, 'timber'),
  cover('l11', THEN, 90.0, 5.6, 91.4, 8.4, 'planter', 0.95),
  cover('l12', THEN, 93.0, -5.6, 94.4, -3.0, 'timber'),
  cover('s1', NOW, 104.0, -6.4, 104.7, -4.0, 'cast'),
  cover('s2', NOW, 104.0, 1.0, 104.7, 3.4, 'sandbags'),
  cover('s3', NOW, 111.4, -10.8, 112.1, -8.6, 'barrier'),
  cover('s4', NOW, 111.4, 9.0, 112.1, 11.4, 'cast'),
  cover('s5', NOW, 119.4, 8.4, 121.6, 9.8, 'crate', 1.25),
  cover('s6', NOW, 127.6, -1.4, 128.3, 1.0, 'sandbags'),
  cover('s7', NOW, 118.0, -4.4, 118.7, -2.0, 'barrier', 1.15, DOCK_Y),
  cover('s8', NOW, 121.0, 0.6, 121.7, 3.0, 'winch', 1.15, DOCK_Y),
  cover('s9', THEN, 103.0, -8.4, 104.6, -5.2, 'planter', 0.95),
  cover('s10', THEN, 103.0, 5.2, 104.6, 8.4, 'planter', 0.95),
  cover('s11', THEN, 112.6, 9.4, 114.6, 11.0, 'timber'),
  cover('s12', THEN, 122.6, 8.6, 125.0, 10.0, 'planter', 0.95),
  cover('s13', THEN, 127.4, -5.6, 128.4, -3.2, 'timber'),
]);

/** Soldiers take cover on the east side of a piece: Holt always comes from the west. */
export const COVER_POINTS = Object.freeze(
  COVER.map((c) => Object.freeze({ id: `l4-cp-${c.id}`, timeline: c.timeline, x: c.maxX + 0.75, y: c.y, z: (c.minZ + c.maxZ) / 2 }))
);

/** Glow pools for the height fog pass (render/fogVolumes.js, at most 8): lamps in the rain, spray off the water. */
export const FOG_VOLUMES = Object.freeze([
  { x: X(6), y: 3.6, z: -8, r: 5.5, color: [0.5, 0.25, 0.07], strength: 0.26 },
  { x: X(16.5), y: -0.6, z: 2, r: 7.0, color: [0.14, 0.24, 0.3], strength: 0.34 },
  { x: X(33), y: 3.8, z: 6, r: 5.5, color: [0.5, 0.24, 0.06], strength: 0.24 },
  { x: X(55), y: 0.4, z: 0, r: 9.0, color: [0.12, 0.22, 0.28], strength: 0.36 },
  { x: X(70), y: 4.0, z: 7, r: 5.5, color: [0.5, 0.25, 0.07], strength: 0.24 },
  { x: X(87.5), y: 0.2, z: 0, r: 7.0, color: [0.1, 0.24, 0.3], strength: 0.34 },
  { x: X(96), y: 6.0, z: 11, r: 5.0, color: [0.5, 0.26, 0.07], strength: 0.26 },
  { x: X(116), y: -1.4, z: 0, r: 9.0, color: [0.1, 0.24, 0.3], strength: 0.38 },
]);

/** Lighting zone (render/lighting.js) for a world x inside this level. */
export const HARBOUR_ZONES = Object.freeze(['l4-quay', 'l4-docks', 'l4-lock', 'l4-sluice']);
/** Which of the four built sections a world x is in, for culling. */
export const sectionFor = (x) => (x < X(36.3) ? 0 : x < X(74.3) ? 1 : x < X(100.3) ? 2 : 3);
/** Below the coping in the drained dock the light is the pit's own. */
const PIT_ZONE = 'l4-pit';
export const HARBOUR_LIGHT_ZONES = Object.freeze([...HARBOUR_ZONES, PIT_ZONE]);
export const oldHarbourZoneFor = (x, y = 0) => (y < -1.6 && x > DOCK.minX ? PIT_ZONE : HARBOUR_ZONES[sectionFor(x)]);
/** The walking level the ground mist lies on. */
export const mistFloorFor = () => 0;

const inside = (a, x, z) => x > a.minX && x < a.maxX && z > a.minZ && z < a.maxZ;
/** Below this Holt is in the water. The dry dock is safe in 2411, and in 2650 once it has drained. */
export function fallLimitFor(x, z, timeline, drained) {
  if (inside(DOCK, x, z) || inside(TUNNEL, x, z)) return timeline === NOW && !drained ? DOCK_FULL_Y - 0.2 : DOCK_Y - 1.5;
  return SEA_Y - 0.1;
}

export const isOldHarbourX = (x) => x > ORIGIN_X - 60 && x < ORIGIN_X + 260;
