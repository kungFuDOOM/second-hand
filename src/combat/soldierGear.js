import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createTacticalWeaveNormalMap } from '../render/pbrDetail.js';

/**
 * Armor kit for the ASF troopers and Commander Voss, built procedurally on top of the Quaternius
 * SWAT skin (public/assets/models/enemy_soldier.glb).
 *
 * All plates of one variant are merged into ONE SkinnedMesh geometry (one draw call, one shared
 * geometry for every soldier). Every piece is rigidly weighted to a single bone, except the
 * Voss coat which blends hips and thigh bones so the cloth follows the stride.
 *
 * Pieces are authored in template metres in the sampled Idle_Gun pose (feet at y = 0, facing +Z)
 * and converted to the skinned mesh bind space once, at load.
 *
 * Variants: 'trooper' | 'voss', each with a full ('high') and reduced ('low') piece list.
 * Vertex colours carry the palette, so the same plate material serves every variant.
 */

export const GEAR_VARIANTS = Object.freeze(['trooper', 'voss']);

const COLORS = Object.freeze({
  trooper: {
    plate: '#2d343d',
    shell: '#272e37',
    dark: '#15191e',
    accent: '#b4492c',
    trim: '#5a6572',
  },
  voss: {
    plate: '#101114',
    shell: '#0d0e11',
    dark: '#08080a',
    accent: '#8c1522',
    trim: '#c79a3b',
    coat: '#15161a',
    lining: '#3a0d14',
  },
});

// ---------------------------------------------------------------------------------------------
// Textures
// ---------------------------------------------------------------------------------------------

const ATLAS_W = 512;
const ATLAS_H = 256;
// Insignia lives in the right half of the atlas; the left half is plain white for ordinary plates.
const INSIGNIA_RECT = Object.freeze({ x: 276, y: 20, w: 200, h: 200 });
const WHITE_UV = Object.freeze({ u: 40 / ATLAS_W, v: 1 - 128 / ATLAS_H });

function canvasTexture(canvas, { srgb = false, repeat = 1 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawInsignia(ctx) {
  const { x, y, w, h } = INSIGNIA_RECT;
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.fillStyle = '#1a1f25';
  ctx.fillRect(x, y, w, h);
  // Sealing Force mark: a ring (the Seal) cut by a clock hand pair (the second hand always catches up).
  ctx.strokeStyle = '#c4532f';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, w * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - w * 0.3);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + w * 0.2, cy + w * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#c4532f';
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();
  // Corner ticks.
  ctx.fillStyle = '#8f9aa6';
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    ctx.fillRect(cx + dx * w * 0.44 - 6, cy + dy * h * 0.44 - 6, 12, 12);
  }
}

/** Plate atlas (white + insignia) and tiling micro detail maps. Created once, shared by all soldiers. */
export function createSoldierTextures() {
  const atlas = document.createElement('canvas');
  atlas.width = ATLAS_W;
  atlas.height = ATLAS_H;
  const actx = atlas.getContext('2d');
  actx.fillStyle = '#ffffff';
  actx.fillRect(0, 0, ATLAS_W, ATLAS_H);
  drawInsignia(actx);

  // Armor: fine pitted/brushed ceramic grain (normal) and mottled roughness.
  const size = 128;
  const nrm = document.createElement('canvas');
  nrm.width = size;
  nrm.height = size;
  const nctx = nrm.getContext('2d');
  const img = nctx.createImageData(size, size);
  const rgh = document.createElement('canvas');
  rgh.width = size;
  rgh.height = size;
  const rctx = rgh.getContext('2d');
  const rimg = rctx.createImageData(size, size);
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash(x % size, y % size);
      const streak = hash(Math.floor(x / 2) % size, 0) * 0.5; // brushed along Y
      height[y * size + x] = n * 0.5 + streak;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hx = height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)];
      const hy = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x];
      const i = (y * size + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, 128 - hx * 70));
      img.data[i + 1] = Math.max(0, Math.min(255, 128 - hy * 70));
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
      const r = 150 + height[y * size + x] * 90;
      rimg.data[i] = 255;
      rimg.data[i + 1] = r;
      rimg.data[i + 2] = 255;
      rimg.data[i + 3] = 255;
    }
  }
  nctx.putImageData(img, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  const weaveNormal = createTacticalWeaveNormalMap();
  weaveNormal.repeat.set(1, 1); // UVs are metres * 2 already
  weaveNormal.anisotropy = 4;
  return {
    atlas: canvasTexture(atlas, { srgb: true }),
    weaveNormal,
    plateNormal: canvasTexture(nrm),
    plateRough: canvasTexture(rgh),
  };
}

