import * as THREE from 'three';
import { clamp, damp } from '../core/math.js';

/**
 * SECOND HAND - The Escapement (LONGCASE ESC-2)
 *
 * Military sci-fi wrist-mounted shift hardware parented directly to `L_wrist_03`.
 * All dimensions are in GLB source units (centimeters: 1 unit = 10 mm; modelRoot scales by 0.01).
 *
 * Measured across all 234 authored frames of `fps_animated_smg.glb` (`armmesh_arms_0`):
 * - In the forearm-aligned basis anchored at `L_wrist_03`, the wrist/sleeve cross-section
 *   stays tightly bounded across every reload/bolt-pull frame:
 *     z = 1.5: rx=4.32, ry=4.61, maxR=4.98
 *     z = 3.5: rx=4.37, ry=4.74, maxR=5.18
 *     z = 5.5: rx=4.84, ry=5.22, maxR=5.42
 * - Dorsal face toward player eyes lies around +130 deg in the forearm XY plane
 *   (achieved by +40 deg Z-roll so local +Y faces the player, +Z runs back toward elbow).
 */

const MOUNT_Z_CENTER = 3.28; // 32.8 mm back from wrist joint, spanning ~1.1..5.5 cm
const MOUNT_ROLL_RAD = (40 * Math.PI) / 180; // Maps local +Y to 130 deg dorsal wrist face
const DECK_TILT_X = 0.045; // Subtle ergonomic pitch toward player eye (+Z) without rear self-clip

const COLOR_THEN = new THREE.Color('#f4b942'); // Gold (THEN 2411)
const COLOR_NOW = new THREE.Color('#46d8d2'); // Teal (NOW 2650)
const COLOR_DENY = new THREE.Color('#ff3535'); // Vivid red (Shift Denied)

const SWEEP_STEP_RAD = -(Math.PI * 2) / 12; // Clockwise 1 index mark (30 deg) per shift
const DEFAULT_LOCKOUT_S = 0.18;

/**
 * Creates a procedural brushed/machined metal canvas texture set (roughness + bump)
 * so gunmetal shells catch crisp micro-machined highlights without blooming.
 */
function createBrushedMetalMaps(width = 256, height = 256, { streakStrength = 26, baseRough = 105 } = {}) {
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d');

  rCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rCtx.fillRect(0, 0, width, height);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, width, height);

  let seed = 4112650;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < height; y++) {
    const delta = (rand() - 0.5) * streakStrength;
    const rv = Math.round(clamp(baseRough + delta, 52, 215));
    const bv = Math.round(clamp(128 + delta * 1.4, 80, 180));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, width, 1);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, width, 1);
  }

  for (let i = 0; i < 160; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const len = 18 + rand() * 80;
    const light = rand() > 0.5;
    rCtx.fillStyle = light ? 'rgba(165,165,165,0.16)' : 'rgba(65,65,65,0.16)';
    rCtx.fillRect(x, y, len, 1);
    bCtx.fillStyle = light ? 'rgba(175,175,175,0.2)' : 'rgba(85,85,85,0.2)';
    bCtx.fillRect(x, y, len, 1);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.colorSpace = THREE.NoColorSpace;

  return { roughnessMap, bumpMap };
}

/**
 * Creates a subtle weathered matte ceramic texture (albedo + bump) tuned below the
 * BloomPass threshold (1.05) under the 2.35 key + 0.95 fill viewmodel rig so the
 * off-white ceramic shrouds read crisp and tactile instead of blowing out white.
 */
function createCeramicMaps(maxAniso = 4) {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  // Calibrated matte military off-white ceramic base (albedo ~0.58 sRGB -> crisp off-white under 2.35 key).
  ctx.fillStyle = '#92968f';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, size, size);

  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Subtle sintered ceramic speckle and service wear.
  for (let i = 0; i < 1400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 2.2;
    const dark = rand() > 0.42;
    ctx.fillStyle = dark ? 'rgba(58,62,58,0.08)' : 'rgba(206,210,202,0.08)';
    ctx.fillRect(x, y, r, r);
    bCtx.fillStyle = dark ? 'rgba(110,110,110,0.22)' : 'rgba(146,146,146,0.22)';
    bCtx.fillRect(x, y, r, r);
  }

  // Fine industrial wear scuffs.
  for (let i = 0; i < 36; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 28;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = 'rgba(54,58,56,0.14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

/**
 * Generates crisp 512x256 brushed-metal stencil plate maps reading `LONGCASE` / `ESC-2`
 * with micro serial ticks, calibrated to stay below BloomPass threshold for razor legibility.
 */
function createStencilPlateMaps(maxAniso = 4) {
  const w = 512;
  const h = 256;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');

  // Calibrated brushed gunmetal-titanium base (crisp metallic contrast without HDR bloom clipping).
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0.0, '#4f565e');
  grad.addColorStop(0.5, '#5e666f');
  grad.addColorStop(1.0, '#454c53');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  rCtx.fillStyle = 'rgb(138,138,138)';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = 'rgb(132,132,132)';
  bCtx.fillRect(0, 0, w, h);

  // Fine horizontal brushed titanium grain.
  let seed = 24112650;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < h; y += 2) {
    const shade = (rand() - 0.5) * 18;
    ctx.fillStyle = shade > 0 ? 'rgba(180,192,202,0.14)' : 'rgba(20,24,28,0.16)';
    ctx.fillRect(0, y, w, 1.5);
    const rv = Math.round(clamp(138 - shade * 0.9, 100, 178));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, w, 2);
    const bv = Math.round(clamp(132 + shade, 102, 164));
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, w, 2);
  }

  // Machined perimeter recessed channel.
  ctx.strokeStyle = '#181c20';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = 'rgba(170, 180, 188, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  bCtx.strokeStyle = 'rgb(60,60,60)';
  bCtx.lineWidth = 8;
  bCtx.strokeRect(12, 12, w - 24, h - 24);

  // Deep anodized charcoal header recess for `LONGCASE`.
  ctx.fillStyle = '#161a1e';
  ctx.fillRect(28, 28, w - 56, 104);
  rCtx.fillStyle = 'rgb(192,192,192)';
  rCtx.fillRect(28, 28, w - 56, 104);
  bCtx.fillStyle = 'rgb(92,92,92)';
  bCtx.fillRect(28, 28, w - 56, 104);

  // Primary stencil: LONGCASE (crisp warm off-white paint, stays below bloom knee).
  ctx.fillStyle = '#b4b9b2';
  ctx.font = '700 64px "Arial Narrow", "Impact", "Helvetica Neue", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LONGCASE', w * 0.5, 82);

  rCtx.fillStyle = 'rgb(212,212,212)';
  rCtx.font = ctx.font;
  rCtx.textAlign = 'center';
  rCtx.textBaseline = 'middle';
  rCtx.fillText('LONGCASE', w * 0.5, 82);

  bCtx.fillStyle = 'rgb(154,154,154)';
  bCtx.font = ctx.font;
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText('LONGCASE', w * 0.5, 82);

  // Lower brushed metal plate band: dark engraved `ESC-2` + serial + vernier ticks.
  ctx.fillStyle = '#7c848b';
  ctx.fillRect(28, 138, w - 56, 90);
  rCtx.fillStyle = 'rgb(160,160,160)';
  rCtx.fillRect(28, 138, w - 56, 90);

  ctx.fillStyle = '#121518';
  ctx.font = '800 58px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('ESC-2', 42, 184);

  bCtx.fillStyle = 'rgb(76,76,76)';
  bCtx.font = ctx.font;
  bCtx.textAlign = 'left';
  bCtx.fillText('ESC-2', 42, 184);

  // Subtle brass/amber calibration datum block.
  ctx.fillStyle = '#9c6e22';
  ctx.fillRect(236, 168, 22, 28);
  ctx.strokeStyle = '#15181c';
  ctx.lineWidth = 3;
  ctx.strokeRect(236, 168, 22, 28);

  // Micro serial code & etched vernier calibration ticks.
  ctx.fillStyle = '#181c20';
  ctx.font = '700 22px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('SER.02-239', w - 38, 166);

  for (let i = 0; i < 15; i++) {
    const tx = 286 + i * 13;
    const tall = i % 5 === 0;
    ctx.fillStyle = tall ? '#121518' : '#262b30';
    ctx.fillRect(tx, tall ? 186 : 194, tall ? 4 : 2.5, tall ? 26 : 18);
    bCtx.fillStyle = 'rgb(76,76,76)';
    bCtx.fillRect(tx, tall ? 186 : 194, tall ? 4 : 2.5, tall ? 26 : 18);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = maxAniso;

  return { map, roughnessMap, bumpMap };
}

