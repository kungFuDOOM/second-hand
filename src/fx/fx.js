import * as THREE from 'three';
import { clamp } from '../core/math.js';
import { LAYER_NOW, LAYER_THEN } from '../world/levelMerrow.js';
import { createArcBolts } from './arcBolts.js';

const TRACER_POOL_SIZE = 12;
const SPARK_POOL_SIZE = 96;
const DUST_POOL_SIZE = 36;
const IMPACT_FLASH_POOL_SIZE = 12;
const DECAL_POOL_SIZE = 44;

const MUZZLE_FLASH_DURATION = 0.044;
const GRAVITY = 14.5;

// The Kestrel-9's discharge: hangs a little longer than burning powder, and lights the room.
const ARC_FLASH_DURATION = 0.085;
const ARC_FLASH_LIGHT = Object.freeze({ color: '#ffa060', intensity: 78, distance: 19 });
const ARC_HOT = [2.9, 0.95, 0.2];
const ARC_COLD = [0.75, 0.85, 2.6];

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
const _col = new THREE.Color();

/**
 * Generates a high-detail HDR directional muzzle blast texture with hot plasma core,
 * jagged compensator flame tongues, and subtle amber outer glow.
 */
function createMuzzleFlashTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Soft outer orange-gold bloom halo.
  const halo = ctx.createRadialGradient(half, half, 3, half, half, half);
  halo.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
  halo.addColorStop(0.16, 'rgba(255, 232, 168, 0.96)');
  halo.addColorStop(0.38, 'rgba(255, 168, 66, 0.58)');
  halo.addColorStop(0.68, 'rgba(255, 102, 24, 0.18)');
  halo.addColorStop(1.0, 'rgba(255, 72, 12, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Asymmetric compensator flame lobes (primary + secondary + crisp micro-jets).
  ctx.save();
  ctx.translate(half, half);
  const spikes = [
    { angle: 0.06, len: 0.96, width: 22 },
    { angle: Math.PI * 0.5 - 0.05, len: 0.92, width: 20 },
    { angle: Math.PI + 0.08, len: 0.95, width: 21 },
    { angle: Math.PI * 1.5 - 0.06, len: 0.88, width: 19 },
    { angle: Math.PI * 0.25 + 0.07, len: 0.66, width: 13 },
    { angle: Math.PI * 0.75 - 0.04, len: 0.62, width: 12 },
    { angle: Math.PI * 1.25 + 0.05, len: 0.68, width: 13 },
    { angle: Math.PI * 1.75 - 0.07, len: 0.60, width: 12 },
    { angle: 0.42, len: 0.48, width: 8 },
    { angle: 2.02, len: 0.50, width: 8 },
    { angle: 3.55, len: 0.46, width: 8 },
    { angle: 5.18, len: 0.49, width: 8 },
  ];

  for (const sp of spikes) {
    ctx.save();
    ctx.rotate(sp.angle);
    const L = half * sp.len;
    const W = sp.width;
    const grad = ctx.createLinearGradient(0, 0, L, 0);
    grad.addColorStop(0.0, 'rgba(255, 255, 244, 0.98)');
    grad.addColorStop(0.28, 'rgba(255, 214, 118, 0.85)');
    grad.addColorStop(0.65, 'rgba(255, 132, 36, 0.36)');
    grad.addColorStop(1.0, 'rgba(255, 84, 16, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -W * 0.5);
    ctx.quadraticCurveTo(L * 0.42, -W * 0.38, L, 0);
    ctx.quadraticCurveTo(L * 0.42, W * 0.38, 0, W * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Incandescent white-hot inner core.
  const core = ctx.createRadialGradient(0, 0, 1, 0, 0, half * 0.28);
  core.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  core.addColorStop(0.55, 'rgba(255, 246, 206, 0.85)');
  core.addColorStop(1.0, 'rgba(255, 204, 118, 0.0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, half * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a billowing multi-lobe impact smoke / dust puff texture.
 */
function createDustTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  const lobes = [
    { x: 0, y: 0, r: 0.72, a: 0.62 },
    { x: -0.22, y: -0.14, r: 0.54, a: 0.48 },
    { x: 0.24, y: -0.10, r: 0.50, a: 0.46 },
    { x: -0.16, y: 0.22, r: 0.48, a: 0.44 },
    { x: 0.18, y: 0.20, r: 0.46, a: 0.42 },
  ];

  for (const l of lobes) {
    const cx = half + l.x * half;
    const cy = half + l.y * half;
    const rad = l.r * half;
    const grad = ctx.createRadialGradient(cx, cy, rad * 0.08, cx, cy, rad);
    grad.addColorStop(0.0, `rgba(242, 238, 230, ${l.a})`);
    grad.addColorStop(0.5, `rgba(205, 200, 192, ${l.a * 0.52})`);
    grad.addColorStop(1.0, 'rgba(165, 160, 152, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a high-detail 256x256 bullet-hole decal texture with radial fracture cracks,
 * chipped concrete/stone spall rim, outer powder scorch halo, and deep shaded pit.
 */
function createBulletHoleTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Outer powder-burn soot ring.
  const soot = ctx.createRadialGradient(half, half, 12, half, half, half * 0.90);
  soot.addColorStop(0.0, 'rgba(10, 10, 12, 0.96)');
  soot.addColorStop(0.28, 'rgba(22, 20, 18, 0.84)');
  soot.addColorStop(0.56, 'rgba(56, 50, 44, 0.36)');
  soot.addColorStop(1.0, 'rgba(24, 22, 20, 0.0)');
  ctx.fillStyle = soot;
  ctx.fillRect(0, 0, size, size);

  // Radial surface fracture micro-cracks.
  ctx.save();
  ctx.translate(half, half);
  const cracks = [0.22, 0.98, 1.74, 2.55, 3.42, 4.18, 5.05, 5.82];
  for (let i = 0; i < cracks.length; i++) {
    const a = cracks[i];
    const len = 46 + (i % 3) * 20;
    const midA = a + (i % 2 === 0 ? 0.14 : -0.14);
    ctx.strokeStyle = 'rgba(16, 15, 14, 0.72)';
    ctx.lineWidth = i % 2 === 0 ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
    ctx.lineTo(Math.cos(midA) * (len * 0.55), Math.sin(midA) * (len * 0.55));
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();

    // Fine pale chipped edge adjacent to crack.
    ctx.strokeStyle = 'rgba(198, 190, 178, 0.22)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 20 + 1.5, Math.sin(a) * 20 + 1.5);
    ctx.lineTo(Math.cos(midA) * (len * 0.52) + 1.5, Math.sin(midA) * (len * 0.52) + 1.5);
    ctx.stroke();
  }

  // Irregular spalled crater rim highlight.
  ctx.beginPath();
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = 32 + Math.sin(i * 3.7) * 5 + Math.cos(i * 5.3) * 3;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(176, 168, 156, 0.44)';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Deep bullet entry core pit.
  const core = ctx.createRadialGradient(-3, -3, 2, 0, 0, 24);
  core.addColorStop(0.0, 'rgba(4, 4, 6, 1.0)');
  core.addColorStop(0.75, 'rgba(14, 14, 16, 0.96)');
  core.addColorStop(1.0, 'rgba(42, 38, 34, 0.0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a crossed two-quad tapered ribbon geometry along Z [-0.5 .. +0.5]
 * so bullet tracers read cleanly from every viewing angle with a hot leading tip.
 */
function createCrossedTracerGeometry() {
  const halfW = 0.028;
  const halfL = 0.5;
  const positions = new Float32Array([
    // Quad 1 (horizontal)
    -halfW, 0, -halfL,  halfW, 0, -halfL,  halfW, 0, halfL,
    -halfW, 0, -halfL,  halfW, 0, halfL,  -halfW, 0, halfL,
    // Quad 2 (vertical)
    0, -halfW, -halfL,  0, halfW, -halfL,  0, halfW, halfL,
    0, -halfW, -halfL,  0, halfW, halfL,   0, -halfW, halfL,
  ]);
  // UV.x = across width [0..1], UV.y = tail (0) to hot leading tip (1).
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return g;
}

/**
 * Additive HDR tapered tracer shader: white-hot nose fading smoothly into golden-orange tail.
 */
function createTracerMaterial() {
  return new THREE.ShaderMaterial({
    name: 'SecondHandTracerShader',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPosition = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float across = abs(vUv.x * 2.0 - 1.0);
        float widthMask = smoothstep(1.0, 0.0, across / max(0.18, sin(vUv.y * 3.14159265)));
        float core = exp(-across * across * 9.0);
        float lengthFade = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.90, vUv.y);
        vec3 tailCol = vec3(2.4, 1.05, 0.28);
        vec3 headCol = vec3(3.4, 3.0, 2.1);
        vec3 col = mix(tailCol, headCol, smoothstep(0.45, 0.92, vUv.y));
        float intensity = (widthMask * 0.42 + core * 0.75) * lengthFade;
        gl_FragColor = vec4(col * intensity, intensity);
      }
    `,
  });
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
 * Builds one per-timeline instanced FX bank (tracers, sparks, impact flashes, dust, decals)
 * bound strictly to either LAYER_THEN (1) or LAYER_NOW (2).
 */
function createTimelineFxBank(layer, shared) {
  const tracerMesh = new THREE.InstancedMesh(shared.tracerGeom, shared.tracerMat, TRACER_POOL_SIZE);
  tracerMesh.name = `fx-tracers-L${layer}`;
  tracerMesh.layers.set(layer);
  tracerMesh.frustumCulled = false;
  tracerMesh.castShadow = false;
  tracerMesh.receiveShadow = false;
  tracerMesh.visible = false;
  clearInstancedMesh(tracerMesh);

  const sparkMesh = new THREE.InstancedMesh(shared.sparkGeom, shared.sparkMat, SPARK_POOL_SIZE);
  sparkMesh.name = `fx-sparks-L${layer}`;
  sparkMesh.layers.set(layer);
  sparkMesh.frustumCulled = false;
  sparkMesh.castShadow = false;
  sparkMesh.receiveShadow = false;
  sparkMesh.visible = false;
  clearInstancedMesh(sparkMesh);
  _col.setRGB(3.2, 2.4, 1.0);
  for (let i = 0; i < SPARK_POOL_SIZE; i++) {
    sparkMesh.setColorAt(i, _col);
  }
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;

  const impactFlashMesh = new THREE.InstancedMesh(
    shared.impactFlashGeom,
    shared.impactFlashMat,
    IMPACT_FLASH_POOL_SIZE
  );
  impactFlashMesh.name = `fx-impact-flashes-L${layer}`;
  impactFlashMesh.layers.set(layer);
  impactFlashMesh.frustumCulled = false;
  impactFlashMesh.castShadow = false;
  impactFlashMesh.receiveShadow = false;
  impactFlashMesh.visible = false;
  clearInstancedMesh(impactFlashMesh);

  const dustMesh = new THREE.InstancedMesh(shared.dustGeom, shared.dustMat, DUST_POOL_SIZE);
  dustMesh.name = `fx-dust-L${layer}`;
  dustMesh.layers.set(layer);
  dustMesh.frustumCulled = false;
  dustMesh.castShadow = false;
  dustMesh.receiveShadow = false;
  dustMesh.visible = false;
  clearInstancedMesh(dustMesh);
  _col.set(layer === LAYER_NOW ? '#aeb8c0' : '#d8cdbc');
  for (let i = 0; i < DUST_POOL_SIZE; i++) {
    dustMesh.setColorAt(i, _col);
  }
  if (dustMesh.instanceColor) dustMesh.instanceColor.needsUpdate = true;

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
    duration: 0.24,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    size: 0.03,
    floorY: 0.025,
  }));

  const impactFlashes = Array.from({ length: IMPACT_FLASH_POOL_SIZE }, () => ({
    active: false,
    age: 0,
    duration: 0.055,
    pos: new THREE.Vector3(),
    maxScale: 0.34,
    roll: 0,
  }));

  const dust = Array.from({ length: DUST_POOL_SIZE }, () => ({
    active: false,
    age: 0,
    duration: 0.44,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    startScale: 0.14,
    endScale: 0.56,
    roll: 0,
  }));

  return {
    layer,
    tracerMesh,
    sparkMesh,
    impactFlashMesh,
    dustMesh,
    decalMesh,
    tracers,
    sparks,
    impactFlashes,
    dust,
    tracerCursor: 0,
    sparkCursor: 0,
    impactFlashCursor: 0,
    dustCursor: 0,
    decalCursor: 0,
    activeDecals: 0,
    tracersDirty: false,
    sparksDirty: false,
    impactFlashesDirty: false,
    dustDirty: false,
  };
}

/**
 * Pooled combat FX manager:
 * - Viewmodel muzzle flash sprite on `viewmodel.muzzleAnchor` + borrowed fixed-pool world light + barrel smoke
 * - Per-timeline pooled HDR tapered tracers, bouncing ember sparks, HDR impact flashes, dust puffs, and bullet decals
 * - Pre-warmable before frame 0 so the very first shot never compiles shaders or hitches
 */
export function createCombatFx({ scene, vmScene, camera, vmCamera, lighting, viewmodel }) {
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
    color: new THREE.Color(2.45, 2.0, 1.4), // HDR boost so UnrealBloomPass catches muzzle flash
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
    tracerGeom: createCrossedTracerGeometry(),
    tracerMat: createTracerMaterial(),

    sparkGeom: new THREE.BoxGeometry(0.016, 0.016, 0.16),
    sparkMat: new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),

    impactFlashGeom: new THREE.PlaneGeometry(1, 1),
    impactFlashMat: new THREE.MeshBasicMaterial({
      map: muzzleTex,
      color: new THREE.Color(2.6, 1.95, 1.15),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),

    dustGeom: new THREE.PlaneGeometry(1, 1),
    dustMat: new THREE.MeshBasicMaterial({
      map: dustTex,
      color: '#ffffff',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),

    decalGeom: new THREE.PlaneGeometry(0.17, 0.17),
    decalMat: new THREE.MeshBasicMaterial({
      map: decalTex,
      transparent: true,
      opacity: 0.94,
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
    root.add(bank.impactFlashMesh);
    root.add(bank.dustMesh);
    root.add(bank.decalMesh);
  }

  const bolts = createArcBolts([LAYER_THEN, LAYER_NOW]);
  root.add(...bolts.meshes);
  const _fork = new THREE.Vector3();

  let muzzleTimer = 0;
  let flashSeconds = MUZZLE_FLASH_DURATION;
  let flashLight = null; // a weapon's own flash light, or null for burning powder
  let shotsSpawned = 0;
  let impactsSpawned = 0;
  let isWarmupActive = false;

  /**
   * Computes an accurate world-space muzzle origin by projecting `viewmodel.muzzleAnchor`
   * from `vmCamera` local space into world `camera` space. The two passes use different FOVs, so
   * the pistol's point is widened or narrowed to land on the same screen pixel in the world pass.
   */
  function getWorldMuzzlePosition(out = _worldMuzzle) {
    if (viewmodel?.muzzleAnchor && camera) {
      viewmodel.muzzleAnchor.updateWorldMatrix(true, false);
      viewmodel.muzzleAnchor.getWorldPosition(_vmLocal);
      if (vmCamera && viewmodel.weaponId === 'pistol') {
        const k = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((vmCamera.fov * Math.PI) / 360);
        _vmLocal.x *= k;
        _vmLocal.y *= k;
      }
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
    slot.duration = clamp(slot.length / 260, 0.042, 0.088);
    bank.tracerMesh.visible = true;
    bank.tracersDirty = true;
  }

  function spawnSparks(bank, point, normal, count, speedScale = 1.0, lifeScale = 1.0) {
    if (Math.abs(normal.y) < 0.92) {
      _tangent.crossVectors(_up, normal).normalize();
    } else {
      _tangent.crossVectors(_zAxis, normal).normalize();
    }
    _bitangent.crossVectors(normal, _tangent).normalize();

    for (let i = 0; i < count; i++) {
      const slot = bank.sparks[bank.sparkCursor];
      bank.sparkCursor = (bank.sparkCursor + 1) % SPARK_POOL_SIZE;

      const spreadA = (Math.random() - 0.5) * 1.5;
      const spreadB = (Math.random() - 0.5) * 1.5;
      const normalPush = 0.55 + Math.random() * 0.98;
      const speed = (3.4 + Math.random() * 5.6) * speedScale;

      slot.active = true;
      slot.age = 0;
      slot.duration = (0.20 + Math.random() * 0.24) * lifeScale;
      slot.pos.copy(point).addScaledVector(normal, 0.02);
      slot.vel
        .set(0, 0, 0)
        .addScaledVector(normal, normalPush)
        .addScaledVector(_tangent, spreadA)
        .addScaledVector(_bitangent, spreadB)
        .normalize()
        .multiplyScalar(speed);
      slot.vel.y += 0.9 + Math.random() * 1.6;
      slot.size = 0.72 + Math.random() * 0.72;
      // Bounce on the deck, or on whatever lies below it when the hit is down a pit or a basin.
      slot.floorY = point.y > -0.05 ? 0.025 : normal.y > 0.7 ? point.y + 0.01 : -Infinity;
    }
    bank.sparkMesh.visible = true;
    bank.sparksDirty = true;
  }

  function spawnImpactFlash(bank, point, normal, scale = 0.34, seconds = 0.052) {
    const slot = bank.impactFlashes[bank.impactFlashCursor];
    bank.impactFlashCursor = (bank.impactFlashCursor + 1) % IMPACT_FLASH_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.duration = seconds + Math.random() * 0.022;
    slot.pos.copy(point).addScaledVector(normal, 0.045);
    slot.maxScale = scale * (0.85 + Math.random() * 0.35);
    slot.roll = Math.random() * Math.PI * 2;
    bank.impactFlashMesh.visible = true;
    bank.impactFlashesDirty = true;
  }

  function spawnDust(bank, point, normal, count = 3) {
    if (Math.abs(normal.y) < 0.92) {
      _tangent.crossVectors(_up, normal).normalize();
    } else {
      _tangent.crossVectors(_zAxis, normal).normalize();
    }
    _bitangent.crossVectors(normal, _tangent).normalize();

    const baseTint = bank.layer === LAYER_NOW ? '#a8b3bc' : '#dcd0be';
    for (let i = 0; i < count; i++) {
      const idx = bank.dustCursor;
      const slot = bank.dust[idx];
      bank.dustCursor = (bank.dustCursor + 1) % DUST_POOL_SIZE;

      slot.active = true;
      slot.age = 0;
      slot.duration = 0.38 + Math.random() * 0.26;
      slot.pos
        .copy(point)
        .addScaledVector(normal, 0.04 + Math.random() * 0.04)
        .addScaledVector(_tangent, (Math.random() - 0.5) * 0.08)
        .addScaledVector(_bitangent, (Math.random() - 0.5) * 0.08);
      slot.vel
        .set(0, 0.30 + Math.random() * 0.38, 0)
        .addScaledVector(normal, 0.55 + Math.random() * 0.78)
        .addScaledVector(_tangent, (Math.random() - 0.5) * 0.55)
        .addScaledVector(_bitangent, (Math.random() - 0.5) * 0.55);
      slot.startScale = 0.13 + Math.random() * 0.07;
      slot.endScale = 0.48 + Math.random() * 0.26;
      slot.roll = Math.random() * Math.PI * 2;

      _col.set(baseTint).multiplyScalar(0.88 + Math.random() * 0.22);
      bank.dustMesh.setColorAt(idx, _col);
    }
    if (bank.dustMesh.instanceColor) bank.dustMesh.instanceColor.needsUpdate = true;
    bank.dustMesh.visible = true;
    bank.dustDirty = true;
  }

  function spawnMuzzleSmoke(bank, muzzlePos) {
    const idx = bank.dustCursor;
    const slot = bank.dust[idx];
    bank.dustCursor = (bank.dustCursor + 1) % DUST_POOL_SIZE;

    if (camera) {
      camera.getWorldDirection(_camForward);
    } else {
      _camForward.set(0, 0, -1);
    }

    slot.active = true;
    slot.age = 0;
    slot.duration = 0.32 + Math.random() * 0.16;
    slot.pos.copy(muzzlePos).addScaledVector(_camForward, 0.18);
    slot.vel
      .copy(_camForward)
      .multiplyScalar(0.85 + Math.random() * 0.55);
    slot.vel.y += 0.42 + Math.random() * 0.28;
    slot.startScale = 0.06;
    slot.endScale = 0.28 + Math.random() * 0.12;
    slot.roll = Math.random() * Math.PI * 2;

    _col.set(bank.layer === LAYER_NOW ? '#b8c4cc' : '#e6dfd4');
    bank.dustMesh.setColorAt(idx, _col);
    if (bank.dustMesh.instanceColor) bank.dustMesh.instanceColor.needsUpdate = true;
    bank.dustMesh.visible = true;
    bank.dustDirty = true;
  }

  function spawnDecal(bank, point, normal) {
    const idx = bank.decalCursor;
    bank.decalCursor = (bank.decalCursor + 1) % DECAL_POOL_SIZE;
    bank.activeDecals = Math.min(DECAL_POOL_SIZE, bank.activeDecals + 1);

    _pos.copy(point).addScaledVector(normal, 0.012);
    _quat.setFromUnitVectors(_zAxis, normal);
    _rollQuat.setFromAxisAngle(_zAxis, Math.random() * Math.PI * 2);
    _quat.multiply(_rollQuat);

    const s = 0.85 + Math.random() * 0.38;
    _scale.set(s, s, 1);
    _mat.compose(_pos, _quat, _scale);

    bank.decalMesh.setMatrixAt(idx, _mat);
    bank.decalMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Triggers muzzle flash sprite, borrowed world light pulse, barrel smoke, tracer, and surface impact FX.
   */
  function spawnShot({
    hitPoint,
    hitNormal = null,
    didHit = false,
    isTarget = false,
    decal = true, // false on things that move, a hole would stay behind in the air
    timeline = 0,
    weapon = 'smg',
  }) {
    const tl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    const bank = banks[tl];
    const isArc = weapon === 'arc';
    shotsSpawned += 1;

    // 1. Viewmodel muzzle flash sprite + borrowed pooled world point light + rising barrel smoke wisp.
    flashSeconds = isArc ? ARC_FLASH_DURATION : MUZZLE_FLASH_DURATION;
    flashLight = isArc ? ARC_FLASH_LIGHT : null;
    muzzleTimer = flashSeconds;
    muzzleSprite.visible = true;
    const flashScale = (20 + Math.random() * 9) * (isArc ? 1.5 : 1);
    muzzleSprite.scale.set(flashScale, flashScale, 1);
    muzzleMat.rotation = Math.random() * Math.PI * 2;
    muzzleMat.opacity = 1.0;

    const muzzlePos = getWorldMuzzlePosition(_worldMuzzle);
    lighting?.setMuzzleFlashLight?.(muzzlePos, 1.0, flashLight);
    spawnMuzzleSmoke(bank, muzzlePos);

    // 2. Pooled tapered HDR tracer bolt from barrel tip to impact/far point.
    if (hitPoint && isArc) spawnArcBeam(tl, muzzlePos, hitPoint);
    else if (hitPoint) spawnTracer(bank, muzzlePos, hitPoint);

    // 3. Impact flash, bouncing ember sparks, billowing dust, and bounded world bullet hole decals.
    if (didHit && hitPoint && hitNormal) {
      impactsSpawned += 1;
      if (isArc) {
        spawnArcImpact(bank, tl, hitPoint, hitNormal, { isTarget, decal });
      } else if (isTarget) {
        spawnImpactFlash(bank, hitPoint, hitNormal, 0.44);
        spawnSparks(bank, hitPoint, hitNormal, 12, 1.3);
      } else {
        spawnImpactFlash(bank, hitPoint, hitNormal, 0.30);
        spawnSparks(bank, hitPoint, hitNormal, 6, 0.9);
        spawnDust(bank, hitPoint, hitNormal, 3);
        if (decal) spawnDecal(bank, hitPoint, hitNormal);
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
    decal = true,
    timeline = 0,
  }) {
    const tl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    const bank = banks[tl];
    if (start && hitPoint) {
      spawnTracer(bank, start, hitPoint);
    }
    if (didHit && hitPoint && hitNormal) {
      impactsSpawned += 1;
      spawnImpactFlash(bank, hitPoint, hitNormal, 0.26);
      spawnSparks(bank, hitPoint, hitNormal, 5, 0.85);
      spawnDust(bank, hitPoint, hitNormal, 2);
      if (decal) spawnDecal(bank, hitPoint, hitNormal);
    }
  }

  /** The main bolt down the line of fire, with cold side arcs that wander off it and die in the air. */
  function spawnArcBeam(tl, from, to) {
    bolts.strike(tl, from, to, { width: 0.05, wander: 0.022, seconds: 0.15, tint: ARC_HOT });
    for (let i = 0; i < 2; i++) bolts.strike(tl, from, to, { width: 0.02, wander: 0.13, seconds: 0.11 + i * 0.03, tint: ARC_COLD });
    const reach = 0.18 + Math.random() * 0.3;
    _fork.lerpVectors(from, to, reach);
    const spread = Math.min(1.1, from.distanceTo(to) * 0.12);
    _fork.x += (Math.random() - 0.5) * spread;
    _fork.y += (Math.random() - 0.3) * spread;
    _fork.z += (Math.random() - 0.5) * spread;
    bolts.strike(tl, from, _fork, { width: 0.016, wander: 0.09, seconds: 0.09, tint: ARC_COLD });
  }

  /** Molten splash: a long shower, a white flash, a coal that glows on, and arcs crawling over the surface. */
  function spawnArcImpact(bank, tl, point, normal, { isTarget, decal }) {
    spawnImpactFlash(bank, point, normal, 0.78);
    spawnImpactFlash(bank, point, normal, 0.3, 0.42);
    spawnSparks(bank, point, normal, isTarget ? 14 : 18, 1.7, 1.9);
    for (let i = 0; i < 3; i++) {
      _fork.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(1.3);
      _fork.addScaledVector(normal, 0.1 - Math.min(0, _fork.dot(normal))).add(point);
      bolts.strike(tl, point, _fork, { width: 0.014, wander: 0.07, seconds: 0.13 + i * 0.05, tint: ARC_COLD });
    }
    if (isTarget) return;
    spawnDust(bank, point, normal, 4);
    if (decal) spawnDecal(bank, point, normal);
  }

  /** The second jump of an arc, from one soldier to the next. */
  function spawnArcJump({ from, to, normal, timeline = 0 }) {
    const tl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    bolts.strike(tl, from, to, { width: 0.045, wander: 0.16, seconds: 0.2, tint: ARC_COLD });
    bolts.strike(tl, from, to, { width: 0.02, wander: 0.26, seconds: 0.16, tint: ARC_HOT });
    spawnImpactFlash(banks[tl], to, normal, 0.5);
    spawnSparks(banks[tl], to, normal, 8, 1.2);
  }

  /** Loose burst of sparks with a flash at its root: cutscene impacts, muzzle pops, broken wiring. */
  function spawnBurst({ point, normal, count = 8, scale = 1, dust = 0, timeline = 0 }) {
    const bank = banks[timeline === 1 || timeline === 'NOW' ? 1 : 0];
    spawnImpactFlash(bank, point, normal, 0.32 * scale);
    if (count > 0) spawnSparks(bank, point, normal, count, scale);
    if (dust > 0) spawnDust(bank, point, normal, dust);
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
      const streakLen = Math.min(tr.length * 0.44, 3.6);
      const headDist = Math.min(tr.length, tr.length * p + streakLen * 0.5);
      const tailDist = Math.max(0, headDist - streakLen);
      const midDist = (headDist + tailDist) * 0.5;
      const segLen = Math.max(0.05, headDist - tailDist);

      _dir.subVectors(tr.end, tr.start).normalize();
      _pos.copy(tr.start).addScaledVector(_dir, midDist);
      _quat.setFromUnitVectors(_zAxis, _dir);
      const fade = 1 - p * 0.55;
      _scale.set(fade, fade, segLen);
      _mat.compose(_pos, _quat, _scale);
      bank.tracerMesh.setMatrixAt(i, _mat);
      bank.tracersDirty = true;
    }
    if (bank.tracersDirty) {
      bank.tracerMesh.instanceMatrix.needsUpdate = true;
      bank.tracersDirty = anyTracerActive;
    }
    if (!isWarmupActive) {
      bank.tracerMesh.visible = anyTracerActive;
    }

    // Update sparks (with street-level bounce + hot-to-ember cooling tint).
    let anySparkActive = false;
    let sparkColorsUpdated = false;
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
      sp.vel.multiplyScalar(Math.max(0, 1 - 2.9 * dt));
      sp.pos.addScaledVector(sp.vel, dt);

      // Street-level spark bounce so embers skitter naturally across cobbles and asphalt.
      if (sp.pos.y < sp.floorY && sp.vel.y < 0) {
        sp.pos.y = sp.floorY;
        sp.vel.y = -sp.vel.y * 0.42;
        sp.vel.x *= 0.72;
        sp.vel.z *= 0.72;
      }

      const life = 1 - sp.age / sp.duration;
      const speed = sp.vel.length();
      if (speed > 0.05) {
        _dir.copy(sp.vel).divideScalar(speed);
      } else {
        _dir.set(0, -1, 0);
      }
      _quat.setFromUnitVectors(_zAxis, _dir);
      const streak = clamp(speed * 0.085, 0.25, 1.65) * life;
      _scale.set(sp.size * life, sp.size * life, streak);
      _mat.compose(sp.pos, _quat, _scale);
      bank.sparkMesh.setMatrixAt(i, _mat);

      // Cool HDR ember from incandescent white-gold -> hot orange -> deep red ember.
      const heat = life * life;
      _col.setRGB(1.4 + 2.2 * heat, 0.32 + 2.35 * heat, 0.06 + 1.35 * heat * heat);
      bank.sparkMesh.setColorAt(i, _col);
      sparkColorsUpdated = true;
      bank.sparksDirty = true;
    }
    if (bank.sparksDirty) {
      bank.sparkMesh.instanceMatrix.needsUpdate = true;
      if (sparkColorsUpdated && bank.sparkMesh.instanceColor) {
        bank.sparkMesh.instanceColor.needsUpdate = true;
      }
      bank.sparksDirty = anySparkActive;
    }
    if (!isWarmupActive) {
      bank.sparkMesh.visible = anySparkActive;
    }

    // Shared camera billboard orientation for impact flashes & dust puffs.
    if (camera) {
      camera.getWorldQuaternion(_quat);
    } else {
      _quat.identity();
    }

    // Update HDR impact flash billboards.
    let anyFlashActive = false;
    for (let i = 0; i < IMPACT_FLASH_POOL_SIZE; i++) {
      const fl = bank.impactFlashes[i];
      if (!fl.active) continue;
      fl.age += dt;
      if (fl.age >= fl.duration) {
        fl.active = false;
        _mat.compose(_pos.set(0, 0, 0), _quat.identity(), _zeroScale);
        bank.impactFlashMesh.setMatrixAt(i, _mat);
        bank.impactFlashesDirty = true;
        continue;
      }
      anyFlashActive = true;
      const p = fl.age / fl.duration;
      const s = fl.maxScale * (1.0 - p * p);
      _rollQuat.setFromAxisAngle(_zAxis, fl.roll);
      _billQuat.copy(_quat).multiply(_rollQuat);
      _scale.set(s, s, 1);
      _mat.compose(fl.pos, _billQuat, _scale);
      bank.impactFlashMesh.setMatrixAt(i, _mat);
      bank.impactFlashesDirty = true;
    }
    if (bank.impactFlashesDirty) {
      bank.impactFlashMesh.instanceMatrix.needsUpdate = true;
      bank.impactFlashesDirty = anyFlashActive;
    }
    if (!isWarmupActive) {
      bank.impactFlashMesh.visible = anyFlashActive;
    }

    // Update dust & barrel smoke puffs (billboarded toward camera).
    let anyDustActive = false;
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
      d.vel.multiplyScalar(Math.max(0, 1 - 3.8 * dt));
      d.pos.addScaledVector(d.vel, dt);

      const p = d.age / d.duration;
      const envelope = Math.sin(p * Math.PI);
      const s = (d.startScale + (d.endScale - d.startScale) * p) * Math.max(0.1, envelope);

      _rollQuat.setFromAxisAngle(_zAxis, d.roll + p * 0.65);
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
    if (!isWarmupActive) {
      bank.dustMesh.visible = anyDustActive;
    }
  }

  function tick(worldDt, realDt = worldDt) {
    if (realDt > 0 && muzzleTimer > 0) {
      muzzleTimer = Math.max(0, muzzleTimer - realDt);
      const alpha = muzzleTimer / flashSeconds;
      if (alpha > 0.01) {
        muzzleSprite.visible = true;
        muzzleMat.opacity = alpha;
        const muzzlePos = getWorldMuzzlePosition(_worldMuzzle);
        lighting?.setMuzzleFlashLight?.(muzzlePos, alpha, flashLight);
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
      bolts.update(worldDt);
    }
  }

  /**
   * Reveals one instance of every FX pool plus the viewmodel muzzle flash during
   * boot warmup so all FX shaders compile before frame 0 (zero first-shot hitch).
   */
  function setWarmupVisible(visible, warmCam = camera) {
    isWarmupActive = Boolean(visible);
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
      for (let i = 0; i < banks.length; i++) bolts.strike(i, _pos, _worldMuzzle.copy(_pos).addScaledVector(_up, 0.5), { seconds: 1 });
      for (const bank of banks) {
        bank.tracerMesh.visible = true;
        bank.sparkMesh.visible = true;
        bank.impactFlashMesh.visible = true;
        bank.dustMesh.visible = true;
        bank.tracerMesh.setMatrixAt(0, _mat);
        bank.sparkMesh.setMatrixAt(0, _mat);
        bank.impactFlashMesh.setMatrixAt(0, _mat);
        bank.dustMesh.setMatrixAt(0, _mat);
        bank.decalMesh.setMatrixAt(0, _mat);
        bank.tracerMesh.instanceMatrix.needsUpdate = true;
        bank.sparkMesh.instanceMatrix.needsUpdate = true;
        bank.impactFlashMesh.instanceMatrix.needsUpdate = true;
        bank.dustMesh.instanceMatrix.needsUpdate = true;
        bank.decalMesh.instanceMatrix.needsUpdate = true;
      }
    } else {
      clear();
    }
  }

  /** Drops every tracer, spark, puff and bullet hole: another level, or a run starting over. */
  function clear() {
    muzzleTimer = 0;
    muzzleSprite.visible = false;
    muzzleMat.opacity = 0;
    lighting?.setMuzzleFlashLight?.(null, 0);
    bolts.clear();
    for (const bank of banks) {
      for (const pool of [bank.tracers, bank.sparks, bank.impactFlashes, bank.dust]) for (const slot of pool) slot.active = false;
      clearInstancedMesh(bank.tracerMesh);
      clearInstancedMesh(bank.sparkMesh);
      clearInstancedMesh(bank.impactFlashMesh);
      clearInstancedMesh(bank.dustMesh);
      clearInstancedMesh(bank.decalMesh);
      bank.tracerMesh.visible = false;
      bank.sparkMesh.visible = false;
      bank.impactFlashMesh.visible = false;
      bank.dustMesh.visible = false;
      bank.activeDecals = 0;
      bank.decalCursor = 0;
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
    bolts.dispose();
    muzzleMat.dispose();
    muzzleTex.dispose();
    dustTex.dispose();
    decalTex.dispose();
    shared.tracerGeom.dispose();
    shared.tracerMat.dispose();
    shared.sparkGeom.dispose();
    shared.sparkMat.dispose();
    shared.impactFlashGeom.dispose();
    shared.impactFlashMat.dispose();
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
    spawnArcJump,
    spawnBurst,
    tick,
    clear,
    setWarmupVisible,
    getState,
    dispose,
  };
}
