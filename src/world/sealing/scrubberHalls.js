import * as THREE from 'three';
import { createScrubberFans, createSteamVents } from './scrubberFx.js';

// Spatial anchors, triggers, spawns and enemy specs for The Sealing, Section 4 (NOW scrubber halls).
// The halls continue east from the S3 scrubber vestibule: x = 26.3 to 53.2, z = -3.4 to 4.2.
// Hall A (x 26.3..38.0) holds the intake fans and a sentry. A locked blast door wall closes it at
// x = 38.0..38.6. In THEN that wall is a rusted grating with an overgrown service gap beside it,
// so the player shifts to THEN, walks round through the gap, and shifts back into hall B.
export const S4_BOUNDS = Object.freeze({
  minX: 26.3,
  maxX: 53.2,
  minZ: -3.4,
  maxZ: 4.2,
  ceilingY: 4.3,
  zoneCutoffX: 26.3,
  doorWallMinX: 38.0,
  doorWallMaxX: 38.6,
  exitWallMinX: 50.0,
  exitWallMaxX: 50.6,
});

const FACE_EAST = -Math.PI * 0.5;
const FACE_WEST = Math.PI * 0.5;

export const S4_SPAWNS = Object.freeze({
  // Just inside hall A.
  hallStart: Object.freeze({ x: 28.4, y: 0.0, z: 0.4, yaw: FACE_EAST, pitch: 0.0 }),
  // In front of the locked door once hall A is clear (checkpoint).
  doorApproach: Object.freeze({ x: 36.0, y: 0.0, z: 0.4, yaw: FACE_EAST, pitch: 0.0 }),
  // THEN service gap lane (open in THEN, solid concrete in NOW).
  gapApproach: Object.freeze({ x: 36.4, y: 0.0, z: 3.4, yaw: FACE_EAST, pitch: 0.0 }),
  gapMid: Object.freeze({ x: 38.3, y: 0.0, z: 3.4, yaw: FACE_EAST, pitch: 0.0 }),
  // Middle of the locked door (grating in THEN, blast door in NOW): solid in both timelines.
  doorMid: Object.freeze({ x: 38.3, y: 0.0, z: 0.4, yaw: FACE_EAST, pitch: 0.0 }),
  // Landing just past the door in hall B (checkpoint after the puzzle).
  hallBStart: Object.freeze({ x: 39.8, y: 0.0, z: 3.2, yaw: FACE_EAST, pitch: 0.0 }),
  exitApproach: Object.freeze({ x: 44.6, y: 0.0, z: 0.2, yaw: FACE_EAST, pitch: 0.0 }),
  // Checkpoint 4: on the exit apron, looking out toward the tram yard.
  tramYard: Object.freeze({ x: 51.9, y: 0.0, z: 0.6, yaw: FACE_EAST, pitch: 0.0 }),
  // 1280x720 hero framing: fan wall, steam, hazard stripes, door and sentry.
  screenshotVantage: Object.freeze({ x: 28.2, y: 0.0, z: 1.7, yaw: -1.2, pitch: 0.06 }),
});

export const S4_TRIGGERS = Object.freeze({
  hallEngageX: 29.0,
  doorPassX: 39.2,
  exitX: 51.8,
});

const SENTRY_BASE = Object.freeze({ variant: 'turret', stationary: true, timeline: 1, y: 0.0 });

// Hall A: two salvage crew plus one sentry covering the approach.
export const S4_HALL_A_ENEMY_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s4-salvage-1',
    timeline: 1,
    x: 35.2,
    y: 0.0,
    z: -1.9,
    yaw: FACE_WEST,
    bounds: Object.freeze({ minX: 31.0, maxX: 37.0, minZ: -3.0, maxZ: 3.9 }),
    patrol: [
      { x: 35.2, z: -1.9 },
      { x: 34.0, z: -0.4 },
    ],
  }),
  Object.freeze({
    id: 'sealing-s4-salvage-2',
    timeline: 1,
    x: 35.6,
    y: 0.0,
    z: 1.9,
    yaw: FACE_WEST,
    bounds: Object.freeze({ minX: 31.0, maxX: 37.0, minZ: -3.0, maxZ: 3.9 }),
    patrol: [
      { x: 35.6, z: 1.9 },
      { x: 36.2, z: 0.6 },
    ],
  }),
  Object.freeze({ ...SENTRY_BASE, id: 'sealing-s4-turret-1', x: 37.1, z: 3.3, yaw: FACE_WEST }),
]);

