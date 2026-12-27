/**
 * Level 2, THE SCRUBBER HALLS: the plan. Pure data (no three.js), shared by the level builder, the
 * mission, the debug hook and the unit tests.
 *
 * Everything runs east along +X from ORIGIN_X, far outside level 1. Both eras share the same shell:
 *   intake   x  0..30   sump basins under steel catwalks | tiled plant lobby
 *   gallery  x 30..66   catwalk gone, open shaft         | glass walk over the pools, hydro beds
 *   core     x 67..105  stalled rotor over the sump      | rotor spinning under a glass floor
 *   airlock  x 105..112 Wren's relay airlock
 * Heights: walking level y 0, intake basins y -0.9 (a jump gets you out), upper ring y 4.
 * The gallery shaft and the core pit have no floor, so a shift over them is refused.
 */

export const ORIGIN_X = 400;
const X = (x) => ORIGIN_X + x;

export const DOOR_HALF = 1.6;
export const DOOR_H = 3.4;
export const BASIN_Y = -0.9;
export const RING_Y = 4.0;

export const INTAKE = Object.freeze({ minX: X(0), maxX: X(30), halfZ: 11, height: 9 });
export const GALLERY = Object.freeze({ minX: X(30.6), maxX: X(66), halfZ: 9, height: 10, gapMinX: X(38), gapMaxX: X(56) });
export const CORE = Object.freeze({
  x: X(86),
  z: 0,
  radius: 19,
  height: 13,
  pitHalf: 7.5,
  bladeHalf: 1.3,
  hubHalf: 1.9,
  ringInner: 10.4,
  ringOuter: 13.2,
  // NOW only: the floor has fallen in here on both sides, so the rotor is the only way across.
  trenchMinX: X(88),
  trenchMaxX: X(92),
  // THEN only: the stair up to the ring, along the south wall.
  stairMinX: X(76),
  stairMaxX: X(84),
  stairMinZ: 13.4,
  stairMaxZ: 15.6,
  landingMaxX: X(86.6),
});
export const AIRLOCK = Object.freeze({ minX: X(105.2), maxX: X(112), halfZ: 2.4, height: 3.6 });

/** The relay lift's well, a staging set for the ending cutscene (cinematics/liftShaft.js), clear of the level. */
export const RELAY_SHAFT = Object.freeze({ x: X(140), y: 0 });

/** Drums standing in the intake basins: [x, z]. */
export const DRUMS = Object.freeze([[X(10.8), -4.5], [X(19.2), -4.5], [X(10.8), 4.5], [X(19.2), 4.5]]);
export const DRUM_RADIUS = 1.9;

export const DOORS = Object.freeze({
  gallery: Object.freeze({ id: 'gallery', x: X(30.3) }),
  core: Object.freeze({ id: 'core', x: X(66.3) }),
  airlock: Object.freeze({ id: 'airlock', x: X(104.9) }),
});

const EAST = -Math.PI / 2; // player yaw that looks along +X
const spawn = (x, y, z, yaw = EAST, pitch = 0) => Object.freeze({ x: X(x), y, z, yaw, pitch });
export const SPAWNS = Object.freeze({
  intake: spawn(2.6, 0, 0),
  gallery: spawn(32.6, 0, 0),
  galleryEast: spawn(58.4, 0, 0),
  coreDoor: spawn(63.0, 0, 0),
  core: spawn(70.2, 0, 0),
  ringEast: spawn(97.6, RING_Y, 6.0, 0),
  coreEast: spawn(97.0, 0, 0),
});

export const TRIGGERS = Object.freeze({
  /** Edge of the collapsed catwalk: Wren's shift hint. */
  galleryEdge: Object.freeze({ minX: X(33.4) }),
  galleryCrossed: Object.freeze({ minX: X(56.6) }),
  coreEntered: Object.freeze({ minX: X(69.4) }),
  airlock: Object.freeze({ minX: X(107.6), halfZ: 2.4 }),
});

/** Things with a USE prompt. `timeline` is the era where they work. */
export const CONSOLE = Object.freeze({ id: 'fan-override', x: X(61.0), y: 0, z: -7.9, timeline: 0, reach: 2.3 });
export const VALVE = Object.freeze({ id: 'purge-valve', x: X(98.9), y: RING_Y, z: 0, timeline: 1, reach: 2.2 });

