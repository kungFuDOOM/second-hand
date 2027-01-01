/**
 * Level 11, THREE DAYS: where everything is. Pure data, no three.js. World origin x = 7900, the way runs along +x.
 *
 *   x    0 to  92   Riverside Park: wet grass, a path, a bandstand, the camp. The harbour on the south side.
 *   x   92 to 232   Harbour street: houses to the north, the quay to the south, trams between.
 *   x  232 to 348   Harbour Bridge: water on both sides.
 *   x  348 to 480   The flood barrier: a tram stop, the engineer's office, and the walk along the top.
 *
 * Only 2411 exists here. Both eras share one collision world.
 */
export const ORIGIN_X = 7900;
export const X = (x) => ORIGIN_X + x;
export const THEN = 0;
export const EAST = -Math.PI / 2; // player yaw: forward is (-sin yaw, -cos yaw)
export const WEST = Math.PI / 2;
export const NORTH = 0;
export const SOUTH = Math.PI;
/** The same way as a body faces it: actors look along (sin yaw, cos yaw). */
export const FACE = Object.freeze({ east: Math.PI / 2, west: -Math.PI / 2, north: Math.PI, south: 0 });

/** The day. Nothing shows it before somebody has said it. */
export const THEN_DATE = '12 OCT 2411';
export const BOARD_DATE = '12.10.2411';
export const HIDDEN_DATE = '2411';

const box = (x0, x1, minZ, maxZ, more = {}) => Object.freeze({ minX: X(x0), maxX: X(x1), minZ, maxZ, ...more });
export const PARK = box(0, 92, -28, 24);
export const STREET = box(92, 232, -14, 22);
export const BRIDGE = box(232, 348, -6, 6);
export const PLAZA = box(348, 364, -15, 15);
export const BARRIER = box(364, 480, -9, 8);
export const SECTIONS = Object.freeze({ PARK, STREET, BRIDGE, PLAZA, BARRIER });
export const SEA_Y = -3.4;
export const FALL_LIMIT = -2;
export const RAIL_H = 1.15;
export const LENGTH = 480;

/** The gate between the park and the street. */
export const PARK_GATE = box(91.5, 92.5, -3.4, 3.4);

/** Ines's office, on the harbour side of the barrier. Door in the south wall, window in the west one. */
export const OFFICE = box(366, 380, -9, -0.6, { height: 3.4 });
export const OFFICE_DOOR = Object.freeze({ minX: X(374.6), maxX: X(376.6), z: -0.6, height: 2.5 });
export const OFFICE_WINDOW = Object.freeze({ x: X(366), minZ: -7.6, maxZ: -2.6, y0: 0.9, y1: 2.7 });
/** The tram board stands on the stop outside, its face to the window. */
export const TRAM_BOARD = Object.freeze({ x: X(357.5), y: 2.75, z: -5.1, w: 4.4 });
export const LOOK = Object.freeze({ cos: Math.cos(0.3), seconds: 1.5, wait: 50, range: 24 });

const wall = (id, x0, x1, minZ, maxZ, h, more = {}) => Object.freeze({ id, minX: X(x0), maxX: X(x1), minZ, maxZ, y0: 0, h, ...more });

/** Floors: everything under his feet is at 0. */
export const FLOORS = Object.freeze([
  wall('park', -6, 92, -32, 24.4, 0),
  wall('street', 92, 232, -30, 22.4, 0),
  wall('bridge', 232, 348, -6.4, 6.4, 0),
  wall('plaza', 348, 364, -15.4, 15.4, 0),
  wall('barrier', 364, 484, -9.4, 8.4, 0),
]);

