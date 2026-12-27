import * as THREE from 'three';
import { addShell, appendShells, createSink, mix } from './heavyArmor.js';

/**
 * Add-on kit of the Recovery Marksman (spec.role 'marksman'): a recon hood over the helmet, a
 * short cape that hangs longer on one side, a lit visor bar, and a long shrouded barrel with a scope on
 * the trooper's carbine. Built like the armored trooper's plates (heavyArmor.js): one mesh, one material.
 *
 * Body parts are in rest pose metres (x left, h up, f forward). The gun parts are authored in the space
 * of the weapon mount (+Z down the barrel) and carried into the rest pose by `gunToRest`.
 */

/** The rifle hangs a little nose down in the mount: height of its barrel line `z` metres ahead of the grip. */
const barrelY = (z) => 0.021 - 0.1 * (z - 0.25);

/** Muzzle of the long barrel, in weapon mount space. */
export const MARKSMAN_MUZZLE = Object.freeze({ x: 0, y: barrelY(0.86), z: 0.86 });

const HEAD = { h: 1.7, f: 0.043 };

function addCowl(sink, low) {
  const head = (u, v, out) => out.set(0, HEAD.h, HEAD.f);
  // The hood is a stretched sphere open at the face: u runs from jaw to jaw over the crown, v from the
  // opening to the back of the head. A crease along the crown carries forward into a short peak.
  addShell(sink, {
    surface: (u, v, out) => {
      const a = mix(-2.5, 2.5, u);
      const side = Math.abs(a) / 2.5;
      const crease = Math.max(0, 1 - Math.abs(a) * 1.8);
      const theta = mix(mix(0.86, 1.34, side ** 0.8) - 0.14 * crease, Math.PI - 0.02, v);
      const down = Math.max(0, -Math.cos(a));
      const ring = Math.sin(theta);
      return out.set(
        (0.172 + 0.012 * down) * ring * Math.sin(a),
        HEAD.h + ring * Math.cos(a) * (0.163 + 0.013 * crease + 0.05 * down) - 0.03 * v * v,
        HEAD.f + 0.176 * Math.cos(theta)
      );
    },
    center: head,
    thickness: 0.01,
    nu: low ? 10 : 26,
    nv: low ? 5 : 12,
    bone: 'Head',
    patch: 'cloth',
  });
  // One visor bar across the brow, wrapped to the temples.
  addShell(sink, {
    surface: (u, v, out) => {
      const a = mix(-0.8, 0.8, u);
      return out.set(0.151 * Math.sin(a), mix(1.69, 1.71, v), HEAD.f + 0.012 + 0.158 * Math.cos(a));
    },
    center: head,
    thickness: 0.008,
    nu: low ? 6 : 14,
    nv: 1,
    bone: 'Head',
    patch: 'glow',
  });
  // Rangefinder on the right temple.
  const sides = low ? 6 : 12;
  tube(sink, { from: [-0.163, 1.775, 0.05], to: [-0.163, 1.775, 0.19], r: 0.019, sides, bone: 'Head', patch: 'plate' });
  tube(sink, { from: [-0.163, 1.775, 0.19], to: [-0.163, 1.775, 0.197], r: 0.0145, sides, bone: 'Head', patch: 'glow' });
}

function addMantle(sink, low) {
  // Over the shoulders and down the back, clear of the trooper's pack, longer on the soldier's left.
  addShell(sink, {
    surface: (u, v, out) => {
      const a = mix(-1.75, 1.75, u); // 0 is straight back
      const over = Math.min(1, v / 0.35); // out from the neck, then the fall
      const fall = Math.max(0, (v - 0.35) / 0.65);
      const length = 0.13 + 0.27 * Math.cos(a * 0.85) + 0.06 * Math.sin(a);
      const fold = 0.006 * Math.sin(u * 32) * fall;
      const r = mix(0.6, 1, Math.sin((over * Math.PI) / 2)) + 0.12 * fall;
      return out.set(
        (0.205 * r + fold) * Math.sin(a),
        1.545 - 0.075 * over * over - length * fall,
        0.05 - (0.232 * r + fold) * Math.cos(a)
      );
    },
    center: (u, v, out) => out.set(0, 1.3, 0.05),
    thickness: 0.009,
    nu: low ? 12 : 34,
    nv: low ? 5 : 10,
    bone: 'Chest',
    patch: 'cloth',
  });
}

