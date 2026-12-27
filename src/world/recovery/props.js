/**
 * Loose things for level 5, in both eras: turned boxes, instanced chairs, books and boxes, clocks, draped sheets,
 * trolleys and lamps. The two dressing files (labDressing.js, libraryDressing.js) say where they stand.
 * Rules: anything without a collider is thin, flat, overhead, or hugs a wall or a piece of cover.
 */
import * as THREE from 'three';
import { seededRandom } from '../scrubber/scrubberLevel.js';

const NO_SHADOW = { castShadow: false };
const FLAT = { castShadow: false, receiveShadow: true };
const GHOST = { castShadow: false, receiveShadow: false };

export function createProps({ N, T, X, vis, cyl, bar, col, push, current, newBatcher, notices, spineMaterial, owned }) {
  const rand = seededRandom(90210);

  // --- Turned boxes: a piece of furniture is built round its own middle, front towards +z --------------------
  /** `put(mat, x0, y0, z0, x1, y1, z1, opts)` in the axes of something standing at x, z and turned by `ry`. */
  function local(layer, x, y, z, ry) {
    const [c, s] = [Math.cos(ry), Math.sin(ry)];
    const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const put = (mat, x0, y0, z0, x1, y1, z1, o = {}) => {
      const [wx, wz] = at((x0 + x1) / 2, (z0 + z1) / 2);
      push.addBox(layer, mat, wx, y + (y0 + y1) / 2, wz, x1 - x0, y1 - y0, z1 - z0, { rot: [0, ry, 0], segments: 1, ...o });
    };
    put.at = at;
    put.rod = (mat, lx, ly, lz, r, h, o = {}) => {
      const [wx, wz] = at(lx, lz);
      push.addCylinder(layer, mat, wx, y + ly, wz, r, o.r1 ?? r, h, o.seg ?? 10, { rot: [0, ry, 0], ...NO_SHADOW, ...o });
    };
    put.note = (kind, w, lx, ly, lz, o = {}) => {
      const [wx, wz] = at(lx, lz);
      notices.note(current().group, layer, kind, w, wx, y + ly, wz, o.flat === undefined ? { rotY: ry, ...o } : { ...o, flat: ry + o.flat });
    };
    return put;
  }

  // --- Instanced pieces ----------------------------------------------------------------------------------------
  const kinds = new Map();
  /** `build(put)` draws one at the origin. Returns `(x, y, z, ry, { tilt, scale, color })` to stand one somewhere. */
  function instanced(name, layer, build, { shadow = true, fine = false } = {}) {
    const parts = [];
    const holder = new THREE.Group();
    const b = newBatcher();
    build((mat, x0, y0, z0, x1, y1, z1, o = {}) => b.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, { segments: 1, castShadow: shadow, ...o }), b);
    for (const m of b.flush(holder)) parts.push({ geometry: m.geometry, material: m.material, castShadow: m.castShadow });
    owned.push(...parts.map((p) => p.geometry));
    kinds.set(name, { layer, parts, fine, spots: new Map() });
    return place(name);
  }
  const place = (name) => (x, y, z, ry = 0, { tilt = 0, roll = 0, scale = [1, 1, 1], color = null } = {}) => {
    const { spots, fine } = kinds.get(name);
    const group = fine ? current().fine : current().group;
    if (!spots.has(group)) spots.set(group, []);
    spots.get(group).push({ x, y, z, ry, tilt, roll, scale, color });
  };
  // Books: one box each, coloured per instance.
  const bookGeo = new THREE.BoxGeometry(1, 1, 1);
  owned.push(bookGeo);
  kinds.set('book', { layer: T, parts: [{ geometry: bookGeo, material: spineMaterial, castShadow: false }], fine: true, spots: new Map() });
  const book = place('book');
  const CLOTH = ['#5e2018', '#7c3c1c', '#27392c', '#22324a', '#94703a', '#4a3420', '#6e2a2a', '#3a2430', '#a08a60', '#2c2a28', '#3e5244'].map((c) => new THREE.Color(c));

  function flushInstances() {
    const meshes = [];
    const [m, q, e, p, s] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), new THREE.Vector3()];
    for (const [name, kind] of kinds) {
      for (const [group, spots] of kind.spots) {
        for (const part of kind.parts) {
          const mesh = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
          spots.forEach((o, i) => {
            m.compose(p.set(o.x, o.y, o.z), q.setFromEuler(e.set(o.tilt, o.ry, o.roll, 'YXZ')), s.fromArray(o.scale));
            mesh.setMatrixAt(i, m);
            if (o.color) mesh.setColorAt(i, o.color);
          });
          mesh.name = `recovery-${name}`;
          mesh.layers.set(kind.layer);
          mesh.castShadow = part.castShadow;
          mesh.receiveShadow = true;
          mesh.computeBoundingSphere();
          group.add(mesh);
          meshes.push(mesh);
        }
      }
    }
    return meshes;
  }

  /** A shelf's worth of real books along x, standing at `z` with their spines towards `n` (+1 or -1 on z). */
  function bookRow(x0, x1, y, z, n, { tall = 0.27, depth = 0.17, gaps = 0.1 } = {}) {
    let x = x0;
    while (x < x1 - 0.03) {
      const color = CLOTH[Math.floor(rand() * CLOTH.length)];
      const run = 1 + Math.floor(rand() * 6);
      const [w, h] = [0.026 + rand() * 0.034, tall * (0.72 + rand() * 0.28)];
      for (let i = 0; i < run && x + w < x1; i++) {
        const lean = i === run - 1 && rand() < 0.12 ? 0.16 : 0;
        const d = depth * (0.86 + rand() * 0.14);
        book(x + w / 2, y + h / 2, z + n * (d / 2 - depth / 2), 0, { scale: [w * 0.95, h, d], roll: lean, color });
        x += w + (lean ? 0.04 : 0);
      }
      if (rand() < gaps) x += 0.05 + rand() * 0.16;
    }
  }
  /** Books lying in a pile. */
  function bookPile(x, y, z, count = 4) {
    let top = y;
    for (let i = 0; i < count; i++) {
      const h = 0.026 + rand() * 0.03;
      book(x + (rand() - 0.5) * 0.04, top + h / 2, z + (rand() - 0.5) * 0.04, rand() * 0.7 - 0.35, { roll: Math.PI / 2, scale: [h, 0.24 + rand() * 0.06, 0.17 + rand() * 0.04], color: CLOTH[Math.floor(rand() * CLOTH.length)] });
      top += h;
    }
  }

  // --- Clocks ------------------------------------------------------------------------------------------------------
  /** Round wall clock facing `n` ([x, z]). */
  function wallClock(layer, x, y, z, n, r = 0.3) {
    const rot = n[0] ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
    push.addCylinder(layer, layer === N ? 'labPaint' : 'walnut', x + n[0] * 0.05, y, z + n[1] * 0.05, r * 1.12, r * 1.12, 0.1, 24, { rot, ...NO_SHADOW });
    notices.note(current().group, layer, layer === N ? 'labClock' : 'hallClock', r * 1.9, x + n[0] * 0.105, y, z + n[1] * 0.105, { rotY: Math.atan2(n[0], n[1]), glow: layer === N ? 0 : 0.12 });
  }
  /** A long case clock: plinth, trunk with a glazed door, hood and dial. */
  function longcase(layer, x, z, ry, h = 2.15) {
    const wood = layer === N ? 'oldWood' : 'walnut';
    const metal = layer === N ? 'oldBrass' : 'brass';
    const o = { boxUvScale: 1.1 };
    const put = local(layer, x, 0, z, ry);
    put(wood, -0.27, 0, -0.17, 0.27, 0.46, 0.17, { bevel: 0.02, ...o });
    put(wood, -0.2, 0.46, -0.14, 0.2, h - 0.62, 0.13, o);
    put(wood, -0.26, h - 0.62, -0.17, 0.26, h - 0.08, 0.16, { bevel: 0.02, ...o });
    put(wood, -0.3, h - 0.1, -0.2, 0.3, h - 0.03, 0.2, { bevel: 0.02, ...o });
    put(wood, -0.16, h - 0.03, -0.12, 0.16, h + 0.06, 0.12, { bevel: 0.03, ...o });
    put(layer === N ? 'oldLens' : 'screenDead', -0.12, 0.62, 0.13, 0.12, h - 0.76, 0.137, NO_SHADOW);
    put.rod(metal, 0, h - 1.0, 0.145, 0.008, 0.52, { seg: 6 });
    put.rod(metal, 0, h - 1.3, 0.146, 0.075, 0.012, { seg: 16, rot: [Math.PI / 2, ry, 0] });
    put.note(layer === N ? 'caseClock' : 'hallClock', 0.4, 0, h - 0.35, 0.166);
    for (const s of [-1, 1]) put.rod(metal, s * 0.235, h - 0.35, 0.15, 0.018, 0.5, { seg: 8 });
  }

  // --- Cloth ---------------------------------------------------------------------------------------------------------
  /** A sheet thrown over something `w` by `d` and `h` high, reaching to `hem` above the floor. */
  function drape(layer, mat, x, y, z, ry, w, d, h, hem = 0.06) {
    const n = 14;
    const geo = new THREE.PlaneGeometry(2, 2, n, n);
    const p = geo.attributes.position;
    const seed = rand() * 40;
    const over = 0.45; // how much of the grid hangs
    for (let i = 0; i < p.count; i++) {
      const [u, v] = [p.getX(i), p.getY(i)];
      const [fu, fv] = [Math.abs(u) / (1 - over), Math.abs(v) / (1 - over)];
      const fall = Math.max(0, Math.max(fu, fv) - 1) / (over / (1 - over));
      const [su, sv] = [Math.sign(u) * Math.min(1, fu), Math.sign(v) * Math.min(1, fv)];
      const along = fu > fv ? v * d : u * w;
      const fold = Math.sin(along * 9 + seed) * 0.6 + Math.sin(along * 17 + seed * 2) * 0.4;
      const out = fall * (0.05 + 0.045 * fold);
      const sag = fall > 0 ? 0 : 0.035 * Math.cos(su * 1.57) * Math.cos(sv * 1.57);
      p.setXYZ(i, su * (w / 2) + (fu > 1 ? Math.sign(u) * out : 0), h - sag - fall * (h - hem) - (fall > 0.9 ? 0.03 * fold : 0), -(sv * (d / 2)) - (fv > 1 ? Math.sign(v) * out : 0));
    }
    geo.computeVertexNormals();
    push.push(layer, mat, geo, { pos: [x, y, z], rot: [0, ry, 0], boxUvScale: 0.6 });
    geo.dispose();
  }

  // --- Small things ---------------------------------------------------------------------------------------------------
  function mug(layer, x, y, z, mat = 'labCream') {
    push.addCylinder(layer, mat, x, y + 0.05, z, 0.042, 0.038, 0.1, 10, NO_SHADOW);
    push.addCylinder(layer, layer === N ? 'rubber' : 'leather', x, y + 0.092, z, 0.036, 0.036, 0.004, 10, GHOST);
    push.addBox(layer, mat, x + 0.055, y + 0.05, z, 0.03, 0.05, 0.012, NO_SHADOW);
  }
  /** A run of cable lying on the floor through `points` ([x, z]). */
  function cable(points, r = 0.028, mat = 'rubber') {
    for (let i = 1; i < points.length; i++) bar(N, mat, [points[i - 1][0], r * 0.8, points[i - 1][1]], [points[i][0], r * 0.8, points[i][1]], r * 2, FLAT);
  }

  return { rand, local, instanced, flushInstances, book, bookRow, bookPile, wallClock, longcase, drape, mug, cable, NO_SHADOW, FLAT, GHOST };
}
