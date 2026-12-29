/**
 * 2650: the arc's maglev spine under lockdown. A vault on steel ribs, a slot in the roof every bay that lays a bar
 * of cold light over the deck, trenches with trays and pipes on both sides, and whatever shuts the road.
 */
import * as THREE from 'three';
import { SPINE_LAMPS } from '../../render/transitLights.js';
import { FLAT, GHOST, N, NO_SHADOW, createScatter, placeAt, prefab, side } from './build.js';
import { BLOCKS, DECK_HALF, GAPS, LANES, NOW, OBSTACLES, ORIGIN_X, PARAPET_H } from './layout.js';

export const BAY_LEN = 15;
const X = (x) => ORIGIN_X + x;
const WALL_Z = 11;
const FLOOR_Y = -0.7; // of the side trenches
const WELL = [4.2, 8.6]; // the slot in the roof, along x inside a bay
const SHELL_END = 2865; // from here on the vault is gone
const GATE_FROM = 1695;
const GATE_TO = 1770;

const inGap = (x, pad = 0) => GAPS.some((g) => g.timeline === NOW && X(x) > g.minX - pad && X(x) < g.maxX + pad);
const shelled = (x) => x >= 60 && x < SHELL_END && !inGap(x + BAY_LEN / 2) && (x < GATE_FROM || x >= GATE_TO);

