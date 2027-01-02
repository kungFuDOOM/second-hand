import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone as cloneSkinnedHierarchy } from 'three/addons/utils/SkeletonUtils.js';
import { clamp, damp, lerp } from '../core/math.js';
import { ENEMY_FIRE_TUNING, MARKSMAN_FIRE_TUNING, enemyHitChance, laserWidth } from './enemyAccuracy.js';
import { findSoldierMesh, CHARACTER_VARIANTS, SOLDIER_VARIANTS, HEAVY_KEY, MARKSMAN_KEY, TETHER_KEY, addCharacterFill } from './soldierModel.js';
import { MARKSMAN_MUZZLE } from './marksmanKit.js';
import { TETHER_LIGHT, getSharedContactShadow } from './armoredSoldier.js';
import { ARRIVAL_TUNING, chooseArrival, createTether, createTetherGate, standingY } from './tether.js';
import { COIL, COIL_BONE } from './tetherKit.js';
import { bakePose, createTetherGhosts } from './tetherGhost.js';
import { createSoldierRigPose } from './soldierRigPose.js';
import { FALLS, createWeaponRest, toppleModel, weaponDropWeight } from './soldierFall.js';
import { createClipBlender } from './soldierClipBlend.js';
import { approachVelocity, turnToward, pickStrafeSign } from './soldierMotion.js';
import { createGait, stepGait, createLegRig, chooseLocomotion, WALK_CLIP_SPEED, RUN_CLIP_SPEED } from './soldierLocomotion.js';
import { PLAYER_TUNING } from '../player/player.js';
import { enemyGunFor } from '../fx/enemyGunfire.js';
import { LAYER_NOW, LAYER_SHARED, LAYER_THEN } from '../world/layers.js';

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
  alertSightRange: 60.0, // once he knows about Holt, or was shot from out there
  noticeNear: 0.3, // seconds to notice somebody standing in the open outside the cone, close by
  noticeFar: 1.5, // the same at the end of sightRange
  sightGrace: 0.3, // a burst is not called off for a post passing through the line
  hearingRange: 30.0, // Holt's gunfire
  squadAlertRange: 24.0, // a soldier who has seen or felt something tells his own group this far out
  shiftHearingRange: 16.0, // Holt stepping into his era

  // Movement & range
  patrolSpeed: 1.75,
  chaseSpeed: 3.85,
  coverSpeed: 4.35,
  preferredRangeMin: 9.0,
  preferredRangeMax: 16.0,
  attackRange: 24.0, // opens fire from here on first sight
  backpedalSpeed: 1.75, // when crowded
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
  coverEveryShots: 0, // also moves to cover after this many rounds (0: never)
  coverWaitMin: 1.5,
  coverWaitMax: 3.0,
  coverCooldown: 5.5,

  // Movement between bursts: sidestep, take cover and lean out of it, or cross to another angle
  strafeSpeed: 2.5,
  firingWalkSpeed: 1.15, // sidestepping through the wind-up and, every other burst, through the burst
  repositionChance: 0.7, // after a burst, unless enough of the squad is already on the move
  repositionTime: 2.6, // he stops and fires from wherever this has taken him
  tacticalCoverRange: 12.0,
  tacticalWaitMin: 0.7,
  tacticalWaitMax: 1.5,
  burstsPerCover: 2, // then he looks for another place

  // Being shot: how long he answers it before going back to a scripted walk
  provokedSeconds: 6.0,

  // Death settle & fade
  corpseHoldDuration: 8.0,
  corpseFadeDuration: 1.5,
});

/** Recovery Marksman (spec.role 'marksman'): holds a long lane, backs off when rushed, moves after firing. */
export const MARKSMAN_TUNING = Object.freeze({
  ...ENEMY_TUNING,
  ...MARKSMAN_FIRE_TUNING,
  sightRange: 55.0,
  preferredRangeMin: 18.0,
  preferredRangeMax: 34.0,
  attackRange: 48.0,
  backpedalSpeed: 2.9,
  coverHealthThreshold: 70,
  coverHitBurstCount: 1,
  coverEveryShots: 2,
  coverCooldown: 4.0,
  firingWalkSpeed: 0, // he stands still to line up and fire
  repositionChance: 0, // and moves every coverEveryShots instead
});

/**
 * Local-space hit volumes (enemy local +Z forward, feet at y = 0), fitted to the soldier model:
 * helmet + visor span y 1.44..1.81, z -0.02..0.25; torso and legs y 0.0..1.56, z -0.08..0.21.
 */
const HIT_VOLUMES = Object.freeze({
  head: Object.freeze({ hx: 0.19, hy: 0.2, hz: 0.2, cy: 1.6, cz: 0.06 }),
  body: Object.freeze({ hx: 0.28, hy: 0.66, hz: 0.22, cy: 0.72, cz: 0.04 }),
});

// Look variants: one mesh and material each (soldierModel.js); anything else is salvage crew.
// Holt (stasis pod, cutscenes only) has his own mesh: undersuit, bare head and hands, no weapon.
// Garrick and Okafor (cutscenes only) are the trooper's mesh in their own paint and dress.
const LOOK_KEYS = new Set([...SOLDIER_VARIANTS, ...CHARACTER_VARIANTS]);
const factionKey = (variant) => (LOOK_KEYS.has(variant) ? variant : 'salvage');
const ACTOR_SCALE = Object.freeze({ garrick: 1.05 }); // he stands over his own men

/** Add-on kit worn over the ASF look, if any. */
const kitOf = (spec) => (spec.armored ? HEAVY_KEY : spec.role === 'marksman' ? MARKSMAN_KEY : spec.tether ? TETHER_KEY : null);

// Animation clip timing.
const ANIM_FADE = 0.2;
const ANIM_FADE_FAST = 0.1;
const SHOOT_TIME_SCALE = 2.4; // 0.67 s clip -> kick peak lands inside the 0.12 s shot interval
const HIT_TIME_SCALE = 1.35;
const ANIM_FAR_DISTANCE = 30.0; // beyond this the mixer ticks at ~15 Hz
const ANIM_FAR_STEP = 1 / 15;
const COVER_CROUCH_DROP = 0.4;
const FOOT_PROBE_UP = 0.42; // how far above the soldier's own floor a foot may find a step
const FOOT_PROBE_DOWN = 0.42;
const STAGGER_TIME = 0.38;
const smooth01 = (t) => {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return k * k * (3 - 2 * k);
};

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

// Walk_Aim: the Walk clip below the waist with the aimed upper body of Idle_Gun_Pointing held on
// top, so a soldier walking while attacking (slow strafe, backpedal, closing in) keeps the weapon
// raised. Plain Walk carries the rifle low; blending a shot out of it puts the muzzle at the hip.
const _walkAimClips = new WeakMap();
function walkAimClip(asset, model) {
  let clip = _walkAimClips.get(asset);
  if (clip) return clip;
  const walk = asset.clips.get('Walk');
  const aim = asset.clips.get('Idle_Gun_Pointing');
  const upper = new Set();
  model.getObjectByName('Abdomen')?.traverse((o) => upper.add(o.name));
  const boneOf = (track) => track.name.slice(0, track.name.lastIndexOf('.'));
  const tracks = walk.tracks.filter((t) => !upper.has(boneOf(t))).map((t) => t.clone());
  for (const t of aim.tracks) {
    if (!upper.has(boneOf(t))) continue;
    const size = t.getValueSize();
    const first = Array.from(t.values.slice(0, size));
    const TrackType = t.constructor;
    tracks.push(new TrackType(t.name, [0, walk.duration], first.concat(first)));
  }
  clip = new THREE.AnimationClip('Walk_Aim', walk.duration, tracks);
  _walkAimClips.set(asset, clip);
  return clip;
}

