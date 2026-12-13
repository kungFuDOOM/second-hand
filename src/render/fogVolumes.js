import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * High tier only (unit C): analytic height-layered atmospheric fog + soft volumetric light/fire
 * scattering pools, composited after GTAO using its depth buffer. Clamps sky pixels cleanly so
 * sky domes & storm rifts remain crisp, and guards against zero-length rays.
 */
const MAX_VOLUMES = 8;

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
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 uProjInv;
    uniform mat4 uViewInv;
    uniform float uTime, uDensity, uFlash;
    uniform vec3 uColor;
    uniform vec3 uHorizonTint;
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

      // Exponential height-layered ground mist integrated analytically along the ray.
      const float K = 0.82;
      float ky = K * rd.y;
      float integral = abs(ky) < 1e-3 ? len : (1.0 - exp(-ky * len)) / ky;
      float od = uDensity * exp(-K * max(ro.y, 0.0)) * integral;
      // Subtle 2-octave drifting mist modulation so ground haze feels organic and alive.
      vec3 mid = ro + rd * (len * 0.55);
      float w1 = sin(mid.x * 0.65 + uTime * 0.42) * sin(mid.z * 0.85 - uTime * 0.30);
      float w2 = sin(mid.x * 1.45 - uTime * 0.25 + mid.z * 1.15);
      od *= 0.78 + 0.28 * (0.5 + 0.35 * w1 + 0.15 * w2);

      // Gentle aerial perspective blend shifting from deep ground mist to lighter upper air.
      float aerial = 1.0 - exp(-uDensity * 0.22 * len);
      float f = min(1.0 - exp(-od) + aerial * 0.22, 0.36);
      float heightBlend = smoothstep(0.0, 6.5, world.y);
      vec3 fogRgb = mix(uColor, uHorizonTint, heightBlend) * (1.0 + uFlash * 3.6);
      vec3 col = mix(base.rgb, fogRgb, f);

      // Soft localized volumetric glow pools around wreck fires and storm roof rifts.
      for (int i = 0; i < ${MAX_VOLUMES}; i++) {
        float r = uSphere[i].w;
        if (r <= 0.0) continue;
        vec3 oc = uSphere[i].xyz - ro;
        float t = clamp(dot(oc, rd), 0.0, len);
        float d = length(oc - rd * t) / r;
        float a = max(0.0, 1.0 - d);
        a = a * a * (3.0 - 2.0 * a) * uTint[i].w;
        // Screen/additive-biased scatter so fire glow enriches rather than muddying darks.
        col = mix(col, col + uTint[i].rgb * (1.0 + uFlash * 1.8), a);
      }

      gl_FragColor = vec4(max(col, 0.0), base.a);
    }
  `,
};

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
  volumes.slice(0, MAX_VOLUMES).forEach((v, i) => {
    pass.uniforms.uSphere.value[i].set(v.x, v.y, v.z, v.r);
    pass.uniforms.uTint.value[i].set(v.color[0], v.color[1], v.color[2], v.strength);
  });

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
    tick(dt, { timeline, flash, enabled }) {
      pass.enabled = enabled && gtao.enabled && Boolean(gtao.depthTexture);
      const u = pass.uniforms;
      u.uTime.value += dt;
      u.tDepth.value = gtao.depthTexture;
      camera.updateMatrixWorld();
      u.uProjInv.value.copy(camera.projectionMatrixInverse);
      u.uViewInv.value.copy(camera.matrixWorld);
      u.uFlash.value = flash;
      const now = timeline === 1;
      u.uDensity.value = now ? 0.052 : 0.014;
      u.uColor.value.setRGB(now ? 0.048 : 0.42, now ? 0.068 : 0.56, now ? 0.098 : 0.74);
      u.uHorizonTint.value.setRGB(now ? 0.075 : 0.62, now ? 0.105 : 0.74, now ? 0.145 : 0.88);
      for (let i = 0; i < volumes.length && i < MAX_VOLUMES; i++) {
        u.uTint.value[i].w = now ? volumes[i].strength : 0;
      }
    },
  };
}