/** The part of a bay on side s: trench, wall, haunch, trays. `open` leaves the wall out. */
function shellSide(b, s, rich) {
  const { vis, pipeX, bar, cyl } = b;
  const L = BAY_LEN;
  const z = (a, c) => side(s, a, c);
  const slab = (mat, x0, y0, a, x1, y1, c, o) => vis(N, mat, x0, y0, z(a, c)[0], x1, y1, z(a, c)[1], o);
  slab('spineDark', 0, FLOOR_Y - 0.3, 7.3, L, FLOOR_Y, WALL_Z + 0.4, { ...FLAT, boxUvScale: 0.2 });
  slab('spineWall', 0, FLOOR_Y, WALL_Z, L, 6.6, WALL_Z + 0.5, { boxUvScale: 0.17 });
  // Armour skirts along the foot of the wall, and a dark reveal over them.
  for (const x of [0.9, 8.0]) slab('ribSteel', x, FLOOR_Y, WALL_Z - 0.16, x + 6.1, 2.5, WALL_Z, { bevel: 0.04, boxUvScale: 0.3 });
  slab('pipeDark', 0, 2.72, WALL_Z - 0.1, L, 2.9, WALL_Z, NO_SHADOW);
  // Haunch: two leaning plates up to the roof.
  const lean = (y0, a, y1, c, mat) => {
    const len = Math.hypot(y1 - y0, c - a);
    b.batcher.addBox(N, mat, L / 2, (y0 + y1) / 2, (s * (a + c)) / 2, L, len + 0.1, 0.35, { rot: [s * Math.atan2(c - a, y1 - y0), 0, 0], boxUvScale: 0.17 });
  };
  lean(6.5, WALL_Z + 0.2, 9.4, 9.0, 'spineWall');
  lean(9.35, 9.05, 11.1, 6.0, 'spineDark');
  // Cable trays and mains.
  slab('trayPaint', 0, 3.5, WALL_Z - 0.75, L, 3.56, WALL_Z, NO_SHADOW);
  slab('trayPaint', 0, 3.5, WALL_Z - 0.78, L, 3.72, WALL_Z - 0.74, NO_SHADOW);
  for (const [y, d, r] of [[3.66, 0.2, 0.075], [3.64, 0.38, 0.055], [3.66, 0.56, 0.07]]) pipeX(N, 'wireDark', 0, L, y, s * (WALL_Z - d), r, { ...NO_SHADOW, seg: 6 });
  pipeX(N, 'rust', 0, L, 0.35, s * (WALL_Z - 0.75), 0.3, { seg: 12 });
  pipeX(N, 'trayPaint', 0, L, 1.05, s * (WALL_Z - 0.55), 0.17, { seg: 10 });
  for (const x of [3.4, 11.2]) {
    cyl(N, 'pipeDark', x, 0.35, s * (WALL_Z - 0.75), 0.4, 0.4, 0.16, 12, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    slab('pipeDark', x - 0.06, FLOOR_Y, WALL_Z - 1.0, x + 0.06, 1.3, WALL_Z, NO_SHADOW);
    slab('pipeDark', x - 0.05, 3.3, WALL_Z - 0.8, x + 0.05, 3.5, WALL_Z, NO_SHADOW);
  }
  pipeX(N, 'pipeDark', 0, L, 9.9, s * 6.1, 0.24, { ...NO_SHADOW, seg: 10 });
  pipeX(N, 'rust', 0, L, 10.2, s * 5.4, 0.12, { ...NO_SHADOW, seg: 8 });
  if (rich) {
    // A dead service landing: recess, railing, ladder, junction boxes and a fan.
    slab('spineDark', 5.0, 4.3, WALL_Z - 0.06, 9.6, 6.3, WALL_Z + 0.02, FLAT);
    for (const y of [4.5, 4.9, 5.3, 5.7, 6.1]) slab('pipeDark', 5.1, y, WALL_Z - 0.22, 9.5, y + 0.07, WALL_Z - 0.04, NO_SHADOW);
    for (const x of [12.7, 13.3]) slab('pipeDark', x - 0.03, FLOOR_Y, WALL_Z - 0.4, x + 0.03, 6.2, WALL_Z - 0.34, NO_SHADOW);
    for (let y = -0.3; y < 6.1; y += 0.42) slab('pipeDark', 12.7, y, WALL_Z - 0.39, 13.3, y + 0.04, WALL_Z - 0.35, NO_SHADOW);
    slab('trayPaint', 1.6, 4.4, WALL_Z - 0.5, 2.9, 6.0, WALL_Z, { bevel: 0.05 });
    slab('pipeDark', 1.7, 4.5, WALL_Z - 0.53, 2.8, 5.0, WALL_Z - 0.5, NO_SHADOW);
    bar(N, 'wireDark', [2.2, 6.0, s * (WALL_Z - 0.25)], [2.6, 9.0, s * 9.2], 0.07, NO_SHADOW);
  }
}

function shellRoof(b) {
  const { vis } = b;
  const [w0, w1] = WELL;
  const L = BAY_LEN;
  const slab = (x0, z0, x1, z1) => vis(N, 'spineDark', x0, 10.95, z0, x1, 11.45, z1, { boxUvScale: 0.17 });
  slab(0, -6.4, w0, 6.4);
  slab(w1, -6.4, L, 6.4);
  for (const s of [-1, 1]) {
    const [a, c] = side(s, 4.9, 6.4);
    slab(w0, a, w1, c);
  }
  for (const x of [w0 - 0.14, w1]) vis(N, 'ribSteel', x, 10.5, -5, x + 0.14, 11.5, 5, NO_SHADOW);
  vis(N, 'ribSteel', (w0 + w1) / 2 - 0.12, 10.7, -5, (w0 + w1) / 2 + 0.12, 11.3, 5);
  vis(N, 'ribSteel', w0, 10.75, -0.12, w1, 11.3, 0.12);
  // The lit shaft over the slot. It throws no shadow, so the key comes through it.
  vis(N, 'wellGlow', w0 - 0.3, 13.2, -5.2, w1 + 0.3, 13.3, 5.2, GHOST);
  for (const x of [w0 - 0.2, w1 + 0.1]) vis(N, 'spineDark', x, 11.45, -5.1, x + 0.1, 13.3, 5.1, FLAT);
  for (const z of [-5.1, 5.0]) vis(N, 'spineDark', w0 - 0.2, 11.45, z, w1 + 0.2, 13.3, z + 0.1, FLAT);
}

/** A rib: columns out of the trench, knees, and a cross beam. Stands at x = 0. */
function rib(b) {
  const { vis, bar } = b;
  for (const s of [-1, 1]) {
    const [a, c] = side(s, 7.62, 8.3);
    vis(N, 'ribSteel', -0.34, FLOOR_Y, a, 0.34, 7.4, c, { bevel: 0.05, boxUvScale: 0.32 });
    const [d, e] = side(s, 7.5, 8.42);
    vis(N, 'pipeDark', -0.44, FLOOR_Y, d, 0.44, 0.5, e);
    vis(N, 'pipeDark', -0.42, 7.2, d, 0.42, 7.6, e);
    const [f, g] = side(s, 7.55, 7.63);
    vis(N, 'safetyYellow', -0.3, 1.25, f, 0.3, 2.15, g, NO_SHADOW);
    bar(N, 'ribSteel', [0, 7.3, s * 7.95], [0, 10.35, s * 5.7], [0.6, 0.62], { boxUvScale: 0.32 });
    bar(N, 'ribSteel', [0, 5.6, s * 8.2], [0, 7.0, s * (WALL_Z + 0.1)], [0.26, 0.3], NO_SHADOW);
  }
  vis(N, 'ribSteel', -0.32, 10.0, -6.0, 0.32, 10.7, 6.0, { boxUvScale: 0.32 });
  vis(N, 'pipeDark', -0.42, 9.92, -5.9, 0.42, 10.02, 5.9, NO_SHADOW);
}

const FIXTURE = {
  // Lamps hang at the origin on an arm that goes back to the wall on +z.
  cold(b) {
    b.vis(N, 'pipeDark', -1.35, 0.06, -0.16, 1.35, 0.24, 0.2, NO_SHADOW);
    b.vis(N, 'coldTube', -1.25, -0.02, -0.1, 1.25, 0.06, 0.14, GHOST);
    for (const x of [-0.9, 0.9]) b.bar(N, 'pipeDark', [x, 0.2, 0], [x, 0.9, 4.6], 0.07, NO_SHADOW);
  },
  amber(b) {
    b.cyl(N, 'pipeDark', 0, 0.2, 0, 0.2, 0.42, 0.34, 14, NO_SHADOW);
    b.cyl(N, 'sodiumLamp', 0, 0.0, 0, 0.3, 0.22, 0.16, 14, GHOST);
    b.bar(N, 'pipeDark', [0, 0.36, 0], [0, 0.9, 4.6], 0.09, NO_SHADOW);
  },
  red(b) {
    b.cyl(N, 'pipeDark', 0, 0.26, 0, 0.24, 0.28, 0.12, 14, NO_SHADOW);
    b.cyl(N, 'beaconRed', 0, 0.02, 0, 0.17, 0.19, 0.36, 14, GHOST);
    for (let i = 0; i < 4; i++) b.bar(N, 'pipeDark', [Math.cos(i * 1.57) * 0.24, 0.24, Math.sin(i * 1.57) * 0.24], [Math.cos(i * 1.57) * 0.16, -0.24, Math.sin(i * 1.57) * 0.16], 0.025, NO_SHADOW);
    b.bar(N, 'pipeDark', [0, 0.32, 0], [0, 0.9, 4.6], 0.09, NO_SHADOW);
  },
};

/** Warning gantry, seen by someone driving east: the lamps are the hazard's own mesh (warnLamps). */
function gantry(b) {
  const { vis, bar } = b;
  for (const s of [-1, 1]) {
    const [a, c] = side(s, 7.05, 7.45);
    vis(N, 'ribSteel', -0.2, 0, a, 0.2, 6.6, c, { boxUvScale: 0.4 });
    const [d, e] = side(s, 6.98, 7.05);
    vis(N, 'safetyYellow', -0.2, 0.2, d, 0.2, 1.7, e, NO_SHADOW);
    bar(N, 'pipeDark', [0, 5.0, s * 7.1], [0, 6.3, s * 5.6], 0.14, NO_SHADOW);
  }
  for (const y of [6.0, 7.0]) vis(N, 'ribSteel', -0.12, y, -7.4, 0.12, y + 0.16, 7.4);
  for (let z = -7; z < 7; z += 1.4) bar(N, 'pipeDark', [0, 6.1, z], [0, 7.05, z + (Math.round(z / 1.4) % 2 ? 1.4 : 0.7)], 0.07, NO_SHADOW);
  vis(N, 'pipeDark', -0.2, 6.04, -3.1, -0.08, 7.62, 3.1);
}
const LAMP_Z = [-6, -5, -4, 4, 5, 6];
/** The lamps of a gantry at x. They swap between the two warn materials. */
const gantryLamps = (b, x) => {
  for (const z of LAMP_Z) b.cyl(N, 'warnIdle', x - 0.2, 6.55, z, 0.2, 0.2, 0.12, 14, { rot: [0, 0, Math.PI / 2], ...GHOST });
};

const obstacle = {
  // Middle of the thing at the origin, along x as long as the layout says.
  barricade(b) {
    const { vis, bar, cyl } = b;
    vis(N, 'spineWall', -0.8, 0, -1.5, 0.8, 0.45, 1.5, { bevel: 0.08 });
    vis(N, 'ribSteel', -0.18, 0.4, -1.5, 0.18, 1.3, 1.5, { bevel: 0.04, boxUvScale: 0.5 });
    vis(N, 'safetyYellow', -0.21, 0.62, -1.46, 0.21, 1.1, 1.46, NO_SHADOW);
    for (const z of [-1.2, 0, 1.2]) bar(N, 'pipeDark', [0.75, 0.42, z], [0.1, 1.2, z], 0.1);
    for (const z of [-1.3, 1.3]) {
      cyl(N, 'pipeDark', 0, 1.33, z, 0.12, 0.14, 0.08, 10, NO_SHADOW);
      cyl(N, 'beaconRed', 0, 1.42, z, 0.09, 0.1, 0.14, 10, GHOST);
    }
  },
  maglevCar(b) {
    const { vis, push } = b;
    vis(N, 'pipeDark', -5.4, 0.02, -1.15, 5.4, 0.45, 1.15);
    vis(N, 'ivory', -5.5, 0.4, -1.45, 5.5, 2.5, 1.45, { bevel: 0.32, segments: 3, boxUvScale: 0.3 });
    vis(N, 'ribSteel', -5.3, 2.4, -1.3, 5.3, 3.15, 1.3, { bevel: 0.3, segments: 3, boxUvScale: 0.3 });
    for (const s of [-1, 1]) {
      const [a, c] = side(s, 1.4, 1.475);
      vis(N, 'darkGlass', -4.6, 1.35, a, 4.6, 2.2, c, NO_SHADOW);
      const [d, e] = side(s, 1.44, 1.485);
      vis(N, 'shutterRed', -5.3, 0.86, d, 5.3, 1.06, e, NO_SHADOW);
      for (const x of [-3.1, -1.5, 1.5, 3.1]) vis(N, 'pipeDark', x - 0.05, 0.6, d, x + 0.05, 2.35, side(s, 1.44, 1.5)[1], NO_SHADOW);
    }
    for (const x of [-5.52, 5.47]) vis(N, 'darkGlass', x, 1.3, -1.0, x + 0.05, 2.2, 1.0, NO_SHADOW);
    push(N, 'rust', new THREE.BoxGeometry(1.4, 0.05, 1.1), { pos: [2.2, 3.2, 0.2], rot: [0.12, 0.4, 0.1] });
    vis(N, 'deepLight', -5.56, 0.62, -1.0, -5.5, 0.74, -0.7, GHOST);
  },
  wreck(b) {
    const { vis, cyl, push } = b;
    vis(N, 'rust', -2.2, 0.35, -1.0, 2.2, 0.85, 1.0, { bevel: 0.1, boxUvScale: 0.6 });
    push(N, 'rust', new THREE.BoxGeometry(1.5, 0.34, 1.9), { pos: [-1.35, 1.0, 0], rot: [0, 0.03, 0.14], boxUvScale: 0.6 });
    vis(N, 'pipeDark', -0.6, 0.8, -0.95, 1.9, 1.12, 0.95);
    for (const [x, z] of [[-0.5, -0.9], [-0.5, 0.9], [1.2, -0.9], [1.2, 0.9]]) b.bar(N, 'rust', [x, 0.9, z], [x + 0.25, 1.68, z * 0.86], 0.09);
    vis(N, 'rust', -0.3, 1.62, -0.85, 1.5, 1.7, 0.85);
    for (const [x, z, t] of [[-1.5, -1.12, 0.1], [-1.5, 1.12, 0], [1.5, 1.12, 0.3]]) cyl(N, 'wireDark', x, 0.42 - t * 0.5, z, 0.42, 0.42, 0.34, 14, { rot: [Math.PI / 2 + t, 0, 0] });
    push(N, 'wireDark', new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14), { pos: [1.9, 0.18, -1.2], rot: [0.12, 0, 0.1] });
    vis(N, 'emberGlow', -1.9, 0.86, -0.6, -1.0, 0.9, 0.5, GHOST);
  },
};

