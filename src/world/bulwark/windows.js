/**
 * The windows of Ration Blocks 15 to 19: every one of them is a room somebody is locked into. One quad per wall and one
 * shader: the panes, the light behind them, and people standing at the glass. `uUp` is how many of them have come to
 * look (0 at the start of the shift, 1 when everybody has seen it).
 */
import * as THREE from 'three';
import { BULWARK_FOG } from '../../render/bulwarkLights.js';
import { N } from '../transit/build.js';

export const CELL = Object.freeze({ w: 2.5, h: 4.6, from: 5.0 });

const VERT = `
attribute vec2 aWall;
varying vec2 vAt; varying float vWall; varying vec3 vWorld;
void main() {
  vAt = uv; vWall = aWall.x;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = `
uniform float uTime, uUp, uDensity, uHigh;
uniform vec3 uFog;
varying vec2 vAt; varying float vWall; varying vec3 vWorld;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
/** Head and shoulders at x, feet out of sight. */
float person(vec2 p, float tall) {
  float head = length((p - vec2(0.0, tall)) * vec2(1.12, 1.0)) - 0.135;
  float neck = box(p - vec2(0.0, tall - 0.17), vec2(0.06, 0.1), 0.03);
  float body = box(p - vec2(0.0, tall - 0.98), vec2(0.25, 0.74), 0.2);
  return min(min(head, neck), body);
}
void main() {
  float wall = floor(vWall + 0.5); // the hashes would turn its rounding errors into speckles
  vec2 cell = floor(vAt / vec2(${CELL.w.toFixed(2)}, ${CELL.h.toFixed(2)}));
  vec2 p = vAt - (cell + 0.5) * vec2(${CELL.w.toFixed(2)}, ${CELL.h.toFixed(2)});
  float far = distance(vWorld, cameraPosition);
  float px = max(fwidth(vAt.x), fwidth(vAt.y));
  float pane = box(p, vec2(0.86, 1.16), 0.06);
  if (pane > 0.12) discard;
  float id = h21(cell + wall * 17.3);
  float id2 = h21(cell * 1.7 + wall * 5.1 + 3.0);
  float frame = smoothstep(-0.02 - px, 0.0, pane);
  // Lit or not: the later it gets, the more of them are.
  float lit = smoothstep(id - 0.06, id + 0.02, mix(0.34, 1.05, uUp));
  vec3 warm = mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.76, 0.46), id2);
  vec3 tone = id2 > 0.86 ? vec3(0.42, 0.72, 1.0) : warm;
  float flick = id2 > 0.86 ? 0.8 + 0.2 * sin(uTime * (5.0 + id * 7.0)) : 1.0;
  float glow = 0.55 + 0.45 * smoothstep(-1.2, 1.1, p.y); // the lamp hangs from the ceiling
  float deep = 1.0 - 0.35 * smoothstep(0.2, 0.9, abs(p.x));
  vec3 room = tone * glow * deep * flick * mix(0.85, 1.35, id);
  // A shelf, a bunk or a lamp: something in the room, so no two are the same.
  room *= 1.0 - 0.5 * step(0.6, id2) * step(p.y, -0.42 + 0.3 * id) * step(0.1, p.x * (id > 0.5 ? 1.0 : -1.0));
  room += tone * 1.6 * smoothstep(0.16, 0.04, length(p - vec2((id - 0.5) * 0.8, 0.86)));
  if (uHigh > 0.5 || far < 60.0) {
    float n = h21(cell + 9.0 + wall);
    float come = smoothstep(n * 0.8, n * 0.8 + 0.12, 0.42 + 0.7 * uUp);
    float sway = 0.03 * sin(uTime * (0.7 + n) + n * 40.0);
    float a = person(p - vec2((n - 0.5) * 0.8 + sway, -1.25), 1.36 + 0.22 * id2);
    float b = person(p - vec2((n - 0.5) * 0.8 + (n > 0.5 ? -0.5 : 0.5) - sway, -1.25), 0.95 + 0.45 * id);
    float who = smoothstep(px + 0.01, -px - 0.01, a) + step(0.45, id) * smoothstep(px + 0.01, -px - 0.01, b);
    room = mix(room, tone * 0.045, clamp(who, 0.0, 1.0) * come);
    // Hands and foreheads leave the glass brighter where the light comes past them.
    room *= 0.9 + 0.1 * smoothstep(0.0, 0.2, a);
  }
  // Mesh in the glass, the mark of a ration block.
  float mesh = uHigh > 0.5 ? smoothstep(0.03, 0.0, min(abs(fract(p.x * 5.0) - 0.5), abs(fract(p.y * 5.0) - 0.5)) - 0.02) * smoothstep(42.0, 14.0, far) : 0.0;
  vec3 dark = vec3(0.010, 0.014, 0.019) + vec3(0.03, 0.045, 0.06) * smoothstep(0.4, 1.1, p.y + p.x * 0.4);
  vec3 c = mix(dark, room * 0.92, lit) * (1.0 - 0.35 * mesh);
  c = mix(c, vec3(0.03, 0.034, 0.038), frame);
  c = mix(c, vec3(0.03, 0.034, 0.038), smoothstep(0.045 + px, 0.03, abs(p.x)) * 0.9);
  float f = uDensity * far;
  c = mix(uFog * mix(1.0, 0.7, smoothstep(2.0, 18.0, vWorld.y)), c, exp(-f * f));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** walls: [{ from: [x, z], to: [x, z], top }]: the pane side is on the left when you walk from `from` to `to`. */
export function createWindows({ walls, timeUniform }) {
  const [pos, uv, wall, normal] = [[], [], [], []];
  walls.forEach((w, n) => {
    const len = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);
    for (const [i, k] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const y = k ? w.top : CELL.from;
      pos.push(w.from[0] + (w.to[0] - w.from[0]) * i, y, w.from[1] + (w.to[1] - w.from[1]) * i);
      uv.push(len * i, y - CELL.from);
      wall.push(n + 1, 0);
      normal.push((w.from[1] - w.to[1]) / len, 0, (w.to[0] - w.from[0]) / len); // for the ambient occlusion pass
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aWall', new THREE.Float32BufferAttribute(wall, 2));
  const uniforms = { uTime: timeUniform, uUp: { value: 0 }, uHigh: { value: 1 }, uDensity: { value: BULWARK_FOG.density }, uFog: { value: new THREE.Color(BULWARK_FOG.now) } };
  const material = new THREE.ShaderMaterial({ name: 'BlockWindows', uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'l7-windows';
  mesh.layers.set(N);
  mesh.frustumCulled = false;
  return {
    mesh,
    uniforms,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
