/**
 * 2411: Merrow's elevated tramway on 6 October, and the Harbour Bridge it runs out on. An iron viaduct with a setted
 * deck, two tram lines and a clear lane between, wires overhead, the town close by on the south side and the harbour
 * open to the north. Trams, carts and vans; whatever shuts the road is a thing somebody left there for a reason.
 */
import * as THREE from 'three';
import { TRAM_LAMPS } from '../../render/transitLights.js';
import { createFoliageClusterGeometry } from '../levelMerrow.js';
import { FLAT, GHOST, NO_SHADOW, T, createScatter, placeAt, prefab, side } from './build.js';
import { BLOCKS, DECK_HALF, LANES, LANE_W, OBSTACLES, ORIGIN_X, SHELTERS, THEN, TRAFFIC } from './layout.js';
import { SEA_Y, SHORE_X, STREET_Y } from './sky.js';
import { cutOpen } from './spineNow.js';

const X = (x) => ORIGIN_X + x;
const BRIDGE_FROM = 2760; // the through trusses start here
const TRUSS_TO = 3000; // past the last panel the crown is open to the sky: the ending looks north and west from it
const BRIDGE_TO = 3180;
const TOWN_TO = 2716;
const FAR = Object.freeze({ castShadow: false, receiveShadow: false, boxUvScale: 0.14 });
const GATE = [1690, 1772]; // the bridge keeper's house stands on the south side here

/** Deck, rails and parapets of one stretch, metres from the origin of the level. */
export function tramDeck(b, x0, x1, { open = null } = {}) {
  const { vis } = b;
  const [a, c] = [X(x0), X(x1)];
  vis(T, 'setts', a, -0.45, -DECK_HALF - 0.4, c, 0, DECK_HALF + 0.4, { castShadow: false, boxUvScale: 0.42 });
  for (const lane of [-1, 1]) for (const g of [-0.56, 0.56]) {
    const z = lane * LANE_W + g;
    vis(T, 'chrome', a, 0, z - 0.035, c, 0.016, z + 0.035, FLAT);
    vis(T, 'wireDark', a, 0, z + (g < 0 ? 0.035 : -0.085), c, 0.007, z + (g < 0 ? 0.085 : -0.035), FLAT);
  }
  for (const s of [-1, 1]) {
    // A stone kerb line, the girder that is the parapet, a flat iron rail on top.
    const [k0, k1] = side(s, 6.5, 7.0);
    vis(T, 'paleStone', a, 0, k0, c, 0.05, k1, { ...FLAT, boxUvScale: 0.5 });
    const [p0, p1] = side(s, 7.08, 7.3);
    const [q0, q1] = side(s, 6.98, 7.44);
    const [r0, r1] = side(s, 7.04, 7.36);
    for (const [u, v] of cutOpen(x0, x1, s > 0 ? open : null)) {
      vis(T, 'girderGreen', X(u), -1.5, p0, X(v), 1.02, p1, { boxUvScale: 0.42 });
      vis(T, 'girderGreen', X(u), 1.02, q0, X(v), 1.14, q1, { boxUvScale: 0.42 });
      vis(T, 'brass', X(u), 1.14, r0 + 0.1, X(v), 1.18, r1 - 0.1, NO_SHADOW);
    }
    const [f0, f1] = side(s, 6.98, 7.44);
    vis(T, 'girderGreen', a, -1.6, f0, c, -1.45, f1, NO_SHADOW);
  }
}

/** Overhead line of one stretch. */
export function tramWire(b, x0, x1) {
  for (const lane of [-1, 1]) {
    b.vis(T, 'wireDark', X(x0), 5.6, lane * LANE_W - 0.012, X(x1), 5.625, lane * LANE_W + 0.012, GHOST);
    b.vis(T, 'wireDark', X(x0), 6.35, lane * LANE_W - 0.01, X(x1), 6.37, lane * LANE_W + 0.01, GHOST);
  }
}

/** Every 15 m: a stone pier in the parapet, stiffeners between, the brackets and arch under the deck. */
function viaductBay(b) {
  const { vis, bar, cyl } = b;
  for (const s of [-1, 1]) {
    const [a, c] = side(s, 6.92, 7.62);
    vis(T, 'paleStone', -0.42, -2.2, a, 0.42, 1.34, c, { bevel: 0.05, boxUvScale: 0.5 });
    vis(T, 'paleStone', -0.52, 1.34, side(s, 6.84, 7.7)[0], 0.52, 1.48, side(s, 6.84, 7.7)[1], { bevel: 0.04 });
    for (let x = 1.5; x < 14; x += 1.5) {
      const [d, e] = side(s, 7.02, 7.09);
      vis(T, 'girderGreen', x - 0.05, 0.02, d, x + 0.05, 1.02, e, NO_SHADOW);
    }
    bar(T, 'girderDark', [0, -2.2, s * 7.2], [7.5, -1.5, s * 7.2], 0.3, FAR);
    bar(T, 'girderDark', [15, -2.2, s * 7.2], [7.5, -1.5, s * 7.2], 0.3, FAR);
    cyl(T, 'girderDark', 0, (STREET_Y - 2) / 2, s * 6.6, 0.34, 0.44, -STREET_Y - 2, 10, FAR);
  }
  bar(T, 'girderDark', [0, -2.4, -6.6], [0, STREET_Y + 1, 6.6], 0.24, FAR);
}

/** A mast each side with its curled bracket, and the span wire between them. Every 30 m. */
function mast(b) {
  const { cyl, bar, vis } = b;
  for (const s of [-1, 1]) {
    cyl(T, 'girderGreen', 0, 3.6, s * 7.86, 0.09, 0.15, 7.6, 10);
    cyl(T, 'girderGreen', 0, 0.3, s * 7.86, 0.2, 0.26, 1.0, 10);
    cyl(T, 'brass', 0, 7.5, s * 7.86, 0.02, 0.1, 0.3, 8, NO_SHADOW);
    bar(T, 'girderGreen', [0, 5.7, s * 7.86], [0, 6.75, s * 5.0], 0.07, NO_SHADOW);
    bar(T, 'girderGreen', [0, 6.8, s * 7.86], [0, 6.75, s * 3.4], 0.09, NO_SHADOW);
    bar(T, 'wireDark', [0, 6.75, s * 3.6], [0, 5.62, s * LANE_W], 0.03, GHOST);
    cyl(T, 'ivory', 0, 6.45, s * 4.6, 0.07, 0.07, 0.24, 8, NO_SHADOW);
    vis(T, 'girderGreen', -0.05, -1.4, side(s, 7.3, 7.9)[0], 0.05, -0.1, side(s, 7.3, 7.9)[1], NO_SHADOW);
  }
  bar(T, 'wireDark', [0, 6.72, -3.5], [0, 6.72, 3.5], 0.025, GHOST);
}

