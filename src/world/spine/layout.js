/**
 * Level 3, THE SPINE: the plan. Pure data (no three.js), shared by the level builder, the mission, the
 * debug hook and the unit tests. Floors and stairs live here, so the tests can prove the climb works.
 *
 * Runs east along +X from ORIGIN_X and climbs as it goes. 2650 is the Arc's water spine, 2411 the glass
 * atrium of the Calder Exchange, still under construction:
 *   atrium    x   0..34   y  0     sheared catwalk over the sump   | lobby terrace round an open footing
 *   shaft     x  34..54   y  0..12 gantries                        | builders' scaffold
 *   sluice    x  54..66   y 12     lock override                   | site office
 *   spillway  x  66..106  y 12     piers standing in the basin     | glass floor and mezzanine
 *   crown     x 106..130  y 18.4   pressure manifold               | roof terrace
 *   lift      x 130..136  y 18.4   Wren's extraction lift
 * There is no floor under the sump, the footing or the basin, so a shift over them is refused. In the
 * shaft there is always the shaft floor below, so there a shift works in mid air.
 */

export const ORIGIN_X = 800;
const X = (x) => ORIGIN_X + x;
const THEN = 0;
const NOW = 1;

export const DOOR_HALF = 1.6;
export const DOOR_H = 3.4;
export const DECK_Y = 12; // sluice deck and spillway floor
export const MEZZ_Y = 15.4;
export const CROWN_Y = 18.4;
export const SUMP_WATER_Y = -3.6;
export const BASIN_WATER_Y = 8.4;

const room = (minX, maxX, halfZ, floorY, height) => Object.freeze({ minX: X(minX), maxX: X(maxX), halfZ, floorY, height });
/** `height` is the world height of the ceiling. */
export const ATRIUM = room(0, 34, 12, 0, 15);
export const SHAFT = room(34.6, 54, 9, 0, 22);
export const SLUICE = room(54.6, 66, 9, DECK_Y, 20);
export const SPILLWAY = room(66.6, 106, 16, DECK_Y, 28);
export const CROWN = room(106.6, 130, 13, CROWN_Y, 32);
export const LIFT = room(130.6, 135.6, 2.4, CROWN_Y, CROWN_Y + 3.6);
/** The crown lift's well, a staging set for the ending cutscene (cinematics/liftShaft.js), clear of the level. */
export const CROWN_SHAFT = Object.freeze({ x: X(176), y: 0 });
export const BASIN = Object.freeze({ minX: X(76), maxX: X(94), halfZ: 9 });

// ---------------------------------------------------------------------------------------------
// Floors: { id, timeline, minX, maxX, minZ, maxZ, y, kind }. The top surface is at y.
// ---------------------------------------------------------------------------------------------
const slab = (id, timeline, minX, maxX, minZ, maxZ, y, kind) => Object.freeze({ id, timeline, minX: X(minX), maxX: X(maxX), minZ, maxZ, y, kind });
const both = (id, ...rest) => [slab(`${id}-t`, THEN, ...rest), slab(`${id}-n`, NOW, ...rest)];

