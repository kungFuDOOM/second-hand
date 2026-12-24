/** Falling water for the 2650 Spine: every sheet in one mesh and one draw call, all motion in the shader. */
import * as THREE from 'three';

const VERT = `
attribute vec4 aSheet; // width, height, seed, gain
varying vec2 vUv; varying vec4 vSheet; varying float vNear; varying float vFog;
void main() {
  vUv = uv; vSheet = aSheet;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNear = smoothstep(0.5, 3.0, -mv.z);
  vFog = exp(-0.00035 * mv.z * mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform float uTime;
uniform float uFlow;
varying vec2 vUv; varying vec4 vSheet; varying float vNear; varying float vFog;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float down = (1.0 - vUv.y) * vSheet.y;          // metres fallen
  float x = vUv.x * vSheet.x + vSheet.z * 17.0;
  float fall = sqrt(down + 0.4);                  // it speeds up, so the streaks stretch
  float t = uTime * 1.9;
  float ropes = vn(vec2(x * 2.6, fall * 1.7 - t)) * 0.6 + vn(vec2(x * 7.5, fall * 3.1 - t * 1.7)) * 0.4;
  float fine = vn(vec2(x * 19.0, fall * 5.0 - t * 2.6));
  float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
  float body = smoothstep(0.62 - 0.3 * uFlow, 0.95, ropes + 0.25 * fine) * edge;
  float mist = smoothstep(0.72, 1.0, 1.0 - vUv.y) * edge * 0.5 * (0.6 + 0.4 * ropes);
  float a = clamp(body * 0.62 + mist, 0.0, 0.85) * vSheet.w * vNear * vFog * min(1.0, 0.45 + 0.55 * uFlow);
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.10, 0.19, 0.25), vec3(0.46, 0.60, 0.68), body * (0.5 + 0.5 * fine) + mist * 0.5);
  gl_FragColor = vec4(col, a);
}`;

/** sheets: { x, z, top, bottom, width, turn = 0 (yaw), gain = 1 }. */
export function createWaterfalls(sheets, layer) {
  const pos = [];
  const uv = [];
  const sheet = [];
  sheets.forEach((s, i) => {
    const ux = Math.cos(s.turn ?? 0) * s.width * 0.5;
    const uz = Math.sin(s.turn ?? 0) * s.width * 0.5;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const k = u * 2 - 1;
      pos.push(s.x + ux * k, v ? s.top : s.bottom, s.z + uz * k);
      uv.push(u, v);
      sheet.push(s.width, s.top - s.bottom, i * 0.37 + 0.13, s.gain ?? 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aSheet', new THREE.Float32BufferAttribute(sheet, 4));
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFlow: { value: 0.4 } },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'spine-waterfalls';
  mesh.layers.set(layer);
  mesh.renderOrder = 4;
  return {
    mesh,
    /** `flow` 0..1: a trickle to a full spill. */
    update(t, flow) {
      material.uniforms.uTime.value = t;
      material.uniforms.uFlow.value = flow;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
