/**
 * Open air over Old Harbour. 2650: a storm deck with lightning inside it, and rain that travels with the
 * camera. 2411: a few leaves coming down off the planters. All motion is in the shaders; three draw calls.
 */
import * as THREE from 'three';

const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}`;

const SKY_FRAG = `
uniform float uTime, uFlash, uHigh;
uniform vec3 uHorizon;
varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  // The cloud deck as a plane overhead: it streams away to the horizon.
  vec2 p = d.xz / (max(d.y, 0.0) + 0.16) * 1.15 + vec2(uTime * 0.012, uTime * 0.005);
  float a = vn(p);
  float b = vn(p * 2.1 + vec2(4.2, -2.7));
  float billow = a * 0.6 + b * 0.4;
  if (uHigh > 0.5) {
    vec2 warp = vec2(a - 0.5, b - 0.5) * 1.5;
    billow = billow * 0.48 + vn((p + warp) * 3.7) * 0.32 + vn((p - warp * 0.5) * 8.3) * 0.2;
  }
  float belly = smoothstep(0.3, 0.72, billow);
  vec3 c = mix(vec3(0.125, 0.15, 0.17), vec3(0.028, 0.038, 0.049), belly);
  // Where the deck is thin, up sun, what is left of the day comes through.
  float sun = pow(max(dot(d, normalize(vec3(-0.49, 0.66, -0.29))), 0.0), 5.0);
  c += vec3(0.2, 0.23, 0.24) * sun * (1.0 - belly);
  c += vec3(0.5, 0.68, 1.0) * uFlash * (0.25 + 1.2 * pow(vn(p * 0.7 + 9.0), 2.0)) * (0.4 + billow);
  // Rain curtains hang under it, and the horizon is the fog.
  float curtain = vn(vec2(atan(d.z, d.x) * 5.0, d.y * 1.4 + uTime * 0.03));
  c = mix(c, uHorizon * (0.8 + 0.35 * curtain), 1.0 - smoothstep(-0.02, 0.26, d.y));
  gl_FragColor = vec4(c, 1.0);
}`;

const RAIN_VERT = `
attribute vec4 aSeed; // x, y, z in the box, random
uniform float uTime, uWind;
varying float vA;
const vec3 BOX = vec3(26.0, 13.0, 26.0);
void main() {
  vec3 dir = normalize(vec3(uWind * 0.2, -1.0, uWind * 0.09));
  float speed = 13.0 + aSeed.w * 5.0;
  // Falls through a box that wraps round the camera, so the storm is everywhere for one small buffer.
  vec3 w = aSeed.xyz * BOX + dir * speed * uTime;
  vec3 c = cameraPosition + mod(w - cameraPosition, BOX) - BOX * 0.5;
  vec3 eye = c - cameraPosition;
  float dist = max(0.4, length(eye));
  vec3 side = normalize(cross(dir, eye));
  vec3 p = c + side * position.x * (0.006 + dist * 0.0007) + dir * position.y * (0.42 + aSeed.w * 0.4);
  vA = (0.5 - position.y) * smoothstep(0.9, 2.6, dist) * (1.0 - smoothstep(9.0, 13.0, dist)) * (0.5 + 0.5 * aSeed.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RAIN_FRAG = `
uniform float uFlash, uRain;
varying float vA;
void main() { gl_FragColor = vec4(vec3(0.42, 0.5, 0.56) * (1.0 + uFlash * 2.5), vA * 0.34 * uRain); }`;

const LEAF_VERT = `
attribute vec4 aSeed;
attribute vec3 aColor;
uniform float uTime;
varying vec3 vColor; varying vec2 vUv; varying float vA;
const vec3 BOX = vec3(30.0, 9.0, 24.0);
void main() {
  float t = uTime * (0.75 + aSeed.w * 0.5);
  vec3 w = aSeed.xyz * BOX + vec3(t * 0.9, -t * 0.55, t * 0.35) + vec3(sin(t * 1.3 + aSeed.w * 40.0), 0.0, cos(t * 1.1 + aSeed.x * 40.0)) * 0.6;
  vec3 c = cameraPosition + mod(w - cameraPosition, BOX) - BOX * 0.5;
  float a = t * 2.1 + aSeed.w * 6.28;
  float b = t * 1.4 + aSeed.x * 6.28;
  vec3 u = vec3(cos(a), sin(a) * sin(b), sin(a) * cos(b));
  vec3 v = normalize(cross(u, vec3(sin(b), 0.4, cos(b))));
  vec3 p = c + (u * position.x + v * position.y * 0.62) * 0.09;
  vUv = uv; vColor = aColor * (0.55 + 0.45 * abs(u.y));
  vA = smoothstep(0.8, 2.0, length(c - cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const LEAF_FRAG = `
varying vec3 vColor; varying vec2 vUv; varying float vA;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  if (abs(q.y) > (1.0 - q.x * q.x) || vA < 0.5) discard; // a pointed oval
  gl_FragColor = vec4(vColor * (abs(q.y) < 0.07 ? 0.7 : 1.0), 1.0);
}`;

function cloudOf(count, rand, extra) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, () => rand()), 4));
  extra?.(geo);
  geo.instanceCount = count;
  return geo;
}

/** `flash` is the shared uniform the water reads too. `onThunder(delay)` plays the sound. */
export function createWeather({ layerThen, layerNow, horizon, timeUniform, flash, rand, settings = null, onThunder = null }) {
  const shared = { uTime: timeUniform, uFlash: flash, uHigh: { value: 1 }, uWind: { value: 1 }, uRain: { value: 1 } };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(142, 28, 16),
    new THREE.ShaderMaterial({
      name: 'OldHarbourStormSky', side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { ...shared, uHorizon: { value: new THREE.Color(horizon) } },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: SKY_FRAG,
    })
  );
  sky.name = 'harbour-storm-sky';
  sky.renderOrder = 2; // after the opaque world, so what it hides is never shaded
  const RAIN = 1500;
  const rain = new THREE.Mesh(
    cloudOf(RAIN, rand),
    new THREE.ShaderMaterial({ uniforms: shared, vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  );
  rain.renderOrder = 8;
  const COLORS = ['#b5702a', '#9c4a22', '#a88a34', '#7d7a30'].map((c) => new THREE.Color(c));
  const LEAVES = 70;
  const leaves = new THREE.Mesh(
    cloudOf(LEAVES, rand, (geo) => {
      const col = [];
      for (let i = 0; i < LEAVES; i++) col.push(...COLORS[i % 4].toArray());
      geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(col), 3));
    }),
    new THREE.ShaderMaterial({ uniforms: shared, vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, side: THREE.DoubleSide })
  );
  for (const [mesh, layer] of [[sky, layerNow], [rain, layerNow], [leaves, layerThen]]) {
    mesh.layers.set(layer);
    mesh.frustumCulled = false;
  }

  let strikeIn = 5;
  let strikeAge = 10;
  return {
    meshes: [sky, rain, leaves],
    setDetail(high) {
      shared.uHigh.value = high ? 1 : 0;
      rain.geometry.instanceCount = high ? RAIN : 420;
      leaves.geometry.instanceCount = high ? LEAVES : 24;
    },
    /** `sheltered`: under the coping, where no rain falls. */
    update(dt, cameraPos, { storm = true, sheltered = false } = {}) {
      sky.position.copy(cameraPos);
      const t = timeUniform.value;
      shared.uWind.value = 1.1 + 0.5 * Math.sin(t * 0.31) + 0.2 * Math.sin(t * 1.17);
      shared.uRain.value += ((sheltered ? 0 : 1) - shared.uRain.value) * Math.min(1, dt * 5);
      strikeAge += dt;
      strikeIn -= dt;
      if (storm && strikeIn <= 0) {
        strikeIn = 9 + Math.random() * 13;
        strikeAge = 0;
        onThunder?.(0.7 + Math.random() * 1.8);
      }
      const pulse = (at, k) => (strikeAge < at ? 0 : Math.exp(-(strikeAge - at) * 9) * k);
      const s = settings?.state;
      flash.value = storm && !s?.reducedFlash ? Math.min(1, pulse(0, 0.55) + pulse(0.17, 0.8)) * (s?.flashIntensity ?? 1) : 0;
      return shared.uWind.value;
    },
    dispose() {
      for (const m of [sky, rain, leaves]) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
  };
}
