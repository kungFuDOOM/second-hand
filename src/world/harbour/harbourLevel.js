/**
 * Level 4, OLD HARBOUR: geometry for both eras (see layout.js for the plan). Returns the same shape as
 * buildSpineLevel, so player, shift, enemies and the debug hook do not care which level they are in.
 * Static pieces are merged per material, era and section; only the sections next to the camera are drawn.
 * The far shore and the big cranes (skyline.js) belong to no section, so they never pop.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { createFoliageClusterGeometry, LAYER_NOW, LAYER_THEN } from '../levelMerrow.js';
import { createStormAudioBed, stormLevels } from '../stormAudio.js';
import { createSteamSystem } from '../../fx/steam.js';
import { createRailRifleProp } from '../../viewmodel/railRifle.js';
import { createLightShafts, createMotes } from '../scrubber/ambience.js';
import { createWear } from '../scrubber/wear.js';
import { seededRandom, signTexture } from '../scrubber/scrubberLevel.js';
import { createWaterfalls } from '../spine/waterfall.js';
import { HARBOUR_FOG_LOOK, HARBOUR_POST_LOOK, HARBOUR_SUN } from '../../render/harbourLights.js';
import { createLightPools } from './glow.js';
import { createIndustry } from './industry.js';
import { createHarbourMaterials } from './materials.js';
import { buildSkyline } from './skyline.js';
import { createWater } from './water.js';
import { createWeather } from './weather.js';
import {
  ARMOR, BASIN, BREACH, CACHES, CHANNEL, COVER, COVER_POINTS, DOCK, DOCK_EMPTY_Y, DOCK_FULL_Y, DOCK_Y, DOORS, DOOR_H, DOOR_HALF,
  FLOORS, FOG_VOLUMES, GALLERY_Y, HALF, LEVEL_END, LOCK_CONTROL, ORIGIN_X, RAIL_CRATE, SEA_Y, SLIP, SLUICE_WHEEL, SPAWNS, STAIRS,
  TUNNEL, WALK_Y, WALL_H, mistFloorFor, sectionFor, stairSteps,
} from './layout.js';

const N = LAYER_NOW;
const T = LAYER_THEN;
const BOTH = [T, N];
const RAIL_H = 1.3; // higher than a jump
const GATE_H = 4.8; // the 2411 gate walls stay low, so the harbour shows over them
const DRAIN_SECONDS = 4.8;
const NO_SHADOW = { castShadow: false };
const FLAT = { castShadow: false, receiveShadow: true };
const GHOST = { castShadow: false, receiveShadow: false };
const X = (x) => ORIGIN_X + x;
const FERRY = { bg: '#17303c', fg: '#f4e8cc', accent: '#d9b56c', serif: true, glow: 0.14 };
const STENCIL = { fg: '#ffb040', glow: 0.5 };
/** Horizon colours: the sky, the water and the scene fog (render/harbourLights.js) all meet in these. */
const HORIZON_NOW = '#18212a';
const HORIZON_THEN = '#c9bda8';

/** Sodium masts and cold floods in 2650, as [x, y, z, warm]. The pooled lights and the reflections sit on them. */
const LAMPS_NOW = [
  [6, 4.4, -8, 1], [33, 4.4, 6, 1], [22, 5.4, -12.6, 0],
  [41, 4.4, -8, 1], [70, 4.4, 7, 1], [58, 8.6, 11.6, 0],
  [79, 4.4, -8, 1], [96, 6.4, 13.2, 1], [92, 5.4, -12.6, 0],
  [103.4, 4.4, 10, 1], [129.6, 4.4, -6, 1], [116, 9.6, -12.4, 0],
];

