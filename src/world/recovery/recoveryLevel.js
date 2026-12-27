/**
 * Level 5, RECOVERY: geometry for both eras (see layout.js for the plan). Returns the same shape as
 * buildSpineLevel, so player, shift, enemies and the debug hook do not care which level they are in.
 * Unlike the levels before it, both eras stand under roofs that throw shadows: the 2650 roof is cut with lamp
 * wells and the 2411 north wall with tall windows, and the shadowed key light only comes in through those.
 * This file is the shell and what moves; labDressing.js and libraryDressing.js furnish it, notices.js writes on
 * it and power.js is everything that runs on 2650's grid.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { createFoliageClusterGeometry, LAYER_NOW, LAYER_THEN } from '../levelMerrow.js';
import { createSteamSystem } from '../../fx/steam.js';
import { createArcCarbineProp } from '../../viewmodel/arcCarbine.js';
import { createLightShafts, createMotes } from '../scrubber/ambience.js';
import { createWear } from '../scrubber/wear.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { createLightPools } from '../harbour/glow.js';
import { emergencyGain, lampGain } from '../../render/recoveryLights.js';
import { createRecoveryMaterials } from './materials.js';
import { buildDevice, dressLab } from './labDressing.js';
import { buildRegulator, dressLibrary } from './libraryDressing.js';
import { createNotices } from './notices.js';
import { createCopyScreen, createPanels, onPower } from './power.js';
import { createProps } from './props.js';
import { DUST, STENCILS, STENCIL_ROWS } from './atlas.js';
import {
  ARMOR, BLOCKS, CACHES, CELLS, CONSOLE, CORE, COVER, COVER_POINTS, CURTAIN, DECON, DOORS, DOOR_H, DOOR_HALF, FLOORS,
  FOG_VOLUMES, GALLERY_Y, INTAKE, INTERLOCK, LIFT, ORIGIN_X, RACK, RAILS, SPAWNS, STAIRS, TRENCH, TRENCH_Y, VALVE,
  VESSEL, mistFloorFor, sectionFor, stairSteps,
} from './layout.js';

const N = LAYER_NOW;
const T = LAYER_THEN;
const BOTH = [T, N];
const RAIL_H = 1.3; // higher than a jump
const NO_SHADOW = { castShadow: false };
const FLAT = { castShadow: false, receiveShadow: true };
const GHOST = { castShadow: false, receiveShadow: false };
const X = (x) => ORIGIN_X + x;
/** Lamps, screens and glass: they neither throw a shadow nor take one. */
const GLOWS = new Set(['beaconRed', 'beaconAmber', 'lampWell', 'cellStrip', 'vesselGlow', 'scanTeal', 'floodGlow', 'liftGlow', 'screenGlow', 'emberGlow', 'servers', 'cellGlass', 'glassPane', 'lampLight', 'lampShade', 'aidGreen']);
const WEST = -Math.PI / 2; // a sign on an east wall, read by someone walking east
const STYLE = {
  library: { bg: '#1f3a2c', fg: '#f0dfb4', accent: '#c99a4e', serif: true, glow: 0.1 },
  asf: { bg: '#0d0f10', fg: '#ffa63c', glow: 0.7 },
  alert: { bg: '#140504', fg: '#ff4a2c', glow: 0.95 },
  lab: { bg: '#2b3a38', fg: '#c3c8b2', accent: '#a9a184', glow: 0.09, worn: true }, // the program's own enamel plates
};
const SUN = [7, -18.4, 26]; // along the 2411 key light (render/recoveryLights.js)
const KEY = [-0.8, -27, 5.4]; // along the 2650 one

/** Lamp wells per 2650 roof: rows of [x0, x1, [[z0, z1], ...]]. */
const WELLS = [
  [INTAKE, [[3.0, 5.4, [[-1.3, 1.3]]], [11.4, 13.4, [[-4.6, -2.2], [2.0, 4.4]]], [20.6, 23.8, [[-6.6, -4.2], [1.0, 3.2]]], [29.4, 31.6, [[-2.4, 0.6]]]]],
  [CELLS, [[39, 42, [[-7, -4], [3, 6]]], [47, 50, [[-1.8, 1.8]]], [54.4, 57.2, [[-9.4, -6.4], [4.4, 7.4]]], [61.6, 64.6, [[-3.6, 0]]], [69.4, 72, [[-7.4, -4.8], [2.4, 5.2]]]]],
  [DECON, [[76.4, 78.8, [[-3.4, -0.8], [1.2, 3.6]]], [86.4, 89.4, [[-8.6, -6.0], [3.0, 5.4]]], [92.2, 94.4, [[-2.4, 0.4]]], [99.4, 102, [[-3.8, -1.2], [1.6, 4.2]]]]],
  [CORE, [[107.6, 110.4, [[-6, -2.8], [2, 5.2]]], [114.8, 117.4, [[-2.6, 0.8]]], [120.6, 125.4, [[-13.4, -10], [-3.6, 1.2], [6.4, 9.6]]], [130.4, 133.6, [[-7.4, -4], [3, 6.4]]], [136.6, 139, [[-2.6, 0.8]]]]],
];

