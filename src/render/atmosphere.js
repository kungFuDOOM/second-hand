import * as THREE from 'three';
import { QUALITY_TIERS } from '../core/settings.js';
import { LAYER_NOW, LAYER_THEN } from '../world/levelMerrow.js';

/**
 * Deterministic PRNG so drifting petals and dust motes start in identical repeatable layouts.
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
 * Zero CPU per-frame vertex updates; count scales via setDrawRange on Low quality.
 */
function createThenPetals(maxCount = 96) {
  const rand = mulberry32(24110926);
  const positions = new Float32Array(maxCount * 3);
  const seeds = new Float32Array(maxCount * 4);
  const colors = new Float32Array(maxCount * 3);

  // Palette blends sunlit blossom petals with warm coastal autumn leaves.
  const palette = [
    new THREE.Color('#ffbfd6'), // sunlit blossom petal pink
    new THREE.Color('#ffe4ee'), // pale cream-pink petal
    new THREE.Color('#ffd35c'), // bright autumn gold leaf
    new THREE.Color('#f4a63b'), // warm amber leaf
    new THREE.Color('#ed6f4b'), // crisp maple coral leaf
  ];

  const minX = -17.5;
  const maxX = 17.5;
  const minY = 0.35;
  const maxY = 7.6;
  const minZ = -7.2;
  const maxZ = 7.2;

  for (let i = 0; i < maxCount; i++) {
    positions[i * 3] = minX + rand() * (maxX - minX);
    positions[i * 3 + 1] = minY + rand() * (maxY - minY);
    positions[i * 3 + 2] = minZ + rand() * (maxZ - minZ);

    seeds[i * 4] = rand() * Math.PI * 2; // phase
    seeds[i * 4 + 1] = 0.45 + rand() * 0.55; // fall/drift speed scale
    seeds[i * 4 + 2] = 0.085 + rand() * 0.065; // world size scale
    seeds[i * 4 + 3] = (rand() > 0.5 ? 1 : -1) * (0.9 + rand() * 1.4); // spin speed

    const c = palette[Math.floor(rand() * palette.length)];
    const lift = 0.92 + rand() * 0.14;
    colors[i * 3] = Math.min(1, c.r * lift);
    colors[i * 3 + 1] = Math.min(1, c.g * lift);
    colors[i * 3 + 2] = Math.min(1, c.b * lift);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 26);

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
      varying float vAlpha;

      void main() {
        vec3 volMin = vec3(-17.5, 0.35, -7.2);
        vec3 volSpan = vec3(35.0, 7.25, 14.4);

        float phase = aSeed.x;
        float spd = aSeed.y;
        float t = uTime * spd;

        // Gentle late-morning harbour breeze toward +X/+Z with soft descent and sinusoidal flutter.
        vec3 pos = position;
        pos.x += t * 0.72 + sin(uTime * 0.95 + phase) * 0.52;
        pos.y -= t * 0.42;
        pos.z += t * 0.22 + cos(uTime * 0.8 + phase * 1.3) * 0.42;

        // Smooth wrap inside the Merrow street volume.
        pos = volMin + mod(pos - volMin, volSpan);

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.8, -mvPosition.z);

        // Soft fade near ground, ceiling, and very close to camera.
        float heightFade = smoothstep(0.35, 1.05, pos.y) * smoothstep(7.6, 6.5, pos.y);
        float nearFade = smoothstep(0.9, 2.2, dist);
        float farFade = 1.0 - smoothstep(26.0, 38.0, dist);
        vAlpha = heightFade * nearFade * farFade * 0.9;
        vColor = aColor;
        vAngle = phase + uTime * aSeed.w;

        gl_PointSize = clamp((aSeed.z * uPixelScale) / dist, 2.2, 13.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAngle;
      varying float vAlpha;

      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vAngle);
        float s = sin(vAngle);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

        // Tapered oval petal/leaf silhouette.
        vec2 oval = vec2(rp.x * 2.1, rp.y * 3.15);
        float r2 = dot(oval, oval);
        if (r2 > 1.0) discard;

        float edge = 1.0 - smoothstep(0.45, 1.0, r2);
        // Subtle sunlit sheen toward one edge of the petal.
        float sheen = 0.86 + 0.24 * clamp(rp.y * 2.2 + 0.5, 0.0, 1.0);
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
 * Motes near sodium fixtures catch warm amber; others pick up cool Authority LED haze.
 */
function createNowDustMotes(maxCount = 110) {
  const rand = mulberry32(26501015);
  const positions = new Float32Array(maxCount * 3);
  const seeds = new Float32Array(maxCount * 4);
  const colors = new Float32Array(maxCount * 3);

  const sodiumA = new THREE.Vector3(-8.0, 5.4, -1.2);
  const sodiumB = new THREE.Vector3(0.2, 3.1, 3.6);
  const warmCol = new THREE.Color('#ffbe78');
  const coolCol = new THREE.Color('#a6cfe6');
  const tmpPos = new THREE.Vector3();
  const tmpCol = new THREE.Color();

  const minX = -17.0;
  const maxX = 17.0;
  const minY = 0.45;
  const maxY = 9.0;
  const minZ = -8.4;
  const maxZ = 8.4;

  for (let i = 0; i < maxCount; i++) {
    const x = minX + rand() * (maxX - minX);
    const y = minY + rand() * (maxY - minY);
    const z = minZ + rand() * (maxZ - minZ);
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    seeds[i * 4] = rand() * Math.PI * 2;
    seeds[i * 4 + 1] = 0.35 + rand() * 0.55;
    seeds[i * 4 + 2] = 0.042 + rand() * 0.045;
    seeds[i * 4 + 3] = 0.55 + rand() * 0.45;

    tmpPos.set(x, y, z);
    const dSodium = Math.min(tmpPos.distanceTo(sodiumA), tmpPos.distanceTo(sodiumB));
    const warmMix = THREE.MathUtils.clamp(1.0 - dSodium / 11.5, 0.0, 1.0);
    tmpCol.copy(coolCol).lerp(warmCol, warmMix * 0.85);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4.5, 0), 26);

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
        vec3 volMin = vec3(-17.0, 0.45, -8.4);
        vec3 volSpan = vec3(34.0, 8.55, 16.8);

        float phase = aSeed.x;
        float spd = aSeed.y;
        float t = uTime * spd;

        // Slow stagnant scrubber-air drift.
        vec3 pos = position;
        pos.x += sin(t * 0.45 + phase) * 0.55 + t * 0.08;
        pos.y += cos(t * 0.35 + phase * 1.4) * 0.35 + t * 0.05;
        pos.z += sin(t * 0.40 + phase * 0.7) * 0.55;
        pos = volMin + mod(pos - volMin, volSpan);

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.8, -mvPosition.z);

        float shimmer = 0.72 + 0.28 * sin(uTime * 1.4 + phase * 3.0);
        float nearFade = smoothstep(0.8, 2.0, dist);
        float farFade = 1.0 - smoothstep(18.0, 32.0, dist);
        vAlpha = aSeed.w * shimmer * nearFade * farFade * 0.36;
        vColor = aColor;

        gl_PointSize = clamp((aSeed.z * uPixelScale) / dist, 1.6, 8.5);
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

        // Extract world translation and uniform size from instanceMatrix.
        vec3 centerWorld = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z);
        float cardSize = length(vec3(instanceMatrix[0].x, instanceMatrix[0].y, instanceMatrix[0].z));

        vec4 centerView = modelViewMatrix * vec4(centerWorld, 1.0);
        float dist = max(0.5, -centerView.z);
        // Gently fade out if camera gets very close to a bulb, and softly attenuate at far range.
        vDistFade = smoothstep(0.9, 2.6, dist) * (1.0 - smoothstep(34.0, 54.0, dist));

        // Expand quad directly in view space so it always faces the camera cleanly.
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

        // Soft two-lobe radial falloff: crisp inner bulb core + wide gentle atmospheric halo.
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

    // Encode per-lamp color * intensity into HDR-safe instanceColor.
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
 * - THEN (2411): drifting blossom petals & autumn leaves (1 Points draw call) + warm lamp light cards (1 InstancedMesh)
 * - NOW (2650): floating industrial dust motes (1 Points draw call) + sodium/LED light cards (1 InstancedMesh)
 */
