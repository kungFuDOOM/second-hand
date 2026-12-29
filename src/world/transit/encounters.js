/**
 * Level 6, TRANSIT SPINE: who is on foot, and where. Pure data on top of layout.js, shared by the mission, the unit
 * tests and the verifier. Enemy `timeline` is the era a soldier starts in; one with `tether: true` can follow Holt.
 * The interceptors are not soldiers: see combat/pursuit.js.
 */
import { NOW, ORIGIN_X, THEN } from './layout.js';

const X = (x) => ORIGIN_X + x;

export const GROUPS = Object.freeze({ roomA: 'l6-room-a', roomB: 'l6-room-b', deck: 'l6-deck' });
export const ALL_GROUPS = Object.freeze(Object.values(GROUPS));

const box = (x0, x1, z0, z1) => Object.freeze({ minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1 });
/** Bounds keep every soldier on solid floor, clear of the walls (they have no pathfinding). */
const ZONES = Object.freeze({
  roomWest: box(1709, 1726.2, 10, 24.2),
  roomEast: box(1729, 1747.2, 10, 24.2),
  hall: box(1709.5, 1738.2, 10, 24.2), // 2411: the waiting hall, west of the ticket counter
  deckNow: box(1726, 1757, -6.2, 6.2),
  deckThen: box(1726, 1750, -6.2, 6.2), // short of the track works
});
const WEST_YAW = -Math.PI / 2; // soldier yaw that faces -X
const asf = (id, timeline, x, z, zone, extra = {}) =>
  Object.freeze({ id: `l6-${id}`, variant: 'asf', timeline, x: X(x), y: 0, z, yaw: WEST_YAW, bounds: ZONES[zone], coverInBounds: true, ...extra });
const armored = { health: 220, armored: true };
/** Never on an armored man. He lands and stays in the box of the era he is in. */
const tether = (then, now) => ({ tether: true, crossBounds: Object.freeze({ [THEN]: ZONES[then], [NOW]: ZONES[now] }) });

export const ENEMY_SPECS = Object.freeze({
  // Between the door and the rack.
  [GROUPS.roomA]: Object.freeze([
    asf('ra1', NOW, 1719.4, 17.6, 'roomWest'),
    asf('ra2', NOW, 1724.6, 14.6, 'roomWest'),
    asf('ra3', NOW, 1721.6, 20.6, 'roomWest'),
  ]),
  // Behind the blast shutter: the way in is through the waiting hall of 2411, where one is waiting.
  [GROUPS.roomB]: Object.freeze([
    asf('rb1', NOW, 1733.8, 17.4, 'roomEast'),
    asf('rb2', NOW, 1741.0, 22.4, 'roomEast'),
    asf('rb3', NOW, 1744.6, 14.8, 'roomEast', armored),
    asf('rb4', NOW, 1744.6, 17.4, 'roomEast', tether('hall', 'roomEast')),
    asf('rb5', NOW, 1735.0, 22.8, 'roomEast', tether('hall', 'roomEast')),
    asf('rb6', THEN, 1735.4, 17.8, 'hall'),
  ]),
  // Through the main gate as it opens, spread along the barriers. The parked interceptor stands behind them.
  [GROUPS.deck]: Object.freeze([
    asf('dk1', NOW, 1733.2, -3.4, 'deckNow'),
    asf('dk2', NOW, 1740.2, 4.2, 'deckNow'),
    asf('dk3', NOW, 1748.4, -3.4, 'deckNow'),
    asf('dk4', NOW, 1751.0, 1.6, 'deckNow', armored),
    asf('dk5', NOW, 1743.0, -0.4, 'deckNow', tether('deckThen', 'deckNow')),
  ]),
});