/** Closed cylinder between two points, optionally carried through `place`. */
function tube(sink, { from, to, r, r2 = r, sides, bone, patch, place = null }) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const axis = new THREE.Vector3().subVectors(b, a).normalize();
  const side = new THREE.Vector3(0, 1, 0).cross(axis);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const up = new THREE.Vector3().crossVectors(axis, side);
  const length = a.distanceTo(b);
  const put = (out) => (place ? out.applyMatrix4(place) : out);
  addShell(sink, {
    surface: (u, v, out) => {
      const angle = u * Math.PI * 2;
      const t = v < 0.02 ? 0 : v > 0.98 ? 1 : v;
      const radius = (v <= 0 || v >= 1 ? 0.15 : 1) * mix(r, r2, t); // the first and last rings close the ends
      return put(
        out
          .copy(a)
          .addScaledVector(axis, t * length)
          .addScaledVector(side, Math.cos(angle) * radius)
          .addScaledVector(up, Math.sin(angle) * radius)
      );
    },
    center: (u, v, out) => put(out.copy(a).addScaledVector(axis, mix(0.05, 0.95, v) * length)),
    thickness: 0.0012,
    nu: sides,
    nv: TUBE_RINGS.length - 1,
    rows: TUBE_RINGS,
    bone,
    patch,
  });
}
const TUBE_RINGS = Object.freeze([0, 0.02, 0.5, 0.98, 1]);

function addLongGun(sink, low, place) {
  const n = low ? 6 : 12;
  const gun = (from, to, r, patch, r2 = r) => tube(sink, { from, to, r, r2, sides: n, bone: 'WristR', patch, place });
  const along = (z0, z1, r, patch, r2, drop = 0, x = 0) => gun([x, barrelY(z0) - drop, z0], [x, barrelY(z1) - drop, z1], r, patch, r2);
  along(0.34, 0.6, 0.0235, 'plate'); // shroud, over the trooper's own muzzle
  along(0.58, 0.8, 0.0115, 'steel'); // barrel
  along(0.78, MARKSMAN_MUZZLE.z, 0.0185, 'steel', 0.0165); // brake
  along(-0.05, 0.19, 0.026, 'steel', 0.026, -0.093); // scope, round the trooper's own sight
  along(0.17, 0.25, 0.026, 'plate', 0.032, -0.093);
  along(0.249, 0.254, 0.027, 'glow', 0.027, -0.093); // front lens
  for (const x of [-0.017, 0.017]) along(0.36, 0.57, 0.0065, 'steel', 0.0065, 0.03, x); // folded bipod
}

/** Weapon mount space to rest pose metres, from the wrist's bind pose. */
export function gunToRest(skeleton, bindMatrix, mount, scale) {
  const wrist = skeleton.bones.findIndex((b) => b.name === 'WristR');
  if (wrist < 0) throw new Error('soldier add-ons: the rig is missing bone WristR');
  return new THREE.Matrix4()
    .set(scale, 0, 0, 0, 0, 0, scale, 0, 0, -scale, 0, 0, 0, 0, 0, 1) // bind space (x, -f, h) to metres (x, h, f)
    .multiply(new THREE.Matrix4().copy(bindMatrix).invert())
    .multiply(new THREE.Matrix4().copy(skeleton.boneInverses[wrist]).invert())
    .multiply(new THREE.Matrix4().compose(mount.position, mount.quaternion, mount.scale));
}

export function buildMarksmanGeometry(base, skeleton, scale, place, low = false) {
  const sink = createSink();
  addCowl(sink, low);
  addMantle(sink, low);
  addLongGun(sink, low, place);
  return appendShells(base, skeleton.bones, scale, sink, 'marksman');
}
