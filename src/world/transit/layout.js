/**
 * Level 6, TRANSIT SPINE: the plan. Pure data and pure functions (no three.js), shared by the level builder, the
 * vehicle, the pursuit, the lighting, the mission, the debug hook and the unit tests.
 *
 * Runs east along +X from ORIGIN_X on one deck, three lanes wide. 2650 is the arc's internal maglev spine under
 * total lockdown; 2411 is Merrow's elevated tramway and the Harbour Bridge on 6 October, busy with trams.
 *   bay    x    0..60    ASF staging bay: the Jackal, the notice screens     | tram depot, doors open
 *   run a  x   60..1700  the drive: gates and missing spans                  | tramway traffic, stopped trams
 *   gate   x 1700..1764  the main lockdown gate and its control room (+Z)    | bridge keeper's house and tram stop
 *   run b  x 1764..2874  the spine run                                       | the bridge approach
 *   bridge x 2874..3090  broken span, then the Block 17 overlook (from 2990) | open lift span, then the bridge crown
 * What is shut in one era is open in the other, so every block on the way is passed by shifting at speed.
 */
export const ORIGIN_X = 2000;
const X = (x) => ORIGIN_X + x;
export const THEN = 0;
export const NOW = 1;
export const EAST = -Math.PI / 2; // player and vehicle yaw that looks along +X (forward is -sin yaw, -cos yaw)

export const DECK_HALF = 7; // half width of the drivable deck
export const LANE_W = 4.2;
export const LANES = Object.freeze([-LANE_W, 0, LANE_W]); // z of the three lanes
export const PARAPET_H = 1.2; // the walls along both edges of the deck, at |z| 7.0 to 7.4
export const FALL_LIMIT = -7; // below this the Jackal, or Holt, is gone

const span = (minX, maxX) => Object.freeze({ minX: X(minX), maxX: X(maxX) });
/** The staging bay is wider than the deck: Holt starts on foot at its west end. */
export const BAY = Object.freeze({ ...span(0, 60), halfZ: 12, height: 11 });
/** The control room beside the deck, on the +Z side. Its floor is level with the deck, door in the west end. */
export const ROOM = Object.freeze({ ...span(1708, 1748), minZ: 9, maxZ: 25, height: 6.4 });
/** The apron between the deck and the room: the parapet is open along it, x 1704 to 1722. */
export const APRON = Object.freeze({ ...span(1704, 1722), minZ: 7, maxZ: 9 });
export const END_X = X(3090);

// ---------------------------------------------------------------------------------------------
// The road. Deck at y 0 except on ramps. Gaps have no deck at all, across the full width.
// ---------------------------------------------------------------------------------------------
const gap = (id, timeline, x0, x1) => Object.freeze({ id, kind: 'gap', timeline, minX: X(x0), maxX: X(x1), minZ: -DECK_HALF, maxZ: DECK_HALF });
export const GAPS = Object.freeze([
  gap('p1', NOW, 620, 662),
  gap('p2', NOW, 1260, 1304),
  gap('p3', NOW, 2130, 2168),
  gap('p4', NOW, 2630, 2672),
  gap('broken-span', NOW, 2874, 2990), // set piece 7.5: jumped out of 2650, landed in 2411
  gap('lift-span', THEN, 2874, 2904),
]);

/** A wedge of deck climbing east from y 0 at minX to `rise` at maxX. */
const ramp = (id, timeline, x0, x1, rise) => Object.freeze({ id, timeline, minX: X(x0), maxX: X(x1), minZ: -DECK_HALF, maxZ: DECK_HALF, rise });
export const RAMPS = Object.freeze([ramp('jump', NOW, 2850, 2874, 4.4)]);

/** Blocks that shut the whole deck in one era. `kind` is what it looks like. */
const block = (id, timeline, x0, x1, kind, h) => Object.freeze({ id, timeline, minX: X(x0), maxX: X(x1), minZ: -DECK_HALF, maxZ: DECK_HALF, h, kind, full: true });
export const BLOCKS = Object.freeze([
  block('g1', NOW, 300, 302, 'gate', 7),
  block('t1', THEN, 460, 472, 'crossTram', 3.6), // a tram stopped broadside on the crossover
  block('t2', THEN, 780, 792, 'crossTram', 3.6),
  block('g2', NOW, 940, 942, 'gate', 7),
  block('t3', THEN, 1100, 1112, 'works', 3.2), // a track gang with a crane wagon across both lines
  block('t4', THEN, 1420, 1432, 'crossTram', 3.6),
  block('main', NOW, 1760, 1763, 'mainGate', 9), // opened from the control room
  block('t-lift', THEN, 1752, 1764, 'works', 3.2),
  block('g3', NOW, 1900, 1902, 'gate', 7),
  block('t5', THEN, 2015, 2027, 'crossTram', 3.6),
  block('t6', THEN, 2285, 2297, 'works', 3.2),
  block('g4', NOW, 2400, 2402, 'gate', 7),
  block('t7', THEN, 2515, 2527, 'crossTram', 3.6),
  block('t8', THEN, 2790, 2802, 'crossTram', 3.6),
  block('leaf', THEN, 2846, 2874, 'raisedLeaf', 14), // the bridge's own lift span, standing up
]);

