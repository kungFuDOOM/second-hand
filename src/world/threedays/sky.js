/**
 * What closes the view: one day over Merrow in one shader, from a low sun in the mist to a dusk with lamps, hills and
 * roofs round the harbour, and out past the barrier a grey line of weather that is a little taller every hour. The
 * dome ends in the haze atmosphere.js lays over the level. And the harbour under it.
 */
import * as THREE from 'three';
import { EVENING_SUN, MORNING_SUN, NOON_SUN, THREEDAYS_LIGHTS } from '../../render/threedaysLights.js';
import { createWater } from '../harbour/water.js';
import { T } from '../transit/build.js';
import { ORIGIN_X, SEA_Y } from './layout.js';

const RADIUS = 172; // the camera sees 180 m
const VERT = `
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `
uniform float uTime, uHigh, uHour, uGlow; uniform vec3 uFog, uSun;
varying vec3 vDir;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return vn(p) * 0.56 + vn(p * 2.3 + 4.0) * 0.28 + (uHigh > 0.5 ? vn(p * 5.1 + 9.0) * 0.16 : 0.08); }
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float dusk = smoothstep(0.55, 1.0, uHour);
  float noon = smoothstep(0.0, 0.25, uHour) * (1.0 - dusk);
  // The same tint the haze in the level gets, so the far street and the sky meet.
  vec3 haze = uFog * mix(vec3(0.86, 0.95, 1.12), vec3(1.12, 1.0, 0.84), smoothstep(0.1, 0.9, dot(d, normalize(vec3(-23.0, 14.5, -15.0))) * 0.5 + 0.5));
  vec3 zenith = mix(mix(vec3(0.27, 0.40, 0.60), vec3(0.16, 0.34, 0.66), noon), vec3(0.055, 0.085, 0.19), dusk);
  vec3 c = mix(haze, zenith, smoothstep(0.0, 0.5, up));
  float m = max(dot(d, normalize(uSun)), 0.0);
  vec3 warm = mix(mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.92, 0.78), noon), vec3(1.0, 0.42, 0.16), dusk);
  c += warm * (pow(m, 7.0) * 0.28 + pow(m, 60.0) * 0.5) + warm * smoothstep(0.9988, 0.9994, m) * 5.0;
  // High cloud, lit from the sun's side.
  vec2 p = d.xz / (up + 0.14) * vec2(0.8, 1.3) + vec2(uTime * 0.004, 0.0);
  float cl = smoothstep(0.46, 0.8, fbm(p * 1.1)) * smoothstep(0.03, 0.22, up);
  c = mix(c, mix(haze * 1.12, warm, 0.22 + 0.5 * pow(m, 3.0)) * mix(1.0, 0.72, dusk), cl * 0.62);
  float a = atan(d.z, d.x);
  // The weather: dead ahead, past the barrier.
  float wide = smoothstep(1.35 + 0.35 * uHour, 0.25, abs(a));
  float top = (0.035 + 0.24 * uHour) * wide;
  float edge = top * (0.8 + 0.5 * fbm(vec2(a * 5.0 - uTime * 0.004, 3.0 + uTime * 0.006)));
  float wall = smoothstep(edge + 0.02 + 0.05 * uHour, edge - 0.02, d.y) * wide;
  vec3 storm = mix(vec3(0.36, 0.41, 0.47), vec3(0.075, 0.09, 0.125), dusk) * (0.78 + 0.5 * fbm(vec2(a * 9.0, d.y * 16.0 - uTime * 0.01)));
  storm = mix(storm, storm * vec3(0.72, 0.78, 0.86), smoothstep(edge, 0.0, d.y));
  c = mix(c, storm, wall * (0.5 + 0.45 * uHour));
  // Hills with the town on them, not out to sea.
  float land = smoothstep(0.35, 0.75, abs(a));
  float ridge = (0.022 + 0.075 * (vn(vec2(a * 3.0, 2.0)) * 0.62 + vn(vec2(a * 9.0, 5.0)) * 0.28 + vn(vec2(a * 60.0, 9.0)) * 0.1)) * land;
  float hill = smoothstep(ridge + 0.003, ridge - 0.003, d.y) * land;
  vec3 town = mix(haze * 0.78, haze * vec3(0.72, 0.74, 0.8), noon);
  vec2 g = vec2(a * 190.0, d.y * 260.0);
  float roof = h21(floor(g));
  town *= 0.86 + 0.26 * roof * smoothstep(0.0, 0.05, ridge - d.y);
  float lamp = step(0.84, roof) * smoothstep(0.42, 0.08, length(fract(g) - 0.5)) * step(0.004, d.y);
  c = mix(c, town + vec3(1.0, 0.62, 0.26) * lamp * (dusk * 0.9 + uGlow * 0.5), hill * 0.9);
  c = mix(haze, c, smoothstep(-0.01, 0.014, d.y));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const mix3 = (out, stops, k) => {
  const at = Math.min(stops.length - 2, Math.floor(k * (stops.length - 1)));
  const f = k * (stops.length - 1) - at;
  for (let i = 0; i < 3; i++) out[i] = stops[at][i] + (stops[at + 1][i] - stops[at][i]) * f;
  return out;
};
const WATER = { // morning, midday, dusk
  uDeep: [[0.05, 0.085, 0.09], [0.03, 0.085, 0.11], [0.012, 0.022, 0.036]],
  uShallow: [[0.12, 0.17, 0.155], [0.08, 0.17, 0.19], [0.03, 0.045, 0.06]],
  uSkyLow: [[0.74, 0.68, 0.58], [0.6, 0.7, 0.78], [0.34, 0.25, 0.23]],
  uSkyHigh: [[0.3, 0.42, 0.56], [0.2, 0.38, 0.62], [0.07, 0.1, 0.19]],
  uSunColor: [[2.6, 1.8, 1.05], [2.1, 1.9, 1.5], [1.9, 0.8, 0.32]],
  uFoamColor: [[0.62, 0.6, 0.55], [0.72, 0.76, 0.78], [0.2, 0.2, 0.23]],
};