const rail = (id, x0, x1, minZ, maxZ) => wall(id, x0, x1, minZ, maxZ, 3, { rail: true });
/** What stops him. `rail` is taller than it looks: nobody jumps into the harbour. */
export const WALLS = Object.freeze([
  wall('park-west', -2, 0, -32, 25, 6),
  wall('park-north', -2, 92, -30, -28, 6),
  rail('park-quay', -2, 92, 24, 24.4),
  wall('gate-north', 91.6, 92.4, -28, -3.4, 4),
  wall('gate-south', 91.6, 92.4, 3.4, 24.4, 4),
  wall('houses', 92, 233, -30, -14, 14),
  rail('street-quay', 92, 232, 22, 22.4),
  rail('bridge-west-north', 231.8, 232.2, -14, -6),
  rail('bridge-west-south', 231.8, 232.2, 6, 22.4),
  rail('bridge-north', 232, 348, -6.4, -6),
  rail('bridge-south', 232, 348, 6, 6.4),
  rail('plaza-west-north', 347.8, 348.2, -15.4, -6),
  rail('plaza-west-south', 347.8, 348.2, 6, 15.4),
  rail('plaza-north', 348, 364, -15.4, -15),
  rail('plaza-south', 348, 364, 15, 15.4),
  rail('plaza-east-north', 363.8, 364.2, -15.4, -9),
  rail('plaza-east-south', 363.8, 364.2, 8, 15.4),
  rail('barrier-north', 364, 480, -9.4, -9),
  rail('barrier-south', 364, 480, 8, 8.4),
  rail('barrier-end', 479.8, 480.2, -9.4, 8.4),
  // The office. The window is glass: he looks through it.
  wall('office-north', 366, 380, -9.2, -8.9, 3.6),
  wall('office-east', 379.8, 380.1, -9, -0.6, 3.6),
  wall('office-west', 365.9, 366.2, -9, -0.6, 3.6, { seeThrough: true }),
  wall('office-south-a', 366, 374.6, -0.75, -0.45, 3.6),
  wall('office-south-b', 376.6, 380, -0.75, -0.45, 3.6),
]);

/** Furniture with a body, [id, x, z, half x, half z, height]. */
export const PROPS = Object.freeze([
  ['bandstand', 54, -12, 3.6, 3.6, 0.9], ['tea-table', 27, 5.5, 1.5, 0.5, 0.9], ['kiosk', 120, -11.4, 1.5, 1.1, 2.6],
  ['cart-a', 142, 15, 1.3, 0.8, 1.3], ['cart-b', 186, 15.4, 1.3, 0.8, 1.3], ['fish-stall', 164, -11.8, 2, 0.9, 1.1], ['bench-a', 76, 18, 1, 0.35, 0.5],
  ['bench-b', 108, 18.6, 1, 0.35, 0.5], ['bench-c', 210, 18.6, 1, 0.35, 0.5], ['bench-d', 354, 14, 1, 0.35, 0.5], ['desk', 371.4, -7.9, 2.2, 0.7, 0.85],
  ['cabinet', 379.2, -6.4, 0.5, 1.6, 1.5], ['winch-a', 398, -7.2, 1.7, 1.1, 1.7], ['winch-b', 430, -7.2, 1.7, 1.1, 1.7], ['winch-c', 462, -7.2, 1.7, 1.1, 1.7],
].map(([id, x, z, hx, hz, h]) => Object.freeze({ id, x: X(x), z, minX: X(x - hx), maxX: X(x + hx), minZ: z - hz, maxZ: z + hz, y0: 0, h })));

/** Trees and lamps: [x, z]. Trunks and posts have a body. */
export const TREES = Object.freeze([
  [8, -20], [17, -11], [19, 17], [31, -23], [36, 15], [43, -22], [47, 19], [63, -21], [68, 12], [72, -9], [81, -18], [84, 15], [5, 10],
].map(([x, z]) => Object.freeze({ x: X(x), z, r: 0.34 })));
export const LAMPS = Object.freeze([
  [24, -4.4], [50, 4.6], [76, -4.4], ...[100, 124, 148, 172, 196, 220].map((x) => [x, 19.4]), ...[244, 268, 292, 316, 340].flatMap((x) => [[x, -5.5], [x + 12 > 347 ? 346 : x + 12, 5.5]]),
  [351, 13.6], ...[388, 410, 432, 454, 474].map((x) => [x, 7.2]),
].map(([x, z]) => Object.freeze({ x: X(x), z, r: 0.12 })));

