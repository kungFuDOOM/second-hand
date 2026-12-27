/**
 * Procedural PBR maps for the Halden R-6: brushed gunmetal, carbon twill and grip stipple, each as albedo,
 * normal and one packed roughness (G) / metalness (B) texture, plus the plasma flow, reticle and stencil.
 */
import * as THREE from 'three';

const N = 256;
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

function texture(data, w, h, { srgb = false, clamp = false } = {}) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Bakes `sample(i, x, y) -> { h, c, r, m }` (height, tint, roughness, metalness) into a map set. */
function bake(sample, relief) {
  const h = new Float32Array(N * N);
  const albedo = new Uint8Array(N * N * 4);
  const orm = new Uint8Array(N * N * 4);
  const normal = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const s = sample(i, x, y);
      h[i] = s.h;
      const c = byte(s.c);
      albedo.set([c, c, c, 255], i * 4);
      orm.set([255, byte(s.r), byte(s.m), 255], i * 4);
    }
  }
  const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * relief;
      const dy = (at(x, y - 1) - at(x, y + 1)) * relief;
      const l = Math.hypot(dx, dy, 1);
      normal.set([byte(dx / l / 2 + 0.5), byte(dy / l / 2 + 0.5), byte(1 / l / 2 + 0.5), 255], (y * N + x) * 4);
    }
  }
  return { map: texture(albedo, N, N, { srgb: true }), orm: texture(orm, N, N), normal: texture(normal, N, N) };
}

/** Tiling value noise. */
function noiseField(rand, cells) {
  const g = Float32Array.from({ length: cells * cells }, rand);
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [u, v] = [(x / N) * cells, (y / N) * cells];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [a, b] = [s(u - i), s(v - j)];
    const at = (p, q) => g[(q % cells) * cells + (p % cells)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

/** A small SDF-drawn reticle: ring, dot and four ticks. */
function reticleTexture() {
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  const line = (d, w) => Math.max(0, 1 - Math.abs(d) / w);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const [dx, dy] = [x + 0.5 - S / 2, y + 0.5 - S / 2];
      const r = Math.hypot(dx, dy);
      const tick = r > 33 && r < 48 ? Math.max(line(dx, 1.8), line(dy, 1.8)) : 0;
      const v = Math.max(line(r - 30, 1.9), r < 3 ? 1 : Math.max(0, 1 - (r - 3) / 1.5), tick) + 0.16 * Math.exp(-((r - 30) ** 2) / 40) + 0.3 * Math.exp(-(r * r) / 50);
      const b = byte(v);
      data.set([b, b, b, b], (y * S + x) * 4);
    }
  }
  return texture(data, S, S, { clamp: true });
}

/** Maker's stencil. Needs a canvas, so it is blank outside a browser. */
function markTexture() {
  if (typeof document === 'undefined') return texture(new Uint8Array(4), 1, 1);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.font = '700 50px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText('HALDEN  R-6', 4, 38);
  ctx.font = '600 23px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText('EM ACCELERATOR', 262, 24);
  ctx.fillText('14 kJ  /  CAUTION HV', 262, 52);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createRifleMaps() {
  let seed = 97;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  // Brushed steel: hairlines along the gun, a few real scratches, handling polish and grime in patches.
  const hair = Float32Array.from({ length: N * N }, rand);
  const brushed = (x, y) => {
    let v = 0;
    for (let k = 0; k < 14; k++) v += hair[y * N + ((x + k * 3) % N)];
    return v / 14 - 0.5;
  };
  const scratch = new Float32Array(N * N);
  for (let i = 0; i < 46; i++) {
    const [x, y, len, depth, slope] = [rand() * N, rand() * N, 10 + rand() * 60, 0.25 + rand() * 0.6, (rand() - 0.5) * 0.7];
    for (let k = 0; k < len; k++) scratch[((Math.floor(y + k * slope) + N) % N) * N + (Math.floor(x + k) % N)] += depth * Math.sin((k / len) * Math.PI);
  }
  const [broad, mid] = [noiseField(rand, 4), noiseField(rand, 13)];
  const steel = bake((i, x, y) => {
    const b = brushed(x, y);
    const s = Math.min(1, scratch[i]);
    const grime = Math.max(0, broad(x, y) * 0.65 + mid(x, y) * 0.5 - 0.52) * 1.7;
    return { h: b * 0.7 - s * 0.55 + grime * 0.1, c: 0.84 + b * 0.35 + s * 0.4 - grime * 0.42, r: 0.6 + b * 0.5 - s * 0.25 + grime * 0.45, m: 1 - grime * 0.55 };
  }, 0.9);

  // Carbon: 2x2 twill, each tow a rounded bundle.
  const carbon = bake((i, x, y) => {
    const tow = 8;
    const [cx, cy] = [Math.floor(x / tow), Math.floor(y / tow)];
    const over = (((cx + cy) % 4) + 4) % 4 < 2;
    const across = ((over ? y : x) % tow) / tow - 0.5;
    const dome = 1 - 4 * across * across;
    const fibre = hair[(over ? y * N + (x >> 3) : x * N + (y >> 3)) % (N * N)] - 0.5;
    return { h: dome * 0.5 + fibre * 0.12, c: (over ? 0.95 : 0.62) + fibre * 0.16, r: (over ? 0.5 : 0.72) + mid(x, y) * 0.16, m: 0.6 };
  }, 0.8);

  // Stipple: moulded pips on an offset grid, polished flat where the hand wears.
  const stipple = bake((i, x, y) => {
    const p = 8;
    const row = Math.floor(y / p);
    const [dx, dy] = [((x + (row % 2) * (p / 2)) % p) - p / 2 + 0.5, (y % p) - p / 2 + 0.5];
    const pip = Math.max(0, 1 - (dx * dx + dy * dy) / 9);
    const worn = broad(x, y);
    return { h: pip * (0.9 - worn * 0.35), c: 0.7 + pip * 0.3, r: 0.94 - pip * worn * 0.3, m: 0 };
  }, 0.75);

  // Charge strip: a dim bed with bright packets, scrolled along the bore.
  const W = 128;
  const flowData = new Uint8Array(W * 4);
  for (let x = 0; x < W; x++) {
    const t = x / W;
    const packet = Math.exp(-(((t - 0.5) * 7) ** 2)) + 0.45 * Math.exp(-(((((t + 0.28) % 1) - 0.5) * 16) ** 2));
    const v = 0.42 + 0.58 * Math.min(1, packet);
    flowData.set([byte(v * v), byte(0.3 * v + 0.7 * v * v), byte(v), 255], x * 4);
  }
  const flow = texture(flowData, W, 1);

  const reticle = reticleTexture();
  const mark = markTexture();
  return {
    steel, carbon, stipple, flow, reticle, mark,
    dispose() {
      for (const set of [steel, carbon, stipple]) for (const t of Object.values(set)) t.dispose();
      for (const t of [flow, reticle, mark]) t.dispose();
    },
  };
}