export function createSkies({ scene, timeUniform }) {
  const geometry = new THREE.SphereGeometry(RADIUS, 48, 32);
  const fog = new THREE.Color(THREEDAYS_LIGHTS['l11-park'].fogColor);
  const sun = new THREE.Vector3();
  const uniforms = { uTime: timeUniform, uHigh: { value: 1 }, uHour: { value: 0 }, uGlow: { value: 0 }, uFog: { value: fog }, uSun: { value: sun } };
  const dome = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ name: 'MerrowDay', vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false, uniforms }));
  dome.name = 'MerrowDay';
  dome.renderOrder = 3;
  const lamp = (x, y, z, strength, color) => ({ at: [ORIGIN_X + x, y, z], strength, color });
  const none = [1.0, 0.62, 0.28];
  const water = createWater({
    y: SEA_Y, layer: T, look: 'then', timeUniform, flashUniform: { value: 0 }, fogColor: fog, fogDensity: 0.0086,
    lamps: [lamp(0, -50, 0, 0, none), lamp(388, 4, 7.4, 0, none), lamp(410, 4, 7.4, 0, none), lamp(432, 4, 7.4, 0, none), lamp(454, 4, 7.4, 0, none), lamp(474, 4, 7.4, 0, none)],
    patches: [
      { minX: ORIGIN_X - 170, maxX: ORIGIN_X + 232, minZ: 22.3, maxZ: 190, foam: [0, 0, 1, 0] },
      { minX: ORIGIN_X + 232, maxX: ORIGIN_X + 660, minZ: -190, maxZ: 190, foam: [1, 0, 0, 0] },
    ],
  });
  const m = water.mesh.material;
  m.name = 'MerrowDayWater';
  m.fragmentShader = m.fragmentShader
    .replace('vec2(1200.0, 0.0)', `vec2(${(ORIGIN_X + 240).toFixed(1)}, 0.0)`)
    .replace('gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);', `gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`);
  water.uniforms.uChop.value = 0.34;
  for (const o of [dome, water.mesh]) {
    o.layers.set(T);
    o.frustumCulled = false;
    o.userData.skipAO = true;
  }
  const tmp = [0, 0, 0];
  const suns = [MORNING_SUN, NOON_SUN, EVENING_SUN];
  const api = {
    meshes: [dome, water.mesh],
    setQuality(low) {
      uniforms.uHigh.value = low ? 0 : 1;
      water.setDetail(!low);
    },
    /** 0 in the morning, 1 when the lamps are on. */
    setHour(k) {
      uniforms.uHour.value = k;
      sun.fromArray(mix3(tmp, suns, k));
      sun.y *= 0.62; // lower in the sky than the light comes from, so it is in the picture
      for (const [name, stops] of Object.entries(WATER)) water.uniforms[name].value.fromArray(mix3(tmp, stops, k));
      water.uniforms.uSunDir.value.copy(sun).normalize();
      water.uniforms.uChop.value = 0.3 + 0.3 * k;
      for (let i = 1; i < 6; i++) water.uniforms.uLamp.value[i].w = Math.max(0, k - 0.75) * 9;
    },
    /** A flare on the water, or none. */
    setFlare(at, k) {
      water.uniforms.uLamp.value[0].set(at?.x ?? 0, at?.y ?? -50, at?.z ?? 0, k * 9);
      water.uniforms.uLampColor.value[0].set(1, 0.34, 0.12);
    },
    setAnswer: (k) => (uniforms.uGlow.value = k),
    update(cameraPos) {
      dome.position.copy(cameraPos);
      if (!scene.fog) return;
      fog.copy(scene.fog.color);
      water.uniforms.uFogColor.value.copy(scene.fog.color);
    },
    dispose() {
      geometry.dispose();
      dome.material.dispose();
      water.dispose();
    },
  };
  api.setHour(0);
  return api;
}