export const FLOORS = Object.freeze([
  // 1. Lower atrium.
  slab('atrium-deck', NOW, -0.6, 9.4, -12.6, 12.6, 0, 'concrete'),
  slab('atrium-pier', NOW, 14, 25, -6, 6, 0, 'concrete'),
  slab('atrium-landing', NOW, 29, 34.6, -12.6, 12.6, 0, 'concrete'),
  slab('atrium-terrace-w', THEN, -0.6, 17, -12.6, 12.6, 0, 'stone'),
  slab('atrium-terrace-e', THEN, 23.4, 34.6, -12.6, 12.6, 0, 'stone'),
  // 2. The shaft. South, east, north, west: each leg stands in one era only.
  ...both('shaft-floor', 34.6, 54, -9.6, 9.6, 0, 'stone'),
  slab('shaft-t3', THEN, 46, 53.4, 6, 8.6, 3, 'plank'),
  slab('shaft-n3', NOW, 47, 53.4, 6, 8.6, 3, 'grate'),
  slab('shaft-n3-east', NOW, 50.8, 53.4, 2, 6, 3, 'grate'),
  slab('shaft-n6-ne', NOW, 50.8, 53.4, -8.6, -5, 6, 'grate'),
  slab('shaft-t6', THEN, 44.6, 53.4, -8.6, -6, 6, 'plank'),
  slab('shaft-n6-nw', NOW, 35.2, 41.6, -8.6, -6, 6, 'grate'),
  slab('shaft-n6-w', NOW, 35.2, 37.8, -6, -5, 6, 'grate'),
  slab('shaft-n9-w', NOW, 35.2, 37.8, 2, 6, 9, 'grate'),
  slab('shaft-n9', NOW, 35.2, 40, 6, 8.6, 9, 'grate'),
  slab('shaft-t9', THEN, 35.2, 40, 6, 8.6, 9, 'plank'),
  slab('shaft-t12', THEN, 48, 54, 6, 8.6, 12, 'plank'),
  ...both('sluice-deck', 54, 66.6, -9.6, 9.6, DECK_Y, 'stone'),
  // 3. Spillway. 2650: aprons, causeways and three piers in the water. 2411: one floor, glass in the middle.
  slab('spill-floor', THEN, 66.6, 106.6, -16.6, 16.6, DECK_Y, 'stone'),
  slab('spill-apron-w', NOW, 66.6, 76, -16.6, 16.6, DECK_Y, 'concrete'),
  slab('spill-apron-e', NOW, 94, 106.6, -16.6, 16.6, DECK_Y, 'concrete'),
  slab('spill-causeway-n', NOW, 76, 94, -16.6, -9, DECK_Y, 'concrete'),
  slab('spill-causeway-sw', NOW, 76, 81, 9, 16.6, DECK_Y, 'concrete'),
  slab('spill-causeway-se', NOW, 88, 94, 9, 16.6, DECK_Y, 'concrete'),
  slab('spill-pier-1', NOW, 78, 81.3, -1.9, 1.9, DECK_Y, 'pier'),
  slab('spill-pier-2', NOW, 83.3, 86.7, -1.9, 1.9, DECK_Y, 'pier'),
  slab('spill-pier-3', NOW, 88.7, 92, -1.9, 1.9, DECK_Y, 'pier'),
  slab('mezz-t-n', THEN, 81, 105.4, -15.8, -12, MEZZ_Y, 'deck'),
  slab('mezz-t-e', THEN, 102, 105.4, -12, 12, MEZZ_Y, 'deck'),
  slab('mezz-t-s', THEN, 91, 105.4, 12, 15.8, MEZZ_Y, 'deck'),
  slab('mezz-n-s', NOW, 94, 105.4, 12, 15.8, MEZZ_Y, 'grate'),
  slab('mezz-n-e', NOW, 102, 105.4, 5, 12, MEZZ_Y, 'grate'),
  slab('crown-landing', NOW, 102, 106, -6.2, -3, CROWN_Y, 'grate'),
  // 4. Crown and the lift.
  ...both('crown-floor', 106, 130.6, -13.6, 13.6, CROWN_Y, 'stone'),
  slab('breach-n', NOW, 121.8, 126.2, -18.2, -13.6, CROWN_Y, 'concrete'),
  slab('breach-s', NOW, 121.8, 126.2, 13.6, 18.2, CROWN_Y, 'concrete'),
  ...both('lift-floor', 130.6, 135.6, -2.4, 2.4, CROWN_Y, 'stone'),
]);

/** Stairs climb along `axis` from `from` to `to` (which may run backwards), `lo..hi` on the other axis. */
const stair = (id, timeline, axis, from, to, lo, hi, y0, y1, steps, kind) =>
  Object.freeze({ id, timeline, axis, from: axis === 'x' ? X(from) : from, to: axis === 'x' ? X(to) : to, lo: axis === 'x' ? lo : X(lo), hi: axis === 'x' ? hi : X(hi), y0, y1, steps, kind });
