/**
 * Level 11, THREE DAYS: puts the day together (see layout.js for the plan). Only 2411 is built: `then` and `now` are
 * the same collision world, so there is nothing to shift into and nowhere to fall through.
 * places.js stands still, life.js and the crowds move, sky.js is the hour.
 */
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { THREEDAYS_FOG_LOOK, THREEDAYS_POST_LOOK } from '../../render/threedaysLights.js';
import { T, createBuilder } from '../transit/build.js';
import { createBoards } from '../transit/screens.js';
import { createThreedaysMaterials } from './materials.js';
import { createPlaces } from './places.js';
import { createSkies } from './sky.js';
import { createDog, createGulls, createTrams } from './life.js';
import { CAMP, FLOORS, LAMPS, PROPS, SPAWNS, TOWNSFOLK, TREES, WALKS, WALLS, X, mistFloorFor } from './layout.js';

/** Air with the light in it: the mist under the trees, the office lamp, the lamps of the barrier. */
const FOG_VOLUMES = Object.freeze([
  { x: X(44), y: 3, z: 12, r: 15, color: [0.42, 0.3, 0.17], strength: 0.2 },
  { x: X(70), y: 3, z: -14, r: 13, color: [0.34, 0.28, 0.18], strength: 0.18 },
  { x: X(371), y: 2, z: -6, r: 5, color: [0.36, 0.22, 0.09], strength: 0.14 },
  { x: X(432), y: 3.6, z: 7, r: 5, color: [0.5, 0.27, 0.1], strength: 0.2 },
  { x: X(454), y: 3.6, z: 7, r: 5, color: [0.5, 0.27, 0.1], strength: 0.2 },
]);

