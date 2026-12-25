/**
 * Halden R-6 rail rifle: an electromagnetic accelerator in anodised gunmetal and carbon. Modelled in code
 * in the SMG's own space (cm, +Z muzzle, +Y up, +X screen left), so the authored hands, magazine and bolt
 * clips fit it: the grip and foregrip sit where the hands already close, the power cell rides the SMG's
 * magazine node and the cocking lever its bolt node. The same parts, in level materials, lie in the case.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRifleMaps } from './railRifleMaps.js';

/** Bore height matches the SMG's; the sight shares its sight line, so ADS needs no pose of its own. */
export const RAIL_MUZZLE = Object.freeze([0, 7.9, 64]);
export const RAIL_EJECT = Object.freeze([-2.8, 9.4, 12]);
export const RAIL_SIGHT_Y = 15.17;
/** Reload clips run slower than the SMG's: the cell is heavy. */
export const RAIL_RELOAD_SCALE = Object.freeze({ reload_tac: 0.8, reload_empty: 0.85 });
const CLIP_NODE = new THREE.Vector3(0, -5.31, 18.12); // rest position of the magazine node
const BOLT_NODE = new THREE.Vector3(0, 11.32, 31.89);
export const SHROUD_TRAVEL = 5.5; // cm the heat shroud slides forward to vent
const BORE_Y = 7.9;
const UV_SCALE = 0.075; // tiles per cm
/** Parts that keep the UVs they were made with. */
const OWN_UV = new Set(['reticle', 'mark']);

