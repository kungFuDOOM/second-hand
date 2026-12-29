/**
 * What makes it Lantern Night: the lanterns (hung, carried and let go), the people, and the fireworks over the water.
 * Three draws and their shadows, all motion in the vertex shaders. The people have no collision: they step back from
 * whoever walks into them. The lanterns can also be shown in 2650, which is how the level ends.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BULWARK_FOG } from '../../render/bulwarkLights.js';
import { seededRandom } from '../scrubber/scrubberLevel.js';
import { N, T } from '../transit/build.js';
import { SHELL_CYCLE } from './festivalClock.js';
import { ORIGIN_X, QUAY_Z, STALLS, STAIRS, TOWER_POSTS } from './layout.js';

const X = (x) => ORIGIN_X + x;
const END = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
const HAZE = `
vec3 hazed(vec3 c, vec3 fog, float density, vec3 at) {
  float f = density * distance(at, cameraPosition);
  return mix(fog * mix(1.0, 0.7, smoothstep(2.0, 18.0, at.y)), c, exp(-f * f));
}`;

// ---------------------------------------------------------------------------------------------
// Lanterns
// ---------------------------------------------------------------------------------------------
const PAPER = ['#ff9a3c', '#ffb25a', '#ff7a30', '#ffc47a', '#ff5a3a', '#ffd9a0', '#f4e0c0'].map((c) => new THREE.Color(c));

function lanternGeometry() {
  // Ribbed paper between two wooden rings.
  const profile = [[0.0, -0.5], [0.13, -0.5], [0.15, -0.44], [0.3, -0.32], [0.37, -0.12], [0.38, 0.06], [0.32, 0.28], [0.16, 0.43], [0.13, 0.5], [0.0, 0.5]];
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 12);
}

const LANTERN_VERT = `
attribute vec4 aAt;   // place, size
attribute vec4 aLook; // colour, kind + phase (0 hung, 1 boat, 2 sky)
uniform float uTime, uWave;
varying vec3 vColor; varying vec2 vUv; varying vec3 vWorld; varying float vRim;
void main() {
  float kind = floor(aLook.w);
  float ph = fract(aLook.w) * 6.283;
  vec3 at = aAt.xyz;
  vec3 p = position * aAt.w;
  float fade = 1.0;
  if (kind > 1.5) {
    // Let go: it climbs, leans with the air off the sea, and is lost up there.
    float span = 74.0;
    float k = fract(ph * 0.159 + uTime * (0.012 + 0.006 * sin(ph * 3.0)));
    at.y += k * span;
    at.x += sin(uTime * 0.13 + ph) * 2.6 + k * 16.0;
    at.z += cos(uTime * 0.11 + ph * 2.0) * 2.2 - k * 9.0;
    fade = smoothstep(0.0, 0.03, k) * smoothstep(1.0, 0.8, k);
    p *= fade;
  } else if (kind > 0.5) {
    at.y += uWave * sin(uTime * 0.9 + at.x * 0.3);
  } else {
    // Hung by the top: it swings under the string.
    float a = 0.13 * sin(uTime * 1.3 + ph + at.x * 0.4) + 0.05 * sin(uTime * 2.9 + ph * 2.0);
    float y = p.y - 0.5 * aAt.w;
    p.x += sin(a) * -y;
    p.z += 0.6 * sin(a * 0.8 + 0.4 * sin(uTime + ph)) * -y * 0.5;
  }
  p *= smoothstep(0.9, 2.4, distance(cameraPosition, at)); // never inside the lens
  vec4 world = modelMatrix * vec4(at + p, 1.0);
  vWorld = world.xyz;
  vUv = uv;
  float pulse = 0.88 + 0.12 * sin(uTime * (3.1 + ph * 0.3) + ph * 5.0) * sin(uTime * 1.7 + ph);
  vColor = aLook.rgb * pulse * mix(1.0, 0.42, smoothstep(1.2, 2.6, aAt.w)); // the big ones glow, they do not glare
  vRim = abs(dot(normalize(normal), normalize(cameraPosition - world.xyz)));
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const LANTERN_FRAG = `
uniform float uDensity, uGain; uniform vec3 uFog;
varying vec3 vColor; varying vec2 vUv; varying vec3 vWorld; varying float vRim;
${HAZE}
void main() {
  // Brightest low in the paper, where the flame is; ribs and rings darker.
  float body = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.05, 0.45, vUv.y);
  float rib = 0.8 + 0.2 * smoothstep(0.0, 0.25, abs(fract(vUv.y * 9.0) - 0.5));
  vec3 c = vColor * (0.55 + 1.75 * body) * rib * mix(0.6, 1.15, vRim);
  c += vec3(1.0, 0.78, 0.42) * pow(body, 3.0) * pow(vRim, 2.5) * 1.5;
  float ring = max(step(vUv.y, 0.12), step(0.9, vUv.y));
  c = mix(c, vec3(0.05, 0.025, 0.012), ring);
  gl_FragColor = vec4(hazed(c * uGain, uFog, uDensity * 0.6, vWorld), 1.0);
  ${END}
}`;

export function createLanterns({ hung, lines, timeUniform, sky = 150 }) {
  const rand = seededRandom(24111008);
  const at = [];
  const look = [];
  const push = (x, y, z, size, kind, c = PAPER[Math.floor(rand() * PAPER.length)]) => {
    at.push(x, y, z, size);
    look.push(c.r, c.g, c.b, kind + rand() * 0.98);
  };
  const wire = [];
  for (const [a, b, sag, n] of lines) {
    let last = null;
    const steps = Math.max(8, n);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u), a[2] + (b[2] - a[2]) * u];
      if (last) wire.push(...last, ...p);
      last = p;
    }
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      push(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u) - 0.33, a[2] + (b[2] - a[2]) * u, 0.52 + rand() * 0.3, 0);
    }
  }
  for (const [x, y, z, s, kind = 0] of hung) push(x, y, z, s, kind);
  const still = at.length / 4;
  for (let i = 0; i < sky; i++) push(X(-20 + rand() * 170), 1 + rand() * 3, (i % 3 ? 30 + rand() * 70 : -16 + rand() * 40), 0.75 + rand() * 0.35, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  const base = lanternGeometry();
  geometry.index = base.index;
  for (const k of ['position', 'normal', 'uv']) geometry.setAttribute(k, base.attributes[k]);
  geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
  geometry.instanceCount = still + sky;
  const uniforms = { uTime: timeUniform, uWave: { value: 0.12 }, uDensity: { value: 0.0052 }, uGain: { value: 1 }, uFog: { value: new THREE.Color(BULWARK_FOG.then) } };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ name: 'PaperLanterns', uniforms, vertexShader: LANTERN_VERT, fragmentShader: LANTERN_FRAG }));
  mesh.name = 'l7-lanterns';
  mesh.layers.set(T);
  mesh.frustumCulled = false;
  mesh.userData.skipAO = true;
  const wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: '#0c0a0c' }));
  wires.name = 'l7-lantern-wires';
  wires.layers.set(T);
  wires.frustumCulled = false;
  wires.userData.skipAO = true;
  return {
    meshes: [mesh, wires],
    uniforms,
    count: still + sky,
    /** 2411 showing through: the lanterns hang in 2650 too, over a crowd that can see them. */
    setBleed(k) {
      if (k > 0) mesh.layers.enable(N);
      else mesh.layers.disable(N);
      uniforms.uGain.value = k > 0 ? k : 1;
    },
    setLow(low) {
      geometry.instanceCount = still + (low ? Math.round(sky / 2) : sky);
    },
    dispose() {
      base.dispose();
      geometry.dispose();
      mesh.material.dispose();
      wires.geometry.dispose();
      wires.material.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------------------------
/** Somebody in a long coat, 1.7 m, about 420 triangles. uv.x says what is cloth (0), skin (1), hair (2), trousers (3). */
function personGeometry() {
  const parts = [];
  const add = (g, mark, m) => {
    const flat = g.index ? g.toNonIndexed() : g;
    if (m) flat.applyMatrix4(m);
    const n = flat.attributes.position.count;
    flat.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? 0 : mark)), 2));
    parts.push(flat);
  };
  const at = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  const lathe = (pts, seg = 10) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  add(lathe([[0.2, 0.62], [0.19, 0.8], [0.165, 1.02], [0.2, 1.24], [0.19, 1.36], [0.1, 1.44], [0.0, 1.46]]), 0, at(0, 0, 0, 0, 0, 0, 1.12, 1, 0.76));
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.07, 0.62, 3, 7), 3, at(s * 0.09, 0.4, 0, 0, 0, s * 0.03));
    add(new THREE.SphereGeometry(0.075, 7, 5), 2, at(s * 0.1, 0.06, 0.05, 0, 0, 0, 0.85, 0.7, 1.6));
    add(new THREE.CapsuleGeometry(0.05, 0.27, 3, 6), 0, at(s * 0.245, 1.2, 0.0, 0.12, 0, s * 0.16));
    add(new THREE.CapsuleGeometry(0.043, 0.22, 3, 6), 0, at(s * 0.25, 0.98, 0.1, -0.9, 0, -s * 0.18));
    add(new THREE.SphereGeometry(0.048, 6, 5), 1, at(s * 0.225, 0.89, 0.22));
  }
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 8), 1, at(0, 1.47, 0.0));
  add(new THREE.SphereGeometry(0.108, 11, 9), 1, at(0, 1.6, 0.015, 0, 0, 0, 0.9, 1.14, 1));
  add(new THREE.SphereGeometry(0.118, 11, 7, 0, 6.29, 0, 1.75), 2, at(0, 1.625, -0.012, -0.42, 0, 0, 0.94, 1.08, 1));
  add(new THREE.TorusGeometry(0.085, 0.034, 5, 10), 0, at(0, 1.43, 0.005, Math.PI / 2 - 0.1, 0, 0)); // a scarf
  const g = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return g;
}

