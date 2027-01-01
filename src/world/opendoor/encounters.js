/** Level 10, OPEN DOOR: who is where. Pure data on top of layout.js, for the mission, the unit tests and the verifier. */
import { NOW, THEN, X, roomAt } from './layout.js';

const freeze = Object.freeze;
const WEST_YAW = -Math.PI / 2; // a soldier's yaw that faces -x
const area = (x0, x1, z0, z1) => freeze({ minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1 });
const PLACES = freeze({
  landing: area(156, 211.5, -8.2, 8.2),
  drainA: area(232, 256.6, -8.2, 8.2),
  drainB: area(262, 288.6, -8.2, 8.2),
  drainC: area(294, 319.6, -8.2, 8.2),
  north: area(368, 460, -15, -6.2),
  south: area(368, 460, 6.2, 15),
  path: area(345, 440, -4.8, 4.8),
  duel: area(367, 461, -15, 15),
});
export const GARRICK_ROLE = 'l10-garrick';
const man = (id, timeline, x, z, place, extra = {}) =>
  freeze({ id: `l10-${id}`, variant: 'asf', timeline, x: X(x), y: roomAt(X(x)).y, z, yaw: WEST_YAW, bounds: PLACES[place], coverInBounds: true, ...extra });
const armored = { armored: true };
const marksman = { role: 'marksman' };
/** The 2411 half of a pair: a coil on his back, and no crossing. Free troopers cross inside their place. */
const pair = (id, x, z, place) => [man(`${id}-now`, NOW, x, z, place, armored), man(`${id}-then`, THEN, x + 0.5, z + 1.1, place, { tether: true })];
const crosser = (id, timeline, x, z, place) => man(id, timeline, x, z, place, { tether: true, crossBounds: [PLACES[place], PLACES[place]] });

export const GROUPS = freeze({
  landingA: 'l10-landing-a', landingB: 'l10-landing-b', drainA: 'l10-drain-a', drainB: 'l10-drain-b', drainC: 'l10-drain-c',
  lineA: 'l10-line-a', lineB: 'l10-line-b', lineC: 'l10-line-c', duel: 'l10-duel', garrick: 'l10-garrick', rifles: 'l10-rifles',
});
export const ALL_GROUPS = freeze(Object.values(GROUPS));
export const GARRICK_IDS = freeze(['l10-garrick-then', 'l10-garrick-now']); // by era

export const ENEMY_SPECS = freeze({
  [GROUPS.landingA]: freeze([man('a1', NOW, 176, -5.6, 'landing'), man('a2', NOW, 176, 5.4, 'landing'), man('a3', THEN, 188, 1, 'landing'), man('a4', NOW, 188, -2, 'landing', armored)]),
  [GROUPS.landingB]: freeze([man('b1', NOW, 207, -3, 'landing', armored), man('b2', THEN, 207, 3, 'landing', armored), man('b3', NOW, 210.4, -7, 'landing', marksman), man('b4', THEN, 210.4, 7, 'landing', marksman)]),
  [GROUPS.drainA]: freeze([crosser('c1', NOW, 250, -5.6, 'drainA'), crosser('c2', THEN, 249, 5, 'drainA')]),
  [GROUPS.drainB]: freeze([...pair('p1', 280, -3.4, 'drainB'), crosser('c3', NOW, 285, 5, 'drainB')]),
  [GROUPS.drainC]: freeze([...pair('p2', 311, 2.4, 'drainC'), crosser('c4', THEN, 316, -5, 'drainC'), man('c5', NOW, 317, 6, 'drainC')]),
  // Both sides of the path and both eras, never on it.
  [GROUPS.lineA]: freeze([man('l1', NOW, 399, -11.6, 'north'), man('l2', THEN, 404, 11.6, 'south'), man('l3', NOW, 385, 11, 'south')]),
  [GROUPS.lineB]: freeze([man('l4', THEN, 417, -11, 'north'), man('l5', NOW, 422, 11, 'south'), man('l6', NOW, 436, -11.6, 'north', armored)]),
  [GROUPS.lineC]: freeze([man('l7', NOW, 381, -11, 'north', armored), man('l8', THEN, 385, 11, 'south', armored), man('l9', THEN, 441, 11.6, 'south'), man('l10', NOW, 436, -11.6, 'north')]),
  [GROUPS.duel]: freeze([man('d1', NOW, 436, -11.6, 'north'), man('d2', THEN, 441, 11.6, 'south')]),
  [GROUPS.garrick]: freeze(GARRICK_IDS.map((id, era) => freeze({ id, variant: 'asf', role: GARRICK_ROLE, timeline: era, x: X(414), y: 0, z: -2.4, yaw: WEST_YAW, bounds: PLACES.duel, coverInBounds: false, health: 100000 }))),
  [GROUPS.rifles]: freeze([man('r1', NOW, 348, -3, 'path'), man('r2', NOW, 348, 0, 'path'), man('r3', THEN, 350, 3, 'path'), man('r4', NOW, 352, -1.5, 'path', armored), man('r5', THEN, 346, 1.5, 'path'), man('r6', NOW, 346, 4, 'path')]),
});
/** Which two are joined: [[2650 id, 2411 id], ...] by group. */
export const LINKS = freeze({ [GROUPS.drainB]: freeze([freeze(['l10-p1-now', 'l10-p1-then'])]), [GROUPS.drainC]: freeze([freeze(['l10-p2-now', 'l10-p2-then'])]) });
