/**
 * Instanced billboard steam: soft noise puffs blown along a jet direction, all motion in the vertex
 * shader (one draw call per system, one time uniform). Used for vents, leaking pipes, the purge and
 * the haze that spills out of the crew hatch.
 *
 * createSteamSystem({ jets, high }) -> { object, update(t), setStrength(v), setDetail(high), dispose() }
 * Jet: { x, y, z, dir: [x, y, z], length = 3, size = 0.5, spread = 0.35, rate = 0.5, color = '#c8d4dc', opacity = 0.3 }
 */
import * as THREE from 'three';

const PUFFS = 16;

const VERT = `
attribute vec4 aOrigin;  // xyz, start size
attribute vec4 aDir;     // direction * length, spread
attribute vec4 aSeed;    // phase, rate, random, opacity
attribute vec3 aColor;
uniform float uTime;
uniform float uStrength;
varying vec2 vUv; varying float vLife; varying float vRand; varying float vAlpha; varying vec3 vColor;
float hh(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float cycle = uTime * aSeed.y + aSeed.x;
  float life = fract(cycle);
  float k = floor(cycle) + aSeed.z * 31.0;
  float out1 = 1.0 - (1.0 - life) * (1.0 - life); // fast off the nozzle, then hangs
  vec3 j = vec3(hh(k + 1.3), hh(k + 2.7), hh(k + 4.1)) - 0.5;
  vec3 c = aOrigin.xyz + aDir.xyz * out1 * (0.55 + 0.45 * uStrength) + j * aDir.w * (0.15 + life * 2.0);
  c.y += life * life * 0.7 * aOrigin.w;
  float dim = aOrigin.w * (0.45 + life * 2.6) * (0.7 + 0.3 * uStrength);
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  float spin = aSeed.z * 6.283 + uTime * 0.35 * (aSeed.z - 0.5);
  mat2 rot = mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
  mv.xy += rot * position.xy * dim;
  gl_Position = projectionMatrix * mv;
  // Depth is taken a little nearer than the card stands, so a wall behind it does not slice it off in a line.
  vec4 near = projectionMatrix * vec4(mv.xy, min(mv.z + 0.5 * dim, -0.12), 1.0);
  gl_Position.z = near.z / near.w * gl_Position.w;
  vUv = uv; vLife = life; vRand = aSeed.z; vColor = aColor;
  // Fade out against the lens so a puff never fills the screen.
  vAlpha = aSeed.w * uStrength * smoothstep(0.3, 1.8, -mv.z);
}`;

const FRAG = `
uniform float uTime;
varying vec2 vUv; varying float vLife; varying float vRand; varying float vAlpha; varying vec3 vColor;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float r = length(vUv * 2.0 - 1.0);
  float n = vn(vUv * 3.0 + vec2(vRand * 29.0, -uTime * 0.5)) * 0.65 + vn(vUv * 6.6 + vec2(uTime * 0.25, vRand * 11.0)) * 0.35;
  float a = smoothstep(0.0, 0.85, 1.0 - r + (n - 0.55) * 0.95);
  a *= smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
  if (a * vAlpha < 0.003) discard;
  gl_FragColor = vec4(vColor * (0.7 + n * 0.5), a * vAlpha);
}`;

const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function createSteamSystem({ jets, high = true, layer = 0 }) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const origin = [];
  const dir = [];
  const seed = [];
  const color = [];
  const c = new THREE.Color();
  // Interleaved across jets, so trimming instanceCount for Low thins every jet evenly.
  for (let i = 0; i < PUFFS; i++) {
    jets.forEach((jet, k) => {
      const n = i * 37 + k * 101;
      const len = jet.length ?? 3;
      const d = jet.dir ?? [0, 1, 0];
      origin.push(jet.x, jet.y, jet.z, jet.size ?? 0.5);
      dir.push(d[0] * len, d[1] * len, d[2] * len, jet.spread ?? 0.35);
      seed.push((i + hash(n) * 0.6) / PUFFS, (jet.rate ?? 0.5) * (0.8 + hash(n + 1) * 0.4), hash(n + 2), jet.opacity ?? 0.3);
      c.set(jet.color ?? '#c8d4dc');
      color.push(c.r, c.g, c.b);
    });
  }
  geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(origin), 4));
  geo.setAttribute('aDir', new THREE.InstancedBufferAttribute(new Float32Array(dir), 4));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(color), 3));
  const total = PUFFS * jets.length;
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uStrength: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  const object = new THREE.Mesh(geo, material);
  object.name = 'steam';
  object.frustumCulled = false;
  object.renderOrder = 6;
  object.layers.set(layer);

  function setDetail(isHigh) {
    geo.instanceCount = isHigh ? total : Math.ceil(total * 0.45);
  }
  setDetail(high);

  return {
    object,
    setDetail,
    update(t) {
      material.uniforms.uTime.value = t;
    },
    /** 0 hides the system; above 1 is a purge. */
    setStrength(v) {
      material.uniforms.uStrength.value = v;
      object.visible = v > 0.01;
    },
    dispose() {
      geo.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}