/** Things in one lane, to steer round: { lane: -1 | 0 | 1 }. */
const item = (id, timeline, x, lane, kind, len, h) =>
  Object.freeze({ id, timeline, minX: X(x), maxX: X(x + len), minZ: lane * LANE_W - 1.5, maxZ: lane * LANE_W + 1.5, h, kind, lane, full: false });
export const OBSTACLES = Object.freeze([
  item('o1', NOW, 170, 1, 'barricade', 1.6, 1.4),
  item('o2', NOW, 210, -1, 'maglevCar', 11, 3.2),
  item('o3', THEN, 380, 0, 'handcart', 2.4, 1.6),
  item('o4', NOW, 520, 0, 'barricade', 1.6, 1.4),
  item('o5', NOW, 566, 1, 'wreck', 4.6, 1.7),
  item('o6', THEN, 705, -1, 'parcelVan', 4.4, 2.4),
  item('o7', NOW, 850, 0, 'maglevCar', 11, 3.2),
  item('o8', NOW, 886, -1, 'barricade', 1.6, 1.4),
  item('o9', THEN, 1024, 0, 'handcart', 2.4, 1.6),
  item('o10', NOW, 1160, 1, 'barricade', 1.6, 1.4),
  item('o11', NOW, 1196, 0, 'wreck', 4.6, 1.7),
  item('o12', THEN, 1350, 1, 'parcelVan', 4.4, 2.4),
  item('o13', NOW, 1490, -1, 'barricade', 1.6, 1.4),
  item('o14', NOW, 1530, 1, 'maglevCar', 11, 3.2),
  item('o15', NOW, 1590, 0, 'barricade', 1.6, 1.4),
  item('o16', NOW, 1840, 1, 'barricade', 1.6, 1.4),
  item('o17', THEN, 1960, 0, 'parcelVan', 4.4, 2.4),
  item('o18', NOW, 2076, -1, 'wreck', 4.6, 1.7),
  item('o19', THEN, 2226, 1, 'handcart', 2.4, 1.6),
  item('o20', NOW, 2342, 0, 'barricade', 1.6, 1.4),
  item('o21', THEN, 2460, -1, 'parcelVan', 4.4, 2.4),
  item('o22', NOW, 2576, 1, 'maglevCar', 11, 3.2),
  item('o23', THEN, 2730, 0, 'handcart', 2.4, 1.6),
  item('o24', NOW, 2760, -1, 'barricade', 1.6, 1.4),
]);

/**
 * Trams of 2411. A car stands at `x0` until the Jackal passes `trigger`, then runs at `speed` along x (negative is
 * towards Holt) and stops at `x1`, out of sight. Side lanes only: the middle lane is always open to a shift.
 */
const tram = (id, trigger, x0, x1, lane, speed, len = 13) =>
  Object.freeze({ id, timeline: THEN, trigger: X(trigger), x0: X(x0), x1: X(x1), z: lane * LANE_W, lane, speed, len, half: 1.3, h: 3.5 });
export const TRAFFIC = Object.freeze([
  tram('c1', 150, 445, 80, -1, -9),
  tram('c2', 150, 250, 440, 1, 7),
  tram('c3', 540, 765, 490, 1, -9),
  tram('c4', 540, 640, 762, -1, 6),
  tram('c5', 820, 1085, 806, -1, -10),
  tram('c6', 820, 930, 1086, 1, 7),
  tram('c7', 1170, 1405, 1126, 1, -10),
  tram('c8', 1170, 1290, 1404, -1, 6),
  tram('c9', 1800, 2000, 1780, 1, -11),
  tram('c10', 2060, 2270, 2042, -1, -11),
  tram('c11', 2060, 2160, 2268, 1, 7),
  tram('c12', 2320, 2500, 2312, 1, -11),
  tram('c13', 2560, 2775, 2542, -1, -11),
  tram('c14', 2560, 2660, 2772, 1, 7),
  tram('c15', 2840, 3080, 2930, -1, -5),
]);
/** Centre x of a tram `t` seconds after its trigger. */
export function tramX(car, t) {
  const x = car.x0 + car.speed * Math.max(0, t);
  return car.speed < 0 ? Math.max(car.x1, x) : Math.min(car.x1, x);
}
export const tramMoving = (car, t) => t > 0 && tramX(car, t) !== car.x1;

