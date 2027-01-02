import * as THREE from 'three';
import { clamp } from '../core/math.js';
import { LAYER_NOW, LAYER_THEN } from '../world/layers.js';
import { createArcBolts } from './arcBolts.js';

const TRACER_POOL_SIZE = 12;
const SPARK_POOL_SIZE = 128;
const DUST_POOL_SIZE = 48;
const IMPACT_FLASH_POOL_SIZE = 12;
const PLASMA_POOL_SIZE = 6;
const BEAM_POOL_SIZE = 8;
const DECAL_POOL_SIZE = 44;

const MUZZLE_FLASH_DURATION = 0.044;
const RAIL_FLASH_DURATION = 0.085; // the plasma arc hangs a little longer than a powder flash
const RAIL_LIGHT_DURATION = 0.17;
// The rail rifle's discharge: colder, harder and further reaching than burning powder.
const RAIL_FLASH_LIGHT = Object.freeze({ color: '#6fd6ff', intensity: 85, distance: 20 });
const RAIL_BEAM_SECONDS = 0.62; // core and halo go in the first tenth, the ionised wisp drifts out the rest
const GRAVITY = 14.5;

// The Kestrel-9's discharge: hangs a little longer than burning powder, and lights the room.
const ARC_FLASH_DURATION = 0.085;
const ARC_FLASH_LIGHT = Object.freeze({ color: '#ffa060', intensity: 78, distance: 19 });
// Then the same pooled light jumps to where the bolt lands: hot metal and arcs crawling over it.
const ARC_STRIKE_SECONDS = 0.12;
const ARC_STRIKE_LIGHT = Object.freeze({ color: '#ffb488', intensity: 46, distance: 13 });
const ARC_JUMP_LIGHT = Object.freeze({ color: '#b3b8ff', intensity: 58, distance: 14 });
// The Breach-40: a big soft orange belch, more smoke than fire.
const LAUNCHER_FLASH_DURATION = 0.07;
const LAUNCHER_FLASH_LIGHT = Object.freeze({ color: '#ffa458', intensity: 52, distance: 15 });
const ARC_HOT = [2.9, 0.95, 0.2];
const ARC_COLD = [0.75, 0.85, 2.6];

// Scratch objects to avoid runtime allocations on fire frames.
const _mat = new THREE.Matrix4();
const _beamMat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _zeroScale = new THREE.Vector3(0, 0, 0);
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _bitangent = new THREE.Vector3();
const _zeroQuat = new THREE.Quaternion();
const _rollQuat = new THREE.Quaternion();
const _billQuat = new THREE.Quaternion();
const _vmLocal = new THREE.Vector3();
const _worldMuzzle = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _ricochet = new THREE.Vector3();
const _shotDir = new THREE.Vector3();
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
 * Rail rifle discharge: a tight white-cyan core with forked electric filaments, drawn once at boot.
 */
function createPlasmaTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size * 0.5;
  let seed = 41;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  const halo = ctx.createRadialGradient(half, half, 2, half, half, half);
  halo.addColorStop(0.0, 'rgba(210, 250, 255, 0.9)');
  halo.addColorStop(0.12, 'rgba(110, 226, 255, 0.5)');
  halo.addColorStop(0.36, 'rgba(34, 140, 255, 0.14)');
  halo.addColorStop(0.75, 'rgba(20, 70, 255, 0.03)');
  halo.addColorStop(1.0, 'rgba(10, 40, 255, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  /** A jagged bolt that forks as it goes; drawn wide and blue, then thin and white. */
  const bolt = (x, y, angle, len, width, depth) => {
    const points = [[x, y]];
    const steps = 7;
    let a = angle;
    for (let i = 0; i < steps; i++) {
      a = angle + (rand() - 0.5) * 1.25;
      x += (Math.cos(a) * len) / steps;
      y += (Math.sin(a) * len) / steps;
      points.push([x, y]);
      if (depth > 0 && i > 1 && rand() < 0.4) bolt(x, y, a + (rand() - 0.5) * 1.8, len * 0.42, width * 0.6, depth - 1);
    }
    for (const [w, style] of [[width * 4.2, 'rgba(24, 120, 255, 0.16)'], [width * 1.9, 'rgba(70, 205, 255, 0.5)'], [width * 0.75, 'rgba(236, 253, 255, 0.95)']]) {
      ctx.strokeStyle = style;
      ctx.lineWidth = w;
      ctx.beginPath();
      points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
    }
  };
  for (let i = 0; i < 9; i++) bolt(half, half, (i / 9) * Math.PI * 2 + rand() * 0.5, half * (0.5 + rand() * 0.4), 2.2, 2);

  const core = ctx.createRadialGradient(half, half, 1, half, half, half * 0.2);
  core.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  core.addColorStop(0.5, 'rgba(206, 248, 255, 0.85)');
  core.addColorStop(1.0, 'rgba(90, 214, 255, 0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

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

/** One flat strip, x -1..1 across and z 0..1 along. The shader turns it about its axis to face the eye. */
function createBeamGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/**
 * Ionised rail beam. The instance matrix is not a transform: column 3 holds the muzzle end, column 2 the
 * whole path as a vector, column 0 (half width, age 0..1, seed).
 */
function createBeamMaterial() {
  return new THREE.ShaderMaterial({
    name: 'SecondHandRailBeamShader',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vBeam; // across, metres along, metres to the end
      varying vec2 vLife; // age, seed
      void main() {
        mat4 im = mat4(1.0);
        #ifdef USE_INSTANCING
          im = instanceMatrix;
        #endif
        vec3 path = im[2].xyz;
        float len = max(length(path), 0.001);
        vec3 at = im[3].xyz + path * position.z;
        vec3 side = cross(path / len, cameraPosition - at);
        side /= max(length(side), 0.0001);
        at += side * position.x * im[0].x;
        vBeam = vec3(position.x, position.z * len, (1.0 - position.z) * len);
        vLife = im[0].yz;
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vBeam;
      varying vec2 vLife;
      void main() {
        float a = vBeam.x;
        float d = vBeam.y;
        float t = vLife.x;
        float s = vLife.y;
        float hot = max(0.0, 1.0 - t * 7.5);
        float glow = max(0.0, 1.0 - t * 4.2);
        // Current ripples down the core while it is hot.
        float jitter = (sin(d * 9.0 + s * 40.0) + sin(d * 23.0 - s * 17.0)) * 0.014;
        float core = exp(-pow((a + jitter) * 26.0, 2.0)) * hot * hot;
        float halo = exp(-pow(a * 5.5, 2.0)) * glow * glow;
        // What is left is a thread of ionised air that curls and spreads as it dies.
        float curl = (sin(d * 2.3 + s * 21.0 + t * 3.0) * 0.6 + sin(d * 5.9 - s * 13.0 - t * 4.0) * 0.4) * t * 0.55;
        float spread = 0.06 + t * 0.34;
        float body = exp(-pow((a - curl) / spread, 2.0));
        float rag = 0.55 + 0.45 * sin(d * 3.7 + s * 31.0 + sin(d * 1.3) * 2.0);
        float wisp = body * rag * (1.0 - t) * (1.0 - t) * smoothstep(0.0, 0.06, t);
        vec3 col = vec3(3.4, 5.2, 5.8) * core + vec3(0.16, 0.95, 1.7) * halo * 0.8 + vec3(0.11, 0.17, 0.21) * wisp;
        col *= smoothstep(0.0, 0.12, vBeam.z) * (0.35 + 0.65 * smoothstep(0.0, 1.4, d));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Packs one beam into an instance matrix the way the beam shader reads it. */
function writeBeam(m, start, path, age, seed) {
  m.set(
    0.16, 0, path.x, start.x,
    age, 0, path.y, start.y,
    seed, 0, path.z, start.z,
    0, 0, 0, 1
  );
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

  const extra = (name, geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = `fx-${name}-L${layer}`;
    mesh.layers.set(layer);
    mesh.frustumCulled = false;
    mesh.visible = false;
    clearInstancedMesh(mesh);
    return mesh;
  };
  const plasmaMesh = extra('plasma', shared.impactFlashGeom, shared.plasmaMat, PLASMA_POOL_SIZE);
  const beamMesh = extra('beams', shared.beamGeom, shared.beamMat, BEAM_POOL_SIZE);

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
    plasma: false,
  }));

  const flashPool = (length) => Array.from({ length }, () => ({
    active: false,
    age: 0,
    duration: 0.055,
    pos: new THREE.Vector3(),
    maxScale: 0.34,
    roll: 0,
  }));
  const impactFlashes = flashPool(IMPACT_FLASH_POOL_SIZE);
  const plasma = flashPool(PLASMA_POOL_SIZE);

  const beams = Array.from({ length: BEAM_POOL_SIZE }, () => ({
    active: false,
    age: 0,
    seed: 0,
    start: new THREE.Vector3(),
    path: new THREE.Vector3(),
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
    plasmaMesh,
    beamMesh,
    dustMesh,
    decalMesh,
    tracers,
    sparks,
    impactFlashes,
    plasma,
    beams,
    dust,
    tracerCursor: 0,
    sparkCursor: 0,
    impactFlashCursor: 0,
    plasmaCursor: 0,
    beamCursor: 0,
    dustCursor: 0,
    decalCursor: 0,
    activeDecals: 0,
    tracersDirty: false,
    sparksDirty: false,
    dustDirty: false,
  };
}

// HDR boost so UnrealBloomPass catches the muzzle flash.
const POWDER_FLASH = new THREE.Color(2.45, 2.0, 1.4);
const PLASMA_FLASH = new THREE.Color(2.1, 2.6, 2.9);

/**
 * Pooled combat FX manager:
 * - Viewmodel muzzle flash sprite on `viewmodel.muzzleAnchor` + borrowed fixed-pool world light + barrel smoke
 * - Per-timeline pooled HDR tapered tracers, bouncing ember sparks, HDR impact flashes, dust puffs, and bullet decals
 * - Pre-warmable before frame 0 so the very first shot never compiles shaders or hitches
 */
export function createCombatFx({ scene, vmScene, camera, vmCamera, lighting, viewmodel }) {
  const root = new THREE.Group();
  root.name = 'combat-fx-root';
  // None of this is a surface: drawn into the ambient occlusion pre-pass, tracers and flashes leave black
  // cards behind and a rail beam, whose instance matrix is not a transform, a wedge across the screen.
  root.userData.skipAO = true;
  scene.add(root);

  const muzzleTex = createMuzzleFlashTexture();
  const plasmaTex = createPlasmaTexture();
  const dustTex = createDustTexture();
  const decalTex = createBulletHoleTexture();

  // Muzzle flash sprite mounted directly to `viewmodel.muzzleAnchor` inside `vmScene`.
  // Note: `modelRoot` is scaled 0.01 (cm -> m), so local size ~24 cm renders ~0.24 m at the barrel tip.
  const muzzleMat = new THREE.SpriteMaterial({
    map: muzzleTex,
    color: POWDER_FLASH.clone(),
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

    plasmaMat: new THREE.MeshBasicMaterial({
      map: plasmaTex,
      color: new THREE.Color(2.2, 2.6, 2.8),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),

    beamGeom: createBeamGeometry(),
    beamMat: createBeamMaterial(),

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
    root.add(bank.plasmaMesh);
    root.add(bank.beamMesh);
    root.add(bank.dustMesh);
    root.add(bank.decalMesh);
  }

  const bolts = createArcBolts([LAYER_THEN, LAYER_NOW]);
  root.add(...bolts.meshes);
  const _fork = new THREE.Vector3();

  let muzzleTimer = 0;
  let flashSeconds = MUZZLE_FLASH_DURATION;
  let flashLight = null; // a weapon's own flash light, or null for burning powder
  let railLight = 0; // seconds left of the rail rifle's own light
  let strikeLight = 0; // seconds left of the light where an arc landed
  let strikeLook = ARC_STRIKE_LIGHT;
  const strikePos = new THREE.Vector3();
  function lightStrike(point, normal, look) {
    strikePos.copy(point).addScaledVector(normal ?? _up, 0.35);
    strikeLook = look;
    strikeLight = ARC_STRIKE_SECONDS;
  }
  let shotsSpawned = 0;
  let impactsSpawned = 0;
  let isWarmupActive = false;
  const lateDraws = new Set(); // what hangs on the gun and must be placed after it, once a frame

  /**
   * Computes an accurate world-space muzzle origin by projecting `viewmodel.muzzleAnchor`
   * from `vmCamera` local space into world `camera` space. The two passes use different FOVs, so
   * the pistol's, rail rifle's, arc carbine's, launcher's and lance's point is widened or narrowed to land on the same screen pixel in the world pass.
   */
  function getWorldMuzzlePosition(out = _worldMuzzle) {
    if (viewmodel?.muzzleAnchor && camera) {
      viewmodel.muzzleAnchor.updateWorldMatrix(true, false);
      viewmodel.muzzleAnchor.getWorldPosition(_vmLocal);
      if (vmCamera && viewmodel.weaponId && viewmodel.weaponId !== 'smg' && viewmodel.weaponId !== 'shotgun' && viewmodel.weaponId !== 'carbine') {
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

  /** The line a rail burns through the air, muzzle to impact. */
  function spawnBeam(bank, start, end) {
    const slot = bank.beams[bank.beamCursor];
    bank.beamCursor = (bank.beamCursor + 1) % BEAM_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.seed = Math.random();
    slot.start.copy(start);
    slot.path.subVectors(end, start);
    bank.beamMesh.visible = true;
  }

  /**
   * Molten metal off a rail hit: most of it sprays along the ricochet, some just drips, and it lives long
   * enough to bounce on the floor Holt stands on.
   */
  function spawnMolten(bank, point, normal, incoming, count) {
    _ricochet.copy(incoming).addScaledVector(normal, -1.75 * incoming.dot(normal)).normalize();
    const floor = camera ? Math.min(point.y, camera.position.y - 1.6) + 0.03 : -Infinity;
    for (let i = 0; i < count; i++) {
      const slot = bank.sparks[bank.sparkCursor];
      bank.sparkCursor = (bank.sparkCursor + 1) % SPARK_POOL_SIZE;
      const streak = Math.random() < 0.6;
      const spread = streak ? 0.42 : 1.1;
      slot.active = true;
      slot.age = 0;
      slot.plasma = false;
      slot.duration = streak ? 0.26 + Math.random() * 0.34 : 0.55 + Math.random() * 0.65;
      slot.pos.copy(point).addScaledVector(normal, 0.03);
      slot.vel
        .copy(streak ? _ricochet : normal)
        .add(_tangent.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(spread * 2))
        .normalize()
        .multiplyScalar(streak ? 7 + Math.random() * 9 : 1.4 + Math.random() * 3.2);
      // Nothing sprays back into the surface.
      const into = slot.vel.dot(normal);
      if (into < 0.3) slot.vel.addScaledVector(normal, 0.3 - into);
      slot.vel.y += 0.8 + Math.random() * 1.4;
      slot.size = streak ? 0.7 + Math.random() * 0.6 : 1.1 + Math.random() * 0.9;
      slot.floorY = floor;
    }
    bank.sparkMesh.visible = true;
    bank.sparksDirty = true;
  }

  /** Short cyan arcs thrown off the muzzle prongs. */
  function spawnArcs(bank, point, forward, count) {
    for (let i = 0; i < count; i++) {
      const slot = bank.sparks[bank.sparkCursor];
      bank.sparkCursor = (bank.sparkCursor + 1) % SPARK_POOL_SIZE;
      slot.active = true;
      slot.age = 0;
      slot.plasma = true;
      slot.duration = 0.07 + Math.random() * 0.1;
      slot.pos.copy(point);
      slot.vel
        .set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .multiplyScalar(2.2)
        .add(forward)
        .normalize()
        .multiplyScalar(3 + Math.random() * 5);
      slot.size = 0.3 + Math.random() * 0.25;
      slot.floorY = -Infinity;
    }
    bank.sparkMesh.visible = true;
    bank.sparksDirty = true;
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
      slot.plasma = false;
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
  }

  function spawnPlasmaFlash(bank, point, normal, scale) {
    const slot = bank.plasma[bank.plasmaCursor];
    bank.plasmaCursor = (bank.plasmaCursor + 1) % PLASMA_POOL_SIZE;
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.1;
    slot.pos.copy(point).addScaledVector(normal, 0.06);
    slot.maxScale = scale * (0.85 + Math.random() * 0.3);
    slot.roll = Math.random() * Math.PI * 2;
    bank.plasmaMesh.visible = true;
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
    muzzle = true, // false for the second and later pellets of one shot
    dense = false, // one of many pellets: smaller impacts, so a blast does not drain the pools
  }) {
    const tl = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    const bank = banks[tl];
    if (muzzle) shotsSpawned += 1;

    // 1. Viewmodel muzzle flash sprite + borrowed pooled world point light + rising barrel smoke wisp.
    const isRail = weapon === 'rail';
    const isArc = weapon === 'arc';
    const isLauncher = weapon === 'launcher';
    const muzzlePos = getWorldMuzzlePosition(_worldMuzzle);
    if (muzzle) {
      flashSeconds = isRail ? RAIL_FLASH_DURATION : isArc ? ARC_FLASH_DURATION : isLauncher ? LAUNCHER_FLASH_DURATION : MUZZLE_FLASH_DURATION;
      flashLight = isRail ? RAIL_FLASH_LIGHT : isArc ? ARC_FLASH_LIGHT : isLauncher ? LAUNCHER_FLASH_LIGHT : null;
      railLight = isRail ? RAIL_LIGHT_DURATION : 0;
      strikeLight = 0;
      muzzleTimer = flashSeconds;
      muzzleSprite.visible = true;
      const flashScale = isRail ? 25 + Math.random() * 7 : (20 + Math.random() * 9) * (isArc ? 1.5 : 1);
      muzzleSprite.scale.set(flashScale, flashScale, 1);
      muzzleMat.map = isRail ? plasmaTex : muzzleTex;
      muzzleMat.color.copy(isRail ? PLASMA_FLASH : POWDER_FLASH);
      muzzleMat.rotation = Math.random() * Math.PI * 2;
      muzzleMat.opacity = 1.0;
      lighting?.setMuzzleFlashLight?.(muzzlePos, 1.0, flashLight);
      spawnMuzzleSmoke(bank, muzzlePos);
      if (isLauncher) for (let i = 0; i < 3; i++) spawnMuzzleSmoke(bank, muzzlePos);
    }

    // 2. A rail burns one line down its whole path, an arc forks down it; the other guns send a tapered HDR tracer bolt.
    if (hitPoint && isRail) {
      _shotDir.subVectors(hitPoint, muzzlePos).normalize();
      spawnBeam(bank, muzzlePos, hitPoint);
      spawnArcs(bank, muzzlePos, _shotDir, 6);
      spawnMuzzleSmoke(bank, muzzlePos);
    } else if (hitPoint && isArc) {
      spawnArcBeam(tl, muzzlePos, hitPoint);
    } else if (hitPoint) {
      spawnTracer(bank, muzzlePos, hitPoint);
    }

    // 3. Impact flash, bouncing ember sparks, billowing dust, and bounded world bullet hole decals.
    if (didHit && hitPoint && hitNormal) {
      impactsSpawned += 1;
      if (isRail) {
        spawnPlasmaFlash(bank, hitPoint, hitNormal, 1.05);
        spawnImpactFlash(bank, hitPoint, hitNormal, 0.5);
        spawnMolten(bank, hitPoint, hitNormal, _shotDir, isTarget ? 16 : 26);
        if (!isTarget) {
          spawnDust(bank, hitPoint, hitNormal, 4);
          if (decal) spawnDecal(bank, hitPoint, hitNormal);
        }
      } else if (isArc) {
        spawnArcImpact(bank, tl, hitPoint, hitNormal, { isTarget, decal });
        lightStrike(hitPoint, hitNormal, ARC_STRIKE_LIGHT);
      } else if (isTarget) {
        spawnImpactFlash(bank, hitPoint, hitNormal, dense ? 0.26 : 0.44);
        spawnSparks(bank, hitPoint, hitNormal, dense ? 3 : 12, 1.3);
      } else {
        spawnImpactFlash(bank, hitPoint, hitNormal, dense ? 0.2 : 0.3);
        spawnSparks(bank, hitPoint, hitNormal, dense ? 2 : 6, 0.9);
        spawnDust(bank, hitPoint, hitNormal, dense ? 1 : 3);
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
      lighting?.flashShot?.(start);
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
    lightStrike(to, normal, ARC_JUMP_LIGHT);
  }

  /** Loose burst of sparks with a flash at its root: cutscene impacts, muzzle pops, broken wiring. */
  function spawnBurst({ point, normal, count = 8, scale = 1, dust = 0, timeline = 0 }) {
    const bank = banks[timeline === 1 || timeline === 'NOW' ? 1 : 0];
    spawnImpactFlash(bank, point, normal, 0.32 * scale);
    if (count > 0) spawnSparks(bank, point, normal, count, scale);
    if (dust > 0) spawnDust(bank, point, normal, dust);
  }

  /** Where the Cinder-8's beam eats into something: a few molten drops, no flash of their own, and now and then smoke. */
  function spawnBurn({ point, normal, from, count = 2, smoke = false, timeline = 0 }) {
    const bank = banks[timeline === 1 || timeline === 'NOW' ? 1 : 0];
    spawnMolten(bank, point, normal, _shotDir.subVectors(point, from).normalize(), count);
    if (smoke) spawnDust(bank, point, normal, 1);
  }

  /** Billboards that swell and go; `_quat` holds the camera's orientation. */
  function updateFlashes(mesh, slots, dt) {
    let live = false;
    let dirty = false;
    for (let i = 0; i < slots.length; i++) {
      const fl = slots[i];
      if (!fl.active) continue;
      dirty = true;
      fl.age += dt;
      if (fl.age >= fl.duration) {
        fl.active = false;
        _mat.compose(_pos.set(0, 0, 0), _zeroQuat, _zeroScale);
        mesh.setMatrixAt(i, _mat);
        continue;
      }
      live = true;
      const p = fl.age / fl.duration;
      const s = fl.maxScale * (1.0 - p * p);
      _rollQuat.setFromAxisAngle(_zAxis, fl.roll);
      _billQuat.copy(_quat).multiply(_rollQuat);
      _mat.compose(fl.pos, _billQuat, _scale.set(s, s, 1));
      mesh.setMatrixAt(i, _mat);
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
    if (!isWarmupActive) mesh.visible = live;
  }

  function updateBeams(bank, dt) {
    const mesh = bank.beamMesh;
    let live = false;
    let dirty = false;
    for (let i = 0; i < BEAM_POOL_SIZE; i++) {
      const b = bank.beams[i];
      if (!b.active) continue;
      dirty = true;
      b.age += dt;
      const p = b.age / RAIL_BEAM_SECONDS;
      if (p >= 1) {
        b.active = false;
        _mat.compose(_pos.set(0, 0, 0), _zeroQuat, _zeroScale);
      } else {
        live = true;
        writeBeam(_mat, b.start, b.path, p, b.seed);
      }
      mesh.setMatrixAt(i, _mat);
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
    if (!isWarmupActive) mesh.visible = live;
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
      if (sp.plasma) _col.setRGB(0.5 + 2.2 * heat, 1.6 + 2.4 * heat, 3.0 + 1.6 * heat);
      else _col.setRGB(1.4 + 2.2 * heat, 0.32 + 2.35 * heat, 0.06 + 1.35 * heat * heat);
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
    updateFlashes(bank.impactFlashMesh, bank.impactFlashes, dt);
    updateFlashes(bank.plasmaMesh, bank.plasma, dt);
    updateBeams(bank, dt);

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
    if (realDt > 0 && (muzzleTimer > 0 || railLight > 0 || strikeLight > 0)) {
      muzzleTimer = Math.max(0, muzzleTimer - realDt);
      const wasRail = railLight > 0;
      railLight = Math.max(0, railLight - realDt);
      const alpha = muzzleTimer / flashSeconds;
      const shown = alpha > 0.01;
      muzzleSprite.visible = shown;
      muzzleMat.opacity = shown ? alpha : 0;
      // The rail's light outlives its flash, so wet concrete is still lit while the beam fades.
      const k = railLight / RAIL_LIGHT_DURATION;
      const glow = wasRail ? k * k : alpha;
      // An arc's light is at the muzzle for the first half of the flash, then where it struck.
      const struck = strikeLight > 0 && alpha < 0.5;
      if (struck) strikeLight = Math.max(0, strikeLight - realDt);
      const heat = strikeLight / ARC_STRIKE_SECONDS;
      if (struck && heat > 0.01) lighting?.setMuzzleFlashLight?.(strikePos, heat, strikeLook);
      else if (glow > 0.01) lighting?.setMuzzleFlashLight?.(getWorldMuzzlePosition(_worldMuzzle), glow, flashLight);
      else {
        railLight = strikeLight = 0;
        lighting?.setMuzzleFlashLight?.(null, 0);
      }
    }

    if (worldDt > 0) {
      for (let i = 0; i < banks.length; i++) {
        updateBank(banks[i], worldDt);
      }
      bolts.update(worldDt);
    }
    for (const draw of lateDraws) draw(worldDt, realDt);
  }

  /**
   * Reveals one instance of every FX pool plus the viewmodel muzzle flash during
   * boot warmup so all FX shaders compile before frame 0 (zero first-shot hitch).
   */
  function setWarmupVisible(visible, warmCam = camera) {
    isWarmupActive = Boolean(visible);
    // The gun can be out of frame while warming up, and a culled flash would compile on the first shot.
    muzzleSprite.frustumCulled = !isWarmupActive;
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
        bank.plasmaMesh.visible = true;
        bank.beamMesh.visible = true;
        bank.dustMesh.visible = true;
        bank.plasmaMesh.setMatrixAt(0, _mat);
        bank.plasmaMesh.instanceMatrix.needsUpdate = true;
        writeBeam(_beamMat, _pos, _zAxis, 0.02, 0.5);
        bank.beamMesh.setMatrixAt(0, _beamMat);
        bank.beamMesh.instanceMatrix.needsUpdate = true;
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
    railLight = strikeLight = 0;
    muzzleSprite.visible = false;
    muzzleMat.opacity = 0;
    lighting?.setMuzzleFlashLight?.(null, 0);
    bolts.clear();
    for (const bank of banks) {
      for (const pool of [bank.tracers, bank.sparks, bank.impactFlashes, bank.plasma, bank.beams, bank.dust]) for (const slot of pool) slot.active = false;
      clearInstancedMesh(bank.tracerMesh);
      clearInstancedMesh(bank.sparkMesh);
      clearInstancedMesh(bank.impactFlashMesh);
      clearInstancedMesh(bank.plasmaMesh);
      clearInstancedMesh(bank.beamMesh);
      clearInstancedMesh(bank.dustMesh);
      clearInstancedMesh(bank.decalMesh);
      bank.tracerMesh.visible = false;
      bank.sparkMesh.visible = false;
      bank.impactFlashMesh.visible = false;
      bank.plasmaMesh.visible = false;
      bank.beamMesh.visible = false;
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
    plasmaTex.dispose();
    dustTex.dispose();
    decalTex.dispose();
    shared.tracerGeom.dispose();
    shared.tracerMat.dispose();
    shared.sparkGeom.dispose();
    shared.sparkMat.dispose();
    shared.impactFlashGeom.dispose();
    shared.impactFlashMat.dispose();
    shared.plasmaMat.dispose();
    shared.beamGeom.dispose();
    shared.beamMat.dispose();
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
    spawnBurn,
    getWorldMuzzlePosition,
    /** Calls `draw(worldDt, realDt)` at the end of every tick, when camera and gun stand where they are drawn. Returns the way out. */
    addLate(draw) {
      lateDraws.add(draw);
      return () => lateDraws.delete(draw);
    },
    tick,
    clear,
    setWarmupVisible,
    getState,
    dispose,
  };
}
