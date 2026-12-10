import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BASE_URL = import.meta.env.BASE_URL || '/';

function assetUrl(relativePath) {
  return `${BASE_URL}${relativePath.replace(/^\/+/, '')}`;
}

/**
 * Per-timeline lighting, environment, sky, and fog presets (PLAN.md section 5).
 * Both timelines share the exact same fixed light pool:
 *   1 shadowed DirectionalLight + 1 HemisphereLight + 4 local PointLights.
 * No light is ever added or removed at runtime.
 */
const TIMELINE_PRESETS = Object.freeze({
  // THEN (2411): warm sunlit autumn afternoon, open harbour sky, subtle arcade accents.
  0: {
    key: {
      color: '#ffe2b3',
      intensity: 2.35,
      position: [-14, 21, -15],
      target: [2, 0, 1],
    },
    hemi: {
      skyColor: '#8dc2ea',
      groundColor: '#566640',
      intensity: 0.78,
    },
    points: [
      // Under North arcade (west) - warm cafe lantern
      { position: [-9.5, 2.75, -7.8], color: '#ffd394', intensity: 4.5, distance: 12, decay: 2 },
      // Under North arcade (east) - warm shop lantern
      { position: [8.5, 2.75, -7.8], color: '#ffd394', intensity: 4.5, distance: 12, decay: 2 },
      // Tram stop canopy warm overhead lamp
      { position: [0.0, 2.95, 4.1], color: '#ffdfa6', intensity: 3.5, distance: 11, decay: 2 },
      // East plaza lamp post warm fill
      { position: [12.0, 4.0, -1.5], color: '#ffd99e', intensity: 4.0, distance: 13, decay: 2 },
    ],
    fogColor: '#d9ccb2',
    fogDensity: 0.0046,
    envIntensity: 0.62,
    backgroundIntensity: 0.58,
    backgroundRotY: Math.PI * 0.78,
    useSkyBackground: true,
    fallbackBg: '#82afd6',
  },

  // NOW (2650): cool overhead lid key, enclosed scrubber haze, sodium & cold LED fixtures.
  1: {
    key: {
      color: '#9ab6cc',
      intensity: 1.65,
      position: [5, 24, 4],
      target: [0, 0, 0],
    },
    hemi: {
      skyColor: '#6b8094',
      groundColor: '#1b222a',
      intensity: 0.54,
    },
    points: [
      // West avenue sodium overhead fixture (warm orange industrial pool)
      { position: [-7.8, 4.9, -1.2], color: '#ff9430', intensity: 44.0, distance: 22, decay: 2 },
      // Central Ration Block 17 bulkhead + bronze plaque cold Authority LED
      { position: [3.2, 3.2, -3.2], color: '#bfe7ff', intensity: 28.0, distance: 18, decay: 2 },
      // South security checkpoint / converted tram stop sodium lamp
      { position: [0.2, 3.1, 3.6], color: '#ff9430', intensity: 38.0, distance: 18, decay: 2 },
      // East containment bulkhead cold Authority LED
      { position: [13.5, 4.8, 0.2], color: '#b8e4ff', intensity: 34.0, distance: 22, decay: 2 },
    ],
    fogColor: '#1d2730',
    fogDensity: 0.021,
    envIntensity: 0.48,
    backgroundIntensity: 0.45,
    backgroundRotY: 0,
    useSkyBackground: false,
    fallbackBg: '#182129',
  },
});

/**
 * Creates the fixed light pool, pre-filters Poly Haven CC0 HDRIs via PMREMGenerator,
 * and exposes `setTimeline(t)` to swap lighting, PMREM env, sky background, and fog
 * without adding/removing lights or triggering shader recompiles.
 */
