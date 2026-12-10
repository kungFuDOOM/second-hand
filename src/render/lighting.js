import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BASE_URL = import.meta.env.BASE_URL || '/';
const LAYER_THEN = 1;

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
  // THEN (2411): high-key late morning warm-white sun from upper-left, crisp short shadows,
  // strong sky-blue/foliage hemisphere fill so tree trunks & shadows are never black, vivid blue aerial haze.
  0: {
    key: {
      color: '#fff2d8',
      intensity: 2.6,
      position: [-11, 22, -12],
      target: [2, 0, 1],
      shadowRadius: 2.2,
    },
    hemi: {
      skyColor: '#78c4ff',
      groundColor: '#98a66c',
      intensity: 1.12,
    },
    points: [
      // Under North arcade (west) - warm cafe lantern
      { position: [-9.5, 2.85, -7.8], color: '#ffca6b', intensity: 8.0, distance: 13, decay: 2 },
      // Under North arcade (east) - warm shop lantern
      { position: [8.5, 2.85, -7.8], color: '#ffca6b', intensity: 8.0, distance: 13, decay: 2 },
      // Tram stop canopy warm overhead lamp
      { position: [0.0, 2.95, 4.1], color: '#ffd27a', intensity: 5.0, distance: 11, decay: 2 },
      // East plaza lamp post warm fill
      { position: [12.0, 4.0, -2.5], color: '#ffcb70', intensity: 7.0, distance: 13, decay: 2 },
    ],
    fogColor: '#6ebcf5',
    fogDensity: 0.0062,
    envIntensity: 0.66,
    envRotY: Math.PI * 0.22,
    fallbackBg: '#5eb2f2',
  },

  // NOW (2650): same crisp PBR quality, colder and hazier industrial atmosphere with
  // lifted steel-blue shadows, warm sodium pools, and cold Authority LED strips.
  1: {
    key: {
      color: '#a8c9e4',
      intensity: 1.85,
      position: [4, 24, 3],
      target: [0, 0, 0],
      shadowRadius: 2.8,
    },
    hemi: {
      skyColor: '#7594b0',
      groundColor: '#364554',
      intensity: 0.86,
    },
    points: [
      // West avenue sodium overhead fixture (warm orange industrial pool)
      { position: [-7.8, 4.9, -1.2], color: '#ff9538', intensity: 48.0, distance: 24, decay: 2 },
      // Central Ration Block 17 bulkhead + bronze plaque cold Authority LED
      { position: [3.2, 3.2, -3.2], color: '#bce8ff', intensity: 34.0, distance: 20, decay: 2 },
      // South security checkpoint / converted tram stop sodium lamp
      { position: [0.2, 3.1, 3.6], color: '#ff9538', intensity: 44.0, distance: 20, decay: 2 },
      // East containment bulkhead cold Authority LED
      { position: [13.5, 4.8, 0.2], color: '#b0e4ff', intensity: 38.0, distance: 22, decay: 2 },
    ],
    fogColor: '#2a3b4a',
    fogDensity: 0.022,
    envIntensity: 0.64,
    envRotY: 0,
    fallbackBg: '#1e2b36',
  },
});