/** Lamp post on the parapet of the +z side; turned round for the other. */
function lampPost(b) {
  const { cyl, bar, push } = b;
  cyl(T, 'girderGreen', 0, 2.6, 0, 0.055, 0.1, 5.4, 10);
  cyl(T, 'girderGreen', 0, 0.8, 0, 0.13, 0.19, 1.0, 10);
  for (const y of [1.4, 3.6]) cyl(T, 'brass', 0, y, 0, 0.12, 0.12, 0.07, 10, NO_SHADOW);
  bar(T, 'girderGreen', [-0.36, 4.0, 0], [0.36, 4.0, 0], 0.05, NO_SHADOW);
  push(T, 'lanternGlow', new THREE.SphereGeometry(0.21, 14, 10), { pos: [0, 5.5, 0], ...GHOST });
  cyl(T, 'girderGreen', 0, 5.74, 0, 0.03, 0.2, 0.14, 12, NO_SHADOW);
  cyl(T, 'girderGreen', 0, 5.28, 0, 0.14, 0.08, 0.1, 12, NO_SHADOW);
}

/** Lattice arch over the viaduct, every 60 m: it frames the road and throws a shadow across it. */
function portal(b) {
  const { bar, vis } = b;
  for (const x of [-0.5, 0.5]) {
    let last = null;
    let inner = null;
    for (let i = 0; i <= 12; i++) {
      const a = (Math.PI * i) / 12;
      const p = [x, 6.6 + Math.sin(a) * 3.0, -Math.cos(a) * 7.86];
      const q = [x, 6.0 + Math.sin(a) * 2.7, -Math.cos(a) * 7.3];
      if (last) {
        bar(T, 'girderGreen', last, p, 0.16);
        bar(T, 'girderGreen', inner, q, 0.12, NO_SHADOW);
        bar(T, 'girderGreen', i % 2 ? last : inner, i % 2 ? q : p, 0.07, NO_SHADOW);
      }
      last = p;
      inner = q;
    }
    for (const s of [-1, 1]) bar(T, 'girderGreen', [x, -0.8, s * 7.86], [x, 6.6, s * 7.86], 0.2);
  }
  for (const s of [-1, 1]) for (let y = 0.4; y < 6.4; y += 1.5) bar(T, 'girderGreen', [-0.5, y, s * 7.86], [0.5, y + 1.3, s * 7.86], 0.07, NO_SHADOW);
  for (const z of [-5.5, 0, 5.5]) vis(T, 'girderGreen', -0.5, 9.3 - Math.abs(z) * 0.18, z - 0.06, 0.5, 9.4 - Math.abs(z) * 0.18, z + 0.06, NO_SHADOW);
}

/** One 15 m panel of the bridge's through truss, both sides and the bracing overhead. */
function trussBay(b) {
  const { bar, vis } = b;
  const H = 10.4;
  for (const s of [-1, 1]) {
    const z = s * 8.0;
    vis(T, 'girderGreen', 0, H - 0.4, z - 0.32, 15, H + 0.4, z + 0.32, { boxUvScale: 0.42 });
    vis(T, 'girderGreen', 0, -1.7, z - 0.3, 15, -0.9, z + 0.3, { boxUvScale: 0.42 });
    vis(T, 'girderGreen', -0.3, -1.2, z - 0.24, 0.3, H, z + 0.24, { boxUvScale: 0.42 });
    vis(T, 'girderGreen', 7.3, -1.2, z - 0.16, 7.7, H, z + 0.16, { boxUvScale: 0.42 });
    bar(T, 'girderGreen', [0, -0.9, z], [7.5, H - 0.3, z], [0.4, 0.26], { boxUvScale: 0.42 });
    bar(T, 'girderGreen', [15, -0.9, z], [7.5, H - 0.3, z], [0.4, 0.26], { boxUvScale: 0.42 });
    for (const [x, y] of [[0, H - 0.6], [7.5, H - 0.6]]) vis(T, 'girderDark', x - 0.8, y - 0.5, z - 0.36, x + 0.8, y + 0.6, z + 0.36, NO_SHADOW);
    for (const x of [0, 7.5, 15]) vis(T, 'girderDark', x - 0.6, -0.5, z - 0.3, x + 0.6, 0.5, z + 0.3, NO_SHADOW);
  }
  vis(T, 'girderGreen', -0.25, H - 0.35, -8, 0.25, H + 0.35, 8, { boxUvScale: 0.42 });
  bar(T, 'girderGreen', [0, H, -8], [15, H, 8], 0.2, { boxUvScale: 0.42 });
  bar(T, 'girderGreen', [0, H, 8], [15, H, -8], 0.2, { boxUvScale: 0.42 });
  for (const s of [-1, 1]) bar(T, 'girderGreen', [0, H - 2.4, s * 7.8], [0, H - 0.3, s * 5.4], 0.2, NO_SHADOW);
}
/** The footway outside the bridge's parapets, and the girder that carries it. */
function footway(b) {
  const { vis } = b;
  for (const s of [-1, 1]) {
    vis(T, 'girderGreen', 0, -1.7, side(s, 7.7, 8.3)[0], 15, -0.9, side(s, 7.7, 8.3)[1], { boxUvScale: 0.42 });
    const [a, c] = side(s, 8.3, 10.2);
    vis(T, 'warmWood', 0, -0.3, a, 15, -0.18, c, { ...FLAT, boxUvScale: 0.5 });
    const rz = s * 10.15;
    for (const y of [0.3, 0.85]) vis(T, 'girderGreen', 0, y, rz - 0.03, 15, y + 0.06, rz + 0.03, NO_SHADOW);
    for (let x = 0; x < 15; x += 2.5) vis(T, 'girderGreen', x - 0.03, -0.2, rz - 0.03, x + 0.03, 0.9, rz + 0.03, NO_SHADOW);
  }
}

