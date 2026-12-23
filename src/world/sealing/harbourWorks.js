import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FINALE, buildStackFinale } from './stackFinale.js';

export { FINALE };

// The Sealing, Section 4: the Harbour Works, east of the scrubber vestibule.
// THEN 2411 is the open harbour: Customs Quay, the fish quay and its timber pier over the inlet,
// the breakwater and the lighthouse at its end. NOW 2650 is the Arc poured over it: the pump
// gallery, the intake hall with its open trench, the breakwater culvert and the Lamp Stack, the
// lighthouse sealed inside a concrete stack. Both eras share one footprint, so the shift rules are:
// - open water in 2411 has no floor, so a shift into it is refused;
// - the 2411 fish pier crosses the 2650 intake trench;
// - the 2650 culvert floor crosses the 2411 storm breach in the breakwater;
// - the jammed 2650 culvert shutter is open breakwater in 2411;
// - the 2411 lighthouse stair climbs to the 2650 lamp deck, whose own stair has collapsed.

const PIER_HALF = 1.6; // fish pier half width (z), centred on z = 0

export const S4_BOUNDS = Object.freeze({
  minX: 25.7,
  maxX: 114.6,
  // NOW pump gallery
  galleryMinX: 26.0,
  galleryMaxX: 40.0,
  galleryMinZ: -4.4,
  galleryMaxZ: 5.2,
  // NOW intake hall and its trench (THEN fish quay and inlet)
  hallMinX: 40.6,
  hallMaxX: 68.0,
  hallMinZ: -16.0,
  hallMaxZ: 10.0,
  trenchMinX: 50.0,
  trenchMaxX: 56.0,
  pierHalfZ: PIER_HALF,
  // breakwater (THEN) and culvert (NOW)
  culvertMinZ: -14.0,
  culvertMaxZ: -10.0,
  breachMinX: 76.0,
  breachMaxX: 80.0,
  shutterX: 86.2,
  // Lamp Stack (NOW) and lighthouse yard (THEN)
  stackMinX: 94.6,
  stackMaxX: 114.0,
  stackMinZ: -22.0,
  stackMaxZ: -2.0,
  towerX: 104.0,
  towerZ: -12.0,
  deckY: 10.5,
  deckMinX: 107.4,
  crewDoorMinX: 109.4,
  crewDoorMaxX: 112.2,
});

