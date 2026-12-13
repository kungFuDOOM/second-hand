import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Spatial anchors, triggers, spawns, cover points, and two-wave ASF patrol specs
// for The Sealing, Section 3 (THEN Market Fight + NOW Service Passage Flank + Scrubber Halls Entrance).
export const S3_BOUNDS = Object.freeze({
  minX: -16.2,
  maxX: 25.6,
  minZ: -10.2,
  maxZ: 9.4,
  // Solid THEN market courtyard wall blocking the South lane (open NOW service passage).
  flankWallMinX: 2.85,
  flankWallMaxX: 4.35,
  flankWallMinZ: 5.2,
  flankWallMaxZ: 9.4,
  // Solid THEN east harbour iron gate (open NOW scrubber halls blast portal).
  eastGateMinX: 17.9,
  eastGateMaxX: 19.5,
  eastGateMinZ: -2.2,
  eastGateMaxZ: 3.0,
  scrubberZoneX: 19.0,
});

export const S3_SPAWNS = Object.freeze({
  // Checkpoint 2: exiting the S2 THEN stone arcade onto Merrow market street.
  marketStart: Object.freeze({ x: -15.4, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Mid-street combat entry where Wave 1 engages.
  wave1Start: Object.freeze({ x: -9.6, y: 0.0, z: -0.2, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // South sidewalk just West of the solid THEN courtyard wall / NOW service passage entrance.
  flankApproach: Object.freeze({ x: 1.4, y: 0.16, z: 7.4, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Inside the NOW service passage (open in NOW, deep inside solid wall in THEN -> shift denial).
  flankMidWall: Object.freeze({ x: 3.6, y: 0.16, z: 7.4, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // East exit of the NOW service passage (clear in both timelines, flanking behind market defenders).
  flankExit: Object.freeze({ x: 7.4, y: 0.16, z: 7.4, yaw: -2.35, pitch: 0.02 }),
  // Approaching the East gate (solid iron gate in THEN, open scrubber portal in NOW).
  gateApproach: Object.freeze({ x: 15.8, y: 0.0, z: 0.4, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Mid-threshold of the East gate (open in NOW, solid iron gate in THEN -> shift denial).
  gateMidWall: Object.freeze({ x: 18.7, y: 0.0, z: 0.4, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Checkpoint 3: inside the NOW Scrubber Halls entrance vestibule.
  scrubberEntrance: Object.freeze({ x: 21.8, y: 0.0, z: 0.4, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // 1280x720 THEN market mid-fight hero framing: stalls, bunting, busker spot, crates, and ASF patrol.
  screenshotVantage: Object.freeze({ x: -7.6, y: 0.0, z: 1.15, yaw: -1.44, pitch: 0.04 }),
});

export const S3_TRIGGERS = Object.freeze({
  marketEngageX: -11.5,
  scrubberEnterX: 19.8,
});

// Wave 1: 3 ASF patrol troopers holding the defended THEN market chokepoint.
export const S3_WAVE1_ENEMY_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s3-asf-1',
    variant: 'asf',
    timeline: 0,
    x: 5.4,
    y: 0.0,
    z: -2.2,
    yaw: -Math.PI * 0.5,
    bounds: Object.freeze({ minX: -14.8, maxX: 17.0, minZ: -5.8, maxZ: 5.8 }),
    patrol: [
      { x: 5.4, z: -2.2 },
      { x: 7.2, z: -2.8 },
    ],
  }),
  Object.freeze({
    id: 'sealing-s3-asf-2',
    variant: 'asf',
    timeline: 0,
    x: 8.4,
    y: 0.0,
    z: 1.6,
    yaw: -Math.PI * 0.5,
    bounds: Object.freeze({ minX: -14.8, maxX: 17.0, minZ: -5.8, maxZ: 6.2 }),
    patrol: [
      { x: 8.4, z: 1.6 },
      { x: 10.6, z: 2.2 },
    ],
  }),
  Object.freeze({
    id: 'sealing-s3-asf-3',
    variant: 'asf',
    timeline: 0,
    x: 11.2,
    y: 0.0,
    z: -2.8,
    yaw: -Math.PI * 0.5,
    bounds: Object.freeze({ minX: -14.8, maxX: 17.0, minZ: -5.8, maxZ: 5.8 }),
    patrol: [
      { x: 11.2, z: -2.8 },
      { x: 15.2, z: -2.4 },
    ],
  }),
]);

// Wave 2: 3 ASF patrol troopers flanking from the North upper walkway and NE arcade side alley.
export const S3_WAVE2_ENEMY_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s3-asf-4',
    variant: 'asf',
    timeline: 0,
    x: 2.5,
    y: 3.5,
    z: -7.8,
    yaw: 0.0,
    bounds: Object.freeze({ minX: -11.4, maxX: 16.6, minZ: -9.8, maxZ: -7.1 }),
    patrol: [
      { x: 2.5, z: -7.8 },
      { x: -3.2, z: -7.8 },
    ],
  }),
  Object.freeze({
    id: 'sealing-s3-asf-5',
    variant: 'asf',
    timeline: 0,
    x: 11.6,
    y: 3.5,
    z: -7.8,
    yaw: -0.45,
    bounds: Object.freeze({ minX: -11.4, maxX: 16.6, minZ: -9.8, maxZ: -7.1 }),
    patrol: [
      { x: 11.6, z: -7.8 },
      { x: 6.8, z: -7.8 },
    ],
  }),
  Object.freeze({
    id: 'sealing-s3-asf-6',
    variant: 'asf',
    timeline: 0,
    x: 15.6,
    y: 0.16,
    z: -8.3,
    yaw: -Math.PI * 0.5,
    bounds: Object.freeze({ minX: -16.4, maxX: 17.0, minZ: -9.6, maxZ: 8.6 }),
    patrol: [
      { x: 15.6, z: -8.3 },
      { x: 8.2, z: -8.2 },
      { x: 6.4, z: -3.4 },
    ],
  }),
]);

// Armor pickups: one behind the west cargo crates, one behind the tram stop on the flank route.
// Both are more than 9 m from every ASF spawn at street level.
export const S3_ARMOR_SPECS = Object.freeze([
  Object.freeze({ id: 'sealing-s3-armor-crates', timeline: 0, x: -7.0, y: 0.0, z: -2.3 }),
  Object.freeze({ id: 'sealing-s3-armor-tram', timeline: 0, x: -0.4, y: 0.16, z: 7.0 }),
]);

// Extra tactical cover points around market stalls, crates, handcart, walkway, and NOW flank exit.
export const S3_COVER_POINTS = Object.freeze([
  Object.freeze({ id: 'then-s3-cov-stall1-e', timeline: 0, x: -4.1, y: 0.0, z: -4.6 }),
  Object.freeze({ id: 'then-s3-cov-stall2-e', timeline: 0, x: 4.5, y: 0.0, z: -4.8 }),
  Object.freeze({ id: 'then-s3-cov-crate-mid', timeline: 0, x: 2.3, y: 0.0, z: -2.4 }),
  Object.freeze({ id: 'then-s3-cov-stall3-w', timeline: 0, x: 9.6, y: 0.0, z: -4.8 }),
  Object.freeze({ id: 'then-s3-cov-crate-e', timeline: 0, x: 10.6, y: 0.0, z: -1.6 }),
  Object.freeze({ id: 'then-s3-cov-handcart', timeline: 0, x: 8.5, y: 0.0, z: 2.85 }),
  Object.freeze({ id: 'then-s3-cov-stall5-e', timeline: 0, x: 8.2, y: 0.0, z: 4.7 }),
  Object.freeze({ id: 'then-s3-cov-stall6-w', timeline: 0, x: 10.3, y: 0.16, z: 7.4 }),
  Object.freeze({ id: 'then-s3-cov-walkway-w', timeline: 0, x: -2.5, y: 3.5, z: -8.6 }),
  Object.freeze({ id: 'then-s3-cov-walkway-mid', timeline: 0, x: 4.0, y: 3.5, z: -8.6 }),
  Object.freeze({ id: 'then-s3-cov-walkway-e', timeline: 0, x: 12.2, y: 3.5, z: -8.6 }),
  Object.freeze({ id: 'now-s3-cov-passage-e', timeline: 1, x: 6.4, y: 0.16, z: 7.4 }),
]);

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
 * Generates a warm hand-lettered chalk easel texture for the THEN market & busker spot.
 */
function createMarketChalkboardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Slate chalkboard background with warm timber frame.
  ctx.fillStyle = '#3b281a';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#1e272b';
  ctx.fillRect(26, 26, 460, 460);

  ctx.strokeStyle = '#d9b56c';
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 42, 428, 428);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f6e7c6';
  ctx.font = '700 44px Georgia, "Times New Roman", serif';
  ctx.fillText('HARBOUR MARKET', 256, 118);

  ctx.fillStyle = '#e2a944';
  ctx.fillRect(96, 158, 320, 4);

  ctx.fillStyle = '#f4dfb4';
  ctx.font = '700 34px "Trebuchet MS", sans-serif';
  ctx.fillText('LIVE ACOUSTIC SET', 256, 224);
  ctx.fillStyle = '#c8dce3';
  ctx.font = '600 28px "Trebuchet MS", sans-serif';
  ctx.fillText('FRESH PRODUCE & CIDER', 256, 294);
  ctx.fillText('26 SEP 2411  ·  OPEN AIR', 256, 354);

  ctx.fillStyle = '#e5b864';
  ctx.font = '700 26px "Trebuchet MS", sans-serif';
  ctx.fillText('NORTH QUAY PROMENADE', 256, 422);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a high-contrast NOW industrial stencil sign for the service passage & scrubber halls.
 */
function createNowServiceSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#252e36';
  ctx.fillRect(0, 0, 768, 384);

  // Safety-yellow header bar.
  ctx.fillStyle = '#cfa028';
  ctx.fillRect(20, 20, 728, 84);

  ctx.strokeStyle = '#b4c6d1';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 732, 348);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#15191d';
  ctx.font = '900 42px "Arial Black", Impact, sans-serif';
  ctx.fillText('SERVICE PASSAGE  ·  SECTOR 04', 384, 63);

  ctx.fillStyle = '#e6eef2';
  ctx.font = '900 54px "Arial Black", Impact, sans-serif';
  ctx.fillText('SCRUBBER HALLS ACCESS', 384, 178);

  ctx.fillStyle = '#46d8d2';
  ctx.fillRect(92, 232, 584, 6);

  ctx.fillStyle = '#a8d5e5';
  ctx.font = '700 32px "Trebuchet MS", sans-serif';
  ctx.fillText('EAST FLANK CORRIDOR  >>  AUTHORIZED PERSONNEL', 384, 298);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a single merged translucent teal chevron marker pointing East (+X) through
 * the open NOW Scrubber Halls blast portal once the market fight is clear.
 */
function createScrubberExitChevronGeometry() {
  const parts = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3(1, 1, 1);

  const offsetsX = [-1.1, 0.0, 1.1];
  const armLen = 0.78;
  const armHeight = 0.036;
  const armWidth = 0.11;
  const wingAngle = 0.80;

  for (let i = 0; i < offsetsX.length; i++) {
    const ox = offsetsX[i];
    const sz = 1.0 - Math.abs(i - 1) * 0.06;
    for (const side of [-1, 1]) {
      const box = new THREE.BoxGeometry(armLen * sz, armHeight, armWidth * sz);
      const nonIndexed = box.index ? box.toNonIndexed() : box;
      if (nonIndexed !== box) box.dispose();

      euler.set(0, side * wingAngle, 0, 'YXZ');
      quat.setFromEuler(euler);
      pos.set(ox, 0, side * 0.26 * sz);
      mat4.compose(pos, quat, scale);
      nonIndexed.applyMatrix4(mat4);
      parts.push(nonIndexed);
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

/**
 * Modular levelMerrow extension builder for The Sealing, Section 3:
 * - Dresses Merrow Street in THEN (2411) as a lively harbourside market:
 *   6 market stalls with striped sloped awnings, timber counters, and stacked crates,
 *   4 overhead festive bunting garlands, a foreground busker spot (rug, stool, guitar,
 *   open velvet case, vintage amp, chalk easel), wooden barrels, market handcart,
 *   sidewalk cafe tables, and balcony flower boxes on the upper walkway.
 * - Adds shift-correct tactical architecture:
 *   1) A solid 1.5 m THEN market courtyard wall sealing the South flank lane at x = +3.6
 *      while NOW opens a lit Authority Service Passage right through it so shifting to NOW
 *      bypasses the defended THEN market chokepoint.
 *   2) A solid locked THEN iron harbour gate at the East end (x = +18.7, z = +0.4)
 *      while NOW opens the blast portal (`openNowEastPortal`) into the enclosed
 *      Scrubber Halls Entrance vestibule (Checkpoint 3).
 * - Registers extra cover points and merges all static geometry into levelMerrow's
 *   existing GeometryBatcher and foliage InstancedMesh for phone-smooth Low draw calls.
 */
export function buildThenMarketSection(ctx) {
  const {
    root,
    batcher,
    addThenSolid,
    addNowSolid,
    collisionThen,
    addSignPlane,
    openNowEastPortal,
    addFoliageInstances,
    addCoverPoints,
    registerMaterial,
    registerSignMaterial,
    registerTexture,
    LAYER_THEN,
    LAYER_NOW,
  } = ctx;

  // Open NOW's East containment blast doorway into the Scrubber Halls entrance (THEN iron gate stays solid).
  openNowEastPortal();

  // Register S3 extra tactical cover points for enemy AI.
  addCoverPoints(S3_COVER_POINTS);

  const rand = mulberry32(24110303);
  const marketFoliage = [];

  const bloomPalette = [
    new THREE.Color('#e6a832'),
    new THREE.Color('#d95a36'),
    new THREE.Color('#f0cf52'),
    new THREE.Color('#5ea63c'),
  ];
  const ivyPalette = [
    new THREE.Color('#3b7a2f'),
    new THREE.Color('#539c39'),
    new THREE.Color('#70b542'),
    new THREE.Color('#cf8f2a'),
  ];

  // Register 2 lightweight canvas sign materials (reusing standard shader -> 0 new programs).
  const chalkboardTex = registerTexture(createMarketChalkboardTexture());
  registerSignMaterial(
    'marketChalkboard',
    new THREE.MeshStandardMaterial({
      map: chalkboardTex,
      roughness: 0.72,
      metalness: 0.04,
    })
  );

  const nowServiceTex = registerTexture(createNowServiceSignTexture());
  registerSignMaterial(
    'noticeServicePassage',
    new THREE.MeshStandardMaterial({
      map: nowServiceTex,
      roughness: 0.58,
      metalness: 0.12,
    })
  );

  // =========================================================================
  // 1. THEN MARKET STALLS WITH STRIPED AWNINGS, COUNTERS & CRATES (Merged)
  // =========================================================================
  const stalls = [
    // North market row (facing South into avenue)
    { id: 'stall-1', x: -6.2, y: 0.0, z: -4.6, w: 3.2, d: 1.4, facing: 1, awningA: 'awningWarm', awningB: 'awningCream', produce: 'awningGreen' },
    { id: 'stall-2', x: 2.4, y: 0.0, z: -4.8, w: 3.2, d: 1.4, facing: 1, awningA: 'awningGreen', awningB: 'awningCream', produce: 'awningWarm', flowers: true },
    { id: 'stall-3', x: 11.4, y: 0.0, z: -4.8, w: 2.8, d: 1.4, facing: 1, awningA: 'awningCream', awningB: 'awningWarm', produce: 'awningCream' },
    // South market row (facing North into avenue)
    { id: 'stall-4', x: -7.6, y: 0.16, z: 7.5, w: 3.4, d: 1.5, facing: -1, awningA: 'awningCream', awningB: 'awningGreen', produce: 'awningWarm' },
    { id: 'stall-5', x: 6.2, y: 0.0, z: 4.7, w: 2.8, d: 1.4, facing: -1, awningA: 'awningWarm', awningB: 'awningCream', produce: 'tramRed' },
    { id: 'stall-6', x: 12.6, y: 0.16, z: 7.5, w: 3.2, d: 1.5, facing: -1, awningA: 'awningGreen', awningB: 'awningCream', produce: 'awningWarm' },
  ];

  for (const st of stalls) {
    const baseY = st.y;
    const hw = st.w * 0.5;
    const hd = st.d * 0.5;

    // Solid waist-high wooden stall counter (real THEN cover).
    addThenSolid(
      'warmWood',
      st.x,
      baseY + 0.46,
      st.z,
      st.w,
      0.92,
      st.d * 0.72,
      { id: `then-s3-${st.id}`, tag: 'cover' },
      { bevel: 0.025, boxUvScale: 0.65 }
    );
    // Counter tabletop overhang + lower timber skirt trim.
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', st.x, baseY + 0.94, st.z, st.w + 0.14, 0.07, st.d * 0.84, {
      bevel: 0.015,
      boxUvScale: 0.6,
    });
    batcher.addBox(LAYER_THEN, 'ironWork', st.x, baseY + 0.08, st.z, st.w + 0.04, 0.14, st.d * 0.75, {
      castShadow: false,
    });

    // Four timber canopy posts (front posts taller so awning slopes cleanly away from the street).
    const postOffsets = [
      [-hw + 0.12, -hd + 0.14],
      [hw - 0.12, -hd + 0.14],
      [-hw + 0.12, hd - 0.14],
      [hw - 0.12, hd - 0.14],
    ];
    for (const [ox, oz] of postOffsets) {
      const isFront = oz * st.facing > 0;
      const postH = isFront ? 2.48 : 2.18;
      batcher.addBox(LAYER_THEN, 'warmWood', st.x + ox, baseY + postH * 0.5, st.z + oz, 0.1, postH, 0.1, {
        bevel: 0.01,
        boxUvScale: 0.75,
      });
    }

    // Horizontal fascia beam under front eaves.
    batcher.addBox(
      LAYER_THEN,
      'warmWood',
      st.x,
      baseY + 2.38,
      st.z + st.facing * (hd - 0.14),
      st.w + 0.08,
      0.12,
      0.1,
      { bevel: 0.01 }
    );

    // Striped pitched fabric awning (alternating strips merged cleanly into awning buckets).
    const stripeCount = 5;
    const stripeW = (st.w + 0.36) / stripeCount;
    const awningSlope = st.facing * -0.22;
    for (let s = 0; s < stripeCount; s++) {
      const sx = st.x - (st.w + 0.36) * 0.5 + (s + 0.5) * stripeW;
      const matKey = s % 2 === 0 ? st.awningA : st.awningB;
      batcher.addBox(LAYER_THEN, matKey, sx, baseY + 2.44, st.z + st.facing * 0.08, stripeW + 0.01, 0.09, st.d + 0.62, {
        rot: [awningSlope, 0, 0],
        bevel: 0.015,
        boxUvScale: 0.5,
      });
      // Hanging scalloped front valance drop.
      batcher.addBox(
        LAYER_THEN,
        matKey,
        sx,
        baseY + 2.28,
        st.z + st.facing * (hd + 0.36),
        stripeW + 0.01,
        0.24,
        0.04,
        { castShadow: false }
      );
    }

    // Display produce boxes & wooden bins resting on the stall counter.
    for (let c = -1; c <= 1; c++) {
      const cx = st.x + c * (st.w * 0.27);
      const cz = st.z + st.facing * 0.06;
      batcher.addBox(LAYER_THEN, 'warmWood', cx, baseY + 1.12, cz, 0.66, 0.28, 0.48, {
        rot: [st.facing * 0.16, (c * 0.08), 0],
        bevel: 0.012,
        boxUvScale: 0.8,
      });
      // Colored produce mound inside each tilted display crate.
      const prodMat = c === 0 ? st.produce : c < 0 ? st.awningA : st.awningB;
      batcher.addBox(LAYER_THEN, prodMat, cx, baseY + 1.24, cz, 0.56, 0.14, 0.38, {
        rot: [st.facing * 0.16, (c * 0.08), 0],
        bevel: 0.03,
        castShadow: false,
      });
    }

    // Optional fresh flower clusters on the central flower stall (reuses single instanced foliage mesh).
    if (st.flowers) {
      for (let f = 0; f < 6; f++) {
        const fx = st.x + ((f / 5) - 0.5) * (st.w - 0.6);
        const sc = 0.54 + rand() * 0.22;
        marketFoliage.push({
          x: fx,
          y: baseY + 1.38 + rand() * 0.14,
          z: st.z + st.facing * 0.16,
          rx: (rand() - 0.5) * 0.28,
          ry: rand() * Math.PI * 2,
          rz: (rand() - 0.5) * 0.28,
          sx: sc,
          sy: sc * 0.78,
          sz: sc,
          color: bloomPalette[f % bloomPalette.length],
        });
      }
    }

    // Side-stacked wooden crates beside one end of each stall (visual dressing + micro silhouette).
    const crateSide = st.facing > 0 ? 1 : -1;
    const crateX = st.x + crateSide * (hw + 0.42);
    batcher.addBox(LAYER_THEN, 'warmWood', crateX, baseY + 0.32, st.z, 0.64, 0.64, 0.64, {
      rot: [0, 0.14 * crateSide, 0],
      bevel: 0.02,
      boxUvScale: 0.75,
    });
    batcher.addBox(LAYER_THEN, 'ironWork', crateX, baseY + 0.62, st.z, 0.66, 0.05, 0.66, {
      rot: [0, 0.14 * crateSide, 0],
      castShadow: false,
    });
    batcher.addBox(LAYER_THEN, 'warmWood', crateX - crateSide * 0.04, baseY + 0.86, st.z + 0.05, 0.48, 0.44, 0.48, {
      rot: [0, -0.22 * crateSide, 0],
      bevel: 0.015,
      boxUvScale: 0.75,
    });
  }

  // =========================================================================
  // 2. MID-STREET TACTICAL COVER CRATES, MARKET HANDCART, BARRELS & CAFE PROPS
  // =========================================================================
  // Mid-street framed cargo crate cluster (clear of z = -3.2 raycast & z = -0.6 target lane).
  addThenSolid(
    'warmWood',
    1.2,
    0.48,
    -2.35,
    1.25,
    0.96,
    0.92,
    { id: 'then-s3-crate-mid', tag: 'cover' },
    { bevel: 0.025, boxUvScale: 0.68 }
  );
  batcher.addBox(LAYER_THEN, 'ironWork', 1.2, 0.94, -2.35, 1.29, 0.06, 0.96, { castShadow: false });
  batcher.addBox(LAYER_THEN, 'ironWork', 1.2, 0.06, -2.35, 1.29, 0.06, 0.96, { castShadow: false });
  batcher.addBox(LAYER_THEN, 'warmWood', 0.36, 0.34, -2.55, 0.64, 0.68, 0.62, {
    rot: [0, 0.24, 0],
    bevel: 0.02,
    boxUvScale: 0.72,
  });

  // East-central market crate & barrel cover stack (near Stall 3 / ASF-3 defense line).
  addThenSolid(
    'warmWood',
    9.4,
    0.49,
    -1.65,
    1.25,
    0.98,
    0.92,
    { id: 'then-s3-crate-east', tag: 'cover' },
    { bevel: 0.025, boxUvScale: 0.68 }
  );
  batcher.addBox(LAYER_THEN, 'ironWork', 9.4, 0.96, -1.65, 1.29, 0.06, 0.96, { castShadow: false });
  batcher.addCylinder(LAYER_THEN, 'warmWood', 10.32, 0.44, -1.55, 0.30, 0.32, 0.88, 10, {
    boxUvScale: 0.7,
  });
  batcher.addCylinder(LAYER_THEN, 'ironWork', 10.32, 0.72, -1.55, 0.315, 0.315, 0.06, 10, {
    castShadow: false,
  });
  batcher.addCylinder(LAYER_THEN, 'ironWork', 10.32, 0.18, -1.55, 0.325, 0.325, 0.06, 10, {
    castShadow: false,
  });

  // Timber Market Handcart / Barrow parked East of the Tram Stop (tactical cover + market prop).
  addThenSolid(
    'warmWood',
    7.1,
    0.46,
    2.85,
    1.5,
    0.92,
    0.96,
    { id: 'then-s3-handcart', tag: 'cover' },
    { bevel: 0.025, boxUvScale: 0.68 }
  );
  // Handcart wheels, side rails, pull shafts, and tarp bundle.
  for (const side of [-1, 1]) {
    batcher.addCylinder(LAYER_THEN, 'ironWork', 7.1, 0.38, 2.85 + side * 0.54, 0.36, 0.36, 0.07, 12, {
      rot: [Math.PI * 0.5, 0, 0],
    });
    batcher.addBox(LAYER_THEN, 'warmWood', 6.08, 0.56, 2.85 + side * 0.34, 0.92, 0.08, 0.08, {
      rot: [0, 0, 0.12],
    });
  }
  batcher.addBox(LAYER_THEN, 'awningCream', 7.15, 0.98, 2.85, 1.24, 0.24, 0.76, {
    bevel: 0.04,
    castShadow: false,
  });

  // Wooden cargo barrels tucked along stalls and café corners.
  const barrelSpots = [
    [-8.4, 0.0, -4.6],
    [4.4, 0.0, -4.9],
    [4.45, 0.0, 4.7],
    [13.4, 0.0, -4.6],
    [-4.9, 0.16, 7.6],
    [14.7, 0.16, 7.4],
  ];
  for (const [bx, by, bz] of barrelSpots) {
    batcher.addCylinder(LAYER_THEN, 'warmWood', bx, by + 0.44, bz, 0.28, 0.30, 0.88, 10, {
      boxUvScale: 0.72,
    });
    batcher.addCylinder(LAYER_THEN, 'ironWork', bx, by + 0.70, bz, 0.295, 0.295, 0.05, 10, {
      castShadow: false,
    });
    batcher.addCylinder(LAYER_THEN, 'ironWork', bx, by + 0.18, bz, 0.305, 0.305, 0.05, 10, {
      castShadow: false,
    });
  }

  // Two harbourside cafe bistro tables & chairs on the South sidewalk (visual market props).
  const cafeSpots = [
    [-12.6, 0.16, 7.7],
    [0.1, 0.16, 7.7],
  ];
  for (const [cx, cy, cz] of cafeSpots) {
    batcher.addCylinder(LAYER_THEN, 'ironWork', cx, cy + 0.38, cz, 0.05, 0.08, 0.74, 8);
    batcher.addCylinder(LAYER_THEN, 'sandstoneTrim', cx, cy + 0.76, cz, 0.46, 0.46, 0.06, 12);
    for (const side of [-1, 1]) {
      const chx = cx + side * 0.72;
      batcher.addBox(LAYER_THEN, 'warmWood', chx, cy + 0.44, cz, 0.38, 0.06, 0.38, { bevel: 0.01 });
      batcher.addBox(LAYER_THEN, 'ironWork', chx, cy + 0.22, cz, 0.32, 0.44, 0.32, { castShadow: false });
      batcher.addBox(LAYER_THEN, 'warmWood', chx + side * 0.17, cy + 0.72, cz, 0.05, 0.5, 0.36, {
        bevel: 0.01,
        castShadow: false,
      });
    }
  }

  // Two balcony timber planter boxes along the Upper Walkway edge (visual charm + Wave 2 cover).
  const balconyBoxes = [
    { id: 'then-s3-walkway-box-w', x: -1.5, z: -7.05 },
    { id: 'then-s3-walkway-box-e', x: 8.5, z: -7.05 },
  ];
  for (const bb of balconyBoxes) {
    addThenSolid(
      'warmWood',
      bb.x,
      3.92,
      bb.z,
      2.2,
      0.84,
      0.66,
      { id: bb.id, tag: 'cover' },
      { bevel: 0.025, boxUvScale: 0.68 }
    );
    batcher.addBox(LAYER_THEN, 'planterSoil', bb.x, 4.32, bb.z, 1.96, 0.08, 0.48, { castShadow: false });
    for (let k = 0; k < 4; k++) {
      const sc = 0.62 + rand() * 0.24;
      marketFoliage.push({
        x: bb.x + ((k / 3) - 0.5) * 1.65,
        y: 4.52 + rand() * 0.14,
        z: bb.z + 0.18,
        rx: (rand() - 0.5) * 0.3,
        ry: rand() * Math.PI * 2,
        rz: (rand() - 0.5) * 0.3,
        sx: sc,
        sy: sc * 0.78,
        sz: sc,
        color: ivyPalette[k % ivyPalette.length],
      });
    }
  }

  // =========================================================================
  // 3. FOREGROUND BUSKER SPOT (x = -6.0, z = +4.55 in THEN)
  // =========================================================================
  const buskX = -6.0;
  const buskZ = 4.55;
  // Low woven street rug + warm border frame on the cobbles.
  batcher.addBox(LAYER_THEN, 'awningWarm', buskX, 0.016, buskZ, 2.35, 0.032, 1.85, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.6,
  });
  batcher.addBox(LAYER_THEN, 'awningCream', buskX, 0.022, buskZ, 1.98, 0.026, 1.48, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.6,
  });
  // Wooden busker stool (round seat + 4 angled legs).
  batcher.addCylinder(LAYER_THEN, 'warmWood', buskX - 0.18, 0.58, buskZ + 0.18, 0.24, 0.24, 0.06, 12);
  for (const [lx, lz] of [
    [-0.12, -0.12],
    [0.12, -0.12],
    [-0.12, 0.12],
    [0.12, 0.12],
  ]) {
    batcher.addBox(LAYER_THEN, 'warmWood', buskX - 0.18 + lx, 0.28, buskZ + 0.18 + lz, 0.05, 0.56, 0.05, {
      rot: [lz * 0.7, 0, -lx * 0.7],
    });
  }
  // Open velvet-lined acoustic guitar case on the rug with coin glints.
  batcher.addBox(LAYER_THEN, 'ironWork', buskX + 0.36, 0.08, buskZ - 0.36, 0.96, 0.12, 0.42, {
    rot: [0, -0.35, 0],
    bevel: 0.015,
  });
  batcher.addBox(LAYER_THEN, 'tramRed', buskX + 0.36, 0.145, buskZ - 0.36, 0.88, 0.03, 0.34, {
    rot: [0, -0.35, 0],
    castShadow: false,
  });
  // Propped open case lid.
  batcher.addBox(LAYER_THEN, 'ironWork', buskX + 0.44, 0.28, buskZ - 0.52, 0.96, 0.38, 0.05, {
    rot: [0.32, -0.35, 0],
    bevel: 0.01,
  });
  batcher.addBox(LAYER_THEN, 'thenLampGlow', buskX + 0.28, 0.165, buskZ - 0.34, 0.16, 0.02, 0.14, {
    rot: [0, 0.2, 0],
    castShadow: false,
  });
  // Leaning acoustic guitar on folding iron stand.
  batcher.addBox(LAYER_THEN, 'ironWork', buskX - 0.62, 0.26, buskZ - 0.06, 0.26, 0.52, 0.24, {
    castShadow: false,
  });
  batcher.addCylinder(LAYER_THEN, 'warmWood', buskX - 0.60, 0.42, buskZ - 0.02, 0.22, 0.24, 0.11, 10, {
    rot: [Math.PI * 0.5 - 0.22, 0.48, 0],
  });
  batcher.addBox(LAYER_THEN, 'warmWood', buskX - 0.66, 0.94, buskZ - 0.08, 0.07, 0.66, 0.05, {
    rot: [-0.22, 0.48, 0],
  });
  batcher.addBox(LAYER_THEN, 'ironWork', buskX - 0.65, 0.94, buskZ - 0.05, 0.05, 0.62, 0.02, {
    rot: [-0.22, 0.48, 0],
    castShadow: false,
  });
  // Small vintage street amplifier (real low prop collision).
  addThenSolid(
    'ironWork',
    buskX + 0.68,
    0.28,
    buskZ + 0.36,
    0.54,
    0.56,
    0.38,
    { id: 'then-s3-busker-amp', tag: 'prop' },
    { rot: [0, 0, 0], bevel: 0.02 }
  );
  batcher.addBox(LAYER_THEN, 'awningCream', buskX + 0.68, 0.28, buskZ + 0.16, 0.44, 0.42, 0.04, {
    castShadow: false,
  });
  // Standing chalkboard easel beside the busker spot (angled toward approaching player).
  batcher.addBox(LAYER_THEN, 'warmWood', buskX - 1.18, 0.68, buskZ + 0.42, 0.1, 1.32, 0.88, {
    rot: [0, -0.35, 0],
    bevel: 0.015,
  });
  addSignPlane(LAYER_THEN, 'marketChalkboard', 0.78, 0.78, [buskX - 1.24, 0.82, buskZ + 0.39], -Math.PI * 0.5 - 0.35);

  // =========================================================================
  // 4. FESTIVE OVERHEAD MARKET BUNTING (4 catenary garlands across the street)
  // =========================================================================
  const buntingLines = [
    { xStart: -12.2, xEnd: -9.8, zStart: -6.4, zEnd: 8.6, yAnchor: 5.1, sag: 0.82 },
    { xStart: -4.8, xEnd: -2.0, zStart: -6.4, zEnd: 8.6, yAnchor: 5.25, sag: 0.9 },
    { xStart: 3.2, xEnd: 5.8, zStart: -6.4, zEnd: 8.6, yAnchor: 5.15, sag: 0.85 },
    { xStart: 10.4, xEnd: 13.0, zStart: -6.4, zEnd: 8.6, yAnchor: 5.05, sag: 0.82 },
  ];
  const pennantMats = ['awningWarm', 'awningCream', 'awningGreen', 'tramRed'];

  for (let l = 0; l < buntingLines.length; l++) {
    const line = buntingLines[l];
    const segs = 14;
    const dx = line.xEnd - line.xStart;
    const dz = line.zEnd - line.zStart;
    const yawLine = Math.atan2(dx, dz);

    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const tm = (t0 + t1) * 0.5;

      const x0 = line.xStart + dx * t0;
      const z0 = line.zStart + dz * t0;
      const y0 = line.yAnchor - Math.sin(t0 * Math.PI) * line.sag;

      const x1 = line.xStart + dx * t1;
      const z1 = line.zStart + dz * t1;
      const y1 = line.yAnchor - Math.sin(t1 * Math.PI) * line.sag;

      const xm = (x0 + x1) * 0.5;
      const ym = (y0 + y1) * 0.5;
      const zm = (z0 + z1) * 0.5;
      const segLen = Math.hypot(x1 - x0, y1 - y0, z1 - z0);

      // Dark hanging twine cord segment.
      batcher.addBox(LAYER_THEN, 'ironWork', xm, ym, zm, 0.03, 0.03, segLen + 0.03, {
        rot: [Math.atan2(y0 - y1, Math.hypot(x1 - x0, z1 - z0)), yawLine, 0],
        castShadow: false,
        receiveShadow: false,
      });

      // Festive triangular/diamond pennant hanging below the cord.
      const matKey = pennantMats[(i + l) % pennantMats.length];
      batcher.addBox(LAYER_THEN, matKey, xm, ym - 0.24, zm, 0.03, 0.34, 0.34, {
        rot: [Math.PI * 0.25, yawLine, 0],
        castShadow: false,
        receiveShadow: false,
      });
    }
  }

  // =========================================================================
  // 5. SHIFT-CORRECT FLANK ROUTE:
  //    SOLID THEN MARKET COURTYARD WALL (x = 2.85..4.35, z = 5.2..9.4)
  //    vs OPEN NOW AUTHORITY SERVICE PASSAGE (bypasses defended chokepoint!)
  // =========================================================================
  // THEN: Solid 1.5 m thick sandstone courtyard wall + bolted timber gate sealing South sidewalk.
  addThenSolid(
    'sandstone',
    3.6,
    1.9,
    7.3,
    1.5,
    3.8,
    4.2,
    { id: 'then-s3-flank-wall', tag: 'wall' },
    { bevel: 0.05, boxUvScale: 0.38 }
  );
  // Stone coping cap, timber courtyard gate recess, iron strap fittings, and trailing ivy on both faces.
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 3.6, 3.88, 7.3, 1.72, 0.22, 4.35, { bevel: 0.03 });
  batcher.addBox(LAYER_THEN, 'warmWood', 2.83, 1.38, 7.3, 0.14, 2.48, 2.2, { bevel: 0.02 });
  batcher.addBox(LAYER_THEN, 'warmWood', 4.37, 1.38, 7.3, 0.14, 2.48, 2.2, { bevel: 0.02 });
  for (const hy of [0.78, 1.45, 2.12]) {
    batcher.addBox(LAYER_THEN, 'ironWork', 2.75, hy, 7.3, 0.05, 0.09, 2.1, { castShadow: false });
    batcher.addBox(LAYER_THEN, 'ironWork', 4.45, hy, 7.3, 0.05, 0.09, 2.1, { castShadow: false });
  }
  for (let iv = 0; iv < 6; iv++) {
    const sc = 0.65 + rand() * 0.28;
    marketFoliage.push({
      x: 2.78 + (iv % 2) * 1.64,
      y: 3.35 + rand() * 0.55,
      z: 5.8 + (iv / 5) * 3.0,
      rx: (rand() - 0.5) * 0.35,
      ry: rand() * Math.PI * 2,
      rz: (rand() - 0.5) * 0.35,
      sx: sc,
      sy: sc * 0.85,
      sz: sc,
      color: ivyPalette[iv % ivyPalette.length],
    });
  }

  // NOW: Open lit Authority Service Passage right across x = 1.6..5.6, z = 5.6..9.1 (ZERO wall collision!).
  for (const frameX of [1.8, 3.6, 5.4]) {
    // Open steel service ribs along the passage sides (z = 5.42 and z = 9.02) and overhead lintel (y = 3.25).
    batcher.addBox(LAYER_NOW, 'authoritySteel', frameX, 1.72, 5.45, 0.34, 3.12, 0.28, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', frameX, 1.72, 9.02, 0.34, 3.12, 0.28, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'darkSteel', frameX, 3.36, 7.24, 0.42, 0.34, 3.85, { bevel: 0.02 });
  }
  // Overhead steel duct & cold LED strip lighting the NOW flank tunnel clearly.
  batcher.addBox(LAYER_NOW, 'ductMetal', 3.6, 3.62, 7.24, 4.2, 0.34, 0.9, { bevel: 0.03 });
  batcher.addBox(LAYER_NOW, 'tealStatus', 3.6, 3.17, 7.24, 3.6, 0.06, 0.22, { castShadow: false });
  // Safety-yellow floor stripes guiding the player straight through the NOW service passage.
  batcher.addBox(LAYER_NOW, 'safetyYellow', 3.6, 0.168, 6.25, 4.4, 0.016, 0.14, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.9,
  });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 3.6, 0.168, 8.25, 4.4, 0.016, 0.14, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.9,
  });
  // Stencilled Service Passage overhead sign facing West (-X) at passage entrance.
  addSignPlane(LAYER_NOW, 'noticeServicePassage', 2.4, 1.05, [1.56, 3.42, 7.24], -Math.PI * 0.5);

  // =========================================================================
  // 6. SHIFT-CORRECT EXIT GATE -> SCRUBBER HALLS ENTRANCE (Checkpoint 3):
  //    SOLID THEN IRON HARBOUR GATE (x = 17.9..19.5, z = -2.2..+3.0)
  //    vs OPEN NOW BLAST PORTAL + ENCLOSED SCRUBBER VESTIBULE (x = 18.8..25.8)
  // =========================================================================
  // THEN: Heavy locked wrought-iron Harbour Market Gate (100% solid in collisionThen).
  addThenSolid(
    'ironWork',
    18.7,
    2.1,
    0.4,
    1.6,
    4.2,
    5.2,
    { id: 'then-s3-scrubber-gate', tag: 'wall' },
    { castShadow: false, receiveShadow: false }
  );
  // Twin sandstone gate piers flanking the iron harbour gate in THEN.
  for (const gz of [-2.25, 3.05]) {
    batcher.addBox(LAYER_THEN, 'sandstone', 18.4, 2.05, gz, 1.25, 4.1, 1.12, {
      bevel: 0.05,
      boxUvScale: 0.4,
    });
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', 18.4, 4.2, gz, 1.44, 0.24, 1.3, { bevel: 0.04 });
    batcher.addBox(LAYER_THEN, 'thenLampGlow', 18.4, 4.48, gz, 0.34, 0.34, 0.34, { castShadow: false });
  }
  // Warm lamp bar under the arch header: the gate is the goal, so it reads lit from across the plaza.
  batcher.addBox(LAYER_THEN, 'thenLampGlow', 17.82, 3.74, 0.4, 0.1, 0.1, 4.2, { castShadow: false });
  // Ornate locked iron pickets, crossbars, and stone arch header on the West face (x = 17.85) so it reads unmistakably as a closed gate.
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 18.4, 4.02, 0.4, 1.05, 0.46, 5.5, { bevel: 0.04 });
  for (let pz = -1.6; pz <= 2.45; pz += 0.45) {
    batcher.addBox(LAYER_THEN, 'ironWork', 17.88, 1.85, pz, 0.09, 3.55, 0.09, {});
  }
  for (const ry of [0.55, 1.75, 3.15]) {
    batcher.addBox(LAYER_THEN, 'ironWork', 17.88, ry, 0.4, 0.14, 0.12, 4.5, {});
  }
  batcher.addBox(LAYER_THEN, 'warmWood', 17.80, 1.62, 0.4, 0.12, 0.18, 2.6, { bevel: 0.02 });

  // THEN: the vestibule footprint is unreachable harbour edge, so a shift from inside it is denied
  // (invisible: it lies beyond the seawall, outside anything the player can see).
  collisionThen.addFromCenterSize(23.0, 1.5, 0.4, 7.6, 3.0, 8.4, { id: 'then-s3-vestibule-denial', tag: 'bound' });

  // NOW: Enclosed Scrubber Halls Entrance Vestibule (x = 18.8..25.8, z = -3.4..+4.2, y = 0..4.3).
  addNowSolid(
    'asphalt',
    22.4,
    -0.25,
    0.4,
    7.8,
    0.5,
    8.4,
    { id: 'now-s3-scrubber-floor', tag: 'floor' },
    { castShadow: false, receiveShadow: true, boxUvScale: 0.3 }
  );
  addNowSolid(
    'nowConcreteDark',
    22.4,
    4.55,
    0.4,
    7.8,
    0.5,
    8.4,
    { id: 'now-s3-scrubber-ceiling', tag: 'ceiling' },
    { castShadow: false, receiveShadow: true, boxUvScale: 0.28 }
  );
  addNowSolid(
    'nowConcrete',
    22.4,
    2.2,
    -3.65,
    7.6,
    4.4,
    0.5,
    { id: 'now-s3-scrubber-wall-n', tag: 'wall' },
    { bevel: 0.04, boxUvScale: 0.3 }
  );
  addNowSolid(
    'nowConcrete',
    22.4,
    2.2,
    4.45,
    7.6,
    4.4,
    0.5,
    { id: 'now-s3-scrubber-wall-s', tag: 'wall' },
    { bevel: 0.04, boxUvScale: 0.3 }
  );
  // Far East continuation bulkhead (sealed for S3, ready for S4 Scrubber Halls to open next PR).
  addNowSolid(
    'nowConcrete',
    26.0,
    2.2,
    0.4,
    0.6,
    4.4,
    8.6,
    { id: 'now-s3-scrubber-end-wall', tag: 'bulkhead' },
    { bevel: 0.05, boxUvScale: 0.3 }
  );
  batcher.addBox(LAYER_NOW, 'authoritySteel', 25.62, 1.9, 0.4, 0.24, 3.6, 4.2, { bevel: 0.03 });
  batcher.addBox(LAYER_NOW, 'darkSteel', 25.48, 1.9, 0.4, 0.12, 3.6, 0.18, {});
  batcher.addBox(LAYER_NOW, 'safetyYellow', 25.56, 0.16, 0.4, 0.28, 0.22, 4.4, {
    castShadow: false,
    boxUvScale: 0.9,
  });

  // Interior scrubber vestibule ribs, overhead intake ducts, lighting strips, and floor guides.
  for (const rx of [20.6, 23.4]) {
    batcher.addBox(LAYER_NOW, 'nowConcreteDark', rx, 2.2, -3.28, 0.48, 4.4, 0.34, { bevel: 0.03 });
    batcher.addBox(LAYER_NOW, 'nowConcreteDark', rx, 2.2, 4.08, 0.48, 4.4, 0.34, { bevel: 0.03 });
    batcher.addBox(LAYER_NOW, 'darkSteel', rx, 4.14, 0.4, 0.42, 0.34, 7.6, {});
  }
  // Twin overhead cylindrical scrubber intake pipes running down the vestibule.
  for (const dz of [-1.5, 2.3]) {
    batcher.addCylinder(LAYER_NOW, 'ductMetal', 22.3, 3.62, dz, 0.44, 0.44, 6.8, 10, {
      rot: [0, 0, Math.PI * 0.5],
      boxUvScale: 0.5,
    });
  }
  // Bright cold LED + teal strips guiding the player through the open NOW east blast doorway.
  batcher.addBox(LAYER_NOW, 'coldLedEmissive', 21.8, 4.22, 0.4, 4.4, 0.08, 0.38, { castShadow: false });
  batcher.addBox(LAYER_NOW, 'tealStatus', 17.56, 4.38, 0.4, 0.18, 0.12, 4.3, { castShadow: false });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 21.8, 0.016, -1.55, 6.8, 0.032, 0.18, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.9,
  });
  batcher.addBox(LAYER_NOW, 'safetyYellow', 21.8, 0.016, 2.35, 6.8, 0.032, 0.18, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.9,
  });
  // Stencilled Scrubber Halls sign above the NOW East blast portal & on far end wall.
  addSignPlane(LAYER_NOW, 'noticeServicePassage', 3.4, 1.45, [17.48, 5.2, 0.4], -Math.PI * 0.5);
  addSignPlane(LAYER_NOW, 'noticeServicePassage', 3.0, 1.3, [25.44, 2.55, 0.4], -Math.PI * 0.5);

  // Add all market flowers, ivy, and balcony greenery into Merrow's single instanced foliage mesh.
  addFoliageInstances(marketFoliage);

  // =========================================================================
  // 7. PRE-WARMABLE NOW EXIT GUIDANCE CHEVRON (shown only when market is clear)
  // =========================================================================
  const exitMarkerMat = registerMaterial(
    'nowScrubberExitGuide',
    new THREE.MeshStandardMaterial({
      color: '#9ef5f0',
      emissive: new THREE.Color('#46d8d2'),
      emissiveIntensity: 1.9,
      roughness: 0.25,
      metalness: 0.12,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  );
  const exitMarkerGeom = createScrubberExitChevronGeometry();
  const exitMarkerMesh = new THREE.Mesh(exitMarkerGeom, exitMarkerMat);
  exitMarkerMesh.name = 'sealing-s3-exit-marker';
  exitMarkerMesh.layers.set(LAYER_NOW);
  exitMarkerMesh.castShadow = false;
  exitMarkerMesh.receiveShadow = false;
  exitMarkerMesh.renderOrder = 8;
  const EXIT_BASE_X = 18.4;
  const EXIT_BASE_Y = 0.20;
  exitMarkerMesh.position.set(EXIT_BASE_X, EXIT_BASE_Y, 0.4);
  exitMarkerMesh.visible = false;
  root.add(exitMarkerMesh);

  let exitGuideActive = false;
  let exitGuideElapsed = 0;
  let warmupVisible = false;

  function setExitGuideVisible(visible) {
    exitGuideActive = Boolean(visible);
    exitGuideElapsed = 0;
    if (!warmupVisible) {
      exitMarkerMesh.visible = exitGuideActive;
      exitMarkerMat.opacity = exitGuideActive ? 0.82 : 0.0;
    }
    return exitGuideActive;
  }

  function setWarmupVisible(visible) {
    warmupVisible = Boolean(visible);
    if (warmupVisible) {
      exitMarkerMesh.position.set(EXIT_BASE_X, EXIT_BASE_Y, 0.4);
      exitMarkerMat.opacity = 0.5;
      exitMarkerMesh.visible = true;
    } else {
      exitMarkerMesh.visible = exitGuideActive;
      exitMarkerMat.opacity = exitGuideActive ? 0.82 : 0.0;
    }
  }

  function tick(dt) {
    if (!exitGuideActive || warmupVisible) return;
    if (dt > 0) exitGuideElapsed += dt;
    const pulse = 0.7 + 0.3 * Math.sin(exitGuideElapsed * 4.2);
    exitMarkerMat.opacity = 0.84 * pulse;
    const drift = ((exitGuideElapsed * 0.65) % 1.0) * 0.45;
    exitMarkerMesh.position.x = EXIT_BASE_X + drift;
    exitMarkerMesh.position.y = EXIT_BASE_Y + Math.sin(exitGuideElapsed * 2.6) * 0.035;
  }

  function dispose() {
    root.remove(exitMarkerMesh);
    exitMarkerGeom.dispose();
  }

  return {
    id: 'sealing-s3',
    bounds: S3_BOUNDS,
    spawns: S3_SPAWNS,
    triggers: S3_TRIGGERS,
    exitMarkerMesh,
    get exitGuideActive() {
      return exitGuideActive;
    },
    get foliageCount() {
      return marketFoliage.length;
    },
    setExitGuideVisible,
    setWarmupVisible,
    tick,
    dispose,
  };
}
