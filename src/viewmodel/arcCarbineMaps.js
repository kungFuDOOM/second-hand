/**
 * Surface maps for the Kestrel-9, painted once at boot: brushed and handled gunmetal, matte carbon weave and
 * rubber stipple. Each set is a colour map, a normal map and one roughness (G) + metalness (B) map, tileable.
 */
import * as THREE from 'three';

const SIZE = 256;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth value noise that repeats every `cells` lattice steps across the tile. */
function tileNoise(rand, cellsX, cellsY = cellsX) {
  const lattice = Float32Array.from({ length: cellsX * cellsY }, rand);
  const at = (x, y) => lattice[(((y % cellsY) + cellsY) % cellsY) * cellsX + (((x % cellsX) + cellsX) % cellsX)];
  const ease = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    const [x, y] = [u * cellsX, v * cellsY];
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [ease(x - ix), ease(y - iy)];
    const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
    const low = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
    return top * (1 - fy) + low * fy;
  };
}

function texture(data, srgb) {
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** `surface(u, v, i)` returns { h, c, r, m }: height, colour, roughness and metalness, each 0..1. */
function bake(surface, bump) {
  const height = new Float32Array(SIZE * SIZE);
  const color = new Uint8Array(SIZE * SIZE * 4);
  const orm = new Uint8Array(SIZE * SIZE * 4);
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const s = surface(x / SIZE, y / SIZE, i);
      height[i] = s.h;
      color.set([byte(s.c), byte(s.c), byte(s.c), 255], i * 4);
      orm.set([255, byte(s.r), byte(s.m), 255], i * 4);
    }
  }
  const h = (x, y) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (h(x - 1, y) - h(x + 1, y)) * bump;
      const dy = (h(x, y - 1) - h(x, y + 1)) * bump;
      const n = 1 / Math.hypot(dx, dy, 1);
      normal.set([byte(dx * n * 0.5 + 0.5), byte(dy * n * 0.5 + 0.5), byte(n * 0.5 + 0.5), 255], (y * SIZE + x) * 4);
    }
  }
  return { map: texture(color, true), normal: texture(normal, false), orm: texture(orm, false) };
}

/** Long and short scratches as a mask: bright bare metal in a dark finish. */
function scratchMask(rand, count) {
  const mask = new Float32Array(SIZE * SIZE);
  for (let k = 0; k < count; k++) {
    const angle = (rand() - 0.5) * 0.7 + (rand() < 0.25 ? 1.3 : 0);
    const len = 10 + rand() * rand() * 130;
    const depth = 0.25 + rand() * 0.75;
    let [x, y] = [rand() * SIZE, rand() * SIZE];
    for (let s = 0; s < len; s++) {
      const i = ((Math.floor(y) + SIZE) % SIZE) * SIZE + ((Math.floor(x) + SIZE) % SIZE);
      mask[i] = Math.max(mask[i], depth * Math.sin((Math.PI * s) / len));
      x = (x + Math.cos(angle) + SIZE) % SIZE;
      y = (y + Math.sin(angle) + SIZE) % SIZE;
    }
  }
  return mask;
}

function markTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.font = '800 54px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  g.fillText('KESTREL-9', 8, 36);
  g.font = '600 22px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  g.fillText('ASF RECOVERY   ARC / THERMAL   6.8 kV', 10, 78);
  g.fillRect(300, 18, 200, 8);
  for (let i = 0; i < 9; i++) g.fillRect(300 + i * 23, 32, 11, 18);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  return tex;
}

/** The charge ladder's fill: lit up to the middle, dead beyond it, with a hot leading edge. Slid along the studs. */
function ladderTexture() {
  const W = 256;
  const data = new Uint8Array(W * 4);
  for (let x = 0; x < W; x++) {
    const past = (x - W / 2) / W;
    const v = past < 0 ? 0.62 + 0.38 * Math.exp(past * 26) : 0.03 * Math.exp(-past * 60) + 0.02;
    data.set([v * 255, v * 255, v * 255, 255], x * 4);
  }
  const t = new THREE.DataTexture(data, W, 1, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function createArcCarbineMaps() {
  const rand = mulberry(90210247);
  const broad = tileNoise(rand, 5);
  const mid = tileNoise(rand, 22);
  const grain = tileNoise(rand, 9, 128); // drawn out along the gun: brushed
  const fine = tileNoise(rand, 128);
  const scratches = scratchMask(rand, 95);
  const steel = bake((u, v, i) => {
    const smear = broad(u, v);
    const s = scratches[i] > 0.12 ? scratches[i] : 0;
    return {
      h: 0.5 + grain(u, v) * 0.1 + fine(u, v) * 0.16 - s * 0.55,
      c: 0.58 + smear * 0.16 + (mid(u, v) - 0.5) * 0.12 + s * 0.3,
      r: 0.5 + smear * 0.34 + (grain(u, v) - 0.5) * 0.16 - s * 0.3,
      m: 0.9 + s * 0.1,
    };
  }, 1.5);
  // Twill: two over, two under, each tow rounded.
  const TOWS = 16;
  const carbon = bake((u, v) => {
    const [x, y] = [u * TOWS, v * TOWS];
    const over = (Math.floor(x) + Math.floor(y)) % 4 < 2;
    const across = over ? y % 1 : x % 1;
    const round = Math.sin(across * Math.PI);
    return { h: (over ? 0.55 : 0.3) + round * 0.4, c: (over ? 0.62 : 0.4) + round * 0.16 + (fine(u, v) - 0.5) * 0.08, r: 0.66 - round * 0.14 + broad(u, v) * 0.2, m: 0.3 };
  }, 1.1);
  const DOTS = 24;
  const stipple = bake((u, v) => {
    const row = Math.floor(v * DOTS);
    const x = ((u * DOTS + (row % 2) * 0.5) % 1) - 0.5;
    const y = ((v * DOTS) % 1) - 0.5;
    const dot = Math.max(0, 1 - (x * x + y * y) * 7.5);
    return { h: dot, c: 0.5 + dot * 0.2 + (broad(u, v) - 0.5) * 0.14, r: 0.86 + fine(u, v) * 0.12, m: 0 };
  }, 2.4);
  const mark = markTexture();
  const ladder = ladderTexture();
  return {
    steel,
    carbon,
    stipple,
    mark,
    ladder,
    dispose() {
      for (const set of [steel, carbon, stipple]) for (const t of Object.values(set)) t.dispose();
      mark.dispose();
      ladder.dispose();
    },
  };
}
