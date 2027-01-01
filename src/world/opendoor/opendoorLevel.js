/**
 * Level 10, OPEN DOOR: puts the two eras together (see layout.js for the plan). dig.js is 2650, park.js is 2411. This file
 * is what moves and changes: the doors, the catwalk, the gun on its mount, the crowds, and the collision itself: slabs,
 * tree tops and a tram that fill the same space while the door is held.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CollisionWorld } from '../collision.js';
import { LAYER_NOW, LAYER_SHARED, LAYER_THEN } from '../layers.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { createLightPools } from '../harbour/glow.js';
import { createBulwarkMaterials } from '../bulwark/materials.js';
import { createPalisadeProp } from '../../viewmodel/weapons/palisade.js';
import { DUSK_KEY, OPENDOOR_AIR, OPENDOOR_FOG, OPENDOOR_FOG_LOOK, OPENDOOR_POST_LOOK } from '../../render/opendoorLights.js';
import { GHOST, N, NO_SHADOW, T, createBuilder } from '../transit/build.js';
import { createBoards } from '../transit/screens.js';
import { createFoliageClusterGeometry } from '../levelMerrow.js';
import { createDig } from './dig.js';
import { createParkside } from './park.js';
import {
  ARMOR, CATWALK, COVER_POINTS, CROSSING_PATH, DESCENT_PATH, DOORS, GUN, LAST_PATH, LENGTH, ORIGIN_X, PATH, ROOMS, SPAWNS, WALLS, X,
  catwalkBox, fillWorlds, floorAt, leafBox, roomAt,
} from './layout.js';

/** Rooms are drawn from this far behind the camera to this far ahead of it. */
const REACH = { back: 62, ahead: 96 };
const smooth = (k) => k * k * (3 - 2 * k);

