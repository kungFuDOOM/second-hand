import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinnedHierarchy } from 'three/addons/utils/SkeletonUtils.js';
import { clamp, damp, lerp } from '../core/math.js';
import { ENEMY_FIRE_TUNING, enemyHitChance } from './enemyAccuracy.js';
import { createSoldierCrouch, findSoldierMesh } from './soldierModel.js';
import { createSoldierTextures } from './soldierGear.js';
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

  // Movement & range
  patrolSpeed: 1.75,
  chaseSpeed: 3.85,
  coverSpeed: 4.35,
  preferredRangeMin: 9.0,
  preferredRangeMax: 16.0,
  turnRate: 9.0,

  // Reaction, telegraph, burst cadence, round damage and hit chance (see enemyAccuracy.js)
  ...ENEMY_FIRE_TUNING,

  // Tracer spread (shrinks as enemy maintains continuous sight)
  aimSpreadMaxRad: 0.075,
  aimSpreadMinRad: 0.02,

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
 * Local-space hit volumes (enemy local +Z forward, feet at y = 0), fitted to the soldier model:
 * helmet + visor span y 1.44..1.81, z -0.02..0.25; torso and legs y 0.0..1.56, z -0.08..0.21.
 */
const HIT_VOLUMES = Object.freeze({
  head: Object.freeze({ hx: 0.19, hy: 0.2, hz: 0.2, cy: 1.6, cz: 0.06 }),
  body: Object.freeze({ hx: 0.28, hy: 0.66, hz: 0.22, cy: 0.72, cz: 0.04 }),
});

/**
 * Faction tints for the soldier model's four material slots (shared per variant).
 * ASF troopers: cold dark grey blue with a pale visor. Salvage crew: worn olive and rust browns.
 */
const FACTION_PALETTES = Object.freeze({
  asf: Object.freeze({
    body: { color: '#3c4553', roughness: 0.78, metalness: 0.08, normalScale: 0.7 },
    gear: { color: '#1c2128', roughness: 0.6, metalness: 0.3, normalScale: 0.5 },
    skin: { color: '#b48a6c', roughness: 0.68, metalness: 0.0 },
    visor: { color: '#06090c', roughness: 0.05, metalness: 0.92, emissive: '#5fa9cf', emissiveIntensity: 0.35, envMapIntensity: 1.6 },
    fade: '#3c4553',
    gear3d: 'trooper',
  }),
  // Commander Voss: ink black coat uniform, bare face under the peaked cap.
  voss: Object.freeze({
    body: { color: '#17181d', roughness: 0.7, metalness: 0.1, normalScale: 0.6 },
    gear: { color: '#0b0b0e', roughness: 0.5, metalness: 0.35, normalScale: 0.4 },
    skin: { color: '#26262c', roughness: 0.55, metalness: 0.05 }, // gloves and high collar
    visor: { color: '#c09b82', roughness: 0.66, metalness: 0.0 },
    fade: '#17181d',
    gear3d: 'voss',
  }),
  salvage: Object.freeze({
    body: { color: '#5b5a38', roughness: 0.86, metalness: 0.06, normalScale: 0.8 },
    gear: { color: '#46301f', roughness: 0.8, metalness: 0.16, normalScale: 0.6 },
    skin: { color: '#a97f60', roughness: 0.7, metalness: 0.0 },
    visor: { color: '#4a3220', roughness: 0.3, metalness: 0.2, emissive: '#ff9f43', emissiveIntensity: 0.35 },
    fade: '#5b5a38',
    gear3d: null,
  }),
  // Merrow Watch (intro allies): worn blue grey, orange armbands, no Sealing Force armor or mark.
  watch: Object.freeze({
    body: { color: '#667686', roughness: 0.88, metalness: 0.04, normalScale: 0.9 },
    gear: { color: '#46525c', roughness: 0.78, metalness: 0.14, normalScale: 0.6 },
    skin: { color: '#a97f60', roughness: 0.7, metalness: 0.0 },
    visor: { color: '#b48a6c', roughness: 0.68, metalness: 0.0 },
    fade: '#667686',
    gear3d: null,
    band: { bone: 'UpperArmL', color: '#ff7a1c', emissive: 0.45 },
  }),
  // Holt in the stasis pod: bare head, dark undersuit, Escapement on the left wrist.
  holt: Object.freeze({
    body: { color: '#2a3138', roughness: 0.6, metalness: 0.1, normalScale: 0.5 },
    gear: { color: '#171b20', roughness: 0.55, metalness: 0.2, normalScale: 0.4 },
    skin: { color: '#b48a6c', roughness: 0.66, metalness: 0.0 },
    visor: { color: '#b48a6c', roughness: 0.66, metalness: 0.0 },
    fade: '#2a3138',
    gear3d: null,
    band: { bone: 'LowerArmL', color: '#46d8d2', emissive: 1.4 },
  }),
});

const factionKey = (variant) => (FACTION_PALETTES[variant] ? variant : 'salvage');

// Animation clip timing.
const ANIM_FADE = 0.2;
const ANIM_FADE_FAST = 0.1;
const SHOOT_TIME_SCALE = 2.4; // 0.67 s clip -> kick peak lands inside the 0.12 s shot interval
const HIT_TIME_SCALE = 1.35;
const WALK_CLIP_SPEED = 1.6; // m/s the Walk cycle reads natural at
const RUN_CLIP_SPEED = 4.0;
const ANIM_FAR_DISTANCE = 30.0; // beyond this the mixer ticks at ~15 Hz
const ANIM_FAR_STEP = 1 / 15;
const COVER_CROUCH_DROP = 0.34;

// State -> clip mapping uses these authored clips (shared AnimationClips, one action set per enemy).
const SOLDIER_LOOP_CLIPS = Object.freeze([
  'Idle_Gun',
  'Idle_Gun_Pointing',
  'Walk',
  'Run',
  'Run_Shoot',
  'Run_Back',
  'Run_Left',
  'Run_Right',
]);
const SOLDIER_ONE_SHOT_CLIPS = Object.freeze(['Idle_Gun_Shoot', 'HitRecieve', 'HitRecieve_2', 'Death']);

