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
  // THEN (2411): luminous late-morning coastal sun with golden architectural highlights,
  // warm limestone/foliage bounce fill, deeper cerulean shadows, and crisp coastal aerial haze.
  0: {
    key: {
      color: '#ffe5bc',
      intensity: 2.82,
      position: [-16, 19, -11],
      target: [1, 0, 0],
      shadowRadius: 2.2,
      shadowBounds: [-24, 24, 18, -18],
    },
    hemi: {
      skyColor: '#58afff',
      groundColor: '#b59462',
      intensity: 0.84,
    },
    points: [
      // Under North arcade (west) - warm cafe lantern
      { position: [-9.5, 2.85, -7.8], color: '#ffba48', intensity: 14.5, distance: 15, decay: 2 },
      // Under North arcade (east) - warm shop lantern
      { position: [8.5, 2.85, -7.8], color: '#ffba48', intensity: 14.5, distance: 15, decay: 2 },
      // Tram stop canopy warm overhead lamp
      { position: [0.0, 2.95, 4.1], color: '#ffc964', intensity: 8.5, distance: 12, decay: 2 },
      // East plaza lamp post warm fill (also muzzle-flash borrow slot)
      { position: [12.0, 4.0, -2.5], color: '#ffbc52', intensity: 11.0, distance: 14, decay: 2 },
    ],
    fogColor: '#82c8f8',
    fogDensity: 0.0048,
    envIntensity: 0.76,
    envRotY: Math.PI * 0.22,
    fallbackBg: '#5aaef0',
  },

  // NOW (2650): gritty cinematic sci-fi storm & enclosed industrial lid — deep slate-navy shadows
  // carved by strong raking moonlight/storm key, fiery sodium amber pools, and razor-cold cyan Authority LEDs.
  1: {
    key: {
      color: '#a8d4fa',
      intensity: 2.35,
      position: [-12, 20, -7],
      target: [0, 0, 0],
      shadowRadius: 2.6,
      shadowBounds: [-24, 24, 18, -18],
    },
    hemi: {
      skyColor: '#3f698f',
      groundColor: '#131c26',
      intensity: 0.44,
    },
    points: [
      // West avenue sodium overhead fixture (molten amber industrial pool)
      { position: [-7.8, 4.9, -1.2], color: '#ff7a16', intensity: 88.0, distance: 28, decay: 2, flicker: 0.06 },
      // Central Ration Block 17 bulkhead + bronze plaque razor-cold Authority LED
      { position: [3.2, 3.2, -3.2], color: '#68dcff', intensity: 60.0, distance: 24, decay: 2, flicker: 0.015 },
      // South security checkpoint / converted tram stop sodium lamp
      { position: [0.2, 3.1, 3.6], color: '#ff7814', intensity: 78.0, distance: 24, decay: 2, flicker: 0.05 },
      // East containment bulkhead cold Authority LED (also muzzle-flash borrow slot)
      { position: [13.5, 4.8, 0.2], color: '#64d6ff', intensity: 66.0, distance: 26, decay: 2, flicker: 0.018 },
    ],
    fogColor: '#101c28',
    fogDensity: 0.022,
    envIntensity: 0.56,
    envRotY: 0,
    fallbackBg: '#0b141e',
  },
});