/** World-size box UVs, so one small wear texture covers every part at the same scale. */
function boxUv(geo, scale = UV_SCALE) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getZ(i), p.getX(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u * scale;
    uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Vertex tint: bevels rub through to bright metal, undersides and recesses keep their grime. */
function wearColors(geo, edge) {
  const n = geo.attributes.normal;
  const color = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const bevel = 1 - THREE.MathUtils.smoothstep(Math.max(ax, ay, az), 0.8, 0.985);
    const v = (0.86 + 0.14 * n.getY(i)) * (1 + bevel * edge);
    color.set([v, v, v], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geo;
}

/**
 * Merged geometry per moving node and material: { body, shroud, cell, lever } each { material: geometry }.
 * Materials: steel (gunmetal), carbon (weave), titan (bare trim), rail, grip (stipple), coil (the plasma
 * glow), glass, reticle and mark (stencil).
 */
export function buildRailRifleGeometry() {
  const parts = {};
  let node = 'body';
  const put = (mat, geo, edge = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    ((parts[node] ??= {})[mat] ??= []).push(wearColors(g, edge));
  };
  const place = (geo, x, y, z, rot) => {
    if (rot) geo.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
    return geo.translate(x, y, z);
  };
  const box = (mat, x0, y0, z0, x1, y1, z1, { bevel = 0.15, rot = null } = {}) => {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const r = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3);
    put(mat, place(r > 0.05 ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, rot), 0.5);
  };
  const outline = (points, holes = []) => {
    const shape = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)));
    for (const h of holes) shape.holes.push(new THREE.Path(h.map(([a, b]) => new THREE.Vector2(a, b))));
    return shape;
  };
  const extrude = (shape, depth, bevel) => {
    const b = Math.min(bevel, depth * 0.4);
    return new THREE.ExtrudeGeometry(shape, {
      depth: depth - 2 * b, steps: 1, curveSegments: 6, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1,
    }).translate(0, 0, b);
  };
  /** A machined plate: its side profile in [z, y], cut from x0 to x1, edges chamfered. */
  const slab = (mat, points, x0, x1, { bevel = 0.3, holes = [], edge = 0.7 } = {}) =>
    put(mat, extrude(outline(points, holes), x1 - x0, bevel).rotateY(-Math.PI / 2).translate(x1, 0, 0), edge);
  /** An extrusion along the gun: its cross section in [x, y], from z0 to z1. */
  const beam = (mat, points, z0, z1, { bevel = 0.2, holes = [], edge = 0.7 } = {}) =>
    put(mat, extrude(outline(points, holes), z1 - z0, bevel).translate(0, 0, z0), edge);
  const mirror = (points) => [...points, ...points.map(([x, y]) => [-x, y]).reverse()];
  /** A cylinder along Z. */
  const rod = (mat, x, y, z0, z1, r, seg = 18, r1 = r) => put(mat, place(new THREE.CylinderGeometry(r1, r, z1 - z0, seg), x, y, (z0 + z1) / 2, [Math.PI / 2, 0, 0]));
  /** A cylinder along X. */
  const pin = (mat, x0, x1, y, z, r, seg = 12) => put(mat, place(new THREE.CylinderGeometry(r, r, x1 - x0, seg), (x0 + x1) / 2, y, z, [0, 0, Math.PI / 2]));
  const hose = (mat, points, r) => put(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 18, r, 7));

  // Receiver: a gunmetal lower, and an upper with broad chamfers.
  slab('steel', [[-7, 3.4], [-5.8, 6.9], [24, 6.9], [25.4, 5.2], [24.2, 3.1], [11.4, 3.1], [9.6, 2.7], [-3.4, 2.7]], -2.15, 2.15);
  beam('steel', mirror([[2.6, 6.4], [2.6, 9.1], [1.5, 11.05]]), -6.6, 20.6, { bevel: 0.45 });
  for (const s of [-1, 1]) {
    // Carbon side plates, cut on the rake, in a titanium lip.
    const plate = (points, mat, t, bevel) => slab(mat, points, s > 0 ? 2.55 : -2.55 - t, s > 0 ? 2.55 + t : -2.55, { bevel });
    plate([[-5.6, 6.6], [-4.2, 9.15], [2.0, 9.15], [3.6, 6.6]], 'carbon', 0.2, 0.08);
    plate([[14.6, 6.6], [16.2, 9.15], [20.2, 9.15], [20.2, 6.6]], 'carbon', 0.2, 0.08);
    // The capacitor bay: a slot with its charge strip well below the lips.
    plate([[4.0, 8.55], [3.4, 9.2], [15.6, 9.2], [15.2, 8.55]], 'titan', 0.42, 0.12);
    plate([[4.9, 6.5], [4.5, 7.15], [14.4, 7.15], [14.0, 6.5]], 'titan', 0.42, 0.12);
    box('grip', s * 2.62 - 0.05, 7.1, 4.4, s * 2.62 + 0.05, 8.6, 15.0, { bevel: 0 });
    box('coil', s * 2.68 - 0.04, 7.66, 5.0, s * 2.68 + 0.04, 8.04, 14.4, { bevel: 0 });
    for (let i = 0; i < 5; i++) box('steel', s * 2.78 - 0.14, 7.1, 6.5 + i * 1.75, s * 2.78 + 0.14, 8.6, 6.78 + i * 1.75, { bevel: 0.04 });
    for (const [y, z] of [[4.9, -3.6], [4.9, 10.6], [4.9, 22.4], [9.75, -3.4]]) pin('titan', s * 2.2 - 0.16, s * 2.2 + 0.16, y, z, 0.36, 6);
    // Shallow machined scallops along the lower.
    for (let i = 0; i < 4; i++) slab('grip', [[13.6 + i * 1.9, 4.0], [14.4 + i * 1.9, 6.0], [15.1 + i * 1.9, 6.0], [14.3 + i * 1.9, 4.0]], s * 2.16 - 0.04, s * 2.16 + 0.04, { bevel: 0, edge: 0 });
  }
  put('mark', new THREE.PlaneGeometry(7.0, 1.0).rotateY(Math.PI / 2).translate(2.19, 4.95, 3.6));

  // Trigger group and grip.
  slab('steel', [[0.8, 3.2], [1.6, 0.6], [3.2, -0.7], [8.0, -0.7], [9.8, 1.0], [10.2, 3.2], [9.3, 3.2], [9.0, 1.4], [7.6, 0.1], [3.6, 0.1], [2.4, 1.0], [1.8, 3.2]], -0.45, 0.45, { bevel: 0.12 });
  slab('titan', [[4.6, 3.4], [5.5, 3.4], [5.4, 2.0], [6.0, 0.7], [5.6, 0.55], [4.7, 1.8]], -0.28, 0.28, { bevel: 0.08 });
  slab('grip', [[-3.9, 3.6], [1.2, 3.6], [0.7, 1.4], [0.0, -0.4], [-0.3, -2.4], [-0.2, -3.6], [-0.8, -5.2], [-0.7, -6.4], [-1.3, -8.5], [-6.0, -8.9], [-5.5, -5.5], [-4.7, -1.4], [-4.9, 0.8], [-5.6, 2.4]], -1.55, 1.55, { bevel: 0.75, edge: 0.15 });
  slab('steel', [[-6.1, -8.7], [-1.2, -8.3], [-1.3, -9.1], [-6.2, -9.5]], -1.5, 1.5, { bevel: 0.2 });

  // Tactical stock: one solid carbon body with a machined window, cheek riser and stippled butt.
  slab('steel', [[-10.5, 4.6], [-9.6, 10.2], [-6, 10.4], [-6, 4.0]], -1.9, 1.9, { bevel: 0.4 });
  slab('carbon', [[-32.6, 0.2], [-32.9, 10.4], [-29, 11.0], [-13, 10.5], [-9.4, 9.9], [-9.4, 4.9], [-17, 3.9], [-24, 2.6], [-28.6, 0.0]], -1.6, 1.6, {
    bevel: 0.45, holes: [[[-28.6, 4.0], [-24.8, 5.2], [-16.8, 6.1], [-15.0, 7.5], [-28.6, 7.5]]],
  });
  beam('grip', mirror([[1.45, 10.2], [1.45, 11.0], [0.8, 11.6]]), -27.5, -12.5, { bevel: 0.35, edge: 0.15 });
  for (const s of [-1, 1]) slab('titan', [[-29.6, 8.4], [-29.6, 8.9], [-12, 8.6], [-11, 8.1]], s * 1.63 - 0.07, s * 1.63 + 0.07, { bevel: 0.05 });
  slab('grip', [[-34.6, 0.0], [-34.9, 5.0], [-34.6, 10.5], [-32.6, 10.6], [-32.3, 0.0]], -1.75, 1.75, { bevel: 0.5, edge: 0.15 });

  // Magazine well, flared, with the feed cable to the accelerator.
  slab('steel', [[12.2, 3.6], [12.8, -0.8], [12.2, -1.9], [23.8, -1.9], [23.3, -0.6], [24.6, 3.6]], -2.55, 2.55, { bevel: 0.4 });
  for (const s of [-1, 1]) {
    slab('carbon', [[14.0, 2.6], [14.2, -0.7], [21.9, -0.7], [22.8, 2.6]], s * 2.6 - 0.1, s * 2.6 + 0.1, { bevel: 0.06 });
    hose('grip', [[s * 1.9, 4.4, 22.5], [s * 2.75, 4.7, 25.4], [s * 2.8, 5.0, 29], [s * 2.3, 5.9, 33.5]], 0.34);
    pin('titan', s * 2.45 - 0.3, s * 2.45 + 0.3, 4.4, 23.4, 0.55, 8);
  }

  // Fore end and angled foregrip, under the authored left hand.
  beam('steel', mirror([[1.2, 2.5], [2.0, 3.5], [2.0, 5.0]]), 20, 47, { bevel: 0.3 });
  slab('grip', [[27.4, 3.2], [41.5, 3.2], [37.6, 2.0], [34.0, 0.5], [32.5, -1.0], [32.1, -4.2], [32.4, -5.6], [31.8, -8.5], [28.0, -8.9], [28.1, -4.0], [27.7, 0.4]], -1.35, 1.35, { bevel: 0.6, edge: 0.15 });
  box('titan', -0.5, 2.1, 42.0, 0.5, 2.7, 46.4, { bevel: 0.15 });

  // The accelerator: two bars with the bore between them. The charge strip lies deep in the gap.
  for (const [y0, y1] of [[5.3, 6.75], [9.05, 10.5]]) {
    box('rail', -1.25, y0, 19, 1.25, y1, 61, { bevel: 0.3 });
    for (const s of [-1, 1]) box('titan', s * 1.24 - 0.06, (y0 + y1) / 2 - 0.12, 20, s * 1.24 + 0.06, (y0 + y1) / 2 + 0.12, 60, { bevel: 0 });
  }
  box('grip', -0.55, 6.6, 19, 0.55, 9.2, 60, { bevel: 0 });
  for (const s of [-1, 1]) box('coil', s * 0.6 - 0.05, BORE_Y - 0.2, 20, s * 0.6 + 0.05, BORE_Y + 0.2, 59.4, { bevel: 0 });
  // Swept yokes hold the bars apart.
  for (let i = 0; i < 7; i++) {
    const z = 22.5 + i * 5.3;
    slab(i === 6 ? 'titan' : 'steel', [[z, 4.9], [z + 1.0, BORE_Y], [z, 10.9], [z + 1.1, 10.9], [z + 2.1, BORE_Y], [z + 1.1, 4.9]], -1.6, 1.6, { bevel: 0.16 });
  }

  // Muzzle: a chamfered shroud split by the bore, bare titanium prongs, a plasma throat.
  const muzzleHole = [[-1.1, 5.9], [1.1, 5.9], [1.1, 9.9], [-1.1, 9.9]];
  beam('steel', mirror([[1.3, 4.0], [2.45, 5.4], [2.45, 10.4], [1.3, 11.8]]), 55.6, 60.6, { bevel: 0.4, holes: [muzzleHole] });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) slab('grip', [[56.3 + i * 1.25, 6.2], [57.0 + i * 1.25, 9.6], [57.6 + i * 1.25, 9.6], [56.9 + i * 1.25, 6.2]], s * 2.46 - 0.04, s * 2.46 + 0.04, { bevel: 0, edge: 0 });
    box('coil', s * 1.02 - 0.05, 7.3, 57, s * 1.02 + 0.05, 8.5, 60.9, { bevel: 0 });
  }
  slab('titan', [[60.2, 9.2], [60.2, 11.5], [62.0, 11.2], [64.4, 9.8], [64.4, 9.2]], -1.5, 1.5, { bevel: 0.25 });
  slab('titan', [[60.2, 4.3], [60.2, 6.6], [64.4, 6.6], [64.4, 6.0], [62.0, 4.6]], -1.5, 1.5, { bevel: 0.25 });

  // Top rail.
  box('steel', -0.85, 10.8, -5.6, 0.85, 11.5, 20.2, { bevel: 0.1 });
  for (let i = 0; i < 25; i++) box('steel', -1.1, 11.4, -5.4 + i * 1.02, 1.1, 11.9, -4.86 + i * 1.02, { bevel: 0.1 });

  // Holographic sight: a hooded window on the SMG's sight line.
  slab('steel', [[1.6, 11.9], [1.6, 13.0], [3.0, 13.5], [12.6, 13.5], [13.8, 12.8], [13.8, 11.9]], -1.75, 1.75, { bevel: 0.25 });
  const hood = mirror([[2.35, 13.0], [2.45, 16.5], [1.8, 17.35]]);
  const pane = mirror([[1.95, 13.4], [2.05, 16.35], [1.55, 16.95]]);
  beam('steel', hood, 8.6, 13.0, { bevel: 0.14, holes: [pane] });
  for (const s of [-1, 1]) {
    slab('steel', [[2.6, 13.0], [3.4, 13.7], [8.9, 15.6], [8.9, 13.0]], s * 2.15 - 0.2, s * 2.15 + 0.2, { bevel: 0.1 });
    pin('titan', s * 1.8 - 0.35, s * 1.8 + 0.35, 12.5, 4.0, 0.55, 10);
  }
  pin('titan', -2.75, -2.3, 14.9, 11.0, 0.5, 12);
  box('coil', -0.35, 13.5, 4.0, 0.35, 13.56, 4.5, { bevel: 0 });
  put('glass', new THREE.ShapeGeometry(outline(pane)).rotateY(Math.PI).translate(0, 0, 11.6));
  put('reticle', new THREE.PlaneGeometry(2.5, 2.5).rotateY(Math.PI).translate(0, RAIL_SIGHT_Y, 11.5));

  // Heat shroud over the accelerator: slides forward to vent.
  node = 'shroud';
  const roof = [[-2.55, 8.75], [-2.55, 10.2], [-1.35, 11.75], [1.35, 11.75], [2.55, 10.2], [2.55, 8.75], [2.1, 8.75], [2.1, 10.0], [1.15, 11.2], [-1.15, 11.2], [-2.1, 10.0], [-2.1, 8.75]];
  beam('steel', roof, 21, 47.5, { bevel: 0.14 });
  const keel = [[-2.55, 7.05], [-2.1, 7.05], [-2.1, 5.7], [-1.9, 5.3], [-2.3, 5.1], [-2.55, 5.6]];
  beam('carbon', keel, 21, 45.5, { bevel: 0.1 });
  beam('carbon', keel.map(([x, y]) => [-x, y]).reverse(), 21, 45.5, { bevel: 0.1 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      // Louvres raked along the chamfer: a dark cut with a bright lip.
      const z = 23.0 + i * 2.55;
      const tilt = [0, 0, -s * 0.911];
      put('grip', place(new THREE.BoxGeometry(1.5, 0.05, 1.35), s * 1.965, 10.995, z, tilt));
      put('titan', place(new THREE.BoxGeometry(1.5, 0.16, 0.2), s * 1.99, 11.02, z - 0.72, tilt));
    }
    box('titan', s * 2.56 - 0.05, 8.75, 21.6, s * 2.56 + 0.05, 9.0, 46.8, { bevel: 0 });
    for (const z of [22.4, 44.0]) pin('titan', s * 2.55 - 0.12, s * 2.55 + 0.12, 6.2, z, 0.3, 6);
  }

  // Power cell, in the magazine node's frame.
  node = 'cell';
  slab('steel', [[-4.3, 7.6], [4.3, 7.6], [4.4, -8.2], [-4.4, -8.2]], -1.95, 1.95, { bevel: 0.45 });
  slab('carbon', [[-4.6, -7.2], [4.6, -7.2], [5.0, -10.0], [4.2, -10.5], [-4.8, -10.5]], -2.15, 2.15, { bevel: 0.4 });
  for (const s of [-1, 1]) {
    slab('carbon', [[-3.0, 5.0], [3.4, 5.0], [2.6, -6.6], [-3.4, -6.6]], s * 1.98 - 0.08, s * 1.98 + 0.08, { bevel: 0.05 });
    box('titan', s * 2.06 - 0.06, -5.4, -0.55, s * 2.06 + 0.06, 1.0, -0.3, { bevel: 0 });
    box('titan', s * 2.06 - 0.06, -5.4, 0.3, s * 2.06 + 0.06, 1.0, 0.55, { bevel: 0 });
    box('coil', s * 2.05 - 0.03, -5.2, -0.16, s * 2.05 + 0.03, 0.8, 0.16, { bevel: 0 });
  }
  box('rail', -1.1, 7.4, -3.2, 1.1, 8.3, 3.2, { bevel: 0.15 });

  // Cocking lever, in the bolt node's frame.
  node = 'lever';
  slab('titan', [[-5.5, 0.35], [-4.6, 1.0], [1.4, 1.0], [2.0, 0.35]], -0.7, 0.7, { bevel: 0.15 });
  pin('steel', 0, 4.6, 0.55, 0, 0.36);
  pin('grip', 3.0, 5.3, 0.55, 0, 0.66, 10);

  const out = {};
  for (const [name, mats] of Object.entries(parts)) {
    out[name] = {};
    for (const [mat, list] of Object.entries(mats)) {
      const merged = mergeGeometries(list, false);
      out[name][mat] = OWN_UV.has(mat) ? merged : boxUv(merged);
      for (const g of list) g.dispose();
    }
  }
  return out;
}