export function createAtmosphere({ scene, settings }) {
  const group = new THREE.Group();
  group.name = 'merrow-atmosphere';

  const thenPetals = createThenPetals(96);
  const nowDust = createNowDustMotes(110);

  const cardGeom = new THREE.PlaneGeometry(1, 1);
  const cardMat = createLightCardMaterial();

  // THEN (2411) warm lantern & canopy light cards matched to levelMerrow lamp positions.
  // Sized cleanly to the lamp globes so they add warm lantern glow without washing out signage.
  const thenCardSpecs = [
    { pos: [-9.5, 3.94, -5.8], size: 1.05, color: '#ffd478', intensity: 0.22 },
    { pos: [8.5, 3.94, -5.8], size: 1.05, color: '#ffd478', intensity: 0.22 },
    { pos: [12.0, 3.94, -2.5], size: 1.15, color: '#ffd072', intensity: 0.24 },
    { pos: [-9.5, 2.85, -7.8], size: 0.95, color: '#ffcc68', intensity: 0.22 },
    { pos: [8.5, 2.85, -7.8], size: 0.95, color: '#ffcc68', intensity: 0.22 },
    { pos: [0.0, 3.12, 4.35], size: 0.72, color: '#ffda88', intensity: 0.12 },
  ];

  // NOW (2650) sodium pool & cold Authority LED light cards matched to levelMerrow fixtures.
  const nowCardSpecs = [
    { pos: [-8.0, 5.42, -1.2], size: 3.1, color: '#ff9b3d', intensity: 0.56 },
    { pos: [3.82, 3.31, -3.2], size: 2.6, color: '#a8e4ff', intensity: 0.44 },
    { pos: [0.2, 3.1, 3.6], size: 2.7, color: '#ff9b3d', intensity: 0.52 },
    { pos: [16.95, 5.42, 0.4], size: 3.6, color: '#a6e3ff', intensity: 0.48 },
    { pos: [-13.5, 4.38, 8.78], size: 2.1, color: '#ff9e44', intensity: 0.44 },
    { pos: [-4.5, 4.38, 8.78], size: 2.1, color: '#ff9e44', intensity: 0.44 },
    { pos: [6.0, 4.38, 8.78], size: 2.1, color: '#ff9e44', intensity: 0.44 },
    { pos: [14.0, 4.38, 8.78], size: 2.1, color: '#ff9e44', intensity: 0.44 },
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

  group.add(thenPetals.points, nowDust.points, thenLightCards, nowLightCards);
  scene.add(group);

  let currentIsLow = false;

  function applyQuality(tier) {
    currentIsLow = tier === QUALITY_TIERS.LOW;
    thenPetals.geometry.setDrawRange(0, currentIsLow ? 48 : thenPetals.maxCount);
    nowDust.geometry.setDrawRange(0, currentIsLow ? 52 : nowDust.maxCount);
    // Slightly boost light cards on Low where UnrealBloomPass is off so lamps keep crisp halos.
    cardMat.uniforms.uIntensityScale.value = currentIsLow ? 1.18 : 0.92;
  }

  function resize(height, pixelRatio = 1) {
    const scale = Math.max(240, height * pixelRatio);
    thenPetals.uniforms.uPixelScale.value = scale;
    nowDust.uniforms.uPixelScale.value = scale;
  }

  function tick(dt) {
    if (dt <= 0) return;
    thenPetals.uniforms.uTime.value += dt;
    nowDust.uniforms.uTime.value += dt;
  }

  function dispose() {
    thenPetals.geometry.dispose();
    thenPetals.material.dispose();
    nowDust.geometry.dispose();
    nowDust.material.dispose();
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
    thenLightCards,
    nowLightCards,
    setQuality: applyQuality,
    resize,
    tick,
    getStats() {
      return {
        thenPetalCount: currentIsLow ? 48 : thenPetals.maxCount,
        nowDustCount: currentIsLow ? 52 : nowDust.maxCount,
        thenLightCards: thenCardSpecs.length,
        nowLightCards: nowCardSpecs.length,
      };
    },
    dispose,
  };
}
