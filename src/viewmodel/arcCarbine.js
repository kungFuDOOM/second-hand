/**
 * Kestrel-9 heavy arc carbine: a hot core in a slotted jacket, driven by two capacitor cans, with a forked arc
 * emitter for a muzzle. Modelled in code in the SMG's own space (cm, +Z muzzle, +Y up, +X screen left), so the
 * authored hands, magazine and bolt clips fit it: the grips sit where the hands already close, the arc cell
 * rides the SMG's magazine node and the charging handle its bolt node.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createArcCarbineMaps } from './arcCarbineMaps.js';

/** The bore is the SMG's, and so is the sight line: ADS needs no pose of its own. */
export const ARC_MUZZLE = Object.freeze([0, 7.9, 59]);
export const ARC_EJECT = Object.freeze([-2.8, 9.6, 12]);
export const ARC_SIGHT_Y = 15.17;
/** Reload clips run a little slower than the SMG's: the cell is a heavy thing. */
export const ARC_RELOAD_SCALE = Object.freeze({ reload_tac: 0.86, reload_empty: 0.875 });
const CLIP_NODE = Object.freeze([0, -5.31, 18.12]); // rest position of the magazine node
const BOLT_NODE = Object.freeze([0, 11.32, 31.89]);
const BORE = 7.9;
/** The emitter rides on the jacket: thrown back this far (cm) by each shot, and pushed out to vent while the cell is changed. */
export const EMITTER_TRAVEL = 1.5;
const EMITTER_VENT = 0.9;
const LADDER = Object.freeze([5.4, 17.2]); // the charge studs along the receiver, cm
export const RECHARGE_SECONDS = 0.13; // between two shots, just inside the fire interval
export const POWER_UP_SECONDS = 0.55; // a fresh cell, or the gun coming up
const UV_SCALE = 0.07; // tiles per cm
const OWN_UV = new Set(['reticle', 'mark']);

function boxUv(geo) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getZ(i), p.getX(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u * UV_SCALE;
    uv[i * 2 + 1] = v * UV_SCALE;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Vertex tint: handled edges rub bright, undersides stay dirty, and the jacket blues with heat to the front. */
function tint(geo, edge, blued) {
  const { position: p, normal: n } = geo.attributes;
  const color = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const flat = Math.max(Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i)));
    const v = (0.82 + 0.18 * n.getY(i)) * (1 + (1 - THREE.MathUtils.smoothstep(flat, 0.8, 0.985)) * edge);
    const k = blued ? THREE.MathUtils.smoothstep(p.getZ(i), 30, 56) : 0;
    color.set([v * (1 + 0.12 * k), v * (1 - 0.2 * k), v * (1 - 0.1 * k)], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geo;
}

/**
 * Merged geometry per node and material: { body, emitter, cell, lever } each { material: geometry }. Materials:
 * steel (gunmetal), carbon, trim (bare metal), grip (stipple), ceramic (insulators), core (the hot barrel), arc
 * (the live electrodes), ladder (the charge studs), glass, reticle and mark (stencil).
 */
