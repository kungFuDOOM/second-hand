import * as THREE from 'three';

/**
 * Small hard-surface modelling kit for the procedural long guns (longGun.js): chamfered boxes, chamfered
 * side profiles and lathed tubes in the viewmodel's centimetre space (+Z muzzle, +Y up, +X screen left).
 * Everything one moving part draws with one material is merged into a single mesh. Chamfers carry a
 * brighter vertex colour, which reads as finish rubbed off the edges.
 */
const EDGE = 1.95; // chamfer brightness against the flat beside it
const UV_SCALE = 1 / 9; // one texture tile every 9 cm

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _n = new THREE.Vector3();

export function createGunPart() {
  const sinks = new Map(); // material name -> { pos, nor, uv, col }
  const sink = (mat) => {
    if (!sinks.has(mat)) sinks.set(mat, { pos: [], nor: [], uv: [], col: [] });
    return sinks.get(mat);
  };

  function vertex(s, p, n, tint) {
    s.pos.push(p[0], p[1], p[2]);
    s.nor.push(n[0], n[1], n[2]);
    // Box projection along the dominant normal axis.
    const ax = Math.abs(n[0]);
    const ay = Math.abs(n[1]);
    const az = Math.abs(n[2]);
    if (ax >= ay && ax >= az) s.uv.push(p[2] * UV_SCALE, p[1] * UV_SCALE);
    else if (ay >= az) s.uv.push(p[2] * UV_SCALE, p[0] * UV_SCALE);
    else s.uv.push(p[0] * UV_SCALE, p[1] * UV_SCALE);
    s.col.push(tint, tint, tint);
  }

  /** Flat polygon (fan), wound so it faces away from `inside`. */
  function face(mat, pts, inside, tint = 1) {
    const s = sink(mat);
    _n.crossVectors(
      _a.set(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]),
      _b.set(pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2])
    );
    if (_n.lengthSq() < 1e-12) return;
    _n.normalize();
    let mid = [0, 0, 0];
    for (const p of pts) mid = mid.map((v, i) => v + p[i] / pts.length);
    const out = (mid[0] - inside[0]) * _n.x + (mid[1] - inside[1]) * _n.y + (mid[2] - inside[2]) * _n.z;
    const order = out >= 0 ? pts : [...pts].reverse();
    const n = out >= 0 ? [_n.x, _n.y, _n.z] : [-_n.x, -_n.y, -_n.z];
    for (let i = 1; i < order.length - 1; i++) {
      vertex(s, order[0], n, tint);
      vertex(s, order[i], n, tint);
      vertex(s, order[i + 1], n, tint);
    }
  }

  const part = {
    /** Box with chamfered edges, optionally pitched (rad, about X) round its own centre. */
    box(mat, [cx, cy, cz], [w, h, d], { c = 0.18, pitch = 0, roll = 0, tint = 1, edge = EDGE } = {}) {
      const k = Math.min(c, w * 0.45, h * 0.45, d * 0.45);
      const hs = [w / 2, h / 2, d / 2];
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const place = ([x, y, z]) => {
        const xr = x * cr - y * sr;
        const yr = x * sr + y * cr;
        return [cx + xr, cy + yr * cp - z * sp, cz + yr * sp + z * cp];
      };
      const mid = [cx, cy, cz];
      // Corner of the box on axis `axis`'s face: full extent there, pulled in by the chamfer elsewhere.
      const corner = (axis, sgn) => place(sgn.map((s, i) => s * (i === axis ? hs[i] : hs[i] - k)));
      for (let axis = 0; axis < 3; axis++) {
        const u = (axis + 1) % 3;
        const v = (axis + 2) % 3;
        for (const side of [1, -1]) {
          const at = (su, sv) => {
            const s = [0, 0, 0];
            s[axis] = side;
            s[u] = su;
            s[v] = sv;
            return s;
          };
          face(mat, [corner(axis, at(1, 1)), corner(axis, at(-1, 1)), corner(axis, at(-1, -1)), corner(axis, at(1, -1))], mid, tint);
          // Edge between this face and the +/-u face.
          for (const su of [1, -1]) {
            const p = at(su, 1);
            const q = at(su, -1);
            face(mat, [corner(axis, p), corner(axis, q), corner(u, q), corner(u, p)], mid, tint * edge);
          }
        }
      }
      for (const x of [1, -1]) {
        for (const y of [1, -1]) {
          for (const z of [1, -1]) face(mat, [0, 1, 2].map((axis) => corner(axis, [x, y, z])), mid, tint * edge);
        }
      }
      return part;
    },

    /** Side profile of [z, y] points extruded to +/-`half` in X, with chamfered rims. */
    slab(mat, points, half, { c = 0.2, x = 0, tint = 1, edge = EDGE } = {}) {
      const n = points.length;
      let area = 0;
      for (let i = 0; i < n; i++) {
        const [z0, y0] = points[i];
        const [z1, y1] = points[(i + 1) % n];
        area += z0 * y1 - z1 * y0;
      }
      const pts = area > 0 ? points : [...points].reverse();
      const inset = pts.map((p, i) => {
        const a = pts[(i + n - 1) % n];
        const b = pts[(i + 1) % n];
        const e0 = new THREE.Vector2(p[0] - a[0], p[1] - a[1]).normalize();
        const e1 = new THREE.Vector2(b[0] - p[0], b[1] - p[1]).normalize();
        const n0 = new THREE.Vector2(-e0.y, e0.x);
        const n1 = new THREE.Vector2(-e1.y, e1.x);
        const m = n0.clone().add(n1);
        m.multiplyScalar(c / Math.max(0.35, 1 + n0.dot(n1)));
        return [p[0] + m.x, p[1] + m.y];
      });
      const tris = THREE.ShapeUtils.triangulateShape(inset.map((p) => new THREE.Vector2(p[0], p[1])), []);
      for (const side of [1, -1]) {
        const xo = x + side * half;
        const xi = x + side * (half - c);
        for (const t of tris) {
          const p = t.map((i) => [xo, inset[i][1], inset[i][0]]);
          face(mat, p, [x, p[0][1], p[0][2]], tint);
        }
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const quad = [
            [xo, inset[i][1], inset[i][0]],
            [xo, inset[j][1], inset[j][0]],
            [xi, pts[j][1], pts[j][0]],
            [xi, pts[i][1], pts[i][0]],
          ];
          // A point just inside the rim, so concave profiles wind the right way too.
          const ez = pts[j][0] - pts[i][0];
          const ey = pts[j][1] - pts[i][1];
          const len = Math.hypot(ez, ey) || 1;
          face(mat, quad, [x, (pts[i][1] + pts[j][1]) / 2 + (ez / len) * half, (pts[i][0] + pts[j][0]) / 2 - (ey / len) * half], tint * edge);
        }
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ez = pts[j][0] - pts[i][0];
        const ey = pts[j][1] - pts[i][1];
        const h = half - c;
        face(
          mat,
          [[x + h, pts[i][1], pts[i][0]], [x + h, pts[j][1], pts[j][0]], [x - h, pts[j][1], pts[j][0]], [x - h, pts[i][1], pts[i][0]]],
          [x, (pts[i][1] + pts[j][1]) / 2 + ez, (pts[i][0] + pts[j][0]) / 2 - ey],
          tint
        );
      }
      return part;
    },

    /**
     * Turned part along Z about (x, y): `profile` is a list of [z, radius, tint?]. `flutes` cuts that many
     * grooves of depth `fluteDepth` between the z range `fluteSpan`.
     */
    lathe(mat, [x, y], profile, { seg = 20, flutes = 0, fluteDepth = 0.2, fluteSpan = null, from = 0, to = Math.PI * 2, tint = 1 } = {}) {
      const s = sink(mat);
      const steps = flutes > 0 ? flutes * 6 : seg;
      const rad = (r, z, a) => {
        if (!flutes || !fluteSpan || z < fluteSpan[0] || z > fluteSpan[1]) return r;
        return r - fluteDepth * Math.max(0, Math.cos(a * flutes)) ** 0.6;
      };
      const point = (i, k) => {
        const a = from + ((to - from) * k) / steps;
        const r = rad(profile[i][1], profile[i][0], a);
        return [x + Math.sin(a) * r, y + Math.cos(a) * r, profile[i][0]];
      };
      for (let i = 0; i < profile.length - 1; i++) {
        const [z0, r0, t0 = 1] = profile[i];
        const [z1, r1] = profile[i + 1];
        const slope = (r0 - r1) / Math.max(1e-4, Math.hypot(z1 - z0, r1 - r0));
        const flat = Math.sqrt(Math.max(0, 1 - slope * slope));
        const dir = z1 >= z0 ? 1 : -1; // a profile that turns back on itself is the inside of a bore
        for (let k = 0; k < steps; k++) {
          const quad = [point(i, k), point(i, k + 1), point(i + 1, k + 1), point(i + 1, k)];
          const normal = (kk) => {
            const a = from + ((to - from) * kk) / steps;
            let g = 0;
            if (flutes && fluteSpan && z0 >= fluteSpan[0] && z1 <= fluteSpan[1]) g = Math.sin(a * flutes) * -0.55 * (Math.cos(a * flutes) > 0 ? 1 : 0);
            const nx = Math.sin(a) * flat * dir + Math.cos(a) * g;
            const ny = Math.cos(a) * flat * dir - Math.sin(a) * g;
            const l = Math.hypot(nx, ny, slope) || 1;
            return [nx / l, ny / l, slope / l];
          };
          const na = normal(k);
          const nb = normal(k + 1);
          const tri = dir > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
          const ns = [na, nb, nb, na];
          for (const v of tri) vertex(s, quad[v], ns[v], t0 * tint);
        }
      }
      return part;
    },

    /** One mesh per material used, inside a group. */
    build(name, materials) {
      const group = new THREE.Group();
      group.name = name;
      for (const [mat, s] of sinks) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
        const mesh = new THREE.Mesh(g, materials[mat]);
        mesh.name = `${name}-${mat}`;
        mesh.frustumCulled = false;
        group.add(mesh);
      }
      return group;
    },
  };
  return part;
}

