import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Spatial anchors and encounter specs for The Sealing, Section 1 (NOW ration line), west to east:
//   H1 short hall        x -46.0..-43.0, z -2..2
//   Ration line atrium   x -43.0..-29.0, z -10..8, 6 m high, north mezzanine at y 3.2
//   H2 short hall        x -29.0..-25.0, z -2.5..2.5
//   Sealed vestibule     x -25.0..-20.44, z -5..5, ends at the solid bulkhead
// The centre lane (|z| < 1.6) stays clear from the pod room to the bulkhead.
export const S1_BOUNDS = Object.freeze({
  minX: -46.0,
  maxX: -20.2,
  minZ: -10.0,
  maxZ: 8.0,
  ceilingY: 6.0,
  zoneCutoffX: -19.5,
});

export const S1_SPAWNS = Object.freeze({
  // Cold open: the player wakes in front of the stasis pod, facing the doorway (start checkpoint).
  entrance: Object.freeze({ x: -50.4, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.0 }),
  // Debug skip spot between the two contacts, in the middle of the atrium.
  push: Object.freeze({ x: -38.4, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.0 }),
  // Cornered in the sealed vestibule, in front of the bulkhead (checkpoint 1).
  bulkhead: Object.freeze({ x: -23.6, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // 1280x720 screenshot vantage: atrium from its west side, mezzanine on the left, lit H2 doorway ahead.
  screenshotVantage: Object.freeze({ x: -42.2, y: 0.0, z: 1.2, yaw: -1.25, pitch: 0.03 }),
});

export const S1_TRIGGERS = Object.freeze({
  // Running out of the atrium past the first contact counts as breaking through it.
  contactPassX: -29.0,
  // Inside the second hall: the push group breaches the mezzanine door behind the player.
  breachX: -27.0,
  // A player who hangs back in the atrium is flushed out by the same breach after this long.
  breachDelaySeconds: 12.0,
  // The breach warning (door lamp and buzzer) leads the door by this distance or time.
  breachWarnX: -29.0,
  breachWarnSeconds: 2.0,
  // At the sealed bulkhead, with nowhere left to go.
  bulkheadReachX: -24.4,
  // West side of the first queue barriers, where the crouch hint makes sense.
  coverZone: Object.freeze({ minX: -41.6, maxX: -39.6, minZ: -4.8, maxZ: 4.8 }),
});

// Three steel range plates in the atrium. No longer part of the mission: registered dormant for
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

const S1_ENEMY_BOUNDS = Object.freeze({ minX: -42.6, maxX: -20.8, minZ: -9.6, maxZ: 7.6 });
// The push group starts outside the atrium, in the alcove behind the mezzanine door.
const S1_PUSH_BOUNDS = Object.freeze({ ...S1_ENEMY_BOUNDS, minZ: -12.6 });

// First contact: two ASF troopers holding the east side of the atrium, one on each side of the exit.
// They face South until the mission alerts them, then fight the player across the queue barriers.
export const S1_CONTACT_ENEMY_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s1-asf-1',
    variant: 'asf',
    timeline: 1,
    x: -30.5,
    y: 0.0,
    z: -5.0,
    yaw: 0.0,
    bounds: S1_ENEMY_BOUNDS,
    coverInBounds: true,
  }),
  Object.freeze({
    id: 'sealing-s1-asf-2',
    variant: 'asf',
    timeline: 1,
    x: -31.0,
    y: 0.0,
    z: 5.5,
    yaw: 0.0,
    bounds: S1_ENEMY_BOUNDS,
    coverInBounds: true,
  }),
]);

// Final push: two ASF troopers stacked behind the mezzanine door, one behind the other. They breach
// behind the player, drop off the open east end of the deck and corner them against the bulkhead.
export const S1_PUSH_ENEMY_SPECS = Object.freeze([
  Object.freeze({
    id: 'sealing-s1-asf-3',
    variant: 'asf',
    timeline: 1,
    x: -33.0,
    y: 3.2,
    z: -11.3,
    yaw: 0.0,
    bounds: S1_PUSH_BOUNDS,
    coverInBounds: true,
  }),
  Object.freeze({
    id: 'sealing-s1-asf-4',
    variant: 'asf',
    timeline: 1,
    x: -32.9,
    y: 3.2,
    z: -12.4,
    yaw: 0.0,
    bounds: S1_PUSH_BOUNDS,
    coverInBounds: true,
  }),
]);

