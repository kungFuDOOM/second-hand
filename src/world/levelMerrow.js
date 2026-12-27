import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUALITY_TIERS } from '../core/settings.js';
import { CollisionWorld } from './collision.js';
import {
  createHarbourWaterVista,
  createWindowGlassMaps,
  createWovenCanvasMaps,
  enhanceFoliageMaterial,
  enhanceWorldPbr,
  setWorldPbrQuality,
} from '../render/pbrDetail.js';

export { LAYER_SHARED, LAYER_THEN, LAYER_NOW } from './layers.js';
import { LAYER_SHARED, LAYER_THEN, LAYER_NOW } from './layers.js';

/**
 * Hand-placed tactical cover points near crates, barriers, bulkheads, arcade
 * columns, and checkpoint walls for enemy AI cover behavior (no extra geometry).
 */
export const MERROW_COVER_POINTS = Object.freeze([
  // NOW (2650) cover points
  Object.freeze({ id: 'now-cov-jersey1-n', timeline: 1, x: -5.0, y: 0.0, z: -2.9 }),
  Object.freeze({ id: 'now-cov-jersey2-n', timeline: 1, x: 1.4, y: 0.0, z: -3.1 }),
  Object.freeze({ id: 'now-cov-bulkhead-e', timeline: 1, x: 9.2, y: 0.0, z: -3.2 }),
  Object.freeze({ id: 'now-cov-bulkhead-ne', timeline: 1, x: 9.2, y: 0.0, z: -5.2 }),
  Object.freeze({ id: 'now-cov-bulkhead-s', timeline: 1, x: 6.2, y: 0.0, z: 0.25 }),
  Object.freeze({ id: 'now-cov-jersey3-s', timeline: 1, x: 12.2, y: 0.0, z: 2.85 }),
  Object.freeze({ id: 'now-cov-jersey3-n', timeline: 1, x: 11.4, y: 0.0, z: 0.35 }),
  Object.freeze({ id: 'now-cov-checkpoint-s', timeline: 1, x: 0.0, y: 0.16, z: 6.6 }),
  Object.freeze({ id: 'now-cov-checkpoint-e', timeline: 1, x: 4.8, y: 0.0, z: 4.6 }),
  Object.freeze({ id: 'now-cov-arcade-mid', timeline: 1, x: 1.0, y: 0.16, z: -8.3 }),
  Object.freeze({ id: 'now-cov-arcade-e', timeline: 1, x: 14.5, y: 0.16, z: -8.3 }),
  Object.freeze({ id: 'now-cov-sw-e', timeline: 1, x: -7.5, y: 0.0, z: 4.3 }),

  // THEN (2411) cover points
  Object.freeze({ id: 'then-cov-crates-n', timeline: 0, x: -5.0, y: 0.0, z: -3.2 }),
  Object.freeze({ id: 'then-cov-planter-mid', timeline: 0, x: -1.8, y: 0.0, z: -5.9 }),
  Object.freeze({ id: 'then-cov-planter-e', timeline: 0, x: 8.6, y: 0.0, z: -5.95 }),
  Object.freeze({ id: 'then-cov-plinth-e', timeline: 0, x: 15.6, y: 0.0, z: -0.9 }),
  Object.freeze({ id: 'then-cov-plinth-n', timeline: 0, x: 13.5, y: 0.0, z: -2.9 }),
  Object.freeze({ id: 'then-cov-planter-se', timeline: 0, x: 10.9, y: 0.0, z: 4.6 }),
  Object.freeze({ id: 'then-cov-tram-s', timeline: 0, x: 0.0, y: 0.16, z: 6.6 }),
  Object.freeze({ id: 'then-cov-arcade-e', timeline: 0, x: 10.0, y: 0.16, z: -8.3 }),
]);

const BASE_URL = import.meta.env.BASE_URL || '/';

function assetUrl(relativePath) {
  return `${BASE_URL}${relativePath.replace(/^\/+/, '')}`;
}

/**
 * Loads a phone-friendly WebP PBR texture set (1K on High quality, 512 on Low quality):
 * color, normalGL, and roughness.
 */
async function loadPbrSet(loader, folder, { isLow = false, anisotropy = 8, clamp = false } = {}) {
  const suffix = isLow ? '_512.webp' : '.webp';
  const wrap = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;

  const loadTex = async (stem, isColor = false) => {
    const tex = await loader.loadAsync(assetUrl(`assets/textures/${folder}/${stem}${suffix}`));
    tex.wrapS = wrap;
    tex.wrapT = wrap;
    tex.anisotropy = anisotropy;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const [map, normalMap, roughnessMap] = await Promise.all([
    loadTex('color', true),
    loadTex('normalgl', false),
    loadTex('roughness', false),
  ]);
  return { map, normalMap, roughnessMap };
}

/**
 * Deterministic PRNG for repeatable instanced tree foliage cluster placement.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Builds a single 2-plane crossed foliage cluster geometry using tight-fitting
 * hexagonal discs (24 triangles total across explicit front + back faces) sharing
 * upward-biased spherical vertex normals. Keeps overdraw low for phones while
 * preventing DoubleSide normal-flipping into dark ground shade.
 */
export function createFoliageClusterGeometry() {
  const cards = [];
  const configs = [
    { rotY: 0, rotX: 0.22, rotZ: 0.06 },
    { rotY: Math.PI * 0.5, rotX: -0.18, rotZ: 0.12 },
  ];

  const mat = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const v = new THREE.Vector3();

  for (const cfg of configs) {
    // Tight 6-sided disc matches the circular leaf cluster silhouette with minimal overdraw.
    const disc = new THREE.CircleGeometry(0.5, 6);
    euler.set(cfg.rotX, cfg.rotY, cfg.rotZ, 'YXZ');
    mat.makeRotationFromEuler(euler);
    disc.applyMatrix4(mat);

    const front = disc.toNonIndexed();
    disc.dispose();

    const pos = front.attributes.position;
    const norm = front.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i) + 0.78, pos.getZ(i)).normalize();
      norm.setXYZ(i, v.x, v.y, v.z);
    }
    norm.needsUpdate = true;

    // Duplicate with reversed triangle winding while preserving upward-biased normals.
    const back = front.clone();
    const bPos = back.attributes.position;
    const bNorm = back.attributes.normal;
    const bUv = back.attributes.uv;
    for (let i = 0; i < bPos.count; i += 3) {
      const i1 = i + 1;
      const i2 = i + 2;
      const px = bPos.getX(i1), py = bPos.getY(i1), pz = bPos.getZ(i1);
      bPos.setXYZ(i1, bPos.getX(i2), bPos.getY(i2), bPos.getZ(i2));
      bPos.setXYZ(i2, px, py, pz);

      const nx = bNorm.getX(i1), ny = bNorm.getY(i1), nz = bNorm.getZ(i1);
      bNorm.setXYZ(i1, bNorm.getX(i2), bNorm.getY(i2), bNorm.getZ(i2));
      bNorm.setXYZ(i2, nx, ny, nz);

      const ux = bUv.getX(i1), uy = bUv.getY(i1);
      bUv.setXY(i1, bUv.getX(i2), bUv.getY(i2));
      bUv.setXY(i2, ux, uy);
    }
    bPos.needsUpdate = true;
    bNorm.needsUpdate = true;
    bUv.needsUpdate = true;

    cards.push(front, back);
  }

  const merged = mergeGeometries(cards, false);
  for (const g of cards) g.dispose();
  return merged;
}

/**
 * Applies world-space box-projected UVs onto an already-transformed BufferGeometry
 * so every beveled box, extrusion, wall, and bulkhead shares crisp, unstretched texel density.
 * The plane is picked per triangle, not per vertex: on a drum or a bevel, corners that disagree would smear
 * the texture across the face. Needs non-indexed geometry (normalizeForMerge makes it so).
 */
function applyWorldBoxUVs(geometry, uvScale = 0.4) {
  const pos = geometry.attributes.position;
  let norm = geometry.attributes.normal;
  if (!norm) {
    geometry.computeVertexNormals();
    norm = geometry.attributes.normal;
  }

  const uvs = new Float32Array(pos.count * 2);
  let ax = 0;
  let ay = 0;
  let az = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (i % 3 === 0) {
      ax = Math.abs(norm.getX(i) + norm.getX(i + 1) + norm.getX(i + 2));
      ay = Math.abs(norm.getY(i) + norm.getY(i + 1) + norm.getY(i + 2));
      az = Math.abs(norm.getZ(i) + norm.getZ(i + 1) + norm.getZ(i + 2));
    }

    let u;
    let v;
    if (ay >= ax && ay >= az) {
      u = x * uvScale;
      v = z * uvScale;
    } else if (ax >= ay && ax >= az) {
      u = z * uvScale;
      v = y * uvScale;
    } else {
      u = x * uvScale;
      v = y * uvScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Prepares a BufferGeometry for clean non-indexed merging with consistent attributes.
 */
function normalizeForMerge(rawGeom, matrix, { boxUvScale = null } = {}) {
  const g = rawGeom.index ? rawGeom.toNonIndexed() : rawGeom.clone();
  if (matrix) {
    g.applyMatrix4(matrix);
  }
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (boxUvScale !== null) {
    applyWorldBoxUVs(g, boxUvScale);
  } else if (!g.attributes.uv) {
    applyWorldBoxUVs(g, 0.5);
  }

  // Strip extra attributes (tangent, uv1, color) so mergeGeometries never mismatches.
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }
  return g;
}

// Geometry starting east of this is street side of the sealed bulkhead, unseen from the pod room.
const SEALED_VIEW_X = -19.5;

/** Moves west-of-bulkhead geometries to the front and returns their vertex (or index) count. */
function sortSealedViewFirst(geometries) {
  const isWest = (g) => {
    g.computeBoundingBox();
    return g.boundingBox.min.x < SEALED_VIEW_X;
  };
  const west = geometries.filter(isWest);
  const count = west.reduce((n, g) => n + (g.index ?? g.attributes.position).count, 0);
  geometries.splice(0, geometries.length, ...west, ...geometries.filter((g) => !west.includes(g)));
  return count;
}

/**
 * Collects architectural geometries per (layer, materialKey, shadowFlags) and merges
 * each bucket into a single Mesh to keep draw calls well under 300.
 */
class GeometryBatcher {
  constructor(materials) {
    this.materials = materials;
    this.buckets = new Map();
    this._mat4 = new THREE.Matrix4();
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._scale = new THREE.Vector3();
  }

  push(layer, materialKey, geometry, options = {}) {
    const {
      pos = [0, 0, 0],
      rot = [0, 0, 0],
      scale = [1, 1, 1],
      castShadow = true,
      receiveShadow = true,
      boxUvScale = 0.38,
    } = options;

    this._pos.set(pos[0], pos[1], pos[2]);
    this._euler.set(rot[0], rot[1], rot[2], 'YXZ');
    this._quat.setFromEuler(this._euler);
    this._scale.set(scale[0], scale[1], scale[2]);
    this._mat4.compose(this._pos, this._quat, this._scale);

    const normalized = normalizeForMerge(geometry, this._mat4, { boxUvScale });
    const key = `${layer}|${materialKey}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}`;

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        layer,
        materialKey,
        castShadow,
        receiveShadow,
        geometries: [],
      };
      this.buckets.set(key, bucket);
    }
    bucket.geometries.push(normalized);
  }

  addBox(layer, materialKey, cx, cy, cz, sx, sy, sz, opts = {}) {
    const bevel = opts.bevel ?? 0;
    const geom =
      bevel > 0
        ? new RoundedBoxGeometry(sx, sy, sz, opts.segments ?? 2, Math.min(bevel, sx * 0.25, sy * 0.25, sz * 0.25))
        : new THREE.BoxGeometry(sx, sy, sz);
    this.push(layer, materialKey, geom, {
      pos: [cx, cy, cz],
      rot: opts.rot ?? [0, 0, 0],
      castShadow: opts.castShadow ?? true,
      receiveShadow: opts.receiveShadow ?? true,
      boxUvScale: opts.boxUvScale ?? 0.36,
    });
    geom.dispose();
  }

  addCylinder(layer, materialKey, cx, cy, cz, rTop, rBot, height, radialSegments = 12, opts = {}) {
    const geom = new THREE.CylinderGeometry(rTop, rBot, height, radialSegments);
    this.push(layer, materialKey, geom, {
      pos: [cx, cy, cz],
      rot: opts.rot ?? [0, 0, 0],
      castShadow: opts.castShadow ?? true,
      receiveShadow: opts.receiveShadow ?? true,
      boxUvScale: opts.boxUvScale ?? 0.4,
    });
    geom.dispose();
  }

  addExtrusion(layer, materialKey, shape, extrudeOpts, opts = {}) {
    const geom = new THREE.ExtrudeGeometry(shape, extrudeOpts);
    this.push(layer, materialKey, geom, {
      pos: opts.pos ?? [0, 0, 0],
      rot: opts.rot ?? [0, 0, 0],
      scale: opts.scale ?? [1, 1, 1],
      castShadow: opts.castShadow ?? true,
      receiveShadow: opts.receiveShadow ?? true,
      boxUvScale: opts.boxUvScale ?? 0.38,
    });
    geom.dispose();
  }

  flush(parentGroup) {
    const meshes = [];
    for (const bucket of this.buckets.values()) {
      if (bucket.geometries.length === 0) continue;
      const sealedCount = sortSealedViewFirst(bucket.geometries);
      const merged = mergeGeometries(bucket.geometries, false);
      for (const g of bucket.geometries) g.dispose();
      if (!merged) continue;

      const mat = this.materials[bucket.materialKey];
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `merrow-L${bucket.layer}-${bucket.materialKey}`;
      mesh.layers.set(bucket.layer);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.userData.sealedCount = sealedCount;
      parentGroup.add(mesh);
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}

// ---------------------------------------------------------------------------
// Canvas Texture Generators (Signs, Date Boards, Authority Notices, Plaque)
// ---------------------------------------------------------------------------

function makeCanvasTexture(width, height, drawFn, { isColor = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createTramDateBoardTexture() {
  return makeCanvasTexture(1024, 384, (ctx, w, h) => {
    // Deep harbour-navy enamel sign board with brass border trim.
    ctx.fillStyle = '#172b3a';
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical enamel sheen gradient.
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255,244,218,0.10)');
    grad.addColorStop(0.5, 'rgba(255,244,218,0.0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Outer cream + brass double border.
    ctx.strokeStyle = '#d9b56c';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = '#efe5cf';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, w - 56, h - 56);

    // Top red harbour tram header band.
    ctx.fillStyle = '#9c2f24';
    ctx.fillRect(32, 32, w - 64, 72);
    ctx.fillStyle = '#f8f0dc';
    ctx.font = '700 34px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MERROW HARBOUR TRAMWAY  ·  STOP 04', w / 2, 69);

    // Hero date readout: 26 SEP 2411.
    ctx.fillStyle = '#f7d98e';
    ctx.font = '800 116px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillText('26 SEP 2411', w / 2, 198);

    // Divider line.
    ctx.fillStyle = 'rgba(239, 229, 207, 0.45)';
    ctx.fillRect(72, 274, w - 144, 3);

    // Bottom live arrival line.
    ctx.fillStyle = '#e7dec9';
    ctx.font = '600 30px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.fillText('NORTH QUAY LINE 2   4 MIN   |   OLD MARKET   9 MIN', w / 2, 318);
  });
}

function createTramTotemTexture() {
  return makeCanvasTexture(512, 768, (ctx, w, h) => {
    ctx.fillStyle = '#182d3d';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#d8b46a';
    ctx.lineWidth = 12;
    ctx.strokeRect(16, 16, w - 32, h - 32);

    // Heritage red header circle/badge.
    ctx.fillStyle = '#a23226';
    ctx.fillRect(28, 28, w - 56, 124);
    ctx.fillStyle = '#faf2e1';
    ctx.font = '800 44px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TRAM STOP 04', w / 2, 76);
    ctx.font = '600 26px "Trebuchet MS", sans-serif';
    ctx.fillText('MERROW MARKET PLAZA', w / 2, 122);

    // Large date box.
    ctx.fillStyle = '#0e1b26';
    ctx.fillRect(42, 182, w - 84, 152);
    ctx.strokeStyle = '#e2c278';
    ctx.lineWidth = 4;
    ctx.strokeRect(42, 182, w - 84, 152);

    ctx.fillStyle = '#f7d98e';
    ctx.font = '800 66px "Trebuchet MS", sans-serif';
    ctx.fillText('26 SEP 2411', w / 2, 242);
    ctx.fillStyle = '#d4e2ea';
    ctx.font = '600 26px "Trebuchet MS", sans-serif';
    ctx.fillText('AUTUMN SCHEDULE  ·  14:20', w / 2, 300);

    // Route strip entries.
    const routes = [
      ['02', 'NORTH QUAY', '4 MIN'],
      ['05', 'HARBOUR FERRY', '7 MIN'],
      ['08', 'OLD MILL PARK', '11 MIN'],
    ];
    let y = 398;
    for (const [num, dest, eta] of routes) {
      ctx.fillStyle = '#223d52';
      ctx.fillRect(42, y, w - 84, 88);
      ctx.fillStyle = '#b43a2b';
      ctx.fillRect(54, y + 14, 72, 60);
      ctx.fillStyle = '#fff5e4';
      ctx.font = '800 34px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(num, 90, y + 46);

      ctx.textAlign = 'left';
      ctx.font = '700 26px "Trebuchet MS", sans-serif';
      ctx.fillText(dest, 144, y + 46);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#f5d484';
      ctx.fillText(eta, w - 58, y + 46);
      y += 106;
    }
  });
}

