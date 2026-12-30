/**
 * Level 7, BULWARK: puts the two eras together (see layout.js for the plan). Same shape as the levels before it.
 * commons.js is 2650, harbourside.js and festival.js are 2411, model.js is the machine, foam.js what it leaves behind.
 * This file is what moves and changes. The Bulwark's own walk is walker.js, driven by the mission.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { createLightShafts } from '../scrubber/ambience.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { createLightPools } from '../harbour/glow.js';
import { createLanceProp } from '../../viewmodel/lance.js';
import { BULWARK_FOG_LOOK, BULWARK_POST_LOOK } from '../../render/bulwarkLights.js';
import { GHOST, N, NO_SHADOW, T, createBuilder } from '../transit/build.js';
import { createBoards, createScreens } from '../transit/screens.js';
import { createBulwarkMaterials } from './materials.js';
import { createBulwarkModel } from './model.js';
import { createCommons } from './commons.js';
import { createCrowd, createFireworks, createLanterns, crowdPlaces } from './festival.js';
import { createFoam } from './foam.js';
import { createHarbourside } from './harbourside.js';
import { createSkies } from './sky.js';
import { createWindows } from './windows.js';
import { ARMOR, COVER_POINTS, DOORS, LANCE_RACK, ORIGIN_X, SPAWNS, SQUARE, mistFloorFor } from './layout.js';

const X = (x) => ORIGIN_X + x;

/** Shapes of coloured air for the fog pass, where the lamps hang. */
const FOG_VOLUMES = Object.freeze([
  { x: X(56), y: 5, z: -30, r: 8, color: [0.5, 0.24, 0.06], strength: 0.28 },
  { x: X(104), y: 5, z: -28, r: 8, color: [0.52, 0.07, 0.03], strength: 0.3 },
  { x: X(74), y: 5, z: 28, r: 8, color: [0.14, 0.26, 0.34], strength: 0.26 },
  { x: X(112), y: 5, z: 24, r: 8, color: [0.5, 0.24, 0.06], strength: 0.26 },
  { x: X(20), y: 8.5, z: -28, r: 5, color: [0.5, 0.24, 0.06], strength: 0.2 },
  { x: X(66), y: 22, z: -4, r: 16, color: [0.16, 0.24, 0.34], strength: 0.24 },
]);