/** A tram, 13 m, running towards +x. Also stands broadside where the road is shut. */
export function tramCar(b, body = 'tramMaroon') {
  const { vis, cyl, bar, push } = b;
  vis(T, 'girderDark', -6.1, 0.3, -1.08, 6.1, 0.78, 1.08);
  for (const x of [-3.6, 3.6]) {
    vis(T, 'girderDark', x - 1.35, 0.14, -0.84, x + 1.35, 0.62, 0.84, NO_SHADOW);
    for (const dx of [-0.85, 0.85]) for (const s of [-1, 1]) cyl(T, 'wireDark', x + dx, 0.37, s * 0.6, 0.36, 0.36, 0.12, 14, { rot: [Math.PI / 2, 0, 0], ...NO_SHADOW });
  }
  vis(T, body, -6.2, 0.72, -1.27, 6.2, 1.72, 1.27, { bevel: 0.24, segments: 3, boxUvScale: 0.5 });
  vis(T, 'ivory', -6.05, 1.6, -1.22, 6.05, 2.82, 1.22, { bevel: 0.2, segments: 3, boxUvScale: 0.5 });
  vis(T, 'ivory', -6.35, 2.78, -1.32, 6.35, 3.04, 1.32, { bevel: 0.12, segments: 2 });
  vis(T, body, -4.6, 3.0, -0.72, 4.6, 3.34, 0.72, { bevel: 0.1, segments: 2 });
  for (const s of [-1, 1]) {
    const w = side(s, 1.2, 1.235);
    for (let i = 0; i < 8; i++) vis(T, 'windowLit', -4.62 + i * 1.18, 1.86, w[0], -3.64 + i * 1.18, 2.62, w[1], GHOST);
    const g = side(s, 1.26, 1.285);
    vis(T, 'brass', -5.9, 1.66, g[0], 5.9, 1.71, g[1], NO_SHADOW);
    vis(T, 'brass', -5.9, 0.86, g[0], 5.9, 0.89, g[1], NO_SHADOW);
    for (const x of [-5.35, 5.35]) {
      vis(T, 'warmWood', x - 0.42, 0.62, side(s, 1.2, 1.29)[0], x + 0.42, 2.66, side(s, 1.2, 1.29)[1], NO_SHADOW);
      vis(T, 'windowLit', x - 0.3, 1.7, side(s, 1.28, 1.3)[0], x + 0.3, 2.5, side(s, 1.28, 1.3)[1], GHOST);
      vis(T, 'girderDark', x - 0.5, 0.34, side(s, 1.1, 1.42)[0], x + 0.5, 0.4, side(s, 1.1, 1.42)[1], NO_SHADOW);
    }
    for (let i = 0; i < 6; i++) vis(T, 'windowLit', -3.9 + i * 1.32, 3.08, side(s, 0.7, 0.735)[0], -3.1 + i * 1.32, 3.26, side(s, 0.7, 0.735)[1], GHOST);
  }
  for (const e of [-1, 1]) {
    for (const z of [-0.78, 0, 0.78]) vis(T, e > 0 ? 'windowLit' : 'darkGlass', e * 6.07 - 0.02, 1.84, z - 0.34, e * 6.07 + 0.02, 2.62, z + 0.34, GHOST);
    cyl(T, 'brass', e * 6.22, 1.32, 0, 0.2, 0.2, 0.12, 16, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    cyl(T, e > 0 ? 'headGlow' : 'tailGlow', e * 6.29, 1.32, 0, 0.15, 0.15, 0.04, 16, { rot: [0, 0, Math.PI / 2], ...GHOST });
    vis(T, 'windowLit', e * 6.2 - 0.02, 2.84, -0.62, e * 6.2 + 0.17, 3.0, 0.62, GHOST);
    vis(T, 'girderDark', e * 6.2 - 0.25, 0.28, -0.95, e * 6.2 + 0.25, 0.46, 0.95, NO_SHADOW);
  }
  bar(T, 'wireDark', [0.4, 3.34, 0], [-2.6, 5.56, 0], 0.05, NO_SHADOW);
  push(T, 'wireDark', new THREE.BoxGeometry(0.1, 0.05, 1.1), { pos: [-2.6, 5.58, 0], ...NO_SHADOW });
}

const goods = {
  handcart(b) {
    const { vis, cyl, bar } = b;
    vis(T, 'warmWood', -0.85, 0.72, -0.62, 0.95, 0.82, 0.62, { boxUvScale: 0.9 });
    for (const s of [-1, 1]) {
      vis(T, 'warmWood', -0.85, 0.82, side(s, 0.56, 0.62)[0], 0.95, 1.06, side(s, 0.56, 0.62)[1], { boxUvScale: 0.9 });
      b.push(T, 'girderDark', new THREE.TorusGeometry(0.48, 0.045, 6, 20), { pos: [0.1, 0.5, s * 0.74] });
      for (let i = 0; i < 4; i++) bar(T, 'warmWood', [0.1 + Math.cos(i * 0.785) * 0.46, 0.5 + Math.sin(i * 0.785) * 0.46, s * 0.74], [0.1 - Math.cos(i * 0.785) * 0.46, 0.5 - Math.sin(i * 0.785) * 0.46, s * 0.74], 0.045, NO_SHADOW);
      bar(T, 'warmWood', [-0.8, 0.78, s * 0.5], [-1.6, 0.9, s * 0.42], 0.06);
    }
    cyl(T, 'warmWood', -1.58, 0.9, 0, 0.03, 0.03, 0.9, 8, { rot: [Math.PI / 2, 0, 0] });
    for (const [x, y, z, w, m] of [[-0.4, 0.84, -0.2, 0.62, 'ivory'], [0.42, 0.84, 0.14, 0.7, 'warmWood'], [0.1, 1.4, -0.02, 0.46, 'girderRed']]) vis(T, m, x - w / 2, y, z - w / 2, x + w / 2, y + w * 0.8, z + w / 2, { bevel: 0.03, boxUvScale: 1.2 });
    // More of the load has come off beside it, right across the lane.
    for (const [x, z, w] of [[0.3, -1.12, 0.6], [-0.3, 1.18, 0.56]]) vis(T, 'warmWood', x - w / 2, 0, z - w / 2, x + w / 2, w, z + w / 2, { bevel: 0.03, boxUvScale: 1.2 });
  },
  parcelVan(b) {
    const { vis, cyl } = b;
    vis(T, 'girderDark', -2.1, 0.34, -0.86, 2.1, 0.62, 0.86);
    vis(T, 'tramGreen', -2.2, 0.6, -1.06, 0.7, 2.36, 1.06, { bevel: 0.12, segments: 3, boxUvScale: 0.5 });
    vis(T, 'ivory', -2.24, 2.32, -1.1, 0.95, 2.42, 1.1, { bevel: 0.05 });
    vis(T, 'tramGreen', 0.6, 0.6, -0.98, 1.36, 1.42, 0.98, { bevel: 0.08 });
    vis(T, 'tramGreen', 1.3, 0.6, -0.72, 2.16, 1.3, 0.72, { bevel: 0.12, segments: 3 });
    vis(T, 'darkGlass', 0.66, 1.46, -0.92, 0.74, 2.2, 0.92, NO_SHADOW);
    vis(T, 'brass', 2.14, 0.66, -0.5, 2.2, 1.24, 0.5, NO_SHADOW);
    for (const s of [-1, 1]) {
      vis(T, 'brass', -2.0, 1.3, side(s, 1.05, 1.075)[0], 0.5, 1.84, side(s, 1.05, 1.075)[1], NO_SHADOW);
      vis(T, 'tramGreen', -1.94, 1.35, side(s, 1.06, 1.085)[0], 0.44, 1.79, side(s, 1.06, 1.085)[1], NO_SHADOW);
      for (const x of [-1.35, 1.35]) {
        cyl(T, 'wireDark', x, 0.44, s * 0.94, 0.44, 0.44, 0.2, 18, { rot: [Math.PI / 2, 0, 0] });
        cyl(T, 'brass', x, 0.44, s * 1.05, 0.2, 0.2, 0.03, 14, { rot: [Math.PI / 2, 0, 0], ...NO_SHADOW });
        vis(T, 'girderDark', x - 0.6, 0.84, side(s, 0.8, 1.14)[0], x + 0.6, 0.9, side(s, 0.8, 1.14)[1], NO_SHADOW);
      }
      cyl(T, 'lanternGlow', 2.16, 1.0, s * 0.66, 0.13, 0.13, 0.12, 14, { rot: [0, 0, Math.PI / 2], ...GHOST });
      cyl(T, 'tailGlow', -2.22, 0.86, s * 0.86, 0.07, 0.07, 0.04, 10, { rot: [0, 0, Math.PI / 2], ...GHOST });
    }
    for (const [x, z, w] of [[-1.7, 1.28, 0.5], [0.2, -1.3, 0.44]]) vis(T, 'warmWood', x - w / 2, 0, z - w / 2, x + w / 2, w, z + w / 2, { bevel: 0.03, boxUvScale: 1.2 });
  },
};

/** The barrier across the deck in front of anything that shuts it, facing west: boards, lanterns, a red flag. */
function barrier(b, x) {
  const { vis, bar, cyl } = b;
  for (const z of [-5.6, -2.8, 0, 2.8, 5.6]) {
    for (const s of [-0.4, 0.4]) bar(T, 'warmWood', [x + s, 0, z], [x, 1.12, z], 0.09);
    if (z < 5) {
      vis(T, 'ivory', x - 0.04, 0.72, z, x + 0.04, 1.0, z + 2.8, { boxUvScale: 0.8 });
      for (let k = 0; k < 4; k++) vis(T, 'tramMaroon', x - 0.055, 0.72, z + k * 0.7 + 0.1, x + 0.055, 1.0, z + k * 0.7 + 0.42, NO_SHADOW);
    }
  }
  for (const z of [-4.2, 0, 4.2]) {
    cyl(T, 'girderDark', x - 0.05, 1.14, z, 0.1, 0.12, 0.06, 10, NO_SHADOW);
    cyl(T, 'tailGlow', x - 0.05, 1.26, z, 0.08, 0.08, 0.2, 10, GHOST);
  }
}

/** A track gang's crane wagon with lifted setts, rails and tools, x0 to x0 + 12. */
function works(b, x0, rand) {
  const { vis, cyl, bar, push } = b;
  barrier(b, x0 + 0.5);
  vis(T, 'girderDark', x0 + 3.0, 0.5, -3.4, x0 + 9.8, 0.95, -0.6, { boxUvScale: 0.5 });
  for (const x of [4.0, 5.2, 7.6, 8.8]) for (const z of [-3.2, -0.9]) cyl(T, 'wireDark', x0 + x, 0.4, z, 0.4, 0.4, 0.14, 14, { rot: [Math.PI / 2, 0, 0] });
  vis(T, 'girderRed', x0 + 3.4, 0.95, -3.2, x0 + 6.2, 3.1, -0.8, { bevel: 0.08, boxUvScale: 0.5 });
  vis(T, 'darkGlass', x0 + 3.36, 1.9, -2.9, x0 + 3.42, 2.7, -1.1, NO_SHADOW);
  vis(T, 'girderDark', x0 + 3.2, 3.1, -3.4, x0 + 6.4, 3.2, -0.6);
  cyl(T, 'girderDark', x0 + 7.4, 1.5, -2, 0.7, 0.8, 1.1, 16);
  const [tip, foot] = [[x0 + 8.6, 7.2, 3.2], [x0 + 7.4, 1.9, -2]];
  for (const [dx, dz] of [[-0.25, 0], [0.25, 0]]) bar(T, 'girderRed', [foot[0] + dx, foot[1], foot[2] + dz], [tip[0] + dx * 0.4, tip[1], tip[2] + dz], 0.16);
  for (let i = 1; i < 8; i++) {
    const at = (k) => foot.map((v, j) => v + (tip[j] - v) * k);
    const [p, q] = [at(i / 8), at((i + 0.8) / 8)];
    bar(T, 'girderRed', [p[0] - 0.22, p[1], p[2]], [q[0] + 0.2, q[1], q[2]], 0.06, NO_SHADOW);
  }
  bar(T, 'wireDark', tip, [tip[0], 2.6, tip[2]], 0.04, NO_SHADOW);
  for (let i = 0; i < 5; i++) vis(T, 'chrome', x0 + 4, 2.3 + (i % 2) * 0.12, tip[2] - 0.4 + i * 0.16, x0 + 11.4, 2.4 + (i % 2) * 0.12, tip[2] - 0.3 + i * 0.16);
  vis(T, 'planterSoil', x0 + 2.4, 0.01, 1.4, x0 + 10.6, 0.03, 5.8, FLAT);
  for (let i = 0; i < 34; i++) push(T, 'setts', new THREE.BoxGeometry(0.26, 0.16, 0.18), { pos: [x0 + 2 + rand() * 9, 0.08 + rand() * 0.34, 5.6 + rand() * 1.1], rot: [rand(), rand() * 3, rand()], boxUvScale: 0.42 });
  for (const [x, z] of [[2.2, 2.2], [10.4, 2.8]]) {
    cyl(T, 'girderDark', x0 + x, 0.36, z, 0.3, 0.24, 0.6, 12);
    cyl(T, 'emberGlow', x0 + x, 0.67, z, 0.26, 0.26, 0.04, 12, GHOST);
  }
  vis(T, 'warmWood', x0 + 8.4, 0, 0.2, x0 + 11, 0.9, 1.3, { bevel: 0.03, boxUvScale: 0.9 });
  barrier(b, x0 + 11.4);
}

/** The bascule leaf standing up over the open lift span, its counterweight, wheels and barrier. x 2846 to 2874. */
function raisedLeaf(b, x0, x1) {
  const { vis, bar, push } = b;
  barrier(b, x0 + 0.5);
  vis(T, 'paleStone', x0 + 5, 0, -6.6, x0 + 20, 1.3, 6.6, { bevel: 0.1, boxUvScale: 0.4 });
  for (const s of [-1, 1]) {
    const z = s * 5.2;
    push(T, 'girderRed', new THREE.TorusGeometry(2.7, 0.34, 8, 36), { pos: [x0 + 17, 3.2, z], boxUvScale: 0.5 });
    for (let i = 0; i < 6; i++) {
      const a = i * 0.524;
      bar(T, 'girderRed', [x0 + 17 - Math.cos(a) * 2.6, 3.2 - Math.sin(a) * 2.6, z], [x0 + 17 + Math.cos(a) * 2.6, 3.2 + Math.sin(a) * 2.6, z], 0.16);
    }
    push(T, 'girderDark', new THREE.CylinderGeometry(0.7, 0.7, 0.7, 18), { pos: [x0 + 12.6, 2.2, z], rot: [Math.PI / 2, 0, 0] });
    vis(T, 'girderGreen', x0 + 9.5, 1.3, z - 0.4, x0 + 24, 1.9, z + 0.4, { boxUvScale: 0.42 });
  }
  vis(T, 'girderDark', x0 + 20, 1.0, -6, x0 + 25, 5.6, 6, { bevel: 0.12, boxUvScale: 0.42 }); // counterweight
  // The leaf itself, 26 m of deck on end, seen from below: girders, cross beams, bracing.
  const x = x1 - 1.6;
  vis(T, 'girderDark', x - 0.1, 0.4, -7, x + 0.3, 26, 7, { boxUvScale: 0.42 });
  for (const z of [-6.7, -2.3, 2.3, 6.7]) vis(T, 'girderGreen', x - 1.2, 0.4, z - 0.22, x - 0.1, 26, z + 0.22, { boxUvScale: 0.42 });
  for (let y = 2.4; y < 26; y += 3.3) {
    vis(T, 'girderGreen', x - 0.8, y, -7, x - 0.1, y + 0.4, 7, { boxUvScale: 0.42 });
    for (const z of [-6.7, -2.3, 2.3]) bar(T, 'girderGreen', [x - 0.6, y, z], [x - 0.6, y + 3.3, z + 4.4], 0.18, NO_SHADOW);
  }
  for (const z of [-6.4, 6.4]) b.cyl(T, 'tailGlow', x, 26.4, z, 0.2, 0.2, 0.4, 12, GHOST);
}

/** A pair of stone towers with a crown of iron between them, over the road at x (from the origin). */
function tower(b, x) {
  const { vis, bar, cyl } = b;
  const cx = X(x);
  for (const s of [-1, 1]) {
    const z = s * 11.4;
    const block = (w, d, y0, y1, mat = 'sandstone', o = {}) => vis(T, mat, cx - w, y0, z - d, cx + w, y1, z + d, { boxUvScale: 0.22, ...o });
    block(3.4, 3.2, SEA_Y - 1, -2, 'sandstone', FAR);
    block(2.8, 2.6, -2, 15);
    for (const y of [0.6, 7.4, 14.4]) block(3.05, 2.85, y, y + 0.6, 'paleStone', { bevel: 0.08 });
    block(2.4, 2.2, 15, 22);
    block(2.7, 2.5, 21.4, 22.2, 'paleStone', { bevel: 0.08 });
    cyl(T, 'slate', cx, 25.2, z, 0.1, 3.1, 6, 4, { rot: [0, Math.PI / 4, 0] });
    cyl(T, 'brass', cx, 28.6, z, 0.03, 0.1, 1.4, 8, NO_SHADOW);
    for (const e of [-1, 1]) for (const y of [3, 9.6, 16.8]) {
      vis(T, 'darkGlass', cx + e * (y > 15 ? 2.4 : 2.8) - 0.03, y, z - 0.5, cx + e * (y > 15 ? 2.4 : 2.8) + 0.03, y + 2.6, z + 0.5, NO_SHADOW);
      vis(T, 'paleStone', cx + e * (y > 15 ? 2.42 : 2.82) - 0.06, y + 2.6, z - 0.7, cx + e * (y > 15 ? 2.42 : 2.82) + 0.06, y + 2.9, z + 0.7, NO_SHADOW);
    }
    vis(T, 'windowLit', cx - 2.86, 9.7, z - 0.42, cx - 2.83, 12.0, z + 0.42, GHOST);
  }
  for (const dx of [-1.2, 1.2]) {
    for (const y of [12.4, 15.6]) vis(T, 'girderGreen', cx + dx - 0.2, y, -9, cx + dx + 0.2, y + 0.5, 9, { boxUvScale: 0.42 });
    for (let z = -8.8; z < 8.6; z += 2.2) bar(T, 'girderGreen', [cx + dx, 12.6, z], [cx + dx, 15.8, z + 2.2], 0.14, NO_SHADOW);
  }
}

/** The main chains: a sagging line of links on each side, with hangers down to the deck. */
function chains(b, from, to, y0, y1, low) {
  const steps = 14;
  for (const s of [-1, 1]) {
    let last = null;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const y = y0 + (y1 - y0) * k - Math.sin(Math.PI * k) * low;
      const p = [X(from + (to - from) * k), y, s * 9.4];
      if (last) b.bar(T, 'girderDark', last, p, [0.42, 0.3]);
      const seen = s < 0 && p[0] > X(3026) && p[0] < X(3046); // the ending's camera stands there
      if (i > 0 && i < steps && y > 0 && !seen) b.vis(T, 'girderDark', p[0] - 0.05, -0.8, p[2] - 0.05, p[0] + 0.05, y, p[2] + 0.05, NO_SHADOW);
      last = p;
    }
  }
}