/** One shut gate. Its shutter is part of it: only the main gate moves (transitLevel.js). */
export function gateFrame(b, x, h, opts = {}) {
  const { vis, cyl } = b;
  const top = Math.min(h + 1.5, 10.6);
  for (const s of [-1, 1]) {
    const [a, c] = side(s, DECK_HALF, WALL_Z + 0.3);
    vis(N, 'ribSteel', x - 0.7, FLOOR_Y, a, x + 0.9, top, c, { bevel: 0.08, boxUvScale: 0.28 });
    const [d, e] = side(s, DECK_HALF - 0.02, DECK_HALF + 0.5);
    vis(N, 'safetyYellow', x - 0.76, 0, d, x - 0.7, h, e, NO_SHADOW);
    cyl(N, 'pipeDark', x - 0.95, h * 0.55, s * 8.6, 0.24, 0.24, h * 0.7, 14);
    for (const y of [h * 0.26, h * 0.5, h * 0.84]) cyl(N, 'trayPaint', x - 0.95, y, s * 8.6, 0.3, 0.3, 0.14, 14, NO_SHADOW);
    cyl(N, 'chrome', x - 0.95, 0.7, s * 8.6, 0.1, 0.1, 1.8, 12, NO_SHADOW);
  }
  vis(N, 'ribSteel', x - 0.7, h, -DECK_HALF, x + 0.9, 10.95, DECK_HALF, { bevel: 0.08, boxUvScale: 0.28 });
  vis(N, 'safetyYellow', x - 0.76, h + 0.02, -DECK_HALF, x - 0.7, h + 0.4, DECK_HALF, NO_SHADOW);
  if (opts.lamps !== false) for (let z = -5.6; z <= 5.7; z += 1.6) cyl(N, 'warnIdle', x - 0.76, h + 0.85, z, 0.24, 0.24, 0.14, 16, { rot: [0, 0, Math.PI / 2], ...GHOST });
}
/** The leaf: heavy red slats with a lifting bar, from x0 to x1. `put` takes the same arguments as `vis`. */
export function gateLeaf(b, x0, x1, h, halfZ, y0 = 0) {
  const { vis } = b;
  const step = 0.82;
  for (let y = 0; y < h - 0.05; y += step) {
    const y1 = Math.min(h, y + step);
    vis(N, 'shutterRed', x0, y0 + y + 0.05, -halfZ, x1, y0 + y1 - 0.05, halfZ, { bevel: 0.07, boxUvScale: 0.42 });
    vis(N, 'pipeDark', x0 + 0.12, y0 + y1 - 0.07, -halfZ, x1 - 0.12, y0 + y1 + 0.07, halfZ, NO_SHADOW);
  }
  vis(N, 'safetyYellow', x0 - 0.05, y0, -halfZ, x1 + 0.05, y0 + 0.42, halfZ, { boxUvScale: 0.4 });
  for (const z of [-halfZ * 0.62, 0, halfZ * 0.62]) vis(N, 'ribSteel', x0 - 0.1, y0 + 0.4, z - 0.2, x0 + 0.05, y0 + h, z + 0.2, { boxUvScale: 0.5 });
}