/** The evening over the river. Drawn first, and everything stands in front of it. */
function createDusk(time) {
  const material = new THREE.ShaderMaterial({
    name: 'RiversideDusk', side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uTime: time, uFog: { value: new THREE.Color(OPENDOOR_FOG.then) }, uSun: { value: new THREE.Vector3(...DUSK_KEY).normalize() } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; uniform vec3 uFog; uniform vec3 uSun; varying vec3 vDir;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        float sun = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
        vec3 low = mix(vec3(0.62, 0.36, 0.30), vec3(1.05, 0.52, 0.20), sun * sun);
        vec3 c = mix(low, vec3(0.33, 0.33, 0.47), smoothstep(0.02, 0.34, up));
        c = mix(c, vec3(0.10, 0.14, 0.27), smoothstep(0.3, 0.95, up));
        vec2 p = d.xz / (up + 0.16) * vec2(0.5, 1.5) + vec2(uTime * 0.006, 0.0);
        float n = vn(p * 1.3) * 0.55 + vn(p * 3.1 + 3.0) * 0.3 + vn(p * 7.0 + 8.0) * 0.15;
        float bank = smoothstep(0.52, 0.78, n) * smoothstep(0.03, 0.16, up);
        c = mix(c, mix(vec3(0.24, 0.20, 0.27), vec3(0.95, 0.46, 0.25), sun * 0.8 * (1.0 - up)), bank * 0.72);
        c = mix(uFog * 1.1, c, smoothstep(0.0, 0.1, up));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(60, 28, 16), material);
  mesh.name = 'l10-dusk';
  mesh.layers.set(T);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  mesh.userData.skipAO = true;
  return mesh;
}

/**
 * Pieces of both cities in the air over the edges of the path, one draw each. `uAmount` 0 is gone, 0.35 the held state,
 * 1 the collision. They grind and turn in the vertex shader; the CPU writes two numbers a frame.
 */
function createDrift(geometry, source, places, layers, uniforms, name) {
  const material = source.clone();
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile?.(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aDrift; uniform float uDrift; uniform float uAmount;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float w = uDrift * aDrift.w + aDrift.x * 6.283;
          float k = smoothstep(aDrift.y * 0.7, aDrift.y * 0.7 + 0.3, uAmount);
          transformed *= k;
          float a = sin(w * 0.6) * 0.16 * (0.4 + uAmount);
          transformed.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * transformed.xy;
          transformed += vec3(sin(w) * 0.5, (1.0 - k) * -2.0 + cos(w * 0.8) * 0.35, sin(w * 1.3 + 1.0) * 0.4) * (0.3 + uAmount * aDrift.z); }`);
  };
  material.customProgramCacheKey = () => `l10-drift-${source.customProgramCacheKey?.() ?? ''}`;
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  mesh.name = name;
  const drift = new Float32Array(places.length * 4);
  places.forEach((p, i) => {
    mesh.setMatrixAt(i, p.matrix);
    drift.set(p.drift, i * 4);
  });
  geometry.setAttribute('aDrift', new THREE.InstancedBufferAttribute(drift, 4));
  mesh.layers.disableAll();
  for (const l of layers) mesh.layers.enable(l);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, dispose: () => (geometry.dispose(), material.dispose(), mesh.dispose()) };
}

export function buildOpendoorLevel({ scene, kit, camera, lighting = null, quality = 'High', settings = null, createCrowd = null }) {
  const root = new THREE.Group();
  root.name = 'level-opendoor';
  const then = new CollisionWorld('opendoor-then');
  const now = new CollisionWorld('opendoor-now');
  fillWorlds(then, now);
  const time = { value: 0 };
  const rand = seededRandom(24111011);
  const low = quality === 'Low';
  const palette = createBulwarkMaterials(kit.materials, time, { low });
  const mats = { ...kit.materials, ...palette.own };
  const mine = {
    grass: mats.stucco.clone(), hedge: mats.stucco.clone(),
    dark: new THREE.MeshStandardMaterial({ color: '#0d0a07', roughness: 1, metalness: 0, envMapIntensity: 0 }),
    riverDusk: new THREE.MeshStandardMaterial({ color: '#4c4650', roughness: 0.16, metalness: 0.5, envMapIntensity: 1.5 }),
  };
  mine.grass.color.set('#6a6a34');
  mine.hedge.color.set('#3f4a26');
  for (const k of ['leafGold', 'leafRust', 'leafOlive']) if (!mats[k]) mine[k] = new THREE.MeshStandardMaterial({ color: { leafGold: '#b8862e', leafRust: '#9a4a22', leafOlive: '#6a6a30' }[k], roughness: 0.95 });
  Object.assign(mats, mine);

  const set = (name) => ROOMS.map((r) => {
    const group = new THREE.Group();
    group.name = `l10-${name}-${r.id}`;
    root.add(group);
    return { group, builder: createBuilder(kit, mats) };
  });
  const roomsThen = set('then');
  const roomsNow = set('now');
  const farGroup = new THREE.Group();
  root.add(farGroup);
  const far = createBuilder(kit, mats);
  const boardsNow = createBoards(N, { glow: 0.42 });
  const boardsThen = createBoards(T, { glow: 0.12 });
  const pools = { now: [], then: [] };
  const park = createParkside({ builders: roomsThen.map((r) => r.builder), groups: roomsThen.map((r) => r.group), far, farGroup, boards: boardsThen, rand, pools: pools.then, leafCard: mats.foliageCard });
  const dig = createDig({ builders: roomsNow.map((r) => r.builder), groups: roomsNow.map((r) => r.group), boards: boardsNow, rand, pools: pools.now });
  for (const r of [...roomsThen, ...roomsNow]) r.builder.flush(r.group);
  far.flush(farGroup);
  boardsNow.build();
  boardsThen.build();

  const small = (home, build) => {
    const g = new THREE.Group();
    home.add(g);
    const b = createBuilder(kit, mats);
    build(b);
    b.flush(g);
    return g;
  };
  // Behind everything in 2650: the dark of the dig, so that no gap and no far room shows a sky. Its faces look inwards.
  const dark = new THREE.Mesh(new THREE.BoxGeometry(LENGTH + 8, 50, 44).scale(-1, 1, 1), mine.dark);
  dark.name = 'l10-dark';
  dark.position.set(X(LENGTH / 2), 9, 0);
  dark.layers.set(N);
  dark.userData.skipAO = true;
  root.add(dark);
  const both = new THREE.Group();
  both.name = 'l10-moving';
  root.add(both);

  // --- Doors: a steel shutter in 2650, an iron gate in 2411. The bulkhead goes up in one piece ------------------------------------
  const doors = new Map();
  for (const w of DOORS) {
    const y = roomAt(X(w.x)).y;
    const group = small(both, (b) => {
      b.vis(N, 'trayPaint', X(w.x + 0.28), y + 0.03, -w.half, X(w.x + 0.52), y + w.h, w.half, { boxUvScale: 0.5 });
      for (let h = 0.5; h < w.h - 0.3; h += 0.62) b.vis(N, 'legSteel', X(w.x + 0.22), y + h, -w.half + 0.1, X(w.x + 0.58), y + h + 0.16, w.half - 0.1, { ...NO_SHADOW, boxUvScale: 0.6 });
      b.vis(N, 'safetyYellow', X(w.x + 0.24), y + 0.03, -w.half, X(w.x + 0.56), y + 0.3, w.half, NO_SHADOW);
      for (let z = -w.half + 0.12; z < w.half; z += 0.26) b.vis(T, 'girderDark', X(w.x + 0.38), y + 0.05, z, X(w.x + 0.42), y + Math.min(w.h, 2.7) + Math.cos((z / w.half) * 1.4) * 0.5, z + 0.04, {});
      for (const h of [0.3, 1.4, 2.5]) b.vis(T, 'girderDark', X(w.x + 0.36), y + h, -w.half, X(w.x + 0.44), y + h + 0.08, w.half, NO_SHADOW);
    });
    const d = { id: w.id, spec: w, group, open: false, k: 0, solid: null };
    doors.set(w.id, d);
    d.solid = [then, now].map((world) => world.addBox(...leafBox(w), { id: `l10-door-${w.id}`, tag: 'door' }));
  }

  // --- The catwalk over the first tier ------------------------------------------------------------------------------------------------
  const hinge = new THREE.Group();
  hinge.position.set(0, 12, CATWALK.z0);
  both.add(hinge);
  small(hinge, (b) => {
    const w = CATWALK.z1 - CATWALK.z0;
    for (const [layer, deck, edge] of [[N, 'grate', 'safetyYellow'], [T, 'timber', 'timberDark']]) {
      b.vis(layer, deck, X(CATWALK.x0), -0.1, 0, X(CATWALK.x1), 0, w, { boxUvScale: 0.9 });
      for (const z of [0, w - 0.1]) b.vis(layer, edge, X(CATWALK.x0), -0.16, z, X(CATWALK.x1), 0.02, z + 0.1, NO_SHADOW);
    }
  });
  hinge.rotation.x = -1.42;
  const catwalk = { open: false, k: 0, solid: null };

  // --- The gun on its mount, the lamps of the lockers ----------------------------------------------------------------------------------
  const prop = createPalisadeProp([LAYER_SHARED]);
  prop.group.rotation.set(0, Math.PI / 2, 0);
  prop.group.position.set(GUN.x - 0.15, GUN.y + 1.0, GUN.z);
  both.add(prop.group);
  const cacheLamps = {};
  for (const c of [...park.cacheSpots, ...dig.cacheSpots]) {
    const [x, y, z] = c.at;
    const g = new THREE.Group();
    c.group.add(g);
    const b = createBuilder(kit, mats);
    b.vis(c.layer, 'aidGreen', x - 0.34, y - 0.03, z - 0.08, x + 0.34, y + 0.03, z + 0.08, GHOST);
    b.flush(g);
    cacheLamps[c.id] = g;
  }

  // --- The collision: slabs, tree tops, the broken edges of the path, a tram ------------------------------------------------------------
  const drift = { uDrift: { value: 0 }, uAmount: { value: 0 } };
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const scatter = (n, place) => Array.from({ length: n }, (_, i) => {
    const p = place(i);
    return { matrix: m4.clone().compose(new THREE.Vector3(...p.at), q.setFromEuler(e.set(...p.rot)).clone(), new THREE.Vector3(...p.size)), drift: [rand(), p.late ?? rand(), 0.6 + rand() * 1.4, 0.5 + rand() * 0.8] };
  });
  const many = low ? 0.5 : 1;
  const sideOf = (i) => (i % 2 ? 1 : -1);
  const slabGeo = new THREE.BoxGeometry(1, 1, 1);
  const slabs = createDrift(slabGeo, mats.blockWall, scatter(Math.round(90 * many), (i) => ({
    at: [X(352 + rand() * 112), 2.2 + rand() * 9, sideOf(i) * (7.4 + rand() * 7.6)], rot: [(rand() - 0.5) * 0.5, rand() * 0.6, (rand() - 0.5) * 0.4], size: [3 + rand() * 5, 0.35 + rand() * 0.3, 2 + rand() * 3], late: 0.15 + rand() * 0.85,
  })), [LAYER_NOW, LAYER_THEN], drift, 'l10-drift-slabs');
  const crown = mergeGeometries(Array.from({ length: 12 }, (_, i) => createFoliageClusterGeometry().scale(1.5, 1.5, 1.5).rotateY(i * 2.1).translate(Math.cos(i * 2.4) * (0.5 + (i % 3) * 0.2), -0.7 + i * 0.13, Math.sin(i * 2.4) * (0.5 + (i % 3) * 0.2))));
  mine.leafDrift = mats.foliageCard.clone();
  mine.leafDrift.onBeforeCompile = mats.foliageCard.onBeforeCompile;
  mine.leafDrift.customProgramCacheKey = mats.foliageCard.customProgramCacheKey;
  mine.leafDrift.color.set('#c98a2a');
  const crowns = createDrift(crown, mine.leafDrift, scatter(Math.round(44 * many), (i) => ({
    at: [X(338 + rand() * 126), 4.5 + rand() * 6, sideOf(i) * (6.6 + rand() * 7)], rot: [0, rand() * 6, 0], size: [1.6 + rand(), 1.3 + rand() * 0.8, 1.6 + rand()], late: 0.2 + rand() * 0.8,
  })), [LAYER_NOW, LAYER_THEN], drift, 'l10-drift-crowns');
  // The edges: what the path has been torn through. They close in when he slips.
  const edges = [-1, 1].map((s) => {
    const made = createDrift(new THREE.BoxGeometry(1, 1, 1), mats.blockDark, scatter(Math.round(74 * many), (i) => ({
      at: [X(PATH.x0 + 0.6 + (i / Math.round(74 * many)) * 99), 0.05 + rand() * 0.3, s * (PATH.half + 0.55 + rand() * 0.5)], rot: [(rand() - 0.5) * 0.5, rand() * 3, (rand() - 0.5) * 0.5], size: [0.9 + rand() * 1.2, 0.3 + rand() * 0.6, 0.6 + rand() * 0.7], late: rand() * 0.3,
    })), [LAYER_NOW, LAYER_THEN], drift, `l10-edge${s}`);
    made.side = s;
    return made;
  });
  const drifts = [slabs, crowns, ...edges];
  for (const d of drifts) both.add(d.mesh);
  const tram = small(both, ({ vis, cyl }) => {
    const box = (mat, x0, y0, z0, x1, y1, z1, o) => vis(T, mat, x0, y0, z0, x1, y1, z1, o);
    box('tramGreen', -1.25, 0.5, -6, 1.25, 1.55, 6, { bevel: 0.08 });
    box('canvasCream', -1.22, 1.55, -5.9, 1.22, 2.75, 5.9, { bevel: 0.05 });
    box('timberDark', -1.3, 2.75, -6.1, 1.3, 3.0, 6.1, { bevel: 0.08 });
    for (const s of [-1, 1]) {
      for (let z = -5.4; z < 5.2; z += 1.5) box('windowLit', Math.min(s * 1.2, s * 1.26), 1.65, z, Math.max(s * 1.2, s * 1.26), 2.6, z + 1.2, GHOST);
      box('headGlow', -0.25, 1.0, Math.min(s * 5.98, s * 6.06), 0.25, 1.4, Math.max(s * 5.98, s * 6.06), GHOST);
      for (const z of [-3.6, 3.6]) cyl(T, 'girderDark', s * 0.8, 0.4, z, 0.4, 0.4, 0.12, 14, { rot: [0, 0, Math.PI / 2] });
    }
  });
  tram.traverse((o) => o.isMesh && (o.layers.enable(LAYER_NOW), (o.frustumCulled = false)));
  tram.position.set(X(404), 0, 90);

  // --- Light on the ground, the evening, the four hundred ---------------------------------------------------------------------------------
  const poolsNow = createLightPools(pools.now, N);
  const poolsThen = createLightPools(pools.then, T);
  const dusk = createDusk(time);
  const soft = [poolsNow.mesh, poolsThen.mesh, dusk];
  for (const m of soft) {
    m.userData.skipAO = true;
    m.frustumCulled = false;
  }
  root.add(...soft);
  const crowds = {
    descent: createCrowd?.({ count: 400, era: 1, path: DESCENT_PATH, seed: 41, width: 2.9, speed: 3, near: 24 }) ?? null,
    crossing: createCrowd?.({ count: 392, era: 0, path: CROSSING_PATH, seed: 43, width: 2.9, speed: 2.2, near: 24 }) ?? null,
    last: createCrowd?.({ count: 6, era: 0, path: LAST_PATH, seed: 47, width: 1.8, speed: 3.6, near: 6 }) ?? null,
  };
  const shown = { descent: false, crossing: false, last: false };
  for (const c of Object.values(crowds)) {
    if (!c?.mesh) continue;
    if (!c.mesh.parent) root.add(c.mesh);
    c.setProgress?.(0);
  }

  // =================================================================================================
  // State
  // =================================================================================================
  let warming = false;
  let taken = false;
  const hold = { want: 0, k: 0, slip: 0, slipTo: 0, tram: -1 };
  function syncShown() {
    for (const [id, c] of Object.entries(crowds)) if (c?.mesh) c.mesh.visible = warming || shown[id];
    for (const d of drifts) d.mesh.visible = warming || hold.k > 0.002;
    tram.visible = warming || hold.tram >= 0;
    prop.group.visible = warming || !taken;
  }

  function setDoorOpen(id, open, { immediate = false } = {}) {
    const d = doors.get(id);
    if (!d) return false;
    d.open = Boolean(open);
    if (d.open && d.solid) {
      then.removeBox(d.solid[0]);
      now.removeBox(d.solid[1]);
      d.solid = null;
    } else if (!d.open && !d.solid) d.solid = [then, now].map((world) => world.addBox(...leafBox(d.spec), { id: `l10-door-${id}`, tag: 'door' }));
    if (immediate) {
      d.k = d.open ? 1 : 0;
      d.group.position.y = d.k * (d.spec.h - 0.1);
      d.group.visible = d.k < 1 || id !== 'bulkhead';
    }
    return true;
  }
  function setCatwalk(open, { immediate = false } = {}) {
    catwalk.open = Boolean(open);
    if (catwalk.open && !catwalk.solid) catwalk.solid = [then, now].map((world) => world.addBox(...catwalkBox(), { id: 'l10-catwalk', tag: 'floor' }));
    else if (!catwalk.open && catwalk.solid) {
      then.removeBox(catwalk.solid[0]);
      now.removeBox(catwalk.solid[1]);
      catwalk.solid = null;
    }
    if (immediate) {
      catwalk.k = catwalk.open ? 1 : 0;
      hinge.rotation.x = -1.42 * (1 - catwalk.k);
    }
  }

  function updateView(pos) {
    const lx = pos.x - ORIGIN_X;
    ROOMS.forEach((r, i) => {
      const on = warming || (r.x1 > lx - REACH.back && r.x0 < lx + REACH.ahead);
      roomsThen[i].group.visible = on;
      roomsNow[i].group.visible = on;
    });
    for (const d of doors.values()) d.group.visible = warming || (Math.abs(X(d.spec.x) - pos.x) < REACH.ahead && !(d.id === 'bulkhead' && d.k >= 1));
    hinge.visible = warming || Math.abs(X(83) - pos.x) < REACH.ahead;
    prop.group.visible = warming || (!taken && Math.abs(GUN.x - pos.x) < 60);
    dusk.position.copy(pos);
  }

  function setQuality(tier) {
    for (const c of Object.values(crowds)) c?.setLow?.(tier === 'Medium' || tier === 'Low' ? tier : false);
  }
  let hidden = null;
  function setDepthProxy(on) {
    if (on && !hidden) {
      hidden = soft.map((o) => o.visible);
      for (const o of soft) o.visible = false;
    } else if (!on && hidden) {
      soft.forEach((o, i) => (o.visible = hidden[i]));
      hidden = null;
    }
  }

  function tick(dt) {
    if (camera) updateView(camera.position);
    if (root.visible && lighting?.skyDome) lighting.skyDome.visible = false; // it would stand in front of the evening
    if (!(dt > 0)) return;
    time.value += dt;
    const t = time.value;
    const calm = Boolean(settings?.state?.reducedFlash);
    palette.syncTextures();
    for (const d of doors.values()) {
      const to = d.open ? 1 : 0;
      if (d.k === to) continue;
      d.k = to > d.k ? Math.min(1, d.k + dt * 0.7) : Math.max(0, d.k - dt);
      d.group.position.y = smooth(d.k) * (d.spec.h - 0.1);
      lighting?.invalidateShadows?.();
    }
    if (catwalk.k !== (catwalk.open ? 1 : 0)) {
      catwalk.k = Math.max(0, Math.min(1, catwalk.k + (catwalk.open ? 1 : -1) * dt * 1.5));
      hinge.rotation.x = -1.42 * (1 - smooth(catwalk.k));
    }
    const was = hold.k;
    hold.k += (hold.want - hold.k) * (1 - Math.exp(-dt * (hold.want < hold.k ? 5 : 1.1)));
    if (hold.want === 0 && hold.k < 0.003) hold.k = 0;
    hold.slip += (hold.slipTo - hold.slip) * (1 - Math.exp(-dt * (hold.slipTo ? 1.6 : 7)));
    drift.uAmount.value = hold.k;
    drift.uDrift.value += dt * (calm ? 0.5 : 0.7 + hold.k * 1.2 + hold.slip * 2);
    for (const d of edges) d.mesh.position.z = -d.side * hold.slip * 2.2;
    if (hold.tram >= 0) {
      hold.tram += dt;
      tram.position.z = 46 - hold.tram * 11;
      if (tram.position.z < -60) hold.tram = -1;
    }
    if ((was > 0) !== (hold.k > 0) || hold.tram >= 0 || tram.visible) syncShown();
    mats.beaconRed.emissiveIntensity = 1.8 + 2.4 * (calm ? 0.5 : 0.5 + 0.5 * Math.cos(t * 4.2));
    poolsNow.update(t, 0);
    poolsThen.update(t, 0);
  }

  setQuality(quality);
  syncShown();
  root.visible = false;
  scene.add(root);
  let meshCount = 0;
  root.traverse((o) => (meshCount += o.isMesh ? 1 : 0));

  return {
    id: 'opendoor',
    root,
    collision: { then, now },
    bounds: { minX: X(-1), maxX: X(LENGTH + 1), minZ: -17, maxZ: 17, lidY: 26 },
    spawn: SPAWNS.gathering,
    denialSpots: [],
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: OPENDOOR_AIR,
    fogLook: OPENDOOR_FOG_LOOK,
    postLook: OPENDOOR_POST_LOOK,
    mistFloorFor: (x) => floorAt(x),
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: { mergedMeshCount: meshCount, thenBoxCount: then.boxes.length, nowBoxCount: now.boxes.length, walls: WALLS.length },
    crowds,
    setQuality,
    updateView,
    setVisible(visible) {
      root.visible = Boolean(visible);
    },
    /** Warmup: one of everything on screen, so every program compiles behind the loading card. */
    setWarmupVisible(visible) {
      warming = Boolean(visible);
      drift.uAmount.value = warming ? 1 : hold.k;
      syncShown();
      if (camera) updateView(camera.position);
    },
    setDoorOpen,
    isDoorOpen: (id) => Boolean(doors.get(id)?.open),
    setCatwalk,
    get catwalkOpen() {
      return catwalk.open;
    },
    setCacheUsed(id, used) {
      if (cacheLamps[id]) cacheLamps[id].visible = !used;
    },
    setGunTaken(on) {
      taken = Boolean(on);
      syncShown();
    },
    /** Which of the three crowds is there: 'descent', 'crossing' and 'last', or none. */
    setCrowd(id, on) {
      shown[id] = Boolean(on);
      syncShown();
    },
    /** How much of both cities is in the air: 0 none, 0.35 held, 1 the collision. */
    setCollision(k, { immediate = false } = {}) {
      hold.want = k;
      if (immediate) hold.k = k;
      syncShown();
    },
    setSlip(on) {
      hold.slipTo = on ? 1 : 0;
    },
    runTram() {
      hold.tram = 0;
      syncShown();
    },
    tick,
    dispose() {
      if (lighting?.skyDome) lighting.skyDome.visible = true;
      scene.remove(root);
      prop.dispose();
      for (const c of Object.values(crowds)) c?.dispose?.();
      for (const d of drifts) d.dispose();
      const seen = new Set();
      root.traverse((o) => o.isMesh && seen.add(o.geometry));
      for (const g of seen) g.dispose();
      for (const o of [boardsNow, boardsThen, poolsNow, poolsThen]) o.dispose();
      dusk.material.dispose();
      for (const m of Object.values(mine)) m.dispose();
      palette.dispose();
    },
  };
}