/** A house of the town: front on z = 0, `w` wide along x from the middle, going back to +z; street level at y = 0. */
function house(b, { w, floors, wall, roof, gable = 'hip', shop = false, lit = [] }) {
  const { vis, push, cyl } = b;
  const h = 3.4 * floors + 1;
  const o = { ...FAR };
  vis(T, wall, -w / 2, 0, 0, w / 2, h, 11, o);
  vis(T, 'paleStone', -w / 2 - 0.2, h - 0.5, -0.35, w / 2 + 0.2, h, 11.2, o);
  vis(T, 'paleStone', -w / 2 - 0.05, 3.6, -0.14, w / 2 + 0.05, 3.95, 0, o);
  const cols = Math.max(2, Math.round(w / 3));
  for (let f = 0; f < floors; f++) {
    const y = 0.9 + f * 3.4 + (f ? 0.5 : 0);
    for (let c = 0; c < cols; c++) {
      const x = -w / 2 + (w * (c + 0.5)) / cols;
      const on = lit.includes(f * cols + c);
      vis(T, on ? 'windowLit' : 'darkGlass', x - 0.55, y, -0.05, x + 0.55, y + 1.9, 0.02, GHOST);
      vis(T, 'paleStone', x - 0.75, y - 0.18, -0.2, x + 0.75, y, 0, o);
      vis(T, 'paleStone', x - 0.7, y + 1.9, -0.12, x + 0.7, y + 2.12, 0, o);
      vis(T, 'ivory', x - 0.03, y, -0.08, x + 0.03, y + 1.9, -0.04, o);
      if (f > 0 && (c + f) % 3 === 0) for (const s of [-1, 1]) vis(T, 'tramGreen', x + s * 0.86 - 0.24, y, -0.09, x + s * 0.86 + 0.24, y + 1.9, 0, o);
    }
  }
  if (shop) vis(T, 'awningCream', -w * 0.4, 2.7, -1.5, w * 0.4, 2.85, 0, o);
  if (gable === 'hip') push(T, roof, new THREE.CylinderGeometry(0.35, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4), { ...o, pos: [0, h + 1.7, 5.5], scale: [w + 1, 3.4, 12] });
  else if (gable === 'step') {
    for (let i = 0; i < 4; i++) vis(T, wall, -w / 2 + i * w * 0.11, h, 0, w / 2 - i * w * 0.11, h + 1.1 * (i + 1), 0.6, o);
    push(T, roof, new THREE.CylinderGeometry(0.02, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4), { ...o, pos: [0, h + 2, 5.9], scale: [w * 1.35, 4, 11] });
  } else {
    vis(T, roof, -w / 2 - 0.1, h, 0.4, w / 2 + 0.1, h + 0.5, 11, o);
    vis(T, wall, -w * 0.18, h, 2.4, w * 0.18, h + 3.2, 7, o);
    cyl(T, 'slate', 0, h + 4.4, 4.7, 0.1, w * 0.3, 2.4, 4, { ...o, rot: [0, Math.PI / 4, 0] });
  }
  for (const [x, z] of [[-w * 0.33, 3.4], [w * 0.36, 7.4]]) {
    vis(T, 'girderRed', x - 0.45, h, z - 0.35, x + 0.45, h + 4.4, z + 0.35, o);
    for (const dx of [-0.2, 0.2]) cyl(T, 'roofTile', x + dx, h + 4.7, z, 0.1, 0.13, 0.6, 6, o);
  }
}
const HOUSES = [
  { w: 12, floors: 6, wall: 'stucco', roof: 'slate', gable: 'hip', lit: [9, 14, 18] },
  { w: 9, floors: 7, wall: 'stuccoRose', roof: 'roofTile', gable: 'step', lit: [7, 13] },
  { w: 15, floors: 6, wall: 'girderRed', roof: 'slate', gable: 'flat', lit: [11, 17, 22, 26] },
  { w: 11, floors: 7, wall: 'stuccoBlue', roof: 'slate', gable: 'hip', lit: [6, 15, 20] },
  { w: 13, floors: 5, wall: 'sandstone', roof: 'roofTile', gable: 'hip', shop: true, lit: [8, 10, 16] },
];