export function buildHarbourLevel({ scene, kit, quality = 'High', settings = null, audio = null, getTimeline = () => 1, getHazard = () => 0 }) {
  const root = new THREE.Group();
  root.name = 'level-harbour';
  const then = new CollisionWorld('harbour-then');
  const now = new CollisionWorld('harbour-now');
  const worldOf = (layer) => (layer === T ? then : now);
  const layerOf = (timeline) => (timeline === 1 ? N : T);
  const time = { value: 0 };
  const flash = { value: 0 };
  const palette = createHarbourMaterials(kit.materials, time, { low: quality === 'Low' });
  const mats = { ...kit.materials, ...palette.own };
  const rand = seededRandom(24112650);
  const owned = []; // geometries, materials and textures to dispose

  const newBatcher = () => {
    const b = kit.createBatcher();
    b.materials = mats;
    return b;
  };
  const sections = [0, 1, 2, 3].map((i) => {
    const group = new THREE.Group();
    group.name = `harbour-section-${i}`;
    root.add(group);
    return { group, batcher: newBatcher(), foliage: [] };
  });
  const outside = { group: new THREE.Group(), batcher: newBatcher() };
  outside.group.name = 'harbour-skyline';
  root.add(outside.group);
  let batcher = sections[0].batcher;
  let sec = sections[0];
  const section = (i) => {
    sec = sections[i];
    batcher = sec.batcher;
  };

  // --- Builders: boxes from min and max corners -----------------------------------------------------
  const vis = (layer, mat, x0, y0, z0, x1, y1, z1, opts = {}) =>
    batcher.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, opts);
  // What lies on the dock floor in 2650 can only be stood on once the water is out.
  const drainedBoxes = [];
  let drainedNow = null;
  function col(layer, x0, y0, z0, x1, y1, z1, id, tag = 'wall', extra = {}) {
    const { drained = false, ...rest } = extra;
    const add = () => worldOf(layer).addBox(x0, y0, z0, x1, y1, z1, { id: `l4-${id}`, tag, ...rest });
    if (!drained) return add();
    drainedBoxes.push(add);
    return null;
  }
  function solid(layer, mat, x0, y0, z0, x1, y1, z1, id, tag = 'wall', opts = {}) {
    vis(layer, mat, x0, y0, z0, x1, y1, z1, opts);
    return col(layer, x0, y0, z0, x1, y1, z1, id, tag);
  }
  const cyl = (layer, mat, x, y, z, r0, r1, h, seg = 12, opts = {}) => batcher.addCylinder(layer, mat, x, y, z, r0, r1, h, seg, opts);
  const pipeX = (layer, mat, x0, x1, y, z, r, opts = {}) => cyl(layer, mat, (x0 + x1) / 2, y, z, r, r, x1 - x0, 14, { rot: [0, 0, Math.PI / 2], ...opts });
  const pipeZ = (layer, mat, z0, z1, x, y, r, opts = {}) => cyl(layer, mat, x, y, (z0 + z1) / 2, r, r, z1 - z0, 14, { rot: [Math.PI / 2, 0, 0], ...opts });
  /** A square bar between any two points. */
  function bar(layer, mat, a, b, size, opts = NO_SHADOW) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const flat = Math.hypot(d[0], d[2]);
    batcher.addBox(layer, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.hypot(flat, d[1]), size, size, {
      rot: [0, Math.atan2(-d[2], d[0]), Math.atan2(d[1], flat)], ...opts,
    });
  }

  // 2650's ironwork. It draws into whichever section is being built, like everything above.
  const industry = createIndustry({ N, X, vis, cyl, bar, pipeX, pipeZ, col, push: (...a) => batcher.push(...a), rand, HALF, WALL_H });

  /** Railing along X or Z with a collider a body cannot jump and a bullet ignores. */
  function rail(timeline, x0, z0, x1, z1, y, id) {
    const layer = layerOf(timeline);
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const len = alongX ? x1 - x0 : z1 - z0;
    if (len < 0.15) return;
    const [top, mid, post] = layer === T ? ['brass', 'craneGreen', 'craneGreen'] : ['rust', 'pipeDark', 'rust'];
    const strip = (mat, y0, y1, half) =>
      alongX ? vis(layer, mat, x0, y + y0, z0 - half, x1, y + y1, z0 + half, NO_SHADOW) : vis(layer, mat, x0 - half, y + y0, z0, x0 + half, y + y1, z1, NO_SHADOW);
    strip(top, 1.02, 1.1, 0.04);
    for (const h of layer === T ? [0.28, 0.53, 0.78] : [0.52]) strip(mid, h, h + 0.04, 0.02);
    if (layer === N) strip('pipeDark', 0, 0.13, 0.02);
    const posts = Math.max(1, Math.round(len / 1.8));
    for (let i = 0; i <= posts; i++) {
      const px = alongX ? x0 + (len * i) / posts : x0;
      const pz = alongX ? z0 : z0 + (len * i) / posts;
      const lean = layer === N ? (rand() - 0.5) * 0.12 : 0;
      batcher.addBox(layer, post, px, y + 0.54, pz, 0.075, 1.1, 0.075, { rot: alongX ? [lean, 0, 0] : [0, 0, lean], ...NO_SHADOW });
      if (layer === T) cyl(T, 'craneGreen', px, y + 1.15, pz, 0.055, 0.055, 0.1, 8, NO_SHADOW);
    }
    const half = 0.07;
    if (alongX) col(layer, x0, y, z0 - half, x1, y + RAIL_H, z0 + half, id, 'bound', { seeThrough: true });
    else col(layer, x0 - half, y, z0, x0 + half, y + RAIL_H, z1, id, 'bound', { seeThrough: true });
  }

  const signs = [];
  function sign(layer, lines, w, x, y, z, rotY, style = {}) {
    const tex = signTexture(lines, style);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: style.glow ?? 0.35, roughness: 0.55, metalness: 0.15 });
    const geo = new THREE.PlaneGeometry(w, w * 0.3125);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.layers.set(layer);
    sec.group.add(mesh);
    signs.push(mesh);
    owned.push(tex, mat, geo);
  }
  const WEST = -Math.PI / 2; // a sign on an east wall, read by someone walking east

  // October: mostly green yet, going gold at the tips. Dark enough to hold up against sun on pale stone.
  const LEAVES = ['#5b8339', '#4a7334', '#69893b', '#8a8636', '#a56c2c'].map((c) => new THREE.Color(c));
  const leaf = (x, y, z, s, tilt = 0.5) =>
    sec.foliage.push({ x, y, z, s, sy: s * (0.8 + rand() * 0.5), ry: rand() * 6.28, tilt: (rand() - 0.5) * tilt, color: LEAVES[Math.floor(rand() * rand() * LEAVES.length)] });
  function tree(x, z, h = 3.4) {
    cyl(T, 'sandstone', x, 0.32, z, 0.72, 0.62, 0.64, 14);
    cyl(T, 'moss', x, 0.63, z, 0.62, 0.62, 0.06, 12, NO_SHADOW);
    cyl(T, 'treeBark', x, h / 2 + 0.4, z, 0.06, 0.12, h, 7);
    for (let i = 0; i < 20; i++) {
      const a = rand() * 6.28;
      const r = rand() * 1.05;
      leaf(x + Math.cos(a) * r, h + rand() * 1.3 - r * 0.4, z + Math.sin(a) * r, 0.85 + rand() * 0.55);
    }
    col(T, x - 0.55, 0, z - 0.55, x + 0.55, 0.8, z + 0.55, `tree-${x}-${z}`, 'cover');
  }
  const bollard = (layer, x, z) => {
    if (layer === N) {
      industry.bollard(x, z);
      return;
    }
    cyl(T, 'ironWork', X(x), 0.24, z, 0.16, 0.2, 0.48, 12);
    cyl(T, 'ironWork', X(x), 0.5, z, 0.24, 0.24, 0.12, 12, NO_SHADOW);
  };
  /** 2650 lamp mast (or a flood on a bracket) at one of LAMPS_NOW. */
  function lampNow([lx, y, z, warm]) {
    section(sectionFor(X(lx)));
    const x = X(lx);
    // The pooled lights already burn here when Holt is near: this is only what shows from the next section.
    industry.pools.push({ at: [x, 0, warm ? z : z + (z > 0 ? -4 : 4)], n: [0, 1, 0], r: warm ? 4.6 : 5.4, color: warm ? '#ff9a45' : '#8ccdf4', gain: warm ? 1.3 : 0.9 });
    if (warm) {
      const foot = z > 13 ? GALLERY_Y : 0;
      cyl(N, 'pipeDark', x + 0.5, (y + foot) / 2 + 0.2, z, 0.06, 0.09, y - foot + 0.4, 9);
      vis(N, 'pipeDark', x - 0.3, y + 0.3, z - 0.05, x + 0.55, y + 0.38, z + 0.05, NO_SHADOW);
      vis(N, 'pipeDark', x - 0.42, y + 0.1, z - 0.2, x + 0.2, y + 0.3, z + 0.2, NO_SHADOW);
      vis(N, 'sodiumEmissive', x - 0.36, y + 0.04, z - 0.15, x + 0.14, y + 0.1, z + 0.15, GHOST);
      if (foot === 0) col(N, x + 0.4, 0, z - 0.1, x + 0.6, y, z + 0.1, `mast-${lx}`, 'wall');
    } else {
      vis(N, 'pipeDark', x - 0.5, y, z - 0.35, x + 0.5, y + 0.42, z - 0.05, NO_SHADOW);
      vis(N, 'coldLedEmissive', x - 0.42, y + 0.05, z - 0.05, x + 0.42, y + 0.34, z, GHOST);
    }
  }
  /** 2411 quay lamp: cast iron post, lit even by day under the awning of its hood. */
  function lampThen(lx, z) {
    const x = X(lx);
    cyl(T, 'craneGreen', x, 0.3, z, 0.12, 0.2, 0.6, 10);
    cyl(T, 'craneGreen', x, 1.9, z, 0.05, 0.075, 3.2, 9);
    cyl(T, 'thenLampGlow', x, 3.66, z, 0.17, 0.12, 0.36, 10, GHOST);
    cyl(T, 'craneGreen', x, 3.92, z, 0.05, 0.27, 0.18, 10);
    col(T, x - 0.12, 0, z - 0.12, x + 0.12, 3.8, z + 0.12, `lamp-${lx}-${z}`);
  }

  // =================================================================================================
  // Floors, stairs and low cover, straight from the plan
  // =================================================================================================
  const COBBLED = new Set(['prom-e', 'apron-w-t', 'apron-e-t', 'lock-floor']);
  for (const f of FLOORS) {
    section(sectionFor((f.minX + f.maxX) / 2));
    const layer = layerOf(f.timeline);
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y } = f;
    if (f.kind === 'quay' || f.kind === 'pier') {
      const deep = 7; // thick, so nobody ends up under a deck
      col(layer, x0, y - deep, z0, x1, y, z1, f.id, 'floor');
      const mat = layer === N ? 'wetConcrete' : COBBLED.has(f.id) ? 'harbourCobbles' : 'thenSidewalk';
      vis(layer, mat, x0, y - 0.4, z0, x1, y, z1, { ...FLAT, castShadow: f.kind === 'pier', boxUvScale: layer === N ? 0.26 : 0.34 });
      vis(layer, layer === N ? 'nowConcreteDark' : 'sandstone', x0 + 0.05, y - deep, z0 + 0.05, x1 - 0.05, y - 0.4, z1 - 0.05, { ...FLAT, boxUvScale: 0.3 });
      // The tide has been here: weed up to the high water mark, thicker after two centuries.
      if (y === 0 && f.id !== 'pump-lock') {
        vis(layer, 'algae', x0 + 0.025, -4, z0 + 0.025, x1 - 0.025, layer === N ? -1.35 : -1.9, z1 - 0.025, FLAT);
        if (layer === N) vis(N, 'rust', x0 - 0.02, -0.72, z0 - 0.02, x1 + 0.02, -0.52, z1 + 0.02, FLAT); // fender rail
      }
      continue;
    }
    if (f.kind === 'dock') {
      col(layer, x0, y - 0.5, z0, x1, y, z1, f.id, 'floor', { drained: f.drained });
      vis(layer, layer === N ? 'dockFloor' : 'thenSidewalk', x0, y - 0.4, z0, x1, y, z1, { ...FLAT, boxUvScale: 0.3 });
      continue;
    }
    if (f.kind === 'bridge') {
      // Over the bulkhead tunnel: a thin deck, with the ground either side of the tunnel drawn as a block.
      col(layer, x0, y - 0.4, z0, x1, y, z1, f.id, 'floor');
      vis(layer, layer === N ? 'wetConcrete' : 'thenSidewalk', x0, y - 0.4, z0, x1, y, z1, { ...FLAT, boxUvScale: layer === N ? 0.26 : 0.34 });
      for (const [a, b] of [[z0, TUNNEL.minZ], [TUNNEL.maxZ, z1]]) solid(layer, layer === N ? 'nowConcreteDark' : 'sandstone', x0 + 0.6, -7, a, x1, -0.4, b, `${f.id}-mass-${a}`, 'wall', { ...FLAT, boxUvScale: 0.3 });
      continue;
    }
    const alongX = x1 - x0 >= z1 - z0;
    col(layer, x0, y - 0.18, z0, x1, y, z1, f.id, 'floor');
    const overWater = f.id !== 'gallery' && f.id !== 'control' && !f.id.startsWith('catwalk');
    if (f.kind === 'plank') {
      const wide = alongX ? z1 - z0 : x1 - x0;
      const boards = Math.round(wide / 0.3);
      for (let i = 0; i < boards; i++) {
        const a = (i * wide) / boards + 0.012;
        const b = ((i + 1) * wide) / boards - 0.012;
        const drop = rand() * 0.012;
        const [e0, e1] = [rand() * 0.1, rand() * 0.1];
        if (alongX) vis(layer, 'warmWood', x0 - e0, y - 0.07 - drop, z0 + a, x1 + e1, y - drop, z0 + b, { boxUvScale: 0.6 });
        else vis(layer, 'warmWood', x0 + a, y - 0.07 - drop, z0 - e0, x0 + b, y - drop, z1 + e1, { boxUvScale: 0.6 });
      }
      for (const [a, b] of alongX ? [[z0 + 0.1, z0 + 0.3], [z1 - 0.3, z1 - 0.1]] : [[x0 + 0.1, x0 + 0.3], [x1 - 0.3, x1 - 0.1]]) {
        if (alongX) vis(layer, 'treeBark', x0, y - 0.4, a, x1, y - 0.08, b);
        else vis(layer, 'treeBark', a, y - 0.4, z0, b, y - 0.08, z1);
      }
      if (overWater) {
        // Driven piles, tarred to above the tide.
        const n = Math.max(1, Math.round((x1 - x0) / 2.6));
        for (let i = 0; i <= n; i++) {
          const x = x0 + 0.2 + ((x1 - x0 - 0.4) * i) / n;
          for (const z of [z0 - 0.02, z1 + 0.02]) {
            const top = y === 0 ? 0.7 : y - 0.1;
            cyl(layer, 'treeBark', x, (top - 4) / 2, z, 0.13, 0.15, top + 4, 9);
            if (y === 0) cyl(layer, 'creamSteel', x, top + 0.02, z, 0.15, 0.15, 0.05, 9, NO_SHADOW);
          }
          vis(layer, 'treeBark', x - 0.09, y - 0.6, z0, x + 0.09, y - 0.38, z1, NO_SHADOW);
          if (y > 2 && i < n) bar(layer, 'treeBark', [x, y - 2.8, z0], [x + (x1 - x0 - 0.4) / n, y - 0.5, z0], 0.12);
        }
      }
    } else {
      const grate = f.kind === 'grate';
      vis(layer, grate ? 'grate' : 'warmWood', x0, y - 0.09, z0, x1, y, z1, { boxUvScale: grate ? 0.5 : 0.6 });
      const edge = grate ? 'craneRust' : 'craneGreen';
      const d = 0.36;
      for (const [a, b] of [[z0, z0 + 0.13], [z1 - 0.13, z1]]) vis(layer, edge, x0, y - d, a, x1, y - 0.09, b);
      for (const [a, b] of [[x0, x0 + 0.13], [x1 - 0.13, x1]]) vis(layer, edge, a, y - d, z0, b, y - 0.09, z1);
      const span = alongX ? x1 - x0 : z1 - z0;
      for (let s = 1.2; s < span; s += 1.2) {
        if (alongX) vis(layer, edge, x0 + s - 0.04, y - 0.26, z0, x0 + s + 0.04, y - 0.09, z1, NO_SHADOW);
        else vis(layer, edge, x0, y - 0.26, z0 + s - 0.04, x1, y - 0.09, z0 + s + 0.04, NO_SHADOW);
      }
      if (overWater) for (const x of [x0 + 0.3, x1 - 0.3]) for (const z of [z0 + 0.1, z1 - 0.1]) cyl(layer, 'rust', x, (y - 4.3) / 2, z, 0.11, 0.13, y + 3.7, 9);
      else if (y > 1) for (let x = x0 + 0.5; x < x1; x += 4.4) cyl(layer, edge, x, (y - 0.3) / 2, z0 + (z0 < 0 ? z1 - z0 - 0.2 : 0.2), 0.09, 0.11, y - 0.3, 10);
    }
  }
  for (const s of STAIRS) {
    section(sectionFor(s.axis === 'x' ? (s.from + s.to) / 2 : (s.lo + s.hi) / 2));
    const layer = layerOf(s.timeline);
    const stone = s.kind === 'stone';
    const [tread, string, hand] = stone ? [layer === N ? 'dockFloor' : 'thenSidewalk'] : s.kind === 'grate' ? ['grate', 'craneRust', 'rust'] : ['warmWood', s.kind === 'deck' ? 'craneGreen' : 'treeBark', 'brass'];
    stairSteps(s).forEach((b, i) => {
      const base = stone ? s.y0 : b.y - 0.36;
      col(layer, b.minX, base, b.minZ, b.maxX, b.y, b.maxZ, `${s.id}-${i}`, 'floor', { drained: s.drained });
      vis(layer, tread, b.minX, stone ? base : b.y - 0.07, b.minZ, b.maxX, b.y, b.maxZ, { boxUvScale: 0.5 });
    });
    if (stone) {
      const [post, hand2] = layer === N ? ['rust', 'rust'] : ['craneGreen', 'brass'];
      bar(layer, hand2, [s.from, s.y0 + 1.1, s.lo], [s.to, s.y1 + 1.1, s.lo], 0.07);
      for (const k of [0.02, 0.26, 0.5, 0.74, 0.98]) {
        const [px, py] = [s.from + (s.to - s.from) * k, s.y0 + (s.y1 - s.y0) * k];
        vis(layer, post, px - 0.03, py - 0.1, s.lo - 0.03, px + 0.03, py + 1.1, s.lo + 0.03, NO_SHADOW);
      }
      continue;
    }
    for (const side of [s.lo + 0.05, s.hi - 0.05]) {
      const at = (along, y) => (s.axis === 'x' ? [along, y, side] : [side, y, along]);
      bar(layer, string, at(s.from, s.y0 - 0.06), at(s.to, s.y1 - 0.06), 0.24, {});
      bar(layer, hand, at(s.from, s.y0 + 1.1), at(s.to, s.y1 + 1.1), 0.07);
      for (const k of [0.02, 0.34, 0.66, 0.98]) {
        const [px, py, pz] = at(s.from + (s.to - s.from) * k, s.y0 + (s.y1 - s.y0) * k);
        vis(layer, layer === T ? 'craneGreen' : 'pipeDark', px - 0.03, py - 0.1, pz - 0.03, px + 0.03, py + 1.1, pz + 0.03, NO_SHADOW);
      }
    }
  }
  /** Rails up the open side of a stair, in one box per tread. */
  const stairRail = (id, at) => {
    const s = STAIRS.find((x) => x.id === id);
    stairSteps(s).forEach((b, i) => {
      const extra = { seeThrough: true, drained: s.drained };
      if (s.axis === 'x') col(layerOf(s.timeline), b.minX, b.y, at - 0.05, b.maxX, b.y + RAIL_H, at + 0.05, `${id}-rail-${at}-${i}`, 'bound', extra);
      else col(layerOf(s.timeline), at - 0.05, b.y, b.minZ, at + 0.05, b.y + RAIL_H, b.maxZ, `${id}-rail-${at}-${i}`, 'bound', extra);
    });
  };
  for (const c of COVER) {
    section(sectionFor(c.minX));
    const layer = layerOf(c.timeline);
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y, h } = c;
    col(layer, x0, y, z0, x1, y + h + (c.kind === 'planter' ? 0.1 : 0), z1, `cov-${c.id}`, 'cover', { drained: layer === N && y < -1 });
    if (layer === N) {
      industry.cover(c);
    } else if (c.kind === 'planter') {
      vis(T, 'sandstone', x0, y, z0, x1, y + h - 0.14, z1, { bevel: 0.04, boxUvScale: 0.5 });
      vis(T, 'craneGreen', x0 - 0.03, y + h - 0.18, z0 - 0.03, x1 + 0.03, y + h - 0.08, z1 + 0.03, NO_SHADOW);
      vis(T, 'planterSoil', x0 + 0.07, y + h - 0.12, z0 + 0.07, x1 - 0.07, y + h - 0.02, z1 - 0.07, NO_SHADOW);
      const count = Math.round((x1 - x0) * (z1 - z0) * 5);
      for (let i = 0; i < count; i++) leaf(x0 + 0.24 + rand() * (x1 - x0 - 0.48), y + h + 0.06 + rand() * 0.14, z0 + 0.24 + rand() * (z1 - z0 - 0.48), 0.42 + rand() * 0.4);
    } else {
      // Quay freight: stacked boards on bearers, strapped.
      for (const k of [0.15, 0.85]) vis(T, 'treeBark', x0 + 0.05, y, z0 + (z1 - z0) * k - 0.06, x1 - 0.05, y + 0.1, z0 + (z1 - z0) * k + 0.06);
      const rows = 6;
      for (let r = 0; r < rows; r++) {
        const y0 = y + 0.1 + (r * (h - 0.1)) / rows;
        const j = (rand() - 0.5) * 0.08;
        vis(T, 'warmWood', x0 + 0.03 + j, y0 + 0.012, z0 + 0.02, x1 - 0.03 + j, y0 + (h - 0.1) / rows - 0.012, z1 - 0.02, { boxUvScale: 0.7 });
      }
      for (const k of [0.25, 0.75]) vis(T, 'ironWork', x0 - 0.02, y + 0.08, z0 + (z1 - z0) * k - 0.03, x1 + 0.02, y + h + 0.015, z0 + (z1 - z0) * k + 0.03, NO_SHADOW);
    }
  }

  // =================================================================================================
  // Walls and edges
  // =================================================================================================
  /** Cut a wall (in its own u,y plane) round one opening and call `put` with what is left. */
  function around(u0, u1, y0, y1, hole, put) {
    if (!hole) {
      put(u0, u1, y0, y1, 0);
      return;
    }
    put(u0, hole.u0, y0, y1, 1);
    put(hole.u1, u1, y0, y1, 2);
    if (hole.y0 > y0) put(hole.u0, hole.u1, y0, hole.y0, 3);
    if (hole.y1 < y1) put(hole.u0, hole.u1, hole.y1, y1, 4);
  }
  /** The gate wall between two docks: a flood wall in 2650, the Harbour Office's stone gate in 2411. */
  function gateWall(x, id) {
    const [x0, x1] = [x - 0.3, x + 0.3];
    const hole = { u0: -DOOR_HALF, u1: DOOR_HALF, y0: 0, y1: DOOR_H };
    around(-HALF, HALF, 0, WALL_H, hole, (a, b, c, d, k) => solid(N, 'nowConcrete', x0, c, a, x1, d, b, `${id}-n${k}`, 'wall', { boxUvScale: 0.24 }));
    around(-HALF, HALF, 0, GATE_H, hole, (a, b, c, d, k) => solid(T, 'sandstone', x0, c, a, x1, d, b, `${id}-t${k}`, 'wall', { boxUvScale: 0.4 }));
    col(T, x0, GATE_H, -HALF, x1, 10, HALF, `${id}-air-t`, 'bound', { seeThrough: true });
    col(N, x0, WALL_H, -HALF, x1, 12, HALF, `${id}-air-n`, 'bound', { seeThrough: true });
    vis(T, 'paleStone', x0 - 0.12, GATE_H, -HALF, x1 + 0.12, GATE_H + 0.2, HALF);
    vis(N, 'pipeDark', x0 - 0.1, WALL_H, -HALF, x1 + 0.1, WALL_H + 0.16, HALF);
    pipeZ(N, 'pipePaint', -HALF, HALF, x0 - 0.3, 5.7, 0.2);
    industry.blastGate(x, DOOR_HALF, DOOR_H);
    for (const z of [-11, -7.6, -4.2, 4.2, 7.6, 11]) {
      vis(N, 'nowConcreteDark', x0 - 0.34, 0, z - 0.34, x0, WALL_H - 0.8, z + 0.34, { boxUvScale: 0.3 });
      vis(T, 'paleStone', x0 - 0.12, 0, z - 0.3, x1 + 0.12, GATE_H - 0.1, z + 0.3, { boxUvScale: 0.5 });
      if (Math.abs(z) > 5) for (const s of [-1, 1]) vis(T, 'ironWork', x + s * 0.31 - 0.02, 1.2, z - 1.7, x + s * 0.31 + 0.02, 3.6, z - 0.9 + 0.3, NO_SHADOW);
    }
    for (const layer of BOTH) {
      const frame = layer === N ? 'craneRust' : 'craneGreen';
      const { u0, u1, y1: h1 } = hole;
      vis(layer, frame, x0 - 0.12, 0, u0 - 0.28, x1 + 0.12, h1 + 0.28, u0);
      vis(layer, frame, x0 - 0.12, 0, u1, x1 + 0.12, h1 + 0.28, u1 + 0.28);
      vis(layer, frame, x0 - 0.12, h1, u0, x1 + 0.12, h1 + 0.28, u1);
      vis(layer, layer === N ? 'signalGlow' : 'goldGlow', x0 - 0.17, h1 + 0.34, u0 + 0.5, x0 - 0.1, h1 + 0.42, u1 - 0.5, GHOST);
    }
  }
  /** North side: the 2650 sea wall, and in 2411 whatever stands on the quay there. */
  function northWall(x0, x1, id, hole = null) {
    industry.seaWall(x0, x1, (x) => hole && X(x) > hole.u0 - 1.8 && X(x) < hole.u1 + 1.8);
    around(X(x0), X(x1), -7, WALL_H, hole, (a, b, c, d, k) => solid(N, 'nowConcrete', a, c, -HALF - 0.8, b, d, -HALF, `${id}-n${k}`, 'wall', { boxUvScale: 0.22 }));
    col(N, X(x0), WALL_H, -HALF - 0.8, X(x1), 12, -HALF, `${id}-air`, 'bound', { seeThrough: true });
    col(T, X(x0), -7, -HALF - 0.8, X(x1), 10, -HALF, `${id}-t`);
    vis(T, 'sandstone', X(x0), -7, -HALF - 0.8, X(x1), 0, -HALF, FLAT);
    vis(N, 'nowConcreteDark', X(x0), WALL_H, -HALF - 1.0, X(x1), WALL_H + 0.36, -HALF + 0.22, { boxUvScale: 0.3 });
    for (let x = x0 + 2.4; x < x1 - 1; x += 5) {
      if (hole && X(x) > hole.u0 - 0.8 && X(x) < hole.u1 + 0.8) continue;
      // A battered buttress, in three lifts.
      for (const [w, d, y0, y1] of [[0.9, 0.7, -6, 2.2], [0.76, 0.46, 2.2, 4.6], [0.62, 0.24, 4.6, WALL_H]]) vis(N, 'nowConcreteDark', X(x) - w / 2, y0, -HALF, X(x) + w / 2, y1, -HALF + d, { boxUvScale: 0.3 });
    }
    const runs = hole ? [[X(x0), hole.u0 - 0.6], [hole.u1 + 0.6, X(x1)]] : [[X(x0), X(x1)]];
    for (const [a, b] of runs) {
      pipeX(N, 'pipePaint', a, b, 4.9, -HALF + 0.42, 0.24);
      pipeX(N, 'rust', a, b, 5.5, -HALF + 0.24, 0.1, NO_SHADOW);
      for (let x = a + 1.2; x < b; x += 3.6) cyl(N, 'pipeDark', x, 4.9, -HALF + 0.42, 0.31, 0.31, 0.12, 14, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
      // Waterlines the sea has left on the wall.
      for (const [y, h] of [[0.9, 0.12], [1.5, 0.05]]) vis(N, 'algae', a, y - h, -HALF, b, y, -HALF + 0.012, FLAT);
      vis(N, 'nowConcreteDark', a, 0, -HALF, b, 0.8, -HALF + 0.015, FLAT);
    }
  }
  // The south edge of every ground floor is a railing over open water, in both eras.
  for (const f of FLOORS) {
    if (f.y !== 0 || f.maxZ !== HALF) continue;
    section(sectionFor((f.minX + f.maxX) / 2));
    rail(f.timeline, f.minX, HALF - 0.12, f.maxX, HALF - 0.12, 0, `south-${f.id}`);
    for (let x = f.minX - ORIGIN_X + 1.6; x < f.maxX - ORIGIN_X - 1; x += 6.2) bollard(layerOf(f.timeline), x, HALF - 0.62);
  }
  /** Hazard paint (2650) or a dressed stone kerb (2411) along the lip of an opening. */
  const lip = (layer, x0, z0, x1, z1) =>
    layer === N ? vis(N, 'safetyYellow', x0, -0.02, z0, x1, 0.014, z1, FLAT) : vis(T, 'paleStone', x0, -0.06, z0, x1, 0.02, z1, { ...FLAT, boxUvScale: 0.6 });

  // =================================================================================================
  // 1. Outer quay
  // =================================================================================================
  section(0);
  {
    northWall(-0.6, 36, 'quay-n');
    // West end: the crown lift's harbour landing.
    solid(N, 'nowConcrete', X(-1.4), 0, -HALF - 0.8, X(0), WALL_H + 1.6, HALF, 'quay-w-n', 'wall', { boxUvScale: 0.24 });
    solid(T, 'sandstone', X(-1.4), 0, -HALF - 0.8, X(0), 6.2, HALF, 'quay-w-t', 'wall', { boxUvScale: 0.4 });
    vis(T, 'paleStone', X(-1.6), 6.2, -HALF - 1, X(0.16), 6.5, HALF + 0.1);
    cyl(N, 'pipeDark', X(0.06), 1.6, 0, 1.6, 1.6, 0.2, 26, { rot: [0, 0, Math.PI / 2] });
    cyl(N, 'tealStatus', X(0.18), 1.6, 0, 1.34, 1.34, 0.04, 26, { rot: [0, 0, Math.PI / 2], ...GHOST });
    cyl(N, 'authoritySteel', X(0.22), 1.6, 0, 1.22, 1.22, 0.08, 26, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    for (const z of [-9, -4.6, 4.6, 9]) {
      vis(N, 'nowConcreteDark', X(0), 0, z - 0.4, X(0.4), WALL_H, z + 0.4, { boxUvScale: 0.3 });
      vis(T, 'paleStone', X(0), 0, z - 0.35, X(0.18), 6.2, z + 0.35, { boxUvScale: 0.5 });
      vis(T, 'windowGlass', X(0), 1.2, z + (z > 0 ? 1 : -2.8), X(0.06), 4.4, z + (z > 0 ? 2.8 : -1), GHOST);
    }
    vis(T, 'craneGreen', X(0), 0, -1.7, X(0.1), 3.3, 1.7);
    vis(T, 'warmWood', X(0.06), 0, -1.45, X(0.14), 3.0, 1.45, { boxUvScale: 0.6 });
    gateWall(DOORS.docks.x, 'gate-docks');

    // The breach (2650) and the ferry slip (2411): railed on both sides, so the other era is the way over.
    for (const [layer, t, a] of [[N, 1, BREACH], [T, 0, SLIP]]) {
      rail(t, a.minX - 0.12, -HALF, a.minX - 0.12, HALF, 0, `gap-w-${t}`);
      rail(t, a.maxX + 0.12, -HALF, a.maxX + 0.12, HALF, 0, `gap-e-${t}`);
      lip(layer, a.minX - 0.26, -HALF, a.minX, HALF);
      lip(layer, a.maxX, -HALF, a.maxX + 0.26, HALF);
    }
    // What went into the breach: tilted slabs with the reinforcing hanging out of them.
    for (const [x, y, z, w, d, rot] of [[15.0, -1.9, -7.5, 3.4, 5.4, [0.1, 0.3, 0.5]], [17.6, -2.3, 3.4, 3.2, 6.0, [-0.12, -0.2, -0.42]], [15.6, -2.6, 9.6, 2.8, 4.2, [0.3, 0.7, 0.24]]]) {
      batcher.addBox(N, 'wetConcrete', X(x), y, z, w, 0.55, d, { rot, boxUvScale: 0.3 });
      for (let i = 0; i < 5; i++) bar(N, 'rust', [X(x) - w * 0.3, y + 0.5, z - d * 0.4 + i * d * 0.2], [X(x) - w * 0.3 + 0.5 * rand(), y + 1.3 + rand() * 0.5, z - d * 0.4 + i * d * 0.2 + (rand() - 0.5) * 0.6], 0.035);
    }
    for (let i = 0; i < 16; i++) {
      const z = -13 + i * 1.75;
      for (const [x, s] of [[14, 1], [19, -1]]) bar(N, 'rust', [X(x), -0.3 - rand() * 0.5, z], [X(x) + s * (0.4 + rand() * 0.7), -0.5 - rand() * 0.9, z + (rand() - 0.5) * 0.5], 0.03);
    }
    // 2411: the slip, with its link span down in the water and a guide dolphin either side.
    batcher.addBox(T, 'warmWood', X(26.5), -1.5, 4, 4.6, 0.16, 5.6, { rot: [0, 0, 0.16], boxUvScale: 0.6 });
    for (const z of [1, 7]) bar(T, 'craneGreen', [X(24.2), -0.9, z], [X(28.8), -1.7, z], 0.26, {});
    for (const [x, z] of [[24.6, 11.8], [28.4, 11.8], [24.6, -4], [28.4, -4]]) {
      cyl(T, 'treeBark', X(x), -1.4, z, 0.2, 0.24, 4.6, 10);
      cyl(T, 'hullWhite', X(x), 0.95, z, 0.23, 0.23, 0.14, 10, NO_SHADOW);
    }
    for (const [a, b] of [[0.8, 13.5], [19.4, 35.6]]) industry.trench(X(a), X(b), -2.6, 0);
    for (const [x, z] of [[8, 6.4], [27, 1.6], [32.6, -8.4]]) industry.drain(X(x), z, 0);
    // Recovery's landing: a floodlit pallet drop next to the case, scorch where the crate came down.
    for (const [x, z, w, h] of [[10.2, -11.2, 1.5, 1.3], [8.4, -12.0, 1.3, 0.9], [4.0, 11.6, 1.7, 1.2]]) solid(N, 'pipePaint', X(x) - w / 2, 0, z - 0.6, X(x) + w / 2, h, z + 0.6, `drop-${x}`, 'cover', { bevel: 0.04, boxUvScale: 0.4 });
    for (const [x, z, h] of [[25.0, -11.6, 1.2], [26.6, -12.0, 0.8]]) solid(N, 'rust', X(x) - 0.6, 0, z - 0.6, X(x) + 0.6, h, z + 0.6, `scrap-${x}`, 'cover', { bevel: 0.04 });
    // 2411: the glass ferry concourse, the whole north side of the promenade.
    concourse(1, 35);
    for (const [x, z] of [[2.8, 11.6], [12.6, 12.0], [34.6, 12.0], [34.4, -11.9], [22.2, -12.2]]) tree(X(x), z);
    for (const [x, z] of [[5, 10.4], [15, 10.4], [22.6, 10.8], [31.4, 10.8], [13.4, -9.4], [31.4, -10.4]]) lampThen(x, z);
    bench(9.4, 11.6);
    bench(20.8, 12.2);
    // Paving: granite setts in bands with brass date marks.
    for (const z of [-3.6, 3.6]) for (const [a, b] of [[0.2, 23.6], [29.4, 35.8]]) vis(T, 'harbourCobbles', X(a), -0.02, z - 0.3, X(b), 0.008, z + 0.3, { ...FLAT, boxUvScale: 0.5 });
    sign(N, ['OLD HARBOUR', 'QUAY 1  SEA WALL CLOSED 2471'], 2.8, X(35.92), 4.29, 0, WEST, { fg: '#7fd8ff', glow: 0.5 });
    sign(N, ['DRY DOCKS'], 1.9, X(35.64), 4.3, -4.2, WEST, STENCIL);
    sign(T, ['DRY DOCKS AND LOCK', 'HARBOUR STAFF ONLY'], 3.0, X(35.92), 4.15, 0, WEST, FERRY);
  }
  function bench(x, z) {
    for (const s of [-0.75, 0.75]) vis(T, 'craneGreen', X(x) + s - 0.05, 0, z - 0.25, X(x) + s + 0.05, 0.42, z + 0.25);
    for (let i = 0; i < 4; i++) vis(T, 'warmWood', X(x) - 0.95, 0.42, z - 0.27 + i * 0.14, X(x) + 0.95, 0.47, z - 0.16 + i * 0.14);
    for (let i = 0; i < 3; i++) vis(T, 'warmWood', X(x) - 0.95, 0.56 + i * 0.14, z + 0.25, X(x) + 0.95, 0.66 + i * 0.14, z + 0.3);
    col(T, X(x) - 0.95, 0, z - 0.3, X(x) + 0.95, 0.9, z + 0.32, `bench-${x}`, 'cover');
  }
  /** Glass hall behind the quay line: iron portals, a pitched glass roof, a lit booking hall inside. */
  function concourse(a, b) {
    const [z0, z1] = [-25, -HALF - 0.15];
    const eave = 6.2;
    const ridge = 9.4;
    const mid = (z0 + z1) / 2;
    vis(T, 'paleStone', X(a), -0.1, z0, X(b), 0.02, z1, { ...FLAT, boxUvScale: 0.5 });
    vis(T, 'sandstone', X(a), 0, z1 - 0.3, X(b), 0.75, z1 + 0.1, { boxUvScale: 0.5 });
    vis(T, 'brass', X(a), 0.75, z1 - 0.2, X(b), 0.8, z1 + 0.02, NO_SHADOW);
    vis(T, 'glassPane', X(a), 0.8, z1 - 0.12, X(b), eave, z1 - 0.08, GHOST);
    vis(T, 'brick', X(a), 0, z0 - 0.4, X(b), eave + 0.4, z0, { ...FLAT, boxUvScale: 0.4 });
    const slope = Math.hypot(z1 - mid, ridge - eave);
    const tilt = Math.atan2(ridge - eave, z1 - mid);
    for (const s of [-1, 1]) batcher.addBox(T, 'glassPane', X((a + b) / 2), (eave + ridge) / 2 + 0.1, mid + (s * (z1 - mid)) / 2, b - a, 0.03, slope, { rot: [s * tilt, 0, 0], ...GHOST });
    for (let x = a, i = 0; x <= b + 0.01; x += (b - a) / 9, i++) {
      vis(T, 'craneGreen', X(x) - 0.11, 0, z1 - 0.28, X(x) + 0.11, eave + 0.2, z1 + 0.04);
      vis(T, 'craneGreen', X(x) - 0.09, 0, z0, X(x) + 0.09, eave, z0 + 0.2, NO_SHADOW);
      for (const s of [-1, 1]) batcher.addBox(T, 'craneGreen', X(x), (eave + ridge) / 2, mid + (s * (z1 - mid)) / 2, 0.16, 0.3, slope, { rot: [s * tilt, 0, 0] });
      vis(T, 'creamSteel', X(x) - 0.03, eave - 0.04, z0, X(x) + 0.03, eave + 0.04, z1, NO_SHADOW);
      if (x < b - 0.1) {
        const w = (b - a) / 9;
        for (const k of [1 / 3, 2 / 3]) vis(T, 'creamSteel', X(x + w * k) - 0.03, 0.8, z1 - 0.16, X(x + w * k) + 0.03, eave, z1 - 0.04, NO_SHADOW);
        cyl(T, 'goldGlow', X(x + w / 2), 4.5, mid, 0.18, 0.18, 0.26, 10, GHOST);
        vis(T, 'ironWork', X(x + w / 2) - 0.015, 4.6, mid - 0.015, X(x + w / 2) + 0.015, ridge, mid + 0.015, NO_SHADOW);
        // Booking windows along the back wall.
        vis(T, 'warmWood', X(x) + 0.6, 0, z0, X(x + w) - 0.6, 3.2, z0 + 0.3, { ...FLAT, boxUvScale: 0.6 });
        vis(T, i % 2 ? 'goldGlow' : 'windowGlass', X(x) + 1.0, 1.2, z0 + 0.3, X(x + w) - 1.0, 2.5, z0 + 0.33, GHOST);
      }
    }
    for (const y of [2.6, 4.4, eave]) vis(T, 'creamSteel', X(a), y - 0.04, z1 - 0.18, X(b), y + 0.05, z1 - 0.02, NO_SHADOW);
    for (const s of [-1, 1]) for (const k of [0.33, 0.66]) vis(T, 'creamSteel', X(a), eave + (ridge - eave) * (1 - k) + 0.08, mid + s * (z1 - mid) * k - 0.04, X(b), eave + (ridge - eave) * (1 - k) + 0.18, mid + s * (z1 - mid) * k + 0.04, NO_SHADOW);
    vis(T, 'craneGreen', X(a), ridge - 0.1, mid - 0.12, X(b), ridge + 0.24, mid + 0.12);
    // A slim awning over the walk along the glass.
    vis(T, 'awningCream', X(a + 3.8), 3.3, z1 - 0.1, X(a + 11.4), 3.36, z1 + 1.7);
    vis(T, 'awningGreen', X(a + 3.8), 3.12, z1 + 1.66, X(a + 11.4), 3.34, z1 + 1.72);
    sign(T, ['MERROW FERRIES', 'OCTOBER SAILINGS 2411'], 6.4, X(14), 5.2, z1 + 0.1, 0, FERRY);
    sign(T, ['TO THE ISLANDS', 'LAST BOAT 17:40'], 3.4, X(31.4), 4.6, z1 + 0.1, 0, FERRY);
  }

  // =================================================================================================
  // 2. Gantry dry docks
  // =================================================================================================
  section(1);
  {
    northWall(36, 74, 'docks-n');
    gateWall(DOORS.lock.x, 'gate-lock');
    warehouses(38, 73, [['MERROW GRAVING DOCKS', 'EST 2338'], 51.1], [['CHANDLERY', 'ROPE, TAR AND LAMP OIL'], 68.6]);
    for (const [t, layer] of [[1, N], [0, T]]) {
      rail(t, BASIN.minX - 0.12, -HALF, BASIN.minX - 0.12, HALF, 0, `basin-w-${t}`);
      lip(layer, BASIN.minX - 0.26, -HALF, BASIN.minX, HALF);
      lip(layer, BASIN.maxX, -HALF, BASIN.maxX + 0.26, HALF);
    }
    rail(1, BASIN.maxX + 0.12, -HALF, BASIN.maxX + 0.12, HALF, 0, 'basin-e-1');
    rail(0, BASIN.maxX + 0.12, -HALF, BASIN.maxX + 0.12, -4.1, 0, 'basin-e-0a');
    rail(0, BASIN.maxX + 0.12, 0.1, BASIN.maxX + 0.12, HALF, 0, 'basin-e-0b');
    // The walkway: rails down both sides, the ends that face the gap left open.
    rail(0, X(46), 8, X(54.2), 8, WALK_Y, 'walk-t-n');
    rail(0, X(46), 10.6, X(54.2), 10.6, WALK_Y, 'walk-t-s');
    rail(0, X(54.2), 8, X(54.2), 10.6, WALK_Y, 'walk-t-e');
    rail(1, X(50.4), 8, X(50.4), 10.6, WALK_Y, 'walk-n1-w');
    rail(1, X(50.4), 8, X(55.4), 8, WALK_Y, 'walk-n1-n');
    rail(1, X(50.4), 10.6, X(55.4), 10.6, WALK_Y, 'walk-n1-s');
    rail(1, X(57.4), 8, X(59.3), 8, WALK_Y, 'walk-n2-n');
    rail(1, X(57.4), 10.6, X(62), 10.6, WALK_Y, 'walk-n2-s');
    rail(1, X(62), 8, X(62), 10.6, WALK_Y, 'walk-n2-e');
    stairRail('crane-up', 8);
    stairRail('crane-up', 10.6);
    stairRail('gantry-down', X(59.4));
    stairRail('gantry-down', X(62));
    // Paint on the two lips of the jump, and the torn grating between them.
    for (const [a, b] of [[55.14, 55.4], [57.4, 57.66]]) vis(N, 'safetyYellow', X(a), WALK_Y - 0.02, 8, X(b), WALK_Y + 0.014, 10.6, FLAT);
    batcher.addBox(N, 'grate', X(56.0), WALK_Y - 0.9, 9.3, 1.7, 0.1, 2.3, { rot: [0.08, 0, -0.95] });
    // The caisson: a concrete dock gate, long since sunk on its sill.
    vis(N, 'safetyYellow', X(55.6), -0.02, -5, X(62.4), 0.014, -4.8, FLAT);
    vis(N, 'safetyYellow', X(55.6), -0.02, -5, X(55.8), 0.014, 1, FLAT);
    for (const x of [56.6, 59, 61.4]) for (const z of [-5.02, 1.02]) vis(N, 'rust', X(x) - 0.2, -3, z - 0.04, X(x) + 0.2, -0.1, z + 0.04);
    bollard(N, 56.4, -4.3);
    bollard(N, 61.6, 0.2);
    // A drowned dock tells what it was: mast tops and a wheelhouse roof out of the water.
    batcher.addBox(N, 'rust', X(51.6), -1.9, -6.8, 4.6, 1.6, 2.8, { rot: [0.12, 0.35, 0.16], boxUvScale: 0.3 });
    batcher.addBox(N, 'pipeDark', X(51.4), -0.9, -6.7, 3.0, 0.14, 3.2, { rot: [0.12, 0.35, 0.16] });
    bar(N, 'rust', [X(50.4), -2, -7.4], [X(49.2), 4.6, -9.0], 0.16, {});
    bar(N, 'rust', [X(49.9), 1.2, -8.1], [X(52.0), 2.0, -9.6], 0.09);
    // 2411: jetty posts with rope, two skiffs and a punt.
    for (const z of [-4, 0]) for (let x = 57.6; x < 64; x += 2.5) bar(T, 'awningCream', [X(x), 0.58, z], [X(x + 2.5), 0.58, z], 0.035);
    skiff(X(60), -6.2, 0.1, 'boatRed');
    skiff(X(61.4), 2.4, -0.16, 'craneGreen');
    skiff(X(49.6), -3.4, 0.7, 'hullWhite');
    for (const [x, z] of [[43.0, -10.6], [70.0, -12.2], [70.2, 12.2]]) tree(X(x), z);
    for (const [x, z] of [[40, -9.4], [43.8, 6.6], [66.6, -10.4], [66.8, 9.6], [73, 0.0 + 9.6]]) lampThen(x, z);
    for (const [x, z, r] of [[38.4, -11.8, 0.5], [39.5, -12.3, 0.5], [73.2, -10.6, 0.5]]) {
      cyl(T, 'warmWood', X(x), 0.5, z, r * 0.86, r * 0.86, 1.0, 14);
      for (const y of [0.2, 0.5, 0.8]) cyl(T, 'ironWork', X(x), y, z, r * 0.92, r * 0.92, 0.05, 14, NO_SHADOW);
      col(T, X(x) - r, 0, z - r, X(x) + r, 1, z + r, `barrel-${x}`, 'cover');
    }
    solid(N, 'rust', X(38.4), 0, -12.2, X(41.2), 1.3, -10.8, 'docks-scrap', 'cover', { bevel: 0.04 });
    portalCrane();
    for (const [a, b] of [[37, 44.6], [65.4, 73.6]]) industry.trench(X(a), X(b), -2.6, 0);
    for (const [x, z] of [[40, 7.0], [70, 0.6]]) industry.drain(X(x), z, 0);
    // Work light slung under the gantry, and the crane's tackle still over the wreck.
    industry.flood(X(53), 3.08, 9.3, [-0.3, -0.95], { floorY: SEA_Y, throwBy: 2.2, r: 3, stem: 0.42 });
    industry.chain(X(53.7), 11.6, 5.0, 0);
    sign(N, ['DOCK 2  DROWNED', 'USE GANTRY'], 2.6, X(45.9), 2.7, -HALF + 0.17, 0, STENCIL);
    sign(N, ['LOCK GATE', 'RECOVERY CONTROL POINT'], 2.8, X(73.92), 4.29, 0, WEST, { fg: '#ff8a4c', glow: 0.5 });
    sign(T, ['HARBOUR LOCK', 'PEDESTRIANS USE THE DECK'], 3.0, X(73.92), 4.15, 0, WEST, FERRY);
  }
  function skiff(x, z, yaw, mat) {
    const y = SEA_Y + 0.12;
    const at = (dx, dz) => [x + Math.cos(yaw) * dx + Math.sin(yaw) * dz, z - Math.sin(yaw) * dx + Math.cos(yaw) * dz];
    for (const s of [-1, 1]) {
      const [sx, sz] = at(0, s * 0.62);
      batcher.addBox(T, mat, sx, y + 0.2, sz, 3.0, 0.56, 0.07, { rot: [s * 0.24, yaw, 0] });
      const [bx, bz] = at(1.78, s * 0.33);
      batcher.addBox(T, mat, bx, y + 0.24, bz, 0.92, 0.6, 0.07, { rot: [s * 0.16, yaw + s * 0.76, 0] });
    }
    const [tx, tz] = at(-1.5, 0);
    batcher.addBox(T, mat, tx, y + 0.2, tz, 0.07, 0.54, 1.24, { rot: [0, yaw, 0] });
    batcher.addBox(T, 'warmWood', x, y, z, 3.0, 0.07, 1.06, { rot: [0, yaw, 0] });
    for (const d of [-0.8, 0.5]) {
      const [px, pz] = at(d, 0);
      batcher.addBox(T, 'warmWood', px, y + 0.3, pz, 0.28, 0.05, 1.2, { rot: [0, yaw, 0] });
    }
  }
  /** Lattice between two points: four chords and a zigzag on two faces. */
  function lattice(layer, mat, a, b, w, bays, chord = 0.11) {
    const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(v);
    if (side.lengthSq() < 0.01) side.set(1, 0, 0);
    side.normalize();
    const up = new THREE.Vector3().crossVectors(v, side);
    const at = (k, s, u) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k + side.getComponent(i) * s * w * 0.5 + up.getComponent(i) * u * w * 0.5);
    for (const s of [-1, 1]) for (const u of [-1, 1]) bar(layer, mat, at(0, s, u), at(1, s, u), chord, {});
    for (let i = 0; i < bays; i++) {
      const f = i % 2 ? 1 : -1;
      for (const s of [-1, 1]) {
        bar(layer, mat, at(i / bays, s, f), at((i + 1) / bays, s, -f), chord * 0.6);
        bar(layer, mat, at(i / bays, f, s), at((i + 1) / bays, -f, s), chord * 0.6);
      }
    }
  }
  /** The dock's crane in both eras: a working luffing crane over the walkway, then what is left of a gantry. */
  function portalCrane() {
    // 2650: a gantry astride the drowned dock, legs in the water.
    for (const x of [47.4, 63.4]) {
      for (const z of [-11.4, 12.4]) {
        const lean = z < 0 ? 0.6 : -0.6;
        bar(N, 'craneRust', [X(x), -4, z], [X(x) + (x < 55 ? 0.5 : -0.5), 12.4, z + lean], 0.6, {});
        vis(N, 'rust', X(x) - 0.7, -3.4, z - 0.7, X(x) + 0.7, -1.4, z + 0.7);
      }
      const cx = X(x) + (x < 55 ? 0.5 : -0.5);
      vis(N, 'craneRust', cx - 0.35, 12.2, -12, cx + 0.35, 13.3, 12.6);
      for (let z = -10; z < 10; z += 4) bar(N, 'rust', [cx, 9.6, z < 0 ? -10.9 : 11.9], [cx, 12.2, z < 0 ? -7.4 : 8.4], 0.24, {});
      bar(N, 'rust', [cx, 5.6, -11], [cx, 5.6, 12], 0.2);
    }
    for (const z of [-3.2, 3.2]) industry.beamX('craneRust', X(44), X(66.6), 13.75, z, 0.68, 0.9);
    for (let x = 45; x < 66; x += 2.2) vis(N, 'rust', X(x) - 0.08, 13.5, -3.2, X(x) + 0.08, 13.7, 3.2, NO_SHADOW);
    vis(N, 'pipePaint', X(52.4), 11.6, -1.9, X(55), 13.4, 1.9, { bevel: 0.05 });
    vis(N, 'rubber', X(55), 12.0, -1.6, X(55.03), 13.0, 1.6, GHOST);
    vis(N, 'alarmGlow', X(58), 14.2, -0.12, X(58.24), 14.5, 0.12, GHOST);
    // Flood bracket down to the walkway, so its lamp hangs off something.
    bar(N, 'pipeDark', [X(58), 12.3, 11.7], [X(58), 9.0, 11.4], 0.1);
    // 2411: portal on the walkway's own piles, a slewing cab and a jib out over the basin.
    for (const x of [46.6, 53.6]) for (const z of [7.4, 11.2]) bar(T, 'craneGreen', [X(x), -4, z], [X(50.1) + (x < 50 ? -1.5 : 1.5), 9.2, 9.3 + (z < 9 ? -1.3 : 1.3)], 0.3, {});
    for (const z of [7.9, 10.7]) bar(T, 'craneGreen', [X(47.4), 7, z], [X(52.8), 7, z], 0.2, {});
    vis(T, 'craneGreen', X(48.3), 9.0, 7.7, X(51.9), 9.4, 10.9);
    cyl(T, 'ironWork', X(50.1), 9.6, 9.3, 1.3, 1.4, 0.4, 20);
    vis(T, 'hullWhite', X(48.9), 9.8, 8.3, X(51.5), 12, 10.3, { bevel: 0.05, boxUvScale: 0.4 });
    vis(T, 'windowGlass', X(48.8), 10.6, 8.24, X(51.6), 11.5, 8.3, GHOST);
    vis(T, 'boatRed', X(48.7), 12, 8.1, X(51.7), 12.2, 10.5);
    lattice(T, 'craneGreen', [X(50.4), 10.4, 8.2], [X(57.4), 20, -4.6], 0.9, 12);
    bar(T, 'ironWork', [X(50.1), 14.4, 9.6], [X(57.4), 20, -4.6], 0.05);
    bar(T, 'craneGreen', [X(50.1), 12, 9.9], [X(50.1), 14.4, 9.6], 0.2, {});
    bar(T, 'ironWork', [X(57.4), 20, -4.6], [X(57.4), 5.6, -4.6], 0.04);
    vis(T, 'ironWork', X(57.2), 5.2, -4.8, X(57.6), 5.8, -4.4);
    vis(T, 'warmWood', X(56.6), 3.7, -5.3, X(58.2), 4.8, -3.9, { boxUvScale: 0.6 });
    for (const [dx, dz] of [[-0.8, -0.7], [0.8, -0.7], [-0.8, 0.7], [0.8, 0.7]]) bar(T, 'ironWork', [X(57.4) + dx, 4.8, -4.6 + dz], [X(57.4), 5.4, -4.6], 0.03);
  }
  /** Brick sheds along the 2411 quay, gables to the water. Boards hang over a loading door, clear of the windows. */
  function warehouses(a, b, ...boards) {
    const n = Math.round((b - a) / 8.7);
    const w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const [x0, x1] = [a + i * w, a + (i + 1) * w];
      const h = 6.6 + (i % 3) * 0.7;
      const mid = (x0 + x1) / 2;
      const wall = i % 3 === 1 ? 'paintedPlaster' : 'brick';
      vis(T, wall, X(x0) + 0.05, 0, -HALF - 9, X(x1) - 0.05, h, -HALF - 0.1, { boxUvScale: 0.4 });
      vis(T, 'sandstoneTrim', X(x0), 0, -HALF - 0.14, X(x1), 0.7, -HALF + 0.02, NO_SHADOW);
      vis(T, 'sandstoneTrim', X(x0), h - 0.2, -HALF - 9.1, X(x1), h + 0.05, -HALF + 0.06, NO_SHADOW);
      const rise = 2.3;
      const len = Math.hypot(w / 2, rise);
      for (const s of [-1, 1]) batcher.addBox(T, 'tramRed', X(mid) + (s * w) / 4, h + rise / 2, -HALF - 4.5, len + 0.2, 0.14, 9.3, { rot: [0, 0, -s * Math.atan2(rise, w / 2)], boxUvScale: 0.5 });
      for (let k = 0; k < 6; k++) vis(T, wall, X(mid) - (w / 2) * (1 - (k + 0.5) / 6), h + (rise * k) / 6, -HALF - 0.5, X(mid) + (w / 2) * (1 - (k + 0.5) / 6), h + (rise * (k + 1)) / 6, -HALF - 0.12, { boxUvScale: 0.4 });
      // A loading door with a hoist beam over it, and windows either side.
      vis(T, 'craneGreen', X(mid) - 1.4, 0, -HALF - 0.12, X(mid) + 1.4, 3.1, -HALF + 0.03);
      for (let k = 0; k < 7; k++) vis(T, 'warmWood', X(mid) - 1.26 + k * 0.36, 0.04, -HALF - 0.05, X(mid) - 0.93 + k * 0.36, 3.0, -HALF + 0.06, { boxUvScale: 0.6 });
      vis(T, 'ironWork', X(mid) - 0.08, h + 0.6, -HALF - 0.3, X(mid) + 0.08, h + 0.8, -HALF + 1.2);
      for (const s of [-1, 1]) {
        for (const [y0, y1] of [[1.5, 3.0], [4.1, 5.5]]) {
          vis(T, 'sandstoneTrim', X(mid) + s * 3 - 0.75, y0 - 0.14, -HALF - 0.1, X(mid) + s * 3 + 0.75, y1 + 0.16, -HALF + 0.04, NO_SHADOW);
          vis(T, 'windowGlass', X(mid) + s * 3 - 0.6, y0, -HALF, X(mid) + s * 3 + 0.6, y1, -HALF + 0.06, GHOST);
        }
      }
    }
    for (const [lines, x] of boards) sign(T, lines, 4.2, X(x), 4.7, -HALF + 0.1, 0, FERRY);
  }

  // =================================================================================================
  // 3. Sluice approach: the lock
  // =================================================================================================
  section(2);
  {
    northWall(74, 100, 'lock-n');
    gateWall(DOORS.sluice.x, 'gate-sluice');
    warehouses(75, 100, [['LOCK KEEPER', 'TOLLS PAID HERE'], 87.5]);
    const c = CHANNEL;
    // The channel in 2650: two lock gates rusted shut at the ends, the sides half railed and half gone.
    for (const [a, b] of [[c.minZ - 0.34, c.minZ], [c.maxZ, c.maxZ + 0.34]]) {
      solid(N, 'craneRust', c.minX, -4, a, c.maxX, 0.95, b, `lock-gate-${a}`, 'cover', { boxUvScale: 0.3 });
      for (let x = 84.4; x < 91; x += 1.1) vis(N, 'rust', X(x) - 0.08, -4, a - 0.1, X(x) + 0.08, 1.02, b + 0.1);
      vis(N, 'pipeDark', c.minX - 0.3, 0.95, a - 0.12, c.maxX + 0.3, 1.1, b + 0.12);
      for (const x of [c.minX - 0.2, c.maxX + 0.2]) cyl(N, 'pipeDark', x, 0.3, (a + b) / 2, 0.24, 0.24, 1.9, 14);
    }
    for (const x of [c.minX - 0.12, c.maxX + 0.12]) {
      rail(1, x, c.minZ, x, -1.4, 0, `chan-a-${x}`);
      rail(1, x, 1.4, x, c.maxZ, 0, `chan-b-${x}`);
      lip(N, x < X(87) ? c.minX - 0.26 : c.maxX, c.minZ, x < X(87) ? c.minX : c.maxX + 0.26, c.maxZ);
    }
    batcher.addBox(N, 'grate', X(84.9), -0.7, 0, 2.2, 0.12, 2.6, { rot: [0, 0, -0.7] });
    batcher.addBox(N, 'grate', X(89.8), -1.5, 0.3, 3.0, 0.12, 2.6, { rot: [0.1, 0.1, 0.5] });
    // 2411: decked over, with the capstan and paddle gear that worked it.
    for (let i = 0; i < 24; i++) vis(T, 'warmWood', c.minX, -0.05, c.minZ + (i * 10) / 24 + 0.012, c.maxX, 0.012, c.minZ + ((i + 1) * 10) / 24 - 0.012, { ...FLAT, boxUvScale: 0.6 });
    for (const x of [c.minX, c.maxX]) vis(T, 'ironWork', x - 0.1, -0.05, c.minZ, x + 0.1, 0.02, c.maxZ, FLAT);
    for (const [x, z] of [[82.6, 9.6], [92.4, 10.6]]) {
      cyl(T, 'ironWork', X(x), 0.5, z, 0.26, 0.36, 1.0, 14);
      cyl(T, 'brass', X(x), 1.04, z, 0.4, 0.4, 0.12, 14, NO_SHADOW);
      col(T, X(x) - 0.4, 0, z - 0.4, X(x) + 0.4, 1.1, z + 0.4, `capstan-${x}`, 'cover');
    }
    // Rails of the two galleries.
    rail(0, X(82), -10.4, X(98.4), -10.4, GALLERY_Y, 'gal-s');
    rail(0, X(98.4), -13.6, X(98.4), -10.4, GALLERY_Y, 'gal-e');
    rail(0, X(82), -11.2, X(82), -10.4, GALLERY_Y, 'gal-w');
    stairRail('gallery-up', -11.2);
    rail(1, X(84), 10.4, X(98.4), 10.4, GALLERY_Y, 'ctl-n');
    rail(1, X(84), 13.6, X(98.4), 13.6, GALLERY_Y, 'ctl-s');
    rail(1, X(98.4), 10.4, X(98.4), 13.6, GALLERY_Y, 'ctl-e');
    rail(1, X(84), 10.4, X(84), 11.2, GALLERY_Y, 'ctl-w');
    stairRail('control-up', 11.2);
    stairRail('control-up', 13.6);
    for (const [x, z] of [[77.2, 12.0], [100 - 1.2, -8.0]]) tree(X(x), z, 3.2);
    for (const [x, z] of [[79, -8.6], [79, 8.8], [95.6, 10.2], [90.4, -8.6]]) lampThen(x, z);
    // The control desk.
    const { x, y, z } = LOCK_CONTROL;
    solid(N, 'pipePaint', x - 0.9, y, z + 0.72, x + 0.9, y + 0.95, z + 1.3, 'lock-desk', 'cover', { bevel: 0.03 });
    batcher.addBox(N, 'pipeDark', x, y + 1.02, z + 0.96, 1.9, 0.08, 0.72, { rot: [-0.36, 0, 0] });
    batcher.addBox(N, 'signalGlow', x - 0.4, y + 1.09, z + 0.95, 0.8, 0.03, 0.42, { rot: [-0.36, 0, 0], ...GHOST });
    for (const [dx, m] of [[0.2, 'sodiumEmissive'], [0.42, 'lockLamp'], [0.64, 'lockLamp']]) batcher.addBox(N, m, x + dx, y + 1.09, z + 0.95, 0.13, 0.05, 0.2, { rot: [-0.36, 0, 0], ...GHOST });
    vis(N, 'pipeDark', x - 1.0, y + 0.9, z + 1.22, x + 1.0, y + 2.5, z + 1.36);
    sign(N, ['LOCK CONTROL', 'SLUICE GATE INTERLOCK'], 1.8, x, y + 2.1, z + 1.2, Math.PI, { fg: '#ffb040', glow: 0.7 });
    // The interlock lamps over the sluice gate follow the desk.
    vis(N, 'lockLamp', X(99.62), 5.16, -1.2, X(99.74), 5.36, 1.2, GHOST);
    sign(N, ['MAIN SLUICE', 'INTERLOCK AT SOUTH GANTRY'], 2.8, X(99.92), 4.29, 0, WEST, STENCIL);
    sign(T, ['THE GRAVING DOCK', 'MAIN SLUICE'], 3.0, X(99.92), 4.15, 0, WEST, FERRY);
    solid(N, 'pipePaint', X(77.0), 0, 8.4, X(79.6), 1.3, 9.6, 'lock-tank', 'cover', { bevel: 0.05, boxUvScale: 0.4 });
    pipeX(N, 'pipeDark', X(74.8), X(84), 0.25, 13.2, 0.22);
    for (const [a, b] of [[74.9, 83.6], [91.4, 99.7]]) industry.trench(X(a), X(b), 1.7, 0);
    for (const [x, z] of [[79, -2.4], [95, -8]]) industry.drain(X(x), z, 0);
    // Floods under the control gantry.
    industry.flood(X(89), 2.6, 11.4, [-0.2, -0.98], { throwBy: 1.8, r: 3.2, stem: 0.4 });
    industry.flood(X(96), 2.6, 11.4, [0.1, -0.99], { cold: true, throwBy: 1.8, r: 3.2, stem: 0.4 });
  }

  // =================================================================================================
  // 4. The Sluice
  // =================================================================================================
  section(3);
  {
    const pump = DOORS.pump;
    northWall(100, 133.8, 'sluice-n', { u0: pump.x - DOOR_HALF, u1: pump.x + DOOR_HALF, y0: 0, y1: DOOR_H });
    warehouses(101, 119, [['SLUICE HOUSE', 'GRAVING DOCK No 3'], 105.5]);
    // East end. 2650: the head of the Harbour Bulkhead. 2411: a parapet, and the sea.
    solid(N, 'nowConcrete', LEVEL_END, -7, -HALF - 0.8, LEVEL_END + 1.4, WALL_H + 3, HALF, 'east-n', 'wall', { boxUvScale: 0.22 });
    for (const z of [-11, -6.6, 6.6, 11]) vis(N, 'nowConcreteDark', LEVEL_END - 0.5, 0, z - 0.5, LEVEL_END, WALL_H + 2.4, z + 0.5, { boxUvScale: 0.3 });
    industry.beamZ('frameSteel', -HALF, HALF, LEVEL_END - 0.18, 4.2, 0.3, 0.3);
    for (const z of [-4.4, 4.4]) {
      industry.beamY('craneRust', LEVEL_END - 0.16, z, 0, WALL_H + 2.4, 0.36, 0.3, true);
      industry.wallLamp(LEVEL_END - 0.35, 3.3, z, [-1, 0], { tired: z < 0 });
    }
    industry.trench(X(100.9), X(105.6), -2.6, 0);
    industry.dockRoof(DOCK);
    industry.dockWalls(DOCK, DOCK_Y);
    industry.bulkhead(DOCK.maxX, DOCK_Y, DOOR_HALF);
    // The jambs stand further off the wall than a shoulder: solid, like the ram housings next to them.
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [DOOR_HALF + 0.02, DOOR_HALF + 0.62] : [-DOOR_HALF - 0.62, -DOOR_HALF - 0.02];
      col(N, DOCK.maxX - 0.45, DOCK_Y, a, DOCK.maxX, -0.5, b, `bulkhead-jamb-${s}`, 'wall', { drained: true });
    }
    solid(T, 'sandstone', LEVEL_END, -7, -HALF, LEVEL_END + 0.7, 1.05, HALF, 'east-t', 'wall', { boxUvScale: 0.5 });
    vis(T, 'paleStone', LEVEL_END - 0.08, 1.05, -HALF, LEVEL_END + 0.78, 1.2, HALF);
    col(T, LEVEL_END, 1.05, -HALF, LEVEL_END + 0.7, 9, HALF, 'east-air', 'bound', { seeThrough: true });
    // The pump house behind its door: 2650 only.
    for (const x of [119.8, 124.2]) solid(N, 'authoritySteel', X(x) - 0.15, 0, -18.8, X(x) + 0.15, 3.8, -HALF - 0.8, `pump-${x}`);
    solid(N, 'authoritySteel', X(119.8), 0, -19, X(124.2), 3.8, -18.6, 'pump-end');
    solid(N, 'pipeDark', X(119.8), 3.6, -19, X(124.2), 3.9, -HALF - 0.8, 'pump-top', 'ceiling');
    vis(N, 'alarmGlow', X(121.4), 3.5, -16.6, X(122.6), 3.6, -16.2, GHOST);
    vis(N, 'alarmGlow', X(121.2), DOOR_H + 0.42, -HALF, X(122.8), DOOR_H + 0.62, -HALF + 0.08, GHOST);
    for (const s of [-1, 1]) vis(N, 'craneRust', pump.x + s * (DOOR_HALF + 0.13) - 0.13, 0, -HALF - 0.9, pump.x + s * (DOOR_HALF + 0.13) + 0.13, DOOR_H + 0.26, -HALF + 0.12);
    vis(N, 'craneRust', pump.x - DOOR_HALF, DOOR_H, -HALF - 0.9, pump.x + DOOR_HALF, DOOR_H + 0.26, -HALF + 0.12);
    sign(N, ['PUMP HOUSE'], 2.0, pump.x, DOOR_H + 1.1, -HALF + 0.12, 0, { fg: '#ff8a4c', glow: 0.5 });

    // Round the dock and along the catwalk. The stair down on the south west corner is the only gap.
    for (const t of [0, 1]) {
      const layer = layerOf(t);
      rail(t, DOCK.minX - 0.12, DOCK.minZ, DOCK.minX - 0.12, 4.3, 0, `dock-w-${t}`);
      rail(t, DOCK.maxX + 0.12, DOCK.minZ, DOCK.maxX + 0.12, DOCK.maxZ, 0, `dock-e-${t}`);
      for (const s of [-1, 1]) {
        rail(t, DOCK.minX, s * 7.12, X(114), s * 7.12, 0, `dock-${s}-a-${t}`);
        rail(t, X(117), s * 7.12, DOCK.maxX, s * 7.12, 0, `dock-${s}-b-${t}`);
        lip(layer, DOCK.minX, s > 0 ? 7 : -7.3, DOCK.maxX, s > 0 ? 7.3 : -7);
      }
      rail(t, X(114.06), -7, X(114.06), 7, 0, `cat-w-${t}`);
      rail(t, X(116.94), -7, X(116.94), 7, 0, `cat-e-${t}`);
      stairRail(`dock-${t ? 'n' : 't'}`, 4.4);

      // The dock itself: altars down both sides, a brick or slime green invert, the wall with the bulkhead in it.
      const wall = layer === N ? 'nowConcreteDark' : 'sandstone';
      const hole = { u0: -DOOR_HALF, u1: DOOR_HALF, y0: DOCK_Y, y1: DOCK_Y + DOOR_H };
      around(DOCK.minZ, DOCK.maxZ, DOCK_Y - 0.5, -0.4, hole, (a, b, c, d, k) => solid(layer, wall, DOCK.maxX, c, a, DOCK.maxX + 0.6, d, b, `dock-end-${t}-${k}`, 'wall', { ...FLAT, boxUvScale: 0.3 }));
      for (const s of [-1, 1]) {
        // 2650's ribs, walers and pipes hang where the upper altars were: only the plinth is left.
        for (let k = 0; k < (layer === N ? 1 : 3); k++) {
          const d = 0.3 - k * 0.09;
          vis(layer, layer === N ? 'nowConcrete' : 'paleStone', DOCK.minX, DOCK_Y + k * 1.2, s > 0 ? 7 - d : -7, DOCK.maxX, DOCK_Y + 0.9 + k * 1.2, s > 0 ? 7 : -7 + d, { ...FLAT, boxUvScale: 0.4 });
        }
        // Slime to the old waterline, thick on the plinth and thin above it.
        if (layer === N) for (const [d, top] of [[0.315, DOCK_Y + 0.62], [0.02, -2.5]]) vis(N, 'algae', DOCK.minX, DOCK_Y, s > 0 ? 7 - d : -7, DOCK.maxX, top, s > 0 ? 7 : -7 + d, FLAT);
        solid(layer, wall, TUNNEL.minX + 0.6, DOCK_Y - 0.4, s > 0 ? TUNNEL.maxZ - 0.02 : TUNNEL.minZ - 0.2, TUNNEL.maxX, -0.4, s > 0 ? TUNNEL.maxZ + 0.2 : TUNNEL.minZ + 0.02, `tunnel-${s}-${t}`, 'wall', { ...FLAT, boxUvScale: 0.3 });
      }
      vis(layer, layer === N ? 'algae' : 'sandstone', DOCK.minX, DOCK_Y, -7, DOCK.minX + 0.03, layer === N ? -1.3 : -0.5, 4.4, FLAT);
      if (layer === T) for (let x = 109; x < 125; x += 1.9) vis(T, 'treeBark', X(x) - 0.3, DOCK_Y - 0.02, -1.1, X(x) + 0.3, DOCK_Y + 0.06, 1.1, FLAT);
      if (layer === T) for (const z of [-3.4, 3.4]) vis(T, 'ironWork', DOCK.minX + 0.4, DOCK_Y - 0.02, z - 0.16, DOCK.maxX - 0.2, DOCK_Y + 0.012, z + 0.16, FLAT);
      solid(layer, wall, TUNNEL.maxX - 0.3, DOCK_Y, TUNNEL.minZ, TUNNEL.maxX, -0.4, TUNNEL.maxZ, `tunnel-end-${t}`, 'wall', FLAT);
    }
    // Beyond the Harbour Bulkhead (industry.js has its frame): lamps, and Wren's marker at the end.
    const bx = DOCK.maxX;
    for (const s of [-1, 1]) {
      vis(N, 'tealStatus', TUNNEL.minX + 1, -1.4, s * 2.34 - 0.03, TUNNEL.maxX - 0.5, -1.32, s * 2.34 + 0.03, GHOST);
      vis(T, 'craneGreen', bx - 0.14, DOCK_Y, s * 1.76 - 0.16, bx + 0.02, -0.6, s * 1.76 + 0.16);
    }
    vis(N, 'lidPanelLit', TUNNEL.minX + 1.4, -0.48, -0.5, TUNNEL.maxX - 1.4, -0.42, 0.5, GHOST);
    vis(T, 'craneGreen', bx - 0.14, -0.78, -1.9, bx + 0.02, -0.55, 1.9);
    cyl(N, 'tealStatus', TUNNEL.maxX - 0.36, DOCK_Y + 1.6, 0, 1.2, 1.2, 0.05, 26, { rot: [0, 0, Math.PI / 2], ...GHOST });
    cyl(N, 'authoritySteel', TUNNEL.maxX - 0.4, DOCK_Y + 1.6, 0, 1.06, 1.06, 0.1, 26, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    sign(N, ['HARBOUR BULKHEAD', 'NO EXIT SEAWARD'], 5.4, LEVEL_END - 0.04, 5.4, 0, WEST, { fg: '#6ae8e0', glow: 0.6 });
    sign(N, ['BULKHEAD 09'], 1.9, bx - 0.53, -0.5, 0, WEST, { fg: '#6ae8e0', glow: 0.8 });
    // Travelling crane astride the dock. Legs stand against the wall and the rail, out of the way.
    for (const lx of [110.4, 123.4]) {
      for (const s of [-1, 1]) {
        if (lx === 123.4 && s < 0) continue; // the pump house door
        solid(N, 'craneRust', X(lx) - 0.3, 0, s * 13.35 - 0.24, X(lx) + 0.3, 10.4, s * 13.35 + 0.24, `crane-leg-${lx}-${s}`);
        bar(N, 'rust', [X(lx), 7.8, s * 13.2], [X(lx), 10.3, s * 10.4], 0.22, {});
      }
      if (lx === 123.4) bar(N, 'craneRust', [X(lx + 4), WALL_H, -13.6], [X(lx), 10.6, -12.6], 0.5, {});
      vis(N, 'craneRust', X(lx) - 0.34, 10.3, -13.7, X(lx) + 0.34, 11.2, 13.7);
    }
    for (const z of [-2.4, 2.4]) industry.beamX('craneRust', X(108.6), X(125.2), 11.55, z, 0.56, 0.7);
    vis(N, 'pipePaint', X(118.4), 11.4, -1.6, X(120.6), 12.9, 1.6, { bevel: 0.05 });
    bar(N, 'pipeDark', [X(116), 11.3, -11.6], [X(116), 9.9, -12.4], 0.1);
    bar(N, 'pipeDark', [X(110.4), 10.6, -11.8], [X(123.4), 10.6, -11.8], 0.16);
    // 2411 on the coping: a hand crane, shores stacked for the next hull, trees by the office.
    cyl(T, 'craneGreen', X(124.4), 1.7, 12.2, 0.2, 0.28, 3.4, 12);
    lattice(T, 'craneGreen', [X(124.4), 3.2, 12.2], [X(121.2), 6.8, 7.4], 0.4, 7, 0.07);
    bar(T, 'ironWork', [X(121.2), 6.8, 7.4], [X(121.2), 2.4, 7.4], 0.03);
    col(T, X(124.1), 0, 11.9, X(124.7), 3.4, 12.5, 'hand-crane');
    for (const [x, z] of [[102.4, -12.0], [130.6, -11.8], [130.8, 11.6]]) tree(X(x), z);
    for (const [x, z] of [[104.8, -9.6], [104.8, 9.8], [111, -9.8], [127.4, 9.6], [127.4, -9.8]]) lampThen(x, z);
    for (let i = 0; i < 5; i++) pipeX(T, 'treeBark', X(107), X(111.6), 0.12 + (i > 2 ? 0.2 : 0), 12.4 + (i % 3) * 0.24 + (i > 2 ? 0.12 : 0), 0.11);
    // Moss and grass between the dock stones in 2411, grounded in the joints.
    for (let i = 0; i < 26; i++) leaf(X(107 + rand() * 18.4), DOCK_Y + 0.1, (rand() < 0.5 ? -1 : 1) * (6.1 + rand() * 0.4), 0.22 + rand() * 0.16);
  }

  // 2411, north side: yard walls close the gaps between the buildings, and past the sluice house a parapet
  // looks out over the harbour.
  for (const [i, x0, x1] of [[0, -0.6, 1], [0, 35, 38.1], [1, 72.9, 75.1], [2, 99.9, 101.1]]) {
    section(i);
    vis(T, 'brick', X(x0), 0, -HALF - 0.5, X(x1), 5.2, -HALF - 0.1, { boxUvScale: 0.4 });
    vis(T, 'paleStone', X(x0), 5.2, -HALF - 0.6, X(x1), 5.42, -HALF, NO_SHADOW);
  }
  section(3);
  vis(T, 'sandstone', X(119), 0, -HALF - 0.6, LEVEL_END + 0.7, 1.05, -HALF, { boxUvScale: 0.5 });
  vis(T, 'paleStone', X(119), 1.05, -HALF - 0.68, LEVEL_END + 0.78, 1.2, -HALF + 0.08);

  // =================================================================================================
  // The far shore
  // =================================================================================================
  batcher = outside.batcher;
  buildSkyline({ N, T, X, vis, cyl, bar, lattice, push: (...a) => batcher.push(...a), rand, SEA_Y });
  for (const l of LAMPS_NOW) lampNow(l);

  // =================================================================================================
  // Lockers: ammo and first aid
  // =================================================================================================
  const cacheLamps = {};
  const lampGeo = new THREE.BoxGeometry(0.34, 0.03, 0.11);
  owned.push(lampGeo);
  for (const c of CACHES) {
    const i = sectionFor(c.x);
    section(i);
    const layer = layerOf(c.timeline);
    solid(layer, layer === N ? 'authoritySteel' : 'warmWood', c.x - 0.8, c.y, c.z - 0.4, c.x + 0.8, c.y + 0.62, c.z + 0.4, `cache-${c.id}`, 'cover', { bevel: 0.03 });
    vis(layer, 'safetyYellow', c.x - 0.72, c.y + 0.62, c.z - 0.32, c.x - 0.04, c.y + 0.92, c.z + 0.32);
    vis(layer, 'creamSteel', c.x + 0.06, c.y + 0.62, c.z - 0.3, c.x + 0.7, c.y + 0.98, c.z + 0.3);
    // The green cross on top goes out once the locker is empty.
    const cross = new THREE.Group();
    for (const r of [0, Math.PI / 2]) {
      const m = new THREE.Mesh(lampGeo, palette.own.aidGreen);
      m.rotation.y = r;
      m.layers.set(layer);
      cross.add(m);
    }
    const strip = new THREE.Mesh(lampGeo, palette.own.aidGreen);
    strip.scale.set(4.2, 1, 0.5);
    strip.position.set(-0.38, -0.32, c.z > 0 ? -0.42 : 0.42);
    strip.layers.set(layer);
    cross.add(strip);
    cross.position.set(c.x + 0.38, c.y + 1.0, c.z);
    sections[i].group.add(cross);
    cacheLamps[c.id] = cross;
  }

  // =================================================================================================
  // Moving pieces
  // =================================================================================================
  /** A small batch of its own. `build` gets a box helper in local coordinates. */
  function movable(parent, layer, build) {
    const g = new THREE.Group();
    const b = newBatcher();
    build((mat, x0, y0, z0, x1, y1, z1, o) => b.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, o), b);
    owned.push(...b.flush(g).map((m) => m.geometry));
    parent.add(g);
    return g;
  }
  // 2650 doors slide up into the wall. The 2411 gates, and the bulkhead under its bridge, slide aside.
  const doors = {};
  for (const def of Object.values(DOORS)) {
    const groups = BOTH.map((layer) => {
      const g = movable(sections[sectionFor(def.x)].group, layer, (p, b) => {
        if (layer === N && def.id === 'bulkhead') {
          industry.bulkheadLeaf(p, b, DOOR_H, DOOR_HALF);
        } else if (layer === N) {
          p('authoritySteel', -0.16, 0, -DOOR_HALF, 0.16, DOOR_H, DOOR_HALF, { bevel: 0.03 });
          for (const y of [0.5, 1.5, 2.5]) p('pipeDark', -0.23, y, -DOOR_HALF + 0.1, 0.23, y + 0.22, DOOR_HALF - 0.1);
          p('safetyYellow', -0.19, 0.02, -DOOR_HALF + 0.05, 0.19, 0.3, DOOR_HALF - 0.05, NO_SHADOW);
          for (const s of [-1, 1]) p('signalGlow', s * 0.18 - 0.02, 1.95, -0.5, s * 0.18 + 0.02, 2.05, 0.5, GHOST);
        } else {
          for (let i = 0; i < 8; i++) p('warmWood', -0.08, 0.02, -DOOR_HALF + i * 0.4 + 0.01, 0.08, DOOR_H, -DOOR_HALF + (i + 1) * 0.4 - 0.01, { boxUvScale: 0.6 });
          for (const y of [0.5, 2.5]) p('ironWork', -0.11, y, -DOOR_HALF + 0.05, 0.11, y + 0.14, DOOR_HALF - 0.05, NO_SHADOW);
        }
      });
      g.position.set(def.x, def.y, def.z);
      if (def.axis === 'z') g.rotation.y = Math.PI / 2;
      return g;
    });
    doors[def.id] = { def, groups, open: false, k: 0, colliders: [] };
  }
  function syncDoorColliders(door) {
    const { x, y, z, axis, id } = door.def;
    if (!door.open && door.colliders.length === 0) {
      const [hx, hz] = axis === 'x' ? [0.3, DOOR_HALF] : [DOOR_HALF, 0.3];
      // The pump house does not exist in 2411; the shed wall is there anyway.
      door.colliders = (axis === 'z' ? [now] : [then, now]).map((w) => ({ w, box: w.addBox(x - hx, y, z - hz, x + hx, y + DOOR_H, z + hz, { id: `l4-door-${id}`, tag: 'door' }) }));
    } else if (door.open && door.colliders.length > 0) {
      for (const { w, box } of door.colliders) w.removeBox(box);
      door.colliders = [];
    }
  }
  function poseDoor(door) {
    door.groups.forEach((g, i) => {
      if (door.def.axis === 'z' && i === 0) {
        g.visible = false;
        return;
      }
      if (i === 0 || door.def.id === 'bulkhead') g.position.z = door.def.z + door.k * DOOR_HALF * 2;
      else g.position.y = door.def.y + door.k * (DOOR_H - 0.08);
      g.visible = door.k < 0.999; // tucked away when open
    });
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

  // The main sluice, in the north wall of the dock: oak and iron in 2411, a rusted plate in 2650.
  const SLUICE_X = X(110);
  section(3);
  for (const layer of BOTH) {
    const [frame, dark] = layer === N ? ['craneRust', 'rubber'] : ['ironWork', 'rubber'];
    vis(layer, dark, SLUICE_X - 1.5, DOCK_Y, -6.72, SLUICE_X + 1.5, DOCK_Y + 2.4, -6.66, FLAT);
    for (const s of [-1, 1]) vis(layer, frame, SLUICE_X + s * 1.65 - 0.17, DOCK_Y, -7, SLUICE_X + s * 1.65 + 0.17, 0.0, -6.42);
    vis(layer, frame, SLUICE_X - 1.8, DOCK_Y + 2.4, -7, SLUICE_X + 1.8, DOCK_Y + 2.7, -6.46);
    cyl(layer, frame, SLUICE_X, -0.7, -6.56, 0.06, 0.06, 1.8, 8, NO_SHADOW);
  }
  const gates = BOTH.map((layer) => {
    const g = movable(sections[3].group, layer, (p) => {
      p(layer === N ? 'rust' : 'warmWood', -1.48, 0, -0.09, 1.48, 2.36, 0.09, { boxUvScale: 0.5 });
      for (const y of [0.2, 1.1, 2.0]) p(layer === N ? 'pipeDark' : 'ironWork', -1.48, y, 0.02, 1.48, y + 0.18, 0.15);
    });
    g.position.set(SLUICE_X, DOCK_Y, -6.56);
    return g;
  });
  // The gear trains either side of Bulkhead 09. They run when the leaf does.
  const GEARS = [[20, 0.6, 3.25, -2.1], [12, 0.36, 4.08, -1.62]]; // teeth, radius, z, y: one tooth size, so they mesh
  const gears = [-1, 1].flatMap((s) =>
    GEARS.map(([teeth, radius, z, y], i) => {
      const g = movable(sections[3].group, N, (_, b) => industry.gear(b, radius, teeth, i ? 'craneRust' : 'gunSteel'));
      g.position.set(DOCK.maxX - 0.26, y, s * z);
      return { g, ratio: s * (i ? -GEARS[0][0] / teeth : 1) };
    })
  );
  // The wheel on the catwalk.
  const wheels = BOTH.map((layer) => {
    const { x, z } = SLUICE_WHEEL;
    const [post, rim, hub] = layer === N ? ['craneRust', 'rust', 'rust'] : ['craneGreen', 'boatRed', 'brass'];
    cyl(layer, post, x, 0.42, z, 0.2, 0.3, 0.84, 14);
    cyl(layer, post, x, 0.86, z, 0.34, 0.34, 0.08, 14, NO_SHADOW);
    cyl(layer, hub, x, 1.0, z, 0.05, 0.05, 0.4, 10, NO_SHADOW);
    col(layer, x - 0.26, 0, z - 0.26, x + 0.26, 1.15, z + 0.26, `wheel-${layer}`, 'cover');
    const w = new THREE.Group();
    const ring = new THREE.TorusGeometry(0.5, 0.045, 10, 36).rotateX(Math.PI / 2);
    const spoke = new THREE.CylinderGeometry(0.026, 0.026, 1.0, 8).rotateZ(Math.PI / 2);
    const boss = new THREE.CylinderGeometry(0.1, 0.12, 0.12, 14);
    const grip = new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8).translate(0.5, 0.12, 0);
    owned.push(ring, spoke, boss, grip);
    const add = (geo, mat, ry = 0) => {
      const m = new THREE.Mesh(geo, mats[mat]);
      m.rotation.y = ry;
      m.layers.set(layer);
      m.castShadow = m.receiveShadow = true;
      w.add(m);
    };
    add(ring, rim);
    for (let i = 0; i < 3; i++) add(spoke, rim, (i * Math.PI) / 3);
    add(boss, hub);
    add(grip, hub);
    w.position.set(x, 1.16, z);
    if (layer === N) w.rotation.set(0.07, 0.4, 0.05); // seized, and not quite true any more
    sections[3].group.add(w);
    return w;
  });
  sign(T, ['MAIN SLUICE'], 0.9, SLUICE_WHEEL.x, 0.62, SLUICE_WHEEL.z + 0.33, 0, { ...FERRY, glow: 0.3 });

  // Recovery's weapons case, with the rifle in it until Holt takes it.
  const crate = new THREE.Group();
  const rifle = createRailRifleProp({ steel: mats.gunSteel, carbon: mats.pipeDark, titan: mats.railTitan, rail: mats.railTitan, grip: mats.rubber, coil: mats.coilGlow });
  {
    const { x, z } = RAIL_CRATE;
    section(0);
    solid(N, 'authoritySteel', x - 0.78, 0, z - 0.34, x + 0.78, 0.44, z + 0.34, 'rail-case', 'cover', { bevel: 0.04 });
    vis(N, 'rubber', x - 0.7, 0.44, z - 0.27, x + 0.7, 0.455, z + 0.27, FLAT);
    batcher.addBox(N, 'authoritySteel', x, 0.78, z - 0.42, 1.56, 0.7, 0.08, { rot: [-0.2, 0, 0], bevel: 0.03 });
    batcher.addBox(N, 'signalGlow', x, 0.84, z - 0.365, 1.2, 0.03, 0.02, { rot: [-0.2, 0, 0], ...GHOST });
    for (const s of [-1, 1]) vis(N, 'safetyYellow', x + s * 0.6 - 0.05, 0.02, z + 0.335, x + s * 0.6 + 0.05, 0.42, z + 0.36, NO_SHADOW);
    sign(N, ['RECOVERY', 'HALDEN R-6'], 0.9, x, 0.23, z + 0.362, 0, { fg: '#ffb040', glow: 0.6 });
    // Lying on its left side, muzzle east.
    const g = rifle.group;
    g.rotation.set(0, Math.PI / 2, Math.PI / 2, 'YXZ');
    g.position.set(x - 0.16, 0.5, z + 0.05);
    g.traverse((o) => o.layers.set(N));
    crate.add(g);
    sections[0].group.add(crate);
  }

  // =================================================================================================
  // Flush, plants, wear, water, weather
  // =================================================================================================
  const plantGeo = createFoliageClusterGeometry();
  owned.push(plantGeo);
  const plantMeshes = [];
  let meshCount = 0;
  let plantCount = 0;
  for (const s of [...sections, outside]) {
    const meshes = s.batcher.flush(s.group);
    owned.push(...meshes.map((m) => m.geometry));
    meshCount += meshes.length;
    if (!s.foliage?.length) continue;
    plantCount += s.foliage.length;
    const mesh = new THREE.InstancedMesh(plantGeo, kit.materials.foliageCard, s.foliage.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const k = new THREE.Vector3();
    const c = new THREE.Color();
    s.foliage.forEach((f, i) => {
      e.set(f.tilt, f.ry, f.tilt * 0.6, 'YXZ');
      m.compose(p.set(f.x, f.y, f.z), q.setFromEuler(e), k.set(f.s, f.sy, f.s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.copy(f.color).multiplyScalar(0.6 + rand() * 0.24));
    });
    mesh.name = 'harbour-plants';
    mesh.layers.set(T);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    s.group.add(mesh);
    plantMeshes.push(mesh);
  }

  const wearRand = seededRandom(4471);
  const wearNow = [];
  const wearThen = [];
  {
    const at = (lo, hi) => lo + (hi - lo) * wearRand();
    const scatter = (list, x0, z0, x1, z1, y, count, kinds, size = [0.9, 2.3]) => {
      for (let i = 0; i < count; i++) {
        const w = at(size[0], size[1]);
        const half = w * 0.71; // any turn stays on the patch
        list.push({ kind: kinds[Math.floor(wearRand() * kinds.length)], w, h: w, turn: wearRand() * 6.28, x: X(at(x0 + half, x1 - half)), y: y + 0.012, z: at(z0 + half, z1 - half) });
      }
    };
    const GRIME = ['oil', 'oil', 'scuff', 'scuff', 'scorch'];
    scatter(wearNow, 0.4, -12, 13.6, 12, 0, 13, GRIME);
    scatter(wearNow, 19.4, -12, 35.8, 12, 0, 14, GRIME);
    scatter(wearNow, 36.8, -12, 44.6, 12, 0, 9, GRIME);
    scatter(wearNow, 56, -4.6, 62.2, 0.6, 0, 4, GRIME);
    scatter(wearNow, 65.4, -12, 73.8, 12, 0, 10, GRIME);
    scatter(wearNow, 74.8, -12, 83.6, 12, 0, 9, GRIME);
    scatter(wearNow, 91.4, -12, 99.8, 12, 0, 9, GRIME);
    scatter(wearNow, 100.8, -12, 105.6, 12, 0, 6, GRIME);
    scatter(wearNow, 106, -13, 126, -7.6, 0, 8, GRIME);
    scatter(wearNow, 106, 7.6, 126, 13, 0, 8, GRIME);
    scatter(wearNow, 126.6, -12, 132.8, 12, 0, 6, GRIME);
    scatter(wearNow, 107, -6, 125.6, 3.8, DOCK_Y, 14, ['oil', 'oil', 'scuff']);
    wearNow.push({ kind: 'scorch', x: X(122), y: 0.014, z: -11.6, w: 2.8, h: 2.8, turn: 0.7 });
    wearNow.push({ kind: 'scorch', x: RAIL_CRATE.x, y: 0.014, z: RAIL_CRATE.z + 0.5, w: 2.6, h: 2.6, turn: 1.9 });
    // Rust and mineral runs down the sea wall from the pipe brackets, and down the gate walls.
    for (let x = 1.4; x < 132; x += 2.3) {
      if (wearRand() < 0.25 || Math.abs(x - 122) < 2.8) continue;
      const h = at(2.6, 4.2);
      wearNow.push({ kind: 'rust', x: X(x), y: 4.8 - h / 2, z: -HALF + 0.03, w: at(1.1, 2.0), h, wall: [0, 1] });
    }
    for (const d of [DOORS.docks, DOORS.lock, DOORS.sluice]) {
      for (let z = -12.6; z < 13; z += 2.2) {
        if (Math.abs(z) < 2.6) continue;
        const h = at(2.4, 4.6);
        wearNow.push({ kind: 'rust', x: d.x - 0.325, y: 5.2 - h / 2, z, w: at(1.0, 1.9), h, wall: [-1, 0] });
      }
    }
    for (let z = -12; z < 13; z += 2.4) wearNow.push({ kind: 'rust', x: LEVEL_END - 0.02, y: 7.2, z, w: at(1.2, 2.2), h: at(3, 5), wall: [-1, 0] });
    // 2411 is a working quay: barrows, boots and fish boxes.
    for (const [x0, x1, n] of [[1, 23, 9], [29.6, 35.4, 3], [37, 44.6, 4], [65.4, 73.6, 4], [75, 99, 9], [101, 105.6, 3], [127, 132, 3]]) scatter(wearThen, x0, -9, x1, 9, 0, n, ['scuff', 'scuff', 'oil'], [0.9, 1.8]);
    scatter(wearThen, 107, -6, 125.6, 3.8, DOCK_Y, 9, ['oil', 'scuff'], [1.0, 2.4]);
  }
  wearNow.push(...industry.marks);
  const wear = createWear([[T, wearThen], [N, wearNow]], wearRand);
  root.add(...wear.meshes);

  // --- Water: the open harbour and every opening cut into the quays, one draw call per era ---------------
  const EAST_WEST = [1, 1, 1, 0]; // walls on the west, east and north; the south side is open sea
  const patch = (a, foam = EAST_WEST) => ({ minX: a.minX, maxX: a.maxX, minZ: a.minZ, maxZ: a.maxZ, foam });
  const sea = { minX: X(-150), maxX: X(290), minZ: HALF, maxZ: 190, foam: [0, 0, 1, 0] };
  const fogNow = { fogColor: HORIZON_NOW, fogDensity: 0.0095 };
  const seaNow = createWater({
    layer: N, look: 'now', y: SEA_Y, timeUniform: time, flashUniform: flash, ...fogNow,
    patches: [sea, patch(BREACH), patch(BASIN), patch(CHANNEL, [1, 1, 1, 1])],
  });
  // Behind the 2411 parapet the harbour is open to the east as well.
  const seaThen = createWater({
    layer: T, look: 'then', y: SEA_Y, timeUniform: time, flashUniform: { value: 0 }, fogColor: HORIZON_THEN, fogDensity: 0.0032,
    patches: [sea, patch(SLIP), patch(BASIN), { minX: LEVEL_END + 0.7, maxX: X(290), minZ: -190, maxZ: HALF, foam: [1, 0, 0, 0] }, { minX: X(119), maxX: LEVEL_END + 0.7, minZ: -190, maxZ: -HALF - 0.8, foam: [0, 0, 0, 1] }],
  });
  const dockWater = createWater({ layer: N, look: 'now', y: DOCK_FULL_Y, timeUniform: time, flashUniform: flash, ...fogNow, patches: [patch(DOCK, [1, 1, 1, 1])] });
  dockWater.uniforms.uChop.value = 0.34; // sheltered
  // One sun in 2411 for sky, shadows and glitter; a darker deck for the 2650 water to mirror.
  seaThen.uniforms.uSunDir.value.set(...HARBOUR_SUN).normalize();
  for (const w of [seaNow, dockWater]) for (const u of ['uSkyLow', 'uSkyHigh']) w.uniforms[u].value.multiplyScalar(0.7);
  const waters = [seaNow, seaThen, dockWater];
  root.add(...waters.map((w) => w.mesh));
  /** The six lamps nearest the camera are the ones the water mirrors. */
  function placeReflections(x) {
    const near = LAMPS_NOW.map((l) => [Math.abs(X(l[0]) - x), l]).sort((a, b) => a[0] - b[0]);
    for (const w of [seaNow, dockWater]) {
      w.uniforms.uLamp.value.forEach((v, i) => {
        const [lx, y, z, warm] = near[i][1];
        v.set(X(lx), y, z, warm ? 1.5 : 1.0);
        if (warm) w.uniforms.uLampColor.value[i].set(1.5, 0.62, 0.14);
        else w.uniforms.uLampColor.value[i].set(0.5, 0.86, 1.1);
      });
    }
  }
  placeReflections(SPAWNS.lift.x);

  const bed = audio ? createStormAudioBed(audio) : null;
  const weather = createWeather({ layerThen: T, layerNow: N, horizon: HORIZON_NOW, timeUniform: time, flash, rand, settings, onThunder: (delay) => bed?.thunder(delay) });
  root.add(...weather.meshes);

  // --- Light through things ------------------------------------------------------------------------------
  // Sun through the 2411 concourse glass and past the crane, along the key light: +X and +Z, down.
  const sunShafts = [];
  const SUN = HARBOUR_SUN.map((v) => -v);
  function sunShaft(x, z, top, floor, width, gain = 0.05) {
    const k = (top - floor - 0.05) / -SUN[1];
    sunShafts.push({ top: [X(x), top, z], bottom: [X(x) + SUN[0] * k, floor + 0.05, z + SUN[2] * k], width, color: '#ffdc9e', gain, across: [0.55, -0.85] });
  }
  for (let x = 1; x < 30; x += 3.8) sunShaft(x, -19.4 + (x % 3), 7.8, 0, 1.8);
  for (const [x, z] of [[44, 2.6], [48, 1.0], [51.5, 3.6]]) sunShaft(x, z, 11.5, SEA_Y, 1.7, 0.034);
  for (const [x, z] of [[84, -14.2], [88, -14.2], [92, -14.2]]) sunShaft(x, z, 7.4, 0, 1.6, 0.034);
  for (const [x, z] of [[106, -10], [110.5, -11], [115, -10.4]]) sunShaft(x, z, 7.6, DOCK_Y, 2.2, 0.036);
  const cones = [];
  for (const [x, y, z, warm] of LAMPS_NOW) {
    const lean = warm ? 0 : z > 0 ? -5 : 5; // floods throw inwards
    for (const across of [[1, 0], [0, 1], [0.7, 0.7]]) cones.push({ top: [X(x) - 0.1, y, z], bottom: [X(x) - 0.1, 0.1, z + lean], width: 0.6, spread: warm ? 4.4 : 6, color: warm ? '#ff9440' : '#8cc8ec', gain: warm ? 0.075 : 0.045, across });
  }
  const shaftsThen = createLightShafts(sunShafts, T);
  const shaftsNow = createLightShafts([...cones, ...industry.shafts], N);
  // Lamplight on floors and walls, 2650 only. A pool on the ground is cut to the floors it lies on, so none
  // hangs in the air over a breach.
  const floorsNow = FLOORS.filter((f) => f.timeline === 1);
  const pools = createLightPools(industry.pools.map((p) => (p.n[1] ? { ...p, clip: floorsNow.filter((f) => Math.abs(f.y - p.at[1]) < 0.05) } : p)), N);
  const box = (x0, x1, y0, y1, count, color, gain, size) => ({ min: [X(x0), y0, -12], max: [X(x1), y1, 12], count, color, gain, size });
  const motesThen = createMotes([box(0, 36, 0.4, 5, 170, '#ffe6b0', 0.75, 0.026), box(36, 74, -1, 6, 170, '#ffe6b0', 0.75, 0.026), box(74, 100, 0.4, 5, 130, '#ffe6b0', 0.75, 0.026), box(100, 133, -4, 5, 170, '#ffe6b0', 0.75, 0.026)], T, rand);
  root.add(shaftsThen, shaftsNow, motesThen, pools.mesh);

  const falls = createWaterfalls([
    // Outfalls through the sea wall, and the lock gates leaking at every seam.
    { x: X(16.6), z: -13.7, top: 3.4, bottom: SEA_Y, width: 1.8 },
    { x: X(49), z: -13.7, top: 3.2, bottom: SEA_Y, width: 2.0 },
    { x: X(61.6), z: -13.7, top: 3.2, bottom: SEA_Y, width: 1.5 },
    { x: X(87.5), z: -4.6, top: 0.4, bottom: SEA_Y, width: 5.4, gain: 0.8 },
    { x: X(87.5), z: 4.6, top: 0.4, bottom: SEA_Y, width: 5.0, gain: 0.7 },
    // Into the dock. Under water until it drains; then what is left in the walls comes out.
    { x: X(108.6), z: 6.5, top: -0.9, bottom: DOCK_Y, width: 2.0 },
    { x: X(121.6), z: 6.5, top: -0.9, bottom: DOCK_Y, width: 2.8 },
    { x: X(113.4), z: -6.5, top: -0.9, bottom: DOCK_Y, width: 2.4 },
    { x: X(122.4), z: -6.5, top: -0.9, bottom: DOCK_Y, width: 2.0 },
    { x: X(106.3), z: -3.4, top: -0.9, bottom: DOCK_Y, width: 2.6, turn: Math.PI / 2 },
  ], N);
  falls.mesh.name = 'harbour-waterfalls';
  root.add(falls.mesh);

  const high = quality !== 'Low';
  const spray = (x, y, z, length, size, opacity, spread = 2.0, dir = [0.35, 0.7, 0.25]) => ({ x: X(x), y, z, dir, length, size, spread, rate: 0.17, opacity, color: '#8b9ba2' });
  const mist = createSteamSystem({
    layer: N,
    high,
    jets: [
      spray(16.6, SEA_Y + 0.3, -12.4, 3.4, 1.2, 0.2), spray(16.4, SEA_Y + 0.2, 4, 3.6, 1.4, 0.15, 3.4), spray(8, SEA_Y, 15.4, 3.4, 1.4, 0.16, 5), spray(28, SEA_Y, 15.4, 3.4, 1.4, 0.16, 5),
      spray(49, SEA_Y + 0.3, -12.4, 3.4, 1.3, 0.2), spray(55, SEA_Y + 0.2, 3, 4.0, 1.7, 0.15, 6), spray(62, SEA_Y + 0.3, -11.8, 3.2, 1.2, 0.18), spray(54, SEA_Y, 13, 3.6, 1.5, 0.15, 5),
      spray(87.5, SEA_Y + 0.4, -3.4, 3.2, 1.2, 0.2, 2.6), spray(87.5, SEA_Y + 0.4, 3.4, 3.2, 1.2, 0.18, 2.6), spray(80, SEA_Y, 15.4, 3.4, 1.4, 0.15, 5),
      spray(116, DOCK_Y + 0.4, 0, 3.4, 1.6, 0.13, 7), spray(120, SEA_Y, 15.4, 3.4, 1.4, 0.15, 5),
      { x: X(40), y: 4.9, z: -13.2, dir: [0.2, -0.4, 1], length: 2.6, size: 0.3, rate: 0.7, opacity: 0.22 },
      { x: X(97), y: 4.9, z: -13.2, dir: [-0.3, -0.3, 1], length: 2.6, size: 0.3, rate: 0.7, opacity: 0.22 },
    ],
  });
  // The drain: the dock boils along both walls while the water goes.
  const surge = createSteamSystem({
    layer: N,
    high,
    jets: [
      ...[-1, 1].flatMap((s) => [108, 112, 119, 124].map((x) => ({ x: X(x), y: -1.8, z: s * 5.4, dir: [0.1, 1, -s * 0.3], length: 4.2, size: 0.95, spread: 1.6, rate: 0.9, opacity: 0.32, color: '#a9b8bd' }))),
      { x: SLUICE_X, y: -2.6, z: -5.6, dir: [0, 0.7, 0.8], length: 5.4, size: 1.2, spread: 1.0, rate: 1.1, opacity: 0.4, color: '#b4c2c6' },
      { x: X(125), y: -2.4, z: 0, dir: [-0.7, 0.8, 0], length: 3.8, size: 0.9, spread: 1.4, rate: 0.9, opacity: 0.3, color: '#a9b8bd' },
    ],
  });
  surge.setStrength(0);
  root.add(mist.object, surge.object);

  // =================================================================================================
  // State
  // =================================================================================================
  let drain = 0; // 0 full .. 1 dry
  let drainTarget = 0;
  let gateK = 0;
  let wheelTurn = 0;
  let wheelTarget = 0;
  let low = false;
  let gearTurn = 0;
  let shown = false;
  let bedClock = 0;
  const cam = new THREE.Vector3().copy(SPAWNS.lift);

  const isDrained = () => drain > 0.94;
  /** Puts the dock floor into the 2650 collision world, or takes it out again. */
  function syncDrained() {
    if (isDrained() === Boolean(drainedNow)) return;
    if (drainedNow) for (const b of drainedNow) now.removeBox(b);
    drainedNow = drainedNow ? null : drainedBoxes.map((add) => add());
  }
  function poseDrain() {
    const k = drain * drain * (3 - 2 * drain);
    dockWater.mesh.position.y = DOCK_FULL_Y + (DOCK_EMPTY_Y - DOCK_FULL_Y) * k;
    dockWater.mesh.visible = drain < 0.999;
    const churn = drainTarget > 0 ? Math.sin(Math.min(1, drain) * Math.PI) : 0;
    dockWater.setTurbulence(churn * 0.75);
    dockWater.uniforms.uChop.value = 0.34 + churn * 0.9;
    surge.setStrength(churn * 1.3);
  }
  function poseSluice() {
    for (const g of gates) g.position.y = DOCK_Y + gateK * 1.9;
    wheels[0].rotation.y = wheelTurn;
    wheels[1].rotation.y = 0.4 + Math.min(wheelTurn, Math.PI * 3) * 0.29;
  }

  function poseGears() {
    for (const { g, ratio } of gears) g.rotation.x = gearTurn * ratio;
  }
  /** Beacon lamps and their red pools, on the clock the pooled hazard lights use (render/lighting.js). */
  function poseHazard(hazard) {
    palette.own.beaconRed.emissiveIntensity = 0.25 + 7 * hazard;
    pools.update(time.value, hazard);
  }

  function setQuality(tier) {
    low = tier === 'Low';
    for (const o of [shaftsThen, shaftsNow]) o.visible = !low;
    motesThen.geometry.setDrawRange(0, low ? 160 : Infinity);
    for (const s of [mist, surge]) s.setDetail(!low);
    for (const w of waters) w.setDetail(!low);
    weather.setDetail(!low);
  }
  setQuality(quality);
  poseDrain();
  poseSluice();
  poseGears();
  poseHazard(getHazard());

  function tick(dt) {
    if (dt <= 0) return;
    time.value += dt;
    const t = time.value;
    const storm = getTimeline() === 1;
    palette.syncTextures();
    for (const d of Object.values(doors)) {
      const target = d.open ? 1 : 0;
      if (d.k === target) continue;
      d.k = target > d.k ? Math.min(1, d.k + dt * 3.6) : Math.max(0, d.k - dt * 3.6);
      poseDoor(d);
    }
    if (drain !== drainTarget) {
      drain = Math.min(1, drain + dt / DRAIN_SECONDS); // it only ever goes down; a reset is immediate
      poseDrain();
      syncDrained();
    }
    wheelTurn += (wheelTarget - wheelTurn) * Math.min(1, dt * 1.7);
    gateK += ((wheelTarget > 0 ? 1 : 0) - gateK) * Math.min(1, dt * 1.2);
    poseSluice();
    palette.own.alarmGlow.emissiveIntensity = 0.3 + (doors.pump.open || (drainTarget > 0 && drain < 1) ? 4 * (0.5 + 0.5 * Math.sin(t * 7.5)) : 0);
    mats.coilGlow.emissiveIntensity = 1.1 + 0.5 * Math.sin(t * 2.4);
    poseHazard(getHazard());
    const geared = doors.bulkhead.open ? Math.PI * 2.4 : 0;
    if (Math.abs(geared - gearTurn) > 1e-3) {
      gearTurn += (geared - gearTurn) * Math.min(1, dt * 1.6);
      poseGears();
    }
    const under = cam.y < -0.6 && cam.x > TUNNEL.minX;
    const wind = weather.update(dt, cam, { storm, sheltered: under });
    mist.update(t);
    surge.update(t);
    falls.update(t, 0.42 + 0.5 * Math.sin(Math.min(1, drain) * Math.PI));
    for (const m of [shaftsThen, shaftsNow, motesThen]) m.material.uniforms.uTime.value = t;
    bedClock -= dt;
    if (bed && bedClock <= 0) {
      bedClock = 0.25;
      const level = stormLevels(0.8, wind);
      bed.set(storm ? level.rain : 0, level.wind * (storm ? 1.2 : 0.35), 220 + wind * 200, { place: under ? 'window' : 'outdoor', city: false });
    }
  }

  /** Draws the section the camera is in and its neighbours; the skyline is always there. */
  let warming = false;
  let here = -1;
  function updateView(cameraPos) {
    cam.copy(cameraPos);
    weather.meshes[0].position.copy(cameraPos);
    const at = sectionFor(cameraPos.x);
    if (at !== here) {
      here = at;
      placeReflections(cameraPos.x);
    }
    sections.forEach((s, i) => (s.group.visible = warming || Math.abs(i - at) <= 1));
  }

  // Soft effects and the sky must stay out of the ambient occlusion depth pass.
  const softFx = [shaftsThen, shaftsNow, motesThen, pools.mesh, mist.object, surge.object, falls.mesh, ...weather.meshes];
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
    id: 'harbour',
    root,
    collision: { then, now },
    bounds: { minX: X(-0.6), maxX: LEVEL_END, minZ: -18.6, maxZ: HALF, lidY: 24 },
    spawn: SPAWNS.lift,
    denialSpots: [
      { id: 'quay-breach', x: X(16.5), y: 0, z: 0, description: 'Ferry promenade in THEN, open breach in NOW' },
      { id: 'ferry-slip', x: X(26.5), y: 0, z: 0, description: 'Concrete quay in NOW, open slip in THEN' },
      { id: 'dry-dock', x: X(110), y: DOCK_Y, z: 0, description: 'Dry dock floor in THEN, flooded in NOW until the sluice is opened' },
    ],
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: FOG_VOLUMES,
    fogLook: HARBOUR_FOG_LOOK,
    postLook: HARBOUR_POST_LOOK,
    mistFloorFor,
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: { mergedMeshCount: meshCount, plants: plantCount, thenBoxCount: then.boxes.length, nowBoxCount: now.boxes.length },
    setQuality,
    updateView,
    setVisible(visible) {
      shown = Boolean(visible);
      root.visible = shown;
      if (!shown) {
        flash.value = 0;
        bed?.set(0, 0, 220, { place: 'none', city: false });
      }
    },
    /** Warmup: every section and hidden system on for one frame, so its programs compile behind the loading card. */
    setWarmupVisible(visible) {
      warming = visible;
      if (visible) updateView(SPAWNS.lift);
      crate.visible = true;
      pools.mesh.visible = true;
      for (const o of [shaftsThen, shaftsNow]) o.visible = visible || !low; // a later change of quality compiles nothing
      surge.setStrength(visible ? 1 : 0);
    },
    setDoorOpen,
    isDoorOpen: (id) => Boolean(doors[id]?.open),
    setCacheUsed(id, used) {
      if (cacheLamps[id]) cacheLamps[id].visible = !used;
    },
    /** The rifle in Recovery's case, or an empty case. */
    setRailCrate(full) {
      crate.visible = Boolean(full);
    },
    /** Interlock lamps on the desk and over the sluice gate: red, then green. */
    setLockReleased(on) {
      const m = palette.own.lockLamp;
      m.color.set(on ? '#0d4a2a' : '#4a120a');
      m.emissive.set(on ? '#22e07a' : '#ff2210');
    },
    turnWheel(open, { immediate = false } = {}) {
      wheelTarget = open ? Math.PI * 3 : 0;
      if (immediate) {
        wheelTurn = wheelTarget;
        gateK = open ? 1 : 0;
        poseSluice();
      }
    },
    /** Lets the 2650 dock out through the sluice, or fills it again (only ever at once). */
    setDrain(open, { immediate = false } = {}) {
      drainTarget = open ? 1 : 0;
      if (immediate || !open) {
        drain = drainTarget;
        poseDrain();
        syncDrained();
      }
    },
    get drain() {
      return drain;
    },
    get drained() {
      return isDrained();
    },
    tick,
    dispose() {
      scene.remove(root);
      for (const o of owned) o.dispose();
      for (const m of [shaftsThen, shaftsNow, motesThen]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      for (const m of plantMeshes) m.dispose();
      pools.dispose();
      rifle.dispose();
      wear.dispose();
      falls.dispose();
      weather.dispose();
      for (const o of [...waters, mist, surge]) o.dispose();
      palette.dispose();
    },
  };
}