const IDLE_GLOW = 0.55;

/** The rifle in Holt's hands. Hangs its pieces on the SMG's own animated nodes. */
export function createRailRifle({ baseNode, clipNode, boltNode }) {
  const geometry = buildRailRifleGeometry();
  const maps = createRifleMaps();
  /** One shader for every opaque part: same maps slots, different textures and numbers. */
  const surface = (set, color, roughness, metalness, normal, envMapIntensity = 1) =>
    new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity, vertexColors: true,
      map: set.map, normalMap: set.normal, roughnessMap: set.orm, metalnessMap: set.orm,
      normalScale: new THREE.Vector2(normal, normal),
    });
  const flat = (map, color) =>
    new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const materials = {
    steel: surface(maps.steel, '#4b535b', 0.62, 0.92, 0.55, 1.25),
    carbon: surface(maps.carbon, '#2b2f34', 0.66, 0.35, 0.7, 1.0),
    titan: surface(maps.steel, '#a9b0b6', 0.46, 1.0, 0.4, 1.35),
    rail: surface(maps.steel, '#6d6a68', 0.4, 1.0, 0.3, 1.4),
    grip: surface(maps.stipple, '#1a1c1f', 1.0, 0.05, 0.9, 0.8),
    coil: new THREE.MeshStandardMaterial({ color: '#04141c', emissive: '#46d4ff', emissiveMap: maps.flow, emissiveIntensity: IDLE_GLOW, roughness: 0.25, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({ color: '#0e3a44', roughness: 0.06, metalness: 0.3, envMapIntensity: 1.2, transparent: true, opacity: 0.2, depthWrite: false }),
    reticle: flat(maps.reticle, new THREE.Color(0.75, 2.4, 2.9)),
    mark: flat(maps.mark, new THREE.Color(0.34, 0.37, 0.4)),
  };
  // Heat shows as a dull glow in the bars themselves.
  materials.rail.emissive.set('#ff4a14');
  materials.rail.emissiveIntensity = 0;

  const groups = {};
  const homes = { body: baseNode, shroud: baseNode, cell: clipNode, lever: boltNode };
  for (const [name, mats] of Object.entries(geometry)) {
    const g = new THREE.Group();
    g.name = `vm-rail-${name}`;
    for (const [mat, geo] of Object.entries(mats)) {
      const mesh = new THREE.Mesh(geo, materials[mat]);
      mesh.name = `vm-rail-${name}-${mat}`;
      mesh.frustumCulled = false;
      if (mat === 'glass') mesh.renderOrder = 1;
      if (mat === 'reticle') mesh.renderOrder = 2;
      g.add(mesh);
    }
    g.visible = false;
    homes[name]?.add(g);
    groups[name] = g;
  }

  let charge = 0;
  let heat = 0;
  let vent = 0;
  let surge = 0; // the flare of the last rail, gone in a few frames
  return {
    groups,
    materials,
    setVisible(visible) {
      for (const g of Object.values(groups)) g.visible = visible;
    },
    setCharge(k) {
      charge = k;
    },
    /** One rail gone: the strip flares, the bars heat and the shroud jumps. */
    fire() {
      heat = Math.min(1.4, heat + 0.5);
      vent = Math.max(vent, 0.4);
      surge = 1;
    },
    /** `reloadTime` is the clip time of a running reload, or null. */
    update(dt, reloadTime = null) {
      heat = Math.max(0, heat - dt * 0.75);
      surge = Math.max(0, surge - dt * 9);
      const open = reloadTime !== null && reloadTime > 0.25 && reloadTime < 1.2;
      // Hot bars hold the louvres open a little until they have cooled.
      const rest = open ? 1 : Math.min(0.3, heat * 0.24);
      vent += (rest - vent) * Math.min(1, dt * (open ? 9 : 13));
      groups.shroud.position.z = vent * SHROUD_TRAVEL;
      // With the cell out the strip is dead; a fresh one brings it back up.
      const powered = open && reloadTime > 0.5 && reloadTime < 1.07 ? 0.03 : 1;
      materials.coil.emissiveIntensity = powered * (IDLE_GLOW + charge * charge * 4.4 + surge * 3.6 + heat * 0.7);
      materials.rail.emissiveIntensity = heat * heat * 0.42;
      // Plasma runs toward the muzzle, faster as the charge climbs.
      maps.flow.offset.x = (maps.flow.offset.x - dt * (0.35 + charge * 5 + heat * 1.2)) % 1;
    },
    reset() {
      charge = heat = vent = surge = 0;
      groups.shroud.position.z = 0;
      materials.coil.emissiveIntensity = IDLE_GLOW;
      materials.rail.emissiveIntensity = 0;
    },
    getState: () => ({ charge, heat, vent }),
    dispose() {
      for (const mats of Object.values(geometry)) for (const g of Object.values(mats)) g.dispose();
      for (const m of Object.values(materials)) m.dispose();
      maps.dispose();
    },
  };
}

/** The whole rifle as still meshes in metres, muzzle down +Z, for the case it is found in. */
export function createRailRifleProp(materials) {
  const group = new THREE.Group();
  const geometry = buildRailRifleGeometry();
  const offsets = { cell: CLIP_NODE, lever: BOLT_NODE };
  for (const [name, mats] of Object.entries(geometry)) {
    for (const [mat, geo] of Object.entries(mats)) {
      if (!materials[mat]) continue; // lens, reticle and stencil are only for the one in the hands
      const mesh = new THREE.Mesh(geo, materials[mat]);
      if (offsets[name]) mesh.position.copy(offsets[name]);
      if (name === 'cell') mesh.rotation.x = -0.22;
      mesh.castShadow = mat !== 'coil';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  group.scale.setScalar(0.01);
  return {
    group,
    dispose() {
      for (const mats of Object.values(geometry)) for (const g of Object.values(mats)) g.dispose();
    },
  };
}