// Sidearm muzzle in weapon-mount space (+Z down the barrel).
const SIDEARM_MUZZLE = Object.freeze({ x: 0, y: 0.06, z: 0.32 });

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
 * Exact ray vs axis-aligned box test in enemy local space (centered at (0, cy, cz)).
 */
function intersectLocalBox(ox, oy, oz, dx, dy, dz, hx, hy, hz, cy, maxDist, cz = 0) {
  const minX = -hx;
  const maxX = hx;
  const minY = cy - hy;
  const maxY = cy + hy;
  const minZ = cz - hz;
  const maxZ = cz + hz;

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

function prepColoredGeometry(geom, hexColor) {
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
}

function mergePrimitiveParts(parts) {
  const prepped = parts.map(([g, hex]) => prepColoredGeometry(g, hex));
  const merged = mergeGeometries(prepped, false);
  for (const [g] of parts) g.dispose();
  for (let i = 0; i < prepped.length; i++) {
    if (prepped[i] !== parts[i][0]) prepped[i].dispose();
  }
  return merged;
}

/**
 * Compact sidearm carried in the soldier model's right hand (one shared geometry for all enemies).
 * Origin at the grip, barrel down +Z, muzzle at SIDEARM_MUZZLE.
 */
function createSidearmGeometry() {
  return mergePrimitiveParts([
    [new THREE.BoxGeometry(0.05, 0.075, 0.28).translate(0, 0.05, 0.07), null],
    [
      new THREE.CylinderGeometry(0.013, 0.013, 0.1, 8)
        .rotateX(Math.PI * 0.5)
        .translate(0, SIDEARM_MUZZLE.y, SIDEARM_MUZZLE.z - 0.05),
      null,
    ],
    [new THREE.BoxGeometry(0.035, 0.1, 0.045).rotateX(-0.25).translate(0, -0.025, 0.0), null],
    [new THREE.BoxGeometry(0.03, 0.13, 0.04).translate(0, -0.04, 0.12), null],
    [new THREE.BoxGeometry(0.035, 0.05, 0.12).translate(0, 0.045, -0.13), null],
    [new THREE.BoxGeometry(0.02, 0.02, 0.05).translate(0, 0.098, 0.02), null],
  ]);
}

/**
 * Fallback primitive soldier geometries, used only when enemy_soldier.glb fails to load.
 * Local forward is +Z, feet sit at y = 0.
 */
function createFallbackSoldierGeometries() {
  // Single merged vertex-colored upper body: fatigues torso + tactical chest rig + helmet/head.
  const buildBodyGeom = (fatiguesHex) =>
    mergePrimitiveParts([
      [new THREE.BoxGeometry(0.42, 0.54, 0.24).translate(0, 0.27, 0), fatiguesHex],
      [new THREE.BoxGeometry(0.38, 0.14, 0.22).translate(0, 0.01, 0), fatiguesHex],
      [new THREE.CylinderGeometry(0.075, 0.085, 0.12, 8).translate(0, 0.56, 0), '#35312e'],
      [new THREE.BoxGeometry(0.46, 0.36, 0.29).translate(0, 0.31, 0.01), '#2d343c'],
      [new THREE.BoxGeometry(0.14, 0.16, 0.24).translate(-0.26, 0.44, 0.0), '#2d343c'],
      [new THREE.BoxGeometry(0.14, 0.16, 0.24).translate(0.26, 0.44, 0.0), '#2d343c'],
      [new THREE.BoxGeometry(0.32, 0.30, 0.12).translate(0, 0.32, -0.17), '#282f36'],
      [new THREE.BoxGeometry(0.22, 0.22, 0.23).translate(0, 0.67, 0.0), '#3a342f'],
      [new THREE.BoxGeometry(0.28, 0.16, 0.30).translate(0, 0.77, -0.01), '#3e464f'],
      [new THREE.BoxGeometry(0.26, 0.05, 0.09).translate(0, 0.74, 0.15), '#343c44'],
    ]);

  const bodySalvageGeom = buildBodyGeom('#5f4d3d');
  const bodyAsfGeom = buildBodyGeom('#4a5a70');
  const visorGeom = new THREE.BoxGeometry(0.21, 0.048, 0.04).translate(0, 0.695, 0.125);

  // Single leg (thigh + shin + boot, pivoted at hip y = 0.90).
  const legGeom = mergePrimitiveParts([
    [new THREE.BoxGeometry(0.155, 0.44, 0.17).translate(0, -0.22, 0), null],
    [new THREE.BoxGeometry(0.135, 0.36, 0.15).translate(0, -0.66, -0.01), null],
    [new THREE.BoxGeometry(0.16, 0.12, 0.26).translate(0, -0.84, 0.05), null],
  ]);

  // Arms + carbine (pivoted at shoulder, barrel aiming down +Z).
  const rifleArmsGeom = mergePrimitiveParts([
    [new THREE.BoxGeometry(0.11, 0.11, 0.34).translate(-0.04, -0.03, 0.12), null],
    [new THREE.BoxGeometry(0.10, 0.10, 0.36).translate(0.22, -0.06, 0.24), null],
    [new THREE.BoxGeometry(0.07, 0.11, 0.44).translate(0, 0.02, 0.26), null],
    [
      new THREE.CylinderGeometry(0.02, 0.02, 0.32, 8)
        .rotateX(Math.PI * 0.5)
        .translate(0, 0.035, 0.60),
      null,
    ],
  ]);

  return { bodySalvageGeom, bodyAsfGeom, visorGeom, legGeom, rifleArmsGeom };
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
  soldierAsset = null,
  quality = 'High',
}) {
  const root = new THREE.Group();
  root.name = 'merrow-enemies';
  scene.add(root);

  const glintTex = createMuzzleGlintTexture();
  const ownedMaterials = [];
  const ownedGeometries = [];

  // Shared gunmetal for the sidearm (skinned soldiers) and the fallback carbine.
  const weaponMat = new THREE.MeshStandardMaterial({
    color: '#20262c',
    roughness: 0.45,
    metalness: 0.72,
  });
  ownedMaterials.push(weaponMat);

  // Pre-warmable transparent fade material prototype (cloned per enemy so death fade never recompiles shaders).
  const fadePrototypeMat = new THREE.MeshStandardMaterial({
    color: '#4a433d',
    roughness: 0.84,
    metalness: 0.14,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
  });
  ownedMaterials.push(fadePrototypeMat);

  // Tiny hidden warmup mesh + glint sprite to guarantee death-fade and telegraph-glint shaders
  // compile during boot warmup regardless of enemy positions.
  const warmupFadeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), fadePrototypeMat);
  warmupFadeMesh.name = 'enemy-fade-warmup';
  warmupFadeMesh.layers.set(LAYER_SHARED);
  warmupFadeMesh.visible = false;
  root.add(warmupFadeMesh);
  ownedGeometries.push(warmupFadeMesh.geometry);

  const warmupGlintMat = new THREE.SpriteMaterial({
    map: glintTex,
    color: new THREE.Color(3.0, 2.0, 0.95),
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    toneMapped: false,
  });
  ownedMaterials.push(warmupGlintMat);
  const warmupGlintSprite = new THREE.Sprite(warmupGlintMat);
  warmupGlintSprite.name = 'enemy-glint-warmup';
  warmupGlintSprite.layers.set(LAYER_SHARED);
  warmupGlintSprite.scale.set(0.24, 0.24, 1);
  warmupGlintSprite.visible = false;
  root.add(warmupGlintSprite);

  const enemies = [];

  function setObjectLayer(obj, layer) {
    obj.traverse((child) => {
      child.layers.set(layer);
    });
  }

  // ---------------------------------------------------------------------------
  // Skinned soldier resources (enemy_soldier.glb), shared by every enemy.
  // ---------------------------------------------------------------------------
  const sidearmGeom = soldierAsset ? createSidearmGeometry() : null;
  if (sidearmGeom) ownedGeometries.push(sidearmGeom);

  // Quality tier: Low drops the detail maps and the extra armor pieces (smaller gear geometry).
  let lowTier = quality === 'Low';
  const soldierTex = soldierAsset ? createSoldierTextures() : null;
  const plateMats = { high: null, low: null };
  function getPlateMaterial() {
    const tierKey = lowTier ? 'low' : 'high';
    if (plateMats[tierKey]) return plateMats[tierKey];
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.6,
      metalness: 0.32,
    });
    if (!lowTier) {
      mat.map = soldierTex.atlas;
      soldierTex.plateNormal.channel = 1;
      soldierTex.plateRough.channel = 1;
      mat.normalMap = soldierTex.plateNormal;
      mat.normalScale.set(0.45, 0.45);
      mat.roughnessMap = soldierTex.plateRough;
    }
    mat.name = `enemy-gear-plate-${tierKey}`;
    plateMats[tierKey] = mat;
    ownedMaterials.push(mat);
    return mat;
  }

  const factionMaterials = new Map();
  function getFactionMaterials(variant) {
    const key = factionKey(variant);
    const mapKey = `${key}:${lowTier ? 'low' : 'high'}`;
    let entry = factionMaterials.get(mapKey);
    if (entry) return entry;
    const palette = FACTION_PALETTES[key];
    const bySlot = {};
    for (const slot of ['body', 'gear', 'skin', 'visor']) {
      const p = palette[slot];
      const mat = new THREE.MeshStandardMaterial({
        color: p.color,
        roughness: p.roughness,
        metalness: p.metalness,
      });
      if (p.emissive) {
        mat.emissive.set(p.emissive);
        mat.emissiveIntensity = p.emissiveIntensity;
      }
      if (p.envMapIntensity) mat.envMapIntensity = p.envMapIntensity;
      if (!lowTier && (slot === 'body' || slot === 'gear')) {
        // Fabric weave micro normal (UVs are bind-pose metres).
        mat.normalMap = soldierTex.weaveNormal;
        mat.normalScale.set(p.normalScale, p.normalScale);
      }
      mat.name = `enemy-${mapKey}-${slot}`;
      bySlot[slot] = mat;
      ownedMaterials.push(mat);
    }
    entry = {
      key,
      list: soldierAsset ? soldierAsset.slots.map((slot) => bySlot[slot]) : [],
      fadeColor: palette.fade,
      gearKind: palette.gear3d,
    };
    factionMaterials.set(mapKey, entry);
    return entry;
  }

  /**
   * Skinned soldier visual: SkeletonUtils clone of the shared template, faction materials,
   * sidearm in the right hand, and one AnimationMixer mapping AI state to authored clips.
   */
  /**
   * Shared soldier clone (faction materials, armor kit, sidearm in the right hand), used by
   * enemies and cutscene actors. `rig.setVariant` swaps faction look; `rigs` lets a quality
   * change re-skin every live soldier.
   */
  const rigs = new Set();
  const bandGeom = new THREE.CylinderGeometry(0.083, 0.083, 0.085, 16, 1, true);
  ownedGeometries.push(bandGeom);
  const bandMats = new Map();
  function getBand(model, key) {
    const spec = FACTION_PALETTES[key].band;
    const bone = model.getObjectByName(spec.bone);
    if (!bone) return null;
    let mat = bandMats.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.7, side: THREE.DoubleSide });
      mat.emissive.set(spec.color);
      mat.emissiveIntensity = spec.emissive;
      bandMats.set(key, mat);
      ownedMaterials.push(mat);
    }
    const band = new THREE.Mesh(bandGeom, mat);
    model.updateMatrixWorld(true);
    band.scale.setScalar(1 / bone.getWorldScale(new THREE.Vector3()).x);
    const child = bone.children.find((c) => c.isBone);
    if (child) band.position.copy(child.position).multiplyScalar(0.55);
    bone.add(band);
    return band;
  }
  const headGeom = new THREE.SphereGeometry(1, 24, 18);
  ownedGeometries.push(headGeom);
  let headMats = null;
  /** A bare head (face, cropped hair, closed eyes) on the neck, for the pod shot. */
  function buildBareHead(model) {
    if (!headMats) {
      headMats = ['#b48a6c', '#2a1c12', '#5a3a2c'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.72 }));
      ownedMaterials.push(...headMats);
    }
    const neck = model.getObjectByName('Neck');
    if (!neck) return null;
    model.updateMatrixWorld(true);
    const g = new THREE.Group();
    const part = (mat, sx, sy, sz, x, y, z) => {
      const m = new THREE.Mesh(headGeom, headMats[mat]);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      g.add(m);
    };
    part(0, 0.105, 0.135, 0.115, 0, 0.13, 0.01); // skull and face
    part(0, 0.055, 0.09, 0.055, 0, 0.02, 0); // neck
    part(1, 0.112, 0.09, 0.122, 0, 0.19, -0.012); // cropped hair
    part(0, 0.018, 0.035, 0.028, 0, 0.115, 0.122); // nose
    for (const s of [-1, 1]) part(2, 0.024, 0.006, 0.01, s * 0.04, 0.142, 0.118); // closed eyes
    // Keep the head upright in model space whatever the bone axes are.
    const q = neck.getWorldQuaternion(new THREE.Quaternion()).invert();
    g.quaternion.copy(q.multiply(model.getWorldQuaternion(new THREE.Quaternion())));
    g.scale.setScalar(1 / neck.getWorldScale(new THREE.Vector3()).x);
    neck.add(g);
    return g;
  }

  function cloneSoldierRig(id, variant) {
    const model = cloneSkinnedHierarchy(soldierAsset.template);
    model.name = `${id}-soldier`;
    const mesh = findSoldierMesh(model);
    mesh.name = `${id}-soldier-mesh`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // One skinned armor mesh per soldier, sharing the main skeleton (rigid pieces + Voss coat).
    const gear = new THREE.SkinnedMesh(
      soldierAsset.gearKit.trooper.high,
      getPlateMaterial()
    );
    gear.name = `${id}-gear`;
    gear.position.copy(mesh.position);
    gear.quaternion.copy(mesh.quaternion);
    gear.scale.copy(mesh.scale);
    mesh.parent.add(gear);
    gear.updateMatrixWorld(true);
    gear.bind(mesh.skeleton, mesh.bindMatrix);
    gear.boundingSphere = mesh.boundingSphere;
    gear.castShadow = true;
    gear.receiveShadow = true;

    const mount = model.getObjectByName('enemy-weapon-mount');
    const gunMesh = new THREE.Mesh(sidearmGeom, weaponMat);
    gunMesh.name = `${id}-sidearm`;
    gunMesh.castShadow = false;
    gunMesh.receiveShadow = true;
    mount.add(gunMesh);

    const rig = {
      model,
      mesh,
      gear,
      mount,
      gunMesh,
      faction: null,
      variant: null,
      bands: {},
      head: null,
      helmet: model.getObjectByName('Head'),
      setVariant(next) {
        const faction = getFactionMaterials(next);
        rig.faction = faction;
        rig.variant = faction.key;
        gunMesh.visible = faction.key !== 'holt';
        for (const [k, b] of Object.entries(rig.bands)) b.visible = k === faction.key;
        if (FACTION_PALETTES[faction.key].band && !rig.bands[faction.key]) {
          const band = getBand(model, faction.key);
          if (band) rig.bands[faction.key] = band;
        }
        mesh.material = faction.list;
        const bare = faction.key === 'holt';
        if (bare && !rig.head) rig.head = buildBareHead(model);
        if (rig.head) rig.head.visible = bare;
        rig.helmet?.scale.setScalar(bare ? 0.001 : 1);
        if (faction.gearKind) {
          gear.geometry = soldierAsset.gearKit[faction.gearKind][lowTier ? 'low' : 'high'];
          gear.material = getPlateMaterial();
          gear.visible = true;
        } else {
          gear.visible = false;
        }
      },
      /** Applies the current quality tier to materials and armor geometry. */
      refresh() {
        rig.setVariant(rig.variant);
      },
    };
    rig.setVariant(variant);
    rigs.add(rig);
    return rig;
  }

  function setQuality(tier) {
    const next = tier === 'Low';
    if (next === lowTier) return;
    lowTier = next;
    for (const rig of rigs) rig.refresh();
  }

  // Hidden skinned instances revealed only during boot warmup: one opaque (shadow + AO + forward
  // skinned programs) and one with the death-fade material (transparent skinned program).
  const warmupSoldiers = [];
  if (soldierAsset) {
    const opaque = cloneSoldierRig('enemy-warmup', 'asf').model;
    opaque.name = 'enemy-soldier-warmup';
    const faded = cloneSoldierRig('enemy-fade-warmup', 'asf');
    faded.model.name = 'enemy-soldier-fade-warmup';
    for (const m of [faded.mesh, faded.gear]) {
      m.material = fadePrototypeMat;
      m.castShadow = false;
    }
    for (const w of [opaque, faded.model]) {
      setObjectLayer(w, LAYER_SHARED);
      w.visible = false;
      root.add(w);
      warmupSoldiers.push(w);
    }
  }

  function createSkinnedVisual(spec) {
    const rig = cloneSoldierRig(spec.id, spec.variant);
    const { faction, model, mesh, mount, gunMesh } = rig;

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(SIDEARM_MUZZLE.x, SIDEARM_MUZZLE.y, SIDEARM_MUZZLE.z);
    mount.add(muzzleAnchor);

    const fadeMat = fadePrototypeMat.clone();
    fadeMat.color.set(faction.fadeColor);
    ownedMaterials.push(fadeMat);

    // Procedural cover crouch (no crouch clip ships with the model).
    const crouch = createSoldierCrouch(model, soldierAsset.rig);

    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    for (const name of SOLDIER_LOOP_CLIPS) {
      actions[name] = mixer.clipAction(soldierAsset.clips.get(name));
    }
    for (const name of SOLDIER_ONE_SHOT_CLIPS) {
      const action = mixer.clipAction(soldierAsset.clips.get(name));
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      actions[name] = action;
    }

    let current = null;
    let currentName = '';
    let hitTimer = 0;
    let shootHold = 0; // keeps the shoot clip playing after the last burst shot of a standing soldier
    let shotPending = false;
    let hitPending = false;
    let deathStarted = false;
    let deathSettled = false;
    let animAccum = 0;
    let crouchVisual = 0;

    function play(name, fade, { restart = false, timeScale = 1 } = {}) {
      const next = actions[name];
      if (!next) return;
      if (current === next) {
        if (restart) next.reset().play();
        next.setEffectiveTimeScale(timeScale);
        return;
      }
      next.reset();
      next.setEffectiveTimeScale(timeScale);
      next.setEffectiveWeight(1);
      next.play();
      if (current) {
        if (fade > 0) {
          next.fadeIn(fade);
          current.fadeOut(fade);
        } else {
          current.stop();
        }
      }
      current = next;
      currentName = name;
    }

    function chooseBase(ctx) {
      const moving = ctx.speed > 0.45;
      const runScale = clamp(ctx.speed / RUN_CLIP_SPEED, 0.7, 1.3);
      switch (ctx.state) {
        case ENEMY_STATES.IDLE:
          return moving
            ? ['Walk', clamp(ctx.speed / WALK_CLIP_SPEED, 0.6, 1.4)]
            : ['Idle_Gun', 1];
        case ENEMY_STATES.ALERT:
          return ['Idle_Gun', 1];
        case ENEMY_STATES.CHASE:
        case ENEMY_STATES.COVER:
          return moving ? ['Run', runScale] : ['Idle_Gun', 1];
        case ENEMY_STATES.ATTACK: {
          if (moving) {
            // Strafing / backing off between bursts uses the directional runs.
            if (ctx.attackPhase === 'cooldown') {
              const lateral = Math.abs(ctx.rightSpeed) > Math.abs(ctx.fwdSpeed);
              if (lateral) return [ctx.rightSpeed > 0 ? 'Run_Right' : 'Run_Left', runScale];
              if (ctx.fwdSpeed < 0) return ['Run_Back', runScale];
            }
            return ['Run_Shoot', runScale];
          }
          if (ctx.attackPhase === 'burst') return ['Idle_Gun_Shoot', SHOOT_TIME_SCALE];
          return ['Idle_Gun_Pointing', 1];
        }
        default:
          return ['Idle_Gun', 1];
      }
    }

    function update(dt, ctx) {
      if (!ctx.animate) return;
      animAccum += dt;
      if (ctx.far && animAccum < ANIM_FAR_STEP) return;
      const step = animAccum;
      animAccum = 0;

      if (ctx.state === ENEMY_STATES.DEAD) {
        if (!deathStarted) {
          deathStarted = true;
          shootHold = 0;
          const dying = ctx.deathAge < 0.2;
          play('Death', dying ? ANIM_FADE_FAST : 0);
          // A body killed while unseen (other timeline) is already down when first shown.
          if (!dying) actions.Death.time = Math.min(ctx.deathAge, actions.Death.getClip().duration);
        }
        crouchVisual = damp(crouchVisual, 0, 10, step);
        if (deathSettled && crouch.applied <= 0) return;
        crouch.undo();
        mixer.update(step);
        crouch.apply(crouchVisual * COVER_CROUCH_DROP);
        if (actions.Death.time >= actions.Death.getClip().duration - 1e-3 && crouchVisual < 1e-3) {
          deathSettled = true;
        }
        return;
      }

      crouchVisual = ctx.crouch;
      shootHold = Math.max(0, shootHold - step);
      if (shotPending) {
        shotPending = false;
        hitPending = false;
        hitTimer = 0;
        if (ctx.speed <= 0.45) {
          play('Idle_Gun_Shoot', ANIM_FADE_FAST, { restart: true, timeScale: SHOOT_TIME_SCALE });
          // The burst can end on this very tick (attackPhase flips to cooldown), and the base
          // pose would replace the shoot clip before it is ever drawn. Let it play out.
          shootHold = actions.Idle_Gun_Shoot.getClip().duration / SHOOT_TIME_SCALE;
        }
      } else if (hitPending) {
        hitPending = false;
        const name = Math.random() < 0.5 ? 'HitRecieve' : 'HitRecieve_2';
        play(name, ANIM_FADE_FAST, { restart: true, timeScale: HIT_TIME_SCALE });
        hitTimer = (actions[name].getClip().duration / HIT_TIME_SCALE) * 0.85;
        shootHold = 0;
      }

      if (hitTimer > 0) {
        hitTimer = Math.max(0, hitTimer - step);
      } else if (shootHold > 0 && ctx.speed <= 0.45) {
        // Shoot clip still playing out (see above).
      } else {
        const [name, timeScale] = chooseBase(ctx);
        if (name === 'Idle_Gun_Shoot' && currentName !== 'Idle_Gun_Shoot') {
          // Burst started this frame; the shot itself restarts the clip.
          play(name, ANIM_FADE_FAST, { timeScale });
        } else if (name !== 'Idle_Gun_Shoot') {
          play(name, ANIM_FADE, { timeScale });
        }
      }

      crouch.undo();
      mixer.update(step);
      crouch.apply(crouchVisual * COVER_CROUCH_DROP);
    }

    function reset() {
      crouch.undo();
      mixer.stopAllAction();
      current = null;
      currentName = '';
      hitTimer = 0;
      shootHold = 0;
      shotPending = false;
      hitPending = false;
      deathStarted = false;
      deathSettled = false;
      animAccum = 0;
      crouchVisual = 0;
      play('Idle_Gun', 0);
      actions.Idle_Gun.time = Math.random() * actions.Idle_Gun.getClip().duration;
      mixer.update(0);
    }

    function getAnimState() {
      const clip = current ? current.getClip() : null;
      return {
        clip: currentName,
        time: current ? Number(current.time.toFixed(3)) : 0,
        duration: clip ? Number(clip.duration.toFixed(3)) : 0,
        finished: Boolean(
          current && current.loop === THREE.LoopOnce && current.time >= clip.duration - 1e-3
        ),
        crouch: Number(crouch.applied.toFixed(3)),
      };
    }

    return {
      kind: 'skinned',
      root: model,
      weaponParent: mount,
      muzzleAnchor,
      fadeMat,
      fadeTargets: [
        {
          mesh,
          get origMat() {
            return rig.faction.list;
          },
          castsShadow: true,
        },
        {
          mesh: rig.gear,
          get origMat() {
            return getPlateMaterial();
          },
          castsShadow: true,
        },
        { mesh: gunMesh, origMat: weaponMat, castsShadow: false },
      ],
      bones: mesh.skeleton.bones.length,
      update,
      onShot() {
        shotPending = true;
      },
      onHit() {
        hitPending = true;
      },
      reset,
      getAnimState,
      dispose() {
        mixer.stopAllAction();
        mixer.uncacheRoot(model);
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Fallback primitive soldier (only when the GLB failed to load).
  // ---------------------------------------------------------------------------
  let fallback = null;
  function getFallbackResources() {
    if (fallback) return fallback;
    const geoms = createFallbackSoldierGeometries();
    ownedGeometries.push(geoms.bodySalvageGeom, geoms.bodyAsfGeom, geoms.visorGeom, geoms.legGeom, geoms.rifleArmsGeom);
    const bodyColored = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.24,
    });
    const fatigues = {
      asf: new THREE.MeshStandardMaterial({ color: '#3f4c5f', roughness: 0.84, metalness: 0.06 }),
      salvage: new THREE.MeshStandardMaterial({ color: '#5f4d3d', roughness: 0.86, metalness: 0.06 }),
    };
    const visors = {
      asf: new THREE.MeshStandardMaterial({ color: '#8fd4ff', emissive: '#8fd4ff', emissiveIntensity: 1.2, roughness: 0.25, metalness: 0.35 }),
      salvage: new THREE.MeshStandardMaterial({ color: '#ff9f43', emissive: '#ff9f43', emissiveIntensity: 1.2, roughness: 0.25, metalness: 0.35 }),
    };
    ownedMaterials.push(bodyColored, fatigues.asf, fatigues.salvage, visors.asf, visors.salvage);
    fallback = { geoms, bodyColored, fatigues, visors };
    return fallback;
  }

  function createPrimitiveVisual(spec) {
    const res = getFallbackResources();
    const key = factionKey(spec.variant);

    const topplePivot = new THREE.Group();
    topplePivot.name = `${spec.id}-topple`;
    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.92;
    topplePivot.add(bodyPivot);

    const bodyMesh = new THREE.Mesh(key === 'asf' ? res.geoms.bodyAsfGeom : res.geoms.bodySalvageGeom, res.bodyColored);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyPivot.add(bodyMesh);
    const visorMesh = new THREE.Mesh(res.geoms.visorGeom, res.visors[key]);
    bodyPivot.add(visorMesh);
    const legs = [0.12, -0.12].map((x) => {
      const leg = new THREE.Mesh(res.geoms.legGeom, res.fatigues[key]);
      leg.position.set(x, -0.02, 0);
      leg.receiveShadow = true;
      bodyPivot.add(leg);
      return leg;
    });
    const weaponPivot = new THREE.Group();
    weaponPivot.position.set(-0.2, 0.34, 0.1);
    bodyPivot.add(weaponPivot);
    const rifleMesh = new THREE.Mesh(res.geoms.rifleArmsGeom, weaponMat);
    rifleMesh.receiveShadow = true;
    weaponPivot.add(rifleMesh);
    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.035, 0.78);
    weaponPivot.add(muzzleAnchor);

    const fadeMat = fadePrototypeMat.clone();
    ownedMaterials.push(fadeMat);

    let aimBlend = 0;
    let toppleAngle = 0;
    let toppleVel = 0;

    function update(dt, ctx) {
      if (ctx.state === ENEMY_STATES.DEAD) {
        if (toppleAngle < Math.PI * 0.49) {
          toppleVel += 12.5 * dt;
          toppleAngle = Math.min(Math.PI * 0.49, toppleAngle + toppleVel * dt);
        }
        topplePivot.rotation.x = -toppleAngle;
        topplePivot.position.y = Math.sin(toppleAngle) * 0.14;
        return;
      }
      const targetAim = ctx.state === ENEMY_STATES.ATTACK ? 1 : ctx.state === ENEMY_STATES.IDLE ? 0 : 0.5;
      aimBlend = damp(aimBlend, targetAim, 12, dt);
      bodyPivot.position.y = 0.92 - ctx.crouch * COVER_CROUCH_DROP;
      weaponPivot.rotation.x = lerp(0.42, 0.0, aimBlend);
    }

    function reset() {
      aimBlend = 0;
      toppleAngle = 0;
      toppleVel = 2.6;
      topplePivot.rotation.set(0, 0, 0);
      topplePivot.position.set(0, 0, 0);
      bodyPivot.position.y = 0.92;
      weaponPivot.rotation.set(0.42, 0, 0);
    }

    return {
      kind: 'primitive',
      root: topplePivot,
      weaponParent: weaponPivot,
      muzzleAnchor,
      fadeMat,
      fadeTargets: [bodyMesh, visorMesh, legs[0], legs[1], rifleMesh].map((m) => ({
        mesh: m,
        origMat: m.material,
        castsShadow: m.castShadow,
      })),
      bones: 0,
      update,
      onShot() {},
      onHit() {},
      reset,
      getAnimState() {
        return { clip: '', time: 0, duration: 0, finished: false, crouch: 0 };
      },
      dispose() {},
    };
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

    // Warm muzzle glint sprite (brightens during the attack telegraph windup).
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

    const visual = soldierAsset ? createSkinnedVisual(spec) : createPrimitiveVisual(spec);
    group.add(visual.root);
    const { muzzleAnchor, fadeMat } = visual;
    const bodyMeshes = visual.fadeTargets;

    const glintSprite = new THREE.Sprite(glintMat);
    glintSprite.name = `${spec.id}-muzzle-glint`;
    glintSprite.position.copy(muzzleAnchor.position);
    glintSprite.position.z += 0.02;
    glintSprite.scale.set(0.18, 0.18, 1);
    glintSprite.visible = false;
    visual.weaponParent.add(glintSprite);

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

    // Presentation state (clips drive the body; these feed hit volumes, death fade and the mixer).
    let crouchBlend = 0;
    let deathAge = 0;
    let usingFadeMat = false;
    const lastShotOrigin = new THREE.Vector3(spec.x, spec.y, spec.z);
    let lastActiveTimeline = spec.timeline;
    const animCtx = {
      state,
      attackPhase,
      speed: 0,
      fwdSpeed: 0,
      rightSpeed: 0,
      crouch: 0,
      deathAge: 0,
      animate: true,
      far: false,
    };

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
        // Walled-in groups opt out of cover on the far side of their walls, which they can never reach.
        if (
          spec.coverInBounds &&
          (cp.x < spec.bounds.minX || cp.x > spec.bounds.maxX || cp.z < spec.bounds.minZ || cp.z > spec.bounds.maxZ)
        ) {
          continue;
        }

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
      if (state === ENEMY_STATES.DEAD || state === ENEMY_STATES.COVER || coverCooldownTimer > 0) {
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
      lastShotOrigin.copy(muzzlePos);
      const targetEyeY = player.pos.y + (player.targetEyeHeight || PLAYER_TUNING.standEyeHeight) * 0.82;
      _vecA.set(player.pos.x, targetEyeY, player.pos.z);

      _rayDir.subVectors(_vecA, muzzlePos);
      const distToPlayer = _rayDir.length();
      if (distToPlayer < 0.2) return;
      _rayDir.divideScalar(distToPlayer);

      // Compute dynamic hit probability (drops with distance, player movement speed, and sliding).
      const hitChance = enemyHitChance({
        distance: distToPlayer,
        sightSeconds: sightDuration,
        speedRatio: (player.horizSpeed || 0) / PLAYER_TUNING.sprintSpeed,
        sliding: player.sliding,
      });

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
      visual.onShot();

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

    function fillAnimContext(dt) {
      animCtx.state = state;
      animCtx.attackPhase = attackPhase;
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      animCtx.speed = Math.hypot(vel.x, vel.z);
      animCtx.fwdSpeed = vel.x * fwdX + vel.z * fwdZ;
      // Model right is local -X: (-cos yaw, 0, sin yaw) in world.
      animCtx.rightSpeed = -vel.x * fwdZ + vel.z * fwdX;
      animCtx.crouch = crouchBlend;
      animCtx.deathAge = deathAge;
      // Only animate what can be seen: active, on the timeline being rendered, not faded out.
      animCtx.animate = active && group.visible && spec.timeline === lastActiveTimeline;
      animCtx.far = player
        ? Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) > ANIM_FAR_DISTANCE
        : false;
      return dt;
    }

    function updateVisuals(dt) {
      if (state === ENEMY_STATES.DEAD) {
        // Death clip plays once and clamps on its last frame; corpse holds for 8 s, then fades.
        deathAge += dt;
        visual.update(fillAnimContext(dt), animCtx);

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

      const targetCrouch = state === ENEMY_STATES.COVER && coverReached ? 1.0 : 0.0;
      crouchBlend = damp(crouchBlend, targetCrouch, 9, dt);

      group.position.copy(pos);
      group.rotation.y = yaw;
      visual.update(fillAnimContext(dt), animCtx);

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
    }

    function tick(dt, activeTimeline) {
      if (dt <= 0) return;
      lastActiveTimeline = activeTimeline;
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
        HIT_VOLUMES.head.hx,
        HIT_VOLUMES.head.hy,
        HIT_VOLUMES.head.hz,
        HIT_VOLUMES.head.cy - crouchDrop,
        maxDist,
        HIT_VOLUMES.head.cz
      );
      const bodyHit = intersectLocalBox(
        _localOrigin.x,
        _localOrigin.y,
        _localOrigin.z,
        _localDir.x,
        _localDir.y,
        _localDir.z,
        HIT_VOLUMES.body.hx,
        HIT_VOLUMES.body.hy,
        HIT_VOLUMES.body.hz,
        HIT_VOLUMES.body.cy - crouchDrop * 0.5,
        maxDist,
        HIT_VOLUMES.body.cz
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

      const killed = health <= 0;
      if (killed) {
        enterState(ENEMY_STATES.DEAD);
      } else {
        // Short authored flinch one-shot that hands back to the current state's clip.
        visual.onHit(isHead);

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
      lastShotOrigin.set(spec.x, spec.y, spec.z);

      activeCoverPoint = null;
      coverWaitTimer = 0;
      coverReached = false;
      coverCooldownTimer = 0;
      recentHitTimes.length = 0;

      crouchBlend = 0;
      deathAge = 0;

      if (usingFadeMat) {
        usingFadeMat = false;
        for (let i = 0; i < bodyMeshes.length; i++) {
          bodyMeshes[i].mesh.material = bodyMeshes[i].origMat;
          bodyMeshes[i].mesh.castShadow = bodyMeshes[i].castsShadow;
        }
      }
      fadeMat.opacity = 1.0;
      glintSprite.visible = false;
      glintMat.opacity = 0;
      group.visible = active;

      visual.reset();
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
        lastShotOrigin: {
          x: Number(lastShotOrigin.x.toFixed(3)),
          y: Number(lastShotOrigin.y.toFixed(3)),
          z: Number(lastShotOrigin.z.toFixed(3)),
        },
        faction: factionKey(spec.variant),
        model: visual.kind,
        bones: visual.bones,
        anim: visual.getAnimState(),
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
      disposeVisual: visual.dispose,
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

      // Skinned soldiers (opaque + fade) stood in view so forward, shadow depth and AO normal
      // skinned programs all compile now rather than on the first encounter.
      for (let i = 0; i < warmupSoldiers.length; i++) {
        const w = warmupSoldiers[i];
        if (warmCam) {
          _vecC.crossVectors(_vecB, _worldUp);
          if (_vecC.lengthSq() < 1e-6) _vecC.set(1, 0, 0);
          _vecC.normalize();
          w.position
            .copy(_vecA)
            .addScaledVector(_vecB, 3.4)
            .addScaledVector(_vecC, i === 0 ? -0.6 : 0.6);
          w.position.y = _vecA.y - 1.5;
          w.rotation.y = Math.atan2(-_vecB.x, -_vecB.z);
        } else {
          w.position.set(i === 0 ? -0.6 : 0.6, 0, -3.4);
        }
        w.visible = true;
        w.updateMatrixWorld(true);
      }
    } else {
      warmupFadeMesh.visible = false;
      warmupGlintSprite.visible = false;
      for (let i = 0; i < warmupSoldiers.length; i++) warmupSoldiers[i].visible = false;
      for (let i = 0; i < enemies.length; i++) {
        enemies[i].glintSprite.visible = false;
        enemies[i].glintMat.opacity = 0;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Cutscene actors: pooled stand-in soldiers with their own mixers (the world clock may be frozen).
  // They reuse the enemy materials, sidearm geometry and clips, so no new shader programs appear.
  // ---------------------------------------------------------------------------
  const ACTOR_POOL_MAX = 8;
  const actorPool = [];
  const actorRoot = new THREE.Group();
  actorRoot.name = 'cine-actors';
  scene.add(actorRoot);
  const ACTOR_ONCE_CLIPS = new Set(['Idle_Gun_Shoot', 'HitRecieve', 'HitRecieve_2', 'Death']);

  function buildActor() {
    const rig = cloneSoldierRig(`cine-actor-${actorPool.length}`, 'asf');
    const { model } = rig;
    const holder = new THREE.Group();
    holder.name = `cine-actor-${actorPool.length}`;
    holder.add(model);
    setObjectLayer(holder, LAYER_SHARED);
    holder.visible = false;
    actorRoot.add(holder);

    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map();
    let current = null;
    let currentName = '';
    let variant = 'asf';

    function actionFor(name) {
      let a = actions.get(name);
      if (a) return a;
      const clip = soldierAsset.clips.get(name);
      if (!clip) return null;
      a = mixer.clipAction(clip);
      if (ACTOR_ONCE_CLIPS.has(name)) {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      actions.set(name, a);
      return a;
    }

    const actor = {
      root: holder,
      busy: false,
      get clip() {
        return currentName;
      },
      get variant() {
        return variant;
      },
      setVariant(next) {
        const key = factionKey(next);
        if (key === variant) return;
        variant = key;
        rig.setVariant(key);
      },
      setPose(x, y, z, yawRad) {
        holder.position.set(x, y, z);
        holder.rotation.y = yawRad;
      },
      setYaw(yawRad) {
        holder.rotation.y = yawRad;
      },
      play(name, { fade = 0.2, timeScale = 1, offset = 0 } = {}) {
        const next = actionFor(name);
        if (!next) return false;
        if (current === next && !ACTOR_ONCE_CLIPS.has(name)) {
          next.setEffectiveTimeScale(timeScale);
          return true;
        }
        next.reset();
        next.setEffectiveTimeScale(timeScale);
        next.setEffectiveWeight(1);
        next.time = offset;
        next.play();
        if (current && current !== next) {
          if (fade > 0) {
            next.fadeIn(fade);
            current.fadeOut(fade);
          } else {
            current.stop();
          }
        }
        current = next;
        currentName = name;
        return true;
      },
      setTimeScale(value) {
        if (current) current.setEffectiveTimeScale(value);
      },
      update(dt) {
        mixer.update(dt);
        // Clips may key bone scales, so re-hide the helmet after sampling.
        if (variant === 'holt') rig.helmet?.scale.setScalar(0.001);
      },
      reset() {
        mixer.stopAllAction();
        current = null;
        currentName = '';
        holder.visible = false;
        actor.busy = false;
      },
    };
    return actor;
  }

  /** Borrows a pooled actor (null without the skinned soldier asset or when the pool is exhausted). */
  function acquireActor(variant = 'asf') {
    if (!soldierAsset) return null;
    let actor = actorPool.find((a) => !a.busy);
    if (!actor) {
      if (actorPool.length >= ACTOR_POOL_MAX) return null;
      actor = buildActor();
      actorPool.push(actor);
    }
    actor.busy = true;
    actor.setVariant(variant);
    actor.root.visible = true;
    return actor;
  }

  function releaseActor(actor) {
    if (actor) actor.reset();
  }

  /** Hides every real enemy while stand-in actors play a scene. */
  function setCutsceneHidden(hidden) {
    root.visible = !hidden;
  }

  function getList({ includeInactive = false } = {}) {
    return enemies
      .filter((e) => includeInactive || e.active)
      .map((e) => e.getState());
  }

  function dispose() {
    scene.remove(root);
    scene.remove(actorRoot);
    for (const g of ownedGeometries) g.dispose();
    for (const m of ownedMaterials) m.dispose();
    glintTex.dispose();
    for (let i = 0; i < enemies.length; i++) enemies[i].disposeVisual?.();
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
    acquireActor,
    releaseActor,
    setQuality,
    setCutsceneHidden,
    get hasActors() {
      return Boolean(soldierAsset);
    },
    getList,
    dispose,
  };
}
