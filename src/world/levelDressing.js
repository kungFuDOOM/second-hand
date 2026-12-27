import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUALITY_TIERS } from '../core/settings.js';
import { createLevelFire } from '../fx/levelFire.js';
import { createFogVolumes } from '../render/fogVolumes.js';
import { buildAutoLod } from '../render/meshLod.js';
import { boxProject, captureProbes, puddleMask, zoneOf } from '../render/reflections.js';
import { FIRES, PROP_PLACEMENTS, PUDDLES, RIFTS, WINDOWS } from './propPlacement.js';
import { createStorm } from './storm.js';

const BASE_URL = import.meta.env.BASE_URL || '/';
const LAYER = [1, 2]; // indexed by timeline: THEN, NOW

// Spatial strips along X so frustum culling and distance LOD drop unseen / distant props cleanly.
function chunkOf(x) {
  if (x < -47.0) return 'corr-far';
  if (x < -28.75) return 'corr-w';
  if (x < -19.5) return 'corr-e';
  if (x < -8.0) return 'west-w';
  if (x < 3.0) return 'west-e';
  if (x < 12.0) return 'east-w';
  return 'east-e';
}

function zoneFromChunk(chunk) {
  if (chunk.startsWith('corr')) return 'corridor';
  if (chunk.startsWith('west')) return 'west';
  return 'east';
}

/** Loads a level_kit GLB into name -> { matte, metal, glow } geometries with linear float colors + LOD1. */
async function loadKit(file, { cellFraction = 0.036 } = {}) {
  const gltf = await new GLTFLoader().loadAsync(`${BASE_URL}assets/models/${file}`);
  const kit = {};
  for (const node of gltf.scene.children) {
    const parts = {};
    const lodParts = {};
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
      worldUvs(geo);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      parts[cls] = geo;
      // Preserve silhouette with vertex-clustered LOD1 for mid/far viewing and GTAO prepasses.
      lodParts[cls] = buildAutoLod(geo, { cellFraction, minTriangles: 260 });
    });
    kit[node.name] = { lod0: parts, lod1: lodParts };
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

const _distScratch = new THREE.Vector3();