/** A working boat at anchor, sail furled, or a harbour ferry. On the water at y = 0. */
const BOATS = [
  (b) => {
    b.push(T, 'girderDark', new THREE.CylinderGeometry(1, 0.7, 1, 14).scale(4.6, 1.2, 1.5), { ...FAR, pos: [0, 0.4, 0] });
    b.vis(T, 'warmWood', -3.6, 0.95, -1.2, 3.6, 1.1, 1.2, FAR);
    b.vis(T, 'ivory', -2.6, 1.0, -0.8, -0.6, 2.4, 0.8, FAR);
    b.cyl(T, 'warmWood', 0.8, 5.4, 0, 0.07, 0.12, 9, 6, FAR);
    b.push(T, 'awningCream', new THREE.CylinderGeometry(0.02, 1.9, 7.2, 3, 1).scale(1, 1, 0.06), { ...FAR, pos: [2.1, 5.4, 0] });
    b.bar(T, 'roofTile', [0.8, 2.6, 0], [-2.8, 3.4, 0], 0.3, FAR);
  },
  (b) => {
    b.push(T, 'tramGreen', new THREE.CylinderGeometry(2.9, 2.3, 2.2, 18).scale(4.2, 1, 1), { ...FAR, pos: [0, 0.7, 0] });
    b.vis(T, 'ivory', -8, 1.8, -2.1, 7, 4.2, 2.1, FAR);
    b.vis(T, 'windowLit', -7.6, 3.0, -2.15, 6.6, 3.7, 2.15, GHOST);
    b.vis(T, 'ivory', -4.4, 4.2, -1.7, 4.6, 6.1, 1.7, FAR);
    b.vis(T, 'darkGlass', -4.2, 5.0, -1.75, 4.4, 5.7, 1.75, FAR);
    b.cyl(T, 'tramMaroon', -1.4, 7.6, 0, 0.7, 0.8, 3, 12, FAR);
  },
];