export const S4_SPAWNS = Object.freeze({
  // Checkpoint 4: inside the NOW pump gallery, the vestibule door shut behind.
  pumpGallery: Object.freeze({ x: 28.6, y: 0.0, z: 0.4, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Gallery east end in front of the jammed shutter (open quay in THEN).
  galleryShutter: Object.freeze({ x: 38.6, y: 0.0, z: 0.4, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // West edge of the intake hall, open in both eras.
  intakeWest: Object.freeze({ x: 42.0, y: 0.0, z: 0.4, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // On the 2411 fish pier over the inlet (open trench, no floor, in NOW).
  pierMid: Object.freeze({ x: 53.0, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // East floor of the intake hall, open in both eras.
  intakeEast: Object.freeze({ x: 58.4, y: 0.0, z: 0.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Checkpoint 5: the head of the breakwater, the lighthouse straight ahead in 2411.
  breakwater: Object.freeze({ x: 69.6, y: 0.0, z: -12.0, yaw: -Math.PI * 0.5, pitch: 0.04 }),
  // West lip of the 2411 storm breach (continuous culvert floor in NOW).
  breachWest: Object.freeze({ x: 75.2, y: 0.0, z: -12.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Middle of the breach: culvert floor in NOW, open sea in THEN.
  breachMid: Object.freeze({ x: 78.0, y: 0.0, z: -12.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // West of the jammed culvert shutter (open breakwater in THEN).
  shutterWest: Object.freeze({ x: 85.2, y: 0.0, z: -12.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Checkpoint 6: inside the Lamp Stack at the culvert mouth.
  lampStack: Object.freeze({ x: 96.4, y: 0.0, z: -12.0, yaw: -Math.PI * 0.5, pitch: 0.02 }),
  // Inside the 2411 lighthouse door, at the foot of the stair.
  towerFoot: Object.freeze({ x: 102.4, y: 0.0, z: -11.2, yaw: Math.PI, pitch: 0.02 }),
  // On the 2411 lighthouse balcony at the top door, over the 2650 lamp deck.
  towerTop: Object.freeze({ x: 108.0, y: 10.5, z: -13.7, yaw: -Math.PI * 0.5, pitch: 0.0 }),
  // Wren's crew door at the foot of the stack (NOW).
  crewDoor: Object.freeze({ x: 110.8, y: 0.0, z: -4.6, yaw: 0.0, pitch: 0.02 }),
  // Checkpoint 7: west of the stack's core, facing the sealed lighthouse door (open in 2411).
  chargeStart: Object.freeze({ x: 98.4, y: 0.0, z: -12.0, yaw: -Math.PI * 0.5, pitch: 0.06 }),
  // On the lamp deck behind the charge, facing the breach.
  chargePush: Object.freeze({ x: 108.6, y: 10.5, z: -18.0, yaw: -Math.PI * 0.5, pitch: -0.05 }),
});

export const S4_TRIGGERS = Object.freeze({
  galleryEnterX: 27.6, // NOW, past the vestibule door, which then shuts
  intakeEnterX: 41.0,
  breakwaterEnterX: 68.6,
  stackEnterX: 95.2,
  crewDoor: Object.freeze({ minX: 109.2, maxX: 112.4, minZ: -4.4, maxZ: -2.0 }),
  // The round hatch at the end of the crew passage, out of the section into the Scrubber Halls.
  hatch: Object.freeze({ x: 110.8, z: 4.6, halfX: 1.4, reach: 1.5 }),
  // Crew caches: pump gallery (NOW), harbour start on Customs Quay (THEN), and Lamp Stack south wall before last stand (NOW).
  cache: Object.freeze({ id: 'gallery', timeline: 1, x: 30.2, z: 4.2, radius: 1.7 }),
  harbourCache: Object.freeze({ id: 'harbour', timeline: 0, x: 42.4, z: 3.8, radius: 2.0 }),
  stackCache: Object.freeze({ id: 'stack', timeline: 1, x: 106.4, z: -2.6, radius: 1.7 }),
});

// The sealed NOW rooms, west to east: each is its own batch, drawn only while the camera is
// between seenFromX and seenToX (through the open east portal of the market, the culvert mouths).
const NOW_ZONES = Object.freeze([
  Object.freeze({ id: 'gallery', maxX: 40.3, seenFromX: 8.0, seenToX: 41.2 }),
  Object.freeze({ id: 'intake', maxX: 68.3, seenFromX: 39.6, seenToX: 97.0 }),
  Object.freeze({ id: 'culvert', maxX: 94.3, seenFromX: 40.6, seenToX: 200 }),
  Object.freeze({ id: 'stack', maxX: 1e9, seenFromX: 64.0, seenToX: 200 }),
]);

// Lighting zone for a point in the harbour, or null west of it.
export function harbourZoneFor(x) {
  if (x < 25.9) return null;
  if (x < 40.3) return 'harbour-gallery';
  if (x < 68.3) return 'harbour-intake';
  if (x < 94.3) return 'harbour-breakwater';
  return 'harbour-stack';
}

// Cover points for the soldiers in both eras. The soldiers pick cover in plan view and cannot climb,
// so there are none on the gantry; each sits on the far side of its cover from the west approach.
export const S4_COVER_POINTS = Object.freeze([
  // NOW intake hall, west floor (used when the soldiers push across)
  Object.freeze({ id: 'now-s4-cov-manifold', timeline: 1, x: 45.0, y: 0.0, z: -3.9 }),
  Object.freeze({ id: 'now-s4-cov-cartridges', timeline: 1, x: 47.0, y: 0.0, z: 3.8 }),
  // NOW intake hall, east floor
  Object.freeze({ id: 'now-s4-cov-block-n', timeline: 1, x: 61.6, y: 0.0, z: -3.3 }),
  Object.freeze({ id: 'now-s4-cov-block-s', timeline: 1, x: 63.0, y: 0.0, z: 4.0 }),
  Object.freeze({ id: 'now-s4-cov-block-e', timeline: 1, x: 66.6, y: 0.0, z: -0.3 }),
  Object.freeze({ id: 'now-s4-cov-crates-se', timeline: 1, x: 67.5, y: 0.0, z: 6.0 }),
  // THEN fish quay
  Object.freeze({ id: 'then-s4-cov-netrack', timeline: 0, x: 60.5, y: 0.0, z: -7.8 }),
  Object.freeze({ id: 'then-s4-cov-fishcrates', timeline: 0, x: 61.6, y: 0.0, z: 1.8 }),
  Object.freeze({ id: 'then-s4-cov-cratestack', timeline: 0, x: 64.2, y: 0.0, z: -0.2 }),
  Object.freeze({ id: 'then-s4-cov-boat', timeline: 0, x: 64.2, y: 0.0, z: -4.7 }),
  Object.freeze({ id: 'then-s4-cov-table', timeline: 0, x: 61.0, y: 0.0, z: 6.3 }),
  // Breakwater (THEN) and culvert (NOW)
  Object.freeze({ id: 'then-s4-cov-bw-block', timeline: 0, x: 89.8, y: 0.0, z: -10.8 }),
  Object.freeze({ id: 'now-s4-cov-culvert-rib-a', timeline: 1, x: 82.4, y: 0.0, z: -13.4 }),
  Object.freeze({ id: 'now-s4-cov-culvert-rib-b', timeline: 1, x: 79.4, y: 0.0, z: -10.6 }),
  // Lamp Stack (NOW) and lighthouse yard (THEN)
  Object.freeze({ id: 'now-s4-cov-stack-barrier-n', timeline: 1, x: 100.6, y: 0.0, z: -18.4 }),
  Object.freeze({ id: 'now-s4-cov-stack-barrier-s', timeline: 1, x: 101.0, y: 0.0, z: -5.4 }),
  Object.freeze({ id: 'now-s4-cov-stack-crates', timeline: 1, x: 112.6, y: 0.0, z: -17.4 }),
  // West faces too, for the troopers coming out of the culvert at Holt by the crew door.
  Object.freeze({ id: 'now-s4-cov-stack-barrier-n-w', timeline: 1, x: 97.4, y: 0.0, z: -18.4 }),
  Object.freeze({ id: 'now-s4-cov-stack-barrier-s-w', timeline: 1, x: 97.8, y: 0.0, z: -5.4 }),
  Object.freeze({ id: 'now-s4-cov-stack-rubble-w', timeline: 1, x: 100.4, y: 0.0, z: -3.2 }),
  Object.freeze({ id: 'then-s4-cov-cottage', timeline: 0, x: 101.0, y: 0.0, z: -4.4 }),
  Object.freeze({ id: 'then-s4-cov-yard-wall', timeline: 0, x: 110.4, y: 0.0, z: -20.0 }),
]);

const asf = (id, timeline, x, y, z, bounds, extra = {}) =>
  Object.freeze({ id: `sealing-s4-asf-${id}`, variant: 'asf', timeline, x, y, z, yaw: Math.PI * 0.5, bounds, coverInBounds: true, ...extra });
const route = (pts) => Object.freeze(pts.map(([x, z]) => Object.freeze({ x, z })));

// Intake hall. THEN: three on the fish quay, shooting across the inlet at the pier. NOW: two behind
// the intake blocks on the east floor and two holding the east gantry over the trench.
const THEN_QUAY = Object.freeze({ minX: 56.8, maxX: 67.6, minZ: -15.6, maxZ: 8.0 });
const NOW_EAST_FLOOR = Object.freeze({ minX: 56.8, maxX: 67.6, minZ: -12.4, maxZ: 9.6 });
const NOW_GANTRY = Object.freeze({ minX: 57.6, maxX: 67.6, minZ: -15.6, maxZ: -13.4 });
export const S4_INTAKE_THEN_SPECS = Object.freeze([
  asf('q1', 0, 61.6, 0.0, 1.8, THEN_QUAY),
  asf('q2', 0, 60.6, 0.0, -7.8, THEN_QUAY),
  asf('q3', 0, 64.4, 0.0, -0.2, THEN_QUAY),
]);
export const S4_INTAKE_NOW_SPECS = Object.freeze([
  asf('h1', 1, 61.8, 0.0, -3.3, NOW_EAST_FLOOR),
  asf('h2', 1, 63.2, 0.0, 4.2, NOW_EAST_FLOOR),
  asf('g1', 1, 60.2, 3.6, -14.4, NOW_GANTRY),
  asf('g2', 1, 65.2, 3.6, -14.6, NOW_GANTRY),
]);
// Reinforcements once the hall thins out: two up the breakwater in THEN, two out of the culvert in NOW.
export const S4_INTAKE_REINF_SPECS = Object.freeze([
  asf('r1', 0, 74.0, 0.0, -11.4, { ...THEN_QUAY, maxX: 75.0, minZ: -14.0 }, { route: route([[67.0, -11.6], [63.0, -7.0]]) }),
  asf('r2', 0, 75.0, 0.0, -12.8, { ...THEN_QUAY, maxX: 75.0, minZ: -14.0 }, { route: route([[67.0, -12.6], [67.1, -5.0], [67.1, 1.2], [64.8, 2.6]]) }),
  asf('r3', 1, 74.0, 0.0, -11.2, { ...NOW_EAST_FLOOR, maxX: 75.0, minZ: -13.6 }, { route: route([[67.4, -11.6], [62.6, -6.4]]) }),
  asf('r4', 1, 75.2, 0.0, -12.8, { ...NOW_EAST_FLOOR, maxX: 75.0, minZ: -13.6 }, { route: route([[67.4, -12.4], [66.6, -2.0], [66.8, 5.4]]) }),
]);
// Breakwater: two in THEN beyond the breach (a long, open sight line); two in the NOW culvert (close).
export const S4_BREAKWATER_SPECS = Object.freeze([
  asf('b1', 0, 89.8, 0.0, -10.8, Object.freeze({ minX: 80.8, maxX: 93.6, minZ: -14.0, maxZ: -10.0 })),
  asf('b2', 0, 92.6, 0.0, -13.2, Object.freeze({ minX: 80.8, maxX: 93.6, minZ: -14.0, maxZ: -10.0 })),
  asf('c1', 1, 82.6, 0.0, -13.3, Object.freeze({ minX: 69.2, maxX: 85.6, minZ: -13.6, maxZ: -10.4 })),
  asf('c2', 1, 84.8, 0.0, -10.9, Object.freeze({ minX: 69.2, maxX: 85.6, minZ: -13.6, maxZ: -10.4 })),
]);
// The last stand in the Lamp Stack (NOW). They come out of the culvert mouth in two waves, and a
// boarding party comes in through the blown east wall onto the lamp deck over Holt's head.
const STACK_FLOOR = Object.freeze({ minX: 86.0, maxX: 113.4, minZ: -21.6, maxZ: -2.6 });
const STACK_DECK = Object.freeze({ minX: 108.0, maxX: 113.6, minZ: -21.6, maxZ: -2.4 });
export const S4_STACK_WAVE1_SPECS = Object.freeze([
  asf('s1', 1, 90.6, 0.0, -11.4, STACK_FLOOR, { route: route([[96.4, -11.6], [97.6, -16.4]]) }),
  asf('s2', 1, 89.4, 0.0, -12.8, STACK_FLOOR, { route: route([[96.4, -12.6], [97.6, -7.0]]) }),
  asf('s3', 1, 88.2, 0.0, -12.0, STACK_FLOOR, { route: route([[96.6, -12.0], [99.4, -13.0]]) }),
]);
export const S4_STACK_DECK_SPECS = Object.freeze([
  asf('d1', 1, 113.2, S4_BOUNDS.deckY, -19.2, STACK_DECK, { yaw: -Math.PI * 0.5, route: route([[111.4, -19.6], [109.2, -20.6]]) }),
  asf('d2', 1, 113.2, S4_BOUNDS.deckY, -16.6, STACK_DECK, { yaw: -Math.PI * 0.5, route: route([[111.6, -15.6], [109.0, -7.0]]) }),
  asf('d3', 1, 113.0, S4_BOUNDS.deckY, -17.9, STACK_DECK, { yaw: -Math.PI * 0.5, route: route([[111.8, -17.0], [109.4, -4.0]]) }),
]);
export const S4_STACK_WAVE2_SPECS = Object.freeze([
  asf('s4', 1, 90.0, 0.0, -11.0, STACK_FLOOR, { route: route([[96.2, -11.0], [99.0, -19.6]]) }),
  asf('s5', 1, 88.8, 0.0, -13.2, STACK_FLOOR, { route: route([[96.2, -13.0], [97.0, -4.0]]) }),
]);
// Where they fall back to once the charge is set: the floor into the culvert, the deck out of the hole.
export const S4_STACK_RETREAT = Object.freeze({
  floor: route([[96.6, -12.0], [91.0, -12.0]]),
  deck: route([[112.4, -18.0], [113.6, -18.0]]),
});

// Armor: the gallery breather, the THEN fish market, the culvert and the Lamp Stack.
export const S4_ARMOR_SPECS = Object.freeze([
  Object.freeze({ id: 'sealing-s4-armor-gallery', timeline: 1, x: 37.6, y: 0.0, z: -3.4 }),
  Object.freeze({ id: 'sealing-s4-armor-market', timeline: 0, x: 60.0, y: 0.0, z: 7.4 }),
  Object.freeze({ id: 'sealing-s4-armor-culvert', timeline: 1, x: 70.6, y: 0.0, z: -13.3 }),
  Object.freeze({ id: 'sealing-s4-armor-stack', timeline: 1, x: 112.8, y: 0.0, z: -20.6 }),
]);

// ---------------------------------------------------------------------------------------------
// Sign textures
// ---------------------------------------------------------------------------------------------

function canvasSign(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function stencilSign(lines, { bg = '#1c2228', fg = '#e8c23a', stripe = true } = {}) {
  return canvasSign(512, 256, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    if (stripe) {
      g.save();
      g.beginPath();
      g.rect(0, h - 34, w, 34);
      g.clip();
      for (let x = -40; x < w + 40; x += 40) {
        g.fillStyle = (x / 40) % 2 === 0 ? '#e8c23a' : '#15191d';
        g.beginPath();
        g.moveTo(x, h);
        g.lineTo(x + 20, h - 34);
        g.lineTo(x + 40, h - 34);
        g.lineTo(x + 20, h);
        g.fill();
      }
      g.restore();
    }
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const size = lines.length > 2 ? 46 : 58;
    g.font = `800 ${size}px "Arial Narrow", Arial, sans-serif`;
    const top = stripe ? (h - 34) / 2 : h / 2;
    lines.forEach((line, i) => {
      g.fillText(line, w / 2, top + (i - (lines.length - 1) / 2) * (size + 10));
    });
  });
}

function customsSign() {
  return canvasSign(1024, 192, (g, w, h) => {
    g.fillStyle = '#23384f';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d9b56c';
    g.lineWidth = 8;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = '#f3e4c0';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 74px Georgia, "Times New Roman", serif';
    g.fillText('MERROW HARBOUR CUSTOMS', w / 2, h / 2 - 6);
  });
}

function crewDoorSign() {
  return canvasSign(512, 256, (g, w, h) => {
    g.fillStyle = '#2a2f33';
    g.fillRect(0, 0, w, h);
    // Salvage crew paint: hand sprayed orange band and the crew tally.
    g.fillStyle = '#e2701f';
    g.fillRect(0, 70, w, 60);
    g.fillStyle = '#f2ece0';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '800 54px "Arial Narrow", Arial, sans-serif';
    g.fillText('CREW ONLY', w / 2, 100);
    g.font = '700 34px "Arial Narrow", Arial, sans-serif';
    g.fillText('SCRUBBER HALLS  /  LINE 9', w / 2, 180);
    g.strokeStyle = '#e2701f';
    g.lineWidth = 6;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.moveTo(170 + i * 18, 214);
      g.lineTo(170 + i * 18, 244);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(160, 240);
    g.lineTo(240, 218);
    g.stroke();
  });
}

// ---------------------------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------------------------

/**
 * Builds the Harbour Works in both eras into its own merged meshes (one group), so the whole
 * section can be hidden while the player is in the corridor, and the city can be hidden while
 * the player is deep in the sealed NOW harbour.
 */
export function buildHarbourWorksSection(ctx) {
  const {
    root,
    collisionThen,
    collisionNow,
    materials,
    addCoverPoints,
    registerSignMaterial,
    registerTexture,
    claimHarbourSkyline,
    LAYER_THEN,
    LAYER_NOW,
  } = ctx;

  claimHarbourSkyline?.();
  addCoverPoints(S4_COVER_POINTS);

  const T = LAYER_THEN;
  const N = LAYER_NOW;
  // THEN is open sky, so its whole harbour is one batch seen from the market on. NOW is sealed
  // rooms, so each room is its own batch, drawn only from where it can be seen (NOW_ZONES).
  const thenBatcher = ctx.createBatcher();
  const nowBatchers = NOW_ZONES.map(() => ctx.createBatcher());
  const batcherFor = (layer, x) => {
    if (layer !== N) return thenBatcher;
    for (let i = 0; i < NOW_ZONES.length; i++) if (x < NOW_ZONES[i].maxX) return nowBatchers[i];
    return nowBatchers[NOW_ZONES.length - 1];
  };
  const group = new THREE.Group();
  group.name = 'sealing-s4-harbour';
  root.add(group);
  const nowGroups = NOW_ZONES.map((z) => {
    const g = new THREE.Group();
    g.name = `sealing-s4-now-${z.id}`;
    group.add(g);
    return g;
  });

  // Box from min and max corners (visual only).
  function vis(layer, mat, x0, y0, z0, x1, y1, z1, opts = {}) {
    batcherFor(layer, (x0 + x1) / 2).addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, opts);
  }
  function col(layer, x0, y0, z0, x1, y1, z1, id, tag = 'wall') {
    return (layer === T ? collisionThen : collisionNow).addBox(x0, y0, z0, x1, y1, z1, { id, tag });
  }
  function solid(layer, mat, x0, y0, z0, x1, y1, z1, id, tag = 'wall', opts = {}) {
    vis(layer, mat, x0, y0, z0, x1, y1, z1, opts);
    return col(layer, x0, y0, z0, x1, y1, z1, id, tag);
  }
  function cyl(layer, mat, x, y, z, rTop, rBot, h, seg = 10, opts = {}) {
    batcherFor(layer, x).addCylinder(layer, mat, x, y, z, rTop, rBot, h, seg, opts);
  }
  const noShadow = { castShadow: false };
  const flat = { castShadow: false, receiveShadow: true };

  // Signs: merged per material into the section group.
  const signBuckets = new Map();
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3(1, 1, 1);
  function sign(layer, matKey, w, h, x, y, z, rotY) {
    const g = new THREE.PlaneGeometry(w, h);
    _e.set(0, rotY, 0, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(x, y, z);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    const zi = layer === N ? NOW_ZONES.findIndex((zone) => x < zone.maxX) : -1;
    const key = `${layer}|${matKey}|${zi}`;
    if (!signBuckets.has(key)) signBuckets.set(key, { layer, matKey, zi, list: [] });
    signBuckets.get(key).list.push(g);
  }
  const signTextures = {
    customs: registerTexture(customsSign()),
    gallery: registerTexture(stencilSign(['PUMP GALLERY 3', 'HARBOUR INTAKE WORKS'])),
    shutter: registerTexture(stencilSign(['SHUTTER 3', 'JAMMED  DO NOT FORCE'], { fg: '#f05a3c' })),
    intake: registerTexture(stencilSign(['INTAKE HALL', 'TRENCH  NO ACCESS'])),
    culvert: registerTexture(stencilSign(['CULVERT 9', 'LAMP STACK  240 M'])),
    stack: registerTexture(stencilSign(['LAMP STACK', 'SEALED 2411'], { fg: '#9fe8ff' })),
    crew: registerTexture(crewDoorSign()),
  };
  const signMat = (key, tex) =>
    registerSignMaterial(key, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.1 }));
  signMat('s4Customs', signTextures.customs);
  signMat('s4Gallery', signTextures.gallery);
  signMat('s4Shutter', signTextures.shutter);
  signMat('s4Intake', signTextures.intake);
  signMat('s4Culvert', signTextures.culvert);
  signMat('s4Stack', signTextures.stack);
  signMat('s4Crew', signTextures.crew);

  // Edge barrier: the visual rail or parapet plus a 1.3 m collider the player cannot jump
  // (jump apex is about 1.13 m), low enough that shots and sight lines pass over it.
  const EDGE_H = 1.3;
  function edgeCol(layer, x0, z0, x1, z1, id, baseY = 0) {
    col(layer, x0, baseY, z0, x1, baseY + EDGE_H, z1, id, 'bound');
  }
  function stoneParapet(x0, z0, x1, z1, id, baseY = 0) {
    vis(T, 'sandstone', x0, baseY, z0, x1, baseY + 1.08, z1, { boxUvScale: 0.4 });
    vis(T, 'sandstoneTrim', x0 - 0.05, baseY + 1.08, z0 - 0.05, x1 + 0.05, baseY + 1.24, z1 + 0.05, noShadow);
    edgeCol(T, x0, z0, x1, z1, id, baseY);
  }
  function steelRail(layer, x0, z0, x1, z1, id, baseY = 0) {
    const alongX = x1 - x0 > z1 - z0;
    const len = alongX ? x1 - x0 : z1 - z0;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    vis(layer, 'safetyYellow', alongX ? x0 : cx - 0.05, baseY + 1.02, alongX ? cz - 0.05 : z0, alongX ? x1 : cx + 0.05, baseY + 1.1, alongX ? cz + 0.05 : z1, noShadow);
    vis(layer, 'darkSteel', alongX ? x0 : cx - 0.03, baseY + 0.52, alongX ? cz - 0.03 : z0, alongX ? x1 : cx + 0.03, baseY + 0.57, alongX ? cz + 0.03 : z1, noShadow);
    vis(layer, 'authoritySteel', alongX ? x0 : cx - 0.02, baseY, alongX ? cz - 0.02 : z0, alongX ? x1 : cx + 0.02, baseY + 0.16, alongX ? cz + 0.02 : z1, noShadow);
    const posts = Math.max(1, Math.round(len / 1.6));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = alongX ? x0 + (x1 - x0) * t : cx;
      const pz = alongX ? cz : z0 + (z1 - z0) * t;
      vis(layer, 'darkSteel', px - 0.04, baseY, pz - 0.04, px + 0.04, baseY + 1.1, pz + 0.04, noShadow);
    }
    edgeCol(layer, x0, z0, x1, z1, id, baseY);
  }
  function bollard(x, z) {
    cyl(T, 'ironWork', x, 0.32, z, 0.16, 0.2, 0.64, 8);
    cyl(T, 'ironWork', x, 0.68, z, 0.24, 0.18, 0.1, 8, noShadow);
  }
  function lampPost(x, z, h = 3.8) {
    cyl(T, 'ironWork', x, h / 2, z, 0.07, 0.12, h, 8);
    vis(T, 'ironWork', x - 0.22, h + 0.1, z - 0.22, x + 0.22, h + 0.22, z + 0.22, noShadow);
    vis(T, 'thenLampGlow', x - 0.15, h - 0.28, z - 0.15, x + 0.15, h + 0.1, z + 0.15, noShadow);
  }
  function crate(layer, x, z, s = 0.9, y = 0, id = null) {
    const mat = layer === T ? 'warmWood' : 'authoritySteel';
    if (id) solid(layer, mat, x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, id, 'cover', { boxUvScale: 0.7 });
    else vis(layer, mat, x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, { boxUvScale: 0.7 });
    vis(layer, layer === T ? 'ironWork' : 'darkSteel', x - s / 2 - 0.02, y + s - 0.07, z - s / 2 - 0.02, x + s / 2 + 0.02, y + s - 0.02, z + s / 2 + 0.02, noShadow);
  }
  // Quay deck: walkable top at y = 0 with a stone face down into the water (y -2.2).
  function quay(x0, z0, x1, z1, id, mat = 'harbourCobbles') {
    solid(T, mat, x0, -0.4, z0, x1, 0, z1, id, 'floor', { ...flat, boxUvScale: 0.42 });
    vis(T, 'sandstone', x0, -2.8, z0, x1, -0.4, z1, { castShadow: false, receiveShadow: false, boxUvScale: 0.3 });
  }

  // =============================================================================================
  // NOW 2650: vestibule end wall, the door that shuts behind, and the pump gallery (breather)
  // =============================================================================================
  // Vestibule end wall at x = 26 rebuilt with a 4 m doorway (z -1.6..2.4) into the gallery.
  solid(N, 'nowConcrete', 25.7, 0, -4.9, 26.3, 6.0, -1.6, 'now-s4-door-wall-n', 'wall', { boxUvScale: 0.3 });
  solid(N, 'nowConcrete', 25.7, 0, 2.4, 26.3, 6.0, 5.7, 'now-s4-door-wall-s', 'wall', { boxUvScale: 0.3 });
  solid(N, 'nowConcrete', 25.7, 4.2, -1.6, 26.3, 6.0, 2.4, 'now-s4-door-lintel', 'wall', { boxUvScale: 0.3 });
  vis(N, 'safetyYellow', 25.6, 4.05, -1.7, 26.4, 4.2, 2.5, noShadow);
  vis(N, 'darkSteel', 25.62, 0, -1.78, 26.38, 4.2, -1.6);
  vis(N, 'darkSteel', 25.62, 0, 2.4, 26.38, 4.2, 2.58);

  // Gallery shell: x 26..40, z -4.4..5.2, ceiling at 6 m.
  solid(N, 'asphalt', 26.0, -0.5, -4.9, 40.6, 0, 5.7, 'now-s4-gallery-floor', 'floor', { ...flat, boxUvScale: 0.3 });
  solid(N, 'nowConcreteDark', 26.0, 6.0, -4.9, 40.6, 6.5, 5.7, 'now-s4-gallery-ceiling', 'ceiling', flat);
  solid(N, 'nowConcrete', 26.3, 0, -4.9, 40.0, 6.0, -4.4, 'now-s4-gallery-wall-n', 'wall', { boxUvScale: 0.3 });
  solid(N, 'nowConcrete', 26.3, 0, 5.2, 40.0, 6.0, 5.7, 'now-s4-gallery-wall-s', 'wall', { boxUvScale: 0.3 });
  // East wall with the jammed shutter (z -1.6..2.4): solid in NOW, open quay in THEN.
  solid(N, 'nowConcrete', 40.0, 0, -4.9, 40.6, 12.0, 5.7, 'now-s4-gallery-wall-e', 'wall', { boxUvScale: 0.3 });
  for (let i = 0; i < 9; i++) {
    const y = 0.24 + i * 0.44;
    vis(N, i % 3 === 1 ? 'darkSteel' : 'authoritySteel', 39.82, y, -1.6, 40.0, y + 0.4, 2.4);
  }
  vis(N, 'safetyYellow', 39.78, 0, -1.8, 40.0, 0.24, 2.6, noShadow);
  vis(N, 'darkSteel', 39.7, 0, -1.9, 40.0, 4.3, -1.6);
  vis(N, 'darkSteel', 39.7, 0, 2.4, 40.0, 4.3, 2.7);
  vis(N, 'darkSteel', 39.7, 4.0, -1.9, 40.0, 4.4, 2.7);
  // A bent slat at knee height shows daylight never came through here.
  vis(N, 'authoritySteel', 39.7, 0.7, 0.2, 39.86, 1.0, 1.6, { rot: [0.0, 0.0, 0.18] });
  sign(N, 's4Shutter', 2.4, 1.2, 39.68, 4.95, 0.4, -Math.PI * 0.5);
  sign(N, 's4Gallery', 2.8, 1.4, 26.36, 5.0, 3.6, Math.PI * 0.5);

  // Ribs, ducts and the two pump housings (landmarks and cover).
  for (const rx of [29.4, 33.0, 36.6]) {
    vis(N, 'nowConcreteDark', rx - 0.3, 0, -4.4, rx + 0.3, 6.0, -4.05, { boxUvScale: 0.3 });
    vis(N, 'nowConcreteDark', rx - 0.3, 0, 4.85, rx + 0.3, 6.0, 5.2, { boxUvScale: 0.3 });
    vis(N, 'darkSteel', rx - 0.22, 5.55, -4.4, rx + 0.22, 6.0, 5.2, noShadow);
  }
  cyl(N, 'ductMetal', 33.2, 5.1, -3.2, 0.5, 0.5, 14.0, 10, { rot: [0, 0, Math.PI * 0.5], castShadow: false });
  cyl(N, 'ductMetal', 33.2, 5.25, 4.2, 0.36, 0.36, 14.0, 10, { rot: [0, 0, Math.PI * 0.5], castShadow: false });
  for (const [px, pz] of [[31.6, -2.2], [35.8, 2.6]]) {
    cyl(N, 'ductMetal', px, 1.35, pz, 1.05, 1.15, 2.7, 14);
    cyl(N, 'darkSteel', px, 2.78, pz, 0.7, 1.08, 0.18, 14, noShadow);
    cyl(N, 'darkSteel', px, 0.12, pz, 1.25, 1.25, 0.24, 14, noShadow);
    cyl(N, 'ductMetal', px, 4.0, pz, 0.32, 0.32, 2.4, 8, noShadow);
    vis(N, 'tealStatus', px + 1.02, 1.6, pz - 0.18, px + 1.14, 1.9, pz + 0.18, noShadow);
    col(N, px - 1.1, 0, pz - 1.1, px + 1.1, 2.9, pz + 1.1, `now-s4-pump-${px}`, 'cover');
  }
  // Crew cache against the south wall: ammunition crates under a hand sprayed orange mark.
  const cache = S4_TRIGGERS.cache;
  solid(N, 'darkSteel', cache.x - 0.9, 0, 4.4, cache.x + 0.9, 0.62, 5.2, 'now-s4-cache', 'cover');
  vis(N, 'safetyYellow', cache.x - 0.86, 0.62, 4.5, cache.x - 0.1, 0.9, 5.1);
  vis(N, 'authoritySteel', cache.x + 0.05, 0.62, 4.52, cache.x + 0.84, 1.02, 5.12);
  vis(N, 'sodiumEmissive', cache.x - 0.7, 2.1, 5.16, cache.x + 0.7, 2.32, 5.2, noShadow);
  vis(N, 'sodiumEmissive', cache.x - 0.12, 1.4, 5.16, cache.x + 0.12, 3.0, 5.2, noShadow);
  // Lights matched to the gallery zone lights.
  vis(N, 'darkSteel', 30.0, 5.62, 2.6, 31.0, 5.84, 3.2, noShadow);
  vis(N, 'sodiumEmissive', 30.1, 5.5, 2.7, 30.9, 5.62, 3.1, noShadow);
  vis(N, 'darkSteel', 36.0, 5.62, -2.3, 37.0, 5.84, -1.7, noShadow);
  vis(N, 'coldLedEmissive', 36.1, 5.5, -2.2, 36.9, 5.62, -1.8, noShadow);
  vis(N, 'tealStatus', 39.6, 4.5, -0.6, 39.72, 4.62, 1.4, noShadow);
  // Floor guide lines towards the shutter.
  vis(N, 'safetyYellow', 26.4, 0, -1.7, 39.7, 0.02, -1.55, flat);
  vis(N, 'safetyYellow', 26.4, 0, 2.35, 39.7, 0.02, 2.5, flat);

  // =============================================================================================
  // THEN 2411: Customs Quay (x 26..50), the quay the gallery was poured over
  // =============================================================================================
  quay(26.0, -9.0, 50.0, 8.6, 'then-s4-quay-west');
  stoneParapet(26.0, -9.0, 26.4, 8.6, 'then-s4-quay-edge-w');
  stoneParapet(26.4, 8.2, 50.0, 8.6, 'then-s4-quay-edge-s');
  // Customs House along the north side, the old harbour front (hides the city behind it).
  solid(T, 'paintedPlaster', 26.0, 0, -17.0, 44.0, 9.0, -9.0, 'then-s4-customs', 'wall', { boxUvScale: 0.3 });
  vis(T, 'sandstone', 25.9, 0, -9.1, 44.1, 1.1, -8.95, { boxUvScale: 0.4 });
  vis(T, 'sandstoneTrim', 25.8, 8.8, -9.25, 44.2, 9.25, -8.9, noShadow);
  vis(T, 'sandstoneTrim', 25.9, 4.4, -9.12, 44.1, 4.62, -8.96, noShadow);
  vis(T, 'tramRed', 25.8, 9.0, -17.2, 44.2, 9.7, -8.8, { castShadow: false });
  vis(T, 'tramRed', 25.8, 9.7, -15.0, 44.2, 10.5, -11.0, { castShadow: false });
  for (let wx = 27.8; wx < 43.5; wx += 3.0) {
    vis(T, 'windowGlass', wx - 0.6, 5.2, -9.04, wx + 0.6, 7.6, -8.98, noShadow);
    vis(T, 'sandstoneTrim', wx - 0.72, 5.05, -9.1, wx + 0.72, 5.2, -8.94, noShadow);
    if (Math.abs(wx - 35.3) < 0.1) continue;
    vis(T, 'windowGlass', wx - 0.55, 1.5, -9.04, wx + 0.55, 3.6, -8.98, noShadow);
  }
  vis(T, 'warmWood', 34.4, 0, -9.08, 36.2, 3.4, -8.96);
  vis(T, 'sandstoneTrim', 34.2, 3.4, -9.16, 36.4, 3.7, -8.9, noShadow);
  sign(T, 's4Customs', 7.2, 1.35, 35.0, 8.2, -8.86, 0);
  // Quay dressing: bollards on the water edges, crates, a hand crane and lamp posts.
  for (const bz of [-6.5, -2.0, 2.5, 7.0]) bollard(27.0, bz);
  for (const bx of [30.0, 35.0, 40.0, 45.0]) bollard(bx, 7.7);
  lampPost(33.0, 7.6);
  lampPost(43.0, 7.6);
  lampPost(41.5, -8.2);
  crate(T, 37.6, -7.4, 1.0, 0, 'then-s4-crate-a');
  crate(T, 38.7, -7.6, 0.8, 0, 'then-s4-crate-b');
  crate(T, 37.9, -7.5, 0.7, 1.0);
  crate(T, 29.4, -7.8, 0.9, 0, 'then-s4-crate-c');
  // Hand crane at the south quay edge.
  cyl(T, 'ironWork', 38.0, 1.6, 6.9, 0.16, 0.22, 3.2, 8);
  vis(T, 'ironWork', 38.0, 3.0, 6.8, 41.0, 3.2, 7.0, noShadow);
  vis(T, 'ironWork', 40.9, 1.4, 6.88, 40.94, 3.0, 6.92, noShadow);
  vis(T, 'warmWood', 40.5, 0.9, 6.5, 41.3, 1.4, 7.3);
  col(T, 37.7, 0, 6.6, 38.3, 3.2, 7.2, 'then-s4-crane', 'cover');
  // Crew cache at the start of the harbour quay (THEN): steel pallet, yellow/steel crates, and glowing salvage mark.
  const hCache = S4_TRIGGERS.harbourCache;
  solid(T, 'darkSteel', hCache.x - 0.75, 0, hCache.z - 0.5, hCache.x + 0.75, 0.58, hCache.z + 0.5, 'then-s4-cache-harbour', 'cover');
  vis(T, 'safetyYellow', hCache.x - 0.68, 0.58, hCache.z - 0.42, hCache.x - 0.04, 0.88, hCache.z + 0.42);
  vis(T, 'authoritySteel', hCache.x + 0.08, 0.58, hCache.z - 0.38, hCache.x + 0.68, 0.96, hCache.z + 0.38);
  vis(T, 'sodiumEmissive', hCache.x - 0.62, 0.88, hCache.z - 0.36, hCache.x - 0.1, 0.94, hCache.z + 0.36, noShadow);

  // =============================================================================================
  // NOW 2650: the Intake Hall (x 40.6..68, z -16..10), a combat bowl with an open trench
  // =============================================================================================
  solid(N, 'asphalt', 40.0, -4.0, -16.6, 50.0, 0, 10.6, 'now-s4-hall-floor-w', 'floor', { ...flat, boxUvScale: 0.26 });
  solid(N, 'asphalt', 56.0, -4.0, -16.6, 68.6, 0, 10.6, 'now-s4-hall-floor-e', 'floor', { ...flat, boxUvScale: 0.26 });
  solid(N, 'nowConcreteDark', 40.0, 12.0, -16.6, 68.6, 12.6, 10.6, 'now-s4-hall-ceiling', 'ceiling', flat);
  solid(N, 'nowConcrete', 40.0, 0, -16.6, 68.6, 12.0, -16.0, 'now-s4-hall-wall-n', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', 40.0, 0, 10.0, 68.6, 12.0, 10.6, 'now-s4-hall-wall-s', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', 40.0, 0, -16.0, 40.6, 12.0, -4.9, 'now-s4-hall-wall-w-n', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', 40.0, 0, 5.7, 40.6, 12.0, 10.0, 'now-s4-hall-wall-w-s', 'wall', { boxUvScale: 0.26 });
  // East wall with the culvert mouth (z -14..-10, 3.6 m high).
  solid(N, 'nowConcrete', 68.0, 0, -16.0, 68.6, 12.0, -14.0, 'now-s4-hall-wall-e-n', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', 68.0, 0, -10.0, 68.6, 12.0, 10.0, 'now-s4-hall-wall-e-s', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', 68.0, 3.6, -14.0, 68.6, 12.0, -10.0, 'now-s4-hall-wall-e-lintel', 'wall', { boxUvScale: 0.26 });
  vis(N, 'safetyYellow', 67.9, 3.45, -14.2, 68.0, 3.6, -9.8, noShadow);
  sign(N, 's4Culvert', 2.6, 1.3, 67.94, 4.6, -12.0, -Math.PI * 0.5);
  sign(N, 's4Intake', 3.0, 1.5, 40.66, 7.4, -8.0, Math.PI * 0.5);
  // Buttresses on the long walls and intake fan housings high on the north wall.
  for (let bx = 42.5; bx < 68; bx += 4.2) {
    if (bx > 49.5 && bx < 56.5) continue;
    vis(N, 'nowConcreteDark', bx - 0.4, 0, -16.0, bx + 0.4, 12.0, -15.5, { boxUvScale: 0.3 });
    vis(N, 'nowConcreteDark', bx - 0.4, 0, 9.5, bx + 0.4, 12.0, 10.0, { boxUvScale: 0.3 });
  }
  for (const fx of [45.0, 53.0, 61.0]) {
    cyl(N, 'ductMetal', fx, 8.4, -15.7, 2.1, 2.1, 0.6, 16, { rot: [Math.PI * 0.5, 0, 0], castShadow: false });
    cyl(N, 'darkSteel', fx, 8.4, -15.35, 1.7, 1.7, 0.2, 16, { rot: [Math.PI * 0.5, 0, 0], castShadow: false });
    vis(N, 'darkSteel', fx - 1.7, 8.34, -15.3, fx + 1.7, 8.46, -15.2, noShadow);
    vis(N, 'darkSteel', fx - 0.06, 6.7, -15.3, fx + 0.06, 10.1, -15.2, noShadow);
  }
  // Ceiling beams, light panels and two hanging lamps matched to the zone lights.
  for (const bx of [44.0, 50.0, 56.0, 62.0]) vis(N, 'darkSteel', bx - 0.3, 11.3, -16.0, bx + 0.3, 12.0, 10.0, flat);
  for (const [lx, lz, mat] of [[47.0, -6.0, 'lidPanelLit'], [59.0, -6.0, 'lidPanelDim'], [47.0, 4.0, 'lidPanelDim'], [59.0, 4.0, 'lidPanelLit'], [65.0, -1.0, 'lidPanelLit']]) {
    vis(N, mat, lx - 1.6, 11.86, lz - 1.6, lx + 1.6, 11.98, lz + 1.6, { castShadow: false, receiveShadow: false });
  }
  for (const [lx, lz, mat] of [[45.0, -1.5, 'sodiumEmissive'], [61.0, -4.0, 'coldLedEmissive']]) {
    vis(N, 'darkSteel', lx - 0.03, 8.1, lz - 0.03, lx + 0.03, 12.0, lz + 0.03, noShadow);
    vis(N, 'darkSteel', lx - 0.55, 7.9, lz - 0.35, lx + 0.55, 8.12, lz + 0.35, noShadow);
    vis(N, mat, lx - 0.45, 7.8, lz - 0.26, lx + 0.45, 7.9, lz + 0.26, noShadow);
  }
  // The trench: dark water four metres down, safety rails on both lips.
  vis(N, 'darkSteel', 50.0, -3.3, -16.0, 56.0, -3.2, 10.0, { castShadow: false, receiveShadow: true });
  vis(N, 'nowConcreteDark', 50.0, -3.3, -16.0, 50.3, 0, 10.0, { castShadow: false, boxUvScale: 0.3 });
  vis(N, 'nowConcreteDark', 55.7, -3.3, -16.0, 56.0, 0, 10.0, { castShadow: false, boxUvScale: 0.3 });
  for (const [dx, dz] of [[52.2, -6.5], [53.6, 3.5], [52.8, 7.8]]) {
    vis(N, 'authoritySteel', dx - 0.5, -3.25, dz - 0.3, dx + 0.5, -3.0, dz + 0.3, { rot: [0, 0.5, 0], castShadow: false });
  }
  steelRail(N, 49.7, -16.0, 50.0, 10.0, 'now-s4-trench-rail-w');
  steelRail(N, 56.0, -16.0, 56.3, 10.0, 'now-s4-trench-rail-e');
  // Pipes bridging the trench overhead (decor, out of reach).
  cyl(N, 'ductMetal', 53.0, 6.2, 6.5, 0.45, 0.45, 8.0, 10, { rot: [0, 0, Math.PI * 0.5], castShadow: false });
  cyl(N, 'ductMetal', 53.0, 6.9, -9.0, 0.3, 0.3, 8.0, 8, { rot: [0, 0, Math.PI * 0.5], castShadow: false });
  // Gantries at 3.6 m on the north wall; the span over the trench has fallen in.
  const GY = 3.6;
  solid(N, 'darkSteel', 40.6, GY - 0.3, -16.0, 49.3, GY, -13.0, 'now-s4-gantry-w', 'floor', flat);
  solid(N, 'darkSteel', 56.8, GY - 0.3, -16.0, 68.0, GY, -13.0, 'now-s4-gantry-e', 'floor', flat);
  vis(N, 'darkSteel', 49.0, GY - 1.4, -15.8, 49.6, GY - 0.3, -13.2, { rot: [0, 0, -0.6] });
  vis(N, 'darkSteel', 56.5, GY - 1.2, -15.8, 57.1, GY - 0.3, -13.2, { rot: [0, 0, 0.5] });
  steelRail(N, 42.0, -13.0, 49.3, -12.8, 'now-s4-gantry-w-rail', GY);
  steelRail(N, 49.0, -16.0, 49.3, -13.0, 'now-s4-gantry-w-end', GY);
  steelRail(N, 56.8, -13.0, 68.0, -12.8, 'now-s4-gantry-e-rail', GY);
  steelRail(N, 56.8, -16.0, 57.1, -13.0, 'now-s4-gantry-e-end', GY);
  for (const sx of [43.0, 47.0, 58.0, 62.0, 66.0]) {
    vis(N, 'darkSteel', sx - 0.1, 0, -13.2, sx + 0.1, GY - 0.3, -13.0, noShadow);
  }
  // West stair up to the gantry, along the west wall (x 40.6..42, rising north).
  for (let i = 0; i < 12; i++) {
    const z1 = -5.4 - i * 0.6;
    const top = 0.3 * (i + 1);
    solid(N, 'darkSteel', 40.6, 0, z1 - 0.6, 42.0, top, z1, `now-s4-stair-w-${i}`, 'floor', flat);
    vis(N, 'safetyYellow', 40.6, top - 0.01, z1 - 0.1, 42.0, top + 0.005, z1, noShadow);
  }
  solid(N, 'darkSteel', 40.6, GY - 0.3, -13.0, 42.0, GY, -12.6, 'now-s4-stair-w-landing', 'floor', flat);
  // Cover islands, west floor.
  solid(N, 'nowConcreteDark', 44.0, 0, -6.0, 46.0, 1.2, -4.6, 'now-s4-manifold', 'cover', { boxUvScale: 0.4 });
  cyl(N, 'ductMetal', 45.0, 1.45, -5.3, 0.25, 0.25, 2.2, 8, { rot: [0, 0, Math.PI * 0.5] });
  for (const [cx, cz] of [[45.2, 3.2], [46.0, 3.9], [45.4, 4.4]]) cyl(N, 'ductMetal', cx, 0.8, cz, 0.36, 0.36, 1.6, 10);
  col(N, 44.8, 0, 2.8, 46.4, 1.6, 4.8, 'now-s4-cartridges', 'cover');
  solid(N, 'authoritySteel', 47.0, 0.25, -1.2, 48.8, 1.0, 0.2, 'now-s4-trolley', 'cover');
  for (const [wx, wz] of [[47.2, -1.1], [48.6, -1.1], [47.2, 0.1], [48.6, 0.1]]) cyl(N, 'darkSteel', wx, 0.14, wz, 0.13, 0.13, 0.12, 8, { rot: [Math.PI * 0.5, 0, 0], castShadow: false });
  // Cover islands, east floor.
  solid(N, 'nowConcreteDark', 59.0, 0, -4.0, 61.0, 1.3, -2.6, 'now-s4-block-n', 'cover', { boxUvScale: 0.4 });
  solid(N, 'nowConcreteDark', 61.0, 0, 3.0, 62.4, 1.2, 5.0, 'now-s4-block-s', 'cover', { boxUvScale: 0.4 });
  solid(N, 'nowConcreteDark', 64.0, 0, -1.0, 66.0, 1.1, 0.4, 'now-s4-block-e', 'cover', { boxUvScale: 0.4 });
  vis(N, 'safetyYellow', 58.98, 1.05, -4.02, 61.02, 1.18, -2.58, noShadow);
  crate(N, 66.6, 6.8, 1.1, 0, 'now-s4-crate-se');
  crate(N, 66.9, 8.4, 0.9, 0, 'now-s4-crate-se2');
  // Floor guide from the hall to the culvert mouth.
  vis(N, 'safetyYellow', 60.0, 0, -12.15, 67.9, 0.02, -11.85, flat);

  // =============================================================================================
  // THEN 2411: the fish quay (x 56..68), the inlet and the timber fish pier across it
  // =============================================================================================
  quay(56.0, -16.0, 68.0, 8.6, 'then-s4-quay-east');
  // Inlet lips (x 50 and x 56) with a gap for the pier.
  stoneParapet(49.6, -9.0, 50.0, -PIER_HALF, 'then-s4-inlet-w-n');
  stoneParapet(49.6, PIER_HALF, 50.0, 8.6, 'then-s4-inlet-w-s');
  stoneParapet(56.0, -16.0, 56.4, -PIER_HALF, 'then-s4-inlet-e-n');
  stoneParapet(56.0, PIER_HALF, 56.4, 8.6, 'then-s4-inlet-e-s');
  stoneParapet(56.4, 8.2, 68.0, 8.6, 'then-s4-quay-east-edge-s');
  stoneParapet(56.4, -16.4, 68.0, -16.0, 'then-s4-quay-east-edge-n');
  stoneParapet(68.0, -16.4, 68.4, -14.5, 'then-s4-quay-east-edge-ne');
  stoneParapet(68.0, -9.5, 68.4, 8.6, 'then-s4-quay-east-edge-e');
  // Net sheds north of the west quay, between the Customs House and the inlet.
  solid(T, 'warmWood', 44.0, 0, -16.0, 49.6, 3.6, -9.4, 'then-s4-netshed', 'wall', { boxUvScale: 0.5 });
  vis(T, 'tramRed', 43.8, 3.6, -16.2, 49.8, 4.0, -9.2, { castShadow: true });
  vis(T, 'tramRed', 43.8, 4.0, -14.2, 49.8, 4.5, -11.4, { castShadow: false });
  vis(T, 'darkSteel', 45.6, 0, -9.46, 47.8, 2.6, -9.38, noShadow);
  vis(T, 'awningGreen', 45.8, 1.1, -9.4, 47.6, 2.4, -9.3, noShadow);
  // The fish pier: plank deck on pilings, rope rails.
  solid(T, 'warmWood', 49.9, -0.3, -PIER_HALF, 56.1, 0, PIER_HALF, 'then-s4-pier-deck', 'floor', { boxUvScale: 0.6 });
  for (let px = 50.6; px < 56; px += 1.6) {
    for (const pz of [-PIER_HALF + 0.15, PIER_HALF - 0.15]) {
      cyl(T, 'treeBark', px, -1.3, pz, 0.15, 0.17, 2.6, 7, noShadow);
      cyl(T, 'treeBark', px, 0.55, pz, 0.08, 0.09, 1.1, 6, noShadow);
    }
  }
  for (const pz of [-PIER_HALF + 0.15, PIER_HALF - 0.15]) {
    vis(T, 'warmWood', 50.0, 0.98, pz - 0.04, 56.0, 1.06, pz + 0.04, noShadow);
    col(T, 50.0, 0, pz - 0.1, 56.0, EDGE_H, pz + 0.1, `then-s4-pier-rail-${pz > 0 ? 's' : 'n'}`, 'bound');
  }
  for (let px = 50.2; px < 56; px += 0.55) vis(T, 'ironWork', px, -0.32, -PIER_HALF, px + 0.04, -0.3, PIER_HALF, noShadow);
  // Fish market canopy on the east quay.
  for (const [cx, cz] of [[58.2, 2.6], [63.8, 2.6], [58.2, 7.8], [63.8, 7.8]]) {
    solid(T, 'warmWood', cx - 0.15, 0, cz - 0.15, cx + 0.15, 4.0, cz + 0.15, `then-s4-canopy-post-${cx}-${cz}`, 'wall');
  }
  vis(T, 'awningCream', 57.6, 4.0, 2.0, 64.4, 4.15, 8.4, { castShadow: true });
  vis(T, 'awningWarm', 57.6, 4.15, 3.6, 64.4, 4.3, 6.8, { castShadow: false });
  solid(T, 'warmWood', 59.0, 0, 4.6, 63.0, 0.9, 5.6, 'then-s4-fish-table', 'cover');
  vis(T, 'sandstoneTrim', 58.9, 0.9, 4.5, 63.1, 0.98, 5.7, noShadow);
  for (const [fx, fz] of [[59.6, 1.4], [60.6, 1.6], [60.1, 2.2]]) crate(T, fx, fz, 0.7);
  col(T, 59.2, 0, 1.0, 61.0, 0.7, 2.6, 'then-s4-fishcrates', 'cover');
  // A stack of fish crates mid quay (cover facing the inlet).
  crate(T, 63.1, -0.5, 1.0, 0, 'then-s4-cratestack-a');
  crate(T, 63.2, 0.45, 0.9, 0, 'then-s4-cratestack-b');
  crate(T, 63.1, -0.3, 0.8, 1.0);
  // A hauled up fishing boat on chocks (cover) and drying net racks.
  solid(T, 'warmWood', 62.0, 0.3, -4.0, 66.4, 1.3, -2.6, 'then-s4-boat', 'cover', { boxUvScale: 0.6 });
  vis(T, 'tramRed', 61.9, 1.1, -4.05, 66.5, 1.35, -2.55, noShadow);
  vis(T, 'warmWood', 65.6, 0.6, -3.8, 67.0, 1.6, -2.8, { rot: [0, 0, 0.35] });
  vis(T, 'warmWood', 63.9, 1.3, -3.36, 64.0, 3.8, -3.24, noShadow);
  for (const cx of [62.6, 65.6]) vis(T, 'warmWood', cx - 0.2, 0, -4.1, cx + 0.2, 0.32, -2.5, noShadow);
  for (const rx of [57.4, 59.8]) {
    vis(T, 'warmWood', rx - 0.06, 0, -9.0, rx + 0.06, 2.2, -8.88, noShadow);
    vis(T, 'warmWood', rx - 0.06, 0, -6.6, rx + 0.06, 2.2, -6.48, noShadow);
  }
  vis(T, 'warmWood', 57.3, 2.1, -8.96, 59.9, 2.2, -8.86, noShadow);
  vis(T, 'warmWood', 57.3, 2.1, -6.56, 59.9, 2.2, -6.46, noShadow);
  vis(T, 'awningGreen', 57.4, 0.7, -9.0, 59.8, 2.1, -6.5, { castShadow: true });
  col(T, 57.3, 0, -9.0, 59.9, 2.2, -6.5, 'then-s4-netrack', 'cover');
  for (const bx of [58.0, 62.0, 66.0]) bollard(bx, -15.4);
  for (const bz of [-6.0, 0.0, 6.0]) bollard(67.4, bz);
  lampPost(57.0, -1.9);
  lampPost(57.0, 1.9);
  lampPost(49.2, -1.9);
  lampPost(49.2, 1.9);
  lampPost(67.4, -9.9);
  lampPost(67.4, -14.1);

  // =============================================================================================
  // Breakwater (THEN) and Culvert 9 (NOW), x 68..94 along z -14.5..-9.5
  // =============================================================================================
  const BW_Z0 = -14.5;
  const BW_Z1 = -9.5;
  const { breachMinX: BRX0, breachMaxX: BRX1, shutterX: SHX } = S4_BOUNDS;
  // THEN breakwater deck, broken by the storm breach (no floor in it).
  quay(68.0, BW_Z0, BRX0, BW_Z1, 'then-s4-breakwater-a', 'thenSidewalk');
  quay(BRX1, BW_Z0, 94.0, BW_Z1, 'then-s4-breakwater-b', 'thenSidewalk');
  // Seaward (north) parapet is high and crenellated, harbour side low.
  for (const [x0, x1, id] of [[68.4, BRX0, 'a'], [BRX1, 94.0, 'b']]) {
    stoneParapet(x0, BW_Z0 - 0.5, x1, BW_Z0, `then-s4-bw-north-${id}`);
    for (let cx = x0 + 0.6; cx < x1 - 0.4; cx += 1.6) vis(T, 'sandstone', cx - 0.35, 1.24, BW_Z0 - 0.48, cx + 0.35, 1.7, BW_Z0 - 0.02, noShadow);
    stoneParapet(x0, BW_Z1, x1, BW_Z1 + 0.4, `then-s4-bw-south-${id}`);
  }
  // Breach lips: broken stone heaped across the deck so nobody walks off into the surf.
  for (const [lx0, lx1, id] of [[BRX0 - 0.5, BRX0, 'w'], [BRX1, BRX1 + 0.5, 'e']]) {
    vis(T, 'sandstone', lx0, 0, BW_Z0, lx1, 0.7, BW_Z1, { boxUvScale: 0.4 });
    vis(T, 'sandstone', lx0 - 0.1, 0.5, BW_Z0 + 0.6, lx1 + 0.1, 1.15, BW_Z0 + 2.3, { rot: [0.15, 0.2, 0.12] });
    vis(T, 'sandstoneTrim', lx0 - 0.1, 0.45, BW_Z1 - 2.2, lx1 + 0.1, 1.05, BW_Z1 - 0.7, { rot: [-0.1, -0.3, 0.2] });
    edgeCol(T, lx0, BW_Z0, lx1, BW_Z1, `then-s4-breach-lip-${id}`);
  }
  // Breach: broken ends and tumbled blocks in the surf.
  vis(T, 'sandstone', BRX0 - 0.6, -0.9, BW_Z0 + 0.2, BRX0 + 0.5, -0.1, BW_Z0 + 2.2, { rot: [0.2, 0.3, -0.35] });
  vis(T, 'sandstone', BRX1 - 0.4, -0.8, BW_Z1 - 2.0, BRX1 + 0.6, 0.0, BW_Z1 - 0.2, { rot: [-0.25, -0.2, 0.4] });
  vis(T, 'sandstone', 77.2, -2.6, -13.4, 78.6, -1.6, -12.2, { rot: [0.4, 0.6, 0.2], castShadow: false });
  vis(T, 'sandstone', 78.4, -2.8, -11.4, 79.6, -1.9, -10.2, { rot: [-0.3, 1.1, 0.3], castShadow: false });
  vis(T, 'sandstoneTrim', 76.6, -2.4, -10.6, 77.4, -1.9, -9.6, { rot: [0.5, 0.2, 0.6], castShadow: false });
  for (const [lx, lz] of [[71.5, BW_Z1 + 0.15], [84.0, BW_Z1 + 0.15], [91.0, BW_Z1 + 0.15]]) lampPost(lx, lz - 0.6, 3.4);
  for (const bx of [73.0, 82.0, 88.5]) bollard(bx, BW_Z1 - 0.5);
  solid(T, 'sandstone', 88.0, 0, -11.4, 89.2, 0.95, -10.2, 'then-s4-bw-block', 'cover', { boxUvScale: 0.4 });

  // NOW culvert: one enclosed concrete tunnel along the same line, its floor whole across the breach.
  solid(N, 'asphalt', 68.6, -0.5, -14.6, 94.6, 0, -9.4, 'now-s4-culvert-floor', 'floor', { ...flat, boxUvScale: 0.3 });
  solid(N, 'nowConcreteDark', 68.6, 3.6, -14.6, 94.6, 4.2, -9.4, 'now-s4-culvert-ceiling', 'ceiling', flat);
  solid(N, 'nowConcrete', 68.6, 0, -14.6, 94.6, 3.6, -14.0, 'now-s4-culvert-wall-n', 'wall', { boxUvScale: 0.3 });
  solid(N, 'nowConcrete', 68.6, 0, -10.0, 94.6, 3.6, -9.4, 'now-s4-culvert-wall-s', 'wall', { boxUvScale: 0.3 });
  for (let rx = 70.0; rx < 94; rx += 3.0) {
    vis(N, 'nowConcreteDark', rx - 0.25, 0, -14.0, rx + 0.25, 3.6, -13.7, noShadow);
    vis(N, 'nowConcreteDark', rx - 0.25, 0, -10.3, rx + 0.25, 3.6, -10.0, noShadow);
    vis(N, 'nowConcreteDark', rx - 0.25, 3.3, -14.0, rx + 0.25, 3.6, -10.0, noShadow);
  }
  vis(N, 'darkSteel', 68.6, 0, -12.35, 94.6, 0.015, -11.65, flat);
  cyl(N, 'ductMetal', 81.6, 2.9, -13.55, 0.26, 0.26, 26.0, 8, { rot: [0, 0, Math.PI * 0.5], castShadow: false });
  for (const lx of [72.5, 80.0, 91.0]) vis(N, 'coldLedEmissive', lx - 0.7, 3.5, -12.2, lx + 0.7, 3.58, -11.8, noShadow);
  // Where the sea broke through in 2411 the culvert floor is patched with steel plate.
  vis(N, 'authoritySteel', BRX0, 0, -13.9, BRX1, 0.03, -10.1, flat);
  vis(N, 'safetyYellow', BRX0, 0.03, -13.9, BRX0 + 0.16, 0.05, -10.1, noShadow);
  vis(N, 'safetyYellow', BRX1 - 0.16, 0.03, -13.9, BRX1, 0.05, -10.1, noShadow);
  // Jammed shutter: solid in NOW, open breakwater in THEN.
  solid(N, 'authoritySteel', SHX - 0.2, 0, -14.0, SHX + 0.2, 3.6, -10.0, 'now-s4-culvert-shutter', 'wall');
  for (let i = 0; i < 7; i++) vis(N, 'darkSteel', SHX - 0.24, 0.3 + i * 0.48, -14.0, SHX - 0.2, 0.36 + i * 0.48, -10.0, noShadow);
  vis(N, 'safetyYellow', SHX - 0.26, 0, -14.0, SHX - 0.2, 0.22, -10.0, noShadow);
  vis(N, 'sodiumEmissive', SHX - 0.3, 3.0, -12.4, SHX - 0.22, 3.3, -11.6, noShadow);
  sign(N, 's4Shutter', 2.2, 1.1, SHX - 0.27, 1.9, -12.0, -Math.PI * 0.5);

  // =============================================================================================
  // Lamp Stack (NOW) and the lighthouse yard (THEN), x 94..114, z -22..-2
  // =============================================================================================
  const { towerX: TX, towerZ: TZ, deckY: DY } = S4_BOUNDS;
  // THEN yard: platform with a parapet, the lighthouse, the keeper's cottage.
  quay(94.0, -22.4, 114.4, -1.6, 'then-s4-yard', 'thenSidewalk');
  stoneParapet(94.0, -22.4, 94.4, BW_Z0, 'then-s4-yard-w-n');
  stoneParapet(94.0, BW_Z1, 94.4, -1.6, 'then-s4-yard-w-s');
  stoneParapet(94.4, -22.4, 114.4, -22.0, 'then-s4-yard-n');
  stoneParapet(94.4, -2.0, 114.4, -1.6, 'then-s4-yard-s');
  stoneParapet(114.0, -22.0, 114.4, -2.0, 'then-s4-yard-e');
  solid(T, 'paintedPlaster', 95.0, 0, -6.6, 100.0, 3.2, -2.4, 'then-s4-cottage', 'wall', { boxUvScale: 0.4 });
  vis(T, 'tramRed', 94.8, 3.2, -6.8, 100.2, 3.6, -2.2);
  vis(T, 'tramRed', 94.8, 3.6, -5.6, 100.2, 4.1, -3.4, noShadow);
  vis(T, 'warmWood', 100.0, 0, -5.0, 100.08, 2.2, -4.0, noShadow);
  vis(T, 'windowGlass', 100.0, 1.2, -3.6, 100.06, 2.2, -2.9, noShadow);
  cyl(T, 'brick', 96.0, 4.2, -5.8, 0.3, 0.3, 1.4, 6, noShadow);
  solid(T, 'sandstone', 109.0, 0, -19.4, 112.0, 1.0, -18.2, 'then-s4-yard-wall', 'cover', { boxUvScale: 0.4 });
  for (const [lx, lz] of [[96.0, -20.6], [112.6, -3.4], [112.6, -20.6]]) lampPost(lx, lz, 3.4);

  // The lighthouse: a square stone tower 6 x 6 m, hollow, with a stair inside to the balcony.
  const TW = 3.0; // outer half size
  const TI = 2.4; // inner half size
  const T_TOP = 14.0; // collision wall height
  const x0 = TX - TW;
  const x1 = TX + TW;
  const z0 = TZ - TW;
  const z1 = TZ + TW;
  // Walls (west door at ground, east door at the balcony).
  const DOOR_W = 0.7;
  col(T, x0, 0, z0, x1, T_TOP, z0 + 0.6, 'then-s4-tower-n');
  col(T, x0, 0, z1 - 0.6, x1, T_TOP, z1, 'then-s4-tower-s');
  col(T, x0, 0, z0 + 0.6, x0 + 0.6, T_TOP, TZ - DOOR_W, 'then-s4-tower-w-n');
  col(T, x0, 0, TZ + DOOR_W, x0 + 0.6, T_TOP, z1 - 0.6, 'then-s4-tower-w-s');
  col(T, x0, 2.4, TZ - DOOR_W, x0 + 0.6, T_TOP, TZ + DOOR_W, 'then-s4-tower-w-lintel');
  const TOP_DOOR_Z0 = TZ - TI;
  const TOP_DOOR_Z1 = TZ - TI + 1.4;
  col(T, x1 - 0.6, 0, z0 + 0.6, x1, DY, TOP_DOOR_Z1, 'then-s4-tower-e-low');
  col(T, x1 - 0.6, 0, TOP_DOOR_Z1, x1, T_TOP, z1 - 0.6, 'then-s4-tower-e');
  col(T, x1 - 0.6, DY + 2.4, z0 + 0.6, x1, T_TOP, TOP_DOOR_Z1, 'then-s4-tower-e-lintel');
  col(T, x0, T_TOP, z0, x1, T_TOP + 0.4, z1, 'then-s4-tower-roof', 'ceiling');
  // Visual shaft: rendered as faces so the hollow reads from inside and outside.
  const wallVis = (ax0, ay0, az0, ax1, ay1, az1) => vis(T, 'sandstone', ax0, ay0, az0, ax1, ay1, az1, { boxUvScale: 0.32 });
  wallVis(x0, 0, z0, x1, 17.0, z0 + 0.6);
  wallVis(x0, 0, z1 - 0.6, x1, 17.0, z1);
  wallVis(x0, 0, z0 + 0.6, x0 + 0.6, 17.0, TZ - DOOR_W);
  wallVis(x0, 0, TZ + DOOR_W, x0 + 0.6, 17.0, z1 - 0.6);
  wallVis(x0, 2.4, TZ - DOOR_W, x0 + 0.6, 17.0, TZ + DOOR_W);
  wallVis(x1 - 0.6, 0, z0 + 0.6, x1, DY, TOP_DOOR_Z1);
  wallVis(x1 - 0.6, 0, TOP_DOOR_Z1, x1, 17.0, z1 - 0.6);
  wallVis(x1 - 0.6, DY + 2.4, z0 + 0.6, x1, 17.0, TOP_DOOR_Z1);
  vis(T, 'sandstone', x0 + 0.6, T_TOP, z0 + 0.6, x1 - 0.6, T_TOP + 0.4, z1 - 0.6, noShadow);
  // Quoins, red band, cornice, lamp room and cap.
  for (const [qx, qz] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) {
    for (let qy = 0.4; qy < 16.5; qy += 1.2) vis(T, 'sandstoneTrim', qx - 0.08, qy, qz - 0.08, qx + 0.08, qy + 0.5, qz + 0.08, noShadow);
  }
  vis(T, 'tramRed', x0 - 0.04, 5.0, z0 - 0.04, x1 + 0.04, 7.2, z1 + 0.04, noShadow);
  vis(T, 'tramRed', x0 - 0.04, 12.6, z0 - 0.04, x1 + 0.04, 14.6, z1 + 0.04, noShadow);
  vis(T, 'sandstoneTrim', x0 - 0.3, 17.0, z0 - 0.3, x1 + 0.3, 17.4, z1 + 0.3);
  cyl(T, 'ironWork', TX, 17.55, TZ, 2.0, 2.0, 0.3, 12, noShadow);
  cyl(T, 'thenLampGlow', TX, 18.9, TZ, 1.55, 1.55, 2.4, 12, noShadow);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    vis(T, 'ironWork', TX + Math.cos(a) * 1.6 - 0.05, 17.7, TZ + Math.sin(a) * 1.6 - 0.05, TX + Math.cos(a) * 1.6 + 0.05, 20.1, TZ + Math.sin(a) * 1.6 + 0.05, noShadow);
  }
  cyl(T, 'ironWork', TX, 20.6, TZ, 0.2, 1.9, 1.0, 12, noShadow);
  cyl(T, 'ironWork', TX, 21.5, TZ, 0.06, 0.06, 1.0, 6, noShadow);
  // Doors.
  vis(T, 'warmWood', x0 - 0.06, 0, TZ - DOOR_W - 0.1, x0, 2.5, TZ - DOOR_W + 0.05, noShadow);
  vis(T, 'sandstoneTrim', x0 - 0.12, 2.4, TZ - DOOR_W - 0.2, x0 + 0.02, 2.75, TZ + DOOR_W + 0.2, noShadow);
  vis(T, 'sandstoneTrim', x1 - 0.02, DY + 2.4, TOP_DOOR_Z0 - 0.1, x1 + 0.12, DY + 2.7, TOP_DOOR_Z1 + 0.1, noShadow);
  // Balcony ring at the deck height, with an iron rail.
  const BO = TW + 1.8;
  solid(T, 'sandstone', TX - BO, DY - 0.35, TZ - BO, TX + BO, DY, z0, 'then-s4-balcony-n', 'floor');
  solid(T, 'sandstone', TX - BO, DY - 0.35, z1, TX + BO, DY, TZ + BO, 'then-s4-balcony-s', 'floor');
  solid(T, 'sandstone', TX - BO, DY - 0.35, z0, x0, DY, z1, 'then-s4-balcony-w', 'floor');
  solid(T, 'sandstone', x1, DY - 0.35, z0, TX + BO, DY, z1, 'then-s4-balcony-e', 'floor');
  for (let i = 0; i < 12; i++) {
    const t = (i + 0.5) / 12;
    vis(T, 'sandstoneTrim', TX - BO + t * BO * 2 - 0.18, DY - 1.0, TZ - BO + 0.1, TX - BO + t * BO * 2 + 0.18, DY - 0.35, TZ - BO + 0.5, noShadow);
    vis(T, 'sandstoneTrim', TX - BO + t * BO * 2 - 0.18, DY - 1.0, TZ + BO - 0.5, TX - BO + t * BO * 2 + 0.18, DY - 0.35, TZ + BO - 0.1, noShadow);
  }
  const railT = (ax0, az0, ax1, az1, id) => {
    vis(T, 'ironWork', ax0, DY + 1.0, az0, ax1, DY + 1.08, az1, noShadow);
    vis(T, 'ironWork', ax0, DY + 0.5, az0, ax1, DY + 0.55, az1, noShadow);
    col(T, ax0, DY, az0, ax1, DY + EDGE_H, az1, id, 'bound');
  };
  railT(TX - BO, TZ - BO, TX + BO, TZ - BO + 0.1, 'then-s4-balcony-rail-n');
  railT(TX - BO, TZ + BO - 0.1, TX + BO, TZ + BO, 'then-s4-balcony-rail-s');
  railT(TX - BO, TZ - BO, TX - BO + 0.1, TZ + BO, 'then-s4-balcony-rail-w');
  railT(TX + BO - 0.1, TZ - BO, TX + BO, TZ + BO, 'then-s4-balcony-rail-e');
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const a = TX - BO + t * BO * 2;
    const b = TZ - BO + t * BO * 2;
    vis(T, 'ironWork', a - 0.03, DY, TZ - BO, a + 0.03, DY + 1.05, TZ - BO + 0.06, noShadow);
    vis(T, 'ironWork', a - 0.03, DY, TZ + BO - 0.06, a + 0.03, DY + 1.05, TZ + BO, noShadow);
    vis(T, 'ironWork', TX - BO, DY, b - 0.03, TX - BO + 0.06, DY + 1.05, b + 0.03, noShadow);
    vis(T, 'ironWork', TX + BO - 0.06, DY, b - 0.03, TX + BO, DY + 1.05, b + 0.03, noShadow);
  }

  // The stair: slabs climbing the inner walls, 0.3 m a step, from the south west corner round
  // one full turn and on up the east wall to the top door at the north east corner.
  const BAND = 1.1;
  const inner = TI - BAND; // 1.3
  const RISE = 0.3;
  const stairSlabs = [];
  let h = 0;
  const run = (2 * inner) / 5;
  const segs = [
    // [axis, fixed band range, from, to]: u is x offset, v is z offset
    { dir: 'S' },
    { corner: 'SE' },
    { dir: 'E' },
    { corner: 'NE' },
    { dir: 'N' },
    { corner: 'NW' },
    { dir: 'W' },
    { corner: 'SW' },
    { dir: 'S' },
    { corner: 'SE' },
    { dir: 'E' },
  ];
  const corners = {
    SE: [inner, TI, inner, TI],
    NE: [inner, TI, -TI, -inner],
    NW: [-TI, -inner, -TI, -inner],
    SW: [-TI, -inner, inner, TI],
  };
  for (const seg of segs) {
    if (seg.corner) {
      h += RISE;
      const [u0, u1, v0, v1] = corners[seg.corner];
      stairSlabs.push([u0, v0, u1, v1, h]);
      continue;
    }
    for (let k = 0; k < 5; k++) {
      h += RISE;
      const a = -inner + run * k;
      const b = a + run;
      if (seg.dir === 'S') stairSlabs.push([a, inner, b, TI, h]);
      else if (seg.dir === 'E') stairSlabs.push([inner, -b, TI, -a, h]);
      else if (seg.dir === 'N') stairSlabs.push([-b, -TI, -a, -inner, h]);
      else stairSlabs.push([-TI, a, -inner, b, h]);
    }
  }
  // Top landing at the north east corner, level with the balcony.
  stairSlabs.push([inner, -TI, TI, -inner, DY]);
  stairSlabs.forEach(([u0, v0, u1, v1, top], i) => {
    const ax0 = TX + Math.min(u0, u1);
    const ax1 = TX + Math.max(u0, u1);
    const az0 = TZ + Math.min(v0, v1);
    const az1 = TZ + Math.max(v0, v1);
    vis(T, i % 6 === 5 ? 'sandstoneTrim' : 'sandstone', ax0, top - 0.3, az0, ax1, top, az1, { boxUvScale: 0.5 });
    col(T, ax0, top - 0.3, az0, ax1, top, az1, `then-s4-stair-${i}`, 'floor');
  });
  // Interior: a hanging lantern down the stair well and a wall lamp at the top door.
  vis(T, 'ironWork', TX - 0.02, 6.0, TZ - 0.02, TX + 0.02, T_TOP, TZ + 0.02, noShadow);
  vis(T, 'thenLampGlow', TX - 0.22, 5.6, TZ - 0.22, TX + 0.22, 6.1, TZ + 0.22, noShadow);
  vis(T, 'thenLampGlow', x1 - 0.7, DY + 1.9, TZ - 0.6, x1 - 0.6, DY + 2.2, TZ - 0.3, noShadow);

  // NOW Lamp Stack: concrete hall 20 x 20 m, 18 m high, the tower encased in its middle.
  solid(N, 'asphalt', 94.6, -0.5, -22.6, 114.6, 0, -1.4, 'now-s4-stack-floor', 'floor', { ...flat, boxUvScale: 0.26 });
  solid(N, 'nowConcreteDark', 94.0, 18.0, -22.6, 114.6, 18.6, -1.4, 'now-s4-stack-ceiling', 'ceiling', flat);
  solid(N, 'nowConcrete', 94.0, 0, -22.6, 94.6, 18.0, -14.6, 'now-s4-stack-wall-w-n', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', 94.0, 0, -9.4, 94.6, 18.0, -1.4, 'now-s4-stack-wall-w-s', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', 94.0, 3.6, -14.6, 94.6, 18.0, -9.4, 'now-s4-stack-wall-w-lintel', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', 94.6, 0, -22.6, 114.6, 18.0, -22.0, 'now-s4-stack-wall-n', 'wall', { boxUvScale: 0.26 });
  const { crewDoorMinX: CD0, crewDoorMaxX: CD1 } = S4_BOUNDS;
  solid(N, 'nowConcrete', 94.6, 0, -2.0, CD0, 18.0, -1.4, 'now-s4-stack-wall-s-w', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', CD1, 0, -2.0, 114.6, 18.0, -1.4, 'now-s4-stack-wall-s-e', 'wall', { boxUvScale: 0.26 });
  solid(N, 'nowConcrete', CD0, 3.0, -2.0, CD1, 18.0, -1.4, 'now-s4-stack-wall-s-lintel', 'wall', { boxUvScale: 0.26 });
  // East wall, built round the panel the cutter blows in at deck height (FINALE.breach).
  {
    const b = FINALE.breach;
    solid(N, 'nowConcrete', 114.0, 0, -22.0, 114.6, b.y0, -2.0, 'now-s4-stack-wall-e', 'wall', { boxUvScale: 0.26 });
    solid(N, 'nowConcrete', 114.0, b.y1, -22.0, 114.6, 18.0, -2.0, 'now-s4-stack-wall-e-top', 'wall', { boxUvScale: 0.26 });
    solid(N, 'nowConcrete', 114.0, b.y0, -22.0, 114.6, b.y1, b.z0, 'now-s4-stack-wall-e-n', 'wall', { boxUvScale: 0.26 });
    solid(N, 'nowConcrete', 114.0, b.y0, b.z1, 114.6, b.y1, -2.0, 'now-s4-stack-wall-e-s', 'wall', { boxUvScale: 0.26 });
  }
  // The encased lighthouse: a concrete column, spalled to show a strip of the old red band.
  solid(N, 'nowConcreteDark', TX - 3.4, 0, TZ - 3.4, TX + 3.4, 18.0, TZ + 3.4, 'now-s4-stack-column', 'wall', { boxUvScale: 0.26 });
  vis(N, 'tramRed', TX - 3.45, 5.3, TZ - 1.6, TX - 3.38, 6.9, TZ + 0.4, noShadow);
  vis(N, 'sandstone', TX - 3.45, 3.2, TZ - 1.3, TX - 3.38, 5.3, TZ + 0.1, noShadow);
  vis(N, 'tramRed', TX + 1.0, 12.8, TZ - 3.45, TX + 2.8, 14.4, TZ - 3.38, noShadow);
  sign(N, 's4Stack', 2.6, 1.3, TX - 3.46, 9.2, TZ, -Math.PI * 0.5);
  // Buttress ribs up the walls.
  for (let rz = -19.0; rz < -3; rz += 4.0) {
    vis(N, 'nowConcreteDark', 94.6, 0, rz - 0.35, 95.1, 18.0, rz + 0.35, { boxUvScale: 0.3 });
    if (rz > FINALE.breach.z0 && rz < FINALE.breach.z1) {
      // This rib crosses the breach panel: the part in the panel goes with it.
      vis(N, 'nowConcreteDark', 113.5, 0, rz - 0.35, 114.0, FINALE.breach.y0, rz + 0.35, { boxUvScale: 0.3 });
      vis(N, 'nowConcreteDark', 113.5, FINALE.breach.y1, rz - 0.35, 114.0, 18.0, rz + 0.35, { boxUvScale: 0.3 });
    } else {
      vis(N, 'nowConcreteDark', 113.5, 0, rz - 0.35, 114.0, 18.0, rz + 0.35, { boxUvScale: 0.3 });
    }
  }
  // Lamp deck at 10.5 m along the east side, over the ground floor.
  solid(N, 'darkSteel', S4_BOUNDS.deckMinX, DY - 0.4, -22.0, 114.0, DY, -2.0, 'now-s4-deck', 'floor', flat);
  for (const dz of [-20.0, -15.0, -9.0, -4.0]) {
    solid(N, 'darkSteel', 108.0, 0, dz - 0.2, 108.4, DY - 0.4, dz + 0.2, `now-s4-deck-leg-${dz}`, 'wall');
  }
  vis(N, 'darkSteel', 107.9, DY - 1.0, -22.0, 108.5, DY - 0.4, -2.0, noShadow);
  steelRail(N, S4_BOUNDS.deckMinX, -22.0, S4_BOUNDS.deckMinX + 0.2, TZ - 3.4, 'now-s4-deck-rail-n', DY);
  steelRail(N, S4_BOUNDS.deckMinX, TZ + 3.4, S4_BOUNDS.deckMinX + 0.2, -2.0, 'now-s4-deck-rail-s', DY);
  // The collapsed stair: the top flight hangs from the deck, the rest is a rubble heap.
  vis(N, 'darkSteel', 104.0, 6.2, -3.4, 107.4, 6.5, -2.4, { rot: [0, 0, -0.9] });
  vis(N, 'darkSteel', 106.6, 8.6, -3.4, 107.5, 10.1, -2.4, { rot: [0, 0, -0.4] });
  solid(N, 'nowConcreteDark', 101.0, 0, -4.4, 104.6, 1.0, -2.0, 'now-s4-rubble', 'cover', { rot: [0, 0, 0] });
  vis(N, 'nowConcrete', 101.4, 0.9, -4.0, 103.4, 1.6, -2.4, { rot: [0.1, 0.4, 0.15] });
  vis(N, 'darkSteel', 102.0, 0.6, -3.6, 104.2, 0.8, -3.0, { rot: [0.3, 0.2, 0.1] });
  // Cover on the stack floor for the last stand.
  solid(N, 'nowConcreteDark', 98.0, 0, -19.0, 100.0, 1.2, -17.8, 'now-s4-stack-barrier-n', 'cover', { boxUvScale: 0.4 });
  solid(N, 'nowConcreteDark', 98.4, 0, -6.0, 100.4, 1.2, -4.8, 'now-s4-stack-barrier-s', 'cover', { boxUvScale: 0.4 });
  crate(N, 110.6, -18.2, 1.1, 0, 'now-s4-stack-crate-a');
  crate(N, 111.8, -18.0, 0.9, 0, 'now-s4-stack-crate-b');
  crate(N, 111.2, -16.9, 0.8, 0, 'now-s4-stack-crate-c');
  // Lights matched to the stack zone.
  vis(N, 'darkSteel', 97.5, 9.0, -18.5, 98.5, 9.2, -17.5, noShadow);
  vis(N, 'sodiumEmissive', 97.6, 8.9, -18.4, 98.4, 9.0, -17.6, noShadow);
  vis(N, 'coldLedEmissive', 113.9, 12.2, -13.5, 114.0, 13.4, -10.5, noShadow);
  vis(N, 'lidPanelLit', 99.0, 17.86, -14.0, 102.0, 17.98, -10.0, { castShadow: false, receiveShadow: false });
  // Wren's crew door at the foot of the stack: orange crew paint on a steel door.
  vis(N, 'darkSteel', CD0 - 0.15, 0, -2.05, CD0, 3.1, -1.9);
  vis(N, 'darkSteel', CD1, 0, -2.05, CD1 + 0.15, 3.1, -1.9);
  vis(N, 'darkSteel', CD0 - 0.15, 3.0, -2.05, CD1 + 0.15, 3.15, -1.9);
  vis(N, 'sodiumEmissive', CD0 + 0.3, 3.24, -2.06, CD1 - 0.3, 3.36, -1.96, noShadow);
  sign(N, 's4Crew', 2.0, 1.0, (CD0 + CD1) / 2, 4.2, -2.06, Math.PI);
  // Crew cache on the Lamp Stack south wall just west of Wren's door: crates under a sprayed orange mark.
  const sCache = S4_TRIGGERS.stackCache;
  solid(N, 'darkSteel', sCache.x - 0.8, 0, -2.8, sCache.x + 0.8, 0.62, -2.0, 'now-s4-cache-stack', 'cover');
  vis(N, 'safetyYellow', sCache.x - 0.74, 0.62, -2.72, sCache.x - 0.04, 0.9, -2.1);
  vis(N, 'authoritySteel', sCache.x + 0.06, 0.62, -2.7, sCache.x + 0.74, 1.0, -2.1);
  vis(N, 'sodiumEmissive', sCache.x - 0.7, 2.1, -2.04, sCache.x + 0.7, 2.32, -1.98, noShadow);
  vis(N, 'sodiumEmissive', sCache.x - 0.12, 1.4, -2.04, sCache.x + 0.12, 3.0, -1.98, noShadow);

  // Behind the crew door: the crew passage, lit orange, down to the round hatch into the halls.
  solid(N, 'asphalt', CD0 - 0.4, -0.5, -1.4, CD1 + 0.4, 0, 5.2, 'now-s4-crew-floor', 'floor', flat);
  solid(N, 'nowConcreteDark', CD0 - 0.6, 3.0, -1.4, CD1 + 0.6, 3.5, 5.2, 'now-s4-crew-ceiling', 'ceiling', flat);
  solid(N, 'nowConcrete', CD0 - 0.6, 0, -1.4, CD0, 3.0, 5.2, 'now-s4-crew-wall-w', 'wall', { boxUvScale: 0.3 });
  solid(N, 'nowConcrete', CD1, 0, -1.4, CD1 + 0.6, 3.0, 5.2, 'now-s4-crew-wall-e', 'wall', { boxUvScale: 0.3 });
  solid(N, 'nowConcrete', CD0, 0, 4.6, CD1, 3.0, 5.2, 'now-s4-crew-wall-end', 'wall', { boxUvScale: 0.3 });
  cyl(N, 'darkSteel', (CD0 + CD1) / 2, 1.3, 4.52, 1.05, 1.05, 0.16, 16, { rot: [Math.PI * 0.5, 0, 0] });
  cyl(N, 'authoritySteel', (CD0 + CD1) / 2, 1.3, 4.42, 0.2, 0.2, 0.12, 10, { rot: [Math.PI * 0.5, 0, 0], castShadow: false });
  vis(N, 'sodiumEmissive', (CD0 + CD1) / 2 - 0.9, 2.6, 4.5, (CD0 + CD1) / 2 + 0.9, 2.72, 4.58, noShadow);
  vis(N, 'sodiumEmissive', CD0 + 0.02, 2.2, 0.2, CD0 + 0.08, 2.34, 3.8, noShadow);
  for (const pz of [0.6, 2.2, 3.8]) cyl(N, 'ductMetal', CD1 - 0.25, 1.2 + pz * 0.2, pz, 0.12, 0.12, 2.4, 8, { castShadow: false });
  crate(N, CD0 + 0.5, 3.4, 0.7);

  // The finale pieces: the breach panel, the cutter outside it and the ASF charge on the deck.
  const finale = buildStackFinale({
    createBatcher: ctx.createBatcher,
    materials,
    collisionNow,
    parent: nowGroups[NOW_ZONES.length - 1],
    layer: N,
  });

  // =============================================================================================
  // Dynamic pieces: the vestibule door that shuts behind, and the crew door
  // =============================================================================================
  const doorGeom = new THREE.BoxGeometry(0.3, 4.2, 4.0);
  const backDoor = new THREE.Mesh(doorGeom, materials.authoritySteel);
  backDoor.name = 'sealing-s4-back-door';
  backDoor.layers.set(N);
  backDoor.castShadow = true;
  backDoor.receiveShadow = true;
  const BACK_DOOR_OPEN_Y = 2.1 + 4.3;
  const BACK_DOOR_SHUT_Y = 2.1;
  backDoor.position.set(26.0, BACK_DOOR_OPEN_Y, 0.4);
  nowGroups[0].add(backDoor);
  let backDoorShut = false;
  let backDoorProgress = 0;
  let backDoorCollider = null;

  const crewGeom = new THREE.BoxGeometry(CD1 - CD0, 3.0, 0.24);
  const crewDoor = new THREE.Mesh(crewGeom, materials.authoritySteel);
  crewDoor.name = 'sealing-s4-crew-door';
  crewDoor.layers.set(N);
  crewDoor.position.set((CD0 + CD1) / 2, 1.5, -1.7);
  nowGroups[NOW_ZONES.length - 1].add(crewDoor);
  let crewDoorOpen = false;
  let crewDoorProgress = 0;
  let crewDoorSlam = false;
  let crewDoorHeld = false; // the outro holds it shut until the slam
  let crewDoorCollider = collisionNow.addBox(CD0, 0, -2.0, CD1, 3.0, -1.4, { id: 'now-s4-crew-door', tag: 'door' });

  function syncBackDoorCollider() {
    if (backDoorShut && !backDoorCollider) {
      backDoorCollider = collisionNow.addBox(25.82, 0, -1.6, 26.18, 4.2, 2.4, { id: 'now-s4-back-door', tag: 'door' });
    } else if (!backDoorShut && backDoorCollider) {
      collisionNow.removeBox(backDoorCollider);
      backDoorCollider = null;
    }
  }

  function setBackDoorShut(shut, { immediate = false } = {}) {
    backDoorShut = Boolean(shut);
    syncBackDoorCollider();
    if (immediate) {
      backDoorProgress = backDoorShut ? 1 : 0;
      backDoor.position.y = THREE.MathUtils.lerp(BACK_DOOR_OPEN_Y, BACK_DOOR_SHUT_Y, backDoorProgress);
    }
    return backDoorShut;
  }

  /** Outro staging: holds the (already open) door shut on camera, then lets it slam up. */
  function holdCrewDoor(held) {
    crewDoorHeld = Boolean(held);
    if (crewDoorHeld) {
      crewDoorProgress = 0;
      crewDoor.position.y = 1.5;
    }
  }

  function setCrewDoorOpen(open, { immediate = false } = {}) {
    crewDoorOpen = Boolean(open);
    if (crewDoorOpen && crewDoorCollider) {
      collisionNow.removeBox(crewDoorCollider);
      crewDoorCollider = null;
    } else if (!crewDoorOpen && !crewDoorCollider) {
      crewDoorCollider = collisionNow.addBox(CD0, 0, -2.0, CD1, 3.0, -1.4, { id: 'now-s4-crew-door', tag: 'door' });
    }
    if (!crewDoorOpen || immediate) crewDoorSlam = false;
    if (immediate) {
      crewDoorHeld = false;
      crewDoorProgress = crewDoorOpen ? 1 : 0;
      crewDoor.position.y = 1.5 + crewDoorProgress * 2.9;
    }
    return crewDoorOpen;
  }

  // Flush the section's batches and signs into the section group.
  const meshes = thenBatcher.flush(group);
  nowBatchers.forEach((b, i) => meshes.push(...b.flush(nowGroups[i])));
  for (const mesh of meshes) mesh.name = mesh.name.replace('merrow-', 'harbour-');
  const signMeshes = [];
  for (const bucket of signBuckets.values()) {
    const merged = bucket.list.length === 1 ? bucket.list[0] : mergeGeometries(bucket.list, false);
    if (bucket.list.length > 1) for (const g of bucket.list) g.dispose();
    const mesh = new THREE.Mesh(merged, ctx.signMaterials[bucket.matKey]);
    mesh.name = `harbour-L${bucket.layer}-sign-${bucket.matKey}`;
    mesh.layers.set(bucket.layer);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    (bucket.zi >= 0 ? nowGroups[bucket.zi] : group).add(mesh);
    signMeshes.push(mesh);
  }

  let warmupVisible = false;
  let shown = true;
  let viewX = 0;
  function syncVisibility() {
    group.visible = shown || warmupVisible;
    NOW_ZONES.forEach((z, i) => {
      nowGroups[i].visible = warmupVisible || (viewX >= z.seenFromX && viewX <= z.seenToX);
    });
  }
  /** Section on or off as a whole, and which sealed NOW rooms can be seen from camera x. */
  function setVisible(visible, cameraX = viewX) {
    shown = Boolean(visible);
    viewX = cameraX;
    syncVisibility();
  }
  function setWarmupVisible(visible) {
    warmupVisible = Boolean(visible);
    syncVisibility();
    finale.setWarmupVisible(warmupVisible);
  }

  function tick(dt) {
    if (dt <= 0) return;
    finale.tick(dt);
    const backTarget = backDoorShut ? 1 : 0;
    if (backDoorProgress !== backTarget) {
      backDoorProgress = backTarget > backDoorProgress ? Math.min(1, backDoorProgress + dt * 1.6) : Math.max(0, backDoorProgress - dt * 1.6);
      const e = backDoorProgress * backDoorProgress * (3 - 2 * backDoorProgress);
      backDoor.position.y = THREE.MathUtils.lerp(BACK_DOOR_OPEN_Y, BACK_DOOR_SHUT_Y, e);
    }
    const crewTarget = crewDoorOpen ? 1 : 0;
    if (crewDoorProgress !== crewTarget && !crewDoorHeld) {
      crewDoorProgress = crewTarget > crewDoorProgress ? Math.min(1, crewDoorProgress + dt * (crewDoorSlam ? 5 : 0.7)) : Math.max(0, crewDoorProgress - dt * 0.7);
      const e = crewDoorProgress * crewDoorProgress * (3 - 2 * crewDoorProgress);
      crewDoor.position.y = 1.5 + e * 2.9;
    }
  }

  function dispose() {
    if (backDoorCollider) collisionNow.removeBox(backDoorCollider);
    if (crewDoorCollider) collisionNow.removeBox(crewDoorCollider);
    for (const mesh of meshes) mesh.geometry.dispose();
    for (const mesh of signMeshes) mesh.geometry.dispose();
    doorGeom.dispose();
    crewGeom.dispose();
    finale.dispose();
    root.remove(group);
  }

  return {
    id: 'sealing-s4',
    bounds: S4_BOUNDS,
    spawns: S4_SPAWNS,
    triggers: S4_TRIGGERS,
    group,
    stats: {
      meshCount: meshes.length + signMeshes.length,
      stairSteps: stairSlabs.length,
    },
    get nowZonesVisible() {
      return nowGroups.map((g) => g.visible);
    },
    get backDoorShut() {
      return backDoorShut;
    },
    get crewDoorOpen() {
      return crewDoorOpen;
    },
    setBackDoorShut,
    setCrewDoorOpen,
    holdCrewDoor,
    slamCrewDoor() {
      crewDoorHeld = false;
      crewDoorSlam = true;
    },
    finale,
    setVisible,
    setWarmupVisible,
    tick,
    dispose,
  };
}
