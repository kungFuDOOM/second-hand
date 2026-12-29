/**
 * Level 7, BULWARK: the plan. Pure data and pure functions (no three.js), shared by the level builder, the walker, the
 * lighting, the mission, the debug hook and the unit tests.
 *
 * One square, 130 m by 68 m, x east from ORIGIN_X, z south. 2650 is the Tier 3 Commons with Ration Blocks 15 to 19
 * round it; 2411 is the Harbourside on the night of the Lantern Festival, open to the water on its south side.
 *   terrace  x  4..34,  z -34..-20, y 6     Block 17's own terrace                   | the first festival rooftop
 *   stairs   x 34..44,  z -26..-22          down to the Commons                      | down to the street
 *   square   x  0..130, z -20..34           the Bulwark walks its middle, along x    | the festival street and the quay
 *   climb    x 32..66,  z -34..5,  y 6..14.4                                         | rooftops, scaffolds, lantern tower
 * The top of the lantern tower is level with the Bulwark's deck: that is the way aboard.
 */
export const ORIGIN_X = 6000;
const X = (x) => ORIGIN_X + x;
export const THEN = 0;
export const NOW = 1;
export const EAST = -Math.PI / 2; // player yaw: forward is (-sin yaw, -cos yaw)
export const WEST = Math.PI / 2;
export const SOUTH = Math.PI;
export const NORTH = 0;

export const SQUARE = Object.freeze({ minX: X(0), maxX: X(130), minZ: -34, maxZ: 34 });
/** 2411: the edge of the quay. Beyond it is the harbour. */
export const QUAY_Z = 27;
export const SEA_Y = -2.6;
export const BLOCK_H = 46; // the walls of the blocks round the Commons
export const FALL_LIMIT = -6;

const box = (x0, x1, z0, z1, extra = {}) => Object.freeze({ minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, ...extra });
export const TERRACE = box(4, 34, -34, -20, { y: 6 });
/** Both eras: twenty steps of 0.3 m going down east. */
export const STAIRS = box(34, 44, -26, -22, { y: 6, steps: 20 });

// ---------------------------------------------------------------------------------------------
// 2411: the way up. `flights` climb along +x or +z.
// ---------------------------------------------------------------------------------------------
const TOP = 14.4;
export const ROOFS = Object.freeze([
  Object.freeze({ id: 'chandler', ...box(4, 34, -34, -20), y: 6 }),
  Object.freeze({ id: 'sail-loft', ...box(34, 50, -34, -26.4), y: 7.2 }),
  Object.freeze({ id: 'customs', ...box(50, 72, -34, -20), y: 10.8 }),
]);
export const FLIGHTS = Object.freeze([
  Object.freeze({ id: 'f1', ...box(32, 34, -32.6, -29.8), axis: 'x', y0: 6, y1: 7.2, steps: 4 }),
  Object.freeze({ id: 'f2', ...box(44, 50, -31.6, -29), axis: 'x', y0: 7.2, y1: 10.8, steps: 12 }),
  Object.freeze({ id: 'f3', ...box(56.4, 58.8, -20, -14), axis: 'z', y0: 10.8, y1: TOP, steps: 12 }),
]);
/** The lantern tower: a scaffold in the street, its top platform, and the gantry that reaches out over the middle. */
export const TOWER = Object.freeze({ ...box(54.5, 65.5, -14, -8.6), y: TOP });
export const GANTRY = Object.freeze({ ...box(58.4, 61.6, -8.6, 4.6), y: TOP });

// ---------------------------------------------------------------------------------------------
// The Bulwark. Its bow points west; everything on it is an offset from the middle of the deck, y from the deck plate.
// ---------------------------------------------------------------------------------------------
export const DECK_Y = 13.6; // deck plate above the ground, standing
export const DECK = Object.freeze({ halfX: 13, halfZ: 6.4, thick: 4.6 });
/** Hips, bow to stern, north then south. */
export const HIPS = Object.freeze([-9.6, 0, 9.6].flatMap((x) => [-1, 1].map((s) => Object.freeze({ x, y: -0.5, z: s * 7.4, side: s }))));
export const FOOT_Z = 13.2; // feet from the middle line
export const FOOT_R = 1.75;
/** The orange joint on each hip: what has to go. */
export const ACTUATORS = Object.freeze(HIPS.map((h, i) => Object.freeze({ index: i, x: h.x, y: 0.75, z: h.side * 7.5, r: 1.15 })));
export const CORE = Object.freeze({ x: 0, y: 1.5, z: 0, r: 1.35, half: 2.1, h: 3.0 });
export const CANNON = Object.freeze({ x: -14.2, y: -2.4, z: 0 });
/** What stands on the deck, in deck space. */
const fit = (id, x0, x1, z0, z1, h, kind) => Object.freeze({ id, minX: x0, maxX: x1, minZ: z0, maxZ: z1, h, kind });
export const DECK_SOLIDS = Object.freeze([
  fit('core', -CORE.half, CORE.half, -CORE.half, CORE.half, CORE.h, 'core'),
  fit('cabin', -12.6, -9.4, -3.1, 3.1, 3.2, 'cabin'),
  fit('crate-a', -6.9, -5.4, -4.4, -2.6, 1.15, 'crate'),
  fit('crate-b', -6.4, -4.9, 2.5, 4.3, 1.15, 'crate'),
  fit('winch', 11.2, 12.5, -1.6, 1.6, 1.2, 'winch'),
]);
/** Where a step on the deck starts, in deck space. */
export const DECK_SPAWN = Object.freeze({ x: 8.2, y: 0.05, z: 0, yaw: WEST });

