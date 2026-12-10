import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp } from '../core/math.js';
import { PLAYER_TUNING } from '../player/player.js';
import { LAYER_NOW, LAYER_SHARED, LAYER_THEN } from '../world/levelMerrow.js';

/**
 * Enemy AI state machine states (perception-driven, ActionRoguelike-inspired).
 */
export const ENEMY_STATES = Object.freeze({
  IDLE: 'IDLE',
  ALERT: 'ALERT',
  CHASE: 'CHASE',
  ATTACK: 'ATTACK',
  COVER: 'COVER',
  DEAD: 'DEAD',
});

export const ENEMY_TUNING = Object.freeze({
  maxHealth: 100,
  radius: 0.38,
  height: 1.8,
  eyeHeight: 1.56,
  gravity: 16.0,

  // Perception
  sightRange: 38.0,
  sightHalfConeCos: Math.cos((55 * Math.PI) / 180), // ~110 deg total sight cone
  memoryDuration: 4.0,
  alertReactionDelay: 0.35,

  // Movement & range
  patrolSpeed: 1.75,
  chaseSpeed: 3.85,
  coverSpeed: 4.35,
  preferredRangeMin: 9.0,
  preferredRangeMax: 16.0,
  turnRate: 9.0,

  // Attack telegraph & burst fire
  telegraphDuration: 0.45,
  burstMinShots: 3,
  burstMaxShots: 5,
  burstShotInterval: 0.12,
  burstCooldownMin: 0.72,
  burstCooldownMax: 1.1,
  shotDamage: 10,

  // Ranged accuracy (spread shrinks as enemy maintains continuous sight)
  aimSpreadMaxRad: 0.075,
  aimSpreadMinRad: 0.02,
  aimFocusSeconds: 3.2,

  // Cover behavior
  coverHealthThreshold: 50,
  coverHitBurstWindow: 1.0,
  coverHitBurstCount: 2,
  coverWaitMin: 1.5,
  coverWaitMax: 3.0,
  coverCooldown: 5.5,

  // Death settle & fade
  corpseHoldDuration: 8.0,
  corpseFadeDuration: 1.5,
});

/**
 * 6 salvage crew enemies across Merrow block: 4 in NOW (2650) and 2 in THEN (2411).
 * Positions are verified clear of all timeline AABBs, range-target lanes, and immediate
 * West spawn sightlines so combat begins as you advance or flank into the block.
 */
export const MERROW_ENEMY_SPECS = Object.freeze([
  // NOW (2650) - 4 salvage crew soldiers
  Object.freeze({
    id: 'now-salvage-1',
    timeline: 1,
    x: 11.4,
    y: 0.0,
    z: -2.4,
    yaw: -0.62,
    patrol: [
      { x: 11.4, z: -2.4 },
      { x: 13.4, z: -3.2 },
    ],
  }),
  Object.freeze({
    id: 'now-salvage-2',
    timeline: 1,
    x: 14.2,
    y: 0.0,
    z: -4.4,
    yaw: -0.68,
    patrol: [
      { x: 14.2, z: -4.4 },
      { x: 12.2, z: -5.0 },
    ],
  }),
  Object.freeze({
    id: 'now-salvage-3',
    timeline: 1,
    x: 5.8,
    y: 0.16,
    z: 6.8,
    yaw: -1.35,
    patrol: [
      { x: 5.8, z: 6.8 },
      { x: 9.4, z: 6.8 },
    ],
  }),
  Object.freeze({
    id: 'now-salvage-4',
    timeline: 1,
    x: 12.2,
    y: 0.16,
    z: -8.2,
    yaw: -Math.PI * 0.5,
    patrol: [
      { x: 12.2, z: -8.2 },
      { x: 15.8, z: -8.2 },
    ],
  }),

  // THEN (2411) - 2 salvage crew scouts guarding the NE arcade and south tram flank
  Object.freeze({
    id: 'then-salvage-1',
    timeline: 0,
    x: 14.5,
    y: 0.16,
    z: -8.2,
    yaw: 1.15,
    patrol: [{ x: 14.5, z: -8.2 }],
  }),
  Object.freeze({
    id: 'then-salvage-2',
    timeline: 0,
    x: -0.6,
    y: 0.16,
    z: 7.6,
    yaw: 0.45,
    patrol: [{ x: -0.6, z: 7.6 }],
  }),
]);

// Reusable scratch math objects (zero per-tick allocations).
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _upVec = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _muzzleWorld = new THREE.Vector3();
const _localOrigin = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _localHit = new THREE.Vector3();
const _localNormal = new THREE.Vector3();
const _worldHit = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();

function wrapAngle(rad) {
  let a = (rad + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

function dampAngle(current, target, rate, dt) {
  const diff = wrapAngle(target - current);
  return wrapAngle(current + diff * (1 - Math.exp(-rate * dt)));
}

/**
 * Exact ray vs axis-aligned box test in enemy local space (centered at (0, cy, 0)).
 */
function intersectLocalBox(ox, oy, oz, dx, dy, dz, hx, hy, hz, cy, maxDist) {
  const minX = -hx;
  const maxX = hx;
  const minY = cy - hy;
  const maxY = cy + hy;
  const minZ = -hz;
  const maxZ = hz;

  let tMin = 0;
  let tMax = maxDist;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  if (Math.abs(dx) < 1e-8) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ox) * inv;
    let t2 = (maxX - ox) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = sign;
      ny = 0;
      nz = 0;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - oy) * inv;
    let t2 = (maxY - oy) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = 0;
      ny = sign;
      nz = 0;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (Math.abs(dz) < 1e-8) {
    if (oz < minZ || oz > maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - oz) * inv;
    let t2 = (maxZ - oz) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tMin) {
      tMin = t1;
      nx = 0;
      ny = 0;
      nz = sign;
    }
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return null;
  }

  if (tMin < 0 || tMin >= maxDist) return null;
  return { t: tMin, nx, ny, nz };
}

/**
 * Generates a warm radial HDR glint sprite texture for enemy attack telegraphs.
 */
function createMuzzleGlintTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 250, 228, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 204, 112, 0.94)');
  grad.addColorStop(0.55, 'rgba(255, 136, 44, 0.42)');
  grad.addColorStop(1.0, 'rgba(255, 92, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp cross flare so the telegraph reads sharply at 10-30 m.
  ctx.save();
  ctx.translate(half, half);
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    const flare = ctx.createLinearGradient(0, 0, half * 0.92, 0);
    flare.addColorStop(0.0, 'rgba(255, 252, 236, 0.95)');
    flare.addColorStop(0.45, 'rgba(255, 184, 76, 0.55)');
    flare.addColorStop(1.0, 'rgba(255, 110, 28, 0.0)');
    ctx.fillStyle = flare;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(half * 0.92, 0);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds shared merged soldier primitive geometries so each enemy costs only
 * 5 opaque meshes (1 shadow-casting vertex-colored torso/rig/helmet + visor + 2 legs + rifle)
 * plus 1 muzzle glint sprite, keeping total scene draw calls well under 300.
 * Local forward is +Z, feet sit at y = 0.
 */
function createSoldierGeometries() {
  const prepColored = (geom, hexColor) => {
    const g = geom.index ? geom.toNonIndexed() : geom;
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal') {
        g.deleteAttribute(key);
      }
    }
    if (hexColor !== null) {
      const col = new THREE.Color(hexColor);
      const count = g.attributes.position.count;
      const arr = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        arr[i * 3] = col.r;
        arr[i * 3 + 1] = col.g;
        arr[i * 3 + 2] = col.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    return g;
  };

  const mergeParts = (parts) => {
    const prepped = parts.map(([g, hex]) => prepColored(g, hex));
    const merged = mergeGeometries(prepped, false);
    for (const [g] of parts) g.dispose();
    for (let i = 0; i < prepped.length; i++) {
      if (prepped[i] !== parts[i][0]) prepped[i].dispose();
    }
    return merged;
  };

  // Single merged vertex-colored upper body: fatigues torso + tactical chest rig + helmet/head.
  const buildBodyGeom = (fatiguesHex) =>
    mergeParts([
      // Fatigues torso & pelvis (relative to pelvis pivot at y = 0.92)
      [new THREE.BoxGeometry(0.42, 0.54, 0.24).translate(0, 0.27, 0), fatiguesHex],
      [new THREE.BoxGeometry(0.38, 0.14, 0.22).translate(0, 0.01, 0), fatiguesHex],
      [new THREE.CylinderGeometry(0.075, 0.085, 0.12, 8).translate(0, 0.56, 0), '#35312e'],
      // Tactical chest rig + plate carrier + shoulder pads + mag pouches + pack
      [new THREE.BoxGeometry(0.46, 0.36, 0.29).translate(0, 0.31, 0.01), '#2d343c'],
      [new THREE.BoxGeometry(0.14, 0.16, 0.24).translate(-0.26, 0.44, 0.0), '#2d343c'],
      [new THREE.BoxGeometry(0.14, 0.16, 0.24).translate(0.26, 0.44, 0.0), '#2d343c'],
      [new THREE.BoxGeometry(0.11, 0.12, 0.08).translate(-0.12, 0.19, 0.17), '#242a30'],
      [new THREE.BoxGeometry(0.11, 0.12, 0.08).translate(0.0, 0.19, 0.17), '#242a30'],
      [new THREE.BoxGeometry(0.11, 0.12, 0.08).translate(0.12, 0.19, 0.17), '#242a30'],
      [new THREE.BoxGeometry(0.32, 0.30, 0.12).translate(0, 0.32, -0.17), '#282f36'],
      // Head + tactical helmet shell + front brow + comms ear guards (y = 0.56..0.88)
      [new THREE.BoxGeometry(0.22, 0.22, 0.23).translate(0, 0.67, 0.0), '#3a342f'],
      [new THREE.BoxGeometry(0.28, 0.16, 0.30).translate(0, 0.77, -0.01), '#3e464f'],
      [new THREE.BoxGeometry(0.26, 0.05, 0.09).translate(0, 0.74, 0.15), '#343c44'],
      [new THREE.BoxGeometry(0.30, 0.09, 0.12).translate(0, 0.70, -0.03), '#2d343c'],
    ]);

  const bodyNowGeom = buildBodyGeom('#5f4d3d');
  const bodyThenGeom = buildBodyGeom('#6b5641');
  // ASF patrol troopers: cold slate-blue fatigues so they read apart from salvage crew.
  const bodyAsfGeom = buildBodyGeom('#4a5a70');

  // Narrow visor optic strip across helmet face (faint emissive strip, relative to pelvis y = 0.92).
  const visorGeom = new THREE.BoxGeometry(0.21, 0.048, 0.04).translate(0, 0.695, 0.125);

  // Single leg (thigh + knee pad + shin + boot, pivoted at hip y = 0.90).
  const legGeom = mergeParts([
    [new THREE.BoxGeometry(0.155, 0.44, 0.17).translate(0, -0.22, 0), null],
    [new THREE.BoxGeometry(0.165, 0.11, 0.19).translate(0, -0.45, 0.02), null],
    [new THREE.BoxGeometry(0.135, 0.36, 0.15).translate(0, -0.66, -0.01), null],
    [new THREE.BoxGeometry(0.16, 0.12, 0.26).translate(0, -0.84, 0.05), null],
  ]);

  // Arms + salvage carbine rifle (pivoted at shoulder, barrel aiming down +Z).
  const rifleArmsGeom = mergeParts([
    [new THREE.BoxGeometry(0.11, 0.11, 0.34).translate(-0.04, -0.03, 0.12), null],
    [new THREE.BoxGeometry(0.10, 0.10, 0.36).translate(0.22, -0.06, 0.24), null],
    [new THREE.BoxGeometry(0.07, 0.11, 0.44).translate(0, 0.02, 0.26), null],
    [new THREE.BoxGeometry(0.06, 0.10, 0.22).translate(0, 0.0, -0.05), null],
    [new THREE.BoxGeometry(0.045, 0.16, 0.07).translate(0, -0.10, 0.31), null],
    [
      new THREE.CylinderGeometry(0.02, 0.02, 0.32, 8)
        .rotateX(Math.PI * 0.5)
        .translate(0, 0.035, 0.60),
      null,
    ],
    [new THREE.BoxGeometry(0.05, 0.05, 0.14).translate(0, 0.10, 0.26), null],
  ]);

  // Static sentry turret: floor plate, column, armoured housing and sensor head, in the same
  // pelvis-relative frame as the soldier body so hit boxes, visor and weapon mounts line up.
  const turretGeom = mergeParts([
    [new THREE.BoxGeometry(0.86, 0.08, 0.86).translate(0, -0.88, 0), '#2a2f35'],
    [new THREE.BoxGeometry(0.9, 0.05, 0.12).translate(0, -0.84, 0.36), '#cfa028'],
    [new THREE.CylinderGeometry(0.1, 0.16, 1.0, 8).translate(0, -0.34, 0), '#3a4148'],
    [new THREE.BoxGeometry(0.62, 0.4, 0.58).translate(0, 0.38, 0), '#4a5560'],
    [new THREE.BoxGeometry(0.66, 0.06, 0.62).translate(0, 0.6, 0), '#2d343c'],
    [new THREE.BoxGeometry(0.1, 0.26, 0.5).translate(-0.34, 0.38, 0), '#cfa028'],
    [new THREE.BoxGeometry(0.1, 0.26, 0.5).translate(0.34, 0.38, 0), '#cfa028'],
    [new THREE.BoxGeometry(0.28, 0.24, 0.2).translate(0, 0.72, -0.02), '#2d343c'],
  ]);

  return {
    bodyNowGeom,
    bodyThenGeom,
    bodyAsfGeom,
    turretGeom,
    visorGeom,
    legGeom,
    rifleArmsGeom,
  };
}

/**
 * Creates the Merrow salvage-crew enemy manager (6 enemies: 4 NOW, 2 THEN).
 * Each enemy runs perception + IDLE/ALERT/CHASE/ATTACK/COVER/DEAD AI strictly
 * within its own timeline using swept capsule collision against that timeline's
 * CollisionWorld.
 */
