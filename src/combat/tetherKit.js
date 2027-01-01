import * as THREE from 'three';
import { addShell, appendShells, createSink, mix } from './heavyArmor.js';

/**
 * Tether rig of a Recovery trooper (spec.tether) and of Private Marsh: a fat drum with a lit dial clamped
 * round the left forearm, a slab of a pack with a coil mast standing over the right shoulder, and the cable
 * that joins them. Built like the marksman's kit (marksmanKit.js): one mesh, one material, one draw call.
 *
 * Rest pose metres: x toward the soldier's left, h up, f forward. The arms are level along x in this pose.
 */

/** Middle of the coil in rest pose metres: enemies.js hangs the charge glow here, on the Chest bone. */
export const COIL = Object.freeze({ x: -0.205, h: 1.7, f: -0.215 });
export const COIL_BONE = 'Chest';

const ELBOW = 0.332;
const ARM = { h: 1.423, f: 0.062 };

/** Closed cylinder from `from` to `to`, [x, h, f] each. */
export function rod(sink, { from, to, r, r2 = r, sides, bone, patch }) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const axis = new THREE.Vector3().subVectors(b, a);
  const length = axis.length();
  axis.divideScalar(length);
  const side = new THREE.Vector3(0, 1, 0).cross(axis);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const up = new THREE.Vector3().crossVectors(axis, side);
  addShell(sink, {
    surface: (u, v, out) => {
      const angle = u * Math.PI * 2;
      const t = v < 0.02 ? 0 : v > 0.98 ? 1 : v;
      const radius = (v <= 0 || v >= 1 ? 0.12 : 1) * mix(r, r2, t); // the outer rings close the ends
      return out
        .copy(a)
        .addScaledVector(axis, t * length)
        .addScaledVector(side, Math.cos(angle) * radius)
        .addScaledVector(up, Math.sin(angle) * radius);
    },
    center: (u, v, out) => out.copy(a).addScaledVector(axis, mix(0.05, 0.95, v) * length),
    thickness: 0.001,
    nu: sides,
    nv: ROD_RINGS.length - 1,
    rows: ROD_RINGS,
    bone,
    patch,
  });
}
const ROD_RINGS = Object.freeze([0, 0.02, 0.98, 1]);

/** Rounded box: half sizes hx, hh, hf round (x, h, f). */
export function slab(sink, { x, h, f, hx, hh, hf, bone, patch, low }) {
  const power = 0.32; // a superellipse in both directions, so the edges are bevelled
  const pow = (v) => Math.sign(v) * Math.abs(v) ** power;
  addShell(sink, {
    surface: (u, v, out) => {
      const a = u * Math.PI * 2 + Math.PI / 4;
      const b = mix(-Math.PI / 2, Math.PI / 2, v);
      const ring = Math.max(0.02, pow(Math.cos(b)));
      return out.set(x + hx * ring * pow(Math.cos(a)), h + hh * pow(Math.sin(b)), f + hf * ring * pow(Math.sin(a)));
    },
    center: (u, v, out) => out.set(x, h, f),
    thickness: 0.002,
    nu: low ? 8 : 16,
    nv: low ? 4 : 7,
    bone,
    patch,
  });
}

function addForearm(sink, low) {
  const sides = low ? 8 : 16;
  const ring = (x0, x1, r, patch, r2 = r) =>
    rod(sink, { from: [x0, ARM.h, ARM.f], to: [x1, ARM.h, ARM.f], r, r2, sides, bone: 'LowerArmL', patch });
  ring(0.372, 0.4, 0.086, 'steel', 0.1);
  ring(0.4, 0.5, 0.104, 'plate');
  ring(0.436, 0.446, 0.108, 'glow');
  ring(0.5, 0.53, 0.1, 'steel', 0.078);
  // The dial stands off the drum on the outside of the arm, where he can read it over the gun.
  const dial = (h0, h1, r, patch) =>
    rod(sink, { from: [0.455, h0, ARM.f], to: [0.455, h1, ARM.f], r, sides, bone: 'LowerArmL', patch });
  dial(1.5, 1.556, 0.062, 'steel');
  dial(1.55, 1.562, 0.05, 'glow');
  dial(1.56, 1.566, 0.036, 'plate');
  rod(sink, { from: [0.455, 1.568, ARM.f], to: [0.482, 1.568, ARM.f + 0.027], r: 0.006, sides: 4, bone: 'LowerArmL', patch: 'accent' });
}