/** The stop's shelter, on brackets outside the parapet, and the woman with the notebook who waits there. */
function shelter(b) {
  const { vis, cyl, bar, push } = b;
  vis(T, 'warmWood', -4, -0.35, -2.0, 4, -0.2, 1.5, { boxUvScale: 0.6 });
  for (const x of [-3.4, 0, 3.4]) {
    cyl(T, 'girderGreen', x, 1.2, 1.1, 0.06, 0.08, 3.0, 8);
    bar(T, 'girderGreen', [x, 2.1, 1.1], [x, 2.85, -0.9], 0.06, NO_SHADOW);
    bar(T, 'girderGreen', [x, -1.6, -1.9], [x, -0.4, 1.4], 0.12, NO_SHADOW);
  }
  push(T, 'tramGreen', new THREE.BoxGeometry(7.8, 0.1, 2.9), { pos: [0, 2.86, 0], rot: [0.1, 0, 0] });
  vis(T, 'brass', -3.9, 2.62, -1.46, 3.9, 2.72, -1.4, NO_SHADOW);
  vis(T, 'warmWood', -2.6, 0.24, 0.5, 1.2, 0.32, 1.0);
  vis(T, 'glassPane', -3.4, 0.2, 1.1, 3.4, 2.2, 1.14, GHOST);
  for (const x of [-2, 2]) push(T, 'lanternGlow', new THREE.SphereGeometry(0.12, 10, 8), { pos: [x, 2.5, -0.2], ...GHOST });
  // Ines: a long coat, a scarf, dark hair up, a notebook held open.
  const at = [2.1, -0.2, -0.7];
  const part = (mat, geo, x, y, z, rot = [0, 0, 0]) => push(T, mat, geo, { pos: [at[0] + x, at[1] + y, at[2] + z], rot });
  part('coat', new THREE.CylinderGeometry(0.17, 0.27, 0.95, 12), 0, 0.72, 0);
  part('coat', new THREE.CylinderGeometry(0.15, 0.18, 0.46, 12), 0, 1.36, 0);
  part('wireDark', new THREE.CylinderGeometry(0.09, 0.08, 0.3, 8), 0, 0.12, 0);
  part('girderRed', new THREE.TorusGeometry(0.1, 0.05, 8, 14), 0, 1.56, 0, [Math.PI / 2, 0, 0]);
  part('stuccoRose', new THREE.SphereGeometry(0.105, 12, 10), 0, 1.7, -0.01);
  part('wireDark', new THREE.SphereGeometry(0.115, 12, 10), 0, 1.735, 0.03);
  part('wireDark', new THREE.SphereGeometry(0.06, 8, 8), 0, 1.83, 0.09);
  for (const s of [-1, 1]) part('coat', new THREE.CylinderGeometry(0.05, 0.06, 0.42, 8), s * 0.15, 1.3, -0.12, [0.9, 0, s * -0.25]);
  part('ivory', new THREE.BoxGeometry(0.26, 0.02, 0.18), 0, 1.2, -0.3, [0.5, 0, 0]);
}