/**
 * Generates a high-contrast 512x512 recessed military chronometer watch face
 * with 60 fine ticks, 12 bold index marks, cardinal markers, and micro dial print.
 */
function createDialFaceTexture(maxAniso = 4) {
  const size = 512;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Deep matte instrument black with radial depth falloff.
  const bg = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.5);
  bg.addColorStop(0.0, '#14181d');
  bg.addColorStop(0.68, '#0c0f13');
  bg.addColorStop(1.0, '#050709');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric turned-metal dial rings.
  ctx.strokeStyle = 'rgba(130, 148, 164, 0.14)';
  ctx.lineWidth = 2;
  for (const r of [90, 146, 202, 228]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Fine center crosshair hairlines.
  ctx.strokeStyle = 'rgba(140, 158, 172, 0.15)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 118, cy);
  ctx.lineTo(cx + 118, cy);
  ctx.moveTo(cx, cy - 118);
  ctx.lineTo(cx, cy + 118);
  ctx.stroke();

  // 60 precision radial tick marks + 12 bold index marks.
  for (let i = 0; i < 60; i++) {
    const angle = (i / 60) * Math.PI * 2 - Math.PI * 0.5;
    const isCardinal = i % 15 === 0;
    const isMajor = i % 5 === 0;

    const rOuter = 226;
    const rInner = isCardinal ? 180 : isMajor ? 192 : 208;
    const width = isCardinal ? 8 : isMajor ? 5 : 2;

    ctx.strokeStyle = isCardinal
      ? '#c8cec6'
      : isMajor
        ? '#9ea6a0'
        : 'rgba(148, 160, 168, 0.55)';
    ctx.lineWidth = width;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * rInner, cy + Math.sin(angle) * rInner);
    ctx.lineTo(cx + Math.cos(angle) * rOuter, cy + Math.sin(angle) * rOuter);
    ctx.stroke();
  }

  // 12 o'clock brass/amber triangular datum index pip.
  ctx.fillStyle = '#c89638';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 174);
  ctx.lineTo(cx - 13, cy - 150);
  ctx.lineTo(cx + 13, cy - 150);
  ctx.closePath();
  ctx.fill();

  // Micro instrument markings.
  ctx.fillStyle = 'rgba(186, 194, 198, 0.78)';
  ctx.font = '700 22px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ESC-2', cx, cy - 70);

  ctx.fillStyle = 'rgba(148, 162, 172, 0.62)';
  ctx.font = '600 18px "Consolas", "Courier New", monospace';
  ctx.fillText('239Y LOCK', cx, cy + 76);

  ctx.fillStyle = 'rgba(182, 190, 194, 0.72)';
  ctx.font = '700 20px "Consolas", "Courier New", monospace';
  ctx.fillText('15', cx + 148, cy);
  ctx.fillText('30', cx, cy + 148);
  ctx.fillText('45', cx - 148, cy);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Creates a custom pre-warmable ShaderMaterial for the thin recessed emissive status ring.
 * Supports smooth uniform-only color changes, bloom-friendly HDR flash, and clockwise
 * 0.18 s lockout progress fill starting from 12 o'clock.
 */
