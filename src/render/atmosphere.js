import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUALITY_TIERS } from '../core/settings.js';
import { LAYER_NOW, LAYER_THEN } from '../world/layers.js';
import { stormFlash } from './fogVolumes.js';

/**
 * Aerial perspective and layered height fog for every fogged material, on all tiers, with no extra pass.
 * Replaces three's fog chunks at import time (before any program compiles). The timeline is read from
 * fogColor (NOW presets are near black, THEN is bright blue). NOW haze is floored to a readable slate
 * blue with warm pools near the wreck fires, so distance lifts surfaces and never pulls them to black.
 * Outside the block (|camera z| >= 20, cutscene sets) the stock FogExp2 result is kept.
 */
THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif
`;
THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);
#endif
`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`;
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  vec3 shHaze = fogColor;
  if (abs(cameraPosition.z) < 28.0 || cameraPosition.x > 5900.0) { // the Commons is wider than that
    vec3 shRay = vFogWorld - cameraPosition;
    float shDist = length(shRay);
    vec3 shDir = shRay / max(shDist, 1e-3);
    float shRun = max(shDist - 4.0, 0.0);
    // RECOVERY (x 1560 to 1860) is indoors under a real roof and brings its own thin haze (recoveryLights.js): dark in
    // 2650, warm in 2411. There fogDensity is per metre, not squared.
    float shIndoor = step(1560.0, cameraPosition.x) * (1.0 - step(1860.0, cameraPosition.x));
    // Old Harbour (x 1000 to 1560) and the Transit Spine (x > 1960) are open air: thinner, darker haze, so its lamps and shadows keep their contrast.
    float shOpen = step(1000.0, cameraPosition.x) * (1.0 - shIndoor);
    float shLow = exp(-0.55 * max(mix(cameraPosition.y, vFogWorld.y, 0.65), 0.0));
    if (fogColor.g < 0.2) {
      float shOut = smoothstep(-22.0, -17.0, vFogWorld.x);
      float shOd = shRun * (0.0026 + 0.0085 * shLow) * (0.6 + 0.4 * shOut) * mix(1.0, 0.45, shOpen);
      fogFactor = min(1.0 - (1.0 - fogFactor) * exp(-shOd), mix(0.46, 0.4, shOpen));
      vec3 shCool = mix(vec3(0.022, 0.046, 0.082), vec3(0.052, 0.092, 0.160), smoothstep(1.0, 11.0, vFogWorld.y));
      shCool = mix(shCool, shCool * vec3(0.34, 0.32, 0.3), shOpen);
      float shFire = max(
        max(1.0 - length(vFogWorld.xz - vec2(-14.5, 6.0)) / 15.0, 1.0 - length(vFogWorld.xz - vec2(15.6, 7.0)) / 14.0),
        max(1.0 - length(vFogWorld.xz - vec2(-17.0, -4.6)) / 11.0, 1.0 - length(vFogWorld.xz - vec2(-8.0, -1.2)) / 9.0)
      );
      shFire = max(shFire, 0.0) * exp(-0.22 * max(vFogWorld.y, 0.0)) * shOut * (1.0 - shOpen);
      shHaze = max(fogColor, mix(shCool, vec3(0.30, 0.115, 0.032), min(shFire * 1.25, 1.0)));
    } else {
      // Golden in-scatter toward the sun (matches the THEN key direction), cool blue depth away from it.
      float shSun = pow(max(dot(shDir, mix(vec3(-0.589, 0.700, -0.405), vec3(-0.714, 0.500, -0.491), shOpen)) * 0.5 + 0.5, 0.0), 3.0);
      float shOd = max(shDist - mix(7.0, 16.0, shOpen), 0.0) * (0.0022 + 0.0062 * shLow) * mix(1.0, 0.5, shOpen);
      fogFactor = min(1.0 - (1.0 - fogFactor) * exp(-shOd), mix(0.62, 0.42, shOpen));
      shHaze = mix(mix(vec3(0.20, 0.42, 0.80), vec3(0.24, 0.31, 0.44), shOpen), mix(vec3(1.05, 0.70, 0.38), vec3(0.98, 0.56, 0.25), shOpen), smoothstep(0.08, 0.62, shSun));
    }
    if (shIndoor > 0.5) {
      fogFactor = min(1.0 - exp(-shRun * fogDensity), 0.24);
      shHaze = fogColor;
    }
    // The Transit Spine (x > 1960) is drawn 180 m deep: its haze has to close before that. transitLevel.js paints its sky the same way.
    if (cameraPosition.x > 1960.0) {
      float shD = fogDensity * shDist;
      fogFactor = 1.0 - exp(-shD * shD);
      if (fogColor.g < 0.2) shHaze = fogColor * mix(1.0, 0.7, smoothstep(2.0, 18.0, vFogWorld.y));
      else shHaze = fogColor * mix(vec3(0.86, 0.95, 1.12), vec3(1.12, 1.0, 0.84), smoothstep(0.1, 0.9, dot(shDir, normalize(vec3(-23.0, 14.5, -15.0))) * 0.5 + 0.5));
    }
  }
  gl_FragColor.rgb = mix( gl_FragColor.rgb, shHaze, fogFactor );
#endif
`;

/**
 * Deterministic PRNG so drifting petals, dust motes, and steam wisps start in repeatable layouts.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Creates GPU-animated drifting petals / autumn leaves for THEN (2411) in 1 draw call.
 * Covers both the Stone Arcade and Merrow harbour market street; count scales via setDrawRange.
 */
