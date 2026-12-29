/**
 * Building tools of level 6. The spine is 3 km long and made of a few parts that come round again and again, so a
 * part is built once near the origin (`prefab`) and drawn wherever it stands near the camera (`createScatter`):
 * one instanced draw per material. What stands only once goes into chunks that are switched by distance.
 */
import * as THREE from 'three';
import { LAYER_NOW, LAYER_SHARED, LAYER_THEN } from '../layers.js';

export const N = LAYER_NOW;
export const T = LAYER_THEN;
export const S = LAYER_SHARED;
export const NO_SHADOW = Object.freeze({ castShadow: false });
export const FLAT = Object.freeze({ castShadow: false, receiveShadow: true });
export const GHOST = Object.freeze({ castShadow: false, receiveShadow: false });
/** Drawn this far ahead of and behind the camera. The haze has closed by then (render/transitLights.js). */
export const AHEAD = 182;
export const BEHIND = 96;

/** Lamps, screens and glass: they neither throw a shadow nor take one. */
export const GLOWS = new Set([
  'beaconRed', 'beaconIdle', 'warnLive', 'warnIdle', 'coldTube', 'sodiumLamp', 'wellGlow', 'floodGlow', 'goldGlow', 'windowLit', 'lanternGlow',
  'screenGlow', 'signalGlow', 'glassPane', 'blastGlass', 'headGlow', 'tailGlow', 'warmHall', 'aidGreen', 'deepLight', 'signalLive', 'signalIdle', 'emberGlow',
]);

/** Boxes from their min and max corners, pipes and struts, pushed into one of level 1's geometry batchers. */
export function createBuilder(kit, mats) {
  const batcher = kit.createBatcher();
  batcher.materials = mats;
  const raw = batcher.push.bind(batcher);
  const push = (batcher.push = (layer, key, geometry, o = {}) => {
    const lit = GLOWS.has(key);
    return raw(layer, key, geometry, { ...o, castShadow: !lit && (o.castShadow ?? true), receiveShadow: !lit && (o.receiveShadow ?? true) });
  });
  const vis = (layer, mat, x0, y0, z0, x1, y1, z1, opts = {}) =>
    batcher.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, opts.bevel ? { segments: 1, ...opts } : opts);
  const cyl = (layer, mat, x, y, z, r0, r1, h, seg = 12, opts = {}) => batcher.addCylinder(layer, mat, x, y, z, r0, r1, h, seg, opts);
  const pipeX = (layer, mat, x0, x1, y, z, r, opts = {}) => cyl(layer, mat, (x0 + x1) / 2, y, z, r, r, x1 - x0, opts.seg ?? 8, { rot: [0, 0, Math.PI / 2], ...opts });
  const pipeZ = (layer, mat, z0, z1, x, y, r, opts = {}) => cyl(layer, mat, x, y, (z0 + z1) / 2, r, r, z1 - z0, opts.seg ?? 8, { rot: [Math.PI / 2, 0, 0], ...opts });
  /** A square strut from a to b, `size` or [height, width] thick. */
  function bar(layer, mat, a, b, size, opts = {}) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const flat = Math.hypot(d[0], d[2]);
    const [h, w] = Array.isArray(size) ? size : [size, size];
    batcher.addBox(layer, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.hypot(flat, d[1]), h, w, { rot: [0, Math.atan2(-d[2], d[0]), Math.atan2(d[1], flat)], ...opts });
  }
  /** The same on both sides of the deck: `f(s)` with s = -1 and 1; `side(s, a, b)` orders two distances from the middle. */
  const both = (f) => {
    f(-1);
    f(1);
  };
  return { batcher, push, vis, cyl, pipeX, pipeZ, bar, both, flush: (group) => batcher.flush(group) };
}
/** [min, max] of two z values given as distances from the middle on side s. */
export const side = (s, a, b) => (s > 0 ? [a, b] : [-b, -a]);

/** Builds a part near the origin and returns its merged pieces: [{ geometry, material, layer, castShadow, receiveShadow }]. */
export function prefab(kit, mats, build) {
  const b = createBuilder(kit, mats);
  build(b);
  const group = new THREE.Group();
  b.flush(group);
  return group.children.map((m) => ({ geometry: m.geometry, material: m.material, layer: m.layers.mask, castShadow: m.castShadow, receiveShadow: m.receiveShadow }));
}

const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
export const placeAt = (x, y = 0, z = 0, yaw = 0, scale = 1, sy = scale) => new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, yaw), _s.set(scale, sy, scale));

/**
 * Draws a prefab at every place near the camera. `places`: matrices in order of x. `fine`: left out on Low.
 * Nothing is allocated while driving; the buffers are only written when the window has moved on.
 */
export function createScatter(parts, places, { name = 'spine', ahead = AHEAD, behind = BEHIND, reach = 8, fine = false, colors = null } = {}) {
  const xs = places.map((m) => m.elements[12]);
  let most = 1;
  for (let i = 0, j = 0; i < xs.length; i++) {
    while (xs[i] - xs[j] > ahead + behind + reach * 2 + 8) j += 1;
    most = Math.max(most, i - j + 1);
  }
  const meshes = parts.map((p, i) => {
    const mesh = new THREE.InstancedMesh(p.geometry, p.material, most);
    mesh.name = `l6-${name}-${i}`;
    mesh.layers.mask = p.layer;
    mesh.castShadow = p.castShadow;
    mesh.receiveShadow = p.receiveShadow;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colors) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3);
    return mesh;
  });
  let from = -1;
  let to = -1;
  let on = true;
  let warming = false;
  const show = () => {
    for (const m of meshes) m.visible = warming || (on && m.count > 0);
  };
  function update(x) {
    let a = 0;
    while (a < xs.length && xs[a] < x - behind - reach) a += 1;
    let b = a;
    while (b < xs.length && xs[b] < x + ahead + reach) b += 1;
    b = Math.min(b, a + most);
    if (a === from && b === to) return;
    from = a;
    to = b;
    write(a, b);
  }
  function write(a, b) {
    for (const m of meshes) {
      for (let i = a; i < b; i++) places[i].toArray(m.instanceMatrix.array, (i - a) * 16);
      if (colors) {
        for (let i = a * 3; i < b * 3; i++) m.instanceColor.array[i - a * 3] = colors[i];
        m.instanceColor.needsUpdate = true;
      }
      m.count = b - a;
      m.instanceMatrix.needsUpdate = true;
    }
    show();
  }
  return {
    meshes,
    fine,
    update,
    setOn(v) {
      on = v;
      show();
    },
    /** One of each on screen, wherever the camera is. */
    setWarming(v) {
      warming = v;
      if (v && meshes[0]?.count === 0 && places.length) write(0, 1);
      from = to = -1;
      show();
    },
    dispose() {
      for (const m of meshes) {
        m.geometry.dispose();
        m.dispose();
      }
    },
  };
}