/** Ammo and first aid lockers, one use each per run or respawn. */
export const CACHES = Object.freeze([
  Object.freeze({ id: 'intake', timeline: 1, x: X(4.6), y: 0, z: -9.6 }),
  Object.freeze({ id: 'gallery', timeline: 0, x: X(35.4), y: 0, z: 7.9 }),
  Object.freeze({ id: 'gallery-east', timeline: 0, x: X(64.0), y: 0, z: 7.9 }),
  Object.freeze({ id: 'core-now', timeline: 1, x: X(74.0), y: 0, z: -9.2 }),
  Object.freeze({ id: 'core-then', timeline: 0, x: X(98.4), y: 0, z: 9.6 }),
]);
export const ARMOR = Object.freeze([
  Object.freeze({ id: 'l2-armor-intake', timeline: 1, x: X(28.0), y: 0, z: 8.6 }),
  Object.freeze({ id: 'l2-armor-gallery', timeline: 0, x: X(58.0), y: 0, z: 0.0 }),
  Object.freeze({ id: 'l2-armor-core', timeline: 0, x: X(86.0), y: 0, z: -15.6 }),
  Object.freeze({ id: 'l2-armor-ring', timeline: 0, x: X(86.0), y: RING_Y, z: -11.8 }),
]);
/** The breaching shotgun, just inside the gallery door: the only way on, in the era Holt walks through it. */
export const WEAPON_PICKUP = Object.freeze({ id: 'l2-shotgun', weapon: 'shotgun', timeline: 1, x: X(32.2), y: 0, z: 0 });

// ---------------------------------------------------------------------------------------------
// Enemies. Bounds keep every soldier on solid floor (they have no pathfinding).
// ---------------------------------------------------------------------------------------------
export const GROUPS = Object.freeze({
  intakeA: 'l2-intake-a',
  intakeB: 'l2-intake-b',
  galleryThen: 'l2-gallery-then',
  galleryNow: 'l2-gallery-now',
  coreA: 'l2-core-a',
  coreB: 'l2-core-b',
  breach: 'l2-breach',
});
export const ALL_GROUPS = Object.freeze(Object.values(GROUPS));

const box = (minX, maxX, minZ, maxZ) => Object.freeze({ minX: X(minX), maxX: X(maxX), minZ, maxZ });
const ZONES = {
  intakeEast: box(22.6, 29.4, -10.4, 10.4),
  intakeNorth: box(8.4, 29.4, -10.4, -8.1),
  intakeSouth: box(8.4, 29.4, 8.1, 10.4),
  galleryThen: box(40.0, 65.2, -8.3, 8.3),
  galleryNow: box(57.0, 65.2, -8.3, 8.3),
  coreEast: box(94.4, 103.4, -9.5, 9.5),
  coreBreach: box(94.4, 111.2, -9.5, 9.5),
  coreThen: box(73.0, 103.0, -12.6, 12.6),
  ringEast: box(96.9, 98.7, -12.6, 12.6),
  ringNorth: box(84.6, 98.7, -12.7, -10.9),
};
const WEST_YAW = -Math.PI / 2; // soldier yaw that faces -X
const asf = (id, timeline, x, y, z, zone, extra = {}) =>
  Object.freeze({
    id: `l2-${id}`,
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
  });
const armored = { health: 220, armored: true };
const marksman = { role: 'marksman' };