const LEAF_COLORS = ['#c98a2a', '#b8651f', '#a8451f', '#8d7a2c', '#d0a13a'];

export function createTramway({ kit, mats, chunk, boards, rand }) {
  const scatters = [];
  const add = (name, build, places, o) => {
    if (!places.length) return null;
    const s = createScatter(prefab(kit, mats, build), places, { name, reach: 15, ...o });
    scatters.push(s);
    return s;
  };
  const every = (from, to, pitch, put) => {
    const out = [];
    for (let x = from; x < to; x += pitch) {
      const m = put(x);
      if (m) out.push(m);
    }
    return out;
  };
  const openLift = (x) => x > 2872 && x < 2905;
  add('viaduct', viaductBay, every(60, BRIDGE_TO, 15, (x) => (openLift(x) || (x > GATE[0] && x < GATE[1]) ? null : placeAt(X(x)))));
  add('mast', mast, every(60, BRIDGE_FROM, 30, (x) => (x > 1695 && x < 1765 ? null : placeAt(X(x)))), { reach: 2 });
  const posts = [];
  for (let n = 1; n * 60 < BRIDGE_TO; n++) for (const [ox, , z] of TRAM_LAMPS) {
    const x = n * 60 + ox;
    if (openLift(x) || x > BRIDGE_TO || (x > 1700 && x < 1752 && z > 0)) continue;
    posts.push(placeAt(X(x), -0.8, x > BRIDGE_FROM ? Math.sign(z) * 7.55 : z));
  }
  add('lamp', lampPost, posts, { reach: 2 });
  add('portal', portal, every(120, BRIDGE_FROM - 30, 60, (x) => (x > 1680 && x < 1780 ? null : placeAt(X(x)))), { reach: 2 });
  add('truss', trussBay, every(BRIDGE_FROM, TRUSS_TO, 15, (x) => (x >= 2835 && x < 2910 ? null : placeAt(X(x)))));
  add('footway', footway, every(BRIDGE_FROM, BRIDGE_TO, 15, (x) => (x >= 2835 && x < 2910 ? null : placeAt(X(x)))));

  for (const kind of ['handcart', 'parcelVan']) {
    const list = OBSTACLES.filter((o) => o.timeline === THEN && o.kind === kind);
    add(kind, goods[kind], list.map((o) => placeAt((o.minX + o.maxX) / 2, 0, LANES[o.lane + 1])), { reach: 3 });
  }
  add('shelter', shelter, SHELTERS.filter((s) => s.x < X(1700) || s.x > X(1770)).map((s) => placeAt(s.x, 0, s.z)), { reach: 5 });

  // --- The town ---
  const homes = HOUSES.map(() => []);
  let last = -1;
  const pick = () => {
    let k = Math.floor(rand() * HOUSES.length);
    if (k === last) k = (k + 1) % HOUSES.length;
    last = k;
    return k;
  };
  const row = (from, to, z, y, s, jitter) => {
    for (let x = from; x < to; ) {
      const k = pick();
      const w = HOUSES[k].w;
      homes[k].push(placeAt(X(x + w / 2), y + rand() * jitter, s * (z + rand() * 1.2), s > 0 ? 0 : Math.PI));
      x += w + (rand() < 0.16 ? 7 : 0.4);
    }
  };
  row(70, 1684, 13.6, STREET_Y - 4, 1, 3.5);
  row(1780, TOWN_TO, 13.6, STREET_Y - 4, 1, 3.5);
  row(70, TOWN_TO, 34, STREET_Y + 1, 1, 6);
  row(76, TOWN_TO - 20, 15, STREET_Y - 13, -1, 3);
  row(90, TOWN_TO - 40, 31, STREET_Y - 15.5, -1, 3);
  HOUSES.forEach((h, k) => add(`house-${k}`, (b) => house(b, h), homes[k].sort((a, c) => a.elements[12] - c.elements[12]), { reach: 9 }));

  // Boats in the roads, thick near the bridge.
  const boats = [[], []];
  for (let x = 100; x < 3160; x += 17 + rand() * 22) {
    const past = X(x) > SHORE_X;
    const s = past && rand() < 0.55 ? 1 : -1;
    boats[rand() < 0.75 ? 0 : 1].push(placeAt(X(x), SEA_Y + 0.1, s * ((past ? 26 : 58) + rand() * 84), rand() * 6.28));
  }
  BOATS.forEach((build, k) => add(`boat-${k}`, build, boats[k], { reach: 9 }));

  // --- Trees in the streets below, their crowns at the parapet. One set of cards, coloured one by one. ---
  const cluster = createFoliageClusterGeometry();
  const leaves = [];
  const tints = [];
  const trunks = [];
  const c = new THREE.Color();
  for (let x = 66; x < TOWN_TO; x += 6.5 + rand() * 7) {
    for (const s of [-1, 1]) {
      if (rand() < 0.35 || (s > 0 && x > GATE[0] - 6 && x < GATE[1] + 4)) continue;
      const z = s * (10.6 + rand() * 1.8);
      const top = -1.6 + rand() * 3.4;
      trunks.push(placeAt(X(x), STREET_Y, z, rand() * 6, 1, (top - STREET_Y) / 12));
      for (let i = 0; i < 4; i++) {
        c.set(LEAF_COLORS[Math.floor(rand() * LEAF_COLORS.length)]);
        tints.push(c.r, c.g, c.b);
        leaves.push(placeAt(X(x) + (rand() - 0.5) * 2.8, top - rand() * 2.4, z + s * rand() * 1.4, rand() * 6.28, 2.1 + rand() * 1.1));
      }
    }
  }
  const order = leaves.map((m, i) => i).sort((a, b) => leaves[a].elements[12] - leaves[b].elements[12]);
  scatters.push(createScatter(
    [{ geometry: cluster, material: mats.foliageCard, layer: 1 << T, castShadow: false, receiveShadow: false }],
    order.map((i) => leaves[i]),
    { name: 'leaves', reach: 4, colors: Float32Array.from(order.flatMap((i) => tints.slice(i * 3, i * 3 + 3))) }
  ));
  add('trunk', (b) => b.cyl(T, 'treeBark', 0, 6, 0, 0.12, 0.26, 12, 7, FAR), trunks.sort((a, b) => a.elements[12] - b.elements[12]), { reach: 2 });

  // --- What shuts the road, and the signals that say so ---
  const warn = new Map();
  const parked = []; // trams that stand broadside: { x, z, yaw }
  const signals = [];
  for (const h of BLOCKS.filter((k) => k.timeline === THEN)) {
    const x = h.minX - ORIGIN_X;
    const ch = chunk(`then-${h.id}`, x - 86, h.maxX - ORIGIN_X + 14);
    const lamps = ch.lampGroup();
    for (const d of [82, 40]) {
      signals.push(placeAt(X(x - d)));
      for (const s of [-1, 1]) lamps.b.cyl(T, 'signalIdle', X(x - d) - 0.2, 4.62, s * 7.5, 0.24, 0.24, 0.1, 16, { rot: [0, 0, Math.PI / 2], ...GHOST });
    }
    if (h.kind === 'crossTram') {
      barrier(ch.b, h.minX + 0.5);
      barrier(ch.b, h.maxX - 0.5);
      parked.push({ x: h.minX + 3.2, z: 0.2, yaw: Math.PI / 2 }, { x: h.maxX - 3.2, z: -0.2, yaw: -Math.PI / 2 });
      boards.add(ch.group, ['LINE CLOSED', 'MERROW HARBOUR TRAMWAY'], 3.2, h.minX + 0.4, 1.9, 0, -Math.PI / 2, { bg: '#7e2419', fg: '#f6e6c4', accent: '#e0b464', serif: true });
    } else if (h.kind === 'works') works(ch.b, h.minX, rand);
    else raisedLeaf(ch.b, h.minX, h.maxX);
    warn.set(h.id, lamps.meshes);
  }
  add('signal', (b) => {
    for (const s of [-1, 1]) {
      b.cyl(T, 'ivory', 0, 2.6, s * 7.86, 0.07, 0.11, 5.4, 10);
      b.vis(T, 'girderDark', -0.16, 4.26, side(s, 7.2, 7.8)[0], 0.12, 4.98, side(s, 7.2, 7.8)[1], { bevel: 0.05 });
      b.bar(T, 'tramMaroon', [0, 5.24, s * 7.86], [0, 5.5, s * 6.5], [0.22, 0.05], NO_SHADOW);
    }
  }, signals.sort((a, b) => a.elements[12] - b.elements[12]), { reach: 1 });

  // --- The Harbour Bridge ---
  for (const x of [2838, 2912]) tower(chunk(`tower-${x}`, x - 6, x + 6).b, x);
  const crown = chunk('bridge-chains', 2700, 3200);
  chains(crown.b, 2752, 2838, 2, 21, 3);
  chains(crown.b, 2912, 3108, 21, 21, 15);
  tower(chunk('tower-3108', 3102, 3114).b, 3108);
  // Under the bridge: stone piers in the water.
  for (const x of [2790, 2975, 3040]) crown.b.vis(T, 'sandstone', X(x) - 3, SEA_Y - 1, -9, X(x) + 3, -2.4, 9, FAR);
  // The far side: a quay with warehouses, a light at the end of the mole.
  crown.b.vis(T, 'sandstone', X(3150), SEA_Y - 1, 30, X(3260), STREET_Y, 190, FAR);
  crown.b.vis(T, 'paleStone', X(2990), SEA_Y - 1, -96, X(3120), SEA_Y + 2.4, -91, FAR);
  crown.b.cyl(T, 'ivory', X(2994), SEA_Y + 9, -93.5, 1.4, 2.2, 14, 16, FAR);
  crown.b.cyl(T, 'tramMaroon', X(2994), SEA_Y + 9, -93.5, 1.72, 1.92, 3, 16, FAR);
  crown.b.cyl(T, 'headGlow', X(2994), SEA_Y + 16.8, -93.5, 0.9, 0.9, 1.6, 12, GHOST);
  crown.b.cyl(T, 'slate', X(2994), SEA_Y + 18.4, -93.5, 0.1, 1.4, 1.6, 12, FAR);

  // --- Ground: the streets, the quay, and the shore under the bridge ---
  const land = chunk('land', -400, 4000);
  const [w0, w1] = [ORIGIN_X - 260, SHORE_X];
  land.b.vis(T, 'setts', w0, STREET_Y - 1, 7, w1, STREET_Y, 200, { ...FAR, boxUvScale: 0.2 });
  land.b.vis(T, 'setts', w0, STREET_Y - 1, -46, w1, STREET_Y, 7, { ...FAR, boxUvScale: 0.2 });
  land.b.vis(T, 'sandstone', w0, SEA_Y - 1, -46.8, w1 + 0.8, STREET_Y + 0.4, -46, FAR);
  land.b.vis(T, 'sandstone', w1, SEA_Y - 1, -46.8, w1 + 0.8, STREET_Y + 0.4, 200, FAR);

  // --- Trams: the ones that run are placed by the mission each frame, the ones across the road stand still ---
  const parts = prefab(kit, mats, tramCar);
  const trams = createTrams(parts, parked);
  return { scatters, warn, trams };
}