/** Where the walker goes in each part of the level: it strides to and fro between two x (local). */
export const PATROLS = Object.freeze({
  arrive: Object.freeze({ from: 122, to: 100, start: 124 }),
  hunt: Object.freeze({ from: 104, to: 66, start: 100 }),
  station: Object.freeze({ from: 56, to: 49.5, start: 55 }), // under the gantry the whole time
  deck: Object.freeze({ from: 80, to: 46, start: 54 }),
  core: Object.freeze({ from: 66, to: 54, start: 62 }),
});
/** Where it comes down, and where Holt gets up again: clear ground in both eras. */
export const WRECK = Object.freeze({ x: X(58), z: 0, deckY: 4.2 });

// ---------------------------------------------------------------------------------------------
// Places.
// ---------------------------------------------------------------------------------------------
const spot = (x, y, z, yaw = EAST, pitch = 0) => Object.freeze({ x: X(x), y, z, yaw, pitch });
export const SPAWNS = Object.freeze({
  roof: spot(9, 6, -25, EAST - 0.25),
  rack: spot(20, 6, -24, NORTH),
  door: spot(13, 6, -27.5, NORTH),
  stairs: spot(33, 6, -24, EAST),
  square: spot(47, 0, -22, EAST - 0.5),
  climb: spot(47, 0, -21, WEST - 0.4),
  gantry: spot(60, TOP, -7.4, SOUTH),
  stand: spot(83, 0, 0, EAST),
});
export const TRIGGERS = Object.freeze({
  /** Far enough along the first roof to see over the edge. */
  roofEdge: X(15),
  commons: Object.freeze({ minX: X(43.4), maxY: 1.2 }),
  tower: Object.freeze({ minY: TOP - 0.4, minX: X(54) }),
  gantry: Object.freeze({ minZ: -5.4 }),
});
export const LANCE_RACK = Object.freeze({ id: 'cinder-rack', x: X(20), y: 6, z: -28.2, timeline: NOW, reach: 2.4 });
/** Doors the Bulwark has sealed. `out`: the way the door faces. The first one is Nell's. */
const door = (id, block, x, y, z, out, half = 1.6, h = 3.1) => Object.freeze({ id, block, x: X(x), y, z, out, half, h });
export const DOORS = Object.freeze([
  door('nell', 17, 13, 6, -34, 1),
  door('d16', 16, 74, 0, -34, 1, 2.0, 3.6),
  door('d15', 15, 104, 0, -34, 1, 2.0, 3.6),
  door('d18', 18, 46, 0, 34, -1, 2.0, 3.6),
  door('d19', 19, 96, 0, 34, -1, 2.0, 3.6),
]);
export const JACKAL_SPOT = Object.freeze({ x: X(50), y: 0, z: -27, yaw: EAST });

const cache = (id, timeline, x, y, z) => Object.freeze({ id, timeline, x: X(x), y, z });
export const CACHES = Object.freeze([
  cache('terrace', NOW, 28, 6, -32.6),
  cache('commons-n', NOW, 62, 0, -32.6),
  cache('commons-s', NOW, 70, 0, 32.6),
  cache('commons-e', NOW, 118, 0, -20),
  cache('tower', THEN, 64.4, TOP, -12.6),
]);
export const ARMOR = Object.freeze([
  Object.freeze({ id: 'l7-armor-terrace', timeline: NOW, x: X(31), y: 6, z: -32.4 }),
  Object.freeze({ id: 'l7-armor-square', timeline: NOW, x: X(84), y: 0, z: 31 }),
  Object.freeze({ id: 'l7-armor-tower', timeline: THEN, x: X(55.6), y: TOP, z: -9.6 }),
]);