export const ENEMY_SPECS = Object.freeze({
  [GROUPS.intakeA]: Object.freeze([
    asf('ia1', 1, 26.2, 0, -3.6, 'intakeEast'),
    asf('ia2', 1, 26.6, 0, 3.8, 'intakeEast'),
    asf('ia3', 1, 24.0, 0, -9.2, 'intakeNorth', { route: [[17.0, -9.2]] }),
  ]),
  [GROUPS.intakeB]: Object.freeze([
    asf('ib1', 1, 28.4, 0, 0.6, 'intakeEast'),
    asf('ib2', 1, 27.0, 0, 9.2, 'intakeSouth', { route: [[16.0, 9.2], [10.0, 9.2]] }),
    asf('ib3', 1, 28.4, 0, -6.4, 'intakeEast'),
  ]),
  [GROUPS.galleryThen]: Object.freeze([
    asf('gt1', 0, 48.0, 0, 0.0, 'galleryThen', { patrol: [{ x: X(48), z: 0 }, { x: X(54), z: 0.4 }] }),
    asf('gt2', 0, 51.0, 0, -6.6, 'galleryThen', { patrol: [{ x: X(51), z: -6.6 }, { x: X(44), z: -6.6 }] }),
    asf('gt3', 0, 58.5, 0, 6.4, 'galleryThen', { patrol: [{ x: X(58.5), z: 6.4 }, { x: X(50), z: 6.6 }] }),
    asf('gt4', 0, 62.0, 0, -3.0, 'galleryThen', marksman),
  ]),
  [GROUPS.galleryNow]: Object.freeze([
    asf('gn1', 1, 59.0, 0, -4.4, 'galleryNow'),
    asf('gn2', 1, 60.4, 0, 4.6, 'galleryNow'),
  ]),
  // Core, first wave: a section on the far side in 2650, two of them up on the ring, flankers in 2411.
  [GROUPS.coreA]: Object.freeze([
    asf('ca1', 1, 97.2, 0, -5.6, 'coreEast'),
    asf('ca2', 1, 97.2, 0, 5.8, 'coreEast'),
    asf('ca3', 1, 97.8, RING_Y, -4.0, 'ringEast'),
    asf('ca4', 0, 97.0, 0, -8.6, 'coreThen', { route: [[90.0, -11.4], [79.0, -11.4]] }),
    asf('ca5', 0, 97.0, 0, 8.6, 'coreThen', { route: [[90.0, 11.4], [79.0, 11.4]] }),
  ]),
  // Second wave: armored troopers, one in each era, and a marksman on the north ring.
  [GROUPS.coreB]: Object.freeze([
    asf('cb1', 1, 100.2, 0, 1.2, 'coreEast', armored),
    asf('cb2', 1, 90.0, RING_Y, -11.8, 'ringNorth', marksman),
    asf('cb3', 0, 99.0, 0, 0.0, 'coreThen', armored),
    asf('cb4', 0, 97.0, 0, -7.0, 'coreThen', { route: [[88.0, -11.4], [77.0, -10.0]] }),
  ]),
  // After the purge: the breach squad comes out of the airlock itself.
  [GROUPS.breach]: Object.freeze([
    asf('br1', 1, 108.0, 0, -1.0, 'coreBreach', { ...armored, route: [[101.4, -1.0], [98.0, -4.6]] }),
    asf('br2', 1, 109.2, 0, 1.0, 'coreBreach', { route: [[101.4, 0.8], [98.4, 5.6]] }),
    asf('br3', 1, 110.4, 0, -1.0, 'coreBreach', { route: [[101.4, -0.8], [100.0, -8.0]] }),
    asf('br4', 1, 110.6, 0, 1.0, 'coreBreach', { ...armored, route: [[101.4, 0.8], [99.4, 1.8]] }),
  ]),
});

const cp = (id, timeline, x, z, y = 0) => Object.freeze({ id: `l2-cp-${id}`, timeline, x: X(x), y, z });
export const COVER_POINTS = Object.freeze([
  cp('i1', 1, 25.4, -5.2),
  cp('i2', 1, 25.4, 5.2),
  cp('i3', 1, 27.6, 0.0),
  cp('i4', 1, 18.6, -9.2),
  cp('i5', 1, 15.4, 9.2),
  cp('gn1', 1, 60.2, -3.0),
  cp('gn2', 1, 60.2, 3.0),
  cp('gt1', 0, 45.6, -5.4),
  cp('gt2', 0, 51.6, 5.4),
  cp('gt3', 0, 57.4, -5.4),
  cp('gt4', 0, 60.4, 3.0),
  cp('c1', 1, 98.6, -4.4),
  cp('c2', 1, 98.6, 4.4),
  cp('c3', 1, 101.6, 0.0),
  cp('ct1', 0, 76.6, -6.4),
  cp('ct2', 0, 76.6, 6.4),
  cp('ct3', 0, 96.4, -8.4),
  cp('ct4', 0, 96.4, 8.4),
]);

/** Glow pools for the height fog pass (render/fogVolumes.js, at most 8): sodium lamps, algae, the hot pit. */
export const FOG_VOLUMES = Object.freeze([
  { x: X(4.5), y: 5.0, z: 0, r: 5.0, color: [0.5, 0.2, 0.05], strength: 0.34 },
  { x: X(26), y: 4.8, z: -5.0, r: 5.5, color: [0.52, 0.18, 0.04], strength: 0.36 },
  { x: X(47), y: -3.2, z: 0, r: 8.5, color: [0.05, 0.3, 0.27], strength: 0.4 },
  { x: X(60.4), y: 5.0, z: -3.6, r: 5.5, color: [0.52, 0.18, 0.04], strength: 0.38 },
  { x: X(75), y: 7.0, z: -6, r: 6.5, color: [0.5, 0.2, 0.05], strength: 0.34 },
  { x: X(86), y: -2.4, z: 0, r: 8.0, color: [0.5, 0.14, 0.02], strength: 0.27 },
  { x: X(97.4), y: 7.6, z: 0, r: 6.5, color: [0.52, 0.18, 0.04], strength: 0.34 },
  { x: X(103.6), y: 3.4, z: 0, r: 4.0, color: [0.05, 0.3, 0.28], strength: 0.3 },
]);

/** Lighting zone (render/lighting.js) for a world x inside this level. */
export function scrubberZoneFor(x) {
  if (x < X(30.3)) return 'scrubber-intake';
  if (x < X(66.6)) return 'scrubber-gallery';
  return 'scrubber-core';
}

export const isScrubberX = (x) => x > ORIGIN_X - 40 && x < ORIGIN_X + 200;
