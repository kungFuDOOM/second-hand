import * as THREE from 'three';

/**
 * Add-on plates for armored troopers (spec.armored): layered pauldrons, a throat guard, a chest slab,
 * a helmet crest and a tall back pack with canisters. They are appended to the trooper's own skinned
 * geometry, so an armored soldier is still one mesh, one material and one draw call, and the extra
 * bulk is in the silhouette and the shadow.
 *
 * Authored in rest pose metres: x toward the soldier's left, h up, f forward. The mesh bind space is
 * (x, -f, h) / scale. Every plate samples a small patch of the ASF atlas (both tiers share the layout).
 */
const ATLAS = 1024;
const PATCH = Object.freeze({
  plate: Object.freeze([228, 306, 254, 332]), // x0, y0, x1, y1 in atlas pixels: bare painted plate
  accent: Object.freeze([785, 104, 793, 112]), // accent paint
  weave: Object.freeze([117, 597, 131, 611]), // dark undersuit weave
  steel: Object.freeze([600, 168, 610, 178]), // dark bare metal
  cloth: Object.freeze([460, 750, 486, 776]), // coat fabric
  glow: Object.freeze([651, 611, 663, 615]), // lit in the emission map, in the look's emissive tint
});

const _p = new THREE.Vector3();
const _q = new THREE.Vector3();
const _r = new THREE.Vector3();
const _n = new THREE.Vector3();

export function createSink() {
  return { pos: [], nor: [], uv: [], bone: [], hang: [], idx: [] };
}

function pushVertex(sink, p, n, patch, u, v, bone, hang) {
  const [x0, y0, x1, y1] = PATCH[patch] ?? patch; // a name above, or the caller's own spot in another atlas
  sink.pos.push(p.x, p.y, p.z);
  sink.nor.push(n.x, n.y, n.z);
  sink.uv.push((x0 + (x1 - x0) * u) / ATLAS, (y0 + (y1 - y0) * v) / ATLAS);
  sink.bone.push(bone);
  // Hanging cloth hands over from its bone to `hang.bone` between two heights.
  const w = hang ? Math.min(1, Math.max(0, (hang.from - p.y) / (hang.from - hang.to))) : 0;
  sink.hang.push(w > 0 ? [hang.bone, w] : null);
  return sink.bone.length - 1;
}

/**
 * A curved plate of even thickness over surface(u, v, out), u and v in 0..1. `center(u, v, out)` is a
 * point behind the plate and tells the outside from the inside. `rows` places the v rings unevenly.
 */
export function addShell(sink, { surface, center, thickness, nu, nv, rows = null, bone, hang = null, patch = 'plate' }) {
  const outer = [];
  const inner = [];
  const normals = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = rows ? rows[j] : j / nv;
      const e = 1e-3;
      surface(Math.min(1, u + e), v, _p);
      surface(Math.max(0, u - e), v, _q);
      _n.subVectors(_p, _q);
      surface(u, Math.min(1, v + e), _p);
      surface(u, Math.max(0, v - e), _q);
      _n.cross(_r.subVectors(_p, _q)).normalize();
      const p = surface(u, v, new THREE.Vector3());
      if (_n.dot(_r.subVectors(p, center(u, v, _q))) < 0) _n.negate();
      normals.push(_n.clone());
      inner.push(p);
      outer.push(p.clone().addScaledVector(_n, thickness));
    }
  }
  const at = (i, j) => j * (nu + 1) + i;
  // Wind each quad so that it faces `out`.
  const quad = (pts, out, uvs, smooth) => {
    _n.crossVectors(_p.subVectors(pts[1], pts[0]), _q.subVectors(pts[2], pts[0]));
    const flip = _n.dot(out) < 0;
    _n.normalize();
    if (flip) _n.negate();
    const flat = _n.clone();
    const ids = pts.map((p, k) => pushVertex(sink, p, smooth ? smooth[k] : flat, patch, uvs[k][0], uvs[k][1], bone, hang));
    if (flip) sink.idx.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
    else sink.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
  };
  const back = new THREE.Vector3();
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const k = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const uvs = [[i / nu, j / nv], [(i + 1) / nu, j / nv], [(i + 1) / nu, (j + 1) / nv], [i / nu, (j + 1) / nv]];
      const ns = k.map((n) => normals[n]);
      quad(k.map((n) => outer[n]), ns[0], uvs, ns);
      quad(k.map((n) => inner[n]), back.copy(ns[0]).negate(), uvs, null);
    }
  }
  const rim = (a, b, inside) => {
    const out = new THREE.Vector3().subVectors(outer[a], outer[inside]);
    quad([outer[a], outer[b], inner[b], inner[a]], out, [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], null);
  };
  for (let i = 0; i < nu; i++) {
    rim(at(i, 0), at(i + 1, 0), at(i, 1));
    rim(at(i, nv), at(i + 1, nv), at(i, nv - 1));
  }
  for (let j = 0; j < nv; j++) {
    rim(at(0, j), at(0, j + 1), at(1, j));
    rim(at(nu, j), at(nu, j + 1), at(nu - 1, j));
  }
}