// ---------------------------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------------------------

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);

function place(geo, x, y, z, rx = 0, ry = 0, rz = 0) {
  _q.setFromEuler(new THREE.Euler(rx, ry, rz));
  _m.compose(_v.set(x, y, z), _q, _one);
  return geo.applyMatrix4(_m);
}

/** Box with rounded edges (superellipse-ish), smooth normals. */
function rbox(w, h, d, r, seg = 4) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const pos = g.attributes.position;
  const inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    c.set(
      Math.max(-inner.x, Math.min(inner.x, p.x)),
      Math.max(-inner.y, Math.min(inner.y, p.y)),
      Math.max(-inner.z, Math.min(inner.z, p.z))
    );
    p.sub(c);
    if (p.lengthSq() > 1e-12) p.normalize().multiplyScalar(r);
    pos.setXYZ(i, c.x + p.x, c.y + p.y, c.z + p.z);
  }
  g.computeVertexNormals();
  return g;
}

function ellipsoid(rx, ry, rz, { w = 16, h = 12, phiStart = 0, phiLen = Math.PI * 2, thetaStart = 0, thetaLen = Math.PI } = {}) {
  const g = new THREE.SphereGeometry(1, w, h, phiStart, phiLen, thetaStart, thetaLen);
  g.scale(rx, ry, rz);
  g.computeVertexNormals();
  return g;
}

/** Tapered tube from a to b (world points), r0 at a, r1 at b. */
function tube(a, b, r0, r1, radial = 12) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 3, false);
  const qq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  _m.compose(a.clone().add(b).multiplyScalar(0.5), qq, _one);
  g.applyMatrix4(_m);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------------------------
// Kit builder
// ---------------------------------------------------------------------------------------------

/**
 * Builds the gear geometries for every variant/tier. Call with the template posed in Idle_Gun
 * and world matrices updated. Returns { trooper: {high, low}, voss: {high, low} }.
 */
