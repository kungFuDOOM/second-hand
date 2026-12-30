/**
 * What closes the view: the lid of the arc over the Commons, and the night of 8 October 2411 over the harbour with the
 * water under it. Both domes end in the haze atmosphere.js lays over the level.
 */
import * as THREE from 'three';
import { BULWARK_FOG, BULWARK_MOON } from '../../render/bulwarkLights.js';
import { createWater } from '../harbour/water.js';
import { N, T } from '../transit/build.js';
import { ORIGIN_X, QUAY_Z, SEA_Y } from './layout.js';

const RADIUS = 176; // the camera sees 180 m
const SEA_HAZE = 0.0115; // the water has to be gone before that
const VERT = `
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}`;
const END = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const THEN_FRAG = `
uniform float uTime, uHigh; uniform vec3 uFog, uMoon;
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  vec3 zenith = vec3(0.0065, 0.0105, 0.030);
  // The town's own light on the haze: warm low down, a clear deep blue over it.
  vec3 c = mix(uFog * 1.9 + vec3(0.032, 0.016, 0.010), zenith, smoothstep(0.0, 0.42, up));
  float m = max(dot(d, uMoon), 0.0);
  c += vec3(0.10, 0.13, 0.2) * pow(m, 24.0) * 0.6 + vec3(0.2, 0.25, 0.34) * pow(m, 260.0) * 0.8;
  float disc = smoothstep(0.99935, 0.9995, m);
  float sea = vn(d.xy * 60.0 + d.z * 40.0) * 0.6 + vn(d.xy * 130.0) * 0.4;
  c = mix(c, vec3(1.5, 1.42, 1.22) * (0.62 + 0.55 * sea), disc);
  // Stars.
  if (uHigh > 0.5) {
    vec2 s = vec2(atan(d.z, d.x) * 90.0, d.y * 110.0);
    vec2 id = floor(s);
    float r = h21(id);
    float tw = 0.7 + 0.3 * sin(uTime * (1.0 + r * 3.0) + r * 60.0);
    c += vec3(0.8, 0.88, 1.0) * step(0.93, r) * smoothstep(0.12 + 0.1 * h21(id + 3.0), 0.0, length(fract(s) - 0.5)) * smoothstep(0.08, 0.3, up) * tw * (1.0 - disc) * 0.8;
  }
  // Thin cloud with the moon in it.
  vec2 p = d.xz / (up + 0.16) * vec2(0.7, 1.2) + vec2(uTime * 0.006, 0.0);
  float cl = smoothstep(0.5, 0.85, vn(p * 1.4) * 0.6 + vn(p * 3.3 + 4.0) * 0.32 + vn(p * 8.0) * 0.12) * smoothstep(0.04, 0.24, up);
  c = mix(c, vec3(0.03, 0.036, 0.062) + vec3(0.22, 0.25, 0.32) * pow(m, 9.0), cl * 0.6 * (1.0 - disc * 0.5));
  // Hills round the harbour with the town on them.
  float a = atan(d.z, d.x);
  float ridge = 0.03 + 0.07 * (vn(vec2(a * 3.0, 2.0)) * 0.6 + vn(vec2(a * 9.0, 5.0)) * 0.3 + vn(vec2(a * 31.0, 9.0)) * 0.06);
  float hill = smoothstep(ridge + 0.003, ridge - 0.003, d.y);
  c = mix(c, uFog * 0.62, hill);
  vec2 g = vec2(a * 210.0, d.y * 300.0);
  vec2 gi = floor(g);
  float lamp = step(0.86, h21(gi)) * smoothstep(0.42, 0.08, length(fract(g) - 0.5)) * step(0.004, d.y) * smoothstep(ridge, ridge * 0.35, d.y);
  c += mix(vec3(1.0, 0.6, 0.24), vec3(1.0, 0.85, 0.6), h21(gi + 2.0)) * lamp * hill * 0.9;
  c = mix(uFog * 1.5, c, smoothstep(-0.010, 0.003, d.y));
  gl_FragColor = vec4(c, 1.0);
  ${END}
}`;
const NOW_FRAG = `
uniform float uTime, uHigh; uniform vec3 uFog, uMoon;
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = uFog * mix(1.0, 0.62, smoothstep(0.0, 0.5, d.y));
  if (d.y > 0.02) {
    // The lid, 90 m up: girders both ways, and the long well of cold light down the middle.
    vec2 p = d.xz / d.y * 90.0;
    float far = length(p);
    vec2 g = abs(fract(p / vec2(24.0, 15.0)) - 0.5) * vec2(24.0, 15.0);
    float beam = smoothstep(1.7, 1.2, min(g.x, g.y));
    float well = smoothstep(19.0, 13.0, abs(p.y + 34.0)) * smoothstep(150.0, 60.0, abs(p.x));
    float pane = 0.72 + 0.28 * vn(p * 0.22) + 0.1 * vn(p * 1.7);
    vec3 lid = uFog * 0.5 * (0.7 + 0.5 * vn(p * 0.11));
    lid = mix(lid, vec3(0.42, 0.55, 0.7) * pane, well * (1.0 - beam * 0.9));
    lid = mix(lid, uFog * 0.28, beam * (1.0 - well));
    vec2 q = p / 12.0;
    float lamp = step(0.88, h21(floor(q))) * smoothstep(0.13, 0.04, length(fract(q) - 0.5));
    lid += vec3(1.0, 0.36, 0.1) * lamp * 0.7;
    c = mix(c, lid, smoothstep(0.05, 0.34, d.y) * exp(-far * 0.0026));
    c += vec3(0.05, 0.07, 0.095) * smoothstep(70.0, 0.0, abs(p.y + 34.0)) * smoothstep(0.1, 0.7, d.y);
  }
  gl_FragColor = vec4(c, 1.0);
  ${END}
}`;

