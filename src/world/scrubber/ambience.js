/** Light shafts and drifting motes for the Scrubber Halls: one additive draw call each, no lights. */
import * as THREE from 'three';

const SHAFT_VERT = `
attribute vec3 aColor;
attribute float aGain;
varying vec2 vUv; varying vec3 vColor; varying float vGain; varying float vNear;
void main() {
  vUv = uv; vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // Fade a card that is seen edge on, or that the lens is about to pass through.
  vec3 n = normalize(normalMatrix * normal);
  vGain = aGain * smoothstep(0.05, 0.55, abs(dot(n, normalize(mv.xyz))));
  vNear = smoothstep(0.6, 3.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const SHAFT_FRAG = `
uniform float uTime;
varying vec2 vUv; varying vec3 vColor; varying float vGain; varying float vNear;
void main() {
  float side = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
  float fall = vUv.y * vUv.y * 0.75 + 0.25 * vUv.y;
  float bands = 0.8 + 0.2 * sin(vUv.x * 21.0 + uTime * 0.13) * sin(vUv.x * 9.0 - uTime * 0.09);
  gl_FragColor = vec4(vColor * side * fall * bands * vGain * vNear, 1.0);
}`;

/** shafts: { top: [x, y, z], bottom: [x, y, z], width, spread?, color, gain, across: [x, z] }. */
export function createLightShafts(shafts, layer) {
  const pos = [];
  const nrm = [];
  const uv = [];
  const col = [];
  const gain = [];
  const c = new THREE.Color();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const side = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const s of shafts) {
    a.fromArray(s.top);
    b.fromArray(s.bottom);
    side.set(s.across[0], 0, s.across[1]).normalize();
    n.subVectors(a, b).cross(side).normalize();
    c.set(s.color);
    const w0 = s.width / 2;
    const w1 = w0 * (s.spread ?? 1.25);
    const quad = [
      [a.clone().addScaledVector(side, -w0), 0, 1],
      [b.clone().addScaledVector(side, -w1), 0, 0],
      [b.clone().addScaledVector(side, w1), 1, 0],
      [a.clone().addScaledVector(side, w0), 1, 1],
    ];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [p, u, v] = quad[i];
      pos.push(p.x, p.y, p.z);
      nrm.push(n.x, n.y, n.z);
      uv.push(u, v);
      col.push(c.r, c.g, c.b);
      gain.push(s.gain ?? 0.2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  geometry.setAttribute('aGain', new THREE.Float32BufferAttribute(gain, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.layers.set(layer);
  mesh.renderOrder = 5;
  return mesh;
}

const MOTE_VERT = `
attribute vec4 aSeed;
attribute vec3 aColor;
uniform float uTime;
uniform float uScale;
varying vec3 vColor; varying float vAlpha;
void main() {
  vec3 p = position;
  p.x += sin(uTime * aSeed.y + aSeed.x * 6.283) * 0.7;
  p.z += cos(uTime * aSeed.y * 0.8 + aSeed.x * 12.0) * 0.7;
  p.y += sin(uTime * aSeed.y * 0.6 + aSeed.z * 6.283) * 0.5;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSeed.w * uScale / max(0.4, -mv.z), 1.0, 14.0);
  vAlpha = (0.55 + 0.45 * sin(uTime * 1.3 + aSeed.z * 20.0)) * smoothstep(0.4, 2.0, -mv.z) * smoothstep(34.0, 16.0, -mv.z);
  vColor = aColor;
}`;
const MOTE_FRAG = `
varying vec3 vColor; varying float vAlpha;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0);
  gl_FragColor = vec4(vColor, smoothstep(1.0, 0.1, d) * vAlpha);
}`;

/** volumes: { min: [x, y, z], max: [x, y, z], count, color, size }. */
export function createMotes(volumes, layer, rand) {
  const pos = [];
  const seed = [];
  const col = [];
  const c = new THREE.Color();
  for (const v of volumes) {
    c.set(v.color);
    for (let i = 0; i < v.count; i++) {
      pos.push(...v.min.map((lo, k) => lo + (v.max[k] - lo) * rand()));
      seed.push(rand(), 0.12 + rand() * 0.3, rand(), v.size * (0.6 + rand() * 0.9));
      col.push(c.r * (v.gain ?? 1), c.g * (v.gain ?? 1), c.b * (v.gain ?? 1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 720 } },
    vertexShader: MOTE_VERT,
    fragmentShader: MOTE_FRAG,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.layers.set(layer);
  points.renderOrder = 7;
  return points;
}