export function buildGearKit(sceneRoot, mesh) {
  const skeleton = mesh.skeleton;
  const boneIndex = new Map(skeleton.bones.map((b, i) => [b.name, i]));
  const boneWorld = (name) => {
    const b = sceneRoot.getObjectByName(name);
    if (!b) throw new Error(`gear: missing bone ${name}`);
    return b;
  };
  const P = {};
  for (const b of skeleton.bones) P[b.name] = b.getWorldPosition(new THREE.Vector3());

  // Pose world -> bind space, per bone: v_bind = bind^-1 * boneBindWorld * boneWorldPose^-1 * w
  const bindInv = new THREE.Matrix4().copy(mesh.bindMatrix).invert();
  const toBind = new Map();
  const getToBind = (name) => {
    let k = toBind.get(name);
    if (k) return k;
    const i = boneIndex.get(name);
    const bone = boneWorld(name);
    const boneBind = new THREE.Matrix4().copy(skeleton.boneInverses[i]).invert();
    k = new THREE.Matrix4()
      .copy(bindInv)
      .multiply(boneBind)
      .multiply(new THREE.Matrix4().copy(bone.matrixWorld).invert());
    toBind.set(name, k);
    return k;
  };

  const shared = (variantColors, key) => new THREE.Color(variantColors[key]);

  function finish(geo, boneNames, weights, color, uv) {
    // `geo` already in pose world space. Weighted blend between up to 2 bones is applied by
    // transforming the vertex into each bone's bind space and averaging (rigid when 1 bone).
    const pos = geo.attributes.position;
    const nrm = geo.attributes.normal;
    const count = pos.count;
    const outPos = new Float32Array(count * 3);
    const outNrm = new Float32Array(count * 3);
    const skinIndex = new Uint16Array(count * 4);
    const skinWeight = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);
    const uv0 = new Float32Array(count * 2);
    const uv1 = new Float32Array(count * 2);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const acc = new THREE.Vector3();
    const accN = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nrm, i);
      const w = typeof weights === 'function' ? weights(p, i) : weights;
      const names = typeof boneNames === 'function' ? boneNames(p, i) : boneNames;
      acc.set(0, 0, 0);
      accN.set(0, 0, 0);
      for (let k = 0; k < names.length; k++) {
        const K = getToBind(names[k]);
        acc.addScaledVector(tmp.copy(p).applyMatrix4(K), w[k]);
        accN.addScaledVector(tmp.copy(n).transformDirection(K), w[k]);
        skinIndex[i * 4 + k] = boneIndex.get(names[k]);
        skinWeight[i * 4 + k] = w[k];
      }
      accN.normalize();
      outPos.set([acc.x, acc.y, acc.z], i * 3);
      outNrm.set([accN.x, accN.y, accN.z], i * 3);
      const col = typeof color === 'function' ? color(p, i) : color;
      colors.set([col.r, col.g, col.b], i * 3);
      // uv0: plain white atlas cell unless the piece supplies its own mapping.
      if (uv) {
        uv0[i * 2] = uv.u0 + (geo.attributes.uv.getX(i)) * uv.du;
        uv0[i * 2 + 1] = uv.v0 + (geo.attributes.uv.getY(i)) * uv.dv;
      } else {
        uv0[i * 2] = WHITE_UV.u;
        uv0[i * 2 + 1] = WHITE_UV.v;
      }
      // uv1: world-space box projection for the micro detail maps (metres * 3).
      const ax = Math.abs(n.x);
      const ay = Math.abs(n.y);
      const az = Math.abs(n.z);
      if (ax >= ay && ax >= az) {
        uv1[i * 2] = p.z * 3;
        uv1[i * 2 + 1] = p.y * 3;
      } else if (ay >= az) {
        uv1[i * 2] = p.x * 3;
        uv1[i * 2 + 1] = p.z * 3;
      } else {
        uv1[i * 2] = p.x * 3;
        uv1[i * 2 + 1] = p.y * 3;
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(outNrm, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv0, 2));
    out.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    out.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
    out.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    const idx = geo.index ? Array.from(geo.index.array) : Array.from({ length: count }, (_, i) => i);
    out.setIndex(idx);
    geo.dispose();
    return out;
  }

  const insigniaUv = {
    u0: INSIGNIA_RECT.x / ATLAS_W,
    v0: 1 - (INSIGNIA_RECT.y + INSIGNIA_RECT.h) / ATLAS_H,
    du: INSIGNIA_RECT.w / ATLAS_W,
    dv: INSIGNIA_RECT.h / ATLAS_H,
  };
  // Rank bars use the white cell with a gold vertex colour, so no extra atlas region.

  function build(kind, tier) {
    const C = COLORS[kind];
    const col = (k) => shared(C, k);
    const low = tier === 'low';
    const voss = kind === 'voss';
    const parts = [];
    const add = (geo, bone, color, extra = {}) =>
      parts.push(finish(geo, [bone], [1], color, extra.uv));
    const at = (name, dx = 0, dy = 0, dz = 0) => P[name].clone().add(new THREE.Vector3(dx, dy, dz));

    const torso = P.Torso;
    const chest = P.Chest;

    // --- Torso armor -----------------------------------------------------------------------
    {
      const front = place(rbox(0.31, 0.27, 0.075, 0.03, 4), 0, chest.y - 0.035, 0.205);
      add(front, 'Chest', voss ? col('plate') : col('plate'));
      const back = place(rbox(0.29, 0.29, 0.06, 0.028, 4), 0, chest.y - 0.04, -0.045);
      add(back, 'Chest', col('plate'));
      if (!low) {
        // Insignia decal on the chest plate (trooper) or a gold command crest (Voss).
        const decal = place(new THREE.PlaneGeometry(0.1, 0.1), -0.05, chest.y + 0.02, 0.247);
        add(decal, 'Chest', new THREE.Color('#ffffff'), { uv: insigniaUv });
        // Abdomen plate and belt pouches.
        add(place(rbox(0.25, 0.1, 0.06, 0.025, 3), 0, torso.y - 0.07, 0.2), 'Torso', col('shell'));
        if (!voss) {
          for (const sx of [-1, 1]) {
            add(place(rbox(0.07, 0.09, 0.05, 0.015, 2), sx * 0.115, P.Hips.y + 0.02, 0.17), 'Hips', col('dark'));
          }
        }
        // Collar / gorget.
        add(place(ellipsoid(0.115, 0.05, 0.1, { w: 14, h: 8 }), 0, P.Neck.y - 0.03, 0.08), 'Chest', col('shell'));
        // Accent stripe across the chest plate.
        add(place(rbox(0.2, 0.014, 0.01, 0.005, 2), 0, chest.y - 0.1, 0.247), 'Chest', col('accent'));
      }
    }

    // --- Shoulders --------------------------------------------------------------------------
    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const arm = `UpperArm${side}`;
      const sh = P[arm];
      const pad = place(
        ellipsoid(0.095, 0.065, 0.105, { w: 16, h: 10, thetaLen: Math.PI * 0.62 }),
        sh.x + sx * 0.012,
        sh.y + 0.035,
        sh.z - 0.005
      );
      add(pad, arm, col('plate'));
      if (!low) {
        add(place(rbox(0.05, 0.012, 0.07, 0.005, 2), sh.x + sx * 0.06, sh.y + 0.065, sh.z), arm, col('accent'));
        if (voss) {
          // Gold rank bars across the epaulette.
          for (let k = 0; k < 3; k++) {
            add(
              place(rbox(0.1, 0.008, 0.012, 0.003, 2), sh.x + sx * 0.012, sh.y + 0.1 + k * 0.001, sh.z - 0.035 + k * 0.035),
              arm,
              col('trim')
            );
          }
        } else if (side === 'L') {
          const patch = place(new THREE.PlaneGeometry(0.06, 0.06), sh.x + sx * 0.098, sh.y + 0.02, sh.z, 0, Math.PI / 2, 0);
          add(patch, arm, new THREE.Color('#ffffff'), { uv: insigniaUv });
        }
        // Forearm guard.
        const lower = `LowerArm${side}`;
        const wrist = P[`Wrist${side}`];
        const a = P[lower].clone().lerp(wrist, 0.1);
        const b = P[lower].clone().lerp(wrist, 0.78);
        add(tube(a, b, 0.05, 0.043, 10), lower, col('shell'));
      }
    }

    // --- Legs -------------------------------------------------------------------------------
    if (!low) {
      for (const side of ['L', 'R']) {
        const knee = P[`LowerLeg${side}`];
        add(place(rbox(0.1, 0.12, 0.05, 0.022, 3), knee.x, knee.y + 0.02, knee.z + 0.075), `LowerLeg${side}`, col('plate'));
        const hip = P[`UpperLeg${side}`];
        const sx = side === 'L' ? 1 : -1;
        add(place(rbox(0.05, 0.17, 0.12, 0.02, 3), hip.x + sx * 0.085, hip.y - 0.17, hip.z + 0.01), `UpperLeg${side}`, col('shell'));
      }
    }

    // --- Head -------------------------------------------------------------------------------
    {
      const h = P.Head;
      const cx = 0;
      const cy = h.y + 0.13;
      const cz = 0.1;
      if (!voss) {
        // Helmet shell: a smooth dome over the baked head, with brim lip and ear guards.
        const dome = place(
          ellipsoid(0.138, 0.15, 0.158, { w: 20, h: 14, thetaLen: Math.PI * 0.62 }),
          cx,
          cy - 0.015,
          cz + 0.01
        );
        add(dome, 'Head', col('shell'));
        add(place(ellipsoid(0.143, 0.035, 0.163, { w: 20, h: 6 }), cx, cy - 0.065, cz + 0.012), 'Head', col('dark'));
        if (!low) {
          for (const sx of [-1, 1]) {
            add(place(ellipsoid(0.03, 0.065, 0.075, { w: 10, h: 8 }), sx * 0.125, cy - 0.09, cz - 0.02), 'Head', col('plate'));
          }
          // Visor frame over the baked visor, plus a helmet light mount and a short antenna.
          add(place(rbox(0.205, 0.016, 0.03, 0.007, 2), cx, cy - 0.052, cz + 0.145), 'Head', col('dark'));
          add(place(rbox(0.02, 0.03, 0.05, 0.008, 2), 0.14, cy - 0.01, cz + 0.07), 'Head', col('dark'));
          add(place(tube(new THREE.Vector3(-0.1, cy, cz - 0.1), new THREE.Vector3(-0.11, cy + 0.17, cz - 0.15), 0.006, 0.003, 6), 0, 0, 0), 'Head', col('dark'));
          add(place(rbox(0.05, 0.012, 0.012, 0.004, 2), cx, cy + 0.07, cz + 0.157), 'Head', col('accent'));
        }
        // Rebreather / chin guard.
        add(place(ellipsoid(0.07, 0.045, 0.06, { w: 12, h: 8 }), cx, h.y - 0.01, cz + 0.095), 'Head', col('shell'));
      } else {
        // Commander's peaked cap: round crown, flat top and a stiff peak, crimson band.
        const crown = place(ellipsoid(0.15, 0.1, 0.17, { w: 22, h: 10, thetaLen: Math.PI * 0.5 }), cx, cy - 0.01, cz + 0.005);
        add(crown, 'Head', col('shell'));
        add(place(ellipsoid(0.15, 0.04, 0.17, { w: 22, h: 6 }), cx, cy - 0.055, cz + 0.005), 'Head', col('shell'));
        add(place(ellipsoid(0.153, 0.016, 0.173, { w: 22, h: 5 }), cx, cy - 0.04, cz + 0.005), 'Head', col('accent'));
        add(place(rbox(0.2, 0.012, 0.09, 0.005, 3), cx, cy - 0.065, cz + 0.2, 0.18, 0, 0), 'Head', col('dark'));
        // Cap badge.
        add(place(new THREE.PlaneGeometry(0.045, 0.045), cx, cy - 0.025, cz + 0.178, -0.05, 0, 0), 'Head', new THREE.Color('#ffffff'), { uv: insigniaUv });
        // Ear cover and collar so the baked helmet is hidden.
        for (const sx of [-1, 1]) {
          add(place(ellipsoid(0.04, 0.09, 0.1, { w: 10, h: 8 }), sx * 0.125, cy - 0.11, cz - 0.01), 'Head', col('shell'));
        }
        add(place(ellipsoid(0.128, 0.11, 0.14, { w: 18, h: 10, thetaStart: Math.PI * 0.45, thetaLen: Math.PI * 0.3 }), cx, cy - 0.02, cz - 0.02), 'Head', col('shell'));
        add(place(ellipsoid(0.12, 0.06, 0.12, { w: 14, h: 8 }), 0, P.Neck.y - 0.02, 0.08), 'Chest', col('coat'));
      }
    }

    // --- Voss coat and mantle ----------------------------------------------------------------
    if (voss && !low) {
      const hips = P.Hips;
      const coatTop = hips.y + 0.12;
      const coatBottom = 0.5;
      const rows = 7;
      const cols = 20;
      const arc = Math.PI * 2 * 0.86; // open slit down the front
      const startAng = Math.PI / 2 + (Math.PI * 2 - arc) / 2; // angle measured from +X, front is +Z
      const positions = [];
      const index = [];
      const rowOfVertex = [];
      for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        const y = coatTop - (coatTop - coatBottom) * t;
        const rx = 0.175 + 0.075 * t * t + 0.03 * t;
        const rz = 0.135 + 0.06 * t * t + 0.03 * t;
        for (let c = 0; c <= cols; c++) {
          const a = startAng + (c / cols) * arc;
          positions.push(Math.cos(a) * rx, y, 0.05 + Math.sin(a) * rz);
          rowOfVertex.push(t);
        }
      }
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * (cols + 1) + c;
          index.push(i, i + 1, i + cols + 1, i + 1, i + cols + 2, i + cols + 1);
        }
      }
      const coat = new THREE.BufferGeometry();
      coat.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      coat.setIndex(index);
      coat.computeVertexNormals();
      // Double sided look without a second material: add the back faces too.
      const back = coat.clone();
      const bi = back.index.array;
      const flipped = new Uint32Array(bi.length);
      for (let i = 0; i < bi.length; i += 3) {
        flipped[i] = bi[i];
        flipped[i + 1] = bi[i + 2];
        flipped[i + 2] = bi[i + 1];
      }
      back.setIndex(new THREE.BufferAttribute(flipped, 1));
      const bn = back.attributes.normal;
      for (let i = 0; i < bn.count; i++) bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i));
      const coatGeo = mergeGeometries([coat, back], false);
      const rowAt = (p) => Math.min(1, Math.max(0, (coatTop - p.y) / (coatTop - coatBottom)));
      parts.push(
        finish(
          coatGeo,
          (p) => {
            const t = rowAt(p);
            const leg = p.x >= 0 ? 'UpperLegL' : 'UpperLegR';
            return t < 0.15 ? ['Hips'] : ['Hips', leg];
          },
          (p) => {
            const t = rowAt(p);
            if (t < 0.15) return [1];
            const k = Math.min(0.75, (t - 0.15) / 0.5);
            return [1 - k, k];
          },
          (p) => col(p.z < 0.05 && Math.abs(p.x) < 0.02 ? 'lining' : 'coat')
        )
      );
      // Mantle across the shoulders and a long cape panel down the back.
      const cape = place(rbox(0.36, 0.5, 0.025, 0.012, 4), 0, chest.y - 0.2, -0.105);
      parts.push(
        finish(
          cape,
          (p) => (p.y > chest.y - 0.02 ? ['Chest'] : ['Chest', 'Hips']),
          (p) => (p.y > chest.y - 0.02 ? [1] : [Math.max(0, 1 - (chest.y - 0.02 - p.y) / 0.35), Math.min(1, (chest.y - 0.02 - p.y) / 0.35)]),
          col('lining')
        )
      );
      add(place(ellipsoid(0.19, 0.03, 0.12, { w: 18, h: 6, thetaLen: Math.PI * 0.5 }), 0, chest.y + 0.085, 0.02), 'Chest', col('coat'));
      // Sidearm holster and crimson sash.
      add(place(rbox(0.045, 0.12, 0.085, 0.015, 2), -0.2, hips.y - 0.02, 0.06), 'UpperLegR', col('dark'));
      add(place(rbox(0.3, 0.035, 0.012, 0.005, 2), 0, torso.y - 0.01, 0.222, 0, 0, 0.5), 'Torso', col('accent'));
    }

    const merged = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    merged.name = `soldier-gear-${kind}-${tier}`;
    // Static fit; bounds follow the main skinned mesh sphere but stay generous.
    merged.computeBoundingSphere();
    merged.boundingSphere.radius = Math.max(merged.boundingSphere.radius, 1.2);
    return merged;
  }

  const kit = {};
  for (const kind of GEAR_VARIANTS) {
    kit[kind] = { high: build(kind, 'high'), low: build(kind, 'low') };
  }
  return kit;
}
