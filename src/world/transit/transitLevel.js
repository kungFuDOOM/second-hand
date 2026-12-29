/**
 * Level 6, TRANSIT SPINE: puts the two eras together (see layout.js for the plan). Returns the same shape as the
 * levels before it. spineNow.js and tramway.js are what repeats along the 3 km, places.js the rooms at the ends and
 * at the gate, sky.js the distance, screens.js the notices and painted boards. This file is what moves and changes.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { createLightShafts } from '../scrubber/ambience.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { createLightPools } from '../harbour/glow.js';
import { createLauncherProp } from '../../viewmodel/launcher.js';
import { TRANSIT_FOG_LOOK, TRANSIT_POST_LOOK } from '../../render/transitLights.js';
import { GHOST, N, NO_SHADOW, T, createBuilder } from './build.js';
import { createTransitMaterials } from './materials.js';
import { createBoards, createScreens } from './screens.js';
import { createSkies } from './sky.js';
import { createSpineNow, deckSpan, gateLeaf, spansOf } from './spineNow.js';
import { createTramway, tramDeck, tramWire } from './tramway.js';
import { createPlaces } from './places.js';
import {
  APRON, ARMOR, BAY, BLOCKS, COVER_POINTS, DECK_HALF, DOORS, END_X, GAPS, NOW, OBSTACLES, ORIGIN_X, RACK, RAMPS, SPAWNS, THEN, WARN_MIN, WARN_SECONDS,
  mistFloorFor, nextHazard,
} from './layout.js';

const X = (x) => ORIGIN_X + x;
const BOUND_H = 3; // nobody climbs over a parapet
const BLOCK_DOOR = Object.freeze({ x: X(3084.4), half: 1.5, h: 3 });

/** Six shapes of coloured air for the fog pass, where the lamps of the rooms hang. */
const FOG_VOLUMES = Object.freeze([
  { x: X(42), y: 5, z: 0, r: 8, color: [0.16, 0.26, 0.36], strength: 0.3 },
  { x: X(55), y: 4.5, z: 4, r: 6, color: [0.5, 0.07, 0.03], strength: 0.3 },
  { x: X(17), y: 4, z: -7, r: 6, color: [0.5, 0.24, 0.06], strength: 0.24 },
  { x: X(1757), y: 6, z: -3, r: 8, color: [0.52, 0.07, 0.03], strength: 0.34 },
  { x: X(1716), y: 4, z: 17, r: 6, color: [0.5, 0.24, 0.06], strength: 0.24 },
  { x: X(1738), y: 4, z: 14, r: 6, color: [0.14, 0.26, 0.34], strength: 0.24 },
]);