export function buildArcCarbineGeometry() {
  const parts = {};
  let node = 'body';
  const put = (mat, geo, edge = 0, blued = false) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    ((parts[node] ??= {})[mat] ??= []).push(tint(g, edge, blued));
  };
  const box = (mat, x0, y0, z0, x1, y1, z1, { bevel = 0.14, rot = null, blued = false } = {}) => {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const r = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3);
    const g = r > 0.05 ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d);
    if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
    put(mat, g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), 0.5, blued);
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
  /** A machined plate: side profile in [z, y], cut from x0 to x1, edges chamfered. */
  const slab = (mat, points, x0, x1, { bevel = 0.3, holes = [], edge = 0.7 } = {}) =>
    put(mat, extrude(outline(points, holes), x1 - x0, bevel).rotateY(-Math.PI / 2).translate(x1, 0, 0), edge);
  /** An extrusion along the gun: cross section in [x, y], from z0 to z1. */
  const beam = (mat, points, z0, z1, { bevel = 0.2, holes = [], edge = 0.7, blued = false } = {}) =>
    put(mat, extrude(outline(points, holes), z1 - z0, bevel).translate(0, 0, z0), edge, blued);
  const mirror = (points) => [...points, ...points.map(([x, y]) => [-x, y]).reverse()];
  const ring = (r, sides, turn = 0, cy = BORE) =>
    Array.from({ length: sides }, (_, i) => {
      const a = turn + (i / sides) * Math.PI * 2;
      return [Math.cos(a) * r, cy + Math.sin(a) * r];
    });
  const rod = (mat, x, y, z0, z1, r, seg = 18, r1 = r) => put(mat, new THREE.CylinderGeometry(r1, r, z1 - z0, seg).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2), 0.2);
  const pin = (mat, x0, x1, y, z, r, seg = 8) => put(mat, new THREE.CylinderGeometry(r, r, x1 - x0, seg).rotateZ(Math.PI / 2).translate((x0 + x1) / 2, y, z), 0.3);
  const hose = (mat, points, r) => put(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 20, r, 7));

  // --- Receiver: a slab sided lower under an octagonal upper with a deep shoulder chamfer.
  slab('steel', [[-8, 4.2], [-7.2, 6.8], [22.5, 6.8], [25.6, 4.8], [24.4, 2.9], [11.6, 2.9], [9.8, 2.5], [-4.2, 2.5]], -2.25, 2.25, { bevel: 0.35 });
  beam('steel', mirror([[1.7, 5.8], [2.85, 6.9], [2.85, 9.0], [1.35, 11.1]]), -8, 21, { bevel: 0.5 });
  for (const s of [-1, 1]) {
    const plate = (points, mat, t, bevel, x = 2.8) => slab(mat, points, s > 0 ? x : -x - t, s > 0 ? x + t : -x, { bevel });
    plate([[-6.8, 6.9], [-5.6, 8.9], [-0.4, 8.9], [1.4, 6.9]], 'carbon', 0.18, 0.07);
    plate([[3.2, 6.8], [2.0, 9.0], [18.6, 9.0], [19.8, 7.9], [19.2, 6.8]], 'trim', 0.24, 0.1);
    // Charge ladder: a row of live studs sunk in a black slot.
    box('grip', s * 3.05 - 0.05, 7.4, 4.6, s * 3.05 + 0.05, 8.4, 17.8, { bevel: 0 });
    for (let i = 0; i < 6; i++) box('ladder', s * 3.09 - 0.05, 7.68, 5.4 + i * 2.1, s * 3.09 + 0.05, 8.12, 6.7 + i * 2.1, { bevel: 0 });
    for (const [y, z] of [[4.6, -5.4], [4.6, 11.0], [4.6, 22.2], [9.4, -4.8], [9.6, 19.6]]) pin('trim', s * 2.3 - 0.2, s * 2.3 + 0.2, y, z, 0.38, 6);
    for (let i = 0; i < 5; i++) slab('grip', [[-3.6 + i * 1.5, 3.4], [-2.7 + i * 1.5, 5.8], [-2.1 + i * 1.5, 5.8], [-3.0 + i * 1.5, 3.4]], s * 2.27 - 0.04, s * 2.27 + 0.04, { bevel: 0, edge: 0 });
  }
  put('mark', new THREE.PlaneGeometry(8.2, 1.54).rotateY(Math.PI / 2).translate(2.3, 5.0, 8.6));

  // --- Trigger group and rear grip.
  slab('steel', [[0.8, 3.2], [1.4, 0.5], [3.0, -0.9], [8.2, -0.9], [10.0, 0.9], [10.4, 3.2], [9.5, 3.2], [9.2, 1.3], [7.8, -0.05], [3.4, -0.05], [2.2, 0.9], [1.7, 3.2]], -0.5, 0.5, { bevel: 0.14 });
  slab('trim', [[4.6, 3.4], [5.5, 3.4], [5.4, 2.0], [6.0, 0.7], [5.6, 0.55], [4.7, 1.8]], -0.3, 0.3, { bevel: 0.08 });
  slab('grip', [[-4.0, 3.6], [1.2, 3.6], [0.7, 1.4], [0.0, -0.4], [-0.3, -2.4], [-0.2, -3.6], [-0.8, -5.2], [-0.8, -6.4], [-1.4, -8.6], [-6.2, -9.0], [-5.6, -5.5], [-4.8, -1.4], [-5.0, 0.8], [-5.8, 2.4]], -1.6, 1.6, { bevel: 0.7, edge: 0.12 });
  slab('trim', [[-6.3, -8.8], [-1.3, -8.4], [-1.4, -9.3], [-6.4, -9.7]], -1.55, 1.55, { bevel: 0.2 });

  // --- Stock: twin struts to a deep carbon butt, with a hooked toe.
  slab('steel', [[-12, 5.0], [-11.2, 10.4], [-7.4, 10.6], [-7.4, 4.2]], -2.0, 2.0, { bevel: 0.45 });
  for (const s of [-1, 1]) {
    rod('steel', s * 1.15, 9.2, -29, -11, 0.72, 14);
    slab('trim', [[-28, 5.0], [-28, 5.7], [-11.6, 6.4], [-11.6, 5.7]], s * 1.15 - 0.35, s * 1.15 + 0.35, { bevel: 0.1 });
  }
  slab('carbon', [[-34, -1.6], [-34.4, 11.0], [-31, 11.8], [-25.6, 10.9], [-26.4, 7.2], [-28.2, 5.2], [-28.4, 0.4], [-30.4, -1.8]], -1.9, 1.9, { bevel: 0.5 });
  slab('grip', [[-36, -1.8], [-36.3, 5.0], [-36, 11.2], [-34, 11.4], [-33.7, -1.9]], -1.95, 1.95, { bevel: 0.5, edge: 0.12 });
  beam('carbon', mirror([[1.5, 9.9], [1.5, 10.9], [0.8, 11.5]]), -26.5, -13, { bevel: 0.3, edge: 0.2 });

  // --- Magazine well, flared.
  slab('steel', [[12.0, 3.4], [12.6, -1.0], [11.8, -2.4], [24.2, -2.4], [23.6, -0.8], [25.0, 3.4]], -2.7, 2.7, { bevel: 0.45 });
  for (const s of [-1, 1]) slab('carbon', [[13.9, 2.4], [14.0, -0.8], [22.2, -0.8], [23.2, 2.4]], s * 2.74 - 0.1, s * 2.74 + 0.1, { bevel: 0.06 });

  // --- The barrel: a hot core seen through a jacket of eight ribs and seven collars.
  rod('core', 0, BORE, 20, 51, 1.32, 20);
  for (let i = 0; i < 10; i++) rod('core', 0, BORE, 21.6 + i * 2.9, 22.3 + i * 2.9, 1.62, 20);
  const R = 2.72;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const g = new RoundedBoxGeometry(0.62, 1.02, 29.5, 1, 0.14).rotateZ(a).translate(Math.cos(a) * (R - 0.36), BORE + Math.sin(a) * (R - 0.36), 34.9);
    put('steel', g, 0.9, true);
  }
  const bore = ring(1.95, 8, Math.PI / 8);
  for (let i = 0; i < 7; i++) {
    const z = 20.2 + i * 4.75;
    const w = i === 0 || i === 6 ? 1.9 : 0.95;
    beam(i % 3 === 0 ? 'trim' : 'steel', ring(R + (i === 0 || i === 6 ? 0.34 : 0.12), 8, Math.PI / 8), z, z + w, { bevel: 0.14, holes: [bore], blued: true });
  }
  // Raked fins stand off the top ribs where the heat goes out.
  for (let i = 0; i < 9; i++) slab('steel', [[23.6 + i * 2.7, 10.3], [24.9 + i * 2.7, 12.0], [25.6 + i * 2.7, 12.0], [24.7 + i * 2.7, 10.3]], -1.0, 1.0, { bevel: 0.1 });
  slab('trim', [[22.6, 12.0], [22.9, 12.55], [48.4, 12.55], [49.4, 12.0]], -0.42, 0.42, { bevel: 0.12 });

  // --- Capacitor cans either side of the jacket, raked down, cabled to the receiver and the emitter.
  for (const s of [-1, 1]) {
    rod('steel', s * 3.3, 5.5, 22, 38, 1.24, 16);
    for (const z of [22.8, 26.4, 30, 33.6, 36.6]) rod(z === 30 ? 'trim' : 'steel', s * 3.3, 5.5, z, z + 0.7, 1.4, 16);
    rod('ceramic', s * 3.3, 5.5, 38, 39.6, 1.0, 14, 0.7);
    rod('arc', s * 3.3, 5.5, 39.6, 40.0, 0.4, 10);
    hose('grip', [[s * 3.3, 5.5, 40], [s * 3.5, 5.4, 43], [s * 2.9, 5.9, 47], [s * 2.0, 6.4, 50.5]], 0.36);
    hose('grip', [[s * 2.3, 4.2, 18.5], [s * 3.1, 4.2, 20], [s * 3.3, 5.2, 21.4], [s * 3.3, 5.5, 22.4]], 0.4);
    slab('steel', [[22, 3.6], [24, 7.4], [25.4, 7.4], [24.4, 3.6]], s * 2.75 - 0.35, s * 2.75 + 0.35, { bevel: 0.1 });
    slab('steel', [[34, 3.6], [35.4, 7.4], [36.8, 7.4], [36.4, 3.6]], s * 2.75 - 0.35, s * 2.75 + 0.35, { bevel: 0.1 });
  }

  // --- Fore end and front grip under the authored left hand.
  beam('steel', mirror([[1.0, 2.2], [2.1, 3.2], [2.1, 4.6]]), 21, 44, { bevel: 0.35 });
  slab('grip', [[27.2, 3.0], [39.6, 3.0], [36.6, 1.6], [33.6, 0.2], [32.6, -1.4], [32.2, -4.4], [32.5, -6.0], [32.0, -9.0], [27.6, -9.4], [27.8, -4.0], [27.2, 0.4]], -1.45, 1.45, { bevel: 0.6, edge: 0.12 });
  slab('trim', [[27.4, -9.2], [32.2, -8.8], [32.0, -9.9], [27.6, -10.1]], -1.35, 1.35, { bevel: 0.2 });

  // --- Emitter: a ceramic throat, a faceted brake, and three forks closing on the live electrode.
  node = 'emitter';
  rod('ceramic', 0, BORE, 48.8, 53.2, 1.8, 18, 1.5);
  rod('ceramic', 0, BORE, 53.2, 54.2, 1.75, 18);
  const throat = ring(1.0, 12);
  beam('steel', ring(3.1, 6, Math.PI / 6), 49.6, 51.6, { bevel: 0.35, holes: [ring(1.9, 12)], blued: true });
  beam('trim', ring(2.3, 12), 54.2, 55.2, { bevel: 0.2, holes: [throat] });
  rod('arc', 0, BORE, 52, 56.6, 0.42, 10, 0.16);
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i / 3) * Math.PI * 2;
    // Each fork: out from the brake, forward, then hooked in towards the bore.
    const fork = extrude(outline([[50.2, 2.0], [50.2, 3.3], [55.6, 3.55], [60.4, 2.2], [61.8, 1.15], [60.2, 1.05], [57.6, 1.9], [54.6, 2.1]]), 1.3, 0.24)
      .translate(0, 0, -0.65).rotateY(-Math.PI / 2).rotateZ(a - Math.PI / 2).translate(0, BORE, 0);
    put('steel', fork, 1.0, true);
    const tip = new THREE.BoxGeometry(0.34, 0.16, 2.6).translate(0, 1.72, 57.4).rotateZ(a - Math.PI / 2).translate(0, BORE, 0);
    put('arc', tip);
  }

  node = 'body';

  // --- Top rail and the holographic sight: a hooded window on the SMG's sight line.
  box('steel', -0.95, 10.9, -7.2, 0.95, 11.5, 20.4, { bevel: 0.1 });
  for (let i = 0; i < 24; i++) box('steel', -1.2, 11.4, -6.9 + i * 1.14, 1.2, 11.9, -6.3 + i * 1.14, { bevel: 0.1 });
  slab('steel', [[-3.4, 11.8], [-3.4, 13.1], [-2.0, 13.7], [8.6, 13.7], [10.2, 12.9], [10.2, 11.8]], -2.05, 2.05, { bevel: 0.28 });
  const pane = mirror([[2.35, 13.35], [2.35, 16.6], [1.7, 17.35]]);
  const hood = mirror([[2.85, 13.0], [2.9, 16.9], [2.0, 18.0]]);
  beam('steel', hood, 2.0, 7.4, { bevel: 0.16, holes: [pane] });
  for (const s of [-1, 1]) {
    // Protective wings swept back along the housing.
    slab('steel', [[-3.0, 13.2], [-1.8, 14.0], [2.2, 16.3], [2.2, 13.2]], s * 2.62 - 0.22, s * 2.62 + 0.22, { bevel: 0.1 });
    slab('carbon', [[2.7, 14.0], [2.7, 16.4], [6.6, 16.4], [6.6, 14.0]], s * 2.92 - 0.08, s * 2.92 + 0.08, { bevel: 0.05 });
    pin('trim', s * 2.1 - 0.4, s * 2.1 + 0.4, 12.6, 6.4, 0.62, 10);
  }
  box('arc', -0.3, 13.7, -1.2, 0.3, 13.78, -0.7, { bevel: 0 });
  put('glass', new THREE.ShapeGeometry(outline(pane)).rotateY(Math.PI).translate(0, 0, 5.4));
  put('reticle', new THREE.ShapeGeometry(outline(pane)).rotateY(Math.PI).translate(0, 0, 5.3));

  // --- Arc cell, in the magazine node's frame: an angular block with a slit window on the charge.
  node = 'cell';
  slab('steel', [[-4.5, 7.6], [4.5, 7.6], [4.7, -4.0], [5.9, -9.4], [-3.6, -9.8], [-4.7, -4.0]], -2.05, 2.05, { bevel: 0.45 });
  slab('carbon', [[-4.0, -9.2], [6.2, -8.8], [6.5, -11.2], [5.6, -11.8], [-3.6, -12.0]], -2.3, 2.3, { bevel: 0.4 });
  for (const s of [-1, 1]) {
    slab('grip', [[-2.6, 4.0], [2.8, 4.0], [3.0, -4.2], [3.9, -7.6], [-2.0, -7.9], [-2.8, -4.2]], s * 2.07 - 0.05, s * 2.07 + 0.05, { bevel: 0, edge: 0 });
    for (let i = 0; i < 5; i++) box('core', s * 2.12 - 0.05, -6.6 + i * 2.0, -1.5, s * 2.12 + 0.05, -5.4 + i * 2.0, 1.7, { bevel: 0 });
    slab('trim', [[-3.6, 5.0], [3.6, 5.0], [3.6, 4.4], [-3.6, 4.4]], s * 2.1 - 0.1, s * 2.1 + 0.1, { bevel: 0.05 });
  }
  box('trim', -1.1, 7.4, -3.2, 1.1, 8.2, 3.2, { bevel: 0.15 });

  // --- Charging handle, in the bolt node's frame.
  node = 'lever';
  slab('trim', [[-5.0, 0.7], [-4.0, 1.4], [1.6, 1.4], [2.2, 0.7]], -0.75, 0.75, { bevel: 0.15 });
  pin('steel', 0, 4.4, 1.0, 0, 0.42);
  pin('grip', 2.8, 5.4, 1.0, 0, 0.74, 10);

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