function addPack(sink, low) {
  slab(sink, { x: 0.02, h: 1.31, f: -0.215, hx: 0.17, hh: 0.2, hf: 0.095, bone: 'Chest', patch: 'plate', low });
  slab(sink, { x: 0.02, h: 1.27, f: -0.31, hx: 0.12, hh: 0.105, hf: 0.022, bone: 'Chest', patch: 'steel', low });
  slab(sink, { x: 0.02, h: 1.445, f: -0.306, hx: 0.12, hh: 0.014, hf: 0.014, bone: 'Chest', patch: 'accent', low });
  // Coil mast over the right shoulder: windings on a steel core between two caps.
  const sides = low ? 7 : 14;
  const { x, f } = COIL;
  const mast = (h0, h1, r, patch, r2 = r) => rod(sink, { from: [x, h0, f], to: [x, h1, f], r, r2, sides, bone: COIL_BONE, patch });
  mast(1.24, 1.55, 0.05, 'plate');
  mast(1.54, 1.572, 0.064, 'steel');
  mast(1.57, 1.84, 0.026, 'steel');
  const windings = low ? 4 : 6;
  for (let i = 0; i < windings; i++) {
    const h = mix(1.592, 1.806, i / (windings - 1));
    mast(h - 0.011, h + 0.011, 0.055, 'glow');
  }
  mast(1.828, 1.862, 0.06, 'steel', 0.05);
  mast(1.862, 1.9, 0.012, 'accent');
}

function addChestClamp(sink, low) {
  // A regulator on the breast and the strap that carries it, so he is told from the front too.
  slab(sink, { x: -0.085, h: 1.3, f: 0.245, hx: 0.044, hh: 0.056, hf: 0.03, bone: 'Chest', patch: 'steel', low });
  rod(sink, { from: [-0.085, 1.318, 0.27], to: [-0.085, 1.318, 0.283], r: 0.026, sides: low ? 7 : 14, bone: 'Chest', patch: 'glow' });
  addShell(sink, {
    surface: (u, v, out) => {
      const a = mix(0.05, 1, v) * Math.PI; // from the breast over the shoulder to the pack
      const across = mix(-0.02, 0.02, u);
      return out.set(-0.115 + across, 1.36 + 0.185 * Math.sin(a), 0.05 + 0.2 * Math.cos(a));
    },
    center: (u, v, out) => out.set(-0.115, 1.36, 0.05),
    thickness: 0.008,
    nu: 1,
    nv: low ? 6 : 14,
    bone: 'Chest',
    patch: 'accent',
  });
}

const smooth = (t) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

