import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CollisionWorld } from './collision.js';

export const LAYER_SHARED = 0;
export const LAYER_THEN = 1;
export const LAYER_NOW = 2;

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
 * Loads an ambientCG 1K-JPG PBR texture set (color, normalGL, roughness, optional metalness).
 */
async function loadPbrSet(loader, folder, { hasMetalness = false, anisotropy = 8 } = {}) {
  const loadTex = async (file, isColor = false) => {
    const tex = await loader.loadAsync(assetUrl(`assets/textures/${folder}/${file}`));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = anisotropy;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const promises = [
    loadTex('color.jpg', true),
    loadTex('normalgl.jpg', false),
    loadTex('roughness.jpg', false),
  ];
  if (hasMetalness) {
    promises.push(loadTex('metalness.jpg', false));
  }

  const [map, normalMap, roughnessMap, metalnessMap = null] = await Promise.all(promises);
  return { map, normalMap, roughnessMap, metalnessMap };
}

/**
 * Applies world-space box-projected UVs onto an already-transformed BufferGeometry
 * so every beveled box, extrusion, wall, and bulkhead shares crisp, unstretched texel density.
 */
function applyWorldBoxUVs(geometry, uvScale = 0.4) {
  const pos = geometry.attributes.position;
  let norm = geometry.attributes.normal;
  if (!norm) {
    geometry.computeVertexNormals();
    norm = geometry.attributes.normal;
  }

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));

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
      const merged = mergeGeometries(bucket.geometries, false);
      for (const g of bucket.geometries) g.dispose();
      if (!merged) continue;

      const mat = this.materials[bucket.materialKey];
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `merrow-L${bucket.layer}-${bucket.materialKey}`;
      mesh.layers.set(bucket.layer);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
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
export async function buildLevelMerrow({ renderer, scene }) {
  const root = new THREE.Group();
  root.name = 'level-merrow';

  const collisionThen = new CollisionWorld('merrow-then');
  const collisionNow = new CollisionWorld('merrow-now');

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const texLoader = new THREE.TextureLoader();

  // Load all 5 ambientCG CC0 1K-JPG PBR sets in parallel.
  const [concreteSet, sandstoneSet, brickSet, asphaltSet, metalSet] = await Promise.all([
    loadPbrSet(texLoader, 'concrete', { anisotropy: maxAniso }),
    loadPbrSet(texLoader, 'sandstone', { anisotropy: maxAniso }),
    loadPbrSet(texLoader, 'brick', { anisotropy: maxAniso }),
    loadPbrSet(texLoader, 'asphalt', { anisotropy: maxAniso }),
    loadPbrSet(texLoader, 'painted_metal', { hasMetalness: true, anisotropy: maxAniso }),
  ]);

  const loadedTextures = [
    concreteSet.map,
    concreteSet.normalMap,
    concreteSet.roughnessMap,
    sandstoneSet.map,
    sandstoneSet.normalMap,
    sandstoneSet.roughnessMap,
    brickSet.map,
    brickSet.normalMap,
    brickSet.roughnessMap,
    asphaltSet.map,
    asphaltSet.normalMap,
    asphaltSet.roughnessMap,
    metalSet.map,
    metalSet.normalMap,
    metalSet.roughnessMap,
    metalSet.metalnessMap,
  ].filter(Boolean);

  // Shared PBR material palette (kept compact so merged draw calls stay ~35-55 total).
  const materials = {
    // Shared street & curb materials
    asphalt: new THREE.MeshStandardMaterial({
      color: '#c2c5c8',
      map: asphaltSet.map,
      normalMap: asphaltSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: asphaltSet.roughnessMap,
      roughness: 0.92,
      metalness: 0.04,
    }),
    sidewalkStone: new THREE.MeshStandardMaterial({
      color: '#cec6b8',
      map: concreteSet.map,
      normalMap: concreteSet.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: concreteSet.roughnessMap,
      roughness: 0.85,
      metalness: 0.03,
    }),
    railSteel: new THREE.MeshStandardMaterial({
      color: '#5b636a',
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      roughnessMap: metalSet.roughnessMap,
      metalnessMap: metalSet.metalnessMap,
      roughness: 0.36,
      metalness: 0.88,
    }),

    // THEN (2411) harbourside architectural materials
    sandstone: new THREE.MeshStandardMaterial({
      color: '#ebd9bd',
      map: sandstoneSet.map,
      normalMap: sandstoneSet.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: sandstoneSet.roughnessMap,
      roughness: 0.88,
      metalness: 0.02,
    }),
    sandstoneTrim: new THREE.MeshStandardMaterial({
      color: '#f2e5ce',
      map: concreteSet.map,
      normalMap: concreteSet.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: concreteSet.roughnessMap,
      roughness: 0.78,
      metalness: 0.02,
    }),
    brick: new THREE.MeshStandardMaterial({
      color: '#d48d72',
      map: brickSet.map,
      normalMap: brickSet.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: brickSet.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    }),
    tramRed: new THREE.MeshStandardMaterial({
      color: '#a8362a',
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      roughnessMap: metalSet.roughnessMap,
      metalnessMap: metalSet.metalnessMap,
      roughness: 0.42,
      metalness: 0.55,
    }),
    ironWork: new THREE.MeshStandardMaterial({
      color: '#2b343c',
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      roughnessMap: metalSet.roughnessMap,
      metalnessMap: metalSet.metalnessMap,
      roughness: 0.4,
      metalness: 0.78,
    }),
    warmWood: new THREE.MeshStandardMaterial({
      color: '#7a5233',
      normalMap: concreteSet.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.78,
      metalness: 0.04,
    }),
    windowGlass: new THREE.MeshStandardMaterial({
      color: '#2b4454',
      roughness: 0.14,
      metalness: 0.35,
    }),
    awningWarm: new THREE.MeshStandardMaterial({
      color: '#b44e39',
      roughness: 0.86,
      metalness: 0.02,
    }),
    awningGreen: new THREE.MeshStandardMaterial({
      color: '#345e4c',
      roughness: 0.86,
      metalness: 0.02,
    }),
    awningCream: new THREE.MeshStandardMaterial({
      color: '#d9c59a',
      roughness: 0.84,
      metalness: 0.02,
    }),
    planterSoil: new THREE.MeshStandardMaterial({
      color: '#3f3124',
      roughness: 0.96,
      metalness: 0.0,
    }),
    treeBark: new THREE.MeshStandardMaterial({
      color: '#574230',
      normalMap: sandstoneSet.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.92,
      metalness: 0.0,
    }),
    foliageGreen: new THREE.MeshStandardMaterial({
      color: '#436e36',
      roughness: 0.86,
      metalness: 0.0,
    }),
    foliageBright: new THREE.MeshStandardMaterial({
      color: '#638c41',
      roughness: 0.84,
      metalness: 0.0,
    }),
    foliageGold: new THREE.MeshStandardMaterial({
      color: '#c98d2d',
      roughness: 0.82,
      metalness: 0.0,
    }),
    thenLampGlow: new THREE.MeshStandardMaterial({
      color: '#fff2cf',
      emissive: new THREE.Color('#ffda92'),
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.1,
    }),

    // NOW (2650) poured concrete & Authority megastructure materials
    nowConcrete: new THREE.MeshStandardMaterial({
      color: '#8c949b',
      map: concreteSet.map,
      normalMap: concreteSet.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: concreteSet.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
    }),
    nowConcreteDark: new THREE.MeshStandardMaterial({
      color: '#5a636c',
      map: concreteSet.map,
      normalMap: concreteSet.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: concreteSet.roughnessMap,
      roughness: 0.9,
      metalness: 0.06,
    }),
    authoritySteel: new THREE.MeshStandardMaterial({
      color: '#586775',
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: metalSet.roughnessMap,
      roughness: 0.62,
      metalness: 0.52,
    }),
    ductMetal: new THREE.MeshStandardMaterial({
      color: '#79858f',
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: metalSet.roughnessMap,
      roughness: 0.52,
      metalness: 0.62,
    }),
    darkSteel: new THREE.MeshStandardMaterial({
      color: '#2c353e',
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: metalSet.roughnessMap,
      roughness: 0.64,
      metalness: 0.5,
    }),
    safetyYellow: new THREE.MeshStandardMaterial({
      color: '#d6a428',
      map: metalSet.map,
      normalMap: metalSet.normalMap,
      roughnessMap: metalSet.roughnessMap,
      roughness: 0.56,
      metalness: 0.18,
    }),
    lidPanelLit: new THREE.MeshStandardMaterial({
      color: '#cddbe3',
      emissive: new THREE.Color('#9ec0d4'),
      emissiveIntensity: 1.45,
      roughness: 0.35,
      metalness: 0.1,
    }),
    lidPanelDim: new THREE.MeshStandardMaterial({
      color: '#5e6f7a',
      emissive: new THREE.Color('#5a7587'),
      emissiveIntensity: 0.45,
      roughness: 0.55,
      metalness: 0.15,
    }),
    sodiumEmissive: new THREE.MeshStandardMaterial({
      color: '#ffce8a',
      emissive: new THREE.Color('#ff9d3b'),
      emissiveIntensity: 2.8,
      roughness: 0.2,
      metalness: 0.05,
    }),
    coldLedEmissive: new THREE.MeshStandardMaterial({
      color: '#e5f7ff',
      emissive: new THREE.Color('#a6e3ff'),
      emissiveIntensity: 2.4,
      roughness: 0.2,
      metalness: 0.05,
    }),
    tealStatus: new THREE.MeshStandardMaterial({
      color: '#9ef5f0',
      emissive: new THREE.Color('#46d8d2'),
      emissiveIntensity: 2.2,
      roughness: 0.25,
      metalness: 0.1,
    }),
  };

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
    tramDate: new THREE.MeshStandardMaterial({ map: tramDateTex, roughness: 0.34, metalness: 0.12 }),
    tramTotem: new THREE.MeshStandardMaterial({ map: tramTotemTex, roughness: 0.34, metalness: 0.12 }),
    shopRoasters: new THREE.MeshStandardMaterial({ map: shopRoastersTex, roughness: 0.45, metalness: 0.08 }),
    shopBooks: new THREE.MeshStandardMaterial({ map: shopBooksTex, roughness: 0.45, metalness: 0.08 }),
    shopApothecary: new THREE.MeshStandardMaterial({ map: shopApothecaryTex, roughness: 0.45, metalness: 0.08 }),
    bronzePlaque: new THREE.MeshStandardMaterial({
      map: plaqueTex.map,
      bumpMap: plaqueTex.bumpMap,
      bumpScale: 0.025,
      roughness: 0.34,
      metalness: 0.78,
    }),
    noticeCurfew: new THREE.MeshStandardMaterial({ map: noticeCurfewTex, roughness: 0.62, metalness: 0.1 }),
    noticeContainment: new THREE.MeshStandardMaterial({ map: noticeContainmentTex, roughness: 0.62, metalness: 0.1 }),
    noticeRation: new THREE.MeshStandardMaterial({ map: noticeRationTex, roughness: 0.68, metalness: 0.08 }),
  };

  const batcher = new GeometryBatcher(materials);
  const signGroup = new THREE.Group();
  signGroup.name = 'merrow-signage';
  root.add(signGroup);

  function addSignPlane(layer, matKey, w, h, pos, rotY = 0) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterials[matKey]);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.y = rotY;
    mesh.layers.set(layer);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    signGroup.add(mesh);
    return mesh;
  }

  // Solid AABB helpers ensuring collision boxes and rendered boxes match identically.
  function addSharedSolid(matKey, cx, cy, cz, sx, sy, sz, meta = {}, opts = {}) {
    batcher.addBox(LAYER_SHARED, matKey, cx, cy, cz, sx, sy, sz, opts);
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
  // 1. SHARED GROUND & INFRASTRUCTURE (Layer 0, both CollisionWorlds)
  // =========================================================================
  // Roadbed asphalt (40 x 30 m footprint, top surface y = 0.0).
  addSharedSolid('asphalt', 0, -0.25, 0, 40.4, 0.5, 30.4, { id: 'shared-roadbed', tag: 'floor' }, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.25,
  });

  // North sidewalk & arcade floor (y = 0.16 <= 0.35 m step-up limit).
  addSharedSolid('sidewalkStone', 0, 0.08, -10.6, 40.0, 0.16, 8.8, { id: 'shared-sidewalk-north', tag: 'floor' }, {
    bevel: 0.03,
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.34,
  });

  // South sidewalk (y = 0.16).
  addSharedSolid('sidewalkStone', 0, 0.08, 10.6, 40.0, 0.16, 8.8, { id: 'shared-sidewalk-south', tag: 'floor' }, {
    bevel: 0.03,
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.34,
  });

  // Beveled stone curb edgings along both sides of the central avenue (visual trim).
  batcher.addBox(LAYER_SHARED, 'sandstoneTrim', 0, 0.10, -6.14, 39.6, 0.18, 0.24, {
    bevel: 0.035,
    castShadow: true,
    receiveShadow: true,
    boxUvScale: 0.4,
  });
  batcher.addBox(LAYER_SHARED, 'sandstoneTrim', 0, 0.10, 6.14, 39.6, 0.18, 0.24, {
    bevel: 0.035,
    castShadow: true,
    receiveShadow: true,
    boxUvScale: 0.4,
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
    batcher.addBox(LAYER_SHARED, 'asphalt', tx, 0.012, 1.15, 0.28, 0.024, 1.65, {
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
      'sidewalkStone',
      cx,
      topY * 0.5,
      stairZ,
      stepTread + 0.02,
      topY,
      stairWidth,
      { id: `shared-stair-${i + 1}`, tag: 'step' },
      { bevel: 0.015, castShadow: true, receiveShadow: true, boxUvScale: 0.45 }
    );
  }

  // Shared upper walkway deck slab (top surface at y = 3.50 m, x = -12.0 to +17.4, z = -10.2 to -6.5).
  addSharedSolid(
    'sidewalkStone',
    2.7,
    3.32,
    -8.35,
    29.4,
    0.36,
    3.7,
    { id: 'shared-upper-walkway', tag: 'floor' },
    { bevel: 0.03, castShadow: true, receiveShadow: true, boxUvScale: 0.36 }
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
  // Center Sandstone Building (x = -5..+9, h = 10.6 m)
  addThenSolid('sandstone', 2.0, 5.3, 12.2, 14.0, 10.6, 5.6, { id: 'then-south-mid-bldg', tag: 'wall' }, {
    bevel: 0.06,
    boxUvScale: 0.34,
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

  // --- THEN Planters & Autumn Trees (beveled stone basins + layered green/gold crowns) ---
  const treeSpots = [
    { x: -10.5, z: -4.6, h: 4.9, gold: false },
    { x: -1.8, z: -4.6, h: 5.4, gold: true },
    { x: 8.6, z: -4.6, h: 5.1, gold: false },
    { x: 14.2, z: -4.6, h: 4.8, gold: true },
    { x: 9.2, z: 4.6, h: 5.3, gold: false },
    { x: -15.2, z: 4.6, h: 5.0, gold: true },
  ];
  for (let i = 0; i < treeSpots.length; i++) {
    const t = treeSpots[i];
    // Beveled sandstone planter box + coping lip + soil bed
    addThenSolid('sandstone', t.x, 0.34, t.z, 1.85, 0.68, 1.85, { id: `then-planter-${i}`, tag: 'cover' }, {
      bevel: 0.05,
      boxUvScale: 0.5,
    });
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', t.x, 0.68, t.z, 1.98, 0.12, 1.98, { bevel: 0.03 });
    batcher.addBox(LAYER_THEN, 'planterSoil', t.x, 0.66, t.z, 1.62, 0.12, 1.62, { castShadow: false });

    // Multi-segment tapered trunk + branches
    const trunkH = t.h * 0.56;
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x, 0.68 + trunkH * 0.5, t.z, 0.16, 0.24, trunkH, 8);
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x + 0.38, 0.68 + trunkH * 0.85, t.z + 0.22, 0.08, 0.13, 1.4, 6, {
      rot: [0.35, 0, -0.45],
    });
    batcher.addCylinder(LAYER_THEN, 'treeBark', t.x - 0.35, 0.68 + trunkH * 0.82, t.z - 0.24, 0.08, 0.13, 1.35, 6, {
      rot: [-0.32, 0, 0.42],
    });

    // Layered multi-cluster organic autumn foliage crown (deep green + sunlit moss + autumn gold)
    const baseLeafY = 0.68 + trunkH;
    const mainMat = t.gold ? 'foliageGold' : 'foliageGreen';
    const midMat = t.gold ? 'foliageBright' : 'foliageBright';
    const accentMat = t.gold ? 'foliageGreen' : 'foliageGold';
    const canopyClusters = [
      { dx: 0.0, dy: 0.95, dz: 0.0, sx: 2.15, sy: 1.45, sz: 2.15, mat: mainMat, r: 0.25 },
      { dx: 0.95, dy: 0.42, dz: 0.58, sx: 1.45, sy: 1.08, sz: 1.4, mat: midMat, r: 0.65 },
      { dx: -0.92, dy: 0.48, dz: -0.45, sx: 1.5, sy: 1.12, sz: 1.45, mat: accentMat, r: 1.1 },
      { dx: -0.45, dy: 0.35, dz: 0.88, sx: 1.38, sy: 1.02, sz: 1.35, mat: mainMat, r: 0.4 },
      { dx: 0.55, dy: 0.45, dz: -0.82, sx: 1.42, sy: 1.05, sz: 1.38, mat: accentMat, r: 0.9 },
      { dx: -0.35, dy: 1.48, dz: 0.38, sx: 1.45, sy: 1.05, sz: 1.4, mat: midMat, r: 0.7 },
      { dx: 0.48, dy: 1.40, dz: -0.45, sx: 1.38, sy: 1.0, sz: 1.35, mat: mainMat, r: 1.3 },
      { dx: 0.05, dy: 1.88, dz: -0.05, sx: 1.25, sy: 0.92, sz: 1.25, mat: accentMat, r: 0.5 },
    ];
    for (const c of canopyClusters) {
      batcher.addBox(LAYER_THEN, c.mat, t.x + c.dx, baseLeafY + c.dy, t.z + c.dz, c.sx, c.sy, c.sz, {
        bevel: 0.32,
        segments: 2,
        rot: [0.14, c.r + i * 0.55, 0.11],
      });
    }
  }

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
  addThenSolid('warmWood', -5.4, 0.50, -1.75, 1.32, 1.00, 0.92, { id: 'then-crate-west', tag: 'cover' }, { bevel: 0.02 });
  // Iron corner straps & wood rail trim on foreground crate
  batcher.addBox(LAYER_THEN, 'ironWork', -5.4, 0.98, -1.75, 1.36, 0.07, 0.96, { bevel: 0.01 });
  batcher.addBox(LAYER_THEN, 'ironWork', -5.4, 0.06, -1.75, 1.36, 0.08, 0.96, { bevel: 0.01 });
  batcher.addBox(LAYER_THEN, 'ironWork', -5.4, 0.50, -1.75, 1.36, 0.06, 0.96, {});
  addThenSolid('warmWood', -4.2, 0.38, -2.15, 0.9, 0.76, 0.85, { id: 'then-crate-west-2', tag: 'cover' }, { bevel: 0.02 });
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
  // Iron bollard boundary across West portal (keeps player in block while letting sunlight stream through)
  for (let bz = -4.2; bz <= 4.2; bz += 1.4) {
    batcher.addCylinder(LAYER_THEN, 'ironWork', -18.7, 0.55, bz, 0.11, 0.14, 1.1, 8);
  }
  collisionThen.addFromCenterSize(-19.5, 5.0, 0.0, 1.0, 10.0, 30.0, { id: 'then-west-bound', tag: 'bound' });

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
    batcher.addBox(LAYER_NOW, 'safetyYellow', wx, 0.38, 9.06, 2.5, 0.16, 0.08, { castShadow: false });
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
  batcher.addBox(LAYER_NOW, 'safetyYellow', 2.7, 4.30, -6.58, 29.4, 0.08, 0.24, { castShadow: false });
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
  batcher.addBox(LAYER_NOW, 'safetyYellow', 6.2, 0.14, -3.2, 4.28, 0.16, 5.08, { castShadow: false });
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
  batcher.addBox(LAYER_NOW, 'safetyYellow', -10.8, 0.14, 4.3, 4.64, 0.14, 3.64, { castShadow: false });
  batcher.addBox(LAYER_NOW, 'authoritySteel', -10.8, 6.95, 4.3, 4.5, 0.36, 3.5, { bevel: 0.04 });
  // Stencilled Containment Seal notice facing East (+X) toward central plaza
  batcher.addBox(LAYER_NOW, 'darkSteel', -8.56, 2.2, 4.3, 0.08, 1.62, 2.38, {});
  addSignPlane(LAYER_NOW, 'noticeContainment', 2.26, 1.50, [-8.51, 2.2, 4.3], Math.PI / 2);

  // --- NOW Converted Tram Stop -> Authority Security Checkpoint (exact same footprint!) ---
  addNowSolid('nowConcreteDark', 0.0, 0.12, 4.15, 7.6, 0.24, 2.6, { id: 'now-checkpoint-platform', tag: 'floor' }, {
    bevel: 0.03,
  });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 0.0, 0.22, 2.88, 7.6, 0.08, 0.12, { castShadow: false });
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
  addNowSolid('nowConcrete', 18.8, 7.0, 0.0, 2.4, 14.0, 30.0, { id: 'now-east-seal-wall', tag: 'bulkhead' }, {
    bevel: 0.06,
    boxUvScale: 0.28,
  });
  // Recessed twin steel blast doors at center of East seal wall
  batcher.addBox(LAYER_NOW, 'authoritySteel', 17.52, 2.8, 0.4, 0.34, 5.6, 5.4, { bevel: 0.04 });
  batcher.addBox(LAYER_NOW, 'darkSteel', 17.34, 2.8, 0.4, 0.14, 5.6, 0.22, {});
  batcher.addBox(LAYER_NOW, 'darkSteel', 17.46, 5.8, 0.4, 0.52, 0.52, 6.4, { bevel: 0.04 });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 17.44, 0.22, 0.4, 0.42, 0.24, 5.8, { castShadow: false });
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
  batcher.addBox(LAYER_NOW, 'safetyYellow', -18.06, 0.20, 0.6, 0.32, 0.22, 5.4, { castShadow: false });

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

  // Merge all static architectural buckets into low-draw-call meshes.
  const mergedMeshes = batcher.flush(root);
  scene.add(root);

  const allMaterials = [...Object.values(materials), ...Object.values(signMaterials)];

  function dispose() {
    for (const mesh of mergedMeshes) {
      mesh.geometry.dispose();
    }
    signGroup.traverse((obj) => {
      if (obj.isMesh) obj.geometry.dispose();
    });
    for (const mat of allMaterials) mat.dispose();
    for (const tex of loadedTextures) tex.dispose();
    for (const tex of canvasTextures) tex.dispose();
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
    coverPoints: MERROW_COVER_POINTS,
    // Named verification camera viewpoints (identical coords for THEN vs NOW comparisons).
    vantages: {
      street: { x: -7.8, y: 0.0, z: -0.25, yaw: -1.52, pitch: 0.05 },
      wide: { x: -7.6, y: 3.5, z: -7.0, yaw: -1.92, pitch: -0.15 },
      plaqueClose: { x: 1.6, y: 0.0, z: -3.2, yaw: -Math.PI / 2, pitch: 0.14 },
    },
    stats: {
      mergedMeshCount: mergedMeshes.length,
      signMeshCount: signGroup.children.length,
      thenBoxCount: collisionThen.boxes.length,
      nowBoxCount: collisionNow.boxes.length,
    },
    dispose,
  };
}
