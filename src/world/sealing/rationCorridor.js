import * as THREE from 'three';

// Spatial anchors and encounter specs for The Sealing, Section 1 (NOW Ration Corridor).
// Attached directly West of the existing 40 x 30 m Merrow block (x = -46.0 to -20.2, z = -2.2 to +2.2).
export const S1_BOUNDS = Object.freeze({
  minX: -46.0,
  maxX: -20.2,
  minZ: -2.2,
  maxZ: 2.2,
  ceilingY: 3.2,
  zoneCutoffX: -19.5,
});

export const S1_SPAWNS = Object.freeze({
  // Cold open: the player wakes in front of the stasis pod, facing the doorway (start checkpoint).
  entrance: Object.freeze({ x: -50.4, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.0 }),
  // Debug skip spot between the two contacts, one step short of the pallet cover and armor plate.
  push: Object.freeze({ x: -38.4, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.0 }),
  // Cornered between the side door and the sealed bulkhead (checkpoint 1).
  bulkhead: Object.freeze({ x: -23.6, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // 1280x720 screenshot vantage showing corridor depth, LEDs, sodium pool, hatches, curfew sign, and bulkhead.
  screenshotVantage: Object.freeze({ x: -31.8, y: 0.0, z: -0.35, yaw: -1.53, pitch: 0.03 }),
});

export const S1_TRIGGERS = Object.freeze({
  // Running past the first contact this far East counts as breaking through it.
  contactPassX: -33.0,
  // Past the side door: the second group breaches behind the player.
  breachX: -25.6,
  // A player who hangs back in the corridor is flushed out by the same breach after this long.
  breachDelaySeconds: 12.0,
  // At the sealed bulkhead, with nowhere left to go.
  bulkheadReachX: -24.4,
  // West side of the ration pallet, where the crouch hint makes sense.
  coverZone: Object.freeze({ minX: -39.4, maxX: -35.9, minZ: -0.6, maxZ: 2.2 }),
});

// Three steel range plates in the corridor. No longer part of the mission: registered dormant for
// sandbox and test use (targets.setGroupActive('sealing-s1', true)).
export const S1_TARGET_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s1-target-1',
    timeline: 1,
    x: -33.8,
    y: 0.0,
    z: -1.12,
    rotY: -Math.PI * 0.5,
    stayDown: true,
  }),
  Object.freeze({
    id: 'sealing-s1-target-2',
    timeline: 1,
    x: -32.6,
    y: 0.0,
    z: 0.0,
    rotY: -Math.PI * 0.5,
    stayDown: true,
  }),
  Object.freeze({
    id: 'sealing-s1-target-3',
    timeline: 1,
    x: -33.4,
    y: 0.0,
    z: 1.12,
    rotY: -Math.PI * 0.5,
    stayDown: true,
  }),
]);

const S1_ENEMY_BOUNDS = Object.freeze({ minX: -45.4, maxX: -20.8, minZ: -3.9, maxZ: 1.85 });

// First contact: two ASF troopers sweeping the hatches at the far end. They face the South wall
// until the mission alerts them, then storm West at the player.
export const S1_CONTACT_ENEMY_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s1-asf-1',
    variant: 'asf',
    timeline: 1,
    x: -24.6,
    y: 0.0,
    z: -0.9,
    yaw: 0.0,
    bounds: S1_ENEMY_BOUNDS,
    coverInBounds: true,
  }),
  Object.freeze({
    id: 'sealing-s1-asf-2',
    variant: 'asf',
    timeline: 1,
    x: -23.0,
    y: 0.0,
    z: 0.7,
    yaw: 0.0,
    bounds: S1_ENEMY_BOUNDS,
    coverInBounds: true,
  }),
]);

// Final push: two ASF troopers stacked in the North side door alcove, one behind the other, who
// breach behind the player and corner them against the bulkhead.
export const S1_PUSH_ENEMY_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s1-asf-3',
    variant: 'asf',
    timeline: 1,
    x: -29.1,
    y: 0.0,
    z: -2.85,
    yaw: 0.0,
    bounds: S1_ENEMY_BOUNDS,
    coverInBounds: true,
  }),
  Object.freeze({
    id: 'sealing-s1-asf-4',
    variant: 'asf',
    timeline: 1,
    x: -28.8,
    y: 0.0,
    z: -3.85,
    yaw: 0.0,
    bounds: S1_ENEMY_BOUNDS,
    coverInBounds: true,
  }),
]);

