/**
 * Level 5's own particles, all motion in the vertex shader. One draw call for the era in view, plus one while a
 * burst is alive:
 *   2411  dust that lights up where the October sun falls through the north windows, and loose sheets of paper
 *   2650  sixty years of dust, white under the lamp wells and all but gone beside them, ash, sparks off dead
 *         cable, cold vapour on the floor and shards of glitch
 *   burst 'glitch' (a tether crossing or snapping), 'paper', 'sparks'
 *
 * The air follows the camera: every particle lives in a box that wraps round it, so a few hundred fill a level
 * 150 m long. Colour goes out premultiplied: alpha 0 adds light, alpha 1 covers.
 */
import * as THREE from 'three';
import { CELLS, CORE, DECON, INTAKE, ORIGIN_X } from '../world/recovery/layout.js';
import { NOW_KEY, THEN_KEY } from '../render/recoveryLights.js';

const LAYER_THEN = 1;
const LAYER_NOW = 2;

export const KIND = Object.freeze({ dust: 0, paper: 1, ash: 2, spark: 3, vapour: 4, shard: 5, grit: 6 });
/** Particles per era at full density: { kind: [count, smallest, largest size in metres] }. */
export const AIR = Object.freeze({
  0: Object.freeze({ dust: [230, 0.012, 0.032], paper: [16, 0.17, 0.23] }),
  1: Object.freeze({ grit: [210, 0.01, 0.026], ash: [130, 0.016, 0.05], spark: [42, 0.008, 0.016], vapour: [16, 1.7, 3.0], shard: [22, 0.05, 0.3] }),
});
export const BURSTS = Object.freeze({ glitch: Object.freeze({ id: 0, seconds: 0.6 }), paper: Object.freeze({ id: 1, seconds: 3.4 }), sparks: Object.freeze({ id: 2, seconds: 0.95 }) });
const SLOTS = 6; // bursts alive at once; the oldest makes room
const PER_BURST = 34;

/** Share of the particles drawn. */
export function airDensity(tier, mode = 'Auto') {
  if (tier === 'Low') return 0.4;
  return mode === 'Medium' ? 0.7 : 1;
}

/** Every kind spread evenly through the draw order, so cutting the count thins them all alike. */
export function airOrder(kinds) {
  const list = [];
  for (const [name, [count, lo, hi]] of Object.entries(kinds)) for (let i = 0; i < count; i++) list.push({ name, i, lo, hi, at: (i + 0.5) / count });
  return list.sort((a, b) => a.at - b.at);
}

/** The slot a new burst takes: a free one, else the oldest. `ages` holds seconds, below 0 when free. */
export function pickSlot(ages) {
  let best = 0;
  for (let i = 0; i < ages.length; i++) {
    if (ages[i] < 0) return i;
    if (ages[i] > ages[best]) best = i;
  }
  return best;
}

/** Room table for the sun test: [east end, half width, sill, window head]. Sills as in recoveryLevel.js. */
export const SUN_ROOMS = Object.freeze([[INTAKE, 2.7], [CELLS, 5.3], [DECON, 2.8], [CORE, 5.3]].map(([r, sill]) => Object.freeze([r.maxX + 0.3, r.halfZ, sill, r.height - 0.9])));

/** The lamp wells in the 2650 roof, [x0, x1, z0, z1] from the level's west end. As cut by recoveryLevel.js (WELLS). */
export const LAMP_WELLS = Object.freeze([
  [3.0, 5.4, -1.3, 1.3], [11.4, 13.4, -4.6, -2.2], [11.4, 13.4, 2.0, 4.4], [20.6, 23.8, -6.6, -4.2], [20.6, 23.8, 1.0, 3.2], [29.4, 31.6, -2.4, 0.6],
  [39, 42, -7, -4], [39, 42, 3, 6], [47, 50, -1.8, 1.8], [54.4, 57.2, -9.4, -6.4], [54.4, 57.2, 4.4, 7.4], [61.6, 64.6, -3.6, 0], [69.4, 72, -7.4, -4.8], [69.4, 72, 2.4, 5.2],
  [76.4, 78.8, -3.4, -0.8], [76.4, 78.8, 1.2, 3.6], [86.4, 89.4, -8.6, -6.0], [86.4, 89.4, 3.0, 5.4], [92.2, 94.4, -2.4, 0.4], [99.4, 102, -3.8, -1.2], [99.4, 102, 1.6, 4.2],
  [107.6, 110.4, -6, -2.8], [107.6, 110.4, 2, 5.2], [114.8, 117.4, -2.6, 0.8], [120.6, 125.4, -13.4, -10], [120.6, 125.4, -3.6, 1.2], [120.6, 125.4, 6.4, 9.6], [130.4, 133.6, -7.4, -4], [130.4, 133.6, 3, 6.4], [136.6, 139, -2.6, 0.8],
].map(Object.freeze));

