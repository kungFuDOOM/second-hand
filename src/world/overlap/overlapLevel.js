/**
 * Level 9, OVERLAP: puts the two eras together (see layout.js for the plan). Same shape as the levels before it.
 * underways.js is 2650, oldtown.js is 2411. This file is what moves and changes: shutters, the catwalks that fold down,
 * the gate and its wheels, and the houses of 2411 that stand in the underway for a few seconds.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { LAYER_NOW, LAYER_SHARED } from '../layers.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { createLightPools } from '../harbour/glow.js';
import { createBulwarkMaterials } from '../bulwark/materials.js';
import { createTandemProp } from '../../viewmodel/weapons/tandem.js';
import { OVERLAP_AIR, OVERLAP_FOG, OVERLAP_FOG_LOOK, OVERLAP_POST_LOOK } from '../../render/overlapLights.js';
import { GHOST, N, NO_SHADOW, T, createBuilder } from '../transit/build.js';
import { createBoards } from '../transit/screens.js';
import { createOldTown, standingHouse } from './oldtown.js';
import { POST, TAPE_PATH } from '../../cinematics/overlapScenes.js';
import { createUnderways } from './underways.js';
import {
  ARMOR, COLUMN_PATH, COVER_POINTS, CUTS, DOORS, DOORWAY, GATE, HOUSES, LENGTH, LOCKER, ORIGIN_X, ROOMS, SPAWNS, STORM, THEN, WHEELS, X,
  fillWorlds, gateBox, hatchBox, houseBox, leafBox, mistFloorFor,
} from './layout.js';

/** Rooms are drawn from this far behind the camera to this far ahead of it; the haze has closed by then. */
const REACH = 84;
/** The recordings: metres a second, how far on they are when the first begins, and the length of the way. */
const TAPE_SPEED = 1.35;
const TAPE_START = 6;
const TAPE_LENGTH = TAPE_PATH.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - TAPE_PATH[i][0], p[2] - TAPE_PATH[i][2]), 0);

