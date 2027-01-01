/**
 * Faces for the cast. The repo holds one head mesh and four male skins, so a new face is that head reshaped
 * in rest pose metres and its skin repainted: beard shadow and lines smoothed away, own skin tone, lips, eyes
 * and hair. Every head shares one atlas layout, and paint is placed by where a texel sits on the head, not by
 * its place in the atlas. Nobody here is modelled on a real person.
 */
import * as THREE from 'three';

const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (x, h, f, cx, ch, cf, r) => Math.exp(-((x - cx) ** 2 + (h - ch) ** 2 + (f - cf) ** 2) / (r * r));

const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth value noise in 0..1. */
export function noise(x, y) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [step(0, 1, x - i), step(0, 1, y - j)];
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

/** Height of the hairline at depth f: brow at the front, over the ear, down to the nape. */
const HAIRLINE = [[-0.1, 1.565], [-0.03, 1.575], [0.005, 1.612], [0.024, 1.655], [0.05, 1.683], [0.066, 1.668], [0.08, 1.69], [0.092, 1.722], [0.115, 1.735], [0.16, 1.742]];
function hairline(f) {
  if (f <= HAIRLINE[0][0]) return HAIRLINE[0][1];
  for (let i = 1; i < HAIRLINE.length; i++) {
    const [f1, h1] = HAIRLINE[i];
    if (f < f1) {
      const [f0, h0] = HAIRLINE[i - 1];
      return mix(h0, h1, (f - f0) / (f1 - f0));
    }
  }
  return HAIRLINE.at(-1)[1];
}
const onEar = (x, h, f) => step(0.066, 0.074, Math.abs(x)) * step(1.615, 1.63, h) * (1 - step(1.688, 1.7, h)) * step(0.0, 0.012, f) * (1 - step(0.062, 0.075, f));
/** 1 where hair grows. */
export const scalp = (x, h, f, soft = 0.012) => step(-soft, soft, h - hairline(f)) * (1 - onEar(x, h, f));

/**
 * The reshaping of one face. `soft` (0..1) takes the heavy brow, jaw and neck down and opens the eyes; `age`
 * leaves the cheeks lower; `size` scales the head; `volume(x, h, f)` is how far the hair stands off the scalp.
 */
export function shapeHead({ soft = 0.8, age = 0, size = 1, volume = null, jaw = 1, nose = 1 }) {
  return (p) => {
    const front = step(0.03, 0.11, p.z);
    // Jaw and chin: narrower and shorter toward the point of the chin.
    const low = 1 - step(1.575, 1.655, p.y);
    const face = step(1.5, 1.545, p.y);
    p.x *= 1 - 0.17 * soft * jaw * low * face * step(-0.01, 0.06, p.z);
    p.y += 0.007 * soft * jaw * (1 - step(1.545, 1.6, p.y)) * front * face;
    p.z -= 0.004 * soft * (1 - step(1.55, 1.59, p.y)) * front * face;
    // Brow ridge back, forehead a little fuller.
    p.z -= 0.006 * soft * (bump(p.x, p.y, p.z, 0.026, 1.7, 0.13, 0.02) + bump(p.x, p.y, p.z, -0.026, 1.7, 0.13, 0.02) + 0.6 * bump(p.x, p.y, p.z, 0, 1.692, 0.14, 0.018));
    p.z += 0.003 * soft * bump(p.x, p.y, p.z, 0, 1.735, 0.12, 0.03);
    // Smaller nose.
    const tip = bump(p.x, p.y, p.z, 0, 1.638, 0.165, 0.021);
    p.z -= 0.0075 * soft * nose * tip;
    p.x *= 1 - 0.2 * soft * nose * tip;
    p.y += 0.0022 * soft * nose * tip;
    // Eyes a little larger, the whole socket with them.
    for (const s of [1, -1]) {
      const k = 0.09 * soft * bump(p.x, p.y, 0, s * 0.0305, 1.6735, 0, 0.024) * step(0.07, 0.1, p.z);
      p.x += (p.x - s * 0.0305) * k;
      p.y += (p.y - 1.6735) * k * 1.25;
    }
    // Fuller lips, softer cheeks.
    const mouth = bump(p.x, p.y, p.z, 0, 1.6, 0.145, 0.02);
    p.y += (p.y - 1.6) * 0.22 * soft * mouth;
    p.z += 0.0018 * soft * mouth;
    for (const s of [1, -1]) {
      p.z += 0.003 * soft * (1 - age) * bump(p.x, p.y, p.z, s * 0.045, 1.645, 0.11, 0.024);
      p.y -= 0.004 * age * bump(p.x, p.y, p.z, s * 0.045, 1.6, 0.1, 0.03);
    }
    // Slimmer neck.
    const neck = 1 - step(1.5, 1.57, p.y);
    p.x *= 1 - 0.13 * soft * neck;
    p.z = mix(p.z, 0.036 + (p.z - 0.036) * 0.9, soft * neck);
    if (volume) {
      const grow = volume(p.x, p.y, p.z) * scalp(p.x, p.y, p.z, 0.02);
      if (grow > 0) {
        const [dx, dh, df] = [p.x, p.y - 1.67, p.z - 0.035];
        const r = Math.hypot(dx, dh, df) || 1;
        p.x += (dx / r) * grow;
        p.y += (dh / r) * grow;
        p.z += (df / r) * grow;
      }
    }
    // The head as a whole, about the top of the neck.
    const k = mix(1, size, step(1.5, 1.56, p.y));
    p.x *= k;
    p.y = 1.53 + (p.y - 1.53) * mix(1, size, step(1.5, 1.56, p.y));
    p.z = 0.04 + (p.z - 0.04) * k;
    return p;
  };
}