export async function createLevelDressing({
  renderer,
  scene,
  camera,
  level,
  post,
  audio,
  settings,
  onBeforeDepthExtra = null,
  onAfterDepthExtra = null,
}) {
  const texLoader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const useHighTex = settings.quality !== QUALITY_TIERS.LOW;

  const loadTex = async (path, high) => {
    const suffix = high ? '' : '_512';
    const t = await texLoader.loadAsync(`${BASE_URL}assets/textures/${path}${suffix}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = high ? maxAniso : Math.min(2, maxAniso);
    return t;
  };

  const [props, wrecks, metalN, metalR, stoneN, stoneR] = await Promise.all([
    loadKit('level_props.glb', { cellFraction: 0.052 }),
    loadKit('level_wrecks.glb', { cellFraction: 0.036 }),
    loadTex('corroded_metal/normalgl', useHighTex),
    loadTex('corroded_metal/roughness', useHighTex),
    loadTex('grimy_concrete/normalgl', useHighTex),
    loadTex('grimy_concrete/roughness', useHighTex),
  ]);
  const kit = { ...props, ...wrecks };

  const root = new THREE.Group();
  root.name = 'level-dressing';
  scene.add(root);

  const dressingTime = { value: 0 };

  const matte = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
    normalMap: stoneN,
    roughnessMap: stoneR,
    envMapIntensity: 0.92,
  });
  matte.normalScale.set(1.3, 1.3);

  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });

  const metals = {};
  const metalFor = (era, zone) => {
    const key = era ? zone : 'then';
    if (!metals[key]) {
      const m = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: era ? 0.36 : 0.44,
        metalness: era ? 0.74 : 0.62,
        normalMap: metalN,
        roughnessMap: metalR,
        envMapIntensity: era ? 1.65 : 0.95,
      });
      m.normalScale.set(1.0, 1.0);
      metals[key] = era ? boxProject(m, zone, { edgeWear: 0.78 }) : m;
    }
    return metals[key];
  };

  // Identify repeated non-solid detail props (>= 5 placements in an era+chunk) for GPU InstancedMesh.
  const repeatCounts = new Map();
  for (const item of PROP_PLACEMENTS) {
    const detail = item.detail ?? !item.solid;
    if (!detail || item.prop.startsWith('wreck')) continue;
    const rk = `${item.era}|${chunkOf(item.x)}|${item.prop}`;
    repeatCounts.set(rk, (repeatCounts.get(rk) || 0) + 1);
  }
  const instancedBuckets = new Map(); // rk -> items[]
  const chunkBuckets0 = new Map(); // key -> geo[]
  const chunkBuckets1 = new Map(); // key -> geo[]
  const wreckMeshes = []; // individual hero wrecks with tight bounds & distance LOD

  const boxes = [];
  const placed = [];
  const matrix = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  for (const item of PROP_PLACEMENTS) {
    const entry = kit[item.prop];
    if (!entry) throw new Error(`Missing prop ${item.prop}`);
    const s = item.scale ?? 1;
    quat.setFromAxisAngle(up, item.yaw);
    matrix.compose(new THREE.Vector3(item.x, item.y, item.z), quat, new THREE.Vector3(s, s, s));

    const bounds = new THREE.Box3();
    const detail = item.detail ?? !item.solid;
    const zone = zoneOf(item.x);
    const chunk = chunkOf(item.x);
    const rk = `${item.era}|${chunk}|${item.prop}`;
    const isWreck = item.prop.startsWith('wreck');
    const useInstanced = detail && !isWreck && (repeatCounts.get(rk) || 0) >= 5;

    if (useInstanced) {
      // Compute world bounds from template boundingBox without cloning geometry.
      for (const src of Object.values(entry.lod0)) {
        const b = src.boundingBox.clone().applyMatrix4(matrix);
        bounds.union(b);
      }
      if (!instancedBuckets.has(rk)) instancedBuckets.set(rk, []);
      instancedBuckets.get(rk).push({ item, matrix: matrix.clone(), bounds: bounds.clone() });
    } else if (isWreck) {
      // Hero wrecks stay individual so close-up gets full Blender detail while far wrecks drop to LOD1.
      const partsEntry = [];
      for (const [cls, source0] of Object.entries(entry.lod0)) {
        const g0 = source0.clone().applyMatrix4(matrix);
        worldUvs(g0);
        g0.computeBoundingBox();
        g0.computeBoundingSphere();
        bounds.union(g0.boundingBox);

        const source1 = entry.lod1[cls] || source0;
        const g1 = source1.clone().applyMatrix4(matrix);
        worldUvs(g1);
        g1.computeBoundingBox();
        g1.computeBoundingSphere();
        partsEntry.push({ cls, g0, g1 });
      }
      wreckMeshes.push({ era: item.era, zone, chunk, detail, prop: item.prop, bounds: bounds.clone(), parts: partsEntry });
    } else {
      for (const [cls, source0] of Object.entries(entry.lod0)) {
        const g0 = source0.clone().applyMatrix4(matrix);
        worldUvs(g0);
        g0.computeBoundingBox();
        bounds.union(g0.boundingBox);

        const source1 = entry.lod1[cls] || source0;
        const g1 = source1.clone().applyMatrix4(matrix);
        worldUvs(g1);

        const key = `${item.era}|${chunk}|${cls}|${detail ? 1 : 0}`;
        if (!chunkBuckets0.has(key)) {
          chunkBuckets0.set(key, []);
          chunkBuckets1.set(key, []);
        }
        chunkBuckets0.get(key).push(g0);
        chunkBuckets1.get(key).push(g1);
      }
    }

    let box = null;
    if (item.solid) {
      const world = item.era === 1 ? level.collision.now : level.collision.then;
      const trim = isWreck ? 0.25 : 0.03;
      box = world.addBox(
        bounds.min.x + trim, bounds.min.y, bounds.min.z + trim,
        bounds.max.x - trim, bounds.max.y, bounds.max.z - trim,
        { id: `dressing-${item.era ? 'now' : 'then'}-${boxes.length}-${item.prop}`, tag: 'prop' }
      );
      boxes.push({ era: item.era, ...box });
    }
    placed.push({ era: item.era, prop: item.prop, solid: Boolean(item.solid), min: bounds.min.toArray(), max: bounds.max.toArray() });
  }

  const allDressingEntries = []; // { mesh, era, zone, chunk, detail, lod0, lod1, bbox, lodDistSq, isInstanced }
  const detailMeshes = [];
  const solidLodMeshes = []; // swapped to lod1 during GTAO prepass
  let triangles = 0;
  let trianglesLow = 0;

  const matFor = (era, zone, cls) => (cls === 'matte' ? matte : cls === 'glow' ? glow : metalFor(era, zone));

  // 1. Build spatially chunked merged meshes (with paired LOD0 & LOD1 geometries).
  for (const [key, list0] of chunkBuckets0) {
    const [eraStr, chunk, cls, detailStr] = key.split('|');
    const era = Number(eraStr);
    const detail = detailStr === '1';
    const zone = zoneFromChunk(chunk);
    const list1 = chunkBuckets1.get(key);

    const geo0 = mergeGeometries(list0, false);
    for (const g of list0) g.dispose();
    geo0.computeBoundingBox();
    geo0.computeBoundingSphere();

    const geo1 = mergeGeometries(list1, false);
    for (const g of list1) g.dispose();
    geo1.computeBoundingBox();
    geo1.computeBoundingSphere();

    const mesh = new THREE.Mesh(geo0, matFor(era, zone, cls));
    mesh.name = `dressing-${key}`;
    mesh.layers.set(LAYER[era]);
    mesh.receiveShadow = cls !== 'glow';
    mesh.castShadow = false;
    root.add(mesh);

    const triCount = geo0.index.count / 3;
    triangles += triCount;
    if (detail) {
      detailMeshes.push(mesh);
    } else {
      trianglesLow += triCount;
      solidLodMeshes.push({ mesh, lod0: geo0, lod1: geo1 });
    }
    allDressingEntries.push({
      mesh,
      era,
      zone,
      chunk,
      detail,
      lod0: geo0,
      lod1: geo1,
      bbox: geo0.boundingBox.clone(),
      lodDistSq: 10.5 * 10.5,
      isInstanced: false,
    });
  }

  // 2. Build hero wreck meshes with per-wreck distance LOD (full Blender detail up close, LOD1 far & GTAO).
  for (const w of wreckMeshes) {
    for (const part of w.parts) {
      const mesh = new THREE.Mesh(part.g0, matFor(w.era, w.zone, part.cls));
      mesh.name = `dressing-${w.prop}-${part.cls}`;
      mesh.layers.set(LAYER[w.era]);
      mesh.receiveShadow = part.cls !== 'glow';
      mesh.castShadow = false;
      root.add(mesh);

      const triCount = part.g0.index.count / 3;
      triangles += triCount;
      if (w.detail) {
        detailMeshes.push(mesh);
      } else {
        trianglesLow += triCount;
        solidLodMeshes.push({ mesh, lod0: part.g0, lod1: part.g1 });
      }
      allDressingEntries.push({
        mesh,
        era: w.era,
        zone: w.zone,
        chunk: w.chunk,
        detail: w.detail,
        lod0: part.g0,
        lod1: part.g1,
        bbox: w.bounds,
        lodDistSq: 12.0 * 12.0,
        isInstanced: false,
      });
    }
  }

  // 3. Build GPU InstancedMeshes for repeated detail props per spatial chunk (zero duplicated buffers + LOD0/LOD1).
  for (const [rk, instances] of instancedBuckets) {
    const [eraStr, chunk, prop] = rk.split('|');
    const era = Number(eraStr);
    const zone = zoneFromChunk(chunk);
    const entry = kit[prop];
    const unionBox = new THREE.Box3();
    for (const inst of instances) unionBox.union(inst.bounds);
    const sphere = new THREE.Sphere();
    unionBox.getBoundingSphere(sphere);

    for (const [cls, geo0] of Object.entries(entry.lod0)) {
      const geo1 = entry.lod1[cls] || geo0;
      const im = new THREE.InstancedMesh(geo0, matFor(era, zone, cls), instances.length);
      im.name = `dressing-inst-${era}-${chunk}-${prop}-${cls}`;
      im.layers.set(LAYER[era]);
      im.receiveShadow = cls !== 'glow';
      im.castShadow = false;
      for (let i = 0; i < instances.length; i++) {
        im.setMatrixAt(i, instances[i].matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      im.boundingBox = unionBox.clone();
      im.boundingSphere = sphere.clone();
      root.add(im);

      triangles += (geo0.index.count / 3) * instances.length;
      detailMeshes.push(im);
      allDressingEntries.push({
        mesh: im,
        era,
        zone,
        chunk,
        detail: true,
        lod0: geo0,
        lod1: geo1,
        bbox: unionBox,
        lodDistSq: 9.5 * 9.5,
        isInstanced: true,
      });
    }
  }

  // ---- wet floor puddles ----
  const mask = puddleMask();
  const puddleMats = {};
  const puddleMeshesByZone = {};
  const puddleGeos = {};
  for (const [x, y, z, r] of PUDDLES) {
    const g = new THREE.PlaneGeometry(r * 2, Math.min(r * 2, x < -19.5 ? 2.8 : r * 1.7));
    g.rotateX(-Math.PI / 2);
    g.translate(x, y + 0.008, z);
    (puddleGeos[zoneOf(x)] ||= []).push(g);
  }
  const puddles = new THREE.Group();
  puddles.name = 'level-puddles';
  for (const [zone, list] of Object.entries(puddleGeos)) {
    puddleMats[zone] = boxProject(
      new THREE.MeshStandardMaterial({
        color: '#18222c',
        roughness: 0.03,
        metalness: 0.92,
        alphaMap: mask,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      zone,
      { puddles: true, timeUniform: dressingTime }
    );
    const mesh = new THREE.Mesh(mergeGeometries(list, false), puddleMats[zone]);
    mesh.name = `puddles-${zone}`;
    mesh.receiveShadow = true;
    puddles.add(mesh);
    puddleMeshesByZone[zone] = mesh;
  }

  const fire = createLevelFire({ emitters: FIRES });
  const storm = createStorm({ rifts: RIFTS, windows: WINDOWS, audio });
  root.add(puddles, fire.group, storm.sky, storm.fx);
  for (const group of [puddles, fire.group, storm.sky, storm.fx]) group.traverse((o) => o.layers.set(2));

  const volumes = [
    ...FIRES.filter((_, i) => i !== 1).map((f) => ({ x: f.x, y: f.y + 0.35, z: f.z, r: 4.2, color: [0.54, 0.19, 0.045], strength: 0.46 })),
    ...RIFTS.map((r) => ({ x: r.x, y: r.y * 0.42, z: r.z, r: r.r * 1.85, color: [0.14, 0.23, 0.36], strength: 0.38 })),
  ];

  // During GTAO depth/normal prepass: hide non-solid detail & transparent FX, swap solid chunks to LOD1,
  // and let enemies/podBay drop to low-poly depth proxies for zero-loss AO speedup.
  const gtaoSwapCache = [];
  const fog = createFogVolumes({
    post,
    camera,
    volumes,
    hiddenDuringDepth: [puddles, fire.group, storm.fx, storm.sky, ...detailMeshes],
    onBeforeDepth: () => {
      gtaoSwapCache.length = 0;
      for (let i = 0; i < solidLodMeshes.length; i++) {
        const s = solidLodMeshes[i];
        gtaoSwapCache.push(s.mesh.geometry);
        s.mesh.geometry = s.lod1;
      }
      if (onBeforeDepthExtra) onBeforeDepthExtra();
    },
    onAfterDepth: () => {
      for (let i = 0; i < solidLodMeshes.length; i++) {
        solidLodMeshes[i].mesh.geometry = gtaoSwapCache[i];
      }
      if (onAfterDepthExtra) onAfterDepthExtra();
    },
  });

  let low = false;
  let visible = true;
  let away = false; // another level is loaded: no block, no storm, only its own fog
  let sealedWest = false;
  let sealedPodRoom = false;
  let probesCaptured = false;
  let booted = false;

  function applyVisibilityAndLod() {
    const camPos = camera.position;
    const inMerrow = camPos.x > -18.5;
    for (let i = 0; i < allDressingEntries.length; i++) {
      const e = allDressingEntries[i];
      // Detail props hidden on Low.
      if (e.detail && low) {
        e.mesh.visible = false;
        continue;
      }
      // Sealed west-of-bulkhead view (pod room or NOW ration corridor): hide everything east of bulkhead.
      if (sealedWest && e.zone !== 'corridor') {
        e.mesh.visible = false;
        continue;
      }
      // From Merrow main block, the sealed NOW ration corridor behind the bulkhead is completely occluded.
      if (inMerrow && (e.chunk === 'corr-w' || (e.era === 1 && e.zone === 'corridor'))) {
        e.mesh.visible = false;
        continue;
      }
      e.mesh.visible = true;
      // Low tier uses LOD1 for solid props too to keep phones blazingly fast; High uses distance LOD.
      if (low) {
        e.mesh.geometry = e.lod1;
      } else {
        const dSq = e.bbox.distanceToPoint(_distScratch.copy(camPos)) ** 2;
        e.mesh.geometry = dSq > e.lodDistSq ? e.lod1 : e.lod0;
      }
    }
    puddles.visible = !low;
    if (!low) {
      for (const [zone, m] of Object.entries(puddleMeshesByZone)) {
        m.visible = !sealedWest || zone === 'corridor';
      }
    }
    fire.group.visible = !sealedWest;
    storm.sky.visible = !sealedPodRoom;
    storm.fx.visible = !sealedWest;
  }

  function captureReflectionsInternal() {
    if (probesCaptured) return;
    probesCaptured = true;
    const probes = captureProbes({ renderer, scene, hide: [puddles, fire.group, storm.fx] });
    for (const [zone, mat] of Object.entries(puddleMats)) {
      mat.envMap = probes[zone];
      mat.envMapIntensity = 2.4;
      mat.needsUpdate = true;
    }
    for (const [zone, mat] of Object.entries(metals)) {
      if (!probes[zone]) continue;
      mat.envMap = probes[zone];
      mat.envMapIntensity = 2.05;
      mat.needsUpdate = true;
    }
  }

  function setQuality(tier) {
    low = tier === QUALITY_TIERS.LOW;
    fire.setLow(low);
    storm.setLow(low);
    applyVisibilityAndLod();
    // If booted on Low and switched to High later, lazily capture reflection probes on demand.
    if (booted && !low && !probesCaptured && !away && root.parent) {
      captureReflectionsInternal();
    }
  }
  setQuality(settings.quality);
  settings.onChange((state, changedKey) => {
    if (changedKey === 'quality') setQuality(state.quality);
  });

  const api = {
    root,
    setQuality,
    setSealedView(westSealed, { inPodRoom = westSealed } = {}) {
      sealedWest = Boolean(westSealed);
      sealedPodRoom = Boolean(inPodRoom);
      applyVisibilityAndLod();
    },
    /** Call once at boot with NOW lighting applied (High tier only). */
    captureReflections() {
      booted = true;
      if (low) return;
      captureReflectionsInternal();
    },
    tick(dt, { timeline }) {
      // Intro cutscene sets live far outside the block: no storm or fog there.
      if (dt > 0) dressingTime.value += dt;
      const inLevel = !away && Math.abs(camera.position.z) < 28;
      const now = timeline === 1 && inLevel;
      if (visible && inLevel) {
        applyVisibilityAndLod();
      }
      if (!sealedWest && !away) {
        fire.tick(dt);
      }
      const indoors = sealedWest || camera.position.x < -20.0;
      const flash = storm.tick(dt, {
        active: now && visible && !sealedPodRoom,
        camera,
        indoors,
        city: visible && inLevel && !sealedPodRoom,
      });
      const s = settings.state;
      // Gate outdoor lightning flash indoors (Stasis Bay & roofed Ration Corridor x < -20) so indoor mist never washes pale blue.
      const outdoorWeight = sealedWest ? 0 : Math.max(0, Math.min(1, (camera.position.x + 21.0) / 3.0));
      const outdoorFlash = s.reducedFlash ? 0 : flash * outdoorWeight;
      const mult = 1 + outdoorFlash * 0.38 * (s.flashIntensity ?? 1);
      if (post?.setExposureMultiplier) {
        post.setExposureMultiplier(mult);
      }
      fog.tick(dt, {
        timeline,
        flash: outdoorFlash,
        enabled: !low && (away || (visible && inLevel && !sealedPodRoom)),
      });
    },
    /** Hides the block while another level is played; the height fog stays on with that level's volumes. */
    setAway(volumes = null, look = null) {
      away = Boolean(volumes);
      root.visible = visible && !away;
      fog.setVolumes(volumes);
      fog.setLook(look);
      fog.setFloor(0);
      if (!away) setQuality(settings.quality); // probes held back while away
    },
    /** Lifts the ground mist to the walking level of a map that climbs. */
    setMistFloor: (y) => fog.setFloor(y),
    /** Verification hooks: baseline comparison, collider audit, triangle counts. */
    setVisible(value) {
      visible = Boolean(value);
      root.visible = visible && !away;
    },
    strike: () => storm.strike(),
    report: () => ({
      boxes,
      placed,
      triangles,
      trianglesLow,
      draw: { ...renderer.info.render },
      collision: level.collision,
      cover: level.coverPoints,
    }),
    dispose() {
      scene.remove(root);
      root.traverse((object) => {
        object.geometry?.dispose?.();
      });
      fire?.dispose?.();
      storm?.dispose?.();
      fog?.dispose?.();
    },
  };
  window.__shDressing = api;
  return api;
}