/** The same numbers every time. Its own copy: the one in the scrubber level would bring that whole level along. */
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildThreedaysLevel({ scene, kit, cast = null, quality = 'High' }) {
  const root = new THREE.Group();
  root.name = 'level-threedays';
  const groups = Object.fromEntries(['park', 'street', 'bridge', 'barrier', 'office'].map((name) => {
    const g = new THREE.Group();
    g.name = `l11-${name}`;
    root.add(g);
    return [name, g];
  }));
  const world = new CollisionWorld('threedays');
  for (const f of FLOORS) world.addBox(f.minX, -4, f.minZ, f.maxX, 0, f.maxZ, { id: `l11-floor-${f.id}`, tag: 'floor' });
  for (const w of WALLS) world.addBox(w.minX, w.y0, w.minZ, w.maxX, w.y0 + w.h, w.maxZ, { id: `l11-${w.id}`, tag: w.rail ? 'bound' : 'wall', seeThrough: Boolean(w.rail || w.seeThrough) });
  for (const p of PROPS) world.addBox(p.minX, 0, p.minZ, p.maxX, p.h, p.maxZ, { id: `l11-${p.id}`, tag: 'prop', seeThrough: true });
  for (const [kind, list] of [['tree', TREES], ['lamp', LAMPS]]) for (const [i, t] of list.entries()) world.addBox(t.x - t.r, 0, t.z - t.r, t.x + t.r, 3, t.z + t.r, { id: `l11-${kind}-${i}`, tag: 'prop', seeThrough: true });

  const time = { value: 0 };
  const rand = seededRandom(24111012);
  const palette = createThreedaysMaterials(kit.materials, time, { low: quality === 'Low' });
  const mats = { ...kit.materials, ...palette.own };
  const boards = createBoards(T, { glow: 0.22 });
  const builder = (group, build) => {
    const b = createBuilder(kit, mats);
    build(b);
    b.flush(group);
  };
  const places = createPlaces({ kit, mats, boards, groups, rand, root, builder });
  boards.build();
  const trams = createTrams({ kit, mats, world });
  const gulls = createGulls({ timeUniform: time });
  const dog = createDog();
  const skies = createSkies({ scene, timeUniform: time });
  root.add(...trams.meshes, gulls.mesh, dog.group, ...skies.meshes);

  const crowds = [];
  const people = (options, from, to) => {
    const crowd = cast?.createCrowd?.({ era: 'then', ...options });
    if (!crowd) return;
    root.add(crowd.mesh);
    crowds.push({ crowd, from: X(from), to: X(to) });
  };
  people({ count: CAMP.length, places: CAMP, seed: 11, near: 10 }, 0, 92);
  people({ count: TOWNSFOLK.length, places: TOWNSFOLK, seed: 12, near: 5 }, 110, 364);
  for (const w of WALKS) people({ ...w, near: 5 }, w.path[0][0] - X(0), w.path.at(-1)[0] - X(0));

  let low = quality === 'Low';
  let warming = false;
  let hour = 0;
  let hourTo = 0;
  let answer = 0;
  let answerTo = 0;
  const cam = new THREE.Vector3(SPAWNS.park.x, 1.6, SPAWNS.park.z);

  function showHour() {
    skies.setHour(hour);
    gulls.setHour(hour);
    palette.lampOn.emissiveIntensity = 0.25 + 3.4 * Math.max(0, (hour - 0.6) / 0.4);
  }
  function updateView(cameraPos) {
    cam.copy(cameraPos);
    skies.update(cam);
    if (warming) return;
    places.update(cam.x);
    dog.group.visible = cam.x < X(130);
    for (const c of crowds) c.crowd.mesh.visible = cam.x > c.from - 110 && cam.x < c.to + 110;
  }
  function setQuality(tier) {
    low = tier === 'Low';
    skies.setQuality(low);
    gulls.setLow(low);
    places.setQuality(low, tier === 'Medium');
    for (const c of crowds) c.crowd.setLow?.(low);
  }
  let hidden = null;
  const soft = [...skies.meshes, gulls.mesh];
  function setDepthProxy(on) {
    if (on && !hidden) {
      hidden = soft.map((o) => o.visible);
      for (const o of soft) o.visible = false;
    } else if (!on && hidden) {
      soft.forEach((o, i) => (o.visible = hidden[i]));
      hidden = null;
    }
  }
  setQuality(quality);
  showHour();
  root.visible = false;
  scene.add(root);

  return {
    id: 'threedays',
    root,
    collision: { then: world, now: world },
    bounds: { minX: X(-2), maxX: X(481), minZ: -30, maxZ: 25, lidY: 40 },
    spawn: SPAWNS.park,
    denialSpots: [],
    coverPoints: [],
    armorSpecs: [],
    fogVolumes: FOG_VOLUMES,
    fogLook: THREEDAYS_FOG_LOOK,
    postLook: THREEDAYS_POST_LOOK,
    mistFloorFor,
    vantages: {},
    extensions: {},
    trams,
    setDepthProxy,
    setQuality,
    updateView,
    setVisible(on) {
      root.visible = Boolean(on);
    },
    /** Warmup: everything on screen at once, so every program compiles behind the loading card. */
    setWarmupVisible(on) {
      warming = Boolean(on);
      places.setWarming(warming);
      dog.group.visible = true;
      for (const c of crowds) c.crowd.mesh.visible = true;
      updateView(cam);
    },
    get hour() {
      return hour;
    },
    setHour(k, { immediate = false } = {}) {
      hourTo = k;
      if (!immediate) return;
      hour = k;
      showHour();
    },
    /** The crowd makes room for him. */
    setCrowdPlayer(pos) {
      for (const c of crowds) c.crowd.setPlayer?.(pos);
    },
    /** A flare over the water: where and how bright, 0 for none. */
    setFlare: (at, k) => skies.setFlare(at, k),
    /** Windows on the far shore light up. */
    setAnswer: (on) => (answerTo = on ? 1 : 0),
    tick(dt) {
      if (!(dt > 0)) return;
      time.value += dt;
      palette.syncTextures();
      if (hour !== hourTo) {
        hour += Math.sign(hourTo - hour) * Math.min(Math.abs(hourTo - hour), dt * 0.014);
        showHour();
      }
      if (answer !== answerTo) {
        answer += Math.sign(answerTo - answer) * Math.min(Math.abs(answerTo - answer), dt * 0.25);
        skies.setAnswer(answer);
      }
      dog.tick(dt);
      places.fleet.position.y = 0.09 * Math.sin(time.value * 0.9);
      for (const c of crowds) c.crowd.tick(dt);
    },
    dispose() {
      scene.remove(root);
      for (const c of crowds) c.crowd.dispose();
      const seen = new Set();
      for (const g of Object.values(groups)) g.traverse((o) => o.isMesh && seen.add(o.geometry));
      for (const g of seen) g.dispose();
      for (const o of [places, trams, gulls, dog, skies, boards]) o.dispose();
      palette.dispose();
    },
  };
}