export const STAIRS = Object.freeze([
  stair('scaffold-1', THEN, 'x', 38, 46, 6, 8.6, 0, 3, 10, 'plank'),
  stair('gantry-1', NOW, 'z', 2, -5, 50.8, 53.4, 3, 6, 10, 'grate'),
  stair('gantry-2', NOW, 'z', -5, 2, 35.2, 37.8, 6, 9, 10, 'grate'),
  stair('scaffold-2', THEN, 'x', 40, 48, 6, 8.6, 9, 12, 10, 'plank'),
  stair('mezz-n', THEN, 'x', 72, 81, -15.8, -13.4, DECK_Y, MEZZ_Y, 12, 'deck'),
  stair('mezz-s', THEN, 'x', 82, 91, 13.4, 15.8, DECK_Y, MEZZ_Y, 12, 'deck'),
  stair('crown', NOW, 'z', 5, -3, 102, 105.4, MEZZ_Y, CROWN_Y, 10, 'grate'),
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
  shaft: door('shaft', 34.3, 0, 0),
  bulkhead: door('bulkhead', 66.3, DECK_Y, 0),
  breachN: door('breachN', 124, CROWN_Y, -13.3, 'z'),
  breachS: door('breachS', 124, CROWN_Y, 13.3, 'z'),
  lift: door('lift', 130.3, CROWN_Y, 0),
});
/** Openings without a door: the top of the shaft and the top of the crown stair. */
export const SLUICE_GAP = Object.freeze({ minZ: 5.8, maxZ: 8.8, y: DECK_Y, height: 3.2 });
export const CROWN_GAP = Object.freeze({ minZ: -6.2, maxZ: -3, y: CROWN_Y, height: 3.4 });

const EAST = -Math.PI / 2; // player yaw that looks along +X
const spawn = (x, y, z, yaw = EAST, pitch = 0) => Object.freeze({ x: X(x), y, z, yaw, pitch });
export const SPAWNS = Object.freeze({
  lift: spawn(2.4, 0, 0),
  atriumEdge: spawn(7.6, 0, 0),
  shaft: spawn(32.4, 0, 0),
  shaftUpper: spawn(36.5, 9, 6.6),
  sluice: spawn(56.4, DECK_Y, 7.2),
  bulkhead: spawn(63.4, DECK_Y, 0),
  spillway: spawn(69.6, DECK_Y, 0),
  spillwayEast: spawn(98.4, DECK_Y, 8),
  crown: spawn(108.6, CROWN_Y, -4.6),
  manifold: spawn(116.4, CROWN_Y, 0),
  crownEast: spawn(122.4, CROWN_Y, 4),
});

export const TRIGGERS = Object.freeze({
  atriumCrossed: Object.freeze({ minX: X(29.6) }),
  shaftUpper: Object.freeze({ minY: 8.8 }),
  sluice: Object.freeze({ minX: X(55), minY: DECK_Y - 0.4 }),
  spillway: Object.freeze({ minX: X(68.8) }),
  crown: Object.freeze({ minX: X(107.4), minY: CROWN_Y - 0.4 }),
  lift: Object.freeze({ minX: X(132.4), halfZ: 2.4 }),
});

/** Things with a USE prompt. `timeline` is the era where they work. */
export const OVERRIDE = Object.freeze({ id: 'sluice-override', x: X(60.5), y: DECK_Y, z: -7.4, timeline: NOW, reach: 2.4 });
export const MANIFOLD = Object.freeze({ id: 'crown-release', x: X(117.5), y: CROWN_Y, z: 0, timeline: NOW, reach: 2.3 });
export const MANIFOLD_CORE = Object.freeze({ x: X(120), z: 0, half: 1.8 });