function createThenPetals(maxCount = 340, petalCount = 200) {
  const rand = mulberry32(24110926);
  const positions = new Float32Array(maxCount * 3);
  const seeds = new Float32Array(maxCount * 4);
  const colors = new Float32Array(maxCount * 3);

  const palette = [
    new THREE.Color('#ffbfd6'), // sunlit blossom petal pink
    new THREE.Color('#ffe8f0'), // pale cream-pink petal
    new THREE.Color('#ffd45c'), // bright autumn gold leaf
    new THREE.Color('#f4a63b'), // warm amber leaf
    new THREE.Color('#ed6f4b'), // crisp maple coral leaf
  ];

  const minX = -26.0;
  const maxX = 18.5;
  const minY = 0.35;
  const maxY = 7.8;
  const minZ = -7.6;
  const maxZ = 7.6;

  for (let i = 0; i < maxCount; i++) {
    positions[i * 3] = minX + rand() * (maxX - minX);
    positions[i * 3 + 1] = minY + rand() * (maxY - minY);
    positions[i * 3 + 2] = minZ + rand() * (maxZ - minZ);

    seeds[i * 4] = rand() * Math.PI * 2; // phase
    seeds[i * 4 + 1] = 0.42 + rand() * 0.58; // fall/drift speed scale
    seeds[i * 4 + 2] = 0.082 + rand() * 0.068; // world size scale
    seeds[i * 4 + 3] = (rand() > 0.5 ? 1 : -1) * (1.0 + rand() * 1.5); // spin/tumble speed

    const c = palette[Math.floor(rand() * palette.length)];
    const lift = 0.92 + rand() * 0.16;
    colors[i * 3] = Math.min(1, c.r * lift);
    colors[i * 3 + 1] = Math.min(1, c.g * lift);
    colors[i * 3 + 2] = Math.min(1, c.b * lift);

    // Indices past petalCount are sunlit pollen motes (negative size flags them in the shader).
    if (i >= petalCount) {
      seeds[i * 4 + 1] *= 0.35;
      seeds[i * 4 + 2] = -(0.026 + rand() * 0.032);
      colors.set([1.35, 1.08, 0.62], i * 3);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-4, 4, 0), 34);

  const uniforms = {
    uTime: { value: 0 },
    uPixelScale: { value: 720 },
  };

  const material = new THREE.ShaderMaterial({
    name: 'SecondHandThenPetalsShader',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uPixelScale;

      varying vec3 vColor;
      varying float vAngle;
      varying float vTumble;
      varying float vAlpha;
      varying float vPollen;

      void main() {
        vec3 volMin = vec3(-26.0, 0.35, -7.6);
        vec3 volSpan = vec3(44.5, 7.45, 15.2);

        float phase = aSeed.x;
        float spd = aSeed.y;
        float t = uTime * spd;

        // Gentle late-morning coastal breeze toward +X/+Z with soft descent and sinusoidal flutter.
        vec3 pos = position;
        pos.x += t * 0.74 + sin(uTime * 0.95 + phase) * 0.54;
        pos.y -= t * 0.40;
        pos.z += t * 0.22 + cos(uTime * 0.8 + phase * 1.3) * 0.44;

        pos = volMin + mod(pos - volMin, volSpan);

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.8, -mvPosition.z);

        float heightFade = smoothstep(0.35, 1.05, pos.y) * smoothstep(7.8, 6.6, pos.y);
        float nearFade = smoothstep(0.9, 2.2, dist);
        float farFade = 1.0 - smoothstep(28.0, 42.0, dist);
        vAlpha = heightFade * nearFade * farFade * 0.92;
        vColor = aColor;
        vAngle = phase + uTime * aSeed.w;
        vTumble = phase * 1.7 + uTime * abs(aSeed.w) * 1.35;

        vPollen = step(aSeed.z, 0.0);
        if (vPollen > 0.5) vAlpha *= 0.55 + 0.45 * sin(uTime * 2.1 + phase * 5.0);
        gl_PointSize = clamp((abs(aSeed.z) * uPixelScale) / dist, mix(2.2, 1.6, vPollen), 13.5);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAngle;
      varying float vTumble;
      varying float vAlpha;
      varying float vPollen;

      void main() {
        vec2 p = gl_PointCoord - 0.5;
        if (vPollen > 0.5) {
          float g = max(0.0, 1.0 - dot(p, p) * 4.0);
          gl_FragColor = vec4(vColor, g * g * vAlpha);
          return;
        }
        float c = cos(vAngle);
        float s = sin(vAngle);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

        // 3D tumbling foreshortening so petals flutter organically in sunlight.
        float tilt = 0.42 + 0.58 * abs(cos(vTumble));
        vec2 oval = vec2(rp.x * 2.15, (rp.y / tilt) * 3.1);
        float r2 = dot(oval, oval);
        if (r2 > 1.0) discard;

        float edge = 1.0 - smoothstep(0.45, 1.0, r2);
        float glint = pow(max(0.0, sin(vTumble)), 4.0) * 0.34;
        float sheen = 0.86 + 0.24 * clamp(rp.y * 2.2 + 0.5, 0.0, 1.0) + glint;
        gl_FragColor = vec4(vColor * sheen, edge * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'merrow-L1-drifting-petals';
  points.layers.set(LAYER_THEN);
  points.frustumCulled = false;
  points.renderOrder = 5;

  return { points, geometry, material, uniforms, maxCount };
}

/**
 * Creates GPU-animated floating industrial dust motes for NOW (2650) in 1 draw call.
 * Spans Ration Corridor (-66..-20), Merrow Street (-18..18), and Scrubber Vestibule (19..25).
 */
function createNowDustMotes(maxCount = 420) {
  const rand = mulberry32(26501015);
  const positions = new Float32Array(maxCount * 3);
  const seeds = new Float32Array(maxCount * 4);
  const colors = new Float32Array(maxCount * 3);

  const sodiumSpots = [
    new THREE.Vector3(-68.6, 1.4, 2.3),  // Pod-bay wreckage fire
    new THREE.Vector3(-45.0, 6.4, 0.5),  // Ration line atrium sodium pendant
    new THREE.Vector3(-8.0, 5.4, -1.2),  // West avenue sodium overhead
    new THREE.Vector3(0.2, 3.1, 3.6),    // South checkpoint sodium lamp
  ];
  const warmCol = new THREE.Color('#ffbd6e');
  const coolCol = new THREE.Color('#92d4f0');
  const tmpPos = new THREE.Vector3();
  const tmpCol = new THREE.Color();

  const minY = 0.35;
  const maxY = 8.8;
  const minZ = -8.4;
  const maxZ = 8.4;

  for (let i = 0; i < maxCount; i++) {
    let x;
    let y;
    let z;
    const zonePick = (i * 0.618034) % 1;
    if (zonePick < 0.14) {
      // Pod-bay stasis chamber motes catching teal pod glow and firelight.
      x = -72.2 + rand() * 5.8;
      y = 0.4 + rand() * 2.7;
      z = -3.4 + rand() * 6.8;
    } else if (zonePick < 0.38) {
      // Ration line atrium volume: keep motes inside its walls.
      x = -61.6 + rand() * 32.2;
      y = 0.45 + rand() * 7.1;
      z = -19.4 + rand() * 34.8;
    } else {
      x = -17.6 + rand() * 42.4;
      y = minY + rand() * (maxY - minY);
      z = minZ + rand() * (maxZ - minZ);
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    seeds[i * 4] = rand() * Math.PI * 2;
    seeds[i * 4 + 1] = 0.32 + rand() * 0.56;
    seeds[i * 4 + 2] = 0.045 + rand() * 0.058;
    seeds[i * 4 + 3] = 0.60 + rand() * 0.40;

    tmpPos.set(x, y, z);
    let dSodium = 999;
    for (let s = 0; s < sodiumSpots.length; s++) {
      const d = tmpPos.distanceTo(sodiumSpots[s]);
      if (d < dSodium) dSodium = d;
    }
    const warmMix = THREE.MathUtils.clamp(1.0 - dSodium / 10.5, 0.0, 1.0);
    tmpCol.copy(coolCol).lerp(warmCol, warmMix * 0.92);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-12, 4.5, 0), 46);

  const uniforms = {
    uTime: { value: 0 },
    uPixelScale: { value: 720 },
  };

  const material = new THREE.ShaderMaterial({
    name: 'SecondHandNowDustShader',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uPixelScale;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float phase = aSeed.x;
        float spd = aSeed.y;
        float t = uTime * spd;

        // Local orbital drift so narrow corridor & pod-bay motes never clip through walls.
        vec3 pos = position;
        float ampXZ = position.x < -19.5 ? 0.28 : 0.64;
        float ampY = position.x < -19.5 ? 0.18 : 0.44;
        pos.x += sin(t * 0.45 + phase) * ampXZ + cos(t * 0.22 + phase * 1.9) * (ampXZ * 0.45);
        pos.y += cos(t * 0.35 + phase * 1.4) * ampY;
        pos.z += sin(t * 0.40 + phase * 0.7) * ampXZ;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.7, -mvPosition.z);

        float shimmer = 0.68 + 0.32 * sin(uTime * 1.65 + phase * 3.0);
        float nearFade = smoothstep(0.65, 1.75, dist);
        float farFade = 1.0 - smoothstep(18.0, 36.0, dist);
        vAlpha = aSeed.w * shimmer * nearFade * farFade * 0.72;
        vColor = aColor;

        gl_PointSize = clamp((aSeed.z * uPixelScale) / dist, 1.8, 10.2);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float r2 = dot(p, p) * 4.0;
        if (r2 > 1.0) discard;
        float glow = (1.0 - r2);
        glow = glow * glow;
        gl_FragColor = vec4(vColor * glow * vAlpha, glow * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'merrow-L2-dust-motes';
  points.layers.set(LAYER_NOW);
  points.frustumCulled = false;
  points.renderOrder = 5;

  return { points, geometry, material, uniforms, maxCount };
}

/**
 * Rising & wind-blown glowing fire embers for NOW (2650) in 1 GPU Points draw call (High tier only).
 * Spawns around the burning street wrecks and drifts across Merrow avenue with warm HDR spark glow.
 */
function createNowEmbers(maxCount = 260) {
  const rand = mulberry32(26509941);
  const sources = [
    { x: -11.5, y: 0.6, z: -2.6, spread: 4.5 },
    { x: -3.2, y: 0.5, z: 2.2, spread: 5.5 },
    { x: 6.4, y: 0.6, z: -1.8, spread: 6.0 },
    { x: 13.8, y: 0.5, z: 1.5, spread: 5.0 },
  ];

  const positions = new Float32Array(maxCount * 3);
  const seeds = new Float32Array(maxCount * 4);
  const colors = new Float32Array(maxCount * 3);
  const emberPalette = [
    new THREE.Color(2.4, 0.95, 0.22), // hot orange-gold spark (triggers selective HDR bloom)
    new THREE.Color(2.6, 1.35, 0.38), // incandescent yellow-orange cinder
    new THREE.Color(1.9, 0.52, 0.14), // deep crimson-orange coal
  ];

  for (let i = 0; i < maxCount; i++) {
    const src = sources[i % sources.length];
    positions[i * 3] = src.x + (rand() - 0.5) * src.spread * 2.0;
    positions[i * 3 + 1] = src.y + rand() * 0.5;
    positions[i * 3 + 2] = src.z + (rand() - 0.5) * src.spread * 1.6;

    seeds[i * 4] = rand();                      // cycle offset [0..1]
    seeds[i * 4 + 1] = 0.16 + rand() * 0.22;    // cycle speed
    seeds[i * 4 + 2] = 3.2 + rand() * 6.8;      // rise height
    seeds[i * 4 + 3] = 0.038 + rand() * 0.062;  // world spark size

    const c = emberPalette[Math.floor(rand() * emberPalette.length)];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(2, 3, 0), 32);

  const uniforms = {
    uTime: { value: 0 },
    uPixelScale: { value: 720 },
  };

  const material = new THREE.ShaderMaterial({
    name: 'SecondHandNowEmbersShader',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uPixelScale;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float phase = aSeed.x;
        float cycle = fract(phase + uTime * aSeed.y);
        float rise = cycle * aSeed.z;
        float swirl = uTime * 1.9 + phase * 18.84;

        vec3 pos = position;
        // Wind-carried upward helical drift across the wet street.
        pos.x += cycle * 3.8 + sin(swirl) * (0.45 + cycle * 0.75);
        pos.y += rise;
        pos.z += cycle * 1.1 + cos(swirl * 0.82) * (0.35 + cycle * 0.6);

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.8, -mvPosition.z);

        float env = smoothstep(0.0, 0.14, cycle) * (1.0 - smoothstep(0.58, 1.0, cycle));
        float flicker = 0.65 + 0.35 * sin(uTime * 14.0 + phase * 41.0);
        float nearFade = smoothstep(0.8, 2.0, dist);
        float farFade = 1.0 - smoothstep(22.0, 38.0, dist);
        vAlpha = env * flicker * nearFade * farFade;
        vColor = aColor * (1.45 - cycle * 0.55);

        gl_PointSize = clamp((aSeed.w * uPixelScale) / dist, 2.0, 11.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float r2 = dot(p, p) * 4.0;
        if (r2 > 1.0) discard;
        float core = exp(-r2 * 5.2);
        float halo = (1.0 - r2) * (1.0 - r2) * 0.45;
        float a = (core + halo) * vAlpha;
        gl_FragColor = vec4(vColor * a, a);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'merrow-L2-fire-embers';
  points.layers.set(LAYER_NOW);
  points.frustumCulled = false;
  points.renderOrder = 6;

  return { points, geometry, material, uniforms, maxCount };
}

/**
 * Slow-rising industrial vent steam wisps for NOW (2650) in 1 GPU Points draw call (High tier only).
 */
function createNowVentSteam() {
  const rand = mulberry32(26508812);
  const vents = [
    { pos: [-29.6, 0.35, -8.6], spread: 0.45, rise: 2.2, color: '#9ab4c2' }, // Ration line atrium intake
    { pos: [-11.8, 0.4, -5.2], spread: 0.65, rise: 3.4, color: '#a8c2d2' },   // West street vent
    { pos: [1.6, 0.4, 5.2], spread: 0.65, rise: 3.2, color: '#c4b49c' },      // Checkpoint warm steam
    { pos: [13.5, 0.45, -4.6], spread: 0.7, rise: 3.6, color: '#9ab8c8' },    // East bulkhead grate
    { pos: [21.5, 0.35, -2.5], spread: 0.6, rise: 3.0, color: '#98c4d8' },    // Scrubber vestibule vent
  ];
  const perVent = 14;
  const total = vents.length * perVent;

  const positions = new Float32Array(total * 3);
  const seeds = new Float32Array(total * 4);
  const colors = new Float32Array(total * 3);
  const col = new THREE.Color();

  let idx = 0;
  for (const v of vents) {
    col.set(v.color);
    for (let i = 0; i < perVent; i++) {
      positions[idx * 3] = v.pos[0] + (rand() - 0.5) * v.spread;
      positions[idx * 3 + 1] = v.pos[1];
      positions[idx * 3 + 2] = v.pos[2] + (rand() - 0.5) * v.spread;

      seeds[idx * 4] = rand(); // cycle offset [0..1]
      seeds[idx * 4 + 1] = 0.14 + rand() * 0.11; // rise cycles/sec
      seeds[idx * 4 + 2] = v.rise; // rise height
      seeds[idx * 4 + 3] = 0.55 + rand() * 0.55; // base world radius

      colors[idx * 3] = col.r;
      colors[idx * 3 + 1] = col.g;
      colors[idx * 3 + 2] = col.b;
      idx += 1;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-4, 2, 0), 42);

  const uniforms = {
    uTime: { value: 0 },
    uPixelScale: { value: 720 },
  };

  const material = new THREE.ShaderMaterial({
    name: 'SecondHandNowSteamShader',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uPixelScale;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;

      void main() {
        float cycle = fract(aSeed.x + uTime * aSeed.y);
        float riseH = aSeed.z;
        float sway = sin(uTime * 0.8 + aSeed.x * 12.56) * 0.35 * cycle;

        vec3 pos = position;
        pos.x += sway + cycle * 0.35;
        pos.y += cycle * riseH;
        pos.z += cos(uTime * 0.65 + aSeed.x * 9.42) * 0.28 * cycle;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(1.0, -mvPosition.z);

        float env = smoothstep(0.0, 0.22, cycle) * (1.0 - smoothstep(0.48, 1.0, cycle));
        float nearFade = smoothstep(1.2, 3.2, dist);
        float farFade = 1.0 - smoothstep(22.0, 38.0, dist);
        vAlpha = env * nearFade * farFade * 0.14;
        vColor = aColor;
        vRot = aSeed.x * 6.283185 + cycle * 1.1;

        float worldSize = aSeed.w * (0.65 + cycle * 1.35);
        gl_PointSize = clamp((worldSize * uPixelScale) / dist, 8.0, 74.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;

      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vRot);
        float s = sin(vRot);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
        float r2 = dot(rp, rp) * 4.0;
        if (r2 > 1.0) discard;
        // Soft billowy wisp lobe.
        float wisp = (1.0 - r2);
        wisp = wisp * wisp * (0.85 + 0.15 * sin(rp.x * 8.0) * cos(rp.y * 8.0));
        gl_FragColor = vec4(vColor, wisp * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'merrow-L2-vent-steam';
  points.layers.set(LAYER_NOW);
  points.frustumCulled = false;
  points.renderOrder = 4;

  return { points, geometry, material, uniforms };
}

/**
 * Merges multiple volumetric light shafts / lamp cones into a SINGLE draw call per timeline.
 * Uses view-angle grazing attenuation (soft edges with zero hard cylinder silhouettes),
 * top-to-bottom falloff, drifting ray bands and dust, plus soft light pools where a shaft lands
 * (specs with `pool`). High tier only.
 */
function createVolumetricShaftsMesh(name, layer, specs, sharedTimeUniform, flashUniform) {
  const parts = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const col = new THREE.Color();

  for (const s of specs) {
    const geom = new THREE.CylinderGeometry(s.topR, s.botR, s.length, 14, 1, true);
    const nonIdx = geom.index ? geom.toNonIndexed() : geom;
    if (nonIdx !== geom) geom.dispose();

    // Shift cylinder so top sits at origin and extends downward along -Y before orientation.
    nonIdx.translate(0, -s.length * 0.5, 0);

    dir.set(s.dir[0], s.dir[1], s.dir[2]).normalize();
    // Cylinder axis is -Y (downward); align -Y to dir -> +Y aligns to -dir.
    quat.setFromUnitVectors(up, dir.clone().negate());
    pos.set(s.origin[0], s.origin[1], s.origin[2]);
    mat4.compose(pos, quat, scale);
    nonIdx.applyMatrix4(mat4);

    col.set(s.color);
    tag(nonIdx, col, s.opacity, 0);
    parts.push(nonIdx);

    if (s.pool !== undefined) {
      // Where the axis meets the floor, stretched along the slant of the ray.
      const t = (s.origin[1] - s.pool) / -dir.y;
      const disc = new THREE.CircleGeometry(s.botR * 0.95, 20).toNonIndexed();
      disc.rotateX(-Math.PI / 2);
      const slant = Math.hypot(dir.x, dir.z);
      if (slant > 0.05) {
        const a = Math.atan2(-dir.z, dir.x);
        disc.rotateY(-a);
        disc.scale(1 / Math.max(0.6, -dir.y), 1, 1);
        disc.rotateY(a);
      }
      disc.translate(s.origin[0] + dir.x * t, s.pool + 0.035, s.origin[2] + dir.z * t);
      tag(disc, col, s.opacity, 1);
      parts.push(disc);
    }
  }

  function tag(geom, color, opacity, pool) {
    const count = geom.attributes.position.count;
    const colArr = new Float32Array(count * 3);
    const alphaArr = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      colArr.set([color.r, color.g, color.b], i * 3);
      alphaArr.set([opacity, pool], i * 2);
    }
    geom.setAttribute('aShaftColor', new THREE.BufferAttribute(colArr, 3));
    geom.setAttribute('aShaftOpacity', new THREE.BufferAttribute(alphaArr, 2));
  }

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();

  const material = new THREE.ShaderMaterial({
    name: `${name}-shader`,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedTimeUniform,
      uFlash: flashUniform,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aShaftColor;
      attribute vec2 aShaftOpacity;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vColor;
      varying float vOpacity;
      varying float vPool;

      void main() {
        vUv = uv;
        vColor = aShaftColor;
        vOpacity = aShaftOpacity.x;
        vPool = aShaftOpacity.y;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlash;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vColor;
      varying float vOpacity;
      varying float vPool;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float dist = length(cameraPosition - vWorldPos);

        vec3 lit = vColor * (1.0 + uFlash * 1.6);
        if (vPool > 0.5) {
          vec2 q = vUv * 2.0 - 1.0;
          float r2 = dot(q, q);
          float dapple = 0.82 + 0.18 * sin(vWorldPos.x * 3.1 + uTime * 0.3) * sin(vWorldPos.z * 3.7 - uTime * 0.22);
          float a = max(0.0, 1.0 - r2);
          a *= a * dapple * vOpacity * 0.85 * smoothstep(0.6, 2.2, dist);
          gl_FragColor = vec4(lit * a * 0.32, 1.0);
          return;
        }

        // Soft grazing fade so cylinder edges vanish cleanly into air.
        float ndv = abs(dot(normalize(vWorldNormal), V));
        float edgeSoft = pow(clamp(ndv, 0.0, 1.0), 1.35);

        // vUv.y = 1 at light source top, 0 at ground bottom.
        float topFade = smoothstep(1.0, 0.84, vUv.y);
        float bottomFade = smoothstep(0.0, 0.42, vUv.y);
        float axial = topFade * bottomFade * (0.45 + 0.55 * vUv.y);

        // Subtle drifting dusty striations inside the light volume.
        float bands = sin(vUv.x * 31.41593 + uTime * 0.11) * sin(vUv.x * 18.84955 - uTime * 0.07);
        float striation = 0.62 + 0.9 * max(bands, 0.0) + 0.1 * sin(vUv.y * 9.0 - uTime * 0.35);

        float nearFade = smoothstep(1.4, 3.8, dist);
        float farFade = 1.0 - smoothstep(32.0, 56.0, dist);

        float alpha = edgeSoft * axial * striation * nearFade * farFade * vOpacity;
        // Alpha stays 1: additive blending would otherwise square the shaft strength.
        gl_FragColor = vec4(lit * alpha * 0.32, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(merged, material);
  mesh.name = name;
  mesh.layers.set(layer);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 4;

  return { mesh, geometry: merged, material };
}

/**
 * Shared additive camera-facing billboard shader for lamp light cards (1 draw call per timeline).
 * Gives THEN lanterns and NOW sodium/LED fixtures crisp atmospheric glow on both High and Low
 * (even when UnrealBloomPass is disabled on mobile Low tier).
 */
function createLightCardMaterial() {
  return new THREE.ShaderMaterial({
    name: 'SecondHandLampLightCardShader',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uIntensityScale: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vDistFade;

      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(1.0);
        #endif

        vec3 centerWorld = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z);
        float cardSize = length(vec3(instanceMatrix[0].x, instanceMatrix[0].y, instanceMatrix[0].z));

        vec4 centerView = modelViewMatrix * vec4(centerWorld, 1.0);
        float dist = max(0.5, -centerView.z);
        vDistFade = smoothstep(0.9, 2.6, dist) * (1.0 - smoothstep(38.0, 62.0, dist));

        vec4 mvPos = centerView;
        mvPos.xy += position.xy * cardSize;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensityScale;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vDistFade;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;

        float core = exp(-r2 * 10.5) * 0.58;
        float halo = exp(-r2 * 2.9) * 0.42;
        float edgeMask = 1.0 - smoothstep(0.65, 1.0, r2);
        float strength = (core + halo) * edgeMask * vDistFade * uIntensityScale;
        gl_FragColor = vec4(vColor * strength, strength);
      }
    `,
  });
}

function buildLightCardInstancedMesh(name, layer, geometry, material, specs) {
  const mesh = new THREE.InstancedMesh(geometry, material, specs.length);
  mesh.name = name;
  mesh.layers.set(layer);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 6;

  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const col = new THREE.Color();

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    pos.set(s.pos[0], s.pos[1], s.pos[2]);
    scale.set(s.size, s.size, s.size);
    mat4.compose(pos, quat, scale);
    mesh.setMatrixAt(i, mat4);

    col.set(s.color).multiplyScalar(s.intensity);
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Builds lightweight per-timeline atmosphere elements:
 * - THEN (2411): drifting blossom petals & autumn leaves (1 Points) + warm lamp light cards (1 InstancedMesh)
 *   + golden coastal sun shafts (1 merged Mesh on High)
 * - NOW (2650): floating industrial dust motes (1 Points) + sodium/LED/beacon light cards (1 InstancedMesh)
 *   + dusty volumetric light cones (1 merged Mesh on High) + vent steam wisps (1 Points on High)
 */
export function createAtmosphere({ scene, settings }) {
  const group = new THREE.Group();
  group.name = 'merrow-atmosphere';

  const sharedTimeUniform = { value: 0 };
  const thenPetals = createThenPetals();
  const nowDust = createNowDustMotes();
  const nowEmbers = createNowEmbers();
  const nowSteam = createNowVentSteam();

  const cardGeom = new THREE.PlaneGeometry(1, 1);
  const cardMat = createLightCardMaterial();

  // THEN (2411) warm lantern, stone arcade, canopy, and harbour lighthouse light cards.
  const thenCardSpecs = [
    { pos: [-22.2, 2.72, 5.67], size: 0.95, color: '#ffd478', intensity: 0.24 },
    { pos: [-22.2, 2.72, -5.67], size: 0.95, color: '#ffd478', intensity: 0.24 },
    { pos: [-19.4, 4.21, 0.0], size: 1.15, color: '#ffd680', intensity: 0.24 },
    { pos: [-9.5, 3.94, -5.8], size: 1.05, color: '#ffd478', intensity: 0.22 },
    { pos: [8.5, 3.94, -5.8], size: 1.05, color: '#ffd478', intensity: 0.22 },
    { pos: [12.0, 3.94, -2.5], size: 1.15, color: '#ffd072', intensity: 0.24 },
    { pos: [-9.5, 2.85, -7.8], size: 0.95, color: '#ffcc68', intensity: 0.22 },
    { pos: [8.5, 2.85, -7.8], size: 0.95, color: '#ffcc68', intensity: 0.22 },
    { pos: [0.0, 3.12, 4.35], size: 0.72, color: '#ffda88', intensity: 0.12 },
    { pos: [67.2, 9.85, -24.0], size: 4.6, color: '#ffe4a2', intensity: 0.44 },
  ];

  // NOW (2650) sodium pool, Authority LED, and bulkhead beacon light cards across all sections.
  const nowCardSpecs = [
    // Ration Corridor fixtures
    { pos: [-56.0, 5.9, 3.0], size: 2.0, color: '#8ee0ff', intensity: 0.56 },
    { pos: [-45.0, 6.45, 0.5], size: 2.65, color: '#ff9028', intensity: 0.76 },
    { pos: [-29.2, 3.1, 0.0], size: 2.2, color: '#ff9028', intensity: 0.6 },
    { pos: [-22.6, 3.0, 0.0], size: 1.95, color: '#8adfff', intensity: 0.54 },
    { pos: [-20.84, 2.84, 0.0], size: 1.55, color: '#ff2e28', intensity: 0.72 },
    // Merrow avenue & checkpoint fixtures
    { pos: [-8.0, 5.42, -1.2], size: 3.5, color: '#ff8e24', intensity: 0.76 },
    { pos: [3.82, 3.31, -3.2], size: 2.9, color: '#8ce2ff', intensity: 0.62 },
    { pos: [0.2, 3.1, 3.6], size: 3.1, color: '#ff9028', intensity: 0.72 },
    { pos: [16.95, 5.42, 0.4], size: 4.0, color: '#8ae0ff', intensity: 0.66 },
    { pos: [-13.5, 4.38, 8.78], size: 2.35, color: '#ff9432', intensity: 0.58 },
    { pos: [-4.5, 4.38, 8.78], size: 2.35, color: '#ff9432', intensity: 0.58 },
    { pos: [6.0, 4.38, 8.78], size: 2.35, color: '#ff9432', intensity: 0.58 },
    { pos: [14.0, 4.38, 8.78], size: 2.35, color: '#ff9432', intensity: 0.58 },
    // Scrubber vestibule cold LED
    { pos: [21.8, 4.18, 0.4], size: 2.85, color: '#86deff', intensity: 0.58 },
  ];

  const thenLightCards = buildLightCardInstancedMesh(
    'merrow-L1-lamp-light-cards',
    LAYER_THEN,
    cardGeom,
    cardMat,
    thenCardSpecs
  );
  const nowLightCards = buildLightCardInstancedMesh(
    'merrow-L2-lamp-light-cards',
    LAYER_NOW,
    cardGeom,
    cardMat,
    nowCardSpecs
  );

  // Volumetric sun shafts slanting along THEN's late-morning sun direction (1 draw call, High only).
  const sunShaftDir = [0.47, -0.78, 0.41];
  const thenShafts = createVolumetricShaftsMesh(
    'merrow-L1-sun-shafts',
    LAYER_THEN,
    [
      // Golden shafts filtering through Stone Arcade pergola onto cobbles
      { origin: [-23.4, 5.6, -2.4], dir: sunShaftDir, topR: 0.55, botR: 1.65, length: 7.2, color: '#ffe29c', opacity: 0.315, pool: 0 },
      { origin: [-19.4, 5.8, -2.2], dir: sunShaftDir, topR: 0.65, botR: 1.85, length: 7.4, color: '#ffe4a2', opacity: 0.302, pool: 0 },
      // Broad harbour sunbeams slanting across Merrow Market Street
      { origin: [-11.5, 9.4, -4.8], dir: sunShaftDir, topR: 1.45, botR: 3.3, length: 12.2, color: '#ffe8a6', opacity: 0.254, pool: 0 },
      { origin: [-2.2, 9.6, -4.5], dir: sunShaftDir, topR: 1.6, botR: 3.6, length: 12.5, color: '#ffe8aa', opacity: 0.242, pool: 0 },
      { origin: [7.8, 9.2, -4.4], dir: sunShaftDir, topR: 1.5, botR: 3.4, length: 12.0, color: '#ffe6a2', opacity: 0.254, pool: 0 },
      { origin: [14.4, 8.6, -3.2], dir: sunShaftDir, topR: 1.4, botR: 3.1, length: 11.0, color: '#ffe8b0', opacity: 0.229, pool: 0 },
      // Thin crepuscular rays between the canopy bunting and rooflines.
      ...[[-7.2, -2.0], [-4.9, 1.6], [1.4, -1.2], [4.6, 2.2], [10.2, -0.6], [-14.2, 0.8]].map(([x, z], i) => ({
        origin: [x, 9.0 + (i % 3) * 0.5, z - 2.6], dir: sunShaftDir, topR: 0.14, botR: 0.55 + (i % 2) * 0.3,
        length: 11.6, color: '#ffdf94', opacity: 0.143, pool: 0,
      })),
    ],
    sharedTimeUniform,
    { value: 0 }
  );

  // Dusty volumetric light cones under NOW sodium, Authority LEDs, storm rifts & pod-bay overhead (1 draw call, High only).
  const nowShafts = createVolumetricShaftsMesh(
    'merrow-L2-lamp-cones',
    LAYER_NOW,
    [
      // Pod-bay overhead strip & doorway light cones
      { origin: [-69.1, 3.05, 0.0], dir: [0.06, -1, 0], topR: 0.42, botR: 1.75, length: 3.0, color: '#78d8ee', opacity: 0.156, pool: 0 },
      { origin: [-66.2, 2.95, 0.0], dir: [-0.25, -0.96, 0], topR: 0.36, botR: 1.55, length: 2.95, color: '#8ad4f4', opacity: 0.144, pool: 0 },
      // Ration line atrium pendants, exit lamp and vestibule LED cones
      { origin: [-56.0, 5.9, 3.0], dir: [0, -1, 0], topR: 0.42, botR: 2.6, length: 5.85, color: '#82d6ff', opacity: 0.175, pool: 0 },
      { origin: [-45.0, 6.4, 0.5], dir: [0, -1, 0], topR: 0.55, botR: 2.8, length: 6.35, color: '#ff9024', opacity: 0.12, pool: 0 },
      { origin: [-29.5, 3.0, 0.0], dir: [0, -1, 0], topR: 0.4, botR: 1.6, length: 2.95, color: '#ff9024', opacity: 0.2, pool: 0 },
      { origin: [-22.6, 3.0, 0.0], dir: [0, -1, 0], topR: 0.38, botR: 1.7, length: 2.95, color: '#82d6ff', opacity: 0.175, pool: 0 },
      // Merrow avenue sodium pools & cold LED pools
      { origin: [-8.0, 5.42, -1.2], dir: [0, -1, 0], topR: 0.6, botR: 3.5, length: 5.35, color: '#ff8e24', opacity: 0.231, pool: 0 },
      { origin: [3.82, 3.31, -3.2], dir: [0, -1, 0], topR: 0.48, botR: 2.4, length: 3.25, color: '#82d8ff', opacity: 0.181, pool: 0 },
      { origin: [0.2, 3.1, 3.6], dir: [0, -1, 0], topR: 0.46, botR: 2.5, length: 3.05, color: '#ff9228', opacity: 0.219, pool: 0 },
      { origin: [16.95, 5.42, 0.4], dir: [0, -1, 0], topR: 0.65, botR: 3.6, length: 5.35, color: '#80d4ff', opacity: 0.200, pool: 0 },
      // Slanted icy-blue storm-sky shafts pouring down through broken lid ceiling rifts
      { origin: [-10.0, 12.8, -1.6], dir: [0.22, -0.96, 0.16], topR: 1.1, botR: 3.4, length: 11.8, color: '#70b4dc', opacity: 0.360, pool: 0 },
      { origin: [2.2, 12.8, 0.5], dir: [0.22, -0.96, 0.16], topR: 1.25, botR: 3.8, length: 11.8, color: '#6cb0da', opacity: 0.347, pool: 0 },
      { origin: [12.5, 12.6, -1.0], dir: [0.22, -0.96, 0.16], topR: 1.15, botR: 3.5, length: 11.5, color: '#72b6de', opacity: 0.347, pool: 0 },
      // Scrubber vestibule cold LED shaft
      { origin: [21.8, 4.18, 0.4], dir: [0, -1, 0], topR: 0.58, botR: 2.7, length: 4.1, color: '#80d8ff', opacity: 0.188, pool: 0 },
      // Bright rays inside each roof rift shaft.
      ...[[-7.0, 1.0], [6.0, 4.4], [12.6, -2.6]].flatMap(([x, z]) =>
        [[-0.9, -0.5], [0.7, 0.3], [0.1, 1.0]].map(([dx, dz], i) => ({
          origin: [x + dx, 13.6, z + dz], dir: [0.2 + i * 0.02, -0.96, 0.12], topR: 0.1, botR: 0.5 + i * 0.16,
          length: 13.8, color: '#9fd2f4', opacity: 0.420, pool: 0,
        }))
      ),
      // Storm light and fire glow raking in through the two barred atrium windows.
      { origin: [-49.0, 5.35, 15.95], dir: [0.2, -0.72, -0.66], topR: 0.42, botR: 1.5, length: 5.6, color: '#ffa050', opacity: 0.4, pool: 0 },
      { origin: [-52.0, 5.75, -19.95], dir: [0.2, -0.5, 0.85], topR: 0.42, botR: 1.1, length: 3.4, color: '#8cc8ff', opacity: 0.4, pool: 0 },
      // Atrium ceiling rifts.
      { origin: [-50.0, 7.95, 4.0], dir: [0.06, -1, 0.03], topR: 0.72, botR: 1.45, length: 7.9, color: '#90c8f0', opacity: 0.24, pool: 0 },
      { origin: [-38.0, 7.95, -4.0], dir: [0.06, -1, 0.03], topR: 0.68, botR: 1.4, length: 7.9, color: '#90c8f0', opacity: 0.22, pool: 0 },
    ],
    sharedTimeUniform,
    stormFlash
  );

  group.add(
    thenPetals.points,
    nowDust.points,
    nowEmbers.points,
    nowSteam.points,
    thenLightCards,
    nowLightCards,
    thenShafts.mesh,
    nowShafts.mesh
  );
  scene.add(group);

  let currentIsLow = false;
  let sealedView = false;

  function syncAtmosphereVisibility() {
    thenPetals.points.visible = !sealedView;
    nowDust.points.visible = true;
    nowEmbers.points.visible = !currentIsLow && !sealedView;
    thenShafts.mesh.visible = !currentIsLow && !sealedView;
    // Keep dusty light cones active on High even in pod-bay/corridor (1 draw call); drop on Low.
    nowShafts.mesh.visible = !currentIsLow;
    nowSteam.points.visible = !currentIsLow && !sealedView;
    thenLightCards.visible = !sealedView;
    nowLightCards.visible = !sealedView;
  }

  function applyQuality(tier) {
    currentIsLow = tier === QUALITY_TIERS.LOW;
    thenPetals.geometry.setDrawRange(0, currentIsLow ? 56 : thenPetals.maxCount);
    nowDust.geometry.setDrawRange(0, currentIsLow ? 64 : nowDust.maxCount);
    // Volumetric light shafts, glowing embers, and vent steam run on High tier only so mobile Low stays fast.
    syncAtmosphereVisibility();
    // Slightly boost light cards on Low where UnrealBloomPass is off so lamps keep crisp halos.
    cardMat.uniforms.uIntensityScale.value = currentIsLow ? 1.18 : 0.96;
  }

  function setSealedView(sealed) {
    const next = Boolean(sealed);
    if (next === sealedView) return;
    sealedView = next;
    syncAtmosphereVisibility();
  }

  function resize(height, pixelRatio = 1) {
    const scale = Math.max(240, height * pixelRatio);
    thenPetals.uniforms.uPixelScale.value = scale;
    nowDust.uniforms.uPixelScale.value = scale;
    nowEmbers.uniforms.uPixelScale.value = scale;
    nowSteam.uniforms.uPixelScale.value = scale;
  }

  function tick(dt) {
    if (dt <= 0) return;
    sharedTimeUniform.value += dt;
    thenPetals.uniforms.uTime.value = sharedTimeUniform.value;
    nowDust.uniforms.uTime.value = sharedTimeUniform.value;
    nowEmbers.uniforms.uTime.value = sharedTimeUniform.value;
    nowSteam.uniforms.uTime.value = sharedTimeUniform.value;
  }

  function dispose() {
    thenPetals.geometry.dispose();
    thenPetals.material.dispose();
    nowDust.geometry.dispose();
    nowDust.material.dispose();
    nowEmbers.geometry.dispose();
    nowEmbers.material.dispose();
    nowSteam.geometry.dispose();
    nowSteam.material.dispose();
    thenShafts.geometry.dispose();
    thenShafts.material.dispose();
    nowShafts.geometry.dispose();
    nowShafts.material.dispose();
    cardGeom.dispose();
    cardMat.dispose();
    scene.remove(group);
  }

  applyQuality(settings?.quality ?? QUALITY_TIERS.HIGH);
  resize(window.innerHeight || 720, Math.min(window.devicePixelRatio || 1, settings?.getMaxPixelRatio?.() ?? 1));

  return {
    group,
    thenPetals: thenPetals.points,
    nowDust: nowDust.points,
    nowEmbers: nowEmbers.points,
    nowSteam: nowSteam.points,
    thenLightCards,
    nowLightCards,
    thenShafts: thenShafts.mesh,
    nowShafts: nowShafts.mesh,
    setQuality: applyQuality,
    setSealedView,
    resize,
    tick,
    getStats() {
      return {
        thenPetalCount: currentIsLow ? 56 : thenPetals.maxCount,
        nowDustCount: currentIsLow ? 64 : nowDust.maxCount,
        nowEmberCount: currentIsLow ? 0 : nowEmbers.maxCount,
        thenLightCards: thenCardSpecs.length,
        nowLightCards: nowCardSpecs.length,
        volumetricsEnabled: !currentIsLow,
      };
    },
    dispose,
  };
}