// Zone lighting overrides reusing the exact same 4 pooled PointLights
// (zero added lights, zero shader program changes) + tighter shadow frustums.
const NOW_ZONE_OVERRIDES = Object.freeze({
  merrow: null,
  'then-arcade': null,
  'pod-bay': Object.freeze({
    keyIntensity: 0.18,
    hemiIntensity: 0.22,
    envIntensity: 0.36,
    fogColor: '#0c151f',
    fogDensity: 0.024,
    shadowTarget: Object.freeze([-50, 0, 0]),
    shadowBounds: Object.freeze([-9, 9, 8, -8]),
    points: Object.freeze([
      Object.freeze({ position: [-47.4, 1.1, 3.15], color: '#ff6414', intensity: 22.0, distance: 12, decay: 2, flicker: 0.075 }),
      Object.freeze({ position: [-49.4, 2.85, -0.8], color: '#8cd4ff', intensity: 24.0, distance: 13, decay: 2, flicker: 0.015 }),
      Object.freeze({ position: [-51.9, 0.9, 0.9], color: '#1ef2e8', intensity: 16.0, distance: 9, decay: 2, flicker: 0.018 }),
      Object.freeze({ position: [-46.2, 2.5, 0.0], color: '#6acaff', intensity: 15.0, distance: 11, decay: 2, flicker: 0.012 }),
    ]),
  }),
  'ration-corridor': Object.freeze({
    keyIntensity: 0.14,
    hemiIntensity: 0.20,
    envIntensity: 0.32,
    fogColor: '#0d1722',
    fogDensity: 0.024,
    shadowTarget: Object.freeze([-32, 0, 0]),
    shadowBounds: Object.freeze([-18, 18, 14, -14]),
    points: Object.freeze([
      // 0: High-contrast warm sodium pool at mid-corridor junction / side door
      Object.freeze({ position: [-29.6, 2.72, 0.0], color: '#ff7816', intensity: 54.0, distance: 18, decay: 2, flicker: 0.065 }),
      // 1: Entrance / queue station cold Authority LED strip
      Object.freeze({ position: [-41.8, 2.75, 0.0], color: '#6ad8ff', intensity: 29.0, distance: 15, decay: 2, flicker: 0.016 }),
      // 2: Bulkhead approach cold LED + crisp red status contrast
      Object.freeze({ position: [-22.6, 2.70, 0.0], color: '#64d0ff', intensity: 30.0, distance: 14, decay: 2, flicker: 0.016 }),
      // 3: Mid-range target lane cold LED (also muzzle-flash borrow slot)
      Object.freeze({ position: [-35.6, 2.75, 0.0], color: '#6ed4ff', intensity: 25.0, distance: 13, decay: 2, flicker: 0.014 }),
    ]),
  }),
});

const THEN_ARCADE_POINTS = Object.freeze([
  // 0: West stone arcade hanging lantern glow
  Object.freeze({ position: [-22.4, 3.85, 0.0], color: '#ffc966', intensity: 14.0, distance: 15, decay: 2 }),
  // 1: East stone arcade archway lantern onto Merrow market street
  Object.freeze({ position: [-18.0, 3.85, 0.0], color: '#ffcb6e', intensity: 13.5, distance: 15, decay: 2 }),
  // 2: Nearby Merrow North arcade warm cafe lantern
  Object.freeze({ position: [-9.5, 2.85, -7.8], color: '#ffc259', intensity: 10.0, distance: 14, decay: 2 }),
  // 3: Tram stop canopy warm overhead lamp (also muzzle-flash borrow slot)
  Object.freeze({ position: [0.0, 2.95, 4.1], color: '#ffce6e', intensity: 6.5, distance: 12, decay: 2 }),
]);

const THEN_ZONE_OVERRIDES = Object.freeze({
  merrow: null,
  'ration-corridor': Object.freeze({
    shadowTarget: Object.freeze([-22, 0, 0]),
    shadowBounds: Object.freeze([-20, 20, 16, -16]),
    points: THEN_ARCADE_POINTS,
  }),
  'then-arcade': Object.freeze({
    shadowTarget: Object.freeze([-18, 0, 0]),
    shadowBounds: Object.freeze([-18, 18, 16, -16]),
    points: THEN_ARCADE_POINTS,
  }),
});

/**
 * Generates a high-detail 1536x768 equirectangular coastal sky texture once at boot:
 * deep sapphire zenith -> rich cerulean -> luminous turquoise mid-sky -> warm coastal
 * horizon haze, with delicate high-altitude cirrus wisps and 3-tone painterly sunlit
 * cumulus cloud banks (cool sky-slate bases, pearl mid-bodies, warm cream-gold crowns).
 * Single texture tap per pixel keeps mobile & SwiftShader rendering blazing fast.
 */
