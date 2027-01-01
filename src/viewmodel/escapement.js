import { eraLink } from '../world/shift.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp } from '../core/math.js';

/**
 * SECOND HAND - The Escapement (LONGCASE ESC-2)
 *
 * Military sci-fi wrist-mounted shift hardware parented directly to `L_wrist_03`.
 * All dimensions are in GLB source units (centimeters: 1 unit = 10 mm; modelRoot scales by 0.01).
 *
 * Measured across all 235 authored frames (7.8 s: idle, fire, reload_empty, reload_tac,
 * holster, draw, melee) of `fps_animated_smg.glb` (`armmesh_arms_0` + `smg45` meshes):
 * - Forearm-aligned wrist/sleeve cross-section (mountRoll +42 deg):
 *     z = 1.0..2.0: maxR = 4.99 (minX -4.18, maxX 4.32, minY -4.96, maxY 4.56)
 *     z = 3.0..4.0: maxR = 5.20 (minX -4.57, maxX 4.72, minY -4.57, maxY 4.88)
 *     z = 5.0..6.0: maxR = 5.42 (minX -4.68, maxX 4.79, minY -5.39, maxY 5.07)
 *     z = 6.0..7.0: maxR = 5.65 (minX -4.79, maxX 4.84, minY -5.49, maxY 4.93)
 * - Minimum gun vertex clearance across z = 1.0..7.3 cm stays >= 0.85 cm on every frame.
 * - At hip idle, the camera lies at 130 deg in the forearm XY plane and +34.2 deg toward +Z
 *   (elbow). Mounting at +42 deg Z-roll with an ergonomic +11 deg deck rake and +11 deg
 *   canted dial turret (+22 deg total) turns the dial to within ~12.5 deg of camera-normal.
 */

const MOUNT_Z_CENTER = 4.02; // 40.2 mm back from wrist joint; shell spans z ~1.10..6.94 cm (~1.40x axial)
const MOUNT_ROLL_RAD = (42 * Math.PI) / 180; // Maps local +Y to 132 deg dorsal wrist face (clears gun + faces camera)
const DECK_TILT_X = (13 * Math.PI) / 180; // Ergonomic forward-up deck rake toward player eyes
const DIAL_EXTRA_TILT_X = (8 * Math.PI) / 180; // Additional turret cant (+21 deg total toward camera, zero deck self-clip)
const STENCIL_EXTRA_TILT_X = (5 * Math.PI) / 180; // Additional stencil tilt (+18 deg total)

const COLOR_THEN = new THREE.Color('#f4b942'); // Gold (THEN 2411)
const COLOR_NOW = new THREE.Color('#46d8d2'); // Teal (NOW 2650)
const COLOR_DENY = new THREE.Color('#ff3535'); // Vivid red (Shift Denied)
const COLOR_WARN = new THREE.Color(1.0, 0.48, 0.06);
const COLOR_DEAD = new THREE.Color(0.2, 0.21, 0.22);
const TWITCH_SECONDS = 0.12;

const SWEEP_FULL_TURN_RAD = -(Math.PI * 2); // Clockwise one fast full turn per shift (U13)
const HAND_SPIN_DURATION_S = 0.28; // Fast full turn with eased mechanical stop
const HAND_SPIN_BACK_C1 = 1.05;
const HAND_SPIN_BACK_C3 = HAND_SPIN_BACK_C1 + 1.0;
const DEFAULT_LOCKOUT_S = 0.18;

function easeOutBackHand(t) {
  const u = t - 1;
  return 1 + HAND_SPIN_BACK_C3 * u * u * u + HAND_SPIN_BACK_C1 * u * u;
}

/**
 * Deterministic LCG PRNG for repeatable procedural surface detail at load time.
 */
function makeRand(seedInit) {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * Creates weathered gunmetal PBR maps (albedo + roughness + bump) with UV-aligned
 * worn metallic edge highlights along perimeter bevels and corners.
 */
function createWeatheredMetalMaps(
  width = 256,
  height = 256,
  {
    baseHex = '#2a3036',
    edgeWearHex = '#626c76',
    baseRough = 144,
    edgeRough = 98,
    streakStrength = 22,
    edgeBand = 8,
    seed = 4112650,
    maxAniso = 4,
  } = {}
) {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d');

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, width, height);
  rCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rCtx.fillRect(0, 0, width, height);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, width, height);

  const rand = makeRand(seed);

  // Fine directional machined brush grain.
  for (let y = 0; y < height; y++) {
    const delta = (rand() - 0.5) * streakStrength;
    aCtx.fillStyle = delta > 0 ? 'rgba(170,182,194,0.06)' : 'rgba(12,15,18,0.08)';
    aCtx.fillRect(0, y, width, 1);

    const rv = Math.round(clamp(baseRough + delta, 56, 218));
    const bv = Math.round(clamp(128 + delta * 1.4, 82, 178));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, width, 1);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, width, 1);
  }

  // Subtle field handling mottling + micro-scratches.
  for (let i = 0; i < 140; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const len = 10 + rand() * 54;
    const ang = (rand() - 0.5) * 0.25;
    const bright = rand() > 0.45;
    aCtx.strokeStyle = bright ? 'rgba(148,158,168,0.12)' : 'rgba(16,20,24,0.14)';
    aCtx.lineWidth = 0.8 + rand() * 0.8;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();

    rCtx.strokeStyle = bright ? 'rgba(72,72,72,0.22)' : 'rgba(178,178,178,0.18)';
    rCtx.lineWidth = 1;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();

    bCtx.strokeStyle = bright ? 'rgba(162,162,162,0.18)' : 'rgba(92,92,92,0.2)';
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  // Perimeter bevel edge wear: lighter polished alloy + smoother roughness along borders & corners.
  const drawEdgeBand = (ctx, color, inset, lineW) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  };

  aCtx.save();
  aCtx.globalAlpha = 0.22;
  drawEdgeBand(aCtx, edgeWearHex, edgeBand * 0.45, edgeBand * 0.65);
  aCtx.globalAlpha = 0.42;
  drawEdgeBand(aCtx, edgeWearHex, 1.5, 3);
  aCtx.restore();

  rCtx.save();
  rCtx.globalAlpha = 0.48;
  drawEdgeBand(rCtx, `rgb(${edgeRough},${edgeRough},${edgeRough})`, edgeBand * 0.45, edgeBand * 0.7);
  rCtx.globalAlpha = 0.68;
  drawEdgeBand(rCtx, `rgb(${Math.max(88, edgeRough - 10)},${Math.max(88, edgeRough - 10)},${Math.max(88, edgeRough - 10)})`, 1.5, 3);
  rCtx.restore();

  // Organic edge chipping / scuff dabs along all four borders and corners.
  const drawChip = (x, y, rx, ry) => {
    aCtx.fillStyle = 'rgba(134,144,154,0.28)';
    aCtx.fillRect(x, y, rx, ry);
    rCtx.fillStyle = 'rgba(92,92,92,0.44)';
    rCtx.fillRect(x, y, rx, ry);
    bCtx.fillStyle = 'rgba(154,154,154,0.26)';
    bCtx.fillRect(x, y, rx, ry);
  };

  for (let i = 0; i < 85; i++) {
    const side = Math.floor(rand() * 4);
    const t = rand();
    const w = 2 + rand() * 8;
    const h = 1.5 + rand() * 3.5;
    if (side === 0) drawChip(t * (width - w), rand() * (edgeBand * 0.7), w, h);
    else if (side === 1) drawChip(t * (width - w), height - rand() * (edgeBand * 0.7) - h, w, h);
    else if (side === 2) drawChip(rand() * (edgeBand * 0.7), t * (height - w), h, w);
    else drawChip(width - rand() * (edgeBand * 0.7) - h, t * (height - w), h, w);
  }

  // Subtle corner wear brighten on all 4 corners (calibrated below BloomPass 1.05 knee).
  for (const [cx, cy] of [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ]) {
    const cg = aCtx.createRadialGradient(cx, cy, 1, cx, cy, edgeBand * 2.0);
    cg.addColorStop(0.0, 'rgba(132,142,152,0.34)');
    cg.addColorStop(0.55, 'rgba(104,114,124,0.12)');
    cg.addColorStop(1.0, 'rgba(104,114,124,0.0)');
    aCtx.fillStyle = cg;
    aCtx.fillRect(0, 0, width, height);

    const rg = rCtx.createRadialGradient(cx, cy, 1, cx, cy, edgeBand * 2.0);
    rg.addColorStop(0.0, 'rgba(92,92,92,0.52)');
    rg.addColorStop(1.0, 'rgba(92,92,92,0.0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(0, 0, width, height);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAniso;

  return { map, roughnessMap, bumpMap };
}

/**
 * Creates a seamless brushed-metal texture set (roughness + bump) for cylindrical parts
 * and repeating surfaces (half-shell interiors, pivot barrels, guard cheeks).
 */
function createBrushedMetalMaps(width = 256, height = 256, { streakStrength = 26, baseRough = 124, maxAniso = 4 } = {}) {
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

  const rand = makeRand(772411);

  for (let y = 0; y < height; y++) {
    const delta = (rand() - 0.5) * streakStrength;
    const rv = Math.round(clamp(baseRough + delta, 58, 215));
    const bv = Math.round(clamp(128 + delta * 1.4, 80, 180));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, width, 1);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, width, 1);
  }

  for (let i = 0; i < 160; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const len = 16 + rand() * 76;
    const light = rand() > 0.5;
    rCtx.fillStyle = light ? 'rgba(168,168,168,0.16)' : 'rgba(62,62,62,0.16)';
    rCtx.fillRect(x, y, len, 1);
    bCtx.fillStyle = light ? 'rgba(176,176,176,0.2)' : 'rgba(84,84,84,0.2)';
    bCtx.fillRect(x, y, len, 1);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = maxAniso;

  return { roughnessMap, bumpMap };
}

