/**
 * Level 7, BULWARK: who is on foot, and where. Pure data on top of layout.js, shared by the mission, the unit tests and
 * the verifier. Nobody waits in 2411: the festival is safe ground.
 * The deck crew are placed for a deck that stands with its middle at DECK_REF. Whoever puts them aboard moves them, their
 * `bounds` and the deck's cover points to where the Bulwark really is (combat/bulwark.js).
 */
import { DECK_Y, NOW, ORIGIN_X } from './layout.js';

const X = (x) => ORIGIN_X + x;

export const GROUPS = Object.freeze({ lineA: 'l7-line-a', lineB: 'l7-line-b', lineC: 'l7-line-c', crewA: 'l7-crew-a', crewB: 'l7-crew-b' });
export const ALL_GROUPS = Object.freeze(Object.values(GROUPS));
export const LINES = Object.freeze([GROUPS.lineA, GROUPS.lineB, GROUPS.lineC]);
export const CREWS = Object.freeze([GROUPS.crewA, GROUPS.crewB]);

const box = (x0, x1, z0, z1) => Object.freeze({ minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1 });
/** Clear of the two lanes the feet come down in (z 11 to 15.5 either side) and of what stands there. */
const ZONES = Object.freeze({
  north: box(56, 124, -32, -16.4),
  south: box(52, 124, 16.4, 32),
  middle: box(64, 122, -9.6, 9.6),
});
const WEST_YAW = -Math.PI / 2; // soldier yaw that faces -X
const asf = (id, x, z, zone, extra = {}) =>
  Object.freeze({ id: `l7-${id}`, variant: 'asf', timeline: NOW, x: X(x), y: 0, z, yaw: WEST_YAW, bounds: ZONES[zone], coverInBounds: true, ...extra });
const armored = { health: 220, armored: true };

export const DECK_REF = Object.freeze({ x: X(60), y: DECK_Y, z: 0 });
/** Everywhere on deck a man can stand, in deck space. */
export const DECK_WALK = Object.freeze({ minX: -8.6, maxX: 10.4, minZ: -5.7, maxZ: 5.7 });
const crew = (id, x, z, extra = {}) =>
  Object.freeze({
    id: `l7-${id}`, variant: 'asf', timeline: NOW, x: DECK_REF.x + x, y: DECK_REF.y, z, yaw: Math.PI / 2, coverInBounds: true,
    // Its own object, and not frozen: it goes where the deck goes.
    bounds: { minX: DECK_REF.x + DECK_WALK.minX, maxX: DECK_REF.x + DECK_WALK.maxX, minZ: DECK_WALK.minZ, maxZ: DECK_WALK.maxZ },
    ...extra,
  });

export const ENEMY_SPECS = Object.freeze({
  // By the stairs and the Jackal: the first ones to see him.
  [GROUPS.lineA]: Object.freeze([
    asf('a1', 63, -21.6, 'north'),
    asf('a2', 70, -18.4, 'north'),
    asf('a3', 67.2, 1.4, 'middle'),
    asf('a4', 75, -28.6, 'north'),
  ]),
  // From the south side, once the Bulwark is hurt.
  [GROUPS.lineB]: Object.freeze([
    asf('b1', 82, 24.2, 'south'),
    asf('b2', 90, 18.6, 'south'),
    asf('b3', 76, 28.6, 'south'),
    asf('b4', 92.6, 0.8, 'middle', armored),
  ]),
  // The last of the ground line, from the east.
  [GROUPS.lineC]: Object.freeze([
    asf('c1', 98, -20.6, 'north'),
    asf('c2', 106, -17.8, 'north', armored),
    asf('c3', 102, 22.2, 'south'),
    asf('c4', 112, 2.2, 'middle'),
  ]),
  [GROUPS.crewA]: Object.freeze([crew('d1', -7.6, -1.2), crew('d2', -4.2, 4.9), crew('d3', 1.6, -4.8)]),
  [GROUPS.crewB]: Object.freeze([crew('e1', -7.8, 1.8), crew('e2', -7.8, -4.4, { health: 220, armored: true }), crew('e3', -3.0, -5.0)]),
});
/** Cover on deck, in deck space: behind the crates and beside the core. */
export const DECK_COVER = Object.freeze([
  Object.freeze({ id: 'l7-dc-a', x: -7.7, z: -3.5 }),
  Object.freeze({ id: 'l7-dc-b', x: -7.2, z: 3.4 }),
  Object.freeze({ id: 'l7-dc-core', x: -3.0, z: 0 }),
]);