/** The torn end of the deck at x, `dir` 1 where it goes on to the west. */
function tornEdge(b, x, dir, rand) {
  const { push, bar, vis } = b;
  for (let i = 0; i < 9; i++) {
    const z = -6.3 + i * 1.57;
    const out = 0.5 + rand() * 1.7;
    push(N, 'spineDeck', new THREE.BoxGeometry(out * 2, 0.4 + rand() * 0.12, 1.3 + rand() * 0.5), { pos: [x + dir * (out - 0.6), -0.32 - rand() * 0.22, z], rot: [(rand() - 0.5) * 0.12, (rand() - 0.5) * 0.4, -dir * (0.05 + rand() * 0.22)], boxUvScale: 0.3 });
    for (let k = 0; k < 3; k++) {
      const a = z + rand() * 1.3 - 0.6;
      const l = 0.9 + rand() * 1.6;
      bar(N, 'rust', [x + dir * (out - 0.5), -0.2 - rand() * 0.2, a], [x + dir * (out + l), -0.4 - rand() * 1.3, a + rand() - 0.5], 0.045, NO_SHADOW);
    }
  }
  // Girders under the slab, snapped, one hanging.
  for (const z of [-5, 0, 5]) vis(N, 'rust', dir > 0 ? x - 14 : x - 0.7, -1.7, z - 0.25, dir > 0 ? x + 0.7 : x + 14, -0.6, z + 0.25, { boxUvScale: 0.4 });
  bar(N, 'rust', [x, -1.2, dir * 2.5], [x + dir * 5.4, -5.8, dir * 3.4], [0.8, 0.4]);
  bar(N, 'wireDark', [x + dir * 0.4, 0.2, -6.9], [x + dir * 3.6, -4.8, -6.2], 0.12, NO_SHADOW);
  bar(N, 'wireDark', [x + dir * 0.4, 9.8, 6.1], [x + dir * 4.2, 5.6, 6.8], 0.2, NO_SHADOW);
  bar(N, 'rust', [x - dir * 1, 10.4, -5.4], [x + dir * 5, 8.6, -4.9], 0.16, NO_SHADOW);
  for (let i = 0; i < 6; i++) push(N, 'spineDark', new THREE.BoxGeometry(0.3 + rand() * 0.7, 0.2 + rand() * 0.3, 0.3 + rand() * 0.6), { pos: [x - dir * (0.8 + rand() * 3), 0.1, (rand() < 0.5 ? -1 : 1) * (5.9 + rand() * 0.8)], rot: [rand(), rand() * 3, rand() * 0.4] });
}