const at = (x, z, yaw = EAST, pitch = 0) => Object.freeze({ x: X(x), y: 0, z, yaw, pitch });
export const SPAWNS = Object.freeze({
  park: at(12, 2, EAST, -0.06),
  argue: at(40, 1),
  meet: at(70, 1),
  street: at(95, 1),
  bridge: at(229, 1),
  far: at(340, 1.2), // where the bridge scene hands him back
  office: at(351, 2),
  barrier: at(384, 3),
  ending: at(444, 2),
});

export const TRIGGERS = Object.freeze({
  argue: X(38), meet: X(66), street: X(94), bridge: X(228), scene: X(236), office: X(349), barrier: X(382), ending: X(446), // x he has to pass
  quarrel: Object.freeze({ x: X(50), z: -5, full: 7, none: 30 }), // how loud the quarrel is, by distance
});

/** Where people stand. Their yaw is a body's. */
const who = (x, z, yaw) => Object.freeze({ x: X(x), y: 0, z, yaw });
export const PEOPLE = Object.freeze({
  nell: who(27, 4.2, FACE.north), nellGate: who(83, 3.6, FACE.west), sato: who(33, -3.6, FACE.west),
  brandt: who(49, -5.6, 1.1), okafor: who(51.4, -4.4, -2.1), brandtRail: who(456, 6.9, -1.9), okaforRail: who(452.6, 6.7, 2.2),
  ines: who(86, 1.4, FACE.west), busker: who(132, 16.6, FACE.north), dog: who(60, 7, 0),
});

/** The way Ines goes, and Sato behind her. `wait`: she lets him catch up here. */
export const INES_PATH = Object.freeze([
  [86, 1.4], [92, 0.6], [112, 1.5], [136, 5], [160, 3], [184, 6], [208, 4], [229, 1], [236, 1], [342, 1.2], [352, 1.2], [375.6, 2.6], [375.6, -3], [372, -5.6],
].map(([x, z]) => Object.freeze({ x: X(x), y: 0, z })));
export const OFFICE_EXIT = Object.freeze([[375.6, -3], [375.6, 2.6], [404, 3], [420, 4.6]].map(([x, z]) => Object.freeze({ x: X(x), y: 0, z })));
export const RAIL_PATH = Object.freeze([[420, 4.6], [440, 3.4], [459.4, 6.4]].map(([x, z]) => Object.freeze({ x: X(x), y: 0, z })));
export const SATO_DESK = Object.freeze({ x: X(376.9), y: 0, z: -4.6 });
export const BEACON_AT = Object.freeze({ x: X(420), y: 0, z: 4.6 });

