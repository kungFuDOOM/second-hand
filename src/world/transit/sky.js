/**
 * What lies beyond the deck: a dome per era, and the harbour of 2411. The domes stand inside the camera's far
 * plane and end in exactly the haze that render/atmosphere.js lays over the level (HAZE below), so whatever comes
 * out of the distance comes out of the sky.
 */
import * as THREE from 'three';
import { createWater } from '../harbour/water.js';
import { TRANSIT_FOG, TRANSIT_SUN } from '../../render/transitLights.js';
import { N, T } from './build.js';
import { ORIGIN_X } from './layout.js';

const RADIUS = 176;
export const SEA_Y = -17;
export const STREET_Y = -14;
const SEA_HAZE = 0.48; // the haze lies thinner on open water, so it stays blue against the hills
/** Where the town ends and the bridge crosses the harbour mouth. */
export const SHORE_X = ORIGIN_X + 2748;

const VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}`;
/** The haze of 2411 towards `d`, as in atmosphere.js. */
const HAZE = `
vec3 hazeAt(vec3 fog, vec3 d) {
  return fog * mix(vec3(0.86, 0.95, 1.12), vec3(1.12, 1.0, 0.84), smoothstep(0.1, 0.9, dot(d, normalize(vec3(-23.0, 14.5, -15.0))) * 0.5 + 0.5));
}`;
const END = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

const THEN_FRAG = `
uniform float uTime, uHigh, uDensity;
uniform vec3 uFog, uSun, uEye, uSeaLow, uSeaHigh; // uEye: from the shore line, the sea and the middle of the road
varying vec3 vDir;
${NOISE}
${HAZE}
/** A line of hills: how high it stands at this azimuth. */
float ridge(float a, float seed, float rough) { return vn(vec2(a * 3.0, seed)) * 0.6 + vn(vec2(a * 9.0, seed + 3.0)) * 0.28 + vn(vec2(a * 31.0, seed + 7.0)) * rough; }
void main() {
  vec3 d = normalize(vDir);
  vec3 haze = hazeAt(uFog, d);
  float up = max(d.y, 0.0);
  float s = max(dot(d, uSun), 0.0);
  // Gold low down, a clear October blue overhead, warmer on the sun's side.
  vec3 zenith = mix(vec3(0.10, 0.20, 0.38), vec3(0.20, 0.27, 0.38), s * s);
  vec3 band = mix(haze, vec3(0.92, 0.60, 0.33), 0.25 + 0.5 * s * s);
  vec3 c = mix(band, zenith, smoothstep(0.03, 0.62, up));
  c = mix(haze, c, smoothstep(0.0, 0.16, up));
  // High thin cloud in long streaks, lit from below.
  vec2 p = d.xz / (up + 0.12) * vec2(0.55, 1.1) + vec2(uTime * 0.004, 0.0);
  float cl = vn(p * 1.3) * 0.55 + vn(p * 3.1 + 5.0) * 0.3;
  if (uHigh > 0.5) cl += (vn(p * 7.7 + 11.0) - 0.5) * 0.22 + (vn(p * 17.0) - 0.5) * 0.08;
  float cover = smoothstep(0.42, 0.78, cl) * smoothstep(0.02, 0.2, up);
  c = mix(c, mix(vec3(0.86, 0.62, 0.46), vec3(1.35, 0.98, 0.66), pow(s, 3.0)) * (0.62 + 0.5 * cl), cover * 0.72);
  c += vec3(1.0, 0.62, 0.28) * (pow(s, 10.0) * 0.32 + pow(s, 90.0) * 0.9) + vec3(9.0, 6.4, 3.6) * smoothstep(0.99925, 0.99965, s);
  // Two ranges across the water, the near one with the town on its flank.
  float a = atan(d.z, d.x);
  float far = 0.035 + 0.075 * ridge(a, 2.0, 0.05);
  float near = 0.012 + 0.05 * ridge(a + 4.0, 9.0, 0.12);
  c = mix(c, mix(haze, vec3(0.30, 0.31, 0.38), 0.42), smoothstep(far + 0.003, far - 0.003, d.y));
  float hill = smoothstep(near + 0.0025, near - 0.0025, d.y);
  c = mix(c, mix(haze, vec3(0.17, 0.165, 0.17), 0.58), hill);
  vec2 cell = vec2(floor(a * 420.0), floor(d.y * 480.0));
  c += vec3(1.0, 0.66, 0.3) * step(0.965, h21(cell)) * hill * step(0.004, d.y) * 0.2;
  c = mix(haze, c, smoothstep(-0.004, 0.012, d.y));
  // The harbour goes on past the edge of the water mesh, out to the foot of the hills.
  if (d.y < -0.0005) {
    float t = uEye.y / -d.y;
    vec2 at = uEye.xz + d.xz * t;
    float sea = max(smoothstep(0.0, 3.0, at.x), smoothstep(-46.0, -49.0, at.y));
    float wind = vn(vec2(a * 34.0, log(t) * 9.0 - uTime * 0.05)) * 0.65 + vn(vec2(a * 150.0, log(t) * 46.0 - uTime * 0.2)) * 0.35;
    vec3 w = mix(uSeaLow, uSeaHigh, 0.18) * (0.5 + 0.9 * wind);
    float f = min(1.0 - exp(-uDensity * uDensity * t * t), 0.46);
    c = mix(c, mix(w, haze, f), sea * smoothstep(-0.0005, -0.004, d.y));
  }
  gl_FragColor = vec4(c, 1.0);
  ${END}
}`;

const NOW_FRAG = `
uniform float uTime, uHigh;
uniform vec3 uFog, uSun;
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  // The inside of the arc: tier on tier of dark decks, a few of them lit, and a cold glow from the lid.
  vec3 c = uFog * mix(1.0, 0.7, smoothstep(-0.05, 0.4, d.y));
  float a = atan(d.z, d.x);
  float tier = d.y * 26.0;
  float edge = smoothstep(0.86, 0.96, fract(tier)) * smoothstep(0.9, 0.2, abs(d.y));
  c = mix(c, uFog * 0.45, edge * 0.7);
  float block = vn(vec2(a * 5.0, floor(tier) * 1.7));
  c *= 0.7 + 0.5 * block;
  vec2 cell = vec2(a * 160.0, tier * 3.0);
  vec2 f = fract(cell) - 0.5;
  float lamp = step(0.9, h21(floor(cell))) * smoothstep(0.42, 0.1, length(f * vec2(1.0, 2.4)));
  vec3 tone = mix(vec3(1.0, 0.5, 0.16), vec3(0.4, 0.75, 1.0), step(0.6, h21(floor(cell) + 7.0)));
  c += tone * lamp * smoothstep(0.42, 0.62, block) * 0.22;
  c += vec3(0.03, 0.05, 0.075) * smoothstep(0.3, 1.0, d.y);
  gl_FragColor = vec4(c, 1.0);
  ${END}
}`;

export function createSkies({ scene, timeUniform }) {
  const geometry = new THREE.SphereGeometry(RADIUS, 48, 32);
  const fog = { value: new THREE.Color(TRANSIT_FOG.then) };
  const fogNow = { value: new THREE.Color(TRANSIT_FOG.now) };
  const high = { value: 1 };
  const eye = { value: new THREE.Vector3(0, 20, 0) };
  const density = { value: 0.0076 };
  const seaLow = { value: new THREE.Vector3(0.13, 0.21, 0.28) };
  const seaHigh = { value: new THREE.Vector3(0.05, 0.13, 0.25) };
  const dome = (name, fragmentShader, uFog, layer) => {
    const material = new THREE.ShaderMaterial({
      name, vertexShader: VERT, fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: timeUniform, uHigh: high, uFog, uSun: { value: new THREE.Vector3(...TRANSIT_SUN).normalize() }, uEye: eye, uDensity: density, uSeaLow: seaLow, uSeaHigh: seaHigh },
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.layers.set(layer);
    mesh.renderOrder = 3; // after everything solid: only the open sky is shaded
    mesh.frustumCulled = false;
    mesh.userData.skipAO = true;
    return mesh;
  };
  const skies = [dome('TransitSkyThen', THEN_FRAG, fog, T), dome('TransitSkyNow', NOW_FRAG, fogNow, N)];

  const none = [0, 0, 0, 0];
  const water = createWater({
    y: SEA_Y, layer: T, look: 'then', timeUniform, flashUniform: { value: 0 }, fogColor: TRANSIT_FOG.then, fogDensity: 0.0076,
    patches: [
      { minX: ORIGIN_X - 200, maxX: SHORE_X, minZ: -200, maxZ: -46, foam: [0, 0, 0, 1] },
      { minX: SHORE_X, maxX: ORIGIN_X + 3400, minZ: -200, maxZ: 200, foam: none },
    ],
  });
  {
    const m = water.mesh.material;
    m.name = 'TransitWater';
    m.fragmentShader = m.fragmentShader
      .replace('void main() {', `${HAZE}\nvoid main() {`)
      .replace('vec2(1200.0, 0.0)', 'vec2(4700.0, 0.0)')
      .replace('gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);', `gl_FragColor = vec4(mix(col, hazeAt(uFogColor, -V), f), 1.0);\n${END}`);
    const u = water.uniforms;
    u.uSunDir.value.set(...TRANSIT_SUN).normalize();
    u.uDeep.value.set(0.012, 0.05, 0.066);
    u.uShallow.value.set(0.035, 0.12, 0.13);
    u.uSkyLow.value.copy(seaLow.value);
    u.uSkyHigh.value.copy(seaHigh.value);
    u.uSunColor.value.set(2.6, 1.7, 0.86);
    u.uChop.value = 0.42;
    water.mesh.userData.skipAO = true;
    water.mesh.frustumCulled = false;
  }
  return {
    meshes: [...skies, water.mesh],
    setQuality(low) {
      high.value = low ? 0 : 1;
      water.setDetail(!low);
    },
    update(cameraPos) {
      for (const s of skies) s.position.copy(cameraPos);
      eye.value.set(cameraPos.x - SHORE_X, Math.max(1, cameraPos.y - SEA_Y), cameraPos.z);
      if (!scene.fog) return;
      if (scene.fog.color.g > 0.2) { // the way atmosphere.js tells the eras apart
        fog.value.copy(scene.fog.color);
        water.uniforms.uFogColor.value.copy(scene.fog.color);
        density.value = water.uniforms.uFogDensity.value = scene.fog.density * SEA_HAZE;
      } else fogNow.value.copy(scene.fog.color);
    },
    dispose() {
      geometry.dispose();
      for (const s of skies) s.material.dispose();
      water.dispose();
    },
  };
}