/** Ammo and first aid lockers, one use each per run or respawn. */
const cache = (id, timeline, x, y, z) => Object.freeze({ id, timeline, x: X(x), y, z });
export const CACHES = Object.freeze([
  cache('atrium', NOW, 4.2, 0, -10.6),
  cache('atrium-east', THEN, 31.6, 0, 10.6),
  cache('sluice', NOW, 57.6, DECK_Y, -7.6),
  cache('spill-now', NOW, 70.4, DECK_Y, 14.6),
  cache('spill-then', THEN, 98, DECK_Y, -10.2),
  cache('crown', NOW, 110, CROWN_Y, 11.6),
]);
export const ARMOR = Object.freeze([
  Object.freeze({ id: 'l3-armor-atrium', timeline: THEN, x: X(11.6), y: 0, z: 6.4 }),
  Object.freeze({ id: 'l3-armor-shaft', timeline: NOW, x: X(39.0), y: 9, z: 7.3 }),
  Object.freeze({ id: 'l3-armor-spill', timeline: THEN, x: X(98.6), y: MEZZ_Y, z: -14 }),
  Object.freeze({ id: 'l3-armor-pier', timeline: NOW, x: X(79.2), y: DECK_Y, z: -12.6 }),
  Object.freeze({ id: 'l3-armor-crown', timeline: THEN, x: X(111.4), y: CROWN_Y, z: 8.4 }),
]);
/** The DMR, in the gap between the barriers on the pressure pier, which is the only way over the sump. */
export const WEAPON_PICKUP = Object.freeze({ id: 'l3-carbine', weapon: 'carbine', timeline: NOW, x: X(20.4), y: 0, z: 0 });

// ---------------------------------------------------------------------------------------------
// Enemies. Bounds keep every soldier on solid floor (they have no pathfinding).
// ---------------------------------------------------------------------------------------------
export const GROUPS = Object.freeze({
  scoutsNow: 'l3-scouts-now',
  scoutsThen: 'l3-scouts-then',
  shaftLow: 'l3-shaft-low',
  shaftHigh: 'l3-shaft-high',
  spillA: 'l3-spill-a',
  spillB: 'l3-spill-b',
  breach: 'l3-breach',
});
export const ALL_GROUPS = Object.freeze(Object.values(GROUPS));