/** The crowd. Nobody stands on the path he needs. */
function camp() {
  const out = [];
  let n = 0;
  const next = () => ((n += 1), ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1);
  for (let i = 0; out.length < 96 && i < 900; i++) {
    const x = 4 + next() * 84;
    const z = -26 + next() * 48;
    const kind = next();
    const turn = next();
    const size = next();
    if (Math.abs(z) < 2.6 || (x < 17 && Math.abs(z) < 6) || blockedAt(X(x), z, 0.7) || Object.values(PEOPLE).some((p) => Math.hypot(p.x - X(x), p.z - z) < 2)) continue;
    if (out.some((p) => Math.hypot(p.x - X(x), p.z - z) < 1)) continue;
    const pose = kind < 0.56 ? 'sitGround' : kind < 0.64 ? 'kneelBucket' : kind < 0.7 ? 'holdPapers' : 'stand';
    out.push(Object.freeze({ x: X(x), y: 0, z, yaw: turn * 6.283, s: size < 0.16 ? 0.62 + size : 0.95 + size * 0.08, pose }));
  }
  return out;
}
/** Is this spot inside a wall, a prop, a trunk or a post? */
export function blockedAt(x, z, pad = 0.38) {
  const hit = (b) => x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad;
  return WALLS.some(hit) || PROPS.some(hit) || [...TREES, ...LAMPS].some((t) => Math.hypot(t.x - x, t.z - z) < t.r + pad);
}
export const CAMP = Object.freeze(camp());
export const TOWNSFOLK = Object.freeze([
  ...[[118, -9.4, 0], [122, -9.6, 0], [163, -10, 3], [166, -9.8, 3.3], [130.4, 14.2, 0.4], [133.6, 14, -0.5], [134.6, 15.4, -1.2], [200, -12.8, 0], [176, 20.6, 0], [177, 20.7, 0], [214, 20.6, 0.1]].map(([x, z, yaw]) => ({ x: X(x), y: 0, z, yaw, pose: 'stand' })),
  ...[[129.8, 15.4, 1.2, 0.64], [156, 20.4, 0, 0.66]].map(([x, z, yaw, s]) => ({ x: X(x), y: 0, z, yaw, s, pose: 'stand' })),
  ...[[351.6, 11.6, 0.8], [362, 13.6, -0.6], [353, -12, 2]].map(([x, z, yaw]) => ({ x: X(x), y: 0, z, yaw, pose: 'stand' })),
].map(Object.freeze));
export const WALKS = Object.freeze([
  { path: [[94, -10.6], [160, -8.4], [230, -9.6]], count: 22, width: 2.4, seed: 5 },
  { path: [[96, 18], [150, 17.8], [229, 17.6]], count: 16, width: 1.6, seed: 9 },
  { path: [[234, -4.7], [346, -4.7]], count: 9, width: 0.9, seed: 13 },
].map((w) => Object.freeze({ ...w, path: w.path.map(([x, z]) => [X(x), 0, z]) })));

/** Trams on the street and the bridge. They pass behind a low kerb: [z, direction, seconds from stop to stop, phase]. */
export const TRACKS = Object.freeze([11, 4.3]); // z on the street and z on the bridge
export const TRAM_PATH = Object.freeze([[-60, 11], [206, 11], [236, 4.1], [350, 4.1], [359, 9.4]].map(([x, z]) => Object.freeze({ x: X(x), z })));
export const TRAM = Object.freeze({ speed: 6.4, half: 1.25, length: 13, gap: 3.4 });

export const THREEDAYS_ZONES = Object.freeze(['l11-park', 'l11-street', 'l11-bridge', 'l11-office', 'l11-barrier']);
export const inOffice = (x, z) => x > OFFICE.minX && x < OFFICE.maxX && z > OFFICE.minZ && z < OFFICE.maxZ;
export function threedaysZoneFor(x, z = 0) {
  if (inOffice(x, z)) return 'l11-office';
  return x < X(92) ? 'l11-park' : x < X(232) ? 'l11-street' : x < X(382) ? 'l11-bridge' : 'l11-barrier';
}
/** The hour: 0 in the morning, 1 when the lamps are on. Only ever goes forward with the steps. */
export const HOURS = Object.freeze({ park: 0, argue: 0.04, meet_ines: 0.08, street: 0.18, bridge: 0.34, office: 0.5, barrier: 0.84, ending: 1 });
export const isThreedaysX = (x) => x > ORIGIN_X - 40 && x < ORIGIN_X + LENGTH + 40;
/** On the ground, inside the rails. */
export function inBounds(x, z) {
  return Object.values(SECTIONS).some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
}
export const mistFloorFor = () => 0;
/** The nearest safe place on the way he has already walked. */
export function safeSpot(x) {
  const order = Object.values(SPAWNS).filter((s) => s.x <= x + 1);
  return order.length ? order.reduce((a, b) => (b.x > a.x ? b : a)) : SPAWNS.park;
}