function addCable(sink, low) {
  const path = new THREE.CatmullRomCurve3(
    [
      [0.392, 1.485, -0.005],
      [ELBOW, 1.53, -0.055],
      [0.26, 1.545, -0.12],
      [0.2, 1.5, -0.185],
      [0.13, 1.4, -0.225],
    ].map((p) => new THREE.Vector3(...p))
  );
  const frame = new THREE.Vector3();
  const at = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const first = sink.bone.length;
  addShell(sink, {
    surface: (u, v, out) => {
      path.getPoint(v, at);
      path.getTangent(v, frame);
      side.crossVectors(up, frame).normalize();
      frame.cross(side);
      const a = u * Math.PI * 2;
      return out.copy(at).addScaledVector(side, 0.0155 * Math.cos(a)).addScaledVector(frame, 0.0155 * Math.sin(a));
    },
    center: (u, v, out) => path.getPoint(v, out),
    thickness: 0.001,
    nu: low ? 5 : 7,
    nv: low ? 9 : 16,
    bone: 'UpperArmL',
    patch: 'accent',
  });
  // Each vertex hands over from arm to arm and from arm to pack, so the cable bends instead of tearing.
  for (let i = first; i < sink.bone.length; i++) {
    const x = sink.pos[i * 3];
    if (x > 0.285) sink.hang[i] = ['LowerArmL', smooth((x - 0.285) / 0.09)];
    else {
      sink.bone[i] = 'Chest';
      sink.hang[i] = ['UpperArmL', smooth((x - 0.195) / 0.09)];
    }
  }
}

function buildTetherSink(low) {
  const sink = createSink();
  addForearm(sink, low);
  addPack(sink, low);
  addChestClamp(sink, low);
  addCable(sink, low);
  return sink;
}

/** The trooper geometry with the tether rig appended. */
export const buildTetherGeometry = (base, bones, scale, low = false) => appendShells(base, bones, scale, buildTetherSink(low), 'recovery');

/** Copies the triangles of `source` that pass `keep(vertex)` on all three corners into plain arrays. */
function takeTriangles(source, from, count, keep, out) {
  const { position, normal, uv, skinIndex, skinWeight } = source.attributes;
  const index = source.index;
  const map = new Map();
  for (let i = from; i < from + count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!tri.every(keep)) continue;
    for (const v of tri) {
      let at = map.get(v);
      if (at === undefined) {
        at = out.position.length / 3;
        map.set(v, at);
        out.position.push(position.getX(v), position.getY(v), position.getZ(v));
        out.normal.push(normal.getX(v), normal.getY(v), normal.getZ(v));
        out.uv.push(uv.getX(v), uv.getY(v));
        for (let k = 0; k < 4; k++) {
          out.skinIndex.push(skinIndex.getComponent(v, k));
          out.skinWeight.push(skinWeight.getComponent(v, k));
        }
      }
      out.index.push(at);
    }
  }
}

/**
 * Private Marsh: the Recovery trooper with his helmet and respirator off. The helmet is everything `body`
 * hangs on the Head bone; the bare head comes from `face`, a head variant whose atlas keeps the head in its
 * right half (soldierModel.js). Groups: 0 the suit, 1 the head, and 2 its corneas on the High tier.
 */
export function buildMarshGeometry(body, face, bones) {
  const head = new Set(['Head', 'Neck'].map((name) => bones.findIndex((b) => b.name === name)));
  const out = { position: [], normal: [], uv: [], skinIndex: [], skinWeight: [], index: [] };
  const geometry = new THREE.BufferGeometry();
  const { skinIndex, skinWeight } = body.attributes;
  const onHead = (v) => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (head.has(skinIndex.getComponent(v, k))) w += skinWeight.getComponent(v, k);
    return w > 0.5;
  };
  takeTriangles(body, 0, body.index.count, (v) => !onHead(v), out);
  geometry.addGroup(0, out.index.length, 0);
  const groups = face.groups.length > 0 ? face.groups : [{ start: 0, count: face.index.count }];
  const uv = face.attributes.uv;
  groups.forEach((g, i) => {
    const start = out.index.length;
    takeTriangles(face, g.start, g.count, i === 0 ? (v) => uv.getX(v) > 0.5 : () => true, out);
    geometry.addGroup(start, out.index.length - start, i + 1);
  });
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.skinWeight, 4));
  geometry.setIndex(out.position.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(out.index, 1) : new THREE.Uint16BufferAttribute(out.index, 1));
  geometry.boundingSphere = body.boundingSphere?.clone() ?? null;
  geometry.name = `${body.name}-marsh`;
  return geometry;
}
