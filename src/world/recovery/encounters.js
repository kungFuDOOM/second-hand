/**
 * Level 5, RECOVERY: who is where. Pure data on top of layout.js, shared by the mission, the unit tests and the
 * verifier. Enemy `timeline` is the era a soldier starts in; one with `tether: true` can follow Holt out of it.
 */
import { GALLERY_Y, ORIGIN_X } from './layout.js';

const X = (x) => ORIGIN_X + x;
const THEN = 0;
const NOW = 1;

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
  coreC: 'l5-core-c',
  escape: 'l5-escape',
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
  laneN: box(84.4, 95.2, -9.2, -1.6), // the same two rooms in 2650, up to the lock
  laneS: box(84.4, 95.2, 1.6, 7.6),
  coreEast: box(128.8, 139.2, -15.2, 15.2),
  coreNorth: box(108.6, 139.2, -11.4, -6.8),
  serviceN: box(118.4, 139.2, -20.2, -6.8),
  serviceS: box(118.4, 139.2, 6.8, 20.2),
  liftN: box(128.8, 139.2, -20.2, 5.0),
  liftS: box(128.8, 139.2, -5.0, 20.2),
  catwalkCore: box(113, 128.6, -15.4, -13.1),
  rotundaEast: box(126.6, 139.2, -11.6, 11.6),
  rotunda: box(112.8, 139.2, -9.6, 9.6), // where a tether may land in 2411: the whole hall, there is no trench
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
/** A tether rig: he can follow Holt, and lands and stays in the box of the era he is in. Never on an armored man. */
const tether = (then, now) => ({ tether: true, crossBounds: Object.freeze({ [THEN]: ZONES[then], [NOW]: ZONES[now] }) });
const cellsTether = tether('cellsThen', 'cellsNow');
const coreTether = tether('rotunda', 'coreEast');

/**
 * Three fights that get worse, one hold in two waves and a last squad: 40 soldiers, half of them on a tether.
 * Pairs stand 2 to 3 m apart, inside the 3.4 m the Kestrel's arc jumps.
 */