function createStatusRingMaterial(initialColor) {
  return new THREE.ShaderMaterial({
    name: 'escapement-status-ring-mat',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: initialColor.clone() },
      uIntensity: { value: 1.45 },
      uFill: { value: 1.0 },
      uTrackBrightness: { value: 0.16 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocalPos;
      void main() {
        vLocalPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uFill;
      uniform float uTrackBrightness;
      varying vec2 vLocalPos;

      const float TWO_PI = 6.28318530718;

      void main() {
        // Angle clockwise from 12 o'clock (+Y): 0 at top, increasing clockwise to 1.0.
        float angle = atan(vLocalPos.x, vLocalPos.y);
        if (angle < 0.0) angle += TWO_PI;
        float normAngle = angle / TWO_PI;

        // Crisp anti-aliased edge on the clockwise lockout fill sweep.
        float fillMask = 1.0 - smoothstep(uFill - 0.018, uFill + 0.012, normAngle);
        float glow = mix(uTrackBrightness, uIntensity, fillMask);

        // Subtle radial diffuser falloff across the ring thickness.
        float r = length(vLocalPos);
        float core = 0.86 + 0.18 * (1.0 - abs((r - 1.24) / 0.12));
        vec3 finalRgb = uColor * glow * clamp(core, 0.72, 1.15);
        gl_FragColor = vec4(finalRgb, 0.98);
      }
    `,
  });
}

/**
 * Helper: builds a tapered extruded beveled elliptical C-shell (upper or lower armoured half-shell)
 * that follows the measured forearm taper from glove cuff (front) to sleeve (rear).
 */
function createHalfShellGeometry({
  startAngle,
  endAngle,
  innerRx,
  innerRy,
  outerRx,
  outerRy,
  length,
  frontScale = 0.96,
  rearScale = 1.05,
  segments = 32,
  bevelThickness = 0.14,
  bevelSize = 0.11,
  topBridgeY = null,
}) {
  const shape = new THREE.Shape();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = startAngle + (endAngle - startAngle) * t;
    let x = Math.cos(a) * outerRx;
    let y = Math.sin(a) * outerRy;
    if (topBridgeY !== null && y > topBridgeY * 0.72) {
      const crownBlend = clamp((y - topBridgeY * 0.72) / (outerRy - topBridgeY * 0.72), 0, 1);
      y = THREE.MathUtils.lerp(y, topBridgeY, crownBlend * 0.58);
    }
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  for (let i = segments; i >= 0; i--) {
    const t = i / segments;
    const a = startAngle + (endAngle - startAngle) * t;
    const x = Math.cos(a) * innerRx;
    const y = Math.sin(a) * innerRy;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const depth = Math.max(0.1, length - bevelThickness * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 12,
    steps: 4,
  });

  // Center extrusion around Z = 0, then apply measured conical taper along Z so the
  // cuff hugs the narrow front glove cuff and wider rear sleeve with zero air gap.
  geom.translate(0, 0, -depth * 0.5);
  const posAttr = geom.attributes.position;
  const halfLen = length * 0.5;
  for (let i = 0; i < posAttr.count; i++) {
    const z = posAttr.getZ(i);
    const t = clamp((z + halfLen) / Math.max(0.01, length), 0, 1);
    const s = THREE.MathUtils.lerp(frontScale, rearScale, t);
    posAttr.setXY(i, posAttr.getX(i) * s, posAttr.getY(i) * s);
  }
  posAttr.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Helper: builds a tapered tubular compression liner (inner neoprene collar)
 * that seals snugly into the forearm/sleeve with zero visible air gap.
 */
function createTaperedLinerGeometry({
  zFront,
  zRear,
  frontInnerRx,
  frontInnerRy,
  frontOuterRx,
  frontOuterRy,
  rearInnerRx,
  rearInnerRy,
  rearOuterRx,
  rearOuterRy,
  radialSegments = 36,
}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  const rings = [
    { z: zFront, rx: frontOuterRx, ry: frontOuterRy, v: 0.0 },
    { z: zRear, rx: rearOuterRx, ry: rearOuterRy, v: 1.0 },
    { z: zRear, rx: rearInnerRx, ry: rearInnerRy, v: 0.0 },
    { z: zFront, rx: frontInnerRx, ry: frontInnerRy, v: 1.0 },
  ];

  const stride = radialSegments + 1;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let i = 0; i <= radialSegments; i++) {
      const u = i / radialSegments;
      const a = u * Math.PI * 2;
      positions.push(Math.cos(a) * ring.rx, Math.sin(a) * ring.ry, ring.z);
      uvs.push(u * 4, ring.v);
    }
  }

  const pushQuadStrip = (ringA, ringB) => {
    const baseA = ringA * stride;
    const baseB = ringB * stride;
    for (let i = 0; i < radialSegments; i++) {
      const a0 = baseA + i;
      const a1 = baseA + i + 1;
      const b0 = baseB + i;
      const b1 = baseB + i + 1;
      indices.push(a0, b0, a1, a1, b0, b1);
    }
  };

  pushQuadStrip(0, 1);
  pushQuadStrip(1, 2);
  pushQuadStrip(2, 3);
  pushQuadStrip(3, 0);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Helper: creates a chamfered armour shroud / mounting plate via ExtrudeGeometry.
 */
function createChamferedPlateGeometry(width, height, depth, chamfer = 0.22) {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const c = Math.min(chamfer, hw * 0.45, hh * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + c, -hh);
  shape.lineTo(hw - c, -hh);
  shape.lineTo(hw, -hh + c);
  shape.lineTo(hw, hh - c);
  shape.lineTo(hw - c, hh);
  shape.lineTo(-hw + c, hh);
  shape.lineTo(-hw, hh - c);
  shape.lineTo(-hw, -hh + c);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, depth - 0.08),
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -(depth - 0.08) * 0.5);
  return geom;
}

/**
 * Helper: builds a hex socket bolt mesh (6-sided head + countersunk dark collar + socket bore).
 */
function createHexBolt(materials, radius = 0.2, height = 0.14) {
  const group = new THREE.Group();
  group.name = 'esc-hex-bolt';

  const collarGeom = new THREE.CylinderGeometry(radius * 1.38, radius * 1.45, height * 0.65, 12);
  const collar = new THREE.Mesh(collarGeom, materials.darkRecess);
  collar.position.y = height * 0.25;
  group.add(collar);

  const headGeom = new THREE.CylinderGeometry(radius, radius * 1.04, height, 6);
  const head = new THREE.Mesh(headGeom, materials.boltSteel);
  head.position.y = height * 0.65;
  group.add(head);

  const boreGeom = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, height * 0.3, 6);
  const bore = new THREE.Mesh(boreGeom, materials.darkRecess);
  bore.position.y = height * 1.08;
  group.add(bore);

  return group;
}

/**
 * Builds and mounts the LONGCASE ESC-2 Escapement onto `L_wrist_03`.
 */
export function createEscapement({ wristBone, renderer = null, initialTimeline = 0 }) {
  if (!wristBone) {
    throw new Error('createEscapement requires a valid `L_wrist_03` bone.');
  }

  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

  // Textures (created once, never reallocated at runtime).
  const brushedMaps = createBrushedMetalMaps(256, 256);
  const ceramicMaps = createCeramicMaps(maxAniso);
  const stencilMaps = createStencilPlateMaps(maxAniso);
  const dialFaceMap = createDialFaceTexture(maxAniso);

  const initialColor = initialTimeline === 1 ? COLOR_NOW : COLOR_THEN;

  // Shared PBR materials calibrated to stay crisp under the 2.35 key / 0.95 fill viewmodel rig
  // so ONLY the emissive status ring crosses BloomPass threshold (1.05).
  const materials = {
    gunmetal: new THREE.MeshStandardMaterial({
      name: 'esc-gunmetal',
      color: '#343a41',
      metalness: 0.8,
      roughness: 0.48,
      roughnessMap: brushedMaps.roughnessMap,
      bumpMap: brushedMaps.bumpMap,
      bumpScale: 0.03,
      envMapIntensity: 0.72,
    }),
    gunmetalDark: new THREE.MeshStandardMaterial({
      name: 'esc-gunmetal-dark',
      color: '#1e2328',
      metalness: 0.78,
      roughness: 0.48,
      roughnessMap: brushedMaps.roughnessMap,
      envMapIntensity: 0.72,
    }),
    bezelSteel: new THREE.MeshStandardMaterial({
      name: 'esc-bezel-steel',
      color: '#444c54',
      metalness: 0.86,
      roughness: 0.36,
      bumpMap: brushedMaps.bumpMap,
      bumpScale: 0.022,
      envMapIntensity: 0.84,
    }),
    boltSteel: new THREE.MeshStandardMaterial({
      name: 'esc-bolt-steel',
      color: '#646d76',
      metalness: 0.84,
      roughness: 0.42,
      envMapIntensity: 0.75,
    }),
    ceramic: new THREE.MeshStandardMaterial({
      name: 'esc-ceramic',
      color: '#ffffff',
      map: ceramicMaps.map,
      bumpMap: ceramicMaps.bumpMap,
      bumpScale: 0.025,
      metalness: 0.04,
      roughness: 0.78,
      envMapIntensity: 0.42,
    }),
    darkRecess: new THREE.MeshStandardMaterial({
      name: 'esc-panel-seam',
      color: '#101316',
      metalness: 0.18,
      roughness: 0.86,
      envMapIntensity: 0.32,
    }),
    linerRubber: new THREE.MeshStandardMaterial({
      name: 'esc-liner-rubber',
      color: '#1a1e22',
      metalness: 0.05,
      roughness: 0.9,
      envMapIntensity: 0.28,
    }),
    cableJacket: new THREE.MeshStandardMaterial({
      name: 'esc-cable-jacket',
      color: '#1c2024',
      metalness: 0.28,
      roughness: 0.68,
      envMapIntensity: 0.5,
    }),
    stencilPlate: new THREE.MeshStandardMaterial({
      name: 'esc-stencil-plate',
      map: stencilMaps.map,
      roughnessMap: stencilMaps.roughnessMap,
      bumpMap: stencilMaps.bumpMap,
      bumpScale: 0.035,
      metalness: 0.52,
      roughness: 0.62,
      envMapIntensity: 0.52,
    }),
    dialFace: new THREE.MeshStandardMaterial({
      name: 'esc-dial-face',
      map: dialFaceMap,
      metalness: 0.12,
      roughness: 0.78,
      envMapIntensity: 0.36,
    }),
    sweepHand: new THREE.MeshStandardMaterial({
      name: 'esc-sweep-hand',
      color: '#b8c0c8',
      metalness: 0.85,
      roughness: 0.28,
      envMapIntensity: 0.95,
    }),
    sweepTip: new THREE.MeshStandardMaterial({
      name: 'esc-sweep-tip',
      color: '#d8aa4a',
      emissive: initialColor.clone(),
      emissiveIntensity: 0.95,
      metalness: 0.15,
      roughness: 0.35,
    }),
    crystal: new THREE.MeshPhysicalMaterial({
      name: 'esc-glass-crystal',
      color: '#cfe0eb',
      metalness: 0.02,
      roughness: 0.08,
      transparent: true,
      opacity: 0.16,
      clearcoat: 0.85,
      clearcoatRoughness: 0.07,
      reflectivity: 0.8,
      envMapIntensity: 0.95,
      depthWrite: false,
    }),
    statusRing: createStatusRingMaterial(initialColor),
  };

  // Root hierarchy parented directly to L_wrist_03:
  // L_wrist_03 -> root -> forearmFrame -> mountRoll -> kickGroup -> deviceGroup
  const root = new THREE.Group();
  root.name = 'escapement-root';
  wristBone.add(root);

  // Forearm-aligned basis: counter-rotates wrist flexion so the cuff stays coaxial with
  // the forearm/sleeve across the 39.8 deg bolt-pull flexion while staying anchored on L_wrist_03.
  const forearmFrame = new THREE.Group();
  forearmFrame.name = 'escapement-forearm-frame';
  root.add(forearmFrame);

  // Roll around forearm Z axis so +Y is dorsal toward the player's eyes (130 deg in forearm XY).
  const mountRoll = new THREE.Group();
  mountRoll.name = 'escapement-mount-roll';
  mountRoll.rotation.z = MOUNT_ROLL_RAD;
  forearmFrame.add(mountRoll);

  // Dynamic kick / lateral deny-jolt node centered at the Escapement cuff center.
  const kickGroup = new THREE.Group();
  kickGroup.name = 'escapement-kick';
  kickGroup.position.set(0, 0, MOUNT_Z_CENTER);
  mountRoll.add(kickGroup);

  const deviceGroup = new THREE.Group();
  deviceGroup.name = 'escapement-hardware';
  kickGroup.add(deviceGroup);

  // =========================================================================
  // 1. INNER TAPERED ELASTOMER COMPRESSION LINER (seals flush into sleeve/glove)
  // =========================================================================
  // Inner bore penetrates ~4 mm inside the measured sleeve surface so there is ZERO air gap
  // from any angle; outer wall seats cleanly inside the tapered gunmetal half-shells.
  const linerGeom = createTaperedLinerGeometry({
    zFront: -2.28,
    zRear: 2.34,
    frontInnerRx: 3.45,
    frontInnerRy: 3.6,
    frontOuterRx: 4.58,
    frontOuterRy: 4.72,
    rearInnerRx: 3.75,
    rearInnerRy: 3.9,
    rearOuterRx: 4.98,
    rearOuterRy: 5.14,
    radialSegments: 36,
  });
  const linerMesh = new THREE.Mesh(linerGeom, materials.linerRubber);
  linerMesh.name = 'esc-inner-liner';
  deviceGroup.add(linerMesh);

  // Tapered rubber pressure-seal boot collars hugging the cloth sleeve at front & rear rims.
  const rearBootGeom = createTaperedLinerGeometry({
    zFront: 2.12,
    zRear: 2.66,
    frontInnerRx: 3.75,
    frontInnerRy: 3.9,
    frontOuterRx: 5.02,
    frontOuterRy: 5.16,
    rearInnerRx: 3.7,
    rearInnerRy: 3.85,
    rearOuterRx: 4.55,
    rearOuterRy: 4.72,
    radialSegments: 36,
  });
  const rearBoot = new THREE.Mesh(rearBootGeom, materials.linerRubber);
  rearBoot.name = 'esc-rear-seal-boot';
  deviceGroup.add(rearBoot);

  const frontBootGeom = createTaperedLinerGeometry({
    zFront: -2.56,
    zRear: -2.08,
    frontInnerRx: 3.45,
    frontInnerRy: 3.6,
    frontOuterRx: 4.3,
    frontOuterRy: 4.46,
    rearInnerRx: 3.5,
    rearInnerRy: 3.65,
    rearOuterRx: 4.62,
    rearOuterRy: 4.76,
    radialSegments: 36,
  });
  const frontBoot = new THREE.Mesh(frontBootGeom, materials.linerRubber);
  frontBoot.name = 'esc-front-seal-boot';
  deviceGroup.add(frontBoot);

  // =========================================================================
  // 2. ARMOURED BEVELED GUNMETAL HALF-SHELLS (TAPERED TO HUG SLEEVE)
  // =========================================================================
  const upperShellGeom = createHalfShellGeometry({
    startAngle: -0.14,
    endAngle: Math.PI + 0.14,
    innerRx: 4.55,
    innerRy: 4.68,
    outerRx: 5.32,
    outerRy: 5.42,
    length: 4.18,
    frontScale: 0.96,
    rearScale: 1.04,
    segments: 32,
    bevelThickness: 0.15,
    bevelSize: 0.12,
    topBridgeY: 5.26,
  });
  const upperShell = new THREE.Mesh(upperShellGeom, materials.gunmetal);
  upperShell.name = 'esc-upper-shell';
  deviceGroup.add(upperShell);

  const lowerShellGeom = createHalfShellGeometry({
    startAngle: Math.PI + 0.22,
    endAngle: Math.PI * 2 - 0.22,
    innerRx: 4.55,
    innerRy: 4.68,
    outerRx: 5.22,
    outerRy: 5.34,
    length: 3.85,
    frontScale: 0.96,
    rearScale: 1.04,
    segments: 24,
    bevelThickness: 0.14,
    bevelSize: 0.11,
  });
  const lowerShell = new THREE.Mesh(lowerShellGeom, materials.gunmetalDark);
  lowerShell.name = 'esc-lower-shell';
  deviceGroup.add(lowerShell);

  // Recessed dark panel-seam channels dividing upper and lower shells along +/-X.
  for (const sx of [-1, 1]) {
    const seamBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.24, 3.95),
      materials.darkRecess
    );
    seamBar.name = sx < 0 ? 'esc-side-seam-left' : 'esc-side-seam-right';
    seamBar.position.set(sx * 4.96, -0.32, 0);
    deviceGroup.add(seamBar);
  }

  // =========================================================================
  // 3. SIDE PIVOT KNUCKLE (-X) & CAM-LOCK STRAP CLAMP (+X)
  // =========================================================================
  const pivotGroup = new THREE.Group();
  pivotGroup.name = 'esc-side-pivot';
  pivotGroup.position.set(-5.36, -0.22, 0);
  deviceGroup.add(pivotGroup);

  for (const zOff of [-1.2, 0, 1.2]) {
    const knuckle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.68, 12),
      zOff === 0 ? materials.gunmetal : materials.gunmetalDark
    );
    knuckle.rotation.x = Math.PI * 0.5;
    knuckle.position.z = zOff;
    pivotGroup.add(knuckle);
  }
  const pivotPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 3.5, 10),
    materials.boltSteel
  );
  pivotPin.rotation.x = Math.PI * 0.5;
  pivotGroup.add(pivotPin);

  const clampGroup = new THREE.Group();
  clampGroup.name = 'esc-strap-clamp';
  clampGroup.position.set(5.4, -0.18, 0);
  deviceGroup.add(clampGroup);

  const clampBase = new THREE.Mesh(
    createChamferedPlateGeometry(0.64, 2.05, 3.2, 0.15),
    materials.gunmetalDark
  );
  clampGroup.add(clampBase);

  const clampLever = new THREE.Mesh(
    createChamferedPlateGeometry(0.42, 1.42, 2.45, 0.11),
    materials.bezelSteel
  );
  clampLever.position.set(0.28, 0.1, 0);
  clampLever.rotation.z = -0.14;
  clampGroup.add(clampLever);

  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.05, 0.15),
      materials.darkRecess
    );
    rib.position.set(0.48, 0.08, i * 0.4);
    clampGroup.add(rib);
  }

  for (const zOff of [-1.08, 1.08]) {
    const sideBolt = createHexBolt(materials, 0.17, 0.13);
    sideBolt.position.set(0.28, -0.72, zOff);
    sideBolt.rotation.z = -Math.PI * 0.5;
    clampGroup.add(sideBolt);
  }

  // =========================================================================
  // 4. TOP HARDWARE DECK (COMPACT LOW-PROFILE BRIDGE + CERAMIC SHROUDS + BOLTS)
  // =========================================================================
  const topDeck = new THREE.Group();
  topDeck.name = 'esc-top-deck';
  topDeck.position.set(0, 5.78, 0.0);
  topDeck.rotation.x = DECK_TILT_X;
  deviceGroup.add(topDeck);

  // Dark recessed seam bed beneath the upper armour frame & ceramic plates.
  const deckBedGeom = createChamferedPlateGeometry(5.1, 4.45, 0.62, 0.36);
  deckBedGeom.rotateX(Math.PI * 0.5);
  const deckBase = new THREE.Mesh(deckBedGeom, materials.darkRecess);
  deckBase.name = 'esc-deck-seam-bed';
  deckBase.position.set(0, -0.14, 0.02);
  topDeck.add(deckBase);

  // Machined gunmetal top armor chassis frame.
  const deckFrameGeom = createChamferedPlateGeometry(4.85, 4.25, 0.48, 0.34);
  deckFrameGeom.rotateX(Math.PI * 0.5);
  const deckFrame = new THREE.Mesh(deckFrameGeom, materials.gunmetal);
  deckFrame.name = 'esc-deck-frame';
  deckFrame.position.set(0, 0.06, 0.02);
  topDeck.add(deckFrame);

  // Off-white matte ceramic side armour shrouds (+/-X) wrapping the shell shoulders,
  // separated by crisp 1 mm dark panel-seam channels.
  for (const sx of [-1, 1]) {
    const shroudGroup = new THREE.Group();
    shroudGroup.name = sx < 0 ? 'esc-ceramic-shroud-left' : 'esc-ceramic-shroud-right';
    shroudGroup.position.set(sx * 2.92, -0.5, 0.02);
    shroudGroup.rotation.z = -sx * 0.58;
    topDeck.add(shroudGroup);

    const seamUnderGeom = createChamferedPlateGeometry(1.94, 4.1, 0.22, 0.22);
    seamUnderGeom.rotateX(Math.PI * 0.5);
    const seamUnder = new THREE.Mesh(seamUnderGeom, materials.darkRecess);
    seamUnder.position.y = -0.04;
    shroudGroup.add(seamUnder);

    const frontTileGeom = createChamferedPlateGeometry(1.74, 2.08, 0.3, 0.2);
    frontTileGeom.rotateX(Math.PI * 0.5);
    const frontTile = new THREE.Mesh(frontTileGeom, materials.ceramic);
    frontTile.position.set(0, 0.12, -0.88);
    shroudGroup.add(frontTile);

    const rearTileGeom = createChamferedPlateGeometry(1.74, 1.62, 0.3, 0.2);
    rearTileGeom.rotateX(Math.PI * 0.5);
    const rearTile = new THREE.Mesh(rearTileGeom, materials.ceramic);
    rearTile.position.set(0, 0.12, 1.1);
    shroudGroup.add(rearTile);

    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 0.1, 6),
      materials.boltSteel
    );
    pin.position.set(sx * 0.38, 0.28, -1.42);
    shroudGroup.add(pin);
  }

  // 4 machined corner hex-socket bolts on the upper deck bosses.
  const boltCoords = [
    [-1.98, 0.31, -1.66],
    [1.98, 0.31, -1.66],
    [-1.98, 0.31, 1.74],
    [1.98, 0.31, 1.74],
  ];
  for (const [bx, by, bz] of boltCoords) {
    const bolt = createHexBolt(materials, 0.2, 0.14);
    bolt.position.set(bx, by, bz);
    topDeck.add(bolt);
  }

  // =========================================================================
  // 5. BRUSHED-METAL TOP STENCIL PLATE (`LONGCASE` / `ESC-2`)
  // =========================================================================
  const stencilGroup = new THREE.Group();
  stencilGroup.name = 'esc-stencil-assembly';
  stencilGroup.position.set(0, 0.42, 1.42);
  stencilGroup.rotation.x = 0.08;
  topDeck.add(stencilGroup);

  const stencilBedGeom = createChamferedPlateGeometry(3.38, 1.46, 0.2, 0.13);
  stencilBedGeom.rotateX(Math.PI * 0.5);
  const stencilBed = new THREE.Mesh(stencilBedGeom, materials.darkRecess);
  stencilGroup.add(stencilBed);

  const stencilTop = new THREE.Mesh(new THREE.PlaneGeometry(3.12, 1.28), materials.stencilPlate);
  stencilTop.name = 'esc-stencil-plate';
  stencilTop.rotation.x = -Math.PI * 0.5;
  stencilTop.position.y = 0.112;
  stencilGroup.add(stencilTop);

  for (const sx of [-1, 1]) {
    const microBolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.06, 6),
      materials.boltSteel
    );
    microBolt.position.set(sx * 1.44, 0.118, 0);
    stencilGroup.add(microBolt);
  }

  // =========================================================================
  // 6. RECESSED DIAL ASSEMBLY (LATHED KNURLED BEZEL + FACE + STATUS RING + SWEEP HAND + CRYSTAL)
  // =========================================================================
  const dialGroup = new THREE.Group();
  dialGroup.name = 'esc-dial-assembly';
  dialGroup.position.set(0, 0.28, -0.54);
  topDeck.add(dialGroup);

  // Lathed stepped armored outer bezel ring (33 mm outer diameter).
  const bezelProfile = [
    new THREE.Vector2(1.22, 0.02),
    new THREE.Vector2(1.22, 0.28),
    new THREE.Vector2(1.36, 0.46),
    new THREE.Vector2(1.54, 0.48),
    new THREE.Vector2(1.68, 0.32),
    new THREE.Vector2(1.72, 0.04),
    new THREE.Vector2(1.62, 0.0),
    new THREE.Vector2(1.22, 0.02),
  ];
  const bezelGeom = new THREE.LatheGeometry(bezelProfile, 48);
  const bezelMesh = new THREE.Mesh(bezelGeom, materials.bezelSteel);
  bezelMesh.name = 'esc-dial-bezel';
  dialGroup.add(bezelMesh);

  // 24 machined bezel knurling lugs.
  const knurlGeom = new THREE.BoxGeometry(0.1, 0.22, 0.11);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const lug = new THREE.Mesh(knurlGeom, materials.gunmetalDark);
    lug.position.set(Math.cos(a) * 1.67, 0.19, Math.sin(a) * 1.67);
    lug.rotation.y = -a;
    dialGroup.add(lug);
  }

  // Cardinal armour guard lugs at 3 & 9 o'clock.
  for (const sx of [-1, 1]) {
    const guard = new THREE.Mesh(
      createChamferedPlateGeometry(0.34, 0.84, 0.42, 0.09),
      materials.gunmetal
    );
    guard.rotation.x = Math.PI * 0.5;
    guard.position.set(sx * 1.78, 0.21, 0);
    dialGroup.add(guard);
  }

  // Recessed matte-black dial face.
  const dialFace = new THREE.Mesh(new THREE.CircleGeometry(1.24, 48), materials.dialFace);
  dialFace.name = 'esc-dial-face';
  dialFace.rotation.x = -Math.PI * 0.5;
  dialFace.position.y = 0.09;
  dialGroup.add(dialFace);

  // Thin recessed emissive status ring framing the dial perimeter (supports lockout sweep + flash).
  const statusRingGeom = new THREE.RingGeometry(1.13, 1.31, 64);
  const statusRing = new THREE.Mesh(statusRingGeom, materials.statusRing);
  statusRing.name = 'esc-status-ring';
  statusRing.rotation.x = -Math.PI * 0.5;
  statusRing.position.y = 0.16;
  dialGroup.add(statusRing);

  // Single metallic sweep hand with luminous tip and machined center pinion.
  const sweepHandPivot = new THREE.Group();
  sweepHandPivot.name = 'esc-sweep-hand-pivot';
  sweepHandPivot.position.y = 0.22;
  dialGroup.add(sweepHandPivot);

  const handShape = new THREE.Shape();
  handShape.moveTo(-0.062, -0.3);
  handShape.lineTo(0.062, -0.3);
  handShape.lineTo(0.032, 0.94);
  handShape.lineTo(0.0, 1.05);
  handShape.lineTo(-0.032, 0.94);
  handShape.closePath();

  const handGeom = new THREE.ExtrudeGeometry(handShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.009,
    bevelSegments: 1,
  });
  handGeom.rotateX(-Math.PI * 0.5);
  const handBlade = new THREE.Mesh(handGeom, materials.sweepHand);
  handBlade.name = 'esc-sweep-blade';
  sweepHandPivot.add(handBlade);

  const handTip = new THREE.Mesh(
    new THREE.BoxGeometry(0.066, 0.052, 0.25),
    materials.sweepTip
  );
  handTip.position.set(0, 0.024, -0.82);
  sweepHandPivot.add(handTip);

  const pinionCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.175, 0.1, 16),
    materials.boltSteel
  );
  pinionCap.position.y = 0.04;
  sweepHandPivot.add(pinionCap);

  // Slightly domed tinted glass crystal seated inside the upper bezel lip.
  const crystalProfile = [];
  const crystalSteps = 10;
  for (let i = 0; i <= crystalSteps; i++) {
    const t = i / crystalSteps;
    const r = t * 1.3;
    const domeY = 0.42 + Math.cos(t * Math.PI * 0.5) * 0.08 - 0.02;
    crystalProfile.push(new THREE.Vector2(r, domeY));
  }
  const crystalGeom = new THREE.LatheGeometry(crystalProfile, 40);
  const crystalMesh = new THREE.Mesh(crystalGeom, materials.crystal);
  crystalMesh.name = 'esc-glass-crystal';
  crystalMesh.renderOrder = 5;
  dialGroup.add(crystalMesh);

  // =========================================================================
  // 7. SHORT ARMOURED CONDUIT CABLE RUNNING BACK INTO THE SLEEVE
  // =========================================================================
  const cableGroup = new THREE.Group();
  cableGroup.name = 'esc-armoured-cable';
  deviceGroup.add(cableGroup);

  // Rear bulkhead strain-relief gland + hex coupling nut anchored into rear chassis edge.
  const gland = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.42, 0.65, 12),
    materials.gunmetalDark
  );
  gland.rotation.x = Math.PI * 0.5;
  gland.position.set(-1.95, 4.95, 2.08);
  cableGroup.add(gland);

  const glandNut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.44, 0.28, 6),
    materials.boltSteel
  );
  glandNut.rotation.x = Math.PI * 0.5;
  glandNut.position.set(-1.95, 4.95, 2.42);
  cableGroup.add(glandNut);

  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.95, 4.95, 2.35),
    new THREE.Vector3(-2.12, 4.92, 3.05),
    new THREE.Vector3(-2.2, 4.55, 3.85),
    new THREE.Vector3(-2.05, 3.9, 4.55),
    new THREE.Vector3(-1.75, 3.15, 5.05), // Tucks cleanly inside sleeve geometry
  ]);

  const cableTube = new THREE.Mesh(
    new THREE.TubeGeometry(cableCurve, 22, 0.22, 10, false),
    materials.cableJacket
  );
  cableTube.name = 'esc-cable-core';
  cableGroup.add(cableTube);

  // Reinforced rubber entry grommet where the armoured cable disappears into the sleeve.
  const entryPt = cableCurve.getPoint(0.84);
  const entryTan = cableCurve.getTangent(0.84).normalize();
  const grommet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.42, 0.36, 12),
    materials.linerRubber
  );
  grommet.position.copy(entryPt);
  grommet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), entryTan);
  cableGroup.add(grommet);

  // Segmented metallic armour rings along the exposed conduit arc.
  const ringGeom = new THREE.TorusGeometry(0.245, 0.052, 8, 14);
  const upAxis = new THREE.Vector3(0, 0, 1);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  for (let i = 1; i <= 6; i++) {
    const t = i / 8.2;
    cableCurve.getPoint(t, tmpPt);
    cableCurve.getTangent(t, tmpTan).normalize();
    const armourRing = new THREE.Mesh(ringGeom, materials.bezelSteel);
    armourRing.position.copy(tmpPt);
    armourRing.quaternion.setFromUnitVectors(upAxis, tmpTan);
    cableGroup.add(armourRing);
  }

  // Prevent frustum culling on every Escapement mesh (parented to animated skeleton).
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.frustumCulled = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
    }
  });

  // =========================================================================
  // ANIMATION & FEEDBACK STATE (uniform/color/transform writes only, zero allocations)
  // =========================================================================
  let timeline = initialTimeline === 1 ? 1 : 0;
  let shiftIndex = 0;

  let handTargetAngle = 0;
  let handAngle = 0;
  let handVelocity = 0;

  let kickValue = 0;
  let kickTarget = 0;
  let denyJoltAmp = 0;
  let denyJoltPhase = 0;

  let ringFlash = 0;
  let lockoutTimer = 0;
  let lockoutDuration = DEFAULT_LOCKOUT_S;
  let denyTimer = 0;
  let denyDuration = 0.38;

  const scratchColor = new THREE.Color();
  const scratchBaseColor = new THREE.Color();
  const scratchQuat = new THREE.Quaternion();
  const scratchCenter = new THREE.Vector3();
  const scratchDorsal = new THREE.Vector3();
  const scratchElbow = new THREE.Vector3();
  const scratchRight = new THREE.Vector3();
  const scratchCamPos = new THREE.Vector3();
  const scratchLookAt = new THREE.Vector3();
  const scratchUp = new THREE.Vector3();

  function getTimelineColor(t, out) {
    return out.copy(t === 1 ? COLOR_NOW : COLOR_THEN);
  }

  function applyVisualState() {
    getTimelineColor(timeline, scratchBaseColor);

    if (denyTimer > 0) {
      const denyNorm = clamp(denyTimer / denyDuration, 0, 1);
      const redWeight = denyNorm > 0.3 ? 1.0 : denyNorm / 0.3;
      scratchColor.copy(scratchBaseColor).lerp(COLOR_DENY, redWeight);
      materials.statusRing.uniforms.uColor.value.copy(scratchColor);
      // Keep crimson intensity in AgX's vivid-red sweet spot (above bloom 1.05, below salmon knee).
      materials.statusRing.uniforms.uIntensity.value = 1.25 + redWeight * 0.55;
      materials.statusRing.uniforms.uFill.value = 1.0;
      materials.sweepTip.emissive.copy(scratchColor);
      materials.sweepTip.emissiveIntensity = 0.9 + redWeight * 0.55;
    } else {
      materials.statusRing.uniforms.uColor.value.copy(scratchBaseColor);
      materials.statusRing.uniforms.uIntensity.value = 1.38 + ringFlash * 0.95;
      const fill =
        lockoutDuration > 0 && lockoutTimer > 0
          ? clamp(1.0 - lockoutTimer / lockoutDuration, 0.02, 1.0)
          : 1.0;
      materials.statusRing.uniforms.uFill.value = fill;
      materials.sweepTip.emissive.copy(scratchBaseColor);
      materials.sweepTip.emissiveIntensity = 0.9 + ringFlash * 0.65;
    }

    const denyHandJitter = denyJoltAmp > 0.01 ? Math.sin(denyJoltPhase * 1.35) * 0.09 * denyJoltAmp : 0;
    sweepHandPivot.rotation.y = handAngle + denyHandJitter;

    const denyLateral = Math.sin(denyJoltPhase) * 0.42 * denyJoltAmp;
    const denyRoll = Math.sin(denyJoltPhase) * 0.11 * denyJoltAmp;
    kickGroup.position.set(
      denyLateral,
      kickValue * 0.24,
      MOUNT_Z_CENTER + kickValue * 0.55
    );
    kickGroup.rotation.set(
      kickValue * 0.09,
      denyLateral * 0.06,
      denyRoll + kickValue * 0.05
    );
  }

  function syncForearmBasis() {
    scratchQuat.copy(wristBone.quaternion).invert();
    forearmFrame.quaternion.copy(scratchQuat);
  }

  function onShift(toTimeline, { lockout = DEFAULT_LOCKOUT_S } = {}) {
    timeline = toTimeline === 1 || toTimeline === 'NOW' ? 1 : 0;
    shiftIndex += 1;

    handTargetAngle += SWEEP_STEP_RAD;
    handVelocity += SWEEP_STEP_RAD * 7.5;

    denyTimer = 0;
    denyJoltAmp = 0;
    ringFlash = 1.0;
    lockoutDuration = Math.max(0.01, lockout);
    lockoutTimer = lockoutDuration;

    kickTarget += 0.4;
    kickValue = Math.max(kickValue, 0.22);

    applyVisualState();
    kickGroup.updateMatrixWorld(true);
  }

  function onDeny({ lockout = 0.35 } = {}) {
    denyDuration = Math.max(0.25, lockout + 0.05);
    denyTimer = denyDuration;
    ringFlash = 1.0;

    denyJoltAmp = 1.0;
    denyJoltPhase = Math.PI * 0.35;

    applyVisualState();
    kickGroup.updateMatrixWorld(true);
  }

  function setTimeline(nextTimeline) {
    timeline = nextTimeline === 1 || nextTimeline === 'NOW' ? 1 : 0;
    denyTimer = 0;
    denyJoltAmp = 0;
    ringFlash = 0;
    lockoutTimer = 0;
    applyVisualState();
  }

  function tick(dt) {
    syncForearmBasis();

    if (dt > 0) {
      const stiffness = 320;
      const damping = 21;
      const err = handTargetAngle - handAngle;
      const accel = err * stiffness - handVelocity * damping;
      handVelocity += accel * dt;
      handAngle += handVelocity * dt;
      if (Math.abs(err) < 0.0005 && Math.abs(handVelocity) < 0.002) {
        handAngle = handTargetAngle;
        handVelocity = 0;
      }

      kickTarget = damp(kickTarget, 0, 18, dt);
      kickValue = damp(kickValue, kickTarget, 34, dt);

      if (denyJoltAmp > 0.001) {
        denyJoltPhase += dt * 52;
        denyJoltAmp = damp(denyJoltAmp, 0, 13, dt);
      } else {
        denyJoltAmp = 0;
      }

      if (ringFlash > 0.001) {
        ringFlash = damp(ringFlash, 0, 11, dt);
      } else {
        ringFlash = 0;
      }

      if (lockoutTimer > 0) {
        lockoutTimer = Math.max(0, lockoutTimer - dt);
      }
      if (denyTimer > 0) {
        denyTimer = Math.max(0, denyTimer - dt);
      }
    }

    applyVisualState();
  }

  /**
   * Computes a crisp close-up inspection camera pose aimed directly at the Escapement
   * in `vmScene` world coordinates (used by `window.__sh.inspectEscapement(true)`).
   */
  function applyInspectCamera(vmCamera, { angle = 'hero', distance = 0.132 } = {}) {
    if (!vmCamera) return null;
    syncForearmBasis();
    root.updateMatrixWorld(true);

    // Center focus in mountRoll space (stays rock-steady during shift kick and deny lateral jolt).
    scratchCenter.set(0, 6.02, MOUNT_Z_CENTER + 0.35).applyMatrix4(mountRoll.matrixWorld);
    scratchDorsal.set(0, 1, 0).transformDirection(mountRoll.matrixWorld).normalize();
    scratchElbow.set(0, 0, 1).transformDirection(mountRoll.matrixWorld).normalize();
    scratchRight.set(1, 0, 0).transformDirection(mountRoll.matrixWorld).normalize();

    if (angle === 'top') {
      scratchCamPos
        .copy(scratchCenter)
        .addScaledVector(scratchDorsal, distance)
        .addScaledVector(scratchElbow, distance * 0.14);
    } else if (angle === 'side') {
      scratchCamPos
        .copy(scratchCenter)
        .addScaledVector(scratchDorsal, distance * 0.6)
        .addScaledVector(scratchRight, distance * 0.72)
        .addScaledVector(scratchElbow, distance * 0.25);
    } else {
      // Hero 3/4 macro close-up: frames the full cuff, bevels, ceramic shrouds, bolts,
      // strap clamp, armoured cable into sleeve, LONGCASE ESC-2 stencil, dial & glowing ring.
      scratchCamPos
        .copy(scratchCenter)
        .addScaledVector(scratchDorsal, distance * 0.88)
        .addScaledVector(scratchElbow, distance * 0.44)
        .addScaledVector(scratchRight, -distance * 0.34);
    }

    scratchUp.copy(scratchElbow).negate();
    scratchLookAt.copy(scratchCenter).addScaledVector(scratchDorsal, -0.009);

    vmCamera.near = 0.005;
    vmCamera.fov = 38;
    vmCamera.position.copy(scratchCamPos);
    vmCamera.up.copy(scratchUp);
    vmCamera.lookAt(scratchLookAt);
    vmCamera.updateProjectionMatrix();
    vmCamera.updateMatrixWorld(true);

    return {
      pos: scratchCamPos.toArray().map((n) => Number(n.toFixed(4))),
      target: scratchLookAt.toArray().map((n) => Number(n.toFixed(4))),
      fov: vmCamera.fov,
    };
  }

  function getState() {
    const colorHex = `#${materials.statusRing.uniforms.uColor.value.getHexString()}`;
    return {
      mountedTo: wristBone.name,
      timeline,
      timelineLabel: timeline === 0 ? 'THEN' : 'NOW',
      shiftIndex,
      handAngleDeg: Number(((handAngle * 180) / Math.PI).toFixed(2)),
      handTargetDeg: Number(((handTargetAngle * 180) / Math.PI).toFixed(2)),
      ringColor: colorHex,
      ringIntensity: Number(materials.statusRing.uniforms.uIntensity.value.toFixed(3)),
      lockoutFill: Number(materials.statusRing.uniforms.uFill.value.toFixed(3)),
      lockoutTimer: Number(lockoutTimer.toFixed(4)),
      denyActive: denyTimer > 0,
      denyTimer: Number(denyTimer.toFixed(4)),
      kickValue: Number(kickValue.toFixed(4)),
      denyJoltAmp: Number(denyJoltAmp.toFixed(4)),
    };
  }

  function dispose() {
    wristBone.remove(root);
    root.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        obj.geometry.dispose();
      }
    });
    brushedMaps.roughnessMap.dispose();
    brushedMaps.bumpMap.dispose();
    ceramicMaps.map.dispose();
    ceramicMaps.bumpMap.dispose();
    stencilMaps.map.dispose();
    stencilMaps.roughnessMap.dispose();
    stencilMaps.bumpMap.dispose();
    dialFaceMap.dispose();
    for (const mat of Object.values(materials)) {
      mat.dispose();
    }
  }

  syncForearmBasis();
  applyVisualState();

  return {
    root,
    forearmFrame,
    deviceGroup,
    topDeck,
    dialGroup,
    sweepHandPivot,
    statusRing,
    materials,

    onShift,
    onDeny,
    setTimeline,
    syncForearmBasis,
    tick,
    applyInspectCamera,
    getState,
    dispose,
  };
}