/** Low cover on the Commons, clear of the lanes the feet come down in. */
const cover = (id, x0, x1, z0, z1, kind, h = 1.15) => Object.freeze({ id, timeline: NOW, minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, y: 0, h, kind });
export const COVER = Object.freeze([
  cover('c1', 58, 60, -20.5, -19.4, 'barrier'),
  cover('c2', 66, 70, -7.4, -5.6, 'planter'),
  cover('c3', 76, 80, 4.2, 6.0, 'planter'),
  cover('c4', 86, 88, -21, -19.9, 'barrier'),
  cover('c5', 90, 94, -4.6, -2.8, 'planter'),
  cover('c6', 78, 80, 20.4, 21.5, 'barrier'),
  cover('c7', 98, 100, 19.6, 20.7, 'barrier'),
  cover('c8', 104, 108, 5.0, 6.8, 'planter'),
  cover('c9', 58, 62, 5.4, 7.2, 'planter'),
  cover('c10', 110, 112, -22, -20.9, 'barrier'),
  cover('k1', 68, 71.6, 22.5, 25.5, 'kiosk', 2.9),
  cover('k2', 96, 99.6, -27.5, -24.5, 'kiosk', 2.9),
  cover('k3', 114, 117.6, 17, 20, 'kiosk', 2.9),
]);
export const COVER_POINTS = Object.freeze(COVER.filter((c) => c.h < 2).map((c) => Object.freeze({ id: `l7-cp-${c.id}`, timeline: NOW, x: c.maxX + 0.75, y: 0, z: (c.minZ + c.maxZ) / 2 })));

/** 2411: what stands in the festival street. The middle of the square, where Holt comes back, stays clear. */
const stall = (id, x0, x1, z0, z1, h, kind) => Object.freeze({ id, timeline: THEN, minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, y: 0, h, kind });
export const STALLS = Object.freeze([
  stall('band', 22, 31, 7, 14, 0.9, 'bandstand'),
  stall('s1', 46, 49.4, 11, 13.4, 2.6, 'stall'),
  stall('s2', 54, 57.4, 14.4, 16.8, 2.6, 'stall'),
  stall('s3', 68, 71.4, 11, 13.4, 2.6, 'stall'),
  stall('s4', 96, 99.4, 10, 12.4, 2.6, 'stall'),
  stall('s5', 104, 107.4, 13.4, 15.8, 2.6, 'stall'),
  stall('s6', 90, 93.4, -17.6, -15.2, 2.6, 'stall'),
  stall('s7', 108, 111.4, -17.6, -15.2, 2.6, 'stall'),
]);
/** Legs of the scaffold in the street. */
export const TOWER_POSTS = Object.freeze([55, 65].flatMap((x) => [-13.5, -9.1].map((z) => Object.freeze({ x: X(x), z, half: 0.22 }))));

/** Sealed walls of 2650 and house fronts of 2411 on the north side, for whoever needs to know where the street ends. */
export const northEdge = (x) => (x < X(44) ? -20 : -34);

/** Everything the Jackal can hit, per era (see `world` in vehicle/jackal.js). */
export const SOLIDS = Object.freeze([
  Object.freeze([
    ...STALLS.map((s) => Object.freeze({ ...s })),
    ...ROOFS.slice(1).map((r) => Object.freeze({ id: r.id, minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, h: r.y })),
    Object.freeze({ id: 'terrace', minX: TERRACE.minX, maxX: STAIRS.maxX, minZ: -34, maxZ: -20, h: 6 }),
    Object.freeze({ id: 'tower', minX: TOWER.minX, maxX: TOWER.maxX, minZ: TOWER.minZ, maxZ: TOWER.maxZ, h: 14 }),
    Object.freeze({ id: 'north', minX: X(72), maxX: X(130), minZ: -34, maxZ: -20, h: 12 }),
    Object.freeze({ id: 'quay', minX: X(0), maxX: X(130), minZ: QUAY_Z - 0.6, maxZ: 40, h: 1.2 }),
  ]),
  Object.freeze([
    ...COVER,
    Object.freeze({ id: 'terrace', minX: TERRACE.minX, maxX: STAIRS.maxX, minZ: -34, maxZ: -20, h: 6 }),
  ]),
]);

// ---------------------------------------------------------------------------------------------
// Zones (render/bulwarkLights.js).
// ---------------------------------------------------------------------------------------------
export const BULWARK_ZONES = Object.freeze(['l7-terrace', 'l7-square', 'l7-high']);
export function bulwarkZoneFor(x, y = 0) {
  if (y > 9) return 'l7-high';
  return x < X(36) ? 'l7-terrace' : 'l7-square';
}
export const isBulwarkX = (x) => x > ORIGIN_X - 40;
export const mistFloorFor = () => 0;

/** Where the Jackal drives: see `world` in vehicle/jackal.js. */
export const DRIVE_WORLD = Object.freeze({
  solids: Object.freeze(SOLIDS.map((list) => Object.freeze([...list].sort((a, b) => a.minX - b.minX)))),
  groundAt: (timeline, x, z) => (x < SQUARE.minX || x > SQUARE.maxX || z < SQUARE.minZ || z > SQUARE.maxZ ? -Infinity : 0),
  minX: SQUARE.minX,
  maxX: SQUARE.maxX,
  minZ: SQUARE.minZ,
  maxZ: SQUARE.maxZ,
  free: true,
});