export function buildBulwarkLevel({ scene, kit, quality = 'High', settings = null }) {
  const root = new THREE.Group();
  root.name = 'level-bulwark';
  const [groupThen, groupNow] = ['l7-then', 'l7-now'].map((name) => {
    const g = new THREE.Group();
    g.name = name;
    root.add(g);
    return g;
  });
  const then = new CollisionWorld('bulwark-then');
  const now = new CollisionWorld('bulwark-now');
  const time = { value: 0 };
  const rand = seededRandom(24111008);
  const palette = createBulwarkMaterials(kit.materials, time, { low: quality === 'Low' });
  const mats = { ...kit.materials, ...palette.own };
  const col = (layer, x0, y0, z0, x1, y1, z1, id, tag = 'wall', extra = {}) => (layer === T ? then : now).addBox(x0, y0, z0, x1, y1, z1, { id: `l7-${id}`, tag, ...extra });

  const boardsNow = createBoards(N, { glow: 0.5 });
  const boardsThen = createBoards(T, { glow: 0.16 });
  const screenSpots = [];
  const bNow = createBuilder(kit, mats);
  const bThen = createBuilder(kit, mats);
  const commons = createCommons({ kit, mats, b: bNow, group: groupNow, boards: boardsNow, col, rand, screens: screenSpots });
  const festival = createHarbourside({ kit, mats, b: bThen, group: groupThen, boards: boardsThen, col, rand });
  bNow.flush(groupNow);
  bThen.flush(groupThen);
  boardsNow.build();
  boardsThen.build();
  groupNow.add(...commons.walls);
  groupThen.add(...festival.houses, festival.boats);
  const screens = createScreens(screenSpots, time);
  root.add(screens.mesh);

  const small = (home, build) => {
    const g = new THREE.Group();
    home.add(g);
    const b = createBuilder(kit, mats);
    build(b);
    b.flush(g);
    return g;
  };
  // --- Doors: a leaf behind each plug, and the plug to stand against ------------------------------------------------
  const doors = new Map();
  for (const [i, d] of DOORS.entries()) {
    const group = small(groupNow, (b) => {
      const z = d.z + d.out * 0.2;
      b.vis(N, 'trayPaint', d.x - d.half, d.y + 0.02, z - 0.07, d.x + d.half, d.y + d.h, z + 0.07, { bevel: 0.03, boxUvScale: 0.5 });
      for (const y of [0.4, 1.7]) b.vis(N, 'legSteel', d.x - d.half + 0.16, d.y + y, z - 0.12, d.x + d.half - 0.16, d.y + y + 1.0, z + 0.12, { bevel: 0.03, boxUvScale: 0.6 });
      b.vis(N, 'safetyYellow', d.x - d.half, d.y + 0.02, z - 0.1, d.x + d.half, d.y + 0.28, z + 0.1, NO_SHADOW);
    });
    const plug = () => col(N, d.x - d.half, d.y, Math.min(d.z, d.z + d.out * 0.95), d.x + d.half, d.y + d.h, Math.max(d.z, d.z + d.out * 0.95), `plug-${d.id}`, 'door');
    doors.set(d.id, { spec: d, index: i, group, open: false, k: 0, plug, box: plug() });
  }
  const foam = createFoam({ mats, smears: commons.smears });
  const bulwark = createBulwarkModel({ kit, mats });
  root.add(foam.mesh, bulwark.group);

  const cacheLamps = { ...commons.cacheLamps, ...festival.cacheLamps };
  for (const c of Object.values(cacheLamps)) {
    const [x, y, z] = c.at;
    const b = createBuilder(kit, mats);
    b.vis(c.layer, 'aidGreen', x - 0.34, y - 0.03, z - 0.08, x + 0.34, y + 0.03, z + 0.08, GHOST);
    b.flush(c.group);
  }

  const lance = createLanceProp(N);
  lance.group.scale.setScalar(0.0125);
  lance.group.rotation.set(0, Math.PI / 2, 0);
  lance.group.position.set(LANCE_RACK.x - 0.35, LANCE_RACK.y + 1.16, LANCE_RACK.z - 0.62);
  groupNow.add(lance.group);

  // --- Light on the ground and in the air, the skies, the festival -----------------------------------------------------
  const poolsNow = createLightPools(commons.pools, N);
  const poolsThen = createLightPools(festival.pools, T);
  const shafts = createLightShafts(commons.cones, N);
  const skies = createSkies({ scene, timeUniform: time });
  const windows = createWindows({ walls: commons.windowWalls, timeUniform: time });
  const lanterns = createLanterns({ hung: festival.hung, lines: festival.lines, timeUniform: time });
  const crowd = createCrowd({ people: crowdPlaces(), timeUniform: time });
  const fireworks = createFireworks({ timeUniform: time });
  const soft = [poolsNow.mesh, poolsThen.mesh, shafts];
  for (const m of soft) {
    m.userData.skipAO = true;
    m.frustumCulled = false;
  }
  root.add(...soft, ...skies.meshes, windows.mesh, ...lanterns.meshes, crowd.mesh, fireworks.mesh);

  // =================================================================================================
  // State
  // =================================================================================================
  let warming = false;
  let low = quality === 'Low';
  const up = { k: 0, to: 0, rate: 0.2 };
  const bleed = { k: 0, to: 0 };
  const cam = new THREE.Vector3(SPAWNS.roof.x, SPAWNS.roof.y, SPAWNS.roof.z);

  const smooth = (k) => k * k * (3 - 2 * k);
  const poseDoor = (d) => (d.group.position.y = smooth(d.k) * (d.spec.h - 0.12));
  function setDoorOpen(id, open, { immediate = false } = {}) {
    const d = doors.get(id);
    if (!d) return false;
    d.open = Boolean(open);
    if (d.open && d.box) {
      now.removeBox(d.box);
      d.box = null;
    } else if (!d.open && !d.box) d.box = d.plug();
    if (immediate) {
      d.k = d.open ? 1 : 0;
      poseDoor(d);
    }
    return true;
  }
  const setBurn = (id, k) => doors.has(id) && foam.setBurn(doors.get(id).index, k);

  function updateView(cameraPos) {
    cam.copy(cameraPos);
    const fog = scene.fog?.color;
    skies.update(cam, fog && fog.g < fog.r ? 0 : 1);
  }
  function setQuality(tier) {
    low = tier === 'Low';
    shafts.visible = !low;
    skies.setQuality(low);
    crowd.setLow(low);
    lanterns.setLow(low);
    windows.uniforms.uHigh.value = low ? 0 : 1;
  }

  let hidden = null;
  const softFx = [...soft, screens.mesh, windows.mesh, ...skies.meshes, ...lanterns.meshes, fireworks.mesh, bulwark.beams];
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
    const t = time.value;
    const calm = Boolean(settings?.state?.reducedFlash);
    palette.syncTextures();
    for (const d of doors.values()) {
      const to = d.open ? 1 : 0;
      if (d.k === to) continue;
      d.k = to > d.k ? Math.min(1, d.k + dt * 0.6) : Math.max(0, d.k - dt);
      poseDoor(d);
    }
    if (up.k !== up.to) {
      up.k += Math.sign(up.to - up.k) * Math.min(Math.abs(up.to - up.k), dt * up.rate);
      windows.uniforms.uUp.value = up.k;
    }
    if (bleed.k !== bleed.to) {
      bleed.k += Math.sign(bleed.to - bleed.k) * Math.min(Math.abs(bleed.to - bleed.k), dt * 1.6);
      lanterns.setBleed(bleed.k);
    }
    mats.beaconRed.emissiveIntensity = 1.8 + 2.8 * (calm ? 0.5 : 0.5 + 0.5 * Math.cos(t * 4.6));
    festival.boats.position.y = 0.12 * Math.sin(t * 0.9);
    foam.tick(dt);
    poolsNow.update(t, 1);
    poolsThen.update(t, 0);
    shafts.material.uniforms.uTime.value = t;
    fireworks.uniforms.uGain.value = calm ? 0.45 : 1;
    screens.tick(dt, calm);
  }

  setQuality(quality);
  screens.setMode('lockdown');
  root.visible = false;
  scene.add(root);
  let meshCount = 0;
  root.traverse((o) => (meshCount += o.isMesh ? 1 : 0));

  return {
    id: 'bulwark',
    root,
    collision: { then, now },
    bounds: { minX: SQUARE.minX - 2, maxX: SQUARE.maxX + 2, minZ: -36, maxZ: 36, lidY: 46 },
    spawn: SPAWNS.roof,
    denialSpots: [
      { id: 'customs', x: X(60), y: 0, z: -25, description: 'Customs house in THEN, open floor in NOW' },
      { id: 'north-houses', x: X(90), y: 0, z: -27, description: 'Houses in THEN, open floor in NOW' },
    ],
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: FOG_VOLUMES,
    fogLook: BULWARK_FOG_LOOK,
    postLook: BULWARK_POST_LOOK,
    mistFloorFor,
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: { mergedMeshCount: meshCount, thenBoxCount: then.boxes.length, nowBoxCount: now.boxes.length, lanterns: lanterns.count, people: crowd.mesh.count },
    bulwark,
    foam,
    setQuality,
    updateView,
    setVisible(visible) {
      root.visible = Boolean(visible);
    },
    /** Warmup: one of everything on screen, so every program compiles behind the loading card. */
    setWarmupVisible(visible) {
      warming = Boolean(visible);
      foam.setWarming(warming);
      screens.setWarming(warming);
      screens.mesh.visible = true;
      shafts.visible = warming || !low;
      updateView(cam);
    },
    setDoorOpen,
    isDoorOpen: (id) => Boolean(doors.get(id)?.open),
    setBurn,
    setCacheUsed(id, used) {
      if (cacheLamps[id]) cacheLamps[id].group.visible = !used;
    },
    setLanceTaken(taken) {
      lance.group.visible = !taken;
    },
    /** The people of 2411 make room for him. */
    setCrowdPlayer: (pos, radius) => crowd.setPlayer(pos, radius),
    /** How many are at the windows, 0 to 1. */
    setWatching(k, { immediate = false, rate = 0.2 } = {}) {
      up.to = k;
      up.rate = rate;
      if (immediate) {
        up.k = k;
        windows.uniforms.uUp.value = k;
      }
    },
    /** 2411's lanterns over 2650. */
    setBleed(k, { immediate = false } = {}) {
      bleed.to = k;
      if (immediate) {
        bleed.k = k;
        lanterns.setBleed(k);
      }
    },
    setNotice: (mode) => screens.setMode(mode),
    tick,
    dispose() {
      scene.remove(root);
      const seen = new Set();
      for (const g of [groupThen, groupNow]) g.traverse((o) => {
        if (o.isMesh) seen.add(o.geometry);
        if (o.isInstancedMesh) o.dispose();
      });
      lance.dispose();
      for (const g of seen) g.dispose();
      for (const o of [screens, boardsNow, boardsThen, skies, poolsNow, poolsThen, windows, lanterns, crowd, fireworks, foam, bulwark]) o.dispose();
      shafts.geometry.dispose();
      shafts.material.dispose();
      palette.dispose();
    },
  };
}
