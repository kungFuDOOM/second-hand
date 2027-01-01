/**
 * Level 8, GARRICK: builds the two eras from layout.js. Every solid there gets its box in the collision world and its
 * metal, concrete, brick or hedge here, so what stops him is always something he can see. The dressing round it is in
 * rooms.js (2650) and park.js (2411). This file is what moves and changes: gates, lockers, rigs, screens.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { createLightPools } from '../harbour/glow.js';
import { createLightShafts } from '../scrubber/ambience.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { createBuilder, GHOST, N, NO_SHADOW, T } from '../transit/build.js';
import { createBoards } from '../transit/screens.js';
import { createBulwarkMaterials } from '../bulwark/materials.js';
import { createMotes, createOvercast, createScanGlass } from '../../fx/garrickFx.js';
import { GARRICK_FOG, GARRICK_FOG_LOOK, GARRICK_POST_LOOK } from '../../render/garrickLights.js';
import { ARMOR, CACHES, COVER_POINTS, GATES, ORIGIN_X, PARK, RIGS, SOLIDS, SPAWNS, addSolids, mistFloorFor } from './layout.js';
import { createPark, dressThen } from './park.js';
import { buildRig, dressNow } from './rooms.js';
import { createScreens } from './screens.js';

const X = (x) => ORIGIN_X + x;
const FOG_VOLUMES = Object.freeze([
  { x: X(69), y: -10, z: 0, r: 14, color: [0.42, 0.24, 0.1], strength: 0.3 },
  { x: X(106), y: 4, z: 0, r: 9, color: [0.5, 0.26, 0.08], strength: 0.24 },
  { x: X(128), y: 4, z: -2, r: 9, color: [0.5, 0.26, 0.08], strength: 0.22 },
  { x: X(203), y: 5, z: 0, r: 9, color: [0.4, 0.22, 0.1], strength: 0.24 },
]);

/** Wet grass: one small tiling sheet, painted once. */
function grassSheet() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  const rand = seededRandom(91011);
  g.fillStyle = '#5c7040';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const [x, y] = [rand() * 256, rand() * 256];
    g.strokeStyle = ['#4a5f34', '#6d8248', '#7d8f52', '#3f522f', '#86854a'][Math.floor(rand() * 5)];
    g.globalAlpha = 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 6);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export function buildGarrickLevel({ scene, kit, quality = 'High', settings = null }) {
  const root = new THREE.Group();
  root.name = 'level-garrick';
  const [groupThen, groupNow] = ['l8-then', 'l8-now'].map((name) => {
    const g = new THREE.Group();
    g.name = name;
    root.add(g);
    return g;
  });
  const then = addSolids(new CollisionWorld('garrick-then'), 0);
  const now = addSolids(new CollisionWorld('garrick-now'), 1);
  const time = { value: 0 };
  const rand = seededRandom(26501009);
  const palette = createBulwarkMaterials(kit.materials, time, { low: quality === 'Low' });
  const sheet = grassSheet();
  const own = {
    grass: new THREE.MeshStandardMaterial({ map: sheet, color: '#c9d0b4', roughness: 0.82, metalness: 0 }),
    hedge: new THREE.MeshStandardMaterial({ map: sheet, color: '#7f8f62', roughness: 0.96, metalness: 0 }),
    rigRed: new THREE.MeshStandardMaterial({ color: '#8c2f1e', roughness: 0.6, metalness: 0.2 }),
  };
  const mats = { ...kit.materials, ...palette.own, ...own };
  const boardsNow = createBoards(N, { glow: 0.45 });
  const boardsThen = createBoards(T, { glow: 0.05 });
  const places = [];
  const b = createBuilder(kit, mats);
  const bThen = createBuilder(kit, mats);
  const { pools, cones } = dressNow({ b, group: groupNow, boards: boardsNow, screens: places, solids: SOLIDS, rand });
  dressThen({ b: bThen, group: groupThen, boards: boardsThen, solids: SOLIDS, rand });
  b.flush(groupNow);
  bThen.flush(groupThen);
  boardsNow.build();
  boardsThen.build();

  const small = (build, home = groupNow) => {
    const g = new THREE.Group();
    const part = createBuilder(kit, mats);
    build(part);
    part.flush(g);
    home.add(g);
    return g;
  };
  // --- Gates, lockers, rigs -----------------------------------------------------------------------------------------
  const gates = new Map(GATES.map((g) => {
    const group = small(({ vis }) => {
      vis(N, 'trayPaint', g.minX, 0.02, g.minZ, g.maxX, g.h, g.maxZ, { bevel: 0.03, boxUvScale: 0.5 });
      for (const y of [0.5, 1.7]) vis(N, 'legSteel', g.minX - 0.05, y, g.minZ + 0.18, g.maxX + 0.05, y + 0.9, g.maxZ - 0.18, { bevel: 0.03, boxUvScale: 0.6 });
      vis(N, 'safetyYellow', g.minX - 0.06, 0.02, g.minZ, g.maxX + 0.06, 0.26, g.maxZ, NO_SHADOW);
    });
    const shut = () => now.addBox(g.minX, 0, g.minZ, g.maxX, g.h, g.maxZ, { id: `l8-gate-${g.id}`, tag: 'door' });
    return [g.id, { spec: g, group, open: false, k: 0, shut, box: shut() }];
  }));
  const lamps = Object.fromEntries(CACHES.map((c) => {
    const z = c.z + c.face * 0.02;
    return [c.id, small(({ vis }) => vis(N, 'aidGreen', c.x - 0.34, 1.92, z - 0.05, c.x + 0.34, 1.98, z + 0.05, GHOST))];
  }));
  const rigs = Object.fromEntries(RIGS.map((r) => [r.id, small((part) => buildRig(part, r))]));

  const screens = createScreens(places, time);
  const poolsNow = createLightPools(pools, N);
  const shafts = createLightShafts(cones, N);
  const overcast = createOvercast({ timeUniform: time, fog: GARRICK_FOG.then });
  const motes = createMotes({
    timeUniform: time, rand,
    boxes: [{ minX: X(97), maxX: X(139), minY: 0.5, maxY: 5.5, minZ: -12, maxZ: 12 }, { minX: X(229), maxX: X(249), minY: 0.4, maxY: 3.2, minZ: -6, maxZ: 6 }],
  });
  const glass = createScanGlass({ x: X(20), y: 1.7, z: 141.4, yaw: Math.PI, w: 3.4, h: 2, timeUniform: time });
  const park = createPark({ kit, mats });
  const soft = [poolsNow.mesh, shafts];
  for (const m of soft) {
    m.userData.skipAO = true;
    m.frustumCulled = false;
  }
  root.add(screens.mesh, ...soft, overcast.mesh, motes.mesh, glass.mesh);
  groupThen.add(park.group);

  // --- State ----------------------------------------------------------------------------------------------------------
  let warming = false;
  let low = quality === 'Low';
  const smooth = (k) => k * k * (3 - 2 * k);
  const pose = (d) => (d.group.position.y = smooth(d.k) * (d.spec.h - 0.1));
  function setGateOpen(id, open, { immediate = false } = {}) {
    const d = gates.get(id);
    if (!d) return false;
    d.open = Boolean(open);
    if (d.open && d.box) {
      now.removeBox(d.box);
      d.box = null;
    } else if (!d.open && !d.box) d.box = d.shut();
    if (immediate) {
      d.k = d.open ? 1 : 0;
      pose(d);
    }
    return true;
  }
  function setQuality(tier) {
    low = tier === 'Low';
    shafts.visible = !low;
    motes.setShare(low ? 0.4 : tier === 'Medium' ? 0.7 : 1);
    park.setLow(low);
  }
  function updateView(cameraPos) {
    overcast.mesh.position.copy(cameraPos);
  }
  let hidden = null;
  const softFx = [...soft, screens.mesh, overcast.mesh, motes.mesh, glass.mesh];
  function setDepthProxy(on) {
    if (on && !hidden) {
      hidden = softFx.map((o) => o.visible);
      for (const o of softFx) o.visible = false;
    } else if (!on && hidden) {
      softFx.forEach((o, i) => (o.visible = hidden[i]));
      hidden = null;
    }
  }
  function tick(dt) {
    if (!(dt > 0)) return;
    time.value += dt;
    const calm = Boolean(settings?.state?.reducedFlash);
    palette.syncTextures();
    for (const d of gates.values()) {
      const to = d.open ? 1 : 0;
      if (d.k === to) continue;
      d.k = to > d.k ? Math.min(1, d.k + dt * 0.9) : Math.max(0, d.k - dt);
      pose(d);
    }
    mats.beaconRed.emissiveIntensity = 1.6 + 2.2 * (calm ? 0.5 : 0.5 + 0.5 * Math.cos(time.value * 4));
    poolsNow.update(time.value, 1);
    shafts.material.uniforms.uTime.value = time.value;
    screens.setCalm(calm);
    park.tick(dt);
  }

  setQuality(quality);
  root.visible = false;
  scene.add(root);
  let meshCount = 0;
  root.traverse((o) => (meshCount += o.isMesh ? 1 : 0));

  return {
    id: 'garrick',
    root,
    collision: { then, now },
    bounds: { minX: PARK.minX, maxX: PARK.maxX, minZ: -20, maxZ: 20, lidY: 12 },
    spawn: SPAWNS.post,
    denialSpots: [
      { id: 'boathouse', x: X(118.2), y: 0, z: 6, description: 'The way through the workshop in NOW, a brick wall in THEN' },
      { id: 'pit', x: X(60), y: 0, z: 0, description: 'The embankment in THEN, the open Dig in NOW' },
    ],
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: FOG_VOLUMES,
    fogLook: GARRICK_FOG_LOOK,
    postLook: GARRICK_POST_LOOK,
    mistFloorFor,
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: { mergedMeshCount: meshCount, thenBoxCount: then.boxes.length, nowBoxCount: now.boxes.length },
    setQuality,
    updateView,
    setVisible(visible) {
      root.visible = Boolean(visible);
    },
    /** Warmup: one of everything on screen, so every program compiles behind the loading card. */
    setWarmupVisible(visible) {
      warming = Boolean(visible);
      shafts.visible = warming || !low;
    },
    setGateOpen,
    isGateOpen: (id) => Boolean(gates.get(id)?.open),
    setCacheUsed(id, used) {
      if (lamps[id]) lamps[id].visible = !used;
    },
    setRigTaken(id, taken) {
      if (rigs[id]) rigs[id].visible = !taken;
    },
    tick,
    dispose() {
      scene.remove(root);
      const seen = new Set();
      for (const g of [groupThen, groupNow]) g.traverse((o) => {
        if (o.isMesh) seen.add(o.geometry);
        if (o.isInstancedMesh) o.dispose();
      });
      for (const g of seen) g.dispose();
      for (const o of [screens, boardsNow, boardsThen, poolsNow, overcast, motes, glass]) o.dispose();
      shafts.geometry.dispose();
      shafts.material.dispose();
      for (const m of Object.values(own)) m.dispose();
      sheet.dispose();
      palette.dispose();
    },
  };
}