// Zone lighting overrides reusing the exact same 4 pooled PointLights
// (zero added lights, zero shader program changes).
const NOW_ZONE_OVERRIDES = Object.freeze({
  merrow: null,
  'then-arcade': null,
  'ration-corridor': Object.freeze({
    keyIntensity: 0.24,
    hemiIntensity: 0.34,
    envIntensity: 0.28,
    fogDensity: 0.036,
    points: Object.freeze([
      // 0: Single warm sodium pool at mid-corridor junction / side door
      Object.freeze({ position: [-29.6, 2.72, 0.0], color: '#ff9638', intensity: 30.0, distance: 15, decay: 2 }),
      // 1: Entrance / queue station cold Authority LED strip
      Object.freeze({ position: [-41.8, 2.75, 0.0], color: '#a8e2ff', intensity: 17.0, distance: 13, decay: 2 }),
      // 2: Bulkhead approach cold LED + crisp red status contrast
      Object.freeze({ position: [-22.6, 2.70, 0.0], color: '#9cd9ff', intensity: 18.0, distance: 12, decay: 2 }),
      // 3: Mid-range target lane cold LED (also muzzle-flash borrow slot)
      Object.freeze({ position: [-35.6, 2.75, 0.0], color: '#9fdcff', intensity: 14.0, distance: 11, decay: 2 }),
    ]),
  }),
  // Scrubber halls (S4): dark and tight, low sodium cages and cold LED over each hall.
  'scrubber-halls': Object.freeze({
    keyIntensity: 0.22,
    hemiIntensity: 0.3,
    envIntensity: 0.26,
    fogDensity: 0.034,
    points: Object.freeze([
      // 0: Hall A low sodium cage
      Object.freeze({ position: [31.8, 2.5, 0.4], color: '#ff9638', intensity: 30.0, distance: 14, decay: 2 }),
      // 1: Hall A cold LED over the locked door
      Object.freeze({ position: [36.4, 3.7, 0.4], color: '#a8e2ff', intensity: 17.0, distance: 12, decay: 2 }),
      // 2: Hall B low sodium cage
      Object.freeze({ position: [43.0, 2.5, 0.4], color: '#ff9638', intensity: 30.0, distance: 14, decay: 2 }),
      // 3: Exit apron cold LED (also muzzle-flash borrow slot)
      Object.freeze({ position: [48.8, 3.7, 0.4], color: '#9fdcff', intensity: 16.0, distance: 12, decay: 2 }),
    ]),
  }),
});

const THEN_ARCADE_POINTS = Object.freeze([
  // 0: West stone arcade hanging lantern glow
  Object.freeze({ position: [-22.4, 3.85, 0.0], color: '#ffd078', intensity: 12.0, distance: 14, decay: 2 }),
  // 1: East stone arcade archway lantern onto Merrow market street
  Object.freeze({ position: [-18.0, 3.85, 0.0], color: '#ffd27a', intensity: 11.5, distance: 14, decay: 2 }),
  // 2: Nearby Merrow North arcade warm cafe lantern
  Object.freeze({ position: [-9.5, 2.85, -7.8], color: '#ffca6b', intensity: 8.0, distance: 13, decay: 2 }),
  // 3: Tram stop canopy warm overhead lamp (also muzzle-flash borrow slot)
  Object.freeze({ position: [0.0, 2.95, 4.1], color: '#ffd27a', intensity: 5.5, distance: 11, decay: 2 }),
]);

const THEN_ZONE_OVERRIDES = Object.freeze({
  merrow: null,
  'ration-corridor': Object.freeze({
    points: THEN_ARCADE_POINTS,
  }),
  'then-arcade': Object.freeze({
    points: THEN_ARCADE_POINTS,
  }),
});

/**
 * Generates a crisp stylized 1024x512 equirectangular sky texture once at boot:
 * deep cobalt zenith -> vivid cyan mid-sky -> bright pale-cyan aerial horizon,
 * with painterly sunlit cumulus cloud banks (matching the bright stylized look).
 * Sampling a prebaked texture is ~10x faster on mobile GPUs & software WebGL than
 * per-pixel fBM noise while delivering cleaner cloud silhouettes.
 */