/** Everything of 2650 that repeats along the spine. */
export function createSpineNow({ kit, mats, chunk, boards, rand }) {
  const scatters = [];
  const add = (name, build, places, o) => places.length && scatters.push(createScatter(prefab(kit, mats, build), places, { name, reach: BAY_LEN, ...o }));
  const bays = [];
  for (let x = 60; x < SHELL_END; x += BAY_LEN) if (shelled(x)) bays.push(x);
  const rich = (x) => (Math.round(x / BAY_LEN) * 7) % 5 < 2;
  add('bay', (b) => { shellSide(b, -1, false); shellSide(b, 1, false); shellRoof(b); }, bays.filter((x) => !rich(x)).map((x) => placeAt(X(x))));
  add('bay-rich', (b) => { shellSide(b, -1, true); shellSide(b, 1, true); shellRoof(b); }, bays.filter(rich).map((x) => placeAt(X(x))));
  const ribs = [];
  for (let x = 60; x <= SHELL_END; x += BAY_LEN) if (shelled(x) || shelled(x - BAY_LEN)) ribs.push(x);
  add('rib', rib, ribs.map((x) => placeAt(X(x))));

  // --- Lamps, on the spots the light pool uses ---
  const lamps = [];
  for (let n = 1; n * 60 < SHELL_END; n++) for (const [ox, y, z, kind] of SPINE_LAMPS) {
    const x = n * 60 + ox;
    if (shelled(Math.floor(x / BAY_LEN) * BAY_LEN)) lamps.push({ x, y, z, kind });
  }
  for (const kind of ['cold', 'amber', 'red']) add(`lamp-${kind}`, FIXTURE[kind], lamps.filter((l) => l.kind === kind).map((l) => placeAt(X(l.x), l.y, l.z, l.z > 0 ? 0 : Math.PI)), { reach: 2 });

  // --- What stands in the lanes ---
  for (const kind of ['barricade', 'maglevCar', 'wreck']) {
    const list = OBSTACLES.filter((o) => o.timeline === NOW && o.kind === kind);
    add(kind, obstacle[kind], list.map((o) => placeAt((o.minX + o.maxX) / 2, 0, LANES[o.lane + 1])), { reach: 6 });
  }

  // --- Gates, torn spans, and the gantries that call them ---
  const warn = new Map(); // hazard id -> its lamp meshes
  const shut = [...BLOCKS.filter((k) => k.timeline === NOW), ...GAPS.filter((g) => g.timeline === NOW)].sort((a, b) => a.minX - b.minX);
  const gantries = [];
  for (const h of shut) {
    const x = h.minX - ORIGIN_X;
    const c = chunk(`now-${h.id}`, x - 86, h.maxX - ORIGIN_X + 16);
    const lampsOf = c.lampGroup();
    for (const d of [82, 40]) {
      if (h.id === 'main' && d === 82) continue; // the control room stands there
      gantries.push(x - d);
      gantryLamps(lampsOf.b, X(x - d));
      boards.add(c.group, h.kind === 'gap' ? ['SPAN OUT', 'NO DECK AHEAD'] : ['GATE DOWN', 'LOCKDOWN / NO PASSAGE'], 5.6, X(x - d) - 0.22, 6.84, 0, -Math.PI / 2, { bg: '#1a0a02', fg: '#ff8a2c', accent: '#ff4a1c', stripes: '#d08a1c' });
    }
    if (h.kind === 'gate') {
      gateFrame(lampsOf.wrap(c.b), h.minX, h.h);
      gateLeaf(c.b, h.minX, h.maxX, h.h, DECK_HALF);
      boards.add(c.group, ['LOCKDOWN', `GATE ${h.id.slice(1)} / BY ORDER OF THE AUTHORITY`], 7.2, h.minX - 0.12, 4.3, 0, -Math.PI / 2, { bg: '#7a1c10', fg: '#f4dcc0', accent: '#f0a070' });
    }
    if (h.kind === 'gap') {
      tornEdge(c.b, h.minX, 1, rand);
      tornEdge(c.b, h.maxX, -1, rand);
      voidUnder(c.b, h, rand);
    }
    warn.set(h.id, lampsOf.meshes);
  }
  add('gantry', gantry, gantries.sort((a, b) => a - b).map((x) => placeAt(X(x))), { reach: 1 });
  return { scatters, warn, lamps, bays };
}