export const ENEMY_SPECS = Object.freeze({
  // Behind the arms cage door: what the Kestrel is for. Bunched up, and nobody here can follow Holt.
  [GROUPS.guards]: Object.freeze([
    asf('g1', NOW, 31.8, 0, -2.4, 'guard'),
    asf('g2', NOW, 31.6, 0, 2.2, 'guard'),
    asf('g3', NOW, 32.6, 0, 0, 'guard'),
  ]),
  // The cellblock: a line behind the barricade and one on the catwalk; in 2411 a pair among the desks. The pair
  // stays there, so Holt has to go to them, and the first tethers follow him.
  [GROUPS.cellsA]: Object.freeze([
    asf('ca1', NOW, 60.4, 0, -4.6, 'cellsNow', cellsTether),
    asf('ca2', NOW, 61.0, 0, 4.2, 'cellsNow', cellsTether),
    asf('ca3', NOW, 58.6, GALLERY_Y, -13.2, 'catwalkN', { patrol: [[58.6, -13.2], [49, -13.2]] }),
    asf('ca4', THEN, 62.9, 0, -6.2, 'cellsThen', { patrol: [[62.9, -6.2], [62.9, 5]] }),
    asf('ca5', THEN, 60.0, GALLERY_Y, 13.2, 'gallerySouth', { patrol: [[60, 13.2], [52, 13.2]] }),
  ]),
  // Through the decon door in a knot round the heavy. One of the 2411 pair is on a tether as well: whichever era
  // Holt is in when they come, somebody crosses to him, so the first crossing never slips past this room.
  [GROUPS.cellsB]: Object.freeze([
    asf('cb1', NOW, 71.0, 0, 0, 'cellsNow', armored),
    asf('cb2', NOW, 72.6, 0, -2.0, 'cellsNow', cellsTether),
    asf('cb3', NOW, 72.6, 0, 2.0, 'cellsNow', cellsTether),
    asf('cb4', THEN, 71.4, 0, -2.4, 'cellsThen', cellsTether),
    asf('cb5', THEN, 71.4, 0, 4.4, 'cellsThen'),
  ]),
  // The lock opens and they come through it; two more walk the wards of 2411.
  [GROUPS.ambush]: Object.freeze([
    asf('am1', NOW, 99.0, 0, 0.6, 'joint', { ...tether('wardN', 'laneN'), route: [[96.3, 0], [94.0, -3.6]] }),
    asf('am2', NOW, 100.8, 0, -0.8, 'joint', { ...tether('wardS', 'laneS'), route: [[96.3, 0], [94.0, 4.0]] }),
    asf('am3', NOW, 102.0, 0, 2.4, 'lockBay', armored),
    asf('am4', THEN, 91.4, 0, -4.8, 'wardN', tether('wardN', 'laneN')),
    asf('am5', THEN, 85.2, 0, 5.6, 'wardS'),
  ]),
  // Garrick's strike squad: the core as Holt finds it.
  [GROUPS.coreA]: Object.freeze([
    asf('ka1', NOW, 131.2, 0, -4.0, 'coreEast', coreTether),
    asf('ka2', NOW, 131.2, 0, 4.4, 'coreEast', coreTether),
    asf('ka3', NOW, 121.0, GALLERY_Y, -14.4, 'catwalkCore', { patrol: [[121, -14.4], [114, -14.4]] }),
    asf('ka4', NOW, 124.0, 0, -9.0, 'coreNorth'),
    asf('ka5', THEN, 129.9, 0, 3.6, 'rotundaEast', { patrol: [[129.9, 3.6], [129.9, -5]] }),
    asf('ka6', THEN, 131.0, 0, -6.6, 'rotundaEast', coreTether),
  ]),
  // Then the heavies, by both service locks, with a pair waiting in 2411 for anyone who runs.
  [GROUPS.coreB]: Object.freeze([
    asf('kb1', NOW, 132.0, 0, -18.2, 'serviceN', { ...armored, route: [[132, -14], [128.6, -9.4]] }),
    asf('kb2', NOW, 132.0, 0, -20.0, 'serviceN', { ...coreTether, route: [[132, -14], [123.4, -9.2]] }),
    asf('kb3', NOW, 132.0, 0, 18.2, 'serviceS', { ...armored, route: [[132, 14], [128.6, 9.4]] }),
    asf('kb4', NOW, 132.0, 0, 20.0, 'serviceS', { ...coreTether, route: [[132, 14], [123.4, 9.2]] }),
    asf('kb5', NOW, 137.4, 0, 0.6, 'coreEast', coreTether),
    asf('kb6', THEN, 131.4, 0, 2.6, 'rotundaEast', armored),
    asf('kb7', THEN, 133.0, 0, -5.8, 'rotundaEast', coreTether),
  ]),
  // The second wave comes in the blackout, down both sides in file. The hall in 2411 still has its daylight.
  [GROUPS.coreC]: Object.freeze([
    asf('kc1', NOW, 132.0, 0, -18.0, 'serviceN', { ...coreTether, route: [[132, -14], [130.0, -10.6]] }),
    asf('kc2', NOW, 132.0, 0, -20.0, 'serviceN', { route: [[132, -14], [125.4, -8.4]] }),
    asf('kc3', NOW, 132.0, 0, 18.0, 'serviceS', { ...coreTether, route: [[132, 14], [130.0, 10.6]] }),
    asf('kc4', NOW, 132.0, 0, 20.0, 'serviceS', { ...armored, route: [[132, 14], [128.6, 9.4]] }),
    asf('kc5', THEN, 131.4, 0, -6.4, 'rotundaEast', coreTether),
  ]),
  // The last squad bars the way to the lift. He can shoot through them or shift past, and two can follow.
  [GROUPS.escape]: Object.freeze([
    asf('ke1', NOW, 132.0, 0, -18.0, 'liftN', { ...coreTether, route: [[132, -14], [137.0, -4.4]] }),
    asf('ke2', NOW, 132.0, 0, -20.0, 'liftN', { route: [[132, -14], [136.6, -7.6], [137.0, -1.8]] }),
    asf('ke3', NOW, 132.0, 0, 18.0, 'liftS', { ...coreTether, route: [[132, 14], [137.0, 3.4]] }),
    asf('ke4', THEN, 135.6, 0, 0.4, 'rotundaEast'),
  ]),
});
