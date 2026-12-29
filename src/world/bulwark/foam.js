/**
 * Quick set sealant: the plugs over the doors, the runs on the walls and what the cannon has just thrown. One lump,
 * one instanced draw. A plug burns away from the middle, lump by lump.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { N } from '../transit/build.js';
import { DOORS } from './layout.js';

const SPLATS = 7;
const SPLAT_LUMPS = 9;
const SPLAT_LIFE = 14;

function lump() {
  const raw = new THREE.IcosahedronGeometry(1, 3);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw, 1e-3); // one skin, so it is smooth
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const uv = g.attributes.uv;
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.15 * Math.sin(v.x * 5.1 + v.y * 3.3) * Math.sin(v.z * 4.7 + 1.3) + 0.1 * Math.sin(v.y * 11 + v.x * 9) * Math.sin(v.z * 10);
    v.multiplyScalar(k);
    p.setXYZ(i, v.x, v.y, v.z);
    uv.setXY(i, Math.abs(v.x) * 0.9 + v.z * 0.35, v.y * 0.9 + v.z * 0.3); // mirrored, so there is no seam
  }
  g.computeVertexNormals();
  return g;
}

/** smears: [{ x, y, z, out: [x, z], w, h, n }]: old sealant on a wall, with runs under it. */
export function createFoam({ mats, smears }) {
  const rand = seededRandom(24111008);
  const lumps = [];
  const add = (x, y, z, sx, sy, sz, plug = -1, t = 0, flat = false) => lumps.push({ x, y, z, s: [sx, sy, sz], plug, t, yaw: flat ? (rand() < 0.5 ? 0 : Math.PI) : rand() * 6.28 });
  DOORS.forEach((d, i) => {
    const cols = d.half > 1.8 ? 6 : 5;
    for (let c = 0; c < cols; c++) for (let r = 0; r < 5; r++) {
      const u = ((c + 0.5 + (rand() - 0.5) * 0.7) / cols - 0.5) * 2;
      const v = (r + 0.5 + (rand() - 0.5) * 0.7) / 5;
      const s = 0.52 + rand() * 0.34;
      add(d.x + u * d.half * 1.12, d.y + v * d.h * 1.06, d.z + d.out * (0.62 + rand() * 0.24), s, s * 0.92, s * (0.55 + 0.25 * rand()), i, Math.min(1, Math.hypot(u, (v - 0.45) * 2.1) / 1.45));
    }
    for (let k = 0; k < 5; k++) add(d.x + (rand() - 0.5) * d.half * 2.6, d.y + 0.05, d.z + d.out * (1.0 + rand() * 0.9), 0.4 + rand() * 0.4, 0.14 + rand() * 0.12, 0.4 + rand() * 0.3, i, 0.9 + rand() * 0.1);
  });
  for (const m of smears) {
    // A thick lip along the top, and runs under it that thin out: every lump touches the next.
    const put = (u, y, wide, tall) => add(m.x + m.out[1] * u + m.out[0] * 0.1, y, m.z + m.out[0] * u + m.out[1] * 0.1, m.out[1] ? wide : 0.3, tall, m.out[1] ? 0.3 : wide, -1, 0, true);
    const lip = Math.ceil(m.n * 0.45);
    for (let k = 0; k < lip; k++) put(((k + 0.5) / lip - 0.5) * m.w * 0.62, m.y + m.h - 0.25 * Math.abs(k - lip / 2) * rand(), (m.w / lip) * (0.5 + 0.18 * rand()), 0.42 + 0.3 * rand());
    let left = m.n - lip;
    while (left > 0) {
      const u = (rand() - 0.5) * m.w * 0.56;
      const n = Math.min(left, 2 + Math.floor(rand() * 3));
      let y = m.y + m.h - 0.3;
      for (let k = 0; k < n; k++) {
        const tall = 0.85 - 0.12 * k;
        y -= tall * 0.95;
        put(u + (rand() - 0.5) * 0.12, y, 0.42 - 0.07 * k, tall);
      }
      left -= n;
    }
  }
  const fixed = lumps.length;
  const total = fixed + SPLATS * SPLAT_LUMPS;
  const geometry = lump();
  const mesh = new THREE.InstancedMesh(geometry, mats.foam, total);
  mesh.name = 'l7-foam';
  mesh.layers.set(N);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const burnt = DOORS.map(() => 0);
  const splats = Array.from({ length: SPLATS }, () => ({ x: 0, y: 0, z: 0, age: Infinity }));
  let next = 0;
  let warming = false;
  const write = (i, l, k) => {
    _m.compose(_p.set(l.x, l.y, l.z), _q.setFromAxisAngle(UP, l.yaw), _s.set(l.s[0] * k, l.s[1] * k, l.s[2] * k));
    mesh.setMatrixAt(i, _m);
  };
  const smooth = (k) => k * k * (3 - 2 * k);
  function writePlug(door) {
    for (let i = 0; i < fixed; i++) {
      const l = lumps[i];
      if (l.plug !== door) continue;
      const k = 1 - smooth(Math.min(1, Math.max(0, (burnt[door] * 1.35 - l.t * 1.0) / 0.35)));
      write(i, l, Math.max(0.0001, k));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  lumps.forEach((l, i) => write(i, l, 1));
  const splatLumps = Array.from({ length: SPLAT_LUMPS }, (_, i) => {
    const a = (i / (SPLAT_LUMPS - 1)) * Math.PI * 2;
    const r = i === 0 ? 0 : 1.1 + rand() * 1.7;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, s: i === 0 ? [1.9, 0.6, 1.8] : [0.6 + rand() * 0.6, 0.24 + rand() * 0.24, 0.6 + rand() * 0.5], yaw: a };
  });
  function writeSplat(n) {
    const s = splats[n];
    const grow = Math.min(1, s.age / 0.22);
    const go = Math.max(0, 1 - Math.max(0, s.age - (SPLAT_LIFE - 3)) / 3);
    const k = s.age > SPLAT_LIFE ? 0 : (1 - (1 - grow) ** 3) * smooth(go);
    splatLumps.forEach((l, i) => write(fixed + n * SPLAT_LUMPS + i, { x: s.x + l.x * grow, y: s.y + 0.02, z: s.z + l.z * grow, s: l.s, yaw: l.yaw }, Math.max(0.0001, k)));
    mesh.instanceMatrix.needsUpdate = true;
  }
  for (let n = 0; n < SPLATS; n++) writeSplat(n);
  return {
    mesh,
    /** How much of a door's plug is gone, 0 to 1. */
    setBurn(door, k) {
      if (burnt[door] === k) return;
      burnt[door] = k;
      writePlug(door);
    },
    splat(x, y, z) {
      Object.assign(splats[next], { x, y, z, age: 0 });
      next = (next + 1) % SPLATS;
    },
    clearSplats() {
      splats.forEach((s, n) => {
        s.age = Infinity;
        writeSplat(n);
      });
    },
    setWarming: (on) => (warming = on),
    tick(dt) {
      for (let n = 0; n < SPLATS; n++) {
        const s = splats[n];
        if (s.age === Infinity) continue;
        const still = s.age > 0.3 && s.age < SPLAT_LIFE - 3;
        s.age += dt;
        if (!still || warming) writeSplat(n);
        if (s.age > SPLAT_LIFE) s.age = Infinity;
      }
    },
    dispose() {
      geometry.dispose();
      mesh.dispose();
    },
  };
}