/** Height of the deck, or -Infinity where there is none. */
export function deckAt(timeline, x, z) {
  if (x < BAY.minX || x > END_X) return -Infinity;
  const side = x < BAY.maxX ? BAY.halfZ : DECK_HALF;
  if (Math.abs(z) > side) return -Infinity;
  for (const g of GAPS) if (g.timeline === timeline && x > g.minX && x < g.maxX) return -Infinity;
  for (const r of RAMPS) if (r.timeline === timeline && x >= r.minX && x <= r.maxX) return (r.rise * (x - r.minX)) / (r.maxX - r.minX);
  return 0;
}

/** Everything solid on the deck that does not move. The main gate leaves this list once it is open. */
export const SOLIDS = Object.freeze([...BLOCKS, ...OBSTACLES]);

/** What shuts the road ahead in this era: gates, gaps and full blocks, west to east. */
const HAZARDS = Object.freeze([...BLOCKS, ...GAPS].sort((a, b) => a.minX - b.minX));
/** The next one ahead of `x`, as { id, kind, distance, hazard }, or null. `open` is a set of ids to leave out. */
export function nextHazard(timeline, x, open = null) {
  for (const h of HAZARDS) {
    if (h.timeline !== timeline || h.maxX < x || open?.has(h.id)) continue;
    return { id: h.id, kind: h.kind, distance: Math.max(0, h.minX - x), hazard: h };
  }
  return null;
}
/** Warnings start this many seconds before a hazard at the speed driven, and never nearer than WARN_MIN metres. */
export const WARN_SECONDS = 3;
export const WARN_MIN = 55;

// ---------------------------------------------------------------------------------------------
// Places on foot.
// ---------------------------------------------------------------------------------------------
const spot = (x, y, z, yaw = EAST, pitch = 0) => Object.freeze({ x: X(x), y, z, yaw, pitch });
export const SPAWNS = Object.freeze({
  bay: spot(5, 0, 3.2),
  jackalSide: spot(38, 0, 3.2),
  apron: spot(1706, 0, 5.2, Math.PI * 1.05),
  room: spot(1712, 0, 13, -Math.PI * 0.55),
  rack: spot(1721, 0, 20, -Math.PI * 0.5),
  console: spot(1737, 0, 13.4, 0),
});
/** The Jackal: where it is parked and where a checkpoint drops it, with the speed it is rolling at. */
const drive = (x, z = 0, speed = 0, timeline = NOW) => Object.freeze({ x: X(x), y: 0, z, yaw: EAST, speed, timeline });
export const JACKAL_SPOTS = Object.freeze({
  bay: drive(42),
  a1: drive(66, 0, 8),
  a2: drive(500, -LANE_W, 14),
  a3: drive(980, 0, 14, THEN),
  a4: drive(1450, 0, 14),
  gate: drive(1712, 0),
  b1: drive(1712, 0),
  b2: drive(2190, 0, 16),
  b3: drive(2690, 0, 18),
});
export const TRIGGERS = Object.freeze({
  bayMid: Object.freeze({ minX: X(16) }),
  /** Slow down in here and the USE prompt offers to get out. */
  gateStop: Object.freeze({ minX: X(1690), maxX: X(1756) }),
  mainGate: Object.freeze({ minX: X(1768) }),
  /** Landed on the crown of the bridge: the ending. */
  overlook: Object.freeze({ minX: X(3024) }),
});

/** `axis`: the way you go through. `x`, `z` is the middle, `half` the half width. All stand in 2650 only. */
const door = (id, x, z, axis, half, h) => Object.freeze({ id, x: X(x), y: 0, z, axis, half, h });
export const DOORS = Object.freeze({
  bay: door('bay', 59, 0, 'x', 7, 6.5), // rolls up when Holt starts the engine
  room: door('room', 1713, 9, 'z', 1.6, 3.2),
  main: door('main', 1761.5, 0, 'x', 7, 9), // BLOCKS 'main'
});
/** Splits the control room in 2650: a blast shutter. In 2411 the waiting hall is one room. */
export const PARTITION = Object.freeze({ id: 'partition', timeline: NOW, minX: X(1727), maxX: X(1728), minZ: ROOM.minZ, maxZ: ROOM.maxZ, h: ROOM.height });
/** 2411: the ticket counter shuts the room's east door side, so the way out of the east half is by 2650 or back west. */
export const COUNTER = Object.freeze({ id: 'counter', timeline: THEN, minX: X(1739), maxX: X(1740), minZ: ROOM.minZ, maxZ: 19, h: 1.15 });
/** Blast glass over the deck, in the room's deck side wall. */
export const GLASS = Object.freeze({ minX: X(1730), maxX: X(1746), z: ROOM.minZ, y0: 1.0, y1: 4.2 });