/**
 * Tiling wear set shared by every long gun material: brushed and scratched albedo, matching roughness and
 * metalness, and a normal map from the same height field, so scratches catch the light.
 */
export function createWearTextures(size = 256) {
  let seed = 4127;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const height = new Float32Array(size * size);
  const bare = new Float32Array(size * size); // 0 = finish, 1 = bare metal
  const at = (x, y) => (((y % size) + size) % size) * size + (((x % size) + size) % size);

  // Broad mottling: three octaves of tiling value noise.
  const mottle = new Float32Array(size * size);
  for (const [cells, amp] of [[6, 0.5], [16, 0.3], [40, 0.2]]) {
    const grid = Float32Array.from({ length: cells * cells }, rand);
    const g = (x, y) => grid[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const fy = (y / size) * cells;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
        const sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
        const top = g(ix, iy) + (g(ix + 1, iy) - g(ix, iy)) * sx;
        const low = g(ix, iy + 1) + (g(ix + 1, iy + 1) - g(ix, iy + 1)) * sx;
        mottle[y * size + x] += (top + (low - top) * sy) * amp;
      }
    }
  }
  // Fine bead-blasted grain.
  for (let i = 0; i < height.length; i++) height[i] = rand() * 0.22;
  // Scratches, mostly along the bore (U runs along Z), with a few chips.
  for (let n = 0; n < 130; n++) {
    let x = rand() * size;
    let y = rand() * size;
    const len = 6 + rand() * 46;
    const dy = (rand() - 0.5) * 0.5;
    const depth = 0.35 + rand() * 0.6;
    for (let k = 0; k < len; k++) {
      const i = at(Math.floor(x), Math.floor(y));
      const fade = Math.sin((k / len) * Math.PI);
      height[i] = Math.min(height[i], 0.1 - depth * fade);
      bare[i] = Math.max(bare[i], fade * depth);
      x += 1;
      y += dy;
    }
  }
  for (let n = 0; n < 60; n++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 0.8 + rand() * 2.2;
    for (let y = -3; y <= 3; y++) {
      for (let x = -3; x <= 3; x++) {
        if (Math.hypot(x, y) > r) continue;
        const i = at(Math.floor(cx + x), Math.floor(cy + y));
        height[i] = -0.5;
        bare[i] = 0.8;
      }
    }
  }

  const albedo = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const m = mottle[i];
      const v = Math.min(255, 168 + m * 46 + bare[i] * 80 + height[i] * 18);
      albedo.set([v, v, v, 255], i * 4);
      const rough = 205 + (m - 0.5) * 90 - bare[i] * 95;
      orm.set([255, Math.max(60, Math.min(255, rough)), 255, 255], i * 4);
      const dx = (height[at(x - 1, y)] - height[at(x + 1, y)]) * 1.1;
      const dy = (height[at(x, y - 1)] - height[at(x, y + 1)]) * 1.1;
      const l = Math.hypot(dx, dy, 1);
      normal.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], i * 4);
    }
  }
  const make = (data, srgb) => {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: make(albedo, true), orm: make(orm, false), normal: make(normal, false) };
}