export const mix = (a, b, t) => a + (b - a) * t;

function buildPlates(low) {
  const sink = createSink();
  const set = (out, x, h, f) => out.set(x, h, f);
  const seg = low ? 5 : 12;

  for (const side of [1, -1]) {
    const arm = side > 0 ? 'UpperArmL' : 'UpperArmR';
    // Half cylinders around the upper arm (level in the rest pose); u goes round, v runs outboard.
    const lame = (x0, x1, r0, r1, thickness, patch, reach) =>
      addShell(sink, {
        surface: (u, v, out) => {
          const a = mix(-reach, reach, u);
          const r = mix(r0, r1, v);
          return set(out, side * mix(x0, x1, v), 1.418 + r * Math.cos(a), 0.038 + r * 0.98 * Math.sin(a));
        },
        center: (u, v, out) => set(out, side * mix(x0, x1, v), 1.418, 0.038),
        thickness,
        nu: seg,
        nv: low ? 1 : 3,
        bone: arm,
        patch,
      });
    lame(0.15, 0.255, 0.12, 0.132, 0.018, 'plate', 1.5);
    lame(0.248, 0.322, 0.114, 0.122, 0.015, 'plate', 1.32);
    lame(0.236, 0.252, 0.142, 0.143, 0.012, 'accent', 1.4);
  }

  // Throat guard: open at the front so the respirator stays clear, highest behind the head.
  addShell(sink, {
    surface: (u, v, out) => {
      const a = mix(-2.35, 2.35, u); // 0 is straight back
      const height = mix(0.055, 0.115, Math.cos(a) * 0.5 + 0.5);
      const flare = 1 + 0.1 * v;
      return set(out, 0.166 * flare * Math.sin(a), 1.452 + height * v, 0.035 - 0.152 * flare * Math.cos(a));
    },
    center: (u, v, out) => set(out, 0, 1.452, 0.035),
    thickness: 0.016,
    nu: low ? 7 : 18,
    nv: low ? 1 : 2,
    bone: 'Chest',
  });

  // Chest slab, tapered toward the belly.
  addShell(sink, {
    surface: (u, v, out) => {
      const x = mix(-1, 1, u);
      const half = mix(0.092, 0.122, Math.min(1, v * 1.8));
      return set(out, x * half, mix(1.19, 1.375, v), 0.257 - 0.045 * x * x - 0.05 * Math.max(0, v - 0.7));
    },
    center: (u, v, out) => set(out, 0, mix(1.19, 1.375, v), 0),
    thickness: 0.022,
    nu: low ? 4 : 10,
    nv: low ? 2 : 5,
    bone: 'Chest',
  });

  // Helmet crest from the brow to the nape.
  const crest = (half, lift, thickness, from, to, patch) =>
    addShell(sink, {
      surface: (u, v, out) => {
        const a = mix(from, to, v);
        return set(out, mix(-half, half, u), 1.7 + (0.136 + lift) * Math.cos(a), 0.043 + (0.145 + lift) * Math.sin(a));
      },
      center: (u, v, out) => set(out, 0, 1.7, 0.043),
      thickness,
      nu: 2,
      nv: low ? 5 : 12,
      bone: 'Head',
      patch,
    });
  crest(0.034, -0.004, 0.024, 0.62, -1.5, 'plate');
  crest(0.011, 0.016, 0.01, 0.5, -1.4, 'accent');

  // Back pack with a canister on each side, showing above the shoulders.
  addShell(sink, {
    surface: (u, v, out) => {
      const x = mix(-1, 1, u);
      return set(out, x * mix(0.082, 0.07, v), mix(1.2, 1.47, v), -0.16 + 0.02 * x * x - 0.02 * Math.sin(v * Math.PI));
    },
    center: (u, v, out) => set(out, 0, mix(1.2, 1.47, v), 0),
    thickness: 0.035,
    nu: low ? 2 : 6,
    nv: low ? 2 : 4,
    bone: 'Chest',
  });
  for (const side of [1, -1]) {
    addShell(sink, {
      surface: (u, v, out) => {
        const a = u * Math.PI * 2;
        const r = 0.036 * Math.sqrt(Math.max(0.02, 1 - (2 * v - 1) ** 8));
        return set(out, side * 0.118 + r * Math.sin(a), mix(1.18, 1.53, v), -0.165 + r * Math.cos(a));
      },
      center: (u, v, out) => set(out, side * 0.118, mix(1.18, 1.53, v), -0.165),
      thickness: 0.004,
      nu: low ? 6 : 12,
      nv: low ? 4 : 10,
      bone: 'Chest',
    });
  }
  return sink;
}