export function buildRecoveryLevel({ scene, kit, quality = 'High' }) {
  const notices = createNotices([T, N], { size: quality === 'Low' ? 1024 : 2048 });
  const root = new THREE.Group();
  root.name = 'level-recovery';
  const then = new CollisionWorld('recovery-then');
  const now = new CollisionWorld('recovery-now');
  const worldOf = (layer) => (layer === T ? then : now);
  const layerOf = (timeline) => (timeline === 1 ? N : T);
  const time = { value: 0 };
  const rand = seededRandom(26500905);
  const palette = createRecoveryMaterials(kit.materials, time, seededRandom(5511));
  palette.maps.books.map.repeat.set(1, 2);
  palette.maps.books.normalMap.repeat.set(1, 2);
  const mats = { ...kit.materials, ...palette.own };
  const owned = []; // geometries, materials and textures to dispose

  const newBatcher = () => {
    const b = kit.createBatcher();
    b.materials = mats;
    // Every mix of shadow flags is a mesh of its own, so keep to one for what glows and two for the rest.
    const add = b.push.bind(b);
    b.push = (layer, key, geometry, o = {}) => {
      const lit = GLOWS.has(key);
      const castShadow = !lit && (o.castShadow ?? true);
      return add(layer, key, geometry, { ...o, castShadow, receiveShadow: !lit });
    };
    return b;
  };
  const roomOf = (name) => {
    const group = new THREE.Group();
    group.name = `recovery-${name}`;
    root.add(group);
    // Small things (books, papers, mugs) go in here: left out on Low and in the rooms next door.
    const fine = new THREE.Group();
    group.add(fine);
    return { group, fine, batcher: newBatcher(), foliage: [] };
  };
  // One batch per room, so what is far behind or ahead costs nothing. The walls between them, with their doors,
  // are batches of their own: a room behind a shut door is not drawn, the wall in front of it is.
  const sections = [0, 1, 2, 3].map((i) => roomOf(`section-${i}`));
  const gates = ['cells', 'decon', 'core'].map((door) => ({ ...roomOf(`gate-${door}`), door, x: DOORS[door].x }));
  const outside = { group: new THREE.Group(), batcher: newBatcher(), foliage: [] };
  root.add(outside.group);
  let sec = sections[0];
  let batcher = sec.batcher;
  /** Build in room 0..3, in the wall `gate-0`..`gate-2`, or `out` of doors. */
  const section = (i) => {
    sec = i === 'out' ? outside : typeof i === 'string' ? gates[Number(i.at(-1))] : sections[i];
    batcher = sec.batcher;
  };

  // --- Builders: boxes from min and max corners -----------------------------------------------------
  const vis = (layer, mat, x0, y0, z0, x1, y1, z1, opts = {}) =>
    batcher.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, opts.bevel ? { segments: 1, ...opts } : opts);
  const col = (layer, x0, y0, z0, x1, y1, z1, id, tag = 'wall', extra = {}) => worldOf(layer).addBox(x0, y0, z0, x1, y1, z1, { id: `l5-${id}`, tag, ...extra });
  function solid(layer, mat, x0, y0, z0, x1, y1, z1, id, tag = 'wall', opts = {}) {
    vis(layer, mat, x0, y0, z0, x1, y1, z1, opts);
    return col(layer, x0, y0, z0, x1, y1, z1, id, tag);
  }
  const cyl = (layer, mat, x, y, z, r0, r1, h, seg = 12, opts = {}) => batcher.addCylinder(layer, mat, x, y, z, r0, r1, h, seg, opts);
  const pipeX = (layer, mat, x0, x1, y, z, r, opts = {}) => cyl(layer, mat, (x0 + x1) / 2, y, z, r, r, x1 - x0, 12, { rot: [0, 0, Math.PI / 2], ...opts });
  const pipeZ = (layer, mat, z0, z1, x, y, r, opts = {}) => cyl(layer, mat, x, y, (z0 + z1) / 2, r, r, z1 - z0, 12, { rot: [Math.PI / 2, 0, 0], ...opts });
  function bar(layer, mat, a, b, size, opts = NO_SHADOW) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const flat = Math.hypot(d[0], d[2]);
    batcher.addBox(layer, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, Math.hypot(flat, d[1]), size, size, { rot: [0, Math.atan2(-d[2], d[0]), Math.atan2(d[1], flat)], ...opts });
  }
  /** `f(lo, hi)` with the two values in order: for pieces mirrored on the z axis. */
  const span = (a, b) => [Math.min(a, b), Math.max(a, b)];

  /** A painted board, `w` metres wide, on a thin backing plate. `rotY` turns its face from +z. */
  function sign(layer, lines, w, x, y, z, rotY, style = {}) {
    notices.sign(sec.group, layer, lines, w, x, y, z, rotY, style);
    const [nx, nz] = [Math.sin(rotY), Math.cos(rotY)];
    const h = w * 0.3125;
    const [hx, hz] = Math.abs(nx) > 0.5 ? [0.018, w / 2 + 0.02] : [w / 2 + 0.02, 0.018];
    vis(layer, layer === N ? 'pipeDark' : 'walnut', x - nx * 0.024 - hx, y - h / 2 - 0.02, z - nz * 0.024 - hz, x - nx * 0.024 + hx, y + h / 2 + 0.02, z - nz * 0.024 + hz, NO_SHADOW);
  }
  const note = (layer, kind, w, x, y, z, o) => notices.note(sec.group, layer, kind, w, x, y, z, o);

  const LEAVES = ['#7d6a24', '#a8702a', '#b4531f', '#8c3a1c', '#5d6a2c'].map((c) => new THREE.Color(c));
  const leaf = (x, y, z, s, tilt = 0.5) =>
    sec.foliage.push({ x, y, z, s, sy: s * (0.8 + rand() * 0.5), ry: rand() * 6.28, tilt: (rand() - 0.5) * tilt, color: LEAVES[Math.floor(rand() * LEAVES.length)] });
  function tree(x, y, z, h, spread, count) {
    cyl(T, 'treeBark', x, y + h / 2, z, 0.05 * spread, 0.11 * spread, h, 7);
    for (let i = 0; i < count; i++) {
      const a = rand() * 6.28;
      const r = rand() * spread;
      leaf(x + Math.cos(a) * r, y + h + (rand() - 0.25) * spread * 0.9 - r * 0.3, z + Math.sin(a) * r, (0.6 + rand() * 0.5) * Math.max(0.8, spread * 0.62));
    }
  }

  const beacons = []; // rotating lockdown lamps
  function beacon(x, y, z, { red = true, wall = 0 } = {}) {
    cyl(N, 'pipeDark', x, y, z, 0.17, 0.2, 0.1, 14, NO_SHADOW);
    cyl(N, red ? 'beaconRed' : 'beaconAmber', x, y - 0.15, z, 0.12, 0.13, 0.2, 14, GHOST);
    for (let i = 0; i < 4; i++) bar(N, 'pipeDark', [x + Math.cos(i * 1.57) * 0.17, y, z + Math.sin(i * 1.57) * 0.17], [x + Math.cos(i * 1.57) * 0.13, y - 0.3, z + Math.sin(i * 1.57) * 0.13], 0.018);
    beacons.push({ x, y: y - 0.15, z, red, section: sections.indexOf(sec), wall });
  }

  // =================================================================================================
  // Floors, galleries, stairs, rails
  // =================================================================================================
  for (const f of FLOORS) {
    section(sectionFor((f.minX + f.maxX) / 2));
    const layer = layerOf(f.timeline);
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y } = f;
    if (f.kind === 'deck' || f.kind === 'terrazzo') {
      col(layer, x0, y - 7, z0, x1, y, z1, f.id, 'floor');
      vis(layer, f.kind, x0, y - 0.4, z0, x1, y, z1, { ...FLAT, boxUvScale: f.kind === 'deck' ? 0.3 : 0.5 });
      continue;
    }
    col(layer, x0, y - 0.18, z0, x1, y, z1, f.id, 'floor');
    const inner = z0 < 0 ? z1 : z0;
    if (f.kind === 'grate') {
      vis(N, 'grate', x0, y - 0.07, z0, x1, y, z1, { boxUvScale: 0.6 });
      for (const [a, b] of [[z0, z0 + 0.12], [z1 - 0.12, z1]]) vis(N, 'pipeDark', x0, y - 0.36, a, x1, y - 0.07, b);
      for (let x = x0; x < x1; x += 1.2) vis(N, 'pipeDark', x, y - 0.24, z0, x + 0.09, y - 0.07, z1);
      vis(N, 'safetyYellow', x0, y - 0.34, inner - 0.135, x1, y - 0.12, inner + 0.135, NO_SHADOW);
    } else {
      vis(T, 'warmWood', x0, y - 0.1, z0, x1, y, z1, { boxUvScale: 0.6 });
      vis(T, 'walnut', x0, y - 0.62, inner - 0.12, x1, y - 0.02, inner + 0.12, { boxUvScale: 0.8 });
      vis(T, 'brass', x0, y - 0.66, inner - 0.14, x1, y - 0.6, inner + 0.14, NO_SHADOW);
      vis(T, 'plaster', x0, y - 0.3, z0, x1, y - 0.1, z1, { boxUvScale: 0.4 });
    }
  }
  /** Railing along X with a collider a body cannot jump and a bullet ignores. */
  function rail(layer, x0, x1, z, y, id) {
    const n = Math.max(1, Math.round((x1 - x0) / (layer === T ? 1.5 : 1.9)));
    if (layer === T) {
      vis(T, 'warmWood', x0, y + 1.0, z - 0.07, x1, y + 1.09, z + 0.07);
      vis(T, 'brass', x0, y + 0.1, z - 0.03, x1, y + 0.14, z + 0.03, NO_SHADOW);
      for (let x = x0 + 0.1; x < x1; x += 0.19) cyl(T, 'ironWork', x, y + 0.56, z, 0.013, 0.013, 0.9, 5);
      for (let i = 0; i <= n; i += 2) vis(T, 'walnut', x0 + ((x1 - x0) * i) / n - 0.06, y, z - 0.06, x0 + ((x1 - x0) * i) / n + 0.06, y + 1.16, z + 0.06, { boxUvScale: 1.4 });
    } else {
      for (const [h, r] of [[1.05, 0.032], [0.55, 0.022]]) pipeX(N, h > 1 ? 'piston' : 'pipeDark', x0, x1, y + h, z, r);
      vis(N, 'pipeDark', x0, y, z - 0.02, x1, y + 0.14, z + 0.02);
      for (let i = 0; i <= n; i++) vis(N, 'pipeDark', x0 + ((x1 - x0) * i) / n - 0.03, y, z - 0.03, x0 + ((x1 - x0) * i) / n + 0.03, y + 1.06, z + 0.03);
    }
    col(layer, x0, y, z - 0.07, x1, y + RAIL_H, z + 0.07, id, 'bound', { seeThrough: true });
  }
  /** The same along Z, for the ends of things. */
  function railZ(layer, x, z0, z1, y, id) {
    vis(layer, layer === T ? 'warmWood' : 'pipeDark', x - 0.04, y + 1.0, z0, x + 0.04, y + 1.09, z1);
    vis(layer, layer === T ? 'brass' : 'pipeDark', x - 0.02, y + 0.5, z0, x + 0.02, y + 0.55, z1, NO_SHADOW);
    for (const z of [z0 + 0.05, z1 - 0.05]) vis(layer, layer === T ? 'walnut' : 'pipeDark', x - 0.05, y, z - 0.05, x + 0.05, y + 1.1, z + 0.05);
    col(layer, x - 0.07, y, z0, x + 0.07, y + RAIL_H, z1, id, 'bound', { seeThrough: true });
  }
  for (const r of RAILS) {
    section(sectionFor(r.x0));
    rail(layerOf(r.timeline), r.x0, r.x1, r.z, GALLERY_Y, `rail-${r.id}`);
  }
  for (const s of STAIRS) {
    section(sectionFor(s.from));
    const layer = layerOf(s.timeline);
    const wood = layer === T;
    const open = Math.abs(s.lo) < Math.abs(s.hi) ? s.lo : s.hi; // the side away from the wall
    stairSteps(s).forEach((b, i) => {
      col(layer, b.minX, b.y - 0.36, b.minZ, b.maxX, b.y, b.maxZ, `${s.id}-${i}`, 'floor');
      vis(layer, wood ? 'warmWood' : 'grate', b.minX - 0.03, b.y - 0.07, b.minZ, b.maxX, b.y, b.maxZ, { boxUvScale: 0.6 });
      if (wood) vis(T, 'walnut', b.maxX - 0.04, b.y - 0.3, b.minZ, b.maxX, b.y - 0.07, b.maxZ, { boxUvScale: 1 });
      else vis(N, 'safetyYellow', b.minX - 0.035, b.y - 0.05, b.minZ, b.minX + 0.02, b.y + 0.004, b.maxZ, NO_SHADOW);
      col(layer, b.minX, b.y, open - 0.05, b.maxX, b.y + RAIL_H, open + 0.05, `${s.id}-rail-${i}`, 'bound', { seeThrough: true });
      if (i % 2 === 0) vis(layer, wood ? 'ironWork' : 'pipeDark', b.minX + 0.1, b.y, open - 0.02, b.minX + 0.14, b.y + 1.02, open + 0.02);
    });
    for (const side of [s.lo + 0.05, s.hi - 0.05]) bar(layer, wood ? 'walnut' : 'pipeDark', [s.from, s.y0 - 0.1, side], [s.to, s.y1 - 0.1, side], 0.26, {});
    bar(layer, wood ? 'warmWood' : 'piston', [s.from, s.y0 + 1.06, open], [s.to, s.y1 + 1.06, open], 0.08, {});
  }
  section(1);
  railZ(T, X(47.55), -11.2, -9.05, GALLERY_Y, 'land-t');
  rail(T, X(45), X(47.6), -9.0, GALLERY_Y, 'land-t-s');
  railZ(N, X(49.55), 9.05, 11.2, GALLERY_Y, 'land-n');
  rail(N, X(47), X(49.6), 9.0, GALLERY_Y, 'land-n-s');
  railZ(N, X(45.05), -15, -11.2, GALLERY_Y, 'cat-n-w');
  railZ(N, X(47.05), 11.25, 15, GALLERY_Y, 'cat-s-w');
  railZ(T, X(36.05), -15, -11.2, GALLERY_Y, 'gal-n-w');
  railZ(T, X(36.05), 11.2, 15, GALLERY_Y, 'gal-s-w');
  section(3);
  railZ(T, X(118.55), 10.25, 12.4, GALLERY_Y, 'land-r');
  rail(T, X(116), X(118.6), 10.2, GALLERY_Y, 'land-r-s');
  for (const s of [-1, 1]) {
    const [a, b] = span(s * 12.4, s * 16);
    railZ(T, X(108.05), a, b, GALLERY_Y, `rot-w-${s}`);
    railZ(N, X(112.05), a, b, GALLERY_Y, `core-cat-w-${s}`);
    if (s < 0) railZ(N, X(129.35), a, b, GALLERY_Y, `core-cat-e-${s}`);
  }

  // =================================================================================================
  // Shells
  // =================================================================================================
  /** Cut a wall (in its own u,y plane) round one opening and call `put` with what is left. */
  function around(u0, u1, y0, y1, hole, put) {
    if (!hole) return put(u0, u1, y0, y1, 0);
    put(u0, hole.u0, y0, y1, 1);
    put(hole.u1, u1, y0, y1, 2);
    if (hole.y1 < y1) put(hole.u0, hole.u1, hole.y1, y1, 4);
    return undefined;
  }
  const doorHole = { u0: -DOOR_HALF, u1: DOOR_HALF, y0: 0, y1: DOOR_H };

  /** The armoured surround of a 2650 blast door, standing proud of the wall on the side Holt comes from. */
  function blastFrame(x, side = -1) {
    const [a, b] = span(x, x + side * 0.55);
    for (const s of [-1, 1]) {
      const [z0, z1] = span(s * DOOR_HALF, s * (DOOR_HALF + 0.95));
      vis(N, 'rivet', a, 0, z0, b, DOOR_H + 0.9, z1, { bevel: 0.06, boxUvScale: 0.55 });
      vis(N, 'safetyYellow', a - 0.02, 0.1, s * (DOOR_HALF + 0.14) - 0.13, b + 0.02, DOOR_H, s * (DOOR_HALF + 0.14) + 0.13, NO_SHADOW);
      // Hydraulics: a fat cylinder each side with its hoses; the rods ride on the door.
      const zc = s * (DOOR_HALF + 0.62);
      const xc = x + side * 0.72;
      cyl(N, 'pipeDark', xc, 3.9, zc, 0.19, 0.19, 2.6, 16);
      for (const y of [2.66, 3.5, 4.4, 5.16]) cyl(N, 'piston', xc, y, zc, 0.225, 0.225, 0.1, 16);
      cyl(N, 'rust', xc + side * 0.02, 4.2, zc + s * 0.26, 0.05, 0.05, 2.4, 8);
      vis(N, 'pipeDark', xc - 0.24, 0, zc - 0.24, xc + 0.24, 0.5, zc + 0.24, { bevel: 0.04 });
      cyl(N, 'piston', xc, 1.5, zc, 0.075, 0.075, 2.3, 12);
    }
    vis(N, 'rivetRed', a, DOOR_H, -DOOR_HALF, b, DOOR_H + 0.9, DOOR_HALF, { bevel: 0.06, boxUvScale: 0.55 });
    vis(N, 'pipeDark', a - 0.05, DOOR_H + 0.9, -DOOR_HALF - 1.05, b + 0.05, DOOR_H + 1.12, DOOR_HALF + 1.05);
    vis(N, 'beaconRed', x + side * 0.57 - 0.02, DOOR_H + 0.36, -1.1, x + side * 0.57 + 0.02, DOOR_H + 0.46, 1.1, GHOST);
  }
  /** Cross wall between two rooms, `low` being the lower of the two ceilings. */
  function crossWall(x0, x1, halfZ, height, id, { hole = doorHole, nowOnly = false } = {}) {
    for (const layer of nowOnly ? [N] : BOTH) {
      const lower = layer === N ? 'labPanel' : 'walnut';
      const upper = layer === N ? 'concrete' : 'plaster';
      around(-halfZ, halfZ, 0, height, hole, (a, b, c, d, k) => {
        col(layer, x0, c, a, x1, d, b, `${id}-${k}-${layer}`);
        const mid = Math.min(d, 3.6);
        if (c < mid) vis(layer, lower, x0, c, a, x1, mid, b, { boxUvScale: 0.4 });
        if (d > mid) vis(layer, upper, x0, Math.max(c, mid), a, x1, d, b, { boxUvScale: 0.26 });
      });
      if (layer === T) {
        for (const x of [x0, x1]) {
          vis(T, 'brass', x - 0.05, 3.56, -halfZ, x + 0.05, 3.66, hole ? hole.u0 : halfZ, NO_SHADOW);
          if (hole) vis(T, 'brass', x - 0.05, 3.56, hole.u1, x + 0.05, 3.66, halfZ, NO_SHADOW);
          if (!hole) continue;
          for (const s of [-1, 1]) vis(T, 'walnut', x - 0.14, 0, ...span(s * DOOR_HALF, s * (DOOR_HALF + 0.3)).slice(0, 1), x + 0.14, DOOR_H + 0.3, span(s * DOOR_HALF, s * (DOOR_HALF + 0.3))[1], { boxUvScale: 0.9 });
          vis(T, 'walnut', x - 0.2, DOOR_H, -DOOR_HALF - 0.4, x + 0.2, DOOR_H + 0.42, DOOR_HALF + 0.4, { boxUvScale: 0.9 });
        }
      } else {
        for (let y = 5.2; y < height - 0.6; y += 2.6) for (const x of [x0 - 0.05, x1 + 0.05]) vis(N, 'pipeDark', x - 0.05, y, -halfZ, x + 0.05, y + 0.16, halfZ);
        if (hole) {
          blastFrame(x0, -1);
          blastFrame(x1, 1);
        }
      }
    }
  }

  /** 2650 side wall: riveted plate to head height, raw concrete over it, buttresses, trays and pipes. */
  function sideWallNow(room, s, id, { hole = null, bay = 4, cellsBelow = false } = {}) {
    const { minX, maxX, halfZ, height } = room;
    const inner = s * halfZ;
    const [lo, hi] = span(inner, s * (halfZ + 0.6));
    around(minX - 0.6, maxX + 0.6, 0, height, hole, (a, b, c, d, k) => {
      col(N, a, c, lo, b, d, hi, `${id}-${k}`);
      const mid = Math.min(3.2, d);
      if (c < mid) vis(N, 'labPanel', a, c, lo, b, mid, hi, { boxUvScale: 0.42 });
      if (d > mid) vis(N, 'concrete', a, Math.max(c, mid), lo, b, d, hi, { boxUvScale: 0.24 });
    });
    const bays = Math.round((maxX - minX) / bay);
    const face = (d) => span(inner, inner - s * d);
    for (let i = 0; i <= bays; i++) {
      const x = minX + ((maxX - minX) * i) / bays;
      if (hole && x > hole.u0 - 0.9 && x < hole.u1 + 0.9) continue;
      const [b0, b1] = face(0.5);
      vis(N, 'concrete', x - 0.38, cellsBelow ? GALLERY_Y : 0, b0, x + 0.38, height, b1, { bevel: 0.05, boxUvScale: 0.3 });
      if (!cellsBelow) {
        // Solid a little short of its face, so nobody walking their bounds along the wall is caught on it.
        col(N, x - 0.38, 0, face(0.28)[0], x + 0.38, height, face(0.28)[1], `${id}-pier-${i}`);
        const [p0, p1] = face(0.62);
        vis(N, 'pipeDark', x - 0.46, 0, p0, x + 0.46, 0.55, p1, { bevel: 0.03 });
        vis(N, 'safetyYellow', x - 0.4, 0.62, face(0.53)[0], x + 0.4, 0.86, face(0.53)[1], NO_SHADOW);
      }
      // A knee brace up into the roof beam.
      const y = height - 0.7;
      bar(N, 'pipeDark', [x, y - 1.7, inner - s * 0.45], [x, y, inner - s * 2.1], 0.24, {});
    }
    // The program's painted dado and its brass rail, a kick plate, and grilles low in the panels.
    if (!cellsBelow) {
      const parts = hole ? [[minX, hole.u0 - 1.0], [hole.u1 + 1.0, maxX]] : [[minX, maxX]];
      for (const [a, b] of parts) {
        vis(N, 'labPaint', a, 1.16, ...face(0.02).slice(0, 1), b, 1.42, face(0.02)[1], NO_SHADOW);
        vis(N, 'oldBrass', a, 1.02, ...face(0.05).slice(0, 1), b, 1.06, face(0.05)[1], NO_SHADOW);
        vis(N, 'pipeDark', a, 0, ...face(0.04).slice(0, 1), b, 0.2, face(0.04)[1], NO_SHADOW);
        vis(N, 'pipeDark', a, 3.14, ...face(0.07).slice(0, 1), b, 3.26, face(0.07)[1], NO_SHADOW);
      }
      for (let i = 0; i < bays; i += 2) {
        const x = minX + ((maxX - minX) * (i + 0.5)) / bays;
        if (hole && Math.abs(x - (hole.u0 + hole.u1) / 2) < 3.4) continue;
        for (let g = 0; g < 7; g++) vis(N, 'pipeDark', x - 0.5, 0.3 + g * 0.08, ...face(0.045).slice(0, 1), x + 0.5, 0.34 + g * 0.08, face(0.045)[1], NO_SHADOW);
      }
    }
    // Cable tray and pipes, high up, with drops into boxes on the wall.
    const y = Math.min(height - 1.9, cellsBelow ? 8.6 : 5.4);
    vis(N, 'pipeDark', minX, y, ...face(1.15).slice(0, 1), maxX, y + 0.05, face(0.5)[1] - (s > 0 ? 0 : 0));
    for (const d of [0.5, 1.13]) vis(N, 'pipeDark', minX, y, inner - s * d - 0.02, maxX, y + 0.16, inner - s * d + 0.02);
    for (let k = 0; k < 4; k++) pipeX(N, k % 2 ? 'screenDead' : 'rust', minX, maxX, y + 0.1 + (k % 2) * 0.03, inner - s * (0.62 + k * 0.13), 0.045 + (k % 3) * 0.012, NO_SHADOW);
    pipeX(N, 'pipePaint', minX, maxX, y + 0.62, inner - s * 0.86, 0.17);
    for (let x = minX + 1.2; x < maxX; x += 3.1) cyl(N, 'pipeDark', x, y + 0.62, inner - s * 0.86, 0.23, 0.23, 0.12, 14, { rot: [0, 0, Math.PI / 2] });
    if (!cellsBelow) {
      for (let i = 0; i < bays; i++) {
        const x = minX + ((maxX - minX) * (i + 0.5)) / bays;
        if (hole && Math.abs(x - (hole.u0 + hole.u1) / 2) < 3.4) continue;
        const [b0, b1] = face(0.2);
        if (i % 3 === 1) {
          vis(N, 'pipeDark', x - 0.34, 1.3, b0, x + 0.34, 2.3, b1, { bevel: 0.03 });
          vis(N, i % 2 ? 'screenGlow' : 'beaconRed', x - 0.22, 1.9, ...face(0.215).slice(0, 1), x + 0.05, 2.1, face(0.215)[1], GHOST);
          for (const dx of [-0.12, 0.02, 0.14]) cyl(N, 'pipeDark', x + dx, (y + 2.3) / 2, inner - s * 0.1, 0.03, 0.03, y - 2.3, 7, NO_SHADOW);
        } else if (i % 3 === 2) {
          vis(N, 'cellStrip', x - 0.9, 3.36, ...face(0.07).slice(0, 1), x + 0.9, 3.42, face(0.07)[1], GHOST);
          vis(N, 'pipeDark', x - 1.0, 3.42, ...face(0.16).slice(0, 1), x + 1.0, 3.5, face(0.16)[1], NO_SHADOW);
        }
      }
    }
  }

  /** 2411 side wall. North: tall windows between piers, for the sun. South: panelling, cornice, book presses. */
  function sideWallThen(room, s, id, { sill = 2.6, shelves = [] } = {}) {
    const { minX, maxX, halfZ, height } = room;
    const inner = s * halfZ;
    const [lo, hi] = span(inner, s * (halfZ + 0.6));
    const face = (d) => span(inner, inner - s * d);
    const head = height - 0.9;
    col(T, minX - 0.6, 0, lo, maxX + 0.6, height, hi, id);
    const bays = Math.round((maxX - minX) / 4);
    const step = (maxX - minX) / bays;
    if (s < 0) {
      vis(T, 'walnut', minX - 0.6, 0, lo, maxX + 0.6, Math.min(sill, 2.5), hi, { boxUvScale: 0.4 });
      if (sill > 2.5) vis(T, 'plaster', minX - 0.6, 2.5, lo, maxX + 0.6, sill, hi, { boxUvScale: 0.3 });
      vis(T, 'plaster', minX - 0.6, head, lo, maxX + 0.6, height, hi, { boxUvScale: 0.3 });
      vis(T, 'paleStone', minX - 0.6, sill - 0.12, lo - 0.1, maxX + 0.6, sill, hi + 0.14);
      vis(T, 'glassPane', minX, sill, inner - 0.32, maxX, head, inner - 0.28, GHOST);
      for (let i = 0; i <= bays; i++) {
        const x = minX + step * i;
        vis(T, 'plaster', x - 0.55, sill, lo, x + 0.55, head, hi, { boxUvScale: 0.3 });
        vis(T, 'paleStone', x - 0.3, sill, ...face(0.16).slice(0, 1), x + 0.3, height, face(0.16)[1], { bevel: 0.03 });
        if (i === bays) break;
        const c = x + step / 2;
        // Bronze glazing: a mullion, two transoms, thin bars between.
        vis(T, 'creamSteel', c - 0.05, sill, inner - 0.4, c + 0.05, head, inner - 0.2);
        for (const k of [0.36, 0.72]) vis(T, 'creamSteel', x + 0.5, sill + (head - sill) * k - 0.045, inner - 0.38, x + step - 0.5, sill + (head - sill) * k + 0.045, inner - 0.22);
        for (const dx of [-0.72, 0.72]) vis(T, 'creamSteel', c + dx - 0.022, sill, inner - 0.33, c + dx + 0.022, head, inner - 0.27);
        // An arched head: two haunches in the corners.
        for (const e of [-1, 1]) batcher.addBox(T, 'plaster', c + e * (step / 2 - 0.72), head - 0.1, inner - 0.3, 1.3, 0.5, 0.58, { rot: [0, 0, -e * 0.7], boxUvScale: 0.3 });
      }
    } else {
      vis(T, 'walnut', minX - 0.6, 0, lo, maxX + 0.6, 2.5, hi, { boxUvScale: 0.4 });
      vis(T, 'plaster', minX - 0.6, 2.5, lo, maxX + 0.6, height, hi, { boxUvScale: 0.3 });
      for (let i = 0; i <= bays; i++) {
        const x = minX + step * i;
        vis(T, 'walnut', x - 0.3, 0, ...face(0.2).slice(0, 1), x + 0.3, height - 0.5, face(0.2)[1], { boxUvScale: 0.7 });
        vis(T, 'brass', x - 0.34, 2.5, ...face(0.24).slice(0, 1), x + 0.34, 2.62, face(0.24)[1], NO_SHADOW);
      }
    }
    vis(T, 'walnut', minX, 2.5, ...face(0.1).slice(0, 1), maxX, 2.64, face(0.1)[1], { boxUvScale: 1 });
    vis(T, 'walnut', minX, 0, ...face(0.07).slice(0, 1), maxX, 0.24, face(0.07)[1], { boxUvScale: 1 });
    vis(T, 'paleStone', minX, height - 0.5, ...face(0.42).slice(0, 1), maxX, height, face(0.42)[1], { bevel: 0.08 });
    for (const [x0, x1, y0, y1, real = false] of shelves) bookcase(x0, x1, y0, y1, inner, s, 0.5, { real });
  }
  /**
   * Book presses against a wall: walnut carcass, spines from the painted map. `real`: the three shelves at eye
   * level hold books one can count, with the painted ones standing behind them.
   */
  function bookcase(x0, x1, y0, y1, z, s, depth = 0.5, { real = false, solid: hard = true } = {}) {
    const [a, b] = span(z, z - s * depth);
    const [f0, f1] = span(z - s * 0.05, z - s * (depth - 0.09));
    const [r0, r1] = [y0 + 0.9, y0 + 2.1];
    if (real) {
      vis(T, 'books', x0 + 0.05, y0 + 0.24, f0, x1 - 0.05, r0, f1, { boxUvScale: 0.625 });
      vis(T, 'books', x0 + 0.05, r1, f0, x1 - 0.05, y1 - 0.16, f1, { boxUvScale: 0.625 });
      vis(T, 'books', x0 + 0.05, r0, ...span(z - s * 0.01, z - s * (depth - 0.24)).slice(0, 1), x1 - 0.05, r1, span(z - s * 0.01, z - s * (depth - 0.24))[1], { ...FLAT, boxUvScale: 0.625 });
      const cells = Math.max(1, Math.round((x1 - x0) / 1.6));
      for (let k = 0; k <= 3; k++) vis(T, 'walnut', x0 + 0.05, r0 + k * 0.4 - 0.025, Math.min(z - s * 0.01, z - s * (depth - 0.03)), x1 - 0.05, r0 + k * 0.4 + 0.005, Math.max(z - s * 0.01, z - s * (depth - 0.03)), { ...FLAT, boxUvScale: 0.9 });
      for (let k = 0; k < 3; k++) for (let c = 0; c < cells; c++) props.bookRow(x0 + ((x1 - x0) * c) / cells + 0.06, x0 + ((x1 - x0) * (c + 1)) / cells - 0.06, r0 + k * 0.4 + 0.005, z - s * (depth - 0.14), -s, { tall: 0.34, depth: 0.18 });
    } else vis(T, 'books', x0 + 0.05, y0 + 0.24, f0, x1 - 0.05, y1 - 0.16, f1, { boxUvScale: 0.625 });
    vis(T, 'walnut', x0, y0, a, x1, y0 + 0.24, b, { boxUvScale: 0.9 });
    vis(T, 'walnut', x0 - 0.08, y1 - 0.16, Math.min(a, a - (s < 0 ? 0 : 0.08)), x1 + 0.08, y1, Math.max(b, b + (s < 0 ? 0.08 : 0)), { boxUvScale: 0.9 });
    const n = Math.max(1, Math.round((x1 - x0) / 1.6));
    for (let i = 0; i <= n; i++) vis(T, 'walnut', x0 + ((x1 - x0) * i) / n - 0.05, y0, a, x0 + ((x1 - x0) * i) / n + 0.05, y1 - 0.1, b, { boxUvScale: 0.9 });
    vis(T, 'brass', x0, y1 - 0.2, ...span(z - s * depth, z - s * (depth + 0.02)).slice(0, 1), x1, y1 - 0.17, span(z - s * depth, z - s * (depth + 0.02))[1], NO_SHADOW);
    if (hard && y0 < 0.1) col(T, x0, 0, ...span(z, z - s * Math.min(0.3, depth)).slice(0, 1), x1, y1, span(z, z - s * Math.min(0.3, depth))[1], `press-${x0.toFixed(0)}-${z}-${s}`);
  }

  // What the two dressing files add to: stencils and dust, rugs, lamp pools and everything that runs on the grid.
  const paint = [];
  const dust = [];
  const rugs = [];
  const panels = [];
  const mainPools = [];
  const emergencyPools = [];
  const rackUnits = []; // archive racks on the floor of the device hall: { x, z, y0, y1, half, s }
  const bays = []; // the glass fronted bays of the specimen hall
  const chests = [[84.6, -8.6], [89.0, -8.6], [85.0, 1.7], [89.6, 1.7]]; // plan chests in the map room, solid
  const stencil = (cell, x, z, w, turn = 0, y = 0.012) => paint.push({ cell, x, y, z, w, h: w / 2, turn });
  const wallStencil = (cell, x, y, z, w, wall) => paint.push({ cell, x, y, z, w, h: w / 2, wall });
  // The batcher of whichever room is being built, for pieces that need more than a box.
  const push = {
    addBox: (...a) => batcher.addBox(...a),
    addCylinder: (...a) => batcher.addCylinder(...a),
    push: (...a) => batcher.push(...a),
  };
  const props = createProps({ N, T, X, vis, cyl, bar, col, push, current: () => sec, newBatcher, notices, spineMaterial: palette.own.spine, owned });

  const cones = []; // 2650 light through the wells
  const relX = (x) => x - ORIGIN_X;
  /** 2650 roof: a slab with lamp wells cut in it. It throws the shadow that makes the light pools. */
  function roofNow(room, rows, id) {
    const { minX, maxX, halfZ, height } = room;
    const [x0, x1, hz] = [minX - 0.6, maxX + 0.6, halfZ + 0.6];
    col(N, x0, height, -hz, x1, height + 0.6, hz, `roof-n-${id}`, 'ceiling');
    const piece = (a, b, c, d) => b - a > 0.01 && d - c > 0.01 && vis(N, 'concrete', a, height, c, b, height + 0.5, d, { boxUvScale: 0.24 });
    let x = x0;
    for (const [w0, w1, holes] of rows) {
      piece(x, X(w0), -hz, hz);
      let z = -hz;
      for (const [h0, h1] of holes) {
        piece(X(w0), X(w1), z, h0);
        z = h1;
        const [cx, cz] = [(X(w0) + X(w1)) / 2, (h0 + h1) / 2];
        // The well: a steel collar, the lamp panel up inside it, and bars that cut its light into bands.
        for (const e of [X(w0), X(w1)]) vis(N, 'pipeDark', e - 0.08, height - 0.35, h0 - 0.08, e + 0.08, height + 0.05, h1 + 0.08);
        for (const e of [h0, h1]) vis(N, 'pipeDark', X(w0), height - 0.35, e - 0.08, X(w1), height + 0.05, e + 0.08);
        vis(N, 'lampWell', X(w0) + 0.1, height + 0.36, h0 + 0.1, X(w1) - 0.1, height + 0.4, h1 - 0.1, GHOST);
        for (let bx = X(w0) + 0.5; bx < X(w1) - 0.2; bx += 0.62) vis(N, 'pipeDark', bx - 0.045, height - 0.12, h0, bx + 0.045, height + 0.02, h1);
        vis(N, 'pipeDark', X(w0), height - 0.16, cz - 0.05, X(w1), height, cz + 0.05);
        const k = height / 27;
        const wide = Math.min(w1 - w0, h1 - h0);
        for (const across of [[1, 0], [0, 1], [0.7, 0.7], [0.7, -0.7]]) {
          cones.push({ top: [cx, height - 0.1, cz], bottom: [cx + KEY[0] * k, 0.1, cz + KEY[2] * k], width: wide, spread: 1.12, color: '#c4e2f4', gain: 0.052, across });
        }
      }
      piece(X(w0), X(w1), z, hz);
      x = X(w1);
    }
    piece(x, x1, -hz, hz);
    // Downstand beams between the rows, and a duct run off centre with its branches.
    for (let i = 0; i <= Math.round((maxX - minX) / 4); i++) {
      const bx = minX + (4 * i * (maxX - minX)) / (4 * Math.round((maxX - minX) / 4));
      if (rows.some(([a, b]) => relX(bx) > a - 0.45 && relX(bx) < b + 0.45)) continue;
      vis(N, 'concrete', bx - 0.3, height - 0.75, -halfZ, bx + 0.3, height, halfZ, { bevel: 0.05, boxUvScale: 0.3 });
    }
    const duct = halfZ * 0.62;
    cyl(N, 'pipePaint', (minX + maxX) / 2, height - 1.25, duct, 0.42, 0.42, maxX - minX, 18, { rot: [0, 0, Math.PI / 2], boxUvScale: 0.5 });
    for (let bx = minX + 1.5; bx < maxX; bx += 2.8) {
      cyl(N, 'pipeDark', bx, height - 1.25, duct, 0.47, 0.47, 0.1, 18, { rot: [0, 0, Math.PI / 2] });
      vis(N, 'pipeDark', bx - 0.02, height - 0.85, duct - 0.02, bx + 0.02, height, duct + 0.02, NO_SHADOW);
    }
    for (const [dz, r, m] of [[-0.9, 0.1, 'rust'], [-1.2, 0.07, 'pipeDark'], [-1.42, 0.07, 'rust']]) pipeX(N, m, minX, maxX, height - 0.98, duct + dz, r);
  }
  /** 2411 roof: a plaster vault read as coffers between walnut beams. */
  function roofThen(room, id) {
    const { minX, maxX, halfZ, height } = room;
    solid(T, 'plaster', minX - 0.6, height, -halfZ - 0.6, maxX + 0.6, height + 0.5, halfZ + 0.6, `roof-t-${id}`, 'ceiling', { boxUvScale: 0.25 });
    const n = Math.round((maxX - minX) / 4);
    for (let i = 0; i <= n; i++) {
      const x = minX + ((maxX - minX) * i) / n;
      vis(T, 'walnut', x - 0.17, height - 0.55, -halfZ, x + 0.17, height, halfZ, { boxUvScale: 0.6 });
    }
    const m = Math.round(halfZ / 2.4);
    for (let k = -m + 1; k < m; k++) vis(T, 'walnut', minX, height - 0.36, (k * halfZ) / m - 0.1, maxX, height, (k * halfZ) / m + 0.1, { boxUvScale: 0.6 });
  }
  /** A pendant lamp of 2411: brass rod, green enamel shade. */
  function pendant(x, y, z, top) {
    cyl(T, 'brass', x, (y + top) / 2, z, 0.014, 0.014, top - y, 6, NO_SHADOW);
    cyl(T, 'lampShade', x, y - 0.06, z, 0.1, 0.4, 0.26, 18, GHOST);
    cyl(T, 'lampLight', x, y - 0.19, z, 0.33, 0.33, 0.03, 18, GHOST);
    cyl(T, 'brass', x, y + 0.1, z, 0.06, 0.1, 0.08, 12, NO_SHADOW);
  }
  /** A desk lamp with a green glass shade. */
  function deskLamp(x, y, z) {
    cyl(T, 'brass', x, y + 0.02, z, 0.1, 0.12, 0.04, 14, NO_SHADOW);
    cyl(T, 'brass', x, y + 0.2, z, 0.012, 0.012, 0.36, 6, NO_SHADOW);
    cyl(T, 'lampShade', x, y + 0.4, z, 0.07, 0.07, 0.42, 14, { rot: [Math.PI / 2, 0, 0], ...GHOST });
    vis(T, 'lampLight', x - 0.045, y + 0.33, z - 0.18, x + 0.045, y + 0.345, z + 0.18, GHOST);
  }
  /** Server rack with a lit front, standing with its back to a wall. `s`: the side of the room it is on. */
  function rackRow(x0, x1, z, s, h, id) {
    const [a, b] = span(z, z - s * 0.8);
    col(N, x0, 0, a, x1, h, b, id, 'cover');
    vis(N, 'pipeDark', x0, 0, a, x1, h, b, { boxUvScale: 0.6 });
    vis(N, 'servers', x0 + 0.06, 0.14, ...span(z - s * 0.8, z - s * 0.815).slice(0, 1), x1 - 0.06, h - 0.1, span(z - s * 0.8, z - s * 0.815)[1], { ...GHOST, boxUvScale: 0.714 });
    if (sec === sections[3]) for (let x = x0; x < x1 - 0.3; x += 0.7) rackUnits.push({ x: x + 0.35, z: z - s * 0.86, y0: 0.2, y1: h - 0.06, half: 0.28, s });
    for (let x = x0; x <= x1 + 0.01; x += 0.7) vis(N, 'piston', x - 0.02, 0, ...span(z - s * 0.8, z - s * 0.84).slice(0, 1), x + 0.02, h, span(z - s * 0.8, z - s * 0.84)[1], NO_SHADOW);
    for (let x = x0 + 0.35; x < x1; x += 0.7) pipeZ(N, 'screenDead', ...span(z, z - s * 0.5), x, h + 0.08, 0.05, NO_SHADOW);
  }

  // =================================================================================================
  // Era walls and cover, from the plan
  // =================================================================================================
  function glassWall(x0, x1, z0, z1, h) {
    const xc = (x0 + x1) / 2;
    vis(T, 'walnut', x0 - 0.04, 0, z0, x1 + 0.04, 0.8, z1, { boxUvScale: 0.8 });
    vis(T, 'glassPane', xc - 0.02, 0.8, z0, xc + 0.02, h - 0.1, z1, GHOST);
    for (const y of [0.8, 2.3, h - 0.08]) vis(T, 'creamSteel', xc - 0.05, y - 0.04, z0, xc + 0.05, y + 0.05, z1);
    const n = Math.max(1, Math.round((z1 - z0) / 1.25));
    for (let i = 0; i <= n; i++) vis(T, 'creamSteel', xc - 0.045, 0.8, z0 + ((z1 - z0) * i) / n - 0.035, xc + 0.045, h, z0 + ((z1 - z0) * i) / n + 0.035);
  }
  for (const b of BLOCKS) {
    section(sectionFor(b.minX));
    const layer = layerOf(b.timeline);
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, h, kind, id } = b;
    col(layer, x0, 0, z0, x1, h, z1, id, 'wall', kind === 'glass' ? { seeThrough: false } : {});
    const wide = z1 - z0;
    if (kind === 'bulkhead') {
      // Interlocking slabs of plate dropped across the corridor, with rams either side and a scanner in the middle.
      vis(N, 'rivetRed', x0 + 0.1, 0, z0, x1 - 0.1, h, z1, { boxUvScale: 0.4 });
      const n = Math.round(wide / 3.2);
      for (let i = 0; i < n; i++) {
        const [a, c] = [z0 + (wide * i) / n, z0 + (wide * (i + 1)) / n];
        const t = i % 2 ? 0.02 : 0.13;
        vis(N, 'rivet', x0 - t, 0.3, a + 0.07, x1 + t, 4.5, c - 0.07, { bevel: 0.07, boxUvScale: 0.5 });
        for (const x of [x0 - t - 0.03, x1 + t + 0.03]) {
          bar(N, 'pipeDark', [x, 0.6, a + 0.3], [x, 4.2, c - 0.3], 0.13, {});
          bar(N, 'pipeDark', [x, 4.2, a + 0.3], [x, 0.6, c - 0.3], 0.13, {});
          vis(N, 'safetyYellow', x - 0.03, 0.32, a + 0.1, x + 0.03, 0.62, c - 0.1, NO_SHADOW);
        }
        if (i > 0) {
          for (const x of [x0 - 0.26, x1 + 0.26]) {
            cyl(N, 'pipeDark', x, 3.3, a, 0.15, 0.15, 2.8, 14);
            cyl(N, 'piston', x, 1.1, a, 0.085, 0.085, 1.9, 12);
            for (const y of [2.0, 3.3, 4.5]) cyl(N, 'piston', x, y, a, 0.18, 0.18, 0.08, 14);
          }
        }
      }
      // Over the slabs: ribs up to the roof, a header of hoses, and the rams' own reservoir.
      for (let z = z0 + 0.8; z < z1 - 0.3; z += 1.6) {
        for (const [a, c] of [[x0 - 0.12, x0 + 0.12], [x1 - 0.12, x1 + 0.12]]) vis(N, 'pipeDark', a, 4.95, z - 0.07, c, h, z + 0.07, { bevel: 0.02 });
      }
      for (const x of [x0 - 0.2, x1 + 0.2]) {
        vis(N, 'rivet', x - 0.06, h - 0.62, z0, x + 0.06, h - 0.2, z1, { boxUvScale: 0.7 });
        pipeZ(N, 'rust', z0, z1, x, 5.16, 0.07, NO_SHADOW);
        pipeZ(N, 'pipePaint', z0, z1, x, 5.36, 0.1, NO_SHADOW);
        for (let z = z0 + 1.6; z < z1 - 1; z += 3.2) cyl(N, 'pipeDark', x, 5.36, z, 0.14, 0.14, 0.16, 12, { rot: [Math.PI / 2, 0, 0] });
      }
      for (const [x, wall] of [[x0 + 0.085, [-1, 0]], [x1 - 0.085, [1, 0]]]) for (const z of [z0 + wide * 0.13, z0 + wide * 0.87]) wallStencil('keepclear', x, 6.5, z, 1.9, wall);
      for (const x of [x0 - 0.2, x1 + 0.2]) {
        vis(N, 'pipeDark', x - 0.1, 4.55, z0, x + 0.1, 4.95, z1);
        vis(N, 'beaconRed', x - 0.115, 4.7, z0 + 0.5, x + 0.115, 4.78, z1 - 0.5, GHOST);
      }
      sign(N, ['LOCKDOWN', 'NO PASSAGE   SECTOR SEALED'], 2.8, x0 - 0.2, 5.7, (z0 + z1) / 2, WEST, STYLE.alert);
    } else if (kind === 'riot') {
      // Riot barricade: raked plate on struts, firing slits, a lamp bar along the top.
      vis(N, 'rivet', x0 + 0.24, 0, z0, x1 - 0.24, h, z1, { boxUvScale: 0.5 });
      const n = Math.round(wide / 1.7);
      for (let i = 0; i < n; i++) {
        const [a, c] = [z0 + (wide * i) / n, z0 + (wide * (i + 1)) / n];
        batcher.addBox(N, i % 3 === 1 ? 'rivetRed' : 'rivet', x0 + 0.13, 0.95, (a + c) / 2, 0.12, 1.75, c - a - 0.08, { rot: [0, 0, -0.13], bevel: 0.03, boxUvScale: 0.6 });
        vis(N, 'screenDead', x0 + 0.215, 1.98, a + 0.35, x0 + 0.26, 2.16, c - 0.35, NO_SHADOW);
        bar(N, 'pipeDark', [x1 - 0.2, 2.2, a + 0.1], [x1 + 0.0, 0.05, a + 0.1], 0.1, {});
        vis(N, 'pipeDark', x0 + 0.1, 2.36, a + 0.02, x1 - 0.1, h + 0.05, a + 0.14);
      }
      vis(N, 'safetyYellow', x0 + 0.02, 0.0, z0, x0 + 0.16, 0.22, z1, NO_SHADOW);
      vis(N, 'beaconAmber', x0 + 0.2, h - 0.12, z0 + 0.3, x0 + 0.245, h - 0.07, z1 - 0.3, GHOST);
    } else if (kind === 'spine' || kind === 'vault') {
      vis(layer, layer === N ? 'rivet' : 'walnut', x0, 0, z0, x1, 3.0, z1, { boxUvScale: 0.4 });
      vis(layer, layer === N ? 'concrete' : 'plaster', x0, 3.0, z0, x1, h, z1, { boxUvScale: 0.26 });
    } else if (kind === 'shutter') {
      // The library's iron shutter, down for the stocktaking: ribbed curtain between stone jambs.
      vis(T, 'plaster', x0, 4.3, z0, x1, h, z1, { boxUvScale: 0.3 });
      vis(T, 'ironWork', x0 + 0.16, 0, z0, x1 - 0.12, 4.3, z1);
      for (let y = 0.1; y < 4.2; y += 0.17) vis(T, 'ironWork', x0 + 0.08, y, z0, x1 - 0.1, y + 0.1, z1);
      for (let z = z0; z <= z1; z += 4) vis(T, 'walnut', x0 - 0.1, 0, z - 0.24, x1 + 0.1, 4.5, z + 0.24, { boxUvScale: 0.8 });
      vis(T, 'brass', x0 - 0.05, 4.24, z0, x1 + 0.05, 4.4, z1, NO_SHADOW);
      sign(T, ['CLOSED FOR STOCKTAKING', 'OPEN AGAIN ON FRIDAY'], 2.6, x0 - 0.12, 3.2, 0, WEST, STYLE.library);
    } else if (kind === 'crates') {
      // Records boxed for removal: the basement is being cleared, and nobody has said why.
      for (let z = z0; z < z1 - 0.3; z += 1.56) {
        let y = 0;
        while (y < h - 0.5) {
          const t = 0.72 + rand() * 0.3;
          const j = (rand() - 0.5) * 0.14;
          const top = Math.min(h, y + t);
          vis(T, 'warmWood', x0 + 0.08 + j, y, z + 0.03, x1 - 0.08 + j, top - 0.02, Math.min(z1, z + 1.52), { bevel: 0.015, boxUvScale: 0.6 });
          for (const e of [0.2, 1.24]) vis(T, 'ironWork', x0 + 0.06 + j, y + 0.02, z + e, x1 - 0.06 + j, top, z + e + 0.06, NO_SHADOW);
          vis(T, 'paper', x0 + 0.07 + j, y + t * 0.3, z + 0.5, x0 + 0.08 + j, y + t * 0.7, z + 1.0, NO_SHADOW);
          y += t;
        }
      }
    } else glassWall(x0, x1, z0, z1, h);
  }
  for (const c of COVER) {
    section(sectionFor(c.minX));
    const layer = layerOf(c.timeline);
    const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, h } = c;
    const [xc, zc] = [(x0 + x1) / 2, (z0 + z1) / 2];
    col(layer, x0, 0, z0, x1, h + (c.kind === 'planter' ? 0.1 : 0), z1, `cov-${c.id}`, 'cover');
    if (c.kind === 'barrier') {
      // Reinforced block: a splayed concrete foot, plate bolted to the face, a pipe roll on top.
      vis(N, 'concrete', x0, 0, z0, x1, h * 0.36, z1, { bevel: 0.07, boxUvScale: 0.5 });
      vis(N, 'concrete', x0 + 0.14, h * 0.3, z0 + 0.03, x1 - 0.14, h - 0.08, z1 - 0.03, { bevel: 0.05, boxUvScale: 0.5 });
      vis(N, 'rivet', x0 + 0.07, h * 0.4, z0 + 0.12, x1 - 0.07, h - 0.16, z1 - 0.12, { bevel: 0.02, boxUvScale: 0.9 });
      pipeZ(N, 'pipeDark', z0 + 0.02, z1 - 0.02, xc, h - 0.04, 0.09);
      for (const x of [x0 + 0.06, x1 - 0.06]) vis(N, 'safetyYellow', x - 0.012, h * 0.42, z0 + 0.2, x + 0.012, h * 0.53, z1 - 0.2, NO_SHADOW);
      for (const z of [z0 + 0.09, z1 - 0.09]) vis(N, 'pipeDark', x0 + 0.03, 0.04, z - 0.06, x1 - 0.03, h - 0.02, z + 0.06, { bevel: 0.02 });
      vis(N, 'beaconAmber', x0 + 0.055, h - 0.24, zc - 0.16, x0 + 0.07, h - 0.2, zc + 0.16, GHOST);
    } else if (c.kind === 'planter') {
      vis(T, 'paleStone', x0, 0, z0, x1, h - 0.12, z1, { bevel: 0.06, boxUvScale: 0.5 });
      vis(T, 'brass', x0 - 0.02, h - 0.2, z0 - 0.02, x1 + 0.02, h - 0.12, z1 + 0.02, NO_SHADOW);
      vis(T, 'planterSoil', x0 + 0.08, h - 0.16, z0 + 0.08, x1 - 0.08, h - 0.05, z1 - 0.08);
      const count = Math.round((x1 - x0) * (z1 - z0) * 5);
      for (let i = 0; i < count; i++) leaf(x0 + 0.25 + rand() * (x1 - x0 - 0.5), h + 0.06 + rand() * 0.2, z0 + 0.25 + rand() * (z1 - z0 - 0.5), 0.36 + rand() * 0.36);
      tree(xc, h - 0.1, zc, 1.9, 0.85, 14);
    } else if (c.kind === 'desk') {
      const long = z1 - z0 > x1 - x0;
      // Reading desk: panelled ends, a leather top with a brass edge, a lit lamp or two and work left out.
      vis(T, 'walnut', x0 + 0.08, 0, z0 + 0.08, x1 - 0.08, h - 0.3, z1 - 0.08, { boxUvScale: 0.9 });
      vis(T, 'warmWood', x0, h - 0.31, z0, x1, h - 0.24, z1, { bevel: 0.02, boxUvScale: 0.7 });
      vis(T, 'leather', x0 + 0.1, h - 0.24, z0 + 0.1, x1 - 0.1, h - 0.232, z1 - 0.1, FLAT);
      // The upstand down the middle gives the full height of the cover.
      if (long) vis(T, 'walnut', xc - 0.06, h - 0.3, z0 + 0.05, xc + 0.06, h, z1 - 0.05, { boxUvScale: 1.2 });
      else vis(T, 'walnut', x0 + 0.05, h - 0.3, zc - 0.06, x1 - 0.05, h, zc + 0.06, { boxUvScale: 1.2 });
      const run = long ? z1 - z0 : x1 - x0;
      const at = (d, off) => (long ? [xc + off, z0 + d] : [x0 + d, zc + off]);
      for (let d = 0.9; d < run - 0.4; d += 2.1) {
        const [lx, lz] = at(d, -0.42);
        deskLamp(lx, h - 0.24, lz);
        for (const off of [-0.4, 0.42]) {
          const [px, pz] = at(d + 0.62, off);
          batcher.addBox(T, 'paper', px, h - 0.222, pz, 0.3, 0.015, 0.42, { rot: [0, rand() * 1.2 - 0.6, 0], ...FLAT });
          batcher.addBox(T, 'books', px + 0.1, h - 0.2 + 0.05, pz + (long ? 0.5 : 0), 0.26, 0.13, 0.34, { rot: [0, rand(), 0], boxUvScale: 0.625 });
        }
      }
    } else {
      // Card catalogue: rows of small drawers with brass pulls.
      vis(T, 'walnut', x0, 0, z0, x1, h, z1, { bevel: 0.02, boxUvScale: 1.1 });
      vis(T, 'warmWood', x0 - 0.04, h - 0.05, z0 - 0.04, x1 + 0.04, h + 0.01, z1 + 0.04, { boxUvScale: 0.7 });
      for (const x of [x0, x1]) {
        for (let y = 0.2; y < h - 0.15; y += 0.19) {
          for (let z = z0 + 0.12; z < z1 - 0.2; z += 0.36) {
            vis(T, 'warmWood', x - 0.012, y, z, x + 0.012, y + 0.15, z + 0.31, { ...NO_SHADOW, boxUvScale: 1.4 });
            vis(T, 'brass', x - 0.028, y + 0.05, z + 0.11, x + 0.028, y + 0.09, z + 0.2, NO_SHADOW);
          }
        }
      }
      deskLamp(xc, h + 0.01, zc);
    }
  }

  // =================================================================================================
  // 1. Lab intake and the library's entrance hall
  // =================================================================================================
  section(0);
  {
    crossWall(X(-0.6), X(0), 8.6, INTAKE.height, 'intake-w', { hole: null });
    crossWall(X(8), X(8.6), 8, INTAKE.height, 'airlock');
    crossWall(X(26.3), X(26.9), 8, INTAKE.height, 'arms', { nowOnly: true });
    for (const s of [-1, 1]) sideWallNow(INTAKE, s, `intake-n-${s}`);
    sideWallThen(INTAKE, -1, 'intake-t-n', { sill: 2.7 });
    sideWallThen(INTAKE, 1, 'intake-t-s', { shelves: [[X(9.2), X(16.4), 0, 3.4, true], [X(18.4), X(25.6), 0, 3.4, true], [X(28), X(33.4), 0, 3.4]] });
    roofNow(...WELLS[0], 'intake');
    roofThen(INTAKE, 'intake');

    // The airlock: decontamination ribs over the spawn, nozzles, and the way Holt came in.
    for (const x of [1.4, 3.4, 5.4, 7.2]) {
      for (const s of [-1, 1]) {
        vis(N, 'rivet', X(x) - 0.18, 0, ...span(s * 3.4, s * 3.9).slice(0, 1), X(x) + 0.18, 4.6, span(s * 3.4, s * 3.9)[1], { bevel: 0.05, boxUvScale: 0.7 });
        vis(N, 'cellStrip', X(x) - 0.2, 0.7, s * 3.385 - 0.015, X(x) - 0.12, 3.9, s * 3.385 + 0.015, GHOST);
        for (const y of [1.2, 2.2, 3.2]) cyl(N, 'piston', X(x), y, s * 3.32, 0.04, 0.07, 0.16, 10, { rot: [s * Math.PI / 2, 0, 0] });
        bar(N, 'rivet', [X(x), 4.5, s * 3.65], [X(x), 5.9, s * 2.2], 0.4, {});
      }
      vis(N, 'rivet', X(x) - 0.18, 5.7, -2.3, X(x) + 0.18, 6.1, 2.3, { bevel: 0.05, boxUvScale: 0.7 });
    }
    for (const s of [-1, 1]) {
      col(N, X(0), 0, ...span(s * 3.4, s * 8).slice(0, 1), X(8), 8.5, span(s * 3.4, s * 8)[1], `airlock-side-${s}`);
      vis(N, 'concrete', X(0), 0, ...span(s * 3.9, s * 4.2).slice(0, 1), X(8), 6.6, span(s * 3.9, s * 4.2)[1], { boxUvScale: 0.3 });
      vis(N, 'rivet', X(0), 0, ...span(s * 3.72, s * 3.92).slice(0, 1), X(8), 2.4, span(s * 3.72, s * 3.92)[1], { boxUvScale: 0.5 });
      for (const y of [2.8, 3.3]) pipeX(N, y < 3 ? 'pipePaint' : 'rust', X(0), X(8), y, s * 3.7, 0.11);
    }
    vis(N, 'concrete', X(0), 6.6, -4.2, X(2.9), 6.9, 4.2, { boxUvScale: 0.3 });
    vis(N, 'concrete', X(5.5), 6.6, -4.2, X(8), 6.9, 4.2, { boxUvScale: 0.3 });
    sign(N, ['AIR WASH', 'STAND ON THE MARK'], 2.2, X(7.0), 5.2, 0, WEST, STYLE.lab);
    vis(N, 'rivetRed', X(0), 0, -1.7, X(0.16), 3.5, 1.7, { boxUvScale: 0.5 });
    beacon(X(7.1), 5.6, -2.0);
    beacon(X(7.1), 5.6, 2.0);
    stencil('hold', X(4.6), 0, 2.6, Math.PI / 2);
    stencil('chevrons', X(7.0), 0, 3.0, Math.PI / 2);
    beacon(X(16.4), 5.4, -6.4, { red: false });
    beacon(X(16.4), 5.4, 6.4, { red: false });
    stencil('keepclear', X(15.6), 0, 3.0, Math.PI / 2);
    // Specimen trolleys, sheeted and left where they stood.
    for (const [x, z, a] of [[14.8, -6.4, 0.2], [20.4, 6.2, -0.3], [33.0, 6.6, 0.1]]) specimenTrolley(X(x), z, a);

    // The arms cage: mesh, benches, racks, and the Kestrel in its cradle on the north wall.
    rackRow(X(18.6), X(20.4), -8, -1, 2.3, 'intake-rack-1');
    rackRow(X(24.2), X(25.6), -8, -1, 2.3, 'intake-rack-2');
    const { x: kx } = RACK;
    col(N, kx - 1.5, 0, -8, kx + 1.5, 2.6, -7.15, 'kestrel-rack', 'cover');
    vis(N, 'rivet', kx - 1.5, 0, -8, kx + 1.5, 0.82, -7.0, { bevel: 0.05, boxUvScale: 0.8 });
    vis(N, 'pipeDark', kx - 1.56, 0.82, -8, kx + 1.56, 0.9, -6.92, { bevel: 0.02 });
    vis(N, 'screenDead', kx - 1.5, 0.9, -8, kx + 1.5, 2.5, -7.8);
    for (const s of [-1, 1]) {
      vis(N, 'rivet', kx + s * 1.5 - 0.1, 0.82, -8, kx + s * 1.5 + 0.1, 2.6, -7.1, { bevel: 0.03, boxUvScale: 0.8 });
      vis(N, 'beaconAmber', kx + s * 1.385 - 0.012, 1.0, -7.2, kx + s * 1.385 + 0.012, 2.4, -7.16, GHOST);
      vis(N, 'piston', kx + s * 0.28 - 0.03, 0.9, -7.62, kx + s * 0.28 + 0.03, 1.26, -7.5);
    }
    vis(N, 'rivet', kx - 1.6, 2.5, -8, kx + 1.6, 2.7, -6.95, { bevel: 0.04, boxUvScale: 0.8 });
    vis(N, 'lampWell', kx - 1.2, 2.485, -7.4, kx + 1.2, 2.5, -7.3, GHOST);
    sign(N, ['KESTREL-9', 'HEAVY ARC   SIGNED FOR BY COL R GARRICK'], 2.4, kx, 3.1, -7.3, 0, STYLE.asf);
    cones.push(...[[1, 0], [0.7, 0.7], [0.7, -0.7]].map((across) => ({ top: [kx, 2.48, -7.3], bottom: [kx, 0.9, -7.0], width: 2.0, spread: 1.2, color: '#ffb060', gain: 0.16, across })));
    for (let i = 0; i < 4; i++) crate(X(19.2 + i * 0.05), 0.5 * i, 7.1 - 0.1 * i, 0.86, 0.5, i);
    crate(X(21.0), 0, 7.2, 1.2, 0.7, 5);
    stencil('chevrons', X(25.6), 0, 3.0, Math.PI / 2);
    beacon(X(33.4), 5.6, -3.2);
    beacon(X(33.4), 5.6, 3.2);
    sign(N, ['SPECIMEN HALL', 'BAYS 01 TO 20'], 4.0, X(33.9), 6.2, 0, WEST, STYLE.lab);

    // 2411: the entrance hall in the sun, waiting benches, plants.
    vis(T, 'walnut', X(0), 0, -1.6, X(0.1), 3.4, 1.6, { boxUvScale: 0.7 });
    for (const x of [3, 5.6]) for (const s of [-1, 1]) bench(X(x), s * 5.8);
    for (const [x, z] of [[1.4, -6.8], [1.4, 6.8], [15.8, 6.9], [25.4, -6.8]]) pottedTree(X(x), z);
    // Over the lamps of render/recoveryLights.js, and one more down the middle.
    for (const [x, y, z] of [[6, 3.95, 4], [6, 3.95, -4], [13, 4.6, 0.4], [23, 3.95, 3], [23, 3.95, -3], [30, 3.95, 0]]) pendant(X(x), y, z, INTAKE.height);
    cyl(T, 'brass', X(12.6), 1.6, -7.0, 0.02, 0.03, 1.7, 8, NO_SHADOW);
    pendant(X(12.6), 2.72, -5.6, INTAKE.height);
    for (const [x, z] of [[20, 5.6], [24.4, 5.6]]) bench(X(x), z);
  }

  function specimenTrolley(x, z, a) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
    col(N, x - 1.05, 0, z - 0.5, x + 1.05, 0.95, z + 0.5, `trolley-${x.toFixed(1)}`, 'cover');
    for (const y of [0.3, 0.78]) batcher.addBox(N, 'labPaint', x, y, z, 1.96, 0.05, 0.72, { rot: [0, a, 0], bevel: 0.02, segments: 1 });
    for (const dx of [-0.88, 0.88]) {
      for (const dz of [-0.3, 0.3]) {
        const [px, pz] = at(dx, dz);
        cyl(N, 'piston', px, 0.46, pz, 0.02, 0.02, 0.72, 7);
        cyl(N, 'rubber', px, 0.07, pz, 0.07, 0.07, 0.04, 10, { rot: [Math.PI / 2, a, 0] });
      }
    }
    // Under the sheet: a case the size of a mantel clock, and a longer thing beside it.
    const [sx, sz] = at(0.3, 0);
    props.drape(N, 'dustSheet', sx, 0, sz, a, 1.24, 0.66, 1.16, 0.6);
    const [bx, bz] = at(-0.66, 0.02);
    batcher.addBox(N, 'fileBox', bx, 0.95, bz, 0.4, 0.3, 0.34, { rot: [0, a + 0.2, 0], boxUvScale: 2.6 });
    note(N, 'logC', 0.21, ...[at(-0.66, 0.29)[0], 0.812, at(-0.66, 0.29)[1]], { flat: a + 0.3 });
  }
  function crate(x, y, z, w, h, k) {
    if (y === 0) col(N, x - w / 2, 0, z - 0.45, x + w / 2, h, z + 0.45, `case-${x.toFixed(1)}-${z}`, 'cover');
    batcher.addBox(N, k % 2 ? 'pipePaint' : 'rivet', x, y + h / 2, z, w, h - 0.02, 0.86, { bevel: 0.05, boxUvScale: 0.9, rot: [0, (k % 3) * 0.04, 0] });
    for (const s of [-1, 1]) batcher.addBox(N, 'pipeDark', x + s * w * 0.3, y + h / 2, z, 0.07, h + 0.01, 0.89, NO_SHADOW);
  }
  function bench(x, z) {
    col(T, x - 0.9, 0, z - 0.28, x + 0.9, 0.46, z + 0.28, `bench-${x.toFixed(1)}-${z}`, 'cover');
    vis(T, 'warmWood', x - 0.9, 0.4, z - 0.26, x + 0.9, 0.46, z + 0.26, { bevel: 0.015, boxUvScale: 0.8 });
    for (const s of [-0.7, 0.7]) vis(T, 'ironWork', x + s - 0.03, 0, z - 0.22, x + s + 0.03, 0.4, z + 0.22);
  }
  function pottedTree(x, z, h = 2.3) {
    cyl(T, 'clinicTile', x, 0.32, z, 0.46, 0.34, 0.64, 18);
    cyl(T, 'brass', x, 0.62, z, 0.48, 0.48, 0.05, 18, NO_SHADOW);
    cyl(T, 'planterSoil', x, 0.62, z, 0.42, 0.42, 0.05, 14, NO_SHADOW);
    tree(x, 0.6, z, h - 0.6, 0.8, 16);
    col(T, x - 0.4, 0, z - 0.4, x + 0.4, 0.8, z + 0.4, `pot-${x.toFixed(1)}-${z}`, 'cover');
  }

  // =================================================================================================
  // 2. The specimen hall and the reading room
  // =================================================================================================
  section(1);
  {
    section('gate-0');
    crossWall(X(34), X(34.6), 15.6, CELLS.height, 'cells-w');
    section('gate-1');
    crossWall(X(74), X(74.6), 15.6, CELLS.height, 'decon-w');
    section(1);
    for (const s of [-1, 1]) sideWallNow(CELLS, s, `cells-n-${s}`, { cellsBelow: true });
    sideWallThen(CELLS, -1, 'cells-t-n', { sill: 5.3 });
    sideWallThen(CELLS, 1, 'cells-t-s', { shelves: [[X(36.6), X(54.4), GALLERY_Y, 7.8], [X(55.6), X(73.4), GALLERY_Y, 7.8]] });
    roofNow(...WELLS[1], 'cells');
    roofThen(CELLS, 'cells');

    // 2650, ground floor: a row of glass fronted bays down each side, under the catwalks. labDressing.js fills them.
    for (const s of [-1, 1]) {
      const front = s * 11.3;
      col(N, X(34.6), 0, ...span(front, s * 15).slice(0, 1), X(74), GALLERY_Y - 0.2, span(front, s * 15)[1], `cell-row-${s}`);
      const [r0, r1] = span(front, s * 15);
      vis(N, 'concrete', X(34.6), 3.5, r0, X(74), GALLERY_Y - 0.36, r1, { boxUvScale: 0.3 });
      vis(N, 'rivet', X(34.6), 2.9, ...span(front, front + s * 0.3).slice(0, 1), X(74), 3.6, span(front, front + s * 0.3)[1], { boxUvScale: 0.5 });
      for (let i = 0; i <= 10; i++) {
        const x = X(34.6) + (39.4 * i) / 10;
        vis(N, 'rivet', x - 0.24, 0, r0, x + 0.24, 3.6, r1, { boxUvScale: 0.5 });
        vis(N, 'pipeDark', x - 0.3, 0, ...span(front, front - s * 0.12).slice(0, 1), x + 0.3, 3.7, span(front, front - s * 0.12)[1], { bevel: 0.03 });
        if (i === 10) break;
        const [a, b] = [x + 0.3, x + 3.64];
        const sealed = (i * 7 + (s > 0 ? 3 : 0)) % 5 === 0;
        bays.push({ index: i, side: s, x0: relX(a), x1: relX(b), sealed });
        if (sealed) {
          vis(N, 'rivetRed', a, 0, ...span(front, front + s * 0.2).slice(0, 1), b, 2.9, span(front, front + s * 0.2)[1], { boxUvScale: 0.5 });
          bar(N, 'pipeDark', [a + 0.2, 0.3, front - s * 0.04], [b - 0.2, 2.6, front - s * 0.04], 0.12, {});
          bar(N, 'pipeDark', [a + 0.2, 2.6, front - s * 0.04], [b - 0.2, 0.3, front - s * 0.04], 0.12, {});
        } else {
          vis(N, 'cellGlass', a, 0.3, front + s * 0.1 - 0.03, b, 2.9, front + s * 0.1 + 0.03, GHOST);
          vis(N, 'pipeDark', a, 0, front - 0.05, b, 0.3, front + 0.16 * s + 0.05);
          vis(N, 'pipeDark', (a + b) / 2 - 0.05, 0.3, front + s * 0.1 - 0.05, (a + b) / 2 + 0.05, 2.9, front + s * 0.1 + 0.05);
          vis(N, 'labPanel', a, 0, s * 14.8 - 0.05, b, 3.5, s * 14.8 + 0.05, { boxUvScale: 0.5 });
          mainPools.push({ at: [(a + b) / 2, 0, s * 13.2], n: [0, 1, 0], r: [1.7, 1.6], color: i % 3 === 0 ? '#ff3a22' : '#a8e4ee', gain: 1.6 });
          vis(N, i % 3 === 0 ? 'beaconRed' : 'cellStrip', a + 0.3, 3.36, s * 13.4 - 0.05, b - 0.3, 3.42, s * 13.4 + 0.05, GHOST);
        }
        vis(N, sealed ? 'beaconRed' : 'scanTeal', b - 0.42, 3.12, ...span(front, front - s * 0.02).slice(0, 1), b - 0.08, 3.22, span(front, front - s * 0.02)[1], GHOST);
        // Upper tier: solid doors behind the catwalk.
        vis(N, i % 4 === 1 ? 'rivetRed' : 'rivet', a + 0.7, GALLERY_Y, ...span(s * 15, s * 14.78).slice(0, 1), b - 0.7, GALLERY_Y + 2.5, span(s * 15, s * 14.78)[1], { bevel: 0.05, boxUvScale: 0.6 });
        vis(N, 'screenDead', a + 1.3, GALLERY_Y + 1.5, ...span(s * 14.77, s * 14.79).slice(0, 1), b - 1.3, GALLERY_Y + 1.8, span(s * 14.77, s * 14.79)[1], GHOST);
        vis(N, 'cellStrip', a + 0.7, GALLERY_Y + 2.6, ...span(s * 14.9, s * 14.8).slice(0, 1), b - 0.7, GALLERY_Y + 2.66, span(s * 14.9, s * 14.8)[1], GHOST);
      }
      // Catwalk hangers up to the roof.
      for (let x = 50; x < 74; x += 4) cyl(N, 'pipeDark', X(x), 9.1, s * 11.35, 0.035, 0.035, 9.8, 8);
    }
    // Overhead gantry with the observers' booth, dark and empty, over the barricade.
    for (const z of [-4.2, 4.2]) {
      vis(N, 'pipeDark', X(55.5), 9.2, z - 0.1, X(56.1), 9.7, z + 0.1);
      cyl(N, 'pipeDark', X(55.8), 11.8, z, 0.05, 0.05, 4.4, 8);
    }
    vis(N, 'rivet', X(54.3), 7.0, -3.4, X(57.3), 7.9, 3.4, { bevel: 0.08, boxUvScale: 0.5 });
    vis(N, 'cellGlass', X(54.4), 7.9, -3.3, X(57.2), 9.1, 3.3, GHOST);
    vis(N, 'rivet', X(54.2), 9.1, -3.5, X(57.4), 9.35, 3.5, { bevel: 0.05, boxUvScale: 0.5 });
    for (const [x, z] of [[54.35, -3.35], [57.25, -3.35], [54.35, 3.35], [57.25, 3.35]]) vis(N, 'pipeDark', X(x) - 0.06, 7.9, z - 0.06, X(x) + 0.06, 9.1, z + 0.06);
    vis(N, 'beaconAmber', X(54.27), 7.4, -2.6, X(54.3), 7.48, 2.6, GHOST);
    vis(N, 'pipeDark', X(54.24), 5.6, -2.1, X(54.3), 7.0, 2.1);
    beacon(X(55.8), 6.9, -3.0);
    beacon(X(55.8), 6.9, 3.0);
    beacon(X(73.4), 5.8, -3.0);
    beacon(X(73.4), 5.8, 3.0);
    beacon(X(38), 8.4, -9.8, { red: false });
    beacon(X(64), 8.4, 9.8, { red: false });
    stencil('program', X(38.2), 0, 4.2, Math.PI / 2);
    stencil('arrow', X(44.6), -7.6, 2.8);
    stencil('arrow', X(44.6), 7.6, 2.8);
    stencil('chevrons', X(53.8), 0, 4.6, Math.PI / 2);
    stencil('recovery', X(57.6), 0, 3.4, Math.PI / 2);
    stencil('tier', X(66.4), 0, 3.4, Math.PI / 2);
    stencil('keepclear', X(72.4), 0, 3.2, Math.PI / 2);
    for (const [x, z, a] of [[45.6, 8.0, 0.1], [58.6, -9.2, -0.15], [70.2, 9.2, 0.2]]) specimenTrolley(X(x), z, a);

    // 2411: the reading room. Presses under both galleries, iron columns, a clock over the far door.
    for (const s of [-1, 1]) {
      const front = s * 11.6;
      col(T, X(34.6), 0, ...span(front, s * 15).slice(0, 1), X(74), GALLERY_Y - 0.6, span(front, s * 15)[1], `press-${s}`);
      bookcase(X(s < 0 ? 47.8 : 35.4), X(54.2), 0, 3.5, s * 12.1, s, 0.5);
      if (s < 0) bookcase(X(35.2), X(36.8), 0, 3.5, s * 12.1, s, 0.5);
      bookcase(X(55.4), X(73.2), 0, 3.5, s * 12.1, s, 0.5);
      for (let i = 0; i < 7; i++) {
        const x = X(37.4 + i * 5.9);
        if (s < 0 && i < 2) continue;
        cyl(T, 'ironWork', x, (GALLERY_Y - 0.6) / 2, s * 11.2, 0.09, 0.11, GALLERY_Y - 0.6, 14);
        cyl(T, 'brass', x, GALLERY_Y - 0.72, s * 11.2, 0.2, 0.1, 0.24, 14, NO_SHADOW);
        cyl(T, 'brass', x, 0.1, s * 11.2, 0.15, 0.18, 0.2, 14, NO_SHADOW);
        pendant(x + 2.9, 3.0, s * 10.6, GALLERY_Y - 0.3);
      }
    }
    vis(T, 'walnut', X(37), 0, -11.6, X(45), 0.3, -11.2, { boxUvScale: 0.8 });
    sign(T, ['READING ROOM', 'QUIET PLEASE'], 4.0, X(73.9), 6.6, 0, WEST, STYLE.library);
    props.wallClock(T, X(73.96), 9.6, 0, [-1, 0], 1.1);
    for (const x of [42, 55, 68]) for (const z of [-4.4, 4.4]) pendant(X(x), 5.4, z, CELLS.height);
    // Low over the desks and out over the galleries, where render/recoveryLights.js has its lamps.
    for (const [x, y, z] of [[48.8, 2.95, 5], [48.8, 2.95, -5], [62, 3.15, 0], [55, 6.95, 12.6], [55, 6.95, -12.6], [70, 6.95, -12.6], [70, 6.95, 12.6], [41, 6.95, 12.6]]) pendant(X(x), y, z, CELLS.height);
    for (const [x, z] of [[36.6, -4.2], [36.6, 5.6], [54.2, 0], [57.6, 0], [72.4, -4.6], [72.4, 4.6]]) pottedTree(X(x), z, 2.7);
    for (const [x, z] of [[45.2, -4.8], [45.2, 4.8], [64.6, 0], [71.2, -9.6]]) bench(X(x), z);
    // A pair of rolling ladders on the presses.
    for (const [x, s] of [[51, 1], [66, -1]]) {
      for (const dx of [-0.24, 0.24]) bar(T, 'warmWood', [X(x + dx), 0, s * 10.8], [X(x + dx), 3.2, s * 11.5], 0.06, {});
      for (let k = 1; k < 8; k++) vis(T, 'warmWood', X(x) - 0.24, k * 0.4, s * (10.8 + k * 0.0875) - 0.04, X(x) + 0.24, k * 0.4 + 0.04, s * (10.8 + k * 0.0875) + 0.04);
    }
  }

  // =================================================================================================
  // 3. The decontamination lanes; the map room, the stacks and the vault
  // =================================================================================================
  section(2);
  {
    crossWall(X(96), X(96.6), 10, DECON.height, 'lock', { nowOnly: true });
    for (const s of [-1, 1]) sideWallNow(DECON, s, `decon-n-${s}`);
    sideWallThen(DECON, -1, 'decon-t-n', { sill: 2.8 });
    sideWallThen(DECON, 1, 'decon-t-s', { shelves: [[X(75.2), X(80.2), 0, 3.0]] });
    roofNow(...WELLS[2], 'decon');
    roofThen(DECON, 'decon');
    sign(N, ['LANE A', 'SEALED BY ORDER'], 2.2, X(78.74), 5.1, -2.2, WEST, STYLE.alert);
    sign(N, ['LANE B', 'LIVE STEAM'], 2.2, X(78.74), 5.1, 2.2, WEST, STYLE.alert);
    vis(N, 'pipeDark', X(78.76), 5.62, -3.5, X(78.88), 5.74, 3.5);
    vis(N, 'rivetRed', X(78.8), 0, -0.7, X(79.1), 4.4, 0.7, { bevel: 0.05, boxUvScale: 0.6 });
    vis(N, 'safetyYellow', X(78.76), 0.1, -0.66, X(78.8), 0.9, 0.66, NO_SHADOW);
    for (const s of [-1, 1]) vis(N, 'pipeDark', X(78.74), 0, Math.min(s * 0.6, s * 0.74), X(79.0), 4.5, Math.max(s * 0.6, s * 0.74), { bevel: 0.03 });
    vis(N, 'beaconAmber', X(78.75), 1.06, -0.5, X(78.8), 1.12, 0.5, GHOST);
    vis(N, 'pipeDark', X(78.7), 2.62, -0.62, X(78.82), 2.74, 0.62, NO_SHADOW);
    wallStencil('lanes', X(78.785), 1.9, 0, 1.15, [-1, 0]);
    stencil('arrow', X(80.8), -5.2, 2.4);
    stencil('arrow', X(80.8), 5.2, 2.4);
    stencil('keepclear', X(86.4), 5.2, 3.0, Math.PI / 2);
    stencil('hold', X(94.6), 0, 2.8, Math.PI / 2);
    beacon(X(78.9), 6.0, 0);
    beacon(X(95.4), 5.6, -3.0);
    beacon(X(95.4), 5.6, 3.0);
    beacon(X(87.2), 6.2, 5.2);
    beacon(X(103.4), 5.8, 0, { red: false });
    // Spray arches down both lanes, big pipes along the spine wall.
    for (const [x, s] of [[80.6, 1], [84.4, 1], [91.4, 1], [85.6, -1], [89.6, -1]]) {
      for (const z of [1.2, 9.2]) vis(N, 'pipeDark', X(x) - 0.12, 0, s * z - 0.12, X(x) + 0.12, 4.0, s * z + 0.12, { bevel: 0.02 });
      vis(N, 'pipeDark', X(x) - 0.14, 3.9, ...span(s * 1.1, s * 9.3).slice(0, 1), X(x) + 0.14, 4.2, span(s * 1.1, s * 9.3)[1], { bevel: 0.02 });
      for (let z = 2; z < 9; z += 1.2) cyl(N, 'piston', X(x), 3.82, s * z, 0.05, 0.1, 0.18, 10, NO_SHADOW);
      col(N, X(x) - 0.12, 0, s * 1.2 - 0.12, X(x) + 0.12, 4, s * 1.2 + 0.12, `arch-a-${x}`);
      col(N, X(x) - 0.12, 0, s * 9.2 - 0.12, X(x) + 0.12, 4, s * 9.2 + 0.12, `arch-b-${x}`);
    }
    for (const s of [-1, 1]) {
      for (const [y, r, m] of [[4.9, 0.26, 'pipePaint'], [5.6, 0.14, 'rust'], [6.0, 0.14, 'rust']]) pipeX(N, m, X(79), X(91), y, s * 0.8, r);
      for (let x = 80; x < 91; x += 2.2) cyl(N, 'pipeDark', X(x), 4.9, s * 0.8, 0.32, 0.32, 0.12, 14, { rot: [0, 0, Math.PI / 2] });
    }
    // The curtain's own ironwork: a slotted sill, a header with burners, warning paint either side.
    vis(N, 'grate', CURTAIN.x - 0.4, 0, CURTAIN.minZ, CURTAIN.x + 0.4, 0.02, CURTAIN.maxZ, FLAT);
    for (const e of [-0.52, 0.52]) vis(N, 'safetyYellow', CURTAIN.x + e - 0.1, 0, CURTAIN.minZ, CURTAIN.x + e + 0.1, 0.016, CURTAIN.maxZ, FLAT);
    vis(N, 'rivet', CURTAIN.x - 0.4, CURTAIN.h - 0.4, CURTAIN.minZ, CURTAIN.x + 0.4, CURTAIN.h + 0.5, CURTAIN.maxZ, { bevel: 0.05, boxUvScale: 0.6 });
    // Interlock A: a breaker cabinet on the north wall.
    {
      const { x, z } = INTERLOCK;
      solid(N, 'rivet', x - 0.9, 0, z - 1.05, x + 0.9, 2.3, z - 0.45, 'interlock', 'cover', { bevel: 0.05, boxUvScale: 0.8 });
      vis(N, 'screenDead', x - 0.72, 1.0, z - 0.45, x + 0.72, 2.1, z - 0.42);
      vis(N, 'screenGlow', x - 0.62, 1.6, z - 0.42, x + 0.1, 2.0, z - 0.41, GHOST);
      vis(N, 'safetyYellow', x - 0.88, 0.1, z - 0.46, x + 0.88, 0.4, z - 0.43, NO_SHADOW);
      sign(N, ['INTERLOCK A', 'LOCK CORRIDOR'], 1.7, x, 2.75, z - 0.6, 0, STYLE.asf);
      for (const dx of [-0.6, -0.3, 0, 0.3]) cyl(N, 'rust', x + dx, 3.9, z - 0.8, 0.05, 0.05, 3.2, 8);
    }
    rackRow(X(97.0), X(98.4), -10, -1, 2.4, 'lock-rack-1');
    rackRow(X(101.2), X(103.8), -10, -1, 2.4, 'lock-rack-2');
    for (let i = 0; i < 3; i++) crate(X(98.4), 0.6 * i, 9.2, 1.4 - i * 0.2, 0.6, i);
    specimenTrolley(X(77.4), 8.6, 0.1);
    specimenTrolley(X(93.4), 8.4, -0.2);
    specimenTrolley(X(85.2), -8.4, 0.15);
    sign(N, ['DEVICE HALL', 'PILOTS AND CREW ONLY'], 4.2, X(103.9), 5.8, 0, WEST, STYLE.lab);

    // 2411: the map room's plan chests, the boiler room's steam main. libraryDressing.js draws the chests.
    for (const [x, z] of chests) col(T, X(x), 0, z - 0.45, X(x + 2), 0.62, z + 0.45, `chest-${x}-${z}`, 'cover');
    for (const [x, y, z] of [[80, 3.95, -5], [88, 3.55, 5.6], [90, 3.95, -5], [100, 3.95, 0], [77.4, 3.95, 4.4]]) pendant(X(x), y, z, DECON.height);
    for (const [x, z] of [[76.0, -8.6], [92.9, -1.6], [76.0, 5.4]]) pottedTree(X(x), z, 2.2);
    bench(X(77.6), 3.6);
    bench(X(80.6), -8.2);
    vis(T, 'walnut', X(78.9), 0, -0.6, X(79.0), 4.2, 0.6, { boxUvScale: 0.8 });
    {
      // The valve on the building's steam main, in brass and green enamel.
      const { x, z } = VALVE;
      solid(T, 'clinicTile', x - 0.8, 0, z + 0.4, x + 0.8, 1.5, z + 1.08, 'valve-plant', 'cover', { bevel: 0.05, boxUvScale: 0.8 });
      cyl(T, 'brass', x - 0.45, 2.3, z + 0.72, 0.22, 0.22, 1.7, 18);
      cyl(T, 'brass', x + 0.45, 2.3, z + 0.72, 0.22, 0.22, 1.7, 18);
      pipeX(T, 'brass', X(83), X(93.9), 3.3, z + 0.82, 0.12);
      for (let px = 84; px < 93; px += 2) cyl(T, 'ironWork', X(px), 3.3, z + 0.82, 0.17, 0.17, 0.1, 14, { rot: [0, 0, Math.PI / 2] });
      cyl(T, 'enamel', x + 0.45, 1.75, z + 0.44, 0.15, 0.15, 0.05, 18, { rot: [Math.PI / 2, 0, 0], ...NO_SHADOW });
      sign(T, ['STEAM MAIN', 'SHUT BEFORE SERVICE'], 1.5, x, 2.7, z + 0.42, Math.PI, STYLE.library);
    }
    // The vault door that closes the 2411 end.
    cyl(T, 'ironWork', X(93.9), 1.9, -4.8, 1.55, 1.55, 0.3, 36, { rot: [0, 0, Math.PI / 2] });
    cyl(T, 'brass', X(93.74), 1.9, -4.8, 1.3, 1.3, 0.06, 36, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    cyl(T, 'ironWork', X(93.68), 1.9, -4.8, 1.12, 1.12, 0.08, 36, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    for (let i = 0; i < 5; i++) bar(T, 'brass', [X(93.56), 1.9, -4.8], [X(93.56), 1.9 + Math.sin(i * 1.257) * 0.55, -4.8 + Math.cos(i * 1.257) * 0.55], 0.06);
    sign(T, ['RECORDS VAULT', 'TIME LOCK   OPENS AT TWO'], 2.4, X(93.9), 4.2, -4.8, WEST, STYLE.library);
    // Behind the vault, 2411: closed stacks, so a shift there finds somewhere to stand.
    bookcase(X(95.4), X(103.4), 0, 3.6, 10, 1, 0.5, { real: true });
  }

  // =================================================================================================
  // 4. The device hall and the records rotunda
  // =================================================================================================
  section(3);
  {
    section('gate-2');
    crossWall(X(104), X(104.6), 16.6, CORE.height, 'core-w');
    section(3);
    crossWall(X(140), X(140.6), 16.6, CORE.height, 'core-e');
    const service = { u0: DOORS.serviceN.x - DOOR_HALF, u1: DOORS.serviceN.x + DOOR_HALF, y0: 0, y1: DOOR_H };
    for (const s of [-1, 1]) {
      sideWallNow(CORE, s, `core-n-${s}`, { hole: service });
      // The lock behind each service door.
      const [z0, z1] = span(s * 16.6, s * 21);
      for (const e of [129.8, 134.2]) solid(N, 'rivet', X(e) - 0.15, 0, z0, X(e) + 0.15, 3.9, z1, `service-${s}-${e}`, 'wall', { boxUvScale: 0.5 });
      solid(N, 'rivet', X(129.8), 0, ...span(s * 20.8, s * 21.1).slice(0, 1), X(134.2), 3.9, span(s * 20.8, s * 21.1)[1], `service-end-${s}`);
      solid(N, 'concrete', X(129.6), 3.8, z0, X(134.4), 4.2, z1, `service-top-${s}`, 'ceiling');
      vis(N, 'beaconRed', X(131.2), 3.7, s * 19 - 0.12, X(132.8), 3.78, s * 19 + 0.12, GHOST);
      for (const e of [-1, 1]) {
        const x = X(132) + e * (DOOR_HALF + 0.45);
        const [f0, f1] = span(s * 16, s * 15.4);
        vis(N, 'rivet', x - 0.45, 0, f0, x + 0.45, DOOR_H + 0.9, f1, { bevel: 0.06, boxUvScale: 0.6 });
        cyl(N, 'pipeDark', x, 3.9, s * 15.2, 0.19, 0.19, 2.6, 16);
        cyl(N, 'piston', x, 1.5, s * 15.2, 0.075, 0.075, 2.3, 12);
        for (const y of [2.66, 3.9, 5.16]) cyl(N, 'piston', x, y, s * 15.2, 0.225, 0.225, 0.1, 16);
      }
      vis(N, 'rivetRed', X(132) - DOOR_HALF, DOOR_H, ...span(s * 16, s * 15.4).slice(0, 1), X(132) + DOOR_HALF, DOOR_H + 0.9, span(s * 16, s * 15.4)[1], { bevel: 0.06, boxUvScale: 0.6 });
      sign(N, ['SERVICE LOCK', s < 0 ? 'NORTH' : 'SOUTH'], 2.2, X(132), 5.0, s * 15.3, s < 0 ? 0 : Math.PI, STYLE.alert);
      beacon(X(129.2), 6.4, s * 14.4);
      beacon(X(134.8), 6.4, s * 14.4);
      for (const [a, b] of [[105.6, 107], [114, 116.8], [135.6, 139]]) if (!(s > 0 && a < 108)) rackRow(X(a), X(b), s * 16, s, 2.6, `core-rack-${s}-${a}`);
      for (let x = 114; x < 130; x += 5) cyl(N, 'pipeDark', X(x), 10.6, s * 12.55, 0.04, 0.04, 12.8, 8);
    }
    sideWallThen(CORE, -1, 'core-t-n', { sill: 5.3, shelves: [[X(105.4), X(139.2), 0, 3.4]] });
    sideWallThen(CORE, 1, 'core-t-s', { shelves: [[X(105.4), X(139.2), 0, 3.4], [X(108.6), X(139.2), GALLERY_Y, 8.0]] });
    roofNow(...WELLS[3], 'core');
    roofThen(CORE, 'core');

    // The trench: sheer sides, pipework going down, and light from somewhere below.
    const { minX: t0, maxX: t1, halfZ: tz } = TRENCH;
    for (const s of [-1, 1]) {
      vis(N, 'concrete', t0 - 0.4, TRENCH_Y, ...span(s * tz, s * (tz + 0.5)).slice(0, 1), t1 + 0.4, -0.02, span(s * tz, s * (tz + 0.5))[1], { ...FLAT, boxUvScale: 0.3 });
      vis(N, 'safetyYellow', t0 - 0.3, -0.02, ...span(s * tz, s * (tz + 0.3)).slice(0, 1), t1 + 0.3, 0.02, span(s * tz, s * (tz + 0.3))[1], FLAT);
      const x = s < 0 ? t0 : t1;
      vis(N, 'concrete', ...span(x, x + s * 0.5).slice(0, 1), TRENCH_Y, -tz, span(x, x + s * 0.5)[1], -0.02, tz, { ...FLAT, boxUvScale: 0.3 });
      vis(N, 'safetyYellow', ...span(x, x + s * 0.3).slice(0, 1), -0.02, -tz, span(x, x + s * 0.3)[1], 0.02, tz, FLAT);
      for (const y of [-1.2, -2.4, -3.8]) {
        pipeX(N, y < -3 ? 'rust' : 'pipePaint', t0, t1, y, s * (tz - 0.3), 0.18);
        vis(N, 'vesselGlow', t0 + 0.6, y - 0.42, s * (tz - 0.06) - 0.02, t1 - 0.6, y - 0.36, s * (tz - 0.06) + 0.02, GHOST);
      }
      rail(N, t0, t1, s * (tz + 0.12), 0, `trench-${s}`);
    }
    vis(N, 'screenDead', t0, TRENCH_Y - 0.2, -tz, t1, TRENCH_Y, tz, FLAT);
    // The vessel: a glass column in a steel cage, plumbed into floor and roof, with the first device inside it.
    const { x: vx, half } = VESSEL;
    col(N, vx - half, TRENCH_Y, -half, vx + half, CORE.height, half, 'vessel');
    cyl(N, 'rivet', vx, -2.2, 0, 2.5, 2.9, 7.4, 30, { boxUvScale: 0.5 });
    cyl(N, 'cellGlass', vx, 4.2, 0, 2.1, 2.1, 5.4, 30, GHOST);
    for (const y of [1.5, 6.9]) cyl(N, 'pipeDark', vx, y, 0, 2.3, 2.3, 0.24, 30);
    // Hoops are bars, not discs: one looks in through them at the wheel. No post stands square to the way in.
    for (let i = 0; i < 24; i++) {
      const [a, b] = [(i / 24) * Math.PI * 2, ((i + 1) / 24) * Math.PI * 2];
      for (const y of [2.05, 6.3]) bar(N, y < 3 ? 'piston' : 'pipeDark', [vx + Math.cos(a) * 2.22, y, Math.sin(a) * 2.22], [vx + Math.cos(b) * 2.22, y, Math.sin(b) * 2.22], 0.13);
    }
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2;
      cyl(N, 'pipeDark', vx + Math.cos(a) * 2.24, 4.2, Math.sin(a) * 2.24, 0.1, 0.1, 5.6, 9);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      if (i % 2 === 0) bar(N, 'rust', [vx + c * 2.0, 8.4, s * 2.0], [vx + c * 6.6, 12.6, s * 6.6], 0.34, {});
      bar(N, 'pipeDark', [vx + c * 2.3, 1.3, s * 2.3], [vx + c * 3.0, -1.6, s * 3.0], 0.2, {});
    }
    cyl(N, 'rivet', vx, 7.9, 0, 2.0, 2.5, 1.8, 30, { boxUvScale: 0.5 });
    cyl(N, 'rivetRed', vx, 12.8, 0, 1.15, 2.0, 8.2, 26, { boxUvScale: 0.5 });
    for (const y of [9.4, 11.4, 13.4, 15.4]) cyl(N, 'pipeDark', vx, y, 0, 1.95 - (y - 9) * 0.1, 1.95 - (y - 9) * 0.1, 0.22, 26);
    // A crown of lamps and a maintenance ring round it.
    for (let i = 0; i < 16; i++) {
      const [a, b] = [(i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2];
      bar(N, 'pipeDark', [vx + Math.cos(a) * 4.6, 9.8, Math.sin(a) * 4.6], [vx + Math.cos(b) * 4.6, 9.8, Math.sin(b) * 4.6], 0.26, {});
      if (i % 4 === 0) {
        cyl(N, 'pipeDark', vx + Math.cos(a) * 4.6, 13.4, Math.sin(a) * 4.6, 0.04, 0.04, 7.2, 8);
        beacon(vx + Math.cos(a) * 4.6, 9.6, Math.sin(a) * 4.6, { red: i % 8 === 0 });
      }
    }
    // Console on the west lip.
    {
      const { x, z } = CONSOLE;
      solid(N, 'rivet', x + 0.1, 0, z - 1.4, x + 0.75, 1.0, z + 1.4, 'console', 'cover', { bevel: 0.05, boxUvScale: 0.8 });
      batcher.addBox(N, 'pipeDark', x + 0.32, 1.06, z, 0.75, 0.08, 2.9, { rot: [0, 0, 0.3] });
      for (const dz of [-0.95, -0.35, 0.25, 0.85]) batcher.addBox(N, 'screenGlow', x + 0.2, 1.075, z + dz, 0.05, 0.02, 0.34, { rot: [0, 0, 0.3], ...GHOST });
      for (const s of [-1, 1]) {
        batcher.addBox(N, 'screenDead', x + 0.66, 1.75, z + s * 0.72, 0.06, 0.86, 1.36, { rot: [0, s * 0.16, 0] });
        vis(N, 'pipeDark', x + 0.6, 1.0, z + s * 0.72 - 0.05, x + 0.7, 1.4, z + s * 0.72 + 0.05);
      }
      vis(N, 'safetyYellow', x + 0.08, 0.08, z - 1.36, x + 0.11, 0.34, z + 1.36, NO_SHADOW);
      sign(N, ['LONGCASE ARCHIVE', 'ANCHOR DATE   ########'], 1.5, x + 0.05, 0.63, z, WEST, STYLE.lab);
    }
    stencil('core', X(107.6), 0, 4.0, Math.PI / 2);
    stencil('chevrons', X(114.6), 0, 5.0, Math.PI / 2);
    stencil('keepclear', X(132), -12.6, 3.2, Math.PI);
    stencil('keepclear', X(132), 12.6, 3.2);
    stencil('arrow', X(136.4), 0, 3.0);
    for (const [x, z] of [[111.6, 10.6], [136.8, -10.4]]) for (let i = 0; i < 3; i++) crate(X(x + (i % 2) * 0.1), 0.62 * i, z, 1.5 - i * 0.2, 0.62, i);
    sign(N, ['TRANSIT SPINE', 'ELEVATOR 4   STAFF MOVEMENT ONLY'], 4.6, X(139.9), 6.2, 0, WEST, { ...STYLE.asf, fg: '#46e6d4' });
    // Cable bundles across the roof into the vessel's head.
    for (const z of [-8, -3, 4, 9]) pipeZ(N, 'screenDead', Math.min(0, z), Math.max(0, z), vx + z * 0.12, 14.6 + (z % 3) * 0.3, 0.12, NO_SHADOW);

    // 2411: the rotunda. A ring desk round the hall's regulator, where the vessel will stand.
    col(T, vx - 2.4, 0, -2.4, vx + 2.4, 1.1, 2.4, 'ring-desk', 'cover');
    cyl(T, 'walnut', vx, 0.5, 0, 2.5, 2.5, 1.0, 36, { boxUvScale: 0.8 });
    cyl(T, 'warmWood', vx, 1.04, 0, 2.6, 2.6, 0.09, 36, { boxUvScale: 0.6 });
    cyl(T, 'leather', vx, 1.09, 0, 2.3, 2.3, 0.02, 36, FLAT);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      deskLamp(vx + Math.cos(a) * 1.8, 1.1, Math.sin(a) * 1.8);
    }
    for (const x of [105.4, 119.5, 129.6, 137]) {
      for (const s of [-1, 1]) {
        cyl(T, 'paleStone', X(x), 5.6, s * 11.9, 0.36, 0.42, 11.2, 22, { boxUvScale: 0.5 });
        cyl(T, 'brass', X(x), 0.3, s * 11.9, 0.52, 0.56, 0.6, 22);
        cyl(T, 'paleStone', X(x), 11.3, s * 11.9, 0.75, 0.38, 0.6, 22);
        col(T, X(x) - 0.4, 0, s * 11.9 - 0.4, X(x) + 0.4, CORE.height, s * 11.9 + 0.4, `rot-col-${x}-${s}`);
        vis(T, 'plaster', X(x) - 0.3, 11.6, ...span(s * 11.5, s * 16).slice(0, 1), X(x) + 0.3, 12.4, span(s * 11.5, s * 16)[1]);
      }
    }
    for (const s of [-1, 1]) vis(T, 'plaster', X(104.6), 11.6, s * 11.9 - 0.3, X(140), 12.5, s * 11.9 + 0.3, { boxUvScale: 0.4 });
    for (const [x, y, z] of [[111, 2.95, 4], [111, 2.95, -4], [133, 3.35, 5], [133, 3.35, -5], [123, 7.35, 13], [115, 7.35, 13], [131, 7.35, 13]]) pendant(X(x), y, z, CORE.height);
    for (const [x, z] of [[106.4, -9.4], [106.4, 9.0], [138.4, -9.4], [138.4, 9.4]]) pottedTree(X(x), z, 3.0);
    bench(X(114.6), -5.4);
    bench(X(135.6), -8.8);

    // --- The elevator car
    const { minX: A, maxX: B, halfZ: Z, height: H } = LIFT;
    for (const layer of BOTH) {
      const skin = layer === N ? 'rivet' : 'walnut';
      const o = { boxUvScale: 0.5 };
      solid(layer, skin, A, H, -Z - 0.4, B, H + 0.4, Z + 0.4, `lift-roof-${layer}`, 'ceiling', o);
      for (const s of [-1, 1]) solid(layer, skin, A, 0, ...span(s * Z, s * (Z + 0.4)).slice(0, 1), B, H, span(s * Z, s * (Z + 0.4))[1], `lift-side-${s}-${layer}`, 'wall', o);
      solid(layer, skin, B, 0, -Z - 0.4, B + 0.4, H + 0.4, Z + 0.4, `lift-end-${layer}`, 'wall', o);
    }
    for (const s of [-1, 1]) {
      vis(N, 'liftGlow', A + 0.3, 2.7, s * (Z - 0.04) - 0.03, B - 0.3, 2.78, s * (Z - 0.04) + 0.03, GHOST);
      pipeX(N, 'piston', A + 0.3, B - 0.3, 1.05, s * (Z - 0.1), 0.035, NO_SHADOW);
    }
    vis(N, 'liftGlow', A + 1, H - 0.06, -0.6, B - 1, H - 0.02, 0.6, GHOST);
  }

  // --- A courtyard and the city beyond the 2411 windows ------------------------------------------------
  section('out');
  vis(T, 'thenSidewalk', X(-40), -0.6, -80, X(190), -0.2, -16.7, FLAT);
  for (let i = 0; i < 9; i++) {
    const x = 4 + i * 16.5 + rand() * 4;
    tree(X(x), -0.2, -26 - rand() * 5, 7.5 + rand() * 2.5, 3.0 + rand() * 0.8, 30);
  }
  {
    const stone = ['sandstone', 'paintedPlaster', 'brick', 'sandstoneTrim'];
    let x = -36;
    for (let i = 0; x < 180; i++) {
      const w = 13 + rand() * 11;
      const h = 10 + rand() * 9;
      const z = -52 - rand() * 8;
      vis(T, stone[i % 4], X(x), -0.4, z - 14, X(x + w), h, z, { ...GHOST, boxUvScale: 0.14 });
      vis(T, 'sandstoneTrim', X(x) - 0.3, h, z - 14.3, X(x + w) + 0.3, h + 0.5, z + 0.3, GHOST);
      for (let y = 1.6; y < h - 2.4; y += 3.6) for (let k = 0; k < Math.floor(w / 3); k++) vis(T, 'ironWork', X(x + 1 + k * 3), y, z, X(x + 2.5 + k * 3), y + 2.1, z + 0.08, GHOST);
      x += w + 1 + rand() * 4;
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
    solid(layer, layer === N ? 'rivet' : 'walnut', c.x - 0.8, 0, c.z - 0.4, c.x + 0.8, 0.62, c.z + 0.4, `cache-${c.id}`, 'cover', { bevel: 0.03, boxUvScale: 0.9 });
    vis(layer, layer === N ? 'pipeDark' : 'warmWood', c.x - 0.72, 0.62, c.z - 0.32, c.x - 0.04, 0.92, c.z + 0.32, { bevel: 0.02 });
    vis(layer, 'enamel', c.x + 0.06, 0.62, c.z - 0.3, c.x + 0.7, 0.98, c.z + 0.3, { bevel: 0.02 });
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
    cross.position.set(c.x + 0.38, 1.0, c.z);
    sections[i].group.add(cross);
    cacheLamps[c.id] = cross;
  }

  // =================================================================================================
  // Moving pieces
  // =================================================================================================
  function movable(parent, layer, build) {
    const g = new THREE.Group();
    const b = newBatcher();
    build((mat, x0, y0, z0, x1, y1, z1, o) => b.addBox(layer, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, o), b);
    owned.push(...b.flush(g).map((m) => m.geometry));
    parent.add(g);
    return g;
  }
  // Doors slide up into the wall.
  const doors = {};
  for (const def of Object.values(DOORS)) {
    const groups = (def.now ? [N] : BOTH).map((layer) => {
      const g = movable((gates.find((w) => w.door === def.id) ?? sections[sectionFor(def.x)]).group, layer, (p, b) => {
        if (layer === N) {
          p('rivet', -0.17, 0, -DOOR_HALF, 0.17, DOOR_H, DOOR_HALF, { boxUvScale: 0.6 });
          for (const s of [-1, 1]) {
            const x = s * 0.2;
            p('rivetRed', Math.min(0, x * 1.16), 0.5, -DOOR_HALF + 0.12, Math.max(0, x * 1.16), 1.42, DOOR_HALF - 0.12, { bevel: 0.04, boxUvScale: 0.7 });
            p('rivet', Math.min(0, x * 1.16), 2.1, -DOOR_HALF + 0.12, Math.max(0, x * 1.16), 3.2, DOOR_HALF - 0.12, { bevel: 0.04, boxUvScale: 0.7 });
            p('safetyYellow', Math.min(0, x), 0.02, -DOOR_HALF + 0.04, Math.max(0, x), 0.34, DOOR_HALF - 0.04, NO_SHADOW);
            p('pipeDark', Math.min(0, x * 1.4), 1.5, -DOOR_HALF + 0.05, Math.max(0, x * 1.4), 2.0, DOOR_HALF - 0.05, { bevel: 0.03 });
            p('beaconRed', x * 1.42 - 0.01, 1.71, -0.7, x * 1.42 + 0.01, 1.79, 0.7, GHOST);
          }
          for (const z of [-1.05, 0, 1.05]) b.addCylinder(N, 'piston', 0, 1.75, z, 0.2, 0.2, 0.62, 16, { rot: [0, 0, Math.PI / 2] });
        } else {
          for (const s of [-1, 1]) {
            p('walnut', -0.05, 0.02, Math.min(0.02 * s, s * DOOR_HALF), 0.05, DOOR_H, Math.max(0.02 * s, s * DOOR_HALF), { boxUvScale: 0.62 });
            p('brass', -0.075, 1.0, s * 0.16 - 0.03, 0.075, 1.5, s * 0.16 + 0.03, NO_SHADOW);
            p('walnut', -0.06, 0.02, -0.03, 0.06, DOOR_H, 0.03, { boxUvScale: 1.2 }); // the meeting stile
            p('brass', -0.06, 0.02, s * 0.85 - 0.68, 0.06, 0.26, s * 0.85 + 0.68, NO_SHADOW);
          }
        }
      });
      g.position.set(def.x, 0, def.z);
      if (def.axis === 'z') g.rotation.y = Math.PI / 2;
      return g;
    });
    doors[def.id] = { def, groups, open: false, k: 0, colliders: [] };
  }
  function syncDoorColliders(door) {
    const { x, z, axis, id, now: nowOnly } = door.def;
    if (!door.open && door.colliders.length === 0) {
      const [hx, hz] = axis === 'x' ? [0.3, DOOR_HALF] : [DOOR_HALF, 0.3];
      door.colliders = (nowOnly ? [now] : [then, now]).map((w) => ({ w, box: w.addBox(x - hx, 0, z - hz, x + hx, DOOR_H, z + hz, { id: `l5-door-${id}`, tag: 'door' }) }));
    } else if (door.open && door.colliders.length > 0) {
      for (const { w, box } of door.colliders) w.removeBox(box);
      door.colliders = [];
    }
  }
  function poseDoor(door) {
    for (const g of door.groups) {
      g.position.y = door.k * (DOOR_H - 0.08);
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

  // The Kestrel in its cradle, turning a little so it catches the lamp.
  const carbine = createArcCarbineProp(
    { steel: mats.pipeDark, carbon: mats.screenDead, trim: mats.piston, grip: mats.screenDead, ceramic: mats.enamel, core: mats.beaconAmber, arc: mats.scanTeal },
    N
  );
  carbine.group.rotation.y = Math.PI / 2;
  carbine.group.scale.setScalar(0.0145);
  carbine.group.position.set(RACK.x - 0.16, 1.42, -7.42);
  sections[0].group.add(carbine.group);
  // A lever on interlock A, a wheel on the steam main.
  const lever = movable(sections[2].group, N, (p) => {
    p('piston', -0.04, 0, -0.04, 0.04, 0.52, 0.04);
    p('beaconRed', -0.13, 0.46, -0.05, 0.13, 0.58, 0.05, GHOST);
  });
  lever.position.set(INTERLOCK.x + 0.42, 1.4, INTERLOCK.z - 0.38);
  const wheel = movable(sections[2].group, T, (p, b) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      b.addBox(T, 'rivetRed', Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0, 0.07, 0.21, 0.07, { rot: [0, 0, a] });
    }
    for (const r of [0, Math.PI / 2]) b.addBox(T, 'rivetRed', 0, 0, 0, 0.7, 0.05, 0.05, { rot: [0, 0, r] });
    b.addCylinder(T, 'brass', 0, 0, 0.12, 0.05, 0.05, 0.3, 12, { rot: [Math.PI / 2, 0, 0] });
  });
  wheel.position.set(VALVE.x - 0.3, 1.15, VALVE.z + 0.22);
  // The device in its vessel, and the clock that stands on the same spot in 2411.
  const parts = { N, T, vis, cyl, bar, movable, note };
  section(3);
  const device = buildDevice({ ...parts, group: sections[3].group });
  const regulator = buildRegulator({ ...parts, group: sections[3].group });

  // =================================================================================================
  // Furniture of both eras
  // =================================================================================================
  const kitOf = { N, T, X, vis, cyl, bar, col, pipeX, pipeZ, push, section, stencil, wallStencil, dust, rugs, panels, mainPools, emergencyPools, cones, note, sign, props, STYLE, bookcase, pendant, rackUnits, bays, chests, ringGeometry: (r0, r1) => new THREE.RingGeometry(r0, r1, 64) };
  dressLab(kitOf);
  dressLibrary(kitOf);

  // =================================================================================================
  // Flush, plants, wear, stencils, atmosphere
  // =================================================================================================
  const plantGeo = createFoliageClusterGeometry();
  owned.push(plantGeo);
  const plantMeshes = props.flushInstances();
  const written = notices.build();
  let meshCount = 0;
  let plantCount = 0;
  for (const s of [...sections, ...gates, outside]) {
    const meshes = s.batcher.flush(s.group);
    owned.push(...meshes.map((m) => m.geometry));
    meshCount += meshes.length;
    if (!s.foliage.length) continue;
    plantCount += s.foliage.length;
    const mesh = new THREE.InstancedMesh(plantGeo, kit.materials.foliageCard, s.foliage.length);
    const [m, q, e, p, k, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
    s.foliage.forEach((f, i) => {
      e.set(f.tilt, f.ry, f.tilt * 0.6, 'YXZ');
      m.compose(p.set(f.x, f.y, f.z), q.setFromEuler(e), k.set(f.s, f.sy, f.s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.copy(f.color).multiplyScalar(0.5 + rand() * 0.24)); // dark enough to stay leaves in the sun
    });
    mesh.name = 'recovery-plants';
    mesh.layers.set(T);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    s.group.add(mesh);
    plantMeshes.push(mesh);
  }

  const wearRand = seededRandom(40117);
  const wearNow = [];
  const wearThen = [];
  {
    const at = (lo, hi) => lo + (hi - lo) * wearRand();
    const scatter = (list, x0, z0, x1, z1, count, kinds, size = [0.9, 2.4], y = 0) => {
      for (let i = 0; i < count; i++) {
        const w = at(size[0], size[1]);
        const half = w * 0.71;
        list.push({ kind: kinds[Math.floor(wearRand() * kinds.length)], w, h: w, turn: wearRand() * 6.28, x: X(at(x0 + half, x1 - half)), y: y + 0.008, z: at(z0 + half, z1 - half) });
      }
    };
    const GRIME = ['oil', 'scuff', 'scuff', 'scorch', 'oil'];
    scatter(wearNow, 0.4, -3.2, 7.8, 3.2, 7, GRIME);
    scatter(wearNow, 8.8, -7.6, 16.8, 7.6, 12, GRIME);
    scatter(wearNow, 18.2, -7, 34, 7.6, 18, GRIME);
    scatter(wearNow, 35, -11, 74, 11, 46, GRIME);
    scatter(wearNow, 75, -9.6, 82.4, 9.6, 10, GRIME);
    scatter(wearNow, 84, -9.6, 96, -0.8, 8, GRIME);
    scatter(wearNow, 79.4, 0.8, 95.8, 9.6, 12, GRIME);
    scatter(wearNow, 97, -9.6, 103.8, 9.6, 9, GRIME);
    scatter(wearNow, 105, -15.6, 117.6, 15.6, 24, GRIME);
    scatter(wearNow, 128.4, -15.6, 139.8, 15.6, 22, GRIME);
    // Burns at the foot of the barricade and both service locks: this has been fought over before.
    for (const [x, z, w] of [[54.6, -5.4, 2.6], [54.4, 6.2, 3.0], [57.2, 1.2, 2.4], [132, -14.2, 2.8], [132, 14.2, 2.8], [16.2, 2.2, 2.4]]) wearNow.push({ kind: 'scorch', x: X(x), y: 0.011, z, w, h: w, turn: x });
    for (const [r, top] of [[INTAKE, 5.2], [CELLS, 8.4], [DECON, 5.2], [CORE, 5.2]]) {
      for (const s of [-1, 1]) {
        for (let x = r.minX + 1.2; x < r.maxX - 1.2; x += 1.9) {
          if (wearRand() < 0.3 || Math.abs(x - DOORS.serviceN.x) < 3) continue;
          const h = at(1.8, 3.6);
          wearNow.push({ kind: wearRand() < 0.14 ? 'scorch' : 'rust', x, y: top - h / 2, z: s * (r.halfZ - 0.012), w: at(0.9, 1.8), h, wall: [0, -s] });
        }
      }
    }
    for (const [x, s] of [[17, -1], [82.6, -1]]) for (const z of [-6, -2.6, 2.6, 6]) if (x < 50 || z < 0) wearNow.push({ kind: z % 4 === 0 ? 'scorch' : 'rust', x: X(x) - 0.15, y: 2.4, z, w: 2.2, h: 2.8, wall: [s, 0] });
    scatter(wearThen, 1, -7, 34, 7, 9, ['scuff'], [0.8, 1.6]);
    scatter(wearThen, 35, -10, 74, 10, 14, ['scuff'], [0.8, 1.6]);
    scatter(wearThen, 105, -11, 139, 11, 10, ['scuff'], [0.8, 1.6]);
  }
  const wear = createWear([[T, wearThen], [N, wearNow]], wearRand);
  root.add(...wear.meshes);

  /** Quads lying on floors and walls, cut from an atlas of `cols` by `rows`: stencils, dust and rugs. */
  function decals(marks, cells, cols, rows, material, layer, name) {
    const [pos, nrm, uv] = [[], [], []];
    const [n, u, v] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const m of marks) {
      if (m.wall) {
        n.set(m.wall[0], 0, m.wall[1]);
        v.set(0, 1, 0);
        u.crossVectors(v, n);
      } else {
        // `turn` 0 reads for someone facing -Z; a quarter turn for someone walking east.
        n.set(0, 1, 0);
        u.set(Math.cos(m.turn), 0, Math.sin(m.turn));
        v.crossVectors(n, u);
      }
      const [cx, cy] = cells[m.cell];
      for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
        const [du, dv] = [(s - 0.5) * m.w, (t - 0.5) * m.h];
        pos.push(m.x + u.x * du + v.x * dv, m.y + u.y * du + v.y * dv, m.z + u.z * du + v.z * dv);
        nrm.push(n.x, n.y, n.z);
        uv.push((cx + s) / cols, 1 - (cy + 1 - t) / rows);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.layers.set(layer);
    mesh.receiveShadow = true;
    if (mesh.material.transparent) mesh.renderOrder = 1;
    root.add(mesh);
    owned.push(geo);
  }
  decals(paint, STENCILS, 2, STENCIL_ROWS, palette.own.stencil, N, 'recovery-stencils');
  decals(dust, DUST, 2, 2, palette.own.dust, N, 'recovery-dust');
  decals(rugs, { all: [0, 0] }, 1, 1, palette.own.rug, T, 'recovery-rugs');

  // Sun through the 2411 windows, a card per half bay, along the key light.
  const sunShafts = [];
  for (const [room, sill] of [[INTAKE, 2.7], [CELLS, 5.3], [DECON, 2.8], [CORE, 5.3]]) {
    const bays = Math.round((room.maxX - room.minX) / 4);
    const step = (room.maxX - room.minX) / bays;
    const head = room.height - 0.9;
    for (let i = 0; i < bays; i++) {
      const x = room.minX + step * (i + 0.5);
      for (const y of [sill + (head - sill) * 0.3, sill + (head - sill) * 0.74]) {
        const k = Math.min((y - 0.05) / -SUN[1], (room.halfZ * 2) / SUN[2]);
        const top = [x, y, -room.halfZ + 0.05];
        sunShafts.push({ top, bottom: [x + SUN[0] * k, y + SUN[1] * k, top[2] + SUN[2] * k], width: step - 1.2, spread: 1.04, color: '#ffc878', gain: 0.075, across: [1, 0] });
      }
    }
  }
  const shaftsThen = createLightShafts(sunShafts, T);
  const shaftsNow = createLightShafts(cones, N);
  const volume = (r, count, color, gain, size) => ({ min: [r.minX, 0.3, -r.halfZ + 1], max: [r.maxX, Math.min(r.height, 9), r.halfZ - 1], count, color, gain, size });
  const motesThen = createMotes([volume(INTAKE, 170, '#ffd48a', 0.8, 0.026), volume(CELLS, 300, '#ffd48a', 0.8, 0.028), volume(DECON, 150, '#ffd48a', 0.8, 0.026), volume(CORE, 260, '#ffd48a', 0.8, 0.028)], T, rand);
  const motesNow = createMotes([volume(INTAKE, 170, '#ffb27a', 0.42, 0.024), volume(CELLS, 280, '#c8d8e0', 0.4, 0.026), volume(DECON, 170, '#ffb27a', 0.45, 0.024), volume(CORE, 280, '#a8dce4', 0.45, 0.026)], N, rand);
  root.add(shaftsThen, shaftsNow, motesThen, motesNow);

  // --- 2650's grid: what it feeds, and what comes on when it is gone ----------------------------------------
  const grid = { mains: { value: 1 }, haze: { value: 1 } }; // room lamps and their beams; dust in the air
  onPower(shaftsNow, grid.mains);
  onPower(motesNow, grid.haze);
  const lit = createPanels(panels, N);
  const lampPools = createLightPools(mainPools.map((p) => ({ ...p, strobe: true })), N); // `strobe`: takes its gain from update()
  const wayPools = createLightPools(emergencyPools.map((p) => ({ ...p, strobe: true })), N);
  const copyScreen = createCopyScreen(1.24, 0.72, N);
  copyScreen.mesh.position.set(CONSOLE.x + 0.615, 1.75, 0.72);
  copyScreen.mesh.rotation.y = WEST + 0.16;
  const logScreen = createCopyScreen(1.24, 0.72, N, { log: true });
  logScreen.mesh.position.set(CONSOLE.x + 0.615, 1.75, -0.72);
  logScreen.mesh.rotation.y = WEST - 0.16;
  sections[3].group.add(copyScreen.mesh, logScreen.mesh);
  root.add(lit.mesh, lampPools.mesh, wayPools.mesh);

  // Beacon sweeps: two opposite cones per lamp, turned in the vertex shader. One draw per room.
  const sweepTurn = { value: 0 };
  const sweeps = sections.map((sec3, i) => {
    const mine = beacons.map((b, n) => ({ ...b, n })).filter((b) => b.section === i);
    const arm = (b, dir) => ({ top: [b.x + dir * 0.1, b.y, b.z], bottom: [b.x + dir * 3.4, b.y - 0.5, b.z], width: 0.16, spread: 7, color: b.red ? '#ff2410' : '#ff8418', gain: 0.2, across: [0, 1] });
    const mesh = onPower(createLightShafts(mine.flatMap((b) => [arm(b, 1), arm(b, -1)]), N), grid.mains);
    const { geometry, material } = mesh;
    const each = geometry.attributes.position.count / mine.length;
    const pivot = new Float32Array(mine.length * each * 4);
    for (let k = 0; k < mine.length * each; k++) {
      const b = mine[Math.floor(k / each)];
      pivot.set([b.x, b.z, b.n * 1.7, b.n % 2 ? 1 : -1], k * 4);
    }
    geometry.setAttribute('aPivot', new THREE.BufferAttribute(pivot, 4));
    material.uniforms.uTurn = sweepTurn;
    material.vertexShader = `attribute vec4 aPivot;\nuniform float uTurn;\nvec3 sweep(vec3 v) { float a = aPivot.z + aPivot.w * uTurn; return vec3(cos(a) * v.x + sin(a) * v.z, v.y, cos(a) * v.z - sin(a) * v.x); }\n${material.vertexShader
      .replace('vec4(position, 1.0)', 'vec4(sweep(position - vec3(aPivot.x, 0.0, aPivot.y)) + vec3(aPivot.x, 0.0, aPivot.y), 1.0)')
      .replace('normalMatrix * normal', 'normalMatrix * sweep(normal)')}`;
    geometry.boundingSphere = null;
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius += 3.5;
    sec3.group.add(mesh);
    return mesh;
  });

  const jet = (x, y, z, dir, length = 2.8, opacity = 0.22, size = 0.34) => ({ x: X(x), y, z, dir, length, size, rate: 0.7, opacity, color: '#9aa4a8' });
  const mist = (x, y, z, length, size, opacity, spread, color = '#7f8a90') => ({ x: X(x), y, z, dir: [0, 1, 0], length, size, spread, rate: 0.14, opacity, color });
  const vents = createSteamSystem({
    layer: N,
    high: quality !== 'Low',
    jets: [
      jet(3.4, 3.2, -3.3, [0.1, -0.5, 1], 2.2), jet(5.4, 3.2, 3.3, [-0.1, -0.5, -1], 2.2), jet(14.2, 5.4, -7.0, [0.2, -0.6, 1]), jet(28.6, 5.4, 7.0, [-0.3, -0.5, -1]),
      jet(43, 8.6, 13.8, [0.2, -0.4, -1], 3.4), jet(66.4, 8.6, -13.8, [-0.3, -0.4, 1], 3.4), jet(80, 5.0, -1.2, [0.2, -0.2, -1]), jet(99.6, 5.4, 9.0, [0.1, -0.5, -1]),
      jet(113, 5.4, -14.8, [0.3, -0.4, 1], 3.2), jet(136, 5.4, 14.8, [-0.3, -0.4, -1], 3.2),
      mist(120, TRENCH_Y + 0.4, -4, 5.6, 1.3, 0.2, 1.8, '#4f8e96'), mist(126, TRENCH_Y + 0.4, 4, 5.6, 1.3, 0.2, 1.8, '#4f8e96'), mist(120, TRENCH_Y + 0.4, 4, 5.0, 1.2, 0.18, 1.6, '#4f8e96'),
    ],
  });
  const curtainSteam = createSteamSystem({
    layer: N,
    high: quality !== 'Low',
    jets: Array.from({ length: 9 }, (_, i) => ({ x: CURTAIN.x + (i % 2 ? 0.16 : -0.16), y: i % 2 ? 0.05 : CURTAIN.h - 0.45, z: 1.0 + i * 1.07, dir: [0, i % 2 ? 1 : -1, 0], length: 4.0, size: 0.72, spread: 0.32, rate: 1.5, opacity: 0.44, color: '#d8a890' })),
  });
  const breachSteam = createSteamSystem({
    layer: N,
    high: quality !== 'Low',
    jets: [-1, 1].flatMap((s) => [-1.9, 1.9].map((d) => ({ x: X(132 + d), y: 3.4, z: s * 15.0, dir: [-d * 0.1, -0.5, -s], length: 4.4, size: 0.5, spread: 0.3, rate: 1.3, opacity: 0.4, color: '#b8b0a8' }))),
  });
  breachSteam.setStrength(0);
  root.add(vents.object, curtainSteam.object, breachSteam.object);

  let alarm = 0.35; // 0 quiet .. 1 full
  let alarmTarget = 0.35;
  let curtain = 1;
  let curtainTarget = 1;
  let curtainBox = null;
  let breach = 0;
  let breachTarget = 0;
  let leverK = 0;
  let leverTarget = 0;
  let wheelTurn = 0;
  let wheelTarget = 0;
  let low = false;
  let blackout = 0; // 0 the grid is up, 1 it is gone; 0.8 with the emergency strips at full
  let blackoutTarget = 0;
  let copied = 0;
  let copyTarget = 0;

  const glow = (key, k) => {
    if (palette.own[key]) palette.own[key].emissiveIntensity = k; // the unit tests build with a bare palette
  };
  /** Everything 2650 runs on the grid, at the blackout level in force. 2411 has none of these materials. */
  function posePower() {
    const mains = lampGain(blackout);
    const emergency = emergencyGain(blackout);
    grid.mains.value = mains;
    grid.haze.value = 0.25 + 0.75 * mains;
    glow('lampWell', 4.2 * mains);
    glow('floodGlow', 6 * mains);
    glow('scanTeal', 1.8 * mains);
    glow('screenGlow', 1.7 * mains);
    glow('emberGlow', 0.62 * mains);
    written.materials.get(N).emissiveIntensity = mains;
    lit.uniforms.uMains.value = mains;
    lit.uniforms.uEmergency.value = emergency;
    // The archive and Sato's deck fall back on their own cells, just enough to read.
    lit.uniforms.uBattery.value = 0.3 + 0.7 * mains;
    copyScreen.uniforms.uPower.value = logScreen.uniforms.uPower.value = 0.3 + 0.7 * mains;
    lampPools.update(time.value, mains);
    wayPools.update(time.value, emergency);
    // Lamps pulse with the point lights (the same 5.2 rad/s as render/lighting.js).
    const t = time.value;
    const pulse = 0.5 + 0.5 * Math.cos(t * 5.2);
    glow('beaconRed', mains * (1.1 + (2.2 + alarm * 3.4) * pulse));
    glow('beaconAmber', mains * (1.6 + 1.2 * (1 - pulse)));
    glow('cellStrip', mains * 1.5 * (Math.sin(t * 1.7) * Math.sin(t * 13.1) > 0.82 ? 0.35 : 1)); // tired ballasts
    glow('vesselGlow', Math.max(0.12, mains) * (1.6 + 0.35 * Math.sin(t * 1.1) + alarm * 0.5));
    palette.servers.emissiveIntensity = mains * (2.4 + 0.5 * Math.sin(t * 9) * Math.sin(t * 2.3));
  }
  function setBlackout(k, { immediate = false } = {}) {
    blackoutTarget = THREE.MathUtils.clamp(Number(k) || 0, 0, 1);
    if (!immediate) return;
    blackout = blackoutTarget;
    posePower();
  }
  /** 0..1 of the archive across: the console's screen, and the racks lighting outwards from it. */
  function setCopyProgress(k, { immediate = false } = {}) {
    copyTarget = THREE.MathUtils.clamp(Number(k) || 0, 0, 1);
    if (immediate || copyTarget < copied) copied = copyTarget; // a restart goes straight back
    poseCopy();
  }
  function poseCopy() {
    lit.uniforms.uCopy.value = copied;
    copyScreen.uniforms.uCopy.value = copied;
  }

  /** The steam across the south lane: a wall while it blows. */
  function setCurtain(on, { immediate = false } = {}) {
    curtainTarget = on ? 1 : 0;
    if (immediate) curtain = curtainTarget;
    if (on && !curtainBox) curtainBox = now.addBox(CURTAIN.x - 0.3, 0, CURTAIN.minZ, CURTAIN.x + 0.3, CURTAIN.h, CURTAIN.maxZ, { id: 'l5-curtain', tag: 'bound', seeThrough: true });
    else if (!on && curtainBox) {
      now.removeBox(curtainBox);
      curtainBox = null;
    }
  }
  setCurtain(true, { immediate: true });

  function setQuality(tier) {
    low = tier === 'Low';
    for (const o of [shaftsThen, shaftsNow, ...sweeps]) o.visible = !low;
    showFine();
    for (const m of [motesThen, motesNow]) m.geometry.setDrawRange(0, low ? 160 : Infinity);
    for (const s of [vents, curtainSteam, breachSteam]) s.setDetail(!low);
  }
  // Books, papers and mugs: only in the room Holt is in, and not on Low.
  let here = 0;
  let warming = false;
  function showFine() {
    sections.forEach((s, i) => (s.fine.visible = warming || (!low && i === here)));
  }
  setQuality(quality);
  posePower();

  function tick(dt) {
    if (dt <= 0) return;
    time.value += dt;
    const t = time.value;
    const ease = (v, target, rate) => v + (target - v) * Math.min(1, dt * rate);
    palette.syncTextures();
    for (const d of Object.values(doors)) {
      const target = d.open ? 1 : 0;
      if (d.k === target) continue;
      d.k = target > d.k ? Math.min(1, d.k + dt * 2.6) : Math.max(0, d.k - dt * 3.4);
      poseDoor(d);
    }
    alarm = ease(alarm, alarmTarget, 1.6);
    curtain = curtainTarget === 0 && curtain < 0.01 ? 0 : ease(curtain, curtainTarget, 1.5);
    breach = breachTarget === 0 && breach < 0.004 ? 0 : ease(breach, breachTarget, breachTarget > breach ? 3 : 0.5);
    leverK = ease(leverK, leverTarget, 7);
    wheelTurn = ease(wheelTurn, wheelTarget, 2.6);
    lever.rotation.x = -0.9 + leverK * 2.1;
    wheel.rotation.z = wheelTurn;
    if (blackout !== blackoutTarget) {
      // As long as lighting.js takes: 0.8 s down, a little longer back.
      const d = dt / 0.8;
      blackout = blackoutTarget > blackout ? Math.min(blackoutTarget, blackout + d) : Math.max(blackoutTarget, blackout - d * 0.6);
    }
    if (copied !== copyTarget) {
      copied = Math.min(copyTarget, copied + dt * 0.5);
      poseCopy();
    }
    posePower();
    lit.uniforms.uTime.value = copyScreen.uniforms.uTime.value = t;
    if (warming || here === 3) {
      device.step(dt, grid.mains.value);
      regulator.step(dt);
    }
    if (carbine.group.visible) {
      carbine.group.position.y = 1.42 + Math.sin(t * 1.6) * 0.012;
      carbine.group.rotation.x = Math.sin(t * 0.7) * 0.05;
    }
    sweepTurn.value += dt * 2.6 * (0.7 + alarm * 0.6);
    vents.update(t);
    curtainSteam.update(t);
    curtainSteam.setStrength(curtain);
    breachSteam.update(t);
    breachSteam.setStrength(breach);
    for (const m of [shaftsThen, shaftsNow, motesThen, motesNow]) m.material.uniforms.uTime.value = t;
  }

  /** Draws the room the camera is in and its neighbours. */
  function updateView(cameraPos) {
    here = sectionFor(cameraPos.x);
    // A neighbour shows when its door is off the floor, or with the eye in the wall itself.
    const through = (i) => gates[i] && (doors[gates[i].door].k > 0 || Math.abs(cameraPos.x - gates[i].x) < 1.2);
    sections.forEach((s, i) => (s.group.visible = warming || i === here || (i === here - 1 && through(i)) || (i === here + 1 && through(here))));
    gates.forEach((g, i) => (g.group.visible = warming || i === here || i === here - 1));
    showFine();
  }

  // Soft effects must stay out of the ambient occlusion depth pass.
  const softFx = [shaftsThen, shaftsNow, motesThen, motesNow, lampPools.mesh, wayPools.mesh, vents.object, curtainSteam.object, breachSteam.object, ...sweeps];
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
    id: 'recovery',
    root,
    collision: { then, now },
    bounds: { minX: INTAKE.minX, maxX: LIFT.maxX, minZ: -21, maxZ: 21, lidY: CORE.height },
    spawn: SPAWNS.airlock,
    denialSpots: [
      { id: 'intake-bulkhead', x: X(17.8), y: 0, z: 0, description: 'Glass partition of the library hall in THEN, lockdown bulkhead in NOW' },
      { id: 'core-trench', x: X(119.6), y: 0, z: 4.4, description: 'Rotunda floor in THEN, open trench in NOW' },
    ],
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: FOG_VOLUMES,
    // Thin mist in both eras, darker than the outdoor levels', so the black stays black.
    fogLook: {
      now: { density: 0.022, color: [0.02, 0.021, 0.024], horizon: [0.016, 0.022, 0.03], sunTint: [0.01, 0.014, 0.018] },
      then: { density: 0.006, color: [0.24, 0.18, 0.11], horizon: [0.2, 0.15, 0.1], sunTint: [0.2, 0.13, 0.06], sunDir: [-0.21, 0.57, -0.8] },
    },
    postLook: {
      ao: { radius: 0.85, scale: 1.3, blend: 0.95 },
      now: { contrast: 0.1, vignette: 0.1, bloom: 0.34, bloomThreshold: 1.1 },
      then: { contrast: 0.14, split: 0.1, vignette: 0.1, bloom: 0.2, bloomThreshold: 1.5 },
    },
    mistFloorFor,
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: { mergedMeshCount: meshCount, plants: plantCount, beacons: beacons.length, instances: plantMeshes.length, thenBoxCount: then.boxes.length, nowBoxCount: now.boxes.length },
    setQuality,
    updateView,
    setVisible(visible) {
      root.visible = Boolean(visible);
    },
    /** Warmup: every room and hidden system on for one frame, so its programs compile behind the loading card. */
    setWarmupVisible(visible) {
      warming = visible;
      if (visible) updateView(SPAWNS.airlock);
      breachSteam.setStrength(visible ? 1 : 0);
    },
    setBlackout,
    get blackout() {
      return blackoutTarget;
    },
    setCopyProgress,
    /** Where the copy runs: the middle of the console's screens. */
    consolePos: Object.freeze({ x: CONSOLE.x + 0.3, y: CONSOLE.y + 1.4, z: CONSOLE.z }),
    setDoorOpen,
    isDoorOpen: (id) => Boolean(doors[id]?.open),
    setCacheUsed(id, used) {
      if (cacheLamps[id]) cacheLamps[id].visible = !used;
    },
    setCarbineTaken(taken) {
      carbine.group.visible = !taken;
    },
    setCurtain,
    get curtainOn() {
      return curtainBox !== null;
    },
    setInterlock(thrown, { immediate = false } = {}) {
      leverTarget = thrown ? 1 : 0;
      if (immediate) leverK = leverTarget;
    },
    setValve(shut, { immediate = false } = {}) {
      wheelTarget = shut ? Math.PI * 4 : 0;
      if (immediate) wheelTurn = wheelTarget;
    },
    /** 0..1: how hard the lockdown lamps beat. */
    setAlarm(level, { immediate = false } = {}) {
      alarmTarget = level;
      if (immediate) alarm = level;
    },
    get alarm() {
      return alarm;
    },
    /** Steam off both service locks as they blow. */
    setBreach(level, { immediate = false } = {}) {
      breachTarget = level;
      if (immediate) breach = level;
    },
    tick,
    dispose() {
      scene.remove(root);
      for (const o of owned) o.dispose();
      for (const m of [shaftsThen, shaftsNow, motesThen, motesNow, ...sweeps]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      for (const m of plantMeshes) m.dispose();
      carbine.dispose();
      wear.dispose();
      for (const o of [lit, lampPools, wayPools, copyScreen, logScreen, written]) o.dispose();
      for (const s of [vents, curtainSteam, breachSteam]) s.dispose();
      palette.dispose();
    },
  };
}
