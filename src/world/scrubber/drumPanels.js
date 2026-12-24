/**
 * The orange burner hatches on the 2650 intake drums: chipped enamel over steel, a pressed rim, bolts, a
 * stencil and three hot louvres. One painted height field gives colour, normal, roughness and metalness, so
 * every chip and bolt answers the same lamps. All hatches share one mesh and one draw call.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const W = 0.52; // metres
const H = 0.6;
const DEPTH = 0.05;
const TW = 256;
const TH = 296;
const BOLTS = [[0.034, 0.034], [W - 0.034, 0.034], [0.034, H - 0.034], [W - 0.034, H - 0.034]];
const LOUVRES = [0.47, 0.41, 0.35]; // heights of the slot centres
const LOUVRE_HALF = [0.15, 0.011];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function makeNoise(rand) {
  const N = 64;
  const grid = Float32Array.from({ length: N * N }, rand);
  const at = (x, y) => grid[(y & (N - 1)) * N + (x & (N - 1))];
  const value = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = smooth(0, 1, x - xi);
    const fy = smooth(0, 1, y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
    return a + (b - a) * fy;
  };
  return (x, y) => value(x, y) * 0.55 + value(x * 2.1 + 9.3, y * 2.1 + 4.7) * 0.3 + value(x * 4.3 + 1.9, y * 4.3 + 7.1) * 0.15;
}

/** Black ink stencil and hazard strip, read back as a mask. */
function paintStencil() {
  const canvas = document.createElement('canvas');
  canvas.width = TW;
  canvas.height = TH;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 ${TW * 0.15}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
  g.fillText('BURNER 04', TW / 2, TH * 0.565, TW * 0.72);
  g.font = `700 ${TW * 0.065}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
  g.fillText('HOT SURFACE  KEEP CLEAR', TW / 2, TH * 0.655, TW * 0.7);
  g.beginPath();
  g.rect(TW * 0.15, TH * 0.75, TW * 0.7, TH * 0.085);
  g.clip();
  const step = TW * 0.115;
  for (let x = -step; x < TW; x += step) {
    g.beginPath();
    g.moveTo(x, TH * 0.84);
    g.lineTo(x + step * 0.9, TH * 0.745);
    g.lineTo(x + step * 1.4, TH * 0.745);
    g.lineTo(x + step * 0.5, TH * 0.84);
    g.fill();
  }
  return g.getImageData(0, 0, TW, TH).data;
}

function paintMaps(rand) {
  const noise = makeNoise(rand);
  const ink = paintStencil();
  let [r, g, b] = [0, 0, 0];
  const mix = (tr, tg, tb, t) => {
    r += (tr - r) * t;
    g += (tg - g) * t;
    b += (tb - b) * t;
  };
  const height = new Float32Array(TW * TH); // millimetres
  const layers = ['color', 'normal', 'orm', 'glow'].map(() => new ImageData(TW, TH));
  const [color, normal, orm, glow] = layers.map((l) => l.data);
  const set = (data, i, x, y, z) => {
    data[i] = x;
    data[i + 1] = y;
    data[i + 2] = z;
    data[i + 3] = 255;
  };
  for (let py = 0; py < TH; py++) {
    for (let px = 0; px < TW; px++) {
      const k = py * TW + px;
      const i = k * 4;
      const x = ((px + 0.5) / TW) * W;
      const y = (1 - (py + 0.5) / TH) * H; // up from the bottom edge
      const edge = Math.min(x, W - x, y, H - y);
      const n = noise(x * 34, y * 34);
      const fine = noise(x * 150 + 5, y * 150);

      // Shape: rolled edge, a pressed groove inside it, domed bolts, louvres under small hoods.
      const groove = 1 - smooth(0.003, 0.008, Math.abs(edge - 0.062));
      let h = 5 * smooth(0, 0.014, edge) - 2.4 * groove;
      let bolt = 0;
      let ring = 0;
      let drip = 0;
      for (const [bx, by] of BOLTS) {
        const d = Math.hypot(x - bx, y - by);
        bolt = Math.max(bolt, 1 - smooth(0.0115, 0.0135, d));
        ring = Math.max(ring, 1 - smooth(0.013, 0.024, d));
        if (d < 0.0135) h += 3.4 * Math.sqrt(1 - (d / 0.0135) ** 2);
        if (y < by) drip = Math.max(drip, (1 - smooth(0.003, 0.012, Math.abs(x - bx))) * (1 - smooth(0.02, 0.17, by - y)));
      }
      let slot = 0;
      let soot = 0;
      for (const ly of LOUVRES) {
        const ox = Math.max(0, Math.abs(x - W / 2) - LOUVRE_HALF[0]);
        const dy = y - ly;
        slot = Math.max(slot, (1 - smooth(0, 0.004, ox)) * (1 - smooth(LOUVRE_HALF[1] - 0.003, LOUVRE_HALF[1], Math.abs(dy))));
        const above = dy - LOUVRE_HALF[1];
        if (above > 0) h += 3.2 * (1 - smooth(0, 0.003, ox)) * (1 - smooth(0.002, 0.018, above));
        if (above > -0.004) soot = Math.max(soot, (1 - smooth(0, 0.05, ox)) * (1 - smooth(0, 0.075, above)));
      }
      h -= 5 * slot;

      // Enamel chips off the corners, the groove lip, bolt heads and slot ends first.
      const exposed = Math.max(1 - smooth(0.002, 0.03, edge), ring * 0.8, groove * 0.4, soot * 0.35);
      const chip = smooth(0.76, 0.79, n + exposed * 0.27) * (1 - slot);
      const halo = smooth(0.7, 0.78, n + exposed * 0.27) * (1 - chip);
      h -= 0.7 * chip;
      height[k] = h + (fine - 0.5) * 0.35;

      const stain = clamp01(drip * (0.5 + n * 0.8) + halo * 0.75);
      const grime = clamp01((1 - smooth(0.0, 0.2, y)) * n * 0.9 + groove * 0.55 + soot * 0.75 * (0.5 + n * 0.6));
      const inked = (ink[i + 3] / 255) * smooth(0.36, 0.46, fine * 0.5 + (1 - n) * 0.5 + 0.08) * (1 - chip);

      const tone = 0.86 + (n - 0.5) * 0.42 + (fine - 0.5) * 0.12;
      r = 226 * tone;
      g = 96 * tone;
      b = 14 * tone;
      mix(24, 22, 21, inked * 0.88);
      mix(74, 36, 20, stain * 0.8);
      mix(30, 25, 22, grime * 0.7);
      const steel = 108 + fine * 62;
      mix(steel, steel * 0.97, steel * 0.92, chip * 0.92);
      mix(92, 88, 84, bolt * 0.6 * (1 - chip));
      mix(12, 8, 6, slot);
      set(color, i, r, g, b);

      const metal = clamp01(chip * 0.9 + bolt * 0.5) * (1 - slot);
      let rough = 0.56 + (n - 0.5) * 0.36 + (fine - 0.5) * 0.14;
      rough += (0.86 - rough) * clamp01(stain * 0.9 + grime * 0.75 + slot);
      rough += (0.36 + fine * 0.16 - rough) * chip;
      set(orm, i, 255, clamp01(rough) * 255, metal * 255);

      const heat = slot * (0.55 + 0.45 * noise(x * 20, y * 60)) * (1 - 0.5 * smooth(0.06, 0.15, Math.abs(x - W / 2)));
      set(glow, i, heat * 255, heat * 255, heat * 255);
    }
  }
  const mmPerPixel = (W * 1000) / TW;
  const at = (x, y) => height[Math.min(TH - 1, Math.max(0, y)) * TW + Math.min(TW - 1, Math.max(0, x))];
  for (let py = 0; py < TH; py++) {
    for (let px = 0; px < TW; px++) {
      const nx = (at(px - 1, py) - at(px + 1, py)) / (2 * mmPerPixel);
      const ny = (at(px, py + 1) - at(px, py - 1)) / (2 * mmPerPixel);
      const inv = 127.5 / Math.hypot(nx, ny, 1);
      set(normal, (py * TW + px) * 4, 127.5 + nx * inv, 127.5 + ny * inv, 127.5 + inv);
    }
  }
  return layers.map((image, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = TW;
    canvas.height = TH;
    canvas.getContext('2d').putImageData(image, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = i === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  });
}

/** panels: { x, y, z, face } with (x, y, z) the centre of the back and `face` +1 or -1 along Z. */
export function createDrumPanels(panels, layer, rand) {
  const [map, normalMap, orm, emissiveMap] = paintMaps(rand);
  const material = new THREE.MeshStandardMaterial({
    map, normalMap, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1,
    emissive: '#ff4a08', emissiveMap, emissiveIntensity: 1.1,
  });
  const parts = panels.map(({ x, y, z, face }) => {
    const box = new THREE.BoxGeometry(W, H, DEPTH);
    // The four sides take a sliver of the painted edge instead of a squashed copy of the whole face.
    const uv = box.attributes.uv;
    for (let i = 0; i < 16; i++) uv.setXY(i, i < 8 ? uv.getX(i) * 0.03 : uv.getX(i), i < 8 ? uv.getY(i) : uv.getY(i) * 0.03);
    if (face < 0) box.rotateY(Math.PI);
    box.translate(x, y, z + face * (DEPTH / 2));
    return box;
  });
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'scrubber-drum-panels';
  mesh.layers.set(layer);
  mesh.receiveShadow = true;
  return {
    mesh,
    material,
    dispose() {
      geometry.dispose();
      material.dispose();
      for (const tex of [map, normalMap, orm, emissiveMap]) tex.dispose();
    },
  };
}