/**
 * Generates fine diamond-knurl PBR maps (albedo + roughness + bump) for the outer
 * cylindrical grip band of the tactical chronometer bezel.
 */
function createBezelKnurlMaps(maxAniso = 4) {
  const w = 512;
  const h = 128;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const aCtx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d');

  // Deep machined valley base
  aCtx.fillStyle = '#181c20';
  aCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = 'rgb(198,198,198)';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = 'rgb(42,42,42)';
  bCtx.fillRect(0, 0, w, h);

  // 64 crisp diagonal diamond knurl pyramids wrapping cleanly in U (tileable!)
  const cols = 64;
  const rows = 8;
  const cw = w / cols;
  const ch = h / rows;

  for (let row = -1; row <= rows; row++) {
    for (let col = -1; col <= cols; col++) {
      const cx = (col + (row % 2 === 0 ? 0.0 : 0.5)) * cw;
      const cy = row * ch;
      const hw = cw * 0.44;
      const hh = ch * 0.44;

      // Raised machined diamond facet with worn steel peak
      const drawDiamond = (ctx, scale, fill) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(cx, cy - hh * scale);
        ctx.lineTo(cx + hw * scale, cy);
        ctx.lineTo(cx, cy + hh * scale);
        ctx.lineTo(cx - hw * scale, cy);
        ctx.closePath();
        ctx.fill();
      };

      drawDiamond(aCtx, 1.0, '#444c54');
      drawDiamond(aCtx, 0.52, '#78828c'); // Worn metal peak catch-light
      drawDiamond(rCtx, 1.0, 'rgb(108,108,108)');
      drawDiamond(rCtx, 0.52, 'rgb(64,64,64)');
      drawDiamond(bCtx, 1.0, 'rgb(176,176,176)');
      drawDiamond(bCtx, 0.55, 'rgb(242,242,242)');
    }
  }

  // Top and bottom smooth machined bezel chamfers with worn edge highlights.
  for (const bandY of [0, h - 14]) {
    aCtx.fillStyle = '#5c656e';
    aCtx.fillRect(0, bandY, w, 14);
    rCtx.fillStyle = 'rgb(76,76,76)';
    rCtx.fillRect(0, bandY, w, 14);
    bCtx.fillStyle = 'rgb(196,196,196)';
    bCtx.fillRect(0, bandY, w, 14);
  }
  // Subtle dark undercut lines separating knurl field from rim bands.
  for (const lineY of [14, h - 16]) {
    aCtx.fillStyle = '#14171a';
    aCtx.fillRect(0, lineY, w, 2);
    bCtx.fillStyle = 'rgb(30,30,30)';
    bCtx.fillRect(0, lineY, w, 2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAniso;

  return { map, roughnessMap, bumpMap };
}

/**
 * Creates a dark olive-drab / charcoal military ceramic composite texture set
 * (albedo + roughness + bump) with fine recessed tactical grip stippling and
 * subtle worn bevel borders so the flank shrouds sit harmoniously against the sleeve.
 */
function createTacticalCompositeMaps(maxAniso = 4) {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  // Dark olive-drab military composite ceramic base (zero glare against olive sleeve).
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0.0, '#363d34');
  grad.addColorStop(0.5, '#3d453b');
  grad.addColorStop(1.0, '#2e342d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  rCtx.fillStyle = 'rgb(206,206,206)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(132,132,132)';
  bCtx.fillRect(0, 0, size, size);

  const rand = makeRand(918273);

  // Fine tactical sintered ceramic grain.
  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 1.8;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? 'rgba(22,26,22,0.14)' : 'rgba(104,114,98,0.1)';
    ctx.fillRect(x, y, r, r);
    bCtx.fillStyle = dark ? 'rgba(112,112,112,0.22)' : 'rgba(148,148,148,0.22)';
    bCtx.fillRect(x, y, r, r);
  }

  // Recessed central tactical grip field with fine micro-dimple grip texture.
  const padX = 28;
  const padY = 26;
  const padW = size - padX * 2;
  const padH = size - padY * 2;

  ctx.fillStyle = 'rgba(24,29,24,0.34)';
  ctx.fillRect(padX, padY, padW, padH);
  rCtx.fillStyle = 'rgb(228,228,228)';
  rCtx.fillRect(padX, padY, padW, padH);
  bCtx.fillStyle = 'rgb(112,112,112)';
  bCtx.fillRect(padX, padY, padW, padH);

  // Fine hexagonal-staggered tactical grip dimples.
  const stepX = 10;
  const stepY = 9;
  for (let row = 0; row * stepY < padH - 8; row++) {
    for (let col = 0; col * stepX < padW - 8; col++) {
      const gx = padX + 6 + col * stepX + (row % 2 === 0 ? 0 : stepX * 0.5);
      const gy = padY + 6 + row * stepY;
      if (gx > padX + padW - 5 || gy > padY + padH - 5) continue;

      ctx.fillStyle = 'rgba(14,18,15,0.45)';
      ctx.beginPath();
      ctx.arc(gx, gy, 2.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(102,112,98,0.16)';
      ctx.beginPath();
      ctx.arc(gx - 0.8, gy - 0.8, 1.1, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = 'rgb(64,64,64)';
      bCtx.beginPath();
      bCtx.arc(gx, gy, 2.4, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  // Machined frame groove around the grip recess.
  ctx.strokeStyle = '#1b201c';
  ctx.lineWidth = 4;
  ctx.strokeRect(padX, padY, padW, padH);
  bCtx.strokeStyle = 'rgb(52,52,52)';
  bCtx.lineWidth = 4;
  bCtx.strokeRect(padX, padY, padW, padH);

  // Subtle edge wear along the chamfered outer perimeter (scuffed grey-olive alloy edges).
  ctx.strokeStyle = 'rgba(126,136,122,0.34)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, size - 6, size - 6);
  rCtx.strokeStyle = 'rgb(122,122,122)';
  rCtx.lineWidth = 6;
  rCtx.strokeRect(3, 3, size - 6, size - 6);

  // Subtle field scuffs.
  for (let i = 0; i < 32; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * 24;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle = rand() > 0.4 ? 'rgba(116,124,112,0.18)' : 'rgba(18,22,18,0.22)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = maxAniso;

  return { map, roughnessMap, bumpMap };
}

/**
 * Creates a fine cross-ribbed rubber grip texture (roughness + bump) for the inner
 * compression liner, seal boots, and strap clamp grip surface.
 */
function createRubberGripMaps(maxAniso = 4) {
  const size = 128;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  rCtx.fillStyle = 'rgb(228,228,228)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(112,112,112)';
  bCtx.fillRect(0, 0, size, size);

  const rand = makeRand(314159);
  for (let y = 0; y < size; y += 8) {
    bCtx.fillStyle = 'rgb(168,168,168)';
    bCtx.fillRect(0, y, size, 4);
    rCtx.fillStyle = 'rgb(204,204,204)';
    rCtx.fillRect(0, y, size, 4);
  }
  for (let i = 0; i < 600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    bCtx.fillStyle = rand() > 0.5 ? 'rgba(180,180,180,0.22)' : 'rgba(72,72,72,0.22)';
    bCtx.fillRect(x, y, 2, 2);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  return { roughnessMap, bumpMap };
}

/**
 * Generates crisp 512x256 weathered brushed-metal stencil plate maps reading
 * `LONGCASE` / `ESC-2` with micro serial ticks and worn beveled edges.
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

  // Darker tactical brushed gunmetal-titanium base (never glares or clips bloom).
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0.0, '#343b42');
  grad.addColorStop(0.5, '#414952');
  grad.addColorStop(1.0, '#2d333a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  rCtx.fillStyle = 'rgb(146,146,146)';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = 'rgb(132,132,132)';
  bCtx.fillRect(0, 0, w, h);

  const rand = makeRand(24112650);
  for (let y = 0; y < h; y += 2) {
    const shade = (rand() - 0.5) * 18;
    ctx.fillStyle = shade > 0 ? 'rgba(176,188,198,0.12)' : 'rgba(16,20,24,0.16)';
    ctx.fillRect(0, y, w, 1.5);
    const rv = Math.round(clamp(146 - shade * 0.9, 102, 186));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, w, 2);
    const bv = Math.round(clamp(132 + shade, 102, 164));
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, w, 2);
  }

  // Worn bright steel outer edge highlight + machined dark perimeter channel.
  ctx.strokeStyle = 'rgba(154, 166, 176, 0.5)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);
  ctx.strokeStyle = '#121519';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = 'rgba(162, 174, 184, 0.32)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, w - 40, h - 40);

  bCtx.strokeStyle = 'rgb(56,56,56)';
  bCtx.lineWidth = 8;
  bCtx.strokeRect(12, 12, w - 24, h - 24);

  // Deep anodized charcoal header recess for `LONGCASE`.
  ctx.fillStyle = '#12161a';
  ctx.fillRect(28, 28, w - 56, 104);
  rCtx.fillStyle = 'rgb(198,198,198)';
  rCtx.fillRect(28, 28, w - 56, 104);
  bCtx.fillStyle = 'rgb(88,88,88)';
  bCtx.fillRect(28, 28, w - 56, 104);

  // Primary stencil: LONGCASE (crisp warm off-white paint, calibrated below bloom knee).
  ctx.fillStyle = '#b4bbb3';
  ctx.font = '700 64px "Arial Narrow", "Impact", "Helvetica Neue", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LONGCASE', w * 0.5, 82);

  rCtx.fillStyle = 'rgb(212,212,212)';
  rCtx.font = ctx.font;
  rCtx.textAlign = 'center';
  rCtx.textBaseline = 'middle';
  rCtx.fillText('LONGCASE', w * 0.5, 82);

  bCtx.fillStyle = 'rgb(156,156,156)';
  bCtx.font = ctx.font;
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText('LONGCASE', w * 0.5, 82);

  // Lower brushed metal plate band: dark engraved `ESC-2` + serial + vernier ticks.
  ctx.fillStyle = '#626b72';
  ctx.fillRect(28, 138, w - 56, 90);
  rCtx.fillStyle = 'rgb(154,154,154)';
  rCtx.fillRect(28, 138, w - 56, 90);

  ctx.fillStyle = '#101316';
  ctx.font = '800 58px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('ESC-2', 42, 184);

  bCtx.fillStyle = 'rgb(74,74,74)';
  bCtx.font = ctx.font;
  bCtx.textAlign = 'left';
  bCtx.fillText('ESC-2', 42, 184);

  // Brass/amber calibration datum block.
  ctx.fillStyle = '#9c6e22';
  ctx.fillRect(236, 168, 22, 28);
  ctx.strokeStyle = '#14171b';
  ctx.lineWidth = 3;
  ctx.strokeRect(236, 168, 22, 28);

  // Micro serial code & etched vernier calibration ticks.
  ctx.fillStyle = '#14181c';
  ctx.font = '700 22px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('SER.02-239', w - 38, 166);

  for (let i = 0; i < 15; i++) {
    const tx = 286 + i * 13;
    const tall = i % 5 === 0;
    ctx.fillStyle = tall ? '#101316' : '#23282d';
    ctx.fillRect(tx, tall ? 186 : 194, tall ? 4 : 2.5, tall ? 26 : 18);
    bCtx.fillStyle = 'rgb(74,74,74)';
    bCtx.fillRect(tx, tall ? 186 : 194, tall ? 4 : 2.5, tall ? 26 : 18);
  }

  // Subtle corner edge wear scuffs across the plate.
  for (let i = 0; i < 24; i++) {
    const sx = rand() * w;
    const sy = rand() * h;
    ctx.strokeStyle = 'rgba(166,176,184,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + 8 + rand() * 20, sy + (rand() - 0.5) * 6);
    ctx.stroke();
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
 * Generates paired 512x512 recessed military chronometer watch face textures:
 * - `map`: deep matte black dial with 60 ticks, 12 bold lume indices, concentric rings, micro print.
 * - `emissiveMap`: subtle watch-lume phosphor glow on the major ticks, datum pip, and numerals
 *   so the dial remains cleanly readable in dark areas without crossing BloomPass threshold.
 */
function createDialFaceTextures(maxAniso = 4) {
  const size = 512;
  const cx = size * 0.5;
  const cy = size * 0.5;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d');

  // Deep matte instrument black with subtle radial depth falloff.
  const bg = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.5);
  bg.addColorStop(0.0, '#13171c');
  bg.addColorStop(0.68, '#0a0d11');
  bg.addColorStop(1.0, '#040608');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle dark ambient dial face glow in emissive map so face never turns into a black hole.
  const eBg = eCtx.createRadialGradient(cx, cy, 12, cx, cy, size * 0.48);
  eBg.addColorStop(0.0, '#12181c');
  eBg.addColorStop(0.75, '#090d10');
  eBg.addColorStop(1.0, '#040608');
  eCtx.fillStyle = eBg;
  eCtx.fillRect(0, 0, size, size);

  // Subtle concentric turned-metal dial rings.
  ctx.strokeStyle = 'rgba(136, 154, 168, 0.16)';
  ctx.lineWidth = 2;
  for (const r of [84, 140, 198, 228]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  eCtx.strokeStyle = 'rgba(138, 170, 160, 0.18)';
  eCtx.lineWidth = 2;
  eCtx.beginPath();
  eCtx.arc(cx, cy, 198, 0, Math.PI * 2);
  eCtx.stroke();

  // Fine center crosshair hairlines.
  ctx.strokeStyle = 'rgba(144, 162, 176, 0.17)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - 118, cy);
  ctx.lineTo(cx + 118, cy);
  ctx.moveTo(cx, cy - 118);
  ctx.lineTo(cx, cy + 118);
  ctx.stroke();

  // 60 precision radial tick marks + 12 bold lume index marks.
  for (let i = 0; i < 60; i++) {
    const angle = (i / 60) * Math.PI * 2 - Math.PI * 0.5;
    const isCardinal = i % 15 === 0;
    const isMajor = i % 5 === 0;

    const rOuter = 226;
    const rInner = isCardinal ? 174 : isMajor ? 188 : 206;
    const width = isCardinal ? 10 : isMajor ? 6 : 2.2;

    const x0 = cx + Math.cos(angle) * rInner;
    const y0 = cy + Math.sin(angle) * rInner;
    const x1 = cx + Math.cos(angle) * rOuter;
    const y1 = cy + Math.sin(angle) * rOuter;

    ctx.strokeStyle = isCardinal
      ? '#d8e0d8'
      : isMajor
        ? '#aeb8b2'
        : 'rgba(154, 166, 174, 0.58)';
    ctx.lineWidth = width;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Tritium phosphor emissive lume on major & cardinal ticks (subtle on minor ticks).
    eCtx.strokeStyle = isCardinal
      ? '#c8dfd4'
      : isMajor
        ? '#8fb0a2'
        : 'rgba(92, 114, 108, 0.34)';
    eCtx.lineWidth = isCardinal ? 9 : isMajor ? 5 : 1.8;
    eCtx.lineCap = 'butt';
    eCtx.beginPath();
    eCtx.moveTo(x0, y0);
    eCtx.lineTo(x1, y1);
    eCtx.stroke();
  }

  // 12 o'clock luminous amber/brass triangular datum index pip.
  const drawDatum = (targetCtx, color) => {
    targetCtx.fillStyle = color;
    targetCtx.beginPath();
    targetCtx.moveTo(cx, cy - 170);
    targetCtx.lineTo(cx - 15, cy - 144);
    targetCtx.lineTo(cx + 15, cy - 144);
    targetCtx.closePath();
    targetCtx.fill();
  };
  drawDatum(ctx, '#d8a43e');
  drawDatum(eCtx, '#e2b85c');

  // Micro instrument markings + crisp cardinal numerals.
  ctx.fillStyle = 'rgba(196, 204, 208, 0.84)';
  ctx.font = '700 24px "Consolas", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ESC-2', cx, cy - 68);

  eCtx.fillStyle = 'rgba(152, 182, 170, 0.56)';
  eCtx.font = ctx.font;
  eCtx.textAlign = 'center';
  eCtx.textBaseline = 'middle';
  eCtx.fillText('ESC-2', cx, cy - 68);

  ctx.fillStyle = 'rgba(158, 172, 182, 0.68)';
  ctx.font = '600 18px "Consolas", "Courier New", monospace';
  ctx.fillText('239Y LOCK', cx, cy + 74);

  eCtx.fillStyle = 'rgba(124, 148, 142, 0.4)';
  eCtx.font = ctx.font;
  eCtx.fillText('239Y LOCK', cx, cy + 74);

  ctx.fillStyle = 'rgba(202, 212, 214, 0.86)';
  ctx.font = '700 23px "Consolas", "Courier New", monospace';
  ctx.fillText('15', cx + 140, cy);
  ctx.fillText('30', cx, cy + 140);
  ctx.fillText('45', cx - 140, cy);

  eCtx.fillStyle = 'rgba(176, 208, 194, 0.72)';
  eCtx.font = ctx.font;
  eCtx.fillText('15', cx + 140, cy);
  eCtx.fillText('30', cx, cy + 140);
  eCtx.fillText('45', cx - 140, cy);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAniso;

  return { map, emissiveMap };
}

/**
 * Creates a custom pre-warmable ShaderMaterial for the recessed emissive status ring.
 * Supports uniform-only color changes, full-ring arrival flash on shift, and clockwise
 * 0.18 s lockout progress fill starting from 12 o'clock with zero shader recompiles.
 */
function createStatusRingMaterial(initialColor) {
  return new THREE.ShaderMaterial({
    name: 'escapement-status-ring-mat',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: initialColor.clone() },
      uIntensity: { value: 1.5 },
      uFill: { value: 1.0 },
      uTrackBrightness: { value: 0.24 },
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

        // Subtle 12-segment optical diffuser modulation around the ring.
        float segWave = 0.94 + 0.06 * smoothstep(0.08, 0.22, abs(fract(normAngle * 12.0) - 0.5) * 2.0);

        // Radial diffuser core falloff across ring width (innerR=1.66, outerR=1.96, mid=1.81).
        float r = length(vLocalPos);
        float core = 0.86 + 0.20 * (1.0 - abs((r - 1.81) / 0.15));
        vec3 finalRgb = uColor * glow * segWave * clamp(core, 0.74, 1.18);
        gl_FragColor = vec4(finalRgb, 0.99);
      }
    `,
  });
}

/**
 * Helper: normalizes planar/bevel UVs of an ExtrudeGeometry into [0, 1] across its
 * shape bounds so UV-aligned canvas edge wear hugs every chamfered border cleanly.
 */
function normalizePlateUVs(geom, width, height) {
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  if (!pos || !uv) return geom;
  const invW = 1 / Math.max(0.001, width);
  const invH = 1 / Math.max(0.001, height);
  for (let i = 0; i < pos.count; i++) {
    const u = clamp(pos.getX(i) * invW + 0.5, 0, 1);
    const v = clamp(pos.getY(i) * invH + 0.5, 0, 1);
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return geom;
}

/**
 * Helper: builds a tapered extruded beveled elliptical C-shell (upper or lower armoured half-shell)
 * with normalized circumferential/axial UVs so rim edge wear aligns along front & rear bevels.
 */
function createHalfShellGeometry({
  startAngle,
  endAngle,
  innerRx,
  innerRy,
  outerRx,
  outerRy,
  length,
  frontScale = 0.93,
  rearScale = 1.07,
  segments = 32,
  bevelThickness = 0.16,
  bevelSize = 0.13,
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

  // Center extrusion around Z = 0, apply measured conical taper along Z, and assign
  // normalized circumferential-U / axial-V coordinates so front & rear rims receive edge wear.
  geom.translate(0, 0, -depth * 0.5);
  const posAttr = geom.attributes.position;
  const uvAttr = geom.attributes.uv;
  const halfLen = length * 0.5;
  const angleSpan = Math.max(0.01, endAngle - startAngle);
  for (let i = 0; i < posAttr.count; i++) {
    const x0 = posAttr.getX(i);
    const y0 = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const t = clamp((z + halfLen) / Math.max(0.01, length), 0, 1);
    const s = THREE.MathUtils.lerp(frontScale, rearScale, t);
    posAttr.setXY(i, x0 * s, y0 * s);

    if (uvAttr) {
      let ang = Math.atan2(y0, x0);
      if (ang < startAngle - 0.5) ang += Math.PI * 2;
      const u = clamp((ang - startAngle) / angleSpan, 0, 1);
      uvAttr.setXY(i, u, t);
    }
  }
  posAttr.needsUpdate = true;
  if (uvAttr) uvAttr.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Helper: builds a tapered tubular compression liner (inner elastomer collar)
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
      uvs.push(u * 4, ring.v * 2);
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
 * Helper: creates a chamfered armour shroud / mounting plate via ExtrudeGeometry
 * with normalized [0, 1] UVs so canvas edge-wear maps cleanly to every chamfered rim.
 */
function createChamferedPlateGeometry(width, height, depth, chamfer = 0.24) {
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

  const bevelSize = 0.06;
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, depth - 0.1),
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -(depth - 0.1) * 0.5);
  normalizePlateUVs(geom, width + bevelSize * 2, height + bevelSize * 2);
  return geom;
}

/**
 * Helper: builds a solid milled wedge pedestal that bridges the curved upper cuff shell
 * seamlessly into the forward-tilted top hardware deck with zero floating underside gap.
 */
function createWedgePedestalGeometry({
  width,
  zFront,
  zRear,
  bottomY,
  topFrontY,
  topRearY,
}) {
  // Side profile in local (X = z, Y = y) extruded along width then rotated to align with Z/Y.
  const shape = new THREE.Shape();
  shape.moveTo(zFront, bottomY);
  shape.lineTo(zRear, bottomY);
  shape.lineTo(zRear, topRearY);
  shape.lineTo(zFront + 0.18, topFrontY);
  shape.lineTo(zFront, topFrontY - 0.18);
  shape.closePath();

  const extrudeDepth = Math.max(0.2, width - 0.16);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  // Center extrusion along Z, then rotate -90 deg around Y so shape-X maps to +Z and depth maps to X.
  geom.translate(0, 0, -extrudeDepth * 0.5);
  geom.rotateY(-Math.PI * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Helper: builds a hex socket bolt mesh (6-sided head + countersunk dark collar + socket bore).
 */
function createHexBolt(materials, radius = 0.24, height = 0.16) {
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
  let dialState = null;
  if (!wristBone) {
    throw new Error('createEscapement requires a valid `L_wrist_03` bone.');
  }

  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

  // Procedural canvas textures generated once at load (zero runtime allocations / shader changes).
  const weatheredMetalMaps = createWeatheredMetalMaps(256, 256, { maxAniso });
  const weatheredDarkMaps = createWeatheredMetalMaps(256, 256, {
    baseHex: '#1c2126',
    edgeWearHex: '#4f5862',
    baseRough: 158,
    edgeRough: 108,
    edgeBand: 7,
    seed: 26502411,
    maxAniso,
  });
  const brushedMaps = createBrushedMetalMaps(256, 256, { maxAniso });
  const knurlMaps = createBezelKnurlMaps(maxAniso);
  const compositeMaps = createTacticalCompositeMaps(maxAniso);
  const rubberMaps = createRubberGripMaps(maxAniso);
  const stencilMaps = createStencilPlateMaps(maxAniso);
  const dialFaceMaps = createDialFaceTextures(maxAniso);

  const initialColor = initialTimeline === 1 ? COLOR_NOW : COLOR_THEN;

  // Shared PBR materials tuned for crisp military craft under the 2.35 key / 0.95 fill rig
  // so ONLY the emissive status ring and sweep hand tip cross BloomPass threshold (1.05).
  const materials = {
    gunmetal: new THREE.MeshStandardMaterial({
      name: 'esc-gunmetal',
      color: '#ffffff',
      map: weatheredMetalMaps.map,
      roughnessMap: weatheredMetalMaps.roughnessMap,
      bumpMap: weatheredMetalMaps.bumpMap,
      bumpScale: 0.036,
      metalness: 0.76,
      roughness: 0.94, // Driven by weatheredMetalMaps.roughnessMap (~0.38 edges .. 0.58 flats)
      envMapIntensity: 0.6,
    }),
    gunmetalDark: new THREE.MeshStandardMaterial({
      name: 'esc-gunmetal-dark',
      color: '#ffffff',
      map: weatheredDarkMaps.map,
      roughnessMap: weatheredDarkMaps.roughnessMap,
      bumpMap: weatheredDarkMaps.bumpMap,
      bumpScale: 0.032,
      metalness: 0.74,
      roughness: 0.96,
      envMapIntensity: 0.56,
    }),
    bezelSteel: new THREE.MeshStandardMaterial({
      name: 'esc-bezel-steel',
      color: '#404850',
      metalness: 0.8,
      roughness: 0.42,
      roughnessMap: brushedMaps.roughnessMap,
      bumpMap: brushedMaps.bumpMap,
      bumpScale: 0.025,
      envMapIntensity: 0.68,
    }),
    bezelKnurl: new THREE.MeshStandardMaterial({
      name: 'esc-bezel-knurl',
      color: '#ffffff',
      map: knurlMaps.map,
      roughnessMap: knurlMaps.roughnessMap,
      bumpMap: knurlMaps.bumpMap,
      bumpScale: 0.12,
      metalness: 0.78,
      roughness: 0.94,
      envMapIntensity: 0.72,
    }),
    boltSteel: new THREE.MeshStandardMaterial({
      name: 'esc-bolt-steel',
      color: '#6b7580',
      metalness: 0.84,
      roughness: 0.38,
      envMapIntensity: 0.72,
    }),
    ceramic: new THREE.MeshStandardMaterial({
      name: 'esc-ceramic',
      color: '#ffffff',
      map: compositeMaps.map,
      roughnessMap: compositeMaps.roughnessMap,
      bumpMap: compositeMaps.bumpMap,
      bumpScale: 0.055,
      metalness: 0.08,
      roughness: 0.94, // Matte dark olive-drab composite; zero glare against sleeve
      envMapIntensity: 0.34,
    }),
    darkRecess: new THREE.MeshStandardMaterial({
      name: 'esc-panel-seam',
      color: '#101316',
      metalness: 0.2,
      roughness: 0.88,
      envMapIntensity: 0.28,
    }),
    linerRubber: new THREE.MeshStandardMaterial({
      name: 'esc-liner-rubber',
      color: '#181c20',
      roughnessMap: rubberMaps.roughnessMap,
      bumpMap: rubberMaps.bumpMap,
      bumpScale: 0.045,
      metalness: 0.05,
      roughness: 0.95,
      envMapIntensity: 0.26,
    }),
    cableJacket: new THREE.MeshStandardMaterial({
      name: 'esc-cable-jacket',
      color: '#1a1e22',
      bumpMap: rubberMaps.bumpMap,
      bumpScale: 0.03,
      metalness: 0.26,
      roughness: 0.72,
      envMapIntensity: 0.45,
    }),
    stencilPlate: new THREE.MeshStandardMaterial({
      name: 'esc-stencil-plate',
      map: stencilMaps.map,
      roughnessMap: stencilMaps.roughnessMap,
      bumpMap: stencilMaps.bumpMap,
      bumpScale: 0.038,
      metalness: 0.54,
      roughness: 0.68,
      envMapIntensity: 0.48,
    }),
    dialFace: new THREE.MeshStandardMaterial({
      name: 'esc-dial-face',
      map: dialFaceMaps.map,
      emissive: new THREE.Color('#cce4d8'),
      emissiveMap: dialFaceMaps.emissiveMap,
      emissiveIntensity: 0.55, // Crisp tritium watch lume in dark areas, safely below bloom 1.05
      metalness: 0.1,
      roughness: 0.84,
      envMapIntensity: 0.28,
    }),
    sweepHand: new THREE.MeshStandardMaterial({
      name: 'esc-sweep-hand',
      color: '#2c333b',
      metalness: 0.82,
      roughness: 0.34,
      envMapIntensity: 0.72,
    }),
    sweepTip: new THREE.MeshStandardMaterial({
      name: 'esc-sweep-tip',
      color: '#e8c468',
      emissive: initialColor.clone(),
      emissiveIntensity: 1.32,
      metalness: 0.12,
      roughness: 0.32,
    }),
    crystal: new THREE.MeshPhysicalMaterial({
      name: 'esc-glass-crystal',
      color: '#a8c2d0',
      metalness: 0.02,
      roughness: 0.16,
      transparent: true,
      opacity: 0.11,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
      reflectivity: 0.5,
      envMapIntensity: 0.45,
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

  // Roll around forearm Z axis so +Y faces the player cleanly while clearing the SMG receiver.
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
  // Inner bore penetrates cleanly inside the measured sleeve surface so there is ZERO air gap
  // from any angle; outer wall seats inside the tapered armored half-shells.
  const linerGeom = createTaperedLinerGeometry({
    zFront: -3.02,
    zRear: 3.04,
    frontInnerRx: 3.45,
    frontInnerRy: 3.6,
    frontOuterRx: 4.58,
    frontOuterRy: 4.72,
    rearInnerRx: 3.75,
    rearInnerRy: 3.9,
    rearOuterRx: 5.18,
    rearOuterRy: 5.32,
    radialSegments: 36,
  });
  const linerMesh = new THREE.Mesh(linerGeom, materials.linerRubber);
  linerMesh.name = 'esc-inner-liner';
  deviceGroup.add(linerMesh);

  // Tapered rubber pressure-seal boot collars hugging the glove/sleeve at front & rear rims.
  const rearBootGeom = createTaperedLinerGeometry({
    zFront: 2.68,
    zRear: 3.3,
    frontInnerRx: 3.72,
    frontInnerRy: 3.88,
    frontOuterRx: 5.58,
    frontOuterRy: 5.72,
    rearInnerRx: 3.7,
    rearInnerRy: 3.85,
    rearOuterRx: 4.86,
    rearOuterRy: 5.02,
    radialSegments: 36,
  });
  const rearBoot = new THREE.Mesh(rearBootGeom, materials.linerRubber);
  rearBoot.name = 'esc-rear-seal-boot';
  deviceGroup.add(rearBoot);

  const frontBootGeom = createTaperedLinerGeometry({
    zFront: -3.22,
    zRear: -2.74,
    frontInnerRx: 3.45,
    frontInnerRy: 3.6,
    frontOuterRx: 4.38,
    frontOuterRy: 4.52,
    rearInnerRx: 3.5,
    rearInnerRy: 3.65,
    rearOuterRx: 4.96,
    rearOuterRy: 5.08,
    radialSegments: 36,
  });
  const frontBoot = new THREE.Mesh(frontBootGeom, materials.linerRubber);
  frontBoot.name = 'esc-front-seal-boot';
  deviceGroup.add(frontBoot);

  // =========================================================================
  // 2. ARMOURED BEVELED GUNMETAL HALF-SHELLS (~1.40x AXIAL, SNUG TO SLEEVE)
  // =========================================================================
  const upperShellGeom = createHalfShellGeometry({
    startAngle: -0.15,
    endAngle: Math.PI + 0.15,
    innerRx: 4.72,
    innerRy: 4.84,
    outerRx: 5.66,
    outerRy: 5.78,
    length: 5.84,
    frontScale: 0.94,
    rearScale: 1.04,
    segments: 34,
    bevelThickness: 0.17,
    bevelSize: 0.13,
    topBridgeY: 5.64,
  });
  const upperShell = new THREE.Mesh(upperShellGeom, materials.gunmetal);
  upperShell.name = 'esc-upper-shell';
  deviceGroup.add(upperShell);

  const lowerShellGeom = createHalfShellGeometry({
    startAngle: Math.PI + 0.21,
    endAngle: Math.PI * 2 - 0.21,
    innerRx: 4.72,
    innerRy: 4.84,
    outerRx: 5.54,
    outerRy: 5.66,
    length: 5.34,
    frontScale: 0.94,
    rearScale: 1.04,
    segments: 26,
    bevelThickness: 0.15,
    bevelSize: 0.12,
  });
  const lowerShell = new THREE.Mesh(lowerShellGeom, materials.gunmetalDark);
  lowerShell.name = 'esc-lower-shell';
  deviceGroup.add(lowerShell);

  // Recessed dark panel-seam channels dividing upper and lower shells along +/-X.
  for (const sx of [-1, 1]) {
    const seamBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.28, 5.48),
      materials.darkRecess
    );
    seamBar.name = sx < 0 ? 'esc-side-seam-left' : 'esc-side-seam-right';
    seamBar.position.set(sx * 5.26, -0.34, 0);
    deviceGroup.add(seamBar);
  }

  // =========================================================================
  // 3. SIDE PIVOT KNUCKLE (-X) & CAM-LOCK STRAP CLAMP (+X)
  // =========================================================================
  const pivotGroup = new THREE.Group();
  pivotGroup.name = 'esc-side-pivot';
  pivotGroup.position.set(-5.74, -0.24, 0);
  deviceGroup.add(pivotGroup);

  for (const zOff of [-1.75, -0.88, 0, 0.88, 1.75]) {
    const knuckle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.72, 12),
      Math.abs(zOff) === 0.88 ? materials.gunmetalDark : materials.gunmetal
    );
    knuckle.rotation.x = Math.PI * 0.5;
    knuckle.position.z = zOff;
    pivotGroup.add(knuckle);
  }
  const pivotPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 4.7, 10),
    materials.boltSteel
  );
  pivotPin.rotation.x = Math.PI * 0.5;
  pivotGroup.add(pivotPin);

  const clampGroup = new THREE.Group();
  clampGroup.name = 'esc-strap-clamp';
  clampGroup.position.set(5.76, -0.2, 0);
  deviceGroup.add(clampGroup);

  const clampBase = new THREE.Mesh(
    createChamferedPlateGeometry(0.7, 2.38, 4.35, 0.18),
    materials.gunmetalDark
  );
  clampGroup.add(clampBase);

  const clampLever = new THREE.Mesh(
    createChamferedPlateGeometry(0.46, 1.65, 3.3, 0.13),
    materials.bezelSteel
  );
  clampLever.position.set(0.3, 0.12, 0);
  clampLever.rotation.z = -0.14;
  clampGroup.add(clampLever);

  const clampGripPad = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 1.25, 2.55),
    materials.linerRubber
  );
  clampGripPad.position.set(0.5, 0.1, 0);
  clampGroup.add(clampGripPad);

  for (const zOff of [-1.52, 1.52]) {
    const sideBolt = createHexBolt(materials, 0.2, 0.14);
    sideBolt.position.set(0.32, -0.82, zOff);
    sideBolt.rotation.z = -Math.PI * 0.5;
    clampGroup.add(sideBolt);
  }

  // =========================================================================
  // 4. SOLID WEDGE PEDESTAL + TILTED TOP HARDWARE DECK + DARK OLIVE COMPOSITE SHROUDS
  // =========================================================================
  // Milled ergonomic wedge pedestal anchoring the forward-tilted top deck solidly to the cuff.
  const wedgePedestalGeom = createWedgePedestalGeometry({
    width: 5.36,
    zFront: -2.68,
    zRear: 2.68,
    bottomY: 4.95,
    topFrontY: 7.28,
    topRearY: 6.02,
  });
  const wedgePedestal = new THREE.Mesh(wedgePedestalGeom, materials.gunmetalDark);
  wedgePedestal.name = 'esc-wedge-pedestal';
  deviceGroup.add(wedgePedestal);

  // Dark cooling/relief slots on the side walls of the wedge pedestal.
  for (const sx of [-1, 1]) {
    for (const zOff of [-1.25, -0.45, 0.35]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.44), materials.darkRecess);
      vent.position.set(sx * 2.74, 6.18 - zOff * 0.19, zOff);
      vent.rotation.x = DECK_TILT_X;
      deviceGroup.add(vent);
    }
  }

  const topDeck = new THREE.Group();
  topDeck.name = 'esc-top-deck';
  topDeck.position.set(0, 6.62, 0.0);
  topDeck.rotation.x = DECK_TILT_X;
  deviceGroup.add(topDeck);

  // Dark recessed seam bed beneath the upper armour frame.
  const deckBedGeom = createChamferedPlateGeometry(6.32, 6.08, 0.56, 0.42);
  deckBedGeom.rotateX(Math.PI * 0.5);
  const deckBase = new THREE.Mesh(deckBedGeom, materials.darkRecess);
  deckBase.name = 'esc-deck-seam-bed';
  deckBase.position.set(0, -0.15, 0.04);
  topDeck.add(deckBase);

  // Machined gunmetal top armor chassis frame (UV-aligned worn bevel edges).
  const deckFrameGeom = createChamferedPlateGeometry(6.02, 5.84, 0.46, 0.38);
  deckFrameGeom.rotateX(Math.PI * 0.5);
  const deckFrame = new THREE.Mesh(deckFrameGeom, materials.gunmetal);
  deckFrame.name = 'esc-deck-frame';
  deckFrame.position.set(0, 0.07, 0.04);
  topDeck.add(deckFrame);

  // Dark olive-drab tactical composite side armour shrouds (+/-X) wrapping the shell shoulders,
  // separated by crisp dark panel-seam channels and textured with fine tactical grip stipple.
  for (const sx of [-1, 1]) {
    const shroudGroup = new THREE.Group();
    shroudGroup.name = sx < 0 ? 'esc-ceramic-shroud-left' : 'esc-ceramic-shroud-right';
    shroudGroup.position.set(sx * 3.66, -0.68, 0.02);
    shroudGroup.rotation.z = -sx * 0.6;
    topDeck.add(shroudGroup);

    const seamUnderGeom = createChamferedPlateGeometry(2.38, 5.26, 0.24, 0.24);
    seamUnderGeom.rotateX(Math.PI * 0.5);
    const seamUnder = new THREE.Mesh(seamUnderGeom, materials.darkRecess);
    seamUnder.position.y = -0.05;
    shroudGroup.add(seamUnder);

    const frontTileGeom = createChamferedPlateGeometry(2.14, 2.74, 0.34, 0.22);
    frontTileGeom.rotateX(Math.PI * 0.5);
    const frontTile = new THREE.Mesh(frontTileGeom, materials.ceramic);
    frontTile.position.set(0, 0.13, -1.14);
    shroudGroup.add(frontTile);

    const rearTileGeom = createChamferedPlateGeometry(2.14, 2.1, 0.34, 0.22);
    rearTileGeom.rotateX(Math.PI * 0.5);
    const rearTile = new THREE.Mesh(rearTileGeom, materials.ceramic);
    rearTile.position.set(0, 0.13, 1.44);
    shroudGroup.add(rearTile);

    // Flush retaining studs on each composite armor shroud.
    for (const [px, pz] of [
      [sx * 0.48, -1.86],
      [sx * 0.48, 1.96],
    ]) {
      const pin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.11, 6),
        materials.boltSteel
      );
      pin.position.set(px, 0.31, pz);
      shroudGroup.add(pin);
    }
  }

  // 4 machined corner hex-socket bolts on the upper deck bosses.
  const boltCoords = [
    [-2.5, 0.31, -2.38],
    [2.5, 0.31, -2.38],
    [-2.5, 0.31, 2.42],
    [2.5, 0.31, 2.42],
  ];
  for (const [bx, by, bz] of boltCoords) {
    const bolt = createHexBolt(materials, 0.24, 0.16);
    bolt.position.set(bx, by, bz);
    topDeck.add(bolt);
  }

  // =========================================================================
  // 5. BRUSHED-METAL TOP STENCIL PLATE (`LONGCASE` / `ESC-2`)
  // =========================================================================
  const stencilGroup = new THREE.Group();
  stencilGroup.name = 'esc-stencil-assembly';
  stencilGroup.position.set(0, 0.42, 2.24);
  stencilGroup.rotation.x = STENCIL_EXTRA_TILT_X;
  topDeck.add(stencilGroup);

  const stencilBedGeom = createChamferedPlateGeometry(4.24, 1.28, 0.24, 0.14);
  stencilBedGeom.rotateX(Math.PI * 0.5);
  const stencilBed = new THREE.Mesh(stencilBedGeom, materials.darkRecess);
  stencilGroup.add(stencilBed);

  const stencilTop = new THREE.Mesh(new THREE.PlaneGeometry(3.96, 1.12), materials.stencilPlate);
  stencilTop.name = 'esc-stencil-plate';
  stencilTop.rotation.x = -Math.PI * 0.5;
  stencilTop.position.y = 0.132;
  stencilGroup.add(stencilTop);

  for (const sx of [-1, 1]) {
    const microBolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.07, 6),
      materials.boltSteel
    );
    microBolt.position.set(sx * 1.82, 0.136, 0);
    stencilGroup.add(microBolt);
  }

  // =========================================================================
  // 6. CANTED CHRONOMETER DIAL TURRET (FINE KNURLED BEZEL + LUME FACE + RING + SWEEP HAND)
  // =========================================================================
  // Open-ended turret collar bridges deckFrame into the +8 deg canted bezel (+21 deg total
  // toward camera) with zero internal cap intersecting dialFace and clean clearance to stencil.
  const turretSkirt = new THREE.Mesh(
    new THREE.CylinderGeometry(2.36, 2.48, 0.62, 40, 1, true),
    materials.gunmetalDark
  );
  turretSkirt.name = 'esc-dial-turret-skirt';
  turretSkirt.position.set(0, 0.44, -0.86);
  turretSkirt.rotation.x = DIAL_EXTRA_TILT_X;
  topDeck.add(turretSkirt);

  const dialGroup = new THREE.Group();
  dialGroup.name = 'esc-dial-assembly';
  dialGroup.position.set(0, 0.72, -0.86);
  dialGroup.rotation.x = DIAL_EXTRA_TILT_X;
  topDeck.add(dialGroup);

  // Inner stepped armored bezel ring (lathed steel crown stepped inward so outer diamond knurling shines).
  const bezelProfile = [
    new THREE.Vector2(1.88, -0.22),
    new THREE.Vector2(1.88, 0.36),
    new THREE.Vector2(2.04, 0.56),
    new THREE.Vector2(2.2, 0.57),
    new THREE.Vector2(2.34, 0.46),
    new THREE.Vector2(2.34, -0.22),
    new THREE.Vector2(2.1, -0.26),
    new THREE.Vector2(1.88, -0.22),
  ];
  const bezelGeom = new THREE.LatheGeometry(bezelProfile, 48);
  const bezelMesh = new THREE.Mesh(bezelGeom, materials.bezelSteel);
  bezelMesh.name = 'esc-dial-bezel';
  dialGroup.add(bezelMesh);

  // Slightly tapered fine diamond-knurled outer grip sleeve so knurl facets catch overhead light cleanly.
  const knurlBandGeom = new THREE.CylinderGeometry(2.36, 2.46, 0.54, 64, 1, true);
  const knurlBand = new THREE.Mesh(knurlBandGeom, materials.bezelKnurl);
  knurlBand.name = 'esc-dial-bezel-knurl';
  knurlBand.position.y = 0.22;
  dialGroup.add(knurlBand);

  // 12 precision low-profile machined index notches around the bezel rim (crisp tactical silhouette).
  const notchGeom = new THREE.BoxGeometry(0.14, 0.13, 0.2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const isCardinal = i % 3 === 0;
    const notch = new THREE.Mesh(notchGeom, isCardinal ? materials.boltSteel : materials.gunmetalDark);
    notch.position.set(Math.cos(a) * 2.24, 0.55, Math.sin(a) * 2.24);
    notch.rotation.y = -a;
    if (isCardinal) notch.scale.set(1.25, 1.1, 1.25);
    dialGroup.add(notch);
  }

  // Guarded tactile chronometer actuator pushers at 3 & 9 o'clock.
  for (const sx of [-1, 1]) {
    const guard = new THREE.Mesh(
      createChamferedPlateGeometry(0.42, 1.18, 0.52, 0.11),
      materials.gunmetal
    );
    guard.rotation.x = Math.PI * 0.5;
    guard.position.set(sx * 2.54, 0.2, 0);
    dialGroup.add(guard);

    const pusher = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.32, 14),
      materials.boltSteel
    );
    pusher.rotation.z = Math.PI * 0.5;
    pusher.position.set(sx * 2.74, 0.22, 0);
    dialGroup.add(pusher);
  }

  // Recessed matte-black dial face with subtle tritium lume ticks & numerals.
  const dialFace = new THREE.Mesh(new THREE.CircleGeometry(1.92, 48), materials.dialFace);
  dialFace.name = 'esc-dial-face';
  dialFace.rotation.x = -Math.PI * 0.5;
  dialFace.position.y = 0.12;
  dialGroup.add(dialFace);

  // Bright recessed emissive status ring framing the dial perimeter (lockout sweep + arrival flash).
  const statusRingGeom = new THREE.RingGeometry(1.66, 1.96, 64);
  const statusRing = new THREE.Mesh(statusRingGeom, materials.statusRing);
  statusRing.name = 'esc-status-ring';
  statusRing.rotation.x = -Math.PI * 0.5;
  statusRing.position.y = 0.21;
  dialGroup.add(statusRing);

  // High-contrast dark titanium sweep hand with luminous center spine & arrowhead tip.
  const sweepHandPivot = new THREE.Group();
  sweepHandPivot.name = 'esc-sweep-hand-pivot';
  sweepHandPivot.position.y = 0.28;
  dialGroup.add(sweepHandPivot);

  const handShape = new THREE.Shape();
  handShape.moveTo(-0.1, -0.46);
  handShape.lineTo(0.1, -0.46);
  handShape.lineTo(0.06, 1.46);
  handShape.lineTo(0.0, 1.66);
  handShape.lineTo(-0.06, 1.46);
  handShape.closePath();

  const handGeom = new THREE.ExtrudeGeometry(handShape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  handGeom.rotateX(-Math.PI * 0.5);
  const handBlade = new THREE.Mesh(handGeom, materials.sweepHand);
  handBlade.name = 'esc-sweep-blade';
  sweepHandPivot.add(handBlade);

  // Luminous spine + glowing pointer tip along the sweep hand so it reads cleanly at hip view.
  const handSpine = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.062, 1.18),
    materials.sweepTip
  );
  handSpine.position.set(0, 0.032, -0.86);
  sweepHandPivot.add(handSpine);

  const handTip = new THREE.Mesh(
    new THREE.BoxGeometry(0.145, 0.068, 0.34),
    materials.sweepTip
  );
  handTip.position.set(0, 0.034, -1.36);
  sweepHandPivot.add(handTip);

  const pinionCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.26, 0.13, 16),
    materials.boltSteel
  );
  pinionCap.position.y = 0.05;
  sweepHandPivot.add(pinionCap);

  const pinionScrew = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.04, 6),
    materials.darkRecess
  );
  pinionScrew.position.y = 0.115;
  sweepHandPivot.add(pinionScrew);

  // Anti-reflective slightly domed sapphire crystal seated inside the upper bezel lip.
  const crystalProfile = [];
  const crystalSteps = 10;
  for (let i = 0; i <= crystalSteps; i++) {
    const t = i / crystalSteps;
    const r = t * 1.98;
    const domeY = 0.48 + Math.cos(t * Math.PI * 0.5) * 0.085 - 0.02;
    crystalProfile.push(new THREE.Vector2(r, domeY));
  }
  const crystalGeom = new THREE.LatheGeometry(crystalProfile, 40);
  const crystalMesh = new THREE.Mesh(crystalGeom, materials.crystal);
  crystalMesh.name = 'esc-glass-crystal';
  crystalMesh.renderOrder = 5;
  dialGroup.add(crystalMesh);

  // =========================================================================
  // 7. ARMOURED CONDUIT CABLE RUNNING BACK INTO THE SLEEVE
  // =========================================================================
  const cableGroup = new THREE.Group();
  cableGroup.name = 'esc-armoured-cable';
  deviceGroup.add(cableGroup);

  // Rear bulkhead strain-relief gland + hex coupling nut anchored into rear chassis edge.
  const gland = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.44, 0.72, 12),
    materials.gunmetalDark
  );
  gland.rotation.x = Math.PI * 0.5;
  gland.position.set(-2.4, 5.52, 2.78);
  cableGroup.add(gland);

  const glandNut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.28, 6),
    materials.boltSteel
  );
  glandNut.rotation.x = Math.PI * 0.5;
  glandNut.position.set(-2.4, 5.52, 3.14);
  cableGroup.add(glandNut);

  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.4, 5.52, 3.08),
    new THREE.Vector3(-2.55, 5.34, 3.68),
    new THREE.Vector3(-2.58, 4.86, 4.3),
    new THREE.Vector3(-2.42, 4.18, 4.86),
    new THREE.Vector3(-2.12, 3.4, 5.32), // Tucks cleanly inside sleeve geometry (~z=9.3 cm)
  ]);

  const cableTube = new THREE.Mesh(
    new THREE.TubeGeometry(cableCurve, 22, 0.25, 10, false),
    materials.cableJacket
  );
  cableTube.name = 'esc-cable-core';
  cableGroup.add(cableTube);

  // Reinforced rubber entry grommet where the armoured cable enters the sleeve.
  const entryPt = cableCurve.getPoint(0.84);
  const entryTan = cableCurve.getTangent(0.84).normalize();
  const grommet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.48, 0.4, 12),
    materials.linerRubber
  );
  grommet.position.copy(entryPt);
  grommet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), entryTan);
  cableGroup.add(grommet);

  // Segmented metallic armour rings along the exposed conduit arc.
  const ringGeom = new THREE.TorusGeometry(0.28, 0.058, 8, 14);
  const upAxis = new THREE.Vector3(0, 0, 1);
  const tmpPt = new THREE.Vector3();
  const tmpTan = new THREE.Vector3();
  for (let i = 1; i <= 5; i++) {
    const t = i / 7.2;
    cableCurve.getPoint(t, tmpPt);
    cableCurve.getTangent(t, tmpTan).normalize();
    const armourRing = new THREE.Mesh(ringGeom, materials.bezelSteel);
    armourRing.position.copy(tmpPt);
    armourRing.quaternion.setFromUnitVectors(upAxis, tmpTan);
    cableGroup.add(armourRing);
  }

  // Batch all static opaque sub-meshes inside deviceGroup by material (~95 -> 16 draw calls).
  // Keeps animated sweepHandPivot, unique display faces, and transparent statusRing/crystal intact.
  const dynamicRoots = new Set([sweepHandPivot, statusRing, crystalMesh, dialFace, stencilTop]);
  const isDynamicMesh = (obj) => {
    let cur = obj;
    while (cur && cur !== deviceGroup) {
      if (dynamicRoots.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };
  deviceGroup.updateMatrixWorld(true);
  const invDevice = new THREE.Matrix4().copy(deviceGroup.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();
  const staticByMat = new Map();
  const toRemove = [];
  const origGeos = new Set();
  deviceGroup.traverse((obj) => {
    if (!obj.isMesh || isDynamicMesh(obj)) return;
    toRemove.push(obj);
    origGeos.add(obj.geometry);
    const nonIdx = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    // Normalize attribute set to position/normal/uv so mixed primitives merge cleanly.
    for (const attrName of Object.keys(nonIdx.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        nonIdx.deleteAttribute(attrName);
      }
    }
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
    if (!nonIdx.attributes.uv) {
      nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nonIdx.attributes.position.count * 2), 2));
    }
    relMatrix.multiplyMatrices(invDevice, obj.matrixWorld);
    nonIdx.applyMatrix4(relMatrix);
    if (!staticByMat.has(obj.material)) staticByMat.set(obj.material, []);
    staticByMat.get(obj.material).push(nonIdx);
  });
  for (const mesh of toRemove) mesh.parent?.remove(mesh);
  for (const g of origGeos) g.dispose();
  for (const [mat, geos] of staticByMat) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const batched = new THREE.Mesh(merged, mat);
    batched.name = `esc-batched-${mat.name || 'part'}`;
    deviceGroup.add(batched);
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
  let handSpinActive = false;
  let handSpinElapsed = 0;
  let handSpinStartAngle = 0;

  let kickValue = 0;
  let kickTarget = 0;
  let denyJoltAmp = 0;
  let denyJoltPhase = 0;

  let ringFlash = 0;
  let lockoutTimer = 0;
  let lockoutDuration = DEFAULT_LOCKOUT_S;
  let denyTimer = 0;
  let denyDuration = 0.38;
  let denyElapsed = 0;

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
      const redWeight = denyNorm > 0.28 ? 1.0 : denyNorm / 0.28;
      // Distinct red ring pulse on shift denial (2 rapid pulses over the 0.38 s denial).
      const pulse = 0.72 + 0.28 * Math.sin(denyElapsed * 30.0);
      scratchColor.copy(scratchBaseColor).lerp(COLOR_DENY, redWeight);
      materials.statusRing.uniforms.uColor.value.copy(scratchColor);
      // Keep crimson intensity in AgX's vivid-red sweet spot (above bloom 1.05, below salmon knee).
      materials.statusRing.uniforms.uIntensity.value = (1.35 + redWeight * 0.75) * pulse;
      materials.statusRing.uniforms.uTrackBrightness.value = 0.24 + redWeight * 1.4 * pulse;
      materials.statusRing.uniforms.uFill.value = 1.0;
      materials.sweepTip.emissive.copy(scratchColor);
      materials.sweepTip.emissiveIntensity = (1.15 + redWeight * 0.8) * pulse;
    } else {
      materials.statusRing.uniforms.uColor.value.copy(scratchBaseColor);
      materials.statusRing.uniforms.uIntensity.value = 1.48 + ringFlash * 1.35;
      // Full-ring glow spike on shift arrival, settling smoothly into the timeline color.
      materials.statusRing.uniforms.uTrackBrightness.value = 0.24 + ringFlash * 1.55;
      const fill =
        lockoutDuration > 0 && lockoutTimer > 0
          ? clamp(1.0 - lockoutTimer / lockoutDuration, 0.02, 1.0)
          : 1.0;
      materials.statusRing.uniforms.uFill.value = fill;
      materials.sweepTip.emissive.copy(scratchBaseColor);
      materials.sweepTip.emissiveIntensity = 1.25 + ringFlash * 0.95;
    }

    if (dialState) showDial(dialState);

    const denyHandJitter = denyJoltAmp > 0.01 ? Math.sin(denyJoltPhase * 1.35) * 0.09 * denyJoltAmp : 0;
    const sweep = dialState?.sweep;
    sweepHandPivot.rotation.y = (sweep === undefined || dialState.dead ? handAngle : SWEEP_FULL_TURN_RAD * sweep) + denyHandJitter;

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

  /**
   * A shift mode on the dial: { ring: 0..1 left, tone: null | 'amber' | 'red', sweep: turns, dead }. As `sweep` falls
   * from 1 to 0 the hand runs backwards. A dead one is dark, whatever else happens.
   */
  function showDial({ ring, tone, dead }) {
    const u = materials.statusRing.uniforms;
    if (dead) {
      u.uColor.value.copy(COLOR_DEAD);
      u.uIntensity.value = 0.1;
      u.uTrackBrightness.value = 0.05;
      u.uFill.value = 1;
      materials.sweepTip.emissiveIntensity = 0;
      return;
    }
    if (denyTimer > 0) return;
    if (ring !== undefined) u.uFill.value = clamp(ring, 0.02, 1);
    if (!tone) return;
    u.uColor.value.copy(tone === 'red' ? COLOR_DENY : COLOR_WARN);
    u.uIntensity.value = 2;
    materials.sweepTip.emissive.copy(u.uColor.value);
  }

  /** A dead press: the device and the hand under it jump a little, with none of the red of a denial. */
  let twitchTime = 0;
  const twitchPose = { set: wristBone.quaternion.clone(), was: wristBone.quaternion.clone(), on: false };
  function twitch() {
    denyJoltAmp = Math.max(denyJoltAmp, 0.45);
    denyJoltPhase = Math.PI * 0.35;
    twitchTime = TWITCH_SECONDS;
  }
  function tickTwitch(dt) {
    // A clip that animates the wrist has already replaced the last twitch; otherwise take it back out first.
    if (twitchPose.on && wristBone.quaternion.equals(twitchPose.set)) wristBone.quaternion.copy(twitchPose.was);
    twitchPose.on = twitchTime > 0;
    if (!twitchPose.on) return;
    twitchPose.was.copy(wristBone.quaternion);
    wristBone.rotateX(-0.09 * Math.sin((twitchTime / TWITCH_SECONDS) * Math.PI));
    twitchPose.set.copy(wristBone.quaternion);
    twitchTime = Math.max(0, twitchTime - dt);
  }

  function syncForearmBasis() {
    scratchQuat.copy(wristBone.quaternion).invert();
    forearmFrame.quaternion.copy(scratchQuat);
  }

  function onShift(toTimeline, { lockout = DEFAULT_LOCKOUT_S } = {}) {
    timeline = toTimeline === 1 || toTimeline === 'NOW' ? 1 : 0;
    shiftIndex += 1;

    // Spin one fast clockwise full turn (-360 deg) with an eased mechanical stop.
    handSpinStartAngle = handAngle;
    handTargetAngle += SWEEP_FULL_TURN_RAD;
    handSpinElapsed = 0;
    handSpinActive = true;

    denyTimer = 0;
    denyElapsed = 0;
    denyJoltAmp = 0;
    ringFlash = 1.35;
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
    denyElapsed = 0;
    ringFlash = 1.0;

    denyJoltAmp = 1.0;
    denyJoltPhase = Math.PI * 0.35;

    applyVisualState();
    kickGroup.updateMatrixWorld(true);
  }

  function setTimeline(nextTimeline) {
    timeline = nextTimeline === 1 || nextTimeline === 'NOW' ? 1 : 0;
    denyTimer = 0;
    denyElapsed = 0;
    denyJoltAmp = 0;
    ringFlash = 0;
    lockoutTimer = 0;
    handSpinActive = false;
    handAngle = handTargetAngle;
    applyVisualState();
  }

  function tick(dt) {
    if (dt > 0) tickTwitch(dt);
    syncForearmBasis();

    if (dt > 0) {
      if (handSpinActive) {
        handSpinElapsed += dt;
        const p = clamp(handSpinElapsed / HAND_SPIN_DURATION_S, 0, 1);
        if (p >= 1) {
          handAngle = handTargetAngle;
          handSpinActive = false;
        } else {
          handAngle =
            handSpinStartAngle + (handTargetAngle - handSpinStartAngle) * easeOutBackHand(p);
        }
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
        ringFlash = damp(ringFlash, 0, 6.8, dt);
      } else {
        ringFlash = 0;
      }

      if (lockoutTimer > 0) {
        lockoutTimer = Math.max(0, lockoutTimer - dt);
      }
      if (denyTimer > 0) {
        denyElapsed += dt;
        denyTimer = Math.max(0, denyTimer - dt);
      }
    }

    applyVisualState();
  }

  /**
   * Computes a crisp close-up inspection camera pose aimed directly at the Escapement
   * in `vmScene` world coordinates (used by `window.__sh.inspectEscapement(true)`).
   */
  function applyInspectCamera(vmCamera, { angle = 'hero', distance = 0.174 } = {}) {
    if (!vmCamera) return null;
    syncForearmBasis();
    root.updateMatrixWorld(true);

    // Center focus in mountRoll space (stays rock-steady during shift kick and deny lateral jolt).
    scratchCenter.set(0, 7.18, MOUNT_Z_CENTER + 0.32).applyMatrix4(mountRoll.matrixWorld);
    scratchDorsal.set(0, 1, 0).transformDirection(mountRoll.matrixWorld).normalize();
    scratchElbow.set(0, 0, 1).transformDirection(mountRoll.matrixWorld).normalize();
    scratchRight.set(1, 0, 0).transformDirection(mountRoll.matrixWorld).normalize();

    if (angle === 'top') {
      scratchCamPos
        .copy(scratchCenter)
        .addScaledVector(scratchDorsal, distance * 0.94)
        .addScaledVector(scratchElbow, distance * 0.34);
    } else if (angle === 'side') {
      scratchCamPos
        .copy(scratchCenter)
        .addScaledVector(scratchDorsal, distance * 0.62)
        .addScaledVector(scratchRight, distance * 0.72)
        .addScaledVector(scratchElbow, distance * 0.3);
    } else {
      // Hero 3/4 macro close-up: frames the full enlarged cuff, edge-worn bevels, dark olive
      // stippled composite shrouds, knurled canted bezel, bolts, armoured cable, LONGCASE ESC-2
      // stencil, tritium dial face & luminous status ring.
      scratchCamPos
        .copy(scratchCenter)
        .addScaledVector(scratchDorsal, distance * 0.84)
        .addScaledVector(scratchElbow, distance * 0.56)
        .addScaledVector(scratchRight, -distance * 0.32);
    }

    scratchUp.copy(scratchElbow).negate();
    scratchLookAt.copy(scratchCenter).addScaledVector(scratchDorsal, -0.011);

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
      dial: dialState,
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
    weatheredMetalMaps.map.dispose();
    weatheredMetalMaps.roughnessMap.dispose();
    weatheredMetalMaps.bumpMap.dispose();
    weatheredDarkMaps.map.dispose();
    weatheredDarkMaps.roughnessMap.dispose();
    weatheredDarkMaps.bumpMap.dispose();
    brushedMaps.roughnessMap.dispose();
    brushedMaps.bumpMap.dispose();
    knurlMaps.map.dispose();
    knurlMaps.roughnessMap.dispose();
    knurlMaps.bumpMap.dispose();
    compositeMaps.map.dispose();
    compositeMaps.roughnessMap.dispose();
    compositeMaps.bumpMap.dispose();
    rubberMaps.roughnessMap.dispose();
    rubberMaps.bumpMap.dispose();
    stencilMaps.map.dispose();
    stencilMaps.roughnessMap.dispose();
    stencilMaps.bumpMap.dispose();
    dialFaceMaps.map.dispose();
    dialFaceMaps.emissiveMap.dispose();
    for (const mat of Object.values(materials)) {
      mat.dispose();
    }
  }

  syncForearmBasis();
  applyVisualState();
  const setDial = (state) => {
    dialState = state ?? null;
  };
  eraLink.dial = { set: setDial, twitch };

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
    setDial,
    setTimeline,
    syncForearmBasis,
    tick,
    applyInspectCamera,
    getState,
    dispose,
  };
}