/**
 * Command dress for Colonel Garrick: a high collar, one tall banded pauldron on the left, a brimmed and
 * crested helmet, and a long cape over coat skirts. Built like the plates above, so he is still one mesh.
 */
function buildOfficerDress(low) {
  const sink = createSink();
  const HANG = { bone: 'Body', from: 1.2, to: 0.75 };
  const seg = low ? 6 : 14;

  // Pauldrons. The left one carries three rank bars and stands above the shoulder line.
  for (const side of [1, -1]) {
    const lame = (x0, x1, r0, r1, thickness, patch, reach) =>
      addShell(sink, {
        surface: (u, v, out) => {
          const a = mix(-reach, reach, u);
          const r = mix(r0, r1, v);
          return out.set(side * mix(x0, x1, v), 1.418 + r * Math.cos(a), 0.038 + r * 0.98 * Math.sin(a));
        },
        center: (u, v, out) => out.set(side * mix(x0, x1, v), 1.418, 0.038),
        thickness,
        nu: seg,
        nv: low ? 1 : 3,
        bone: side > 0 ? 'UpperArmL' : 'UpperArmR',
        patch,
      });
    if (side > 0) {
      lame(0.135, 0.275, 0.128, 0.158, 0.02, 'plate', 1.6);
      lame(0.262, 0.355, 0.128, 0.142, 0.016, 'plate', 1.4);
      for (const x of [0.17, 0.205, 0.24]) lame(x, x + 0.016, 0.158 + (x - 0.17) * 0.2, 0.16 + (x - 0.17) * 0.2, 0.008, 'accent', 0.85);
      lame(0.338, 0.356, 0.158, 0.16, 0.006, 'accent', 1.4);
    } else {
      lame(0.15, 0.265, 0.118, 0.13, 0.016, 'plate', 1.45);
      lame(0.25, 0.266, 0.144, 0.146, 0.006, 'accent', 1.45);
    }
  }

  // Collar, higher at the nape than the trooper's throat guard, edged in brass.
  const collar = (lo, hi, grow, thickness, patch) =>
    addShell(sink, {
      surface: (u, v, out) => {
        const a = mix(-2.3, 2.3, u); // 0 is straight back
        const k = mix(lo, hi, v);
        const flare = 1 + 0.2 * k;
        const height = mix(0.08, 0.165, Math.cos(a) * 0.5 + 0.5);
        return out.set((0.17 * flare + grow) * Math.sin(a), 1.446 + height * k, 0.035 - (0.156 * flare + grow) * Math.cos(a));
      },
      center: (u, v, out) => out.set(0, 1.446, 0.035),
      thickness,
      nu: low ? 8 : 20,
      nv: low ? 1 : 2,
      bone: 'Chest',
      patch,
    });
  collar(0, 1, 0, 0.014, 'plate');
  collar(0.86, 1.02, 0.013, 0.005, 'accent');

  // Breastplate with a brass keel and two service bars over the heart.
  const breast = (u0, u1, v0, v1, lift, thickness, patch, nu, nv) =>
    addShell(sink, {
      surface: (u, v, out) => {
        const x = mix(u0, u1, u);
        const h = mix(v0, v1, v);
        const f = 0.257 - 1.9 * x * x - 0.28 * Math.max(0, h - 1.32);
        return out.set(x, h, f + lift);
      },
      center: (u, v, out) => out.set(0, mix(v0, v1, v), 0),
      thickness,
      nu,
      nv,
      bone: 'Chest',
      patch,
    });
  breast(-0.128, 0.128, 1.17, 1.4, 0, 0.018, 'plate', low ? 4 : 10, low ? 2 : 5);
  breast(-0.007, 0.007, 1.18, 1.39, 0.017, 0.007, 'accent', 1, low ? 2 : 5);
  for (const h of [1.33, 1.352]) breast(0.045, 0.105, h, h + 0.012, 0.018, 0.005, 'accent', 3, 1);

  // Helmet: a short peak over the visor like a service cap, and a tall fore and aft crest.
  addShell(sink, {
    surface: (u, v, out) => {
      const a = mix(-0.92, 0.92, u); // 0 is straight ahead
      const r = 0.14 + 0.062 * v * Math.cos(a * 1.55); // a crescent, so it never stands wider than the helmet
      return out.set(r * 0.92 * Math.sin(a), 1.786 - 0.034 * v - 0.03 * (1 - Math.cos(a)), 0.043 + r * Math.cos(a));
    },
    center: (u, v, out) => out.set(0, 1.6, 0.043),
    thickness: 0.01,
    nu: low ? 6 : 16,
    nv: low ? 1 : 3,
    bone: 'Head',
  });
  const crest = (half, lift, thickness, from, to, patch) =>
    addShell(sink, {
      surface: (u, v, out) => {
        const a = mix(from, to, v);
        const rise = lift * Math.sin(Math.min(1, v * 1.35) * Math.PI * 0.5);
        return out.set(mix(-half, half, u), 1.7 + (0.134 + rise) * Math.cos(a), 0.043 + (0.143 + rise) * Math.sin(a));
      },
      center: (u, v, out) => out.set(0, 1.7, 0.043),
      thickness,
      nu: 2,
      nv: low ? 6 : 14,
      bone: 'Head',
      patch,
    });
  crest(0.03, 0.012, 0.022, 0.7, -1.6, 'plate');
  crest(0.012, 0.03, 0.03, 0.6, -1.75, 'accent');

  // Cape: off both shoulders to the calf, with folds that open towards the hem.
  const cape = (v0, v1, grow, thickness, patch, nv) =>
    addShell(sink, {
      surface: (u, v, out) => {
        const k = mix(v0, v1, v);
        const s = mix(-1, 1, u);
        const a = s * 1.32;
        const fold = 0.02 * k * Math.sin(s * 13);
        const rx = mix(0.215, 0.37, k ** 0.8) + fold + grow;
        const rf = mix(0.178, 0.35, k) + fold + grow;
        return out.set(rx * Math.sin(a), mix(1.475, 0.36, k) + 0.03 * k * Math.abs(s), 0.03 - rf * Math.cos(a));
      },
      center: (u, v, out) => out.set(0, mix(1.475, 0.36, mix(v0, v1, v)), 0.03),
      thickness,
      nu: low ? 10 : 34,
      nv,
      bone: 'Chest',
      hang: HANG,
      patch,
    });
  cape(0, 1, 0, 0.01, 'weave', low ? 4 : 10);
  cape(0.955, 0.985, 0.01, 0.004, 'accent', 1);

  // Coat skirts at the hips, open at the front.
  for (const side of [1, -1]) {
    addShell(sink, {
      surface: (u, v, out) => {
        const a = mix(1.15, 2.45, u); // 0 is straight back, PI is straight ahead
        const r = mix(0.185, 0.275, v);
        return out.set(side * (r + 0.02) * Math.sin(a), mix(1.02, 0.56, v), 0.03 - r * Math.cos(a));
      },
      center: (u, v, out) => out.set(0, mix(1.02, 0.56, v), 0.03),
      thickness: 0.01,
      nu: low ? 4 : 9,
      nv: low ? 2 : 5,
      bone: 'Body',
      patch: 'weave',
    });
  }
  return sink;
}

