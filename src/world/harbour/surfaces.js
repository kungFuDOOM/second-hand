/**
 * Procedural PBR surfaces for Old Harbour, baked once at boot: shuttered concrete, wet slab, riveted plate,
 * corrugated iron, hazard paint and sacking. Each is a tiling albedo, a tangent normal and one packed
 * roughness (G) / metalness (B) texture, so stone stays dull where bare steel, rust and paint do not.
 */
import * as THREE from 'three';

const TAU = Math.PI * 2;
const byte = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const step = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, k) => a + (b - a) * k;
/** Distance from `x` to the nearest line of a grid with `n` lines per tile, in tiles. */
const grid = (x, n) => {
  const f = x * n - Math.floor(x * n);
  return Math.min(f, 1 - f) / n;
};

function randomSource(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** Tiling value noise with `cx` by `cy` cells over the tile. */
function noise(rand, cx, cy = cx) {
  const g = Float32Array.from({ length: cx * cy }, rand);
  return (u, v) => {
    const x = u * cx;
    const y = v * cy;
    const i = Math.floor(x);
    const j = Math.floor(y);
    let a = x - i;
    let b = y - j;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    const i0 = i % cx;
    const i1 = (i0 + 1) % cx;
    const j0 = (j % cy) * cx;
    const j1 = ((j + 1) % cy) * cx;
    return (g[j0 + i0] * (1 - a) + g[j0 + i1] * a) * (1 - b) + (g[j1 + i0] * (1 - a) + g[j1 + i1] * a) * b;
  };
}

/** `paint(o, u, v)` fills o = { h, r, g, b, rough, metal } for one texel; `relief` is metres of height per tile. */
function bake(size, relief, paint) {
  const h = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const o = { h: 0, r: 0, g: 0, b: 0, rough: 1, metal: 0 };
  for (let y = 0, i = 0; y < size; y++) {
    for (let x = 0; x < size; x++, i++) {
      paint(o, (x + 0.5) / size, (y + 0.5) / size);
      h[i] = o.h;
      const k = i * 4;
      albedo[k] = byte(o.r);
      albedo[k + 1] = byte(o.g);
      albedo[k + 2] = byte(o.b);
      orm[k] = 255;
      orm[k + 1] = byte(o.rough);
      orm[k + 2] = byte(o.metal);
      albedo[k + 3] = orm[k + 3] = 255;
    }
  }
  const scale = relief * size * 0.5;
  for (let y = 0, i = 0; y < size; y++) {
    const up = (y === size - 1 ? 0 : y + 1) * size;
    const down = (y === 0 ? size - 1 : y - 1) * size;
    for (let x = 0; x < size; x++, i++) {
      const dx = (h[y * size + (x === 0 ? size - 1 : x - 1)] - h[y * size + (x === size - 1 ? 0 : x + 1)]) * scale;
      const dy = (h[down + x] - h[up + x]) * scale;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const k = i * 4;
      normal[k] = byte(dx * l * 0.5 + 0.5);
      normal[k + 1] = byte(dy * l * 0.5 + 0.5);
      normal[k + 2] = byte(l * 0.5 + 0.5);
      normal[k + 3] = 255;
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

/** Cast in shutters: lifts of boards, form tie holes, cold joints, and water that found its way out of them. */
function wall(size) {
  const rand = randomSource(1207);
  const [broad, mid, fine, grit] = [noise(rand, 5), noise(rand, 17), noise(rand, 61), noise(rand, 211)];
  const [run, blot] = [noise(rand, 90, 3), noise(rand, 7)];
  const boards = Float32Array.from({ length: 24 }, rand);
  return bake(size, 0.0085, (o, u, v) => {
    const b = broad(u, v);
    const m = mid(u, v);
    const f = fine(u, v);
    const g = grit(u, v);
    const board = Math.floor(v * 24);
    const plank = boards[board];
    const lift = Math.min(grid(v, 2), grid(u + (v > 0.5 ? 0.25 : 0), 2));
    const seam = 1 - step(0.0016, 0.0046, lift);
    const boardLine = 1 - step(0.0005, 0.002, grid(v, 24));
    // Two ties per panel, each a plugged cone.
    const tu = (u * 4 + 0.5) % 1 - 0.5;
    const tv = (v * 4 + 0.5 + 0.5) % 1 - 0.5;
    const tie = Math.hypot(tu, tv) / 4;
    const hole = 1 - step(0.0045, 0.0075, tie);
    const pit = step(0.8, 0.94, g) * step(0.4, 0.7, m);
    const spall = step(0.66, 0.74, b * 0.6 + m * 0.4);
    // Runs hang below the joints, in some places only.
    const below = 1 - ((v * 2) % 1);
    const wet = step(0.5, 0.78, run(u, v)) * step(0.42, 0.7, blot(u, v)) * (0.35 + 0.65 * (1 - below));
    const rustRun = tie < 0.05 && tv < 0 && Math.abs(tu) < 0.035 + 0.02 * f ? (1 - Math.abs(tu) / 0.055) * (1 + tv * 2) * step(0.45, 0.65, b) : 0;
    o.h = plank * 0.16 + f * 0.12 + g * 0.05 - seam * 0.9 - boardLine * 0.2 - hole * 0.9 - pit * 0.5 - spall * (0.5 + 0.4 * f);
    let c = 0.5 + (b - 0.5) * 0.2 + (m - 0.5) * 0.12 + (f - 0.5) * 0.08 + (plank - 0.5) * 0.09;
    c *= (1 - seam * 0.5) * (1 - hole * 0.6) * (1 - pit * 0.35) * (1 - wet * 0.42) * (1 + spall * 0.14);
    const lime = step(0.62, 0.86, run(u + 0.37, v)) * step(0.55, 0.78, blot(u, v + 0.4)) * 0.16;
    o.r = c * (1.0 + rustRun * 0.25) + lime;
    o.g = c * (1.0 - rustRun * 0.24) + lime;
    o.b = c * (1.0 - rustRun * 0.5) + lime * 0.94;
    o.rough = 0.9 - wet * 0.5 + (f - 0.5) * 0.12 - (plank - 0.5) * 0.06;
    o.metal = 0;
  });
}

/** Trafficked slab: saw cut joints, wandering cracks, exposed aggregate, tyre polish. */
function floor(size) {
  const rand = randomSource(3391);
  const [broad, mid, fine, grit] = [noise(rand, 4), noise(rand, 13), noise(rand, 53), noise(rand, 233)];
  const [crackA, crackB] = [noise(rand, 6), noise(rand, 19)];
  return bake(size, 0.007, (o, u, v) => {
    const b = broad(u, v);
    const m = mid(u, v);
    const f = fine(u, v);
    const g = grit(u, v);
    const joint = 1 - step(0.0014, 0.004, Math.min(grid(u, 2), grid(v, 2)));
    const c1 = Math.abs(crackA(u, v) * 0.72 + crackB(u, v) * 0.28 - 0.5);
    const crack = (1 - step(0.0015, 0.007, c1)) * step(0.42, 0.62, b);
    const stone = step(0.6, 0.8, g) * step(0.36, 0.66, m);
    const pit = step(0.86, 0.96, g) * 0.6;
    o.h = f * 0.22 + b * 0.5 + stone * 0.24 - joint * 1.0 - crack * 0.9 - pit * 0.5;
    let c = 0.44 + (b - 0.5) * 0.2 + (m - 0.5) * 0.16 + (f - 0.5) * 0.08 + stone * 0.09;
    c *= (1 - joint * 0.6) * (1 - crack * 0.6) * (1 - pit * 0.3);
    o.r = c * (1.02 + (m - 0.5) * 0.08);
    o.g = c;
    o.b = c * (0.98 - (m - 0.5) * 0.08);
    o.rough = 0.84 - step(0.5, 0.8, m) * 0.22 + (f - 0.5) * 0.12 + joint * 0.1;
    o.metal = 0;
  });
}

/** Ship's plate: lapped sheets, dome rivets down every seam, paint going to bright steel and then to rust. */
function plate(size) {
  const rand = randomSource(77);
  const [broad, mid, fine] = [noise(rand, 6), noise(rand, 23), noise(rand, 97)];
  const drip = noise(rand, 70, 5);
  return bake(size, 0.009, (o, u, v) => {
    const f = fine(u, v);
    const wear = broad(u, v) * 0.5 + mid(u, v) * 0.38 + f * 0.12;
    const su = grid(u, 2);
    const sv = grid(v, 2);
    const seam = 1 - step(0.001, 0.0035, Math.min(su, sv));
    // Rivets stand in a row either side of the seams.
    const row = 24;
    const ru = Math.hypot(Math.abs(su - 0.018), grid(v + 0.5 / row, row));
    const rv = Math.hypot(Math.abs(sv - 0.018), grid(u + 0.5 / row, row));
    const r = Math.min(ru, rv) / 0.0074;
    const rivet = r < 1 ? Math.sqrt(1 - r * r) : 0;
    const ring = r >= 1 && r < 1.5 ? 1 - (r - 1) * 2 : 0;
    const edge = 1 - step(0.004, 0.03, Math.min(su, sv));
    const rust = step(0.56, 0.66, wear + edge * 0.1 + ring * 0.12 + (drip(u, v) - 0.5) * 0.16);
    const bare = step(0.5, 0.56, wear + edge * 0.08 + rivet * 0.05) * (1 - rust);
    const paint = 1 - rust - bare;
    o.h = rivet * 0.85 - seam * 0.9 + paint * 0.12 - rust * f * 0.35 + mid(u, v) * 0.1;
    const shade = (1 - seam * 0.55) * (1 - ring * 0.4) * (0.92 + (f - 0.5) * 0.16);
    o.r = (paint * 0.66 + bare * 0.74 + rust * (0.42 + f * 0.14)) * shade;
    o.g = (paint * 0.66 + bare * 0.75 + rust * (0.22 + f * 0.08)) * shade;
    o.b = (paint * 0.66 + bare * 0.77 + rust * (0.13 + f * 0.03)) * shade;
    o.rough = paint * 0.5 + bare * 0.34 + rust * 0.92 + (f - 0.5) * 0.14;
    o.metal = paint * 0.35 + bare * 0.96 + rust * 0.2;
  });
}

/** Corrugated sheet, rusting up from the laps. */
function corrugated(size) {
  const rand = randomSource(909);
  const [broad, mid, fine] = [noise(rand, 5), noise(rand, 19), noise(rand, 89)];
  const drip = noise(rand, 48, 4);
  return bake(size, 0.03, (o, u, v) => {
    const wave = 0.5 + 0.5 * Math.sin(u * TAU * 16);
    const lap = 1 - step(0.002, 0.006, grid(v, 2));
    const f = fine(u, v);
    const rot = broad(u, v) * 0.42 + mid(u, v) * 0.24 + drip(u, v) * 0.34 + (1 - ((v * 2) % 1)) * 0.1;
    const rust = step(0.5, 0.64, rot);
    const deep = step(0.66, 0.76, rot);
    o.h = wave * 0.7 - lap * 0.3 + f * 0.04 * rust;
    const shade = (0.72 + 0.28 * wave) * (1 - lap * 0.5);
    o.r = mix(0.56, mix(0.44, 0.26, deep), rust) * shade * (0.92 + f * 0.16);
    o.g = mix(0.6, mix(0.22, 0.13, deep), rust) * shade * (0.92 + f * 0.16);
    o.b = mix(0.63, mix(0.12, 0.08, deep), rust) * shade * (0.92 + f * 0.16);
    o.rough = mix(0.42, 0.9, rust) + (f - 0.5) * 0.12;
    o.metal = mix(0.85, 0.18, rust);
  });
}

/** Hazard stripes on steel, most of the paint still there. */
function hazard(size) {
  const rand = randomSource(515);
  const [broad, mid, fine] = [noise(rand, 7), noise(rand, 27), noise(rand, 101)];
  return bake(size, 0.004, (o, u, v) => {
    const f = fine(u, v);
    const p = ((u + v) * 5) % 1;
    const yellow = step(0.0, 0.02, p) * (1 - step(0.5, 0.52, p));
    const wear = broad(u, v) * 0.45 + mid(u, v) * 0.4 + f * 0.15;
    const chip = step(0.57, 0.61, wear);
    const rust = step(0.63, 0.69, wear);
    const grime = 0.72 + 0.28 * step(0.25, 0.6, 1 - mid(u + 0.3, v));
    o.h = (1 - chip) * 0.4 + f * 0.1;
    o.r = mix(mix(mix(0.07, 0.86, yellow), 0.5, chip), 0.36, rust) * grime;
    o.g = mix(mix(mix(0.07, 0.56, yellow), 0.5, chip), 0.18, rust) * grime;
    o.b = mix(mix(mix(0.075, 0.06, yellow), 0.52, chip), 0.1, rust) * grime;
    o.rough = mix(mix(0.5, 0.36, chip), 0.9, rust) + (f - 0.5) * 0.14;
    o.metal = mix(mix(0.05, 0.9, chip), 0.2, rust);
  });
}

/** Wet hessian: a coarse weave, sagging folds, mud. */
function sacking(size) {
  const rand = randomSource(2024);
  const [broad, mid, fine] = [noise(rand, 6), noise(rand, 21), noise(rand, 90)];
  const threads = 72;
  return bake(size, 0.006, (o, u, v) => {
    const warp = Math.abs(Math.sin(u * Math.PI * threads));
    const weft = Math.abs(Math.sin(v * Math.PI * threads));
    const over = (Math.floor(u * threads) + Math.floor(v * threads)) % 2 === 0;
    const weave = over ? warp : weft;
    const m = mid(u, v);
    const mud = step(0.5, 0.75, broad(u, v) * 0.6 + m * 0.4);
    o.h = weave * 0.35 + broad(u, v) * 0.9 + m * 0.5;
    const c = (0.5 + weave * 0.16 + (fine(u, v) - 0.5) * 0.14) * (1 - mud * 0.45);
    o.r = c * 1.02;
    o.g = c * 0.92;
    o.b = c * 0.72;
    o.rough = 0.95 - mud * 0.25;
    o.metal = 0;
  });
}

/** `low` halves the two big sheets for phones. */
export function createHarbourSurfaces({ low = false } = {}) {
  const sets = {
    wall: wall(low ? 512 : 1024),
    floor: floor(low ? 512 : 1024),
    plate: plate(low ? 256 : 512),
    corrugated: corrugated(low ? 256 : 512),
    hazard: hazard(low ? 256 : 512),
    sacking: sacking(256),
  };
  return {
    ...sets,
    dispose() {
      for (const s of Object.values(sets)) for (const t of Object.values(s)) t.dispose();
    },
  };
}