export const S1_ENEMY_SPECS = Object.freeze([...S1_CONTACT_ENEMY_SPECS, ...S1_PUSH_ENEMY_SPECS]);

// Armor pickups: one behind the ration pallet cover, on the way from the first contact to the
// second, and one by the last pilaster where the player ends up cornered. Both sit off the centre line.
export const S1_ARMOR_SPECS = Object.freeze([
  Object.freeze({ id: 'sealing-s1-armor-crate', timeline: 1, x: -36.7, y: 0.0, z: 1.35 }),
  Object.freeze({ id: 'sealing-s1-armor-bulkhead', timeline: 1, x: -24.2, y: 0.0, z: 1.4 }),
]);

// Side door geometry constants (opens smoothly along +X into the North wall pocket).
const SIDE_DOOR_CLOSED_X = -29.0;
const SIDE_DOOR_OPEN_X = -27.1;
const SIDE_DOOR_Y = 1.24;
const SIDE_DOOR_Z = -2.26;
const SIDE_DOOR_W = 1.84;
const SIDE_DOOR_H = 2.48;
const SIDE_DOOR_D = 0.18;

/**
 * Generates a high-contrast stencilled ration corridor notice canvas texture.
 */
function createCorridorNoticeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Industrial slate concrete backing plate.
  ctx.fillStyle = '#2d353d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle weathered diagonal grain bands.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let y = 0; y < canvas.height; y += 24) {
    ctx.fillRect(0, y, canvas.width, 6);
  }

  // Border frame + safety yellow top header stripe.
  ctx.strokeStyle = '#c8d1d8';
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);

  ctx.fillStyle = '#cfa028';
  ctx.fillRect(30, 30, canvas.width - 60, 86);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#15191d';
  ctx.font = '900 46px "Arial Black", Impact, sans-serif';
  ctx.fillText('RATION CORRIDOR 04', canvas.width / 2, 74);

  ctx.fillStyle = '#e4eaef';
  ctx.font = '800 44px "Arial Black", Impact, sans-serif';
  ctx.fillText('QUEUE INSIDE YELLOW LINES', canvas.width / 2, 184);

  ctx.fillStyle = '#cfa028';
  ctx.fillRect(72, 232, canvas.width - 144, 5);

  ctx.fillStyle = '#d4dde3';
  ctx.font = '700 34px "Trebuchet MS", sans-serif';
  ctx.fillText('HATCHES SEALED UNTIL 06:00', canvas.width / 2, 294);
  ctx.fillText('PRESENT CHIT AT WINDOW', canvas.width / 2, 354);

  ctx.fillStyle = '#8fb6c8';
  ctx.font = '700 28px "Trebuchet MS", sans-serif';
  ctx.fillText('BLOCK 17  ·  MERROW CIVIL AUTHORITY', canvas.width / 2, 430);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Modular levelMerrow extension builder for The Sealing, Section 1:
 * - NOW (Layer 2 + collisionNow): dark, narrow, low ration corridor (x = -46.0..-20.2),
 *   cold LED strips, one sodium pool, stencilled ration notices, floor queue lines,
 *   marked queue station, closed ration hatches, curfew sign, sliding North side door,
 *   and heavy sealed bulkhead with red status light at x = -20.2.
 * - THEN (Layer 1 + collisionThen): open sunlit coastal garden ground over the exact
 *   same footprint so the player can safely shift here once the Escapement unlocks.
 *
 * Reuses levelMerrow's GeometryBatcher and PBR materials to keep Low-tier draw call growth minimal.
 */