/** What can be seen through a missing span: the decks of the tiers below, a few of them lit. */
function voidUnder(b, g, rand) {
  const [x0, x1] = [g.minX - 12, g.maxX + 12];
  for (const [y, z0, z1] of [[-19, -30, -13], [-27, 11, 34], [-38, -34, 34]]) {
    b.vis(N, 'spineDark', x0, y - 1.2, z0, x1, y, z1, { ...FLAT, boxUvScale: 0.08 });
    b.vis(N, 'ribSteel', x0, y - 0.2, z0 > 0 ? z0 - 0.4 : z1, x1, y + 0.9, z0 > 0 ? z0 : z1 + 0.4, { ...FLAT, boxUvScale: 0.2 });
    for (let x = x0 + 2; x < x1; x += 5 + rand() * 5) b.vis(N, rand() < 0.7 ? 'deepLight' : 'coldTube', x, y + 0.1, z0 + rand() * (z1 - z0 - 2), x + 1.4, y + 0.3, z0 + 1 + rand() * (z1 - z0 - 2), GHOST);
  }
  for (const s of [-1, 1]) for (let x = x0; x < x1; x += 9) b.vis(N, 'spineDark', x, -38, side(s, 34, 36)[0], x + 7.4, 12, side(s, 34, 36)[1], { ...FLAT, boxUvScale: 0.08 });
}

