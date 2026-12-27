import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { blackoutLevel } from './recoveryLights.js';

/**
 * High tier only (unit C): analytic height-layered atmospheric fog + soft volumetric light/fire
 * scattering pools, composited after GTAO using its depth buffer. Clamps sky pixels cleanly so
 * sky domes & storm rifts remain crisp, and guards against zero-length rays.
 */
const MAX_VOLUMES = 8;

/** Current outdoor lightning level (already gated by reducedFlash), shared with the light shafts. */
export const stormFlash = { value: 0 };

const FogShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uProjInv: { value: new THREE.Matrix4() },
    uViewInv: { value: new THREE.Matrix4() },
    uTime: { value: 0 },
    uDensity: { value: 0.05 },
    uColor: { value: new THREE.Color() },
    uHorizonTint: { value: new THREE.Color() },
    uSphere: { value: Array.from({ length: MAX_VOLUMES }, () => new THREE.Vector4()) },
    uTint: { value: Array.from({ length: MAX_VOLUMES }, () => new THREE.Vector4()) },
    uFlash: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunTint: { value: new THREE.Color() },
    uFloorY: { value: 0 }, // height the ground mist lies on
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 uProjInv;
    uniform mat4 uViewInv;
    uniform float uTime, uDensity, uFlash, uFloorY;
    uniform vec3 uColor;
    uniform vec3 uHorizonTint;
    uniform vec3 uSunDir;
    uniform vec3 uSunTint;
    uniform vec4 uSphere[${MAX_VOLUMES}];
    uniform vec4 uTint[${MAX_VOLUMES}];
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float depth = texture2D(tDepth, vUv).x;
      // Sky pixels (depth >= 0.9998) keep their clean HDR sky dome & storm clouds untouched.
      if (depth >= 0.9998) {
        gl_FragColor = base;
        return;
      }

      vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec3 world = (uViewInv * vec4(v.xyz / max(abs(v.w), 1e-5) * sign(v.w), 1.0)).xyz;
      vec3 ro = uViewInv[3].xyz;
      vec3 delta = world - ro;
      float rawLen = length(delta);
      if (rawLen < 1e-4) {
        gl_FragColor = base;
        return;
      }
      float len = min(rawLen, 48.0);
      vec3 rd = delta / rawLen;

      // Layer 1: Low-lying rolling ground mist hugging wet asphalt & corridor floors (y < 2.4 m).
      const float K_LOW = 1.05;
      float kyLow = K_LOW * rd.y;
      float intLow = abs(kyLow) < 1e-3 ? len : (1.0 - exp(-kyLow * len)) / kyLow;
      float odLow = uDensity * 1.15 * exp(-K_LOW * max(ro.y - uFloorY, 0.0)) * intLow;

      // Layer 2: Higher mid-air industrial smog/haze bank (y = 2..8 m) catching cold lid light.
      const float K_MID = 0.24;
      float kyMid = K_MID * rd.y;
      float intMid = abs(kyMid) < 1e-3 ? len : (1.0 - exp(-kyMid * len)) / kyMid;
      float odMid = uDensity * 0.42 * exp(-K_MID * max(ro.y - uFloorY - 1.5, 0.0)) * intMid;

      // 3-octave animated wind drift so ground mist and smog billow organically.
      vec3 mid = ro + rd * (len * 0.52);
      float w1 = sin(mid.x * 0.55 + uTime * 0.48) * sin(mid.z * 0.78 - uTime * 0.34);
      float w2 = sin(mid.x * 1.35 - uTime * 0.32 + mid.z * 1.15);
      float w3 = cos(mid.x * 0.28 + mid.y * 0.85 + uTime * 0.22);
      float drift = 0.72 + 0.36 * (0.5 + 0.30 * w1 + 0.14 * w2 + 0.06 * w3);

      float groundFog = (1.0 - exp(-odLow * drift));
      float midFog = (1.0 - exp(-odMid * (0.85 + 0.15 * w3)));
      float maxCap = uDensity > 0.03 ? 0.4 : 0.2;
      float f = min(groundFog * 0.82 + midFog * 0.48, maxCap);

      float heightBlend = smoothstep(0.2, 6.8, world.y - uFloorY);
      vec3 fogRgb = mix(uColor, uHorizonTint, heightBlend) * (1.0 + uFlash * 1.15);
      vec3 col = mix(base.rgb, fogRgb, f);

      // Forward scatter toward the key light: additive, so it only ever brightens the haze.
      float sunAmt = pow(max(dot(rd, uSunDir), 0.0), 6.0);
      col += uSunTint * sunAmt * (1.0 - exp(-len * 0.055)) * (1.0 + uFlash * 2.0);

      // Localized volumetric glow pools around wreck fires (subtle live flicker) and storm roof rifts.
      float fireFlicker = 0.92 + 0.08 * sin(uTime * 11.3) * cos(uTime * 17.7);
      for (int i = 0; i < ${MAX_VOLUMES}; i++) {
        float r = uSphere[i].w;
        if (r <= 0.0) continue;
        vec3 oc = uSphere[i].xyz - ro;
        float t = clamp(dot(oc, rd), 0.0, len);
        float d = length(oc - rd * t) / r;
        float a = max(0.0, 1.0 - d);
        a = a * a * (3.0 - 2.0 * a) * uTint[i].w;
        float warmBoost = uTint[i].r > uTint[i].b ? fireFlicker : (1.0 + uFlash * 1.35);
        // Additive volumetric scatter so fire & storm light enrich shadows without muddying contrast.
        col += uTint[i].rgb * warmBoost * a * 1.05;
      }

      gl_FragColor = vec4(max(col, 0.0), base.a);
    }
  `,
};

/** Mist per era. A level can bring its own (`setLook`); what it leaves out stays as it is here. */
const DEFAULT_LOOK = Object.freeze({
  // NOW ground mist is warm-leaning and the upper bank cold; both stay above the scene's shadow level.
  now: Object.freeze({ density: 0.055, color: [0.048, 0.052, 0.074], horizon: [0.052, 0.098, 0.17], sunTint: [0.022, 0.045, 0.08], sunDir: [-0.487, 0.6, -0.284] }),
  then: Object.freeze({ density: 0.014, color: [0.66, 0.64, 0.66], horizon: [0.46, 0.66, 0.94], sunTint: [0.2, 0.13, 0.06], sunDir: [-0.589, 0.5, -0.405] }),
});

export function createFogVolumes({
  post,
  camera,
  volumes = [],
  hiddenDuringDepth = [],
  onBeforeDepth = null,
  onAfterDepth = null,
}) {
  const gtao = post.passes.gtaoPass;
  const pass = new ShaderPass(FogShader);
  post.composer.insertPass(pass, post.composer.passes.indexOf(gtao) + 1);
  let active = volumes;
  let look = DEFAULT_LOOK;
  /** Swaps the glow pools (each level has its own). Unused slots get radius 0, which the shader skips. */
  function setVolumes(next) {
    active = next ?? volumes;
    for (let i = 0; i < MAX_VOLUMES; i++) {
      const v = active[i];
      pass.uniforms.uSphere.value[i].set(v?.x ?? 0, v?.y ?? 0, v?.z ?? 0, v?.r ?? 0);
      pass.uniforms.uTint.value[i].set(v?.color[0] ?? 0, v?.color[1] ?? 0, v?.color[2] ?? 0, v?.strength ?? 0);
    }
  }
  setVolumes(volumes);

  // GTAO redraws the scene with an override material: hide custom-vertex FX & detail meshes,
  // and optionally swap solid high-poly dressing chunks to LOD1 during the half-res prepass.
  const origRender = gtao.render.bind(gtao);
  gtao.render = (...args) => {
    const was = hiddenDuringDepth.map((o) => o.visible);
    for (const o of hiddenDuringDepth) o.visible = false;
    if (onBeforeDepth) onBeforeDepth();
    origRender(...args);
    if (onAfterDepth) onAfterDepth();
    hiddenDuringDepth.forEach((o, i) => (o.visible = was[i]));
  };

  return {
    pass,
    setVolumes,
    setLook(next = null) {
      look = { now: { ...DEFAULT_LOOK.now, ...next?.now }, then: { ...DEFAULT_LOOK.then, ...next?.then } };
    },
    setFloor(y) {
      pass.uniforms.uFloorY.value = y;
    },
    tick(dt, { timeline, flash, enabled }) {
      pass.enabled = enabled && gtao.enabled && Boolean(gtao.depthTexture);
      const u = pass.uniforms;
      u.uTime.value += dt;
      u.tDepth.value = gtao.depthTexture;
      camera.updateMatrixWorld();
      u.uProjInv.value.copy(camera.projectionMatrixInverse);
      u.uViewInv.value.copy(camera.matrixWorld);
      u.uFlash.value = flash;
      stormFlash.value = flash;
      const now = timeline === 1;
      const l = now ? look.now : look.then;
      u.uDensity.value = l.density;
      u.uColor.value.setRGB(...l.color);
      u.uHorizonTint.value.setRGB(...l.horizon);
      u.uSunDir.value.set(...l.sunDir).normalize();
      // With the lamps out (level 5) there is nothing left to light the haze: the pools and the scatter go too.
      const lit = now ? 1 - 0.86 * blackoutLevel.value : 1;
      u.uSunTint.value.setRGB(...l.sunTint).multiplyScalar(lit);
      for (let i = 0; i < active.length && i < MAX_VOLUMES; i++) {
        u.uTint.value[i].w = now ? active[i].strength * lit : 0;
      }
    },
  };
}