export const S1_ENEMY_SPECS = Object.freeze([...S1_CONTACT_ENEMY_SPECS, ...S1_PUSH_ENEMY_SPECS]);

// Cover behind the atrium columns, pallets and east barriers. None on the mezzanine: the AI picks
// cover in plan view and cannot climb to it.
export const S1_COVER_POINTS = Object.freeze([
  Object.freeze({ id: 'now-s1-cov-barrier-n', timeline: 1, x: -31.2, y: 0.0, z: -2.9 }),
  Object.freeze({ id: 'now-s1-cov-barrier-s', timeline: 1, x: -31.2, y: 0.0, z: 2.9 }),
  Object.freeze({ id: 'now-s1-cov-column-n', timeline: 1, x: -33.1, y: 0.0, z: -3.0 }),
  Object.freeze({ id: 'now-s1-cov-column-s', timeline: 1, x: -33.1, y: 0.0, z: 3.0 }),
  Object.freeze({ id: 'now-s1-cov-pallet-n', timeline: 1, x: -35.3, y: 0.0, z: -4.6 }),
  Object.freeze({ id: 'now-s1-cov-pallet-se', timeline: 1, x: -31.1, y: 0.0, z: 5.6 }),
]);

// Armor pickups: one behind the south pallets in the atrium, one in the corner of the vestibule where
// the player ends up cornered. Both sit off the centre line.
export const S1_ARMOR_SPECS = Object.freeze([
  Object.freeze({ id: 'sealing-s1-armor-crate', timeline: 1, x: -38.0, y: 0.0, z: 6.5 }),
  Object.freeze({ id: 'sealing-s1-armor-bulkhead', timeline: 1, x: -22.5, y: 0.0, z: 3.8 }),
]);

// Mezzanine door geometry constants (slides along +X into the North wall pocket).
const DECK_Y = 3.2;
const SIDE_DOOR_CLOSED_X = -33.0;
const SIDE_DOOR_OPEN_X = -31.1;
const SIDE_DOOR_Y = 4.42;
const SIDE_DOOR_Z = -10.06;
const SIDE_DOOR_W = 1.84;
const SIDE_DOOR_H = 2.44;
const SIDE_DOOR_D = 0.18;
// The warning lamp flashes this long after it starts, then stays amber while the door is open.
const WARN_FLASH_SECONDS = 4.0;
const WARN_FLASH_HZ = 2.5;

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

