import * as THREE from 'three';

/**
 * Box projected cube probes (unit C): each NOW zone is captured once at boot and applied to the wet
 * floor puddles and dressing metal, so reflections cost one texture lookup per pixel at runtime.
 */
const ZONES = {
  corridor: { pos: [-33, 1.5, 0], min: [-46, 0, -2.2], max: [-20, 3.2, 2.2] },
  west: { pos: [-7, 2.2, 0.8], min: [-18.2, 0, -10.2], max: [3, 14, 9.4] },
  east: { pos: [10, 2.2, 1.0], min: [3, 0, -10.2], max: [17.6, 14, 9.4] },
};

export function zoneOf(x) {
  return x < -19.5 ? 'corridor' : x < 3 ? 'west' : 'east';
}

/** Makes a standard material sample its envMap as if it sat on the walls of the zone box, with optional puddle ripples or edge wear. */
export function boxProject(material, zone, { puddles = false, timeUniform = null, edgeWear = 0 } = {}) {
  const z = ZONES[zone];
  const hasRipples = puddles && Boolean(timeUniform);
  const hasEdgeWear = edgeWear > 0.001;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bpPos = { value: new THREE.Vector3(...z.pos) };
    shader.uniforms.bpMin = { value: new THREE.Vector3(...z.min) };
    shader.uniforms.bpMax = { value: new THREE.Vector3(...z.max) };
    if (hasRipples) {
      shader.uniforms.uBpTime = timeUniform;
    }
    shader.vertexShader = `varying vec3 vBpWorld;\nvarying vec3 vBpWorldNormal;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 bpWp = vec4(transformed, 1.0);
        mat3 bpNm = mat3(modelMatrix);
        #ifdef USE_INSTANCING
          bpWp = instanceMatrix * bpWp;
          bpNm = bpNm * mat3(instanceMatrix);
        #endif
        vBpWorld = (modelMatrix * bpWp).xyz;
        vBpWorldNormal = normalize(bpNm * objectNormal);
      }`
    );
    const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
      /(reflectVec = (?:inverseT|t)ransformDirection\w*\( reflectVec, viewMatrix \);)/,
      `$1
      {
        vec3 bpDir = normalize(reflectVec + vec3(1e-6));
        vec3 bpSign = mix(vec3(1.0), vec3(-1.0), lessThan(bpDir, vec3(0.0)));
        vec3 bpSafe = mix(bpDir, bpSign * 1e-4, lessThan(abs(bpDir), vec3(1e-4)));
        vec3 bpT = max((bpMax - vBpWorld) / bpSafe, (bpMin - vBpWorld) / bpSafe);
        reflectVec = vBpWorld + bpDir * max(min(min(bpT.x, bpT.y), bpT.z), 0.0) - bpPos;
      }`
    );
    const helpers = hasRipples || hasEdgeWear
      ? `
      float bpHash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float bpNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(bpHash(i), bpHash(i + vec2(1.0, 0.0)), u.x), mix(bpHash(i + vec2(0.0, 1.0)), bpHash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      ${
        hasRipples
          ? `
      float bpRipples(vec2 wp, float t) {
        float acc = 0.0;
        for (int k = 0; k < 2; k++) {
          float sc = k == 0 ? 1.55 : 2.55;
          vec2 p = wp * sc + vec2(float(k) * 17.3, float(k) * -9.4);
          vec2 cell = floor(p);
          vec2 f = fract(p);
          float rnd = bpHash(cell);
          float phase = fract(t * (0.95 + rnd * 0.50) + rnd * 6.2831);
          vec2 ctr = vec2(bpHash(cell + 1.7), bpHash(cell + 8.3)) * 0.52 + 0.24;
          float d = length(f - ctr);
          float ring = sin((d - phase * 0.44) * 24.0) * exp(-abs(d - phase * 0.44) * 11.5);
          float fade = (1.0 - phase) * smoothstep(0.0, 0.08, phase);
          acc += ring * fade * 0.5;
        }
        return acc;
      }`
          : ''
      }
      `
      : '';

    let frag = `varying vec3 vBpWorld;\nvarying vec3 vBpWorldNormal;\nuniform vec3 bpPos, bpMin, bpMax;\n${hasRipples ? 'uniform float uBpTime;\n' : ''}${helpers}\n${shader.fragmentShader}`.replace(
      '#include <envmap_physical_pars_fragment>',
      chunk
    );

    if (hasEdgeWear) {
      frag = frag
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 bpAbsN = abs(vBpWorldNormal);
          vec2 bpUv = bpAbsN.y > 0.65 ? vBpWorld.xz : (bpAbsN.x > bpAbsN.z ? vBpWorld.zy : vBpWorld.xy);
          float bpCurv = length(fwidth(normalize(vBpWorldNormal)));
          float bpWearN = bpNoise(bpUv * 6.8 + vec2(3.1, -4.2));
          float bpEdge = smoothstep(0.04, 0.18, bpCurv) * smoothstep(0.28, 0.78, bpWearN) * ${edgeWear.toFixed(3)};
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 1.48, vec3(0.76, 0.82, 0.88), 0.48), clamp(bpEdge, 0.0, 0.68));`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.16, clamp(bpEdge * 0.8, 0.0, 0.8));`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          vec3 bpV = normalize(vViewPosition);
          float bpFres = pow(1.0 - clamp(dot(normal, bpV), 0.0, 1.0), 3.2);
          reflectedLight.indirectSpecular += vec3(0.20, 0.34, 0.46) * bpFres * 0.45 * (1.0 - roughnessFactor * 0.6);`
        );
    }

    if (hasRipples) {
      frag = frag
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            float bpDistFade = 1.0 - smoothstep(3.5, 16.0, length(vViewPosition));
            if (bpDistFade > 0.01) {
              float bpEps = 0.025;
              float rC = bpRipples(vBpWorld.xz, uBpTime);
              float rX = bpRipples(vBpWorld.xz + vec2(bpEps, 0.0), uBpTime);
              float rZ = bpRipples(vBpWorld.xz + vec2(0.0, bpEps), uBpTime);
              float bpAmp = 0.075 * bpDistFade;
              vec3 ripWorld = vec3((rC - rX) / bpEps * bpAmp, 0.0, (rC - rZ) / bpEps * bpAmp);
              vec3 ripView = mat3(viewMatrix) * ripWorld;
              normal = normalize(normal + clamp(ripView, vec3(-0.20), vec3(0.20)));
            }
          }`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          {
            vec3 bpV = normalize(vViewPosition);
            float bpFres = pow(1.0 - clamp(dot(normal, bpV), 0.0, 1.0), 3.0);
            // Cold sky sheen with a warm break near the wreck fires: wet ground reads bright, not black.
            float bpWarm = max(1.0 - length(vBpWorld.xz - vec2(-14.5, 6.0)) / 12.0, 1.0 - length(vBpWorld.xz - vec2(15.6, 7.0)) / 11.0);
            vec3 bpSheen = mix(vec3(0.24, 0.40, 0.62), vec3(0.85, 0.38, 0.10), clamp(bpWarm * 1.5, 0.0, 1.0));
            reflectedLight.indirectSpecular += bpSheen * bpFres * 0.7;
          }`
        );
    }

    shader.fragmentShader = frag;
  };
  const variantTag = hasRipples ? 'puddle-ripples' : hasEdgeWear ? 'metal-wear' : 'base';
  material.customProgramCacheKey = () => `sh-box-probe-v5-${variantTag}`;
  return material;
}

/** Renders the NOW layer from each zone center; call with NOW lighting applied. */
export function captureProbes({ renderer, scene, hide = [] }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cubeTarget = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(0.1, 60, cubeTarget);
  for (const child of cube.children) child.layers.enable(2);
  const was = hide.map((o) => o.visible);
  for (const o of hide) o.visible = false;
  const probes = {};
  for (const [name, z] of Object.entries(ZONES)) {
    cube.position.set(...z.pos);
    cube.update(renderer, scene);
    probes[name] = pmrem.fromCubemap(cubeTarget.texture).texture;
  }
  hide.forEach((o, i) => (o.visible = was[i]));
  renderer.setRenderTarget(null);
  cubeTarget.dispose();
  pmrem.dispose();
  return probes;
}

/** Irregular wet patch mask. */
export function puddleMask() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  let s = 99;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * 76;
    const r = 18 + rand() * 30;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.75)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.4)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}
