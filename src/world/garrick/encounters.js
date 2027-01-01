/**
 * Level 8, GARRICK: Kit Rowan's crew and where they stand. Pure data on top of layout.js. Nobody waits in 2411.
 * Never more than five awake: the stores come in two halves, the second on the upper floor.
 */
import { MEZZ, NOW, ORIGIN_X } from './layout.js';

const X = (x) => ORIGIN_X + x;
export const GROUPS = Object.freeze({ workshop: 'l8-workshop', storesA: 'l8-stores-a', storesB: 'l8-stores-b', standoff: 'l8-standoff' });
export const ALL_GROUPS = Object.freeze(Object.values(GROUPS));
export const STORES = Object.freeze([GROUPS.storesA, GROUPS.storesB]);
export const MAX_AWAKE = 5;

const box = (x0, x1, z0, z1) => Object.freeze({ minX: X(x0), maxX: X(x1), minZ: z0, maxZ: z1 });
const ZONES = Object.freeze({
  front: box(99, 117.4, -12.4, 12.4),
  back: box(119.2, 139.2, -12.4, 12.4),
  stores: box(146, 184, -4.8, 10.8),
  upper: Object.freeze({ minX: MEZZ.minX + 0.6, maxX: MEZZ.maxX - 0.6, minZ: -11.4, maxZ: MEZZ.maxZ - 0.5 }),
  head: box(190, 213.6, -7.4, 12.4),
});
const WEST_YAW = -Math.PI / 2; // soldier yaw that faces -X
const crew = (id, x, z, zone, y = 0) =>
  Object.freeze({ id: `l8-${id}`, variant: 'salvage', timeline: NOW, x: X(x), y, z, yaw: WEST_YAW, bounds: ZONES[zone], coverInBounds: true, health: 90 });

export const ENEMY_SPECS = Object.freeze({
  [GROUPS.workshop]: Object.freeze([crew('w1', 109, 2.6, 'front'), crew('w2', 114.4, -5, 'front'), crew('w3', 121.6, 6, 'back'), crew('w4', 128.4, -3, 'back'), crew('w5', 135.4, 2.4, 'back')]),
  [GROUPS.storesA]: Object.freeze([crew('s1', 159.4, 1.6, 'stores'), crew('s2', 166.4, 7.6, 'stores'), crew('s3', 171, -3.4, 'stores')]),
  [GROUPS.storesB]: Object.freeze([crew('s4', 160, -8.4, 'upper', MEZZ.y), crew('s5', 167, -7.2, 'upper', MEZZ.y), crew('s6', 175.6, -9, 'upper', MEZZ.y)]),
  [GROUPS.standoff]: Object.freeze([crew('r1', 199.4, -4.6, 'head'), crew('r2', 206.2, 4.6, 'head'), crew('r3', 206.6, -5.4, 'head')]),
});
/** The last two of the workshop run for it: out through the gate to the stores. */
export const WORKSHOP_RETREAT = Object.freeze([[X(137.4), 0], [X(143.6), 0]].map(Object.freeze));