/** Brightness of a strand of hair at a spot on the head. */
const strand = (x, h, f, curl) => {
  const a = Math.atan2(x, -(f - 0.03)) * 26;
  const way = h * 9 + curl * 1.6 * Math.sin(h * 90 + a * 0.5);
  return 0.5 + 0.75 * noise(a * 3 + way, h * 14) + 0.35 * (noise(a * 9, h * 30) - 0.5) + 0.35 * (noise(a * 0.8, h * 22) - 0.5);
};

const places = new WeakMap();
/** Where each texel of a square head map sits on the head, in rest metres. Kept, since a crowd shares a few heads. */
function placeOf(geometry, scale, size) {
  if (!places.has(geometry)) places.set(geometry, new Map());
  const kept = places.get(geometry);
  if (kept.has(size)) return kept.get(size);
  const place = new Float32Array(size * size * 3);
  const { position, uv } = geometry.attributes;
  const index = geometry.index;
  const at = (v) => [(uv.getX(v) * 2 - 1) * size, uv.getY(v) * size, position.getX(v) * scale, position.getZ(v) * scale, -position.getY(v) * scale];
  const group = geometry.groups[0] ?? { start: 0, count: index.count };
  for (let i = group.start; i < group.start + group.count; i += 3) {
    if (uv.getX(index.getX(i)) < 0.5) continue;
    const [a, b, c] = [at(index.getX(i)), at(index.getX(i + 1)), at(index.getX(i + 2))];
    if (a[1] < size * 0.44) continue; // eyes, lashes, brows and teeth keep their own paint
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-6) continue;
    const edge = 0.35; // a little over the rim, against seams
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - 2)); y <= Math.min(size - 1, Math.max(a[1], b[1], c[1]) + 2); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - 2)); x <= Math.min(size - 1, Math.max(a[0], b[0], c[0]) + 2); x++) {
        const u = ((x + 0.5 - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y + 0.5 - a[1])) / area;
        const v = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (x + 0.5 - a[0]) * (b[1] - a[1])) / area;
        const inside = u >= 0 && v >= 0 && u + v <= 1;
        const o = (y * size + x) * 3;
        if (!inside && (place[o + 1] || u < -edge || v < -edge || u + v > 1 + edge)) continue;
        for (let k = 0; k < 3; k++) place[o + k] = a[2 + k] + (b[2 + k] - a[2 + k]) * u + (c[2 + k] - a[2 + k]) * v;
      }
    }
  }
  if (size <= 256) kept.set(size, place); // the large ones are used once or twice
  return place;
}

/**
 * The head half of the donor's atlas, repainted. `source` is its two to one colour map, `size` the edge of the
 * new square map. look: { skin, lips, iris, hair, brow, smooth (0..1), blush, curl }, colours as hex strings.
 */