export function buildTransitLevel({ scene, kit, quality = 'High', settings = null }) {
  const root = new THREE.Group();
  root.name = 'level-transit';
  const then = new CollisionWorld('transit-then');
  const now = new CollisionWorld('transit-now');
  const time = { value: 0 };
  const rand = seededRandom(24111006);
  const palette = createTransitMaterials(kit.materials, time, { low: quality === 'Low' });
  const mats = { ...kit.materials, ...palette.own };
  const col = (layer, x0, y0, z0, x1, y1, z1, id, tag = 'wall', extra = {}) => (layer === T ? then : now).addBox(x0, y0, z0, x1, y1, z1, { id: `l6-${id}`, tag, ...extra });

  // --- Chunks: what stands once, shown while the camera is within reach ------------------------------------
  const chunks = [];
  const pending = []; // builders to flush into their groups once everything is described
  function chunk(name, x0, x1) {
    const group = new THREE.Group();
    group.name = `l6-${name}`;
    root.add(group);
    const c = {
      group, x0: X(x0), x1: X(x1), b: createBuilder(kit, mats),
      /** Another builder of its own, into `into`. */
      extra(into) {
        const b = createBuilder(kit, mats);
        pending.push([b, into]);
        return b;
      },
      /** Lamps that change material when their hazard is the next one. */
      lampGroup() {
        const lamps = new THREE.Group();
        group.add(lamps);
        const b = c.extra(lamps);
        return { b, meshes: lamps.children, wrap: (base) => ({ ...base, cyl: (layer, mat, ...rest) => (mat === 'warnIdle' ? b : base).cyl(layer, mat, ...rest) }) };
      },
    };
    pending.push([c.b, group]);
    chunks.push(c);
    return c;
  }
  const boardsNow = createBoards(N, { glow: 0.55 });
  const boardsThen = createBoards(T, { glow: 0.06 });
  // places.js builds both eras: a board goes to the sheet of the group it hangs in.
  const boards = { add: (group, ...rest) => (group.name.endsWith('-then') ? boardsThen : boardsNow).add(group, ...rest) };

  // --- Decks -------------------------------------------------------------------------------------------------
  // Long strips cost next to nothing, but are cut every 300 m so the ones out of sight are not drawn.
  const strips = (timeline, from, to, put) => {
    for (const [a, b] of spansOf(timeline, from, to)) for (let x = a; x < b; x += 300) put(x, Math.min(b, x + 300));
  };
  strips(NOW, 60, 3090, (a, b) => {
    const c = chunk(`deck-now-${a}`, a, b);
    // The parapet is open along the apron of the control room.
    deckSpan(c.b, a, b, { parapet: true, open: [APRON.minX - ORIGIN_X, APRON.maxX - ORIGIN_X] });
  });
  strips(THEN, 60, 3180, (a, b) => {
    const c = chunk(`deck-then-${a}`, a, b);
    tramDeck(c.b, a, b, { open: [APRON.minX - ORIGIN_X, APRON.maxX - ORIGIN_X] });
    tramWire(c.b, a, b);
  });
  {
    const [r] = RAMPS; // the fallen span that makes a ramp
    const c = chunk('ramp', r.minX - ORIGIN_X - 4, r.maxX - ORIGIN_X + 8);
    const len = r.maxX - r.minX;
    const a = Math.atan2(r.rise, len);
    const mid = [(r.minX + r.maxX) / 2, r.rise / 2, 0];
    const plate = (mat, w, h, off, z = 0) => c.b.push(N, mat, new THREE.BoxGeometry(Math.hypot(len, r.rise), h, w), { pos: [mid[0] - Math.sin(a) * off, mid[1] + Math.cos(a) * off, z], rot: [0, 0, a], boxUvScale: 0.2 });
    plate('spineDeck', 14, 0.5, -0.25);
    for (const z of [-5, 0, 5]) plate('rust', 0.5, 0.9, -0.9, z);
    for (const s of [-1, 1]) {
      plate('safetyYellow', 0.22, 0.02, 0.012, s * 6.5);
      plate('pipeDark', 0.56, 0.02, 0.012, s * 1.9);
      plate('spineWall', 0.4, 1.0, 0.45, s * 7.2);
    }
    for (let x = 8; x < len; x += 5) for (const z of [-6, 6]) c.b.bar(N, 'rust', [r.minX + x, 0, z], [r.minX + x + 1, (r.rise * (x + 1)) / len - 0.7, z * 0.9], 0.4);
  }

  // --- Collision of the road, both eras -----------------------------------------------------------------------
  for (const [timeline, layer] of [[THEN, T], [NOW, N]]) {
    for (const [a, b] of spansOf(timeline, 60, 3090)) {
      col(layer, X(a), -6, -DECK_HALF - 0.4, X(b), 0, DECK_HALF + 0.4, `deck-${timeline}-${a}`, 'floor');
      const rail = (x0, x1, s) => x1 > x0 && col(layer, x0, 0, s > 0 ? DECK_HALF : -DECK_HALF - 0.4, x1, BOUND_H, s > 0 ? DECK_HALF + 0.4 : -DECK_HALF, `parapet-${timeline}-${Math.round(x0)}-${s}`, 'bound', { seeThrough: true });
      rail(X(a), X(b), -1);
      if (X(a) < APRON.minX && X(b) > APRON.maxX) {
        rail(X(a), APRON.minX, 1);
        rail(APRON.maxX, X(b), 1);
      } else rail(X(a), X(b), 1);
    }
    for (const s of [...BLOCKS, ...OBSTACLES]) {
      if (s.timeline !== timeline || s.id === 'main') continue;
      col(layer, s.minX, 0, s.minZ, s.maxX, s.h, s.maxZ, s.id, s.full ? 'wall' : 'cover');
    }
    col(layer, END_X, 0, -DECK_HALF - 1, END_X + 1, 6, DECK_HALF + 1, `end-${timeline}`, 'bound');
  }

  // --- The eras ------------------------------------------------------------------------------------------------
  const screenSpots = [];
  const spine = createSpineNow({ kit, mats, chunk, boards: boardsNow, rand });
  const tramway = createTramway({ kit, mats, chunk, boards: boardsThen, rand });
  const places = createPlaces({ chunk, boards, col, rand, screens: screenSpots });
  // Notices down the spine, hung off alternate walls, clear of the gantries.
  for (let x = 172, i = 0; x < 2840; x += 118, i++) {
    if (GAPS.some((g) => g.timeline === NOW && X(x) > g.minX - 14 && X(x) < g.maxX + 14) || (x > 1670 && x < 1790)) continue;
    const s = i % 2 ? 1 : -1;
    screenSpots.push({ x: X(x), y: 7.9, z: s * 5.6, w: 6.2, yaw: -Math.PI / 2 - s * 0.32 });
  }
  const screens = createScreens(screenSpots.sort((a, b) => a.x - b.x), time);
  root.add(screens.mesh);

  // --- What moves: doors, and the rack's weapon ------------------------------------------------------------------
  const movable = (home, layer, build) => {
    const g = new THREE.Group();
    home.add(g);
    const b = createBuilder(kit, mats);
    build(b);
    pending.push([b, g]);
    return g;
  };
  const homeOf = (name) => chunks.find((c) => c.group.name === `l6-${name}`).group;
  const slab = (d, x0, x1, half, h, id) => () => col(N, x0, 0, -half, x1, h, half, id, 'door');
  const doors = {
    bay: {
      group: movable(homeOf('bay-now'), N, (b) => gateLeaf(b, X(58.85), X(59.15), DOORS.bay.h, DOORS.bay.half)), rise: 6.6, rate: 0.55,
      box: slab(DOORS.bay, X(58.7), X(59.3), 7, DOORS.bay.h, 'door-bay'),
    },
    room: {
      group: movable(homeOf('gate-now'), N, (b) => {
        const d = DOORS.room;
        b.vis(N, 'trayPaint', d.x - d.half, 0.02, d.z - 0.24, d.x + d.half, d.h, d.z - 0.06, { bevel: 0.03, boxUvScale: 0.5 });
        for (const y of [0.7, 1.9]) b.vis(N, 'ribSteel', d.x - d.half + 0.12, y, d.z - 0.29, d.x + d.half - 0.12, y + 0.85, d.z - 0.01, { bevel: 0.03, boxUvScale: 0.6 });
        b.vis(N, 'safetyYellow', d.x - d.half, 0.02, d.z - 0.27, d.x + d.half, 0.3, d.z - 0.03, NO_SHADOW);
        b.vis(N, 'beaconRed', d.x - 0.5, 1.66, d.z - 0.3, d.x + 0.5, 1.74, d.z, GHOST);
      }), slide: [0, 0, 0], rise: 3.14, rate: 2.6,
      box: () => col(N, DOORS.room.x - DOORS.room.half, 0, DOORS.room.z - 0.35, DOORS.room.x + DOORS.room.half, DOORS.room.h, DOORS.room.z, 'door-room', 'door'),
    },
    main: {
      group: movable(homeOf('gate-now'), N, (b) => {
        gateLeaf(b, X(1760.7), X(1762.3), 9, DECK_HALF);
        for (const z of [-3.4, 3.4]) {
          b.cyl(N, 'trayPaint', X(1760.5), 4.4, z, 1.5, 1.5, 0.3, 28, { rot: [0, 0, Math.PI / 2] });
          for (let i = 0; i < 6; i++) b.bar(N, 'ribSteel', [X(1760.32), 4.4, z], [X(1760.32), 4.4 + Math.sin(i * 1.047) * 2.0, z + Math.cos(i * 1.047) * 2.0], 0.2);
        }
        b.vis(N, 'warnIdle', X(1760.5), 7.2, -2.4, X(1760.62), 7.5, 2.4, GHOST);
      }), rise: 9.2, rate: 0.42,
      box: () => col(N, X(1760), 0, -DECK_HALF, X(1763), 9, DECK_HALF, 'main', 'door'),
    },
  };
  const blockDoor = {
    group: movable(homeOf('overlook-now'), N, (b) => {
      b.vis(N, 'trayPaint', BLOCK_DOOR.x - 0.1, 0.02, -BLOCK_DOOR.half, BLOCK_DOOR.x + 0.14, BLOCK_DOOR.h, BLOCK_DOOR.half, { bevel: 0.03, boxUvScale: 0.5 });
      for (const y of [0.5, 1.75]) b.vis(N, 'ribSteel', BLOCK_DOOR.x - 0.15, y, -1.3, BLOCK_DOOR.x + 0.1, y + 0.95, 1.3, { bevel: 0.03, boxUvScale: 0.6 });
      b.vis(N, 'safetyYellow', BLOCK_DOOR.x - 0.13, 0.02, -BLOCK_DOOR.half, BLOCK_DOOR.x + 0.12, 0.26, BLOCK_DOOR.half, NO_SHADOW);
    }), slide: [0, 0, 1], reach: 2.96, rate: 0.8,
    box: () => col(N, BLOCK_DOOR.x - 0.2, 0, -BLOCK_DOOR.half, BLOCK_DOOR.x + 0.2, BLOCK_DOOR.h, BLOCK_DOOR.half, 'door-block', 'door'),
  };
  const allDoors = [...Object.values(doors), blockDoor];
  for (const d of allDoors) Object.assign(d, { open: false, k: 0, collider: null });
  function poseDoor(d) {
    const k = d.k * d.k * (3 - 2 * d.k);
    if (d.rise) d.group.position.y = k * d.rise;
    else d.group.position.z = k * d.reach;
  }
  function moveDoor(d, open, { immediate = false } = {}) {
    if (!d) return false;
    d.open = Boolean(open);
    if (d.open && d.collider) {
      now.removeBox(d.collider);
      d.collider = null;
    } else if (!d.open && !d.collider) d.collider = d.box();
    if (immediate) {
      d.k = d.open ? 1 : 0;
      poseDoor(d);
    }
    return d.open;
  }
  for (const d of allDoors) moveDoor(d, false, { immediate: true });

  const launcher = createLauncherProp(N);
  launcher.group.scale.setScalar(0.0135);
  launcher.group.rotation.y = Math.PI / 2;
  launcher.group.position.set(RACK.x, 1.62, RACK.z - 0.06);
  homeOf('gate-now').add(launcher.group);

  // The override: a lever and a lamp that goes from red to green.
  const lever = movable(homeOf('gate-now'), N, (b) => {
    b.vis(N, 'chrome', -0.04, 0, -0.03, 0.04, 0.5, 0.03);
    b.vis(N, 'beaconRed', -0.16, 0.44, -0.05, 0.16, 0.56, 0.05, GHOST);
  });
  lever.position.set(X(1738), 0.98, 10.02);

  for (const [b, group] of pending) b.flush(group);
  boardsNow.build();
  boardsThen.build();

  // --- Lamplight on deck and walls, and the bars of light in the air -----------------------------------------------
  const TINT = { cold: ['#9ad4ff', 1.5], amber: ['#ff8a2a', 1.7], red: ['#ff2412', 1.5] };
  const pools = [];
  for (const l of spine.lamps) {
    const [color, gain] = TINT[l.kind];
    const s = Math.sign(l.z);
    pools.push({ at: [X(l.x), 0, l.z * 0.6], n: [0, 1, 0], r: [6.4, 3.0], color, gain }, { at: [X(l.x), 4.0, s * 10.98], n: [0, 0, -s], r: [5.4, 3.4], color, gain: gain * 1.1 });
  }
  const lightPools = createLightPools(pools, N);
  fadeAway(lightPools.mesh.material, 'vLight = ', 70, 170);
  const cones = [];
  for (const x of spine.bays) {
    const mid = x + 6.4;
    for (const z of [-3.4, 0, 3.4]) cones.push({ top: [X(mid), 11.2, z], bottom: [X(mid) - 0.5, 0.05, z + 1.9], width: 4.2, spread: 1.06, color: '#a9cdf2', gain: 0.055, across: [1, 0] });
    cones.push({ top: [X(mid), 11.2, -0.4], bottom: [X(mid) - 0.5, 0.05, 1.5], width: 9.4, spread: 1.04, color: '#a9cdf2', gain: 0.05, across: [0, 1] });
  }
  for (const [x, w, z, d] of [[11.5, 5, -1.6, 6], [23, 4, 3.5, 7], [41.5, 9.8, 0, 8.8], [53, 4, 0, 10]]) {
    cones.push({ top: [X(x), BAY.height + 0.2, z], bottom: [X(x) - 0.5, 0.05, z + 1.9], width: w, spread: 1.05, color: '#a9cdf2', gain: 0.07, across: [1, 0] });
    cones.push({ top: [X(x), BAY.height + 0.2, z], bottom: [X(x) - 0.5, 0.05, z + 1.9], width: d, spread: 1.05, color: '#a9cdf2', gain: 0.07, across: [0, 1] });
  }
  for (const [x, w, z, d] of [[1716.2, 4.4, 16.2, 5.2], [1735.5, 5.8, 17.1, 5.4]]) {
    cones.push({ top: [X(x), 6.5, z], bottom: [X(x) - 0.3, 0.05, z + 1.1], width: w, spread: 1.08, color: '#a9cdf2', gain: 0.075, across: [1, 0] });
    cones.push({ top: [X(x), 6.5, z], bottom: [X(x) - 0.3, 0.05, z + 1.1], width: d, spread: 1.08, color: '#a9cdf2', gain: 0.075, across: [0, 1] });
  }
  const shaftsNow = createLightShafts(cones, N);
  // The sun through the depot's glass and past the arches of the line.
  const beams = [];
  for (let x = 1; x < 60; x += 4) for (const y of [4.4, 8]) {
    const k = (y - 0.05) / 14.5;
    beams.push({ top: [X(x), y, -11.9], bottom: [X(x) + 23 * k, 0.05, -11.9 + 15 * k], width: 2.6, spread: 1.03, color: '#ffc078', gain: 0.1, across: [1, 0] });
  }
  const shaftsThen = createLightShafts(beams, T);
  for (const m of [shaftsNow, shaftsThen]) {
    fadeAway(m.material, 'vNear = ', 60, 160);
    m.userData.skipAO = true;
  }
  lightPools.mesh.userData.skipAO = true;
  const skies = createSkies({ scene, timeUniform: time });
  const soft = [lightPools.mesh, shaftsNow, shaftsThen];
  root.add(...soft, ...skies.meshes);
  const scatters = [...spine.scatters, ...tramway.scatters];
  for (const s of scatters) root.add(...s.meshes);
  root.add(...tramway.trams.meshes);

  // =================================================================================================
  // State
  // =================================================================================================
  let warming = false;
  let low = quality === 'Low';
  let alarm = 0;
  let alarmTarget = 0;
  let throwK = 0;
  let throwTarget = 0;
  const openIds = new Set();
  const live = [null, null]; // the hazard whose lamps are on, per era
  const cam = new THREE.Vector3().copy(SPAWNS.bay);

  function lampsOf(timeline, id, on) {
    const meshes = (timeline === NOW ? spine : tramway).warn.get(id);
    if (!meshes) return;
    const m = timeline === NOW ? (on ? mats.warnLive : mats.warnIdle) : on ? mats.signalLive : mats.signalIdle;
    for (const mesh of meshes) mesh.material = m;
  }
  /** Each frame: { x, speed }. The lamps of the next hazard come on as many seconds ahead as layout.js says. */
  function setDrive({ x, speed = 0 }) {
    const reach = Math.max(WARN_MIN, Math.abs(speed) * WARN_SECONDS) + 30; // the lamps stand ahead of what they warn of
    for (const era of [THEN, NOW]) {
      const h = nextHazard(era, x, openIds);
      const id = h && h.distance < reach ? h.id : null;
      if (id === live[era]) continue;
      if (live[era]) lampsOf(era, live[era], false);
      if (id) lampsOf(era, id, true);
      live[era] = id;
    }
  }

  function updateView(cameraPos) {
    cam.copy(cameraPos);
    const x = cam.x;
    for (const c of chunks) c.group.visible = warming || (c.x1 > x - 96 && c.x0 < x + 182);
    for (const s of scatters) s.update(x);
    tramway.trams.update(x);
    skies.update(cam);
  }

  function setQuality(tier) {
    low = tier === 'Low';
    shaftsNow.visible = shaftsThen.visible = !low;
    skies.setQuality(low);
  }

  let hidden = null;
  /** Soft effects, glass and sky stay out of the ambient occlusion depth pass. */
  const softFx = [...soft, screens.mesh, ...skies.meshes];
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
    for (const d of allDoors) {
      const to = d.open ? 1 : 0;
      if (d.k === to) continue;
      d.k = to > d.k ? Math.min(1, d.k + dt * d.rate) : Math.max(0, d.k - dt * d.rate);
      poseDoor(d);
    }
    alarm += (alarmTarget - alarm) * Math.min(1, dt * 3);
    throwK += (throwTarget - throwK) * Math.min(1, dt * 7);
    lever.rotation.x = 0.7 - throwK * 1.4;
    const pulse = calm ? 0.55 : 0.5 + 0.5 * Math.sin(t * 13);
    mats.warnLive.emissiveIntensity = 1.2 + 9 * pulse;
    mats.signalLive.emissiveIntensity = 1.6 + 6 * (calm ? 0.6 : 0.5 + 0.5 * Math.sin(t * 8));
    const sweep = 0.5 + 0.5 * Math.cos(t * 5.2);
    mats.beaconRed.emissiveIntensity = 1.6 + 2.6 * (calm ? 0.5 : sweep) * (1 + alarm);
    lightPools.update(t, 1);
    shaftsNow.material.uniforms.uTime.value = t;
    shaftsThen.material.uniforms.uTime.value = t;
    screens.tick(dt, calm);
  }

  setQuality(quality);
  root.visible = false;
  scene.add(root);

  let meshCount = 0;
  root.traverse((o) => (meshCount += o.isMesh ? 1 : 0));

  return {
    id: 'transit',
    root,
    collision: { then, now },
    bounds: { minX: BAY.minX, maxX: END_X, minZ: -DECK_HALF - 5, maxZ: 25, lidY: 11 },
    spawn: SPAWNS.bay,
    denialSpots: [
      { id: 'spine-gate', x: X(301), y: 0, z: 0, description: 'Clear tramway in THEN, lockdown gate in NOW' },
      { id: 'room-shutter', x: X(1727.5), y: 0, z: 16, description: 'Waiting hall in THEN, blast shutter in NOW' },
    ],
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: FOG_VOLUMES,
    fogLook: TRANSIT_FOG_LOOK,
    postLook: TRANSIT_POST_LOOK,
    mistFloorFor,
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: { mergedMeshCount: meshCount, thenBoxCount: then.boxes.length, nowBoxCount: now.boxes.length, chunks: chunks.length },
    setQuality,
    updateView,
    setVisible(visible) {
      root.visible = Boolean(visible);
    },
    /** Warmup: one of everything on screen, so every program compiles behind the loading card. */
    setWarmupVisible(visible) {
      warming = Boolean(visible);
      for (const s of scatters) s.setWarming(warming);
      tramway.trams.setWarming(warming);
      screens.setWarming(warming);
      screens.mesh.visible = true;
      for (const o of soft) o.visible = warming || o === lightPools.mesh || !low;
      updateView(cam);
    },
    setDoorOpen(id, open, options) {
      if (id === 'main') {
        if (open) openIds.add('main');
        else openIds.delete('main');
      }
      return moveDoor(doors[id], open, options);
    },
    isDoorOpen: (id) => Boolean(doors[id]?.open),
    /** The way into Block 17 at the end of the deck. */
    setBlockDoor: (open, options) => moveDoor(blockDoor, open, options),
    setCacheUsed(id, used) {
      if (places.cacheLamps[id]) places.cacheLamps[id].visible = !used;
    },
    setLauncherTaken(taken) {
      launcher.group.visible = !taken;
    },
    setConsole(thrown, { immediate = false } = {}) {
      throwTarget = thrown ? 1 : 0;
      if (immediate) throwK = throwTarget;
    },
    setAlarm(k, { immediate = false } = {}) {
      alarmTarget = k;
      if (immediate) alarm = k;
    },
    setTrams: (list) => tramway.trams.set(list, time.value),
    setDrive,
    setNotice: (mode) => screens.setMode(mode),
    tick,
    dispose() {
      scene.remove(root);
      const seen = new Set();
      for (const c of chunks) c.group.traverse((o) => o.isMesh && seen.add(o.geometry));
      launcher.dispose();
      for (const g of seen) g.dispose();
      for (const s of scatters) s.dispose();
      tramway.trams.dispose();
      for (const o of [screens, boardsNow, boardsThen, skies, lightPools]) o.dispose();
      for (const m of [shaftsNow, shaftsThen]) {
        m.geometry.dispose();
        m.material.dispose();
      }
      palette.dispose();
    },
  };
}

/** Lets an additive card go before the haze would have swallowed it: scales the varying set at `mark` with distance. */
function fadeAway(material, mark, near, far) {
  const at = material.vertexShader.lastIndexOf('gl_Position =');
  const name = mark.split(' ')[0];
  material.vertexShader = `${material.vertexShader.slice(0, at)}${name} *= 1.0 - smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition));\n  ${material.vertexShader.slice(at)}`;
}