/** Wayfinding board over the atrium exit: the bulkhead name and arrows down to the doorway. */
function createBulkheadSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1a2026';
  ctx.fillRect(0, 0, 768, 256);
  ctx.strokeStyle = '#e0aa2c';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 740, 228);

  ctx.fillStyle = '#f2bd3c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 76px "Arial Black", Impact, sans-serif';
  ctx.fillText('BULKHEAD 17', 384, 92);

  for (const cx of [264, 384, 504]) {
    ctx.beginPath();
    ctx.moveTo(cx - 46, 160);
    ctx.lineTo(cx, 204);
    ctx.lineTo(cx + 46, 160);
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#f2bd3c';
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Small route sign for North walls: the arrow points East, toward the bulkhead. */
function createRouteSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f2b2c';
  ctx.fillRect(0, 0, 384, 256);
  ctx.strokeStyle = '#7ff0e6';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 360, 232);

  ctx.fillStyle = '#c9fffa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 42px "Arial Black", Impact, sans-serif';
  ctx.fillText('BULKHEAD 17', 192, 70, 330);

  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.moveTo(84, 168);
  ctx.lineTo(292, 168);
  ctx.moveTo(240, 120);
  ctx.lineTo(296, 168);
  ctx.lineTo(240, 216);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Modular levelMerrow extension builder for The Sealing, Section 1:
 * - NOW (Layer 2 + collisionNow): two short halls, the two level ration line atrium, and the sealed
 *   vestibule that ends at the bulkhead (x = -20.2). The mezzanine door slides open for the breach.
 * - THEN (collisionThen): nothing is open here. Everything west of the arcade court is one solid bound,
 *   so shifting from the atrium is always denied, even after the Escapement unlocks.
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
    addCoverPoints,
    collisionNow,
    collisionThen,
    LAYER_NOW,
    registerMaterial,
    registerSignMaterial,
    registerTexture,
  } = ctx;

  addCoverPoints(S1_COVER_POINTS);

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
  const bulkheadSignTex = registerTexture(createBulkheadSignTexture());
  registerSignMaterial(
    'signBulkhead17',
    new THREE.MeshStandardMaterial({
      map: bulkheadSignTex,
      emissive: new THREE.Color('#ffd9a0'),
      emissiveMap: bulkheadSignTex,
      emissiveIntensity: 1.1,
      roughness: 0.42,
      metalness: 0.12,
    })
  );

  const routeSignTex = registerTexture(createRouteSignTexture());
  registerSignMaterial(
    'signRouteBulkhead',
    new THREE.MeshStandardMaterial({
      map: routeSignTex,
      emissive: new THREE.Color('#c8fff8'),
      emissiveMap: routeSignTex,
      emissiveIntensity: 1.0,
      roughness: 0.42,
      metalness: 0.12,
    })
  );

  // =========================================================================
  // 2. NOW (2650) SHELL (Layer 2 + collisionNow). Boxes are [min, max] per axis.
  // =========================================================================
  const FLAT = { castShadow: false, boxUvScale: 0.28 };
  const nowBox = (id, mat, x, y, z, tag = 'wall', opts = {}) =>
    addNowSolid(
      mat,
      (x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2,
      x[1] - x[0], y[1] - y[0], z[1] - z[0],
      { id: `sealing-s1-${id}`, tag },
      { boxUvScale: 0.34, ...opts }
    );
  /** The same box on both sides of the centre lane; z is given for the South (+Z) side. */
  const nowPair = (id, mat, x, y, z, tag, opts) => {
    nowBox(`${id}-s`, mat, x, y, z, tag, opts);
    nowBox(`${id}-n`, mat, x, y, [-z[1], -z[0]], tag, opts);
  };
  const glow = (mat, cx, cy, cz, sx, sy, sz) =>
    batcher.addBox(LAYER_NOW, mat, cx, cy, cz, sx, sy, sz, { castShadow: false, receiveShadow: false });
  const trim = (mat, cx, cy, cz, sx, sy, sz, opts = {}) =>
    batcher.addBox(LAYER_NOW, mat, cx, cy, cz, sx, sy, sz, {
      castShadow: false,
      boxUvScale: mat === 'safetyYellow' ? 0.9 : 0.36,
      ...opts,
    });

  nowBox('floor', 'asphalt', [-46.6, -19.8], [-0.5, 0], [-10.5, 8.5], 'floor', { castShadow: false, boxUvScale: 0.32 });

  // Doorway into the pod room (sealing/podBay.js).
  nowPair('west-wall', 'nowConcrete', [-46.5, -46.0], [0, 3.3], [1.1, 2.6]);
  nowBox('west-lintel', 'nowConcrete', [-46.5, -46.0], [2.6, 3.3], [-1.1, 1.1]);

  // H1 short hall.
  nowPair('h1-wall', 'nowConcrete', [-46.0, -43.5], [0, 3], [2, 2.5]);
  nowBox('h1-ceiling', 'nowConcreteDark', [-46.5, -43.5], [3, 3.5], [-2.5, 2.5], 'ceiling', FLAT);

  // Ration line atrium.
  nowBox('atrium-west-n', 'nowConcrete', [-43.5, -43.0], [0, 6], [-10.5, -2]);
  nowBox('atrium-west-s', 'nowConcrete', [-43.5, -43.0], [0, 6], [2, 8.5]);
  nowBox('atrium-west-header', 'nowConcrete', [-43.5, -43.0], [3, 6], [-2, 2]);
  nowBox('atrium-south', 'nowConcrete', [-43.5, -28.5], [0, 6], [8, 8.5]);
  nowBox('atrium-north-w', 'nowConcrete', [-43.5, -33.95], [0, 6], [-10.5, -10]);
  nowBox('atrium-north-e', 'nowConcrete', [-32.05, -28.5], [0, 6], [-10.5, -10]);
  nowBox('atrium-north-sill', 'nowConcrete', [-33.95, -32.05], [0, DECK_Y], [-10.5, -10]);
  nowBox('atrium-north-lintel', 'nowConcreteDark', [-33.95, -32.05], [5.65, 6], [-10.5, -10]);
  nowBox('atrium-east-n', 'nowConcrete', [-29.0, -28.5], [0, 6], [-10.5, -2.5]);
  nowBox('atrium-east-s', 'nowConcrete', [-29.0, -28.5], [0, 6], [2.5, 8.5]);
  nowBox('atrium-east-header', 'nowConcrete', [-29.0, -28.5], [3, 6], [-2.5, 2.5]);
  nowBox('atrium-ceiling', 'nowConcreteDark', [-43.5, -28.5], [6, 6.5], [-10.5, 8.5], 'ceiling', FLAT);

  // H2 short hall and the sealed vestibule.
  nowPair('h2-wall', 'nowConcrete', [-28.5, -25.5], [0, 3], [2.5, 3]);
  nowBox('h2-ceiling', 'nowConcreteDark', [-28.5, -25.5], [3, 3.5], [-3, 3], 'ceiling', FLAT);
  nowPair('vestibule-west', 'nowConcrete', [-25.5, -25.0], [0, 3.2], [2.5, 5.5]);
  nowBox('vestibule-header', 'nowConcrete', [-25.5, -25.0], [3, 3.2], [-2.5, 2.5]);
  nowPair('vestibule-side', 'nowConcrete', [-25.5, -20.0], [0, 3.2], [5, 5.5]);
  nowBox('vestibule-ceiling', 'nowConcreteDark', [-25.5, -20.0], [3.2, 3.7], [-5.5, 5.5], 'ceiling', FLAT);
  nowPair('bulkhead-flank', 'nowConcrete', [-20.44, -20.0], [0, 3.2], [2.3, 5.5]);

  // Solid rock around the vestibule (collision only): the THEN arcade court is wider than the
  // vestibule, so a shift from its edges has to be denied instead of landing in the void.
  collisionNow.addFromCenterSize(-24.25, 3, 7.25, 8.5, 6, 3.5, { id: 'sealing-s1-fill-s', tag: 'bound' });
  collisionNow.addFromCenterSize(-24.25, 3, -8.25, 8.5, 6, 5.5, { id: 'sealing-s1-fill-n', tag: 'bound' });

  // =========================================================================
  // 3. MEZZANINE, STAIR AND BREACH ALCOVE
  // =========================================================================
  nowBox('deck', 'nowConcreteDark', [-41, -31], [2.9, DECK_Y], [-10, -6], 'floor');
  nowBox('deck-landing', 'nowConcreteDark', [-43, -41], [2.9, DECK_Y], [-10, -8], 'floor');
  // 12 risers of 0.267 m (under the 0.35 m step limit), climbing North along the West wall.
  for (let i = 0; i < 12; i++) {
    const cz = -3.4 - 0.4 * i;
    nowBox(`stair-${i + 1}`, 'nowConcrete', [-43, -41], [0, (DECK_Y / 12) * (i + 1)], [cz - 0.21, cz + 0.21], 'step');
  }
  // The East edge stays open: the push group drops there. The front rail is only partial cover: two
  // short steel panels, and open bays the ground floor can see and shoot through. Its thin top bar is
  // solid, so it still stops a walk off the edge and steers the push group East.
  const railTop = DECK_Y + 0.9;
  for (const [i, px] of [-39.2, -32.6].entries()) {
    nowBox(`rail-panel-${i + 1}`, 'authoritySteel', [px - 0.8, px + 0.8], [DECK_Y, railTop], [-6.1, -6], 'cover', { boxUvScale: 0.55 });
  }
  nowBox('rail-bar', 'safetyYellow', [-41, -31], [railTop, railTop + 0.04], [-6.07, -6.03], 'cover', { castShadow: false, boxUvScale: 0.9 });
  for (const px of [-40.97, -37.6, -35.9, -34.2, -31.03]) trim('darkSteel', px, DECK_Y + 0.45, -6.05, 0.06, 0.9, 0.06);
  nowBox('rail-west', 'authoritySteel', [-41, -40.9], [DECK_Y, railTop], [-8, -6], 'cover', { boxUvScale: 0.55 });
  trim('safetyYellow', -40.95, DECK_Y + 0.93, -7.0, 0.16, 0.06, 2);
  trim('safetyYellow', -31.2, DECK_Y + 0.01, -8, 0.36, 0.02, 3.9);
  trim('safetyYellow', -36, 3.05, -5.98, 10, 0.14, 0.04);
  for (const [i, px] of [-40.8, -36, -31.2].entries()) {
    nowBox(`deck-post-${i + 1}`, 'darkSteel', [px - 0.15, px + 0.15], [0, 2.9], [-6.35, -6.05], 'column');
  }

  nowBox('alcove-floor', 'nowConcreteDark', [-34.4, -31.6], [2.9, DECK_Y], [-12.9, -10.5], 'floor', FLAT);
  nowBox('alcove-ceiling', 'nowConcreteDark', [-34.4, -31.6], [5.7, 6], [-12.9, -10.5], 'ceiling', FLAT);
  nowBox('alcove-w', 'nowConcreteDark', [-34.35, -33.95], [2.9, 6], [-12.9, -10.5]);
  nowBox('alcove-e', 'nowConcreteDark', [-32.05, -31.65], [2.9, 6], [-12.9, -10.5]);
  nowBox('alcove-back', 'nowConcreteDark', [-34.4, -31.6], [2.9, 6], [-13.3, -12.9]);
  // Steel door frame and threshold. The lamp over the door is the breach warning lamp further down.
  for (const jx of [-33.94, -32.06]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', jx, SIDE_DOOR_Y, -9.98, 0.16, SIDE_DOOR_H, 0.32, { bevel: 0.02 });
  }
  batcher.addBox(LAYER_NOW, 'darkSteel', -33, 5.7, -9.96, 2.12, 0.16, 0.34, { bevel: 0.02 });
  trim('safetyYellow', -33, DECK_Y + 0.015, -10.02, 1.84, 0.03, 0.24);

  // =========================================================================
  // 4. ATRIUM COVER
  // =========================================================================
  nowPair('column', 'nowConcreteDark', [-34.4, -33.6], [0, 6], [2.6, 3.4], 'column', { bevel: 0.04 });
  nowPair('barrier-w', 'authoritySteel', [-39.575, -39.225], [0, 1], [1.9, 4.5], 'cover', { bevel: 0.025, boxUvScale: 0.55 });
  nowPair('barrier-e', 'authoritySteel', [-32.175, -31.825], [0, 1], [1.8, 4.0], 'cover', { bevel: 0.025, boxUvScale: 0.55 });
  for (const s of [-1, 1]) {
    trim('safetyYellow', -34, 0.3, s * 3, 0.84, 0.24, 0.84);
    glow('coldLedEmissive', -34.42, 2.3, s * 3, 0.04, 1.5, 0.08);
    trim('safetyYellow', -39.4, 0.98, s * 3.2, 0.38, 0.07, 2.62);
    trim('safetyYellow', -32, 0.98, s * 2.9, 0.38, 0.07, 2.22);
  }
  const pallets = [
    ['pallet-s', [-37.9, -36.1], [4.3, 5.7]],
    ['pallet-n', [-37.7, -35.9], [-5.3, -3.9]],
    ['pallet-se', [-32.8, -31.6], [4.8, 6.4]],
  ];
  for (const [id, x, z] of pallets) {
    nowBox(id, 'authoritySteel', x, [0, 1.2], z, 'cover', { bevel: 0.03, boxUvScale: 0.55 });
    const cx = (x[0] + x[1]) / 2;
    const cz = (z[0] + z[1]) / 2;
    const w = x[1] - x[0];
    const d = z[1] - z[0];
    trim('darkSteel', cx, 0.06, cz, w + 0.1, 0.12, d + 0.1);
    trim('darkSteel', cx, 0.62, cz, w + 0.03, 0.05, d + 0.03);
    trim('safetyYellow', cx - w * 0.28, 0.61, cz, 0.09, 1.2, d + 0.05);
    trim('safetyYellow', cx + w * 0.28, 0.61, cz, 0.09, 1.2, d + 0.05);
  }
  // Ration kiosk against the South wall, lit warm so it reads as the landmark of the room.
  nowBox('kiosk', 'nowConcreteDark', [-36.3, -33.7], [0, 2.6], [6.2, 8], 'cover', { bevel: 0.03 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -35, 2.66, 7.0, 2.84, 0.14, 2.0, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'authoritySteel', -35, 1.6, 6.17, 1.9, 0.9, 0.1, { bevel: 0.015 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -35, 1.08, 6.06, 2.2, 0.08, 0.32, { bevel: 0.015 });
  glow('sodiumEmissive', -35, 2.24, 6.14, 2.1, 0.08, 0.08);
  batcher.addBox(LAYER_NOW, 'darkSteel', -35, 3.36, 6.46, 1.9, 1.3, 0.1, { bevel: 0.015 });
  addSignPlane(LAYER_NOW, 'noticeCorridorRation', 1.75, 1.16, [-35, 3.36, 6.4], Math.PI);

  // Vestibule crates: the last cover before the bulkhead.
  nowPair('vestibule-crate', 'authoritySteel', [-24.4, -23.4], [0, 1], [2.7, 3.7], 'cover', { bevel: 0.025, boxUvScale: 0.55 });
  for (const s of [-1, 1]) trim('safetyYellow', -23.9, 0.9, s * 3.2, 1.03, 0.07, 1.03);

  // =========================================================================
  // 5. DRESSING, LIGHT FIXTURES AND WAYFINDING
  // =========================================================================
  // Dark dado band around the atrium and overhead steel ribs.
  trim('nowConcreteDark', -36, 0.48, 7.98, 14, 0.96, 0.08);
  trim('nowConcreteDark', -36, 0.48, -9.98, 14, 0.96, 0.08);
  trim('nowConcreteDark', -42.98, 0.48, 5, 0.08, 0.96, 6);
  trim('nowConcreteDark', -29.02, 0.48, 5.25, 0.08, 0.96, 5.5);
  trim('nowConcreteDark', -29.02, 0.48, -6.25, 0.08, 0.96, 7.5);
  for (const px of [-41.2, -37.6, -34, -30.4]) {
    trim('darkSteel', px, 5.82, -1, 0.3, 0.36, 18);
    batcher.addBox(LAYER_NOW, 'nowConcreteDark', px, 3, 7.9, 0.4, 6, 0.22, { bevel: 0.02 });
  }
  trim('ductMetal', -36, 5.3, 7.5, 14, 0.6, 0.6, { boxUvScale: 0.5 });
  trim('ductMetal', -29.4, 5.3, -1, 0.5, 0.5, 17.9, { boxUvScale: 0.5 });

  // Closed ration hatches on the South wall and under the mezzanine (shutter, counter, red pip).
  for (const [hx, hz, inward] of [[-39.4, 7.94, -1], [-32.2, 7.94, -1], [-38.6, -9.94, 1], [-34.6, -9.94, 1]]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', hx, 1.56, hz, 1.56, 1.18, 0.14, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', hx, 1.56, hz + inward * 0.03, 1.34, 0.96, 0.1, { bevel: 0.015 });
    batcher.addBox(LAYER_NOW, 'darkSteel', hx, 1.56, hz + inward * 0.09, 1.42, 0.1, 0.06, {});
    batcher.addBox(LAYER_NOW, 'darkSteel', hx, 0.96, hz + inward * 0.14, 1.64, 0.08, 0.32, { bevel: 0.015 });
    glow('redStatusEmissive', hx, 2.22, hz + inward * 0.06, 0.34, 0.06, 0.06);
  }

  // Floor: two queue lines from the pod room to the bulkhead, with chevrons pointing East.
  for (const s of [-1, 1]) trim('safetyYellow', -33.4, 0.008, s * 1.16, 24.4, 0.016, 0.1);
  for (const cx of [-41, -36, -31, -27]) {
    for (const ox of [-0.45, 0.45]) {
      for (const s of [-1, 1]) {
        trim('safetyYellow', cx + ox, 0.012, s * 0.28, 0.86, 0.024, 0.15, { rot: [0, s * 0.8, 0] });
      }
    }
  }

  // Teal guide lights: floor dashes beside the queue lines, then solid strips through the second hall.
  for (const s of [-1, 1]) {
    for (const gx of [-42, -40, -38, -36, -34, -32, -30, -24, -22]) {
      glow('tealStatus', gx, 0.015, s * 1.28, 0.9, 0.03, 0.06);
    }
    glow('tealStatus', -27, 0.12, s * 2.48, 3, 0.05, 0.04);
  }

  // Cold LED fixtures: hall ceilings, the West pendant, and strips up the stair and along the deck.
  for (const [lx, ly, lz] of [[-44.8, 2.94, 0], [-40.5, 5.2, 2], [-22.6, 3.12, 0]]) {
    trim('darkSteel', lx, ly, lz, 1.55, 0.12, 0.34);
    glow('coldLedEmissive', lx, ly - 0.08, lz, 1.38, 0.06, 0.18);
  }
  trim('darkSteel', -40.5, 5.6, 2, 0.06, 0.8, 0.06);
  for (const s of [-1, 1]) glow('coldLedEmissive', -23, 2.7, s * 4.96, 2.2, 0.06, 0.06);
  glow('coldLedEmissive', -42.96, 2.5, -5.6, 0.05, 0.07, 4.4);
  glow('coldLedEmissive', -42.96, 4.9, -9, 0.05, 0.07, 1.8);
  glow('coldLedEmissive', -37.6, 5.62, -9.96, 5.4, 0.07, 0.05);
  glow('coldLedEmissive', -36, 2.86, -6.6, 9, 0.05, 0.08);

  // Warm sodium pendant over the middle of the atrium (pooled PointLight 0).
  trim('darkSteel', -34, 5.72, 0, 0.06, 0.6, 0.06);
  trim('darkSteel', -34, 5.42, 0, 1.3, 0.2, 0.7);
  glow('sodiumEmissive', -34, 5.3, 0, 1.1, 0.09, 0.5);

  // The way on: amber lamp, teal edge strips and the bulkhead sign around the H2 doorway.
  glow('sodiumEmissive', -29.1, 3.12, 0, 0.14, 0.12, 4.6);
  for (const s of [-1, 1]) glow('tealStatus', -29.04, 1.5, s * 2.56, 0.08, 3, 0.08);
  batcher.addBox(LAYER_NOW, 'darkSteel', -29.06, 4.1, 0, 0.1, 1.28, 3.6, { bevel: 0.015 });
  addSignPlane(LAYER_NOW, 'signBulkhead17', 3.42, 1.14, [-29.13, 4.1, 0], -Math.PI * 0.5);
  glow('sodiumEmissive', -27, 2.95, 0, 0.74, 0.08, 0.36);

  // Route signs: on the North column facing the lane, and on the North wall of the second hall.
  addSignPlane(LAYER_NOW, 'signRouteBulkhead', 0.72, 0.48, [-34, 1.75, -2.58], 0);
  addSignPlane(LAYER_NOW, 'signRouteBulkhead', 0.84, 0.56, [-26.95, 1.75, -2.48], 0);

  // Stencilled ration and curfew notices (shared sign batch buckets).
  addSignPlane(LAYER_NOW, 'noticeCorridorRation', 1.75, 1.16, [-44.7, 1.78, -1.97], 0);
  addSignPlane(LAYER_NOW, 'noticeCurfew', 1.65, 1.1, [-44.7, 1.78, 1.97], Math.PI);
  addSignPlane(LAYER_NOW, 'noticeCurfew', 1.9, 1.26, [-28.97 - 0.06, 2.2, -5.6], -Math.PI * 0.5);
  addSignPlane(LAYER_NOW, 'noticeCorridorRation', 1.65, 1.1, [-22.2, 1.78, -4.97], 0);
  addSignPlane(LAYER_NOW, 'noticeCurfew', 1.7, 1.12, [-22.2, 1.78, 4.97], Math.PI);

  // --- SEALED BULKHEAD AT EAST END (x = -20.2, flush with Merrow west containment wall) ---
  // Solid collision bulkhead filling the centre of the vestibule's East wall so nothing opens.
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
  glow('redStatusEmissive', -20.84, 2.84, 0.0, 0.08, 0.14, 1.28);
  glow('redStatusEmissive', -20.75, 1.52, -1.62, 0.06, 0.88, 0.08);
  glow('redStatusEmissive', -20.75, 1.52, 1.62, 0.06, 0.88, 0.08);

  // --- DYNAMIC SLIDING MEZZANINE DOOR (1 draw call in NOW, slides open for the ASF breach) ---
  const doorGeom = new THREE.BoxGeometry(SIDE_DOOR_W, SIDE_DOOR_H, SIDE_DOOR_D);
  const sideDoorMesh = new THREE.Mesh(doorGeom, materials.authoritySteel);
  sideDoorMesh.name = 'sealing-s1-side-door-mesh';
  sideDoorMesh.layers.set(LAYER_NOW);
  sideDoorMesh.castShadow = true;
  sideDoorMesh.receiveShadow = true;
  sideDoorMesh.position.set(SIDE_DOOR_CLOSED_X, SIDE_DOOR_Y, SIDE_DOOR_Z);
  root.add(sideDoorMesh);

  // Warning lamp, one mesh in two places: over the mezzanine door, and over the vestibule entrance
  // where the cornered player sees it. Cold white when idle, amber for the breach.
  const lampParts = [new THREE.BoxGeometry(1.7, 0.12, 0.1), new THREE.BoxGeometry(0.06, 0.12, 2.4)];
  lampParts[0].translate(SIDE_DOOR_CLOSED_X, 5.58, -9.75);
  lampParts[1].translate(-24.96, 3.1, 0);
  const warnLampGeom = mergeGeometries(lampParts, false);
  for (const g of lampParts) g.dispose();
  const warnLampMesh = new THREE.Mesh(warnLampGeom, materials.coldLedEmissive);
  warnLampMesh.name = 'sealing-s1-breach-lamp';
  warnLampMesh.layers.set(LAYER_NOW);
  root.add(warnLampMesh);

  let warnActive = false;
  let warnElapsed = 0;

  function syncWarnLamp() {
    const flashing = warnActive && warnElapsed < WARN_FLASH_SECONDS;
    warnLampMesh.material = warnActive ? materials.sodiumEmissive : materials.coldLedEmissive;
    warnLampMesh.visible = !flashing || (warnElapsed * WARN_FLASH_HZ) % 1 < 0.6;
  }

  /** Starts the breach warning. Returns the door position, or null if it is already running. */
  function startBreachWarning() {
    if (warnActive) return null;
    warnActive = true;
    warnElapsed = 0;
    syncWarnLamp();
    return { x: SIDE_DOOR_CLOSED_X, y: SIDE_DOOR_Y, z: SIDE_DOOR_Z };
  }

  function clearBreachWarning() {
    warnActive = false;
    syncWarnLamp();
  }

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
    if (warnActive && dt > 0 && warnElapsed < WARN_FLASH_SECONDS) {
      warnElapsed += dt;
      syncWarnLamp();
    }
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

  // Start with the mezzanine door closed and solid in NOW.
  setSideDoorOpen(false, { immediate: true });

  // =========================================================================
  // 6. THEN (2411): solid from the pod room to the West wall of the arcade court (sealing/thenArcade.js)
  // =========================================================================
  collisionThen.addFromCenterSize(-36.15, 4, -1, 20.5, 8, 20, { id: 'sealing-s1-then-bound', tag: 'bound' });

  function dispose() {
    if (sideDoorCollider) {
      collisionNow.removeBox(sideDoorCollider);
      sideDoorCollider = null;
    }
    root.remove(sideDoorMesh, warnLampMesh);
    doorGeom.dispose();
    warnLampGeom.dispose();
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
    get breachWarning() {
      return warnActive;
    },
    setSideDoorOpen,
    startBreachWarning,
    clearBreachWarning,
    tick,
    dispose,
  };
}