/**
 * The reticle hangs in the distance, not on the glass: each pixel looks up its own angle off the bore, so the
 * mark stays on target whatever the eye does. From the hip it slides back to the middle of the window.
 */
function createReticleMaterial() {
  return new THREE.ShaderMaterial({
    name: 'KestrelReticle',
    uniforms: { uAds: { value: 0 }, uGain: { value: 1 }, uCenter: { value: new THREE.Vector2(0, ARC_SIGHT_Y) } },
    vertexShader: /* glsl */ `
      varying vec3 vView; varying vec2 vPane;
      varying vec3 vRight; varying vec3 vUp; varying vec3 vBore;
      uniform vec2 uCenter;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = mv.xyz;
        vPane = position.xy - uCenter;
        vRight = normalize(modelViewMatrix[0].xyz);
        vUp = normalize(modelViewMatrix[1].xyz);
        vBore = normalize(modelViewMatrix[2].xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAds; uniform float uGain;
      varying vec3 vView; varying vec2 vPane;
      varying vec3 vRight; varying vec3 vUp; varying vec3 vBore;
      float line(float d, float half_, float w) { return 1.0 - smoothstep(half_ - w * 0.5, half_ + w, abs(d)); }
      void main() {
        vec3 d = normalize(vView);
        vec2 sight = vec2(dot(d, vRight), dot(d, vUp)) / max(dot(d, vBore), 0.05);
        vec2 p = mix(vPane / 26.0, sight, uAds);
        float w = max(fwidth(p.x) + fwidth(p.y), 1e-5) * 0.6;
        float r = length(p);
        float a = atan(p.y, p.x);
        float gaps = smoothstep(0.10, 0.16, abs(abs(a) - 1.5708)) * smoothstep(0.10, 0.16, min(abs(a), 3.14159 - abs(a)));
        float mark = line(r - 0.046, 0.0011, w) * gaps;
        mark = max(mark, 1.0 - smoothstep(0.0030, 0.0030 + w, r));
        // Three posts point in at the dot; the lower one carries two range ticks.
        vec2 q = abs(p);
        mark = max(mark, line(p.y, 0.0008, w) * step(0.030, q.x) * step(q.x, 0.058));
        mark = max(mark, line(p.x, 0.0008, w) * step(0.018, -p.y) * step(-p.y, 0.058));
        mark = max(mark, line(p.y + 0.026, 0.0007, w) * step(q.x, 0.007));
        mark = max(mark, line(p.y + 0.036, 0.0007, w) * step(q.x, 0.005));
        float halo = exp(-r * r * 900.0) * 0.05 + exp(-pow((r - 0.046) * 90.0, 2.0)) * 0.07 * gaps;
        gl_FragColor = vec4(vec3(3.4, 0.62, 0.10) * (mark + halo) * uGain, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

const CORE_IDLE = 0.5;
const ARC_IDLE = 0.9;
const LADDER_GLOW = 1.5;
/** Slides the ladder's fill so that studs up to `charge` (0..1) are lit. */
export const ladderOffset = (charge) => 0.5 - (LADDER[0] - 0.4 + (LADDER[1] - LADDER[0] + 0.8) * charge) * UV_SCALE;

/** The carbine in Holt's hands. Hangs its pieces on the SMG's own animated nodes. */
export function createArcCarbine({ baseNode, clipNode, boltNode }) {
  const geometry = buildArcCarbineGeometry();
  const maps = createArcCarbineMaps();
  const surface = (set, color, roughness, metalness, normal, envMapIntensity) =>
    new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity, vertexColors: true,
      map: set.map, normalMap: set.normal, roughnessMap: set.orm, metalnessMap: set.orm,
      normalScale: new THREE.Vector2(normal, normal),
    });
  const materials = {
    steel: surface(maps.steel, '#454b53', 0.6, 0.95, 0.6, 1.3),
    carbon: surface(maps.carbon, '#24272c', 0.72, 0.4, 0.75, 1.0),
    trim: surface(maps.steel, '#8d9299', 0.44, 1.0, 0.45, 1.4),
    grip: surface(maps.stipple, '#17191c', 1.0, 0.05, 0.9, 0.8),
    ceramic: surface(maps.stipple, '#8c8375', 0.55, 0.05, 0.1, 0.9),
    core: new THREE.MeshStandardMaterial({ color: '#1c0d08', emissive: '#ff5a14', emissiveIntensity: CORE_IDLE, roughness: 0.6, metalness: 0.3 }),
    arc: new THREE.MeshStandardMaterial({ color: '#0c1018', emissive: '#a9b8ff', emissiveIntensity: ARC_IDLE, roughness: 0.3, metalness: 0 }),
    ladder: new THREE.MeshStandardMaterial({ color: '#0c1018', emissive: '#a9b8ff', emissiveMap: maps.ladder, emissiveIntensity: LADDER_GLOW, roughness: 0.3, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({ color: '#4a2a1c', roughness: 0.05, metalness: 0.4, envMapIntensity: 1.1, transparent: true, opacity: 0.14, depthWrite: false }),
    reticle: createReticleMaterial(),
    mark: new THREE.MeshBasicMaterial({ map: maps.mark, color: new THREE.Color(0.3, 0.32, 0.34), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  };

  const groups = {};
  const homes = { body: baseNode, emitter: baseNode, cell: clipNode, lever: boltNode };
  for (const [name, mats] of Object.entries(geometry)) {
    const g = new THREE.Group();
    g.name = `vm-arc-${name}`;
    for (const [mat, geo] of Object.entries(mats)) {
      const mesh = new THREE.Mesh(geo, materials[mat]);
      mesh.name = `vm-arc-${name}-${mat}`;
      mesh.frustumCulled = false;
      if (mat === 'glass') mesh.renderOrder = 1;
      if (mat === 'reticle') mesh.renderOrder = 2;
      g.add(mesh);
    }
    g.visible = false;
    homes[name]?.add(g);
    groups[name] = g;
  }

  let heat = 0; // 0 cold .. 1 a magazine held down
  let surge = 0; // the flare of the last shot
  let clock = 0;
  let charge = 0; // 0 spent .. 1 the capacitors are full
  let chargeSeconds = POWER_UP_SECONDS;
  let throwBack = 0; // 1 as the shot goes, 0 once the emitter is home
  let vent = 0;
  return {
    groups,
    materials,
    setVisible(visible) {
      for (const g of Object.values(groups)) g.visible = visible;
    },
    fire() {
      heat = Math.min(1, heat + 0.1);
      surge = throwBack = 1;
      charge = 0;
      chargeSeconds = RECHARGE_SECONDS;
    },
    /** `reloadTime` is the clip time of a running reload, or null; `ads` is 0..1. */
    update(dt, reloadTime = null, ads = 0) {
      clock += dt;
      surge = Math.max(0, surge - dt * 11);
      const swapping = reloadTime !== null && reloadTime > 0.5 && reloadTime < 1.07;
      heat = Math.max(0, heat - dt * (reloadTime === null ? 0.16 : 0.5));
      if (swapping) {
        charge = 0;
        chargeSeconds = POWER_UP_SECONDS;
      } else charge = Math.min(1, charge + dt / chargeSeconds);
      throwBack = Math.max(0, throwBack - dt * 8.5);
      vent += ((swapping ? 1 : 0) - vent) * Math.min(1, dt * 11);
      groups.emitter.position.z = vent * EMITTER_VENT - throwBack * throwBack * (3 - 2 * throwBack) * EMITTER_TRAVEL;
      maps.ladder.offset.x = ladderOffset(charge);
      const breathe = 0.5 + 0.5 * Math.sin(clock * 2.3);
      // Between a dull red idle and an orange barrel; the electrodes die while the cell is out.
      materials.core.emissiveIntensity = (swapping ? 0.12 : CORE_IDLE + breathe * 0.12) + heat * heat * 3.6 + surge * 1.5;
      materials.core.emissive.setRGB(1, 0.1 + heat * 0.2 + surge * 0.1, 0.012 + heat * 0.045);
      materials.arc.emissiveIntensity = (swapping ? 0.02 : (ARC_IDLE + 0.25 * Math.sin(clock * 31) * Math.sin(clock * 7.3)) * (0.35 + 0.65 * charge)) + surge * 6;
      materials.ladder.emissiveIntensity = LADDER_GLOW + surge * 2.2;
      materials.reticle.uniforms.uAds.value = ads;
      materials.reticle.uniforms.uGain.value = swapping ? 0.25 : 1;
    },
    /** The gun is put away or drawn: it comes up cold, and the capacitors fill while it is raised. */
    reset() {
      heat = surge = charge = throwBack = vent = 0;
      chargeSeconds = POWER_UP_SECONDS;
      groups.emitter.position.z = 0;
      maps.ladder.offset.x = ladderOffset(0);
      materials.core.emissiveIntensity = CORE_IDLE;
      materials.arc.emissiveIntensity = ARC_IDLE;
    },
    getState: () => ({ heat: Number(heat.toFixed(3)), surge: Number(surge.toFixed(3)), charge: Number(charge.toFixed(3)), emitter: Number(groups.emitter.position.z.toFixed(3)) }),
    dispose() {
      for (const mats of Object.values(geometry)) for (const g of Object.values(mats)) g.dispose();
      for (const m of Object.values(materials)) m.dispose();
      maps.dispose();
    },
  };
}

/** The whole carbine as still meshes in metres, muzzle down +Z, for the rack it is found in. */
export function createArcCarbineProp(materials, layer) {
  const group = new THREE.Group();
  const geometry = buildArcCarbineGeometry();
  const offsets = { cell: CLIP_NODE, lever: BOLT_NODE };
  for (const [name, mats] of Object.entries(geometry)) {
    for (const [mat, geo] of Object.entries(mats)) {
      const material = materials[mat] ?? (mat === 'ladder' ? materials.arc : null);
      if (!material) continue; // glass, reticle and stencil are only for the one in the hands
      geo.deleteAttribute('color');
      const mesh = new THREE.Mesh(geo, material);
      if (offsets[name]) mesh.position.fromArray(offsets[name]);
      if (name === 'cell') mesh.rotation.x = -0.22;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.layers.set(layer);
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