const _m = new THREE.Matrix4();
/** All trams of 2411 in one instanced draw per material, the near ones only. */
function createTrams(parts, parked) {
  const most = parked.length + TRAFFIC.length;
  const meshes = parts.map((p, i) => {
    const mesh = new THREE.InstancedMesh(p.geometry, p.material, most);
    mesh.name = `l6-tram-${i}`;
    mesh.layers.mask = p.layer;
    mesh.castShadow = p.castShadow;
    mesh.receiveShadow = p.receiveShadow;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return mesh;
  });
  const still = parked.map((p) => placeAt(p.x, 0, p.z, p.yaw));
  const cars = TRAFFIC.map((c) => ({ x: c.x0, matrix: placeAt(c.x0, 0, c.z, c.speed > 0 ? 0 : Math.PI) }));
  let warming = false;
  function update(x) {
    let n = 0;
    const put = (m) => {
      const at = m.elements[12];
      if (!(warming && n === 0) && (at < x - 100 || at > x + 190)) return;
      for (const mesh of meshes) m.toArray(mesh.instanceMatrix.array, n * 16);
      n += 1;
    };
    for (const m of still) put(m);
    for (const c of cars) put(c.matrix);
    for (const mesh of meshes) {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    meshes,
    update,
    /** `list` in the order of TRAFFIC: { x, moving }. A car on the move rocks a little. */
    set(list, t) {
      for (let i = 0; i < cars.length && i < list.length; i++) {
        const c = cars[i];
        c.x = list[i].x;
        _m.makeRotationX(list[i].moving ? Math.sin(t * 5.1 + i) * 0.006 : 0);
        c.matrix.makeRotationY(TRAFFIC[i].speed > 0 ? 0 : Math.PI).multiply(_m);
        c.matrix.setPosition(c.x, 0, TRAFFIC[i].z);
      }
    },
    setWarming(v) {
      warming = v;
    },
    dispose() {
      for (const m of meshes) {
        m.geometry.dispose();
        m.dispose();
      }
    },
  };
}
