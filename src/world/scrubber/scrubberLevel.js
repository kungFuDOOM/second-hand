/**
 * Level 2, THE SCRUBBER HALLS: geometry for both eras (see layout.js for the plan).
 * Returns the same shape as buildLevelMerrow, so player, shift, enemies and the debug hook do not care
 * which level they are in. Static pieces are merged per material and era; the moving ones (doors, the
 * 2411 rotor, the valve wheel) are small groups of their own.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { createFoliageClusterGeometry, LAYER_NOW, LAYER_THEN } from '../levelMerrow.js';
import { buildLiftShaft } from '../../cinematics/liftShaft.js';
import { createSteamSystem } from '../../fx/steam.js';
import { createFireSystem } from '../../fx/fireSmoke.js';
import { createLightShafts, createMotes } from './ambience.js';
import { createScrubberMaterials } from './materials.js';
import { createWear } from './wear.js';
import { createDrumPanels } from './drumPanels.js';
import {
  AIRLOCK, ARMOR, BASIN_Y, CACHES, CONSOLE, CORE, COVER_POINTS, DOORS, DOOR_H, DOOR_HALF, DRUMS, DRUM_RADIUS,
  FOG_VOLUMES, GALLERY, INTAKE, ORIGIN_X, RELAY_SHAFT, RING_Y, SPAWNS, VALVE,
} from './layout.js';

const N = LAYER_NOW;
const T = LAYER_THEN;
const BOTH = [T, N];
const RAIL_H = 1.3; // higher than a jump
const NO_SHADOW = { castShadow: false };
const FLAT = { castShadow: false, receiveShadow: true };
const GHOST = { castShadow: false, receiveShadow: false };

export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function signTexture(lines, { bg = '#1a2126', fg = '#f4b942', accent = null, serif = false, w = 1024, h = 320 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = accent ?? fg;
  g.lineWidth = 7;
  g.strokeRect(16, 16, w - 32, h - 32);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((text, i) => {
    let size = i === 0 ? 104 : 50;
    const font = (px) => (serif ? `700 ${px}px Georgia, "Times New Roman", serif` : `800 ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`);
    g.font = font(size);
    const room = w - 90;
    const width = g.measureText(text).width;
    if (width > room) {
      size = Math.floor((size * room) / width);
      g.font = font(size);
    }
    g.fillStyle = i === 0 ? fg : (accent ?? fg);
    g.fillText(text, w / 2, lines.length === 1 ? h / 2 : i === 0 ? h * 0.4 : h * 0.6 + i * 26);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function buildScrubberLevel({ scene, kit, quality = 'High' }) {
  const root = new THREE.Group();
  root.name = 'level-scrubber';
  const then = new CollisionWorld('scrubber-then');
  const now = new CollisionWorld('scrubber-now');
  const worldOf = (layer) => (layer === T ? then : now);
  const time = { value: 0 };
  const palette = createScrubberMaterials(kit.materials, time);
  const rand = seededRandom(26502411);
  const owned = []; // geometries and textures to dispose

  const batcher = kit.createBatcher();
  batcher.materials = { ...kit.materials, ...palette.own };
  const newBatcher = () => {
    const b = kit.createBatcher();
    b.materials = batcher.materials;
    return b;
  };

  // --- Builders: boxes from min and max corners ---------------------------------------------------
  const vis = (layer, mat, x0, y0, z0, x1, y1, z1, opts = {}) =>
    batcher.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, opts);
  const col = (layer, x0, y0, z0, x1, y1, z1, id, tag = 'wall', extra = {}) =>
    worldOf(layer).addBox(x0, y0, z0, x1, y1, z1, { id: `l2-${id}`, tag, ...extra });
  function solid(layer, mat, x0, y0, z0, x1, y1, z1, id, tag = 'wall', opts = {}) {
    vis(layer, mat, x0, y0, z0, x1, y1, z1, opts);
    return col(layer, x0, y0, z0, x1, y1, z1, id, tag);
  }
  const cyl = (layer, mat, x, y, z, r0, r1, h, seg = 12, opts = {}) => batcher.addCylinder(layer, mat, x, y, z, r0, r1, h, seg, opts);
  const pipeX = (layer, mat, x0, x1, y, z, r, opts = {}) => cyl(layer, mat, (x0 + x1) / 2, y, z, r, r, x1 - x0, 10, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW, ...opts });
  const pipeZ = (layer, mat, z0, z1, x, y, r, opts = {}) => cyl(layer, mat, x, y, (z0 + z1) / 2, r, r, z1 - z0, 10, { rot: [Math.PI / 2, 0, 0], ...NO_SHADOW, ...opts });

  /** Railing along X or Z, up to y + 1.1, with a collider a body cannot jump and a bullet ignores. */
  function rail(layer, x0, z0, x1, z1, y, id, { solidRail = true } = {}) {
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const len = alongX ? x1 - x0 : z1 - z0;
    if (len < 0.2) return;
    const [top, mid, post] = layer === T ? ['brass', 'brushedSteel', 'brushedSteel'] : ['safetyYellow', 'rust', 'rust'];
    const strip = (mat, y0, y1, half) =>
      alongX ? vis(layer, mat, x0, y + y0, z0 - half, x1, y + y1, z0 + half, NO_SHADOW) : vis(layer, mat, x0 - half, y + y0, z0, x0 + half, y + y1, z1, NO_SHADOW);
    strip(top, 1.02, 1.1, 0.045);
    if (layer === T) strip('glassPane', 0.14, 0.98, 0.012);
    else strip(mid, 0.5, 0.55, 0.025);
    strip(mid, 0.0, 0.12, 0.03);
    const posts = Math.max(1, Math.round(len / 1.7));
    for (let i = 0; i <= posts; i++) {
      const px = alongX ? x0 + (len * i) / posts : x0;
      const pz = alongX ? z0 : z0 + (len * i) / posts;
      vis(layer, post, px - 0.035, y, pz - 0.035, px + 0.035, y + 1.06, pz + 0.035, NO_SHADOW);
    }
    if (solidRail) {
      const half = 0.08;
      if (alongX) col(layer, x0, y, z0 - half, x1, y + RAIL_H, z0 + half, id, 'bound', { seeThrough: true });
      else col(layer, x0 - half, y, z0, x0 + half, y + RAIL_H, z1, id, 'bound', { seeThrough: true });
    }
  }

  let drumPanels = null;
  const signs = [];
  function sign(layer, lines, w, x, y, z, rotY, style = {}) {
    const tex = signTexture(lines, style);
    const glow = style.glow ?? 0.35;
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: glow, roughness: 0.55, metalness: 0.15 });
    const geo = new THREE.PlaneGeometry(w, w * 0.3125);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.layers.set(layer);
    root.add(mesh);
    signs.push(mesh);
    owned.push(tex, mat, geo);
  }

  const foliage = [];
  const GREENS = ['#7fae48', '#5c9440', '#93b85a', '#4c8038', '#a3c060'].map((c) => new THREE.Color(c));
  /** Clumps of fern and leaf over a bed. */
  function plants(x0, z0, x1, z1, y, perM2, size = 0.7) {
    const count = Math.round((x1 - x0) * (z1 - z0) * perM2);
    for (let i = 0; i < count; i++) {
      const s = size * (0.6 + rand() * 0.9);
      foliage.push({
        x: x0 + (x1 - x0) * rand(), y: y + s * 0.3, z: z0 + (z1 - z0) * rand(),
        s, sy: s * (0.8 + rand() * 0.7), ry: rand() * Math.PI * 2, tilt: (rand() - 0.5) * 0.5, color: GREENS[Math.floor(rand() * GREENS.length)],
      });
    }
  }
  /** Raised hydro bed: tiled box, moss on top, ferns. A little under chest high, so it is cover. */
  function hydroBed(x0, z0, x1, z1, id, h = 0.95) {
    vis(T, 'ceramic', x0, 0, z0, x1, h - 0.12, z1);
    vis(T, 'tealTile', x0 - 0.02, h - 0.34, z0 - 0.02, x1 + 0.02, h - 0.2, z1 + 0.02, NO_SHADOW);
    vis(T, 'brushedSteel', x0 - 0.05, h - 0.12, z0 - 0.05, x1 + 0.05, h - 0.04, z1 + 0.05, NO_SHADOW);
    vis(T, 'moss', x0 + 0.07, h - 0.1, z0 + 0.07, x1 - 0.07, h, z1 - 0.07, NO_SHADOW);
    plants(x0 + 0.2, z0 + 0.2, x1 - 0.2, z1 - 0.2, h, 4.2);
    col(T, x0, 0, z0, x1, h + 0.1, z1, id, 'cover');
  }
  /** 2650 cover: a concrete block with a rusted cap and a hazard face. */
  function barrier(x0, z0, x1, z1, id, h = 1.15) {
    vis(N, 'nowConcreteDark', x0, 0, z0, x1, h - 0.1, z1, { bevel: 0.05, boxUvScale: 0.4 });
    vis(N, 'rust', x0 - 0.04, h - 0.12, z0 - 0.04, x1 + 0.04, h, z1 + 0.04, NO_SHADOW);
    vis(N, 'safetyYellow', x0 - 0.015, 0.12, z0 + 0.1, x1 + 0.015, 0.34, z1 - 0.1, NO_SHADOW);
    col(N, x0, 0, z0, x1, h, z1, id, 'cover');
  }

  // =================================================================================================
  // Shell shared by intake and gallery: walls, roofs, clerestory
  // =================================================================================================
  /** Long side wall. NOW: concrete with ribs. THEN: tile to head height, then glass up to the roof. */
  function sideWall(room, sideSign, id) {
    const z0 = sideSign * room.halfZ;
    const z1 = sideSign * (room.halfZ + 0.6);
    const [lo, hi] = [Math.min(z0, z1), Math.max(z0, z1)];
    const inner = z0;
    const inward = -sideSign;
    solid(N, 'nowConcrete', room.minX - 0.6, -7, lo, room.maxX + 0.6, room.height, hi, `${id}-n`, 'wall', { boxUvScale: 0.26 });
    col(T, room.minX - 0.6, -1, lo, room.maxX + 0.6, room.height, hi, `${id}-t`, 'wall');
    vis(T, 'ceramic', room.minX - 0.6, 0, lo, room.maxX + 0.6, 2.4, hi, { boxUvScale: 0.5 });
    vis(T, 'tealTile', room.minX, 2.1, inner - 0.03, room.maxX, 2.32, inner + 0.03, NO_SHADOW);
    vis(T, 'tealTile', room.minX, 0, inner - 0.04, room.maxX, 0.26, inner + 0.04, NO_SHADOW);
    vis(T, 'brushedSteel', room.minX - 0.6, 2.4, lo - 0.05, room.maxX + 0.6, 2.52, hi + 0.05);
    vis(T, 'glassPane', room.minX, 2.52, z0 + sideSign * 0.28, room.maxX, room.height - 0.5, z0 + sideSign * 0.32, GHOST);
    vis(T, 'brushedSteel', room.minX - 0.6, room.height - 0.5, lo, room.maxX + 0.6, room.height, hi);
    const bays = Math.round((room.maxX - room.minX) / 3);
    for (let i = 0; i <= bays; i++) {
      const x = room.minX + ((room.maxX - room.minX) * i) / bays;
      vis(T, 'brushedSteel', x - 0.07, 2.5, lo + 0.16, x + 0.07, room.height, hi - 0.16);
      if (i % 2 === 0) {
        vis(N, 'nowConcreteDark', x - 0.35, 0, Math.min(inner, inner + inward * 0.45), x + 0.35, room.height, Math.max(inner, inner + inward * 0.45), { boxUvScale: 0.3 });
        if (i > 0 && i < bays) {
          // Bulkhead lamps between the ribs, one in three dead.
          const lampMat = i % 6 === 2 ? 'lidPanelDim' : 'sodiumEmissive';
          vis(N, 'rust', x + 1.2, 3.5, Math.min(inner, inner + inward * 0.24), x + 1.8, 3.66, Math.max(inner, inner + inward * 0.24), NO_SHADOW);
          vis(N, lampMat, x + 1.27, 3.38, Math.min(inner, inner + inward * 0.2), x + 1.73, 3.5, Math.max(inner, inner + inward * 0.2), GHOST);
        }
      }
    }
    for (const y of [4.75, 7.0]) if (y < room.height - 1) vis(T, 'brushedSteel', room.minX, y, z0 + sideSign * 0.22, room.maxX, y + 0.07, z0 + sideSign * 0.38, NO_SHADOW);
    // Pipe runs down the 2650 wall, over the old window line.
    pipeX(N, 'rust', room.minX, room.maxX, 5.0, inner + inward * 0.62, 0.2);
    pipeX(N, 'ductMetal', room.minX, room.maxX, 5.6, inner + inward * 0.55, 0.11);
    pipeX(N, 'rust', room.minX, room.maxX, 2.35, inner + inward * 0.56, 0.08);
    vis(N, 'safetyYellow', room.minX, 0.02, inner + inward * 0.02 - 0.02, room.maxX, 0.2, inner + inward * 0.02 + 0.02, NO_SHADOW);
  }

  /** Cross wall with a doorway in the middle; `x0..x1` thick, both eras. */
  function crossWall(x0, x1, halfZ, height, id) {
    for (const layer of BOTH) {
      const mat = layer === N ? 'nowConcrete' : 'ceramic';
      solid(layer, mat, x0, -7, -halfZ - 0.6, x1, height, -DOOR_HALF, `${id}-a-${layer}`, 'wall', { boxUvScale: 0.3 });
      solid(layer, mat, x0, -7, DOOR_HALF, x1, height, halfZ + 0.6, `${id}-b-${layer}`, 'wall', { boxUvScale: 0.3 });
      solid(layer, mat, x0, DOOR_H, -DOOR_HALF, x1, height, DOOR_HALF, `${id}-lintel-${layer}`, 'wall', { boxUvScale: 0.3 });
      const frame = layer === N ? 'rust' : 'brass';
      vis(layer, frame, x0 - 0.12, 0, -DOOR_HALF - 0.28, x1 + 0.12, DOOR_H + 0.28, -DOOR_HALF);
      vis(layer, frame, x0 - 0.12, 0, DOOR_HALF, x1 + 0.12, DOOR_H + 0.28, DOOR_HALF + 0.28);
      vis(layer, frame, x0 - 0.12, DOOR_H, -DOOR_HALF, x1 + 0.12, DOOR_H + 0.28, DOOR_HALF);
    }
    for (const x of [x0 - 0.16, x1 + 0.16]) {
      vis(N, 'emberGlow', x - 0.05, DOOR_H + 0.36, -1.0, x + 0.05, DOOR_H + 0.48, 1.0, GHOST);
      vis(T, 'goldGlow', x - 0.05, DOOR_H + 0.36, -1.0, x + 0.05, DOOR_H + 0.46, 1.0, GHOST);
    }
  }

  function roof(room) {
    const { minX, maxX, halfZ, height } = room;
    solid(N, 'nowConcreteDark', minX - 0.6, height, -halfZ - 0.6, maxX + 0.6, height + 0.6, halfZ + 0.6, `roof-n-${minX}`, 'ceiling', { ...FLAT, boxUvScale: 0.24 });
    col(T, minX - 0.6, height, -halfZ - 0.6, maxX + 0.6, height + 0.6, halfZ + 0.6, `roof-t-${minX}`, 'ceiling');
    vis(T, 'glassPane', minX, height + 0.1, -halfZ, maxX, height + 0.14, halfZ, GHOST);
    for (let x = minX + 1.5; x < maxX; x += 3) {
      vis(T, 'brushedSteel', x - 0.1, height - 0.35, -halfZ, x + 0.1, height + 0.12, halfZ);
      vis(N, 'rust', x - 0.22, height - 0.7, -halfZ, x + 0.22, height, halfZ, FLAT);
    }
    for (const z of [-halfZ / 2, 0, halfZ / 2]) vis(T, 'brushedSteel', minX, height - 0.1, z - 0.05, maxX, height + 0.1, z + 0.05);
    // 2650: a main duct with straps, and a few dying light panels.
    pipeX(N, 'ductMetal', minX, maxX, height - 1.5, -halfZ * 0.45, 0.62);
    pipeX(N, 'rust', minX, maxX, height - 1.2, halfZ * 0.5, 0.36);
    for (let x = minX + 2; x < maxX; x += 4) cyl(N, 'rust', x, height - 1.5, -halfZ * 0.45, 0.68, 0.68, 0.16, 12, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    for (let x = minX + 6, i = 0; x < maxX - 2; x += 8, i++) vis(N, i % 2 ? 'lidPanelDim' : 'lidPanelLit', x - 1.1, height - 0.78, -0.5, x + 1.1, height - 0.7, 0.5, GHOST);
  }

  /** Tiled 2411 floor with brass inlays. */
  function tiledFloor(x0, z0, x1, z1) {
    vis(T, 'ceramic', x0, -0.3, z0, x1, 0, z1, { ...FLAT, boxUvScale: 0.5 });
  }
  const inlay = (x0, z0, x1, z1, mat = 'tealTile') => vis(T, mat, x0, -0.02, z0, x1, 0.006, z1, FLAT);

  // =================================================================================================
  // 1. Intake sump
  // =================================================================================================
  {
    const { minX: A, maxX: B, halfZ: Z } = INTAKE;
    const bx = (v) => ORIGIN_X + v;
    solid(N, 'nowConcrete', A - 0.6, -1, -Z - 0.6, A, INTAKE.height, Z + 0.6, 'intake-w-n', 'wall', { boxUvScale: 0.26 });
    solid(T, 'ceramic', A - 0.6, -1, -Z - 0.6, A, INTAKE.height, Z + 0.6, 'intake-w-t', 'wall', { boxUvScale: 0.5 });
    sideWall(INTAKE, -1, 'intake-side-a');
    sideWall(INTAKE, 1, 'intake-side-b');
    crossWall(bx(30), bx(30.6), Z, INTAKE.height + 1, 'intake-e');
    roof(INTAKE);

    // Floors. NOW: decks and catwalks a step above flooded basins; the basins have a floor to wade on.
    const deck = (x0, z0, x1, z1, id, mat = 'wetConcrete') => solid(N, mat, bx(x0), -1.6, z0, bx(x1), 0, z1, id, 'floor', { ...FLAT, boxUvScale: 0.3 });
    deck(-0.6, -Z - 0.6, 8, Z + 0.6, 'intake-deck-w');
    deck(22, -Z - 0.6, 30.6, Z + 0.6, 'intake-deck-e');
    deck(8, -Z - 0.6, 22, -7.5, 'intake-deck-n');
    deck(8, 7.5, 22, Z + 0.6, 'intake-deck-s');
    deck(8, -1.4, 22, 1.4, 'intake-catwalk', 'grate');
    for (const [z0, z1, id] of [[-7.5, -1.4, 'n'], [1.4, 7.5, 's']]) deck(13.6, z0, 16.4, z1, `intake-cross-${id}`, 'grate');
    col(N, bx(8), -1.7, -7.5, bx(22), BASIN_Y, 7.5, 'intake-basin', 'floor');
    vis(N, 'nowConcreteDark', bx(8), -1.7, -7.5, bx(22), BASIN_Y, 7.5, FLAT);
    vis(N, 'sumpWater', bx(8), -0.62, -7.5, bx(22), -0.55, 7.5, FLAT);
    // Hazard lips along every basin edge.
    for (const z of [-7.5, -1.4, 1.4, 7.5]) vis(N, 'safetyYellow', bx(8), -0.02, z - 0.09, bx(22), 0.014, z + 0.09, FLAT);
    for (const x of [8, 13.6, 16.4, 22]) {
      vis(N, 'safetyYellow', bx(x - 0.09), -0.02, -7.5, bx(x + 0.09), 0.014, -1.4, FLAT);
      vis(N, 'safetyYellow', bx(x - 0.09), -0.02, 1.4, bx(x + 0.09), 0.014, 7.5, FLAT);
    }
    // Plates across the grating, so the walk reads as steel sections.
    for (let x = 8.7; x < 22; x += 1.4) vis(N, 'rust', bx(x - 0.03), 0, -1.35, bx(x + 0.03), 0.02, 1.35, FLAT);

    // THEN: one tiled floor, glass over the settling pools.
    col(T, bx(-0.6), -0.6, -Z - 0.6, bx(30.6), 0, Z + 0.6, 'intake-floor-t', 'floor');
    tiledFloor(bx(-0.6), -Z - 0.6, bx(8), Z + 0.6);
    tiledFloor(bx(22), -Z - 0.6, bx(30.6), Z + 0.6);
    tiledFloor(bx(8), -Z - 0.6, bx(22), -7.5);
    tiledFloor(bx(8), 7.5, bx(22), Z + 0.6);
    tiledFloor(bx(8), -1.4, bx(22), 1.4);
    tiledFloor(bx(13.6), -7.5, bx(16.4), 7.5);
    for (const [x0, x1] of [[8, 13.6], [16.4, 22]]) {
      for (const [z0, z1] of [[-7.5, -1.4], [1.4, 7.5]]) {
        vis(T, 'tealTile', bx(x0), -1.7, z0, bx(x1), -1.5, z1, FLAT);
        vis(T, 'poolWater', bx(x0), -0.62, z0, bx(x1), -0.55, z1, FLAT);
        vis(T, 'glassFloor', bx(x0), -0.07, z0, bx(x1), 0, z1, FLAT);
        for (let x = x0 + 1.4; x < x1; x += 1.4) vis(T, 'brass', bx(x - 0.03), -0.1, z0, bx(x + 0.03), 0.004, z1, FLAT);
        for (const z of [z0, z1]) vis(T, 'brass', bx(x0), -0.12, z - 0.05, bx(x1), 0.008, z + 0.05, FLAT);
      }
    }
    inlay(bx(0), -0.9, bx(8), -0.78);
    inlay(bx(0), 0.78, bx(8), 0.9);
    inlay(bx(8), -0.9, bx(30), -0.78);
    inlay(bx(8), 0.78, bx(30), 0.9);

    // Scrubber drums, floor to roof.
    const hatches = [];
    for (const [dx, dz] of DRUMS) {
      const h = INTAKE.height;
      cyl(N, 'rust', dx, h / 2 - 0.8, dz, DRUM_RADIUS, DRUM_RADIUS, h + 1.6, 24, { boxUvScale: 0.3 });
      cyl(T, 'ceramic', dx, h / 2 - 0.8, dz, DRUM_RADIUS, DRUM_RADIUS, h + 1.6, 28);
      for (const y of [0.9, 3.4, 5.9, 8.2]) {
        cyl(N, 'bandSteel', dx, y, dz, DRUM_RADIUS + 0.1, DRUM_RADIUS + 0.1, 0.24, 24, NO_SHADOW);
        cyl(T, 'brass', dx, y, dz, DRUM_RADIUS + 0.06, DRUM_RADIUS + 0.06, 0.12, 28, NO_SHADOW);
      }
      cyl(T, 'tealTile', dx, 2.1, dz, DRUM_RADIUS + 0.03, DRUM_RADIUS + 0.03, 1.3, 28, NO_SHADOW);
      // Burner hatch with hot louvres in 2650 (drumPanels.js); a gold sight glass, still running, in 2411.
      const face = dz < 0 ? 1 : -1;
      vis(N, 'darkSteel', dx - 0.42, 1.2, dz + face * (DRUM_RADIUS - 0.1), dx + 0.42, 2.9, dz + face * (DRUM_RADIUS + 0.1), NO_SHADOW);
      hatches.push({ x: dx, y: 1.7, z: dz + face * (DRUM_RADIUS + 0.08), face });
      vis(T, 'goldGlow', dx - 0.18, 1.4, dz + face * (DRUM_RADIUS + 0.04) - 0.03, dx + 0.18, 2.8, dz + face * (DRUM_RADIUS + 0.04) + 0.03, GHOST);
      for (const layer of BOTH) col(layer, dx - 1.62, -1.7, dz - 1.62, dx + 1.62, h, dz + 1.62, `drum-${dx}-${dz}-${layer}`, 'wall');
      pipeZ(N, 'rust', Math.min(dz, face * -Z), Math.max(dz, face * -Z), dx, 6.6, 0.34);
      pipeZ(T, 'brushedSteel', Math.min(dz, face * -Z), Math.max(dz, face * -Z), dx, 6.6, 0.26);
    }
    drumPanels = createDrumPanels(hatches, N, seededRandom(4104));
    root.add(drumPanels.mesh);

    // Cover.
    barrier(bx(6.0), -4.6, bx(6.7), -2.6, 'i-cov-1');
    barrier(bx(6.0), 2.6, bx(6.7), 4.6, 'i-cov-2');
    barrier(bx(24.2), -6.4, bx(24.9), -4.2, 'i-cov-3');
    barrier(bx(24.2), 4.2, bx(24.9), 6.4, 'i-cov-4');
    barrier(bx(26.4), -1.2, bx(27.1), 1.2, 'i-cov-5');
    barrier(bx(16.6), -9.9, bx(17.4), -8.6, 'i-cov-6');
    barrier(bx(13.4), 8.6, bx(14.2), 9.9, 'i-cov-7');
    // A dead pump in the middle of the crossing, and one in 2411 that still runs.
    solid(N, 'rust', bx(14.3), 0, -0.6, bx(15.7), 1.0, 0.6, 'i-pump-n', 'cover', { bevel: 0.08 });
    cyl(N, 'darkSteel', bx(15), 1.15, 0, 0.42, 0.5, 0.3, 14, NO_SHADOW);
    solid(T, 'brushedSteel', bx(14.3), 0, -0.6, bx(15.7), 1.0, 0.6, 'i-pump-t', 'cover', { bevel: 0.08 });
    cyl(T, 'brass', bx(15), 1.15, 0, 0.42, 0.5, 0.3, 18, NO_SHADOW);
    hydroBed(bx(2.4), -9.9, bx(7.0), -8.5, 'i-bed-1');
    hydroBed(bx(2.4), 8.5, bx(7.0), 9.9, 'i-bed-2');
    hydroBed(bx(24.0), -7.0, bx(25.2), -3.0, 'i-bed-3');
    hydroBed(bx(24.0), 3.0, bx(25.2), 7.0, 'i-bed-4');
    // The crew hatch Holt came down, behind the spawn.
    cyl(N, 'darkSteel', bx(0.06), 1.3, 0, 1.15, 1.15, 0.2, 20, { rot: [0, 0, Math.PI / 2] });
    cyl(N, 'safetyYellow', bx(0.18), 1.3, 0, 0.22, 0.22, 0.14, 12, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    vis(N, 'emberGlow', bx(0.02), 2.7, -0.9, bx(0.1), 2.82, 0.9, GHOST);
    vis(T, 'brass', bx(0.0), 0, -1.3, bx(0.08), 2.8, 1.3);
    vis(T, 'warmWood', bx(0.04), 0, -1.15, bx(0.12), 2.65, 1.15);
    sign(N, ['SCRUBBER INTAKE 04', 'SUMP FLOODED  MAIN LOCK DEAD'], 4.6, bx(29.9), 5.1, 0, -Math.PI / 2, { glow: 0.5 });
    sign(T, ['MERROW ATMOSPHERE WORKS', 'MUNICIPAL PLANT, EST 2398'], 5.4, bx(29.9), 5.1, 0, -Math.PI / 2, { bg: '#17403f', fg: '#f3e4c0', accent: '#d9b56c', serif: true, glow: 0.12 });
  }

  // =================================================================================================
  // 2. Bio filter gallery
  // =================================================================================================
  {
    const { minX: A, maxX: B, halfZ: Z, gapMinX: G0, gapMaxX: G1 } = GALLERY;
    const bx = (v) => ORIGIN_X + v;
    sideWall(GALLERY, -1, 'gal-side-a');
    sideWall(GALLERY, 1, 'gal-side-b');
    crossWall(bx(66), bx(66.6), CORE.radius + 1, CORE.height, 'gal-e');
    roof(GALLERY);

    // NOW: two landings either side of an open shaft (no floor collider in it).
    solid(N, 'wetConcrete', A, -1.6, -Z - 0.6, G0, 0, Z + 0.6, 'gal-land-w', 'floor', { ...FLAT, boxUvScale: 0.3 });
    solid(N, 'wetConcrete', G1, -1.6, -Z - 0.6, B + 0.6, 0, Z + 0.6, 'gal-land-e', 'floor', { ...FLAT, boxUvScale: 0.3 });
    vis(N, 'nowConcreteDark', G0 - 0.3, -7, -Z, G0, -1.6, Z, FLAT);
    vis(N, 'nowConcreteDark', G1, -7, -Z, G1 + 0.3, -1.6, Z, FLAT);
    vis(N, 'sumpWater', G0 - 0.3, -5.6, -Z, G1 + 0.3, -5.5, Z, FLAT);
    for (const x of [G0, G1]) vis(N, 'safetyYellow', x - 0.14, -0.02, -Z, x + 0.14, 0.016, Z, FLAT);
    rail(N, G0 - 0.1, -Z, G0 - 0.1, -1.5, 0, 'gal-rail-w1');
    rail(N, G0 - 0.1, 1.5, G0 - 0.1, Z, 0, 'gal-rail-w2');
    rail(N, G1 + 0.1, -Z, G1 + 0.1, -1.5, 0, 'gal-rail-e1');
    rail(N, G1 + 0.1, 1.5, G1 + 0.1, Z, 0, 'gal-rail-e2');
    // Where the catwalk broke off: bent stubs, a tape barrier, and the span itself down in the water.
    for (const [x, s] of [[G0, 1], [G1, -1]]) {
      batcher.addBox(N, 'grate', x + s * 1.15, -0.42, 0, 2.5, 0.14, 2.7, { rot: [0, 0, -s * 0.34] });
      batcher.addBox(N, 'rust', x + s * 0.9, 0.42, -1.35, 2.2, 0.07, 0.07, { rot: [0, 0, -s * 0.42], ...NO_SHADOW });
      batcher.addBox(N, 'rust', x + s * 0.8, 0.34, 1.35, 1.9, 0.07, 0.07, { rot: [0.1, 0, -s * 0.5], ...NO_SHADOW });
      vis(N, 'safetyYellow', x - s * 0.1 - 0.04, 0.92, -1.5, x - s * 0.1 + 0.04, 1.08, 1.5, NO_SHADOW);
      col(N, x - 0.2, 0, -1.5, x + 0.2, RAIL_H, 1.5, `gal-tape-${x}`, 'bound', { seeThrough: true });
    }
    batcher.addBox(N, 'grate', bx(45.4), -5.0, 1.2, 7.4, 0.16, 2.7, { rot: [0.22, 0.3, 0.12] });
    batcher.addBox(N, 'grate', bx(51.2), -4.7, -2.4, 5.4, 0.16, 2.7, { rot: [-0.3, -0.5, -0.2] });
    batcher.addBox(N, 'rust', bx(48.6), -3.9, 0.6, 0.18, 4.2, 0.18, { rot: [0.5, 0, 0.7] });
    // Hangers that used to carry it.
    for (const x of [41, 45, 49, 53]) for (const z of [-1.3, 1.3]) batcher.addBox(N, 'rust', bx(x), 7.0 + (x % 4) * 0.4, z, 0.06, 5.2 - (x % 3), 0.06, { rot: [(x % 5) * 0.03, 0, z * 0.04], ...NO_SHADOW });
    // Dead hydro beds along the shaft walls: dry roots and rust.
    for (const s of [-1, 1]) {
      vis(N, 'nowConcreteDark', G0, -1.2, s * Z - (s > 0 ? 1.5 : 0), G1, 0.35, s * Z + (s > 0 ? 0 : 1.5), { boxUvScale: 0.4 });
      for (let x = 39.4; x < 56; x += 2.3) batcher.addBox(N, 'treeBark', bx(x), 0.62, s * 8.3, 0.08, 1.0, 0.08, { rot: [s * 0.5 * rand(), 0, (rand() - 0.5) * 1.2], ...NO_SHADOW });
    }

    // THEN: tiled aisles, and a glass walk down the middle over the filter pools.
    col(T, A - 0.6, -0.6, -Z - 0.6, B + 0.6, 0, Z + 0.6, 'gal-floor-t', 'floor');
    tiledFloor(A, -Z - 0.6, bx(38), Z + 0.6);
    tiledFloor(bx(56), -Z - 0.6, B + 0.6, Z + 0.6);
    tiledFloor(bx(38), -Z - 0.6, bx(56), -4.6);
    tiledFloor(bx(38), 4.6, bx(56), Z + 0.6);
    vis(T, 'tealTile', bx(38), -2.4, -4.6, bx(56), -2.2, 4.6, FLAT);
    vis(T, 'poolWater', bx(38), -1.05, -4.6, bx(56), -0.98, 4.6, FLAT);
    vis(T, 'glassFloor', bx(38), -0.08, -4.6, bx(56), 0, 4.6, FLAT);
    for (let x = 38; x <= 56; x += 2) vis(T, 'brass', bx(x) - 0.04, -0.12, -4.6, bx(x) + 0.04, 0.006, 4.6, FLAT);
    for (const z of [-4.6, -1.8, 1.8, 4.6]) vis(T, 'brass', bx(38), -0.12, z - 0.05, bx(56), 0.008, z + 0.05, FLAT);
    // Lily pads and moss islands under the glass.
    for (let i = 0; i < 26; i++) cyl(T, 'moss', bx(38.6 + rand() * 16.8), -0.95, -4.2 + rand() * 8.4, 0.18 + rand() * 0.4, 0.2, 0.05, 9, NO_SHADOW);
    // Hydro beds: cover down both sides of the glass walk.
    for (const [x0, x1, s] of [[39.6, 42.8, -1], [44.6, 47.4, 1], [46.6, 49.8, -1], [51.4, 54.2, 1], [53.2, 55.6, -1], [40.2, 42.2, 1]]) {
      hydroBed(bx(x0), s > 0 ? 3.0 : -4.4, bx(x1), s > 0 ? 4.4 : -3.0, `g-bed-${x0}`);
    }
    hydroBed(bx(57.6), -6.0, bx(58.8), -3.4, 'g-bed-e1');
    hydroBed(bx(60.8), 1.8, bx(62.0), 4.4, 'g-bed-e2');
    hydroBed(bx(34.2), -5.2, bx(35.4), -2.4, 'g-bed-w1');
    // Living walls: moss panels between the window bays, trellis and hanging planters.
    for (let x = 33; x < 65; x += 6) {
      for (const s of [-1, 1]) {
        vis(T, 'moss', bx(x - 1.1), 0.4, s * Z - 0.1, bx(x + 1.1), 2.0, s * Z + 0.1, NO_SHADOW);
        for (let i = 0; i < 9; i++) {
          foliage.push({ x: bx(x - 1 + rand() * 2), y: 0.6 + rand() * 1.3, z: s * (Z - 0.2), s: 0.5 + rand() * 0.35, sy: 0.6 + rand() * 0.4, ry: rand() * 6.28, tilt: 0.3, color: GREENS[i % 5] });
        }
      }
    }
    for (let x = 41; x < 56; x += 5) {
      for (const z of [-6.6, 0, 6.6]) {
        vis(T, 'brass', bx(x) - 0.015, 5.6, z - 0.015, bx(x) + 0.015, GALLERY.height, z + 0.015, NO_SHADOW);
        cyl(T, 'ceramic', bx(x), 5.4, z, 0.62, 0.42, 0.5, 14);
        for (let i = 0; i < 8; i++) foliage.push({ x: bx(x) + (rand() - 0.5) * 1.1, y: 5.35 + rand() * 0.5 - (i > 5 ? 0.6 : 0), z: z + (rand() - 0.5) * 1.1, s: 0.75 + rand() * 0.4, sy: 0.9 + rand() * 0.5, ry: rand() * 6.28, tilt: (rand() - 0.5) * 0.8, color: GREENS[i % 5] });
      }
    }
    // Slim trees at the far end of the aisles.
    for (const [x, z] of [[37.0, -7.4], [56.8, 7.6], [44.0, 7.4], [50.6, -7.8]]) {
      cyl(T, 'ceramic', bx(x), 0.3, z, 0.55, 0.45, 0.6, 14);
      cyl(T, 'treeBark', bx(x), 1.7, z, 0.06, 0.1, 2.4, 7);
      for (let i = 0; i < 14; i++) foliage.push({ x: bx(x) + (rand() - 0.5) * 1.5, y: 2.6 + rand() * 1.2, z: z + (rand() - 0.5) * 1.5, s: 0.9 + rand() * 0.5, sy: 0.9 + rand() * 0.4, ry: rand() * 6.28, tilt: (rand() - 0.5) * 0.6, color: GREENS[i % 5] });
      col(T, bx(x) - 0.45, 0, z - 0.45, bx(x) + 0.45, 0.7, z + 0.45, `g-tree-${x}`, 'cover');
    }
    // 2650 cover on the landings.
    barrier(bx(35.2), -4.6, bx(35.9), -2.4, 'g-cov-1');
    barrier(bx(35.2), 2.4, bx(35.9), 4.6, 'g-cov-2');
    barrier(bx(58.9), -4.0, bx(59.6), -2.0, 'g-cov-3');
    barrier(bx(58.9), 2.0, bx(59.6), 4.0, 'g-cov-4');
    // Bulkhead at the far end wears the core's name.
    sign(N, ['TURBINE CORE', 'BULKHEAD SEALED'], 4.4, bx(65.9), 5.0, 0, -Math.PI / 2, { fg: '#ff7a3c', glow: 0.7 });
    sign(T, ['TURBINE HALL', 'MIND THE ROTOR'], 4.4, bx(65.9), 5.0, 0, -Math.PI / 2, { bg: '#17403f', fg: '#f3e4c0', accent: '#d9b56c', serif: true, glow: 0.12 });
    sign(N, ['BIO GALLERY', 'WALKWAY COLLAPSED'], 3.0, bx(36.6), 3.3, -Z + 0.5, 0, { fg: '#ff7a3c', glow: 0.5 });
    sign(T, ['BOTANICAL FILTER GALLERY', 'PLEASE STAY ON THE GLASS'], 3.6, bx(36.6), 3.3, -Z + 0.34, 0, { bg: '#17403f', fg: '#f3e4c0', accent: '#d9b56c', serif: true, glow: 0.12 });
  }

  // --- The fan override console: live in 2411, a dead slab in 2650 ----------------------------------
  {
    const { x, z } = CONSOLE;
    for (const layer of BOTH) {
      const [body, trim] = layer === T ? ['brushedSteel', 'brass'] : ['rust', 'darkSteel'];
      solid(layer, body, x - 0.8, 0, z - 0.45, x + 0.8, 0.95, z + 0.25, `console-${layer}`, 'cover', { bevel: 0.04 });
      batcher.addBox(layer, trim, x, 1.04, z - 0.06, 1.7, 0.08, 0.74, { rot: [0.38, 0, 0] });
      batcher.addBox(layer, layer === T ? 'screenGlow' : 'screenDead', x, 1.1, z - 0.05, 1.3, 0.03, 0.46, { rot: [0.38, 0, 0], ...GHOST });
      vis(layer, body, x - 0.75, 0.9, z - 0.62, x + 0.75, 2.2, z - 0.44);
      vis(layer, layer === T ? 'screenGlow' : 'screenDead', x - 0.6, 1.45, z - 0.44, x + 0.6, 2.05, z - 0.41, GHOST);
    }
    vis(T, 'goldGlow', x - 0.7, 2.24, z - 0.6, x + 0.7, 2.32, z - 0.46, GHOST);
    cyl(T, 'emberGlow', x + 0.52, 1.24, z + 0.02, 0.07, 0.07, 0.12, 12, NO_SHADOW);
    sign(T, ['FAN OVERRIDE'], 1.5, x, 2.62, z - 0.5, 0, { bg: '#17403f', fg: '#f3e4c0', accent: '#d9b56c', serif: true, glow: 0.3 });
    sign(N, ['FAN OVERRIDE', 'NO POWER'], 1.5, x, 2.62, z - 0.5, 0, { fg: '#8a5a44', glow: 0.12 });
  }

  // =================================================================================================
  // 3. Turbine core
  // =================================================================================================
  const { x: cx, radius: R, pitHalf: P, height: CH } = CORE;
  {
    // Vestibule from the bulkhead into the drum.
    for (const layer of BOTH) {
      const mat = layer === N ? 'rust' : 'ceramic';
      for (const s of [-1, 1]) solid(layer, mat, cx - 19.4, -1, s > 0 ? DOOR_HALF : -DOOR_HALF - 1.8, cx - 18.0, 9, s > 0 ? DOOR_HALF + 1.8 : -DOOR_HALF, `core-vest-${s}-${layer}`);
      solid(layer, mat, cx - 19.4, DOOR_H, -DOOR_HALF, cx - 18.2, CH, DOOR_HALF, `core-vest-top-${layer}`);
      for (const s of [-1, 1]) solid(layer, mat, cx + 18.0, -1, s > 0 ? DOOR_HALF : -DOOR_HALF - 1.8, cx + 19.4, 9, s > 0 ? DOOR_HALF + 1.8 : -DOOR_HALF, `core-exit-${s}-${layer}`);
      solid(layer, mat, cx + 18.2, DOOR_H, -DOOR_HALF, cx + 19.4, CH, DOOR_HALF, `core-exit-top-${layer}`);
    }
    // The drum wall: flat plates round a circle, boxes along the same circle for collision.
    const plates = 36;
    const plateW = (Math.PI * 2 * (R + 0.4)) / plates + 0.06;
    for (let i = 0; i < plates; i++) {
      const a = (i / plates) * Math.PI * 2;
      const px = cx + Math.cos(a) * (R + 0.4);
      const pz = Math.sin(a) * (R + 0.4);
      const door = i === 0 || i === plates / 2;
      const y0 = door ? DOOR_H : -1.5;
      const rot = [0, -a, 0];
      batcher.addBox(N, i % 3 === 0 ? 'nowConcrete' : 'rust', px, (y0 + CH) / 2, pz, 0.7, CH - y0, plateW, { rot, boxUvScale: 0.26 });
      if (door) {
        batcher.addBox(T, 'ceramic', px, (DOOR_H + CH) / 2, pz, 0.7, CH - DOOR_H, plateW, { rot });
      } else {
        batcher.addBox(T, 'ceramic', px, 1.7, pz, 0.7, 3.8, plateW, { rot, boxUvScale: 0.5 });
        batcher.addBox(T, 'tealTile', cx + Math.cos(a) * (R + 0.03), 3.0, Math.sin(a) * (R + 0.03), 0.06, 0.24, plateW, { rot, ...NO_SHADOW });
        batcher.addBox(T, 'glassPane', px, 8.0, pz, 0.04, 8.6, plateW, { rot, ...GHOST });
        batcher.addBox(T, 'brushedSteel', px, 3.7, pz, 0.8, 0.14, plateW, { rot });
        batcher.addBox(T, 'brushedSteel', px, 8.0, pz, 0.2, 0.09, plateW, { rot });
      }
      batcher.addBox(T, 'brushedSteel', px, CH - 0.2, pz, 0.8, 0.5, plateW, { rot });
      // Ribs on the seams, and hoops round the 2650 drum.
      const b = a + Math.PI / plates;
      const rib = [cx + Math.cos(b) * (R - 0.02), Math.sin(b) * (R - 0.02)];
      batcher.addBox(T, 'brushedSteel', cx + Math.cos(b) * (R + 0.35), 8.2, Math.sin(b) * (R + 0.35), 0.3, 9.4, 0.14, { rot: [0, -b, 0] });
      if (i % 2 === 0) batcher.addBox(N, 'darkSteel', rib[0], CH / 2, rib[1], 0.34, CH, 0.3, { rot: [0, -b, 0] });
      for (const y of [3.9, 7.4, 10.8]) if (!(door && y < 4)) batcher.addBox(N, 'darkSteel', cx + Math.cos(a) * R, y, Math.sin(a) * R, 0.3, 0.26, plateW, { rot, ...NO_SHADOW });
      if (i % 4 === 2) batcher.addBox(N, 'emberGlow', cx + Math.cos(a) * (R - 0.1), 4.6, Math.sin(a) * (R - 0.1), 0.1, 0.5, 0.9, { rot, ...GHOST });
      if (i % 6 === 3) batcher.addBox(N, 'alarmGlow', cx + Math.cos(a) * (R - 0.18), 8.4, Math.sin(a) * (R - 0.18), 0.22, 0.34, 0.6, { rot, ...GHOST });
    }
    const segs = 88;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const px = cx + Math.cos(a) * (R + 0.95);
      const pz = Math.sin(a) * (R + 0.95);
      if (Math.abs(pz) < 3.2) continue; // doorways: the vestibule boxes close these
      for (const layer of BOTH) col(layer, px - 0.85, -1, pz - 0.85, px + 0.85, CH, pz + 0.85, `core-wall-${i}-${layer}`);
    }

    // Roof. NOW: the capped fan throat. THEN: a glass lantern on radial ribs.
    solid(N, 'nowConcreteDark', cx - 20.5, CH, -20.5, cx + 20.5, CH + 0.6, 20.5, 'core-roof-n', 'ceiling', { ...FLAT, boxUvScale: 0.22 });
    col(T, cx - 20.5, CH, -20.5, cx + 20.5, CH + 0.6, 20.5, 'core-roof-t', 'ceiling');
    cyl(T, 'glassPane', cx, CH + 0.1, 0, R + 0.4, R + 0.4, 0.05, 36, GHOST);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const mid = (R + 3) / 2;
      batcher.addBox(T, 'brushedSteel', cx + Math.cos(a) * mid, CH, Math.sin(a) * mid, R - 3, 0.42, 0.16, { rot: [0, -a, 0] });
      batcher.addBox(N, 'rust', cx + Math.cos(a) * mid, CH - 0.4, Math.sin(a) * mid, R - 3, 0.7, 0.4, { rot: [0, -a, 0], ...FLAT });
    }
    cyl(T, 'brass', cx, CH - 0.1, 0, 3.1, 3.1, 0.5, 28, NO_SHADOW);
    cyl(N, 'darkSteel', cx, CH - 0.7, 0, 4.4, 5.0, 1.4, 28, FLAT);
    cyl(N, 'emberGlow', cx, CH - 1.44, 0, 3.4, 3.4, 0.06, 28, GHOST);
    for (let i = 0; i < 6; i++) batcher.addBox(N, 'darkSteel', cx, CH - 1.55, 0, 9.2, 0.16, 0.7, { rot: [0.35, (i / 6) * Math.PI, 0], ...FLAT });

    // Floors.
    const { trenchMinX: TR0, trenchMaxX: TR1 } = CORE;
    const floorN = (x0, z0, x1, z1, id) => solid(N, 'wetConcrete', x0, -1.6, z0, x1, 0, z1, id, 'floor', { ...FLAT, boxUvScale: 0.3 });
    floorN(cx - 20, -20, cx - P, 20, 'core-floor-w');
    floorN(cx + P, -20, cx + 20, 20, 'core-floor-e');
    for (const [z0, z1, id] of [[-20, -P, 'n'], [P, 20, 's']]) {
      floorN(cx - P, z0, TR0, z1, `core-floor-w${id}`);
      floorN(TR1, z0, cx + P, z1, `core-floor-e${id}`);
      // Collapsed bays, open down to the water.
      for (const x of [TR0, TR1]) vis(N, 'nowConcreteDark', x - 0.15, -7, z0, x + 0.15, -1.6, z1, FLAT);
      rail(N, TR0 - 0.1, Math.max(z0, -17.6), TR0 - 0.1, Math.min(z1, 17.6), 0, `core-trench-w${id}`);
      rail(N, TR1 + 0.1, Math.max(z0, -17.6), TR1 + 0.1, Math.min(z1, 17.6), 0, `core-trench-e${id}`);
      batcher.addBox(N, 'wetConcrete', (TR0 + TR1) / 2 + 0.3, -2.6, (z0 + z1) / 2, 2.8, 0.5, 4.4, { rot: [0.2, 0.3, 0.5] });
    }
    vis(N, 'sumpWater', cx - P, -5.6, -20, cx + P, -5.5, 20, FLAT);
    for (const layer of BOTH) {
      const liner = layer === N ? 'rust' : 'tealTile';
      vis(layer, liner, cx - P - 0.2, -7, -P, cx - P, -0.02, P, FLAT);
      vis(layer, liner, cx + P, -7, -P, cx + P + 0.2, -0.02, P, FLAT);
      vis(layer, liner, cx - P, -7, -P - 0.2, layer === N ? TR0 : cx + P, -0.02, -P, FLAT);
      vis(layer, liner, cx - P, -7, P, layer === N ? TR0 : cx + P, -0.02, P + 0.2, FLAT);
      // Glow ring deep in the pit: heat in 2650, running gold in 2411.
      const glow = layer === N ? 'emberGlow' : 'goldGlow';
      for (const s of [-1, 1]) {
        vis(layer, glow, cx - P + 0.02, -3.3, s * (P - 0.06) - 0.04, cx + (layer === N ? 1.6 : P), -3.1, s * (P - 0.06) + 0.04, GHOST);
        vis(layer, glow, cx + s * (P - 0.06) - 0.04, -3.3, -P, cx + s * (P - 0.06) + 0.04, -3.1, P, GHOST);
      }
    }
    // Rails round the 2650 pit, open where a blade meets the deck.
    const gate = CORE.bladeHalf + 0.15;
    for (const s of [-1, 1]) {
      const ex = cx + s * (P + 0.12);
      rail(N, ex, -P, ex, -gate, 0, `core-pit-x${s}a`);
      rail(N, ex, gate, ex, P, 0, `core-pit-x${s}b`);
      const ez = s * (P + 0.12);
      rail(N, cx - P, ez, cx - gate, ez, 0, `core-pit-z${s}a`);
      rail(N, TR1, ez, cx + P, ez, 0, `core-pit-z${s}b`);
      for (const [x0, x1] of [[cx - P, TR0], [TR1, cx + P]]) vis(N, 'safetyYellow', x0, -0.02, ez - 0.1, x1, 0.016, ez + 0.1, FLAT);
      vis(N, 'safetyYellow', ex - 0.1, -0.02, -P, ex + 0.1, 0.016, P, FLAT);
      rail(N, cx + gate, ez, TR0, ez, 0, `core-pit-z${s}c`);
    }

    // The 2650 rotor: seized square to the deck, four blades to walk on and a hub to hide behind.
    const H = CORE.hubHalf;
    const W = CORE.bladeHalf;
    cyl(N, 'rust', cx, -0.35, 0, H + 0.35, H + 0.6, 0.7, 24);
    cyl(N, 'darkSteel', cx, -3.4, 0, 1.0, 1.3, 5.4, 18);
    cyl(N, 'darkSteel', cx, 0.32, 0, 0.95, 1.15, 0.64, 20);
    cyl(N, 'rust', cx, 0.9, 0, 0.55, 0.95, 0.56, 20);
    cyl(N, 'safetyYellow', cx, 0.03, 0, H + 0.1, H + 0.1, 0.05, 28, FLAT);
    col(N, cx - H, -0.7, -H, cx + H, 0, H, 'rotor-hub', 'floor');
    col(N, cx - 0.72, 0, -0.72, cx + 0.72, 1.15, 0.72, 'rotor-cap', 'cover');
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const [ux, uz] = [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
      const x0 = ux ? cx + ux * (H - 0.4) : cx - W;
      const x1 = ux ? cx + ux * (P + 0.25) : cx + W;
      const z0 = uz ? uz * (H - 0.4) : -W;
      const z1 = uz ? uz * (P + 0.25) : W;
      col(N, Math.min(x0, x1), -0.5, Math.min(z0, z1), Math.max(x0, x1), 0, Math.max(z0, z1), `rotor-blade-${i}`, 'floor');
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      const len = P + 0.25 - H + 0.4;
      batcher.addBox(N, 'grate', mx, -0.13, mz, ux ? len : W * 2, 0.26, ux ? W * 2 : len, { bevel: 0.08 });
      // Swept underside and bright worn edges, so it reads as a blade and not a plank.
      batcher.addBox(N, 'rust', mx, -0.52, mz, ux ? len : W * 1.7, 0.6, ux ? W * 1.7 : len, { rot: ux ? [0.42, 0, 0] : [0, 0, 0.42] });
      for (const s of [-1, 1]) {
        batcher.addBox(N, 'safetyYellow', mx + (ux ? 0 : s * (W - 0.05)), 0.004, mz + (ux ? s * (W - 0.05) : 0), ux ? len : 0.1, 0.02, ux ? 0.1 : len, FLAT);
      }
      for (let k = 1; k < 5; k++) {
        const d = H + ((P - H) * k) / 5;
        batcher.addBox(N, 'rust', cx + ux * d, 0.01, uz * d, ux ? 0.08 : W * 1.9, 0.03, ux ? W * 1.9 : 0.08, FLAT);
      }
    }

    // THEN floor: tile round the drum, glass over the running rotor.
    col(T, cx - 20.6, -0.6, -20.5, cx + 20.6, 0, 20.5, 'core-floor-t', 'floor');
    tiledFloor(cx - 20, -20, cx - P, 20);
    tiledFloor(cx + P, -20, cx + 20, 20);
    tiledFloor(cx - P, -20, cx + P, -P);
    tiledFloor(cx - P, P, cx + P, 20);
    vis(T, 'glassFloor', cx - P, -0.1, -P, cx + P, 0, P, FLAT);
    for (let k = -2; k <= 2; k++) {
      vis(T, 'brass', cx + k * 3 - 0.05, -0.14, -P, cx + k * 3 + 0.05, 0.008, P, FLAT);
      vis(T, 'brass', cx - P, -0.14, k * 3 - 0.05, cx + P, 0.008, k * 3 + 0.05, FLAT);
    }
    for (const s of [-1, 1]) {
      vis(T, 'brass', cx - P - 0.12, -0.1, s * P - 0.12, cx + P + 0.12, 0.012, s * P + 0.12, FLAT);
      vis(T, 'brass', cx + s * P - 0.12, -0.1, -P, cx + s * P + 0.12, 0.012, P, FLAT);
    }
    vis(T, 'poolWater', cx - P, -5.6, -P, cx + P, -5.5, P, FLAT);
    // Shaft housing up the middle: cover, and the thing that tells you where the hub is.
    cyl(T, 'ceramic', cx, 0.55, 0, 1.15, 1.35, 1.1, 24);
    cyl(T, 'brass', cx, 1.14, 0, 1.2, 1.2, 0.1, 24, NO_SHADOW);
    cyl(T, 'glassPane', cx, 6.8, 0, 0.75, 0.75, 11.4, 20, GHOST);
    col(T, cx - 1.05, 0, -1.05, cx + 1.05, 2.4, 1.05, 'core-shaft-t', 'cover');

    // --- Upper ring ------------------------------------------------------------------------------
    const { ringInner: I, ringOuter: O } = CORE;
    const deckT = (x0, z0, x1, z1, id) => {
      solid(T, 'brushedSteel', x0, RING_Y - 0.2, z0, x1, RING_Y, z1, id, 'floor', { ...FLAT, castShadow: true });
    };
    const deckN = (x0, z0, x1, z1, id) => {
      solid(N, 'grate', x0, RING_Y - 0.2, z0, x1, RING_Y, z1, id, 'floor', { receiveShadow: true });
      vis(N, 'rust', x0, RING_Y - 0.5, z0 + 0.1, x1, RING_Y - 0.2, z0 + 0.3, NO_SHADOW);
      vis(N, 'rust', x0, RING_Y - 0.5, z1 - 0.3, x1, RING_Y - 0.2, z1 - 0.1, NO_SHADOW);
    };
    deckT(cx - O, -O, cx + O, -I, 'ring-t-n');
    deckT(cx - O, I, cx + O, O, 'ring-t-s');
    deckT(cx - O, -I, cx - I, I, 'ring-t-w');
    deckT(cx + I, -I, cx + O, I, 'ring-t-e');
    rail(T, cx - O, -O, cx + O, -O, RING_Y, 'ring-t-on');
    rail(T, cx - O, -O, cx - O, O, RING_Y, 'ring-t-ow');
    rail(T, cx + O, -O, cx + O, O, RING_Y, 'ring-t-oe');
    rail(T, cx - O, O, CORE.stairMaxX, O, RING_Y, 'ring-t-os1');
    rail(T, CORE.landingMaxX, O, cx + O, O, RING_Y, 'ring-t-os2');
    rail(T, cx - I, -I, cx + I, -I, RING_Y, 'ring-t-in');
    rail(T, cx - I, I, cx + I, I, RING_Y, 'ring-t-is');
    rail(T, cx - I, -I, cx - I, I, RING_Y, 'ring-t-iw');
    rail(T, cx + I, -I, cx + I, I, RING_Y, 'ring-t-ie');
    // NOW: only the east side, part of the north and a corner of the south still hang on.
    const NW = cx - 2;
    const SW = cx + 4;
    deckN(NW, -O, cx + O, -I, 'ring-n-n');
    deckN(SW, I, cx + O, O, 'ring-n-s');
    deckN(cx + I, -I, cx + O, I, 'ring-n-e');
    rail(N, NW, -O, cx + O, -O, RING_Y, 'ring-n-on');
    rail(N, cx + O, -O, cx + O, -5.6, RING_Y, 'ring-n-oe1');
    rail(N, cx + O, -3.6, cx + O, O, RING_Y, 'ring-n-oe2'); // gap: the way down to the airlock
    rail(N, SW, O, cx + O, O, RING_Y, 'ring-n-os');
    rail(N, NW, -I, cx + I, -I, RING_Y, 'ring-n-in');
    rail(N, SW, I, cx + I, I, RING_Y, 'ring-n-is');
    rail(N, cx + I, -I, cx + I, I, RING_Y, 'ring-n-ie');
    rail(N, NW, -O, NW, -I, RING_Y, 'ring-n-endn');
    rail(N, SW, I, SW, O, RING_Y, 'ring-n-ends');
    vis(N, 'emberGlow', cx + O + 0.02, RING_Y + 0.02, -5.5, cx + O + 0.1, RING_Y + 0.1, -3.7, GHOST);
    // Torn ends hanging off the ring.
    batcher.addBox(N, 'grate', NW - 1.0, RING_Y - 0.95, -(I + O) / 2, 2.6, 0.16, 2.6, { rot: [0.08, 0, 0.75] });
    batcher.addBox(N, 'grate', SW - 0.9, RING_Y - 0.9, (I + O) / 2, 2.4, 0.16, 2.6, { rot: [-0.1, 0, 0.8] });
    batcher.addBox(N, 'grate', cx - 12.4, 0.5, 8.6, 2.6, 0.16, 5.4, { rot: [0.24, 0.2, 0.5] });
    col(N, cx - 13.4, 0, 6.4, cx - 11.4, 1.1, 10.8, 'core-wreck', 'cover');
    // Legs and brackets back to the drum wall.
    const leg = (layer, x, z) => {
      const mat = layer === N ? 'rust' : 'brushedSteel';
      solid(layer, mat, x - 0.2, 0, z - 0.2, x + 0.2, RING_Y - 0.2, z + 0.2, `ring-leg-${layer}-${x}-${z}`, 'wall');
    };
    const mid = (I + O) / 2;
    for (const [lx, lz] of [[-mid, -mid], [-mid, mid], [-mid, -4.6], [-mid, 4.6], [mid, -mid], [mid, mid], [mid, -5.0], [mid, 5.0], [-1.2, -mid], [-6, mid]]) leg(T, cx + lx, lz);
    for (const [lx, lz] of [[mid, -mid], [mid, mid], [mid, -5.0], [mid, 5.0], [-1.2, -mid], [7, -mid], [6.6, mid]]) leg(N, cx + lx, lz);

    // The stair (2411 only), solid under every tread.
    const steps = 20;
    const run = (CORE.stairMaxX - CORE.stairMinX) / steps;
    for (let i = 0; i < steps; i++) {
      const x0 = CORE.stairMinX + i * run;
      const top = ((i + 1) * RING_Y) / steps;
      solid(T, 'ceramic', x0, 0, CORE.stairMinZ, x0 + run + 0.01, top, CORE.stairMaxZ, `stair-${i}`, 'floor', { boxUvScale: 0.5 });
      vis(T, 'brass', x0, top - 0.02, CORE.stairMinZ, x0 + 0.06, top + 0.01, CORE.stairMaxZ, NO_SHADOW);
    }
    solid(T, 'brushedSteel', CORE.stairMaxX, RING_Y - 0.2, O, CORE.landingMaxX, RING_Y, CORE.stairMaxZ, 'stair-landing', 'floor');
    rail(T, CORE.stairMaxX, CORE.stairMaxZ, CORE.landingMaxX, CORE.stairMaxZ, RING_Y, 'stair-rail-s');
    rail(T, CORE.landingMaxX, O, CORE.landingMaxX, CORE.stairMaxZ, RING_Y, 'stair-rail-e');
    sign(T, ['UPPER RING', 'STAFF ONLY'], 2.0, CORE.stairMinX - 0.4, 2.7, 13.0, Math.PI / 2 + Math.PI, { bg: '#17403f', fg: '#f3e4c0', accent: '#d9b56c', serif: true, glow: 0.3 });

    // Cover on the core floor.
    for (const [x0, z0, x1, z1] of [[-14.2, -7.4, -13.4, -5.0], [-14.2, 3.2, -13.4, 5.6], [-10.2, -4.6, -9.5, -2.4], [-10.2, 2.4, -9.5, 4.6], [11.6, -5.6, 12.3, -3.4], [11.6, 3.4, 12.3, 5.6], [14.6, -1.1, 15.3, 1.1], [-9.4, -14.0, -6.8, -13.3], [-5.4, 9.4, -4.7, 11.6]]) {
      barrier(cx + x0, z0, cx + x1, z1, `core-cov-${x0}-${z0}`);
    }
    for (const [x0, z0, x1, z1] of [[-10.4, -7.8, -9.2, -4.8], [-10.4, 4.8, -9.2, 7.8], [9.4, -9.8, 10.6, -7.0], [9.4, 7.0, 10.6, 9.8], [-3.4, -16.6, 0.2, -15.2], [-2.0, 8.4, 2.0, 9.6], [13.6, -2.0, 14.8, 2.0]]) {
      hydroBed(cx + x0, z0, cx + x1, z1, `core-bed-${x0}-${z0}`);
    }
    sign(N, ['RELAY AIRLOCK', 'PURGE CORE TO OPEN'], 3.8, cx + 17.9, 5.2, 0, -Math.PI / 2, { fg: '#6ae8e0', glow: 0.7 });
    sign(T, ['RELAY OFFICE'], 3.0, cx + 17.9, 5.2, 0, -Math.PI / 2, { bg: '#17403f', fg: '#f3e4c0', accent: '#d9b56c', serif: true, glow: 0.12 });
  }

  // --- The core purge valve on the ring -------------------------------------------------------------
  const valveWheel = new THREE.Group();
  {
    const { x, y, z } = VALVE;
    for (const layer of BOTH) {
      const [body, trim] = layer === T ? ['brushedSteel', 'brass'] : ['rust', 'safetyYellow'];
      solid(layer, body, x - 0.05, y, z - 0.6, x + 0.32, y + 1.5, z + 0.6, `valve-${layer}`, 'cover', { bevel: 0.04 });
      vis(layer, trim, x - 0.09, y + 0.12, z - 0.5, x - 0.04, y + 0.3, z + 0.5, NO_SHADOW);
      cyl(layer, body, x + 0.12, y + 3.2, z + 0.3, 0.22, 0.22, 3.6, 12);
      cyl(layer, body, x + 0.12, y + 3.2, z - 0.3, 0.16, 0.16, 3.6, 12);
    }
    vis(N, 'emberGlow', x - 0.08, y + 1.56, z - 0.45, x + 0.02, y + 1.66, z + 0.45, GHOST);
    sign(N, ['CORE PURGE'], 1.4, x - 0.1, y + 2.0, z, -Math.PI / 2, { fg: '#ff5a2c', glow: 0.8 });
    sign(T, ['PURGE LINE', 'NO PRESSURE'], 1.4, x - 0.1, y + 2.0, z, -Math.PI / 2, { bg: '#17403f', fg: '#f3e4c0', accent: '#d9b56c', serif: true, glow: 0.12 });
    const ring = new THREE.TorusGeometry(0.36, 0.045, 8, 26);
    const spoke = new THREE.BoxGeometry(0.68, 0.05, 0.05);
    owned.push(ring, spoke);
    const parts = [new THREE.Mesh(ring, palette.own.emberGlow), new THREE.Mesh(spoke, kit.materials.safetyYellow), new THREE.Mesh(spoke, kit.materials.safetyYellow)];
    parts[2].rotation.z = Math.PI / 2;
    for (const m of parts) {
      m.layers.set(N);
      valveWheel.add(m);
    }
    valveWheel.position.set(x - 0.16, y + 1.12, z);
    valveWheel.rotation.y = Math.PI / 2;
    root.add(valveWheel);
  }

  // =================================================================================================
  // 4. Relay airlock
  // =================================================================================================
  {
    const { minX: A, maxX: B, halfZ: Z, height: H } = AIRLOCK;
    for (const layer of BOTH) {
      const [wall, floor] = layer === N ? ['authoritySteel', 'grate'] : ['ceramic', 'ceramic'];
      if (layer === N) solid(layer, floor, A - 0.8, -1, -Z, B, 0, Z, 'air-floor-n', 'floor', FLAT);
      else {
        vis(layer, floor, A - 0.8, -0.3, -Z, B, 0, Z, FLAT);
        col(layer, A - 0.8, -0.6, -Z, B, 0, Z, 'air-floor-t', 'floor');
      }
      solid(layer, wall, A - 0.6, H, -Z, B, H + 0.4, Z, `air-roof-${layer}`, 'ceiling', FLAT);
      for (const s of [-1, 1]) solid(layer, wall, A - 0.2, 0, s > 0 ? Z : -Z - 0.5, B, H, s > 0 ? Z + 0.5 : -Z, `air-side-${s}-${layer}`);
      for (const s of [-1, 1]) solid(layer, wall, A - 0.8, 0, s > 0 ? DOOR_HALF : -Z, A - 0.2, H, s > 0 ? Z : -DOOR_HALF, `air-jamb-${s}-${layer}`);
      solid(layer, wall, B, 0, -Z - 0.5, B + 0.5, H + 0.4, Z + 0.5, `air-end-${layer}`);
    }
    // Wren's side: teal light, a round inner hatch, relay racks.
    cyl(N, 'darkSteel', B - 0.08, 1.6, 0, 1.35, 1.35, 0.2, 24, { rot: [0, 0, Math.PI / 2] });
    cyl(N, 'tealStatus', B - 0.2, 1.6, 0, 1.12, 1.12, 0.04, 24, { rot: [0, 0, Math.PI / 2], ...GHOST });
    cyl(N, 'authoritySteel', B - 0.24, 1.6, 0, 1.0, 1.0, 0.08, 24, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    for (const s of [-1, 1]) {
      vis(N, 'tealStatus', A, 2.9, s * (Z - 0.05) - 0.03, B - 0.4, 3.0, s * (Z - 0.05) + 0.03, GHOST);
      for (let x = A + 1.4; x < B - 1; x += 1.7) {
        vis(N, 'darkSteel', x - 0.6, 0, s * Z - (s > 0 ? 0.42 : 0), x + 0.6, 2.3, s * Z + (s > 0 ? 0 : 0.42));
        for (let k = 0; k < 4; k++) vis(N, k % 2 ? 'coldLedEmissive' : 'tealStatus', x - 0.45, 0.5 + k * 0.45, s * (Z - 0.43) - 0.012, x - 0.05 + (k % 3) * 0.14, 0.56 + k * 0.45, s * (Z - 0.43) + 0.012, GHOST);
      }
    }
    vis(T, 'goldGlow', A + 1, H - 0.08, -0.3, B - 1, H - 0.02, 0.3, GHOST);
    vis(T, 'warmWood', B - 0.1, 0, -1.0, B, 2.4, 1.0);
  }

  // --- Lockers: ammo and first aid ---------------------------------------------------------------------
  const cacheLamps = {};
  for (const c of CACHES) {
    const layer = c.timeline === 1 ? N : T;
    solid(layer, layer === N ? 'darkSteel' : 'brushedSteel', c.x - 0.8, 0, c.z - 0.4, c.x + 0.8, 0.62, c.z + 0.4, `cache-${c.id}`, 'cover', { bevel: 0.03 });
    vis(layer, 'safetyYellow', c.x - 0.72, 0.62, c.z - 0.32, c.x - 0.04, 0.92, c.z + 0.32);
    vis(layer, 'ceramic', c.x + 0.06, 0.62, c.z - 0.3, c.x + 0.7, 0.98, c.z + 0.3);
    // The lamp on top goes out once the locker is empty.
    const lamp = new THREE.Group();
    const geo = new THREE.BoxGeometry(0.34, 0.03, 0.11);
    owned.push(geo);
    for (const r of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(geo, palette.own.aidGreen);
      m.rotation.y = r;
      m.layers.set(layer);
      lamp.add(m);
    }
    const strip = new THREE.Mesh(geo, palette.own.aidGreen);
    strip.scale.set(4.2, 1, 0.5);
    strip.position.set(-0.38, -0.32, c.z > 0 ? -0.42 : 0.42);
    strip.layers.set(layer);
    lamp.add(strip);
    lamp.position.set(c.x + 0.38, 1.0, c.z);
    root.add(lamp);
    cacheLamps[c.id] = lamp;
  }

  // =================================================================================================
  // Moving pieces
  // =================================================================================================
  // Doors slide up into the wall. Same door in both eras, dressed differently.
  const doors = {};
  for (const def of Object.values(DOORS)) {
    const groups = BOTH.map((layer) => {
      const g = new THREE.Group();
      const b = newBatcher();
      const p = (mat, x0, y0, z0, x1, y1, z1, o) => b.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, o);
      if (layer === N) {
        p('authoritySteel', -0.16, 0, -DOOR_HALF, 0.16, DOOR_H, DOOR_HALF, { bevel: 0.03 });
        for (const y of [0.5, 1.5, 2.5]) p('rust', -0.24, y, -DOOR_HALF + 0.1, 0.24, y + 0.24, DOOR_HALF - 0.1);
        p('safetyYellow', -0.2, 0.02, -DOOR_HALF + 0.05, 0.2, 0.3, DOOR_HALF - 0.05, NO_SHADOW);
        for (const s of [-1, 1]) p('emberGlow', s * 0.19 - 0.02, 1.95, -0.5, s * 0.19 + 0.02, 2.05, 0.5, GHOST);
      } else {
        p('brushedSteel', -0.12, 0, -DOOR_HALF, 0.12, 0.9, DOOR_HALF);
        p('brass', -0.15, 0.9, -DOOR_HALF, 0.15, 1.0, DOOR_HALF, NO_SHADOW);
        p('glassPane', -0.04, 1.0, -DOOR_HALF + 0.1, 0.04, DOOR_H - 0.2, DOOR_HALF - 0.1, GHOST);
        for (const z of [-DOOR_HALF + 0.06, 0, DOOR_HALF - 0.06]) p('brushedSteel', -0.1, 1.0, z - 0.06, 0.1, DOOR_H, z + 0.06);
        p('brushedSteel', -0.12, DOOR_H - 0.2, -DOOR_HALF, 0.12, DOOR_H, DOOR_HALF);
      }
      owned.push(...b.flush(g).map((m) => m.geometry));
      g.position.set(def.x, 0, 0);
      root.add(g);
      return g;
    });
    doors[def.id] = { def, groups, open: false, k: 0, colliders: [] };
  }
  function syncDoorColliders(door) {
    if (!door.open && door.colliders.length === 0) {
      door.colliders = [then, now].map((w) => ({ w, box: w.addBox(door.def.x - 0.24, 0, -DOOR_HALF, door.def.x + 0.24, DOOR_H, DOOR_HALF, { id: `l2-door-${door.def.id}`, tag: 'door' }) }));
    } else if (door.open && door.colliders.length > 0) {
      for (const { w, box } of door.colliders) w.removeBox(box);
      door.colliders = [];
    }
  }
  function poseDoor(door) {
    for (const g of door.groups) {
      g.position.y = door.k * (DOOR_H - 0.08);
      // Tucked into the lintel when open, so nothing pokes out of the wall above it.
      g.visible = door.k < 0.999;
    }
  }
  function setDoorOpen(id, open, { immediate = false } = {}) {
    const door = doors[id];
    if (!door) return false;
    door.open = Boolean(open);
    syncDoorColliders(door);
    if (immediate) door.k = door.open ? 1 : 0;
    poseDoor(door);
    return door.open;
  }
  for (const id of Object.keys(doors)) setDoorOpen(id, false, { immediate: true });

  const liftShaft = buildLiftShaft({ newBatcher, root, owned, layer: N, ...RELAY_SHAFT, mats: { dark: 'bandSteel', glow: 'coldLedEmissive', thrust: 'emberGlow' } });

  // The 2411 rotor, turning under the glass.
  const rotor = new THREE.Group();
  {
    const b = newBatcher();
    b.addCylinder(T, 'brass', 0, 0, 0, 1.5, 1.9, 0.9, 28);
    b.addCylinder(T, 'brushedSteel', 0, 7.0, 0, 0.3, 0.3, 14.5, 14);
    b.addCylinder(T, 'goldGlow', 0, 3.6, 0, 0.36, 0.36, 0.12, 16, GHOST);
    b.addCylinder(T, 'goldGlow', 0, 7.6, 0, 0.36, 0.36, 0.12, 16, GHOST);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      b.addBox(T, 'brushedSteel', Math.cos(a) * 4.2, 0, Math.sin(a) * 4.2, 5.6, 0.16, 2.5, { rot: [0.42, -a, 0], bevel: 0.05 });
      b.addBox(T, 'brass', Math.cos(a) * 6.9, 0, Math.sin(a) * 6.9, 0.18, 0.24, 2.56, { rot: [0.42, -a, 0] });
    }
    owned.push(...b.flush(rotor).map((m) => m.geometry));
    rotor.position.set(cx, -1.75, 0);
    root.add(rotor);
  }

  // =================================================================================================
  // Flush, plants, atmosphere
  // =================================================================================================
  const meshes = batcher.flush(root);
  owned.push(...meshes.map((m) => m.geometry));
  const plantGeo = createFoliageClusterGeometry();
  owned.push(plantGeo);
  const plantMesh = new THREE.InstancedMesh(plantGeo, kit.materials.foliageCard, foliage.length);
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    foliage.forEach((f, i) => {
      e.set(f.tilt, f.ry, f.tilt * 0.6, 'YXZ');
      m.compose(p.set(f.x, f.y, f.z), q.setFromEuler(e), s.set(f.s, f.sy, f.s));
      plantMesh.setMatrixAt(i, m);
      plantMesh.setColorAt(i, c.copy(f.color).multiplyScalar(0.6 + rand() * 0.24));
    });
    plantMesh.name = 'scrubber-plants';
    plantMesh.layers.set(T);
    plantMesh.castShadow = true;
    plantMesh.receiveShadow = true;
    plantMesh.computeBoundingSphere();
    root.add(plantMesh);
  }

  // Wear. Its own random stream, so adding a mark never moves a plant.
  const wearRand = seededRandom(7741);
  const wearNow = [];
  const wearThen = [];
  {
    const at = (lo, hi) => lo + (hi - lo) * wearRand();
    /** Marks scattered over a patch of solid floor. */
    const scatter = (list, x0, z0, x1, z1, count, kinds, size = [0.9, 2.2]) => {
      for (let i = 0; i < count; i++) {
        const w = at(size[0], size[1]);
        const half = w * 0.71; // any turn stays on the patch
        list.push({
          kind: kinds[Math.floor(wearRand() * kinds.length)], w, h: w, turn: wearRand() * Math.PI * 2,
          x: ORIGIN_X + at(x0 + half, x1 - half), y: 0.009, z: at(z0 + half, z1 - half),
        });
      }
    };
    const GRIME = ['oil', 'scuff', 'scuff', 'scorch'];
    scatter(wearNow, 0, -8, 8, 8, 11, GRIME);
    scatter(wearNow, 22.2, -8, 30, 8, 12, GRIME);
    scatter(wearNow, 31, -8, 37.6, 8, 9, GRIME);
    scatter(wearNow, 56.4, -8, 65.8, 8, 12, GRIME);
    scatter(wearNow, 70, -9, 78, 9, 12, GRIME);
    scatter(wearNow, 94, -9, 102, 9, 12, GRIME);
    // Traffic through the doorways, and what the breach squad's charge left at the airlock.
    for (const x of [28.6, 32.2, 64.4, 68.6]) wearNow.push({ kind: 'scuff', x: ORIGIN_X + x, y: 0.01, z: at(-0.4, 0.4), w: 2.8, h: 2.2 });
    wearNow.push({ kind: 'scorch', x: ORIGIN_X + 102.6, y: 0.01, z: 0.3, w: 3.4, h: 3.4, turn: 0.7 });
    // Rust running down the walls from the pipe brackets.
    for (const room of [INTAKE, GALLERY]) {
      for (const s of [-1, 1]) {
        for (let x = room.minX + 1.6; x < room.maxX - 1.4; x += 3) {
          if (wearRand() < 0.3) continue;
          const h = at(2.4, 3.6);
          wearNow.push({ kind: 'rust', x: x + at(-0.1, 0.5), y: 4.8 - h / 2, z: s * (room.halfZ - 0.012), w: at(1.1, 1.7), h, wall: [0, -s] });
        }
      }
    }
    // 2411 is looked after: only the traces of feet.
    for (const [x0, x1] of [[1, 8], [22.2, 30], [31, 38], [56.2, 65.6], [70, 78], [94, 102]]) scatter(wearThen, x0, -3, x1, 3, 2, ['scuff'], [1.0, 1.6]);
  }
  const wear = createWear([[T, wearThen], [N, wearNow]], wearRand);
  root.add(...wear.meshes);

  // Sun through the 2411 roofs: down along the key light (render/lighting.js), +X and +Z.
  const sunShafts = [];
  const SUN = [17, -19, 11];
  function sunShaft(x, z, top, width, gain) {
    const k = (top - 0.05) / -SUN[1];
    sunShafts.push({ top: [x, top, z], bottom: [x + SUN[0] * k, 0.05, z + SUN[2] * k], width, color: '#ffe6b8', gain, across: [0.55, -0.85] });
  }
  for (let x = 1; x < 24; x += 4.5) sunShaft(ORIGIN_X + x, -8.5, INTAKE.height - 0.4, 2.0, 0.05);
  for (let x = 30; x < 60; x += 4.5) sunShaft(ORIGIN_X + x, -8.6, GALLERY.height - 0.4, 2.2, 0.05);
  for (const [dx, z] of [[-14, -10], [-9, -14], [-4, -9], [-12, -3], [-3, -16], [2, -12]]) sunShaft(cx + dx, z, CH - 0.4, 2.8, 0.05);
  // Sodium cones under the 2650 lamps.
  const lampCones = [];
  for (const [x, y, z, w] of [[4.5, 7.6, 0, 2.2], [26, 7.4, -6, 2.0], [26.4, 7.0, 6.4, 1.8], [34.2, 8.2, -3, 2.0], [60.4, 8.2, -3.6, 2.2], [75, 11.4, -6, 3.0], [97.4, 11.8, 0, 3.0]]) {
    for (const across of [[1, 0], [0, 1], [0.7, 0.7]]) lampCones.push({ top: [ORIGIN_X + x, y, z], bottom: [ORIGIN_X + x, 0.1, z], width: w * 0.45, spread: 3.4, color: '#ff8a34', gain: 0.075, across });
  }
  const shaftsThen = createLightShafts(sunShafts, T);
  const shaftsNow = createLightShafts(lampCones, N);
  const motesThen = createMotes([
    { min: [ORIGIN_X, 0.3, -10], max: [ORIGIN_X + 30, 7, 10], count: 130, color: '#ffe9b0', gain: 0.9, size: 0.03 },
    { min: [ORIGIN_X + 31, 0.3, -8.5], max: [ORIGIN_X + 66, 8, 8.5], count: 260, color: '#f4ffb4', gain: 1.0, size: 0.034 },
    { min: [cx - 17, 0.3, -17], max: [cx + 17, 11, 17], count: 240, color: '#ffe0a0', gain: 0.9, size: 0.034 },
  ], T, rand);
  const motesNow = createMotes([
    { min: [ORIGIN_X, 0.2, -10], max: [ORIGIN_X + 30, 7, 10], count: 150, color: '#ffa866', gain: 0.5, size: 0.026 },
    { min: [ORIGIN_X + 31, -4, -8.5], max: [ORIGIN_X + 66, 8, 8.5], count: 180, color: '#ffa866', gain: 0.5, size: 0.026 },
    { min: [cx - 17, -4, -17], max: [cx + 17, 11, 17], count: 300, color: '#ff8c48', gain: 0.7, size: 0.03 },
  ], N, rand);
  root.add(shaftsThen, shaftsNow, motesThen, motesNow);

  const bx = (v) => ORIGIN_X + v;
  const vents = createSteamSystem({
    layer: N,
    high: quality !== 'Low',
    jets: [
      { x: bx(9.4), y: 5.0, z: -10.2, dir: [0.2, -0.5, 1], length: 3.4, size: 0.35, rate: 0.7, opacity: 0.24 },
      { x: bx(20.5), y: 5.0, z: 10.2, dir: [-0.3, -0.4, -1], length: 3.2, size: 0.35, rate: 0.6, opacity: 0.22 },
      { x: bx(15), y: -0.5, z: -4.5, dir: [0, 1, 0], length: 2.6, size: 0.9, spread: 1.6, rate: 0.16, opacity: 0.14, color: '#a9b8b4' },
      { x: bx(15), y: -0.5, z: 4.5, dir: [0, 1, 0], length: 2.6, size: 0.9, spread: 1.6, rate: 0.16, opacity: 0.14, color: '#a9b8b4' },
      { x: bx(43), y: -5.2, z: -3, dir: [0, 1, 0], length: 5.0, size: 1.3, spread: 2.4, rate: 0.14, opacity: 0.18, color: '#7fb0a8' },
      { x: bx(51), y: -5.2, z: 3, dir: [0, 1, 0], length: 5.0, size: 1.3, spread: 2.4, rate: 0.13, opacity: 0.18, color: '#7fb0a8' },
      { x: bx(57.6), y: 5.0, z: 8.2, dir: [0.1, -0.5, -1], length: 3.0, size: 0.32, rate: 0.8, opacity: 0.24 },
      { x: cx - 4.4, y: -4.8, z: -4.4, dir: [0, 1, 0], length: 5.5, size: 1.4, spread: 2.0, rate: 0.15, opacity: 0.2, color: '#d08a58' },
      { x: cx + 4.4, y: -4.8, z: 4.4, dir: [0, 1, 0], length: 5.5, size: 1.4, spread: 2.0, rate: 0.14, opacity: 0.2, color: '#d08a58' },
      { x: cx - 16.6, y: 4.2, z: 8.2, dir: [1, -0.3, -0.4], length: 3.4, size: 0.35, rate: 0.8, opacity: 0.22 },
    ],
  });
  // The purge: four columns out of the pit, two jets off the airlock frame.
  const purgeSteam = createSteamSystem({
    layer: N,
    high: quality !== 'Low',
    jets: [
      ...[[-4.6, -4.6], [4.6, -4.6], [-4.6, 4.6], [4.6, 4.6]].map(([dx, dz]) => ({ x: cx + dx, y: -4.5, z: dz, dir: [0, 1, 0], length: 16.5, size: 1.5, spread: 0.9, rate: 1.05, opacity: 0.42, color: '#ffc8a0' })),
      { x: cx + 18.0, y: 3.6, z: -1.7, dir: [-1, -0.4, -0.3], length: 4.4, size: 0.5, spread: 0.3, rate: 1.3, opacity: 0.4, color: '#dfe8ea' },
      { x: cx + 18.0, y: 3.6, z: 1.7, dir: [-1, -0.4, 0.3], length: 4.4, size: 0.5, spread: 0.3, rate: 1.3, opacity: 0.4, color: '#dfe8ea' },
    ],
  });
  purgeSteam.setStrength(0);
  const purgeEmbers = createFireSystem({ emitters: [[-3.6, -3.6], [3.6, 3.6], [-3.6, 3.6], [3.6, -3.6]].map(([dx, dz]) => ({ x: cx + dx, y: -4.6, z: dz, size: 2.4 })) });
  purgeEmbers.object.traverse((o) => o.layers.set(N));
  purgeEmbers.update(-1);
  root.add(vents.object, purgeSteam.object, purgeEmbers.object);

  let purge = 0; // 0 idle .. 1 full
  let purgeTarget = 0;
  let valveTurn = 0;
  let valveTarget = 0;
  let low = false;

  function setQuality(tier) {
    low = tier === 'Low';
    for (const o of [shaftsThen, shaftsNow]) o.visible = !low;
    for (const m of [motesThen, motesNow]) m.geometry.setDrawRange(0, low ? 160 : Infinity);
    for (const s of [vents, purgeSteam, purgeEmbers]) s.setDetail(!low);
  }
  setQuality(quality);

  function tick(dt) {
    if (dt <= 0) return;
    time.value += dt;
    const t = time.value;
    palette.syncTextures();
    for (const door of Object.values(doors)) {
      const target = door.open ? 1 : 0;
      if (door.k === target) continue;
      door.k = target > door.k ? Math.min(1, door.k + dt * 3.6) : Math.max(0, door.k - dt * 3.6);
      poseDoor(door);
    }
    rotor.rotation.y -= dt * 1.15;
    purge += (purgeTarget - purge) * Math.min(1, dt * (purgeTarget > purge ? 2.6 : 0.5));
    if (purge < 0.004 && purgeTarget === 0) purge = 0;
    valveTurn += (valveTarget - valveTurn) * Math.min(1, dt * 3.2);
    valveWheel.rotation.x = valveTurn;
    palette.own.alarmGlow.emissiveIntensity = purge > 0.05 ? 0.4 + 5 * purge * (0.5 + 0.5 * Math.sin(t * 7.5)) : 0.25;
    palette.own.emberGlow.emissiveIntensity = 0.6 + 0.09 * Math.sin(t * 3.1) + purge * 0.9;
    drumPanels.material.emissiveIntensity = 1.1 + 0.16 * Math.sin(t * 3.1);
    vents.update(t);
    purgeSteam.update(t);
    purgeSteam.setStrength(purge * 1.25);
    purgeEmbers.update(purge > 0.03 ? t : -1);
    shaftsThen.material.uniforms.uTime.value = t;
    shaftsNow.material.uniforms.uTime.value = t;
    motesThen.material.uniforms.uTime.value = t;
    motesNow.material.uniforms.uTime.value = t;
  }

  // Soft effects must stay out of the ambient occlusion depth pass.
  const softFx = [shaftsThen, shaftsNow, motesThen, motesNow, vents.object, purgeSteam.object, purgeEmbers.object];
  let softFxShown = null;
  function setDepthProxy(on) {
    if (on && !softFxShown) {
      softFxShown = softFx.map((o) => o.visible);
      for (const o of softFx) o.visible = false;
    } else if (!on && softFxShown) {
      softFx.forEach((o, i) => (o.visible = softFxShown[i]));
      softFxShown = null;
    }
  }

  root.visible = false;
  scene.add(root);

  return {
    id: 'scrubber',
    root,
    collision: { then, now },
    bounds: { minX: INTAKE.minX, maxX: AIRLOCK.maxX, minZ: -20, maxZ: 20, lidY: CH },
    spawn: SPAWNS.intake,
    denialSpots: [{ id: 'gallery-shaft', x: ORIGIN_X + 47, y: 0, z: 0, description: 'Glass walk in THEN, open shaft in NOW' }],
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: FOG_VOLUMES,
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: {
      mergedMeshCount: meshes.length,
      plants: foliage.length,
      thenBoxCount: then.boxes.length,
      nowBoxCount: now.boxes.length,
    },
    setQuality,
    setVisible(visible) {
      root.visible = Boolean(visible);
    },
    /** Warmup: every hidden system on for one frame, so its programs compile behind the loading card. */
    setWarmupVisible(visible) {
      liftShaft.setWarmupVisible(visible);
      purgeSteam.setStrength(visible ? 1 : 0);
      purgeEmbers.update(visible ? 0.2 : -1);
    },
    setDoorOpen,
    isDoorOpen: (id) => Boolean(doors[id]?.open),
    setCacheUsed(id, used) {
      if (cacheLamps[id]) cacheLamps[id].visible = !used;
    },
    /** 0..1. The steam, embers and alarm lamps ease towards it. */
    setPurge(level, { immediate = false } = {}) {
      purgeTarget = level;
      if (immediate) purge = level;
    },
    get purge() {
      return purge;
    },
    turnValve(turned, { immediate = false } = {}) {
      valveTarget = turned ? Math.PI * 3 : 0;
      if (immediate) valveTurn = valveTarget;
    },
    liftShaft,
    tick,
    dispose() {
      scene.remove(root);
      for (const o of owned) o.dispose();
      for (const m of [shaftsThen, shaftsNow, motesThen, motesNow]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      plantMesh.dispose();
      wear.dispose();
      drumPanels.dispose();
      for (const s of [vents, purgeSteam, purgeEmbers]) s.dispose();
      palette.dispose();
    },
  };
}