/** The rack the Breach-40 hangs in (west half), and the gate override (east half, under the glass). */
export const RACK = Object.freeze({ id: 'breach-rack', x: X(1723), y: 0, z: 23.4, timeline: NOW, reach: 2.5 });
export const CONSOLE = Object.freeze({ id: 'gate-console', x: X(1738), y: 0, z: 10.4, timeline: NOW, reach: 2.4 });
/** 2411: the platform shelters where Ines stands, seen from the deck and in the bleed. */
export const SHELTERS = Object.freeze([X(352), X(735), X(1010), X(1372), X(1716), X(1948), X(2208), X(2450), X(2706)].map((x) => Object.freeze({ x, z: 9.4 })));

const cache = (id, timeline, x, y, z) => Object.freeze({ id, timeline, x: X(x), y, z });
export const CACHES = Object.freeze([
  cache('bay', NOW, 12, 0, -10.4),
  cache('room-west', NOW, 1710, 0, 23.6),
  cache('room-then', THEN, 1733, 0, 23.6),
  cache('room-east', NOW, 1746.6, 0, 20),
  cache('apron', NOW, 1720.6, 0, 7.9),
]);
export const ARMOR = Object.freeze([
  Object.freeze({ id: 'l6-armor-bay', timeline: NOW, x: X(26), y: 0, z: 9.6 }),
  Object.freeze({ id: 'l6-armor-room', timeline: NOW, x: X(1715.4), y: 0, z: 23.0 }),
  Object.freeze({ id: 'l6-armor-hall', timeline: THEN, x: X(1745.6), y: 0, z: 23.0 }),
]);
/** Low cover in the room and on the deck outside: { id, timeline, minX, maxX, minZ, maxZ, y, h, kind }. */
const cover = (id, timeline, x0, z0, x1, z1, kind, h = 1.15) => Object.freeze({ id, timeline, minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1, y: 0, h, kind });
export const COVER = Object.freeze([
  cover('r1', NOW, 1716.4, 14.4, 1717.4, 17.0, 'desk'),
  cover('r2', NOW, 1721.0, 11.4, 1723.4, 12.4, 'desk'),
  cover('r3', NOW, 1731.6, 16.0, 1732.6, 18.8, 'desk'),
  cover('r4', NOW, 1737.0, 19.8, 1739.8, 20.8, 'desk'),
  cover('r5', NOW, 1742.4, 13.6, 1743.4, 16.2, 'desk'),
  cover('r6', THEN, 1716.0, 14.8, 1719.4, 15.8, 'bench', 0.95),
  cover('r7', THEN, 1730.0, 14.8, 1733.4, 15.8, 'bench', 0.95),
  cover('r8', THEN, 1723.0, 20.0, 1726.4, 21.0, 'bench', 0.95),
  cover('d1', NOW, 1731.0, -4.8, 1732.0, -2.2, 'barrier'),
  cover('d2', NOW, 1738.0, 2.8, 1739.0, 5.4, 'barrier'),
  cover('d3', NOW, 1746.0, -4.8, 1747.0, -2.2, 'barrier'),
  cover('d4', NOW, 1724.0, 3.6, 1725.0, 6.0, 'barrier'),
]);
export const COVER_POINTS = Object.freeze(COVER.map((c) => Object.freeze({ id: `l6-cp-${c.id}`, timeline: c.timeline, x: c.maxX + 0.75, y: 0, z: (c.minZ + c.maxZ) / 2 })));

// ---------------------------------------------------------------------------------------------
// Zones.
// ---------------------------------------------------------------------------------------------
export const TRANSIT_ZONES = Object.freeze(['l6-bay', 'l6-spine', 'l6-gate', 'l6-run', 'l6-bridge']);
/** Lighting zone (render/transitLights.js) for a world x inside this level. */
export function transitZoneFor(x) {
  if (x < X(60)) return 'l6-bay';
  if (x < X(1690)) return 'l6-spine';
  if (x < X(1768)) return 'l6-gate';
  if (x < X(2840)) return 'l6-run';
  return 'l6-bridge';
}
export const isTransitX = (x) => x > ORIGIN_X - 40;
export const mistFloorFor = () => 0;
