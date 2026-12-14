import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Spatial anchors and encounter specs for The Sealing, Section 1 (NOW ration line), west to east:
//   H1 dogleg hall       x -66.0..-62.5, z -2..5.5 (pod door on the north end, atrium door on the south)
//   Ration line atrium   x -62.0..-29.0, z -20..16, 8 m high, mezzanine at y 4 round north, west and east
//   H2 short hall        x -29.0..-25.0, z -2.5..2.5
//   Sealed vestibule     x -25.0..-20.44, z -5..5, ends at the solid bulkhead
// Three lanes west to east: north (upper flank), centre (the push, broken by the kiosk), south.
export const S1_BOUNDS = Object.freeze({
  minX: -66.0,
  maxX: -20.2,
  minZ: -20.0,
  maxZ: 16.0,
  ceilingY: 8.0,
  zoneCutoffX: -19.5,
});

export const S1_SPAWNS = Object.freeze({
  // Cold open: the player wakes in front of the stasis pod, facing the doorway (start checkpoint).
  entrance: Object.freeze({ x: -70.4, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.0 }),
  // Debug skip spot between the two contacts, in the middle of the atrium.
  push: Object.freeze({ x: -50.0, y: 0.0, z: 4.0, yaw: -Math.PI * 0.5, pitch: 0.0 }),
  // Cornered in the sealed vestibule, in front of the bulkhead (checkpoint 1).
  bulkhead: Object.freeze({ x: -23.6, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // 1280x720 screenshot vantage: atrium from its west door, mezzanine on the left, kiosk ahead.
  screenshotVantage: Object.freeze({ x: -60.5, y: 0.0, z: 4.5, yaw: -1.35, pitch: 0.03 }),
});

export const S1_TRIGGERS = Object.freeze({
  // Running east past the kiosk counts as breaking through the first contact.
  contactPassX: -40.0,
  // A first contact that drags on brings the breach anyway.
  contactTimeoutSeconds: 30.0,
  // Inside the second hall: the mezzanine door opens at once.
  breachX: -27.0,
  // Otherwise it opens this long after the warning starts.
  breachOpenSeconds: 2.0,
  // The bulkhead corner starts this long after the push begins for a player who hangs back.
  breachDelaySeconds: 12.0,
  // At the sealed bulkhead, with nowhere left to go.
  bulkheadReachX: -24.4,
  // West side of the first queue barriers, where the crouch hint makes sense.
  coverZone: Object.freeze({ minX: -58.4, maxX: -56.2, minZ: 2.0, maxZ: 5.0 }),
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

const S1_ENEMY_BOUNDS = Object.freeze({ minX: -61.6, maxX: -20.8, minZ: -19.6, maxZ: 15.6 });
// The push group starts outside the atrium, in the alcove behind the mezzanine door.
const S1_PUSH_BOUNDS = Object.freeze({ ...S1_ENEMY_BOUNDS, minZ: -24.0 });

// The AI only steers straight, so the second wave is walked out of the alcove, along the north deck,
// off the open end of the east wing and on to the H2 doorway.
const S1_PUSH_ROUTE = Object.freeze(
  [[-41.0, -18.5], [-31.0, -17.5], [-31.0, -7.0], [-30.0, 0.0]].map(([x, z]) => Object.freeze({ x, z }))
);

const trooper = (n, x, y, z, extra) =>
  Object.freeze({
    id: `sealing-s1-asf-${n}`,
    variant: 'asf',
    timeline: 1,
    x,
    y,
    z,
    yaw: 0.0,
    bounds: S1_ENEMY_BOUNDS,
    coverInBounds: true,
    ...extra,
  });

// First wave: three ASF troopers spread across the east half of the atrium.
// They face South until the mission alerts them.
export const S1_CONTACT_ENEMY_SPECS = Object.freeze([
  trooper(1, -33.0, 0.0, -5.0),
  trooper(2, -33.5, 0.0, 6.0),
  trooper(5, -42.0, 0.0, 11.5),
]);

// Second wave: three troopers stacked behind the mezzanine door. They breach, cross the deck and drop
// behind the player to corner them against the bulkhead.
const PUSH = { bounds: S1_PUSH_BOUNDS, route: S1_PUSH_ROUTE };
export const S1_PUSH_ENEMY_SPECS = Object.freeze([
  trooper(3, -41.0, 4.0, -21.3, PUSH),
  trooper(4, -41.0, 4.0, -22.4, PUSH),
  trooper(6, -41.0, 4.0, -23.5, PUSH),
]);

export const S1_ENEMY_SPECS = Object.freeze([...S1_CONTACT_ENEMY_SPECS, ...S1_PUSH_ENEMY_SPECS]);

// Cover behind the atrium blocks and barriers. None on the mezzanine: the AI picks cover in plan view
// and cannot climb to it.
export const S1_COVER_POINTS = Object.freeze(
  [
    ['barrier-n', -33.9, -3.3],
    ['barrier-s', -33.9, 3.3],
    ['full-ne', -36.0, -7.5],
    ['full-se', -35.1, 7.0],
    ['kiosk', -42.8, 1.2],
    ['pallet-n', -43.4, -7.1],
    ['pallet-s', -43.4, 9.7],
    ['pallet-se', -32.0, 10.8],
  ].map(([id, x, z]) => Object.freeze({ id: `now-s1-cov-${id}`, timeline: 1, x, y: 0.0, z }))
);

// Armor pickups: one in the far south-west of the atrium, one in the corner of the vestibule where
// the player ends up cornered. Both sit off the centre line.
export const S1_ARMOR_SPECS = Object.freeze([
  Object.freeze({ id: 'sealing-s1-armor-crate', timeline: 1, x: -57.0, y: 0.0, z: 12.8 }),
  Object.freeze({ id: 'sealing-s1-armor-bulkhead', timeline: 1, x: -22.5, y: 0.0, z: 3.8 }),
]);

// Mezzanine door geometry constants (slides along +X into the North wall pocket).
const DECK_Y = 4.0;
const SIDE_DOOR_CLOSED_X = -41.0;
const SIDE_DOOR_OPEN_X = -39.1;
const SIDE_DOOR_Y = 5.22;
const SIDE_DOOR_Z = -20.06;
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

  nowBox('floor', 'asphalt', [-66.6, -19.8], [-0.5, 0], [-20.5, 16.5], 'floor', { castShadow: false, boxUvScale: 0.32 });

  // Doorway into the pod room (sealing/podBay.js).
  nowPair('west-wall', 'nowConcrete', [-66.5, -66.0], [0, 3.3], [1.1, 2.6]);
  nowBox('west-lintel', 'nowConcrete', [-66.5, -66.0], [2.6, 3.3], [-1.1, 1.1]);

  // H1 dogleg: the atrium door is offset south, so the pod room cannot see into the atrium.
  nowBox('h1-wall-n', 'nowConcrete', [-66.0, -62.5], [0, 3], [-2.5, -2]);
  nowBox('h1-wall-s', 'nowConcrete', [-66.5, -62.5], [0, 3], [5.5, 6]);
  nowBox('h1-wall-w', 'nowConcrete', [-66.5, -66.0], [0, 3.3], [4.7, 5.5]);
  nowBox('h1-ceiling', 'nowConcreteDark', [-66.5, -62.5], [3, 3.5], [-2.5, 6], 'ceiling', FLAT);

  // Ration line atrium.
  nowBox('atrium-west-n', 'nowConcrete', [-62.5, -62.0], [0, 8], [-20.5, 2]);
  nowBox('atrium-west-s', 'nowConcrete', [-62.5, -62.0], [0, 8], [5.5, 16.5]);
  nowBox('atrium-west-header', 'nowConcrete', [-62.5, -62.0], [3, 8], [2, 5.5]);
  nowBox('atrium-south', 'nowConcrete', [-62.5, -28.5], [0, 8], [16, 16.5]);
  nowBox('atrium-north-w', 'nowConcrete', [-62.5, -41.95], [0, 8], [-20.5, -20]);
  nowBox('atrium-north-e', 'nowConcrete', [-40.05, -28.5], [0, 8], [-20.5, -20]);
  nowBox('atrium-north-sill', 'nowConcrete', [-41.95, -40.05], [0, DECK_Y], [-20.5, -20]);
  nowBox('atrium-north-lintel', 'nowConcreteDark', [-41.95, -40.05], [6.45, 8], [-20.5, -20]);
  nowBox('atrium-east-n', 'nowConcrete', [-29.0, -28.5], [0, 8], [-20.5, -2.5]);
  nowBox('atrium-east-s', 'nowConcrete', [-29.0, -28.5], [0, 8], [2.5, 16.5]);
  nowBox('atrium-east-header', 'nowConcrete', [-29.0, -28.5], [3, 8], [-2.5, 2.5]);
  nowBox('atrium-ceiling', 'nowConcreteDark', [-62.5, -28.5], [8, 8.5], [-20.5, 16.5], 'ceiling', FLAT);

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
  const SLAB = [DECK_Y - 0.3, DECK_Y];
  nowBox('deck', 'nowConcreteDark', [-62, -29], SLAB, [-20, -15], 'floor');
  nowBox('deck-west', 'nowConcreteDark', [-62, -57], SLAB, [-15, -4], 'floor');
  nowBox('deck-east', 'nowConcreteDark', [-34, -29], SLAB, [-15, -8], 'floor');
  // Two stairs climbing North: 14 risers of 0.286 m (under the 0.35 m step limit), 0.4 m treads.
  for (const [name, x, foot] of [['stair', [-62, -59], 1.6], ['stair-b', [-50, -47], -9.4]]) {
    for (let i = 0; i < 14; i++) {
      const cz = foot - 0.4 * (i + 0.5);
      nowBox(`${name}-${i + 1}`, 'nowConcrete', x, [0, (DECK_Y / 14) * (i + 1)], [cz - 0.21, cz + 0.21], 'step');
    }
  }

  // Rails: short steel panels with open bays, under a thin solid top bar that stops a walk off the
  // edge. The gaps with no rail at all are the drop edges. Each run is [fixed coordinate, from, to].
  const railTop = DECK_Y + 0.9;
  const rail = (id, alongX, at, from, to) => {
    const place = (part, mat, a, b, y, half, opts) => {
      const across = [at - half, at + half];
      nowBox(`${id}-${part}`, mat, alongX ? [a, b] : across, y, alongX ? across : [a, b], 'cover', opts);
    };
    place('bar', 'safetyYellow', from, to, [railTop, railTop + 0.04], 0.03, { castShadow: false, boxUvScale: 0.9 });
    const bays = Math.max(1, Math.round((to - from) / 4));
    const span = (to - from) / bays;
    for (let i = 0; i < bays; i++) {
      const mid = from + span * (i + 0.5);
      const half = Math.min(span, 1.6) / 2;
      place(`panel-${i + 1}`, 'authoritySteel', mid - half, mid + half, [DECK_Y, railTop], 0.05, { boxUvScale: 0.55 });
    }
    for (let i = 0; i <= bays; i++) {
      const c = THREE.MathUtils.clamp(from + span * i, from + 0.03, to - 0.03);
      trim('darkSteel', alongX ? c : at, DECK_Y + 0.45, alongX ? at : c, 0.06, 0.9, 0.06);
    }
  };
  rail('rail-n1', true, -15.05, -57, -56);
  rail('rail-n2', true, -15.05, -51, -50);
  rail('rail-n3', true, -15.05, -47, -34);
  rail('rail-w1', false, -57.05, -15, -13);
  rail('rail-w2', false, -57.05, -9, -4);
  rail('rail-w3', true, -4.05, -59, -57);
  rail('rail-e', false, -33.95, -15, -8);

  // Yellow lips on the three drop edges and a band under the north deck.
  trim('safetyYellow', -53.5, DECK_Y + 0.01, -15.2, 5, 0.02, 0.36);
  trim('safetyYellow', -57.2, DECK_Y + 0.01, -11, 0.36, 0.02, 4);
  trim('safetyYellow', -31.5, DECK_Y + 0.01, -8.2, 5, 0.02, 0.36);
  trim('safetyYellow', -45.5, DECK_Y - 0.15, -14.98, 23, 0.14, 0.04);
  for (const [i, [px, pz]] of [
    [-57.2, -15.2], [-42, -15.2], [-34.2, -15.2], [-57.2, -6], [-34.2 + 0.4, -8.2],
  ].entries()) {
    nowBox(`deck-post-${i + 1}`, 'darkSteel', [px - 0.15, px + 0.15], [0, DECK_Y - 0.3], [pz - 0.15, pz + 0.15], 'column');
  }

  nowBox('alcove-floor', 'nowConcreteDark', [-42.4, -39.6], SLAB, [-24.2, -20.5], 'floor', FLAT);
  nowBox('alcove-ceiling', 'nowConcreteDark', [-42.4, -39.6], [6.5, 6.8], [-24.2, -20.5], 'ceiling', FLAT);
  nowBox('alcove-w', 'nowConcreteDark', [-42.35, -41.95], [3.7, 6.8], [-24.2, -20.5]);
  nowBox('alcove-e', 'nowConcreteDark', [-40.05, -39.65], [3.7, 6.8], [-24.2, -20.5]);
  nowBox('alcove-back', 'nowConcreteDark', [-42.4, -39.6], [3.7, 6.8], [-24.6, -24.2]);
  // Steel door frame and threshold. The lamp over the door is the breach warning lamp further down.
  for (const jx of [-41.94, -40.06]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', jx, SIDE_DOOR_Y, -19.98, 0.16, SIDE_DOOR_H, 0.32, { bevel: 0.02 });
  }
  batcher.addBox(LAYER_NOW, 'darkSteel', -41, 6.5, -19.96, 2.12, 0.16, 0.34, { bevel: 0.02 });
  trim('safetyYellow', -41, DECK_Y + 0.015, -20.02, 1.84, 0.03, 0.24);

  // =========================================================================
  // 4. ATRIUM COVER
  // =========================================================================
  // Full cover, 2.4 m.
  for (const [id, x, z] of [
    ['block-nw', [-54, -51.8], [-7.5, -6.5]],
    ['block-ne', [-39, -36.8], [-8, -7]],
    ['block-sw', [-53, -50.8], [8, 9]],
    ['block-se', [-38, -35.8], [6.5, 7.5]],
  ]) {
    nowBox(id, 'nowConcreteDark', x, [0, 2.4], z, 'cover', { bevel: 0.04 });
    const cx = (x[0] + x[1]) / 2;
    const cz = (z[0] + z[1]) / 2;
    trim('safetyYellow', cx, 0.3, cz, x[1] - x[0] + 0.04, 0.24, z[1] - z[0] + 0.04);
    trim('darkSteel', cx, 2.42, cz, x[1] - x[0] + 0.08, 0.08, z[1] - z[0] + 0.08);
    for (const s of [-1, 1]) glow('coldLedEmissive', cx, 1.9, cz + s * ((z[1] - z[0]) / 2 + 0.02), 1.4, 0.07, 0.03);
  }
  // Crouch cover, 1.15 m: queue barriers either side.
  for (const [id, x, z] of [
    ['barrier-w-s', [-56.2, -55.85], [2, 5]],
    ['barrier-w-n', [-55, -54.65], [-5, -2]],
    ['barrier-e-n', [-35, -34.65], [-4.8, -1.8]],
    ['barrier-e-s', [-35, -34.65], [1.8, 4.8]],
  ]) {
    nowBox(id, 'authoritySteel', x, [0, 1.15], z, 'cover', { bevel: 0.025, boxUvScale: 0.55 });
    trim('safetyYellow', (x[0] + x[1]) / 2, 1.13, (z[0] + z[1]) / 2, 0.38, 0.07, z[1] - z[0] + 0.02);
  }
  const pallets = [
    ['pallet-n', [-46, -44.2], [-7.8, -6.4]],
    ['pallet-s', [-46, -44.2], [9, 10.4]],
    ['pallet-sw', [-58, -56.2], [10.5, 11.9]],
    ['pallet-se', [-34, -32.8], [10, 11.6]],
  ];
  for (const [id, x, z] of pallets) {
    nowBox(id, 'authoritySteel', x, [0, 1.15], z, 'cover', { bevel: 0.03, boxUvScale: 0.55 });
    const cx = (x[0] + x[1]) / 2;
    const cz = (z[0] + z[1]) / 2;
    const w = x[1] - x[0];
    const d = z[1] - z[0];
    trim('darkSteel', cx, 0.06, cz, w + 0.1, 0.12, d + 0.1);
    trim('darkSteel', cx, 0.6, cz, w + 0.03, 0.05, d + 0.03);
    trim('safetyYellow', cx - w * 0.28, 0.585, cz, 0.09, 1.15, d + 0.05);
    trim('safetyYellow', cx + w * 0.28, 0.585, cz, 0.09, 1.15, d + 0.05);
  }
  // Central ration kiosk with a mast, lit warm so it reads as the landmark of the room.
  nowBox('kiosk', 'nowConcreteDark', [-46.5, -43.5], [0, 2.6], [-0.5, 3], 'cover', { bevel: 0.03 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -45, 2.66, 1.25, 3.34, 0.14, 3.84, { bevel: 0.02 });
  batcher.addBox(LAYER_NOW, 'authoritySteel', -46.53, 1.6, 1.25, 0.1, 0.9, 2.2, { bevel: 0.015 });
  batcher.addBox(LAYER_NOW, 'darkSteel', -46.64, 1.08, 1.25, 0.32, 0.08, 2.5, { bevel: 0.015 });
  for (const [sx, sz] of [[-46.56, 1.25], [-43.44, 1.25]]) glow('sodiumEmissive', sx, 2.24, sz, 0.08, 0.08, 2.4);
  nowBox('kiosk-mast', 'darkSteel', [-45.15, -44.85], [2.6, 5.5], [1.1, 1.4], 'column');
  batcher.addBox(LAYER_NOW, 'darkSteel', -45, 4.3, 1.25, 0.14, 1.3, 2.0, { bevel: 0.015 });
  addSignPlane(LAYER_NOW, 'noticeCorridorRation', 1.75, 1.16, [-45.09, 4.3, 1.25], -Math.PI * 0.5);
  addSignPlane(LAYER_NOW, 'noticeCurfew', 1.75, 1.16, [-44.91, 4.3, 1.25], Math.PI * 0.5);
  glow('sodiumEmissive', -45, 5.56, 1.25, 0.5, 0.12, 0.5);

  // Vestibule crates: the last cover before the bulkhead.
  nowPair('vestibule-crate', 'authoritySteel', [-24.4, -23.4], [0, 1], [2.7, 3.7], 'cover', { bevel: 0.025, boxUvScale: 0.55 });
  for (const s of [-1, 1]) trim('safetyYellow', -23.9, 0.9, s * 3.2, 1.03, 0.07, 1.03);

  // =========================================================================
  // 5. DRESSING, LIGHT FIXTURES AND WAYFINDING
  // =========================================================================
  // Dark dado band around the atrium and overhead steel ribs.
  trim('nowConcreteDark', -45.5, 0.48, 15.98, 33, 0.96, 0.08);
  trim('nowConcreteDark', -45.5, 0.48, -19.98, 33, 0.96, 0.08);
  trim('nowConcreteDark', -61.98, 0.48, -9, 0.08, 0.96, 22);
  trim('nowConcreteDark', -61.98, 0.48, 10.75, 0.08, 0.96, 10.5);
  trim('nowConcreteDark', -29.02, 0.48, 9.25, 0.08, 0.96, 13.5);
  trim('nowConcreteDark', -29.02, 0.48, -11.25, 0.08, 0.96, 17.5);
  for (const px of [-59, -51.5, -44, -36.5]) {
    trim('darkSteel', px, 7.82, -2, 0.3, 0.36, 36);
    batcher.addBox(LAYER_NOW, 'nowConcreteDark', px, 4, 15.9, 0.4, 8, 0.22, { bevel: 0.02 });
  }
  trim('ductMetal', -45.5, 7.3, 15.5, 33, 0.6, 0.6, { boxUvScale: 0.5 });
  trim('ductMetal', -29.4, 7.3, -2, 0.5, 0.5, 35.9, { boxUvScale: 0.5 });

  // Closed ration hatches on the South wall and under the mezzanine (shutter, counter, red pip).
  for (const [hx, hz, inward] of [
    [-53, 15.94, -1], [-45, 15.94, -1], [-37, 15.94, -1], [-54, -19.94, 1], [-44, -19.94, 1], [-36, -19.94, 1],
  ]) {
    batcher.addBox(LAYER_NOW, 'darkSteel', hx, 1.56, hz, 1.56, 1.18, 0.14, { bevel: 0.02 });
    batcher.addBox(LAYER_NOW, 'authoritySteel', hx, 1.56, hz + inward * 0.03, 1.34, 0.96, 0.1, { bevel: 0.015 });
    batcher.addBox(LAYER_NOW, 'darkSteel', hx, 1.56, hz + inward * 0.09, 1.42, 0.1, 0.06, {});
    batcher.addBox(LAYER_NOW, 'darkSteel', hx, 0.96, hz + inward * 0.14, 1.64, 0.08, 0.32, { bevel: 0.015 });
    glow('redStatusEmissive', hx, 2.22, hz + inward * 0.06, 0.34, 0.06, 0.06);
  }

  // Floor: two queue lines from the atrium door to the bulkhead (broken at the kiosk), chevrons East.
  for (const s of [-1, 1]) {
    trim('safetyYellow', -32.35, 0.008, s * 1.16, 22.3, 0.016, 0.1);
    trim('safetyYellow', -53.6, 0.008, s * 1.16, 13.8, 0.016, 0.1);
  }
  for (const cx of [-58, -52, -41, -36, -31, -27]) {
    for (const ox of [-0.45, 0.45]) {
      for (const s of [-1, 1]) {
        trim('safetyYellow', cx + ox, 0.012, s * 0.28, 0.86, 0.024, 0.15, { rot: [0, s * 0.8, 0] });
      }
    }
  }

  // Teal guide lights: floor dashes beside the queue lines, then solid strips through the second hall.
  for (const s of [-1, 1]) {
    for (const gx of [-60, -56, -52, -48, -42, -38, -34, -30, -24, -22]) {
      glow('tealStatus', gx, 0.015, s * 1.28, 0.9, 0.03, 0.06);
    }
    glow('tealStatus', -27, 0.12, s * 2.48, 3, 0.05, 0.04);
  }

  // Cold LED fixtures: hall ceilings, the West pendant, and strips up the stairs and along the deck.
  for (const [lx, ly, lz] of [[-64.2, 2.94, 2], [-56, 6, 3], [-22.6, 3.12, 0]]) {
    trim('darkSteel', lx, ly, lz, 1.55, 0.12, 0.34);
    glow('coldLedEmissive', lx, ly - 0.08, lz, 1.38, 0.06, 0.18);
  }
  trim('darkSteel', -56, 7.03, 3, 0.06, 1.94, 0.06);
  for (const s of [-1, 1]) glow('coldLedEmissive', -23, 2.7, s * 4.96, 2.2, 0.06, 0.06);
  glow('coldLedEmissive', -61.96, 2.5, -10, 0.05, 0.07, 4.4);
  glow('coldLedEmissive', -61.96, 6.2, -12, 0.05, 0.07, 4.4);
  for (const x of [-55, -48, -35]) glow('coldLedEmissive', x, 6.4, -19.96, 4, 0.07, 0.05);
  glow('coldLedEmissive', -48.5, DECK_Y - 0.34, -16, 16, 0.05, 0.08);

  // Warm sodium pendant over the kiosk (pooled PointLight 0).
  trim('darkSteel', -45, 7.25, 0.5, 0.06, 1.5, 0.06);
  trim('darkSteel', -45, 6.62, 0.5, 1.3, 0.2, 0.7);
  glow('sodiumEmissive', -45, 6.5, 0.5, 1.1, 0.09, 0.5);

  // The way on: amber lamp, teal edge strips and the bulkhead sign around the H2 doorway.
  glow('sodiumEmissive', -29.1, 3.12, 0, 0.14, 0.12, 4.6);
  for (const s of [-1, 1]) glow('tealStatus', -29.04, 1.5, s * 2.56, 0.08, 3, 0.08);
  batcher.addBox(LAYER_NOW, 'darkSteel', -29.06, 4.1, 0, 0.1, 1.28, 3.6, { bevel: 0.015 });
  addSignPlane(LAYER_NOW, 'signBulkhead17', 3.42, 1.14, [-29.13, 4.1, 0], -Math.PI * 0.5);
  glow('sodiumEmissive', -27, 2.95, 0, 0.74, 0.08, 0.36);

  // Route signs: on the north-east block facing the lane, and on the North wall of the second hall.
  addSignPlane(LAYER_NOW, 'signRouteBulkhead', 0.72, 0.48, [-37.9, 1.55, -6.97], 0);
  addSignPlane(LAYER_NOW, 'signRouteBulkhead', 0.84, 0.56, [-26.95, 1.75, -2.48], 0);

  // Stencilled ration and curfew notices (shared sign batch buckets).
  addSignPlane(LAYER_NOW, 'noticeCorridorRation', 1.75, 1.16, [-64.2, 1.78, -1.97], 0);
  addSignPlane(LAYER_NOW, 'noticeCurfew', 1.65, 1.1, [-64.2, 1.78, 5.47], Math.PI);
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
  lampParts[0].translate(SIDE_DOOR_CLOSED_X, 6.38, -19.75);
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
  collisionThen.addFromCenterSize(-46.2, 4.5, -4, 40.6, 9, 42, { id: 'sealing-s1-then-bound', tag: 'bound' });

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
