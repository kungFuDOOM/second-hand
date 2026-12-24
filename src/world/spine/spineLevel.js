/**
 * Level 3, THE SPINE: geometry for both eras (see layout.js for the plan). Returns the same shape as
 * buildScrubberLevel, so player, shift, enemies and the debug hook do not care which level they are in.
 * Static pieces are merged per material, era and section; only the sections next to the camera are drawn.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { createFoliageClusterGeometry, LAYER_NOW, LAYER_THEN } from '../levelMerrow.js';
import { buildLiftShaft } from '../../cinematics/liftShaft.js';
import { createSteamSystem } from '../../fx/steam.js';
import { createLightShafts, createMotes } from '../scrubber/ambience.js';
import { createWear } from '../scrubber/wear.js';
import { seededRandom, signTexture } from '../scrubber/scrubberLevel.js';
import { createSpineMaterials } from './materials.js';
import { createWaterfalls } from './waterfall.js';
import {
  ARMOR, ATRIUM, BASIN, BASIN_WATER_Y, CACHES, COVER, COVER_POINTS, CROWN, CROWN_GAP, CROWN_SHAFT, CROWN_Y, DECK_Y, DOORS, DOOR_H,
  DOOR_HALF, FLOORS, FOG_VOLUMES, LIFT, MANIFOLD, MANIFOLD_CORE, MEZZ_Y, ORIGIN_X, OVERRIDE, SHAFT, SLUICE, SLUICE_GAP,
  SPAWNS, SPILLWAY, STAIRS, SUMP_WATER_Y, mistFloorFor, sectionFor, stairSteps,
} from './layout.js';

const N = LAYER_NOW;
const T = LAYER_THEN;
const BOTH = [T, N];
const RAIL_H = 1.3; // higher than a jump
const NO_SHADOW = { castShadow: false };
const FLAT = { castShadow: false, receiveShadow: true };
const GHOST = { castShadow: false, receiveShadow: false };
const X = (x) => ORIGIN_X + x;
const EXCHANGE = { bg: '#1c2c46', fg: '#f4e8cc', accent: '#d9b56c', serif: true, glow: 0.14 };
const SHAFT_X = X(44);

export function buildSpineLevel({ scene, kit, quality = 'High' }) {
  const root = new THREE.Group();
  root.name = 'level-spine';
  const then = new CollisionWorld('spine-then');
  const now = new CollisionWorld('spine-now');
  const worldOf = (layer) => (layer === T ? then : now);
  const layerOf = (timeline) => (timeline === 1 ? N : T);
  const time = { value: 0 };
  const palette = createSpineMaterials(kit.materials, time);
  const mats = { ...kit.materials, ...palette.own };
  const rand = seededRandom(26500124);
  const owned = []; // geometries, materials and textures to dispose

  const newBatcher = () => {
    const b = kit.createBatcher();
    b.materials = mats;
    return b;
  };
  // One batch per section, so what is far behind or ahead costs nothing.
  const sections = [0, 1, 2, 3].map((i) => {
    const group = new THREE.Group();
    group.name = `spine-section-${i}`;
    root.add(group);
    return { group, batcher: newBatcher(), foliage: [] };
  });
  const outside = { group: new THREE.Group(), batcher: newBatcher() };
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
  const col = (layer, x0, y0, z0, x1, y1, z1, id, tag = 'wall', extra = {}) =>
    worldOf(layer).addBox(x0, y0, z0, x1, y1, z1, { id: `l3-${id}`, tag, ...extra });
  function solid(layer, mat, x0, y0, z0, x1, y1, z1, id, tag = 'wall', opts = {}) {
    vis(layer, mat, x0, y0, z0, x1, y1, z1, opts);
    return col(layer, x0, y0, z0, x1, y1, z1, id, tag);
  }
  const cyl = (layer, mat, x, y, z, r0, r1, h, seg = 12, opts = {}) => batcher.addCylinder(layer, mat, x, y, z, r0, r1, h, seg, opts);
  const pipeX = (layer, mat, x0, x1, y, z, r, opts = {}) => cyl(layer, mat, (x0 + x1) / 2, y, z, r, r, x1 - x0, 14, { rot: [0, 0, Math.PI / 2], ...opts });
  const pipeZ = (layer, mat, z0, z1, x, y, r, opts = {}) => cyl(layer, mat, x, y, (z0 + z1) / 2, r, r, z1 - z0, 14, { rot: [Math.PI / 2, 0, 0], ...opts });
  /** A bar between two points in a plane of constant z (or x). */
  function bar(layer, mat, a, b, size, opts = NO_SHADOW) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const flat = Math.hypot(d[0], d[2]);
    const len = Math.hypot(flat, d[1]);
    batcher.addBox(layer, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, len, size, size, {
      rot: [0, Math.atan2(-d[2], d[0]), Math.atan2(d[1], flat)], ...opts,
    });
  }

  /** Railing along X or Z with a collider a body cannot jump and a bullet ignores. */
  function rail(timeline, x0, z0, x1, z1, y, id) {
    const layer = layerOf(timeline);
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const len = alongX ? x1 - x0 : z1 - z0;
    if (len < 0.2) return;
    const [top, mid, post] = layer === T ? ['warmWood', 'scaffoldTube', 'scaffoldTube'] : ['safetyYellow', 'pipeDark', 'pipeDark'];
    const strip = (mat, y0, y1, half) =>
      alongX ? vis(layer, mat, x0, y + y0, z0 - half, x1, y + y1, z0 + half, NO_SHADOW) : vis(layer, mat, x0 - half, y + y0, z0, x0 + half, y + y1, z1, NO_SHADOW);
    strip(top, 1.0, 1.1, 0.045);
    strip(mid, 0.52, 0.57, 0.025);
    strip(layer === T ? 'warmWood' : mid, 0.0, 0.15, 0.025);
    const posts = Math.max(1, Math.round(len / 1.8));
    for (let i = 0; i <= posts; i++) {
      const px = alongX ? x0 + (len * i) / posts : x0;
      const pz = alongX ? z0 : z0 + (len * i) / posts;
      vis(layer, post, px - 0.035, y, pz - 0.035, px + 0.035, y + 1.08, pz + 0.035, NO_SHADOW);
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

  // Autumn: greens with some gold and copper in them. Kept dark enough to hold up against the sky.
  const LEAVES = ['#6f9440', '#54803a', '#86943c', '#b08a34', '#a9632c'].map((c) => new THREE.Color(c));
  const leaf = (x, y, z, s, tilt = 0.5) =>
    sec.foliage.push({ x, y, z, s, sy: s * (0.8 + rand() * 0.5), ry: rand() * 6.28, tilt: (rand() - 0.5) * tilt, color: LEAVES[Math.floor(rand() * rand() * LEAVES.length)] });
  function tree(x, y, z, h = 3.2) {
    cyl(T, 'paleStone', x, y + 0.35, z, 0.7, 0.58, 0.7, 14);
    cyl(T, 'moss', x, y + 0.69, z, 0.6, 0.6, 0.06, 12, NO_SHADOW);
    cyl(T, 'treeBark', x, y + h / 2 + 0.4, z, 0.06, 0.11, h, 7);
    for (let i = 0; i < 18; i++) {
      const a = rand() * 6.28;
      const r = rand() * 0.95;
      leaf(x + Math.cos(a) * r, y + h + rand() * 1.2 - r * 0.4, z + Math.sin(a) * r, 0.8 + rand() * 0.5);
    }
    col(T, x - 0.55, y, z - 0.55, x + 0.55, y + 0.8, z + 0.55, `tree-${x}-${z}`, 'cover');
  }

  // =================================================================================================
  // Floors, stairs and low cover, straight from the plan
  // =================================================================================================
  const GROUND = new Set(['concrete', 'pier', 'stone']);
  for (const f of FLOORS) {
    section(sectionFor((f.minX + f.maxX) / 2));
    const layer = layerOf(f.timeline);
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y } = f;
    if (GROUND.has(f.kind)) {
      // Thick, so nobody ends up under a deck. The exchange's glass floor is thin: the hall below shows.
      const deep = f.id === 'spill-floor' ? 0.5 : 7;
      col(layer, x0, y - deep, z0, x1, y, z1, f.id, 'floor');
      if (f.id === 'spill-floor') continue; // drawn with the arena
      const mat = layer === N ? 'wetConcrete' : 'paleStone';
      vis(layer, mat, x0, y - 0.4, z0, x1, y, z1, { ...FLAT, castShadow: f.kind === 'pier', boxUvScale: layer === N ? 0.3 : 0.5 });
      vis(layer, layer === N ? 'nowConcreteDark' : 'sandstone', x0 + 0.06, y - deep, z0 + 0.06, x1 - 0.06, y - 0.4, z1 - 0.06, { ...FLAT, boxUvScale: 0.3 });
      continue;
    }
    const alongX = x1 - x0 >= z1 - z0;
    col(layer, x0, y - 0.18, z0, x1, y, z1, f.id, 'floor');
    if (f.kind === 'plank') {
      // Scaffold boards along the walk on tube ledgers.
      const wide = alongX ? z1 - z0 : x1 - x0;
      const boards = Math.round(wide / 0.32);
      for (let i = 0; i < boards; i++) {
        const a = (i * wide) / boards + 0.012;
        const b = ((i + 1) * wide) / boards - 0.012;
        const drop = rand() * 0.012;
        const [e0, e1] = [rand() * 0.14, rand() * 0.14];
        if (alongX) vis(layer, 'warmWood', x0 - e0, y - 0.06 - drop, z0 + a, x1 + e1, y - drop, z0 + b, { boxUvScale: 0.6 });
        else vis(layer, 'warmWood', x0 + a, y - 0.06 - drop, z0 - e0, x0 + b, y - drop, z1 + e1, { boxUvScale: 0.6 });
      }
      const n = Math.max(1, Math.round((x1 - x0) / 2.4));
      for (let i = 0; i <= n; i++) {
        const x = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / n;
        vis(layer, 'scaffoldTube', x - 0.035, y - 0.16, z0 - 0.1, x + 0.035, y - 0.08, z1 + 0.1, NO_SHADOW);
        for (const z of [z0 - 0.06, z1 + 0.06]) cyl(layer, 'scaffoldTube', x, y / 2, z, 0.035, 0.035, y, 7, { castShadow: true });
        if (i < n) {
          const nx = x + (x1 - x0 - 0.1) / n;
          bar(layer, 'scaffoldTube', [x, Math.max(0.1, y - 3), z0 - 0.09], [nx, y - 0.2, z0 - 0.09], 0.05);
        }
      }
    } else {
      const grate = f.kind === 'grate';
      vis(layer, grate ? 'grate' : 'paleStone', x0, y - 0.1, z0, x1, y, z1, { boxUvScale: 0.5 });
      const edge = grate ? 'pipeDark' : 'girder';
      const d = grate ? 0.34 : 0.5;
      for (const [a, b] of [[z0, z0 + 0.14], [z1 - 0.14, z1]]) vis(layer, edge, x0, y - d, a, x1, y - 0.1, b);
      for (const [a, b] of [[x0, x0 + 0.14], [x1 - 0.14, x1]]) vis(layer, edge, a, y - d, z0, b, y - 0.1, z1);
      // Joists underneath, and hazard paint on the lip of a 2650 gantry.
      const span = alongX ? x1 - x0 : z1 - z0;
      for (let s = 1.2; s < span; s += 1.2) {
        if (alongX) vis(layer, edge, x0 + s - 0.04, y - 0.26, z0, x0 + s + 0.04, y - 0.1, z1, NO_SHADOW);
        else vis(layer, edge, x0, y - 0.26, z0 + s - 0.04, x1, y - 0.1, z0 + s + 0.04, NO_SHADOW);
      }
    }
  }
  for (const s of STAIRS) {
    section(sectionFor(s.axis === 'x' ? (s.from + s.to) / 2 : (s.lo + s.hi) / 2));
    const layer = layerOf(s.timeline);
    const [tread, string] = s.kind === 'plank' ? ['warmWood', 'warmWood'] : s.kind === 'grate' ? ['grate', 'pipeDark'] : ['paleStone', 'girder'];
    stairSteps(s).forEach((b, i) => {
      const top = b.y;
      col(layer, b.minX, top - 0.36, b.minZ, b.maxX, top, b.maxZ, `${s.id}-${i}`, 'floor');
      vis(layer, tread, b.minX, top - 0.07, b.minZ, b.maxX, top, b.maxZ, { boxUvScale: 0.6 });
      if (s.kind === 'grate') vis(layer, 'safetyYellow', b.minX, top - 0.05, b.minZ, b.maxX, top + 0.004, b.minZ + (s.axis === 'z' ? 0.05 : 0), NO_SHADOW);
    });
    for (const side of [s.lo + 0.05, s.hi - 0.05]) {
      const at = (along, y) => (s.axis === 'x' ? [along, y, side] : [side, y, along]);
      bar(layer, string, at(s.from, s.y0 - 0.06), at(s.to, s.y1 - 0.06), 0.24, {});
      bar(layer, layer === T ? 'warmWood' : 'safetyYellow', at(s.from, s.y0 + 1.1), at(s.to, s.y1 + 1.1), 0.08);
      for (const k of [0.02, 0.34, 0.66, 0.98]) {
        const [px, py, pz] = at(s.from + (s.to - s.from) * k, s.y0 + (s.y1 - s.y0) * k);
        vis(layer, layer === T ? 'scaffoldTube' : 'pipeDark', px - 0.03, py - 0.1, pz - 0.03, px + 0.03, py + 1.1, pz + 0.03, NO_SHADOW);
      }
    }
  }
  /** Rails up the open side of a stair, in one box per tread. */
  const stairRail = (id, at) => {
    const s = STAIRS.find((x) => x.id === id);
    stairSteps(s).forEach((b, i) => {
      if (s.axis === 'x') col(layerOf(s.timeline), b.minX, b.y, at - 0.05, b.maxX, b.y + RAIL_H, at + 0.05, `${id}-rail-${i}`, 'bound', { seeThrough: true });
      else col(layerOf(s.timeline), at - 0.05, b.y, b.minZ, at + 0.05, b.y + RAIL_H, b.maxZ, `${id}-rail-${i}`, 'bound', { seeThrough: true });
    });
  };
  for (const c of COVER) {
    section(sectionFor(c.minX));
    const layer = layerOf(c.timeline);
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y, h } = c;
    col(layer, x0, y, z0, x1, y + h + (c.kind === 'planter' ? 0.1 : 0), z1, `cov-${c.id}`, 'cover');
    if (c.kind === 'barrier') {
      vis(N, 'nowConcrete', x0, y, z0, x1, y + h - 0.1, z1, { bevel: 0.05, boxUvScale: 0.4 });
      vis(N, 'pipeDark', x0 - 0.04, y + h - 0.12, z0 - 0.04, x1 + 0.04, y + h, z1 + 0.04, NO_SHADOW);
      vis(N, 'safetyYellow', x0 - 0.015, y + 0.12, z0 + 0.1, x1 + 0.015, y + 0.32, z1 - 0.1, NO_SHADOW);
    } else if (c.kind === 'planter') {
      vis(T, 'sandstone', x0, y, z0, x1, y + h - 0.14, z1, { bevel: 0.04, boxUvScale: 0.5 });
      vis(T, 'brass', x0 - 0.03, y + h - 0.18, z0 - 0.03, x1 + 0.03, y + h - 0.08, z1 + 0.03, NO_SHADOW);
      vis(T, 'moss', x0 + 0.07, y + h - 0.12, z0 + 0.07, x1 - 0.07, y + h, z1 - 0.07, NO_SHADOW);
      const count = Math.round((x1 - x0) * (z1 - z0) * 4);
      for (let i = 0; i < count; i++) leaf(x0 + 0.2 + rand() * (x1 - x0 - 0.4), y + h + 0.1 + rand() * 0.14, z0 + 0.2 + rand() * (z1 - z0 - 0.4), 0.42 + rand() * 0.42);
    } else {
      // Building stock: stacked boards on bearers, strapped, with a sheet of something on top.
      for (const k of [0.15, 0.85]) vis(T, 'warmWood', x0 + 0.05, y, z0 + (z1 - z0) * k - 0.06, x1 - 0.05, y + 0.1, z0 + (z1 - z0) * k + 0.06);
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
  // Shells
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
  /** Cross wall between two rooms. Never a shadow caster: the sun and the 2650 key both come from the west. */
  function crossWall(x0, x1, halfZ, y0, y1, hole, id, framed = true) {
    for (const layer of BOTH) {
      const mat = layer === N ? 'nowConcrete' : 'paleStone';
      around(-halfZ, halfZ, y0, y1, hole, (a, b, c, d, k) => solid(layer, mat, x0, c, a, x1, d, b, `${id}-${k}-${layer}`, 'wall', { ...FLAT, boxUvScale: layer === N ? 0.26 : 0.4 }));
      if (!hole || !framed) continue;
      const frame = layer === N ? 'pipeDark' : 'girder';
      const { u0, u1, y0: h0, y1: h1 } = hole;
      vis(layer, frame, x0 - 0.12, h0, u0 - 0.26, x1 + 0.12, h1 + 0.26, u0);
      vis(layer, frame, x0 - 0.12, h0, u1, x1 + 0.12, h1 + 0.26, u1 + 0.26);
      vis(layer, frame, x0 - 0.12, h1, u0, x1 + 0.12, h1 + 0.26, u1);
      for (const x of [x0 - 0.15, x1 + 0.15]) vis(layer, layer === N ? 'signalGlow' : 'goldGlow', x - 0.04, h1 + 0.34, u0 + 0.5, x + 0.04, h1 + 0.44, u1 - 0.5, GHOST);
    }
  }
  /** Long side wall. 2650: ribbed concrete with pipes. 2411: a stone plinth, then curtain glass on red steel. */
  function sideWall(room, s, y0, id, { hole = null, pipes = true } = {}) {
    const { minX, maxX, halfZ, floorY, height } = room;
    const inner = s * halfZ;
    const lo = Math.min(inner, s * (halfZ + 0.6));
    const hi = Math.max(inner, s * (halfZ + 0.6));
    const face = (d) => [Math.min(inner, inner - s * d), Math.max(inner, inner - s * d)];
    around(minX - 0.6, maxX + 0.6, y0, height, hole, (a, b, c, d, k) => {
      solid(N, 'nowConcrete', a, c, lo, b, d, hi, `${id}-n${k}`, 'wall', { ...FLAT, boxUvScale: 0.22 });
      col(T, a, c, lo, b, d, hi, `${id}-t${k}`);
    });
    vis(T, 'paleStone', minX - 0.6, floorY - 0.4, lo, maxX + 0.6, floorY + 0.9, hi, { ...FLAT, boxUvScale: 0.5 });
    vis(T, 'brass', minX, floorY + 0.9, lo + 0.1, maxX, floorY + 0.97, hi - 0.1, NO_SHADOW);
    vis(T, 'glassPane', minX, floorY + 0.97, inner + s * 0.28, maxX, height, inner + s * 0.32, GHOST);
    if (y0 < floorY - 1 && room === ATRIUM) vis(T, 'sandstone', minX - 0.6, y0, lo, maxX + 0.6, floorY - 0.4, hi, FLAT);
    const bays = Math.round((maxX - minX) / 4);
    for (let i = 0; i <= bays; i++) {
      const x = minX + ((maxX - minX) * i) / bays;
      // An I beam: web and two flanges.
      const [f0, f1] = [inner + s * 0.05, inner + s * 0.6];
      vis(T, 'girder', x - 0.03, floorY, Math.min(f0, f1), x + 0.03, height + 0.1, Math.max(f0, f1));
      for (const f of [f0, f1]) vis(T, 'girder', x - 0.15, floorY, f - 0.03, x + 0.15, height + 0.1, f + 0.03);
      if (i < bays) {
        const half = (maxX - minX) / bays / 2;
        vis(T, 'creamSteel', x + half - 0.035, floorY + 0.95, inner + s * 0.24, x + half + 0.035, height, inner + s * 0.36, NO_SHADOW);
      }
      const inHole = hole && x > hole.u0 - 0.8 && x < hole.u1 + 0.8;
      if (!inHole && i > 0 && i < bays) {
        const [r0, r1] = face(0.42);
        vis(N, 'nowConcreteDark', x - 0.45, y0, r0, x + 0.45, height, r1, { boxUvScale: 0.3 });
        if (i % 2 === 1) {
          const [l0, l1] = face(0.62);
          vis(N, 'coldLedEmissive', x - 0.05, floorY + 3.0, l0, x + 0.05, floorY + 4.3, l1, GHOST);
          vis(N, 'pipeDark', x - 0.16, floorY + 2.9, face(0.58)[0], x + 0.16, floorY + 4.4, face(0.58)[1], NO_SHADOW);
        }
      }
    }
    for (let y = floorY + 4; y < height - 1; y += 3.6) vis(T, 'creamSteel', minX, y, inner + s * 0.2, maxX, y + 0.09, inner + s * 0.4, NO_SHADOW);
    if (pipes) {
      const px = hole ? [[minX, hole.u0 - 0.5], [hole.u1 + 0.5, maxX]] : [[minX, maxX]];
      for (const [a, b] of px) {
        pipeX(N, 'pipePaint', a, b, floorY + 5.4, inner - s * 0.75, 0.32);
        pipeX(N, 'rust', a, b, floorY + 6.2, inner - s * 0.62, 0.14, NO_SHADOW);
        for (let x = a + 1.5; x < b; x += 4) cyl(N, 'pipeDark', x, floorY + 5.4, inner - s * 0.75, 0.4, 0.4, 0.14, 14, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
      }
    }
    // Water line on the 2650 concrete: the Spine has been fuller than this.
    vis(N, 'nowConcreteDark', minX, y0, inner - s * 0.02 - 0.015, maxX, floorY + 1.5, inner - s * 0.02 + 0.015, FLAT);
  }
  /** 2650: a slab on beams. 2411: a pitched skylight on red rafters. */
  function roof(room, { ridge = 2.4 } = {}) {
    const { minX, maxX, halfZ, height } = room;
    solid(N, 'nowConcreteDark', minX - 0.6, height, -halfZ - 0.6, maxX + 0.6, height + 0.6, halfZ + 0.6, `roof-n-${minX}`, 'ceiling', { ...FLAT, boxUvScale: 0.24 });
    col(T, minX - 0.6, height + 0.2, -halfZ - 0.6, maxX + 0.6, height + 0.8, halfZ + 0.6, `roof-t-${minX}`, 'ceiling');
    const slope = Math.atan2(ridge, halfZ + 0.3);
    const len = Math.hypot(ridge, halfZ + 0.3);
    const cx = (minX + maxX) / 2;
    for (const s of [-1, 1]) {
      const z = (s * (halfZ + 0.3)) / 2;
      const y = height + ridge / 2 + 0.1;
      const rot = [s * slope, 0, 0];
      batcher.addBox(T, 'glassPane', cx, y + 0.12, z, maxX - minX, 0.03, len, { rot, ...GHOST });
      for (let x = minX + 0.1; x <= maxX; x += 4) {
        batcher.addBox(T, 'girder', x, y - 0.1, z, 0.16, 0.4, len, { rot });
        if (x + 2 < maxX) batcher.addBox(T, 'creamSteel', x + 2, y + 0.06, z, 0.07, 0.1, len, { rot, ...NO_SHADOW });
      }
      for (const k of [0.33, 0.67]) vis(T, 'creamSteel', minX, height + 0.08 + ridge * (1 - k), s * (halfZ + 0.3) * k - 0.04, maxX, height + 0.2 + ridge * (1 - k), s * (halfZ + 0.3) * k + 0.04, NO_SHADOW);
    }
    vis(T, 'girder', minX, height + ridge - 0.15, -0.14, maxX, height + ridge + 0.2, 0.14);
    // Tie rods across, so the roof reads as a truss.
    for (let x = minX + 0.1; x <= maxX; x += 8) {
      vis(T, 'creamSteel', x - 0.04, height, -halfZ, x + 0.04, height + 0.08, halfZ, NO_SHADOW);
      vis(T, 'creamSteel', x - 0.03, height, -0.03, x + 0.03, height + ridge, 0.03, NO_SHADOW);
    }
    for (let x = minX + 2; x < maxX; x += 5) vis(N, 'pipeDark', x - 0.25, height - 0.8, -halfZ, x + 0.25, height, halfZ, FLAT);
    for (let x = minX + 4.5, i = 0; x < maxX - 2; x += 10, i++) vis(N, i % 3 === 1 ? 'lidPanelDim' : 'lidPanelLit', x - 1.4, height - 0.9, -0.35, x + 1.4, height - 0.82, 0.35, GHOST);
  }
  const doorHole = (y) => ({ u0: -DOOR_HALF, u1: DOOR_HALF, y0: y, y1: y + DOOR_H });
  const lamp = (x, y, z) => {
    vis(N, 'pipeDark', x - 0.3, y, z - 0.3, x + 0.3, y + 0.16, z + 0.3, NO_SHADOW);
    vis(N, 'sodiumEmissive', x - 0.22, y - 0.07, z - 0.22, x + 0.22, y, z + 0.22, GHOST);
    vis(N, 'pipeDark', x - 0.02, y + 0.16, z - 0.02, x + 0.02, y + 3, z + 0.02, NO_SHADOW);
  };

  // =================================================================================================
  // 1. Lower atrium
  // =================================================================================================
  section(0);
  {
    const H = ATRIUM.height;
    crossWall(X(-0.6), X(0), 12.6, -7, H, null, 'atrium-w');
    sideWall(ATRIUM, -1, -7, 'atrium-n');
    sideWall(ATRIUM, 1, -7, 'atrium-s');
    roof(ATRIUM);
    vis(N, 'deepWater', X(9.4), SUMP_WATER_Y - 0.1, -12, X(29), SUMP_WATER_Y, 12, FLAT);
    // Where the catwalk was: lips, bent stubs and the span down in the sump.
    for (const x of [9.4, 14, 25, 29]) {
      const wide = x === 14 || x === 25 ? 6 : 12;
      vis(N, 'safetyYellow', X(x) - 0.13, -0.02, -wide, X(x) + 0.13, 0.014, wide, FLAT);
    }
    for (const [x, z0, z1] of [[9.3, 1.5, 12], [9.3, -12, -1.5], [14.1, -6, 6], [24.9, 1.5, 6], [24.9, -6, -1.5], [29.1, 1.5, 12], [29.1, -12, -1.5]]) rail(1, X(x), z0, X(x), z1, 0, `atrium-rail-${x}-${z0}`);
    for (const z of [-5.9, 5.9]) rail(1, X(14), z, X(25), z, 0, `atrium-pier-rail-${z}`);
    for (const [x, s] of [[9.4, 1], [14, -1], [25, 1], [29, -1]]) {
      batcher.addBox(N, 'grate', X(x) + s * 0.95, -0.4, 0, 2.1, 0.12, 2.7, { rot: [0, 0, -s * 0.42] });
      batcher.addBox(N, 'pipeDark', X(x) + s * 0.8, 0.35, 1.4, 1.9, 0.07, 0.07, { rot: [0.1, 0, -s * 0.5], ...NO_SHADOW });
    }
    batcher.addBox(N, 'grate', X(11.8), -3.2, 2.6, 5.4, 0.14, 2.7, { rot: [0.3, 0.6, 0.16] });
    batcher.addBox(N, 'grate', X(27), -3.3, -3.2, 4.2, 0.14, 2.7, { rot: [-0.24, -0.5, 0.2] });
    // The pressure pier: a drum of concrete going up into the dark, with the main riser strapped to it.
    for (const z of [-9.6, 9.6]) {
      cyl(N, 'nowConcrete', X(19.5), 4, z, 2.0, 2.2, 22, 26, { boxUvScale: 0.3 });
      for (const y of [1.2, 5.2, 9.2, 13]) cyl(N, 'pipeDark', X(19.5), y, z, 2.14, 2.14, 0.3, 26, NO_SHADOW);
    }
    pipeX(N, 'pipePaint', X(0), X(34), 11.6, 3.6, 0.8);
    for (let x = 3; x < 34; x += 5) cyl(N, 'pipeDark', X(x), 11.6, 3.6, 0.92, 0.92, 0.24, 18, { rot: [0, 0, Math.PI / 2] });
    lamp(X(5.4), 6.4, 0);
    lamp(X(19.6), 6.4, 0);
    lamp(X(31.4), 6.0, 2.4);
    // Wren's relay lift, behind the spawn.
    cyl(N, 'pipeDark', X(0.06), 1.6, 0, 1.6, 1.6, 0.2, 26, { rot: [0, 0, Math.PI / 2] });
    cyl(N, 'tealStatus', X(0.18), 1.6, 0, 1.34, 1.34, 0.04, 26, { rot: [0, 0, Math.PI / 2], ...GHOST });
    cyl(N, 'authoritySteel', X(0.22), 1.6, 0, 1.22, 1.22, 0.08, 26, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    vis(T, 'brass', X(0), 0, -1.5, X(0.08), 3.0, 1.5);
    vis(T, 'warmWood', X(0.04), 0, -1.3, X(0.12), 2.8, 1.3);
    // 2411: the lobby floor laid out in bands, and the open footing with its hoarding.
    for (const z of [-3.6, 3.6]) for (const [a, b] of [[0, 17], [23.4, 34]]) vis(T, 'girder', X(a), -0.02, z - 0.09, X(b), 0.006, z + 0.09, FLAT);
    for (const x of [4, 8, 12, 26, 30]) vis(T, 'brass', X(x) - 0.04, -0.02, -3.5, X(x) + 0.04, 0.006, 3.5, FLAT);
    vis(T, 'planterSoil', X(16.8), -4.2, -12, X(23.6), SUMP_WATER_Y, 12, FLAT);
    for (const x of [17.1, 23.3]) rail(0, X(x), -12, X(x), 12, 0, `footing-${x}`);
    for (let z = -10; z <= 10; z += 4) {
      vis(T, 'sandstone', X(18.6), -4, z - 0.7, X(21.8), -2.6, z + 0.7, { boxUvScale: 0.4 });
      for (const [dx, dz] of [[-1, -0.4], [1, -0.4], [-1, 0.4], [1, 0.4]]) vis(T, 'ironWork', X(20.2 + dx) - 0.03, -2.6, z + dz - 0.03, X(20.2 + dx) + 0.03, -1.4, z + dz + 0.03, NO_SHADOW);
    }
    // The construction ramp down the east side of the footing, and a tower crane mast through it.
    batcher.addBox(T, 'warmWood', X(20.2), -1.9, -11.0, 7.6, 0.14, 1.6, { rot: [0, 0, 0.5] });
    tree(X(2.6), 0, -10.2, 3.4);
    tree(X(2.6), 0, 10.2, 3.6);
    tree(X(10), 0, -10.4, 3.2);
    tree(X(32.6), 0, -10.6, 3.4);
    // Scaffold bay against the north glass, up to the second transom.
    scaffoldBay(X(24.4), X(31.6), -11.6, -10.3, [2.6, 5.2, 7.8], 0);
    sign(T, ['THE CALDER EXCHANGE', 'OPENING 15 OCTOBER 2411'], 6.4, X(33.9), 6.0, 0, WEST, EXCHANGE);
    sign(N, ['MERROW SPINE', 'RESERVOIR SUMP 01  NO CROSSING'], 5.2, X(33.9), 6.0, 0, WEST, { fg: '#7fd8ff', glow: 0.55 });
  }
  /** Tube and board scaffold: scenery against a wall. */
  function scaffoldBay(x0, x1, z0, z1, lifts, y0) {
    const top = y0 + lifts.at(-1) + 1.1;
    const n = Math.round((x1 - x0) / 2.4);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      for (const z of [z0, z1]) cyl(T, 'scaffoldTube', x, (y0 + top) / 2, z, 0.035, 0.035, top - y0, 7);
    }
    lifts.forEach((l, k) => {
      const y = y0 + l;
      for (let b = 0; b < 4; b++) vis(T, 'warmWood', x0 - 0.2, y - 0.05, z0 + ((z1 - z0) * b) / 4 + 0.01, x1 + 0.2, y, z0 + ((z1 - z0) * (b + 1)) / 4 - 0.01, { boxUvScale: 0.6 });
      for (const z of [z0, z1]) for (const h of [0.55, 1.05]) vis(T, 'scaffoldTube', x0, y + h - 0.025, z - 0.025, x1, y + h + 0.025, z + 0.025, NO_SHADOW);
      for (let i = 0; i < n; i++) {
        const a = x0 + ((x1 - x0) * i) / n;
        const b = x0 + ((x1 - x0) * (i + 1)) / n;
        if ((i + k) % 2 === 0) bar(T, 'scaffoldTube', [a, y - 2.5, z1 + 0.05], [b, y - 0.1, z1 + 0.05], 0.05);
      }
    });
  }

  // =================================================================================================
  // 2. The shaft and the sluice deck
  // =================================================================================================
  section(1);
  {
    crossWall(X(34), X(34.6), 12.6, -7, SHAFT.height, doorHole(0), 'shaft-w');
    crossWall(X(54), X(54.6), 9.6, 0, SHAFT.height, { u0: SLUICE_GAP.minZ, u1: SLUICE_GAP.maxZ, y0: SLUICE_GAP.y, y1: SLUICE_GAP.y + SLUICE_GAP.height }, 'shaft-e');
    sideWall(SHAFT, -1, -1, 'shaft-n', { pipes: false });
    sideWall(SHAFT, 1, -1, 'shaft-s', { pipes: false });
    roof(SHAFT, { ridge: 2.0 });
    // Rails: the inner side of every ledge. The two ends that face each other over the gap stay open.
    rail(0, X(46), 6, X(53.4), 6, 3, 't3-in');
    rail(1, X(47), 6, X(50.8), 6, 3, 'n3-in');
    rail(1, X(47), 6, X(47), 8.6, 3, 'n3-w');
    rail(1, X(50.8), 2, X(50.8), 6, 3, 'n3e-in');
    rail(1, X(50.8), -8.6, X(50.8), -5, 6, 'n6ne-in');
    rail(0, X(44.6), -6, X(53.4), -6, 6, 't6-in');
    rail(1, X(37.8), -6, X(41.6), -6, 6, 'n6nw-in');
    rail(1, X(37.8), 2, X(37.8), 6, 9, 'n9w-in');
    rail(1, X(37.8), 6, X(40), 6, 9, 'n9-in');
    rail(1, X(40), 6, X(40), 8.6, 9, 'n9-e');
    rail(0, X(35.2), 6, X(40), 6, 9, 't9-in');
    rail(0, X(48), 6, X(54), 6, 12, 't12-in');
    stairRail('scaffold-1', 6);
    stairRail('gantry-1', X(50.8));
    stairRail('gantry-2', X(37.8));
    stairRail('scaffold-2', 6);
    // Paint on the two ends of the jump: this is where the eras hand over.
    vis(N, 'safetyYellow', X(41.3), 5.99, -8.6, X(41.6), 6.014, -6, FLAT);
    vis(T, 'hoistPaint', X(44.6), 5.99, -8.6, X(44.9), 6.014, -6, FLAT);
    // 2650: three risers up the middle. 2411: the builders' hoist tower in the same place.
    for (const layer of BOTH) col(layer, SHAFT_X - 1.5, 0, -1.5, SHAFT_X + 1.5, SHAFT.height, 1.5, `riser-${layer}`);
    for (const [dx, dz, r, m] of [[-0.75, -0.6, 0.85, 'pipePaint'], [0.85, -0.45, 0.62, 'rust'], [0.05, 0.85, 0.7, 'pipePaint']]) {
      cyl(N, m, SHAFT_X + dx, 11, dz, r, r, 22, 22, { boxUvScale: 0.3 });
      for (let y = 1.4; y < 22; y += 3.4) cyl(N, 'pipeDark', SHAFT_X + dx, y, dz, r + 0.12, r + 0.12, 0.22, 22, NO_SHADOW);
    }
    for (let y = 2.9; y < 22; y += 5.1) vis(N, 'pipeDark', SHAFT_X - 1.7, y, -1.5, SHAFT_X + 1.7, y + 0.2, 1.6);
    cyl(N, 'nowConcreteDark', SHAFT_X, 0.3, 0, 2.3, 2.5, 0.6, 24);
    for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) vis(T, 'hoistPaint', SHAFT_X + dx - 0.08, 0, dz - 0.08, SHAFT_X + dx + 0.08, 21.4, dz + 0.08);
    for (let y = 0.2, k = 0; y < 21; y += 2.8, k++) {
      for (const s of [-1.4, 1.4]) {
        vis(T, 'hoistPaint', SHAFT_X - 1.4, y - 0.05, s - 0.05, SHAFT_X + 1.4, y + 0.05, s + 0.05, NO_SHADOW);
        vis(T, 'hoistPaint', SHAFT_X + s - 0.05, y - 0.05, -1.4, SHAFT_X + s + 0.05, y + 0.05, 1.4, NO_SHADOW);
        const f = k % 2 ? 1 : -1;
        bar(T, 'hoistPaint', [SHAFT_X - 1.4 * f, y, s], [SHAFT_X + 1.4 * f, y + 2.8, s], 0.07);
        bar(T, 'hoistPaint', [SHAFT_X + s, y, -1.4 * f], [SHAFT_X + s, y + 2.8, 1.4 * f], 0.07);
      }
    }
    // Wall conduits and lamps by each landing in 2650.
    for (const [x, y, z] of [[52.1, 5.4, 6.6], [52.1, 8.6, -6.8], [36.5, 8.6, -6.8], [36.5, 11.6, 6.8], [40.6, 4.2, 0], [47.6, 4.2, -3]]) lamp(X(x), y, z);
    for (const z of [-4.6, -3.8, 3.8]) cyl(N, 'pipePaint', X(53.5), 11, z, 0.24, 0.24, 22, 12);
    for (const z of [-3.2, 3.4]) cyl(N, 'rust', X(35.0), 11, z, 0.2, 0.2, 22, 12);
    // Shaft floor: a drained apron with gullies; crates and a barrow's worth of stone in 2411.
    for (const z of [-4.2, 4.2]) vis(N, 'deepWater', X(35), -0.02, z - 0.6, X(53.6), 0.008, z + 0.6, FLAT);
    for (const [x, z, h] of [[38.2, -4.8, 1.0], [49.6, -3.4, 1.2], [50.4, 1.8, 0.9]]) {
      solid(T, 'warmWood', X(x) - 0.7, 0, z - 0.6, X(x) + 0.7, h, z + 0.6, `crate-${x}`, 'cover', { boxUvScale: 0.6 });
      for (const s of [-0.62, 0.52]) vis(T, 'ironWork', X(x) + s, 0, z - 0.62, X(x) + s + 0.1, h + 0.012, z + 0.62, NO_SHADOW);
    }
    solid(N, 'nowConcrete', X(38), 0, -1.4, X(38.8), 1.15, 1.4, 'shaft-block', 'cover', { bevel: 0.05 });
    for (const z of [-8.4, 8.4]) leafyLedge(X(35), X(37.6), z, 0);
    sign(N, ['LIFT WELL  12 M', 'GANTRY INCOMPLETE'], 2.6, X(53.9), 2.6, 0, WEST, { fg: '#7fd8ff', glow: 0.5 });
    sign(T, ['HOIST AND STAIR', 'CONTRACTORS ONLY'], 2.8, X(53.9), 2.6, 0, WEST, { ...EXCHANGE, glow: 0.2 });

    // --- Sluice deck
    crossWall(X(66), X(66.6), 16.6, 4, SPILLWAY.height, doorHole(DECK_Y), 'spill-w');
    sideWall(SLUICE, -1, DECK_Y - 1, 'sluice-n');
    sideWall(SLUICE, 1, DECK_Y - 1, 'sluice-s');
    roof(SLUICE, { ridge: 1.6 });
    lamp(X(60.4), DECK_Y + 4.6, 0);
    const { x, y, z } = OVERRIDE;
    for (const layer of BOTH) {
      const [body, trim] = layer === T ? ['warmWood', 'brass'] : ['pipePaint', 'pipeDark'];
      solid(layer, body, x - 0.9, y, z - 0.5, x + 0.9, y + 0.95, z + 0.25, `override-${layer}`, 'cover', { bevel: 0.03 });
      batcher.addBox(layer, trim, x, y + 1.02, z - 0.08, 1.9, 0.08, 0.78, { rot: [0.36, 0, 0] });
    }
    batcher.addBox(N, 'signalGlow', x - 0.3, y + 1.08, z - 0.07, 0.9, 0.03, 0.46, { rot: [0.36, 0, 0], ...GHOST });
    vis(N, 'pipeDark', x - 0.85, y + 0.9, z - 0.7, x + 0.85, y + 2.3, z - 0.5);
    vis(N, 'signalGlow', x - 0.7, y + 1.5, z - 0.5, x + 0.1, y + 2.15, z - 0.47, GHOST);
    for (let k = 0; k < 3; k++) vis(N, k === 1 ? 'sodiumEmissive' : 'tealStatus', x + 0.3, y + 1.55 + k * 0.2, z - 0.5, x + 0.65, y + 1.66 + k * 0.2, z - 0.47, GHOST);
    sign(N, ['SLUICE LOCK OVERRIDE'], 2.0, x, y + 2.75, z - 0.6, 0, { fg: '#ffb040', glow: 0.7 });
    sign(T, ['SITE OFFICE', 'DRAWINGS TO BE SIGNED FOR'], 2.0, x, y + 2.4, z - 0.6, 0, EXCHANGE);
    sign(N, ['UPPER RESERVOIR', 'SLUICE LOCKED'], 4.0, X(65.9), DECK_Y + 5.0, 0, WEST, { fg: '#7fd8ff', glow: 0.6 });
    sign(T, ['EXCHANGE FLOOR', 'GLAZING IN PROGRESS'], 4.0, X(65.9), DECK_Y + 5.0, 0, WEST, EXCHANGE);
    // Frame of the sluice gate on the east wall. The gate itself moves (below).
    for (const gz of [-7.9, -3.0]) vis(N, 'pipeDark', X(65.5), DECK_Y, gz - 0.2, X(66), DECK_Y + 7.2, gz + 0.2);
    vis(N, 'deepWater', X(65.86), DECK_Y, -7.7, X(65.95), DECK_Y + 3.0, -3.2, FLAT);
    vis(T, 'warmWood', X(65.8), DECK_Y, -7.8, X(66), DECK_Y + 2.6, -3.2, { boxUvScale: 0.6 });
    tree(X(56.2), DECK_Y, -7.6, 2.6);
    tree(X(64.6), DECK_Y, 7.6, 2.8);
  }
  function leafyLedge(x0, x1, z, y) {
    vis(T, 'sandstone', x0, y, z - 0.45, x1, y + 0.6, z + 0.45, { boxUvScale: 0.5 });
    col(T, x0, y, z - 0.45, x1, y + 0.7, z + 0.45, `ledge-${x0}-${z}`, 'cover');
    for (let i = 0; i < 12; i++) leaf(x0 + 0.2 + rand() * (x1 - x0 - 0.4), y + 0.75 + rand() * 0.15, z + (rand() - 0.5) * 0.6, 0.5 + rand() * 0.4);
  }

  // =================================================================================================
  // 3. Spillway
  // =================================================================================================
  section(2);
  {
    const { minX: B0, maxX: B1, halfZ: BZ } = BASIN;
    sideWall(SPILLWAY, -1, 4, 'spill-n');
    sideWall(SPILLWAY, 1, 4, 'spill-s');
    roof(SPILLWAY, { ridge: 3.4 });
    vis(N, 'deepWater', B0, BASIN_WATER_Y - 0.1, -16, B1, BASIN_WATER_Y, 16, FLAT);
    // Rails round the basin, open where a pier can be reached.
    for (const [x, s] of [[B0, -1], [B1, 1]]) {
      const rx = x + s * 0.1;
      rail(1, rx, -BZ, rx, -1.9, DECK_Y, `basin-${x}-a`);
      rail(1, rx, 1.9, rx, BZ, DECK_Y, `basin-${x}-b`);
      vis(N, 'safetyYellow', x - 0.13, DECK_Y - 0.02, -BZ, x + 0.13, DECK_Y + 0.014, BZ, FLAT);
    }
    rail(1, B0, -BZ - 0.1, B1, -BZ - 0.1, DECK_Y, 'basin-n');
    rail(1, B0, BZ + 0.1, X(81), BZ + 0.1, DECK_Y, 'basin-sw');
    rail(1, X(88), BZ + 0.1, B1, BZ + 0.1, DECK_Y, 'basin-se');
    rail(1, X(80.9), BZ + 0.1, X(80.9), 16, DECK_Y, 'bay-w');
    rail(1, X(88.1), BZ + 0.1, X(88.1), 16, DECK_Y, 'bay-e');
    batcher.addBox(N, 'wetConcrete', X(84.6), 8.7, 12.8, 5.6, 0.6, 5.4, { rot: [0.2, 0.3, 0.34] });
    for (const x of [79.65, 85, 90.35]) {
      for (const z of [-1.86, 1.86]) vis(N, 'safetyYellow', X(x) - 1.0, DECK_Y - 0.02, z - 0.06, X(x) + 1.0, DECK_Y + 0.014, z + 0.06, FLAT);
      vis(N, 'pipeDark', X(x) - 1.0, 9.6, -1.94, X(x) + 1.0, 9.9, 1.94, NO_SHADOW);
    }
    // Overhead: two trunk mains across the basin, broken open, with the spill coming down from them.
    for (const [x, r] of [[82.4, 1.25], [91.2, 0.95]]) {
      pipeZ(N, 'pipePaint', -16, 16, X(x), 23.6, r, { boxUvScale: 0.3 });
      for (let z = -13.5; z < 16; z += 4.5) cyl(N, 'pipeDark', X(x), 23.6, z, r + 0.14, r + 0.14, 0.3, 20, { rot: [Math.PI / 2, 0, 0] });
      for (const z of [-11, 0, 11]) for (const s of [-1, 1]) vis(N, 'pipeDark', X(x) + s * r - 0.04, 23.6, z - 0.04, X(x) + s * r + 0.04, 28, z + 0.04, NO_SHADOW);
    }
    for (const z of [-13.4, 13.4]) {
      cyl(N, 'nowConcrete', X(69.6), 19.5, z, 1.2, 1.3, 17, 22, { boxUvScale: 0.3 });
      col(N, X(68.6), DECK_Y, z - 1, X(70.6), SPILLWAY.height, z + 1, `spill-col-${z}`);
    }
    // Rails and legs of the mezzanines.
    rail(0, X(81), -12, X(102), -12, MEZZ_Y, 'mt-n');
    rail(0, X(81), -13.4, X(81), -12, MEZZ_Y, 'mt-nw');
    rail(0, X(102), -12, X(102), 12, MEZZ_Y, 'mt-e');
    rail(0, X(91), 12, X(102), 12, MEZZ_Y, 'mt-s');
    rail(0, X(91), 12, X(91), 13.4, MEZZ_Y, 'mt-sw');
    rail(1, X(94), 12, X(102), 12, MEZZ_Y, 'mn-s');
    rail(1, X(94), 12, X(94), 15.8, MEZZ_Y, 'mn-w');
    rail(1, X(102), 5, X(102), 12, MEZZ_Y, 'mn-e');
    rail(1, X(102), -6.2, X(102), -3, CROWN_Y, 'cl-w');
    rail(1, X(102), -6.2, X(106), -6.2, CROWN_Y, 'cl-n');
    rail(1, X(105.4), -3, X(106), -3, CROWN_Y, 'cl-s');
    stairRail('mezz-n', -13.4);
    stairRail('mezz-s', 13.4);
    stairRail('crown', X(102));
    const leg = (layer, x, z, top) => solid(layer, layer === N ? 'pipeDark' : 'girder', X(x) - 0.14, DECK_Y, z - 0.14, X(x) + 0.14, top, z + 0.14, `leg-${layer}-${x}-${z}`);
    for (const [x, z] of [[84, -12.2], [90, -12.2], [96, -12.2], [102.2, -12.2], [102.2, -4], [102.2, 4], [102.2, 12.2], [94, 12.2]]) leg(T, x, z, MEZZ_Y - 0.1);
    for (const [x, z] of [[94.2, 12.2], [102.2, 12.2], [102.2, 5.2]]) leg(N, x, z, MEZZ_Y - 0.1);
    leg(N, 102.2, -5.8, CROWN_Y - 0.1);
    leg(N, 102.2, -3.2, CROWN_Y - 0.1);
    // Torn end of the 2650 mezzanine, and what is left of the north side.
    batcher.addBox(N, 'grate', X(93.1), MEZZ_Y - 0.9, 13.9, 2.4, 0.12, 3.4, { rot: [0.1, 0, 0.8] });
    for (const x of [84, 90, 96]) batcher.addBox(N, 'pipeDark', X(x), MEZZ_Y, -15.2, 0.2, 0.3, 1.6, { rot: [0.3 * ((x % 4) - 1), 0, 0] });

    // 2411: stone margins, glass over the lower hall, on a red steel grid.
    const [x0, x1] = [X(66), X(106.6)];
    for (const [a, b, c, d] of [[x0, B0, -16.6, 16.6], [B1, x1, -16.6, 16.6], [B0, B1, -16.6, -BZ], [B0, B1, BZ, 16.6]]) vis(T, 'paleStone', a, DECK_Y - 0.5, c, b, DECK_Y, d, { ...FLAT, boxUvScale: 0.5 });
    vis(T, 'glassFloor', B0, DECK_Y - 0.08, -BZ, B1, DECK_Y, BZ, FLAT);
    vis(T, 'sandstone', B0, 8.0, -BZ, B1, 8.2, BZ, FLAT);
    for (const s of [-1, 1]) {
      vis(T, 'sandstone', B0, 8.0, s * BZ - 0.1, B1, DECK_Y - 0.5, s * BZ + 0.1, FLAT);
      vis(T, 'sandstone', s < 0 ? B0 - 0.2 : B1, 8.0, -BZ, s < 0 ? B0 : B1 + 0.2, DECK_Y - 0.5, BZ, FLAT);
    }
    for (let x = 76; x <= 94; x += 3) vis(T, 'girder', X(x) - 0.08, DECK_Y - 0.5, -BZ, X(x) + 0.08, DECK_Y + 0.006, BZ, FLAT);
    for (let z = -9; z <= 9; z += 3) vis(T, 'girder', B0, DECK_Y - 0.4, z - 0.06, B1, DECK_Y + 0.004, z + 0.06, FLAT);
    for (const z of [-10.4, 10.4]) vis(T, 'brass', X(68), DECK_Y - 0.02, z - 0.05, X(104), DECK_Y + 0.006, z + 0.05, FLAT);
    // Columns down the hall, lattice work above, banners not hung yet.
    for (const x of [71.6, 98.4]) {
      for (const z of [-10.9, 10.9]) {
        vis(T, 'girder', X(x) - 0.05, DECK_Y, z - 0.22, X(x) + 0.05, SPILLWAY.height, z + 0.22);
        for (const s of [-0.22, 0.22]) vis(T, 'girder', X(x) - 0.22, DECK_Y, z + s - 0.035, X(x) + 0.22, SPILLWAY.height, z + s + 0.035);
        col(T, X(x) - 0.24, DECK_Y, z - 0.24, X(x) + 0.24, SPILLWAY.height, z + 0.24, `hall-col-${x}-${z}`);
      }
    }
    for (const z of [-10.9, 10.9]) {
      for (const y of [22.0, 23.6]) vis(T, 'girder', X(66.6), y - 0.09, z - 0.12, X(106), y + 0.09, z + 0.12);
      for (let x = 67, k = 0; x < 105; x += 2.4, k++) bar(T, 'girder', [X(x), k % 2 ? 22 : 23.6, z], [X(x + 2.4), k % 2 ? 23.6 : 22, z], 0.09);
    }
    scaffoldBay(X(67.6), X(72.4), -15.6, -14.2, [2.6, 5.2, 7.8], DECK_Y);
    scaffoldBay(X(72), X(79), 14.4, 15.7, [2.6, 5.2], DECK_Y);
    for (const [x, z] of [[69, 8.6], [69, -8.6], [99.6, 9.4], [93.0, -10.6]]) tree(X(x), DECK_Y, z, 3.6);
    lamp(X(71), DECK_Y + 6, -5);
    lamp(X(97), DECK_Y + 6, 6);
    lamp(X(99.4), DECK_Y + 6, -8);
    sign(N, ['CROWN MANIFOLD', 'STAIR AT MEZZANINE SOUTH'], 5.0, X(105.9), 23.2, 0, WEST, { fg: '#7fd8ff', glow: 0.6 });
    sign(T, ['CALDER EXCHANGE', '1 OCTOBER 2411'], 6.6, X(105.9), 23.0, 1.8, WEST, EXCHANGE);
  }

  // =================================================================================================
  // 4. Crown and the lift
  // =================================================================================================
  section(3);
  {
    crossWall(X(106), X(106.6), 16.6, 4, CROWN.height, { u0: CROWN_GAP.minZ, u1: CROWN_GAP.maxZ, y0: CROWN_GAP.y, y1: CROWN_GAP.y + CROWN_GAP.height }, 'crown-w');
    crossWall(X(130), X(130.6), 13.6, 17, CROWN.height, doorHole(CROWN_Y), 'crown-e');
    const service = { u0: DOORS.breachN.x - DOOR_HALF, u1: DOORS.breachN.x + DOOR_HALF, y0: CROWN_Y, y1: CROWN_Y + DOOR_H };
    for (const s of [-1, 1]) {
      sideWall(CROWN, s, 17, `crown-${s}`, { hole: service });
      const [z0, z1] = s < 0 ? [-18.2, -13.6] : [13.6, 18.2];
      const outer = s < 0 ? z0 : z1;
      // The service lock behind the door: 2650 only.
      for (const e of [121.8, 126.2]) solid(N, 'authoritySteel', X(e) - 0.15, CROWN_Y, z0, X(e) + 0.15, CROWN_Y + 3.8, z1, `lock-${s}-${e}`);
      solid(N, 'authoritySteel', X(121.8), CROWN_Y, Math.min(outer, outer + s * 0.3), X(126.2), CROWN_Y + 3.8, Math.max(outer, outer + s * 0.3), `lock-end-${s}`);
      solid(N, 'pipeDark', X(121.8), CROWN_Y + 3.6, z0, X(126.2), CROWN_Y + 3.9, z1, `lock-top-${s}`, 'ceiling');
      vis(N, 'alarmGlow', X(123.4), CROWN_Y + 3.42, s * 15.6 - 0.2, X(124.6), CROWN_Y + 3.5, s * 15.6 + 0.2, GHOST);
      for (const [a, b] of [[service.u0 - 0.26, service.u0], [service.u1, service.u1 + 0.26]]) for (const layer of BOTH) vis(layer, layer === N ? 'pipeDark' : 'girder', a, CROWN_Y, s * 13.3 - 0.42, b, CROWN_Y + DOOR_H + 0.26, s * 13.3 + 0.42);
      for (const layer of BOTH) vis(layer, layer === N ? 'pipeDark' : 'girder', service.u0, CROWN_Y + DOOR_H, s * 13.3 - 0.42, service.u1, CROWN_Y + DOOR_H + 0.26, s * 13.3 + 0.42);
      vis(N, 'alarmGlow', X(123.2), CROWN_Y + DOOR_H + 0.4, s * 12.92 - 0.06, X(124.8), CROWN_Y + DOOR_H + 0.6, s * 12.92 + 0.06, GHOST);
      sign(N, ['SERVICE LOCK'], 2.0, X(124), CROWN_Y + 4.5, s * 12.5, s < 0 ? 0 : Math.PI, { fg: '#ff8a4c', glow: 0.5 });
    }
    roof(CROWN, { ridge: 4.2 });
    // The manifold: a pressure drum with six mains into it and a gantry of small pipe on top.
    const { x: mx, half } = MANIFOLD_CORE;
    for (const layer of BOTH) col(layer, mx - half, CROWN_Y, -half, mx + half, CROWN_Y + (layer === N ? 8 : 2.2), half, `manifold-${layer}`);
    cyl(N, 'nowConcrete', mx, CROWN_Y + 0.4, 0, 2.3, 2.5, 0.8, 28);
    cyl(N, 'pipePaint', mx, CROWN_Y + 3.4, 0, 1.75, 1.75, 5.4, 28, { boxUvScale: 0.3 });
    cyl(N, 'pipePaint', mx, CROWN_Y + 6.6, 0, 0.7, 1.75, 1.0, 28);
    cyl(N, 'pipePaint', mx, 28.4, 0, 0.7, 0.7, 7, 20);
    for (const y of [1.3, 3.1, 4.9]) cyl(N, 'pipeDark', mx, CROWN_Y + y, 0, 1.92, 1.92, 0.26, 28, NO_SHADOW);
    for (const y of [2.2, 4.0]) cyl(N, 'signalGlow', mx, CROWN_Y + y, 0, 1.78, 1.78, 0.07, 28, GHOST);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.52;
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      bar(N, i % 2 ? 'rust' : 'pipePaint', [mx + ca * 1.4, CROWN_Y + 5.2, sa * 1.4], [mx + ca * 8.6, CROWN_Y + 9.4, sa * 8.6], 0.62, {});
    }
    // Spill channels either side, grated over.
    for (const s of [-1, 1]) {
      vis(N, 'deepWater', X(107), CROWN_Y - 0.03, s * 11.2 - 1.0, X(130), CROWN_Y + 0.006, s * 11.2 + 1.0, FLAT);
      for (const e of [-1.05, 1.05]) vis(N, 'safetyYellow', X(107), CROWN_Y - 0.02, s * 11.2 + e - 0.07, X(130), CROWN_Y + 0.014, s * 11.2 + e + 0.07, FLAT);
      for (let x = 108; x < 130; x += 1.1) vis(N, 'pipeDark', X(x) - 0.04, CROWN_Y, s * 11.2 - 1.0, X(x) + 0.04, CROWN_Y + 0.025, s * 11.2 + 1.0, FLAT);
    }
    // 2411: a fountain basin where the manifold will be, paths and planting, the crane's mast.
    cyl(T, 'sandstone', mx, CROWN_Y + 0.35, 0, 2.1, 2.2, 0.7, 30);
    cyl(T, 'poolWater', mx, CROWN_Y + 0.71, 0, 1.9, 1.9, 0.03, 30, FLAT);
    cyl(T, 'paleStone', mx, CROWN_Y + 1.1, 0, 0.3, 0.45, 1.6, 18);
    cyl(T, 'brass', mx, CROWN_Y + 1.95, 0, 0.9, 0.35, 0.24, 22);
    for (const z of [-5.6, 5.6]) vis(T, 'brass', X(107), CROWN_Y - 0.02, z - 0.05, X(130), CROWN_Y + 0.006, z + 0.05, FLAT);
    for (const x of [109, 114, 126, 129]) vis(T, 'girder', X(x) - 0.08, CROWN_Y - 0.02, -5.5, X(x) + 0.08, CROWN_Y + 0.006, 5.5, FLAT);
    for (const [x, z] of [[109.2, -10.6], [115.6, -11], [115.6, 11], [121.0, 11.2], [128.6, 10.4], [128.6, -10.4]]) tree(X(x), CROWN_Y, z, 3.4);
    scaffoldBay(X(108), X(113), 11.0, 12.4, [2.6, 5.2], CROWN_Y);
    for (const [x, z] of [[110, 3], [115, -5], [127.8, 3.4]]) lamp(X(x), CROWN_Y + 5.4, z);
    // Control pedestal for the release, on the west face of the drum.
    const { x, y, z } = MANIFOLD;
    solid(N, 'pipeDark', x + 0.02, y, z - 0.6, x + 0.5, y + 1.05, z + 0.6, 'release', 'cover', { bevel: 0.04 });
    vis(N, 'safetyYellow', x - 0.02, y + 0.12, z - 0.5, x + 0.03, y + 0.3, z + 0.5, NO_SHADOW);
    vis(N, 'emberGlow', x - 0.03, y + 0.86, z - 0.45, x + 0.03, y + 0.94, z + 0.45, GHOST);
    sign(N, ['PRESSURE RELEASE', 'CROWN LIFT INTERLOCK'], 2.2, x + 0.4, y + 2.5, z, WEST, { fg: '#ff8a4c', glow: 0.8 });
    sign(T, ['ROOF GARDEN', 'OPEN TO THE PUBLIC FROM 15 OCTOBER'], 4.2, X(129.9), CROWN_Y + 5.2, 0, WEST, EXCHANGE);
    sign(N, ['CROWN LIFT', 'VENT TO RELEASE'], 4.0, X(129.9), CROWN_Y + 5.2, 0, WEST, { fg: '#6ae8e0', glow: 0.7 });

    // --- Lift car
    const { minX: A, maxX: B, halfZ: Z, height: H } = LIFT;
    for (const layer of BOTH) {
      const wall = layer === N ? 'authoritySteel' : 'paleStone';
      solid(layer, wall, A, H, -Z, B, H + 0.4, Z, `lift-roof-${layer}`, 'ceiling', FLAT);
      for (const s of [-1, 1]) solid(layer, wall, A, CROWN_Y, s > 0 ? Z : -Z - 0.4, B, H, s > 0 ? Z + 0.4 : -Z, `lift-side-${s}-${layer}`, 'wall', FLAT);
      solid(layer, wall, B, CROWN_Y, -Z - 0.4, B + 0.4, H + 0.4, Z + 0.4, `lift-end-${layer}`, 'wall', FLAT);
    }
    for (const s of [-1, 1]) {
      vis(N, 'tealStatus', A + 0.3, CROWN_Y + 2.7, s * (Z - 0.05) - 0.03, B - 0.3, CROWN_Y + 2.8, s * (Z - 0.05) + 0.03, GHOST);
      vis(N, 'pipeDark', A + 0.3, CROWN_Y + 1.0, s * (Z - 0.1) - 0.04, B - 0.3, CROWN_Y + 1.1, s * (Z - 0.1) + 0.04, NO_SHADOW);
    }
    vis(N, 'lidPanelLit', A + 1, H - 0.08, -0.8, B - 1, H - 0.02, 0.8, GHOST);
    cyl(N, 'pipeDark', B - 0.06, CROWN_Y + 1.6, 0, 1.3, 1.3, 0.16, 24, { rot: [0, 0, Math.PI / 2] });
    cyl(N, 'tealStatus', B - 0.16, CROWN_Y + 1.6, 0, 1.08, 1.08, 0.04, 24, { rot: [0, 0, Math.PI / 2], ...GHOST });
    cyl(N, 'authoritySteel', B - 0.2, CROWN_Y + 1.6, 0, 0.96, 0.96, 0.08, 24, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
  }

  // --- Merrow outside the 2411 glass: a street far below and plain blocks across it --------------------
  {
    batcher = outside.batcher;
    vis(T, 'thenSidewalk', X(-70), -5.2, -110, X(210), -4.6, 110, GHOST);
    const stone = ['sandstone', 'paintedPlaster', 'brick', 'sandstoneTrim'];
    for (const s of [-1, 1]) {
      let x = -50;
      for (let i = 0; x < 180; i++) {
        const w = 13 + rand() * 11;
        const d = 12 + rand() * 8;
        const h = 9 + rand() * 13;
        const z = s * (38 + rand() * 9);
        const [z0, z1] = s > 0 ? [z, z + d] : [z - d, z];
        vis(T, stone[i % 4], X(x), -4.8, z0, X(x + w), h, z1, { ...GHOST, boxUvScale: 0.14 });
        vis(T, 'sandstoneTrim', X(x) - 0.3, h, z0 - 0.3, X(x + w) + 0.3, h + 0.5, z1 + 0.3, GHOST);
        const wall = z - s * 0.06;
        for (let y = -2; y < h - 2.4; y += 3.6) {
          for (let k = 0; k < Math.floor(w / 3); k++) vis(T, 'ironWork', X(x + 1 + k * 3), y, wall - 0.05, X(x + 2.5 + k * 3), y + 2.1, wall + 0.05, GHOST);
        }
        x += w + 1 + rand() * 4;
      }
    }
  }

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
  // Doors slide up into the wall. Same door in both eras, dressed differently.
  const doors = {};
  for (const def of Object.values(DOORS)) {
    const groups = BOTH.map((layer) => {
      const g = movable(sections[sectionFor(def.x)].group, layer, (p) => {
        if (layer === N) {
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
      // The service locks have nothing behind them in 2411, so there the door is part of the wall.
      if (axis === 'z' && !door.fixed) door.fixed = then.addBox(x - hx, y, z - hz, x + hx, y + DOOR_H, z + hz, { id: `l3-door-${id}-then`, tag: 'wall' });
      door.colliders = (axis === 'z' ? [now] : [then, now]).map((w) => ({ w, box: w.addBox(x - hx, y, z - hz, x + hx, y + DOOR_H, z + hz, { id: `l3-door-${id}`, tag: 'door' }) }));
    } else if (door.open && door.colliders.length > 0) {
      for (const { w, box } of door.colliders) w.removeBox(box);
      door.colliders = [];
    }
  }
  function poseDoor(door) {
    for (const g of door.groups) {
      if (door.def.axis === 'z' && g === door.groups[0]) continue; // 2411: never opens
      g.position.y = door.def.y + door.k * (DOOR_H - 0.08);
      g.visible = door.k < 0.999; // tucked into the lintel when open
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

  const liftShaft = buildLiftShaft({ newBatcher, root, owned, layer: N, ...CROWN_SHAFT, mats: { dark: 'pipeDark', glow: 'signalGlow', thrust: 'emberGlow' } });

  // The sluice gate lifts out of its frame once the override is thrown.
  const gate = movable(sections[1].group, N, (p) => {
    p('pipePaint', -0.14, 0, -2.3, 0.14, 3.4, 2.3, { boxUvScale: 0.3 });
    for (const y of [0.4, 1.5, 2.6]) p('pipeDark', -0.24, y, -2.3, 0.02, y + 0.26, 2.3);
    p('safetyYellow', -0.17, 0, -2.25, 0.17, 0.26, 2.25, NO_SHADOW);
  });
  gate.position.set(X(65.7), DECK_Y, -5.45);
  // The builders' hoist car, up and down inside its tower.
  const hoist = movable(sections[1].group, T, (p) => {
    p('warmWood', -1.15, 0, -1.15, 1.15, 0.12, 1.15);
    p('sandstone', -0.8, 0.12, -0.7, 0.4, 0.8, 0.6, { boxUvScale: 0.6 });
    p('ironWork', -1.2, 2.2, -0.06, 1.2, 2.34, 0.06);
    for (const s of [-1.14, 1.14]) p('ironWork', s - 0.04, 0, -0.04, s + 0.04, 2.3, 0.04);
    p('ironWork', -0.02, 2.3, -0.02, 0.02, 9, 0.02, NO_SHADOW);
  });
  hoist.position.set(SHAFT_X, 6, 0);
  // Glass on its way to the roof, hanging over the exchange floor.
  const load = movable(sections[2].group, T, (p, b) => {
    p('ironWork', -0.02, 0, -0.02, 0.02, 12, 0.02, NO_SHADOW);
    p('hoistPaint', -0.2, -0.3, -0.2, 0.2, 0.2, 0.2);
    p('girder', -2.4, -1.5, -0.08, 2.4, -1.3, 0.08);
    for (const s of [-1, 1]) b.addBox(T, 'ironWork', s * 1.05, -0.8, 0, 2.3, 0.03, 0.03, { rot: [0, 0, -s * 0.52], ...NO_SHADOW });
    for (const s of [-1.6, 1.6]) p('ironWork', s - 0.02, -2.0, -0.02, s + 0.02, -1.5, 0.02, NO_SHADOW);
    p('glassPane', -2.0, -4.2, -0.04, 2.0, -2.0, 0.04, GHOST);
    for (const y of [-4.25, -2.05]) p('creamSteel', -2.05, y, -0.06, 2.05, y + 0.08, 0.06);
    for (const s of [-2.05, 1.97]) p('creamSteel', s, -4.25, -0.06, s + 0.08, -1.97, 0.06);
  });
  load.position.set(X(84), 23.5, -3.4);
  // The release wheel on the manifold.
  const wheel = new THREE.Group();
  {
    const ring = new THREE.TorusGeometry(0.42, 0.05, 8, 28);
    const spoke = new THREE.BoxGeometry(0.8, 0.055, 0.055);
    owned.push(ring, spoke);
    const parts = [new THREE.Mesh(ring, palette.own.emberGlow), new THREE.Mesh(spoke, mats.safetyYellow), new THREE.Mesh(spoke, mats.safetyYellow)];
    parts[2].rotation.z = Math.PI / 2;
    for (const m of parts) {
      m.layers.set(N);
      wheel.add(m);
    }
    wheel.position.set(MANIFOLD.x + 0.12, MANIFOLD.y + 1.52, MANIFOLD.z);
    wheel.rotation.y = Math.PI / 2;
    sections[3].group.add(wheel);
  }

  // =================================================================================================
  // Flush, plants, wear, atmosphere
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
      mesh.setColorAt(i, c.copy(f.color).multiplyScalar(0.62 + rand() * 0.24));
    });
    mesh.name = 'spine-plants';
    mesh.layers.set(T);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    s.group.add(mesh);
    plantMeshes.push(mesh);
  }

  const wearRand = seededRandom(9107);
  const wearNow = [];
  const wearThen = [];
  {
    const at = (lo, hi) => lo + (hi - lo) * wearRand();
    const scatter = (list, x0, z0, x1, z1, y, count, kinds, size = [0.9, 2.3]) => {
      for (let i = 0; i < count; i++) {
        const w = at(size[0], size[1]);
        const half = w * 0.71; // any turn stays on the patch
        list.push({ kind: kinds[Math.floor(wearRand() * kinds.length)], w, h: w, turn: wearRand() * 6.28, x: X(at(x0 + half, x1 - half)), y: y + 0.01, z: at(z0 + half, z1 - half) });
      }
    };
    const GRIME = ['oil', 'scuff', 'scuff', 'scorch'];
    scatter(wearNow, 0, -9, 9.2, 9, 0, 10, GRIME);
    scatter(wearNow, 14.4, -5.6, 24.6, 5.6, 0, 9, GRIME);
    scatter(wearNow, 29.4, -10, 34, 10, 0, 7, GRIME);
    scatter(wearNow, 35, -8.6, 53, 8.6, 0, 12, GRIME);
    scatter(wearNow, 55, -8, 65.4, 8, DECK_Y, 10, GRIME);
    scatter(wearNow, 67, -12, 75.6, 12, DECK_Y, 12, GRIME);
    scatter(wearNow, 94.6, -12, 101.6, 12, DECK_Y, 12, GRIME);
    scatter(wearNow, 76, -15.8, 94, -9.4, DECK_Y, 9, GRIME);
    scatter(wearNow, 107, -9.8, 129.6, 9.8, CROWN_Y, 18, GRIME);
    // What the charge on the service locks left behind.
    for (const s of [-1, 1]) wearNow.push({ kind: 'scorch', x: X(124), y: CROWN_Y + 0.012, z: s * 9.4, w: 1.4, h: 1.4, turn: 0.7 });
    // Rust and mineral runs down the concrete under the pipe brackets.
    for (const r of [ATRIUM, SLUICE, SPILLWAY, CROWN]) {
      for (const s of [-1, 1]) {
        for (let x = r.minX + 1.5; x < r.maxX - 1.2; x += 2.6) {
          if (wearRand() < 0.28 || (r === CROWN && Math.abs(x - DOORS.breachN.x) < 3)) continue;
          const h = at(2.6, 4.0);
          wearNow.push({ kind: 'rust', x, y: r.floorY + 5.3 - h / 2, z: s * (r.halfZ - 0.045), w: at(1.1, 1.9), h, wall: [0, -s] });
        }
      }
    }
    // 2411 is a building site: boots, sawdust and dragged boards.
    for (const [x0, x1, y, n] of [[1, 16, 0, 6], [24, 33, 0, 4], [36, 53, 0, 5], [67, 75, DECK_Y, 4], [94.6, 101, DECK_Y, 4], [107, 117, CROWN_Y, 4]]) scatter(wearThen, x0, -5, x1, 5, y, n, ['scuff'], [1.0, 2.0]);
  }
  const wear = createWear([[T, wearThen], [N, wearNow]], wearRand);
  root.add(...wear.meshes);

  // Sun through the 2411 skylights, along the key light (render/lighting.js): +X and +Z, down.
  const sunShafts = [];
  const SUN = [17, -19, 11];
  function sunShaft(x, z, top, floor, width, gain = 0.055) {
    const k = (top - floor - 0.05) / -SUN[1];
    sunShafts.push({ top: [X(x), top, z], bottom: [X(x) + SUN[0] * k, floor + 0.05, z + SUN[2] * k], width, color: '#ffdc9e', gain, across: [0.55, -0.85] });
  }
  for (let x = -6; x < 22; x += 4) sunShaft(x, -9.5 + (x % 3), 14.6, 0, 2.4);
  for (const [x, z] of [[33, -7], [36, -9], [39, -5], [42, -9], [34.5, -3]]) sunShaft(x, z, 21.6, 0, 1.8, 0.05);
  for (let x = 60; x < 94; x += 4.2) sunShaft(x, -13 + (x % 5) * 0.8, 27.4, DECK_Y, 2.8);
  for (let x = 101; x < 122; x += 4.2) sunShaft(x, -10 + (x % 4) * 0.7, 31.4, CROWN_Y, 2.8);
  // Cold shafts down from the 2650 roof panels and sodium cones under the lamps.
  const cones = [];
  const cone = (x, top, floor, z, w, color, gain) => {
    for (const across of [[1, 0], [0, 1], [0.7, 0.7]]) cones.push({ top: [X(x), top, z], bottom: [X(x), floor + 0.1, z], width: w, spread: 3.2, color, gain, across });
  };
  for (const [x, y, z, f] of [[5.4, 6.3, 0, 0], [19.6, 6.3, 0, 0], [31.4, 5.9, 2.4, 0], [60.4, 16.5, 0, DECK_Y], [71, 17.9, -5, DECK_Y], [97, 17.9, 6, DECK_Y], [110, 23.7, 3, CROWN_Y], [115, 23.7, -5, CROWN_Y]]) cone(x, y, f, z, 0.8, '#ff9440', 0.07);
  for (const [x, y, f] of [[14.5, 14, -3.6], [44, 21, 0], [81, 27, 8.4], [101, 27, DECK_Y], [120, 31, CROWN_Y]]) cone(x, y, f, 0, 2.2, '#8cc8ec', 0.035);
  const shaftsThen = createLightShafts(sunShafts, T);
  const shaftsNow = createLightShafts(cones, N);
  const volume = (r, count, color, gain, size, low = 0.3) => ({ min: [r.minX, r.floorY + low, -r.halfZ + 1], max: [r.maxX, Math.min(r.height, r.floorY + 11), r.halfZ - 1], count, color, gain, size });
  const motesThen = createMotes([volume(ATRIUM, 180, '#ffe6b0', 0.9, 0.03), volume(SHAFT, 160, '#ffe0a0', 0.9, 0.03), volume(SPILLWAY, 260, '#ffe6b0', 0.9, 0.032), volume(CROWN, 200, '#ffe6b0', 0.9, 0.032)], T, rand);
  const motesNow = createMotes([volume(ATRIUM, 170, '#9fd4f0', 0.5, 0.026, -3), volume(SHAFT, 170, '#9fd4f0', 0.5, 0.026), volume(SPILLWAY, 280, '#9fd4f0', 0.55, 0.028, -3), volume(CROWN, 200, '#a8d8f0', 0.55, 0.028)], N, rand);
  root.add(shaftsThen, shaftsNow, motesThen, motesNow);

  const falls = createWaterfalls([
    { x: X(11.4), z: -8.4, top: 14.8, bottom: SUMP_WATER_Y, width: 2.6, turn: 0.2 },
    { x: X(27), z: 8.6, top: 14.8, bottom: SUMP_WATER_Y, width: 2.0, turn: -0.3 },
    { x: X(44), z: -3.4, top: 21.6, bottom: 0, width: 1.8, turn: 0.15 },
    { x: X(47.2), z: 3.2, top: 21.6, bottom: 0, width: 1.2, turn: 1.3 },
    { x: X(65.6), z: -5.45, top: DECK_Y + 3.2, bottom: DECK_Y, width: 4.4, turn: Math.PI / 2, gain: 0.9 },
    { x: X(82.4), z: -5.2, top: 22.7, bottom: BASIN_WATER_Y, width: 3.6, turn: 1.3 },
    { x: X(82.6), z: 6.0, top: 22.7, bottom: BASIN_WATER_Y, width: 2.4, turn: 1.7 },
    { x: X(91.2), z: 5.4, top: 22.9, bottom: BASIN_WATER_Y, width: 2.8, turn: 1.4 },
    { x: X(91.2), z: -6.4, top: 22.9, bottom: BASIN_WATER_Y, width: 2.0, turn: 1.75 },
    { x: X(113), z: -12.4, top: 31.6, bottom: CROWN_Y, width: 3.4 },
    { x: X(116.4), z: 12.4, top: 31.6, bottom: CROWN_Y, width: 3.4 },
    { x: X(128), z: -12.4, top: 31.6, bottom: CROWN_Y, width: 2.4 },
  ], N);
  root.add(falls.mesh);

  const wetMist = (x, y, z, length, size, opacity, spread = 1.8) => ({ x: X(x), y, z, dir: [0, 1, 0], length, size, spread, rate: 0.15, opacity, color: '#9fc0d0' });
  const jet = (x, y, z, dir, length = 3.2, opacity = 0.24) => ({ x: X(x), y, z, dir, length, size: 0.34, rate: 0.7, opacity });
  const vents = createSteamSystem({
    layer: N,
    high: quality !== 'Low',
    jets: [
      wetMist(11.4, SUMP_WATER_Y + 0.2, -7.4, 3.6, 1.2, 0.2), wetMist(27, SUMP_WATER_Y + 0.2, 7.6, 3.4, 1.1, 0.18),
      jet(7.6, 5.4, -11.0, [0.2, -0.5, 1]), jet(31, 5.4, 11.0, [-0.3, -0.4, -1]),
      wetMist(44, 0.2, -3.2, 3.0, 1.0, 0.18), jet(51.4, 9.2, -5.4, [-1, -0.2, 0.3]), jet(37, 4.4, 3.4, [1, 0.1, -0.2]),
      wetMist(82.4, BASIN_WATER_Y + 0.2, -4.4, 4.6, 1.6, 0.24, 2.4), wetMist(82.6, BASIN_WATER_Y + 0.2, 5.4, 4.4, 1.5, 0.22, 2.2),
      wetMist(91.2, BASIN_WATER_Y + 0.2, 0, 4.4, 1.5, 0.2, 3.4), jet(74, 17.4, -14.8, [0.2, -0.5, 1], 3.6), jet(98, 17.4, 14.6, [-0.2, 0.5, -1], 3.4),
      jet(118, CROWN_Y + 3.2, -1.6, [-0.8, 0.2, -1], 2.8), wetMist(113, CROWN_Y + 0.1, -11.4, 2.4, 0.9, 0.16), wetMist(116.4, CROWN_Y + 0.1, 11.4, 2.4, 0.9, 0.16),
    ],
  });
  // The release: columns off the manifold, jets on both service locks.
  const mx = MANIFOLD_CORE.x - ORIGIN_X;
  const purgeSteam = createSteamSystem({
    layer: N,
    high: quality !== 'Low',
    jets: [
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => ({ x: X(mx + a * 1.5), y: CROWN_Y + 5.4, z: b * 1.5, dir: [a * 0.35, 1, b * 0.35], length: 8.5, size: 1.2, spread: 0.8, rate: 1.0, opacity: 0.4, color: '#c4dce8' })),
      ...[-1, 1].flatMap((s) => [-1.7, 1.7].map((d) => ({ x: X(124 + d), y: CROWN_Y + 3.5, z: s * 12.8, dir: [d * -0.1, -0.5, -s], length: 3.8, size: 0.46, spread: 0.3, rate: 1.3, opacity: 0.38, color: '#dfe8ea' }))),
    ],
  });
  purgeSteam.setStrength(0);
  root.add(vents.object, purgeSteam.object);

  let purge = 0; // 0 idle .. 1 full
  let purgeTarget = 0;
  let flow = 0.35; // how hard the water comes down
  let flowTarget = 0.35;
  let gateK = 0;
  let gateTarget = 0;
  let valveTurn = 0;
  let valveTarget = 0;
  let low = false;

  function setQuality(tier) {
    low = tier === 'Low';
    for (const o of [shaftsThen, shaftsNow]) o.visible = !low;
    for (const m of [motesThen, motesNow]) m.geometry.setDrawRange(0, low ? 160 : Infinity);
    for (const s of [vents, purgeSteam]) s.setDetail(!low);
  }
  setQuality(quality);

  function tick(dt) {
    if (dt <= 0) return;
    time.value += dt;
    const t = time.value;
    palette.syncTextures();
    for (const d of Object.values(doors)) {
      const target = d.open ? 1 : 0;
      if (d.k === target) continue;
      d.k = target > d.k ? Math.min(1, d.k + dt * 3.6) : Math.max(0, d.k - dt * 3.6);
      poseDoor(d);
    }
    purge += (purgeTarget - purge) * Math.min(1, dt * (purgeTarget > purge ? 2.6 : 0.5));
    if (purge < 0.004 && purgeTarget === 0) purge = 0;
    flow += (Math.max(flowTarget, purge) - flow) * Math.min(1, dt * 1.6);
    gateK += (gateTarget - gateK) * Math.min(1, dt * 1.4);
    gate.position.y = DECK_Y + gateK * 3.2;
    valveTurn += (valveTarget - valveTurn) * Math.min(1, dt * 3.2);
    wheel.rotation.x = valveTurn;
    hoist.position.y = 8 + 6.5 * Math.sin(t * 0.16);
    load.rotation.y = 0.35 + 0.22 * Math.sin(t * 0.23);
    load.rotation.z = 0.012 * Math.sin(t * 0.9);
    palette.own.alarmGlow.emissiveIntensity = purge > 0.05 ? 0.4 + 5 * purge * (0.5 + 0.5 * Math.sin(t * 7.5)) : 0.25;
    palette.own.emberGlow.emissiveIntensity = 0.7 + 0.1 * Math.sin(t * 3.1) + purge * 0.9;
    vents.update(t);
    purgeSteam.update(t);
    purgeSteam.setStrength(purge * 1.2);
    falls.update(t, flow);
    for (const m of [shaftsThen, shaftsNow, motesThen, motesNow]) m.material.uniforms.uTime.value = t;
  }

  /** Draws the section the camera is in and its neighbours, minus what a shut door or wall hides. */
  let warming = false;
  function updateView(cameraPos) {
    const here = sectionFor(cameraPos.x);
    sections.forEach((s, i) => (s.group.visible = warming || Math.abs(i - here) <= 1));
  }

  // Soft effects must stay out of the ambient occlusion depth pass.
  const softFx = [shaftsThen, shaftsNow, motesThen, motesNow, vents.object, purgeSteam.object, falls.mesh];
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
    id: 'spine',
    root,
    collision: { then, now },
    bounds: { minX: ATRIUM.minX, maxX: LIFT.maxX, minZ: -18.6, maxZ: 18.6, lidY: CROWN.height },
    spawn: SPAWNS.lift,
    denialSpots: [
      { id: 'atrium-sump', x: X(12), y: 0, z: 0, description: 'Lobby terrace in THEN, open sump in NOW' },
      { id: 'atrium-footing', x: X(20.2), y: 0, z: 0, description: 'Pressure pier in NOW, open footing in THEN' },
      { id: 'spillway-basin', x: X(83), y: DECK_Y, z: 5, description: 'Glass floor in THEN, flooded basin in NOW' },
    ],
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: FOG_VOLUMES,
    mistFloorFor,
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: { mergedMeshCount: meshCount, plants: plantCount, thenBoxCount: then.boxes.length, nowBoxCount: now.boxes.length },
    setQuality,
    updateView,
    setVisible(visible) {
      root.visible = Boolean(visible);
    },
    /** Warmup: every section and hidden system on for one frame, so its programs compile behind the loading card. */
    setWarmupVisible(visible) {
      warming = visible;
      if (visible) updateView(SPAWNS.lift);
      liftShaft.setWarmupVisible(visible);
      purgeSteam.setStrength(visible ? 1 : 0);
    },
    setDoorOpen,
    isDoorOpen: (id) => Boolean(doors[id]?.open),
    setCacheUsed(id, used) {
      if (cacheLamps[id]) cacheLamps[id].visible = !used;
    },
    /** The sluice gate: shut, a trickle; up, the spillway runs. */
    setSluice(open, { immediate = false } = {}) {
      gateTarget = open ? 1 : 0;
      flowTarget = open ? 0.7 : 0.35;
      if (immediate) {
        gateK = gateTarget;
        flow = flowTarget;
      }
    },
    /** 0..1. The steam, water and alarm lamps ease towards it. */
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
      for (const m of plantMeshes) m.dispose();
      wear.dispose();
      falls.dispose();
      for (const s of [vents, purgeSteam]) s.dispose();
      palette.dispose();
    },
  };
}