// Hall B: two more salvage crew and a sentry guarding the exit.
export const S4_HALL_B_ENEMY_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s4-salvage-3',
    timeline: 1,
    x: 46.8,
    y: 0.0,
    z: -0.6,
    yaw: FACE_WEST,
    bounds: Object.freeze({ minX: 43.0, maxX: 49.4, minZ: -1.8, maxZ: 2.9 }),
    patrol: [
      { x: 46.8, z: -0.6 },
      { x: 45.4, z: 0.4 },
    ],
  }),
  Object.freeze({
    id: 'sealing-s4-salvage-4',
    timeline: 1,
    x: 47.9,
    y: 0.0,
    z: 1.2,
    yaw: FACE_WEST,
    bounds: Object.freeze({ minX: 43.0, maxX: 49.4, minZ: -1.8, maxZ: 2.9 }),
    patrol: [{ x: 47.9, z: 1.2 }],
  }),
  Object.freeze({ ...SENTRY_BASE, id: 'sealing-s4-turret-2', x: 49.2, z: 2.9, yaw: FACE_WEST }),
]);

export const S4_COVER_POINTS = Object.freeze([
  Object.freeze({ id: 'now-s4-cov-a1', timeline: 1, x: 32.1, y: 0.0, z: 1.2 }),
  Object.freeze({ id: 'now-s4-cov-a2', timeline: 1, x: 35.0, y: 0.0, z: -1.3 }),
  Object.freeze({ id: 'now-s4-cov-a3', timeline: 1, x: 34.2, y: 0.0, z: 3.0 }),
  Object.freeze({ id: 'now-s4-cov-b1', timeline: 1, x: 44.4, y: 0.0, z: -0.8 }),
  Object.freeze({ id: 'now-s4-cov-b2', timeline: 1, x: 47.6, y: 0.0, z: 1.6 }),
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

/** Stencilled warning plate for the locked blast door or the tram yard exit. */
function createPlateTexture({ header, headerColor, line1, line2, accent }) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#252e36';
  ctx.fillRect(0, 0, 768, 384);
  ctx.fillStyle = headerColor;
  ctx.fillRect(20, 20, 728, 84);
  ctx.strokeStyle = '#b4c6d1';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 732, 348);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#15191d';
  ctx.font = '900 44px "Arial Black", Impact, sans-serif';
  ctx.fillText(header, 384, 63);
  ctx.fillStyle = '#e6eef2';
  ctx.font = '900 54px "Arial Black", Impact, sans-serif';
  ctx.fillText(line1, 384, 180);
  ctx.fillStyle = accent;
  ctx.fillRect(92, 232, 584, 6);
  ctx.fillStyle = '#a8d5e5';
  ctx.font = '700 32px "Trebuchet MS", sans-serif';
  ctx.fillText(line2, 384, 298);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Modular levelMerrow extension builder for The Sealing, Section 4:
 * - NOW (2650): two tight industrial halls with rotating fan rotors (one instanced draw call),
 *   pooled steam vents, hazard stripes, cold LED strips, low sodium cages, tank banks, cover,
 *   a locked blast door wall mid-way and an exit onto the tram yard apron.
 * - THEN (2411): the same footprint as an overgrown ruined yard. The locked door is a rusted
 *   grating (solid), but an ivy-choked service gap beside it is open, which is the way round.
 * Everything static merges into levelMerrow's GeometryBatcher buckets, so the only new draw
 * calls are the fan rotors, the steam, and the two new sign planes.
 */
export function buildScrubberHallsSection(ctx) {
  const {
    root,
    batcher,
    materials,
    addSignPlane,
    addNowSolid,
    addThenSolid,
    collisionNow,
    collisionThen,
    addFoliageInstances,
    addCoverPoints,
    registerSignMaterial,
    registerTexture,
    LAYER_THEN,
    LAYER_NOW,
  } = ctx;

  addCoverPoints(S4_COVER_POINTS);
  const rand = mulberry32(26500404);

  const lockedTex = registerTexture(
    createPlateTexture({
      header: 'SECTOR 04  ·  SEALED',
      headerColor: '#b81818',
      line1: 'DOOR LOCKED',
      line2: 'AUTHORITY OVERRIDE ONLY',
      accent: '#ff3d3d',
    })
  );
  registerSignMaterial(
    'noticeScrubberLocked',
    new THREE.MeshStandardMaterial({ map: lockedTex, roughness: 0.58, metalness: 0.12 })
  );
  const exitTex = registerTexture(
    createPlateTexture({
      header: 'EXHAUST HALL  ·  EXIT',
      headerColor: '#cfa028',
      line1: 'TRAM YARD',
      line2: 'MIND THE LIVE RAIL',
      accent: '#46d8d2',
    })
  );
  registerSignMaterial(
    'noticeScrubberExit',
    new THREE.MeshStandardMaterial({ map: exitTex, roughness: 0.58, metalness: 0.12 })
  );

  const floorOpts = { castShadow: false, receiveShadow: true, boxUvScale: 0.3 };
  const ceilOpts = { castShadow: false, receiveShadow: true, boxUvScale: 0.28 };
  const wallOpts = { bevel: 0.04, boxUvScale: 0.3 };
  const glowOpts = { castShadow: false, receiveShadow: false };

  // Diagonal hazard stripes over a dark floor band: [x0, x1] by [z0, z1].
  function addHazardFloor(x0, x1, z0, z1) {
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    batcher.addBox(LAYER_NOW, 'darkSteel', cx, 0.01, cz, x1 - x0, 0.02, z1 - z0, floorOpts);
    const barW = 0.2;
    for (let z = z0 + barW; z < z1; z += barW * 2.2) {
      batcher.addBox(LAYER_NOW, 'safetyYellow', cx, 0.021, z, (x1 - x0) * 1.25, 0.012, barW, {
        ...floorOpts,
        rot: [0, 0.62, 0],
        boxUvScale: 0.9,
      });
    }
  }

  // =========================================================================
  // 1. NOW SHELL: floor, ceiling, side walls, door wall, exit wall, yard seal
  // =========================================================================
  addNowSolid('asphalt', 39.8, -0.25, 0.4, 27.0, 0.5, 8.6, { id: 'now-s4-floor', tag: 'floor' }, floorOpts);
  addNowSolid('nowConcreteDark', 40.05, 4.55, 0.4, 27.5, 0.5, 8.6, { id: 'now-s4-ceiling', tag: 'ceiling' }, ceilOpts);
  addNowSolid('nowConcrete', 40.05, 2.4, -3.65, 27.5, 4.8, 0.5, { id: 'now-s4-wall-n', tag: 'wall' }, wallOpts);
  addNowSolid('nowConcrete', 40.05, 2.4, 4.45, 27.5, 4.8, 0.5, { id: 'now-s4-wall-s', tag: 'wall' }, wallOpts);
  // Yard seal: stays closed until the tram yard section opens it.
  addNowSolid('nowConcrete', 53.5, 2.4, 0.4, 0.6, 4.8, 8.6, { id: 'now-s4-yard-seal', tag: 'bulkhead' }, wallOpts);

  // Locked blast door wall (solid across the full width in NOW).
  addNowSolid('nowConcrete', 38.3, 2.4, 0.4, 0.6, 4.8, 8.6, { id: 'now-s4-locked-door-wall', tag: 'bulkhead' }, wallOpts);

  // Exit wall with a doorway (z = -0.8..2.0, y < 3.0).
  addNowSolid('nowConcrete', 50.3, 2.4, -2.35, 0.6, 4.8, 3.1, { id: 'now-s4-exit-wall-n', tag: 'wall' }, wallOpts);
  addNowSolid('nowConcrete', 50.3, 2.4, 3.35, 0.6, 4.8, 2.7, { id: 'now-s4-exit-wall-s', tag: 'wall' }, wallOpts);
  addNowSolid('nowConcrete', 50.3, 3.9, 0.6, 0.6, 1.8, 2.8, { id: 'now-s4-exit-lintel', tag: 'wall' }, wallOpts);

  // Structural ribs, lower dado bands and overhead duct runs for a tight industrial rhythm.
  for (let rx = 28.6; rx <= 52.0; rx += 3.2) {
    if (Math.abs(rx - 38.3) < 1.0 || Math.abs(rx - 50.3) < 1.0) continue;
    // North ribs stop short of hall A, where the fan bays occupy the wall.
    if (rx > 40) batcher.addBox(LAYER_NOW, 'nowConcreteDark', rx, 2.1, -3.28, 0.46, 4.2, 0.3, { bevel: 0.03 });
    batcher.addBox(LAYER_NOW, 'nowConcreteDark', rx, 2.1, 4.08, 0.46, 4.2, 0.3, { bevel: 0.03 });
    batcher.addBox(LAYER_NOW, 'darkSteel', rx, 4.12, 0.4, 0.3, 0.3, 7.6, { castShadow: false });
  }
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 40.05, 0.45, -3.32, 27.2, 0.9, 0.08, floorOpts);
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 40.05, 0.45, 4.12, 27.2, 0.9, 0.08, floorOpts);
  for (const dz of [-2.3, 3.2]) {
    batcher.addBox(LAYER_NOW, 'ductMetal', 32.1, 3.78, dz, 11.4, 0.5, 0.5, { castShadow: false, boxUvScale: 0.5 });
    batcher.addBox(LAYER_NOW, 'ductMetal', 44.4, 3.78, dz, 11.8, 0.5, 0.5, { castShadow: false, boxUvScale: 0.5 });
  }

  // =========================================================================
  // 2. HALL A: fan wall, cover, sentry post, steam vents, sodium cage, hazard stripes
  // =========================================================================
  const fanXs = [29.4, 32.8, 36.2];
  const fans = [];
  for (const fx of fanXs) {
    // Recessed fan bay in the north wall: dark box, square shroud and duct collar.
    batcher.addBox(LAYER_NOW, 'darkSteel', fx, 2.45, -3.36, 2.5, 2.5, 0.1, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', fx, 3.74, -3.2, 2.7, 0.14, 0.3, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', fx, 1.16, -3.2, 2.7, 0.14, 0.3, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', fx - 1.28, 2.45, -3.2, 0.14, 2.6, 0.3, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', fx + 1.28, 2.45, -3.2, 0.14, 2.6, 0.3, { bevel: 0.02 });
    // Guard grille: three thin crossbars in front of the rotor.
    for (const gy of [1.75, 2.45, 3.15]) {
      batcher.addBox(LAYER_NOW, 'darkSteel', fx, gy, -3.0, 2.4, 0.05, 0.05, { castShadow: false });
    }
    batcher.addBox(LAYER_NOW, 'darkSteel', fx, 2.45, -3.0, 0.05, 2.5, 0.05, { castShadow: false });
    fans.push({ x: fx, y: 2.45, z: -3.28, radius: 1.0, rot: [0, 0, 0], speed: fx === 32.8 ? -3.4 : 4.2 });
    // Hazard floor band under each fan bay.
    addHazardFloor(fx - 1.2, fx + 1.2, -3.3, -2.7);
  }

  // Cover blocks with yellow edge caps.
  const coverBlocks = [
    { id: 'now-s4-cover-a1', x: 30.8, z: 1.2, w: 1.5, d: 1.0 },
    { id: 'now-s4-cover-a2', x: 33.8, z: -1.3, w: 1.3, d: 1.0 },
    { id: 'now-s4-cover-a3', x: 33.2, z: 3.0, w: 1.6, d: 0.9 },
    { id: 'now-s4-cover-b1', x: 43.0, z: -0.8, w: 1.4, d: 1.0 },
    { id: 'now-s4-cover-b2', x: 46.2, z: 1.6, w: 1.4, d: 1.0 },
  ];
  for (const c of coverBlocks) {
    addNowSolid('authoritySteel', c.x, 0.5, c.z, c.w, 1.0, c.d, { id: c.id, tag: 'cover' }, { bevel: 0.025, boxUvScale: 0.55 });
    batcher.addBox(LAYER_NOW, 'safetyYellow', c.x, 1.02, c.z, c.w + 0.04, 0.06, c.d + 0.04, { castShadow: false, boxUvScale: 0.9 });
  }

  // Door wall approach: hazard band across the full width at the foot of the locked door.
  addHazardFloor(36.6, 37.9, -3.3, 4.1);

  // Locked blast door in the west face (x = 38.0): armoured leaf, frame, lock bar, red lights.
  batcher.addBox(LAYER_NOW, 'darkSteel', 37.93, 1.55, 0.4, 0.14, 3.1, 3.1, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'authoritySteel', 37.88, 1.5, 0.4, 0.12, 2.8, 2.6, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'darkSteel', 37.8, 1.4, 0.4, 0.14, 0.2, 2.7, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'darkSteel', 37.84, 1.5, 0.4, 0.12, 2.8, 0.14, {});
  batcher.addBox(LAYER_NOW, 'redStatusEmissive', 37.82, 3.28, 0.4, 0.1, 0.12, 1.8, glowOpts);
  batcher.addBox(LAYER_NOW, 'redStatusEmissive', 37.82, 1.5, -1.25, 0.08, 1.4, 0.08, glowOpts);
  batcher.addBox(LAYER_NOW, 'redStatusEmissive', 37.82, 1.5, 2.05, 0.08, 1.4, 0.08, glowOpts);
  addSignPlane(LAYER_NOW, 'noticeScrubberLocked', 1.5, 0.75, [37.74, 2.3, 0.4], -Math.PI * 0.5);
  // Back of the door seen from hall B: dead panel with a single teal status strip.
  batcher.addBox(LAYER_NOW, 'darkSteel', 38.68, 1.5, 0.4, 0.1, 2.9, 3.0, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'tealStatus', 38.74, 3.0, 0.4, 0.06, 0.1, 2.4, glowOpts);

  // Floor grate vent plates (steam sources).
  const ventSpots = [
    { x: 29.6, z: 3.0 },
    { x: 30.9, z: -1.6 },
    { x: 41.0, z: -1.0 },
    { x: 48.4, z: -1.2 },
  ];
  for (const v of ventSpots) {
    batcher.addBox(LAYER_NOW, 'safetyYellow', v.x, 0.02, v.z, 1.3, 0.04, 0.9, { castShadow: false, boxUvScale: 0.9 });
    batcher.addBox(LAYER_NOW, 'darkSteel', v.x, 0.045, v.z, 1.1, 0.04, 0.7, { castShadow: false });
    for (let g = -0.4; g <= 0.41; g += 0.2) {
      batcher.addBox(LAYER_NOW, 'ductMetal', v.x + g, 0.07, v.z, 0.05, 0.03, 0.66, { castShadow: false });
    }
  }

  // Low sodium cages hanging on chains, plus cold LED strips on the ceiling.
  for (const sx of [31.8, 43.0]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', sx, 3.2, 0.4, 0.06, 1.8, 0.06, { castShadow: false });
    batcher.addBox(LAYER_NOW, 'darkSteel', sx, 2.28, 0.4, 0.8, 0.14, 0.5, { bevel: 0.02, castShadow: false });
    batcher.addBox(LAYER_NOW, 'sodiumEmissive', sx, 2.16, 0.4, 0.62, 0.1, 0.36, glowOpts);
  }
  for (const lx of [28.0, 36.4, 46.2, 48.8]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', lx, 4.2, 0.4, 1.7, 0.1, 0.34, { castShadow: false });
    batcher.addBox(LAYER_NOW, 'coldLedEmissive', lx, 4.13, 0.4, 1.5, 0.05, 0.18, glowOpts);
  }

  // =========================================================================
  // 3. HALL B: tank banks, ceiling fans, cover, exit doorway and tram yard apron
  // =========================================================================
  // North bank (full height collision) and south bank, each with visible scrubber tanks.
  collisionNow.addFromCenterSize(45.6, 1.8, -2.65, 6.0, 3.6, 1.5, { id: 'now-s4-tank-bank-n', tag: 'wall' });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 45.6, 0.25, -2.65, 6.0, 0.5, 1.5, { bevel: 0.03 });
  for (const tx of [43.4, 44.9, 46.4, 47.9]) {
    batcher.addCylinder(LAYER_NOW, 'ductMetal', tx, 1.8, -2.65, 0.7, 0.7, 3.2, 14, { boxUvScale: 0.45 });
    batcher.addCylinder(LAYER_NOW, 'darkSteel', tx, 1.0, -2.65, 0.74, 0.74, 0.12, 14, { castShadow: false });
    batcher.addCylinder(LAYER_NOW, 'darkSteel', tx, 2.6, -2.65, 0.74, 0.74, 0.12, 14, { castShadow: false });
  }
  collisionNow.addFromCenterSize(45.6, 1.8, 3.6, 4.2, 3.6, 1.2, { id: 'now-s4-tank-bank-s', tag: 'wall' });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', 45.6, 0.25, 3.6, 4.2, 0.5, 1.2, { bevel: 0.03 });
  for (const tx of [44.2, 45.6, 47.0]) {
    batcher.addCylinder(LAYER_NOW, 'ductMetal', tx, 1.8, 3.6, 0.58, 0.58, 3.2, 14, { boxUvScale: 0.45 });
    batcher.addCylinder(LAYER_NOW, 'darkSteel', tx, 1.2, 3.6, 0.62, 0.62, 0.12, 14, { castShadow: false });
    batcher.addCylinder(LAYER_NOW, 'darkSteel', tx, 2.5, 3.6, 0.62, 0.62, 0.12, 14, { castShadow: false });
  }
  // Tank header pipes feeding the ceiling duct.
  for (const dz of [-2.65, 3.6]) {
    batcher.addBox(LAYER_NOW, 'ductMetal', 45.6, 3.55, dz, 6.2, 0.26, 0.26, { castShadow: false, boxUvScale: 0.5 });
  }

  // Ceiling fans (rotor axis points down): square recess, ring and spokes.
  for (const fx of [43.8, 47.6]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', fx, 4.22, 0.4, 3.0, 0.1, 3.0, { bevel: 0.02, castShadow: false });
    batcher.addBox(LAYER_NOW, 'authoritySteel', fx, 4.1, 0.4 - 1.5, 3.1, 0.14, 0.16, { castShadow: false });
    batcher.addBox(LAYER_NOW, 'authoritySteel', fx, 4.1, 0.4 + 1.5, 3.1, 0.14, 0.16, { castShadow: false });
    batcher.addBox(LAYER_NOW, 'authoritySteel', fx - 1.5, 4.1, 0.4, 0.16, 0.14, 3.0, { castShadow: false });
    batcher.addBox(LAYER_NOW, 'authoritySteel', fx + 1.5, 4.1, 0.4, 0.16, 0.14, 3.0, { castShadow: false });
    fans.push({ x: fx, y: 4.14, z: 0.4, radius: 1.3, rot: [Math.PI * 0.5, 0, 0], speed: fx === 43.8 ? 3.0 : -3.6 });
  }

  // Exit doorway frame, teal guide strips and the tram yard apron.
  batcher.addBox(LAYER_NOW, 'darkSteel', 50.3, 1.5, -0.86, 0.7, 3.0, 0.16, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'darkSteel', 50.3, 1.5, 2.06, 0.7, 3.0, 0.16, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'tealStatus', 50.3, 3.08, 0.6, 0.5, 0.08, 2.9, glowOpts);
  addHazardFloor(49.5, 50.0, -0.7, 1.9);
  addHazardFloor(50.6, 51.1, -0.7, 1.9);
  batcher.addBox(LAYER_NOW, 'tealStatus', 51.9, 0.016, 0.6, 2.0, 0.02, 0.1, glowOpts);
  for (const cz of [-0.3, 1.5]) {
    batcher.addBox(LAYER_NOW, 'tealStatus', 52.0, 0.016, cz, 1.6, 0.02, 0.08, glowOpts);
  }
  batcher.addBox(LAYER_NOW, 'coldLedEmissive', 52.0, 4.13, 0.4, 2.2, 0.05, 0.18, glowOpts);
  addSignPlane(LAYER_NOW, 'noticeScrubberExit', 2.6, 1.3, [53.14, 2.4, 0.4], -Math.PI * 0.5);
  addSignPlane(LAYER_NOW, 'noticeScrubberExit', 1.6, 0.8, [49.9, 3.5, -2.0], -Math.PI * 0.5);

  // =========================================================================
  // 4. THEN: the same footprint as an overgrown ruined yard
  // =========================================================================
  const thenFloorOpts = { castShadow: false, receiveShadow: true, boxUvScale: 0.35 };
  addThenSolid('thenGardenLawn', 37.4, -0.25, 0.4, 21.2, 0.5, 9.4, { id: 'then-s4-floor', tag: 'floor' }, thenFloorOpts);
  batcher.addBox(LAYER_THEN, 'harbourCobbles', 37.4, 0.012, 0.4, 20.0, 0.024, 2.2, { castShadow: false, boxUvScale: 0.42 });

  const ruinOpts = { bevel: 0.05, boxUvScale: 0.38 };
  addThenSolid('sandstone', 37.4, 1.8, -3.85, 21.2, 3.6, 0.9, { id: 'then-s4-wall-n', tag: 'wall' }, ruinOpts);
  addThenSolid('sandstone', 37.4, 1.8, 4.65, 21.2, 3.6, 0.9, { id: 'then-s4-wall-s', tag: 'wall' }, ruinOpts);
  addThenSolid('sandstone', 47.5, 1.8, 0.4, 1.0, 3.6, 9.4, { id: 'then-s4-wall-e', tag: 'wall' }, ruinOpts);

  // The door wall: ruined stone, rusted grating over the doorway, and the open service gap.
  addThenSolid('sandstone', 38.3, 1.8, -2.0, 0.6, 3.6, 2.8, { id: 'then-s4-door-wall-n', tag: 'wall' }, ruinOpts);
  addThenSolid('sandstone', 38.3, 1.8, 2.0, 0.6, 3.6, 1.2, { id: 'then-s4-door-wall-mid', tag: 'wall' }, ruinOpts);
  addThenSolid('sandstone', 38.3, 3.4, 3.4, 0.6, 0.8, 1.6, { id: 'then-s4-gap-lintel', tag: 'wall' }, ruinOpts);
  // The locked door in THEN: a rusted grating. Solid, but you can see through the bars.
  collisionThen.addFromCenterSize(38.3, 1.6, 0.4, 0.3, 3.2, 2.0, { id: 'then-s4-grating', tag: 'door' });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 38.3, 3.42, 0.4, 0.72, 0.4, 2.3, { bevel: 0.03 });
  for (let gz = -0.5; gz <= 1.31; gz += 0.2) {
    batcher.addBox(LAYER_THEN, 'ironWork', 38.3, 1.6, gz, 0.07, 3.0, 0.07, { castShadow: false });
  }
  for (const gy of [0.5, 1.6, 2.7]) {
    batcher.addBox(LAYER_THEN, 'ironWork', 38.3, gy, 0.4, 0.1, 0.1, 2.0, { castShadow: false });
  }
  // Ragged wall tops and a toppled capstone around the gap so it reads as a ruin.
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 38.3, 3.7, -2.0, 0.74, 0.22, 2.9, { bevel: 0.03 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 38.3, 3.7, 2.0, 0.74, 0.22, 1.3, { bevel: 0.03 });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', 38.3, 3.84, 3.4, 0.74, 0.22, 1.7, { bevel: 0.03 });

  // Collapsed blocks and rubble kept clear of the walking lanes.
  addThenSolid('sandstone', 31.0, 0.3, -2.1, 1.3, 0.6, 0.9, { id: 'then-s4-rubble-1', tag: 'prop' }, ruinOpts);
  addThenSolid('sandstone', 27.9, 0.25, 2.7, 1.0, 0.5, 0.8, { id: 'then-s4-rubble-2', tag: 'prop' }, ruinOpts);
  addThenSolid('sandstone', 43.5, 0.3, -2.4, 1.4, 0.6, 1.0, { id: 'then-s4-rubble-3', tag: 'prop' }, ruinOpts);
  addThenSolid('sandstone', 45.8, 0.25, 3.4, 1.1, 0.5, 0.9, { id: 'then-s4-rubble-4', tag: 'prop' }, ruinOpts);
  batcher.addBox(LAYER_THEN, 'warmWood', 34.0, 0.18, -0.8, 2.0, 0.12, 0.3, { rot: [0, 0.5, 0.08], castShadow: false });
  batcher.addBox(LAYER_THEN, 'ironWork', 42.0, 0.2, 1.2, 1.6, 0.1, 0.14, { rot: [0, -0.4, 0.1], castShadow: false });

  // Ivy and undergrowth through the single instanced foliage mesh (no extra draw calls).
  const foliage = [];
  const leafPalette = [
    new THREE.Color('#3b7a2f'),
    new THREE.Color('#539c39'),
    new THREE.Color('#70b542'),
    new THREE.Color('#cf8f2a'),
  ];
  const addLeaves = (n, xMin, xMax, yMin, yMax, zMin, zMax, scale) => {
    for (let i = 0; i < n; i++) {
      const sc = scale * (0.7 + rand() * 0.5);
      foliage.push({
        x: xMin + rand() * (xMax - xMin),
        y: yMin + rand() * (yMax - yMin),
        z: zMin + rand() * (zMax - zMin),
        rx: (rand() - 0.5) * 0.4,
        ry: rand() * Math.PI * 2,
        rz: (rand() - 0.5) * 0.4,
        sx: sc,
        sy: sc * 0.82,
        sz: sc,
        color: leafPalette[i % leafPalette.length],
      });
    }
  };
  addLeaves(10, 37.7, 39.0, 0.4, 3.6, 2.6, 4.2, 0.78); // curtain over the service gap
  addLeaves(6, 37.7, 38.9, 0.4, 3.4, -0.6, 1.4, 0.62); // creeping over the grating
  addLeaves(8, 27.4, 36.8, 2.0, 3.5, -3.4, -3.3, 0.8); // north wall ivy, hall A
  addLeaves(8, 39.2, 46.6, 2.0, 3.5, 4.1, 4.2, 0.8); // south wall ivy, hall B
  addLeaves(10, 28.0, 36.5, 0.2, 0.6, -2.8, 3.8, 0.7); // undergrowth, hall A
  addLeaves(8, 39.5, 46.0, 0.2, 0.6, -2.8, 3.8, 0.7); // undergrowth, hall B
  addFoliageInstances(foliage);

  // =========================================================================
  // 5. Animated pieces: fans and steam
  // =========================================================================
  const fanFx = createScrubberFans({ root, layer: LAYER_NOW, material: materials.darkSteel, fans });
  const steamFx = createSteamVents({
    root,
    layer: LAYER_NOW,
    vents: ventSpots.map((v) => ({ x: v.x, y: 0.08, z: v.z })),
  });

  return {
    id: 'sealing-s4',
    bounds: S4_BOUNDS,
    spawns: S4_SPAWNS,
    triggers: S4_TRIGGERS,
    fanCount: fans.length,
    steamParticleCount: steamFx.particleCount,
    tick(dt) {
      fanFx.tick(dt);
      steamFx.tick(dt);
    },
    dispose() {
      fanFx.dispose();
      steamFx.dispose();
    },
  };
}