/** [x0, x1] without the part inside `open`. */
export const cutOpen = (x0, x1, open) => (!open || open[0] >= x1 || open[1] <= x0 ? [[x0, x1]] : [[x0, open[0]], [open[1], x1]].filter(([a, b]) => b > a));

/** Deck, parapets and guideway of one stretch without gaps, x0 to x1 from the origin of the level. */
export function deckSpan(b, x0, x1, { parapet = true, open = null } = {}) {
  const { vis } = b;
  const [a, c] = [X(x0), X(x1)];
  vis(N, 'spineDeck', a, -0.5, -DECK_HALF - 0.4, c, 0, DECK_HALF + 0.4, { castShadow: false, boxUvScale: 0.2 });
  for (const s of [-1, 1]) {
    const [r0, r1] = side(s, 1.62, 2.18);
    vis(N, 'pipeDark', a, 0, r0, c, 0.022, r1, FLAT);
    const [e0, e1] = side(s, 1.84, 1.96);
    vis(N, 'chrome', a, 0, e0, c, 0.034, e1, FLAT);
    const [y0, y1] = side(s, 6.45, 6.68);
    vis(N, 'safetyYellow', a, 0, y0, c, 0.012, y1, FLAT);
    if (!parapet) continue;
    const [p0, p1] = side(s, DECK_HALF, DECK_HALF + 0.4);
    const [q0, q1] = side(s, DECK_HALF - 0.05, DECK_HALF + 0.45);
    for (const [u, v] of cutOpen(x0, x1, s > 0 ? open : null)) {
      vis(N, 'spineWall', X(u), -0.5, p0, X(v), PARAPET_H - 0.12, p1, { boxUvScale: 0.3 });
      vis(N, 'ribSteel', X(u), PARAPET_H - 0.12, q0, X(v), PARAPET_H, q1, { boxUvScale: 0.5 });
    }
  }
}
/** The deck of an era without its gaps: [x0, x1] from the origin of the level, starting at `from`. */
export function spansOf(timeline, from, to) {
  const list = [];
  let x = from;
  for (const g of GAPS.filter((k) => k.timeline === timeline).sort((a, b) => a.minX - b.minX)) {
    list.push([x, g.minX - ORIGIN_X]);
    x = g.maxX - ORIGIN_X;
  }
  list.push([x, to]);
  return list;
}