export async function createLightingRig({ renderer, scene, vmScene, settings }) {
  const lightGroup = new THREE.Group();
  lightGroup.name = 'shared-light-pool';

  // 1. Shadowed DirectionalLight (sun in THEN, lid overhead key in NOW).
  const keyLight = new THREE.DirectionalLight('#ffe1b0', 3.2);
  keyLight.name = 'key-directional';
  keyLight.castShadow = true;
  const shadowSize = settings.getShadowMapSize();
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 68;
  keyLight.shadow.camera.left = -25;
  keyLight.shadow.camera.right = 25;
  keyLight.shadow.camera.top = 22;
  keyLight.shadow.camera.bottom = -22;
  keyLight.shadow.bias = -0.00045;
  keyLight.shadow.normalBias = 0.035;
  lightGroup.add(keyLight);
  lightGroup.add(keyLight.target);

  // 2. HemisphereLight (sky/foliage bounce in THEN, lid/concrete bounce in NOW).
  const hemiLight = new THREE.HemisphereLight('#8ec4ed', '#5c6b45', 0.95);
  hemiLight.name = 'hemi-fill';
  lightGroup.add(hemiLight);

  // 3. Four pooled local PointLights (shared across both timelines).
  const pointLights = [];
  for (let i = 0; i < 4; i++) {
    const p = TIMELINE_PRESETS[0].points[i];
    const light = new THREE.PointLight(p.color, p.intensity, p.distance, p.decay);
    light.name = `pooled-point-${i}`;
    light.position.set(p.position[0], p.position[1], p.position[2]);
    lightGroup.add(light);
    pointLights.push(light);
  }

  // Ensure lights affect shared (0), THEN (1), and NOW (2) layers.
  lightGroup.traverse((obj) => {
    obj.layers.enable(0);
    obj.layers.enable(1);
    obj.layers.enable(2);
  });

  scene.add(lightGroup);

  // Single FogExp2 instance whose color and density swap per timeline (zero shader churn).
  const fog = new THREE.FogExp2(TIMELINE_PRESETS[0].fogColor, TIMELINE_PRESETS[0].fogDensity);
  scene.fog = fog;

  const nowBgColor = new THREE.Color(TIMELINE_PRESETS[1].fallbackBg);
  const thenFallbackBg = new THREE.Color(TIMELINE_PRESETS[0].fallbackBg);

  // Pre-filter both Poly Haven HDRIs plus a neutral studio env for the viewmodel scene.
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const roomEnv = new RoomEnvironment();
  const vmEnvRT = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  if (vmScene) {
    vmScene.environment = vmEnvRT.texture;
  }

  const hdrLoader = new HDRLoader();
  hdrLoader.setDataType(THREE.HalfFloatType);

  let thenSkyTex = null;
  let thenEnvRT = null;
  let nowEnvRT = null;

  const [thenHdr, nowHdr] = await Promise.all([
    hdrLoader.loadAsync(assetUrl('assets/env/autumn_field_puresky_1k.hdr')),
    hdrLoader.loadAsync(assetUrl('assets/env/aircraft_workshop_01_1k.hdr')),
  ]);

  thenHdr.mapping = THREE.EquirectangularReflectionMapping;
  thenHdr.minFilter = THREE.LinearFilter;
  thenHdr.magFilter = THREE.LinearFilter;
  thenEnvRT = pmrem.fromEquirectangular(thenHdr);

  // Build a bloom-safe sky background copy by softly compressing extreme HDR sun pixels
  // (> 1.4 linear radiance) while keeping the full HDR intact inside the PMREM reflection map.
  const skySrc = thenHdr.image;
  const clampedData = new Uint16Array(skySrc.data.length);
  for (let i = 0; i < skySrc.data.length; i += 4) {
    const r = THREE.DataUtils.fromHalfFloat(skySrc.data[i]);
    const g = THREE.DataUtils.fromHalfFloat(skySrc.data[i + 1]);
    const b = THREE.DataUtils.fromHalfFloat(skySrc.data[i + 2]);
    // Soft knee compression above 1.2 so open sky stays crisp blue-gold without bloom whiteout.
    const maxC = Math.max(r, g, b, 1e-5);
    const scale = maxC > 1.2 ? (1.2 + Math.log1p(maxC - 1.2) * 0.28) / maxC : 1.0;
    clampedData[i] = THREE.DataUtils.toHalfFloat(r * scale);
    clampedData[i + 1] = THREE.DataUtils.toHalfFloat(g * scale);
    clampedData[i + 2] = THREE.DataUtils.toHalfFloat(b * scale);
    clampedData[i + 3] = skySrc.data[i + 3];
  }
  thenSkyTex = new THREE.DataTexture(
    clampedData,
    skySrc.width,
    skySrc.height,
    THREE.RGBAFormat,
    THREE.HalfFloatType
  );
  thenSkyTex.mapping = THREE.EquirectangularReflectionMapping;
  thenSkyTex.minFilter = THREE.LinearFilter;
  thenSkyTex.magFilter = THREE.LinearFilter;
  thenSkyTex.colorSpace = THREE.LinearSRGBColorSpace;
  thenSkyTex.needsUpdate = true;
  thenHdr.dispose();

  nowHdr.mapping = THREE.EquirectangularReflectionMapping;
  nowEnvRT = pmrem.fromEquirectangular(nowHdr);
  nowHdr.dispose();

  pmrem.dispose();

  let currentTimeline = 0;
  let muzzleLightActive = false;

  // Dedicated slot in the existing 4-light pool reused momentarily for muzzle flashes
  // so no light is ever added to or removed from the scene.
  const MUZZLE_POOL_INDEX = 3;

  function restorePointLightSlot(index) {
    const src = TIMELINE_PRESETS[currentTimeline].points[index];
    const dst = pointLights[index];
    if (!src || !dst) return;
    dst.position.set(src.position[0], src.position[1], src.position[2]);
    dst.color.set(src.color);
    dst.intensity = src.intensity;
    dst.distance = src.distance;
    dst.decay = src.decay;
  }

  function setMuzzleFlashLight(worldPos, strength = 0) {
    const dst = pointLights[MUZZLE_POOL_INDEX];
    if (!dst) return;
    if (strength > 0.01 && worldPos) {
      muzzleLightActive = true;
      dst.position.set(worldPos.x, worldPos.y, worldPos.z);
      dst.color.set('#ffd08a');
      dst.intensity = 22.0 * strength;
      dst.distance = 11.0;
      dst.decay = 2;
    } else if (muzzleLightActive) {
      muzzleLightActive = false;
      restorePointLightSlot(MUZZLE_POOL_INDEX);
    }
  }

  function setTimeline(timeline) {
    const t = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    currentTimeline = t;
    const preset = TIMELINE_PRESETS[t];

    // Swap shadowed directional light.
    keyLight.color.set(preset.key.color);
    keyLight.intensity = preset.key.intensity;
    keyLight.position.set(
      preset.key.position[0],
      preset.key.position[1],
      preset.key.position[2]
    );
    keyLight.target.position.set(
      preset.key.target[0],
      preset.key.target[1],
      preset.key.target[2]
    );
    keyLight.target.updateMatrixWorld();
    keyLight.shadow.needsUpdate = true;

    // Swap hemisphere light.
    hemiLight.color.set(preset.hemi.skyColor);
    hemiLight.groundColor.set(preset.hemi.groundColor);
    hemiLight.intensity = preset.hemi.intensity;

    // Swap the 4 pooled point lights in place (also cancels any transient muzzle flash borrow).
    muzzleLightActive = false;
    for (let i = 0; i < pointLights.length; i++) {
      restorePointLightSlot(i);
    }

    // Swap PMREM environment, sky background, and fog uniforms.
    scene.environment = t === 0 ? thenEnvRT.texture : nowEnvRT.texture;
    scene.environmentIntensity = preset.envIntensity;

    if (preset.useSkyBackground && thenSkyTex) {
      scene.background = thenSkyTex;
      scene.backgroundIntensity = preset.backgroundIntensity;
      scene.backgroundBlurriness = 0.01;
      scene.backgroundRotation.set(0, preset.backgroundRotY || 0, 0);
      scene.environmentRotation.set(0, preset.backgroundRotY || 0, 0);
    } else {
      scene.background = t === 0 ? thenFallbackBg : nowBgColor;
      scene.backgroundIntensity = 1.0;
      scene.backgroundBlurriness = 0.0;
      scene.backgroundRotation.set(0, 0, 0);
      scene.environmentRotation.set(0, 0, 0);
    }

    fog.color.set(preset.fogColor);
    fog.density = preset.fogDensity;

    return t;
  }

  function updateShadowResolution() {
    const size = settings.getShadowMapSize();
    if (keyLight.shadow.mapSize.x !== size) {
      keyLight.shadow.mapSize.set(size, size);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
      keyLight.shadow.needsUpdate = true;
    }
  }

  function dispose() {
    thenEnvRT?.dispose();
    nowEnvRT?.dispose();
    thenSkyTex?.dispose();
    vmEnvRT?.dispose();
  }

  // Initialize in THEN (2411).
  setTimeline(0);

  return {
    lightGroup,
    keyLight,
    hemiLight,
    pointLights,
    fog,
    get timeline() {
      return currentTimeline;
    },
    getLightPositions(timeline = currentTimeline) {
      const preset = TIMELINE_PRESETS[timeline === 1 ? 1 : 0];
      return preset.points.map((p) => [...p.position]);
    },
    setTimeline,
    setMuzzleFlashLight,
    updateShadowResolution,
    dispose,
  };
}
