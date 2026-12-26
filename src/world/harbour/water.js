/**
 * Harbour water for both eras in one shader: rolling swell cut into chop, a sky it reflects, foam against
 * the walls, long lamp reflections and rain rings. No render targets: the lamps are reflected analytically.
 *
 * patches: { minX, maxX, minZ, maxZ, foam: [west, east, north, south] } in world metres.
 */
import * as THREE from 'three';

export const MAX_LAMPS = 6;

const VERT = `
attribute vec4 aPatch; // minX, maxX, minZ, maxZ
attribute vec4 aFoam;  // which of those edges are walls
varying vec3 vWorld; varying vec4 vPatch; varying vec4 vFoam;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz; vPatch = aPatch; vFoam = aFoam;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = `
uniform float uTime, uChop, uFogDensity, uFlash, uRain, uTurb, uHigh;
uniform vec3 uDeep, uShallow, uSkyLow, uSkyHigh, uFoamColor, uFogColor, uSunDir, uSunColor;
uniform vec4 uLamp[${MAX_LAMPS}];
uniform vec3 uLampColor[${MAX_LAMPS}];
varying vec3 vWorld; varying vec4 vPatch; varying vec4 vFoam;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float swell(vec2 p, float t) {
  float w = sin(p.x * 0.46 + p.y * 0.21 + t * 1.05) * 0.34 + sin(p.y * 0.62 - p.x * 0.27 + t * 1.38) * 0.24;
  w += (vn(p * 0.9 + vec2(t * 0.55, -t * 0.32)) - 0.5) * 0.62;
  w += (vn(p * 2.3 - vec2(t * 0.72, t * 0.5)) - 0.5) * 0.3;
  return w;
}
float rings(vec2 p, float t) {
  vec2 c = floor(p), f = fract(p);
  float r = h21(c);
  float k = fract(t * (0.8 + r * 0.5) + r * 6.28);
  float d = length(f - 0.28 - 0.44 * vec2(h21(c + 1.3), h21(c + 7.9))) - k * 0.3;
  return sin(d * 34.0) * exp(-abs(d) * 20.0) * (1.0 - k) * smoothstep(0.0, 0.08, k);
}
void main() {
  // World x runs past 1200: waves are laid out from the patch, or the fine ones lose their precision.
  vec2 p = vWorld.xz - vec2(1200.0, 0.0);
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  float e = 0.14;
  float h = swell(p, uTime);
  vec2 slope = vec2(h - swell(p + vec2(e, 0.0), uTime), h - swell(p + vec2(0.0, e), uTime)) / e;
  float fine = 1.0 - smoothstep(9.0, 34.0, dist);
  if (uHigh > 0.5 && uRain > 0.01 && fine > 0.01) {
    float q = 0.03;
    float r0 = rings(p * 1.7, uTime);
    slope += vec2(r0 - rings((p + vec2(q, 0.0)) * 1.7, uTime), r0 - rings((p + vec2(0.0, q)) * 1.7, uTime)) / q * 0.05 * uRain * fine;
  }
  // Waves flatten with distance, so the far water is a sheen and not a shimmer.
  float calm = mix(1.0, 0.3, smoothstep(16.0, 90.0, dist));
  vec3 N = normalize(vec3(slope.x * uChop * calm, 1.0, slope.y * uChop * calm));

  float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.6);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  vec2 deck = R.xz / max(R.y, 0.14);
  float cloud = vn(deck * 0.9 + uTime * 0.02) * 0.65 + vn(deck * 2.4 - uTime * 0.03) * 0.35;
  vec3 sky = mix(uSkyLow, uSkyHigh, smoothstep(0.02, 0.55, R.y)) * (0.74 + 0.52 * cloud) + vec3(0.3, 0.42, 0.6) * uFlash;
  vec3 body = mix(uDeep, uShallow, clamp(0.35 + h * 0.55, 0.0, 1.0) * (0.35 + 0.65 * V.y));
  vec3 col = mix(body, sky, clamp(fres, 0.0, 0.9));

  float nh = max(dot(N, normalize(uSunDir + V)), 0.0);
  col += uSunColor * (pow(nh, 60.0) * 0.16 + pow(nh, 420.0) * 1.5);
  for (int i = 0; i < ${MAX_LAMPS}; i++) {
    if (uLamp[i].w <= 0.0) continue;
    vec3 L = uLamp[i].xyz - vWorld;
    float dl = length(L);
    L /= dl;
    // Stretched towards the eye, the way a lamp smears down a rough harbour.
    vec3 M = normalize(vec3(N.x * 0.55, N.y, N.z * 0.55));
    float s = max(dot(reflect(-V, M), L), 0.0);
    col += uLampColor[i] * uLamp[i].w * (pow(s, 90.0) * 0.8 + pow(s, 14.0) * 0.07) / (1.0 + dl * dl * 0.006);
  }

  vec4 edge = vec4(vWorld.x - vPatch.x, vPatch.y - vWorld.x, vWorld.z - vPatch.z, vPatch.w - vWorld.z);
  edge = mix(vec4(99.0), edge, vFoam);
  float shore = min(min(edge.x, edge.y), min(edge.z, edge.w));
  float lace = vn(p * 3.1 + vec2(uTime * 0.35, -uTime * 0.2)) * 0.6 + vn(p * 7.3 - uTime * 0.4) * 0.4;
  float reach = 0.34 + 0.22 * sin(uTime * 1.1 + p.x * 0.9 + p.y * 1.3) + uTurb * 2.6;
  float foam = smoothstep(reach + 0.35, 0.0, shore) * smoothstep(0.34, 0.66, lace);
  foam = max(foam, smoothstep(0.34, 0.6, h * uChop) * smoothstep(0.52, 0.74, lace) * 0.5);
  foam = max(foam, uTurb * smoothstep(0.42, 0.72, lace));
  col = mix(col, uFoamColor, clamp(foam, 0.0, 1.0) * 0.72);

  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  gl_FragColor = vec4(mix(col, uFogColor, f), 1.0);
}`;

/** The two looks. Colours are linear and sit under the scene's exposure and grade. */
const LOOKS = {
  now: {
    chop: 0.62, deep: [0.006, 0.017, 0.021], shallow: [0.018, 0.043, 0.046], skyLow: [0.105, 0.135, 0.155], skyHigh: [0.04, 0.058, 0.074],
    foam: [0.2, 0.235, 0.24], sun: [0.34, 0.42, 0.5], sunDir: [-12, 20, -7], rain: 1,
  },
  then: {
    chop: 0.3, deep: [0.012, 0.075, 0.095], shallow: [0.04, 0.2, 0.2], skyLow: [0.42, 0.5, 0.54], skyHigh: [0.1, 0.26, 0.48],
    foam: [0.62, 0.66, 0.64], sun: [1.5, 1.15, 0.72], sunDir: [-16, 19, -11], rain: 0,
  },
};

export function createWater({ patches, y, layer, look, lamps = [], timeUniform, flashUniform, fogColor, fogDensity }) {
  const L = LOOKS[look];
  const pos = [];
  const patch = [];
  const foam = [];
  for (const p of patches) {
    for (const [i, k] of [[0, 1], [1, 1], [1, 0], [0, 1], [1, 0], [0, 0]]) {
      pos.push(i ? p.maxX : p.minX, 0, k ? p.maxZ : p.minZ);
      patch.push(p.minX, p.maxX, p.minZ, p.maxZ);
      foam.push(...p.foam);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('aPatch', new THREE.Float32BufferAttribute(patch, 4));
  geometry.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 4));
  const rgb = (c) => ({ value: new THREE.Vector3(...c) });
  const uniforms = {
    uTime: timeUniform, uFlash: flashUniform, uChop: { value: L.chop }, uRain: { value: L.rain }, uTurb: { value: 0 }, uHigh: { value: 1 },
    uDeep: rgb(L.deep), uShallow: rgb(L.shallow), uSkyLow: rgb(L.skyLow), uSkyHigh: rgb(L.skyHigh), uFoamColor: rgb(L.foam), uSunColor: rgb(L.sun),
    uSunDir: { value: new THREE.Vector3(...L.sunDir).normalize() },
    uFogColor: { value: new THREE.Color(fogColor) }, uFogDensity: { value: fogDensity },
    uLamp: { value: Array.from({ length: MAX_LAMPS }, (_, i) => new THREE.Vector4(...(lamps[i]?.at ?? [0, 0, 0]), lamps[i]?.strength ?? 0)) },
    uLampColor: { value: Array.from({ length: MAX_LAMPS }, (_, i) => new THREE.Vector3(...(lamps[i]?.color ?? [0, 0, 0]))) },
  };
  const material = new THREE.ShaderMaterial({ name: 'OldHarbourWater', uniforms, vertexShader: VERT, fragmentShader: FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `harbour-water-${look}`;
  mesh.position.y = y;
  mesh.layers.set(layer);
  return {
    mesh,
    uniforms,
    /** 0 calm .. 1 the whole surface is torn up (the dock draining). */
    setTurbulence(k) {
      uniforms.uTurb.value = k;
    },
    setDetail(high) {
      uniforms.uHigh.value = high ? 1 : 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