export function createEnemies({
  scene,
  getLevel,
  player,
  fx = null,
  audio = null,
  events = null,
  specs = MERROW_ENEMY_SPECS,
}) {
  const root = new THREE.Group();
  root.name = 'merrow-enemies';
  scene.add(root);

  const geoms = createSoldierGeometries();
  const glintTex = createMuzzleGlintTexture();

  // Shared PBR materials (salvage brown-olive fatigues per campaign section 14 + dark slate rig).
  const sharedMats = {
    bodyColored: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.24,
    }),
    fatiguesNow: new THREE.MeshStandardMaterial({
      color: '#5f4d3d',
      roughness: 0.86,
      metalness: 0.06,
    }),
    fatiguesThen: new THREE.MeshStandardMaterial({
      color: '#6b5641',
      roughness: 0.85,
      metalness: 0.05,
    }),
    fatiguesAsf: new THREE.MeshStandardMaterial({
      color: '#3f4c5f',
      roughness: 0.84,
      metalness: 0.06,
    }),
    rifle: new THREE.MeshStandardMaterial({
      color: '#20262c',
      roughness: 0.45,
      metalness: 0.72,
    }),
  };

  // Pre-warmable transparent fade material prototype (cloned per enemy so death fade never recompiles shaders).
  const fadePrototypeMat = new THREE.MeshStandardMaterial({
    color: '#4a433d',
    roughness: 0.84,
    metalness: 0.14,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
  });

  // Tiny hidden warmup mesh + glint sprite to guarantee death-fade and telegraph-glint shaders
  // compile during boot warmup regardless of enemy positions.
  const warmupFadeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), fadePrototypeMat);
  warmupFadeMesh.name = 'enemy-fade-warmup';
  warmupFadeMesh.layers.set(LAYER_SHARED);
  warmupFadeMesh.visible = false;
  root.add(warmupFadeMesh);

  const warmupGlintMat = new THREE.SpriteMaterial({
    map: glintTex,
    color: new THREE.Color(3.0, 2.0, 0.95),
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    toneMapped: false,
  });
  const warmupGlintSprite = new THREE.Sprite(warmupGlintMat);
  warmupGlintSprite.name = 'enemy-glint-warmup';
  warmupGlintSprite.layers.set(LAYER_SHARED);
  warmupGlintSprite.scale.set(0.24, 0.24, 1);
  warmupGlintSprite.visible = false;
  root.add(warmupGlintSprite);

  const ownedMaterials = [
    sharedMats.bodyColored,
    sharedMats.fatiguesNow,
    sharedMats.fatiguesThen,
    sharedMats.fatiguesAsf,
    sharedMats.rifle,
    fadePrototypeMat,
    warmupGlintMat,
  ];
  const ownedGeometries = [
    geoms.bodyNowGeom,
    geoms.bodyThenGeom,
    geoms.bodyAsfGeom,
    geoms.turretGeom,
    geoms.visorGeom,
    geoms.legGeom,
    geoms.rifleArmsGeom,
    warmupFadeMesh.geometry,
  ];

  const enemies = [];

  function setObjectLayer(obj, layer) {
    obj.traverse((child) => {
      child.layers.set(layer);
    });
  }

  function getCollisionForTimeline(tl) {
    const lvl = getLevel ? getLevel() : null;
    if (!lvl) return null;
    return tl === 1 ? lvl.collision.now : lvl.collision.then;
  }

  function getCoverPointsForTimeline(tl) {
    const lvl = getLevel ? getLevel() : null;
    if (!lvl || !Array.isArray(lvl.coverPoints)) return [];
    return lvl.coverPoints.filter((cp) => cp.timeline === tl || cp.timeline === 'shared');
  }

  function hasUnobstructedLOS(collision, fromPos, toPos, margin = 0.35) {
    if (!collision) return true;
    _rayDir.subVectors(toPos, fromPos);
    const dist = _rayDir.length();
    if (dist <= 0.05) return true;
    _rayDir.divideScalar(dist);
    const hit = collision.raycast(fromPos, _rayDir, Math.max(0.1, dist - margin));
    return !hit;
  }

  function buildEnemy(spec, options = {}) {
    const groupId = options.groupId ?? spec.groupId ?? 'merrow';
    let active = options.active !== undefined ? Boolean(options.active) : spec.active !== false;
    const layer = spec.timeline === 1 ? LAYER_NOW : LAYER_THEN;
    const isAsf = spec.variant === 'asf';
    // Stationary emplacements (turrets) share the soldier AI but never move or seek cover.
    const stationary = Boolean(spec.stationary);
    const weaponHomeX = stationary ? 0 : -0.2;
    const fatiguesMat = isAsf
      ? sharedMats.fatiguesAsf
      : spec.timeline === 1
        ? sharedMats.fatiguesNow
        : sharedMats.fatiguesThen;

    // Per-enemy visor material (shares shader program) so visor dims on death / brightens in combat.
    const visorColor = isAsf ? '#8fd4ff' : spec.timeline === 1 ? '#ff9f43' : '#f4c04e';
    const visorMat = new THREE.MeshStandardMaterial({
      color: visorColor,
      emissive: new THREE.Color(visorColor),
      emissiveIntensity: 1.35,
      roughness: 0.25,
      metalness: 0.35,
    });
    ownedMaterials.push(visorMat);

    // Per-enemy pre-allocated fade material (same shader program as warmupFadeMesh).
    const fadeMat = fadePrototypeMat.clone();
    ownedMaterials.push(fadeMat);

    // Warm muzzle glint sprite (brightens during 0.45 s attack telegraph windup).
    const glintMat = new THREE.SpriteMaterial({
      map: glintTex,
      color: new THREE.Color(3.0, 2.0, 0.95),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    ownedMaterials.push(glintMat);

    const group = new THREE.Group();
    group.name = `enemy-${spec.id}`;
    group.position.set(spec.x, spec.y, spec.z);
    group.rotation.y = spec.yaw ?? 0;

    const topplePivot = new THREE.Group();
    topplePivot.name = `${spec.id}-topple`;
    group.add(topplePivot);

    const bodyPivot = new THREE.Group();
    bodyPivot.name = `${spec.id}-body`;
    bodyPivot.position.y = 0.92;
    topplePivot.add(bodyPivot);

    const bodyGeom = stationary
      ? geoms.turretGeom
      : isAsf
        ? geoms.bodyAsfGeom
        : spec.timeline === 1
          ? geoms.bodyNowGeom
          : geoms.bodyThenGeom;
    const bodyMesh = new THREE.Mesh(bodyGeom, sharedMats.bodyColored);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyPivot.add(bodyMesh);

    const visorMesh = new THREE.Mesh(geoms.visorGeom, visorMat);
    visorMesh.castShadow = false;
    visorMesh.receiveShadow = false;
    bodyPivot.add(visorMesh);

    const leftLegMesh = new THREE.Mesh(geoms.legGeom, fatiguesMat);
    leftLegMesh.position.set(0.12, -0.02, 0);
    leftLegMesh.visible = !stationary;
    leftLegMesh.castShadow = false;
    leftLegMesh.receiveShadow = true;
    bodyPivot.add(leftLegMesh);

    const rightLegMesh = new THREE.Mesh(geoms.legGeom, fatiguesMat);
    rightLegMesh.position.set(-0.12, -0.02, 0);
    rightLegMesh.visible = !stationary;
    rightLegMesh.castShadow = false;
    rightLegMesh.receiveShadow = true;
    bodyPivot.add(rightLegMesh);

    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(weaponHomeX, 0.34, 0.1);
    bodyPivot.add(weaponPivot);

    const rifleMesh = new THREE.Mesh(geoms.rifleArmsGeom, sharedMats.rifle);
    rifleMesh.castShadow = false;
    rifleMesh.receiveShadow = true;
    weaponPivot.add(rifleMesh);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.035, 0.78);
    weaponPivot.add(muzzleAnchor);

    const glintSprite = new THREE.Sprite(glintMat);
    glintSprite.name = `${spec.id}-muzzle-glint`;
    glintSprite.position.set(0, 0.035, 0.8);
    glintSprite.scale.set(0.18, 0.18, 1);
    glintSprite.visible = false;
    weaponPivot.add(glintSprite);

    const bodyMeshes = [
      { mesh: bodyMesh, origMat: sharedMats.bodyColored, castsShadow: true },
      { mesh: visorMesh, origMat: visorMat, castsShadow: false },
      { mesh: leftLegMesh, origMat: fatiguesMat, castsShadow: false },
      { mesh: rightLegMesh, origMat: fatiguesMat, castsShadow: false },
      { mesh: rifleMesh, origMat: sharedMats.rifle, castsShadow: false },
    ];

    setObjectLayer(group, layer);
    root.add(group);

    // Simulation state
    const pos = new THREE.Vector3(spec.x, spec.y, spec.z);
    const vel = new THREE.Vector3(0, 0, 0);
    const lastKnownPos = new THREE.Vector3(spec.x, spec.y, spec.z);
    const patrolPoints =
      Array.isArray(spec.patrol) && spec.patrol.length > 0
        ? spec.patrol.map((p) => ({ x: p.x, z: p.z }))
        : [{ x: spec.x, z: spec.z }];

    let yaw = wrapAngle(spec.yaw ?? 0);
    let grounded = true;
    let health = ENEMY_TUNING.maxHealth;
    let state = ENEMY_STATES.IDLE;
    let stateTime = 0;

    // Perception state
    let hasLineOfSight = false;
    let memoryTimer = 0;
    let sightDuration = 0;
    let alertTimer = 0;

    // Patrol state
    let patrolIndex = 0;
    let patrolWaitTimer = 1.6;
    let wallAvoidSign = spec.timeline === 1 ? 1 : -1;
    let wallAvoidTimer = 0;

    // Attack / telegraph / burst state
    let attackPhase = 'idle'; // 'telegraph' | 'burst' | 'cooldown'
    let telegraphTimer = 0;
    let burstShotsLeft = 0;
    let burstShotTimer = 0;
    let burstCooldownTimer = 0;
    let shotFlashTimer = 0;
    let strafeSign = 1;
    let strafeSwitchTimer = 1.4;
    let shotsFired = 0;
    let telegraphsEmitted = 0;

    // Cover state
    let activeCoverPoint = null;
    let coverWaitTimer = 0;
    let coverReached = false;
    let coverCooldownTimer = 0;
    let elapsedTotal = 0;
    const recentHitTimes = [];

    // Procedural animation state
    let walkPhase = Math.random() * Math.PI * 2;
    let idlePhase = Math.random() * Math.PI * 2;
    let aimBlend = 0;
    let crouchBlend = 0;
    let flinchPitch = 0;
    let flinchRoll = 0;
    let deathAge = 0;
    let toppleAngle = 0;
    let toppleVel = 0;
    let toppleAxisSign = 1;
    let usingFadeMat = false;

    function enterState(nextState) {
      if (state === nextState) return;
      state = nextState;
      stateTime = 0;

      if (nextState === ENEMY_STATES.ALERT) {
        alertTimer = ENEMY_TUNING.alertReactionDelay;
        attackPhase = 'idle';
        telegraphTimer = 0;
      } else if (nextState === ENEMY_STATES.ATTACK) {
        startTelegraph();
      } else if (nextState === ENEMY_STATES.COVER) {
        coverReached = false;
        coverWaitTimer = lerp(ENEMY_TUNING.coverWaitMin, ENEMY_TUNING.coverWaitMax, Math.random());
        attackPhase = 'idle';
        telegraphTimer = 0;
      } else if (nextState === ENEMY_STATES.IDLE || nextState === ENEMY_STATES.CHASE) {
        attackPhase = 'idle';
        telegraphTimer = 0;
      } else if (nextState === ENEMY_STATES.DEAD) {
        attackPhase = 'idle';
        telegraphTimer = 0;
        hasLineOfSight = false;
        memoryTimer = 0;
        vel.set(0, 0, 0);
        deathAge = 0;
        toppleAngle = 0;
        toppleVel = 2.6;
        toppleAxisSign = Math.random() < 0.5 ? 1 : -1;
        visorMat.emissiveIntensity = 0;
        glintSprite.visible = false;
        glintMat.opacity = 0;
      }
    }

    function getMuzzleWorldPosition(out = _muzzleWorld) {
      group.updateMatrixWorld(true);
      muzzleAnchor.getWorldPosition(out);
      return out;
    }

    function startTelegraph() {
      attackPhase = 'telegraph';
      telegraphTimer = ENEMY_TUNING.telegraphDuration;
      telegraphsEmitted += 1;

      const muzzlePos = getMuzzleWorldPosition(_muzzleWorld);
      audio?.playEnemyTelegraph?.(muzzlePos);
      events?.emit('enemyTelegraph', {
        enemyId: spec.id,
        timeline: spec.timeline,
        position: {
          x: Number(pos.x.toFixed(3)),
          y: Number(pos.y.toFixed(3)),
          z: Number(pos.z.toFixed(3)),
        },
        duration: ENEMY_TUNING.telegraphDuration,
      });
    }

    function findBestCoverPoint(collision, threatPos) {
      const candidates = getCoverPointsForTimeline(spec.timeline);
      if (candidates.length === 0) return null;

      let best = null;
      let bestScore = Infinity;

      _vecB.set(threatPos.x, (threatPos.y ?? 0) + 1.55, threatPos.z);

      for (let i = 0; i < candidates.length; i++) {
        const cp = candidates[i];
        const distFromSelf = Math.hypot(cp.x - pos.x, cp.z - pos.z);
        if (distFromSelf > 22) continue;

        // Avoid picking a cover point currently occupied by another living ally.
        let occupied = false;
        for (let j = 0; j < enemies.length; j++) {
          const other = enemies[j];
          if (other.id === spec.id || other.timeline !== spec.timeline || other.state === ENEMY_STATES.DEAD) {
            continue;
          }
          if (Math.hypot(other.pos.x - cp.x, other.pos.z - cp.z) < 1.2) {
            occupied = true;
            break;
          }
        }
        if (occupied) continue;

        // Check if cover blocks line of sight from crouch height (0.95 m) or standing (1.45 m) to player.
        _vecA.set(cp.x, cp.y + 0.95, cp.z);
        const blocksCrouch = !hasUnobstructedLOS(collision, _vecA, _vecB, 0.3);
        _vecA.set(cp.x, cp.y + 1.45, cp.z);
        const blocksStand = !hasUnobstructedLOS(collision, _vecA, _vecB, 0.3);

        if (!blocksCrouch && !blocksStand) continue;

        const distFromThreat = Math.hypot(cp.x - threatPos.x, cp.z - threatPos.z);
        if (distFromThreat < 3.5) continue;

        // Prefer full-height cover that is nearby and not directly on top of the threat.
        const score = distFromSelf - (blocksStand ? 2.5 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = cp;
        }
      }

      return best;
    }

    function trySeekCover(collision, threatPos) {
      if (stationary || state === ENEMY_STATES.DEAD || state === ENEMY_STATES.COVER || coverCooldownTimer > 0) {
        return false;
      }
      const cp = findBestCoverPoint(collision, threatPos);
      if (!cp) return false;
      activeCoverPoint = cp;
      enterState(ENEMY_STATES.COVER);
      return true;
    }

    /**
     * Fires one hitscan round in the enemy's own timeline with accuracy tightening over
     * continuous sight and hit probability penalized by distance, player speed, and sliding.
     */
    function fireEnemyShot(collision, activeTimeline) {
      if (state === ENEMY_STATES.DEAD || spec.timeline !== activeTimeline || !player || player.dead) {
        return;
      }

      const muzzlePos = getMuzzleWorldPosition(_muzzleWorld);
      const targetEyeY = player.pos.y + (player.targetEyeHeight || PLAYER_TUNING.standEyeHeight) * 0.82;
      _vecA.set(player.pos.x, targetEyeY, player.pos.z);

      _rayDir.subVectors(_vecA, muzzlePos);
      const distToPlayer = _rayDir.length();
      if (distToPlayer < 0.2) return;
      _rayDir.divideScalar(distToPlayer);

      // Compute dynamic hit probability (drops with distance, player movement speed, and sliding).
      const distPenalty = Math.max(0, distToPlayer - 7.5) * 0.016;
      const baseChance = clamp(0.76 - distPenalty, 0.16, 0.78);
      const speedNorm = clamp((player.horizSpeed || 0) / PLAYER_TUNING.sprintSpeed, 0, 1.3);
      const speedFactor = lerp(1.0, 0.52, clamp(speedNorm, 0, 1));
      const slideFactor = player.sliding ? 0.42 : 1.0;
      const sightBonus = lerp(0.85, 1.15, clamp(sightDuration / ENEMY_TUNING.aimFocusSeconds, 0, 1));
      const hitChance = clamp(baseChance * speedFactor * slideFactor * sightBonus, 0.08, 0.85);

      // Check world cover obstruction along the direct line to player first.
      const directWallHit = collision
        ? collision.raycast(muzzlePos, _rayDir, Math.max(0.1, distToPlayer - 0.35))
        : null;

      // Shrink yaw/pitch error the longer the enemy keeps the player in sight.
      const focusT = clamp(sightDuration / ENEMY_TUNING.aimFocusSeconds, 0, 1);
      const spreadRad = lerp(ENEMY_TUNING.aimSpreadMaxRad, ENEMY_TUNING.aimSpreadMinRad, focusT);

      // Orthonormal basis for angular yaw/pitch perturbation.
      _rightVec.crossVectors(_rayDir, _worldUp);
      if (_rightVec.lengthSq() < 1e-4) {
        _rightVec.set(1, 0, 0);
      } else {
        _rightVec.normalize();
      }
      _upVec.crossVectors(_rightVec, _rayDir).normalize();

      const willHitPlayer = !directWallHit && Math.random() < hitChance;
      let hitPoint = null;
      let hitNormal = null;
      let didHitWorld = false;

      if (willHitPlayer) {
        // Apply small tight spread that still lands on player's torso, then apply damage.
        const yawErr = (Math.random() - 0.5) * spreadRad * 0.35;
        const pitchErr = (Math.random() - 0.5) * spreadRad * 0.35;
        _vecB
          .copy(_rayDir)
          .addScaledVector(_rightVec, yawErr)
          .addScaledVector(_upVec, pitchErr)
          .normalize();
        // End tracer slightly ahead of camera so player sees the incoming bolt cleanly.
        hitPoint = _vecC.copy(muzzlePos).addScaledVector(_vecB, Math.max(0.4, distToPlayer - 0.35));

        player.applyDamage(ENEMY_TUNING.shotDamage, {
          sourcePos: pos,
          sourceId: spec.id,
          timeline: spec.timeline,
        });
        audio?.playPlayerHurt?.(ENEMY_TUNING.shotDamage);
      } else {
        // Miss or blocked by cover: apply yaw/pitch spread deliberately off-axis so tracer zips past.
        const missSide = Math.random() < 0.5 ? -1 : 1;
        const yawErr = missSide * (0.042 + Math.random() * (spreadRad + 0.04));
        const pitchErr = (Math.random() - 0.42) * (spreadRad * 1.4 + 0.035);
        _vecB
          .copy(_rayDir)
          .addScaledVector(_rightVec, yawErr)
          .addScaledVector(_upVec, pitchErr)
          .normalize();

        const worldHit = collision ? collision.raycast(muzzlePos, _vecB, 60) : null;
        if (worldHit) {
          hitPoint = worldHit.point;
          hitNormal = worldHit.normal;
          didHitWorld = true;
        } else {
          hitPoint = _vecC.copy(muzzlePos).addScaledVector(_vecB, 42);
        }
      }

      shotsFired += 1;
      shotFlashTimer = 0.055;

      fx?.spawnEnemyShot?.({
        start: muzzlePos,
        hitPoint,
        hitNormal,
        didHit: didHitWorld,
        timeline: spec.timeline,
      });
      audio?.playEnemyShot?.(muzzlePos, { timeline: spec.timeline });
    }

    function moveTowards(targetX, targetZ, moveSpeed, dt, collision) {
      if (stationary) {
        vel.set(0, 0, 0);
        return;
      }
      const dx = targetX - pos.x;
      const dz = targetZ - pos.z;
      const dist = Math.hypot(dx, dz);

      let wishX = 0;
      let wishZ = 0;
      if (dist > 0.15) {
        wishX = dx / dist;
        wishZ = dz / dist;
      }

      // Simple wall-tangent steering when nudging around corners or crates.
      if (wallAvoidTimer > 0 && (wishX !== 0 || wishZ !== 0)) {
        wallAvoidTimer = Math.max(0, wallAvoidTimer - dt);
        const tx = -wishZ * wallAvoidSign;
        const tz = wishX * wallAvoidSign;
        wishX = wishX * 0.45 + tx * 0.85;
        wishZ = wishZ * 0.45 + tz * 0.85;
        const len = Math.hypot(wishX, wishZ);
        if (len > 1e-4) {
          wishX /= len;
          wishZ /= len;
        }
      }

      // Anti-stacking repulsion from other living enemies in the same timeline.
      for (let i = 0; i < enemies.length; i++) {
        const other = enemies[i];
        if (other.id === spec.id || other.timeline !== spec.timeline || other.state === ENEMY_STATES.DEAD) {
          continue;
        }
        const sx = pos.x - other.pos.x;
        const sz = pos.z - other.pos.z;
        const sDist = Math.hypot(sx, sz);
        if (sDist > 1e-4 && sDist < 1.35) {
          const push = ((1.35 - sDist) / 1.35) * 1.4;
          wishX += (sx / sDist) * push;
          wishZ += (sz / sDist) * push;
        }
      }

      const wishLen = Math.hypot(wishX, wishZ);
      if (wishLen > 1) {
        wishX /= wishLen;
        wishZ /= wishLen;
      }

      const targetVx = wishX * moveSpeed;
      const targetVz = wishZ * moveSpeed;
      vel.x = damp(vel.x, targetVx, 10, dt);
      vel.z = damp(vel.z, targetVz, 10, dt);

      let dy = 0;
      if (!grounded) {
        dy = vel.y * dt - 0.5 * ENEMY_TUNING.gravity * dt * dt;
        vel.y -= ENEMY_TUNING.gravity * dt;
      }

      if (collision) {
        const res = collision.moveCapsule(pos, vel, dt, {
          radius: ENEMY_TUNING.radius,
          height: ENEMY_TUNING.height,
          stepHeight: 0.35,
          groundSnap: 0.35,
          wasGrounded: grounded,
          dyOverride: dy,
        });
        grounded = res.grounded;
        if (res.hitWall && dist > 0.8 && wallAvoidTimer <= 0) {
          wallAvoidTimer = 0.45;
          wallAvoidSign *= -1;
        }
      } else {
        pos.x += vel.x * dt;
        pos.z += vel.z * dt;
        pos.y = Math.max(0, pos.y + dy);
        grounded = pos.y <= 0.01;
        if (grounded) vel.y = 0;
      }

      // Clamp to navigable bounds (optional per-spec bounds for Sealing sections, or Merrow block default).
      if (spec.bounds) {
        pos.x = clamp(pos.x, spec.bounds.minX, spec.bounds.maxX);
        pos.z = clamp(pos.z, spec.bounds.minZ, spec.bounds.maxZ);
      } else if (groupId === 'merrow') {
        pos.x = clamp(pos.x, -17.2, 17.2);
        pos.z = clamp(pos.z, -9.6, 8.8);
      }
    }

    function updatePerception(dt, collision, activeTimeline) {
      if (state === ENEMY_STATES.DEAD) {
        hasLineOfSight = false;
        return;
      }

      // Strictly isolate perception to the enemy's own timeline and living player.
      if (spec.timeline !== activeTimeline || !player || player.dead) {
        hasLineOfSight = false;
        sightDuration = Math.max(0, sightDuration - dt * 2.0);
        memoryTimer = Math.max(0, memoryTimer - dt);
        return;
      }

      const dx = player.pos.x - pos.x;
      const dz = player.pos.z - pos.z;
      const horizDist = Math.hypot(dx, dz);

      let seesPlayer = false;
      if (horizDist <= ENEMY_TUNING.sightRange) {
        if (horizDist < 2.2) {
          // Very close proximity peripheral awareness.
          seesPlayer = true;
        } else {
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          const dot = (fwdX * dx + fwdZ * dz) / horizDist;
          if (dot >= ENEMY_TUNING.sightHalfConeCos) {
            seesPlayer = true;
          }
        }

        if (seesPlayer) {
          _vecA.set(pos.x, pos.y + ENEMY_TUNING.eyeHeight - crouchBlend * 0.34, pos.z);
          _vecB.set(
            player.pos.x,
            player.pos.y + (player.targetEyeHeight || PLAYER_TUNING.standEyeHeight) * 0.85,
            player.pos.z
          );
          seesPlayer = hasUnobstructedLOS(collision, _vecA, _vecB, 0.35);
        }
      }

      hasLineOfSight = seesPlayer;
      if (seesPlayer) {
        lastKnownPos.copy(player.pos);
        memoryTimer = ENEMY_TUNING.memoryDuration;
        sightDuration = Math.min(ENEMY_TUNING.aimFocusSeconds + 2.0, sightDuration + dt);
      } else {
        sightDuration = Math.max(0, sightDuration - dt * 1.5);
        memoryTimer = Math.max(0, memoryTimer - dt);
      }
    }

    function updateVisuals(dt) {
      const horizSpeed = Math.hypot(vel.x, vel.z);

      if (state === ENEMY_STATES.DEAD) {
        // Gravity-accelerated topple onto the ground, then fade after 8 s.
        deathAge += dt;
        if (toppleAngle < Math.PI * 0.49) {
          toppleVel += 12.5 * dt;
          toppleAngle = Math.min(Math.PI * 0.49, toppleAngle + toppleVel * dt);
        }
        topplePivot.rotation.x = -toppleAngle;
        topplePivot.rotation.z = toppleAngle * 0.22 * toppleAxisSign;
        topplePivot.position.y = Math.sin(toppleAngle) * 0.14;

        bodyPivot.rotation.set(0, 0, 0);
        bodyPivot.position.y = 0.92;
        leftLegMesh.rotation.x = 0;
        rightLegMesh.rotation.x = 0;
        weaponPivot.rotation.x = 0.35;

        if (deathAge >= ENEMY_TUNING.corpseHoldDuration) {
          const fadeT = clamp(
            (deathAge - ENEMY_TUNING.corpseHoldDuration) / ENEMY_TUNING.corpseFadeDuration,
            0,
            1
          );
          if (!usingFadeMat) {
            usingFadeMat = true;
            for (let i = 0; i < bodyMeshes.length; i++) {
              bodyMeshes[i].mesh.material = fadeMat;
              bodyMeshes[i].mesh.castShadow = false;
            }
          }
          fadeMat.opacity = Math.max(0, 1 - fadeT);
          if (fadeT >= 1) {
            group.visible = false;
          }
        }
        group.position.copy(pos);
        group.rotation.y = yaw;
        return;
      }

      // Alive procedural animation: idle sway, walk bob, crouch dip, aim raise, hit flinch.
      idlePhase = (idlePhase + dt * 2.1) % (Math.PI * 2);
      if (horizSpeed > 0.2) {
        walkPhase = (walkPhase + dt * (5.2 + horizSpeed * 1.35)) % (Math.PI * 2);
      }

      const targetAim =
        state === ENEMY_STATES.ATTACK
          ? attackPhase === 'telegraph' || attackPhase === 'burst'
            ? 1.0
            : 0.72
          : state === ENEMY_STATES.ALERT
            ? 0.6
            : state === ENEMY_STATES.CHASE
              ? 0.45
              : 0.0;
      aimBlend = damp(aimBlend, targetAim, 12, dt);

      const targetCrouch = state === ENEMY_STATES.COVER && coverReached ? 1.0 : 0.0;
      crouchBlend = damp(crouchBlend, targetCrouch, 9, dt);

      flinchPitch = damp(flinchPitch, 0, 14, dt);
      flinchRoll = damp(flinchRoll, 0, 14, dt);

      const moveWeight = clamp(horizSpeed / 3.5, 0, 1);
      const walkBobY = Math.abs(Math.sin(walkPhase)) * 0.055 * moveWeight;
      const idleSwayZ = Math.sin(idlePhase) * 0.018 * (1 - moveWeight);
      const idleBreathY = Math.sin(idlePhase * 1.4) * 0.012;

      topplePivot.rotation.set(0, 0, 0);
      topplePivot.position.set(0, 0, 0);

      bodyPivot.position.y = 0.92 - crouchBlend * 0.34 + walkBobY + idleBreathY;
      bodyPivot.rotation.set(
        crouchBlend * 0.2 + flinchPitch,
        0,
        idleSwayZ + flinchRoll
      );

      // Leg stride swing.
      const legSwing = Math.sin(walkPhase) * 0.55 * moveWeight;
      leftLegMesh.rotation.x = legSwing;
      rightLegMesh.rotation.x = -legSwing;

      // Weapon raise from low-ready (-0.42 rad pitch downward) to aimed level (0 rad).
      weaponPivot.rotation.x = lerp(0.42, 0.0, aimBlend) + flinchPitch * 0.4;
      weaponPivot.position.y = lerp(0.28, 0.37, aimBlend);

      // Visor emissive strip brightens subtly during active combat.
      visorMat.emissiveIntensity =
        state === ENEMY_STATES.ATTACK || state === ENEMY_STATES.ALERT ? 1.85 : 1.15;

      // Warm muzzle glint sprite during telegraph windup or burst shot flash.
      if (shotFlashTimer > 0) {
        shotFlashTimer = Math.max(0, shotFlashTimer - dt);
        glintSprite.visible = true;
        const s = 0.34 + (shotFlashTimer / 0.055) * 0.16;
        glintSprite.scale.set(s, s, 1);
        glintMat.opacity = 1.0;
        glintMat.rotation = Math.random() * Math.PI * 2;
      } else if (state === ENEMY_STATES.ATTACK && attackPhase === 'telegraph') {
        const progress = clamp(1 - telegraphTimer / ENEMY_TUNING.telegraphDuration, 0, 1);
        const pulse = 0.88 + 0.12 * Math.sin(progress * Math.PI * 6);
        const scale = lerp(0.14, 0.44, progress) * pulse;
        glintSprite.visible = true;
        glintSprite.scale.set(scale, scale, 1);
        glintMat.opacity = clamp(0.25 + progress * 0.75, 0, 1);
        glintMat.rotation += dt * 4.5;
      } else {
        glintSprite.visible = false;
        glintMat.opacity = 0;
      }

      group.position.copy(pos);
      group.rotation.y = yaw;
    }

    function tick(dt, activeTimeline) {
      if (dt <= 0) return;
      elapsedTotal += dt;
      stateTime += dt;
      if (coverCooldownTimer > 0) {
        coverCooldownTimer = Math.max(0, coverCooldownTimer - dt);
      }

      const collision = getCollisionForTimeline(spec.timeline);

      if (state === ENEMY_STATES.DEAD) {
        updateVisuals(dt);
        return;
      }

      // Prune hit timestamps older than 1 s.
      while (
        recentHitTimes.length > 0 &&
        elapsedTotal - recentHitTimes[0] > ENEMY_TUNING.coverHitBurstWindow
      ) {
        recentHitTimes.shift();
      }

      // 1. Perception update (strictly within enemy's own timeline).
      updatePerception(dt, collision, activeTimeline);

      // 2. State machine tick.
      const distToLastKnown = Math.hypot(lastKnownPos.x - pos.x, lastKnownPos.z - pos.z);
      const yawToLastKnown = Math.atan2(lastKnownPos.x - pos.x, lastKnownPos.z - pos.z);

      if (state === ENEMY_STATES.IDLE) {
        if (hasLineOfSight) {
          enterState(ENEMY_STATES.ALERT);
        } else if (patrolPoints.length > 1) {
          const wp = patrolPoints[patrolIndex];
          const wpDist = Math.hypot(wp.x - pos.x, wp.z - pos.z);
          if (wpDist < 0.45) {
            vel.x = damp(vel.x, 0, 10, dt);
            vel.z = damp(vel.z, 0, 10, dt);
            patrolWaitTimer -= dt;
            if (patrolWaitTimer <= 0) {
              patrolIndex = (patrolIndex + 1) % patrolPoints.length;
              patrolWaitTimer = 2.0 + Math.random() * 1.4;
            }
          } else {
            const wpYaw = Math.atan2(wp.x - pos.x, wp.z - pos.z);
            yaw = dampAngle(yaw, wpYaw, 4.5, dt);
            moveTowards(wp.x, wp.z, ENEMY_TUNING.patrolSpeed, dt, collision);
          }
        } else {
          vel.x = damp(vel.x, 0, 10, dt);
          vel.z = damp(vel.z, 0, 10, dt);
        }
      } else if (state === ENEMY_STATES.ALERT) {
        yaw = dampAngle(yaw, yawToLastKnown, ENEMY_TUNING.turnRate * 1.35, dt);
        moveTowards(pos.x, pos.z, 0, dt, collision);
        alertTimer -= dt;
        if (alertTimer <= 0) {
          if (hasLineOfSight && distToLastKnown <= 24.0) {
            enterState(ENEMY_STATES.ATTACK);
          } else if (memoryTimer > 0) {
            enterState(ENEMY_STATES.CHASE);
          } else {
            enterState(ENEMY_STATES.IDLE);
          }
        }
      } else if (state === ENEMY_STATES.CHASE) {
        if (hasLineOfSight && distToLastKnown <= ENEMY_TUNING.preferredRangeMax) {
          enterState(ENEMY_STATES.ATTACK);
        } else if (memoryTimer <= 0) {
          enterState(ENEMY_STATES.IDLE);
        } else if (distToLastKnown <= 1.25 && !hasLineOfSight) {
          // Reached last known position without spotting player; scan until memory expires.
          moveTowards(pos.x, pos.z, 0, dt, collision);
          yaw = dampAngle(yaw, yaw + Math.sin(stateTime * 2.5) * 0.6, 3.0, dt);
        } else {
          yaw = dampAngle(yaw, yawToLastKnown, ENEMY_TUNING.turnRate, dt);
          moveTowards(lastKnownPos.x, lastKnownPos.z, ENEMY_TUNING.chaseSpeed, dt, collision);
        }
      } else if (state === ENEMY_STATES.ATTACK) {
        // Abort attack if player left our timeline, died, or broke LOS.
        if (!hasLineOfSight) {
          attackPhase = 'idle';
          telegraphTimer = 0;
          if (memoryTimer > 0) {
            enterState(ENEMY_STATES.CHASE);
          } else {
            enterState(ENEMY_STATES.IDLE);
          }
        } else {
          yaw = dampAngle(yaw, yawToLastKnown, ENEMY_TUNING.turnRate * 1.3, dt);

          // Hold preferred engagement band (9..16 m) with subtle lateral combat movement.
          strafeSwitchTimer -= dt;
          if (strafeSwitchTimer <= 0) {
            strafeSign *= -1;
            strafeSwitchTimer = 1.4 + Math.random() * 1.2;
          }

          let targetX = pos.x;
          let targetZ = pos.z;
          let moveSpd = 0;
          if (distToLastKnown > ENEMY_TUNING.preferredRangeMax) {
            targetX = lastKnownPos.x;
            targetZ = lastKnownPos.z;
            moveSpd = ENEMY_TUNING.chaseSpeed * 0.72;
          } else if (distToLastKnown < ENEMY_TUNING.preferredRangeMin * 0.75) {
            const awayX = pos.x - lastKnownPos.x;
            const awayZ = pos.z - lastKnownPos.z;
            const len = Math.max(0.1, Math.hypot(awayX, awayZ));
            targetX = pos.x + (awayX / len) * 3.0;
            targetZ = pos.z + (awayZ / len) * 3.0;
            moveSpd = ENEMY_TUNING.patrolSpeed;
          } else if (attackPhase === 'cooldown') {
            // Light strafe between bursts while standing ground during telegraph/burst.
            const rightX = Math.cos(yaw);
            const rightZ = -Math.sin(yaw);
            targetX = pos.x + rightX * strafeSign * 2.0;
            targetZ = pos.z + rightZ * strafeSign * 2.0;
            moveSpd = ENEMY_TUNING.patrolSpeed * 0.75;
          }
          moveTowards(targetX, targetZ, moveSpd, dt, collision);

          // Telegraph -> Burst -> Cooldown sub-cycle.
          if (attackPhase === 'telegraph') {
            telegraphTimer -= dt;
            if (telegraphTimer <= 0) {
              attackPhase = 'burst';
              burstShotsLeft =
                ENEMY_TUNING.burstMinShots +
                Math.floor(
                  Math.random() * (ENEMY_TUNING.burstMaxShots - ENEMY_TUNING.burstMinShots + 1)
                );
              burstShotTimer = 0;
            }
          } else if (attackPhase === 'burst') {
            burstShotTimer -= dt;
            if (burstShotTimer <= 0 && burstShotsLeft > 0) {
              fireEnemyShot(collision, activeTimeline);
              burstShotsLeft -= 1;
              if (burstShotsLeft <= 0) {
                attackPhase = 'cooldown';
                burstCooldownTimer = lerp(
                  ENEMY_TUNING.burstCooldownMin,
                  ENEMY_TUNING.burstCooldownMax,
                  Math.random()
                );
              } else {
                burstShotTimer = ENEMY_TUNING.burstShotInterval;
              }
            }
          } else if (attackPhase === 'cooldown') {
            burstCooldownTimer -= dt;
            if (burstCooldownTimer <= 0) {
              if (health < ENEMY_TUNING.coverHealthThreshold && coverCooldownTimer <= 0) {
                if (trySeekCover(collision, lastKnownPos)) {
                  updateVisuals(dt);
                  return;
                }
              }
              startTelegraph();
            }
          } else {
            startTelegraph();
          }
        }
      } else if (state === ENEMY_STATES.COVER) {
        if (!activeCoverPoint) {
          enterState(hasLineOfSight ? ENEMY_STATES.ATTACK : ENEMY_STATES.CHASE);
        } else {
          const covDist = Math.hypot(activeCoverPoint.x - pos.x, activeCoverPoint.z - pos.z);
          if (!coverReached && covDist > 0.65) {
            const covYaw = Math.atan2(activeCoverPoint.x - pos.x, activeCoverPoint.z - pos.z);
            yaw = dampAngle(yaw, covYaw, ENEMY_TUNING.turnRate, dt);
            moveTowards(
              activeCoverPoint.x,
              activeCoverPoint.z,
              ENEMY_TUNING.coverSpeed,
              dt,
              collision
            );
          } else {
            coverReached = true;
            moveTowards(pos.x, pos.z, 0, dt, collision);
            yaw = dampAngle(yaw, yawToLastKnown, ENEMY_TUNING.turnRate, dt);
            coverWaitTimer -= dt;
            if (coverWaitTimer <= 0) {
              coverCooldownTimer = ENEMY_TUNING.coverCooldown;
              activeCoverPoint = null;
              if (hasLineOfSight) {
                enterState(ENEMY_STATES.ATTACK);
              } else if (memoryTimer > 0) {
                enterState(ENEMY_STATES.CHASE);
              } else {
                enterState(ENEMY_STATES.IDLE);
              }
            }
          }
        }
      }

      updateVisuals(dt);
    }

    function raycast(origin, dir, maxDist) {
      if (state === ENEMY_STATES.DEAD) return null;

      // Transform world ray into enemy local space (translation + Y rotation).
      const cosY = Math.cos(-yaw);
      const sinY = Math.sin(-yaw);
      const rx = origin.x - pos.x;
      const ry = origin.y - pos.y;
      const rz = origin.z - pos.z;

      _localOrigin.set(rx * cosY + rz * sinY, ry, -rx * sinY + rz * cosY);
      _localDir
        .set(dir.x * cosY + dir.z * sinY, dir.y, -dir.x * sinY + dir.z * cosY)
        .normalize();

      const crouchDrop = crouchBlend * 0.34;
      const headHit = intersectLocalBox(
        _localOrigin.x,
        _localOrigin.y,
        _localOrigin.z,
        _localDir.x,
        _localDir.y,
        _localDir.z,
        0.19,
        0.2,
        0.2,
        1.6 - crouchDrop,
        maxDist
      );
      const bodyHit = intersectLocalBox(
        _localOrigin.x,
        _localOrigin.y,
        _localOrigin.z,
        _localDir.x,
        _localDir.y,
        _localDir.z,
        0.28,
        0.66,
        0.22,
        0.72 - crouchDrop * 0.5,
        maxDist
      );

      let best = null;
      let isHead = false;
      if (headHit && bodyHit) {
        if (headHit.t <= bodyHit.t + 0.05) {
          best = headHit;
          isHead = true;
        } else {
          best = bodyHit;
          isHead = false;
        }
      } else if (headHit) {
        best = headHit;
        isHead = true;
      } else if (bodyHit) {
        best = bodyHit;
        isHead = false;
      }

      if (!best) return null;

      _localHit.copy(_localOrigin).addScaledVector(_localDir, best.t);
      const fwdCos = Math.cos(yaw);
      const fwdSin = Math.sin(yaw);
      _worldHit.set(
        pos.x + _localHit.x * fwdCos + _localHit.z * fwdSin,
        pos.y + _localHit.y,
        pos.z - _localHit.x * fwdSin + _localHit.z * fwdCos
      );
      const worldDist = _worldHit.distanceTo(origin);
      if (worldDist >= maxDist) return null;

      _localNormal.set(best.nx, best.ny, best.nz);
      _worldNormal
        .set(
          _localNormal.x * fwdCos + _localNormal.z * fwdSin,
          _localNormal.y,
          -_localNormal.x * fwdSin + _localNormal.z * fwdCos
        )
        .normalize();

      return {
        hit: true,
        distance: worldDist,
        point: _worldHit.clone(),
        normal: _worldNormal.clone(),
        enemy: entity,
        isHead,
        material: 'flesh',
      };
    }

    function hit(_point, _normal, damage = 24, isHead = false, shotOrigin = null) {
      if (state === ENEMY_STATES.DEAD) {
        return {
          hit: false,
          targetId: spec.id,
          isHead: Boolean(isHead),
          damage: 0,
          killed: false,
          health: 0,
        };
      }

      const dmg = Math.max(0, Number(damage) || 0);
      health = Math.max(0, health - dmg);
      recentHitTimes.push(elapsedTotal);

      // Additive hit flinch tilt.
      flinchPitch = clamp(flinchPitch - (isHead ? 0.34 : 0.22), -0.42, 0.42);
      flinchRoll = clamp(flinchRoll + (Math.random() < 0.5 ? -1 : 1) * 0.16, -0.25, 0.25);

      const killed = health <= 0;
      if (killed) {
        enterState(ENEMY_STATES.DEAD);
      } else {
        // Damage counts as perception and alerts the enemy toward the shot origin.
        const stimulus = shotOrigin || (player ? player.pos : null);
        if (stimulus) {
          lastKnownPos.set(stimulus.x, stimulus.y ?? 0, stimulus.z);
          memoryTimer = ENEMY_TUNING.memoryDuration;
        }
        if (state === ENEMY_STATES.IDLE) {
          enterState(ENEMY_STATES.ALERT);
        }

        // Seek cover when health drops below 50% or after taking 2 hits within 1 s.
        const collision = getCollisionForTimeline(spec.timeline);
        const lowHpTrigger = health < ENEMY_TUNING.coverHealthThreshold;
        const burstHitTrigger = recentHitTimes.length >= ENEMY_TUNING.coverHitBurstCount;
        if ((lowHpTrigger || burstHitTrigger) && stimulus) {
          trySeekCover(collision, stimulus);
        }
      }

      return {
        hit: true,
        targetId: spec.id,
        isHead: Boolean(isHead),
        damage: dmg,
        killed,
        health,
        state,
      };
    }

    function killImmediate() {
      if (state === ENEMY_STATES.DEAD) return false;
      health = 0;
      enterState(ENEMY_STATES.DEAD);
      updateVisuals(0.016);
      events?.emit('kill', {
        target: entity,
        targetId: spec.id,
        isHead: false,
        timeline: spec.timeline,
        position: {
          x: Number(pos.x.toFixed(3)),
          y: Number(pos.y.toFixed(3)),
          z: Number(pos.z.toFixed(3)),
        },
      });
      return true;
    }

    function reset() {
      pos.set(spec.x, spec.y, spec.z);
      vel.set(0, 0, 0);
      lastKnownPos.set(spec.x, spec.y, spec.z);
      yaw = wrapAngle(spec.yaw ?? 0);
      grounded = true;
      health = ENEMY_TUNING.maxHealth;
      state = ENEMY_STATES.IDLE;
      stateTime = 0;

      hasLineOfSight = false;
      memoryTimer = 0;
      sightDuration = 0;
      alertTimer = 0;

      patrolIndex = 0;
      patrolWaitTimer = 1.6;
      wallAvoidTimer = 0;

      attackPhase = 'idle';
      telegraphTimer = 0;
      burstShotsLeft = 0;
      burstShotTimer = 0;
      burstCooldownTimer = 0;
      shotFlashTimer = 0;
      shotsFired = 0;
      telegraphsEmitted = 0;

      activeCoverPoint = null;
      coverWaitTimer = 0;
      coverReached = false;
      coverCooldownTimer = 0;
      recentHitTimes.length = 0;

      aimBlend = 0;
      crouchBlend = 0;
      flinchPitch = 0;
      flinchRoll = 0;
      deathAge = 0;
      toppleAngle = 0;
      toppleVel = 0;

      if (usingFadeMat) {
        usingFadeMat = false;
        for (let i = 0; i < bodyMeshes.length; i++) {
          bodyMeshes[i].mesh.material = bodyMeshes[i].origMat;
          bodyMeshes[i].mesh.castShadow = bodyMeshes[i].castsShadow;
        }
      }
      fadeMat.opacity = 1.0;
      visorMat.emissiveIntensity = 1.15;
      glintSprite.visible = false;
      glintMat.opacity = 0;
      group.visible = active;

      topplePivot.rotation.set(0, 0, 0);
      topplePivot.position.set(0, 0, 0);
      bodyPivot.position.set(0, 0.92, 0);
      bodyPivot.rotation.set(0, 0, 0);
      leftLegMesh.rotation.set(0, 0, 0);
      rightLegMesh.rotation.set(0, 0, 0);
      weaponPivot.rotation.set(0.42, 0, 0);
      weaponPivot.position.set(weaponHomeX, 0.28, 0.1);
      group.position.copy(pos);
      group.rotation.y = yaw;
      group.updateMatrixWorld(true);
    }

    function getWorldAimPoint(out = new THREE.Vector3(), head = false) {
      const crouchDrop = crouchBlend * 0.34;
      const yOff = head ? 1.6 - crouchDrop : 1.08 - crouchDrop * 0.5;
      return out.set(pos.x, pos.y + yOff, pos.z);
    }

    function setActive(nextActive) {
      active = Boolean(nextActive);
      group.visible = active && !(state === ENEMY_STATES.DEAD && deathAge >= ENEMY_TUNING.corpseHoldDuration + ENEMY_TUNING.corpseFadeDuration);
      if (!active) {
        glintSprite.visible = false;
        glintMat.opacity = 0;
      }
      return active;
    }

    function alertToward(targetPos) {
      if (!active || state === ENEMY_STATES.DEAD || !targetPos) return;
      lastKnownPos.set(targetPos.x, targetPos.y ?? 0, targetPos.z);
      memoryTimer = ENEMY_TUNING.memoryDuration * 1.5;
      if (state === ENEMY_STATES.IDLE) {
        enterState(ENEMY_STATES.CHASE);
      }
    }

    function getState() {
      const crouchDrop = crouchBlend * 0.34;
      return {
        id: spec.id,
        groupId,
        active,
        timeline: spec.timeline,
        timelineLabel: spec.timeline === 1 ? 'NOW' : 'THEN',
        state,
        health,
        maxHealth: ENEMY_TUNING.maxHealth,
        position: {
          x: Number(pos.x.toFixed(3)),
          y: Number(pos.y.toFixed(3)),
          z: Number(pos.z.toFixed(3)),
        },
        aimPoint: {
          x: Number(pos.x.toFixed(3)),
          y: Number((pos.y + 1.08 - crouchDrop * 0.5).toFixed(3)),
          z: Number(pos.z.toFixed(3)),
        },
        headAimPoint: {
          x: Number(pos.x.toFixed(3)),
          y: Number((pos.y + 1.6 - crouchDrop).toFixed(3)),
          z: Number(pos.z.toFixed(3)),
        },
        yaw: Number(yaw.toFixed(4)),
        hasLineOfSight,
        attackPhase,
        telegraphActive: state === ENEMY_STATES.ATTACK && attackPhase === 'telegraph',
        telegraphRemaining: Number(Math.max(0, telegraphTimer).toFixed(3)),
        telegraphsEmitted,
        shotsFired,
        visible: group.visible,
      };
    }

    const entity = {
      id: spec.id,
      groupId,
      kind: 'enemy',
      timeline: spec.timeline,
      layer,
      group,
      pos,
      glintSprite,
      glintMat,

      get active() {
        return active;
      },
      get state() {
        return state;
      },
      get health() {
        return health;
      },
      get shotsFired() {
        return shotsFired;
      },
      get telegraphsEmitted() {
        return telegraphsEmitted;
      },
      isHittable() {
        return active && state !== ENEMY_STATES.DEAD;
      },
      setActive,
      alertToward,
      getWorldAimPoint,
      raycast,
      hit,
      killImmediate,
      reset,
      tick,
      getState,
    };

    reset();
    return entity;
  }

  for (const spec of specs) {
    enemies.push(buildEnemy(spec, { groupId: spec.groupId ?? 'merrow', active: spec.active !== false }));
  }

  function spawnGroup(groupId, groupSpecs, { active = false } = {}) {
    const created = [];
    for (let i = 0; i < groupSpecs.length; i++) {
      const spec = groupSpecs[i];
      const existing = enemies.find((e) => e.id === spec.id);
      if (existing) {
        existing.setActive(active);
        if (active) existing.reset();
        created.push(existing);
        continue;
      }
      const entity = buildEnemy(spec, { groupId, active });
      enemies.push(entity);
      created.push(entity);
    }
    return created.map((e) => e.getState());
  }

  function activateGroup(groupId, { alertPlayer = false, resetBeforeActivate = true } = {}) {
    const out = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.groupId !== groupId) continue;
      e.setActive(true);
      if (resetBeforeActivate) {
        e.reset();
      }
      if (alertPlayer && player) {
        e.alertToward(player.pos);
      }
      out.push(e.getState());
    }
    return out;
  }

  function deactivateGroup(groupId) {
    let count = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.groupId !== groupId) continue;
      e.setActive(false);
      count += 1;
    }
    return count;
  }

  function resetGroup(groupId, { active = null, alertPlayer = false } = {}) {
    const out = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.groupId !== groupId) continue;
      if (active !== null) {
        e.setActive(Boolean(active));
      }
      e.reset();
      if (alertPlayer && e.active && player) {
        e.alertToward(player.pos);
      }
      out.push(e.getState());
    }
    return out;
  }

  function getGroup(groupId) {
    return enemies.filter((e) => e.groupId === groupId).map((e) => e.getState());
  }

  function raycast(origin, dir, maxDist = 120, timeline = 0) {
    const activeTl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    let closest = null;
    let closestDist = maxDist;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active || e.timeline !== activeTl || !e.isHittable()) continue;
      const hit = e.raycast(origin, dir, closestDist);
      if (hit && hit.distance < closestDist) {
        closestDist = hit.distance;
        closest = hit;
      }
    }
    return closest;
  }

  function tick(dt, activeTimeline = 0) {
    if (dt <= 0) return;
    const tl = activeTimeline === 1 || activeTimeline === 'NOW' ? 1 : 0;
    for (let i = 0; i < enemies.length; i++) {
      if (!enemies[i].active) continue;
      enemies[i].tick(dt, tl);
    }
  }

  function killAll() {
    let killedCount = 0;
    for (let i = 0; i < enemies.length; i++) {
      if (!enemies[i].active) continue;
      if (enemies[i].killImmediate()) {
        killedCount += 1;
      }
    }
    return { killedCount, enemies: getList() };
  }

  function resetAll() {
    for (let i = 0; i < enemies.length; i++) {
      if (!enemies[i].active) continue;
      enemies[i].reset();
    }
  }

  /**
   * Reveals the transparent fade warmup mesh and one muzzle glint sprite in front
   * of the camera during startup shader warmup so runtime combat & death fades
   * compile zero new shaders.
   */
  function setWarmupVisible(visible, warmCam = null) {
    if (visible) {
      if (warmCam) {
        warmCam.updateMatrixWorld(true);
        warmCam.getWorldPosition(_vecA);
        warmCam.getWorldDirection(_vecB);
        warmupFadeMesh.position.copy(_vecA).addScaledVector(_vecB, 2.5);
        warmupGlintSprite.position.copy(_vecA).addScaledVector(_vecB, 2.6);
      } else {
        warmupFadeMesh.position.set(0, 1.5, -2.5);
        warmupGlintSprite.position.set(0, 1.5, -2.6);
      }
      warmupFadeMesh.visible = true;
      warmupGlintSprite.visible = true;
    } else {
      warmupFadeMesh.visible = false;
      warmupGlintSprite.visible = false;
      for (let i = 0; i < enemies.length; i++) {
        enemies[i].glintSprite.visible = false;
        enemies[i].glintMat.opacity = 0;
      }
    }
  }

  function getList({ includeInactive = false } = {}) {
    return enemies
      .filter((e) => includeInactive || e.active)
      .map((e) => e.getState());
  }

  function dispose() {
    scene.remove(root);
    for (const g of ownedGeometries) g.dispose();
    for (const m of ownedMaterials) m.dispose();
    glintTex.dispose();
    enemies.length = 0;
  }

  return {
    root,
    enemies,
    spawnGroup,
    activateGroup,
    deactivateGroup,
    resetGroup,
    getGroup,
    raycast,
    tick,
    killAll,
    resetAll,
    setWarmupVisible,
    getList,
    dispose,
  };
}
