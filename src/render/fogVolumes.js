import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * High tier only (unit C): analytic height fog plus a few soft sphere volumes, composited after GTAO
 * using its depth buffer. Fog is capped so enemy telegraphs stay readable.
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
    uniform vec4 uSphere[${MAX_VOLUMES}];
    uniform vec4 uTint[${MAX_VOLUMES}];
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float depth = texture2D(tDepth, vUv).x;
      vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec3 world = (uViewInv * vec4(v.xyz / v.w, 1.0)).xyz;
      vec3 ro = uViewInv[3].xyz;
      vec3 rd = world - ro;
      float len = min(length(rd), 45.0);
      rd = normalize(rd);
      // Density falls off exponentially with height; integrate along the ray.
      const float K = 0.9;
      float ky = K * rd.y;
      float integral = abs(ky) < 1e-3 ? len : (1.0 - exp(-ky * len)) / ky;
      float od = uDensity * exp(-K * max(ro.y, 0.0)) * integral;
      vec3 mid = ro + rd * len * 0.6;
      od *= 0.75 + 0.5 * (0.5 + 0.5 * sin(mid.x * 0.9 + uTime * 0.5) * sin(mid.z * 1.1 - uTime * 0.35));
      float f = min(1.0 - exp(-od), 0.34);
      vec3 col = mix(base.rgb, uColor * (1.0 + uFlash * 4.0), f);
      for (int i = 0; i < ${MAX_VOLUMES}; i++) {
        float r = uSphere[i].w;
        if (r <= 0.0) continue;
        vec3 oc = uSphere[i].xyz - ro;
        float t = clamp(dot(oc, rd), 0.0, len);
        float d = length(oc - rd * t) / r;
        float a = max(0.0, 1.0 - d);
        a *= a * uTint[i].w;
        col = mix(col, uTint[i].rgb * (1.0 + uFlash * 2.0), a);
      }
      gl_FragColor = vec4(col, base.a);
    }
  `,
};

export function createFogVolumes({ post, camera, volumes = [], hiddenDuringDepth = [] }) {
  const gtao = post.passes.gtaoPass;
  const pass = new ShaderPass(FogShader);
  post.composer.insertPass(pass, post.composer.passes.indexOf(gtao) + 1);
  volumes.slice(0, MAX_VOLUMES).forEach((v, i) => {
    pass.uniforms.uSphere.value[i].set(v.x, v.y, v.z, v.r);
    pass.uniforms.uTint.value[i].set(v.color[0], v.color[1], v.color[2], v.strength);
  });

  // GTAO redraws the scene with an override material, which would garble custom-vertex FX.
  const origRender = gtao.render.bind(gtao);
  gtao.render = (...args) => {
    const was = hiddenDuringDepth.map((o) => o.visible);
    for (const o of hiddenDuringDepth) o.visible = false;
    origRender(...args);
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
      u.uDensity.value = now ? 0.055 : 0.016;
      u.uColor.value.setRGB(now ? 0.055 : 0.45, now ? 0.075 : 0.56, now ? 0.105 : 0.72);
      for (let i = 0; i < volumes.length && i < MAX_VOLUMES; i++) {
        u.uTint.value[i].w = now ? volumes[i].strength : 0;
      }
    },
  };
}
