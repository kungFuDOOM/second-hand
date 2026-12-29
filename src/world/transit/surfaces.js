/** Level 6's own baked surfaces: the setts of the tramway and the lapped, riveted plate of its girders. */
import * as THREE from 'three';
import { seededRandom } from '../scrubber/scrubberLevel.js';

const byte = (v) => Math.max(0, Math.min(255, v * 255));

/** Smooth noise on an n by n grid that wraps at the edges. */
function noise(rand, n) {
  const g = Float32Array.from({ length: n * n }, rand);
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * n;
    const y = (((v % 1) + 1) % 1) * n;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - i, y - j];
    const [a, b] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
    const [i0, i1, j0, j1] = [i % n, (i + 1) % n, (j % n) * n, ((j + 1) % n) * n];
    return (g[j0 + i0] * (1 - a) + g[j0 + i1] * a) * (1 - b) + (g[j1 + i0] * (1 - a) + g[j1 + i1] * a) * b;
  };
}

/** `paint(o, u, v)` fills { h, r, g, b, rough, metal } for one texel; `relief` scales height into the normal map. */
export function bake(size, relief, paint) {
  const h = new Float32Array(size * size);
  const [albedo, orm, normal] = [0, 1, 2].map(() => new Uint8Array(size * size * 4).fill(255));
  const o = { h: 0, r: 0, g: 0, b: 0, rough: 1, metal: 0 };
  for (let i = 0; i < size * size; i++) {
    paint(o, ((i % size) + 0.5) / size, (Math.floor(i / size) + 0.5) / size);
    h[i] = o.h;
    albedo.set([byte(o.r), byte(o.g), byte(o.b)], i * 4);
    orm.set([255, byte(o.rough), byte(o.metal)], i * 4);
  }
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const k = relief * size * 0.5;
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * k;
      const dy = (at(x, y - 1) - at(x, y + 1)) * k;
      const l = 1 / Math.hypot(dx, dy, 1);
      normal.set([byte(dx * l * 0.5 + 0.5), byte(dy * l * 0.5 + 0.5), byte(l * 0.5 + 0.5)], i * 4);
    }
  }
  const make = (data, srgb) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: make(albedo, true), orm: make(orm, false), normal: make(normal, false) };
}

/** Granite setts in courses, polished on top, dark and damp in the joints. */
function setts(size) {
  const rand = seededRandom(24111006);
  const [broad, fine] = [noise(rand, 5), noise(rand, 90)];
  const [rows, cols] = [14, 8];
  const tone = Float32Array.from({ length: rows * cols }, rand);
  return bake(size, 0.03, (o, u, v) => {
    const row = Math.floor(v * rows);
    const cu = u * cols + (row % 2) * 0.5;
    const col = Math.floor(cu) % cols;
    const wob = (fine(u * 0.3, v * 0.3) - 0.5) * 0.08;
    const ex = Math.min(cu - Math.floor(cu), 1 - (cu - Math.floor(cu))) * 1.75 + wob;
    const ey = Math.min(v * rows - row, 1 - (v * rows - row)) + wob;
    const d = Math.min(ex, ey);
    const stone = Math.min(1, Math.max(0, (d - 0.05) / 0.13));
    const t = tone[row * cols + col];
    const g = fine(u, v);
    const base = 0.3 + t * 0.16 + (g - 0.5) * 0.1 + (broad(u, v) - 0.5) * 0.1;
    const s = stone * stone * (3 - 2 * stone);
    o.h = s * (0.75 + t * 0.2) + g * 0.05;
    o.r = (0.13 + (base * (1.02 + t * 0.1) - 0.13) * s);
    o.g = (0.115 + (base * 0.96 - 0.115) * s);
    o.b = (0.1 + (base * (0.94 - t * 0.08) - 0.1) * s);
    o.rough = 0.95 - s * (0.34 + t * 0.14) + (g - 0.5) * 0.12;
    o.metal = 0;
  });
}

/** Painted girder plate: lap joints, two rows of rivets along each, rust weeping under them. */
function girder(size) {
  const rand = seededRandom(18890214);
  const [broad, mid, fine, run] = [noise(rand, 4), noise(rand, 19), noise(rand, 83), noise(rand, 61)];
  return bake(size, 0.02, (o, u, v) => {
    const pu = (u * 2) % 1;
    const pv = (v * 2) % 1;
    const eu = Math.min(pu, 1 - pu);
    const ev = Math.min(pv, 1 - pv);
    const lap = eu < 0.09 || ev < 0.09 ? 1 : 0;
    const spot = (a, b) => Math.hypot(((a * 9) % 1) - 0.5, (b - 0.052) * 9);
    const r = Math.min(ev < 0.1 ? spot(pu, ev) : 1, eu < 0.1 ? spot(pv, eu) : 1);
    const dome = Math.max(0, 1 - (r / 0.24) ** 2);
    const rust = Math.max(0, Math.min(1, (mid(u, v) * 0.6 + broad(u, v) * 0.5 + run(u, v * 0.12) * 0.35 - 0.86 + lap * 0.07) * 4));
    const g = fine(u, v);
    const paint = 0.6 + (g - 0.5) * 0.07 + (broad(u, v) - 0.5) * 0.14 + dome * 0.05;
    o.h = lap * 0.32 + dome * 0.6 + (mid(u, v) - 0.5) * 0.1 + rust * g * 0.2;
    o.r = paint + (0.34 - paint) * rust;
    o.g = paint + (0.17 - paint) * rust;
    o.b = paint + (0.08 - paint) * rust;
    o.rough = 0.5 + rust * 0.4 + (g - 0.5) * 0.14;
    o.metal = 0.25 * (1 - rust);
  });
}

export function createTransitSurfaces({ low = false } = {}) {
  const sets = { setts: setts(low ? 256 : 512), girder: girder(low ? 256 : 512) };
  return {
    ...sets,
    dispose() {
      for (const s of Object.values(sets)) for (const t of Object.values(s)) t.dispose();
    },
  };
}