export function paintFace(source, geometry, scale, look, size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const w = source.image.width / 2;
  ctx.drawImage(source.image, w, 0, w, source.image.height, 0, 0, size, size);
  const image = ctx.getImageData(0, 0, size, size);
  const px = image.data;

  const place = placeOf(geometry, scale, size);

  // The skin with the fine detail taken out, by way of a small copy.
  const small = document.createElement('canvas');
  small.width = small.height = 72;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(canvas, 0, 0, 72, 72);
  const blurred = document.createElement('canvas');
  blurred.width = blurred.height = size;
  const bctx = blurred.getContext('2d', { willReadFrequently: true });
  bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(small, 0, 0, size, size);
  const soft = bctx.getImageData(0, 0, size, size).data;
  // The donor's own tone, from the cheek below the eye.
  const own = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < size * size; i++) {
    const [x, h, f] = [place[i * 3], place[i * 3 + 1], place[i * 3 + 2]];
    if (h > 1.635 && h < 1.655 && Math.abs(x) > 0.025 && Math.abs(x) < 0.045 && f > 0.1) {
      for (let k = 0; k < 3; k++) own[k] += px[i * 4 + k];
      n += 1;
    }
  }
  for (let k = 0; k < 3; k++) own[k] = Math.max(1, own[k] / Math.max(1, n));

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [skin, lips, iris, hair] = [look.skin, look.lips, look.iris, look.hair].map(rgb);
  const brow = rgb(look.brow ?? look.hair);
  const { smooth = 0.8, blush = 0.12, curl = 0 } = look;
  for (let i = 0; i < size * size; i++) {
    const [x, h, f] = [place[i * 3], place[i * 3 + 1], place[i * 3 + 2]];
    const o = i * 4;
    const [tx, ty] = [(i % size) / size, Math.floor(i / size) / size];
    if (h === 0) {
      const r = Math.hypot(tx - 0.181, ty - 0.207);
      const grey = (px[o] * 0.3 + px[o + 1] * 0.6 + px[o + 2] * 0.1) / 255;
      if (r < 0.18) {
        // The eye: a clean white, then the iris in its own colour with a dark rim.
        const inIris = 1 - step(0.064, 0.07, r);
        const pupil = 1 - step(0.02, 0.025, r);
        const ray = 0.7 + 0.6 * noise(Math.atan2(ty - 0.207, tx - 0.181) * 14 + 50, r * 60);
        for (let k = 0; k < 3; k++) {
          const white = [196, 184, 176][k] * mix(1, 0.72, step(0.09, 0.17, r));
          const ring = iris[k] * ray * mix(1.15, 0.45, step(0.045, 0.068, r));
          px[o + k] = mix(mix(white, ring, inIris), 6, pupil);
        }
      } else if (ty < 0.185 && tx > 0.36 && tx < 0.71) {
        for (let k = 0; k < 3; k++) px[o + k] = brow[k] * (0.55 + grey * 1.6);
      } else if (tx > 0.74 && ty < 0.2) {
        // A lock of hair for buns, fringes and tails, strands running down.
        const s = 0.55 + 0.7 * noise(tx * 260, ty * 9) + 0.3 * (noise(tx * 700, ty * 20) - 0.5);
        for (let k = 0; k < 3; k++) px[o + k] = Math.min(255, hair[k] * s);
        px[o + 3] = 255;
      }
      continue;
    }
    // Lids, nostrils and the parting of the lips keep the donor's shading; the rest is evened out.
    const lids = Math.max(bump(x, h, 0, 0.0305, 1.674, 0, 0.017), bump(x, h, 0, -0.0305, 1.674, 0, 0.017)) * step(0.08, 0.1, f);
    const nostril = bump(x, h, 0, 0, 1.63, 0, 0.013) * step(0.12, 0.14, f);
    const mouth = Math.exp(-(((x / 0.0245) ** 2 + ((h - 1.6) / 0.0085) ** 2) ** 2)) * step(0.11, 0.125, f);
    const ear = onEar(x, h, f);
    const beard = 1 - step(1.62, 1.65, h);
    const keep = Math.max(lids, nostril, mouth * 0.8, ear * 0.7);
    const detail = mix(mix(0.55, 0.12, smooth), 1, keep);
    const tone = mix(mix(0.5, 0.1, Math.max(beard, smooth * 0.8)), 0.8, keep);
    const grown = scalp(x, h, f, 0.007 + 0.006 * noise(x * 900, f * 900));
    const red = blush * (bump(x, h, f, 0.046, 1.642, 0.1, 0.022) + bump(x, h, f, -0.046, 1.642, 0.1, 0.022) + 0.6 * bump(x, h, f, 0, 1.64, 0.16, 0.014));
    const pore = 1 + 0.035 * (noise(x * 1400, h * 1400 + f * 900) - 0.5);
    const lock = grown > 0 ? strand(x, h, f, curl) : 1;
    for (let k = 0; k < 3; k++) {
      const fine = (px[o + k] + 6) / (soft[o + k] + 6);
      const broad = Math.min(1.15, soft[o + k] / own[k]);
      let c = skin[k] * mix(1, broad, tone) * mix(1, Math.min(1.3, fine), detail) * pore;
      c = mix(c, c * [1.06, 0.72, 0.72][k], Math.min(1, red * 2));
      c = mix(c, lips[k] * mix(1, Math.min(1.2, fine), 0.8), mouth * 0.85);
      px[o + k] = Math.min(255, mix(c, hair[k] * lock, grown));
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'cast-face';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  // Head coordinates start half way across the donor's atlas.
  texture.repeat.set(2, 1);
  texture.offset.set(-1, 0);
  return texture;
}