/** The lid of cloud over 10 October 2411. Drawn first, and everything stands in front of it. */
function createCloud(timeUniform) {
  const material = new THREE.ShaderMaterial({
    name: 'OldTownCloud', side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: { uTime: timeUniform, uFog: { value: new THREE.Color(OVERLAP_FOG.then) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; uniform vec3 uFog; varying vec3 vDir;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 d = normalize(vDir);
        float up = max(d.y, 0.0);
        vec2 p = d.xz / (up + 0.22) * vec2(0.8, 1.3) + vec2(uTime * 0.02, uTime * 0.006);
        float n = vn(p * 1.1) * 0.5 + vn(p * 2.7 + 3.0) * 0.3 + vn(p * 6.5 + 8.0) * 0.2;
        vec3 c = mix(vec3(0.15, 0.165, 0.18), vec3(0.47, 0.49, 0.50), smoothstep(0.25, 0.75, n));
        c = mix(uFog, c, smoothstep(0.02, 0.38, up)); // the far end of it is already rain
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 14), material);
  mesh.name = 'l9-cloud';
  mesh.layers.set(T);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  mesh.userData.skipAO = true;
  return mesh;
}

export function buildOverlapLevel({ scene, kit, camera, lighting = null, quality = 'High', settings = null, createCrowd = null }) {
  const root = new THREE.Group();
  root.name = 'level-overlap';
  const then = new CollisionWorld('overlap-then');
  const now = new CollisionWorld('overlap-now');
  fillWorlds(then, now);
  const time = { value: 0 };
  const rand = seededRandom(24111010);
  const palette = createBulwarkMaterials(kit.materials, time, { low: quality === 'Low' });
  const mats = { ...kit.materials, ...palette.own };

  const set = (layer, name) => ROOMS.map((r) => {
    const g = new THREE.Group();
    g.name = `l9-${name}-${r.id}`;
    root.add(g);
    return { group: g, builder: createBuilder(kit, mats), layer };
  });
  const roomsThen = set(T, 'then');
  const roomsNow = set(N, 'now');
  const boardsNow = createBoards(N, { glow: 0.42 });
  const boardsThen = createBoards(T, { glow: 0.1 });
  const stormBoards = createBoards(T, { glow: 1.1 });
  const pools = { now: [], then: [] };
  const old = createOldTown({ builders: roomsThen.map((r) => r.builder), groups: roomsThen.map((r) => r.group), boards: boardsThen, rand, pools: pools.then });
  const under = createUnderways({ builders: roomsNow.map((r) => r.builder), groups: roomsNow.map((r) => r.group), boards: boardsNow, rand, pools: pools.now });
  for (const [group, w, x, y, z, yaw] of old.screens) stormBoards.add(group, STORM, w, x, y, z, yaw, { bg: '#0d1c26', fg: '#dff1ff', accent: '#ffb648' });

  const small = (home, build) => {
    const g = new THREE.Group();
    home.add(g);
    const b = createBuilder(kit, mats);
    build(b);
    b.flush(g);
    return g;
  };
  const both = new THREE.Group();
  both.name = 'l9-moving';
  root.add(both);

  // --- Shutters, the gate --------------------------------------------------------------------------------------------------
  const leaf = (x, half, h) => small(both, (b) => {
    const { vis, bar } = b;
    vis(N, 'trayPaint', X(x + 0.38), 0.03, -half, X(x + 0.62), h, half, { boxUvScale: 0.5 });
    for (let y = 0.5; y < h - 0.3; y += 0.62) vis(N, 'legSteel', X(x + 0.33), y, -half + 0.1, X(x + 0.67), y + 0.16, half - 0.1, { ...NO_SHADOW, boxUvScale: 0.6 });
    vis(N, 'safetyYellow', X(x + 0.34), 0.03, -half, X(x + 0.66), 0.3, half, NO_SHADOW);
    for (let z = -half + 0.15, n = 0; z < half - 0.05; z += 0.42, n++) vis(T, n % 2 ? 'timber' : 'timberDark', X(x + 0.4), 0.04, z, X(x + 0.58), h, Math.min(half, z + 0.4), { boxUvScale: 0.6 });
    for (const y of [0.6, h - 0.7]) vis(T, 'girderDark', X(x + 0.34), y, -half, X(x + 0.64), y + 0.16, half, NO_SHADOW);
    bar(T, 'girderDark', [X(x + 0.36), 0.7, -half + 0.3], [X(x + 0.36), h - 0.6, half - 0.3], 0.12, NO_SHADOW);
  });
  const doors = new Map();
  const addDoor = (id, group, h, box) => doors.set(id, { id, group, h, box, open: false, k: 0, solid: [then.addBox(...box, { id: `l9-door-${id}`, tag: 'door' }), now.addBox(...box, { id: `l9-door-${id}`, tag: 'door' })] });
  for (const d of DOORS) addDoor(d.id, leaf(d.x, DOORWAY.half, DOORWAY.h), DOORWAY.h, leafBox(d));
  addDoor('gate', leaf(GATE.x, GATE.half - 0.6, GATE.h), GATE.h, gateBox());

  // --- The wheels, each on its own stand in its own era --------------------------------------------------------------------
  const wheels = new Map();
  for (const w of WHEELS) {
    const layer = w.era === THEN ? T : N;
    const lx = w.x - ORIGIN_X;
    small(both, (b) => {
      b.vis(layer, w.era === THEN ? 'paleStone' : 'blockDark', w.x - 0.05, 0, w.z - 0.3, w.x + 0.5, 0.2, w.z + 0.3);
      b.vis(layer, w.era === THEN ? 'timberDark' : 'legSteel', w.x + 0.12, 0.2, w.z - 0.13, w.x + 0.36, 1.35, w.z + 0.13);
    });
    const group = small(both, (b) => {
      const key = w.era === THEN ? 'brass' : 'safetyYellow';
      const ring = new THREE.TorusGeometry(0.44, 0.045, 8, 26).rotateY(Math.PI / 2);
      b.push(layer, key, ring, {});
      ring.dispose();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        b.bar(layer, key, [0, Math.sin(a) * 0.42, Math.cos(a) * 0.42], [0, -Math.sin(a) * 0.42, -Math.cos(a) * 0.42], 0.05, NO_SHADOW);
      }
      b.cyl(layer, 'legSteel', 0.09, 0, 0, 0.1, 0.1, 0.24, 12, { ...NO_SHADOW, rot: [0, 0, Math.PI / 2] });
    });
    group.position.set(X(lx), 1.18, w.z);
    wheels.set(w.id, { group, k: 0, to: 0 });
  }

  // --- Catwalks folded against the wall, over the two cuts -------------------------------------------------------------------
  const hatches = new Map();
  for (const c of CUTS) {
    const hinge = new THREE.Group();
    hinge.position.set(0, c.y, c.hatch[1]);
    both.add(hinge);
    small(hinge, (b) => {
      const w = c.hatch[1] - c.hatch[0];
      for (const [layer, deck, edge] of [[N, 'grate', 'safetyYellow'], [T, 'timber', 'timberDark']]) {
        b.vis(layer, deck, X(c.x0 - 0.3), -0.1, -w, X(c.x1 + 0.3), 0, 0, { boxUvScale: 0.9 });
        for (const z of [-w, -0.1]) b.vis(layer, edge, X(c.x0 - 0.3), -0.16, z, X(c.x1 + 0.3), 0.02, z + 0.1, NO_SHADOW);
        for (let x = c.x0; x <= c.x1; x += 2) b.vis(layer, edge, X(x - 0.05), -0.18, -w, X(x + 0.05), -0.1, 0, NO_SHADOW);
      }
    });
    hinge.rotation.x = -1.42;
    hatches.set(c.id, { cut: c, hinge, open: false, k: 0, solid: null });
  }

  // --- The houses --------------------------------------------------------------------------------------------------------------
  const houses = new Map();
  for (const [n, h] of HOUSES.entries()) {
    const group = small(both, (b) => standingHouse(b, h, n));
    // Lamps along the ground where it is going to stand: dark until it comes.
    const marks = small(both, (b) => {
      for (const z of [h.z0 - 0.12, h.z1]) b.vis(N, 'warnLive', X(h.x0), 0.01, z, X(h.x1), 0.05, z + 0.12, GHOST);
      for (const x of [h.x0 - 0.12, h.x1]) b.vis(N, 'warnLive', X(x), 0.01, h.z0, X(x + 0.12), 0.05, h.z1, GHOST);
      for (const x of [h.x0, h.x1 - 0.5]) b.vis(N, 'warnLive', X(x), 3.6, h.z0 > -1 ? 6.2 : -6.42, X(x + 0.5), 3.8, h.z0 > -1 ? 6.42 : -6.2, GHOST);
    });
    marks.visible = false;
    pools.now.push({ at: [X((h.x0 + h.x1) / 2), 0, (h.z0 + h.z1) / 2], n: [0, 1, 0], r: [5.4, 5], color: '#ff8a1e', gain: 2.6, strobe: true });
    houses.set(h.id, { spec: h, group, marks, state: 'away', solid: null });
  }

  // --- The survey locker, the supply lamps ---------------------------------------------------------------------------------------
  const prop = createTandemProp([LAYER_SHARED]);
  prop.group.rotation.set(0, Math.PI / 2, 0);
  prop.group.position.set(LOCKER.x - 0.1, 1.28, LOCKER.z - 0.62);
  both.add(prop.group);
  const cacheLamps = {};
  for (const c of [...old.cacheSpots, ...under.cacheSpots]) {
    const [x, y, z] = c.at;
    const g = new THREE.Group();
    c.group.add(g);
    const b = createBuilder(kit, mats);
    b.vis(c.layer, 'aidGreen', x - 0.34, y - 0.03, z - 0.08, x + 0.34, y + 0.03, z + 0.08, GHOST);
    b.flush(g);
    cacheLamps[c.id] = g;
  }

  // --- The command post of the last scene: a room of its own behind the walls, drawn only while the scene is in it --------------
  const office = small(root, ({ vis }) => {
    const px = (x) => X(POST.x + x);
    const pz = (z) => POST.z + z;
    vis(N, 'blockDark', px(-5), -0.2, pz(-4.4), px(5), 0, pz(4.4), { boxUvScale: 0.3 });
    vis(N, 'blockDark', px(-5), 3.3, pz(-4.4), px(5), 3.5, pz(4.4), NO_SHADOW);
    for (const s of [-1, 1]) {
      vis(N, 'blockWall', px(-5), 0, pz(s > 0 ? 4.2 : -4.4), px(5), 3.3, pz(s > 0 ? 4.4 : -4.2), { ...NO_SHADOW, boxUvScale: 0.3 });
      vis(N, 'blockWall', px(s > 0 ? 4.8 : -5), 0, pz(-4.4), px(s > 0 ? 5 : -4.8), 3.3, pz(4.4), { ...NO_SHADOW, boxUvScale: 0.3 });
      vis(N, 'safetyYellow', px(s > 0 ? 4.76 : -4.8), 1.05, pz(-4.2), px(s > 0 ? 4.8 : -4.76), 1.12, pz(4.2), NO_SHADOW);
    }
    // The desk under the screens, and the frames they hang in.
    vis(N, 'trayPaint', px(-3.2), 0.78, pz(-3.7), px(3.2), 0.86, pz(-2.9));
    for (const x of [-3, 0, 2.9]) vis(N, 'legSteel', px(x), 0, pz(-3.6), px(x + 0.1), 0.78, pz(-3));
    for (const x of [-2.1, 0, 2.1]) for (const y of [1.45, 2.4]) vis(N, 'legSteel', px(x - 0.98), y - 0.43, pz(-4.2), px(x + 0.98), y + 0.43, pz(-4.06), NO_SHADOW);
    for (const z of [-1.6, 1.6]) vis(N, 'coldTube', px(-1.4), 3.2, pz(z - 0.06), px(1.4), 3.26, pz(z + 0.06), GHOST);
  });
  office.name = 'l9-post';
  office.visible = false;
  for (const [n, x] of [-2.1, 0, 2.1].entries()) {
    for (const [k, y] of [2.4, 1.45].entries()) {
      boardsNow.add(office, k ? ['LOCKDOWN', 'TIER 3'] : ['UNDERWAY 6', 'RECORDING'], 1.84, X(POST.x + x), y, POST.z - 4.04 + n * 0.001, 0, { bg: '#0c2025', fg: '#cfeeff', accent: k ? '#ff7a50' : '#8fd6e8' });
    }
  }

  for (const r of [...roomsThen, ...roomsNow]) r.builder.flush(r.group);
  for (const b of [boardsNow, boardsThen, stormBoards]) b.build();

  // --- Light on the ground, the cloud, the families -----------------------------------------------------------------------------------
  const poolsNow = createLightPools(pools.now, N);
  const poolsThen = createLightPools(pools.then, T);
  const cloud = createCloud(time);
  const soft = [poolsNow.mesh, poolsThen.mesh, cloud];
  for (const m of soft) {
    m.userData.skipAO = true;
    m.frustumCulled = false;
  }
  root.add(...soft);
  const crowd = createCrowd?.({ count: 20, era: 1, path: COLUMN_PATH, seed: 17, width: 2, speed: 1.9 }) ?? null;
  // The same people as the cameras saw them: they walk by the clock of the recording.
  const tape = createCrowd?.({ count: 14, era: 1, path: TAPE_PATH, seed: 23, width: 2, speed: TAPE_SPEED }) ?? null;
  for (const c of [crowd, tape]) {
    if (!c?.mesh) continue;
    if (!c.mesh.parent) root.add(c.mesh);
    c.mesh.visible = false;
  }

  // =================================================================================================
  // State
  // =================================================================================================
  let warming = false;
  const shown = { families: false, tape: false, post: false };
  function syncShown() {
    if (crowd?.mesh) crowd.mesh.visible = warming || shown.families;
    if (tape?.mesh) tape.mesh.visible = warming || shown.tape;
    office.visible = warming || shown.post;
  }
  let low = quality === 'Low';
  let alarm = 0; // amber light of a house on its way: 0..1
  const smooth = (k) => k * k * (3 - 2 * k);

  function setDoorOpen(id, open, { immediate = false } = {}) {
    const d = doors.get(id);
    if (!d) return false;
    d.open = Boolean(open);
    if (d.open && d.solid) {
      then.removeBox(d.solid[0]);
      now.removeBox(d.solid[1]);
      d.solid = null;
    } else if (!d.open && !d.solid) d.solid = [then.addBox(...d.box, { id: `l9-door-${id}`, tag: 'door' }), now.addBox(...d.box, { id: `l9-door-${id}`, tag: 'door' })];
    if (immediate) {
      d.k = d.open ? 1 : 0;
      d.group.position.y = d.k * (d.h - 0.12);
    }
    return true;
  }
  function setHatchOpen(id, open, { immediate = false } = {}) {
    const h = hatches.get(id);
    if (!h) return false;
    h.open = Boolean(open);
    if (h.open && !h.solid) {
      const box = hatchBox(h.cut);
      h.solid = [then.addBox(...box, { id: `l9-hatch-${id}`, tag: 'floor' }), now.addBox(...box, { id: `l9-hatch-${id}`, tag: 'floor' })];
    } else if (!h.open && h.solid) {
      then.removeBox(h.solid[0]);
      now.removeBox(h.solid[1]);
      h.solid = null;
    }
    if (immediate) {
      h.k = h.open ? 1 : 0;
      h.hinge.rotation.x = -1.42 * (1 - h.k);
    }
    return true;
  }
  /** A house in 2650: 'away', 'coming' (the lamps are on) or 'here' (it can be seen and run into). */
  function setHouse(id, state) {
    const h = houses.get(id);
    if (!h || h.state === state) return false;
    h.state = state;
    h.marks.visible = state !== 'away' || warming;
    const here = state === 'here';
    h.group.traverse((o) => o.isMesh && (here || warming ? o.layers.enable(LAYER_NOW) : o.layers.disable(LAYER_NOW)));
    if (here && !h.solid) h.solid = now.addBox(...houseBox(h.spec), { id: `l9-visit-${id}`, tag: 'wall' });
    else if (!here && h.solid) {
      now.removeBox(h.solid);
      h.solid = null;
    }
    lighting?.invalidateShadows?.();
    return true;
  }
  const setWheel = (id, k) => {
    const w = wheels.get(id);
    if (w) w.to = k;
  };

  function updateView(pos) {
    const lx = pos.x - ORIGIN_X;
    const near = (r) => warming || (r.x1 > lx - REACH * 0.7 && r.x0 < lx + REACH);
    ROOMS.forEach((r, i) => {
      const on = near(r);
      roomsThen[i].group.visible = on;
      roomsNow[i].group.visible = on;
    });
    for (const [id, d] of doors) d.group.visible = warming || Math.abs(d.box[0] - pos.x) < REACH || id === 'gate';
    for (const h of houses.values()) h.group.visible = warming || Math.abs(X(h.spec.x0) - pos.x) < REACH;
    for (const h of hatches.values()) h.hinge.visible = warming || Math.abs(X(h.cut.x0) - pos.x) < REACH;
    for (const w of wheels.values()) w.group.visible = warming || Math.abs(w.group.position.x - pos.x) < REACH;
    prop.group.userData.near = Math.abs(LOCKER.x - pos.x) < 50;
    prop.group.visible = warming || (!taken && prop.group.userData.near);
    cloud.position.copy(pos);
  }
  let taken = false;

  function setQuality(tier) {
    low = tier === 'Low';
    crowd?.setLow?.(low);
    tape?.setLow?.(low);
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
    if (root.visible && lighting?.skyDome) lighting.skyDome.visible = false; // it would stand in front of the cloud
    if (!(dt > 0)) return;
    time.value += dt;
    const t = time.value;
    const calm = Boolean(settings?.state?.reducedFlash);
    palette.syncTextures();
    for (const d of doors.values()) {
      const to = d.open ? 1 : 0;
      if (d.k === to) continue;
      d.k = to > d.k ? Math.min(1, d.k + dt * (d.id === 'gate' ? 0.34 : 0.7)) : Math.max(0, d.k - dt);
      d.group.position.y = smooth(d.k) * (d.h - 0.12);
      lighting?.invalidateShadows?.();
    }
    for (const h of hatches.values()) {
      const to = h.open ? 1 : 0;
      if (h.k === to) continue;
      h.k += Math.sign(to - h.k) * Math.min(Math.abs(to - h.k), dt * 1.5);
      h.hinge.rotation.x = -1.42 * (1 - smooth(h.k));
    }
    for (const w of wheels.values()) {
      w.k += (w.to - w.k) * (1 - Math.exp(-dt * 7));
      w.group.rotation.x = w.k * Math.PI * 1.5;
    }
    let want = 0;
    for (const h of houses.values()) want = Math.max(want, h.state === 'coming' ? 1 : h.state === 'here' ? 0.55 : 0);
    alarm += (want - alarm) * (1 - Math.exp(-dt * 9));
    const pulse = calm ? 0.8 : 0.72 + 0.28 * Math.sin(t * 7.5);
    mats.warnLive.emissiveIntensity = 0.2 + 5 * alarm * pulse;
    mats.beaconRed.emissiveIntensity = 1.8 + 2.4 * (calm ? 0.5 : 0.5 + 0.5 * Math.cos(t * 4.2));
    poolsNow.update(t, alarm * pulse);
    poolsThen.update(t, 0);
  }

  setQuality(quality);
  root.visible = false;
  scene.add(root);
  let meshCount = 0;
  root.traverse((o) => (meshCount += o.isMesh ? 1 : 0));
  mats.warnLive.color.set('#40200a');
  mats.warnLive.emissive.set('#ff8a1e');

  return {
    id: 'overlap',
    root,
    collision: { then, now },
    bounds: { minX: X(-1), maxX: X(LENGTH + 1), minZ: -14, maxZ: 14, lidY: 13 },
    spawn: SPAWNS.stairs,
    denialSpots: HOUSES.map((h) => ({ id: h.id, x: X((h.x0 + h.x1) / 2), y: 0, z: (h.z0 + h.z1) / 2, description: 'A house in THEN, open floor in NOW' })),
    coverPoints: COVER_POINTS,
    armorSpecs: ARMOR,
    fogVolumes: OVERLAP_AIR,
    fogLook: OVERLAP_FOG_LOOK,
    postLook: OVERLAP_POST_LOOK,
    mistFloorFor,
    setDepthProxy,
    vantages: {},
    extensions: {},
    stats: { mergedMeshCount: meshCount, thenBoxCount: then.boxes.length, nowBoxCount: now.boxes.length },
    crowd,
    setQuality,
    updateView,
    setVisible(visible) {
      root.visible = Boolean(visible);
    },
    /** Warmup: one of everything on screen, so every program compiles behind the loading card. */
    setWarmupVisible(visible) {
      warming = Boolean(visible);
      syncShown();
      for (const h of houses.values()) {
        h.marks.visible = warming || h.state !== 'away';
        h.group.traverse((o) => o.isMesh && (warming || h.state === 'here' ? o.layers.enable(LAYER_NOW) : o.layers.disable(LAYER_NOW)));
      }
      if (camera) updateView(camera.position);
    },
    setDoorOpen,
    isDoorOpen: (id) => Boolean(doors.get(id)?.open),
    setHatchOpen,
    isHatchOpen: (id) => Boolean(hatches.get(id)?.open),
    setHouse,
    houseState: (id) => houses.get(id)?.state ?? null,
    setWheel,
    setCacheUsed(id, used) {
      if (cacheLamps[id]) cacheLamps[id].visible = !used;
    },
    setFamilies(on) {
      shown.families = Boolean(on);
      syncShown();
    },
    setPost(on) {
      shown.post = Boolean(on);
      syncShown();
    },
    setTape(on) {
      shown.tape = Boolean(on);
      syncShown();
    },
    runTape(seconds) {
      tape?.setProgress?.(Math.min(1, (TAPE_START + seconds * TAPE_SPEED) / TAPE_LENGTH));
    },
    setTandemTaken(on) {
      taken = Boolean(on);
      prop.group.visible = !taken;
    },
    tick,
    dispose() {
      if (lighting?.skyDome) lighting.skyDome.visible = true;
      scene.remove(root);
      prop.dispose();
      crowd?.dispose?.();
      tape?.dispose?.();
      const seen = new Set();
      root.traverse((o) => o.isMesh && seen.add(o.geometry));
      for (const g of seen) g.dispose();
      for (const o of [boardsNow, boardsThen, stormBoards, poolsNow, poolsThen]) o.dispose();
      cloud.material.dispose();
      palette.dispose();
    },
  };
}