function createShopSignTexture(title, subtitle, bgColor, accentColor, textColor = '#f7eedb') {
  return makeCanvasTexture(768, 224, (ctx, w, h) => {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.lineWidth = 2;
    ctx.strokeRect(26, 26, w - 52, h - 52);

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 46px Georgia, "Times New Roman", serif';
    ctx.fillText(title, w / 2, 92);

    ctx.fillStyle = accentColor;
    ctx.fillRect(140, 134, w - 280, 3);

    ctx.fillStyle = textColor;
    ctx.font = '600 26px "Trebuchet MS", sans-serif';
    ctx.fillText(subtitle, w / 2, 168);
  });
}

function createBronzePlaqueTextures() {
  const drawPlaque = (ctx, w, h, isBump) => {
    if (isBump) {
      ctx.fillStyle = '#404040';
      ctx.fillRect(0, 0, w, h);
    } else {
      // Cast aged bronze gradient with subtle patina edges.
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#5a4326');
      grad.addColorStop(0.35, '#7c5d33');
      grad.addColorStop(0.7, '#644926');
      grad.addColorStop(1, '#47341d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle verdigris patina around recessed border edges.
      ctx.strokeStyle = 'rgba(72, 118, 98, 0.28)';
      ctx.lineWidth = 34;
      ctx.strokeRect(22, 22, w - 44, h - 44);
    }

    // Raised outer beveled border and inner fillet.
    ctx.strokeStyle = isBump ? '#d8d8d8' : '#b78f4e';
    ctx.lineWidth = 16;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.strokeStyle = isBump ? '#a0a0a0' : '#9c783f';
    ctx.lineWidth = 5;
    ctx.strokeRect(42, 42, w - 84, h - 84);

    // Four bronze mounting bolts in corners.
    const bolts = [
      [68, 68],
      [w - 68, 68],
      [68, h - 68],
      [w - 68, h - 68],
    ];
    for (const [bx, by] of bolts) {
      ctx.beginPath();
      ctx.arc(bx, by, 14, 0, Math.PI * 2);
      ctx.fillStyle = isBump ? '#f0f0f0' : '#a78349';
      ctx.fill();
      ctx.strokeStyle = isBump ? '#202020' : '#322312';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Engraved/raised bronze typography: MERROW ARC · SEALED 15·10·2411 · WE ENDURE
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (!isBump) {
      ctx.shadowColor = 'rgba(20, 12, 4, 0.75)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 3;
    }

    ctx.fillStyle = isBump ? '#f5f5f5' : '#f2d38a';
    ctx.font = '700 84px Georgia, "Times New Roman", serif';
    ctx.fillText('MERROW ARC', w / 2, 142);

    ctx.fillStyle = isBump ? '#d0d0d0' : '#d2ab60';
    ctx.fillRect(150, 204, w - 300, 4);

    ctx.fillStyle = isBump ? '#ffffff' : '#fae2a6';
    ctx.font = '700 72px Georgia, "Times New Roman", serif';
    ctx.fillText('SEALED 15·10·2411', w / 2, 276);

    ctx.fillStyle = isBump ? '#d0d0d0' : '#d2ab60';
    ctx.fillRect(220, 338, w - 440, 4);

    ctx.fillStyle = isBump ? '#eeeeee' : '#ecc97c';
    ctx.font = '700 66px Georgia, "Times New Roman", serif';
    ctx.fillText('WE ENDURE', w / 2, 404);
  };

  return {
    map: makeCanvasTexture(1024, 512, (ctx, w, h) => drawPlaque(ctx, w, h, false), { isColor: true }),
    bumpMap: makeCanvasTexture(1024, 512, (ctx, w, h) => drawPlaque(ctx, w, h, true), { isColor: false }),
  };
}

function createAuthorityNoticeTexture(variant = 'curfew') {
  return makeCanvasTexture(768, 512, (ctx, w, h) => {
    if (variant === 'curfew') {
      // High-contrast industrial safety-yellow & stencil-black Authority notice.
      ctx.fillStyle = '#cfa028';
      ctx.fillRect(0, 0, w, h);

      // Diagonal hazard stripe top/bottom bands.
      ctx.fillStyle = '#181c20';
      ctx.fillRect(0, 0, w, 64);
      ctx.fillRect(0, h - 42, w, 42);
      ctx.fillStyle = '#cfa028';
      for (let x = -40; x < w + 60; x += 54) {
        ctx.beginPath();
        ctx.moveTo(x, h - 42);
        ctx.lineTo(x + 26, h - 42);
        ctx.lineTo(x + 4, h);
        ctx.lineTo(x - 22, h);
        ctx.closePath();
        ctx.fill();
      }

      ctx.strokeStyle = '#181c20';
      ctx.lineWidth = 10;
      ctx.strokeRect(18, 76, w - 36, h - 132);

      ctx.fillStyle = '#f2e8cc';
      ctx.font = '800 32px "Arial Black", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CIVIL AUTHORITY NOTICE  ·  SECTOR 17', w / 2, 34);

      ctx.fillStyle = '#14171a';
      ctx.font = '900 58px "Arial Black", Impact, sans-serif';
      ctx.fillText('RESTRICTION CODE 4-B', w / 2, 146);

      ctx.fillStyle = '#181c20';
      ctx.fillRect(54, 194, w - 108, 6);

      ctx.font = '800 72px "Arial Black", Impact, sans-serif';
      ctx.fillText('CURFEW 20:00', w / 2, 266);

      ctx.font = '700 36px "Trebuchet MS", sans-serif';
      ctx.fillText('RATION CYCLE 14  ·  BLOCK 17', w / 2, 344);
      ctx.font = '700 30px "Trebuchet MS", sans-serif';
      ctx.fillText('PRESENT PERMIT AT SCANNER ARCH', w / 2, 398);
    } else if (variant === 'containment') {
      // Red & Authority-white restriction stencil.
      ctx.fillStyle = '#8b241d';
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#e7e4dc';
      ctx.fillRect(24, 24, w - 48, h - 48);

      ctx.fillStyle = '#8b241d';
      ctx.fillRect(36, 36, w - 72, 92);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f4f0e6';
      ctx.font = '900 48px "Arial Black", Impact, sans-serif';
      ctx.fillText('CONTAINMENT SEAL', w / 2, 84);

      ctx.fillStyle = '#181c20';
      ctx.font = '900 52px "Arial Black", Impact, sans-serif';
      ctx.fillText('NO UNAUTHORIZED', w / 2, 206);
      ctx.fillText('TRANSIT BEYOND ARCH', w / 2, 270);

      ctx.fillStyle = '#8b241d';
      ctx.fillRect(76, 322, w - 152, 6);

      ctx.fillStyle = '#24292e';
      ctx.font = '700 34px "Trebuchet MS", sans-serif';
      ctx.fillText('RESTRICTION CODE 4-B  ·  4TH ASF', w / 2, 376);
      ctx.font = '700 28px "Trebuchet MS", sans-serif';
      ctx.fillText('CURFEW 20:00  ·  VIOLATORS DETAINED', w / 2, 426);
    } else {
      // Concrete-stencil grey & black ration block plate.
      ctx.fillStyle = '#434b52';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#d1d5d8';
      ctx.lineWidth = 8;
      ctx.strokeRect(20, 20, w - 40, h - 40);

      ctx.fillStyle = '#252b30';
      ctx.fillRect(34, 34, w - 68, 96);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e2e6e9';
      ctx.font = '900 54px "Arial Black", Impact, sans-serif';
      ctx.fillText('RATION BLOCK 17', w / 2, 84);

      ctx.fillStyle = '#d9b038';
      ctx.font = '800 42px "Trebuchet MS", sans-serif';
      ctx.fillText('WATER ISSUE  06:00 - 08:00', w / 2, 206);

      ctx.fillStyle = '#d7dde2';
      ctx.font = '700 38px "Trebuchet MS", sans-serif';
      ctx.fillText('RATION CYCLE 14  ·  SECTOR C', w / 2, 286);
      ctx.fillText('SCRUBBER MANIFOLD 04', w / 2, 354);
      ctx.fillStyle = '#a8c2d1';
      ctx.font = '700 30px "Trebuchet MS", sans-serif';
      ctx.fillText('CURFEW 20:00  ·  KEEP PASSAGES CLEAR', w / 2, 424);
    }
  });
}

// ---------------------------------------------------------------------------
// Extruded Architectural Profile Helpers
// ---------------------------------------------------------------------------

/**
 * Creates a rounded arch lintel shape for THEN sandstone arcade bays.
 */
function makeArchSpandrelShape(width, height, archRadius) {
  const halfW = width * 0.5;
  const r = Math.min(archRadius, halfW - 0.12, height - 0.15);
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(-halfW, height);
  shape.lineTo(halfW, height);
  shape.lineTo(halfW, 0);
  shape.lineTo(r, 0);
  shape.absarc(0, 0, r, 0, Math.PI, false);
  shape.lineTo(-halfW, 0);
  return shape;
}

/**
 * Creates an octagonal beveled duct cross-section shape for NOW scrubber ducts.
 */
function makeOctagonShape(radius) {
  const shape = new THREE.Shape();
  const c = radius * 0.4142;
  shape.moveTo(-c, -radius);
  shape.lineTo(c, -radius);
  shape.lineTo(radius, -c);
  shape.lineTo(radius, c);
  shape.lineTo(c, radius);
  shape.lineTo(-c, radius);
  shape.lineTo(-radius, c);
  shape.lineTo(-radius, -c);
  shape.closePath();
  return shape;
}

/**
 * Creates a sloped Jersey barrier cross-section for NOW street cover.
 */
function makeJerseyBarrierShape(baseHalfW = 0.34, topHalfW = 0.14, height = 1.02) {
  const shape = new THREE.Shape();
  shape.moveTo(-baseHalfW, 0);
  shape.lineTo(baseHalfW, 0);
  shape.lineTo(baseHalfW, 0.18);
  shape.lineTo(topHalfW + 0.08, 0.38);
  shape.lineTo(topHalfW, height);
  shape.lineTo(-topHalfW, height);
  shape.lineTo(-(topHalfW + 0.08), 0.38);
  shape.lineTo(-baseHalfW, 0.18);
  shape.closePath();
  return shape;
}

// ---------------------------------------------------------------------------
// Main Level Builder: Merrow Street Block (THEN 2411 + NOW 2650)
// ---------------------------------------------------------------------------

/**
 * Builds the 40 x 30 m dual-timeline Merrow street block:
 * - Layer 0 (shared): asphalt roadway, sidewalks, tram rails, stairs
 * - Layer 1 (THEN 2411): sunlit sandstone & brick facades, colonnaded arcade,
 *   shopfronts & signs, upper walkway, Merrow tram stop ("26 SEP 2411"),
 *   planters & autumn trees, open harbour overlook & sky
 * - Layer 2 (NOW 2650): concrete bulkheads poured into THEN streets (creating
 *   shift-denial zones), 14 m filtered-panel lid ceiling, scrubber ducts,
 *   sodium & cold LED fixtures, stencilled Authority notices, and the bronze
 *   plaque ("MERROW ARC · SEALED 15·10·2411 · WE ENDURE")
 *
 * Exposes `level.collision.then` and `level.collision.now`.
 */
export async function buildLevelMerrow({ renderer, scene, settings = null, extensions = [], kitOnly = false } = {}) {
  const root = new THREE.Group();
  root.name = 'level-merrow';

  const collisionThen = new CollisionWorld('merrow-then');
  const collisionNow = new CollisionWorld('merrow-now');

  const maxGpuAniso = renderer.capabilities.getMaxAnisotropy();
  const texLoader = new THREE.TextureLoader();

  const PBR_FOLDERS = [
    { key: 'cobbles', folder: 'harbour_cobbles' },
    { key: 'brick', folder: 'warm_brick' },
    { key: 'plaster', folder: 'painted_plaster' },
    { key: 'stone', folder: 'sunlit_stone' },
    { key: 'wood', folder: 'weathered_wood' },
    { key: 'bark', folder: 'tree_bark' },
    { key: 'foliage', folder: 'foliage_card', clamp: true },
    { key: 'concrete', folder: 'grimy_concrete' },
    { key: 'metal', folder: 'corroded_metal' },
    { key: 'hazard', folder: 'hazard_steel' },
    { key: 'asphalt', folder: 'asphalt' },
  ];

  async function loadAllPbrSets(isLow) {
    const aniso = Math.min(isLow ? 4 : 8, maxGpuAniso);
    const entries = await Promise.all(
      PBR_FOLDERS.map(async (item) => [
        item.key,
        await loadPbrSet(texLoader, item.folder, {
          isLow,
          anisotropy: aniso,
          clamp: Boolean(item.clamp),
        }),
      ])
    );
    return Object.fromEntries(entries);
  }

  let currentIsLow = settings?.quality === QUALITY_TIERS.LOW;
  setWorldPbrQuality(!currentIsLow);
  let activeSets = await loadAllPbrSets(currentIsLow);
  let disposed = false;
  let qualityRequestId = 0;

  const levelTimeUniform = { value: 0 };
  const thenSunDir = new THREE.Vector3(-22, 36, -19).normalize();
  const windowMaps = createWindowGlassMaps();
  const wovenMaps = createWovenCanvasMaps();

  // Shared PBR material palette (kept compact so merged draw calls stay low on mobile and desktop).
  const materials = {
    // Street, sidewalk, and rail materials
    harbourCobbles: new THREE.MeshStandardMaterial({
      color: '#ece6dc',
      map: activeSets.cobbles.map,
      normalMap: activeSets.cobbles.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: activeSets.cobbles.roughnessMap,
      roughness: 0.78,
      metalness: 0.05,
      envMapIntensity: 1.05,
    }),
    asphalt: new THREE.MeshStandardMaterial({
      color: '#acb4bc',
      map: activeSets.asphalt.map,
      normalMap: activeSets.asphalt.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: activeSets.asphalt.roughnessMap,
      roughness: 0.86,
      metalness: 0.06,
      envMapIntensity: 1.4,
    }),
    thenSidewalk: new THREE.MeshStandardMaterial({
      color: '#ddd2bc',
      map: activeSets.stone.map,
      normalMap: activeSets.stone.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: activeSets.stone.roughnessMap,
      roughness: 0.85,
      metalness: 0.03,
      envMapIntensity: 0.88,
    }),
    railSteel: new THREE.MeshStandardMaterial({
      color: '#88949e',
      normalMap: activeSets.metal.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: activeSets.metal.roughnessMap,
      roughness: 0.22,
      metalness: 0.92,
      envMapIntensity: 1.7,
    }),

    // THEN (2411) bright stylized coastal harbour materials
    sandstone: new THREE.MeshStandardMaterial({
      color: '#e2d7c2',
      map: activeSets.stone.map,
      normalMap: activeSets.stone.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: activeSets.stone.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
    }),
    paintedPlaster: new THREE.MeshStandardMaterial({
      color: '#d8b482',
      map: activeSets.plaster.map,
      normalMap: activeSets.plaster.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: activeSets.plaster.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    }),
    sandstoneTrim: new THREE.MeshStandardMaterial({
      color: '#dad0b8',
      map: activeSets.plaster.map,
      normalMap: activeSets.plaster.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: activeSets.plaster.roughnessMap,
      roughness: 0.84,
      metalness: 0.02,
    }),
    brick: new THREE.MeshStandardMaterial({
      color: '#eeddd1',
      map: activeSets.brick.map,
      normalMap: activeSets.brick.normalMap,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughnessMap: activeSets.brick.roughnessMap,
      roughness: 0.88,
      metalness: 0.03,
    }),
    tramRed: new THREE.MeshStandardMaterial({
      color: '#c43a2b',
      normalMap: activeSets.metal.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: activeSets.metal.roughnessMap,
      roughness: 0.24,
      metalness: 0.44,
      envMapIntensity: 1.55,
    }),
    ironWork: new THREE.MeshStandardMaterial({
      color: '#343f4a',
      normalMap: activeSets.metal.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: activeSets.metal.roughnessMap,
      roughness: 0.28,
      metalness: 0.8,
      envMapIntensity: 1.6,
    }),
    warmWood: new THREE.MeshStandardMaterial({
      color: '#cc9662',
      map: activeSets.wood.map,
      normalMap: activeSets.wood.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: activeSets.wood.roughnessMap,
      roughness: 0.7,
      metalness: 0.04,
    }),
    windowGlass: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: windowMaps.map,
      roughnessMap: windowMaps.roughnessMap,
      normalMap: windowMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.92,
      metalness: 0.35,
      envMapIntensity: 1.65,
    }),
    awningWarm: new THREE.MeshStandardMaterial({
      color: '#ce4b35',
      normalMap: wovenMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: wovenMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.01,
    }),
    awningGreen: new THREE.MeshStandardMaterial({
      color: '#2c7056',
      normalMap: wovenMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: wovenMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.01,
    }),
    awningCream: new THREE.MeshStandardMaterial({
      color: '#ecdaae',
      normalMap: wovenMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: wovenMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.01,
    }),
    planterSoil: new THREE.MeshStandardMaterial({
      color: '#423122',
      normalMap: activeSets.bark.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.96,
      metalness: 0.0,
    }),
    treeBark: new THREE.MeshStandardMaterial({
      color: '#9c7d5f',
      map: activeSets.bark.map,
      normalMap: activeSets.bark.normalMap,
      normalScale: new THREE.Vector2(1.12, 1.12),
      roughnessMap: activeSets.bark.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
    }),
    foliageCard: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: activeSets.foliage.map,
      normalMap: activeSets.foliage.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: activeSets.foliage.roughnessMap,
      roughness: 0.82,
      metalness: 0.0,
      emissive: new THREE.Color('#304418'),
      emissiveIntensity: 0.14,
      alphaTest: 0.48,
      side: THREE.FrontSide,
    }),
    thenLampGlow: new THREE.MeshStandardMaterial({
      color: '#fff5d8',
      emissive: new THREE.Color('#ffd88a'),
      emissiveIntensity: 1.55,
      roughness: 0.16,
      metalness: 0.1,
    }),

    // NOW (2650) board-formed concrete & corroded Authority megastructure materials
    nowConcrete: new THREE.MeshStandardMaterial({
      color: '#aeb8c2',
      map: activeSets.concrete.map,
      normalMap: activeSets.concrete.normalMap,
      normalScale: new THREE.Vector2(1.65, 1.65),
      roughnessMap: activeSets.concrete.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.96,
    }),
    nowConcreteDark: new THREE.MeshStandardMaterial({
      color: '#76828e',
      map: activeSets.concrete.map,
      normalMap: activeSets.concrete.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: activeSets.concrete.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.92,
    }),
    authoritySteel: new THREE.MeshStandardMaterial({
      color: '#95aab9',
      map: activeSets.metal.map,
      normalMap: activeSets.metal.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: activeSets.metal.roughnessMap,
      roughness: 0.36,
      metalness: 0.78,
      envMapIntensity: 1.68,
    }),
    ductMetal: new THREE.MeshStandardMaterial({
      color: '#b6c6d4',
      map: activeSets.metal.map,
      normalMap: activeSets.metal.normalMap,
      normalScale: new THREE.Vector2(0.84, 0.84),
      roughnessMap: activeSets.metal.roughnessMap,
      roughness: 0.28,
      metalness: 0.84,
      envMapIntensity: 1.75,
    }),
    darkSteel: new THREE.MeshStandardMaterial({
      color: '#5a6875',
      map: activeSets.metal.map,
      normalMap: activeSets.metal.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: activeSets.metal.roughnessMap,
      roughness: 0.33,
      metalness: 0.76,
      envMapIntensity: 1.7,
    }),
    safetyYellow: new THREE.MeshStandardMaterial({
      color: '#f2ece0',
      map: activeSets.hazard.map,
      normalMap: activeSets.hazard.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: activeSets.hazard.roughnessMap,
      roughness: 0.4,
      metalness: 0.28,
      envMapIntensity: 1.3,
    }),
    lidPanelLit: new THREE.MeshStandardMaterial({
      color: '#b8d4e6',
      emissive: new THREE.Color('#7ab4d6'),
      emissiveIntensity: 1.42,
      roughness: 0.28,
      metalness: 0.1,
    }),
    lidPanelDim: new THREE.MeshStandardMaterial({
      color: '#526472',
      emissive: new THREE.Color('#4c7088'),
      emissiveIntensity: 0.52,
      roughness: 0.52,
      metalness: 0.18,
    }),
    sodiumEmissive: new THREE.MeshStandardMaterial({
      color: '#ffd898',
      emissive: new THREE.Color('#ff9224'),
      emissiveIntensity: 3.35,
      roughness: 0.16,
      metalness: 0.05,
    }),
    coldLedEmissive: new THREE.MeshStandardMaterial({
      color: '#e8fbff',
      emissive: new THREE.Color('#8ee2ff'),
      emissiveIntensity: 2.95,
      roughness: 0.16,
      metalness: 0.05,
    }),
    tealStatus: new THREE.MeshStandardMaterial({
      color: '#a8fff8',
      emissive: new THREE.Color('#38e8df'),
      emissiveIntensity: 3.05,
      roughness: 0.20,
      metalness: 0.1,
    }),
  };

  // World-space macro breakup, ground-contact grime/AO, High-only micro-bump, edge wear, rainwater streaks & wet ripples.
  enhanceWorldPbr(materials.harbourCobbles, {
    key: 'cobbles',
    macroScale: 0.18,
    macroColorAmp: 0.12,
    macroRoughAmp: 0.2,
    upwardTint: [1.03, 1.01, 0.97],
    upwardStrength: 0.22,
    microBump: 0.032,
    stains: 0.45,
  });
  enhanceWorldPbr(materials.asphalt, {
    key: 'asphalt-wet',
    macroScale: 0.16,
    macroColorAmp: 0.10,
    macroRoughAmp: 0.2,
    puddleStrength: 0.92,
    puddleScale: 0.15,
    puddleThreshold: 0.53,
    puddleRoughness: 0.05,
    puddleDarken: 0.52,
    microBump: 0.028,
    wetRipples: 0.042,
    timeUniform: levelTimeUniform,
    wetness: 0.55,
  });
  enhanceWorldPbr(materials.thenSidewalk, {
    key: 'sidewalk',
    macroScale: 0.2,
    macroColorAmp: 0.1,
    macroRoughAmp: 0.18,
    microBump: 0.026,
    stains: 0.4,
  });
  enhanceWorldPbr(materials.sandstone, {
    key: 'sandstone',
    macroScale: 0.17,
    macroColorAmp: 0.11,
    macroRoughAmp: 0.12,
    grimeHeight: 1.55,
    grimeStrength: 0.34,
    grimeTint: [0.62, 0.57, 0.50],
    microBump: 0.034,
    stains: 0.3,
  });
  enhanceWorldPbr(materials.paintedPlaster, {
    key: 'plaster',
    macroScale: 0.19,
    macroColorAmp: 0.11,
    macroRoughAmp: 0.12,
    grimeHeight: 1.4,
    grimeStrength: 0.30,
    grimeTint: [0.64, 0.58, 0.50],
    microBump: 0.024,
    stains: 0.3,
  });
  enhanceWorldPbr(materials.sandstoneTrim, {
    key: 'stone-trim',
    macroScale: 0.24,
    macroColorAmp: 0.065,
    macroRoughAmp: 0.10,
    grimeHeight: 0.9,
    grimeStrength: 0.24,
    grimeTint: [0.66, 0.61, 0.54],
    edgeWear: 0.55,
    edgeTint: [0.92, 0.88, 0.78],
    microBump: 0.02,
  });
  enhanceWorldPbr(materials.brick, {
    key: 'brick',
    macroScale: 0.21,
    macroColorAmp: 0.12,
    macroRoughAmp: 0.13,
    grimeHeight: 1.5,
    grimeStrength: 0.36,
    grimeTint: [0.56, 0.50, 0.46],
    microBump: 0.036,
    stains: 0.4,
  });
  enhanceWorldPbr(materials.nowConcrete, {
    key: 'now-concrete',
    macroScale: 0.15,
    macroColorAmp: 0.15,
    macroRoughAmp: 0.18,
    grimeHeight: 2.35,
    grimeStrength: 0.52,
    grimeTint: [0.38, 0.43, 0.48],
    rainStreaks: 0.68,
    edgeWear: 0.6,
    edgeTint: [0.68, 0.73, 0.78],
    microBump: 0.04,
    rimStrength: 0.26,
    rimTint: [0.16, 0.28, 0.38],
    stains: 0.65,
    wetness: 0.5,
  });
  enhanceWorldPbr(materials.nowConcreteDark, {
    key: 'now-concrete-dark',
    macroScale: 0.17,
    macroColorAmp: 0.14,
    macroRoughAmp: 0.14,
    grimeHeight: 2.05,
    grimeStrength: 0.46,
    grimeTint: [0.36, 0.41, 0.46],
    rainStreaks: 0.62,
    edgeWear: 0.65,
    edgeTint: [0.58, 0.64, 0.70],
    microBump: 0.038,
    rimStrength: 0.32,
    rimTint: [0.18, 0.30, 0.40],
    stains: 0.6,
    wetness: 0.6,
  });
  enhanceWorldPbr(materials.authoritySteel, {
    key: 'authority-steel',
    macroScale: 0.25,
    macroColorAmp: 0.09,
    macroRoughAmp: 0.24,
    grimeHeight: 1.45,
    grimeStrength: 0.36,
    grimeTint: [0.44, 0.48, 0.52],
    edgeWear: 1.0,
    edgeTint: [0.86, 0.90, 0.95],
    microBump: 0.024,
    rimStrength: 0.48,
    rimTint: [0.22, 0.36, 0.48],
    scratches: 0.85,
    stains: 0.5,
    wetness: 0.35,
  });
  enhanceWorldPbr(materials.ductMetal, {
    key: 'duct-metal',
    macroScale: 0.28,
    macroColorAmp: 0.08,
    macroRoughAmp: 0.22,
    edgeWear: 0.95,
    edgeTint: [0.84, 0.88, 0.92],
    microBump: 0.018,
    rimStrength: 0.52,
    rimTint: [0.24, 0.38, 0.50],
    scratches: 0.75,
    stains: 0.35,
  });
  enhanceWorldPbr(materials.darkSteel, {
    key: 'dark-steel',
    macroScale: 0.26,
    macroColorAmp: 0.09,
    macroRoughAmp: 0.24,
    grimeHeight: 1.35,
    grimeStrength: 0.34,
    grimeTint: [0.38, 0.42, 0.46],
    edgeWear: 1.0,
    edgeTint: [0.82, 0.86, 0.90],
    microBump: 0.024,
    rimStrength: 0.55,
    rimTint: [0.22, 0.36, 0.48],
    scratches: 0.9,
    stains: 0.45,
    wetness: 0.45,
  });
  enhanceWorldPbr(materials.safetyYellow, {
    key: 'safety-yellow',
    macroScale: 0.28,
    macroColorAmp: 0.08,
    macroRoughAmp: 0.16,
    grimeHeight: 1.1,
    grimeStrength: 0.32,
    grimeTint: [0.46, 0.44, 0.38],
    edgeWear: 0.95,
    edgeTint: [0.72, 0.74, 0.76],
    scratches: 0.8,
    stains: 0.55,
    microBump: 0.016,
  });
  enhanceFoliageMaterial(materials.foliageCard, {
    timeUniform: levelTimeUniform,
    sunDir: thenSunDir,
  });

  // Binding table so switching 1K <-> 512 WebP variants updates all materials cleanly with 0 shader churn.
  const materialBindings = [
    { mat: materials.harbourCobbles, setKey: 'cobbles', map: true, normal: true, rough: true },
    { mat: materials.asphalt, setKey: 'asphalt', map: true, normal: true, rough: true },
    { mat: materials.thenSidewalk, setKey: 'stone', map: true, normal: true, rough: true },
    { mat: materials.railSteel, setKey: 'metal', map: false, normal: true, rough: true },
    { mat: materials.sandstone, setKey: 'stone', map: true, normal: true, rough: true },
    { mat: materials.paintedPlaster, setKey: 'plaster', map: true, normal: true, rough: true },
    { mat: materials.sandstoneTrim, setKey: 'plaster', map: true, normal: true, rough: true },
    { mat: materials.brick, setKey: 'brick', map: true, normal: true, rough: true },
    { mat: materials.tramRed, setKey: 'metal', map: false, normal: true, rough: true },
    { mat: materials.ironWork, setKey: 'metal', map: false, normal: true, rough: true },
    { mat: materials.warmWood, setKey: 'wood', map: true, normal: true, rough: true },
    { mat: materials.planterSoil, setKey: 'bark', map: false, normal: true, rough: false },
    { mat: materials.treeBark, setKey: 'bark', map: true, normal: true, rough: true },
    { mat: materials.foliageCard, setKey: 'foliage', map: true, normal: true, rough: true },
    { mat: materials.nowConcrete, setKey: 'concrete', map: true, normal: true, rough: true },
    { mat: materials.nowConcreteDark, setKey: 'concrete', map: true, normal: true, rough: true },
    { mat: materials.authoritySteel, setKey: 'metal', map: true, normal: true, rough: true },
    { mat: materials.ductMetal, setKey: 'metal', map: true, normal: true, rough: true },
    { mat: materials.darkSteel, setKey: 'metal', map: true, normal: true, rough: true },
    { mat: materials.safetyYellow, setKey: 'hazard', map: true, normal: true, rough: true },
  ];

  function disposePbrSets(sets) {
    for (const s of Object.values(sets)) {
      s.map?.dispose();
      s.normalMap?.dispose();
      s.roughnessMap?.dispose();
    }
  }

  async function setQuality(tier) {
    const nextIsLow = tier === QUALITY_TIERS.LOW;
    setWorldPbrQuality(!nextIsLow);
    if (nextIsLow === currentIsLow || disposed) return;
    const reqId = ++qualityRequestId;
    try {
      const nextSets = await loadAllPbrSets(nextIsLow);
      if (disposed || reqId !== qualityRequestId) {
        disposePbrSets(nextSets);
        return;
      }
      const prevSets = activeSets;
      activeSets = nextSets;
      currentIsLow = nextIsLow;
      for (const b of materialBindings) {
        const s = nextSets[b.setKey];
        if (b.map) b.mat.map = s.map;
        if (b.normal) b.mat.normalMap = s.normalMap;
        if (b.rough) b.mat.roughnessMap = s.roughnessMap;
      }
      disposePbrSets(prevSets);
    } catch {
      // Keep active texture set if a live tier swap is interrupted.
    }
  }

  if (kitOnly) {
    return {
      kitOnly: true,
      materials,
      createBatcher: () => new GeometryBatcher(materials),
      setQuality,
      dispose() {
        disposed = true;
        qualityRequestId += 1;
        for (const mat of Object.values(materials)) mat.dispose?.();
        disposePbrSets(activeSets);
        windowMaps.map.dispose();
        windowMaps.roughnessMap.dispose();
        windowMaps.normalMap.dispose();
        wovenMaps.normalMap.dispose();
        wovenMaps.roughnessMap.dispose();
      },
    };
  }

  // Bespoke CanvasTexture materials for signs, notices, and the bronze plaque.
  const tramDateTex = createTramDateBoardTexture();
  const tramTotemTex = createTramTotemTexture();
  const shopRoastersTex = createShopSignTexture(
    'MERROW HARBOUR ROASTERS',
    'COFFEE · PASTRIES · EST 2384',
    '#4d1f21',
    '#d9b56c'
  );
  const shopBooksTex = createShopSignTexture(
    'KILN & QUAY BOOKS',
    'MARITIME CHARTS · BINDERY',
    '#1e3c36',
    '#dfc27d'
  );
  const shopApothecaryTex = createShopSignTexture(
    'OLD QUAY APOTHECARY',
    'HERBS · OILS · REMEDIES',
    '#23354a',
    '#e3b868'
  );
  const plaqueTex = createBronzePlaqueTextures();
  const noticeCurfewTex = createAuthorityNoticeTexture('curfew');
  const noticeContainmentTex = createAuthorityNoticeTexture('containment');
  const noticeRationTex = createAuthorityNoticeTexture('ration');

  const canvasTextures = [
    tramDateTex,
    tramTotemTex,
    shopRoastersTex,
    shopBooksTex,
    shopApothecaryTex,
    plaqueTex.map,
    plaqueTex.bumpMap,
    noticeCurfewTex,
    noticeContainmentTex,
    noticeRationTex,
  ];

  const signMaterials = {
    tramDate: new THREE.MeshStandardMaterial({ map: tramDateTex, roughness: 0.24, metalness: 0.16, envMapIntensity: 1.25 }),
    tramTotem: new THREE.MeshStandardMaterial({ map: tramTotemTex, roughness: 0.24, metalness: 0.16, envMapIntensity: 1.25 }),
    shopRoasters: new THREE.MeshStandardMaterial({ map: shopRoastersTex, roughness: 0.36, metalness: 0.12 }),
    shopBooks: new THREE.MeshStandardMaterial({ map: shopBooksTex, roughness: 0.36, metalness: 0.12 }),
    shopApothecary: new THREE.MeshStandardMaterial({ map: shopApothecaryTex, roughness: 0.36, metalness: 0.12 }),
    bronzePlaque: new THREE.MeshStandardMaterial({
      map: plaqueTex.map,
      bumpMap: plaqueTex.bumpMap,
      bumpScale: 0.032,
      roughness: 0.26,
      metalness: 0.86,
      envMapIntensity: 1.5,
    }),
    noticeCurfew: new THREE.MeshStandardMaterial({
      map: noticeCurfewTex,
      emissive: new THREE.Color('#ffd070'),
      emissiveMap: noticeCurfewTex,
      emissiveIntensity: 0.42,
      roughness: 0.44,
      metalness: 0.18,
    }),
    noticeContainment: new THREE.MeshStandardMaterial({
      map: noticeContainmentTex,
      emissive: new THREE.Color('#f0826e'),
      emissiveMap: noticeContainmentTex,
      emissiveIntensity: 0.36,
      roughness: 0.44,
      metalness: 0.18,
    }),
    noticeRation: new THREE.MeshStandardMaterial({
      map: noticeRationTex,
      emissive: new THREE.Color('#96d4ee'),
      emissiveMap: noticeRationTex,
      emissiveIntensity: 0.46,
      roughness: 0.48,
      metalness: 0.14,
    }),
  };

  const batcher = new GeometryBatcher(materials);
  const signGroup = new THREE.Group();
  signGroup.name = 'merrow-signage';
  root.add(signGroup);

  // Batch duplicate sign planes sharing the same (layer, matKey) to save draw calls on mobile.
  const signBuckets = new Map();
  const _signMat4 = new THREE.Matrix4();
  const _signPos = new THREE.Vector3();
  const _signQuat = new THREE.Quaternion();
  const _signEuler = new THREE.Euler();
  const _signScale = new THREE.Vector3(1, 1, 1);

  function addSignPlane(layer, matKey, w, h, pos, rotY = 0) {
    const geom = new THREE.PlaneGeometry(w, h);
    _signPos.set(pos[0], pos[1], pos[2]);
    _signEuler.set(0, rotY, 0, 'YXZ');
    _signQuat.setFromEuler(_signEuler);
    _signMat4.compose(_signPos, _signQuat, _signScale);
    const normalized = normalizeForMerge(geom, _signMat4, { boxUvScale: null });
    geom.dispose();
    const key = `${layer}|${matKey}`;
    let bucket = signBuckets.get(key);
    if (!bucket) {
      bucket = { layer, matKey, geometries: [] };
      signBuckets.set(key, bucket);
    }
    bucket.geometries.push(normalized);
  }

  function flushSignPlanes() {
    for (const bucket of signBuckets.values()) {
      if (bucket.geometries.length === 0) continue;
      const merged =
        bucket.geometries.length === 1
          ? bucket.geometries[0]
          : mergeGeometries(bucket.geometries, false);
      if (bucket.geometries.length > 1) {
        for (const g of bucket.geometries) g.dispose();
      }
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, signMaterials[bucket.matKey]);
      mesh.name = `merrow-L${bucket.layer}-sign-${bucket.matKey}`;
      mesh.layers.set(bucket.layer);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      signGroup.add(mesh);
    }
    signBuckets.clear();
  }

  // Solid AABB helpers ensuring collision boxes and rendered boxes match identically.
  // Supports optional per-timeline visual materials on shared collision surfaces (zero extra
  // draw calls per active timeline view, zero z-fighting).
  function addSharedSolid(matKey, cx, cy, cz, sx, sy, sz, meta = {}, opts = {}) {
    if (opts.thenMatKey && opts.nowMatKey) {
      batcher.addBox(LAYER_THEN, opts.thenMatKey, cx, cy, cz, sx, sy, sz, {
        ...opts,
        boxUvScale: opts.thenUvScale ?? opts.boxUvScale,
      });
      batcher.addBox(LAYER_NOW, opts.nowMatKey, cx, cy, cz, sx, sy, sz, {
        ...opts,
        boxUvScale: opts.nowUvScale ?? opts.boxUvScale,
      });
    } else {
      batcher.addBox(LAYER_SHARED, matKey, cx, cy, cz, sx, sy, sz, opts);
    }
    collisionThen.addFromCenterSize(cx, cy, cz, sx, sy, sz, meta);
    collisionNow.addFromCenterSize(cx, cy, cz, sx, sy, sz, meta);
  }

  function addThenSolid(matKey, cx, cy, cz, sx, sy, sz, meta = {}, opts = {}) {
    batcher.addBox(LAYER_THEN, matKey, cx, cy, cz, sx, sy, sz, opts);
    collisionThen.addFromCenterSize(cx, cy, cz, sx, sy, sz, meta);
  }

  function addNowSolid(matKey, cx, cy, cz, sx, sy, sz, meta = {}, opts = {}) {
    batcher.addBox(LAYER_NOW, matKey, cx, cy, cz, sx, sy, sz, opts);
    collisionNow.addFromCenterSize(cx, cy, cz, sx, sy, sz, meta);
  }

  // =========================================================================
  // 1. SHARED GROUND & INFRASTRUCTURE (Both CollisionWorlds)
  // =========================================================================
  // Roadbed (40 x 30 m footprint, top surface y = 0.0): harbour cobbles in THEN, asphalt in NOW.
  addSharedSolid('asphalt', 0, -0.25, 0, 40.4, 0.5, 30.4, { id: 'shared-roadbed', tag: 'floor' }, {
    thenMatKey: 'harbourCobbles',
    nowMatKey: 'asphalt',
    thenUvScale: 0.42,
    nowUvScale: 0.25,
    castShadow: false,
    receiveShadow: true,
  });

  // North sidewalk & arcade floor (y = 0.16 <= 0.35 m step-up limit).
  addSharedSolid('thenSidewalk', 0, 0.08, -10.6, 40.0, 0.16, 8.8, { id: 'shared-sidewalk-north', tag: 'floor' }, {
    thenMatKey: 'thenSidewalk',
    nowMatKey: 'nowConcrete',
    thenUvScale: 0.4,
    nowUvScale: 0.32,
    bevel: 0.03,
    castShadow: false,
    receiveShadow: true,
  });

  // South sidewalk (y = 0.16).
  addSharedSolid('thenSidewalk', 0, 0.08, 10.6, 40.0, 0.16, 8.8, { id: 'shared-sidewalk-south', tag: 'floor' }, {
    thenMatKey: 'thenSidewalk',
    nowMatKey: 'nowConcrete',
    thenUvScale: 0.4,
    nowUvScale: 0.32,
    bevel: 0.03,
    castShadow: false,
    receiveShadow: true,
  });

  // Beveled stone curb edgings along both sides of the central avenue (visual trim).
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0, 0.10, -6.14, 39.6, 0.18, 0.24, {
    bevel: 0.035,
    castShadow: true,
    receiveShadow: true,
    boxUvScale: 0.36,
  });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0, 0.10, 6.14, 39.6, 0.18, 0.24, {
    bevel: 0.035,
    castShadow: true,
    receiveShadow: true,
    boxUvScale: 0.36,
  });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 0, 0.10, -6.14, 39.6, 0.18, 0.24, {
    bevel: 0.035,
    castShadow: true,
    receiveShadow: true,
    boxUvScale: 0.36,
  });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 0, 0.10, 6.14, 39.6, 0.18, 0.24, {
    bevel: 0.035,
    castShadow: true,
    receiveShadow: true,
    boxUvScale: 0.36,
  });

  // Embedded steel tram rails running down the entire avenue (shared continuity anchor).
  const railZs = [0.45, 1.85];
  for (const rz of railZs) {
    batcher.addBox(LAYER_SHARED, 'railSteel', 0, 0.022, rz, 38.8, 0.044, 0.11, {
      castShadow: false,
      receiveShadow: true,
      boxUvScale: 0.6,
    });
  }
  for (let tx = -18; tx <= 18; tx += 2.2) {
    batcher.addBox(LAYER_THEN, 'thenSidewalk', tx, 0.012, 1.15, 0.28, 0.024, 1.65, {
      castShadow: false,
      receiveShadow: true,
      boxUvScale: 0.5,
    });
    batcher.addBox(LAYER_NOW, 'asphalt', tx, 0.012, 1.15, 0.28, 0.024, 1.65, {
      castShadow: false,
      receiveShadow: true,
      boxUvScale: 0.5,
    });
  }

  // Shared exterior stair core ascending from North arcade (y = 0.16) to Upper Walkway (y = 3.50).
  // 14 steps x 0.24 m riser (<= 0.35 m step-up), 0.40 m tread, climbing +X from x = -17.6 to -12.0.
  const stairSteps = 14;
  const stepRise = 0.238;
  const stepTread = 0.40;
  const stairStartX = -17.6;
  const stairZ = -9.15;
  const stairWidth = 1.9;
  for (let i = 0; i < stairSteps; i++) {
    const topY = 0.16 + (i + 1) * stepRise;
    const cx = stairStartX + i * stepTread + stepTread * 0.5;
    addSharedSolid(
      'thenSidewalk',
      cx,
      topY * 0.5,
      stairZ,
      stepTread + 0.02,
      topY,
      stairWidth,
      { id: `shared-stair-${i + 1}`, tag: 'step' },
      {
        thenMatKey: 'thenSidewalk',
        nowMatKey: 'nowConcrete',
        thenUvScale: 0.45,
        nowUvScale: 0.36,
        bevel: 0.015,
        castShadow: true,
        receiveShadow: true,
      }
    );
  }

  // Shared upper walkway deck slab (top surface at y = 3.50 m, x = -12.0 to +17.4, z = -10.2 to -6.5).
  addSharedSolid(
    'thenSidewalk',
    2.7,
    3.32,
    -8.35,
    29.4,
    0.36,
    3.7,
    { id: 'shared-upper-walkway', tag: 'floor' },
    {
      thenMatKey: 'thenSidewalk',
      nowMatKey: 'nowConcrete',
      thenUvScale: 0.38,
      nowUvScale: 0.32,
      bevel: 0.03,
      castShadow: true,
      receiveShadow: true,
    }
  );

  // =========================================================================
  // 2. THEN (2411) - SUNLIT HARBOURSIDE MERROW STREET BLOCK (Layer 1)
  // =========================================================================
  const arcadeColsX = [-17.0, -12.5, -8.0, -3.5, 1.0, 5.5, 10.0, 14.5, 18.2];

  // --- North Facade Buildings (z = -15.0 to -10.2) ---
  // West Sandstone Building (x = -20..-6.5, h = 10.8 m)
  addThenSolid('sandstone', -13.25, 5.4, -12.6, 13.5, 10.8, 4.8, { id: 'then-north-west-bldg', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.34,
  });
  // Center Red Brick Building (x = -6.5..+6.5, h = 12.2 m)
  addThenSolid('brick', 0.0, 6.1, -12.6, 13.0, 12.2, 4.8, { id: 'then-north-mid-bldg', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.42,
  });
  // East Sandstone Building (x = +6.5..+20, h = 10.4 m)
  addThenSolid('sandstone', 13.25, 5.2, -12.6, 13.5, 10.4, 4.8, { id: 'then-north-east-bldg', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.34,
  });

  // Cornices, stringcourses, and roof parapets along North facades.
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', -13.25, 10.85, -10.12, 13.6, 0.42, 0.56, { bevel: 0.05 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0.0, 12.25, -10.12, 13.2, 0.48, 0.62, { bevel: 0.05 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 13.25, 10.45, -10.12, 13.6, 0.42, 0.56, { bevel: 0.05 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0.0, 7.15, -10.14, 39.6, 0.24, 0.34, { bevel: 0.03 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0.0, 3.68, -10.16, 39.6, 0.22, 0.28, { bevel: 0.03 });

  // Vertical pilasters & recessed framed windows on North upper stories.
  for (let wx = -16.5; wx <= 16.5; wx += 3.3) {
    for (const wy of [5.4, 8.8]) {
      if (wy > 8.5 && Math.abs(wx) > 15.5) continue;
      // Window glass recess + sandstone frame sill & lintel
      batcher.addBox(LAYER_THEN, 'windowGlass', wx, wy, -10.16, 1.45, 2.05, 0.14, { castShadow: false });
      batcher.addBox(LAYER_THEN, 'sandstoneTrim', wx, wy - 1.08, -10.04, 1.72, 0.18, 0.32, { bevel: 0.03 });
      batcher.addBox(LAYER_THEN, 'sandstoneTrim', wx, wy + 1.10, -10.04, 1.76, 0.22, 0.34, { bevel: 0.03 });
      batcher.addBox(LAYER_THEN, 'warmWood', wx, wy, -10.08, 0.08, 2.0, 0.12, { castShadow: false });
      batcher.addBox(LAYER_THEN, 'warmWood', wx, wy + 0.15, -10.08, 1.42, 0.08, 0.12, { castShadow: false });
    }
  }

  // Ground-floor shopfront windows, mullions, awnings, and crisp canvas shop signs along North arcade.
  const northShops = [
    { x: -10.2, w: 4.4, awning: 'awningWarm', signMat: 'shopRoasters' },
    { x: 0.0, w: 5.0, awning: 'awningGreen', signMat: 'shopBooks' },
    { x: 11.8, w: 4.6, awning: 'awningCream', signMat: 'shopApothecary' },
  ];
  for (const shop of northShops) {
    batcher.addBox(LAYER_THEN, 'windowGlass', shop.x, 1.5, -10.16, shop.w - 0.5, 1.8, 0.14, { castShadow: false });
    batcher.addBox(LAYER_THEN, 'warmWood', shop.x, 0.40, -10.12, shop.w, 0.52, 0.24, { bevel: 0.02 });
    // Shopfront vertical wooden mullions & transom bar
    for (let mx = -shop.w * 0.34; mx <= shop.w * 0.35; mx += shop.w * 0.34) {
      batcher.addBox(LAYER_THEN, 'warmWood', shop.x + mx, 1.5, -10.08, 0.09, 1.85, 0.12, { castShadow: false });
    }
    batcher.addBox(LAYER_THEN, 'warmWood', shop.x, 2.38, -10.10, shop.w + 0.12, 0.14, 0.22, { bevel: 0.02 });
    // Timber signboard fascia kept strictly below walkway slab underside (y = 3.14)
    batcher.addBox(LAYER_THEN, 'warmWood', shop.x, 2.74, -10.10, shop.w + 0.16, 0.76, 0.20, { bevel: 0.02 });
    // Angled fabric awning projecting out over shopfront
    batcher.addBox(LAYER_THEN, shop.awning, shop.x, 2.34, -9.55, shop.w, 0.12, 1.15, {
      rot: [0.30, 0, 0],
      bevel: 0.02,
    });
    // Canvas shop sign mounted cleanly above awning facing +Z (top y = 3.09 < 3.14)
    addSignPlane(LAYER_THEN, shop.signMat, 3.2, 0.70, [shop.x, 2.74, -9.98], 0);
  }
  // Street-facing arcade fascia signboards so shop names read from the central avenue
  addSignPlane(LAYER_THEN, 'shopBooks', 3.4, 0.82, [-1.25, 3.68, -6.38], 0);
  addSignPlane(LAYER_THEN, 'shopApothecary', 3.4, 0.82, [7.75, 3.68, -6.38], 0);

  // North Arcade Columns (9 beveled sandstone pillars + capitals + extruded arch spandrels).
  const archShape = makeArchSpandrelShape(4.5, 1.15, 1.75);
  for (let i = 0; i < arcadeColsX.length; i++) {
    const cx = arcadeColsX[i];
    addThenSolid('sandstone', cx, 1.83, -6.78, 0.66, 3.34, 0.66, { id: `then-arcade-col-${i}`, tag: 'column' }, {
      bevel: 0.04,
      boxUvScale: 0.45,
    });
    // Plinth base & flared capital trim
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', cx, 0.34, -6.78, 0.84, 0.36, 0.84, { bevel: 0.03 });
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', cx, 3.16, -6.78, 0.88, 0.24, 0.88, { bevel: 0.03 });

    // Extruded beveled arch spandrel spanning between adjacent columns
    if (i < arcadeColsX.length - 1) {
      const nextX = arcadeColsX[i + 1];
      const span = nextX - cx;
      const midX = (cx + nextX) * 0.5;
      if (Math.abs(span - 4.5) < 0.2) {
        batcher.addExtrusion(
          LAYER_THEN,
          'sandstoneTrim',
          archShape,
          { depth: 0.48, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 },
          { pos: [midX, 2.22, -7.02], boxUvScale: 0.42 }
        );
      }
    }
  }

  // Arcade entablature fascia & Upper Walkway painted-iron balustrade (y = 3.5 to 4.55 m).
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0.6, 3.52, -6.68, 36.2, 0.42, 0.54, { bevel: 0.04 });
  // Balustrade top rail + vertical stanchions along upper walkway front edge (z = -6.58)
  batcher.addBox(LAYER_THEN, 'ironWork', 2.7, 4.54, -6.58, 29.4, 0.08, 0.09, { bevel: 0.015 });
  batcher.addBox(LAYER_THEN, 'ironWork', 2.7, 4.04, -6.58, 29.4, 0.05, 0.06, {});
  for (let rx = -11.8; rx <= 17.2; rx += 1.45) {
    batcher.addBox(LAYER_THEN, 'ironWork', rx, 4.04, -6.58, 0.06, 1.02, 0.06, {});
  }
  // Low collision curb along walkway edge so players don't accidentally slide off while strafing
  collisionThen.addFromCenterSize(2.7, 3.68, -6.55, 29.4, 0.32, 0.14, { id: 'then-walkway-rail-curb', tag: 'rail' });

  // --- South Facade Buildings (z = +9.4 to +15.0) ---
  // West Red Brick Building (x = -20..-5, h = 11.4 m)
  addThenSolid('brick', -12.5, 5.7, 12.2, 15.0, 11.4, 5.6, { id: 'then-south-west-bldg', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.42,
  });
  // Center Painted Plaster Building (x = -5..+9, h = 10.6 m) for coastal facade variety
  addThenSolid('paintedPlaster', 2.0, 5.3, 12.2, 14.0, 10.6, 5.6, { id: 'then-south-mid-bldg', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.3,
  });
  // East Harbour Brick Building (x = +9..+20, h = 9.4 m)
  addThenSolid('brick', 14.5, 4.7, 12.2, 11.0, 9.4, 5.6, { id: 'then-south-east-bldg', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.42,
  });

  // South building cornices, stringcourses, windows, and awnings.
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', -12.5, 11.45, 9.32, 15.2, 0.42, 0.56, { bevel: 0.05 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 2.0, 10.65, 9.32, 14.2, 0.42, 0.56, { bevel: 0.05 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 14.5, 9.45, 9.32, 11.2, 0.40, 0.52, { bevel: 0.05 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0.0, 3.65, 9.34, 39.6, 0.24, 0.30, { bevel: 0.03 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0.0, 7.10, 9.34, 39.6, 0.22, 0.28, { bevel: 0.03 });

  for (let wx = -16.5; wx <= 16.5; wx += 3.5) {
    for (const wy of [5.35, 8.6]) {
      if (wy > 8.0 && wx > 8.5) continue;
      batcher.addBox(LAYER_THEN, 'windowGlass', wx, wy, 9.36, 1.45, 2.0, 0.14, { castShadow: false });
      batcher.addBox(LAYER_THEN, 'sandstoneTrim', wx, wy - 1.06, 9.24, 1.72, 0.18, 0.32, { bevel: 0.03 });
      batcher.addBox(LAYER_THEN, 'sandstoneTrim', wx, wy + 1.08, 9.24, 1.76, 0.22, 0.34, { bevel: 0.03 });
    }
    // Ground-floor shopfront bays along South facade
    batcher.addBox(LAYER_THEN, 'windowGlass', wx, 1.7, 9.36, 2.2, 2.2, 0.14, { castShadow: false });
    batcher.addBox(LAYER_THEN, 'warmWood', wx, 0.45, 9.32, 2.5, 0.58, 0.22, { bevel: 0.02 });
  }
  batcher.addBox(LAYER_THEN, 'awningWarm', -12.0, 3.05, 8.75, 5.2, 0.14, 1.25, { rot: [-0.32, 0, 0], bevel: 0.02 });
  batcher.addBox(LAYER_THEN, 'awningCream', 1.8, 3.05, 8.75, 5.6, 0.14, 1.25, { rot: [-0.32, 0, 0], bevel: 0.02 });
  batcher.addBox(LAYER_THEN, 'awningGreen', 13.5, 3.05, 8.75, 4.6, 0.14, 1.25, { rot: [-0.32, 0, 0], bevel: 0.02 });

  // --- THEN Merrow Tram Stop (x = -3.6..+3.6, z = +2.8..+5.5) with "26 SEP 2411" Date Board ---
  addThenSolid('sandstoneTrim', 0.0, 0.12, 4.15, 7.6, 0.24, 2.6, { id: 'then-tram-platform', tag: 'floor' }, {
    bevel: 0.03,
    boxUvScale: 0.4,
  });
  // Painted red metal shelter columns (4 corner posts)
  const shelterPosts = [
    [-3.3, 5.1],
    [3.3, 5.1],
    [-3.3, 3.2],
    [3.3, 3.2],
  ];
  for (let i = 0; i < shelterPosts.length; i++) {
    const [px, pz] = shelterPosts[i];
    addThenSolid('tramRed', px, 1.76, pz, 0.16, 3.04, 0.16, { id: `then-tram-post-${i}`, tag: 'prop' }, {
      bevel: 0.02,
    });
  }
  // Sloped red canopy roof & cream underside fascia
  batcher.addBox(LAYER_THEN, 'tramRed', 0.0, 3.36, 4.15, 7.8, 0.18, 2.95, { rot: [-0.08, 0, 0], bevel: 0.04 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 0.0, 3.22, 2.86, 7.5, 0.18, 0.18, { bevel: 0.02 });
  // Rear glazed windbreak & warm timber bench
  addThenSolid('windowGlass', 0.0, 1.65, 5.12, 6.4, 2.4, 0.1, { id: 'then-tram-back', tag: 'prop' });
  batcher.addBox(LAYER_THEN, 'tramRed', 0.0, 0.56, 5.12, 6.6, 0.48, 0.16, { bevel: 0.02 });
  addThenSolid('warmWood', 0.0, 0.54, 4.58, 4.6, 0.54, 0.62, { id: 'then-tram-bench', tag: 'prop' }, { bevel: 0.03 });
  // Canopy warm light bar (matches PointLight #2 in THEN)
  batcher.addBox(LAYER_THEN, 'thenLampGlow', 0.0, 3.16, 4.15, 3.6, 0.09, 0.24, { castShadow: false });

  // Hero Tram Stop Date Board ("26 SEP 2411") hanging under front eaves facing -Z (toward central avenue)
  batcher.addBox(LAYER_THEN, 'ironWork', 0.0, 2.66, 3.10, 3.26, 1.24, 0.12, { bevel: 0.02 });
  addSignPlane(LAYER_THEN, 'tramDate', 3.12, 1.12, [0.0, 2.66, 3.03], Math.PI);

  // Standing Tram Timetable Totem facing West (-X) right at the West end of the tram island so
  // "26 SEP 2411" is dead-center legible from the primary street camera!
  addThenSolid('ironWork', -3.55, 1.56, 3.35, 0.22, 2.65, 1.32, { id: 'then-tram-totem', tag: 'prop' }, {
    bevel: 0.03,
  });
  addSignPlane(LAYER_THEN, 'tramTotem', 1.18, 1.78, [-3.67, 1.72, 3.35], -Math.PI / 2);
  addSignPlane(LAYER_THEN, 'tramTotem', 1.18, 1.78, [-3.43, 1.72, 3.35], Math.PI / 2);

  // --- THEN Planters & Autumn Trees (beveled stone basins + instanced layered foliage clusters) ---
  const treeSpots = [
    { x: -10.5, z: -4.6, h: 4.9, gold: false },
    { x: -1.8, z: -4.6, h: 5.4, gold: true },
    { x: 8.6, z: -4.6, h: 5.1, gold: false },
    { x: 14.2, z: -4.6, h: 4.8, gold: true },
    { x: 9.2, z: 4.6, h: 5.3, gold: false },
    { x: -15.2, z: 4.6, h: 5.0, gold: true },
  ];

  // Collect foliage cluster transforms and per-instance colors into one single-draw-call InstancedMesh.
  const foliageInstances = [];
  const rand = mulberry32(24110926);

  const greenPalette = [
    new THREE.Color('#3b7c2f'), // shaded inner emerald
    new THREE.Color('#5da838'), // lush sunlit green
    new THREE.Color('#86cc44'), // bright chartreuse crown tips
    new THREE.Color('#4c9234'), // mid foliage green
    new THREE.Color('#e6a832'), // subtle early-autumn golden spray
  ];
  const goldPalette = [
    new THREE.Color('#a86e20'), // warm shaded bronze-gold
    new THREE.Color('#e29d26'), // rich autumn gold
    new THREE.Color('#f4c43e'), // bright sunlit yellow-gold
    new THREE.Color('#d96f28'), // warm coastal maple amber
    new THREE.Color('#6ca83a'), // late-summer green accent spray
  ];
  const shrubPalette = [
    new THREE.Color('#488c34'),
    new THREE.Color('#62ab3e'),
    new THREE.Color('#7ec446'),
  ];

  for (let i = 0; i < treeSpots.length; i++) {
    const t = treeSpots[i];
    // Beveled sandstone planter box + coping lip + soil bed
    addThenSolid('sandstone', t.x, 0.34, t.z, 1.85, 0.68, 1.85, { id: `then-planter-${i}`, tag: 'cover' }, {
      bevel: 0.05,
      boxUvScale: 0.48,
    });
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', t.x, 0.68, t.z, 1.98, 0.12, 1.98, { bevel: 0.03 });
    batcher.addBox(LAYER_THEN, 'planterSoil', t.x, 0.66, t.z, 1.62, 0.12, 1.62, { castShadow: false });

    // Multi-segment tapered trunk + organic reaching boughs (merged into treeBark bucket)
    const trunkH = t.h * 0.54;
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x, 0.68 + trunkH * 0.5, t.z, 0.15, 0.24, trunkH, 8, {
      boxUvScale: 0.55,
    });
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x + 0.42, 0.68 + trunkH * 0.88, t.z + 0.24, 0.07, 0.13, 1.55, 6, {
      rot: [0.38, 0, -0.52],
      boxUvScale: 0.55,
    });
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x - 0.38, 0.68 + trunkH * 0.84, t.z - 0.26, 0.07, 0.13, 1.5, 6, {
      rot: [-0.36, 0, 0.48],
      boxUvScale: 0.55,
    });
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x - 0.16, 0.68 + trunkH * 0.92, t.z + 0.38, 0.06, 0.11, 1.35, 6, {
      rot: [0.46, 0, 0.22],
      boxUvScale: 0.55,
    });
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x + 0.18, 0.68 + trunkH * 0.94, t.z - 0.36, 0.06, 0.11, 1.3, 6, {
      rot: [-0.44, 0, -0.24],
      boxUvScale: 0.55,
    });

    // Build a dense, multi-lobed organic crown using crossed alpha-tested leaf clusters.
    const baseLeafY = 0.68 + trunkH;
    const palette = t.gold ? goldPalette : greenPalette;

    // 5 main canopy lobes (15 well-spaced larger clusters per tree -> lush silhouette with low overdraw)
    const lobes = [
      { cx: 0.0, cy: 1.38, cz: 0.0, rx: 0.95, ry: 0.70, rz: 0.95, count: 5, scale: [1.65, 2.05] },
      { cx: 0.96, cy: 0.65, cz: 0.54, rx: 0.65, ry: 0.48, rz: 0.65, count: 3, scale: [1.45, 1.82] },
      { cx: -0.94, cy: 0.70, cz: -0.50, rx: 0.68, ry: 0.50, rz: 0.68, count: 3, scale: [1.45, 1.82] },
      { cx: -0.46, cy: 0.56, cz: 0.90, rx: 0.60, ry: 0.45, rz: 0.60, count: 2, scale: [1.38, 1.72] },
      { cx: 0.50, cy: 0.64, cz: -0.86, rx: 0.60, ry: 0.45, rz: 0.60, count: 2, scale: [1.38, 1.72] },
    ];

    for (const lobe of lobes) {
      for (let k = 0; k < lobe.count; k++) {
        // Uniform spherical distribution inside each lobe ellipsoid
        const u = rand() * Math.PI * 2;
        const cosPhi = rand() * 2 - 1;
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const rad = Math.cbrt(rand());

        const lx = lobe.cx + rad * sinPhi * Math.cos(u) * lobe.rx;
        const ly = lobe.cy + rad * cosPhi * lobe.ry;
        const lz = lobe.cz + rad * sinPhi * Math.sin(u) * lobe.rz;

        const sc = lobe.scale[0] + rand() * (lobe.scale[1] - lobe.scale[0]);
        const sy = sc * (0.86 + rand() * 0.24);

        // Higher/outer clusters catch brighter sunlit crown hues; inner/lower stay deeper shaded
        const heightNorm = THREE.MathUtils.clamp((ly - 0.1) / 1.9, 0, 1);
        let color;
        if (heightNorm < 0.32 && rad < 0.68) {
          color = palette[0];
        } else {
          const pick = rand();
          if (pick < 0.14) color = palette[4];
          else if (heightNorm > 0.65 && pick < 0.65) color = palette[2];
          else if (pick < 0.62) color = palette[1];
          else color = palette[3];
        }

        foliageInstances.push({
          x: t.x + lx,
          y: baseLeafY + ly,
          z: t.z + lz,
          rx: (rand() - 0.5) * 0.42,
          ry: rand() * Math.PI * 2,
          rz: (rand() - 0.5) * 0.42,
          sx: sc,
          sy,
          sz: sc,
          color,
        });
      }
    }

    // Lush low shrub tufts tucked around the tree base inside each stone planter
    for (let s = 0; s < 3; s++) {
      const a = (s / 3) * Math.PI * 2 + rand() * 0.45;
      const r = 0.44 + rand() * 0.18;
      const sc = 0.70 + rand() * 0.22;
      foliageInstances.push({
        x: t.x + Math.cos(a) * r,
        y: 0.92 + rand() * 0.06,
        z: t.z + Math.sin(a) * r,
        rx: (rand() - 0.5) * 0.25,
        ry: rand() * Math.PI * 2,
        rz: (rand() - 0.5) * 0.25,
        sx: sc,
        sy: sc * 0.72,
        sz: sc,
        color: shrubPalette[s % shrubPalette.length],
      });
    }
  }

  // Foliage instances are finalized into one InstancedMesh after extensions run so
  // modular sections share the exact same single draw call for plants and trees.

  // --- THEN Street Lamps, Market Cover Crates & Harbour Fountain Plinth ---
  const thenLampPosts = [
    [-9.5, -5.8],
    [8.5, -5.8],
    [12.0, -2.5],
  ];
  for (const [lx, lz] of thenLampPosts) {
    batcher.addCylinder(LAYER_THEN, 'ironWork', lx, 2.0, lz, 0.07, 0.12, 4.0, 8);
    batcher.addBox(LAYER_THEN, 'ironWork', lx, 4.18, lz, 0.44, 0.12, 0.44, { bevel: 0.02 });
    batcher.addBox(LAYER_THEN, 'thenLampGlow', lx, 3.94, lz, 0.30, 0.36, 0.30, { castShadow: false });
  }

  // Low tactical cover in THEN (framed wooden market crates & east harbour fountain plinth)
  addThenSolid('warmWood', -5.4, 0.50, -1.75, 1.32, 1.00, 0.92, { id: 'then-crate-west', tag: 'cover' }, {
    bevel: 0.02,
    boxUvScale: 0.68,
  });
  // Iron corner straps & wood rail trim on foreground crate
  batcher.addBox(LAYER_THEN, 'ironWork', -5.4, 0.98, -1.75, 1.36, 0.07, 0.96, { bevel: 0.01 });
  batcher.addBox(LAYER_THEN, 'ironWork', -5.4, 0.06, -1.75, 1.36, 0.08, 0.96, { bevel: 0.01 });
  batcher.addBox(LAYER_THEN, 'ironWork', -5.4, 0.50, -1.75, 1.36, 0.06, 0.96, {});
  addThenSolid('warmWood', -4.2, 0.38, -2.15, 0.9, 0.76, 0.85, { id: 'then-crate-west-2', tag: 'cover' }, {
    bevel: 0.02,
    boxUvScale: 0.68,
  });
  batcher.addBox(LAYER_THEN, 'ironWork', -4.2, 0.74, -2.15, 0.94, 0.06, 0.89, {});
  addThenSolid('sandstone', 13.5, 0.55, -0.9, 2.2, 1.1, 2.2, { id: 'then-harbour-plinth', tag: 'cover' }, { bevel: 0.06 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 13.5, 1.15, -0.9, 2.45, 0.16, 2.45, { bevel: 0.04 });

  // --- THEN East Harbour Overlook (open sky above low seawall!) & West Viaduct Arch ---
  // East Harbour Seawall at x = +18.6 (low 1.15 m stone balustrade so open golden autumn sky fills the vista)
  addThenSolid('sandstone', 18.8, 0.58, 0.0, 0.9, 1.16, 21.0, { id: 'then-east-seawall', tag: 'wall' }, { bevel: 0.05 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 18.8, 1.22, 0.0, 1.12, 0.16, 21.2, { bevel: 0.03 });
  for (let pz = -9; pz <= 9; pz += 4.5) {
    batcher.addBox(LAYER_THEN, 'sandstone', 18.8, 0.85, pz, 1.18, 1.7, 1.18, { bevel: 0.05 });
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', 18.8, 1.76, pz, 1.32, 0.18, 1.32, { bevel: 0.04 });
  }
  // Invisible/low boundary check wall on East seawall above 1.16 m so player stays on block
  collisionThen.addFromCenterSize(19.6, 5.0, 0.0, 0.8, 10.0, 30.0, { id: 'then-east-bound', tag: 'bound' });

  // West Sandstone Viaduct Portal at x = -19.2 (open sky above y = 7.4 m, tram arch opening)
  addThenSolid('sandstone', -19.2, 3.6, -7.8, 1.6, 7.2, 5.6, { id: 'then-west-pier-n', tag: 'wall' }, { bevel: 0.06 });
  addThenSolid('sandstone', -19.2, 3.6, 7.8, 1.6, 7.2, 5.6, { id: 'then-west-pier-s', tag: 'wall' }, { bevel: 0.06 });
  batcher.addBox(LAYER_THEN, 'sandstone', -19.2, 6.7, 0.0, 1.7, 1.4, 10.4, { bevel: 0.06 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', -19.2, 7.5, 0.0, 1.95, 0.34, 21.6, { bevel: 0.04 });
  let thenWestPortalOpened = false;

  // =========================================================================
  // 3. NOW (2650) - MERROW ARC RATION BLOCK 17 POURED OVER THEN (Layer 2)
  // =========================================================================

  // --- NOW North & South Concrete-Encased Building Shells (rising full 14 m to the Lid) ---
  addNowSolid('nowConcrete', 0.0, 7.0, -12.6, 40.0, 14.0, 4.8, { id: 'now-north-wall', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.3,
  });
  addNowSolid('nowConcrete', 0.0, 7.0, 12.2, 40.0, 14.0, 5.6, { id: 'now-south-wall', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.3,
  });

  // Heavy vertical poured-concrete buttresses along North and South facades (preserving building bay rhythm).
  for (let bx = -17.0; bx <= 17.5; bx += 4.5) {
    batcher.addBox(LAYER_NOW, 'nowConcreteDark', bx, 7.0, -10.0, 0.95, 14.0, 0.65, { bevel: 0.05 });
    batcher.addBox(LAYER_NOW, 'nowConcreteDark', bx, 7.0, 9.15, 1.05, 14.0, 0.72, { bevel: 0.05 });
  }

  // Bolted Authority steel window shutters sealing the old THEN upper windows on both facades.
  for (let wx = -16.5; wx <= 16.5; wx += 3.3) {
    for (const wy of [5.4, 8.8]) {
      batcher.addBox(LAYER_NOW, 'authoritySteel', wx, wy, -10.08, 1.65, 2.2, 0.22, { bevel: 0.03 });
      batcher.addBox(LAYER_NOW, 'darkSteel', wx, wy, -9.96, 1.48, 0.14, 0.08, {});
    }
  }
  for (let wx = -16.5; wx <= 16.5; wx += 3.5) {
    for (const wy of [5.35, 8.6]) {
      batcher.addBox(LAYER_NOW, 'authoritySteel', wx, wy, 9.25, 1.65, 2.15, 0.22, { bevel: 0.03 });
      batcher.addBox(LAYER_NOW, 'darkSteel', wx, wy, 9.13, 1.48, 0.14, 0.08, {});
    }
    // Sealed ground-floor shopfront shutters on South facade
    batcher.addBox(LAYER_NOW, 'authoritySteel', wx, 1.8, 9.22, 2.5, 2.9, 0.28, { bevel: 0.03 });
    batcher.addBox(LAYER_NOW, 'safetyYellow', wx, 0.38, 9.06, 2.5, 0.16, 0.08, {
      castShadow: false,
      boxUvScale: 0.9,
    });
  }

  // Horizontal steel cable trays & utility pipe runs along both facades.
  for (const ty of [3.75, 7.15, 10.6]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', 0.0, ty, -9.86, 39.2, 0.22, 0.34, {});
    batcher.addBox(LAYER_NOW, 'darkSteel', 0.0, ty, 8.95, 39.2, 0.24, 0.36, {});
  }

  // --- NOW Arcade Columns (exact same 9 positions as THEN, concrete-jacketed!) + Sealed Ration Vaults ---
  for (let i = 0; i < arcadeColsX.length; i++) {
    const cx = arcadeColsX[i];
    addNowSolid('nowConcreteDark', cx, 1.83, -6.78, 0.78, 3.34, 0.78, { id: `now-arcade-col-${i}`, tag: 'column' }, {
      bevel: 0.04,
      boxUvScale: 0.36,
    });
    // Steel reinforcement collar at column head & base
    batcher.addBox(LAYER_NOW, 'authoritySteel', cx, 0.42, -6.78, 0.90, 0.52, 0.90, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', cx, 3.10, -6.78, 0.90, 0.32, 0.90, { bevel: 0.02 });
  }
  // Pour two arcade bays shut with concrete ration vaults & steel shutter doors (while leaving others open).
  addNowSolid('nowConcrete', -10.25, 1.83, -8.35, 3.85, 3.34, 3.1, { id: 'now-arcade-infill-w', tag: 'bulkhead' }, {
    bevel: 0.05,
  });
  batcher.addBox(LAYER_NOW, 'authoritySteel', -10.25, 1.45, -6.74, 2.4, 2.5, 0.18, { bevel: 0.02 });
  addSignPlane(LAYER_NOW, 'noticeRation', 2.2, 1.45, [-10.25, 2.05, -6.62], 0);

  addNowSolid('nowConcrete', 7.75, 1.83, -8.35, 3.85, 3.34, 3.1, { id: 'now-arcade-infill-e', tag: 'bulkhead' }, {
    bevel: 0.05,
  });
  batcher.addBox(LAYER_NOW, 'authoritySteel', 7.75, 1.45, -6.74, 2.4, 2.5, 0.18, { bevel: 0.02 });

  // Upper Walkway reinforced industrial parapet & safety-yellow lip (same deck height y = 3.5 m!).
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 2.7, 3.88, -6.58, 29.4, 0.78, 0.22, { bevel: 0.03 });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 2.7, 4.30, -6.58, 29.4, 0.08, 0.24, {
    castShadow: false,
    boxUvScale: 0.9,
  });
  batcher.addBox(LAYER_NOW, 'darkSteel', 2.7, 4.62, -6.58, 29.4, 0.07, 0.08, {});
  for (let rx = -11.8; rx <= 17.2; rx += 2.4) {
    batcher.addBox(LAYER_NOW, 'darkSteel', rx, 4.35, -6.58, 0.08, 0.65, 0.08, {});
  }
  collisionNow.addFromCenterSize(2.7, 3.88, -6.58, 29.4, 0.78, 0.24, { id: 'now-walkway-parapet', tag: 'rail' });

  // --- HERO NOW BULKHEAD #1: Mid-Street Ration Block 17 Bulkhead (Shift-Denial Zone #1) ---
  // Poured directly over THEN's open sunny north-central lane at x = +4.2..+8.2, z = -5.6..-0.8.
  addNowSolid('nowConcrete', 6.2, 7.0, -3.2, 4.0, 14.0, 4.8, { id: 'now-bulkhead-ration17', tag: 'bulkhead' }, {
    bevel: 0.08,
    boxUvScale: 0.3,
  });
  // Chamfered architectural concrete ribs & lower steel plinth around the bulkhead
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 6.2, 0.45, -3.2, 4.24, 0.9, 5.04, { bevel: 0.06 });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 6.2, 0.14, -3.2, 4.28, 0.16, 5.08, {
    castShadow: false,
    boxUvScale: 0.9,
  });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 6.2, 7.0, -0.74, 4.18, 14.0, 0.26, { bevel: 0.04 });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 4.14, 7.0, -1.25, 0.26, 14.0, 0.68, { bevel: 0.04 });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 4.14, 7.0, -5.15, 0.26, 14.0, 0.68, { bevel: 0.04 });

  // THE BRONZE PLAQUE: "MERROW ARC · SEALED 15·10·2411 · WE ENDURE"
  // Mounted prominently on the West face (x = +4.16, facing -X toward spawn & main street camera!)
  batcher.addBox(LAYER_NOW, 'darkSteel', 4.18, 2.08, -3.2, 0.14, 1.48, 2.68, { bevel: 0.03 });
  addSignPlane(LAYER_NOW, 'bronzePlaque', 2.48, 1.24, [4.10, 2.08, -3.2], -Math.PI / 2);

  // Stencilled Authority Ration Notice mounted high on the South face of the bulkhead (facing +Z across tramway)
  batcher.addBox(LAYER_NOW, 'darkSteel', 6.2, 2.65, -0.60, 2.55, 1.72, 0.08, {});
  addSignPlane(LAYER_NOW, 'noticeRation', 2.42, 1.60, [6.2, 2.65, -0.55], 0);

  // --- HERO NOW BULKHEAD #2: South-West Containment Pour (Shift-Denial Zone #2) ---
  // Poured over THEN's open south-west lane at x = -13.0..-8.6, z = +2.6..+6.0.
  addNowSolid('nowConcrete', -10.8, 3.4, 4.3, 4.4, 6.8, 3.4, { id: 'now-bulkhead-sw', tag: 'bulkhead' }, {
    bevel: 0.08,
    boxUvScale: 0.3,
  });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', -10.8, 0.4, 4.3, 4.6, 0.8, 3.6, { bevel: 0.05 });
  batcher.addBox(LAYER_NOW, 'safetyYellow', -10.8, 0.14, 4.3, 4.64, 0.14, 3.64, {
    castShadow: false,
    boxUvScale: 0.9,
  });
  batcher.addBox(LAYER_NOW, 'authoritySteel', -10.8, 6.95, 4.3, 4.5, 0.36, 3.5, { bevel: 0.04 });
  // Stencilled Containment Seal notice facing East (+X) toward central plaza
  batcher.addBox(LAYER_NOW, 'darkSteel', -8.56, 2.2, 4.3, 0.08, 1.62, 2.38, {});
  addSignPlane(LAYER_NOW, 'noticeContainment', 2.26, 1.50, [-8.51, 2.2, 4.3], Math.PI / 2);

  // --- NOW Converted Tram Stop -> Authority Security Checkpoint (exact same footprint!) ---
  addNowSolid('nowConcreteDark', 0.0, 0.12, 4.15, 7.6, 0.24, 2.6, { id: 'now-checkpoint-platform', tag: 'floor' }, {
    bevel: 0.03,
  });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 0.0, 0.22, 2.88, 7.6, 0.08, 0.12, {
    castShadow: false,
    boxUvScale: 0.9,
  });
  // Encased checkpoint booth posts & heavy flat Authority steel roof (same 4 corner anchors as THEN tram shelter)
  for (let i = 0; i < shelterPosts.length; i++) {
    const [px, pz] = shelterPosts[i];
    addNowSolid('authoritySteel', px, 1.76, pz, 0.26, 3.04, 0.26, { id: `now-checkpoint-post-${i}`, tag: 'prop' }, {
      bevel: 0.02,
    });
  }
  batcher.addBox(LAYER_NOW, 'darkSteel', 0.0, 3.40, 4.15, 7.9, 0.34, 3.05, { bevel: 0.04 });
  // Bolted steel armor enclosure at back of converted tram shelter
  addNowSolid('authoritySteel', 0.0, 1.65, 5.12, 6.5, 2.7, 0.22, { id: 'now-checkpoint-back', tag: 'cover' }, {
    bevel: 0.03,
  });
  // Authority Curfew / Restriction Notice riveted directly onto the old tram sign frame (facing -Z & -X)
  batcher.addBox(LAYER_NOW, 'darkSteel', 0.0, 2.62, 3.02, 2.86, 1.74, 0.12, { bevel: 0.02 });
  addSignPlane(LAYER_NOW, 'noticeCurfew', 2.74, 1.62, [0.0, 2.62, 2.95], Math.PI);

  // Notice totem facing West (-X) at the exact spot of THEN's timetable totem!
  addNowSolid('darkSteel', -3.55, 1.56, 3.35, 0.26, 2.65, 1.66, { id: 'now-checkpoint-totem', tag: 'prop' }, {
    bevel: 0.03,
  });
  addSignPlane(LAYER_NOW, 'noticeCurfew', 1.52, 1.06, [-3.69, 1.92, 3.35], -Math.PI / 2);

  // Authority Scanner Arch straddling the old tram tracks at x = -3.65 (z = -0.7 to +2.8)
  addNowSolid('authoritySteel', -3.65, 1.95, -0.75, 0.42, 3.9, 0.42, { id: 'now-scanner-post-n', tag: 'prop' }, {
    bevel: 0.03,
  });
  batcher.addBox(LAYER_NOW, 'authoritySteel', -3.65, 3.78, 1.12, 0.56, 0.46, 4.2, { bevel: 0.04 });
  batcher.addBox(LAYER_NOW, 'tealStatus', -3.65, 3.53, 1.12, 0.16, 0.08, 3.4, { castShadow: false });
  batcher.addBox(LAYER_NOW, 'tealStatus', -3.44, 2.1, -0.75, 0.06, 1.8, 0.08, { castShadow: false });

  // --- NOW Street Cover: Extruded Concrete Jersey Barriers (clean shooting lanes) ---
  const jerseyShape = makeJerseyBarrierShape(0.34, 0.13, 1.02);
  const jerseyBarriers = [
    { id: 'now-jersey-1', x: -5.0, z: -1.8, len: 2.8, rotY: 0.08 },
    { id: 'now-jersey-2', x: 1.4, z: -2.0, len: 2.6, rotY: -0.06 },
    { id: 'now-jersey-3', x: 11.4, z: 1.6, len: 2.8, rotY: 0.12 },
    { id: 'now-jersey-4', x: 0.8, z: 2.75, len: 3.2, rotY: 0.0 },
  ];
  for (const jb of jerseyBarriers) {
    // Extrusion extends along +Z from 0..len; center it and rotate so length runs along X when rotY=0.
    batcher.addExtrusion(
      LAYER_NOW,
      'nowConcrete',
      jerseyShape,
      { depth: jb.len, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2 },
      {
        pos: [jb.x - Math.cos(jb.rotY) * (jb.len * 0.5), 0.0, jb.z + Math.sin(jb.rotY) * (jb.len * 0.5)],
        rot: [0, Math.PI / 2 + jb.rotY, 0],
        boxUvScale: 0.45,
      }
    );
    collisionNow.addFromCenterSize(jb.x, 0.51, jb.z, jb.len, 1.02, 0.72, { id: jb.id, tag: 'cover' });
  }

  // --- NOW East & West Sealed Containment Walls (completely closing off THEN's open harbour sky!) ---
  // East Harbour Seal Bulkhead at x = +17.6..+20.0 (14 m tall monolithic concrete + steel blast doors)
  // The wall itself (and its closed blast doors) is built after the extensions run, so a
  // section can open the doorway (see openNowEastPortal / buildNowEastSealWall below).
  let nowEastPortalOpened = false;
  batcher.addBox(LAYER_NOW, 'darkSteel', 17.46, 5.8, 0.4, 0.52, 0.52, 6.4, { bevel: 0.04 });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 17.44, 0.22, 0.4, 0.42, 0.24, 5.8, {
    castShadow: false,
    boxUvScale: 0.9,
  });
  // Vertical structural concrete piers framing the East blast door
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 17.35, 7.0, -3.2, 0.9, 14.0, 1.2, { bevel: 0.06 });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 17.35, 7.0, 4.0, 0.9, 14.0, 1.2, { bevel: 0.06 });
  // Authority notice on East seal bulkhead facing -X
  addSignPlane(LAYER_NOW, 'noticeContainment', 2.8, 1.85, [17.55, 7.6, 0.4], -Math.PI / 2);

  // West Containment Seal Wall at x = -20.0..-18.2 (14 m tall concrete sealing THEN's open viaduct arch)
  addNowSolid('nowConcrete', -19.1, 7.0, 0.0, 1.8, 14.0, 30.0, { id: 'now-west-seal-wall', tag: 'bulkhead' }, {
    bevel: 0.06,
    boxUvScale: 0.28,
  });
  batcher.addBox(LAYER_NOW, 'authoritySteel', -18.12, 2.7, 0.6, 0.28, 5.4, 5.2, { bevel: 0.03 });
  batcher.addBox(LAYER_NOW, 'safetyYellow', -18.06, 0.20, 0.6, 0.32, 0.22, 5.4, {
    castShadow: false,
    boxUvScale: 0.9,
  });

  // --- NOW THE LID CEILING (~14 m up, spanning entire 40 x 30 m block, zero open sky!) ---
  // Solid roof slab at y = 14.25 m
  addNowSolid('nowConcreteDark', 0.0, 14.35, 0.0, 40.4, 0.5, 30.4, { id: 'now-lid-slab', tag: 'ceiling' }, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.22,
  });

  // Heavy coffered concrete-and-steel roof girders (N-S and E-W grid at y = 13.55 m)
  const lidBeamsX = [-16, -10, -4, 2, 8, 14];
  for (const bx of lidBeamsX) {
    batcher.addBox(LAYER_NOW, 'darkSteel', bx, 13.62, 0.0, 0.62, 0.96, 22.0, {
      bevel: 0.03,
      castShadow: false,
      receiveShadow: true,
    });
  }
  const lidBeamsZ = [-9.5, -3.5, 2.5, 8.5];
  for (const bz of lidBeamsZ) {
    batcher.addBox(LAYER_NOW, 'darkSteel', 0.0, 13.68, bz, 38.0, 0.84, 0.56, {
      bevel: 0.03,
      castShadow: false,
      receiveShadow: true,
    });
  }

  // Filtered Lid Light Panels recessed inside coffer bays (mix of lit, dim, and dead panels).
  const panelXs = [-13, -7, -1, 5, 11];
  const panelZs = [-6.5, -0.5, 5.5];
  for (let ix = 0; ix < panelXs.length; ix++) {
    for (let iz = 0; iz < panelZs.length; iz++) {
      const px = panelXs[ix];
      const pz = panelZs[iz];
      const pattern = (ix * 3 + iz * 5) % 7;
      let panelMat = 'lidPanelLit';
      if (pattern === 2 || pattern === 5) panelMat = 'lidPanelDim';
      if (pattern === 6) panelMat = 'darkSteel'; // dead panel
      batcher.addBox(LAYER_NOW, panelMat, px, 14.04, pz, 4.6, 0.12, 4.6, {
        castShadow: false,
        receiveShadow: false,
      });
    }
  }

  // --- NOW Overhead Scrubber Ducts (extruded beveled octagonal trunks + flanged collars + hangers) ---
  const ductOctShape = makeOctagonShape(0.68);
  const crossDuctXs = [-12.2, -2.4, 6.2, 12.6];
  for (let i = 0; i < crossDuctXs.length; i++) {
    const dx = crossDuctXs[i];
    const dy = i % 2 === 0 ? 8.2 : 10.2;
    // Main cross-street octagonal scrubber duct (spanning z = -10.0 to +9.2)
    batcher.addExtrusion(
      LAYER_NOW,
      'ductMetal',
      ductOctShape,
      { depth: 19.2, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 },
      { pos: [dx, dy, -10.0], boxUvScale: 0.5 }
    );
    // Bolted steel flange collars & vertical hanger struts up to the lid
    for (let fz = -7.5; fz <= 7.5; fz += 3.75) {
      batcher.addBox(LAYER_NOW, 'darkSteel', dx, dy, fz, 1.54, 1.54, 0.16, { bevel: 0.02 });
      batcher.addBox(LAYER_NOW, 'darkSteel', dx - 0.55, (dy + 13.7) * 0.5, fz, 0.09, 13.7 - dy, 0.09, {
        castShadow: false,
      });
      batcher.addBox(LAYER_NOW, 'darkSteel', dx + 0.55, (dy + 13.7) * 0.5, fz, 0.09, 13.7 - dy, 0.09, {
        castShadow: false,
      });
    }
  }

  // Main East-West longitudinal scrubber manifold running along North side (z = -6.2, y = 7.1 m)
  batcher.addBox(LAYER_NOW, 'ductMetal', -1.0, 7.1, -6.2, 34.0, 1.15, 1.15, { bevel: 0.08, boxUvScale: 0.45 });
  for (let mx = -16; mx <= 15; mx += 3.8) {
    batcher.addBox(LAYER_NOW, 'darkSteel', mx, 7.1, -6.2, 0.18, 1.32, 1.32, { bevel: 0.02 });
  }

  // --- NOW Physical Light Fixtures (matched to lighting.js 4 pooled PointLight coordinates!) ---
  // 0. West avenue sodium overhead fixture (-8.0, 5.2, -1.2)
  batcher.addBox(LAYER_NOW, 'darkSteel', -8.0, 5.62, -1.2, 0.9, 0.24, 0.55, { bevel: 0.03 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -8.0, 9.7, -1.2, 0.08, 8.2, 0.08, { castShadow: false });
  batcher.addBox(LAYER_NOW, 'sodiumEmissive', -8.0, 5.46, -1.2, 0.72, 0.10, 0.36, { castShadow: false });

  // 1. Central Ration Block 17 bulkhead + bronze plaque cold Authority LED (3.2, 3.2, -3.2)
  batcher.addBox(LAYER_NOW, 'darkSteel', 3.82, 3.42, -3.2, 0.64, 0.16, 2.5, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'coldLedEmissive', 3.82, 3.31, -3.2, 0.30, 0.07, 2.3, { castShadow: false });

  // 2. South security checkpoint sodium fixture (0.2, 3.4, 3.6)
  batcher.addBox(LAYER_NOW, 'darkSteel', 0.2, 3.22, 3.6, 1.1, 0.16, 0.48, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'sodiumEmissive', 0.2, 3.12, 3.6, 0.92, 0.08, 0.32, { castShadow: false });

  // 3. East containment bulkhead cold Authority LED bar above blast doors (13.2, 4.8, -0.5)
  batcher.addBox(LAYER_NOW, 'darkSteel', 16.95, 5.55, 0.4, 0.65, 0.22, 4.8, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'coldLedEmissive', 16.95, 5.42, 0.4, 0.32, 0.08, 4.4, { castShadow: false });

  // Additional decorative sodium wall-packs along South concrete wall for strong depth cues
  for (const sx of [-13.5, -4.5, 6.0, 14.0]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', sx, 4.5, 8.92, 0.68, 0.34, 0.38, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'sodiumEmissive', sx, 4.38, 8.86, 0.50, 0.14, 0.22, { castShadow: false });
  }

  // Run optional modular map section extensions (e.g. Sealing corridor) before flushing merged batches.
  const extensionHandles = {};
  let harbourSkylineClaimed = false;
  const extraDisposers = [];
  const extraMaterials = [];
  const extraTextures = [];
  const extraCoverPoints = [];
  const extensionContext = {
    root,
    batcher,
    materials,
    signMaterials,
    addSignPlane,
    addSharedSolid,
    addThenSolid,
    addNowSolid,
    collisionThen,
    collisionNow,
    LAYER_SHARED,
    LAYER_THEN,
    LAYER_NOW,
    makeArchSpandrelShape,
    openThenWestPortal() {
      thenWestPortalOpened = true;
    },
    openNowEastPortal() {
      nowEastPortalOpened = true;
    },
    // A section with its own batcher flushes into its own group, so it can be hidden as a zone.
    createBatcher() {
      return new GeometryBatcher(materials);
    },
    // The harbour section builds the real breakwater and lighthouse, so the skyline stand ins go.
    claimHarbourSkyline() {
      harbourSkylineClaimed = true;
    },
    addCoverPoints(list) {
      if (Array.isArray(list)) extraCoverPoints.push(...list);
    },
    addFoliageInstances(list) {
      if (!Array.isArray(list)) return;
      for (let i = 0; i < list.length; i++) {
        foliageInstances.push(list[i]);
      }
    },
    registerMaterial(key, mat) {
      materials[key] = mat;
      extraMaterials.push(mat);
      return mat;
    },
    registerSignMaterial(key, mat) {
      signMaterials[key] = mat;
      extraMaterials.push(mat);
      return mat;
    },
    registerTexture(tex) {
      extraTextures.push(tex);
      return tex;
    },
  };

  if (Array.isArray(extensions)) {
    for (let i = 0; i < extensions.length; i++) {
      const extFn = extensions[i];
      if (typeof extFn !== 'function') continue;
      const handle = extFn(extensionContext);
      if (handle) {
        const key = handle.id || `ext-${i}`;
        extensionHandles[key] = handle;
        if (typeof handle.dispose === 'function') {
          extraDisposers.push(handle.dispose);
        }
      }
    }
  }

  // NOW East Harbour Seal Bulkhead at x = +17.6..+20.0 (14 m tall monolithic concrete).
  // Closed: one wall with twin steel blast doors. Opened by an extension: the doorway
  // (z = -2.6..3.4, y < 5.2) becomes walkable while the wall stays solid around it.
  if (nowEastPortalOpened) {
    const sealOpts = { bevel: 0.06, boxUvScale: 0.28 };
    addNowSolid('nowConcrete', 18.8, 7.0, -8.8, 2.4, 14.0, 12.4, { id: 'now-east-seal-wall-n', tag: 'bulkhead' }, sealOpts);
    addNowSolid('nowConcrete', 18.8, 7.0, 9.2, 2.4, 14.0, 11.6, { id: 'now-east-seal-wall-s', tag: 'bulkhead' }, sealOpts);
    addNowSolid('nowConcrete', 18.8, 9.6, 0.4, 2.4, 8.8, 6.0, { id: 'now-east-seal-lintel', tag: 'bulkhead' }, sealOpts);
  } else {
    addNowSolid('nowConcrete', 18.8, 7.0, 0.0, 2.4, 14.0, 30.0, { id: 'now-east-seal-wall', tag: 'bulkhead' }, {
      bevel: 0.06,
      boxUvScale: 0.28,
    });
    // Recessed twin steel blast doors at center of East seal wall
    batcher.addBox(LAYER_NOW, 'authoritySteel', 17.52, 2.8, 0.4, 0.34, 5.6, 5.4, { bevel: 0.04 });
    batcher.addBox(LAYER_NOW, 'darkSteel', 17.34, 2.8, 0.4, 0.14, 5.6, 0.22, {});
  }

  // Keep original west bollard boundary unless a modular THEN extension opens the portal.
  if (!thenWestPortalOpened) {
    for (let bz = -4.2; bz <= 4.2; bz += 1.4) {
      batcher.addCylinder(LAYER_THEN, 'ironWork', -18.7, 0.55, bz, 0.11, 0.14, 1.1, 8);
    }
    collisionThen.addFromCenterSize(-19.5, 5.0, 0.0, 1.0, 10.0, 30.0, { id: 'then-west-bound', tag: 'bound' });
  }

  // Build single-draw-call instanced foliage mesh across Merrow and all modular THEN sections.
  const foliageClusterGeom = createFoliageClusterGeometry();
  const foliageInstanced = new THREE.InstancedMesh(
    foliageClusterGeom,
    materials.foliageCard,
    foliageInstances.length
  );
  foliageInstanced.name = 'merrow-L1-foliage-instanced';
  foliageInstanced.layers.set(LAYER_THEN);
  foliageInstanced.castShadow = true;
  foliageInstanced.receiveShadow = true;

  const _fMat = new THREE.Matrix4();
  const _fPos = new THREE.Vector3();
  const _fQuat = new THREE.Quaternion();
  const _fEuler = new THREE.Euler();
  const _fScale = new THREE.Vector3();
  const _fCol = new THREE.Color();

  for (let idx = 0; idx < foliageInstances.length; idx++) {
    const inst = foliageInstances[idx];
    _fPos.set(inst.x, inst.y, inst.z);
    _fEuler.set(inst.rx, inst.ry, inst.rz, 'YXZ');
    _fQuat.setFromEuler(_fEuler);
    _fScale.set(inst.sx, inst.sy, inst.sz);
    _fMat.compose(_fPos, _fQuat, _fScale);
    foliageInstanced.setMatrixAt(idx, _fMat);

    // Subtle per-cluster luminance jitter so adjacent leaf clouds read cleanly
    const jitter = 0.92 + rand() * 0.16;
    _fCol.copy(inst.color).multiplyScalar(jitter);
    _fCol.r = Math.min(1, _fCol.r);
    _fCol.g = Math.min(1, _fCol.g);
    _fCol.b = Math.min(1, _fCol.b);
    foliageInstanced.setColorAt(idx, _fCol);
  }
  foliageInstanced.instanceMatrix.needsUpdate = true;
  if (foliageInstanced.instanceColor) {
    foliageInstanced.instanceColor.needsUpdate = true;
  }
  foliageInstanced.computeBoundingSphere();
  root.add(foliageInstanced);

  // Visual architectural grounding merged into existing material buckets (0 extra draw calls):
  // 1) Shared street gutter storm drain grates along both curb lines.
  for (const gx of [-14.0, -4.2, 5.6, 14.2]) {
    for (const gz of [-5.55, 5.55]) {
      batcher.addBox(LAYER_SHARED, 'ironWork', gx, 0.012, gz, 0.78, 0.024, 0.42, {
        castShadow: false,
        receiveShadow: true,
      });
    }
  }
  // 2) THEN coastal rooftop brick chimneys & stone caps breaking up building skylines.
  const chimneys = [
    [-11.5, 11.4, -12.0],
    [1.8, 11.4, -12.4],
    [12.4, 11.6, -12.0],
    [-9.2, 11.2, 12.2],
    [6.8, 11.4, 12.2],
  ];
  for (const [cx, cy, cz] of chimneys) {
    batcher.addBox(LAYER_THEN, 'brick', cx, cy, cz, 0.92, 1.85, 0.92, { bevel: 0.03, castShadow: false });
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', cx, cy + 0.98, cz, 1.08, 0.16, 1.08, { bevel: 0.02, castShadow: false });
  }
  // 3) Distant THEN coastal breakwater pier, jetty, and harbour lighthouse silhouette beyond the east seawall
  //    (only when no section builds the real harbour).
  if (!harbourSkylineClaimed) {
    batcher.addBox(LAYER_THEN, 'sandstone', 52.0, -0.8, -24.0, 38.0, 2.8, 5.2, { castShadow: false, receiveShadow: false });
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', 52.0, 0.72, -24.0, 38.6, 0.32, 5.6, { castShadow: false, receiveShadow: false });
    batcher.addCylinder(LAYER_THEN, 'sandstoneTrim', 67.2, 4.6, -24.0, 1.35, 1.95, 8.6, 10, { castShadow: false, receiveShadow: false });
    batcher.addCylinder(LAYER_THEN, 'tramRed', 67.2, 6.2, -24.0, 1.56, 1.68, 1.8, 10, { castShadow: false, receiveShadow: false });
    batcher.addCylinder(LAYER_THEN, 'ironWork', 67.2, 9.25, -24.0, 1.25, 1.35, 0.55, 10, { castShadow: false, receiveShadow: false });
    batcher.addCylinder(LAYER_THEN, 'thenLampGlow', 67.2, 9.85, -24.0, 0.92, 0.92, 0.85, 10, { castShadow: false, receiveShadow: false });
    batcher.addCylinder(LAYER_THEN, 'ironWork', 67.2, 10.65, -24.0, 0.12, 1.38, 0.95, 10, { castShadow: false, receiveShadow: false });
  }
  // South harbour mole pier framing the distant coastal horizon.
  batcher.addBox(LAYER_THEN, 'sandstone', 58.0, -1.0, 29.0, 44.0, 2.4, 4.4, { castShadow: false, receiveShadow: false });

  // Single-draw-call animated coastal harbour sea vista beyond THEN's east seawall.
  const harbourWater = createHarbourWaterVista({
    layer: LAYER_THEN,
    timeUniform: levelTimeUniform,
    sunDir: thenSunDir,
    fogColor: '#88caf6',
    fogDensity: 0.0054,
  });
  root.add(harbourWater.mesh);

  // Merge all static architectural buckets and shared-material signs into low-draw-call meshes.
  flushSignPlanes();
  const mergedMeshes = batcher.flush(root);
  scene.add(root);

  const allMaterials = [...Object.values(materials), ...Object.values(signMaterials), ...extraMaterials];

  // Pod room view: draw only what lies west of the bulkhead (draw range, so no extra meshes).
  // Deep in the sealed NOW harbour the whole city block is out of sight, so it can be skipped.
  let sealedView = false;
  let cityHidden = false;
  function syncCityMeshes() {
    for (const mesh of mergedMeshes) {
      const count = mesh.userData.sealedCount;
      mesh.geometry.setDrawRange(0, sealedView ? count : Infinity);
      mesh.visible = !cityHidden && (!sealedView || count > 0);
    }
    signGroup.visible = !cityHidden;
  }
  function setCityHidden(hidden) {
    if (Boolean(hidden) === cityHidden) return;
    cityHidden = Boolean(hidden);
    syncCityMeshes();
  }
  function setSealedView(sealed) {
    if (sealed === sealedView) return;
    sealedView = sealed;
    syncCityMeshes();
    for (const mesh of signGroup.children) {
      mesh.geometry.computeBoundingBox();
      mesh.visible = !sealed || mesh.geometry.boundingBox.min.x < SEALED_VIEW_X;
    }
  }

  function tick(dt) {
    if (dt > 0) {
      levelTimeUniform.value += dt;
    }
  }

  function dispose() {
    disposed = true;
    qualityRequestId += 1;
    for (const fn of extraDisposers) {
      fn();
    }
    for (const mesh of mergedMeshes) {
      mesh.geometry.dispose();
    }
    foliageInstanced.geometry.dispose();
    harbourWater.geometry.dispose();
    harbourWater.material.dispose();
    signGroup.traverse((obj) => {
      if (obj.isMesh) obj.geometry.dispose();
    });
    const uniqueMats = new Set(allMaterials);
    for (const mat of uniqueMats) mat.dispose();
    disposePbrSets(activeSets);
    windowMaps.map.dispose();
    windowMaps.roughnessMap.dispose();
    windowMaps.normalMap.dispose();
    wovenMaps.normalMap.dispose();
    wovenMaps.roughnessMap.dispose();
    for (const tex of canvasTextures) tex.dispose();
    for (const tex of extraTextures) tex.dispose();
    scene.remove(root);
  }

  return {
    root,
    collision: {
      then: collisionThen,
      now: collisionNow,
    },
    bounds: {
      minX: -20,
      maxX: 20,
      minZ: -15,
      maxZ: 15,
      lidY: 14.0,
    },
    // Default player spawn on West-Central avenue looking East along the tramway.
    spawn: {
      x: -7.8,
      y: 0.0,
      z: -0.25,
      yaw: -1.52,
      pitch: 0.04,
    },
    // Guaranteed shift-denial positions (open air in THEN, deep inside solid NOW bulkheads).
    denialSpots: [
      {
        id: 'ration-17-bulkhead',
        x: 6.2,
        y: 0.0,
        z: -3.2,
        description: 'Open street in THEN, solid Ration Block 17 concrete bulkhead in NOW',
      },
      {
        id: 'sw-containment-pour',
        x: -10.8,
        y: 0.0,
        z: 4.3,
        description: 'Open south-west lane in THEN, solid containment pour in NOW',
      },
    ],
    // Hand-placed tactical cover points for enemy AI in both timelines.
    coverPoints: [...MERROW_COVER_POINTS, ...extraCoverPoints],
    // Named verification camera viewpoints (identical coords for THEN vs NOW comparisons).
    vantages: {
      street: { x: -7.8, y: 0.0, z: -0.25, yaw: -1.52, pitch: 0.05 },
      wide: { x: -7.6, y: 3.5, z: -7.0, yaw: -1.92, pitch: -0.15 },
      plaqueClose: { x: 1.6, y: 0.0, z: -3.2, yaw: -Math.PI / 2, pitch: 0.14 },
    },
    stats: {
      mergedMeshCount: mergedMeshes.length,
      instancedMeshCount: 1,
      foliageClusterCount: foliageInstances.length,
      signMeshCount: signGroup.children.length,
      thenBoxCount: collisionThen.boxes.length,
      nowBoxCount: collisionNow.boxes.length,
    },
    // Shared palette and batcher, so another level reuses the same textures and shader programs.
    materials,
    createBatcher: () => new GeometryBatcher(materials),
    // Modular map section handles registered via extensions.
    extensions: extensionHandles,
    setQuality,
    setSealedView,
    setCityHidden,
    get cityHidden() {
      return cityHidden;
    },
    tick,
    dispose,
  };
}