function createBakedThenSkyTexture() {
  const w = 1536;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 1. Multi-stop coastal Mediterranean sky gradient (y = 0 zenith -> y = h/2 horizon -> y = h nadir).
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#0a338c');   // deep atmospheric sapphire zenith
  grad.addColorStop(0.16, '#1458c4');  // crisp cobalt upper sky
  grad.addColorStop(0.31, '#2b86e8');  // rich cerulean mid-sky
  grad.addColorStop(0.425, '#62bdf8'); // luminous coastal turquoise
  grad.addColorStop(0.482, '#c8eaff'); // bright aerial-haze horizon
  grad.addColorStop(0.504, '#f0e9d8'); // warm sunlit coastal mist band
  grad.addColorStop(0.56, '#8cc8ec');  // below-horizon coastal reflection haze
  grad.addColorStop(1.0, '#4f92c8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 2. Deterministic PRNG for seamless U-wrapping clouds and cirrus wisps.
  let seed = 24110926;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  function drawPuff(cx, cy, rx, ry, colorStops, angle = 0) {
    for (const offsetX of [-w, 0, w]) {
      const px = cx + offsetX;
      if (px + rx * 1.2 < 0 || px - rx * 1.2 > w) continue;
      ctx.save();
      ctx.translate(px, cy);
      if (angle !== 0) ctx.rotate(angle);
      ctx.scale(1, ry / rx);
      const rg = ctx.createRadialGradient(-rx * 0.1, -rx * 0.18, rx * 0.05, 0, 0, rx);
      for (const [stop, col] of colorStops) rg.addColorStop(stop, col);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // High-altitude silky cirrus streaks sweeping across the upper cobalt vault (y = 75..190).
  for (let i = 0; i < 42; i++) {
    const cx = rand() * w;
    const cy = 76 + rand() * 112;
    const rx = 105 + rand() * 165;
    const ry = 6 + rand() * 12;
    const ang = (rand() - 0.5) * 0.22;
    drawPuff(
      cx,
      cy,
      rx,
      ry,
      [
        [0.0, 'rgba(255, 250, 240, 0.30)'],
        [0.45, 'rgba(232, 245, 255, 0.14)'],
        [1.0, 'rgba(200, 232, 255, 0.0)'],
      ],
      ang
    );
  }

  // Soft distant coastal stratocumulus layer near horizon (y = 285..358).
  for (let i = 0; i < 48; i++) {
    const cx = rand() * w;
    const cy = 284 + rand() * 72;
    const rx = 80 + rand() * 140;
    const ry = 13 + rand() * 20;
    drawPuff(cx, cy, rx, ry, [
      [0.0, 'rgba(255, 248, 236, 0.62)'],
      [0.52, 'rgba(226, 240, 255, 0.30)'],
      [1.0, 'rgba(182, 224, 255, 0.0)'],
    ]);
  }

  // Hero multi-lit cumulus cloud clusters at mid-elevation with sculpted cool bases and golden rims.
  const clusters = [
    { x: 0.02, y: 262, sc: 1.28 },
    { x: 0.13, y: 232, sc: 1.08 },
    { x: 0.25, y: 274, sc: 0.96 },
    { x: 0.36, y: 248, sc: 0.92 },
    { x: 0.44, y: 236, sc: 1.22 },
    { x: 0.56, y: 268, sc: 1.02 },
    { x: 0.67, y: 224, sc: 1.32 },
    { x: 0.78, y: 270, sc: 1.00 },
    { x: 0.90, y: 244, sc: 1.16 },
  ];

  for (const cl of clusters) {
    const baseX = cl.x * w;
    const baseY = cl.y;
    const puffs = 8;

    // 1. Deeper cerulean-indigo cloud shadow belly for stronger sunlit volume.
    for (let k = 0; k < puffs; k++) {
      const dx = (k - (puffs - 1) * 0.5) * 34 * cl.sc + (rand() - 0.5) * 18;
      const dy = 16 * cl.sc + (rand() - 0.5) * 10;
      const rx = (52 + rand() * 34) * cl.sc;
      const ry = (22 + rand() * 12) * cl.sc;
      drawPuff(baseX + dx, baseY + dy, rx, ry, [
        [0.0, 'rgba(104, 158, 212, 0.72)'],
        [0.6, 'rgba(122, 178, 228, 0.32)'],
        [1.0, 'rgba(136, 194, 240, 0.0)'],
      ]);
    }

    // 2. Soft pearl-blue cloud mid-body volume.
    for (let k = 0; k < puffs + 2; k++) {
      const t = k / (puffs + 1) - 0.5;
      const dx = t * 176 * cl.sc + (rand() - 0.5) * 24;
      const arch = (1.0 - Math.min(1, Math.abs(t) * 2.0)) * 24 * cl.sc;
      const dy = -arch * 0.55 + (rand() - 0.5) * 11;
      const rx = (45 + (1.0 - Math.abs(t)) * 38 + rand() * 18) * cl.sc;
      const ry = (25 + (1.0 - Math.abs(t)) * 16 + rand() * 10) * cl.sc;
      drawPuff(baseX + dx, baseY + dy, rx, ry, [
        [0.0, 'rgba(232, 244, 255, 0.84)'],
        [0.58, 'rgba(202, 230, 252, 0.48)'],
        [1.0, 'rgba(180, 218, 250, 0.0)'],
      ]);
    }

    // 3. Sunlit warm cream-gold cumulus crowns catching coastal sun.
    for (let k = 0; k < puffs + 4; k++) {
      const t = k / (puffs + 3) - 0.5;
      const dx = t * 166 * cl.sc + (rand() - 0.5) * 20;
      const arch = (1.0 - Math.min(1, Math.abs(t) * 2.05)) * 34 * cl.sc;
      const dy = -arch - 5 * cl.sc + (rand() - 0.5) * 10;
      const rx = (34 + (1.0 - Math.abs(t)) * 36 + rand() * 16) * cl.sc;
      const ry = (20 + (1.0 - Math.abs(t)) * 17 + rand() * 9) * cl.sc;
      drawPuff(baseX + dx, baseY + dy, rx, ry, [
        [0.0, 'rgba(255, 249, 232, 0.96)'],
        [0.46, 'rgba(255, 246, 228, 0.64)'],
        [1.0, 'rgba(224, 242, 255, 0.0)'],
      ]);
    }
  }

  // Subtle warm-tinted mist veil across horizon seam so fog merges seamlessly.
  const hazeGrad = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.56);
  hazeGrad.addColorStop(0.0, 'rgba(182, 226, 255, 0.0)');
  hazeGrad.addColorStop(0.55, 'rgba(234, 236, 228, 0.36)');
  hazeGrad.addColorStop(1.0, 'rgba(155, 210, 242, 0.0)');
  ctx.fillStyle = hazeGrad;
  ctx.fillRect(0, h * 0.42, w, h * 0.14);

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
 * samples the prebaked gradient + multi-lit cloud texture (1 texture tap per pixel)
 * plus physically inspired Mie forward solar scatter, golden horizon warmth, subtle
 * solar crepuscular rays, and a crisp HDR sun disc/corona.
 */
function createThenSkyDome(sunDir) {
  const skyTex = createBakedThenSkyTexture();
  const uniforms = {
    tSky: { value: skyTex },
    uCloudOffset: { value: 0 },
    uSunDir: { value: sunDir.clone().normalize() },
    uSunColor: { value: new THREE.Color(2.45, 1.98, 1.36) },
    uHorizonWarm: { value: new THREE.Color(0.42, 0.27, 0.14) },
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
      uniform vec3 uHorizonWarm;

      varying vec3 vDir;
      varying vec2 vUv;

      void main() {
        vec2 uv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
        // Texture is uploaded as SRGB8_ALPHA8 (hardware-linearized by WebGL2); no extra pow(2.2).
        vec3 sky = texture2D(tSky, uv).rgb * 0.90;

        vec3 dir = normalize(vDir + vec3(1e-5));
        float sunDot = clamp(dot(dir, uSunDir), 0.0, 1.0);
        float horizonBand = pow(clamp(1.0 - abs(dir.y), 0.0, 1.0), 3.6);

        // Broad atmospheric Mie scattering + warm sunlit horizon glow + delicate solar rays.
        float s2 = sunDot * sunDot;
        float s4 = s2 * s2;
        float s8 = s4 * s4;
        float mieWide = s2 * 0.095 + s4 * 0.16;
        float sunHalo = s8 * 0.44;
        float sunCorona = pow(max(0.0001, sunDot), 64.0) * 0.85;
        float sunCore = smoothstep(0.9984, 0.9996, sunDot) * 3.1;

        // Subtle radial sunbeams fanning softly from the solar azimuth near the horizon.
        vec3 side = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
        vec3 upS = cross(side, uSunDir);
        float ang = atan(dot(dir, upS), dot(dir, side));
        float rayWave = 0.5 + 0.5 * sin(ang * 9.0 + uCloudOffset * 18.0) * sin(ang * 5.0 - 1.1);
        float rays = pow(sunDot, 4.5) * (1.0 - smoothstep(0.985, 0.999, sunDot)) * rayWave * 0.16;

        sky += uHorizonWarm * horizonBand * (0.28 + 0.85 * s2);
        sky += uSunColor * (mieWide + sunHalo + sunCorona + sunCore + rays);

        gl_FragColor = vec4(max(sky, 0.0), 1.0);
      }
    `,
  });

  const geometry = new THREE.SphereGeometry(142, 28, 16);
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
  const keyLight = new THREE.DirectionalLight('#ffefd0', 2.85);
  keyLight.name = 'key-directional';
  keyLight.castShadow = true;
  const shadowSize = settings.getShadowMapSize();
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 62;
  keyLight.shadow.camera.left = -24;
  keyLight.shadow.camera.right = 24;
  keyLight.shadow.camera.top = 18;
  keyLight.shadow.camera.bottom = -18;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.036;
  keyLight.shadow.radius = TIMELINE_PRESETS[0].key.shadowRadius;
  lightGroup.add(keyLight);
  lightGroup.add(keyLight.target);

  // 2. HemisphereLight (strong sky-blue / warm sandstone bounce in THEN, steel/slate bounce in NOW).
  const hemiLight = new THREE.HemisphereLight('#72beff', '#b5a176', 1.04);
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
  let flickerClock = 0;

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

  function applyShadowFrustum(preset, override) {
    const target = override?.shadowTarget ?? preset.key.target;
    const bounds = override?.shadowBounds ?? preset.key.shadowBounds;
    // Keep directional light direction identical while snapping anchor to shadow texel grid.
    const dx = preset.key.position[0] - preset.key.target[0];
    const dy = preset.key.position[1] - preset.key.target[1];
    const dz = preset.key.position[2] - preset.key.target[2];
    const texelX = (bounds[1] - bounds[0]) / Math.max(1, keyLight.shadow.mapSize.x);
    const texelZ = (bounds[2] - bounds[3]) / Math.max(1, keyLight.shadow.mapSize.y);
    const tx = Math.round(target[0] / texelX) * texelX;
    const ty = target[1];
    const tz = Math.round(target[2] / texelZ) * texelZ;

    keyLight.target.position.set(tx, ty, tz);
    keyLight.position.set(tx + dx, ty + dy, tz + dz);
    keyLight.target.updateMatrixWorld();

    const sc = keyLight.shadow.camera;
    if (
      sc.left !== bounds[0] ||
      sc.right !== bounds[1] ||
      sc.top !== bounds[2] ||
      sc.bottom !== bounds[3]
    ) {
      sc.left = bounds[0];
      sc.right = bounds[1];
      sc.top = bounds[2];
      sc.bottom = bounds[3];
      sc.updateProjectionMatrix();
    }
    keyLight.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  }

  function applyZoneLighting() {
    const t = currentTimeline;
    const preset = TIMELINE_PRESETS[t];
    const override = t === 1 ? NOW_ZONE_OVERRIDES[currentZone] : THEN_ZONE_OVERRIDES[currentZone];

    keyLight.intensity = override?.keyIntensity ?? preset.key.intensity;
    hemiLight.intensity = override?.hemiIntensity ?? preset.hemi.intensity;
    scene.environmentIntensity = override?.envIntensity ?? preset.envIntensity;
    fog.color.set(override?.fogColor ?? preset.fogColor);
    fog.density = override?.fogDensity ?? preset.fogDensity;

    applyShadowFrustum(preset, override);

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
      dst.color.set('#ffd48e');
      dst.intensity = 28.0 * strength;
      dst.distance = 12.5;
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
    keyLight.shadow.radius = preset.key.shadowRadius ?? 2.6;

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

    // Re-apply active zone override & shadow frustum (bakes Low shadows on swap).
    applyZoneLighting();

    return t;
  }

  function tick(dt, camera = null) {
    if (dt > 0) {
      skyDome.uniforms.uCloudOffset.value = (skyDome.uniforms.uCloudOffset.value + dt * 0.00075) % 1.0;
      flickerClock += dt;

      // Subtle living sodium ballast hum & cold LED micro-shimmer in NOW (zero allocations).
      if (currentTimeline === 1) {
        const pts = getActivePoints(1);
        for (let i = 0; i < pointLights.length; i++) {
          if (i === MUZZLE_POOL_INDEX && muzzleLightActive) continue;
          const src = pts[i];
          const amp = src?.flicker || 0;
          if (amp > 0) {
            const wave =
              Math.sin(flickerClock * (7.3 + i * 2.9) + i * 1.7) * 0.55 +
              Math.sin(flickerClock * (23.7 + i * 5.1) + i * 3.1) * 0.30 +
              Math.sin(flickerClock * (41.0 + i * 3.7)) * 0.15;
            pointLights[i].intensity = src.intensity * (1.0 + wave * amp);
          }
        }
      }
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
    /** Puts borrowed pooled lights back on the active zone preset. */
    restorePointLights() {
      for (let i = 0; i < pointLights.length; i++) {
        if (!(i === MUZZLE_POOL_INDEX && muzzleLightActive)) restorePointLightSlot(i);
      }
    },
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
