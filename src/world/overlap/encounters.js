/**
 * Level 9, OVERLAP: who is where. Pure data on top of layout.js, shared by the mission, the unit tests and the verifier.
 * A pair is a trooper with a tether coil in 2411 and a breacher in 2650, a step apart, so that one pass of the sights
 * takes both. Without `crossBounds` the coil never lets him cross: he holds his side.
 */
import { NOW, PARAPET, ROOMS, THEN, X } from './layout.js';

const freeze = Object.freeze;
const WEST_YAW = -Math.PI / 2; // a soldier's yaw that faces -x
const room = (id, { z0 = -Infinity, z1 = Infinity, x0 = -Infinity, x1 = Infinity } = {}) => {
  const r = ROOMS.find((q) => q.id === id);
  return freeze({ minX: X(Math.max(r.x0 + 0.8, x0)), maxX: X(Math.min(r.x1 - 0.8, x1)), minZ: Math.max(-r.half + 0.7, z0), maxZ: Math.min(r.half - 0.7, z1) });
};
const PLACES = freeze({
  pairs: room('pairs', { x0: 104 }),
  gauntlet: room('gauntlet', { x0: 168 }),
  column: room('column', { x0: 247 }),
  pump: room('pumphall', { x0: 279, z1: PARAPET.z0 - 0.6 }),
});

const man = (id, timeline, x, z, place, extra = {}) =>
  freeze({ id: `l9-${id}`, variant: 'asf', timeline, x: X(x), y: 0, z, yaw: WEST_YAW, bounds: PLACES[place], coverInBounds: true, ...extra });
/** The 2411 half: the coil on his back glows, and he stays where he is. */
const trooper = (id, x, z, place) => man(`${id}-then`, THEN, x, z, place, { tether: true });
export const BREACHER_ROLE = 'l9-breacher';
/** Rank and file who have heard the order about the families (combat/breacher.js). */
export const LINE_ROLE = 'l9-line';
const breacher = (id, x, z, place) => man(id, NOW, x, z, place, { role: BREACHER_ROLE, armored: true, health: 220 });
const line = (id, x, z, place, timeline = NOW) => man(id, timeline, x, z, place, { role: LINE_ROLE });
const marksman = (id, x, z, place) => man(id, NOW, x, z, place, { role: 'marksman' });
const pair = (id, x, z, place) => [breacher(`${id}-now`, x, z, place), trooper(id, x + 0.5, z + 1.1, place)];

export const GROUPS = freeze({
  first: 'l9-first', second: 'l9-second',
  waveA: 'l9-wave-a', waveB: 'l9-wave-b',
  order: 'l9-order',
  hallA: 'l9-hall-a', hallB: 'l9-hall-b', hallC: 'l9-hall-c',
});
export const ALL_GROUPS = freeze(Object.values(GROUPS));

export const ENEMY_SPECS = freeze({
  // One pair, far down the room, with cover and time to work it out.
  [GROUPS.first]: freeze(pair('p1', 124, -0.6, 'pairs')),
  // Two of them, apart.
  [GROUPS.second]: freeze([...pair('p2', 134, -5.4, 'pairs'), ...pair('p3', 134, 4.4, 'pairs')]),
  [GROUPS.waveA]: freeze([...pair('g1', 189, -3.4, 'gauntlet'), ...pair('g2', 190, 3.4, 'gauntlet')]),
  [GROUPS.waveB]: freeze([...pair('g3', 207, -6, 'gauntlet'), ...pair('g4', 207, 2.6, 'gauntlet'), breacher('g5', 212, -2.4, 'gauntlet'), breacher('g6', 212.6, 6.4, 'gauntlet')]),
  // A fireteam that meets the families: it will not shoot while they are behind him.
  [GROUPS.order]: freeze([line('o1', 262.5, -4.4, 'column'), line('o2', 264, 3.4, 'column'), line('o3', 262.5, 3.2, 'column', THEN)]),
  [GROUPS.hallA]: freeze([...pair('h1', 303, -3.6, 'pump'), line('h2', 295, -11, 'pump')]),
  [GROUPS.hallB]: freeze([...pair('h3', 308.6, -7.4, 'pump'), breacher('h4', 309, 4.6, 'pump'), line('h5', 308, 1.4, 'pump', THEN)]),
  [GROUPS.hallC]: freeze([...pair('h6', 308.4, -4.4, 'pump'), ...pair('h7', 309, 2.4, 'pump'), marksman('h8', 309.6, -11.4, 'pump')]),
});

/** Which two are joined, by group: [[breacher id, trooper id], ...]. */
export const LINKS = freeze(
  Object.fromEntries(
    Object.entries(ENEMY_SPECS).map(([group, list]) => [group, freeze(list.filter((s) => s.tether).map((s) => freeze([s.id.replace(/-then$/, '-now'), s.id])))]),
  ),
);