// Muzzle of each variant's baked-in weapon, in weapon-mount space (+Z down the barrel).
const MUZZLES = Object.freeze({
  asf: Object.freeze({ x: 0, y: 0.06, z: 0.43 }),
  watch: Object.freeze({ x: 0, y: 0.06, z: 0.43 }),
  salvage: Object.freeze({ x: 0, y: 0.064, z: 0.41 }),
  voss: Object.freeze({ x: 0, y: 0.066, z: 0.17 }),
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

/** Unit beam along +Z made of two crossed strips; scaled to the aim distance and width. */
function createAimBeamGeometry() {
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  // It ends just in front of the camera, so it narrows on the way or it would fill the view there.
  const p = flat.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0.5) p.setX(i, p.getX(i) * 0.12);
  const upright = flat.clone().rotateZ(Math.PI / 2);
  const merged = mergeGeometries([flat, upright], false);
  flat.dispose();
  upright.dispose();
  return merged;
}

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

  // Aim laser: a thin beam from the muzzle during the wind-up before a burst.
  const beamGeometry = createAimBeamGeometry();
  const beamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 0.07, 0.03),
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  ownedGeometries.push(beamGeometry);
  ownedMaterials.push(beamMat);
  const warmupBeam = new THREE.Mesh(beamGeometry, beamMat);
  warmupBeam.name = 'enemy-beam-warmup';
  warmupBeam.layers.set(LAYER_SHARED);
  warmupBeam.userData.skipAO = true;
  warmupBeam.scale.set(0.02, 0.02, 0.5);
  warmupBeam.visible = false;
  root.add(warmupBeam);

  const enemies = [];
  const layerFor = (era) => (era === 1 ? LAYER_NOW : LAYER_THEN);

  function setObjectLayer(obj, layer) {
    obj.traverse((child) => {
      child.layers.set(layer);
    });
  }

  // ---------------------------------------------------------------------------
  // Skinned soldier resources (soldierModel.js), shared by every enemy.
  // ---------------------------------------------------------------------------
  // Quality tier: Low uses the decimated meshes with half size textures (same shader programs).
  let lowTier = quality === 'Low';
  const variantAsset = (key) =>
    (soldierAsset.tiers[lowTier ? 'Low' : 'High'] ?? soldierAsset.tiers[lowTier ? 'High' : 'Low'])[key];
  if (soldierAsset) {
    // The death fade keeps each soldier's own texture, so the prototype needs a map to share its program.
    fadePrototypeMat.color.set('#ffffff');
    fadePrototypeMat.map = variantAsset('asf').material.map;
    addCharacterFill(fadePrototypeMat, true);
  }

  // Gameplay soldiers seen from far away (the pod room view) use the decimated Low geometry. It is
  // the same UV layout, so materials, shadows and hit detection stay as they are.
  let farDetail = false;
  let depthProxy = false;
  if (soldierAsset && !lowTier) {
    soldierAsset
      .loadTier('Low')
      .then(() => {
        for (const rig of rigs) rig.applyDetail();
        tetherGhosts.setSilhouette(tetherSilhouette());
      })
      .catch((error) => console.warn('[enemies] far soldier meshes failed to load', error));
  }

  /**
   * Shared soldier clone (one textured mesh per variant, weapon included), used by enemies and
   * cutscene actors. `rig.setVariant` swaps the look; `rigs` lets a quality change re-skin every
   * live soldier.
   */
  const rigs = new Set();
  function cloneSoldierRig(id, variant, kit = null) {
    const model = cloneSkinnedHierarchy(soldierAsset.template);
    model.name = `${id}-soldier`;
    const mesh = findSoldierMesh(model);
    mesh.name = `${id}-soldier-mesh`;
    mesh.boundingSphere = soldierAsset.mesh.boundingSphere;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const rig = {
      model,
      mesh,
      mount: model.getObjectByName('enemy-weapon-mount'),
      variant: null,
      lookKey: null, // tier set entry: the variant, or its kitted version
      material: null,
      distFar: false,
      setVariant(next) {
        rig.variant = factionKey(next);
        rig.lookKey = kit && rig.variant === 'asf' ? kit : rig.variant;
        const look = variantAsset(rig.lookKey);
        rig.material = look.material;
        mesh.geometry = look.geometry;
        mesh.material = look.material;
        rig.applyDetail();
      },
      /** Picks near or far geometry. Cutscene actors and the Holt look always stay near. */
      applyDetail() {
        if (!rig.gameplay || rig.variant === 'holt') return;
        const far = (farDetail || rig.distFar || depthProxy) && !lowTier && soldierAsset.tiers.Low;
        const geometry = (far ? soldierAsset.tiers.Low[rig.lookKey] : variantAsset(rig.lookKey)).geometry;
        // Low meshes have no cornea surface; one group keeps a [skin, cornea] material drawing the skin.
        if (far && geometry.groups.length === 0) geometry.addGroup(0, geometry.index.count, 0);
        mesh.geometry = geometry;
      },
      /** Applies the current quality tier. */
      refresh() {
        rig.setVariant(rig.variant);
      },
    };
    rig.setVariant(variant);
    rigs.add(rig);
    return rig;
  }

  function setFarDetail(far) {
    farDetail = far;
    if (!soldierAsset) return;
    for (const rig of rigs) rig.applyDetail();
  }

  function setDepthProxy(enabled) {
    const next = Boolean(enabled);
    if (next === depthProxy) return;
    depthProxy = next;
    if (!soldierAsset || lowTier || !soldierAsset.tiers.Low) return;
    for (const rig of rigs) rig.applyDetail();
  }

  function setQuality(tier) {
    const next = tier === 'Low';
    if (next === lowTier) return;
    lowTier = next;
    if (!soldierAsset) return;
    soldierAsset.loadTier(tier).then(
      () => {
        for (const rig of rigs) rig.refresh();
      },
      (error) => console.warn('[enemies] soldier meshes for this quality tier failed to load', error)
    );
  }

  // Hidden skinned instances revealed only during boot warmup: one opaque per variant (shader
  // programs, geometry and textures) and one with the death-fade material (transparent program).
  const warmupSoldiers = [];
  if (soldierAsset) {
    const opaque = [...SOLDIER_VARIANTS, ...CHARACTER_VARIANTS].map((v) => cloneSoldierRig(`enemy-warmup-${v}`, v).model);
    opaque.push(cloneSoldierRig('enemy-warmup-armored', 'asf', HEAVY_KEY).model);
    opaque.push(cloneSoldierRig('enemy-warmup-marksman', 'asf', MARKSMAN_KEY).model);
    const faded = cloneSoldierRig('enemy-fade-warmup', 'asf');
    faded.model.name = 'enemy-soldier-fade-warmup';
    faded.mesh.material = fadePrototypeMat;
    faded.mesh.castShadow = false;
    rigs.delete(faded);
    for (const w of [...opaque, faded.model]) {
      setObjectLayer(w, LAYER_SHARED);
      w.visible = false;
      root.add(w);
      warmupSoldiers.push(w);
    }
  }

  // ---------------------------------------------------------------------------
  // Tether crossings (spec.tether, tether.js): the gate they share and the ghost at the arrival point.
  // ---------------------------------------------------------------------------
  const tetherGate = createTetherGate();
  /** The Recovery trooper as he lands, weapon up, from the lightest mesh there is. */
  function tetherSilhouette() {
    if (!soldierAsset) {
      return mergePrimitiveParts([
        [new THREE.BoxGeometry(0.46, 0.62, 0.3).translate(0, 1.22, 0), null],
        [new THREE.BoxGeometry(0.26, 0.28, 0.28).translate(0, 1.66, 0.02), null],
        [new THREE.BoxGeometry(0.15, 0.92, 0.18).translate(0.12, 0.46, 0), null],
        [new THREE.BoxGeometry(0.15, 0.92, 0.18).translate(-0.12, 0.46, 0), null],
        [new THREE.BoxGeometry(0.1, 0.12, 0.8).translate(-0.12, 1.34, 0.42), null],
      ]);
    }
    const rig = cloneSoldierRig('tether-ghost', 'asf', TETHER_KEY);
    rigs.delete(rig);
    const low = soldierAsset.tiers.Low?.[TETHER_KEY];
    if (low) rig.mesh.geometry = low.geometry;
    const holder = new THREE.Group();
    holder.add(rig.model);
    const mixer = new THREE.AnimationMixer(rig.model);
    mixer.clipAction(soldierAsset.clips.get('Idle_Gun_Pointing')).play();
    mixer.update(0);
    const baked = bakePose(rig.mesh, holder);
    mixer.stopAllAction();
    mixer.uncacheRoot(rig.model);
    return baked;
  }
  const indexed = (g) => (g.index ? g : g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)));
  const tetherGhosts = createTetherGhosts({ silhouette: indexed(tetherSilhouette()), tint: TETHER_LIGHT, sharedLayer: LAYER_SHARED });
  root.add(tetherGhosts.object);

  function createSkinnedVisual(spec) {
    const rig = cloneSoldierRig(spec.id, spec.variant, kitOf(spec));
    rig.gameplay = true;
    const { model, mesh, mount } = rig;
    const muzzle = rig.lookKey === MARKSMAN_KEY ? MARKSMAN_MUZZLE : MUZZLES[rig.variant];

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(muzzle.x, muzzle.y, muzzle.z);
    mount.add(muzzleAnchor);

    const fadeMat = fadePrototypeMat.clone();
    fadeMat.map = [rig.material].flat()[0].map; // first: the textured surface
    if (rig.lookKey === HEAVY_KEY) fadeMat.color.setRGB(0.62, 0.59, 0.57); // the charcoal paint is not in the map
    else if (rig.lookKey === MARKSMAN_KEY) fadeMat.color.setRGB(0.8, 1.0, 0.76);
    else if (rig.lookKey === TETHER_KEY) fadeMat.color.setRGB(0.86, 0.84, 0.94);
    addCharacterFill(fadeMat, true); // faces must not drop to black as the body fades
    ownedMaterials.push(fadeMat);

    // Tether coil: a glow on the mast that swells as the line winds up.
    let coil = null;
    const chest = rig.lookKey === TETHER_KEY ? mesh.skeleton.bones.findIndex((b) => b.name === COIL_BONE) : -1;
    if (chest >= 0) {
      const { restScale } = soldierAsset.rig;
      const bone = mesh.skeleton.bones[chest];
      const material = new THREE.SpriteMaterial({
        map: glintTex,
        color: new THREE.Color(...TETHER_LIGHT).multiplyScalar(4),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      });
      ownedMaterials.push(material);
      const sprite = new THREE.Sprite(material);
      sprite.name = `${spec.id}-tether-coil`;
      sprite.position
        .set(COIL.x / restScale, -COIL.f / restScale, COIL.h / restScale)
        .applyMatrix4(mesh.bindMatrix)
        .applyMatrix4(mesh.skeleton.boneInverses[chest]);
      sprite.visible = false;
      bone.add(sprite);
      model.updateMatrixWorld(true);
      coil = { sprite, material, unit: 1 / bone.getWorldScale(new THREE.Vector3()).x };
    }

    const rigPose = createSoldierRigPose(model, soldierAsset.rig);

    const mixer = new THREE.AnimationMixer(model);
    const actions = {};
    for (const name of SOLDIER_LOOP_CLIPS) {
      actions[name] = mixer.clipAction(soldierAsset.clips.get(name));
    }
    actions.Walk_Aim = mixer.clipAction(walkAimClip(soldierAsset, model));
    for (const name of SOLDIER_ONE_SHOT_CLIPS) {
      const action = mixer.clipAction(soldierAsset.clips.get(name));
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      actions[name] = action;
    }

    const clips = createClipBlender(actions);

    // Moving legs follow the clips with their feet locked to the floor; standing ones are procedural.
    const gait = createGait();
    const legRig = createLegRig(model, (record) => {
      actions.Idle_Gun.play();
      mixer.update(0);
      record();
      mixer.stopAllAction();
    });
    const weaponRest = createWeaponRest(model);
    const restPos = model.position.clone();
    const restRot = model.rotation.clone();
    let pelvisDrop = 0; // metres the pelvis is currently lowered, reported as the crouch depth
    let fallDrop = 0; // pelvis drop when the soldier was hit for the last time

    function rest() {
      weaponRest?.undo();
      rigPose.undo();
      legRig?.undo();
      model.position.copy(restPos);
      model.rotation.copy(restRot);
    }

    // Authored clips carry the legs while moving (matched to ground speed, stance feet pinned); the
    // procedural stance takes over when standing (crouch, peek, flinch, turning) and for the death buckle.
    let legWeight = 0;
    function applyLegs(step, ctx) {
      if (!legRig || ctx.far) {
        gait.ready = false;
        legRig?.reset();
        legWeight = 0;
        pelvisDrop = 0;
        return false;
      }
      const target = ctx.speed > 0.3 ? 0 : 1;
      legWeight += (target - legWeight) * (1 - Math.exp(-step / 0.09));
      if (legWeight < 0.02 && target === 0) legWeight = 0;
      if (legWeight > 0.995 && target === 1) legWeight = 1;
      const crouchDrop = ctx.crouch * COVER_CROUCH_DROP;
      pelvisDrop = crouchDrop * legWeight; // what the blended pose actually shows
      if (legWeight === 0) {
        gait.ready = false;
      } else {
        if (!gait.ready) legRig.seed(gait);
        stepGait(gait, step, ctx.gait);
      }
      const sway = ctx.peekSide + (ctx.pose?.weightShiftX ?? 0);
      const drop = crouchDrop + 0.02 + ctx.dip - (ctx.pose?.breathY ?? 0);
      const yaw = ctx.gait.yaw;
      legRig.apply(
        gait,
        drop,
        sway * Math.cos(yaw) + ctx.shiftX,
        -sway * Math.sin(yaw) + ctx.shiftZ,
        legWeight,
        step,
        ctx.rootY,
        ctx.gait.groundAt
      );
      return true;
    }

    /** Buckle at the knees, then topple about the feet and settle on the ground. */
    function applyFall(ctx, step) {
      const fall = FALLS[ctx.fall] || FALLS.back;
      const t = ctx.deathAge;
      const k = clamp((t - fall.start) / fall.dur, 0, 1);
      const buckle = smooth01(t / (fall.start + 0.22));
      if (legRig && !ctx.far) {
        // Killed mid stride: plant the feet where they are and blend the buckle in quickly.
        if (!gait.ready && !legRig.seed(gait)) stepGait(gait, 0, ctx.gait);
        const weight = Math.max(legWeight, smooth01(t / 0.15));
        const drop = lerp(fallDrop, fall.buckle, buckle) * (1 - 0.7 * smooth01(k));
        legRig.apply(gait, drop, 0, 0, weight, step, ctx.rootY, ctx.gait.groundAt);
      }
      if (ctx.pose) rigPose.apply({ motion: ctx.pose });
      const after = clamp((t - fall.start - fall.dur) / 0.2, 0, 1);
      if (weaponRest && !weaponRest.planned) {
        toppleModel(model, restPos, restRot, fall, 1);
        weaponRest.plan(fall, ctx.rootY, ctx.clearance);
      }
      toppleModel(model, restPos, restRot, fall, k, after);
      weaponRest?.apply(weaponDropWeight(k), ctx.rootY);
      return t >= fall.start + fall.dur + 0.5;
    }

    let hitTimer = 0;
    let shootHold = 0; // keeps the shoot clip playing after the last burst shot of a standing soldier
    let shotPending = false;
    let hitPending = false;
    let deathStarted = false;
    let deathSettled = false;
    let animAccum = 0;
    let crouchVisual = 0;

    const play = clips.play;

    // Playback rate follows ground speed so feet plant instead of sliding. Walk cycles carry
    // slow movement and the start and stop of every move; runs carry anything faster.
    const JOG_SPEED = 2.35;
    function walkScale(speed) {
      return clamp(speed / WALK_CLIP_SPEED, 0.2, 1.9);
    }
    function runScaleFor(speed) {
      return clamp(speed / RUN_CLIP_SPEED, 0.4, 1.75);
    }
    // Slow strafes and backpedals walk with the hips turned toward travel (see chooseLocomotion);
    // faster ones use the directional runs.
    const loco = { running: false, back: false };
    const locoOut = {};
    let hipTurnTarget = 0;
    let hipTurn = 0;
    function directionalClip(ctx) {
      chooseLocomotion(ctx, loco, locoOut);
      if (locoOut.clip !== 'Walk' || (!locoOut.reverse && Math.abs(locoOut.hipTurn) < 0.35)) {
        hipTurnTarget = 0;
        return locoOut.clip === 'Walk' ? null : locoOut.clip;
      }
      hipTurnTarget = locoOut.hipTurn;
      return locoOut.reverse ? 'Walk_Back' : 'Walk';
    }
    function walkPlay(dir, ctx) {
      // While attacking the weapon stays up (Walk_Aim); the counter twist keeps it on target.
      const name = ctx.state === ENEMY_STATES.ATTACK ? 'Walk_Aim' : 'Walk';
      return [name, dir === 'Walk_Back' ? -walkScale(ctx.speed) : walkScale(ctx.speed)];
    }

    function chooseBase(ctx) {
      const moving = ctx.speed > 0.3;
      const jogging = ctx.speed >= JOG_SPEED;
      switch (ctx.state) {
        case ENEMY_STATES.IDLE:
          return moving ? ['Walk', walkScale(ctx.speed)] : ['Idle_Gun', 1];
        case ENEMY_STATES.ALERT:
          return moving ? ['Walk', walkScale(ctx.speed)] : ['Idle_Gun', 1];
        case ENEMY_STATES.CHASE:
        case ENEMY_STATES.COVER: {
          if (!moving) return ['Idle_Gun', 1];
          const dir = directionalClip(ctx);
          if (dir === 'Walk' || dir === 'Walk_Back') return walkPlay(dir, ctx);
          if (dir) return [dir, runScaleFor(ctx.speed)];
          return jogging ? ['Run', runScaleFor(ctx.speed)] : ['Walk', walkScale(ctx.speed)];
        }
        case ENEMY_STATES.ATTACK: {
          if (moving) {
            // Strafing / backing off uses the directional runs at any attack phase.
            const dir = directionalClip(ctx);
            if (dir === 'Walk' || dir === 'Walk_Back') return walkPlay(dir, ctx);
            if (dir) return [dir, runScaleFor(ctx.speed)];
            if (!jogging && ctx.attackPhase !== 'burst') return ['Walk_Aim', walkScale(ctx.speed)];
            return ['Run_Shoot', runScaleFor(ctx.speed)];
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

      if (deathSettled && ctx.state === ENEMY_STATES.DEAD) return;
      rest();

      if (ctx.state === ENEMY_STATES.DEAD) {
        if (!deathStarted) {
          deathStarted = true;
          shootHold = 0;
          fallDrop = pelvisDrop;
          // Reports 'Death' to callers; the bones are driven procedurally, not by the clip.
          play('Death', 0);
        }
        actions.Death.time = Math.min(ctx.deathAge, actions.Death.getClip().duration);
        // Shot in mid strafe: the hips come square as the body drops, not in one frame.
        hipTurn *= Math.exp(-step / 0.1);
        if (ctx.pose) ctx.pose.counterYaw = hipTurn;
        model.rotation.y = restRot.y - hipTurn;
        const landed = applyFall(ctx, step);
        deathSettled = landed && ctx.deathAge >= actions.Death.getClip().duration;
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
        // The flinch clips stand still. A moving soldier keeps the stride and staggers procedurally.
        if (ctx.speed <= 0.6) {
          const name = Math.random() < 0.5 ? 'HitRecieve' : 'HitRecieve_2';
          play(name, ANIM_FADE_FAST, { restart: true, timeScale: HIT_TIME_SCALE });
          hitTimer = (actions[name].getClip().duration / HIT_TIME_SCALE) * 0.85;
        }
        shootHold = 0;
      }

      hipTurnTarget = 0; // set again by chooseBase while walking a strafe or backpedal
      if (ctx.speed > 0.8) hitTimer = 0;
      if (hitTimer > 0) {
        hitTimer = Math.max(0, hitTimer - step);
      } else if (shootHold > 0 && ctx.speed <= 0.45) {
        // Shoot clip still playing out (see above).
      } else {
        const [name, timeScale] = chooseBase(ctx);
        if (name === 'Idle_Gun_Shoot' && clips.name !== 'Idle_Gun_Shoot') {
          // Burst started this frame; the shot itself restarts the clip.
          play(name, ANIM_FADE_FAST, { timeScale });
        } else if (name !== 'Idle_Gun_Shoot') {
          play(name, ANIM_FADE, { timeScale });
        }
      }

      if (ctx.speed <= 0.3 || ctx.crouch > 0.05) hipTurnTarget = 0;
      hipTurn += (hipTurnTarget - hipTurn) * (1 - Math.exp(-step / 0.16));
      if (Math.abs(hipTurn) < 1e-3 && hipTurnTarget === 0) hipTurn = 0;
      // Positive turns right; model right is a lower yaw.
      model.rotation.y = restRot.y - hipTurn;
      clips.update(step);
      mixer.update(step);
      const legsSolved = applyLegs(step, ctx);
      if (ctx.pose) {
        ctx.pose.counterYaw = hipTurn;
        rigPose.apply({ motion: ctx.pose, peekLeanRad: ctx.pose.peekLeanRad || 0, legsSolved });
      }
    }

    function reset() {
      rest();
      weaponRest?.reset();
      hipTurn = 0;
      hipTurnTarget = 0;
      gait.ready = false;
      legRig?.reset();
      legWeight = 0;
      pelvisDrop = 0;
      fallDrop = 0;
      mixer.stopAllAction();
      clips.reset();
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
      const current = clips.action;
      const clip = current ? current.getClip() : null;
      return {
        clip: clips.name,
        time: current ? Number(current.time.toFixed(3)) : 0,
        duration: clip ? Number(clip.duration.toFixed(3)) : 0,
        finished: Boolean(
          current && current.loop === THREE.LoopOnce && current.time >= clip.duration - 1e-3
        ),
        crouch: Number(pelvisDrop.toFixed(3)),
      };
    }

    return {
      kind: 'skinned',
      root: model,
      rig,
      weaponParent: mount,
      muzzleAnchor,
      fadeMat,
      fadeTargets: [
        {
          mesh,
          get origMat() {
            return rig.material;
          },
          castsShadow: true,
        },
      ],
      bones: mesh.skeleton.bones.length,
      update,
      onShot() {
        shotPending = true;
      },
      onHit() {
        hitPending = true;
      },
      /** He stands somewhere else now: the feet are planted afresh. */
      relocate() {
        gait.ready = false;
        legRig?.reset();
      },
      /** The floor he stands on moved by this much. */
      carry: (dx, dy, dz) => legRig?.carry(gait, dx, dy, dz),
      /** 0 to 1: how brightly the tether coil burns. */
      setCharge(k) {
        if (!coil) return;
        coil.sprite.visible = k > 0.02;
        if (!coil.sprite.visible) return;
        coil.sprite.scale.setScalar((0.16 + 0.55 * k) * coil.unit);
        coil.material.opacity = Math.min(1, 0.2 + k);
        coil.material.rotation = k * 9;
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
      relocate() {},
      carry() {},
      setCharge() {},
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
    const marksman = spec.role === 'marksman';
    const gun = enemyGunFor(spec);
    const tune = marksman ? MARKSMAN_TUNING : ENEMY_TUNING;
    const bandMid = (tune.preferredRangeMin + tune.preferredRangeMax) / 2;
    const bandHalf = (tune.preferredRangeMax - tune.preferredRangeMin) / 2;
    const groupId = options.groupId ?? spec.groupId ?? 'merrow';
    let active = options.active !== undefined ? Boolean(options.active) : spec.active !== false;
    let era = spec.timeline; // where he is now; a tether can change it
    let layer = layerFor(era);
    const tether = spec.tether ? createTether(spec.id, tetherGate) : null;
    const arrival = { x: 0, y: 0, z: 0, yaw: 0, seen: false };
    let whine = null; // the telegraph's sound, to cut it short
    /** Where he may walk. His post counts until he has crossed; from then on the box of the era he is in. */
    const zone = () => (tether && tether.crossings > 0 ? (spec.crossBounds?.[era] ?? spec.bounds) : spec.bounds);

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

    // Soft contact shadow under the boots so soldiers stay grounded instead of floating.
    const shadowShared = getSharedContactShadow();
    const contactShadow = new THREE.Mesh(shadowShared.geometry, shadowShared.material);
    contactShadow.name = `${spec.id}-contact-shadow`;
    contactShadow.position.y = 0.018;
    contactShadow.renderOrder = 1;
    group.add(contactShadow);

    const glintSprite = new THREE.Sprite(glintMat);
    glintSprite.name = `${spec.id}-muzzle-glint`;
    glintSprite.position.copy(muzzleAnchor.position);
    glintSprite.position.z += 0.02;
    glintSprite.scale.set(0.18, 0.18, 1);
    glintSprite.visible = false;
    visual.weaponParent.add(glintSprite);

    setObjectLayer(group, layer);
    root.add(group);
    const beam = new THREE.Mesh(beamGeometry, beamMat);
    beam.name = `${spec.id}-aim-beam`;
    beam.layers.set(layer);
    beam.userData.skipAO = true;
    beam.visible = false;
    root.add(beam);

    // Simulation state
    const pos = new THREE.Vector3(spec.x, spec.y, spec.z);
    const vel = new THREE.Vector3(0, 0, 0);
    const lastKnownPos = new THREE.Vector3(spec.x, spec.y, spec.z);
    const patrolPoints =
      Array.isArray(spec.patrol) && spec.patrol.length > 0
        ? spec.patrol.map((p) => ({ x: p.x, z: p.z }))
        : [{ x: spec.x, z: spec.z }];

    let yaw = wrapAngle(spec.yaw ?? 0);
    const turn = { yaw, rate: 0 };
    let turned = false; // a body turn was asked for this tick
    /** Turns the body with momentum; see turnToward. */
    function turnBody(target, sharpness, dt) {
      turn.yaw = yaw;
      turned = true;
      return turnToward(turn, target, sharpness, dt);
    }
    // Drawn height: eases over steps and kerbs instead of popping with the collision capsule.
    let drawnY = spec.y;
    // Velocity actually travelled, which is what the legs show (walls and zone edges block the wish).
    const travel = { x: 0, z: 0 };
    let blockedTime = 0;
    let hitWallNow = false;
    let tickX = spec.x;
    let tickZ = spec.z;
    // Procedural body language layered on the authored clips (see soldierRigPose.js).
    const pose = {
      dirty: false,
      deathAdvancing: false,
      weightShiftX: 0,
      breathY: 0,
      torsoYawOffset: 0,
      headYawOffset: 0,
      flinchTwist: 0,
      leanPitch: 0,
      flinchPitch: 0,
      shotKick: 0,
      brace: 0,
      aimPitch: 0,
      leanRoll: 0,
      flinchRoll: 0,
      headSnap: 0,
      death: { active: false },
    };
    const breathPhase = Math.random() * Math.PI * 2;
    let aimYaw = yaw;
    let prevYaw = yaw;
    let flinchAge = 10;
    let flinchSide = 1;
    let flinchZone = 'torso';
    let flinchDirX = 0;
    let flinchDirZ = 0;
    let flinchFront = -1;
    let flinchPower = 1; // a hit he did not see coming rocks him harder
    let fallName = 'back';
    let deathPoseAge = 10;
    let deathSide = 1;
    let deathBack = 1;
    let peekPhase = Math.random() * 2;
    let peekAmount = 0;
    let grounded = true;
    // Armored troopers carry more health (spec.health) and only duck for cover once it is really low.
    const maxHealth = spec.health ?? tune.maxHealth;
    let health = maxHealth;
    let state = ENEMY_STATES.IDLE;
    let stateTime = 0;

    // Perception state
    let hasLineOfSight = false;
    let memoryTimer = 0;
    let sightDuration = 0;
    let alertTimer = 0;
    let alerted = false; // he has known about Holt at some point since the last reset
    let noticeTime = 0;
    let lostSightTime = 0;
    let headOnly = false; // all he can see of Holt is the top of his head over cover
    let sameEra = true; // Holt was in his era last tick
    let hearTimer = 0; // > 0: word of Holt is on its way to him
    const heardPos = new THREE.Vector3();

    // Patrol state
    let patrolIndex = 0;
    let patrolWaitTimer = 1.6;
    let searchX = spec.x;
    let searchZ = spec.z;
    let searchTimer = 0;
    let wallAvoidSign = spec.timeline === 1 ? 1 : -1;
    let routeIndex = 0;
    let wallAvoidTimer = 0;
    // Scripted fall back (orderRetreat): walk out without fighting, then stand down.
    let retreatRoute = null;
    let retreatIndex = 0;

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
    let provoked = 0; // > 0: shot a moment ago, which outranks any script
    let routeHeld = false; // shot on his way in: he fights, and finishes the walk once he has lost Holt

    // Moving between bursts
    const goal = { x: 0, z: 0, time: 0 }; // time > 0: on his way there
    const via = { x: 0, z: 0, on: false }; // the corner he goes round to get to cover
    const vantage = { x: 0, z: 0, known: false }; // where he stood, half a second or more ago, with Holt in plain view
    let vantageAge = 0;
    const seenFrom = { x: 0, z: 0 };
    let lastCover = null;
    let coverBursts = 0; // fired from lastCover
    let coverTactical = false; // in cover by choice, not hurt
    let walkFire = false;
    let movesSinceBurst = 0;

    // Presentation state (clips drive the body; these feed hit volumes, death fade and the mixer).
    let crouchBlend = 0;
    let deathAge = 0;
    let usingFadeMat = false;
    const lastShotOrigin = new THREE.Vector3(spec.x, spec.y, spec.z);
    let lastActiveTimeline = era;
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
      gait: { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, crouch: 0, groundAt: null },
      rootY: 0,
      shiftX: 0,
      shiftZ: 0,
      dip: 0,
      peekSide: 0,
      fall: 'back',
    };
    const probe = new THREE.Vector3();
    const probeDown = new THREE.Vector3(0, -1, 0);
    /** Floor under a foot, or the soldier's own floor where there is none within a step. */
    function groundAt(x, z) {
      const collision = getCollisionForTimeline(era);
      if (!collision || !grounded) return drawnY;
      const hit = collision.raycast(probe.set(x, pos.y + FOOT_PROBE_UP, z), probeDown, FOOT_PROBE_UP + FOOT_PROBE_DOWN);
      // A hit at the probe itself means it started inside a wall or crate.
      return hit && hit.distance > 0.02 ? hit.point.y : pos.y;
    }
    animCtx.gait.groundAt = groundAt;
    /** Free distance along a ray, for laying a dropped rifle clear of walls and crates. */
    animCtx.clearance = (origin, dir, length) =>
      getCollisionForTimeline(era)?.raycast(origin, dir, length)?.distance ?? length;
    const peekSign = spec.id.length % 2 === 0 ? 1 : -1;
    /** Crouch depth as drawn: a peek rises out of cover. Hit volumes follow it. */
    const shownCrouch = () => crouchBlend * (1 - 0.65 * peekAmount);
    /** Sideways lean-out of a peek, metres along the soldier's local X. */
    const peekShift = () => -peekSign * peekAmount * 0.14;

    function enterState(nextState) {
      if (state === nextState) return;
      state = nextState;
      stateTime = 0;

      blockedTime = 0;
      if (nextState !== ENEMY_STATES.CHASE) goal.time = 0;
      if (nextState === ENEMY_STATES.IDLE) routeHeld = false;
      else alerted = true;

      if (nextState === ENEMY_STATES.ALERT) {
        alertTimer = tune.alertReactionDelay;
        attackPhase = 'idle';
        telegraphTimer = 0;
      } else if (nextState === ENEMY_STATES.ATTACK) {
        startTelegraph();
      } else if (nextState === ENEMY_STATES.COVER) {
        coverReached = false;
        coverWaitTimer = coverTactical
          ? lerp(tune.tacticalWaitMin, tune.tacticalWaitMax, Math.random())
          : lerp(tune.coverWaitMin, tune.coverWaitMax, Math.random());
        attackPhase = 'idle';
        telegraphTimer = 0;
      } else if (nextState === ENEMY_STATES.IDLE || nextState === ENEMY_STATES.CHASE) {
        attackPhase = 'idle';
        telegraphTimer = 0;
      } else if (nextState === ENEMY_STATES.DEAD) {
        dropTether();
        attackPhase = 'idle';
        telegraphTimer = 0;
        hasLineOfSight = false;
        memoryTimer = 0;
        vel.x *= 0.75; // the fall carries what momentum there was
        vel.z *= 0.75;
        deathAge = 0;
        beam.visible = false;
        glintSprite.visible = false;
        glintMat.opacity = 0;
      }
    }

    // --- Tether (tether.js decides, this acts) ---
    const at3 = (p) => ({ x: Number(p.x.toFixed(3)), y: Number(p.y.toFixed(3)), z: Number(p.z.toFixed(3)) });

    /** Lets go of a crossing that is under way, and of its ghost and sound. */
    function dropTether() {
      if (!tether) return;
      const cut = tether.abort();
      visual.setCharge(0);
      if (cut) endTelegraph();
    }
    function endTelegraph() {
      whine?.stop?.();
      whine = null;
      tetherGhosts.cancel(spec.id);
      events?.emit('tetherCancel', { id: spec.id });
    }

    function setEra(next) {
      if (era === next) return;
      era = next;
      layer = layerFor(era);
      setObjectLayer(group, layer);
      beam.layers.set(layer);
    }

    function findArrival() {
      const to = 1 - era;
      const taken = [];
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.id === spec.id || !e.active || e.state === ENEMY_STATES.DEAD) continue;
        if (e.arrival && e.timeline !== to) taken.push(e.arrival);
        else if (e.timeline === to) taken.push(e.pos);
      }
      return chooseArrival(
        {
          collision: getCollisionForTimeline(to),
          bounds: spec.crossBounds?.[to],
          from: pos,
          holt: { x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: player.yaw },
          taken,
          radius: tune.radius,
          height: tune.height,
        },
        arrival
      );
    }

    /** False while Holt, another soldier or a door is where he wants to land. */
    function canLand() {
      const to = 1 - era;
      if (Math.hypot(player.pos.x - arrival.x, player.pos.z - arrival.z) < ARRIVAL_TUNING.landDistance && Math.abs(player.pos.y - arrival.y) < 2) return false;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.id === spec.id || !e.active || e.timeline !== to || e.state === ENEMY_STATES.DEAD) continue;
        if (Math.hypot(e.pos.x - arrival.x, e.pos.z - arrival.z) < tune.radius * 2.4) return false;
      }
      return standingY(getCollisionForTimeline(to), arrival.x, arrival.z, arrival.y, tune.radius, tune.height) !== null;
    }

    /** Puts him on the arrival point as if he had been standing there. */
    function land() {
      setEra(1 - era);
      pos.set(arrival.x, arrival.y, arrival.z);
      vel.set(0, 0, 0);
      travel.x = travel.z = 0;
      tickX = pos.x;
      tickZ = pos.z;
      drawnY = pos.y;
      grounded = true;
      yaw = aimYaw = prevYaw = turn.yaw = wrapAngle(arrival.yaw);
      turn.rate = 0;
      blockedTime = wallAvoidTimer = crouchBlend = peekAmount = 0;
      hitWallNow = false;
      sightDuration = 0; // he has to find Holt in his sights all over again
      group.position.copy(pos);
      group.rotation.y = yaw;
      group.updateMatrixWorld(true);
      visual.relocate();
    }

    /** Stops whatever he was doing; he takes it up again as somebody who has just been alerted. */
    function holdStill() {
      activeCoverPoint = null;
      enterState(ENEMY_STATES.ALERT);
      attackPhase = 'idle';
      telegraphTimer = 0;
      alertTimer = 0; // the rest after a crossing is his reaction time
      if (player) lastKnownPos.copy(player.pos);
      memoryTimer = tune.memoryDuration;
    }

    /** Runs the tether for one tick. True while it holds him in place and nothing else may happen. */
    function tickTether(dt, activeTimeline) {
      if (retreatRoute || !player || player.dead) {
        if (tether.phase !== 'idle') dropTether();
        return false;
      }
      if (spec.route && routeIndex < spec.route.length) return false; // still on his way in
      const event = tether.step(dt, era, activeTimeline, memoryTimer > 0, findArrival, canLand);
      if (event === 'telegraph') {
        holdStill();
        const to = 1 - era;
        tetherGhosts.begin(spec.id, arrival, layerFor(to), tether.duration);
        whine = audio?.playTetherWhine?.({ x: arrival.x, y: arrival.y + 1.2, z: arrival.z }, tether.duration) ?? null;
        events?.emit('tetherTelegraph', { id: spec.id, pos: at3(arrival), from: era, to, seconds: tether.duration, first: tether.first });
      } else if (event === 'arrive') {
        land();
        holdStill();
        whine = null; // it ends on its own
        tetherGhosts.arrive(spec.id, arrival, layer);
        audio?.playTetherArrive?.({ x: pos.x, y: pos.y + 1.2, z: pos.z });
        events?.emit('tetherArrive', { id: spec.id, pos: at3(pos), timeline: era });
      } else if (event === 'snap') {
        whine?.stop?.();
        whine = null;
        holdStill();
        visual.onHit(false);
        tetherGhosts.snap(spec.id, { x: pos.x, y: pos.y, z: pos.z, yaw }, layer);
        audio?.playTetherSnap?.({ x: pos.x, y: pos.y + 1.2, z: pos.z });
        events?.emit('tetherSnap', { id: spec.id, pos: at3(pos), timeline: era });
      } else if (event === 'cancel') endTelegraph();
      visual.setCharge(tether.charge);
      if (tether.canAttack) return false;
      if (tether.phase === 'rest') yaw = turnBody(Math.atan2(player.pos.x - pos.x, player.pos.z - pos.z), tune.turnRate, dt);
      moveTowards(pos.x, pos.z, 0, dt, getCollisionForTimeline(era)); // he may just have changed worlds
      updateVisuals(dt);
      return true;
    }

    function getMuzzleWorldPosition(out = _muzzleWorld) {
      group.updateMatrixWorld(true);
      muzzleAnchor.getWorldPosition(out);
      return out;
    }

    function startTelegraph() {
      attackPhase = 'telegraph';
      telegraphTimer = tune.telegraphDuration;
      telegraphsEmitted += 1;

      const muzzlePos = getMuzzleWorldPosition(_muzzleWorld);
      if (marksman) audio?.playMarksmanCharge?.(muzzlePos, tune.telegraphDuration);
      else audio?.playEnemyTelegraph?.(muzzlePos, { timeline: era, profile: gun });
      events?.emit('enemyTelegraph', {
        enemyId: spec.id,
        timeline: era,
        position: {
          x: Number(pos.x.toFixed(3)),
          y: Number(pos.y.toFixed(3)),
          z: Number(pos.z.toFixed(3)),
        },
        duration: tune.telegraphDuration,
      });
    }

    function findBestCoverPoint(collision, threatPos, tactical = false) {
      const candidates = getCoverPointsForTimeline(era);
      if (candidates.length === 0) return null;

      let best = null;
      let bestScore = Infinity;
      const area = zone();

      _vecB.set(threatPos.x, (threatPos.y ?? 0) + 1.55, threatPos.z);

      for (let i = 0; i < candidates.length; i++) {
        const cp = candidates[i];
        const distFromSelf = Math.hypot(cp.x - pos.x, cp.z - pos.z);
        if (collision?.testOverlap(cp.x, (cp.y ?? pos.y) + 0.05, cp.z, tune.radius * 0.9, tune.height)) continue; // inside a crate
        if (tactical && (isLastCover(cp) || distFromSelf > tune.tacticalCoverRange)) continue;
        if (distFromSelf > 22 || Math.abs((cp.y ?? 0) - pos.y) > 1.5) continue; // not one on another floor
        // Walled-in groups opt out of cover on the far side of their walls, which they can never reach.
        if (spec.coverInBounds && (cp.x < area.minX || cp.x > area.maxX || cp.z < area.minZ || cp.z > area.maxZ)) {
          continue;
        }

        // Avoid picking a cover point currently occupied by another living ally.
        let occupied = false;
        for (let j = 0; j < enemies.length; j++) {
          const other = enemies[j];
          if (other.id === spec.id || other.timeline !== era || other.state === ENEMY_STATES.DEAD) {
            continue;
          }
          const to = other.destination;
          if (Math.hypot(other.pos.x - cp.x, other.pos.z - cp.z) < 1.2 || (to && Math.hypot(to.x - cp.x, to.z - cp.z) < 1.2)) {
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
        if (tactical && (distFromThreat > tune.attackRange || !reachable(collision, cp.x, cp.z))) continue;

        // Prefer full-height cover that is nearby and not directly on top of the threat.
        const score = distFromSelf - (blocksStand ? 2.5 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = cp;
        }
      }

      return best;
    }

    const distTo = (p) => Math.hypot(p.x - pos.x, p.z - pos.z);
    const mates = [];
    function squadPositions() {
      mates.length = 0;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.pos !== pos && e.active && e.timeline === era && e.state !== ENEMY_STATES.DEAD) mates.push(e.pos);
      }
      return mates;
    }

    function trySeekCover(collision, threatPos) {
      if (state === ENEMY_STATES.DEAD || state === ENEMY_STATES.COVER || coverCooldownTimer > 0) {
        return false;
      }
      const cp = findBestCoverPoint(collision, threatPos) ?? findBoxCover(collision, threatPos);
      if (!cp) return false;
      takeCover(cp, false);
      return true;
    }

    function takeCover(cp, tactical) {
      if (!isLastCover(cp)) coverBursts = 0;
      if (!reachable(getCollisionForTimeline(era), cp.x, cp.z)) via.on = false; // he steers along whatever is in the way
      activeCoverPoint = lastCover = cp;
      coverTactical = tactical;
      if (state === ENEMY_STATES.COVER) state = ENEMY_STATES.ATTACK; // from one cover straight to the next
      enterState(ENEMY_STATES.COVER);
    }

    /** A straight walk to (x, z) with room for his shoulders and floor all the way. There is no pathfinding. */
    function pathClear(collision, x, z, fromX = pos.x, fromZ = pos.z) {
      if (!collision) return true;
      const dx = x - fromX;
      const dz = z - fromZ;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) return true;
      for (let side = -1; side <= 1; side += 2) {
        probe.set(fromX - (dz / d) * side * 0.34, pos.y + 0.5, fromZ + (dx / d) * side * 0.34);
        if (collision.raycast(probe, _rayDir.set(dx / d, 0, dz / d), d)) return false;
      }
      for (let at = Math.min(1.2, d); ; at = Math.min(d, at + 1.2)) {
        const floor = collision.floorAt(fromX + (dx / d) * at, fromZ + (dz / d) * at, pos.y + 0.4, 0.1, 1);
        if (!(Math.abs(floor - pos.y) < 0.45)) return false;
        if (at >= d) return true;
      }
    }

    const isLastCover = (cp) => Boolean(lastCover) && Math.hypot(cp.x - lastCover.x, cp.z - lastCover.z) < 0.8;

    /** Straight there or round one corner, which is left in `via`. */
    function reachable(collision, x, z) {
      via.on = false;
      if (pathClear(collision, x, z)) return true;
      const dx = x - pos.x;
      const dz = z - pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const area = zone();
      for (const off of [1.6, -1.6, 3.2, -3.2]) {
        const mx = pos.x + dx * 0.5 - (dz / d) * off;
        const mz = pos.z + dz * 0.5 + (dx / d) * off;
        if (area && (mx < area.minX || mx > area.maxX || mz < area.minZ || mz > area.maxZ)) continue;
        if (!pathClear(collision, mx, mz) || !pathClear(collision, x, z, mx, mz)) continue;
        via.x = mx;
        via.z = mz;
        via.on = true;
        return true;
      }
      return false;
    }

    const boxes = [];
    /** Cover nobody had to place: behind the nearest planter, crate or drum that stands between him and Holt. */
    function findBoxCover(collision, threat) {
      if (!collision?.boxes) return null;
      const area = zone();
      boxes.length = 0;
      for (let i = 0; i < collision.boxes.length; i++) {
        const b = collision.boxes[i];
        const top = b.maxY - pos.y;
        if (top < 0.95 || top > 3.2 || b.minY > pos.y + 0.3) continue;
        const w = b.maxX - b.minX;
        const l = b.maxZ - b.minZ;
        if (Math.max(w, l) < 0.9 || Math.max(w, l) > 7) continue;
        const cx = (b.minX + b.maxX) / 2;
        const cz = (b.minZ + b.maxZ) / 2;
        const far = Math.hypot(cx - threat.x, cz - threat.z);
        if (Math.hypot(cx - pos.x, cz - pos.z) > tune.tacticalCoverRange || far < 5 || far > tune.attackRange) continue;
        // Out of the far side of the box along the line from Holt, and a shoulder's width on.
        const ux = (cx - threat.x) / far;
        const uz = (cz - threat.z) / far;
        const out = Math.min(w / 2 / Math.max(1e-3, Math.abs(ux)), l / 2 / Math.max(1e-3, Math.abs(uz))) + tune.radius + 0.25;
        const x = cx + ux * out;
        const z = cz + uz * out;
        if (area && (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ)) continue;
        boxes.push({ x, y: pos.y, z, own: true, away: Math.hypot(x - pos.x, z - pos.z) });
      }
      boxes.sort((a, b) => a.away - b.away);
      for (let i = 0; i < boxes.length && i < 5; i++) {
        const cp = boxes[i];
        if (isLastCover(cp) || collision.testOverlap(cp.x, pos.y + 0.05, cp.z, tune.radius * 0.9, tune.height)) continue;
        if (enemies.some((e) => e.pos !== pos && e.active && e.timeline === era && e.state !== ENEMY_STATES.DEAD && Math.hypot((e.destination ?? e.pos).x - cp.x, (e.destination ?? e.pos).z - cp.z) < 1.4)) continue;
        if (coverHides(collision, cp) && reachable(collision, cp.x, cp.z)) return cp;
      }
      return null;
    }

    /** Standing at (x, z) he could see and shoot at where Holt was last. */
    function firesFrom(collision, x, z) {
      _vecA.set(x, pos.y + tune.eyeHeight, z);
      _vecB.set(lastKnownPos.x, lastKnownPos.y + (player.targetEyeHeight || PLAYER_TUNING.standEyeHeight) * 0.85, lastKnownPos.z);
      return hasUnobstructedLOS(collision, _vecA, _vecB, 0.35);
    }

    function setGoal(x, z, seconds) {
      goal.x = x;
      goal.z = z;
      goal.time = seconds;
      blockedTime = 0;
    }

    /** Another firing position round Holt, on his own ground and clear of the squad. */
    function findFiringSpot(collision) {
      const area = zone();
      const bearing = Math.atan2(pos.x - lastKnownPos.x, pos.z - lastKnownPos.z);
      const range = Math.hypot(pos.x - lastKnownPos.x, pos.z - lastKnownPos.z);
      const side = pickStrafeSign(pos, lastKnownPos, squadPositions(), Math.random() < 0.5 ? 1 : -1);
      for (let i = 0; i < 6; i++) {
        const turnBy = (i % 2 ? side : -side) * (0.25 + Math.random() * 0.6);
        const reach = clamp(range + (Math.random() - 0.6) * 6, tune.preferredRangeMin * 0.8, Math.max(tune.preferredRangeMax, range));
        let dx = lastKnownPos.x + Math.sin(bearing + turnBy) * reach - pos.x;
        let dz = lastKnownPos.z + Math.cos(bearing + turnBy) * reach - pos.z;
        const shorten = Math.min(1, 7 / Math.max(0.1, Math.hypot(dx, dz)));
        dx *= shorten;
        dz *= shorten;
        let x = pos.x + dx;
        let z = pos.z + dz;
        if (area) {
          x = clamp(x, Math.min(pos.x, area.minX + 0.4), Math.max(pos.x, area.maxX - 0.4));
          z = clamp(z, Math.min(pos.z, area.minZ + 0.4), Math.max(pos.z, area.maxZ - 0.4));
        }
        if (Math.hypot(x - pos.x, z - pos.z) < 1.8) continue;
        if (Math.hypot(x - lastKnownPos.x, z - lastKnownPos.z) < 4) continue;
        if (enemies.some((e) => e.pos !== pos && e.active && e.timeline === era && e.state !== ENEMY_STATES.DEAD && Math.hypot((e.destination ?? e.pos).x - x, (e.destination ?? e.pos).z - z) < 2)) continue;
        if (!pathClear(collision, x, z) || !firesFrom(collision, x, z)) continue;
        setGoal(x, z, tune.repositionTime);
        return true;
      }
      return false;
    }

    /** True while half the squad or more is already changing places: the rest keep Holt's head down. */
    function squadMoving() {
      let near = 0;
      let moving = 0;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.pos === pos || !e.active || e.timeline !== era || e.groupId !== groupId || e.state === ENEMY_STATES.DEAD) continue;
        near += 1;
        if (e.destination) moving += 1;
      }
      return moving > 0 && moving * 2 >= near + 1;
    }

    /** Cover close by or, failing that, another angle. True if he has gone into cover. */
    function reposition(collision, preferCover = Math.random() < 0.6) {
      movesSinceBurst += 1;
      if (preferCover) {
        const back = lastCover && coverBursts < tune.burstsPerCover && distTo(lastCover) < 4;
        const cp = back ? lastCover : (findBestCoverPoint(collision, lastKnownPos, true) ?? findBoxCover(collision, lastKnownPos));
        if (cp && !(back && !coverHides(collision, cp))) {
          takeCover(cp, true);
          return true;
        }
      }
      findFiringSpot(collision);
      return false;
    }

    function coverHides(collision, cp) {
      _vecA.set(cp.x, (cp.y ?? pos.y) + 0.95, cp.z);
      _vecB.set(lastKnownPos.x, lastKnownPos.y + 1.55, lastKnownPos.z);
      return !hasUnobstructedLOS(collision, _vecA, _vecB, 0.3);
    }

    /** Out from behind cover he cannot shoot over: a step or two to whichever side sees Holt. */
    function stepOut(collision) {
      const a = Math.atan2(lastKnownPos.x - pos.x, lastKnownPos.z - pos.z);
      const first = Math.random() < 0.5 ? 1 : -1;
      const area = zone();
      for (const d of [0.9, -0.9, 1.6, -1.6, 2.4, -2.4]) {
        const x = pos.x + Math.cos(a) * d * first;
        const z = pos.z - Math.sin(a) * d * first;
        if (area && (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ)) continue;
        if (!firesFrom(collision, x, z) || !pathClear(collision, x, z)) continue;
        setGoal(x, z, 1.6);
        return;
      }
    }

    /**
     * Fires one hitscan round in the enemy's own timeline with accuracy tightening over
     * continuous sight and hit probability penalized by distance, player speed, and sliding.
     */
    function fireEnemyShot(collision, activeTimeline) {
      if (state === ENEMY_STATES.DEAD || era !== activeTimeline || !player || player.dead) {
        return;
      }

      const muzzlePos = getMuzzleWorldPosition(_muzzleWorld);
      lastShotOrigin.copy(muzzlePos);
      const targetEyeY = player.pos.y + (player.targetEyeHeight || PLAYER_TUNING.standEyeHeight) * (headOnly ? 1 : 0.82);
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
        tuning: tune,
      });

      // Check world cover obstruction along the direct line to player first.
      const directWallHit = collision
        ? collision.raycast(muzzlePos, _rayDir, Math.max(0.1, distToPlayer - 0.35))
        : null;

      // Shrink yaw/pitch error the longer the enemy keeps the player in sight.
      const focusT = clamp(sightDuration / tune.aimFocusSeconds, 0, 1);
      const spreadRad = lerp(tune.aimSpreadMaxRad, tune.aimSpreadMinRad, focusT);

      // Orthonormal basis for angular yaw/pitch perturbation.
      _rightVec.crossVectors(_rayDir, _worldUp);
      if (_rightVec.lengthSq() < 1e-4) {
        _rightVec.set(1, 0, 0);
      } else {
        _rightVec.normalize();
      }
      _upVec.crossVectors(_rightVec, _rayDir).normalize();

      const willHitPlayer = !directWallHit && Math.random() < hitChance * (headOnly ? 0.6 : 1);
      let hitPoint = null;
      let hitNormal = null;
      let didHitWorld = false;
      let hitDoor = false;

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

        player.applyDamage(tune.shotDamage, {
          sourcePos: pos,
          sourceId: spec.id,
          timeline: era,
        });
        audio?.playPlayerHurt?.(tune.shotDamage);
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
          hitDoor = worldHit.box?.tag === 'door';
        } else {
          hitPoint = _vecC.copy(muzzlePos).addScaledVector(_vecB, 42);
        }
      }

      shotsFired += 1;
      shotFlashTimer = 0.055;
      pose.shotKick = 1;
      visual.onShot();

      fx?.spawnEnemyShot?.({
        start: muzzlePos,
        hitPoint,
        hitNormal,
        didHit: didHitWorld,
        decal: !hitDoor,
        timeline: era,
      });
      audio?.playEnemyShot?.(muzzlePos, { timeline: era, profile: gun });
    }

    /** Side with more room to slip past what is in the way: +1 or -1 for wall-tangent steering. */
    function clearerSide(collision, dirX, dirZ) {
      const room = (sign) => {
        probe.set(pos.x, pos.y + 0.6, pos.z);
        _rayDir.set(dirX * 0.45 - dirZ * sign * 0.85, 0, dirZ * 0.45 + dirX * sign * 0.85).normalize();
        return collision.raycast(probe, _rayDir, 2.4)?.distance ?? 2.4;
      };
      const gain = room(1) - room(-1);
      return Math.abs(gain) < 0.25 ? -wallAvoidSign : Math.sign(gain);
    }

    function moveTowards(targetX, targetZ, wantedSpeed, dt, collision) {
      // A hit breaks the stride for a moment.
      const moveSpeed = wantedSpeed * (flinchAge < STAGGER_TIME ? lerp(0.3, 1, flinchAge / STAGGER_TIME) : 1);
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

      // Files on a scripted route stay tight; everyone else keeps elbow room.
      const spacing = retreatRoute || (spec.route && routeIndex < spec.route.length) ? 1.35 : 1.65;
      // Anti-stacking repulsion from other living enemies in the same timeline.
      for (let i = 0; i < enemies.length; i++) {
        const other = enemies[i];
        if (other.id === spec.id || other.timeline !== era || other.state === ENEMY_STATES.DEAD) {
          continue;
        }
        const sx = pos.x - other.pos.x;
        const sz = pos.z - other.pos.z;
        const sDist = Math.hypot(sx, sz);
        if (sDist > 1e-4 && sDist < spacing) {
          const push = ((spacing - sDist) / spacing) * 1.4;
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
      const slowing = Math.hypot(targetVx, targetVz) < Math.hypot(vel.x, vel.z) - 0.05;
      approachVelocity(vel, targetVx, targetVz, slowing ? 11 : 10, slowing ? 20 : 16, dt);

      let dy = 0;
      if (!grounded) {
        dy = vel.y * dt - 0.5 * tune.gravity * dt * dt;
        vel.y -= tune.gravity * dt;
      }

      if (collision) {
        const res = collision.moveCapsule(pos, vel, dt, {
          radius: tune.radius,
          height: tune.height,
          stepHeight: 0.35,
          groundSnap: 0.35,
          wasGrounded: grounded,
          dyOverride: dy,
        });
        grounded = res.grounded;
        hitWallNow = res.hitWall;
        if (res.hitWall && dist > 0.8 && wallAvoidTimer <= 0) {
          wallAvoidTimer = 0.45;
          wallAvoidSign = clearerSide(collision, dx / dist, dz / dist);
        }
      } else {
        pos.x += vel.x * dt;
        pos.z += vel.z * dt;
        pos.y = Math.max(0, pos.y + dy);
        grounded = pos.y <= 0.01;
        if (grounded) vel.y = 0;
      }

      // Clamp to navigable bounds (optional per-spec bounds for Sealing sections, or Merrow block default).
      const area = zone();
      if (area && !retreatRoute) {
        const bx = clamp(pos.x, area.minX, area.maxX);
        const bz = clamp(pos.z, area.minZ, area.maxZ);
        if (bx !== pos.x) vel.x = 0;
        if (bz !== pos.z) vel.z = 0;
        hitWallNow ||= bx !== pos.x || bz !== pos.z;
        pos.x = bx;
        pos.z = bz;
      } else if (groupId === 'merrow') {
        pos.x = clamp(pos.x, -17.2, 17.2);
        pos.z = clamp(pos.z, -9.6, 8.8);
      }
    }

    /** A clear line to Holt's chest or, over cover he is shooting across himself, to his eyes. */
    function canSee(collision) {
      const eye = player.targetEyeHeight || PLAYER_TUNING.standEyeHeight;
      _vecA.set(pos.x, pos.y + tune.eyeHeight - crouchBlend * 0.34, pos.z);
      _vecB.set(player.pos.x, player.pos.y + eye * 0.85, player.pos.z);
      headOnly = false;
      if (hasUnobstructedLOS(collision, _vecA, _vecB, 0.35)) return true;
      _vecB.y = player.pos.y + eye;
      headOnly = hasUnobstructedLOS(collision, _vecA, _vecB, 0.35);
      return headOnly;
    }

    /** Word of Holt reaches him in `delay` seconds: a shot, a shout, a squad mate going down. */
    function hear(at, delay) {
      if (!active || state === ENEMY_STATES.DEAD || retreatRoute) return;
      heardPos.set(at.x, at.y ?? 0, at.z);
      if (hearTimer <= 0) hearTimer = Math.max(0.01, delay);
    }

    /** Tells the rest of his group. They do not pass it on, so one shot does not wake a whole level. */
    function tellSquad() {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.pos === pos || !e.active || e.groupId !== groupId || e.timeline !== era || e.state !== ENEMY_STATES.IDLE) continue;
        const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
        if (d <= tune.squadAlertRange) e.hear(lastKnownPos, 0.25 + d * 0.02 + Math.random() * 0.3);
      }
    }

    function updatePerception(dt, collision, activeTimeline) {
      if (state === ENEMY_STATES.DEAD) {
        hasLineOfSight = false;
        return;
      }

      // Strictly isolate perception to the enemy's own timeline and living player.
      if (era !== activeTimeline || !player || player.dead) {
        hasLineOfSight = false;
        sightDuration = Math.max(0, sightDuration - dt * 2.0);
        memoryTimer = Math.max(0, memoryTimer - dt);
        sameEra = era === activeTimeline;
        hearTimer = 0;
        return;
      }

      const dx = player.pos.x - pos.x;
      const dz = player.pos.z - pos.z;
      const horizDist = Math.hypot(dx, dz);
      if (!sameEra) {
        // Holt has just stepped into this era. Whoever was after him picks it up again, and a surge close by is heard.
        sameEra = true;
        const near = horizDist <= tune.shiftHearingRange && Math.abs(player.pos.y - pos.y) < 3;
        if (near || (alerted && horizDist <= tune.sightRange)) hear(player.pos, alerted ? 0.15 : 0.5);
      }
      if (hearTimer > 0) {
        hearTimer -= dt;
        if (hearTimer <= 0) {
          hearTimer = 0;
          alertToward(heardPos);
        }
      }

      // The cone is for spotting Holt in the first place: with a clear view of him, somebody outside it only takes
      // longer to notice. A soldier who is already fighting knows where to look.
      const engaged = state !== ENEMY_STATES.IDLE;
      let seesPlayer = false;
      if ((provoked > 0 || horizDist <= (alerted ? tune.alertSightRange : tune.sightRange)) && canSee(collision)) {
        const dot = Math.sin(yaw) * dx + Math.cos(yaw) * dz;
        if (engaged || horizDist < 2.2 || dot >= tune.sightHalfConeCos * horizDist) seesPlayer = true;
        else {
          noticeTime += dt;
          seesPlayer = noticeTime >= (alerted ? 0 : lerp(tune.noticeNear, tune.noticeFar, clamp(horizDist / tune.sightRange, 0, 1)));
        }
      } else noticeTime = Math.max(0, noticeTime - dt);

      hasLineOfSight = seesPlayer;
      lostSightTime = seesPlayer ? 0 : lostSightTime + dt;
      if (seesPlayer) {
        vantageAge += dt;
        if (vantageAge > 0.5) {
          vantageAge = 0;
          vantage.x = seenFrom.x;
          vantage.z = seenFrom.z;
          vantage.known = vantage.x !== 0 || vantage.z !== 0;
          seenFrom.x = pos.x;
          seenFrom.z = pos.z;
        }
        lastKnownPos.copy(player.pos);
        memoryTimer = tune.memoryDuration;
        sightDuration = Math.min(tune.aimFocusSeconds + 2.0, sightDuration + dt);
      } else {
        sightDuration = Math.max(0, sightDuration - dt * 1.5);
        memoryTimer = Math.max(0, memoryTimer - dt);
      }
    }

    /** Refreshes `travel` from where the last tick actually took the soldier. */
    function measureTravel(fromX, fromZ, dt) {
      const k = 1 - Math.exp(-24 * dt);
      travel.x += ((pos.x - fromX) / dt - travel.x) * k;
      travel.z += ((pos.z - fromZ) / dt - travel.z) * k;
      const wish = Math.hypot(vel.x, vel.z);
      const blocked = hitWallNow || (wish > 0.5 && Math.hypot(pos.x - fromX, pos.z - fromZ) < wish * dt * 0.4);
      blockedTime = blocked ? blockedTime + dt : 0;
      hitWallNow = false;
    }

    /** Sets off for the last place he had Holt in plain view from. Once per loss: seeing him again renews it. */
    function backToVantage(collision) {
      if (!vantage.known || distTo(vantage) < 0.3 || !reachable(collision, vantage.x, vantage.z)) return false;
      vantage.known = false;
      setGoal(via.on ? via.x : vantage.x, via.on ? via.z : vantage.z, 4);
      memoryTimer = Math.max(memoryTimer, 3);
      return true;
    }

    /** Lost him: works his own ground in short moves, looking toward where Holt was last, until he turns up again. */
    function search(dt, collision) {
      searchTimer -= dt;
      const arrived = Math.hypot(searchX - pos.x, searchZ - pos.z) < 0.5 || blockedTime > 0.6;
      if (searchTimer <= 0) {
        const area = zone();
        for (let i = 0; i < 4; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 2 + Math.random() * 3;
          searchX = clamp(pos.x + Math.sin(a) * r, area.minX + 0.3, area.maxX - 0.3);
          searchZ = clamp(pos.z + Math.cos(a) * r, area.minZ + 0.3, area.maxZ - 0.3);
          if (Math.hypot(searchX - pos.x, searchZ - pos.z) > 1.5) break; // not a shuffle against the edge
        }
        searchTimer = 2.6 + Math.random() * 1.8;
        blockedTime = 0;
      } else if (arrived) {
        searchX = pos.x;
        searchZ = pos.z;
        const sweep = Math.sin(stateTime * 1.3 + breathPhase) * 0.7;
        yaw = turnBody(Math.atan2(lastKnownPos.x - pos.x, lastKnownPos.z - pos.z) + sweep, 4, dt);
        moveTowards(pos.x, pos.z, 0, dt, collision);
        return;
      }
      yaw = turnBody(Math.atan2(searchX - pos.x, searchZ - pos.z), 5, dt);
      moveTowards(searchX, searchZ, tune.patrolSpeed, dt, collision);
    }

    function fillAnimContext(dt) {
      animCtx.state = state;
      animCtx.attackPhase = attackPhase;
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      animCtx.speed = Math.hypot(travel.x, travel.z);
      animCtx.fwdSpeed = travel.x * fwdX + travel.z * fwdZ;
      // Model right is local -X: (-cos yaw, 0, sin yaw) in world.
      animCtx.rightSpeed = -travel.x * fwdZ + travel.z * fwdX;
      animCtx.crouch = shownCrouch();
      animCtx.deathAge = deathAge;
      // Hit stagger: a short shove along the bullet that the feet step to catch.
      const shove = flinchAge < 0.5 && state !== ENEMY_STATES.DEAD ? Math.sin((flinchAge / 0.5) * Math.PI) * flinchPower : 0;
      const amp = shove * (flinchZone === 'torso' ? 0.24 : flinchZone === 'leg' ? 0.1 : 0.14);
      const g = animCtx.gait;
      g.x = pos.x + flinchDirX * amp;
      g.y = drawnY;
      animCtx.rootY = drawnY;
      g.z = pos.z + flinchDirZ * amp;
      g.yaw = yaw;
      g.vx = travel.x;
      g.vz = travel.z;
      g.crouch = animCtx.crouch;
      animCtx.shiftX = flinchDirX * amp * 0.6;
      animCtx.shiftZ = flinchDirZ * amp * 0.6;
      animCtx.dip = flinchZone === 'leg' ? shove * 0.18 : shove * 0.05;
      animCtx.dip += pose.brace * 0.045;
      animCtx.peekSide = peekShift();
      animCtx.fall = fallName;
      animCtx.pose = pose;
      // Only animate what can be seen: active, on the timeline being rendered, not faded out.
      animCtx.animate = active && group.visible && era === lastActiveTimeline;
      animCtx.far = player
        ? Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) > ANIM_FAR_DISTANCE
        : false;
      return dt;
    }

    function wrapPi(a) {
      a = (a + Math.PI) % (Math.PI * 2);
      if (a < 0) a += Math.PI * 2;
      return a - Math.PI;
    }

    function stepPose(dt) {
      if (dt <= 0) return;
      const t = elapsedTotal;
      // Breathing and a slow weight shift while standing.
      const speed = Math.hypot(vel.x, vel.z);
      const still = clamp(1 - speed / 0.8, 0, 1);
      pose.breathY = Math.sin(t * 1.7 + breathPhase) * 0.006 * still;
      pose.weightShiftX = Math.sin(t * 0.55 + breathPhase) * 0.018 * still;

      // Upper body and head aim: head leads toward the last known player position, torso follows
      // part way, so turning reads as a person looking before the hips catch up.
      let wantAim = yaw;
      const tracking =
        player &&
        (state === ENEMY_STATES.ATTACK ||
          state === ENEMY_STATES.ALERT ||
          state === ENEMY_STATES.COVER ||
          (state === ENEMY_STATES.CHASE && hasLineOfSight));
      if (tracking) wantAim = Math.atan2(lastKnownPos.x - pos.x, lastKnownPos.z - pos.z);
      else if (state === ENEMY_STATES.IDLE && speed < 0.3) {
        wantAim = yaw + Math.sin(t * 0.6 + breathPhase) * 0.35; // idle scan
      }
      aimYaw = dampAngle(aimYaw, wantAim, tracking ? 14 : 7, dt); // eyes and shoulders lead the hips
      const off = clamp(wrapPi(aimYaw - yaw), -0.9, 0.9);
      pose.torsoYawOffset = off * 0.6;
      pose.headYawOffset = off * 0.4; // on top of the torso

      // Lean into turns and into strafes.
      const yawRate = wrapPi(yaw - prevYaw) / dt;
      prevYaw = yaw;
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      const rightSpeed = -vel.x * fwdZ + vel.z * fwdX;
      const fwdSpeed = vel.x * fwdX + vel.z * fwdZ;
      pose.leanRoll = damp(pose.leanRoll, clamp(-yawRate * 0.045 - rightSpeed * 0.035, -0.16, 0.16), 8, dt);
      pose.leanPitch = damp(pose.leanPitch, clamp(fwdSpeed * 0.022, -0.05, 0.1), 6, dt);

      // Aim pitch toward the player's chest.
      let wantPitch = 0;
      if (tracking) {
        const eyeY = pos.y + tune.eyeHeight - crouchBlend * 0.34;
        const tgtY = lastKnownPos.y + (player.targetEyeHeight || PLAYER_TUNING.standEyeHeight) * 0.8;
        const horiz = Math.max(0.5, Math.hypot(lastKnownPos.x - pos.x, lastKnownPos.z - pos.z));
        wantPitch = clamp(Math.atan2(tgtY - eyeY, horiz), -0.45, 0.45);
      }
      pose.aimPitch = damp(pose.aimPitch, wantPitch, 6, dt);

      // Recoil kick decays quickly.
      pose.shotKick = Math.max(0, pose.shotKick - dt * 7);
      // Wind-up before a burst: settle into the weapon, hold it through the burst, then ease off.
      const firing = state === ENEMY_STATES.ATTACK && (attackPhase === 'telegraph' || attackPhase === 'burst');
      pose.brace = damp(pose.brace, firing ? 1 : 0, firing ? 11 : 5, dt);

      // Directional flinch: snaps away from the bullet, then recovers.
      flinchAge += dt;
      const settle = 1 - smooth01((flinchAge - 0.4) / 0.2);
      const f = Math.exp(-flinchAge * 6) * Math.min(1, flinchAge / 0.045) * settle * (speed > 0.6 ? 1.45 : 1.15) * flinchPower;
      const head = flinchZone === 'head';
      const arm = flinchZone === 'arm';
      pose.flinchRoll = f * flinchSide * (flinchZone === 'leg' ? 0.3 : 0.16);
      pose.flinchPitch = f * flinchFront * (head ? 0.22 : flinchZone === 'torso' ? 0.34 : 0.1);
      if (flinchZone === 'leg') pose.flinchPitch = f * 0.26; // folds forward over the hit leg
      pose.flinchTwist = f * flinchSide * (arm ? 0.55 : 0.18);
      pose.headSnap = f * (head ? 1.3 : 0.35);
      if (tether?.phase === 'snapped') {
        // Reeling: doubled over and swaying, but upright enough to stay inside his hit volumes.
        const reel = smooth01((tether.timer / tether.duration) * 1.6);
        pose.flinchPitch += reel * 0.2;
        pose.flinchRoll += reel * 0.13 * Math.sin(t * 9);
        pose.flinchTwist += reel * 0.24 * Math.sin(t * 6.5 + 1);
        pose.headSnap += reel * 0.5;
      }

      // Cover peek: lean out to the side while holding cover, back in between.
      let wantPeek = 0;
      if (state === ENEMY_STATES.COVER && coverReached) {
        peekPhase += dt;
        const cyc = peekPhase % 2.6;
        wantPeek = cyc > 1.3 ? Math.sin(((cyc - 1.3) / 1.3) * Math.PI) : 0;
      }
      peekAmount = damp(peekAmount, wantPeek, 7, dt);

      // Death: the visual topples the body; these layers let the spine, head and arms go limp.
      const d = pose.death;
      if (state === ENEMY_STATES.DEAD) {
        deathPoseAge += dt;
        const e = smooth01(deathPoseAge / 0.6);
        // The limbs trail the fall, then the body jolts once as it lands.
        const fall = FALLS[fallName];
        const falling = clamp((deathPoseAge - fall.start) / fall.dur, 0, 1);
        const landed = Math.max(0, deathPoseAge - fall.start - fall.dur);
        const jolt = landed > 0 ? Math.exp(-landed * 9) * Math.sin(landed * 22) : 0;
        const trail = Math.sin(falling * Math.PI) * 0.4;
        const fwd = fallName === 'forward' || fallName === 'knees';
        const back = fallName === 'back';
        d.active = true;
        d.pelvisDrop = 0;
        d.torsoPitch = e * (fwd ? 0.22 : back ? -0.2 : 0) + jolt * (fwd ? -0.12 : back ? 0.14 : 0);
        d.torsoRoll = deathSide * 0.2 * e;
        d.torsoYaw = deathSide * 0.25 * e;
        d.headPitch = e * (back ? -0.35 : fwd ? 0.3 : 0.3 * deathBack) + (jolt * 0.4 + trail * 0.5) * (fwd ? -1 : 1);
        d.headRoll = deathSide * 0.35 * e;
        d.hipPitchL = 0;
        d.hipPitchR = 0;
        d.kneeBendL = 0;
        d.kneeBendR = 0;
        d.armRaiseL = e * (fwd ? 0.7 : 0.25) + trail * 0.8;
        d.armRaiseR = e * (fwd ? 0.4 : 0.1) + trail * 0.5;
        d.armOutL = e * (back ? 0.75 : 0.3) + trail + jolt * 0.2;
        d.armOutR = e * (back ? 0.6 : 0.2) + trail * 0.7 + jolt * 0.2;
        pose.deathAdvancing = deathPoseAge < 0.6;
      } else {
        d.active = false;
        pose.deathAdvancing = false;
      }
      pose.peekLeanRad = peekAmount * 0.2 * peekSign;
      pose.dirty = true;
    }

    function updateVisuals(dt) {
      if (!turned) turn.rate = 0;
      turned = false;
      // Falls and big drops are followed exactly; steps are eased.
      if (!grounded || Math.abs(pos.y - drawnY) > 0.5) drawnY = pos.y;
      else drawnY = damp(drawnY, pos.y, 15, dt);
      group.position.set(pos.x, drawnY, pos.z);
      group.rotation.y = yaw;
      stepPose(dt);
      if (state === ENEMY_STATES.DEAD) {
        // Death clip plays once and clamps on its last frame; corpse holds for 8 s, then fades.
        deathAge += dt;
        visual.update(fillAnimContext(dt), animCtx);
        contactShadow.visible = deathAge < 0.7 && !usingFadeMat;

        if (deathAge >= tune.corpseHoldDuration) {
          const fadeT = clamp(
            (deathAge - tune.corpseHoldDuration) / tune.corpseFadeDuration,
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
        return;
      }

      const targetCrouch = state === ENEMY_STATES.COVER && coverReached ? 1.0 : 0.0;
      crouchBlend = damp(crouchBlend, targetCrouch, 9, dt);

      visual.update(fillAnimContext(dt), animCtx);

      const lasing = state === ENEMY_STATES.ATTACK && attackPhase === 'telegraph' && player && lastActiveTimeline === era;
      beam.visible = Boolean(lasing && group.visible && visual.root.visible);
      if (beam.visible) {
        const t = clamp(1 - telegraphTimer / tune.telegraphDuration, 0, 1);
        getMuzzleWorldPosition(beam.position);
        _vecA.copy(lastKnownPos);
        _vecA.y += (player.targetEyeHeight || PLAYER_TUNING.standEyeHeight) * 0.78;
        beam.lookAt(_vecA);
        const reach = beam.position.distanceTo(_vecA);
        const width = laserWidth(t, reach, marksman);
        beam.scale.set(width, width, Math.max(0.5, reach - 0.6));
      }

      // Warm muzzle glint sprite during telegraph windup or burst shot flash.
      if (shotFlashTimer > 0) {
        shotFlashTimer = Math.max(0, shotFlashTimer - dt);
        glintSprite.visible = true;
        const s = 0.34 + (shotFlashTimer / 0.055) * 0.16;
        glintSprite.scale.set(s, s, 1);
        glintMat.opacity = 1.0;
        glintMat.rotation = Math.random() * Math.PI * 2;
      } else if (state === ENEMY_STATES.ATTACK && attackPhase === 'telegraph') {
        const progress = clamp(1 - telegraphTimer / tune.telegraphDuration, 0, 1);
        const pulse = 0.88 + 0.12 * Math.sin(progress * Math.PI * 6);
        const scale = lerp(0.14, 0.5, progress) * pulse;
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
      measureTravel(tickX, tickZ, dt); // what the previous tick did
      tickX = pos.x;
      tickZ = pos.z;
      lastActiveTimeline = activeTimeline;
      elapsedTotal += dt;
      stateTime += dt;
      if (coverCooldownTimer > 0) {
        coverCooldownTimer = Math.max(0, coverCooldownTimer - dt);
      }

      provoked = Math.max(0, provoked - dt);
      if (goal.time > 0) goal.time = Math.max(0, goal.time - dt);

      const collision = getCollisionForTimeline(era);

      if (state === ENEMY_STATES.DEAD) {
        // Momentum runs out as the body drops, and a soldier shot in the air still comes down.
        if (collision && (!grounded || (deathAge < 0.5 && Math.hypot(vel.x, vel.z) > 0.05))) moveTowards(pos.x, pos.z, 0, dt, collision);
        updateVisuals(dt);
        return;
      }

      // Prune hit timestamps older than 1 s.
      while (
        recentHitTimes.length > 0 &&
        elapsedTotal - recentHitTimes[0] > tune.coverHitBurstWindow
      ) {
        recentHitTimes.shift();
      }

      // 1. Perception update (strictly within enemy's own timeline).
      updatePerception(dt, collision, activeTimeline);
      if (tether && tickTether(dt, activeTimeline)) return;

      // Scripted fall back: no fighting unless he is shot, walk the points, then stand down on arrival.
      if (retreatRoute && provoked <= 0) {
        attackPhase = 'idle';
        hasLineOfSight = false;
        const wp = retreatRoute[retreatIndex];
        if (!wp || Math.hypot(wp.x - pos.x, wp.z - pos.z) < 0.7) {
          retreatIndex += 1;
          if (retreatIndex >= retreatRoute.length) {
            retreatRoute = null;
            setActive(false);
            return;
          }
        }
        const next = retreatRoute[retreatIndex];
        yaw = turnBody(Math.atan2(next.x - pos.x, next.z - pos.z), tune.turnRate, dt);
        enterState(ENEMY_STATES.CHASE);
        moveTowards(next.x, next.z, tune.chaseSpeed * 1.15, dt, collision);
        updateVisuals(dt);
        return;
      }

      // Scripted entry (spec.route): walk the waypoints before fighting, since there is no pathfinding.
      // Once on the ground, or with Holt right there, sighting him ends it early. So does being shot, anywhere: this
      // returns before the state machine below, and a man who keeps walking his route while hit looks deaf.
      if (!routeHeld && spec.route && routeIndex < spec.route.length) {
        const wp = spec.route[routeIndex];
        const beside = player && distTo(player.pos) < 8 && Math.abs(player.pos.y - pos.y) < 1;
        if (hasLineOfSight && (pos.y < 0.5 || beside)) {
          routeIndex = spec.route.length;
        } else {
          // A point he cannot get to is skipped rather than walked at for ever.
          if (Math.hypot(wp.x - pos.x, wp.z - pos.z) < 0.7 || blockedTime > 1.2) {
            routeIndex += 1;
            blockedTime = 0;
          }
          yaw = turnBody(Math.atan2(wp.x - pos.x, wp.z - pos.z), tune.turnRate, dt);
          enterState(ENEMY_STATES.CHASE);
          moveTowards(wp.x, wp.z, tune.chaseSpeed, dt, collision);
          if (routeIndex >= spec.route.length && player) {
            lastKnownPos.copy(player.pos);
            memoryTimer = tune.memoryDuration;
          }
          updateVisuals(dt);
          return;
        }
      }

      // 2. State machine tick.
      const distToLastKnown = Math.hypot(lastKnownPos.x - pos.x, lastKnownPos.z - pos.z);
      const yawToLastKnown = Math.atan2(lastKnownPos.x - pos.x, lastKnownPos.z - pos.z);

      if (state === ENEMY_STATES.IDLE) {
        if (hasLineOfSight) {
          enterState(ENEMY_STATES.ALERT);
          tellSquad();
        } else if (alerted && spec.bounds && !tether?.crossings) {
          search(dt, collision);
        } else if (patrolPoints.length > 1 && !tether?.crossings) {
          const wp = patrolPoints[patrolIndex];
          const wpDist = Math.hypot(wp.x - pos.x, wp.z - pos.z);
          if (wpDist < 0.45 || blockedTime > 1) {
            if (Math.hypot(vel.x, vel.z) > 0.02) moveTowards(pos.x, pos.z, 0, dt, collision);
            patrolWaitTimer -= dt;
            if (patrolWaitTimer <= 0) {
              patrolIndex = (patrolIndex + 1) % patrolPoints.length;
              patrolWaitTimer = 2.0 + Math.random() * 1.4;
            }
          } else {
            const wpYaw = Math.atan2(wp.x - pos.x, wp.z - pos.z);
            yaw = turnBody(wpYaw, 4.5, dt);
            moveTowards(wp.x, wp.z, tune.patrolSpeed, dt, collision);
          }
        } else {
          if (Math.hypot(vel.x, vel.z) > 0.02) moveTowards(pos.x, pos.z, 0, dt, collision);
        }
      } else if (state === ENEMY_STATES.ALERT) {
        yaw = turnBody(yawToLastKnown, tune.turnRate * 1.35, dt);
        moveTowards(pos.x, pos.z, 0, dt, collision);
        alertTimer -= dt;
        if (alertTimer <= 0) {
          if (hasLineOfSight && (provoked > 0 || distToLastKnown <= tune.attackRange)) {
            enterState(ENEMY_STATES.ATTACK);
          } else if (memoryTimer > 0) {
            enterState(ENEMY_STATES.CHASE);
          } else {
            enterState(ENEMY_STATES.IDLE);
          }
        }
      } else if (state === ENEMY_STATES.CHASE) {
        // He fires as soon as he can, closing in as he does, and from wherever he is when the edge of his ground or a
        // crate keeps him from getting closer.
        if (hasLineOfSight && (provoked > 0 || distToLastKnown <= tune.attackRange || blockedTime > 0.3)) {
          enterState(ENEMY_STATES.ATTACK);
        } else if (memoryTimer <= 0 && !(era === activeTimeline && !player?.dead && backToVantage(collision))) {
          enterState(ENEMY_STATES.IDLE);
        } else if (goal.time > 0) {
          // Stepping out of cover, or crossing to another angle with something in between for a moment.
          yaw = turnBody(yawToLastKnown, tune.turnRate, dt);
          moveTowards(goal.x, goal.z, tune.strafeSpeed, dt, collision);
          if (distTo(goal) < 0.35 || blockedTime > 0.4) goal.time = 0;
        } else if (!hasLineOfSight && (distToLastKnown <= 1.25 || blockedTime > 0.9)) {
          // Reached the last known position, or as near as he can get, without spotting Holt: back to where he last had
          // him in his sights, or else scan until memory expires.
          if (backToVantage(collision)) {
            updateVisuals(dt);
            return;
          }
          blockedTime = Math.max(blockedTime, distToLastKnown > 1.25 ? 1 : 0) + dt;
          moveTowards(pos.x, pos.z, 0, dt, collision);
          yaw = turnBody(yaw + Math.sin(stateTime * 2.5) * 0.6, 3.0, dt);
        } else {
          yaw = turnBody(yawToLastKnown, tune.turnRate, dt);
          moveTowards(lastKnownPos.x, lastKnownPos.z, tune.chaseSpeed, dt, collision);
        }
      } else if (state === ENEMY_STATES.ATTACK) {
        // Abort attack if player left our timeline, died, or broke LOS.
        if (!hasLineOfSight && (lostSightTime > tune.sightGrace || era !== activeTimeline || player.dead)) {
          attackPhase = 'idle';
          telegraphTimer = 0;
          if (memoryTimer > 0) {
            enterState(ENEMY_STATES.CHASE);
            // Most often it is his own sidestep that put a post in the way: back where he could see, and the other way next.
            strafeSign = -strafeSign;
            if (goal.time <= 0 && era === activeTimeline && !player.dead) backToVantage(collision);
          } else {
            enterState(ENEMY_STATES.IDLE);
          }
        } else {
          yaw = turnBody(yawToLastKnown, tune.turnRate * 1.3, dt);

          // Hold the preferred engagement band with subtle lateral combat movement.
          strafeSwitchTimer -= dt;
          if (strafeSwitchTimer <= 0 || blockedTime > 0.12) {
            // Turn round at walls and zone edges; otherwise open out from the nearest squad mate.
            strafeSign = blockedTime > 0.12 ? -strafeSign : pickStrafeSign(pos, lastKnownPos, squadPositions(), -strafeSign);
            blockedTime = 0;
            strafeSwitchTimer = 1.4 + Math.random() * 1.2;
          }

          let targetX = pos.x;
          let targetZ = pos.z;
          let moveSpd = 0;
          // A marksman stands still to line up and fire, rifle at the shoulder.
          const planted = marksman && attackPhase !== 'cooldown' && attackPhase !== 'idle';
          if (planted) {
            moveSpd = 0;
          } else if (goal.time > 0) {
            targetX = goal.x;
            targetZ = goal.z;
            moveSpd = tune.chaseSpeed;
            if (distTo(goal) < 0.45 || blockedTime > 0.3) goal.time = 0;
          } else if (distToLastKnown > tune.preferredRangeMax) {
            targetX = lastKnownPos.x;
            targetZ = lastKnownPos.z;
            moveSpd = tune.chaseSpeed * 0.72;
          } else if (distToLastKnown < tune.preferredRangeMin * 0.75) {
            const awayX = pos.x - lastKnownPos.x;
            const awayZ = pos.z - lastKnownPos.z;
            const len = Math.max(0.1, Math.hypot(awayX, awayZ));
            targetX = pos.x + (awayX / len) * 3.0;
            targetZ = pos.z + (awayZ / len) * 3.0;
            moveSpd = tune.backpedalSpeed;
          } else if (attackPhase !== 'burst' || walkFire) {
            // Sidestep: quick between bursts, a slow walk with the rifle up while lining up and firing.
            const rightX = Math.cos(yaw);
            const rightZ = -Math.sin(yaw);
            // Drift back toward the middle of the band on the way, so squads do not bunch at its edges.
            const inward = clamp((distToLastKnown - bandMid) / bandHalf, -1, 1) * 0.9;
            targetX = pos.x + rightX * strafeSign * 2.0 + Math.sin(yaw) * inward;
            targetZ = pos.z + rightZ * strafeSign * 2.0 + Math.cos(yaw) * inward;
            moveSpd = attackPhase === 'cooldown' ? tune.strafeSpeed : tune.firingWalkSpeed;
          }
          moveTowards(targetX, targetZ, moveSpd, dt, collision);

          // Telegraph -> Burst -> Cooldown sub-cycle.
          if (attackPhase === 'telegraph') {
            telegraphTimer -= dt;
            if (telegraphTimer <= 0) {
              attackPhase = 'burst';
              burstShotsLeft =
                tune.burstMinShots +
                Math.floor(
                  Math.random() * (tune.burstMaxShots - tune.burstMinShots + 1)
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
                coverBursts += 1;
                movesSinceBurst = 0;
                walkFire = Math.random() < 0.5;
                burstCooldownTimer = lerp(
                  tune.burstCooldownMin,
                  tune.burstCooldownMax,
                  Math.random()
                );
                if (Math.random() < tune.repositionChance && !squadMoving() && reposition(collision)) {
                  updateVisuals(dt);
                  return;
                }
              } else {
                burstShotTimer = tune.burstShotInterval;
              }
            }
          } else if (attackPhase === 'cooldown') {
            burstCooldownTimer -= dt;
            if (burstCooldownTimer <= 0 && goal.time <= 0) {
              const displace = tune.coverEveryShots > 0 && shotsFired % tune.coverEveryShots === 0;
              if ((health < tune.coverHealthThreshold || displace) && coverCooldownTimer <= 0) {
                if (trySeekCover(collision, lastKnownPos)) {
                  updateVisuals(dt);
                  return;
                }
                // Nowhere to hide: at least not where Holt last saw him.
                if (marksman && movesSinceBurst === 0) reposition(collision, false);
              }
              if (goal.time <= 0) startTelegraph();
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
          if (!coverReached && covDist > 0.65 && (blockedTime > 0.7 || stateTime > 6)) {
            // No way through to it: fight from here instead of running on the spot.
            coverCooldownTimer = tune.coverCooldown;
            activeCoverPoint = null;
            enterState(hasLineOfSight ? ENEMY_STATES.ATTACK : ENEMY_STATES.CHASE);
          } else if (!coverReached && covDist > 0.65) {
            if (via.on && distTo(via) < 0.6) via.on = false;
            const next = via.on ? via : activeCoverPoint;
            const covYaw = Math.atan2(next.x - pos.x, next.z - pos.z);
            yaw = turnBody(covYaw, tune.turnRate, dt);
            moveTowards(
              next.x,
              next.z,
              tune.coverSpeed,
              dt,
              collision
            );
          } else {
            coverReached = true;
            moveTowards(pos.x, pos.z, 0, dt, collision);
            yaw = turnBody(yawToLastKnown, tune.turnRate, dt);
            // Cover that Holt can see into is no cover: get back to firing.
            coverWaitTimer -= hasLineOfSight ? dt * 2.5 : dt;
            if (coverWaitTimer <= 0) {
              if (!coverTactical) coverCooldownTimer = tune.coverCooldown;
              activeCoverPoint = null;
              const flanked = hasLineOfSight && !coverHides(collision, lastCover);
              if (flanked && movesSinceBurst < 2) {
                // Holt has come round the side of it: somewhere else, and only then back to firing.
                coverBursts = tune.burstsPerCover;
                if (reposition(collision, true)) {
                  updateVisuals(dt);
                  return;
                }
                enterState(ENEMY_STATES.CHASE);
              } else if (hasLineOfSight) {
                enterState(ENEMY_STATES.ATTACK);
              } else if (memoryTimer > 0) {
                enterState(ENEMY_STATES.CHASE);
                if (!firesFrom(collision, pos.x, pos.z)) stepOut(collision);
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
      const lean = peekShift();
      _localOrigin.x -= lean;
      _localDir
        .set(dir.x * cosY + dir.z * sinY, dir.y, -dir.x * sinY + dir.z * cosY)
        .normalize();

      const crouchDrop = shownCrouch() * COVER_CROUCH_DROP;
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
      _localHit.x += lean;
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

    function hit(point, _normal, damage = 24, isHead = false, shotOrigin = null) {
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

      // Bullet travel direction, for directional flinch and death slump.
      const from = shotOrigin || (player ? player.pos : null);
      let dirX = -Math.sin(yaw);
      let dirZ = -Math.cos(yaw);
      if (from) {
        const hx = (point?.x ?? pos.x) - from.x;
        const hz = (point?.z ?? pos.z) - from.z;
        const hl = Math.hypot(hx, hz);
        if (hl > 1e-4) {
          dirX = hx / hl;
          dirZ = hz / hl;
        }
      }
      // Side of the hit in soldier space (+X is soldier left).
      const localX = dirX * Math.cos(-yaw) + dirZ * Math.sin(-yaw);
      const localZ = -dirX * Math.sin(-yaw) + dirZ * Math.cos(-yaw);

      const killed = health <= 0;
      if (killed) {
        deathPoseAge = 0;
        deathSide = localX >= 0 ? 1 : -1;
        deathBack = localZ >= 0 ? 1 : -1;
        fallName = pickFall(dirX, dirZ, localX, localZ);
        enterState(ENEMY_STATES.DEAD);
        if (from) {
          lastKnownPos.set(from.x, from.y ?? 0, from.z);
          tellSquad();
        }
      } else {
        // Damage always gets through: no sight cone, distance, patrol or scripted walk keeps him from answering it.
        const onRoute = Boolean(spec.route) && routeIndex < spec.route.length && !routeHeld;
        const unaware = state === ENEMY_STATES.IDLE || onRoute || (retreatRoute && provoked <= 0);
        provoked = tune.provokedSeconds;
        if (onRoute) routeHeld = true;

        flinchPower = unaware ? 1.6 : 1;
        flinchAge = 0;
        flinchSide = localX >= 0 ? 1 : -1;
        flinchFront = localZ >= 0 ? 1 : -1;
        flinchDirX = dirX;
        flinchDirZ = dirZ;
        const hitY = (point?.y ?? pos.y + 1.1) - pos.y;
        const sideOff = point ? (point.x - pos.x) * Math.cos(yaw) - (point.z - pos.z) * Math.sin(yaw) : 0;
        flinchZone = isHead ? 'head' : hitY < 0.8 ? 'leg' : Math.abs(sideOff) > 0.17 ? 'arm' : 'torso';
        if (flinchZone === 'arm' || flinchZone === 'leg') flinchSide = sideOff >= 0 ? 1 : -1;
        // Short authored flinch one-shot that hands back to the current state's clip.
        visual.onHit(isHead);

        // Damage counts as perception and alerts the enemy toward the shot origin.
        const stimulus = shotOrigin || (player ? player.pos : null);
        if (stimulus) {
          lastKnownPos.set(stimulus.x, stimulus.y ?? 0, stimulus.z);
          memoryTimer = tune.memoryDuration;
        }
        // Caught out, he staggers and turns on whoever shot him before anything else, cover included.
        if (unaware) enterState(ENEMY_STATES.ALERT);
        alerted = true;
        tellSquad();

        // Seek cover when health drops below 50% or after taking 2 hits within 1 s.
        const collision = getCollisionForTimeline(era);
        const lowHpTrigger = health < tune.coverHealthThreshold;
        const burstHitTrigger = recentHitTimes.length >= tune.coverHitBurstCount;
        if (!unaware && state !== ENEMY_STATES.ALERT && (lowHpTrigger || burstHitTrigger) && stimulus) {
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

    /** Fall with the shot; running soldiers pitch forward, and walls turn it into a knee drop. */
    function pickFall(dirX, dirZ, localX, localZ) {
      let name = Math.abs(localX) > Math.abs(localZ) ? (localX > 0 ? 'left' : 'right') : localZ > 0 ? 'forward' : 'back';
      if (Math.hypot(vel.x, vel.z) > 2.2) name = 'forward';
      else if (name === 'back' && Math.random() < 0.28) name = 'knees';
      const collision = getCollisionForTimeline(era);
      if (collision?.raycast) {
        const fall = FALLS[name];
        const fx = fall.x * Math.sin(yaw) - fall.z * Math.cos(yaw);
        const fz = fall.x * Math.cos(yaw) + fall.z * Math.sin(yaw);
        const blocked = (dx, dz) =>
          Boolean(collision.raycast(_vecA.set(pos.x, pos.y + 0.6, pos.z), _vecB.set(dx, 0, dz), 1.6));
        if (blocked(fx, fz)) name = blocked(-fx, -fz) ? 'knees' : { back: 'knees', knees: 'back', forward: 'back', left: 'right', right: 'left' }[name];
      }
      return name;
    }

    function killImmediate() {
      if (state === ENEMY_STATES.DEAD) return false;
      health = 0;
      deathPoseAge = 0;
      enterState(ENEMY_STATES.DEAD);
      updateVisuals(0.016);
      events?.emit('kill', {
        target: entity,
        targetId: spec.id,
        isHead: false,
        timeline: era,
        position: {
          x: Number(pos.x.toFixed(3)),
          y: Number(pos.y.toFixed(3)),
          z: Number(pos.z.toFixed(3)),
        },
      });
      return true;
    }

    function reset() {
      if (tether) {
        dropTether();
        tether.reset();
        setEra(spec.timeline);
      }
      pos.set(spec.x, spec.y, spec.z);
      vel.set(0, 0, 0);
      lastKnownPos.set(spec.x, spec.y, spec.z);
      yaw = wrapAngle(spec.yaw ?? 0);
      turn.rate = 0;
      drawnY = spec.y;
      travel.x = travel.z = 0;
      tickX = spec.x;
      tickZ = spec.z;
      blockedTime = 0;
      hitWallNow = false;
      pose.brace = 0;
      pose.shotKick = 0;
      aimYaw = yaw;
      prevYaw = yaw;
      flinchAge = 10;
      deathPoseAge = 10;
      fallName = 'back';
      flinchZone = 'torso';
      flinchPower = 1;
      provoked = 0;
      routeHeld = false;
      goal.time = 0;
      via.on = vantage.known = false;
      vantageAge = seenFrom.x = seenFrom.z = 0;
      lastCover = null;
      coverBursts = movesSinceBurst = 0;
      coverTactical = walkFire = false;
      peekAmount = 0;
      pose.death.active = false;
      grounded = true;
      health = maxHealth;
      state = ENEMY_STATES.IDLE;
      stateTime = 0;

      hasLineOfSight = false;
      memoryTimer = 0;
      sightDuration = 0;
      alertTimer = 0;
      alerted = false;
      noticeTime = lostSightTime = hearTimer = 0;
      headOnly = false;
      sameEra = true;
      searchTimer = 0;

      patrolPoints.forEach((p, i) => {
        p.x = spec.patrol?.[i]?.x ?? spec.x; // a ride may have carried them off
        p.z = spec.patrol?.[i]?.z ?? spec.z;
      });
      patrolIndex = 0;
      patrolWaitTimer = 1.6;
      wallAvoidTimer = 0;
      routeIndex = 0;
      retreatRoute = null;
      retreatIndex = 0;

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
      contactShadow.visible = true;
      beam.visible = false;
      glintSprite.visible = false;
      glintMat.opacity = 0;
      group.visible = active;

      visual.reset();
      group.position.copy(pos);
      group.rotation.y = yaw;
      group.updateMatrixWorld(true);
    }

    function getWorldAimPoint(out = new THREE.Vector3(), head = false) {
      const crouchDrop = shownCrouch() * COVER_CROUCH_DROP;
      const yOff = head ? 1.6 - crouchDrop : 1.08 - crouchDrop * 0.5;
      return out.set(pos.x, pos.y + yOff, pos.z);
    }

    function setActive(nextActive) {
      active = Boolean(nextActive);
      group.visible = active && !(state === ENEMY_STATES.DEAD && deathAge >= tune.corpseHoldDuration + tune.corpseFadeDuration);
      if (!active) {
        dropTether();
        beam.visible = false;
        glintSprite.visible = false;
        glintMat.opacity = 0;
      }
      return active;
    }

    /**
     * He rides on something: everything he knows as a place in the world moves with it. The floor boxes, his `bounds`
     * and his cover points are the caller's to move.
     */
    function carry(dx, dy, dz) {
      pos.x += dx;
      pos.y += dy;
      pos.z += dz;
      drawnY += dy;
      tickX += dx;
      tickZ += dz;
      lastKnownPos.x += dx;
      lastKnownPos.y += dy;
      lastKnownPos.z += dz;
      for (const p of [goal, via, vantage, seenFrom]) {
        p.x += dx;
        p.z += dz;
      }
      if (lastCover?.own) {
        lastCover.x += dx;
        lastCover.y += dy;
        lastCover.z += dz;
      }
      for (const p of patrolPoints) {
        p.x += dx;
        p.z += dz;
      }
      visual.carry(dx, dy, dz);
    }

    function orderRetreat(points) {
      if (!active || state === ENEMY_STATES.DEAD || !Array.isArray(points) || points.length === 0) return false;
      retreatRoute = points.map((p) => (Array.isArray(p) ? { x: p[0], z: p[1] } : { x: p.x, z: p.z }));
      retreatIndex = 0;
      routeIndex = spec.route ? spec.route.length : 0;
      provoked = 0; // the order comes first; being shot on the way is another matter
      return true;
    }

    function alertToward(targetPos) {
      if (!active || state === ENEMY_STATES.DEAD || !targetPos) return;
      lastKnownPos.set(targetPos.x, targetPos.y ?? 0, targetPos.z);
      memoryTimer = tune.memoryDuration * 1.5;
      if (state === ENEMY_STATES.IDLE) {
        enterState(ENEMY_STATES.CHASE);
      }
    }

    function getState() {
      const crouchDrop = shownCrouch() * COVER_CROUCH_DROP;
      return {
        id: spec.id,
        groupId,
        active,
        timeline: era,
        timelineLabel: era === 1 ? 'NOW' : 'THEN',
        state,
        health,
        maxHealth,
        armored: Boolean(spec.armored),
        role: spec.role ?? null,
        tether: tether
          ? {
              phase: tether.busy ? tether.phase : 'idle',
              stage: tether.phase, // the same with 'follow', 'rest' and 'cooldown' told apart
              remaining: Number(tether.timer.toFixed(3)),
              charge: Number(tether.charge.toFixed(3)),
              arrival: tether.phase === 'telegraph' ? at3(arrival) : null,
              crossings: tether.crossings,
              snaps: tether.snaps,
            }
          : null,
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
        flinch: Number((Math.abs(pose.flinchPitch) + Math.abs(pose.flinchRoll) + Math.abs(pose.flinchTwist)).toFixed(3)),
        retreating: Boolean(retreatRoute),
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
      role: spec.role ?? null,
      tethered: Boolean(tether),
      /** The era he is in right now. */
      get timeline() {
        return era;
      },
      get layer() {
        return layer;
      },
      /** Where he is about to land, during a telegraph. */
      get arrival() {
        return tether?.phase === 'telegraph' ? arrival : null;
      },
      /** Where he is running to between bursts, if anywhere. */
      get destination() {
        return state === ENEMY_STATES.COVER ? (coverReached ? null : activeCoverPoint) : goal.time > 0 ? goal : null;
      },
      group,
      visualRoot: visual.root,
      rig: visual.rig || null,
      pos,
      glintSprite,
      glintMat,
      beam,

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
      hear,
      orderRetreat,
      carry,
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
    // An armed first crossing does not outlive the soldiers it was meant for.
    if (count > 0 && !enemies.some((e) => e.tethered && e.active)) tetherGate.reset();
    return count;
  }

  // Orders every live soldier in a group to fall back along a route. pickRoute(state) may return a
  // per soldier route; they stop fighting and stand down when they reach the last point.
  function retreatGroup(groupId, pickRoute) {
    let count = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.groupId !== groupId || !e.active) continue;
      const route = typeof pickRoute === 'function' ? pickRoute(e.getState()) : pickRoute;
      if (e.orderRetreat(route)) count += 1;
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
    tetherGhosts.tick(dt);
  }

  /** Holt fired: everyone in earshot of `at` in that era comes looking, sooner the closer they are. */
  function hearShot(at, timeline) {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active || e.timeline !== timeline || e.state !== ENEMY_STATES.IDLE) continue;
      const d = Math.hypot(e.pos.x - at.x, e.pos.z - at.z);
      if (d <= ENEMY_TUNING.hearingRange && Math.abs(e.pos.y - at.y) < 8) e.hear(at, 0.2 + d * 0.015);
    }
  }

  /** The next crossing gets the long telegraph, and runs alone. */
  function armFirstCrossing() {
    tetherGate.arm();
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
    tetherGate.reset();
    tetherGhosts.clear();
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
        warmupBeam.position.copy(_vecA).addScaledVector(_vecB, 2.4);
        tetherGhosts.setWarmupVisible(true, _vecA, _vecB);
      } else {
        tetherGhosts.setWarmupVisible(true, _vecA.set(0, 1.5, 0), _vecB.set(0, 0, -1));
        warmupFadeMesh.position.set(0, 1.5, -2.5);
        warmupGlintSprite.position.set(0, 1.5, -2.6);
        warmupBeam.position.set(0, 1.5, -2.4);
      }
      warmupFadeMesh.visible = true;
      warmupGlintSprite.visible = true;
      warmupBeam.visible = true;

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
            .addScaledVector(_vecC, (i - (warmupSoldiers.length - 1) / 2) * 0.55);
          w.position.y = _vecA.y - 1.5;
          w.rotation.y = Math.atan2(-_vecB.x, -_vecB.z);
        } else {
          w.position.set((i - (warmupSoldiers.length - 1) / 2) * 0.55, 0, -3.4);
        }
        w.visible = true;
        w.updateMatrixWorld(true);
      }
    } else {
      warmupFadeMesh.visible = false;
      warmupGlintSprite.visible = false;
      warmupBeam.visible = false;
      tetherGhosts.setWarmupVisible(false);
      for (let i = 0; i < warmupSoldiers.length; i++) warmupSoldiers[i].visible = false;
      for (let i = 0; i < enemies.length; i++) {
        enemies[i].glintSprite.visible = false;
        enemies[i].beam.visible = false;
        enemies[i].glintMat.opacity = 0;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Cutscene actors: pooled stand-in soldiers with their own mixers (the world clock may be frozen).
  // They reuse the enemy meshes, materials and clips, so no new shader programs appear.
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
        holder.scale.setScalar(ACTOR_SCALE[key] ?? 1);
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
    tetherGhosts.dispose();
    glintTex.dispose();
    for (let i = 0; i < enemies.length; i++) enemies[i].disposeVisual?.();
    enemies.length = 0;
  }

  /**
   * Per-frame visual LOD and sealed bulkhead occlusion culling (purely visual; zero AI/hitbox change).
   * Live enemies beyond 11.5 m (and dead bodies beyond 6.5 m) drop to their decimated Low mesh
   * (85% fewer triangles, identical UVs/materials), and enemies behind the sealed ration bulkhead
   * (x > -20) are hidden while west of the bulkhead in NOW.
   */
  const LOD_FAR_SQ = 11.5 * 11.5;
  const LOD_NEAR_SQ = 9.5 * 9.5;
  const DEAD_LOD_SQ = 6.5 * 6.5;
  function updateViewLod(cameraPos, sealedWest = false, inPodRoom = sealedWest) {
    const nextFar = Boolean(inPodRoom);
    if (nextFar !== farDetail) setFarDetail(nextFar);
    const hideMerrow = Boolean(sealedWest);
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.visualRoot) {
        e.visualRoot.visible = !(hideMerrow && e.pos.x > -20.0);
      }
      if (!e.rig || lowTier || !soldierAsset?.tiers?.Low || !cameraPos) continue;
      const dx = e.pos.x - cameraPos.x;
      const dy = e.pos.y - cameraPos.y;
      const dz = e.pos.z - cameraPos.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      const wantFar =
        e.state === 'DEAD'
          ? dSq > DEAD_LOD_SQ
          : e.rig.distFar
            ? dSq > LOD_NEAR_SQ
            : dSq > LOD_FAR_SQ;
      if (wantFar !== e.rig.distFar) {
        e.rig.distFar = wantFar;
        e.rig.applyDetail();
      }
    }
  }

  return {
    root,
    enemies,
    spawnGroup,
    activateGroup,
    deactivateGroup,
    retreatGroup,
    resetGroup,
    getGroup,
    raycast,
    tick,
    hearShot,
    killAll,
    resetAll,
    armFirstCrossing,
    tetherGhosts,
    setWarmupVisible,
    acquireActor,
    releaseActor,
    setQuality,
    setFarDetail,
    setDepthProxy,
    updateViewLod,
    setCutsceneHidden,
    get hasActors() {
      return Boolean(soldierAsset);
    },
    getList,
    dispose,
  };
}