/** The trooper geometry with the plates appended. `scale` is the asset's bind-unit to metre factor. */
export const buildHeavyGeometry = (base, bones, scale, low = false) => appendShells(base, bones, scale, buildPlates(low), 'heavy');
/** The trooper geometry in Garrick's command dress. */
export const buildOfficerGeometry = (base, bones, scale, low = false) => appendShells(base, bones, scale, buildOfficerDress(low), 'officer');

/** `base` with everything in `sink` added to it, each vertex rigid to its one bone unless it hangs. */
export function appendShells(base, bones, scale, sink, suffix) {
  const boneIndex = new Map(bones.map((b, i) => [b.name, i]));
  const oldCount = base.attributes.position.count;
  const added = sink.bone.length;
  const geometry = new THREE.BufferGeometry();
  for (const [name, src] of Object.entries(base.attributes)) {
    const size = src.itemSize;
    const Type = (src.isInterleavedBufferAttribute ? src.data.array : src.array).constructor;
    const dst = new THREE.BufferAttribute(new Type((oldCount + added) * size), size, src.normalized);
    for (let i = 0; i < oldCount; i++) {
      for (let k = 0; k < size; k++) dst.setComponent(i, k, src.getComponent(i, k));
    }
    geometry.setAttribute(name, dst);
  }
  const { position, normal, uv, skinIndex, skinWeight } = geometry.attributes;
  for (let i = 0; i < added; i++) {
    const n = oldCount + i;
    position.setXYZ(n, sink.pos[i * 3] / scale, -sink.pos[i * 3 + 2] / scale, sink.pos[i * 3 + 1] / scale);
    normal.setXYZ(n, sink.nor[i * 3], -sink.nor[i * 3 + 2], sink.nor[i * 3 + 1]);
    uv.setXY(n, sink.uv[i * 2], sink.uv[i * 2 + 1]);
    const joint = boneIndex.get(sink.bone[i]);
    if (joint === undefined) throw new Error(`soldier add-ons: the rig is missing bone ${sink.bone[i]}`);
    const [hangBone, w] = sink.hang[i] ?? [null, 0];
    const second = hangBone ? boneIndex.get(hangBone) : 0;
    if (second === undefined) throw new Error(`soldier add-ons: the rig is missing bone ${hangBone}`);
    skinIndex.setXYZW(n, joint, second, 0, 0);
    skinWeight.setXYZW(n, 1 - w, w, 0, 0);
  }
  const oldIndex = base.index.count;
  const total = oldIndex + sink.idx.length;
  const IndexType = oldCount + added > 65535 ? Uint32Array : Uint16Array;
  const index = new IndexType(total);
  for (let i = 0; i < oldIndex; i++) index[i] = base.index.getX(i);
  for (let i = 0; i < sink.idx.length; i++) index[oldIndex + i] = sink.idx[i] + oldCount;
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.addGroup(0, total, 0);
  geometry.boundingSphere = base.boundingSphere?.clone() ?? null;
  geometry.name = `${base.name}-${suffix}`;
  return geometry;
}