const COMMON_VERT = /* glsl */ `
varying vec2 vUv;
varying vec4 vTint;  // linear colour, opacity
varying vec2 vKind;  // kind, random
float h1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
/** Puts a tumbling card corner into the world. */
vec3 tumble(vec2 corner, float a, float b, out vec3 face) {
  vec3 x = normalize(vec3(cos(a), 0.45 * sin(b), sin(a)));
  vec3 y = normalize(cross(x, vec3(0.3 * cos(b), 0.25, sin(b) + 1.2)));
  face = cross(x, y);
  return x * corner.x + y * corner.y;
}
`;

const AIR_VERT = /* glsl */ `
attribute vec4 aSeed; // place in the box 0..1, random
attribute vec3 aKind; // kind, size, second random
uniform float uTime;
uniform float uDark;
uniform float uCalm;
uniform vec4 uRooms[4];
uniform vec3 uSun;    // toward the sun
uniform vec3 uWork;   // toward the 2650 lamps
uniform vec4 uWells[${LAMP_WELLS.length}]; // x0, x1, z0, z1
${COMMON_VERT}
vec4 roomAt(float x) {
  vec4 room = uRooms[3];
  if (x < uRooms[2].x) room = uRooms[2];
  if (x < uRooms[1].x) room = uRooms[1];
  if (x < uRooms[0].x) room = uRooms[0];
  return room;
}
/** 1 in the light of a lamp well, traced back up to the hole in the roof. */
float underLamp(vec3 p) {
  vec2 at = p.xz + uWork.xz * ((roomAt(p.x).w + 0.9 - p.y) / uWork.y);
  float lit = 0.0;
  for (int i = 0; i < ${LAMP_WELLS.length}; i++) {
    vec4 w = uWells[i];
    vec2 inside = smoothstep(vec2(-0.1), vec2(0.15), min(at - w.xz, w.yw - at));
    lit = max(lit, inside.x * inside.y);
  }
  return lit;
}
/** 1 where the sun comes in through a north window, traced back to the wall. */
float sunlit(vec3 p) {
  vec4 room = roomAt(p.x);
  float y = p.y + (p.z + room.y) * uSun.y / max(-uSun.z, 0.05);
  return smoothstep(room.z, room.z + 0.5, y) * (1.0 - smoothstep(room.w - 0.5, room.w, y));
}
void main() {
  float kind = aKind.x;
  float size = aKind.y;
  float r = aSeed.w;
  float r2 = aKind.z;
  vec3 box = vec3(26.0, 7.0, 24.0);
  vec3 drift = vec3(0.0);
  vec3 seed = aSeed.xyz;
  float t = uTime;
  float cycle = 0.0; // sparks: seconds since this one was struck
  if (kind < 0.5) drift = vec3(0.05 + 0.08 * r, -0.03 - 0.04 * r2, 0.05 * (r - 0.5));
  else if (kind < 1.5) drift = vec3(0.3 * (r - 0.5), -0.2 - 0.16 * r2, 0.12 * (r2 - 0.5));
  else if (kind < 2.5) drift = vec3(0.14, -0.12 - 0.16 * r2, -0.1 * r);
  else if (kind < 3.5) {
    float beat = t * 0.31 + r;
    cycle = fract(beat) / 0.31;
    seed.x = fract(seed.x + h1(floor(beat) + r * 13.0));
    seed.z = fract(seed.z + h1(floor(beat) + r * 29.0));
  } else if (kind < 4.5) {
    box = vec3(30.0, 1.0, 28.0);
    drift = vec3(0.16 * (r - 0.3), 0.0, 0.12 * (r2 - 0.5));
  } else if (kind > 5.5) {
    drift = vec3(0.04 + 0.05 * r, -0.02 - 0.03 * r2, 0.05 * (r - 0.5));
  } else {
    float hop = floor(t * mix(7.0, 1.5, uCalm) + r * 7.0);
    seed.x = fract(seed.x + floor(hop / 9.0) * 0.37);
    cycle = step(mix(0.72, 0.62, uDark), h1(hop + r * 71.0)); // on or off, in hard steps
  }
  vec3 home = seed * box + drift * t;
  vec2 rel = mod(home.xz - cameraPosition.xz + 0.5 * box.xz, box.xz) - 0.5 * box.xz;
  float y = mod(home.y, box.y);
  vec3 p = vec3(cameraPosition.x + rel.x, y, cameraPosition.z + rel.y);
  vec2 rim = abs(rel) / box.xz;
  float show = 1.0 - smoothstep(0.34, 0.49, max(rim.x, rim.y));
  show *= smoothstep(0.0, 0.25, y) * (1.0 - smoothstep(box.y - 0.6, box.y, y));

  vec2 corner = position.xy;
  vec3 color = vec3(0.0);
  float alpha = 1.0;
  vec4 mv;
  if (kind < 0.5) {
    p.x += sin(t * (0.3 + 0.3 * r) + r2 * 40.0) * 0.35;
    p.z += cos(t * (0.24 + 0.3 * r2) + r * 40.0) * 0.35;
    float sun = sunlit(p);
    color = vec3(1.0, 0.72, 0.4) * (0.1 + 1.25 * sun);
    alpha = 0.6 + 0.4 * sin(t * 1.1 + r * 30.0);
    mv = viewMatrix * vec4(p, 1.0);
    mv.xy += corner * size * (1.0 + 0.6 * sun);
  } else if (kind < 1.5) {
    p.x += sin(t * 0.9 + r * 30.0) * 0.5;
    p.z += cos(t * 0.7 + r2 * 30.0) * 0.4;
    vec3 face;
    p += tumble(corner * vec2(1.0, 1.41) * size * show, t * (0.5 + r) + r * 20.0, t * (0.8 + r2) + r2 * 20.0, face);
    float lit = abs(dot(face, uSun));
    color = vec3(0.86, 0.74, 0.54) * (0.1 + (0.16 + 0.95 * sunlit(p)) * (0.25 + 0.75 * lit));
    show = step(0.02, show);
    mv = viewMatrix * vec4(p, 1.0);
  } else if (kind < 2.5) {
    p.x += sin(t * 0.7 + r * 30.0) * 0.4;
    vec3 face;
    p += tumble(corner * vec2(1.0, 0.7) * size, t * (0.9 + r) + r * 20.0, t * 1.3 + r2 * 20.0, face);
    color = mix(vec3(0.085, 0.09, 0.095), vec3(0.03, 0.036, 0.042), uDark) * (0.5 + 0.5 * abs(face.y));
    alpha = 0.85;
    mv = viewMatrix * vec4(p, 1.0);
  } else if (kind < 3.5) {
    // Struck off the ceiling in clusters: the instances of one cluster share their place and beat.
    float fall = min(cycle, 1.3);
    vec3 v = vec3((r2 - 0.5) * 2.2, 0.6 - 9.0 * fall, (h1(r2 * 17.0) - 0.5) * 2.2);
    p.y = 6.2 + 0.6 * fall - 4.5 * fall * fall;
    p.xz += v.xz * fall;
    show = step(cycle, 1.18) * step(0.02, p.y) * (1.0 - smoothstep(0.5, 1.15, cycle));
    show *= step(0.45 - 0.2 * uDark, h1(floor(t * 0.31 + r) * 3.0 + r * 53.0));
    mv = viewMatrix * vec4(p, 1.0);
    vec2 along = (mat3(viewMatrix) * v).xy;
    along /= max(length(along), 0.001);
    mv.xy += along * corner.y * (0.05 + 0.014 * abs(v.y)) + vec2(-along.y, along.x) * corner.x * size;
    color = mix(vec3(3.4, 2.3, 1.1), vec3(2.2, 0.55, 0.1), clamp(cycle, 0.0, 1.0));
  } else if (kind < 4.5) {
    p.y = 0.3 + 0.5 * r;
    show = 1.0 - smoothstep(0.3, 0.48, max(rim.x, rim.y));
    mv = viewMatrix * vec4(p, 1.0);
    float turn = r * 6.283 + t * 0.06 * (r2 - 0.5);
    mv.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * corner * vec2(size, size * 0.62);
    color = vec3(0.05, 0.072, 0.086) * (1.0 - 0.55 * uDark);
    alpha = 0.17 * smoothstep(1.4, 4.0, -mv.z);
  } else if (kind > 5.5) {
    p.x += sin(t * (0.22 + 0.25 * r) + r2 * 40.0) * 0.3;
    p.z += cos(t * (0.2 + 0.25 * r2) + r * 40.0) * 0.3;
    float lamp = underLamp(p) * (1.0 - uDark);
    color = vec3(0.68, 0.86, 1.0) * (0.035 + 1.15 * lamp);
    alpha = 0.6 + 0.4 * sin(t * 0.9 + r * 30.0);
    mv = viewMatrix * vec4(p, 1.0);
    mv.xy += corner * size * (1.0 + 0.7 * lamp);
  } else {
    p.y = 0.2 + seed.y * 4.2;
    show = (1.0 - smoothstep(0.34, 0.49, max(rim.x, rim.y))) * cycle;
    mv = viewMatrix * vec4(p, 1.0);
    mv.xy += corner * vec2(size, 0.008 + 0.014 * r);
    color = mix(vec3(0.12, 0.8, 0.86), vec3(0.8, 0.95, 1.0), step(0.8, r2)) * mix(0.55, 0.3, uCalm);
  }
  show *= smoothstep(0.35, 0.9, -mv.z);
  gl_Position = projectionMatrix * mv;
  if (kind > 3.5 && kind < 4.5) {
    // Depth from a little nearer than the card stands, so the floor does not cut it off in a line.
    vec4 near = projectionMatrix * vec4(mv.xy, min(mv.z + 0.9, -0.12), 1.0);
    gl_Position.z = near.z / near.w * gl_Position.w;
  }
  if (show < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // off screen: costs no pixels
  vUv = uv;
  vTint = vec4(color, alpha * show);
  vKind = vec2(kind, r2);
}`;