const COATS = ['#5a3b33', '#2f4a5c', '#7a3024', '#3c4a3a', '#8a6a3c', '#46385a', '#6b6258', '#9a4a34', '#28344a', '#a98c5c'].map((c) => new THREE.Color(c));

/** people: [{ x, y, z, yaw, s }]. */
export function createCrowd({ people, timeUniform }) {
  const rand = seededRandom(2411);
  const geometry = personGeometry();
  const push = { value: new THREE.Vector4(0, -100, 0, 1.5) };
  const up = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0.6 });
  material.customProgramCacheKey = () => 'l7-crowd';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: timeUniform, uPush: push, uUp: up });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uUp; uniform vec4 uPush; attribute vec4 aWho; varying vec4 vWho; varying float vPart;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWho = aWho; vPart = uv.x;
        float hi = smoothstep(0.35, 1.5, transformed.y);
        float ph = aWho.w * 40.0;
        // Weight from one foot to the other; some of them dance.
        float beat = aWho.w > 0.62 ? 1.0 : 0.3;
        transformed.x += hi * beat * 0.055 * sin(uTime * 2.1 + ph);
        transformed.y += beat * 0.022 * abs(sin(uTime * 2.1 + ph)) * step(0.1, transformed.y);
        transformed.z += hi * 0.02 * sin(uTime * 0.7 + ph * 1.7);
        if (transformed.y > 1.46) transformed.z += 0.08 * (transformed.y - 1.46) * sin(uTime * 0.4 + ph);
        vec3 cPlace = instanceMatrix[3].xyz;
        vec2 cAway = cPlace.xz - uPush.xz;
        float cNear = length(cAway);
        float cStep = max(0.0, uPush.w - cNear) * step(abs(cPlace.y - uPush.y), 1.9);
        vec2 cMove = cNear > 0.01 ? cAway / cNear * cStep : vec2(cStep, 0.0);
        // From the street back into the turned body.
        transformed.x += dot(cMove, normalize(instanceMatrix[0].xz)) / length(instanceMatrix[0].xyz);
        transformed.z += dot(cMove, normalize(instanceMatrix[2].xz)) / length(instanceMatrix[2].xyz);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vWho; varying float vPart;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 cSkin = mix(vec3(0.62, 0.38, 0.26), vec3(0.17, 0.085, 0.05), fract(vWho.w * 7.3));
        vec3 cHair = mix(vec3(0.02, 0.014, 0.01), vec3(0.16, 0.09, 0.04), fract(vWho.w * 13.7));
        diffuseColor.rgb = vPart < 0.5 ? vWho.rgb : vPart < 1.5 ? cSkin : vPart < 2.5 ? cHair : vWho.rgb * 0.35 + 0.012;`);
  };
  const mesh = new THREE.InstancedMesh(geometry, material, people.length);
  mesh.name = 'l7-crowd';
  mesh.layers.set(T);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const who = new Float32Array(people.length * 4);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  people.forEach((p, i) => {
    const c = COATS[Math.floor(rand() * COATS.length)];
    who.set([c.r, c.g, c.b, rand()], i * 4);
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(UP, p.yaw), new THREE.Vector3(p.s * (0.95 + rand() * 0.16), p.s, p.s * (0.95 + rand() * 0.16))));
  });
  geometry.setAttribute('aWho', new THREE.InstancedBufferAttribute(who, 4));
  return {
    mesh,
    setPlayer: (pos, radius = 1.5) => push.value.set(pos.x, pos.y, pos.z, radius),
    setLow(low) {
      mesh.count = low ? Math.round(people.length * 0.5) : people.length;
      mesh.castShadow = !low;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}

/** Where they stand: round the band, along the stalls and the quay, on the roofs. Nobody on the stairs. */
export function crowdPlaces() {
  const rand = seededRandom(8102411);
  const people = [];
  const free = (x, z, r = 0.55) => {
    if (STALLS.some((s) => x > s.minX - r && x < s.maxX + r && z > s.minZ - r && z < s.maxZ + r)) return false;
    if (TOWER_POSTS.some((p) => Math.hypot(x - p.x, z - p.z) < 0.9)) return false;
    if (x > STAIRS.maxX - 1 && x < X(50.5) && z < -18.5) return false; // the foot of the stairs
    return !people.some((p) => p.y === 0 && Math.hypot(p.x - x, p.z - z) < 0.62);
  };
  const put = (x, z, yaw, y = 0, s = 0.92 + rand() * 0.16) => people.push({ x, y, z, yaw, s });
  const mill = (n, x0, x1, z0, z1, look) => {
    for (let i = 0, tries = 0; i < n && tries < n * 9; tries++) {
      const [x, z] = [X(x0 + rand() * (x1 - x0)), z0 + rand() * (z1 - z0)];
      if (!free(x, z)) continue;
      const yaw = look(x, z) + (rand() - 0.5) * 0.9;
      put(x, z, yaw);
      i += 1;
      if (rand() < 0.16) people.push({ x: x - Math.sin(yaw) * 0.04, y: 0.84, z: z - Math.cos(yaw) * 0.04, yaw, s: 0.62 }); // a child on somebody's shoulders
      else if (rand() < 0.4) { // two together
        const [u, v] = [x + Math.cos(yaw) * 0.62, z - Math.sin(yaw) * 0.62];
        if (free(u, v, 0.3)) put(u, v, yaw + 0.4, 0, rand() < 0.3 ? 0.68 : 0.95);
      }
    }
  };
  const to = (tx, tz) => (x, z) => Math.atan2(tx - x, tz - z);
  // The band's front rows, in a ring.
  for (let r = 0; r < 3; r++) for (let k = 0; k < 15 + r * 3; k++) {
    const a = 0.2 + (k / (14 + r * 3)) * Math.PI * 1.35 + rand() * 0.07;
    const d = 6.6 + r * 1.25 + rand() * 0.5;
    const [x, z] = [X(26.5) + Math.sin(a) * d, 10.5 + Math.cos(a) * d];
    if (z < QUAY_Z - 1.5 && free(x, z)) put(x, z, Math.atan2(X(26.5) - x, 10.5 - z));
  }
  mill(16, 45, 60, 8, 10.6, to(X(50), 13));
  mill(12, 53, 74, 17.6, 21, () => 0);
  mill(12, 66, 74, 8, 10.6, to(X(70), 13));
  mill(26, 74, 100, -7, 9, (x) => (x > X(83) ? -Math.PI / 2 : Math.PI / 2));
  mill(12, 94, 110, 7, 17, to(X(101), 12));
  mill(12, 88, 113, -14.6, -11, () => Math.PI);
  mill(18, 100, 126, -8, 8, () => -Math.PI / 2);
  mill(26, 14, 126, 23.5, 25.8, () => 0); // looking at the water
  mill(14, 50, 72, -7, 6, to(X(60), -11));
  mill(8, 8, 30, -17.4, -14, () => Math.PI);
  mill(8, 60, 72, -18, -15.4, () => 0);
  // On the roofs, by the edge, with their backs to the way up.
  for (const [x, z, y] of [[8, -21.2, 6], [9, -21.3, 6], [18, -21.1, 6], [18.8, -21.2, 6], [27.6, -21.3, 6], [40, -27.5, 7.2], [41, -27.5, 7.2], [61.6, -21.2, 10.8], [62.5, -21.3, 10.8], [68, -21.3, 10.8], [70.4, -21.2, 10.8]]) put(X(x), z, (rand() - 0.5) * 0.5, y);
  // The band itself.
  for (const [a, r] of [[0, 2.4], [0.9, 2.5], [-0.9, 2.5], [2.0, 2.6], [-2.0, 2.6], [3.1, 1.2]]) put(X(26.5) + Math.sin(a) * r, 10.5 + Math.cos(a) * r, a, 0.95, 1);
  return people;
}

// ---------------------------------------------------------------------------------------------
// Fireworks
// ---------------------------------------------------------------------------------------------
const SHELLS = 9;
const SPARKS = 130;


export function createFireworks({ timeUniform }) {
  const rand = seededRandom(99);
  const [seed, dir] = [[], []];
  for (let s = 0; s < SHELLS; s++) for (let i = 0; i < SPARKS; i++) {
    const u = rand() * 2 - 1;
    const a = rand() * 6.283;
    const r = Math.sqrt(1 - u * u);
    const k = s % 3 === 2 ? 1 : 0.55 + 0.45 * Math.cbrt(rand());
    dir.push(r * Math.cos(a) * k, u * k, r * Math.sin(a) * k);
    seed.push(s, rand());
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(dir, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 2));
  const uniforms = { uTime: timeUniform, uScale: { value: 900 }, uGain: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    name: 'Fireworks', uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec2 aSeed; uniform float uTime, uScale; varying vec3 vC; varying float vA;
      float h(float n) { return fract(sin(n * 91.345) * 47453.5453); }
      void main() {
        float t = uTime + aSeed.x * ${(SHELL_CYCLE / SHELLS).toFixed(3)};
        float n = floor(t / ${SHELL_CYCLE.toFixed(1)});
        float age = t - n * ${SHELL_CYCLE.toFixed(1)};
        float id = n * 7.0 + aSeed.x * 3.0;
        vec3 at = vec3(${X(65).toFixed(1)} + (h(id) - 0.5) * 190.0, 34.0 + h(id + 1.0) * 26.0, 92.0 + h(id + 2.0) * 34.0);
        float r = 11.0 + 9.0 * h(id + 3.0);
        vec3 p;
        if (age < 1.4) {
          // The shell on its way up: a short tail.
          float k = age / 1.4;
          p = vec3(at.x + position.x * 0.3, mix(-2.0, at.y, 1.0 - (1.0 - k) * (1.0 - k)) - aSeed.y * 3.0 * (1.0 - k), at.z);
          vC = vec3(1.0, 0.62, 0.3); vA = 0.35 * (1.0 - k) * step(aSeed.y, 0.25);
        } else {
          float a = age - 1.4;
          float ease = 1.0 - exp(-2.3 * a);
          p = at + position * r * ease - vec3(0.0, 1.5 * a * a, 0.0);
          float life = 2.2 + aSeed.y * 1.4;
          vA = smoothstep(life, life * 0.35, a) * (0.7 + 0.3 * sin(uTime * 31.0 + aSeed.y * 90.0));
          float hue = h(id + 4.0);
          vec3 c = hue < 0.4 ? vec3(1.0, 0.58, 0.2) : hue < 0.62 ? vec3(1.0, 0.26, 0.18) : hue < 0.82 ? vec3(0.45, 0.75, 1.0) : vec3(0.55, 1.0, 0.5);
          vC = mix(vec3(1.0, 0.95, 0.85), c, smoothstep(0.0, 0.45, a)) * (1.0 + 2.5 * exp(-5.0 * a));
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uScale * 0.42 / -mv.z, 1.5, 9.0);
      }`,
    fragmentShader: `
      uniform float uGain; varying vec3 vC; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float s = smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(vC * s * s * vA * uGain * 2.2, 1.0);
        ${END}
      }`,
  });
  const mesh = new THREE.Points(geometry, material);
  mesh.name = 'l7-fireworks';
  mesh.layers.set(T);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.userData.skipAO = true;
  return {
    mesh,
    uniforms,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
