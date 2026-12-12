import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUALITY_TIERS } from '../core/settings.js';
import { createLevelFire } from '../fx/levelFire.js';
import { createFogVolumes } from '../render/fogVolumes.js';
import { boxProject, captureProbes, puddleMask, zoneOf } from '../render/reflections.js';
import { FIRES, PROP_PLACEMENTS, PUDDLES, RIFTS, WINDOWS } from './propPlacement.js';
import { createStorm } from './storm.js';

const BASE_URL = import.meta.env.BASE_URL || '/';
const LAYER = [1, 2]; // indexed by timeline: THEN, NOW

/** Loads a level_kit GLB into name -> { matte, metal, glow } geometries with linear float colors. */
async function loadKit(file) {
  const gltf = await new GLTFLoader().loadAsync(`${BASE_URL}assets/models/${file}`);
  const kit = {};
  for (const node of gltf.scene.children) {
    const parts = {};
    node.traverse((o) => {
      if (!o.isMesh) return;
      const cls = o.material.name;
      const src = o.geometry;
      const geo = new THREE.BufferGeometry();
      geo.setIndex(src.index);
      for (const name of ['position', 'normal']) {
        const a = src.getAttribute(name);
        const out = new Float32Array(a.count * 3);
        for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
        geo.setAttribute(name, new THREE.BufferAttribute(out, 3));
      }
      const c = src.getAttribute('color');
      const col = new Float32Array(c.count * 3);
      const gain = cls === 'glow' ? 4 : 1;
      for (let i = 0; i < c.count; i++) {
        col.set([c.getX(i) ** 2 * gain, c.getY(i) ** 2 * gain, c.getZ(i) ** 2 * gain], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      parts[cls] = geo;
    });
    kit[node.name] = parts;
  }
  return kit;
}

function worldUvs(geo, scale = 0.8) {
  const p = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const top = ay >= ax && ay >= az;
    const side = !top && ax >= az;
    uv[i * 2] = (side ? p.getZ(i) : p.getX(i)) * scale;
    uv[i * 2 + 1] = (top ? p.getZ(i) : p.getY(i)) * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export async function createLevelDressing({ renderer, scene, camera, level, post, audio, settings }) {
  const texLoader = new THREE.TextureLoader();
  const tex = async (path) => {
    const t = await texLoader.loadAsync(`${BASE_URL}assets/textures/${path}_512.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const [props, wrecks, metalN, metalR, stoneN, stoneR] = await Promise.all([
    loadKit('level_props.glb'),
    loadKit('level_wrecks.glb'),
    tex('corroded_metal/normalgl'),
    tex('corroded_metal/roughness'),
    tex('grimy_concrete/normalgl'),
    tex('grimy_concrete/roughness'),
  ]);
  const kit = { ...props, ...wrecks };

  const root = new THREE.Group();
  root.name = 'level-dressing';
  scene.add(root);

  // ---- merge placements into (era, zone, material class, tier) buckets ----
  const buckets = new Map();
  const boxes = [];
  const placed = [];
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const item of PROP_PLACEMENTS) {
    const parts = kit[item.prop];
    if (!parts) throw new Error(`Missing prop ${item.prop}`);
    const s = item.scale ?? 1;
    quat.setFromAxisAngle(up, item.yaw);
    matrix.compose(new THREE.Vector3(item.x, item.y, item.z), quat, new THREE.Vector3(s, s, s));
    const bounds = new THREE.Box3();
    const detail = item.detail ?? !item.solid; // anything with collision must show on every tier
    for (const [cls, source] of Object.entries(parts)) {
      const geo = source.clone().applyMatrix4(matrix);
      geo.computeBoundingBox();
      bounds.union(geo.boundingBox);
      worldUvs(geo);
      const key = `${item.era}|${zoneOf(item.x)}|${cls}|${detail ? 1 : 0}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(geo);
    }
    let box = null;
    if (item.solid) {
      const world = item.era === 1 ? level.collision.now : level.collision.then;
      // Debris skirts stay walkable: trim the wreck footprints.
      const trim = item.prop.startsWith('wreck') ? 0.25 : 0.03;
      box = world.addBox(
        bounds.min.x + trim, bounds.min.y, bounds.min.z + trim,
        bounds.max.x - trim, bounds.max.y, bounds.max.z - trim,
        { id: `dressing-${item.era ? 'now' : 'then'}-${boxes.length}-${item.prop}`, tag: 'prop' }
      );
      boxes.push({ era: item.era, ...box });
    }
    placed.push({ era: item.era, prop: item.prop, solid: Boolean(item.solid), min: bounds.min.toArray(), max: bounds.max.toArray() });
  }

  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.03, normalMap: stoneN, roughnessMap: stoneR });
  matte.normalScale.set(0.6, 0.6);
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const metals = {};
  const metalFor = (era, zone) => {
    const key = era ? zone : 'then';
    if (!metals[key]) {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.55, normalMap: metalN, roughnessMap: metalR });
      m.normalScale.set(0.45, 0.45);
      metals[key] = era ? boxProject(m, zone) : m;
    }
    return metals[key];
  };

  const detailMeshes = [];
  let triangles = 0;
  let trianglesLow = 0;
  for (const [key, list] of buckets) {
    const [era, zone, cls, detail] = key.split('|');
    const geo = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    const mesh = new THREE.Mesh(geo, cls === 'matte' ? matte : cls === 'glow' ? glow : metalFor(Number(era), zone));
    mesh.name = `dressing-${key}`;
    mesh.layers.set(LAYER[era]);
    mesh.receiveShadow = cls !== 'glow';
    mesh.castShadow = false; // AO grounds the props; no extra shadow pass draws
    root.add(mesh);
    triangles += geo.index.count / 3;
    if (detail === '1') detailMeshes.push(mesh);
    else trianglesLow += geo.index.count / 3;
  }

  // ---- wet floor puddles ----
  const mask = puddleMask();
  const puddleMats = {};
  const puddleGeos = {};
  for (const [x, y, z, r] of PUDDLES) {
    const g = new THREE.PlaneGeometry(r * 2, Math.min(r * 2, x < -19.5 ? 2.8 : r * 1.7));
    g.rotateX(-Math.PI / 2);
    g.translate(x, y + 0.008, z);
    (puddleGeos[zoneOf(x)] ||= []).push(g);
  }
  const puddles = new THREE.Group();
  for (const [zone, list] of Object.entries(puddleGeos)) {
    puddleMats[zone] = boxProject(
      new THREE.MeshStandardMaterial({
        color: '#2a3038', roughness: 0.04, metalness: 0.85, alphaMap: mask, transparent: true, opacity: 0.88,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
      }),
      zone
    );
    const mesh = new THREE.Mesh(mergeGeometries(list, false), puddleMats[zone]);
    mesh.receiveShadow = true;
    puddles.add(mesh);
  }

  const fire = createLevelFire({ emitters: FIRES });
  const storm = createStorm({ rifts: RIFTS, windows: WINDOWS, audio });
  root.add(puddles, fire.group, storm.sky, storm.fx);
  for (const group of [puddles, fire.group, storm.sky, storm.fx]) group.traverse((o) => o.layers.set(2));

  const volumes = [
    ...FIRES.filter((_, i) => i !== 1).map((f) => ({ x: f.x, y: f.y, z: f.z, r: 3.2, color: [0.32, 0.11, 0.025], strength: 0.3 })),
    ...RIFTS.map((r) => ({ x: r.x, y: r.y * 0.4, z: r.z, r: r.r * 1.6, color: [0.1, 0.13, 0.19], strength: 0.26 })),
  ];
  const fog = createFogVolumes({ post, camera, volumes, hiddenDuringDepth: [puddles, fire.group, storm.fx, storm.sky, ...detailMeshes] });

  let low = false;
  let visible = true;
  let exposureBoost = 1;
  function setQuality(tier) {
    low = tier === QUALITY_TIERS.LOW;
    for (const mesh of detailMeshes) mesh.visible = !low;
    puddles.visible = !low;
    fire.setLow(low);
    storm.setLow(low);
  }
  setQuality(settings.quality);
  settings.onChange((state, changedKey) => {
    if (changedKey === 'quality') setQuality(state.quality);
  });

  const api = {
    root,
    setQuality,
    /** Call once at boot with NOW lighting applied (High tier only). */
    captureReflections() {
      if (low) return;
      const probes = captureProbes({ renderer, scene, hide: [puddles, fire.group, storm.fx] });
      for (const [zone, mat] of Object.entries(puddleMats)) {
        mat.envMap = probes[zone];
        mat.envMapIntensity = 2.2;
      }
      for (const [zone, mat] of Object.entries(metals)) {
        if (!probes[zone]) continue;
        mat.envMap = probes[zone];
        mat.envMapIntensity = 1.6;
      }
    },
    tick(dt, { timeline }) {
      // Intro cutscene sets live far outside the block: no storm or fog there.
      const inLevel = Math.abs(camera.position.z) < 20;
      const now = timeline === 1 && inLevel;
      fire.tick(dt);
      const flash = storm.tick(dt, { active: now && visible, camera });
      const s = settings.state;
      const next = 1 + (s.reducedFlash ? 0 : flash * 0.45 * (s.flashIntensity ?? 1));
      renderer.toneMappingExposure *= next / exposureBoost;
      exposureBoost = next;
      fog.tick(dt, { timeline, flash: s.reducedFlash ? 0 : flash, enabled: visible && inLevel && !low });
    },
    /** Verification hooks: baseline comparison, collider audit, triangle counts. */
    setVisible(value) {
      visible = Boolean(value);
      root.visible = visible;
    },
    strike: () => storm.strike(),
    report: () => ({
      boxes, placed, triangles, trianglesLow,
      draw: { ...renderer.info.render },
      collision: level.collision,
      cover: level.coverPoints,
    }),
  };
  window.__shDressing = api;
  return api;
}