const BURST_VERT = /* glsl */ `
attribute vec4 aSeed; // four randoms
attribute vec2 aSlot; // burst, place in it 0..1
uniform vec4 uBurst[${SLOTS}];     // place, age in seconds (below 0: free)
uniform vec2 uBurstLook[${SLOTS}]; // kind of burst, random
uniform float uCalm;
${COMMON_VERT}
void main() {
  int slot = int(aSlot.x + 0.5);
  vec4 b = uBurst[slot];
  vec2 look = uBurstLook[slot];
  float age = max(b.w, 0.0);
  float show = step(0.0, b.w);
  vec4 s = fract(aSeed + look.y);
  float around = s.x * 6.283;
  vec2 corner = position.xy;
  vec3 p = b.xyz;
  vec3 color = vec3(0.0);
  float kind = 5.0;
  vec4 mv;
  if (look.x < 0.5) {
    // Glitch: a man's outline torn into slices that jump apart in hard steps. The place is at his feet.
    float q = floor(age * 26.0) / 26.0;
    float k = q / ${BURSTS.glitch.seconds.toFixed(2)};
    float out1 = 1.0 - (1.0 - k) * (1.0 - k);
    float side = (h1(floor(age * 26.0) + s.y * 37.0) - 0.5) * 0.35;
    p += vec3(cos(around) * (0.28 + out1 * (0.3 + 1.1 * s.z)), 0.08 + s.y * 1.85 + side * 0.4, sin(around) * (0.28 + out1 * (0.3 + 1.1 * s.z)));
    show *= step(k * 0.9, s.w) * (1.0 - k);
    mv = viewMatrix * vec4(p, 1.0);
    mv.x += side;
    mv.xy += corner * vec2(0.1 + 0.42 * s.z, 0.014 + 0.03 * s.w);
    color = mix(vec3(0.16, 1.5, 1.6), vec3(1.7, 1.8, 1.9), step(0.72, s.w)) * mix(1.0, 0.35, uCalm);
  } else if (look.x < 1.5) {
    // Paper: thrown up and out, then it sails down.
    kind = 1.0;
    show *= step(aSlot.y, 0.5) * (1.0 - smoothstep(2.6, 3.3, age));
    float slow = 1.0 - exp(-2.6 * age);
    p += vec3(cos(around), 0.0, sin(around)) * slow * (0.5 + 1.5 * s.y);
    p.y += slow * (0.5 + 0.9 * s.z) - 0.42 * max(age - 0.35, 0.0);
    p.x += sin(age * 2.6 + s.w * 9.0) * 0.14 * slow;
    p.y = max(p.y, 0.03);
    vec3 face;
    p += tumble(corner * vec2(1.0, 1.41) * (0.17 + 0.06 * s.w) * step(0.004, show), age * (1.6 + 2.0 * s.z) + around, age * 2.1 + s.w * 9.0, face);
    color = vec3(0.62, 0.52, 0.37) * (0.35 + 0.65 * abs(face.y));
    mv = viewMatrix * vec4(p, 1.0);
  } else {
    kind = 3.0;
    float speed = 1.4 + 3.6 * s.y;
    vec3 v = vec3(cos(around) * speed, 1.0 + 3.0 * s.z, sin(around) * speed);
    p += v * age * (1.0 - 0.35 * age);
    p.y -= 4.6 * age * age;
    v.y -= 9.2 * age;
    p.y = max(p.y, 0.02);
    show *= 1.0 - smoothstep(0.25 + 0.4 * s.w, 0.9, age);
    mv = viewMatrix * vec4(p, 1.0);
    vec2 along = (mat3(viewMatrix) * v).xy;
    along /= max(length(along), 0.001);
    mv.xy += along * corner.y * 0.13 + vec2(-along.y, along.x) * corner.x * 0.014;
    color = mix(vec3(4.0, 2.8, 1.3), vec3(2.2, 0.5, 0.1), clamp(age * 1.4, 0.0, 1.0));
  }
  show *= smoothstep(0.2, 0.6, -mv.z);
  gl_Position = projectionMatrix * mv;
  if (show < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vUv = uv;
  vTint = vec4(color, show);
  vKind = vec2(kind, s.w);
}`;