export function createSkies({ scene, timeUniform }) {
  const geometry = new THREE.SphereGeometry(RADIUS, 48, 32);
  const high = { value: 1 };
  const moon = { value: new THREE.Vector3(...BULWARK_MOON).normalize() };
  // The moon stands lower in the sky than the light comes from, so it is in the picture.
  moon.value.set(BULWARK_MOON[0], BULWARK_MOON[1] * 0.42, BULWARK_MOON[2]).normalize();
  const fogs = [new THREE.Color(BULWARK_FOG.then), new THREE.Color(BULWARK_FOG.now)];
  const dome = (name, fragmentShader, fog, layer) => {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      name, vertexShader: VERT, fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: timeUniform, uHigh: high, uFog: { value: fog }, uMoon: moon },
    }));
    mesh.name = name;
    mesh.layers.set(layer);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    mesh.userData.skipAO = true;
    return mesh;
  };
  const domes = [dome('CommonsNight', THEN_FRAG, fogs[0], T), dome('CommonsLid', NOW_FRAG, fogs[1], N)];

  const warm = [1.0, 0.52, 0.2];
  const lamp = (x, y, z, strength, color = warm) => ({ at: [ORIGIN_X + x, y, z], strength, color });
  const water = createWater({
    y: SEA_Y, layer: T, look: 'then', timeUniform, flashUniform: { value: 0 }, fogColor: BULWARK_FOG.then, fogDensity: SEA_HAZE,
    lamps: [lamp(16, 6, 27, 2.4), lamp(42, 5, 21, 2.2), lamp(64, 12, 6, 3.2), lamp(88, 5, 21, 2.2), lamp(112, 6, 24, 2.4), lamp(60, 4, 62, 1.6)],
    patches: [{ minX: ORIGIN_X - 170, maxX: ORIGIN_X + 300, minZ: QUAY_Z + 0.1, maxZ: 250, foam: [0, 0, 1, 0] }],
  });
  const m = water.mesh.material;
  m.name = 'LanternWater';
  m.fragmentShader = m.fragmentShader
    .replace('vec2(1200.0, 0.0)', 'vec2(6060.0, 0.0)')
    .replace('gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);', `gl_FragColor = vec4(mix(col, uFogColor * 1.5, f), 1.0);\n${END}`);
  const u = water.uniforms;
  u.uSunDir.value.copy(moon.value);
  u.uSunColor.value.set(1.5, 1.6, 1.7);
  u.uDeep.value.set(0.002, 0.005, 0.011);
  u.uShallow.value.set(0.006, 0.012, 0.02);
  u.uSkyLow.value.set(0.05, 0.036, 0.04);
  u.uSkyHigh.value.set(0.010, 0.014, 0.034);
  u.uFoamColor.value.set(0.09, 0.08, 0.085);
  u.uChop.value = 0.36;
  water.mesh.userData.skipAO = true;
  water.mesh.frustumCulled = false;

  return {
    meshes: [...domes, water.mesh],
    setQuality(low) {
      high.value = low ? 0 : 1;
      water.setDetail(!low);
    },
    /** `era`: whose fog the scene is carrying. */
    update(cameraPos, era) {
      for (const s of domes) s.position.copy(cameraPos);
      if (scene.fog) fogs[era].copy(scene.fog.color);
      if (era === 0 && scene.fog) u.uFogColor.value.copy(scene.fog.color);
    },
    dispose() {
      geometry.dispose();
      for (const s of domes) s.material.dispose();
      water.dispose();
    },
  };
}