export function buildRationCorridorSection(ctx) {
  const {
    root,
    batcher,
    materials,
    addSignPlane,
    addNowSolid,
    addThenSolid,
    collisionNow,
    collisionThen,
    LAYER_THEN,
    LAYER_NOW,
    registerMaterial,
    registerSignMaterial,
    registerTexture,
  } = ctx;

  // 1. Register minimal new materials (same MeshStandardMaterial shader program -> 0 shader growth).
  const redStatusMat = registerMaterial(
    'redStatusEmissive',
    new THREE.MeshStandardMaterial({
      color: '#c81212',
      emissive: new THREE.Color('#ff1c14'),
      emissiveIntensity: 3.1,
      roughness: 0.22,
      metalness: 0.08,
    })
  );

  registerMaterial(
    'thenGardenLawn',
    new THREE.MeshStandardMaterial({
      color: '#5f8b42',
      map: materials.thenSidewalk.map,
      normalMap: materials.thenSidewalk.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: materials.thenSidewalk.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
    })
  );

  const corridorNoticeTex = registerTexture(createCorridorNoticeTexture());
  registerSignMaterial(
    'noticeCorridorRation',
    new THREE.MeshStandardMaterial({
      map: corridorNoticeTex,
      emissive: new THREE.Color('#9ad0e8'),
      emissiveMap: corridorNoticeTex,
      emissiveIntensity: 0.48,
      roughness: 0.42,
      metalness: 0.12,
    })
  );

  // =========================================================================
  // 2. NOW (2650) RATION CORRIDOR (Layer 2 + collisionNow)
  // =========================================================================

  // Floor slab (top surface y = 0.0, extending cleanly to Merrow west edge and side alcove).
  addNowSolid('asphalt', -33.2, -0.25, 0.0, 26.8, 0.5, 5.2, { id: 'sealing-s1-floor', tag: 'floor' }, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.32,
  });
  addNowSolid('nowConcreteDark', -29.0, -0.25, -3.9, 4.2, 0.5, 3.6, { id: 'sealing-s1-alcove-floor', tag: 'floor' }, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.34,
  });

  // Low oppressive ceiling slab (underside y = 3.2 m).
  addNowSolid('nowConcreteDark', -33.2, 3.45, 0.0, 26.8, 0.5, 5.4, { id: 'sealing-s1-ceiling', tag: 'ceiling' }, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.28,
  });
  addNowSolid('nowConcreteDark', -29.0, 3.35, -3.9, 4.2, 0.5, 3.6, { id: 'sealing-s1-alcove-ceiling', tag: 'ceiling' }, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.28,
  });

  // West wall, split around the doorway into the pod room (sealing/podBay.js).
  for (const side of [-1, 1]) {
    addNowSolid('nowConcrete', -46.25, 1.65, side * 1.85, 0.5, 3.3, 1.5, { id: `sealing-s1-west-wall-${side > 0 ? 's' : 'n'}`, tag: 'wall' }, {
      boxUvScale: 0.34,
    });
  }
  addNowSolid('nowConcrete', -46.25, 2.95, 0.0, 0.5, 0.7, 2.2, { id: 'sealing-s1-west-lintel', tag: 'wall' }, {
    boxUvScale: 0.34,
  });

  // South corridor wall (z = +2.2..+2.65, continuous from x = -46.0 to -20.0).
  addNowSolid('nowConcrete', -33.0, 1.65, 2.42, 26.2, 3.3, 0.44, { id: 'sealing-s1-south-wall', tag: 'wall' }, {
    boxUvScale: 0.34,
  });
  // Lower dark concrete dado band along South wall.
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', -33.0, 0.48, 2.18, 25.8, 0.96, 0.08, {
    castShadow: false,
    boxUvScale: 0.36,
  });

  // North corridor wall (z = -2.65..-2.2, split around the side door opening x = -29.9..-28.1).
  // West segment: x = -46.0..-29.9 (len 16.1, center -37.95)
  addNowSolid('nowConcrete', -37.95, 1.65, -2.42, 16.1, 3.3, 0.44, { id: 'sealing-s1-north-wall-w', tag: 'wall' }, {
    boxUvScale: 0.34,
  });
  // East segment: x = -28.1..-20.0 (len 8.1, center -24.05)
  addNowSolid('nowConcrete', -24.05, 1.65, -2.42, 8.1, 3.3, 0.44, { id: 'sealing-s1-north-wall-e', tag: 'wall' }, {
    boxUvScale: 0.34,
  });
  // Lintel header above the side door opening (x = -29.9..-28.1, y = 2.48..3.3).
  addNowSolid('nowConcreteDark', -29.0, 2.89, -2.42, 1.8, 0.82, 0.44, { id: 'sealing-s1-door-lintel', tag: 'wall' }, {
    boxUvScale: 0.36,
  });
  // Lower dark concrete dado bands on North wall segments.
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', -37.95, 0.48, -2.18, 15.9, 0.96, 0.08, {
    castShadow: false,
    boxUvScale: 0.36,
  });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', -24.05, 0.48, -2.18, 7.9, 0.96, 0.08, {
    castShadow: false,
    boxUvScale: 0.36,
  });

  // Recessed side-door breach bay flush with doorway jambs (x = -29.9..-28.1, z = -4.3..-2.2)
  // so the ASF breach team slides cleanly out into the corridor without snagging a corner.
  addNowSolid('nowConcreteDark', -29.0, 1.6, -4.45, 2.6, 3.2, 0.42, { id: 'sealing-s1-alcove-back', tag: 'wall' }, {
    boxUvScale: 0.34,
  });
  addNowSolid('nowConcreteDark', -30.12, 1.6, -3.45, 0.44, 3.2, 2.2, { id: 'sealing-s1-alcove-w', tag: 'wall' }, {
    boxUvScale: 0.34,
  });
  addNowSolid('nowConcreteDark', -27.88, 1.6, -3.45, 0.44, 3.2, 2.2, { id: 'sealing-s1-alcove-e', tag: 'wall' }, {
    boxUvScale: 0.34,
  });
  // Heavy steel doorframe jambs and overhead track for the side door.
  batcher.addBox(LAYER_NOW, 'darkSteel', -29.94, 1.24, -2.18, 0.16, 2.48, 0.32, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -28.06, 1.24, -2.18, 0.16, 2.48, 0.32, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -29.0, 2.52, -2.16, 2.12, 0.16, 0.34, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'safetyYellow', -29.0, 0.015, -2.22, 1.84, 0.03, 0.24, {
    castShadow: false,
    boxUvScale: 0.9,
  });

  // Structural wall pilasters + overhead ribs + corner utility ducts for tight industrial rhythm.
  for (let px = -44.8; px <= -21.0; px += 3.3) {
    // Keep pilasters clear of the side door pocket at x = -29.8..-28.2.
    if (px < -30.3 || px > -27.7) {
      batcher.addBox(LAYER_NOW, 'nowConcreteDark', px, 1.6, -2.12, 0.32, 3.2, 0.22, { bevel: 0.02 });
    }
    batcher.addBox(LAYER_NOW, 'nowConcreteDark', px, 1.6, 2.12, 0.32, 3.2, 0.22, { bevel: 0.02 });
    // Transverse ceiling steel rib.
    batcher.addBox(LAYER_NOW, 'darkSteel', px, 3.08, 0.0, 0.22, 0.24, 4.3, { castShadow: false });
  }
  // Longitudinal ceiling corner conduits and scrubber pipe runs.
  batcher.addBox(LAYER_NOW, 'ductMetal', -33.0, 2.92, -1.94, 25.4, 0.34, 0.34, { castShadow: false, boxUvScale: 0.5 });
  batcher.addBox(LAYER_NOW, 'ductMetal', -33.0, 2.92, 1.94, 25.4, 0.34, 0.34, { castShadow: false, boxUvScale: 0.5 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -33.0, 2.58, 2.12, 25.4, 0.09, 0.12, { castShadow: false });

  // Closed ration hatches along South and North walls (armored shutter leaf + counter shelf + closed red pip).
  const rationHatches = [
    { x: -41.5, z: 2.14, side: 1 },
    { x: -36.5, z: 2.14, side: 1 },
    { x: -31.5, z: 2.14, side: 1 },
    { x: -26.0, z: 2.14, side: 1 },
    { x: -41.5, z: -2.14, side: -1 },
    { x: -25.6, z: -2.14, side: -1 },
  ];
  for (const h of rationHatches) {
    const inward = -h.side; // points toward corridor center
    // Recessed dark frame + bolted shutter plate.
    batcher.addBox(LAYER_NOW, 'darkSteel', h.x, 1.56, h.z, 1.56, 1.18, 0.14, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', h.x, 1.56, h.z + inward * 0.03, 1.34, 0.96, 0.10, { bevel: 0.015 });
    // Horizontal steel security crossbar across shutter.
    batcher.addBox(LAYER_NOW, 'darkSteel', h.x, 1.56, h.z + inward * 0.09, 1.42, 0.10, 0.06, {});
    // Counter pass-through ledge below hatch.
    batcher.addBox(LAYER_NOW, 'darkSteel', h.x, 0.96, h.z + inward * 0.14, 1.64, 0.08, 0.32, { bevel: 0.015 });
    // Closed hatch red status pip above lintel.
    batcher.addBox(LAYER_NOW, 'redStatusEmissive', h.x, 2.22, h.z + inward * 0.06, 0.34, 0.06, 0.06, {
      castShadow: false,
      receiveShadow: false,
    });
  }

  // Floor queue lines (parallel yellow waiting lanes + cross-hatch spacing bars).
  batcher.addBox(LAYER_NOW, 'safetyYellow', -33.0, 0.008, -1.16, 23.6, 0.016, 0.10, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.9,
  });
  batcher.addBox(LAYER_NOW, 'safetyYellow', -33.0, 0.008, 1.16, 23.6, 0.016, 0.10, {
    castShadow: false,
    receiveShadow: true,
    boxUvScale: 0.9,
  });
  for (let qx = -43.5; qx <= -22.5; qx += 3.0) {
    batcher.addBox(LAYER_NOW, 'safetyYellow', qx, 0.008, 0.0, 0.09, 0.016, 2.22, {
      castShadow: false,
      receiveShadow: true,
      boxUvScale: 0.9,
    });
  }

  // Painted queue station box at x = -39.5, z = 0.0.
  const sx = -39.5;
  batcher.addBox(LAYER_NOW, 'safetyYellow', sx - 0.88, 0.012, 0.0, 0.12, 0.024, 1.78, {
    castShadow: false,
    boxUvScale: 0.9,
  });
  batcher.addBox(LAYER_NOW, 'safetyYellow', sx + 0.88, 0.012, 0.0, 0.12, 0.024, 1.78, {
    castShadow: false,
    boxUvScale: 0.9,
  });
  batcher.addBox(LAYER_NOW, 'tealStatus', sx, 0.016, -0.78, 1.48, 0.02, 0.08, {
    castShadow: false,
    receiveShadow: false,
  });
  batcher.addBox(LAYER_NOW, 'tealStatus', sx, 0.016, 0.78, 1.48, 0.02, 0.08, {
    castShadow: false,
    receiveShadow: false,
  });
  batcher.addBox(LAYER_NOW, 'tealStatus', sx + 0.64, 0.016, 0.0, 0.12, 0.02, 0.92, {
    castShadow: false,
    receiveShadow: false,
  });

  // Low ration pallet cover on South side (crouch cover for the first contact without blocking lanes).
  addNowSolid('authoritySteel', -35.4, 0.45, 1.54, 1.15, 0.90, 0.76, { id: 'sealing-s1-cover-crate', tag: 'cover' }, {
    bevel: 0.025,
    boxUvScale: 0.55,
  });
  batcher.addBox(LAYER_NOW, 'safetyYellow', -35.4, 0.88, 1.54, 1.18, 0.07, 0.79, {
    castShadow: false,
    boxUvScale: 0.9,
  });

  // Overhead cold LED strip fixtures (paired with ration-corridor pooled PointLights 1, 2, 3).
  const coldLedXs = [-42.2, -35.8, -24.6, -21.8];
  for (const lx of coldLedXs) {
    batcher.addBox(LAYER_NOW, 'darkSteel', lx, 3.12, 0.0, 1.55, 0.12, 0.34, { castShadow: false });
    batcher.addBox(LAYER_NOW, 'coldLedEmissive', lx, 3.04, 0.0, 1.38, 0.06, 0.18, {
      castShadow: false,
      receiveShadow: false,
    });
  }

  // Single warm industrial sodium lamp fixture at mid-corridor junction (paired with pooled PointLight 0).
  batcher.addBox(LAYER_NOW, 'darkSteel', -29.6, 3.06, 0.0, 0.92, 0.20, 0.56, {
    bevel: 0.02,
    castShadow: false,
  });
  batcher.addBox(LAYER_NOW, 'sodiumEmissive', -29.6, 2.94, 0.0, 0.74, 0.09, 0.36, {
    castShadow: false,
    receiveShadow: false,
  });

  // Stencilled ration corridor notices and curfew signs (reusing shared sign batch buckets).
  addSignPlane(LAYER_NOW, 'noticeCorridorRation', 1.75, 1.16, [-43.4, 1.78, -2.17], 0);
  addSignPlane(LAYER_NOW, 'noticeCorridorRation', 1.75, 1.16, [-34.0, 1.78, 2.17], Math.PI);
  addSignPlane(LAYER_NOW, 'noticeCorridorRation', 1.65, 1.10, [-23.4, 1.78, -2.17], 0);

  // Authority curfew signs (CURFEW 20:00) on corridor walls, legible in corridor approach and seal-ration.png.
  addSignPlane(LAYER_NOW, 'noticeCurfew', 1.65, 1.10, [-38.4, 1.78, -2.17], 0);
  addSignPlane(LAYER_NOW, 'noticeCurfew', 1.70, 1.12, [-23.4, 1.78, 2.17], Math.PI);

  // --- SEALED BULKHEAD AT EAST END (x = -20.2, flush with Merrow west containment wall) ---
  // Solid collision bulkhead filling full corridor cross-section so nothing opens.
  addNowSolid(
    'authoritySteel',
    -20.22,
    1.6,
    0.0,
    0.44,
    3.2,
    4.6,
    { id: 'sealing-s1-bulkhead', tag: 'bulkhead' },
    { bevel: 0.03, boxUvScale: 0.4 }
  );
  // Heavy concrete jamb piers + top header framing the blast door.
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', -20.52, 1.6, -1.92, 0.42, 3.2, 0.58, { bevel: 0.04 });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', -20.52, 1.6, 1.92, 0.42, 3.2, 0.58, { bevel: 0.04 });
  batcher.addBox(LAYER_NOW, 'nowConcreteDark', -20.52, 2.94, 0.0, 0.48, 0.52, 4.4, { bevel: 0.04 });
  // Twin blast door armored ribs, central vertical lock seam, and heavy horizontal lock bar.
  batcher.addBox(LAYER_NOW, 'darkSteel', -20.46, 1.36, 0.0, 0.14, 2.72, 0.16, {});
  batcher.addBox(LAYER_NOW, 'darkSteel', -20.50, 1.32, 0.0, 0.18, 0.24, 3.32, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -20.46, 0.46, -0.82, 0.12, 0.18, 1.32, {});
  batcher.addBox(LAYER_NOW, 'darkSteel', -20.46, 0.46, 0.82, 0.12, 0.18, 1.32, {});
  batcher.addBox(LAYER_NOW, 'darkSteel', -20.46, 2.18, -0.82, 0.12, 0.18, 1.32, {});
  batcher.addBox(LAYER_NOW, 'darkSteel', -20.46, 2.18, 0.82, 0.12, 0.18, 1.32, {});
  // Hazard yellow sill at bulkhead base.
  batcher.addBox(LAYER_NOW, 'safetyYellow', -20.66, 0.06, 0.0, 0.46, 0.12, 3.45, {
    castShadow: false,
    boxUvScale: 0.9,
  });
  // Containment Seal warning plate on the bulkhead door face.
  addSignPlane(LAYER_NOW, 'noticeContainment', 1.48, 0.98, [-20.55, 1.92, 0.0], -Math.PI * 0.5);
  // Vivid RED STATUS LIGHT housing + glowing beacon bar above bulkhead and flank status strips.
  batcher.addBox(LAYER_NOW, 'darkSteel', -20.78, 2.84, 0.0, 0.16, 0.26, 1.48, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'redStatusEmissive', -20.84, 2.84, 0.0, 0.08, 0.14, 1.28, {
    castShadow: false,
    receiveShadow: false,
  });
  batcher.addBox(LAYER_NOW, 'redStatusEmissive', -20.75, 1.52, -1.62, 0.06, 0.88, 0.08, {
    castShadow: false,
    receiveShadow: false,
  });
  batcher.addBox(LAYER_NOW, 'redStatusEmissive', -20.75, 1.52, 1.62, 0.06, 0.88, 0.08, {
    castShadow: false,
    receiveShadow: false,
  });

  // --- DYNAMIC SLIDING SIDE DOOR (1 draw call in NOW, slides open for the ASF breach) ---
  const doorGeom = new THREE.BoxGeometry(SIDE_DOOR_W, SIDE_DOOR_H, SIDE_DOOR_D);
  const sideDoorMesh = new THREE.Mesh(doorGeom, materials.authoritySteel);
  sideDoorMesh.name = 'sealing-s1-side-door-mesh';
  sideDoorMesh.layers.set(LAYER_NOW);
  sideDoorMesh.castShadow = true;
  sideDoorMesh.receiveShadow = true;
  sideDoorMesh.position.set(SIDE_DOOR_CLOSED_X, SIDE_DOOR_Y, SIDE_DOOR_Z);
  root.add(sideDoorMesh);

  let sideDoorOpen = false;
  let sideDoorProgress = 0; // 0 = closed, 1 = open
  let sideDoorCollider = null;

  function syncSideDoorCollider() {
    if (!sideDoorOpen) {
      if (!sideDoorCollider) {
        sideDoorCollider = collisionNow.addFromCenterSize(
          SIDE_DOOR_CLOSED_X,
          SIDE_DOOR_Y,
          SIDE_DOOR_Z,
          SIDE_DOOR_W,
          SIDE_DOOR_H,
          SIDE_DOOR_D + 0.14,
          { id: 'sealing-s1-side-door', tag: 'door' }
        );
      }
    } else if (sideDoorCollider) {
      collisionNow.removeBox(sideDoorCollider);
      sideDoorCollider = null;
    }
  }

  function setSideDoorOpen(open, { immediate = false } = {}) {
    sideDoorOpen = Boolean(open);
    syncSideDoorCollider();
    if (immediate) {
      sideDoorProgress = sideDoorOpen ? 1 : 0;
      sideDoorMesh.position.x = THREE.MathUtils.lerp(
        SIDE_DOOR_CLOSED_X,
        SIDE_DOOR_OPEN_X,
        sideDoorProgress
      );
    }
    return sideDoorOpen;
  }

  function tick(dt) {
    const target = sideDoorOpen ? 1 : 0;
    if (Math.abs(sideDoorProgress - target) < 1e-4) return;
    if (dt > 0) {
      const rate = 2.6; // ~0.4 s crisp industrial slide
      if (sideDoorProgress < target) {
        sideDoorProgress = Math.min(target, sideDoorProgress + dt * rate);
      } else {
        sideDoorProgress = Math.max(target, sideDoorProgress - dt * rate);
      }
    }
    const eased = sideDoorProgress * sideDoorProgress * (3 - 2 * sideDoorProgress);
    sideDoorMesh.position.x = THREE.MathUtils.lerp(SIDE_DOOR_CLOSED_X, SIDE_DOOR_OPEN_X, eased);
  }

  // Start with the side door closed and solid in NOW.
  setSideDoorOpen(false, { immediate: true });

  // =========================================================================
  // 3. THEN (2411) OPEN SUNLIT GARDEN GROUND (Layer 1 + collisionThen)
  // =========================================================================
  // Completely clear through the corridor footprint (z = -2.8..+2.8) so shifting
  // anywhere in S1 lands safely under open sky with zero collision denials.

  // Central stone garden promenade path matching Merrow's cobble grade (y = 0.0).
  addThenSolid(
    'harbourCobbles',
    -33.2,
    -0.25,
    0.0,
    27.0,
    0.5,
    6.4,
    { id: 'sealing-s1-then-path', tag: 'floor' },
    { castShadow: false, receiveShadow: true, boxUvScale: 0.42 }
  );

  // Flanking sunlit garden lawns on North and South sides.
  addThenSolid(
    'thenGardenLawn',
    -33.2,
    -0.25,
    -7.4,
    27.0,
    0.5,
    8.4,
    { id: 'sealing-s1-then-lawn-n', tag: 'floor' },
    { castShadow: false, receiveShadow: true, boxUvScale: 0.35 }
  );
  addThenSolid(
    'thenGardenLawn',
    -33.2,
    -0.25,
    7.4,
    27.0,
    0.5,
    8.4,
    { id: 'sealing-s1-then-lawn-s', tag: 'floor' },
    { castShadow: false, receiveShadow: true, boxUvScale: 0.35 }
  );

  // Low beveled sandstone garden curbs edging the footpath (visual trim, clear of z = -2.2..+2.2).
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', -33.2, 0.09, -3.28, 26.2, 0.18, 0.28, {
    bevel: 0.03,
    boxUvScale: 0.42,
  });
  batcher.addBox(LAYER_THEN, 'sandstoneTrim', -33.2, 0.09, 3.28, 26.2, 0.18, 0.28, {
    bevel: 0.03,
    boxUvScale: 0.42,
  });

  // Sunlit park benches and low sandstone planters placed safely out on the lawn (z = +/-5.4).
  for (const gx of [-41.0, -33.0, -25.5]) {
    batcher.addBox(LAYER_THEN, 'warmWood', gx, 0.46, -5.2, 2.2, 0.12, 0.58, { bevel: 0.02 });
    batcher.addBox(LAYER_THEN, 'ironWork', gx - 0.85, 0.22, -5.2, 0.12, 0.44, 0.48, {});
    batcher.addBox(LAYER_THEN, 'ironWork', gx + 0.85, 0.22, -5.2, 0.12, 0.44, 0.48, {});

    batcher.addBox(LAYER_THEN, 'sandstone', gx, 0.34, 5.4, 1.9, 0.68, 1.9, { bevel: 0.05 });
    batcher.addBox(LAYER_THEN, 'sandstoneTrim', gx, 0.70, 5.4, 2.04, 0.10, 2.04, { bevel: 0.03 });
    batcher.addBox(LAYER_THEN, 'planterSoil', gx, 0.68, 5.4, 1.66, 0.10, 1.66, { castShadow: false });
  }

  // Low sandstone perimeter garden walls + invisible safety bounds so players stay on the ground.
  addThenSolid('sandstone', -46.5, 0.6, 0.0, 0.7, 1.2, 23.2, { id: 'sealing-s1-then-wall-w', tag: 'wall' }, {
    bevel: 0.04,
  });
  addThenSolid('sandstone', -33.2, 0.6, -11.4, 27.0, 1.2, 0.7, { id: 'sealing-s1-then-wall-n', tag: 'wall' }, {
    bevel: 0.04,
  });
  addThenSolid('sandstone', -33.2, 0.6, 11.4, 27.0, 1.2, 0.7, { id: 'sealing-s1-then-wall-s', tag: 'wall' }, {
    bevel: 0.04,
  });
  collisionThen.addFromCenterSize(-46.8, 4.0, 0.0, 0.8, 8.0, 24.0, { id: 'sealing-s1-then-bound-w', tag: 'bound' });
  collisionThen.addFromCenterSize(-33.2, 4.0, -11.7, 27.4, 8.0, 0.8, { id: 'sealing-s1-then-bound-n', tag: 'bound' });
  collisionThen.addFromCenterSize(-33.2, 4.0, 11.7, 27.4, 8.0, 0.8, { id: 'sealing-s1-then-bound-s', tag: 'bound' });

  function dispose() {
    if (sideDoorCollider) {
      collisionNow.removeBox(sideDoorCollider);
      sideDoorCollider = null;
    }
    root.remove(sideDoorMesh);
    doorGeom.dispose();
  }

  return {
    id: 'sealing-s1',
    bounds: S1_BOUNDS,
    spawns: S1_SPAWNS,
    triggers: S1_TRIGGERS,
    targetSpecs: S1_TARGET_SPECS,
    enemySpecs: S1_ENEMY_SPECS,
    sideDoorMesh,
    redStatusMat,
    get sideDoorOpen() {
      return sideDoorOpen;
    },
    get sideDoorProgress() {
      return sideDoorProgress;
    },
    setSideDoorOpen,
    tick,
    dispose,
  };
}