const box = (minX, maxX, minZ, maxZ) => Object.freeze({ minX: X(minX), maxX: X(maxX), minZ, maxZ });
const ZONES = {
  pier: box(17, 24.4, -5.4, 5.4),
  landing: box(29.6, 33.4, -11, 11),
  terraceWest: box(8, 16.2, -11, 11),
  terraceEast: box(24.4, 33.4, -11, 11),
  gantry3: box(47.6, 52.8, 6.5, 8.1),
  planks6: box(45.4, 52.8, -8.1, -6.5),
  gantry6: box(35.8, 40.8, -8.1, -6.5),
  planks12: box(48.6, 53.4, 6.5, 8.1),
  sluice: box(56, 65.2, -8.2, 8.2),
  apronEast: box(94.8, 101.4, -15.2, 11),
  causeway: box(77, 101.4, -15.2, -9.8),
  mezzNow: box(102.6, 104.8, 5.8, 15.2),
  spillThen: box(70, 101.4, -11, 11),
  mezzThen: box(82, 104.8, -15.2, -12.6),
  crownNow: box(109, 129.2, -12.4, 12.4),
  breachN: box(109, 129.2, -17.4, 12.4),
  breachS: box(109, 129.2, -12.4, 17.4),
};
const WEST_YAW = -Math.PI / 2; // soldier yaw that faces -X
const asf = (id, timeline, x, y, z, zone, extra = {}) =>
  Object.freeze({
    id: `l3-${id}`,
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
const marksman = { role: 'marksman' };

export const ENEMY_SPECS = Object.freeze({
  // Voss's forward scouts: a pair on the pier and one behind them, then the ones holding the lobby.
  [GROUPS.scoutsNow]: Object.freeze([
    asf('sn1', NOW, 21.6, 0, -3.4, 'pier'),
    asf('sn2', NOW, 22.4, 0, 3.6, 'pier'),
    asf('sn3', NOW, 31.4, 0, 1.6, 'landing'),
  ]),
  [GROUPS.scoutsThen]: Object.freeze([
    asf('st1', THEN, 27.0, 0, -4.6, 'terraceEast', { patrol: [[27, -4.6], [27, 3]] }),
    asf('st2', THEN, 30.6, 0, 5.2, 'terraceEast', { patrol: [[30.6, 5.2], [26.4, 8.4]] }),
    asf('st3', THEN, 14.6, 0, 8.2, 'terraceWest', { patrol: [[14.6, 8.2], [14.6, -7.4]] }),
  ]),
  // Patrols on the ledges, each in the era where its ledge stands.
  [GROUPS.shaftLow]: Object.freeze([
    asf('hl1', NOW, 51.6, 3, 7.4, 'gantry3', { patrol: [[51.6, 7.4], [48.4, 7.4]] }),
    asf('hl2', THEN, 47.4, 6, -7.4, 'planks6', { patrol: [[47.4, -7.4], [52, -7.4]] }),
    asf('hl3', NOW, 36.8, 6, -7.4, 'gantry6'),
  ]),
  [GROUPS.shaftHigh]: Object.freeze([
    asf('hh1', THEN, 52.4, 12, 7.3, 'planks12'),
    asf('hh2', NOW, 61.0, DECK_Y, 3.6, 'sluice', { patrol: [[61, 3.6], [61, -3.6]] }),
    asf('hh3', NOW, 64.0, DECK_Y, -5.0, 'sluice'),
  ]),
  // Spillway, first wave: across the basin and on the 2650 mezzanine, with flankers in the exchange.
  [GROUPS.spillA]: Object.freeze([
    asf('sa1', NOW, 97.4, DECK_Y, -4.6, 'apronEast'),
    asf('sa2', NOW, 97.6, DECK_Y, 5.4, 'apronEast'),
    asf('sa3', NOW, 103.4, MEZZ_Y, 10.4, 'mezzNow', marksman),
    asf('sa4', THEN, 98.0, DECK_Y, 7.4, 'spillThen', { route: [[88, 9.8]] }),
    asf('sa5', THEN, 98.0, DECK_Y, -7.4, 'spillThen', { route: [[88, -9.8]] }),
    asf('sa6', THEN, 95.0, MEZZ_Y, -14.0, 'mezzThen', { patrol: [[95, -14], [85, -14]] }),
  ]),
  [GROUPS.spillB]: Object.freeze([
    asf('sb1', NOW, 99.6, DECK_Y, 0.6, 'apronEast', armored),
    asf('sb2', NOW, 100.4, DECK_Y, -12.6, 'causeway', { route: [[90, -12.4], [80, -12.4]] }),
    asf('sb3', NOW, 99.8, DECK_Y, 8.6, 'apronEast'),
    asf('sb4', THEN, 99.6, DECK_Y, 0.0, 'spillThen', armored),
    asf('sb5', THEN, 98.4, DECK_Y, -5.6, 'spillThen', { route: [[86, -8]] }),
  ]),
  // The breach squad comes through the two service doors, with two more waiting in 2411.
  [GROUPS.breach]: Object.freeze([
    asf('br1', NOW, 124.0, CROWN_Y, -15.4, 'breachN', { ...armored, route: [[124, -11], [121.4, -7]] }),
    asf('br2', NOW, 124.0, CROWN_Y, -17.0, 'breachN', { route: [[124, -11], [117, -9.4]] }),
    asf('br3', NOW, 124.0, CROWN_Y, 15.4, 'breachS', { route: [[124, 11], [120.6, 8]] }),
    asf('br4', NOW, 124.0, CROWN_Y, 17.0, 'breachS', { route: [[124, 11], [127, 5.6]] }),
    asf('br5', THEN, 126.6, CROWN_Y, 4.4, 'crownNow', armored),
    asf('br6', THEN, 127.0, CROWN_Y, -5.6, 'crownNow', marksman),
  ]),
});

// ---------------------------------------------------------------------------------------------
// Cover: low boxes { timeline, minX, maxX, minZ, maxZ, y, h, kind }.
// ---------------------------------------------------------------------------------------------
const cover = (id, timeline, x0, z0, x1, z1, y, kind, h = 1.15) => Object.freeze({ id, timeline, minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, y, h, kind });
export const COVER = Object.freeze([
  cover('a1', NOW, 5.6, -4.4, 6.3, -2.2, 0, 'barrier'),
  cover('a2', NOW, 5.6, 2.2, 6.3, 4.4, 0, 'barrier'),
  cover('a3', NOW, 19.2, -5.0, 19.9, -2.6, 0, 'barrier'),
  cover('a4', NOW, 19.2, 2.6, 19.9, 5.0, 0, 'barrier'),
  cover('a5', NOW, 30.2, -3.2, 30.9, -1.0, 0, 'barrier'),
  cover('a6', THEN, 5.0, -8.6, 6.6, -4.4, 0, 'planter', 0.95),
  cover('a7', THEN, 5.0, 4.4, 6.6, 8.6, 0, 'planter', 0.95),
  cover('a8', THEN, 11.0, -3.2, 12.4, -0.6, 0, 'timber'),
  cover('a9', THEN, 25.4, 0.8, 26.4, 3.2, 0, 'timber'),
  cover('a10', THEN, 28.4, -8.4, 29.8, -5.0, 0, 'planter', 0.95),
  cover('a11', THEN, 28.6, 6.6, 30.0, 9.6, 0, 'planter', 0.95),
  cover('s1', NOW, 59.2, 1.2, 59.9, 3.6, DECK_Y, 'barrier'),
  cover('s2', NOW, 62.2, -4.4, 62.9, -2.2, DECK_Y, 'barrier'),
  cover('s3', THEN, 59.4, -1.6, 61.6, 0.2, DECK_Y, 'timber'),
  cover('p1', NOW, 73.0, -6.6, 73.7, -4.0, DECK_Y, 'barrier'),
  cover('p2', NOW, 73.0, 4.0, 73.7, 6.6, DECK_Y, 'barrier'),
  cover('p3', NOW, 84.9, -0.7, 85.6, 0.7, DECK_Y, 'barrier'),
  cover('p4', NOW, 95.6, -6.0, 96.3, -3.6, DECK_Y, 'barrier'),
  cover('p5', NOW, 95.6, 3.8, 96.3, 6.2, DECK_Y, 'barrier'),
  cover('p6', NOW, 98.4, -1.2, 99.1, 1.2, DECK_Y, 'barrier'),
  cover('p7', NOW, 84.4, -13.2, 85.1, -11.0, DECK_Y, 'barrier'),
  cover('p8', THEN, 74.0, -8.4, 75.4, -5.2, DECK_Y, 'planter', 0.95),
  cover('p9', THEN, 74.0, 5.2, 75.4, 8.4, DECK_Y, 'planter', 0.95),
  cover('p10', THEN, 79.4, -3.6, 81.0, -1.4, DECK_Y, 'timber'),
  cover('p11', THEN, 85.2, 3.0, 87.0, 5.0, DECK_Y, 'timber'),
  cover('p12', THEN, 91.4, -5.6, 92.6, -2.6, DECK_Y, 'timber'),
  cover('p13', THEN, 95.4, 4.6, 96.8, 8.0, DECK_Y, 'planter', 0.95),
  cover('p14', THEN, 95.4, -7.4, 96.8, -4.6, DECK_Y, 'planter', 0.95),
  cover('c1', NOW, 111.8, -3.4, 112.5, -1.0, CROWN_Y, 'barrier'),
  cover('c2', NOW, 113.6, 3.4, 114.3, 5.8, CROWN_Y, 'barrier'),
  cover('c3', NOW, 118.0, -8.6, 120.4, -7.9, CROWN_Y, 'barrier'),
  cover('c4', NOW, 118.0, 7.0, 120.4, 7.7, CROWN_Y, 'barrier'),
  cover('c5', NOW, 126.0, -3.4, 126.7, -1.0, CROWN_Y, 'barrier'),
  cover('c6', NOW, 126.0, 1.4, 126.7, 3.8, CROWN_Y, 'barrier'),
  cover('c7', THEN, 111.4, -1.8, 112.8, 1.8, CROWN_Y, 'planter', 0.95),
  cover('c8', THEN, 114.4, 6.0, 118.0, 7.4, CROWN_Y, 'planter', 0.95),
  cover('c9', THEN, 114.4, -8.4, 118.0, -7.0, CROWN_Y, 'planter', 0.95),
  cover('c10', THEN, 124.6, -4.4, 126.0, -1.4, CROWN_Y, 'timber'),
  cover('c11', THEN, 124.6, 1.4, 126.0, 4.0, CROWN_Y, 'timber'),
]);

/** Soldiers take cover on the east side of a piece: Holt always comes from the west. */
export const COVER_POINTS = Object.freeze(
  COVER.map((c) => Object.freeze({ id: `l3-cp-${c.id}`, timeline: c.timeline, x: c.maxX + 0.75, y: c.y, z: (c.minZ + c.maxZ) / 2 }))
);

/** Glow pools for the height fog pass (render/fogVolumes.js, at most 8). */
export const FOG_VOLUMES = Object.freeze([
  { x: X(12), y: -2.2, z: 0, r: 8.0, color: [0.05, 0.24, 0.36], strength: 0.4 },
  { x: X(20), y: 7.0, z: -4, r: 6.0, color: [0.14, 0.26, 0.38], strength: 0.3 },
  { x: X(44), y: 3.0, z: 0, r: 7.5, color: [0.05, 0.24, 0.34], strength: 0.36 },
  { x: X(44), y: 17.0, z: 0, r: 8.0, color: [0.18, 0.3, 0.42], strength: 0.34 },
  { x: X(60.5), y: 15.4, z: -6.4, r: 4.0, color: [0.5, 0.26, 0.06], strength: 0.3 },
  { x: X(85), y: 9.6, z: 0, r: 7.0, color: [0.05, 0.26, 0.38], strength: 0.24 },
  { x: X(99), y: 18.0, z: 8, r: 6.5, color: [0.5, 0.24, 0.06], strength: 0.26 },
  { x: X(120), y: 21.4, z: 0, r: 7.0, color: [0.1, 0.3, 0.4], strength: 0.36 },
]);

/** Lighting zone (render/lighting.js) for a world x inside this level. */
export function spineZoneFor(x) {
  if (x < X(34.3)) return 'spine-atrium';
  if (x < X(66.3)) return 'spine-shaft';
  if (x < X(106.3)) return 'spine-spillway';
  return 'spine-crown';
}
/** Which of the four built sections a world x is in, for culling. */
export const sectionFor = (x) => (x < X(34.3) ? 0 : x < X(66.3) ? 1 : x < X(106.3) ? 2 : 3);
/** The walking level the ground mist lies on. */
export const mistFloorFor = (x) => (x < X(54) ? 0 : x < X(106.3) ? DECK_Y : CROWN_Y);

/** Below this Holt is in the water. */
export function fallLimitFor(x) {
  if (x < X(54)) return SUMP_WATER_Y - 0.1;
  if (x < X(106)) return BASIN_WATER_Y - 0.1;
  return CROWN_Y - 3;
}

export const isSpineX = (x) => x > ORIGIN_X - 40 && x < ORIGIN_X + 200;