function createBakedThenSkyTexture() {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 1. Vertical sky gradient (y = 0 zenith -> y = h/2 horizon -> y = h nadir).
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#1358c8'); // vivid cobalt zenith
  grad.addColorStop(0.24, '#2486e8'); // rich cerulean upper sky
  grad.addColorStop(0.40, '#4bb4fa'); // bright luminous cyan mid-sky
  grad.addColorStop(0.49, '#9ce0ff'); // crisp pale-cyan aerial-haze horizon
  grad.addColorStop(0.55, '#8fd5fa'); // seamless below-horizon haze
  grad.addColorStop(1.0, '#78c2ee');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 2. Deterministic painterly cumulus cloud puffs wrapping cleanly around U = [0..w].
  let seed = 24110926;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  function drawPuff(cx, cy, rx, ry, colorStops) {
    for (const offsetX of [-w, 0, w]) {
      const px = cx + offsetX;
      if (px + rx < 0 || px - rx > w) continue;
      ctx.save();
      ctx.translate(px, cy);
      ctx.scale(1, ry / rx);
      const rg = ctx.createRadialGradient(0, -rx * 0.14, rx * 0.08, 0, 0, rx);
      for (const [stop, col] of colorStops) rg.addColorStop(stop, col);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Soft distant wispy cloud layer near horizon (elev 6..20 deg -> y = 195..238).
  for (let i = 0; i < 28; i++) {
    const cx = rand() * w;
    const cy = 192 + rand() * 44;
    const rx = 55 + rand() * 85;
    const ry = 10 + rand() * 14;
    drawPuff(cx, cy, rx, ry, [
      [0.0, 'rgba(248, 253, 255, 0.52)'],
      [0.55, 'rgba(225, 244, 255, 0.28)'],
      [1.0, 'rgba(180, 224, 255, 0.0)'],
    ]);
  }

  // Hero fluffy cumulus cloud clusters at mid-elevation (y = 125..215, clearly visible above harbour!).
  const clusters = [
    // Frame the eastern harbour vista (u ~ 0.0 / 0.5 / 0.75) and broad skyline naturally.
    { x: 0.02, y: 178, sc: 1.15 },
    { x: 0.14, y: 158, sc: 1.0 },
    { x: 0.26, y: 186, sc: 0.9 },
    { x: 0.42, y: 162, sc: 1.1 },
    { x: 0.54, y: 182, sc: 0.95 },
    { x: 0.67, y: 154, sc: 1.2 },
    { x: 0.78, y: 184, sc: 0.92 },
    { x: 0.90, y: 166, sc: 1.05 },
  ];

  for (const cl of clusters) {
    const baseX = cl.x * w;
    const baseY = cl.y;
    const puffs = 6;
    // Cool sky-blue cloud underside first.
    for (let k = 0; k < puffs; k++) {
      const dx = (k - (puffs - 1) * 0.5) * 24 * cl.sc + (rand() - 0.5) * 14;
      const dy = 9 * cl.sc + (rand() - 0.5) * 8;
      const rx = (34 + rand() * 24) * cl.sc;
      const ry = (15 + rand() * 9) * cl.sc;
      drawPuff(baseX + dx, baseY + dy, rx, ry, [
        [0.0, 'rgba(150, 206, 245, 0.55)'],
        [0.65, 'rgba(145, 202, 244, 0.22)'],
        [1.0, 'rgba(145, 202, 244, 0.0)'],
      ]);
    }
    // Bright sunlit white cumulus crown lobes on top.
    for (let k = 0; k < puffs + 2; k++) {
      const t = k / (puffs + 1) - 0.5;
      const dx = t * 115 * cl.sc + (rand() - 0.5) * 18;
      const arch = (1.0 - Math.min(1, Math.abs(t) * 2.1)) * 18 * cl.sc;
      const dy = -arch + (rand() - 0.5) * 8;
      const rx = (28 + (1.0 - Math.abs(t)) * 28 + rand() * 14) * cl.sc;
      const ry = (16 + (1.0 - Math.abs(t)) * 12 + rand() * 8) * cl.sc;
      drawPuff(baseX + dx, baseY + dy, rx, ry, [
        [0.0, 'rgba(255, 255, 255, 0.86)'],
        [0.52, 'rgba(244, 251, 255, 0.52)'],
        [1.0, 'rgba(220, 242, 255, 0.0)'],
      ]);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a single-draw-call stylized HDR sky dome for THEN (2411):
 * samples the prebaked gradient + painterly cloud texture (1 texture tap per pixel)
 * plus a lightweight upper-left warm sun disc & halo. Rendered after opaque geometry
 * so Early-Z skips occluded sky pixels.
 */
function createThenSkyDome(sunDir) {
  const skyTex = createBakedThenSkyTexture();
  const uniforms = {
    tSky: { value: skyTex },
    uCloudOffset: { value: 0 },
    uSunDir: { value: sunDir.clone().normalize() },
    uSunColor: { value: new THREE.Color(1.75, 1.58, 1.28) },
  };

  const material = new THREE.ShaderMaterial({
    name: 'SecondHandThenSkyShader',
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      varying vec2 vUv;
      void main() {
        vDir = normalize(position);
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSky;
      uniform float uCloudOffset;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;

      varying vec3 vDir;
      varying vec2 vUv;

      void main() {
        vec2 uv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
        vec3 srgb = texture2D(tSky, uv).rgb;
        // Fast sRGB-to-linear conversion so the sky blends cleanly into the HDR buffer before AgX.
        vec3 sky = srgb * srgb;

        vec3 dir = normalize(vDir + vec3(1e-5));
        float sunDot = clamp(dot(dir, uSunDir), 0.0, 1.0);
        float s2 = sunDot * sunDot;
        float s4 = s2 * s2;
        float s8 = s4 * s4;
        float sunHalo = s8 * 0.24;
        float sunCore = pow(max(0.0001, sunDot), 320.0) * 1.35;
        sky += uSunColor * (sunHalo + sunCore);

        gl_FragColor = vec4(max(sky, 0.0), 1.0);
      }
    `,
  });

  const geometry = new THREE.SphereGeometry(138, 24, 14);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'merrow-then-sky-dome';
  mesh.layers.set(LAYER_THEN);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Render AFTER opaque world geometry (order 0) so Early-Z skips occluded sky pixels.
  mesh.renderOrder = 2;

  return { mesh, uniforms, geometry, material, texture: skyTex };
}

/**
 * Creates the fixed light pool, pre-filters Poly Haven CC0 HDRIs via PMREMGenerator,
 * builds the stylized THEN sky dome, and exposes `setTimeline(t)` to swap lighting,
 * PMREM env, sky background, and fog without adding/removing lights or shader recompiles.
 */
export async function createLightingRig({ renderer, scene, vmScene, settings }) {
  const lightGroup = new THREE.Group();
  lightGroup.name = 'shared-light-pool';

  // 1. Shadowed DirectionalLight (sun in THEN, lid overhead key in NOW).
  const keyLight = new THREE.DirectionalLight('#fff2d8', 2.6);
  keyLight.name = 'key-directional';
  keyLight.castShadow = true;
  const shadowSize = settings.getShadowMapSize();
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 6;
  keyLight.shadow.camera.far = 58;
  keyLight.shadow.camera.left = -23;
  keyLight.shadow.camera.right = 23;
  keyLight.shadow.camera.top = 18;
  keyLight.shadow.camera.bottom = -18;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.028;
  keyLight.shadow.radius = TIMELINE_PRESETS[0].key.shadowRadius;
  lightGroup.add(keyLight);
  lightGroup.add(keyLight.target);

  // 2. HemisphereLight (strong sky-blue / foliage bounce in THEN, lifted steel/slate bounce in NOW).
  const hemiLight = new THREE.HemisphereLight('#78c4ff', '#98a66c', 1.12);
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

  // Stylized THEN sky dome aligned with the upper-left late-morning sun direction.
  const thenPreset = TIMELINE_PRESETS[0];
  const sunDir = new THREE.Vector3(
    thenPreset.key.position[0] - thenPreset.key.target[0],
    thenPreset.key.position[1] - thenPreset.key.target[1],
    thenPreset.key.position[2] - thenPreset.key.target[2]
  ).normalize();
  const skyDome = createThenSkyDome(sunDir);
  scene.add(skyDome.mesh);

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
  thenHdr.dispose();

  nowHdr.mapping = THREE.EquirectangularReflectionMapping;
  nowEnvRT = pmrem.fromEquirectangular(nowHdr);
  nowHdr.dispose();

  pmrem.dispose();

  let currentTimeline = 0;
  let currentZone = 'merrow';
  let muzzleLightActive = false;

  // Dedicated slot in the existing 4-light pool reused momentarily for muzzle flashes
  // so no light is ever added to or removed from the scene.
  const MUZZLE_POOL_INDEX = 3;

  function getActivePoints(timeline = currentTimeline) {
    if (timeline === 1 && NOW_ZONE_OVERRIDES[currentZone]?.points) {
      return NOW_ZONE_OVERRIDES[currentZone].points;
    }
    if (timeline === 0 && THEN_ZONE_OVERRIDES[currentZone]?.points) {
      return THEN_ZONE_OVERRIDES[currentZone].points;
    }
    return TIMELINE_PRESETS[timeline === 1 ? 1 : 0].points;
  }

  function restorePointLightSlot(index) {
    const src = getActivePoints(currentTimeline)[index];
    const dst = pointLights[index];
    if (!src || !dst) return;
    dst.position.set(src.position[0], src.position[1], src.position[2]);
    dst.color.set(src.color);
    dst.intensity = src.intensity;
    dst.distance = src.distance;
    dst.decay = src.decay;
  }

  function applyZoneLighting() {
    const t = currentTimeline;
    const preset = TIMELINE_PRESETS[t];
    const override = t === 1 ? NOW_ZONE_OVERRIDES[currentZone] : THEN_ZONE_OVERRIDES[currentZone];

    keyLight.intensity = override?.keyIntensity ?? preset.key.intensity;
    hemiLight.intensity = override?.hemiIntensity ?? preset.hemi.intensity;
    scene.environmentIntensity = override?.envIntensity ?? preset.envIntensity;
    fog.density = override?.fogDensity ?? preset.fogDensity;

    for (let i = 0; i < pointLights.length; i++) {
      if (i === MUZZLE_POOL_INDEX && muzzleLightActive) continue;
      restorePointLightSlot(i);
    }
  }

  function setZone(zoneName = 'merrow') {
    const nextZone =
      Object.prototype.hasOwnProperty.call(NOW_ZONE_OVERRIDES, zoneName) ||
      Object.prototype.hasOwnProperty.call(THEN_ZONE_OVERRIDES, zoneName)
        ? zoneName
        : 'merrow';
    if (nextZone === currentZone) return currentZone;
    currentZone = nextZone;
    applyZoneLighting();
    return currentZone;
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
    keyLight.shadow.radius = preset.key.shadowRadius ?? 2.5;
    keyLight.shadow.needsUpdate = true;
    // On Low tier, bake static sun shadows once per timeline swap to keep steady-state draw calls < 150.
    renderer.shadowMap.needsUpdate = true;

    // Swap hemisphere light.
    hemiLight.color.set(preset.hemi.skyColor);
    hemiLight.groundColor.set(preset.hemi.groundColor);
    hemiLight.intensity = preset.hemi.intensity;

    // Swap the 4 pooled point lights in place (also cancels any transient muzzle flash borrow).
    muzzleLightActive = false;
    for (let i = 0; i < pointLights.length; i++) {
      restorePointLightSlot(i);
    }

    // Swap PMREM environment, fallback sky background, and fog uniforms.
    scene.environment = t === 0 ? thenEnvRT.texture : nowEnvRT.texture;
    scene.environmentIntensity = preset.envIntensity;
    scene.environmentRotation.set(0, preset.envRotY || 0, 0);

    scene.background = t === 0 ? thenFallbackBg : nowBgColor;
    scene.backgroundIntensity = 1.0;
    scene.backgroundBlurriness = 0.0;
    scene.backgroundRotation.set(0, 0, 0);

    fog.color.set(preset.fogColor);
    fog.density = preset.fogDensity;

    // Re-apply active NOW zone override if standing inside a dark interior section.
    applyZoneLighting();

    return t;
  }

  function tick(dt, camera = null) {
    if (dt > 0) {
      skyDome.uniforms.uCloudOffset.value = (skyDome.uniforms.uCloudOffset.value + dt * 0.0008) % 1.0;
    }
    if (camera) {
      skyDome.mesh.position.copy(camera.position);
    }
  }

  function updateShadowResolution() {
    const size = settings.getShadowMapSize();
    const isLow = size <= 1024;
    // Static directional light per timeline: High updates live each frame; Low bakes on swap/load to stay < 150 calls.
    renderer.shadowMap.autoUpdate = !isLow;
    if (keyLight.shadow.mapSize.x !== size) {
      keyLight.shadow.mapSize.set(size, size);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
    }
    keyLight.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  }

  function dispose() {
    thenEnvRT?.dispose();
    nowEnvRT?.dispose();
    vmEnvRT?.dispose();
    skyDome.texture?.dispose();
    skyDome.geometry.dispose();
    skyDome.material.dispose();
    scene.remove(skyDome.mesh);
  }

  // Initialize shadow policy and THEN (2411) preset.
  updateShadowResolution();
  setTimeline(0);

  return {
    lightGroup,
    keyLight,
    hemiLight,
    pointLights,
    skyDome: skyDome.mesh,
    fog,
    get timeline() {
      return currentTimeline;
    },
    get zone() {
      return currentZone;
    },
    getLightPositions(timeline = currentTimeline) {
      const pts = getActivePoints(timeline);
      return pts.map((p) => [...p.position]);
    },
    setZone,
    setTimeline,
    setMuzzleFlashLight,
    tick,
    updateShadowResolution,
    dispose,
  };
}