const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vTint;
varying vec2 vKind;
float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float kind = vKind.x;
  vec2 q = vUv * 2.0 - 1.0;
  vec3 color = vTint.rgb;
  float a = 1.0;
  float cover = 0.0; // 0 adds light, 1 hides what is behind
  if (kind < 0.5 || kind > 5.5) {
    a = smoothstep(1.0, 0.15, length(q));
  } else if (kind < 1.5) {
    // A typed page: margins, lines of uneven length, a heading.
    float line = step(0.5, fract(vUv.y * 15.0));
    float words = step(0.3, noise(vec2(vUv.x * 26.0, floor(vUv.y * 15.0) * 7.0 + vKind.y * 60.0)));
    float page = step(0.12, vUv.x) * step(vUv.x, 0.6 + 0.28 * h2(vec2(floor(vUv.y * 15.0), vKind.y))) * step(0.1, vUv.y) * step(vUv.y, 0.9);
    color *= 1.0 - 0.5 * line * words * page;
    cover = 1.0;
  } else if (kind < 2.5) {
    a = smoothstep(1.0, 0.7, length(q) + 0.5 * noise(vUv * 4.0 + vKind.y * 20.0));
    cover = 1.0;
  } else if (kind < 3.5) {
    a = (1.0 - abs(q.x)) * smoothstep(-1.0, 0.7, q.y) * smoothstep(1.0, 0.85, q.y);
  } else if (kind < 4.5) {
    float n = noise(vUv * 3.1 + vKind.y * 31.0) * 0.65 + noise(vUv * 6.7 - vKind.y * 17.0) * 0.35;
    a = smoothstep(0.0, 0.9, 1.0 - length(q) + (n - 0.5) * 0.8);
    cover = 1.0;
  } else {
    a = 0.55 + 0.45 * step(0.4, h2(vec2(floor(vUv.x * 9.0), vKind.y)));
  }
  a *= vTint.a;
  if (a < 0.003) discard;
  // Toned before it is premultiplied: on the straight-to-canvas path nothing comes after this.
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`;

const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function createRecoveryFx({ scene, settings }) {
  const root = new THREE.Group();
  root.name = 'recovery-fx';
  root.userData.skipAO = true;
  const quad = new THREE.PlaneGeometry(1, 1);
  const instanced = () => {
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    return geo;
  };
  const attribute = (geo, name, data, size) => geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size));
  const shared = { uTime: { value: 0 }, uDark: { value: 0 }, uCalm: { value: 0 } };
  const material = (name, vertexShader, uniforms) => new THREE.ShaderMaterial({
    name, vertexShader, fragmentShader: FRAG, uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const add = (geo, mat, layer, name) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.layers.set(layer);
    mesh.frustumCulled = false; // the shader decides where it is
    mesh.renderOrder = 7;
    mesh.userData.skipAO = true;
    root.add(mesh);
    return mesh;
  };

  // --- The air of both eras: one material, one geometry each ---
  const airMat = material('RecoveryAir', AIR_VERT, {
    ...shared,
    uRooms: { value: SUN_ROOMS.map((r) => new THREE.Vector4(...r)) },
    uSun: { value: new THREE.Vector3(...THEN_KEY).normalize() },
    uWork: { value: new THREE.Vector3(...NOW_KEY).normalize() },
    uWells: { value: LAMP_WELLS.map(([x0, x1, z0, z1]) => new THREE.Vector4(ORIGIN_X + x0, ORIGIN_X + x1, z0, z1)) },
  });
  const air = [0, 1].map((era) => {
    const seed = [];
    const kind = [];
    airOrder(AIR[era]).forEach(({ name, i, lo, hi }, n) => {
      // Sparks come seven to a cluster: same place, same beat, their own way out.
      const base = name === 'spark' ? Math.floor(i / 7) * 53 + 7 : n * 11 + era * 5000;
      seed.push(hash(base), hash(base + 1), hash(base + 2), hash(base + 3));
      kind.push(KIND[name], lo + (hi - lo) * hash(n * 17 + 5), hash(n * 23 + 9));
    });
    const geo = instanced();
    attribute(geo, 'aSeed', seed, 4);
    attribute(geo, 'aKind', kind, 3);
    const mesh = add(geo, airMat, era === 0 ? LAYER_THEN : LAYER_NOW, `recovery-air-${era === 0 ? 'then' : 'now'}`);
    return { mesh, geo, total: kind.length / 3 };
  });

  // --- Bursts ---
  const uBurst = Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 0, 0, -1));
  const uBurstLook = Array.from({ length: SLOTS }, () => new THREE.Vector2(0, 0));
  const ages = new Float32Array(SLOTS).fill(-1);
  const spans = new Float32Array(SLOTS);
  const eras = new Uint8Array(SLOTS);
  const burstMat = material('RecoveryBurst', BURST_VERT, { uCalm: shared.uCalm, uBurst: { value: uBurst }, uBurstLook: { value: uBurstLook } });
  const burstGeo = instanced();
  {
    const seed = [];
    const slot = [];
    for (let s = 0; s < SLOTS; s++) {
      for (let i = 0; i < PER_BURST; i++) {
        const n = s * 97 + i * 7;
        seed.push(hash(n), hash(n + 1), hash(n + 2), hash(n + 3));
        slot.push(s, (i + 0.5) / PER_BURST);
      }
    }
    attribute(burstGeo, 'aSeed', seed, 4);
    attribute(burstGeo, 'aSlot', slot, 2);
    burstGeo.instanceCount = SLOTS * PER_BURST;
  }
  const bursts = add(burstGeo, burstMat, 0, 'recovery-bursts');
  bursts.renderOrder = 8;

  scene.add(root);

  let shown = false;
  let warming = false;
  let proxy = false;
  let timeline = 0;
  let live = 0;
  let dark = 0;
  let burstCount = 0;

  function syncVisible() {
    root.visible = (shown || warming) && !proxy;
    air[0].mesh.visible = warming || timeline === 0;
    air[1].mesh.visible = warming || timeline === 1;
    bursts.visible = warming || live > 0;
  }

  function clearBursts() {
    ages.fill(-1);
    for (const b of uBurst) b.w = -1;
    live = 0;
  }

  function setQuality(tier = settings?.quality) {
    const density = airDensity(tier, settings?.qualityMode);
    for (const a of air) a.geo.instanceCount = Math.ceil(a.total * density);
  }

  /** `pos`: at the feet for 'glitch', the thing itself for the others. Shows in the era it went off in. */
  function burst(kind, pos, { timeline: era = timeline } = {}) {
    const def = BURSTS[kind];
    if (!def || !pos) return false;
    const i = pickSlot(ages);
    ages[i] = 0;
    spans[i] = def.seconds;
    eras[i] = era;
    burstCount += 1;
    uBurst[i].set(pos.x, pos.y ?? 0, pos.z, era === timeline ? 0 : -1);
    uBurstLook[i].set(def.id, hash(burstCount * 3.7));
    live = Math.max(live, 1);
    syncVisible();
    return true;
  }

  function tick(dt) {
    shared.uCalm.value = settings?.state?.reducedFlash ? 1 : 0;
    if (!(dt > 0)) return;
    shared.uTime.value += dt;
    const d = shared.uDark;
    d.value += (dark - d.value) * Math.min(1, dt * 4);
    if (live === 0) return;
    live = 0;
    for (let i = 0; i < SLOTS; i++) {
      if (ages[i] < 0) continue;
      ages[i] += dt;
      if (ages[i] >= spans[i]) ages[i] = -1;
      else live += 1;
      uBurst[i].w = eras[i] === timeline ? ages[i] : -1;
    }
    if (live === 0) syncVisible();
  }

  setQuality();
  syncVisible();

  return {
    object: root,
    setVisible(visible) {
      shown = Boolean(visible);
      if (!shown) clearBursts();
      syncVisible();
    },
    /** Boot: both eras and one burst drawn, so their programs exist before play. */
    setWarmupVisible(visible, camera = null) {
      warming = Boolean(visible);
      clearBursts();
      if (warming && camera) uBurst[0].set(camera.position.x + 3, camera.position.y - 1, camera.position.z, 0.1);
      syncVisible();
    },
    setDepthProxy(on) {
      proxy = Boolean(on);
      syncVisible();
    },
    setQuality,
    setTimeline(t) {
      timeline = t === 1 ? 1 : 0;
      for (let i = 0; i < SLOTS; i++) uBurst[i].w = ages[i] >= 0 && eras[i] === timeline ? ages[i] : -1;
      syncVisible();
    },
    /** 0..1: ash and vapour go dark with the lamps, there is more torn cable and more glitch. */
    setBlackout(k, { immediate = false } = {}) {
      dark = Math.max(0, Math.min(1, Number(k) || 0));
      if (immediate) shared.uDark.value = dark;
    },
    burst,
    tick,
    getState: () => ({ visible: root.visible, timeline, live, dark, particles: air[timeline].geo.instanceCount }),
    dispose() {
      scene.remove(root);
      for (const a of air) a.geo.dispose();
      burstGeo.dispose();
      quad.dispose();
      airMat.dispose();
      burstMat.dispose();
    },
  };
}
