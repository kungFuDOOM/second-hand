import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUALITY_TIERS } from '../core/settings.js';
import { LAYER_NOW, LAYER_THEN } from '../world/levelMerrow.js';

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
function createThenPetals(maxCount = 148) {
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

        gl_PointSize = clamp((aSeed.z * uPixelScale) / dist, 2.2, 13.5);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAngle;
      varying float vTumble;
      varying float vAlpha;

      void main() {
        vec2 p = gl_PointCoord - 0.5;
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
 * Spans Ration Corridor (-45.5..-20), Merrow Street (-18..18), and Scrubber Vestibule (19..25).
 */
function createNowDustMotes(maxCount = 190) {
  const rand = mulberry32(26501015);
  const positions = new Float32Array(maxCount * 3);
  const seeds = new Float32Array(maxCount * 4);
  const colors = new Float32Array(maxCount * 3);

  const sodiumSpots = [
    new THREE.Vector3(-29.6, 2.72, 0.0), // Ration corridor sodium junction
    new THREE.Vector3(-8.0, 5.4, -1.2),  // West avenue sodium overhead
    new THREE.Vector3(0.2, 3.1, 3.6),    // South checkpoint sodium lamp
  ];
  const warmCol = new THREE.Color('#ffba6e');
  const coolCol = new THREE.Color('#9ecce6');
  const tmpPos = new THREE.Vector3();
  const tmpCol = new THREE.Color();

  const minY = 0.4;
  const maxY = 8.8;
  const minZ = -8.4;
  const maxZ = 8.4;

  for (let i = 0; i < maxCount; i++) {
    let x;
    let y;
    let z;
    if (i < maxCount * 0.28) {
      // Narrow Ration Corridor volume: keep motes inside corridor bounds.
      x = -45.2 + rand() * 24.4;
      y = 0.45 + rand() * 2.45;
      z = -1.85 + rand() * 3.7;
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
    seeds[i * 4 + 2] = 0.04 + rand() * 0.048;
    seeds[i * 4 + 3] = 0.55 + rand() * 0.45;

    tmpPos.set(x, y, z);
    let dSodium = 999;
    for (let s = 0; s < sodiumSpots.length; s++) {
      const d = tmpPos.distanceTo(sodiumSpots[s]);
      if (d < dSodium) dSodium = d;
    }
    const warmMix = THREE.MathUtils.clamp(1.0 - dSodium / 10.5, 0.0, 1.0);
    tmpCol.copy(coolCol).lerp(warmCol, warmMix * 0.88);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(-10, 4.5, 0), 42);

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

        // Local orbital drift so narrow corridor motes never clip through walls.
        vec3 pos = position;
        float ampXZ = position.x < -19.5 ? 0.28 : 0.62;
        float ampY = position.x < -19.5 ? 0.18 : 0.42;
        pos.x += sin(t * 0.45 + phase) * ampXZ + cos(t * 0.22 + phase * 1.9) * (ampXZ * 0.45);
        pos.y += cos(t * 0.35 + phase * 1.4) * ampY;
        pos.z += sin(t * 0.40 + phase * 0.7) * ampXZ;

        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.8, -mvPosition.z);

        float shimmer = 0.70 + 0.30 * sin(uTime * 1.55 + phase * 3.0);
        float nearFade = smoothstep(0.75, 1.9, dist);
        float farFade = 1.0 - smoothstep(18.0, 34.0, dist);
        vAlpha = aSeed.w * shimmer * nearFade * farFade * 0.38;
        vColor = aColor;

        gl_PointSize = clamp((aSeed.z * uPixelScale) / dist, 1.6, 8.8);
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
 * Slow-rising industrial vent steam wisps for NOW (2650) in 1 GPU Points draw call (High tier only).
 */
function createNowVentSteam() {
  const rand = mulberry32(26508812);
  const vents = [
    { pos: [-29.6, 0.35, -1.72], spread: 0.45, rise: 2.2, color: '#9ab4c2' }, // Ration corridor intake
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
 * top-to-bottom falloff, and gentle drifting dust striations (High tier only).
 */
function createVolumetricShaftsMesh(name, layer, specs, sharedTimeUniform) {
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
    const count = nonIdx.attributes.position.count;
    const colArr = new Float32Array(count * 3);
    const alphaArr = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      colArr[i * 3] = col.r;
      colArr[i * 3 + 1] = col.g;
      colArr[i * 3 + 2] = col.b;
      alphaArr[i] = s.opacity;
    }
    nonIdx.setAttribute('aShaftColor', new THREE.BufferAttribute(colArr, 3));
    nonIdx.setAttribute('aShaftOpacity', new THREE.BufferAttribute(alphaArr, 1));
    parts.push(nonIdx);
  }

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();

  const material = new THREE.ShaderMaterial({
    name: `${name}-shader`,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: sharedTimeUniform,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aShaftColor;
      attribute float aShaftOpacity;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vColor;
      varying float vOpacity;

      void main() {
        vUv = uv;
        vColor = aShaftColor;
        vOpacity = aShaftOpacity;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vColor;
      varying float vOpacity;

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        float dist = length(cameraPosition - vWorldPos);

        // Soft grazing fade so cylinder edges vanish cleanly into air.
        float ndv = abs(dot(normalize(vWorldNormal), V));
        float edgeSoft = pow(clamp(ndv, 0.0, 1.0), 1.75);

        // vUv.y = 1 at light source top, 0 at ground bottom.
        float topFade = smoothstep(1.0, 0.84, vUv.y);
        float bottomFade = smoothstep(0.0, 0.42, vUv.y);
        float axial = topFade * bottomFade * (0.45 + 0.55 * vUv.y);

        // Subtle drifting dusty striations inside the light volume.
        float striation = 0.84 + 0.16 * sin(vUv.x * 18.84955 + uTime * 0.25) * sin(vUv.y * 9.0 - uTime * 0.35);

        float nearFade = smoothstep(1.4, 3.8, dist);
        float farFade = 1.0 - smoothstep(32.0, 56.0, dist);

        float alpha = edgeSoft * axial * striation * nearFade * farFade * vOpacity;
        gl_FragColor = vec4(vColor * alpha, alpha);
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
  const thenPetals = createThenPetals(148);
  const nowDust = createNowDustMotes(190);
  const nowSteam = createNowVentSteam();

  const cardGeom = new THREE.PlaneGeometry(1, 1);
  const cardMat = createLightCardMaterial();

  // THEN (2411) warm lantern, stone arcade, canopy, and harbour lighthouse light cards.
  const thenCardSpecs = [
    { pos: [-22.2, 4.21, 0.0], size: 1.15, color: '#ffd478', intensity: 0.24 },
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
    { pos: [-42.2, 3.0, 0.0], size: 1.85, color: '#9ee2ff', intensity: 0.42 },
    { pos: [-35.8, 3.0, 0.0], size: 1.8, color: '#9ee2ff', intensity: 0.38 },
    { pos: [-29.6, 2.9, 0.0], size: 2.35, color: '#ff9638', intensity: 0.58 },
    { pos: [-24.6, 3.0, 0.0], size: 1.8, color: '#9adfff', intensity: 0.40 },
    { pos: [-20.84, 2.84, 0.0], size: 1.35, color: '#ff3832', intensity: 0.52 },
    // Merrow avenue & checkpoint fixtures
    { pos: [-8.0, 5.42, -1.2], size: 3.2, color: '#ff9432', intensity: 0.58 },
    { pos: [3.82, 3.31, -3.2], size: 2.7, color: '#9ce2ff', intensity: 0.46 },
    { pos: [0.2, 3.1, 3.6], size: 2.8, color: '#ff9432', intensity: 0.54 },
    { pos: [16.95, 5.42, 0.4], size: 3.7, color: '#9ce0ff', intensity: 0.50 },
    { pos: [-13.5, 4.38, 8.78], size: 2.1, color: '#ff9a3e', intensity: 0.44 },
    { pos: [-4.5, 4.38, 8.78], size: 2.1, color: '#ff9a3e', intensity: 0.44 },
    { pos: [6.0, 4.38, 8.78], size: 2.1, color: '#ff9a3e', intensity: 0.44 },
    { pos: [14.0, 4.38, 8.78], size: 2.1, color: '#ff9a3e', intensity: 0.44 },
    // Scrubber vestibule cold LED
    { pos: [21.8, 4.18, 0.4], size: 2.6, color: '#96deff', intensity: 0.44 },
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
      { origin: [-23.4, 5.6, -2.4], dir: sunShaftDir, topR: 0.55, botR: 1.55, length: 7.2, color: '#ffe4a8', opacity: 0.085 },
      { origin: [-19.4, 5.8, -2.2], dir: sunShaftDir, topR: 0.65, botR: 1.75, length: 7.4, color: '#ffe6ad', opacity: 0.082 },
      // Broad harbour sunbeams slanting across Merrow Market Street
      { origin: [-11.5, 9.4, -4.8], dir: sunShaftDir, topR: 1.35, botR: 3.1, length: 12.2, color: '#ffeaaf', opacity: 0.068 },
      { origin: [-2.2, 9.6, -4.5], dir: sunShaftDir, topR: 1.5, botR: 3.4, length: 12.5, color: '#ffebb5', opacity: 0.065 },
      { origin: [7.8, 9.2, -4.4], dir: sunShaftDir, topR: 1.4, botR: 3.2, length: 12.0, color: '#ffe8ab', opacity: 0.068 },
      { origin: [14.4, 8.6, -3.2], dir: sunShaftDir, topR: 1.3, botR: 2.9, length: 11.0, color: '#ffebb8', opacity: 0.062 },
    ],
    sharedTimeUniform
  );

  // Dusty volumetric downward light cones under NOW sodium & Authority LED fixtures (1 draw call, High only).
  const nowShafts = createVolumetricShaftsMesh(
    'merrow-L2-lamp-cones',
    LAYER_NOW,
    [
      // Ration corridor sodium pool & cold LED cones
      { origin: [-42.2, 3.0, 0.0], dir: [0, -1, 0], topR: 0.35, botR: 1.55, length: 2.95, color: '#8dd8ff', opacity: 0.065 },
      { origin: [-29.6, 2.9, 0.0], dir: [0, -1, 0], topR: 0.42, botR: 1.95, length: 2.85, color: '#ff9a38', opacity: 0.105 },
      { origin: [-24.6, 3.0, 0.0], dir: [0, -1, 0], topR: 0.35, botR: 1.55, length: 2.95, color: '#8dd8ff', opacity: 0.065 },
      // Merrow avenue sodium pools & overhead scrubber lid shafts
      { origin: [-8.0, 5.42, -1.2], dir: [0, -1, 0], topR: 0.55, botR: 3.2, length: 5.35, color: '#ff9634', opacity: 0.095 },
      { origin: [3.82, 3.31, -3.2], dir: [0, -1, 0], topR: 0.45, botR: 2.2, length: 3.25, color: '#8ed8ff', opacity: 0.075 },
      { origin: [0.2, 3.1, 3.6], dir: [0, -1, 0], topR: 0.42, botR: 2.3, length: 3.05, color: '#ff9836', opacity: 0.092 },
      { origin: [16.95, 5.42, 0.4], dir: [0, -1, 0], topR: 0.6, botR: 3.3, length: 5.35, color: '#8cd6ff', opacity: 0.082 },
      // Scrubber vestibule cold LED shaft
      { origin: [21.8, 4.18, 0.4], dir: [0, -1, 0], topR: 0.55, botR: 2.5, length: 4.1, color: '#8ad8ff', opacity: 0.078 },
    ],
    sharedTimeUniform
  );

  group.add(
    thenPetals.points,
    nowDust.points,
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
    thenShafts.mesh.visible = !currentIsLow && !sealedView;
    nowShafts.mesh.visible = !currentIsLow && !sealedView;
    nowSteam.points.visible = !currentIsLow && !sealedView;
    thenLightCards.visible = !sealedView;
    nowLightCards.visible = !sealedView;
  }

  function applyQuality(tier) {
    currentIsLow = tier === QUALITY_TIERS.LOW;
    thenPetals.geometry.setDrawRange(0, currentIsLow ? 56 : thenPetals.maxCount);
    nowDust.geometry.setDrawRange(0, currentIsLow ? 64 : nowDust.maxCount);
    // Volumetric light shafts and vent steam run on High tier only so mobile Low draw calls & fillrate stay crisp.
    syncAtmosphereVisibility();
    // Slightly boost light cards on Low where UnrealBloomPass is off so lamps keep crisp halos.
    cardMat.uniforms.uIntensityScale.value = currentIsLow ? 1.2 : 0.92;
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
    nowSteam.uniforms.uPixelScale.value = scale;
  }

  function tick(dt) {
    if (dt <= 0) return;
    sharedTimeUniform.value += dt;
    thenPetals.uniforms.uTime.value = sharedTimeUniform.value;
    nowDust.uniforms.uTime.value = sharedTimeUniform.value;
    nowSteam.uniforms.uTime.value = sharedTimeUniform.value;
  }

  function dispose() {
    thenPetals.geometry.dispose();
    thenPetals.material.dispose();
    nowDust.geometry.dispose();
    nowDust.material.dispose();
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
        thenLightCards: thenCardSpecs.length,
        nowLightCards: nowCardSpecs.length,
        volumetricsEnabled: !currentIsLow,
      };
    },
    dispose,
  };
}
