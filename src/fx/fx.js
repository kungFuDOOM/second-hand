import * as THREE from 'three';
import { clamp } from '../core/math.js';
import { LAYER_NOW, LAYER_THEN } from '../world/levelMerrow.js';

const TRACER_POOL_SIZE = 12;
const SPARK_POOL_SIZE = 48;
const DUST_POOL_SIZE = 32;
const DECAL_POOL_SIZE = 40;

const MUZZLE_FLASH_DURATION = 0.04;
const GRAVITY = 14.0;

// Scratch objects to avoid runtime allocations on fire frames.
const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _zeroScale = new THREE.Vector3(0, 0, 0);
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _bitangent = new THREE.Vector3();
const _rollQuat = new THREE.Quaternion();
const _billQuat = new THREE.Quaternion();
const _vmLocal = new THREE.Vector3();
const _worldMuzzle = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camPos = new THREE.Vector3();

/**
 * Generates a radial HDR-friendly star muzzle flash texture.
 */
function createMuzzleFlashTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Soft amber outer halo.
  const halo = ctx.createRadialGradient(half, half, 4, half, half, half);
  halo.addColorStop(0.0, 'rgba(255, 250, 224, 1.0)');
  halo.addColorStop(0.22, 'rgba(255, 206, 118, 0.92)');
  halo.addColorStop(0.52, 'rgba(255, 134, 42, 0.42)');
  halo.addColorStop(1.0, 'rgba(255, 96, 18, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Directional star spikes (4 primary + 4 secondary).
  ctx.save();
  ctx.translate(half, half);
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4 + (i % 2 === 0 ? 0.08 : -0.05));
    const len = i % 2 === 0 ? half * 0.96 : half * 0.64;
    const w = i % 2 === 0 ? 18 : 11;
    const grad = ctx.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0.0, 'rgba(255, 252, 232, 0.95)');
    grad.addColorStop(0.45, 'rgba(255, 186, 82, 0.55)');
    grad.addColorStop(1.0, 'rgba(255, 110, 24, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -w * 0.5);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, w * 0.5);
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
 * Generates a soft circular dust puff texture.
 */
function createDustTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;

  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0.0, 'rgba(225, 218, 206, 0.85)');
  grad.addColorStop(0.45, 'rgba(186, 178, 166, 0.45)');
  grad.addColorStop(1.0, 'rgba(145, 138, 128, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a dark scorch + crater bullet hole decal texture.
 */
function createBulletHoleTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Outer soot ring.
  const soot = ctx.createRadialGradient(half, half, 8, half, half, half * 0.88);
  soot.addColorStop(0.0, 'rgba(12, 12, 14, 0.96)');
  soot.addColorStop(0.32, 'rgba(24, 22, 20, 0.86)');
  soot.addColorStop(0.58, 'rgba(64, 58, 52, 0.42)');
  soot.addColorStop(1.0, 'rgba(30, 28, 26, 0.0)');
  ctx.fillStyle = soot;
  ctx.fillRect(0, 0, size, size);

  // Crisp chipped inner rim highlight.
  ctx.beginPath();
  ctx.arc(half, half, 17, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(150, 144, 136, 0.42)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Deep core pit.
  ctx.beginPath();
  ctx.arc(half, half, 12, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8, 8, 10, 0.98)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sets all instances of an InstancedMesh to zero scale (hidden with 0 cost).
 */
function clearInstancedMesh(mesh) {
  _mat.compose(_pos.set(0, 0, 0), _quat.identity(), _zeroScale);
  for (let i = 0; i < mesh.count; i++) {
    mesh.setMatrixAt(i, _mat);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * Builds one per-timeline instanced FX bank (tracers, sparks, dust, decals)
 * bound strictly to either LAYER_THEN (1) or LAYER_NOW (2).
 */
function createTimelineFxBank(layer, shared) {
  const tracerMesh = new THREE.InstancedMesh(shared.tracerGeom, shared.tracerMat, TRACER_POOL_SIZE);
  tracerMesh.name = `fx-tracers-L${layer}`;
  tracerMesh.layers.set(layer);
  tracerMesh.frustumCulled = false;
  tracerMesh.castShadow = false;
  tracerMesh.receiveShadow = false;
  clearInstancedMesh(tracerMesh);

  const sparkMesh = new THREE.InstancedMesh(shared.sparkGeom, shared.sparkMat, SPARK_POOL_SIZE);
  sparkMesh.name = `fx-sparks-L${layer}`;
  sparkMesh.layers.set(layer);
  sparkMesh.frustumCulled = false;
  sparkMesh.castShadow = false;
  sparkMesh.receiveShadow = false;
  clearInstancedMesh(sparkMesh);

  const dustMesh = new THREE.InstancedMesh(shared.dustGeom, shared.dustMat, DUST_POOL_SIZE);
  dustMesh.name = `fx-dust-L${layer}`;
  dustMesh.layers.set(layer);
  dustMesh.frustumCulled = false;
  dustMesh.castShadow = false;
  dustMesh.receiveShadow = false;
  clearInstancedMesh(dustMesh);

  const decalMesh = new THREE.InstancedMesh(shared.decalGeom, shared.decalMat, DECAL_POOL_SIZE);
  decalMesh.name = `fx-decals-L${layer}`;
  decalMesh.layers.set(layer);
  decalMesh.frustumCulled = false;
  decalMesh.castShadow = false;
  decalMesh.receiveShadow = false;
  clearInstancedMesh(decalMesh);

  const tracers = Array.from({ length: TRACER_POOL_SIZE }, () => ({
    active: false,
    age: 0,
    duration: 0.055,
    start: new THREE.Vector3(),
    end: new THREE.Vector3(),
    length: 1,
  }));

  const sparks = Array.from({ length: SPARK_POOL_SIZE }, () => ({
    active: false,
    age: 0,
    duration: 0.22,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    size: 0.03,
  }));

  const dust = Array.from({ length: DUST_POOL_SIZE }, () => ({
    active: false,
    age: 0,
    duration: 0.42,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    startScale: 0.14,
    endScale: 0.52,
    roll: 0,
  }));

  return {
    layer,
    tracerMesh,
    sparkMesh,
    dustMesh,
    decalMesh,
    tracers,
    sparks,
    dust,
    tracerCursor: 0,
    sparkCursor: 0,
    dustCursor: 0,
    decalCursor: 0,
    activeDecals: 0,
    tracersDirty: false,
    sparksDirty: false,
    dustDirty: false,
  };
}

/**
 * Pooled combat FX manager:
 * - Viewmodel muzzle flash sprite on `viewmodel.muzzleAnchor` + borrowed fixed-pool world light
 * - Per-timeline pooled tracers, impact sparks, dust puffs, and bounded bullet hole decals
 * - Pre-warmable before frame 0 so the very first shot never compiles shaders or hitches
 */
export function createCombatFx({ scene, vmScene, camera, lighting, viewmodel }) {
  const root = new THREE.Group();
  root.name = 'combat-fx-root';
  scene.add(root);

  const muzzleTex = createMuzzleFlashTexture();
  const dustTex = createDustTexture();
  const decalTex = createBulletHoleTexture();

  // Muzzle flash sprite mounted directly to `viewmodel.muzzleAnchor` inside `vmScene`.
  // Note: `modelRoot` is scaled 0.01 (cm -> m), so local size ~24 cm renders ~0.24 m at the barrel tip.
  const muzzleMat = new THREE.SpriteMaterial({
    map: muzzleTex,
    color: new THREE.Color(2.2, 1.85, 1.35), // HDR boost so UnrealBloomPass catches muzzle flash
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const muzzleSprite = new THREE.Sprite(muzzleMat);
  muzzleSprite.name = 'vm-muzzle-flash-sprite';
  muzzleSprite.visible = false;
  muzzleSprite.scale.set(22, 22, 1);
  muzzleSprite.position.set(0, 0, 2.5);

  const muzzleParent = viewmodel?.muzzleAnchor || vmScene;
  if (muzzleParent) {
    muzzleParent.add(muzzleSprite);
  }

  // Shared geometries & materials for both timeline banks (minimal shader program count).
  const shared = {
    tracerGeom: new THREE.BoxGeometry(0.022, 0.022, 1.0),
    tracerMat: new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.6, 2.0, 1.15),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),

    sparkGeom: new THREE.BoxGeometry(0.018, 0.018, 0.14),
    sparkMat: new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.8, 1.85, 0.75),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),

    dustGeom: new THREE.PlaneGeometry(1, 1),
    dustMat: new THREE.MeshBasicMaterial({
      map: dustTex,
      color: '#c9c0b2',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),

    decalGeom: new THREE.PlaneGeometry(0.16, 0.16),
    decalMat: new THREE.MeshBasicMaterial({
      map: decalTex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  };

  const banks = [
    createTimelineFxBank(LAYER_THEN, shared),
    createTimelineFxBank(LAYER_NOW, shared),
  ];

  for (const bank of banks) {
    root.add(bank.tracerMesh);
    root.add(bank.sparkMesh);
    root.add(bank.dustMesh);
    root.add(bank.decalMesh);
  }

  let muzzleTimer = 0;
  let shotsSpawned = 0;
  let impactsSpawned = 0;

  /**
   * Computes an accurate world-space muzzle origin by projecting `viewmodel.muzzleAnchor`
   * from `vmCamera` local space into world `camera` space.
   */
  function getWorldMuzzlePosition(out = _worldMuzzle) {
    if (viewmodel?.muzzleAnchor && camera) {
      viewmodel.muzzleAnchor.updateWorldMatrix(true, false);
      viewmodel.muzzleAnchor.getWorldPosition(_vmLocal);
      camera.updateMatrixWorld(true);
      out.copy(_vmLocal).applyMatrix4(camera.matrixWorld);
      return out;
    }
    if (camera) {
      camera.getWorldPosition(out);
      camera.getWorldDirection(_camForward);
      out.addScaledVector(_camForward, 0.45);
      return out;
    }
    return out.set(0, 1.6, 0);
  }

  function spawnTracer(bank, start, end) {
    const slot = bank.tracers[bank.tracerCursor];
    bank.tracerCursor = (bank.tracerCursor + 1) % TRACER_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.start.copy(start);
    slot.end.copy(end);
    slot.length = Math.max(0.25, start.distanceTo(end));
    slot.duration = clamp(slot.length / 260, 0.04, 0.085);
    bank.tracersDirty = true;
  }

  function spawnSparks(bank, point, normal, count, speedScale = 1.0) {
    // Build orthonormal basis around impact normal.
    if (Math.abs(normal.y) < 0.92) {
      _tangent.crossVectors(_up, normal).normalize();
    } else {
      _tangent.crossVectors(_zAxis, normal).normalize();
    }
    _bitangent.crossVectors(normal, _tangent).normalize();

    for (let i = 0; i < count; i++) {
      const slot = bank.sparks[bank.sparkCursor];
      bank.sparkCursor = (bank.sparkCursor + 1) % SPARK_POOL_SIZE;

      const spreadA = (Math.random() - 0.5) * 1.45;
      const spreadB = (Math.random() - 0.5) * 1.45;
      const normalPush = 0.55 + Math.random() * 0.95;
      const speed = (3.2 + Math.random() * 5.2) * speedScale;

      slot.active = true;
      slot.age = 0;
      slot.duration = 0.16 + Math.random() * 0.18;
      slot.pos.copy(point).addScaledVector(normal, 0.02);
      slot.vel
        .set(0, 0, 0)
        .addScaledVector(normal, normalPush)
        .addScaledVector(_tangent, spreadA)
        .addScaledVector(_bitangent, spreadB)
        .normalize()
        .multiplyScalar(speed);
      slot.vel.y += 0.8 + Math.random() * 1.4;
      slot.size = 0.7 + Math.random() * 0.7;
    }
    bank.sparksDirty = true;
  }

  function spawnDust(bank, point, normal, count = 3) {
    if (Math.abs(normal.y) < 0.92) {
      _tangent.crossVectors(_up, normal).normalize();
    } else {
      _tangent.crossVectors(_zAxis, normal).normalize();
    }
    _bitangent.crossVectors(normal, _tangent).normalize();

    for (let i = 0; i < count; i++) {
      const slot = bank.dust[bank.dustCursor];
      bank.dustCursor = (bank.dustCursor + 1) % DUST_POOL_SIZE;

      slot.active = true;
      slot.age = 0;
      slot.duration = 0.34 + Math.random() * 0.22;
      slot.pos
        .copy(point)
        .addScaledVector(normal, 0.04 + Math.random() * 0.04)
        .addScaledVector(_tangent, (Math.random() - 0.5) * 0.08)
        .addScaledVector(_bitangent, (Math.random() - 0.5) * 0.08);
      slot.vel
        .set(0, 0.28 + Math.random() * 0.35, 0)
        .addScaledVector(normal, 0.55 + Math.random() * 0.75)
        .addScaledVector(_tangent, (Math.random() - 0.5) * 0.55)
        .addScaledVector(_bitangent, (Math.random() - 0.5) * 0.55);
      slot.startScale = 0.12 + Math.random() * 0.06;
      slot.endScale = 0.42 + Math.random() * 0.22;
      slot.roll = Math.random() * Math.PI * 2;
    }
    bank.dustDirty = true;
  }

  function spawnDecal(bank, point, normal) {
    const idx = bank.decalCursor;
    bank.decalCursor = (bank.decalCursor + 1) % DECAL_POOL_SIZE;
    bank.activeDecals = Math.min(DECAL_POOL_SIZE, bank.activeDecals + 1);

    // Offset slightly along hit normal to prevent z-fighting with architectural surfaces.
    _pos.copy(point).addScaledVector(normal, 0.012);
    _quat.setFromUnitVectors(_zAxis, normal);
    _rollQuat.setFromAxisAngle(_zAxis, Math.random() * Math.PI * 2);
    _quat.multiply(_rollQuat);

    const s = 0.85 + Math.random() * 0.35;
    _scale.set(s, s, 1);
    _mat.compose(_pos, _quat, _scale);

    bank.decalMesh.setMatrixAt(idx, _mat);
    bank.decalMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Triggers muzzle flash sprite, borrowed world light pulse, tracer, and surface impact FX.
   */
  function spawnShot({
    hitPoint,
    hitNormal = null,
    didHit = false,
    isTarget = false,
    timeline = 0,
  }) {
    const tl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    const bank = banks[tl];
    shotsSpawned += 1;

    // 1. Viewmodel muzzle flash sprite + borrowed pooled world point light.
    muzzleTimer = MUZZLE_FLASH_DURATION;
    muzzleSprite.visible = true;
    const flashScale = 19 + Math.random() * 8;
    muzzleSprite.scale.set(flashScale, flashScale, 1);
    muzzleMat.rotation = Math.random() * Math.PI * 2;
    muzzleMat.opacity = 1.0;

    const muzzlePos = getWorldMuzzlePosition(_worldMuzzle);
    lighting?.setMuzzleFlashLight?.(muzzlePos, 1.0);

    // 2. Pooled tracer bolt from barrel tip to impact/far point.
    if (hitPoint) {
      spawnTracer(bank, muzzlePos, hitPoint);
    }

    // 3. Impact sparks, dust, and bounded world bullet hole decals.
    if (didHit && hitPoint && hitNormal) {
      impactsSpawned += 1;
      if (isTarget) {
        // Steel plate: bright wider spark shower, no static decal left floating when plate flips.
        spawnSparks(bank, hitPoint, hitNormal, 10, 1.25);
      } else {
        spawnSparks(bank, hitPoint, hitNormal, 5, 0.85);
        spawnDust(bank, hitPoint, hitNormal, 3);
        spawnDecal(bank, hitPoint, hitNormal);
      }
    }
  }

  /**
   * Spawns an enemy hitscan tracer bolt and optional world surface impact from
   * the shared per-timeline FX pools (no viewmodel flash or extra shader programs).
   */
  function spawnEnemyShot({
    start,
    hitPoint,
    hitNormal = null,
    didHit = false,
    timeline = 0,
  }) {
    const tl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    const bank = banks[tl];
    if (start && hitPoint) {
      spawnTracer(bank, start, hitPoint);
    }
    if (didHit && hitPoint && hitNormal) {
      impactsSpawned += 1;
      spawnSparks(bank, hitPoint, hitNormal, 4, 0.8);
      spawnDust(bank, hitPoint, hitNormal, 2);
      spawnDecal(bank, hitPoint, hitNormal);
    }
  }

  function updateBank(bank, dt) {
    // Update tracers.
    let anyTracerActive = false;
    for (let i = 0; i < TRACER_POOL_SIZE; i++) {
      const tr = bank.tracers[i];
      if (!tr.active) continue;
      tr.age += dt;
      if (tr.age >= tr.duration) {
        tr.active = false;
        _mat.compose(_pos.set(0, 0, 0), _quat.identity(), _zeroScale);
        bank.tracerMesh.setMatrixAt(i, _mat);
        bank.tracersDirty = true;
        continue;
      }

      anyTracerActive = true;
      const p = clamp(tr.age / tr.duration, 0, 1);
      const streakLen = Math.min(tr.length * 0.42, 3.2);
      const headDist = Math.min(tr.length, tr.length * p + streakLen * 0.5);
      const tailDist = Math.max(0, headDist - streakLen);
      const midDist = (headDist + tailDist) * 0.5;
      const segLen = Math.max(0.05, headDist - tailDist);

      _dir.subVectors(tr.end, tr.start).normalize();
      _pos.copy(tr.start).addScaledVector(_dir, midDist);
      _quat.setFromUnitVectors(_zAxis, _dir);
      const fade = 1 - p * 0.65;
      _scale.set(fade, fade, segLen);
      _mat.compose(_pos, _quat, _scale);
      bank.tracerMesh.setMatrixAt(i, _mat);
      bank.tracersDirty = true;
    }
    if (bank.tracersDirty) {
      bank.tracerMesh.instanceMatrix.needsUpdate = true;
      bank.tracersDirty = anyTracerActive;
    }

    // Update sparks.
    let anySparkActive = false;
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const sp = bank.sparks[i];
      if (!sp.active) continue;
      sp.age += dt;
      if (sp.age >= sp.duration) {
        sp.active = false;
        _mat.compose(_pos.set(0, 0, 0), _quat.identity(), _zeroScale);
        bank.sparkMesh.setMatrixAt(i, _mat);
        bank.sparksDirty = true;
        continue;
      }

      anySparkActive = true;
      sp.vel.y -= GRAVITY * dt;
      sp.vel.multiplyScalar(Math.max(0, 1 - 3.2 * dt));
      sp.pos.addScaledVector(sp.vel, dt);

      const life = 1 - sp.age / sp.duration;
      const speed = sp.vel.length();
      if (speed > 0.05) {
        _dir.copy(sp.vel).divideScalar(speed);
      } else {
        _dir.set(0, -1, 0);
      }
      _quat.setFromUnitVectors(_zAxis, _dir);
      const streak = clamp(speed * 0.08, 0.25, 1.5) * life;
      _scale.set(sp.size * life, sp.size * life, streak);
      _mat.compose(sp.pos, _quat, _scale);
      bank.sparkMesh.setMatrixAt(i, _mat);
      bank.sparksDirty = true;
    }
    if (bank.sparksDirty) {
      bank.sparkMesh.instanceMatrix.needsUpdate = true;
      bank.sparksDirty = anySparkActive;
    }

    // Update dust puffs (billboarded toward camera).
    let anyDustActive = false;
    if (camera) {
      camera.getWorldQuaternion(_quat);
    } else {
      _quat.identity();
    }
    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      const d = bank.dust[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.duration) {
        d.active = false;
        _mat.compose(_pos.set(0, 0, 0), _quat.identity(), _zeroScale);
        bank.dustMesh.setMatrixAt(i, _mat);
        bank.dustDirty = true;
        continue;
      }

      anyDustActive = true;
      d.vel.multiplyScalar(Math.max(0, 1 - 4.0 * dt));
      d.pos.addScaledVector(d.vel, dt);

      const p = d.age / d.duration;
      const envelope = Math.sin(p * Math.PI);
      const s = (d.startScale + (d.endScale - d.startScale) * p) * Math.max(0.1, envelope);

      _rollQuat.setFromAxisAngle(_zAxis, d.roll + p * 0.6);
      _billQuat.copy(_quat).multiply(_rollQuat);
      _scale.set(s, s, 1);
      _mat.compose(d.pos, _billQuat, _scale);
      bank.dustMesh.setMatrixAt(i, _mat);
      bank.dustDirty = true;
    }
    if (bank.dustDirty) {
      bank.dustMesh.instanceMatrix.needsUpdate = true;
      bank.dustDirty = anyDustActive;
    }
  }

  function tick(worldDt, realDt = worldDt) {
    if (realDt > 0 && muzzleTimer > 0) {
      muzzleTimer = Math.max(0, muzzleTimer - realDt);
      const alpha = muzzleTimer / MUZZLE_FLASH_DURATION;
      if (alpha > 0.01) {
        muzzleSprite.visible = true;
        muzzleMat.opacity = alpha;
        const muzzlePos = getWorldMuzzlePosition(_worldMuzzle);
        lighting?.setMuzzleFlashLight?.(muzzlePos, alpha);
      } else {
        muzzleSprite.visible = false;
        muzzleMat.opacity = 0;
        lighting?.setMuzzleFlashLight?.(null, 0);
      }
    }

    if (worldDt > 0) {
      for (let i = 0; i < banks.length; i++) {
        updateBank(banks[i], worldDt);
      }
    }
  }

  /**
   * Reveals one instance of every FX pool plus the viewmodel muzzle flash during
   * boot warmup so all FX shaders compile before frame 0 (zero first-shot hitch).
   */
  function setWarmupVisible(visible, warmCam = camera) {
    if (visible) {
      muzzleSprite.visible = true;
      muzzleMat.opacity = 0.8;
      if (warmCam) {
        warmCam.updateMatrixWorld(true);
        warmCam.getWorldPosition(_camPos);
        warmCam.getWorldDirection(_camForward);
        _pos.copy(_camPos).addScaledVector(_camForward, 3.0);
      } else {
        _pos.set(0, 1.6, -3.0);
      }
      _mat.compose(_pos, _quat.identity(), _scale.set(0.25, 0.25, 0.25));
      for (const bank of banks) {
        bank.tracerMesh.setMatrixAt(0, _mat);
        bank.sparkMesh.setMatrixAt(0, _mat);
        bank.dustMesh.setMatrixAt(0, _mat);
        bank.decalMesh.setMatrixAt(0, _mat);
        bank.tracerMesh.instanceMatrix.needsUpdate = true;
        bank.sparkMesh.instanceMatrix.needsUpdate = true;
        bank.dustMesh.instanceMatrix.needsUpdate = true;
        bank.decalMesh.instanceMatrix.needsUpdate = true;
      }
    } else {
      muzzleTimer = 0;
      muzzleSprite.visible = false;
      muzzleMat.opacity = 0;
      lighting?.setMuzzleFlashLight?.(null, 0);
      for (const bank of banks) {
        clearInstancedMesh(bank.tracerMesh);
        clearInstancedMesh(bank.sparkMesh);
        clearInstancedMesh(bank.dustMesh);
        clearInstancedMesh(bank.decalMesh);
        bank.activeDecals = 0;
        bank.decalCursor = 0;
      }
    }
  }

  function getState() {
    return {
      shotsSpawned,
      impactsSpawned,
      muzzleFlashActive: muzzleTimer > 0,
      decalsThen: banks[0].activeDecals,
      decalsNow: banks[1].activeDecals,
    };
  }

  function dispose() {
    lighting?.setMuzzleFlashLight?.(null, 0);
    if (muzzleSprite.parent) {
      muzzleSprite.parent.remove(muzzleSprite);
    }
    scene.remove(root);
    muzzleMat.dispose();
    muzzleTex.dispose();
    dustTex.dispose();
    decalTex.dispose();
    shared.tracerGeom.dispose();
    shared.tracerMat.dispose();
    shared.sparkGeom.dispose();
    shared.sparkMat.dispose();
    shared.dustGeom.dispose();
    shared.dustMat.dispose();
    shared.decalGeom.dispose();
    shared.decalMat.dispose();
  }

  return {
    root,
    muzzleSprite,
    spawnShot,
    spawnEnemyShot,
    tick,
    setWarmupVisible,
    getState,
    dispose,
  };
}
