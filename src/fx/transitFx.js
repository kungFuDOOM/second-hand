/**
 * Level 6's own particles: two draw calls, all motion in the vertex shader.
 *   the pool  a ring of particles, written once when one is thrown: tyre smoke, dust, exhaust, sparks, fire, chips,
 *             leaves off the road, the torn light of a shift. Old ones make room for new ones.
 *   the air   what hangs in the spine (grit, cold and dead) or over the tramway (leaves, golden dust). It lies in a
 *             box that wraps round the camera and stretches into streaks with the speed.
 * Colour goes out premultiplied: alpha 0 adds light, alpha 1 covers.
 */
import * as THREE from 'three';

export const KIND = Object.freeze({ spark: 0, smoke: 1, dust: 2, fire: 3, chip: 4, shard: 5, ring: 6, flash: 7, leaf: 8 });
export const BURST_KINDS = Object.freeze(['sparks', 'dust', 'explosion', 'debris', 'shift', 'land']);
export const POOL = 1536;
const STRIDE = 12; // place, birth; velocity, life; kind, first size, last size, era + random
const ANY = 2; // seen in both eras
const AIR = Object.freeze({ then: 260, now: 300 });

/** Share of what is thrown or hangs in the air. */
export function fxDensity(tier, mode = 'Auto') {
  if (tier === 'Low') return 0.4;
  return mode === 'Medium' ? 0.7 : 1;
}

const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const COMMON = /* glsl */ `
varying vec2 vUv;
varying vec4 vTint; // linear colour, opacity
varying vec3 vKind; // kind, random, age 0..1
vec3 tumble(vec2 corner, float a, float b, out vec3 face) {
  vec3 x = normalize(vec3(cos(a), 0.45 * sin(b), sin(a)));
  vec3 y = normalize(cross(x, vec3(0.3 * cos(b), 0.25, sin(b) + 1.2)));
  face = cross(x, y);
  return x * corner.x + y * corner.y;
}
vec3 leafColor(float r) {
  return mix(mix(vec3(0.42, 0.13, 0.025), vec3(0.55, 0.28, 0.04), smoothstep(0.2, 0.5, r)), vec3(0.3, 0.2, 0.06), smoothstep(0.7, 0.95, r));
}
`;

const POOL_VERT = /* glsl */ `
attribute vec4 aBorn;
attribute vec4 aVel;
attribute vec4 aLook;
uniform float uTime;
uniform float uEra;
uniform float uCalm;
${COMMON}
void main() {
  float age = uTime - aBorn.w;
  float life = max(aVel.w, 0.001);
  float k = age / life;
  float era = floor(aLook.w);
  float r = fract(aLook.w);
  float kind = aLook.x;
  float show = step(0.0, age) * step(k, 1.0) * step(0.0001, aVel.w) * (era > 1.5 ? 1.0 : step(abs(era - uEra), 0.5));
  if (show < 0.5) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = uv;
    vTint = vec4(0.0);
    vKind = vec3(0.0);
    return;
  }
  k = clamp(k, 0.0, 1.0);
  float drag = kind < 0.5 ? 0.9 : kind < 1.5 ? 1.5 : kind < 2.5 ? 2.2 : kind < 3.5 ? 2.6 : kind < 4.5 ? 0.5 : kind < 5.5 ? 3.0 : 1.6;
  float fall = kind < 0.5 ? 11.0 : kind < 1.5 ? -1.1 : kind < 2.5 ? -0.12 : kind < 3.5 ? -2.4 : kind < 4.5 ? 12.0 : kind < 7.5 ? 0.0 : 2.2;
  vec3 p = aBorn.xyz + aVel.xyz * (1.0 - exp(-drag * age)) / drag;
  p.y -= 0.5 * fall * age * age;
  vec3 v = aVel.xyz * exp(-drag * age) - vec3(0.0, fall * age, 0.0);
  if (aBorn.y > -0.6 && (kind < 0.5 || kind > 7.5 || (kind > 3.5 && kind < 4.5))) p.y = max(p.y, 0.03);
  float size = mix(aLook.y, aLook.z, 1.0 - (1.0 - k) * (1.0 - k));
  float turn = r * 6.283 + age * (r - 0.5) * 1.6;
  vec2 corner = position.xy;
  vec3 color = vec3(0.0);
  float alpha = 1.0;
  vec4 mv;
  if (kind < 0.5) {
    mv = viewMatrix * vec4(p, 1.0);
    vec2 along = (mat3(viewMatrix) * v).xy;
    float pace = length(along);
    along /= max(pace, 0.001);
    mv.xy += along * corner.y * (size * 3.0 + 0.02 * pace) + vec2(-along.y, along.x) * corner.x * size;
    color = mix(vec3(4.6, 3.0, 1.35), vec3(2.4, 0.5, 0.08), k);
    alpha = 1.0 - smoothstep(0.55, 1.0, k);
  } else if (kind > 3.5 && kind < 4.5) {
    vec3 face;
    p += tumble(corner * vec2(1.0, 0.45 + 0.6 * r) * size, age * (5.0 + 9.0 * r) * (1.0 - 0.6 * k) + r * 30.0, age * 7.0 + r * 20.0, face);
    mv = viewMatrix * vec4(p, 1.0);
    float lit = 0.35 + 0.65 * abs(face.y);
    color = mix(vec3(0.05, 0.055, 0.06), vec3(0.16, 0.13, 0.1), uEra < 0.5 ? 1.0 : step(0.7, r)) * lit + vec3(1.6, 0.4, 0.06) * step(0.72, fract(r * 7.3)) * (1.0 - smoothstep(0.1, 0.6, k));
    alpha = 1.0 - smoothstep(0.85, 1.0, k);
  } else if (kind > 7.5) {
    vec3 face;
    p.xz += vec2(sin(age * 3.0 + r * 20.0), cos(age * 2.4 + r * 31.0)) * 0.25 * k;
    p += tumble(corner * vec2(1.0, 0.7) * size, age * (3.0 + 4.0 * r) + r * 30.0, age * 4.0 + r * 20.0, face);
    mv = viewMatrix * vec4(p, 1.0);
    color = leafColor(r) * (0.5 + 0.7 * abs(face.y));
    alpha = 1.0 - smoothstep(0.8, 1.0, k);
  } else if (kind > 5.5 && kind < 6.5) {
    p += vec3(corner.x, 0.05, corner.y) * size; // flat on the deck
    mv = viewMatrix * vec4(p, 1.0);
    color = r < 0.5 ? vec3(0.3, 0.95, 1.1) : vec3(1.2, 0.62, 0.25);
    alpha = pow(1.0 - k, 1.6) * mix(1.0, 0.35, uCalm);
  } else if (kind > 4.5 && kind < 5.5) {
    float hop = floor(age * 24.0);
    mv = viewMatrix * vec4(p, 1.0);
    mv.x += (fract(sin(hop * 12.9 + r * 78.2) * 43758.5) - 0.5) * 0.5;
    mv.xy += corner * vec2(size * (1.0 + 5.0 * r), size * 0.28);
    color = mix(vec3(0.2, 1.5, 1.7), vec3(1.8, 1.35, 0.8), step(0.62, r)) * mix(1.0, 0.35, uCalm);
    alpha = (1.0 - k) * step(k * 0.8, fract(r * 9.7));
  } else {
    mv = viewMatrix * vec4(p, 1.0);
    mv.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * corner * size;
    // Soft against the deck: drawn from a little nearer than it stands.
    mv.z += min(size * 0.3, max(0.0, -mv.z - 0.6));
    if (kind < 1.5) {
      color = mix(vec3(0.05, 0.048, 0.046), vec3(0.17, 0.155, 0.14), k * (uEra < 0.5 ? 1.0 : 0.55)) + vec3(0.9, 0.28, 0.05) * pow(1.0 - k, 6.0) * step(1.0, aLook.y);
      alpha = 0.62 * smoothstep(0.0, 0.08, k) * pow(1.0 - k, 1.3);
    } else if (kind < 2.5) {
      color = uEra < 0.5 ? vec3(0.56, 0.41, 0.26) : vec3(0.115, 0.125, 0.14);
      alpha = 0.34 * smoothstep(0.0, 0.1, k) * pow(1.0 - k, 1.5);
    } else if (kind < 3.5) {
      color = mix(vec3(6.0, 3.3, 1.2), vec3(2.0, 0.34, 0.03), smoothstep(0.05, 0.7, k)) * mix(1.0, 0.5, uCalm);
      alpha = pow(1.0 - k, 1.4);
    } else {
      color = (r < 0.5 ? vec3(0.5, 1.5, 1.8) : vec3(3.4, 2.0, 0.9)) * mix(1.0, 0.25, uCalm);
      alpha = pow(1.0 - k, 2.4);
    }
    alpha *= smoothstep(0.4, 1.6, -mv.z); // never a white out in the lens
  }
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vTint = vec4(color, alpha);
  vKind = vec3(kind, r, k);
}`;

const AIR_VERT = /* glsl */ `
attribute vec4 aSeed; // place in the box 0..1, random
attribute vec3 aKind; // era, size, second random
uniform float uTime;
uniform float uEra;
uniform vec3 uFlow; // how the camera moves, m/s
${COMMON}
void main() {
  float r = aSeed.w;
  float r2 = aKind.z;
  float then1 = 1.0 - step(0.5, aKind.x);
  float leaf = then1 * step(0.62, r2);
  vec3 box = vec3(44.0, 9.0, 26.0);
  vec3 drift = then1 > 0.5
    ? mix(vec3(0.5 + 0.4 * r, -0.05, 0.25 * (r - 0.5)), vec3(1.7 + r, -0.55 - 0.5 * r, 0.7 * (r - 0.4)), leaf)
    : vec3(0.35 + 0.3 * r, -0.12 - 0.14 * r, 0.14 * (r - 0.5));
  vec3 home = aSeed.xyz * box + drift * uTime;
  vec3 middle = cameraPosition + vec3(uFlow.x * 0.35, 0.0, uFlow.z * 0.35);
  vec2 rel = mod(home.xz - middle.xz + 0.5 * box.xz, box.xz) - 0.5 * box.xz;
  float y = mod(home.y, box.y);
  vec3 p = vec3(middle.x + rel.x, y, middle.z + rel.y);
  p.x += sin(uTime * (0.5 + r) + r2 * 40.0) * (0.25 + 0.5 * leaf);
  p.z += cos(uTime * (0.4 + r2) + r * 40.0) * (0.25 + 0.5 * leaf);
  vec2 rim = abs(rel) / box.xz;
  float show = (1.0 - smoothstep(0.36, 0.49, max(rim.x, rim.y))) * smoothstep(0.0, 0.3, y) * (1.0 - smoothstep(box.y - 0.8, box.y, y));
  show *= 1.0 - step(0.5, abs(aKind.x - uEra));
  float pace = length(uFlow);
  vec3 color;
  vec4 mv;
  if (leaf > 0.5) {
    vec3 face;
    p += tumble(position.xy * vec2(1.0, 0.7) * aKind.y, uTime * (1.4 + 2.0 * r) + r * 30.0, uTime * 1.9 + r2 * 20.0, face);
    mv = viewMatrix * vec4(p, 1.0);
    color = leafColor(r) * (0.5 + 0.8 * abs(face.y));
    vKind = vec3(8.0, r, 0.0);
  } else {
    // At speed a mote becomes a streak along the way the world goes by.
    mv = viewMatrix * vec4(p, 1.0);
    vec4 tail = viewMatrix * vec4(p + uFlow * 0.022, 1.0);
    vec2 along = tail.xy - mv.xy;
    float run = length(along);
    vec2 dir = run > 0.0005 ? along / run : vec2(0.0, 1.0);
    mv.xy += dir * position.y * (aKind.y + run) + vec2(-dir.y, dir.x) * position.x * aKind.y;
    show *= 1.0 / (1.0 + run * 3.0);
    color = then1 > 0.5 ? vec3(1.0, 0.74, 0.42) * 0.55 : vec3(0.62, 0.8, 1.0) * 0.34;
    show *= 0.55 + 0.45 * sin(uTime * 1.3 + r * 40.0) + 0.02 * pace;
    vKind = vec3(9.0, r, 0.0);
  }
  show *= smoothstep(0.5, 1.4, -mv.z);
  gl_Position = projectionMatrix * mv;
  if (show < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vUv = uv;
  vTint = vec4(color, min(show, 1.0));
}`;

const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vTint;
varying vec3 vKind;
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
  float cover = 0.0;
  if (kind < 0.5) a = (1.0 - abs(q.x)) * smoothstep(-1.0, 0.6, q.y) * smoothstep(1.0, 0.85, q.y);
  else if (kind < 3.5) {
    float n = noise(vUv * 3.3 + vKind.y * 41.0) * 0.62 + noise(vUv * 7.9 - vKind.y * 23.0) * 0.38;
    float body = 1.0 - length(q);
    a = smoothstep(0.0, kind < 2.5 ? 0.75 : 0.45, body + (n - 0.5) * (0.7 + 0.5 * vKind.z));
    if (kind < 2.5) {
      cover = 1.0;
      color *= 0.72 + 0.5 * n + 0.22 * q.y; // a little light from above
    } else color *= 0.4 + 1.2 * n;
  } else if (kind < 4.5) cover = 1.0;
  else if (kind < 5.5) a = 0.5 + 0.5 * step(0.4, h2(vec2(floor(vUv.x * 9.0), vKind.y)));
  else if (kind < 6.5) {
    float d = length(q);
    a = smoothstep(0.62, 0.9, d) * smoothstep(1.0, 0.92, d);
  } else if (kind < 7.5) a = pow(max(0.0, 1.0 - length(q)), 2.2);
  else if (kind < 8.5) {
    a = step(abs(q.y), 0.92 * (1.0 - q.x * q.x)); // a leaf: two arcs and a rib
    color *= 0.75 + 0.4 * smoothstep(0.02, 0.14, abs(q.y));
    cover = 1.0;
  } else a = smoothstep(1.0, 0.1, length(q));
  a *= vTint.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`;

export function createTransitFx({ scene, settings = null } = {}) {
  const root = new THREE.Group();
  root.name = 'transit-fx';
  root.userData.skipAO = true;
  const quad = new THREE.PlaneGeometry(1, 1);
  const instanced = () => {
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    return geo;
  };
  const shared = { uTime: { value: 0 }, uEra: { value: 0 }, uCalm: { value: 0 }, uFlow: { value: new THREE.Vector3() } };
  const material = (name, vertexShader) => new THREE.ShaderMaterial({
    name, vertexShader, fragmentShader: FRAG, uniforms: shared,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const add = (geo, mat, name, order) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.userData.skipAO = true;
    root.add(mesh);
    return mesh;
  };

  // --- The pool ---
  const data = new Float32Array(POOL * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1);
  buffer.setUsage(THREE.DynamicDrawUsage);
  const poolGeo = instanced();
  poolGeo.setAttribute('aBorn', new THREE.InterleavedBufferAttribute(buffer, 4, 0));
  poolGeo.setAttribute('aVel', new THREE.InterleavedBufferAttribute(buffer, 4, 4));
  poolGeo.setAttribute('aLook', new THREE.InterleavedBufferAttribute(buffer, 4, 8));
  poolGeo.instanceCount = POOL;
  const poolMat = material('TransitPool', POOL_VERT);
  const pool = add(poolGeo, poolMat, 'transit-pool', 8);
  // Only what was written since the last frame goes to the GPU.
  const range = { start: 0, count: 0 };
  let dirtyFrom = -1;
  let dirtyCount = 0;
  pool.onAfterRender = () => {
    dirtyFrom = -1;
    dirtyCount = 0;
  };
  let head = 0;
  let lastDeath = -1;
  let era = 0;
  let density = 1;
  let seed = 1;
  const rnd = () => hash((seed = (seed + 1) % 99991));
  const spread = (k) => (rnd() - 0.5) * 2 * k;

  function emit(kind, x, y, z, vx, vy, vz, life, s0, s1, when = era, r = rnd() * 0.98) {
    let i = head * STRIDE;
    data[i++] = x;
    data[i++] = y;
    data[i++] = z;
    data[i++] = shared.uTime.value;
    data[i++] = vx;
    data[i++] = vy;
    data[i++] = vz;
    data[i++] = life;
    data[i++] = kind;
    data[i++] = s0;
    data[i++] = s1;
    data[i] = when + r;
    if (dirtyFrom < 0) dirtyFrom = head;
    dirtyCount = Math.min(POOL, dirtyCount + 1);
    head = (head + 1) % POOL;
    lastDeath = Math.max(lastDeath, shared.uTime.value + life);
  }
  function upload() {
    if (dirtyFrom < 0) return;
    const wraps = dirtyFrom + dirtyCount > POOL;
    range.start = wraps ? 0 : dirtyFrom * STRIDE;
    range.count = wraps ? POOL * STRIDE : dirtyCount * STRIDE;
    buffer.updateRanges.length = 0;
    buffer.updateRanges.push(range);
    buffer.needsUpdate = true;
  }
  const many = (n) => Math.max(1, Math.round(n * density));

  // --- The air ---
  const airGeo = instanced();
  {
    const total = AIR.then + AIR.now;
    const seeds = new Float32Array(total * 4);
    const kinds = new Float32Array(total * 3);
    const order = [];
    for (let i = 0; i < AIR.then; i++) order.push([(i + 0.5) / AIR.then, 0]);
    for (let i = 0; i < AIR.now; i++) order.push([(i + 0.5) / AIR.now, 1]);
    order.sort((a, b) => a[0] - b[0]); // so that a shorter draw thins both eras alike
    order.forEach(([, t], n) => {
      seeds.set([hash(n * 11), hash(n * 11 + 1), hash(n * 11 + 2), hash(n * 11 + 3)], n * 4);
      const r2 = hash(n * 23 + 9);
      kinds.set([t, t === 0 && r2 > 0.62 ? 0.09 + 0.08 * hash(n * 5) : 0.014 + 0.022 * hash(n * 7), r2], n * 3);
    });
    airGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    airGeo.setAttribute('aKind', new THREE.InstancedBufferAttribute(kinds, 3));
    airGeo.instanceCount = total;
  }
  const airMat = material('TransitAir', AIR_VERT);
  const air = add(airGeo, airMat, 'transit-air', 7);
  scene.add(root);

  let shown = false;
  let warming = false;
  let proxy = false;
  let lastCam = null;
  const camAt = new THREE.Vector3();

  function syncVisible() {
    root.visible = (shown || warming) && !proxy;
    pool.visible = warming || lastDeath > shared.uTime.value;
  }
  function clear() {
    data.fill(0);
    dirtyFrom = 0;
    dirtyCount = POOL;
    upload();
    lastDeath = -1;
  }

  const BURSTS = {
    sparks(x, y, z, t, k) {
      for (let i = many(26 * k); i > 0; i--) emit(KIND.spark, x + spread(0.2), y, z + spread(0.2), spread(6), 1 + rnd() * 5.5, spread(6), 0.35 + rnd() * 0.55, 0.022, 0.012, t);
      emit(KIND.flash, x, y, z, 0, 0, 0, 0.12, 1.1 * k, 0.6 * k, t, 0.7);
    },
    dust(x, y, z, t, k) {
      for (let i = many(9 * k); i > 0; i--) emit(KIND.dust, x + spread(0.7), y + 0.2, z + spread(0.7), spread(2.4), 0.6 + rnd() * 1.4, spread(2.4), 1 + rnd() * 1.1, 0.6, 2.6 + rnd() * 1.4, t);
    },
    land(x, y, z, t, k) {
      for (let i = many(16); i > 0; i--) {
        const a = rnd() * 6.283;
        emit(KIND.dust, x + Math.cos(a) * 1.4, y + 0.15, z + Math.sin(a) * 1.0, Math.cos(a) * (3 + 4 * k), 0.4 + rnd(), Math.sin(a) * (3 + 4 * k), 0.8 + rnd() * 0.9, 0.5, 2 + 1.4 * k, t);
      }
      if (t === 1) for (let i = many(20 * k); i > 0; i--) emit(KIND.spark, x + spread(1.6), y + 0.1, z + spread(1), spread(7), 0.8 + rnd() * 3, spread(7), 0.3 + rnd() * 0.4, 0.02, 0.01, t);
      else for (let i = many(14 * k); i > 0; i--) emit(KIND.leaf, x + spread(1.8), y + 0.1, z + spread(1.4), spread(4), 1.4 + rnd() * 2.6, spread(4), 1.6 + rnd() * 1.4, 0.1, 0.1, t);
    },
    explosion(x, y, z, t, k) {
      emit(KIND.flash, x, y + 0.6, z, 0, 0, 0, 0.26, 9 * k, 5 * k, t, 0.8);
      emit(KIND.ring, x, Math.max(0.02, y), z, 0, 0, 0, 0.45, 1.5 * k, 11 * k, t, 0.8);
      for (let i = many(16); i > 0; i--) emit(KIND.fire, x + spread(0.5 * k), y + 0.3 + rnd() * 0.7, z + spread(0.5 * k), spread(5 * k), 1 + rnd() * 5 * k, spread(5 * k), 0.4 + rnd() * 0.5, 1.1 * k, (2.2 + rnd() * 1.6) * k, t);
      for (let i = many(15); i > 0; i--) emit(KIND.smoke, x + spread(0.8 * k), y + 0.5 + rnd(), z + spread(0.8 * k), spread(3 * k), 1.2 + rnd() * 3, spread(3 * k), 1.3 + rnd() * 1.6, 1.2 * k, (3.4 + rnd() * 2) * k, t);
      for (let i = many(34); i > 0; i--) emit(KIND.spark, x, y + 0.4, z, spread(15 * k), 2 + rnd() * 10 * k, spread(15 * k), 0.4 + rnd() * 0.7, 0.035, 0.015, t);
    },
    debris(x, y, z, t, k) {
      for (let i = many(26 * k); i > 0; i--) emit(KIND.chip, x + spread(0.7), y + 0.3 + rnd() * 0.8, z + spread(0.7), spread(9), 3 + rnd() * 8, spread(9), 1.3 + rnd() * 1.1, 0.1 + rnd() * 0.32 * k, 0.1 + rnd() * 0.3 * k, t);
    },
    shift(x, y, z, t, k) {
      emit(KIND.ring, x, Math.max(0.02, y), z, 0, 0, 0, 0.5, 2, 12 * k, ANY, 0.2);
      emit(KIND.flash, x, y + 1, z, 0, 0, 0, 0.2, 7 * k, 9 * k, ANY, 0.2);
      for (let i = many(46); i > 0; i--) {
        const a = rnd() * 6.283;
        const out = 1.4 + rnd() * 1.6;
        emit(KIND.shard, x + Math.cos(a) * out, y + rnd() * 2.6, z + Math.sin(a) * out, Math.cos(a) * 5, spread(1.4), Math.sin(a) * 5, 0.3 + rnd() * 0.45, 0.16, 0.34, ANY);
      }
    },
  };

  /** `pos`: on the ground for 'land' and 'dust', the thing itself for the others. `opts`: { timeline, scale | k }. */
  function burst(kind, pos, { timeline = era, scale = 1, k = scale } = {}) {
    const make = Object.hasOwn(BURSTS, kind) ? BURSTS[kind] : null;
    if (!make || !pos) return false;
    make(pos.x, pos.y ?? 0, pos.z, timeline === 1 ? 1 : 0, Math.max(0.2, k));
    upload(); // now, not at the next tick: the frame in between would forget it
    syncVisible();
    return true;
  }

  // --- The Jackal's trail -------------------------------------------------------------------------------------------
  let drivenAt = 0;
  const owed = { dust: 0, smoke: 0, fume: 0, flame: 0, spark: 0 };
  const due = (name, amount) => {
    owed[name] = Math.min(6, owed[name] + amount * density);
    const n = Math.floor(owed[name]);
    owed[name] -= n;
    return n;
  };
  /** Once per frame with the driving state (vehicle/jackal.js). */
  function drive(car) {
    const dt = Math.min(0.05, shared.uTime.value - drivenAt);
    drivenAt = shared.uTime.value;
    if (!(dt > 0) || !car?.pos) return;
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const speed = Math.abs(car.speed ?? 0);
    const vx = car.vel?.x ?? fx * car.speed;
    const vz = car.vel?.z ?? fz * car.speed;
    const t = car.timeline === 1 ? 1 : 0;
    const pace = Math.min(1, speed / 27);
    const slip = car.slip ?? 0;
    const y = car.pos.y;
    // Rear wheels: 1.45 m behind, 0.88 m out.
    const wheel = (s, out) => {
      out[0] = car.pos.x - fx * 1.5 - fz * s * 0.88;
      out[1] = car.pos.z - fz * 1.5 + fx * s * 0.88;
      return out;
    };
    if (car.grounded) {
      if (speed > 5) {
        for (let n = due('dust', dt * (6 + 26 * pace)); n > 0; n--) {
          const [x, z] = wheel(rnd() < 0.5 ? -1 : 1, _wheel);
          if (t === 0 && rnd() < 0.4) emit(KIND.leaf, x + spread(0.4), y + 0.08, z + spread(0.4), vx * 0.35 + spread(2), 1 + rnd() * 3 * pace, vz * 0.35 + spread(2.4), 1.2 + rnd() * 1.2, 0.1, 0.1, t);
          else emit(KIND.dust, x, y + 0.2, z, vx * 0.3 + spread(0.8), 0.4 + rnd() * 0.9, vz * 0.3 + spread(1), 0.7 + rnd() * 0.8, 0.35, 1.1 + 1.5 * pace, t);
        }
      }
      if (slip > 0.18 && speed > 4) {
        for (let n = due('smoke', dt * 60 * slip); n > 0; n--) {
          const [x, z] = wheel(rnd() < 0.5 ? -1 : 1, _wheel);
          emit(KIND.dust, x, y + 0.15, z, vx * 0.25 + spread(0.9), 0.5 + rnd(), vz * 0.25 + spread(0.9), 0.8 + rnd() * 0.7, 0.45, 1.6 + 1.6 * slip, t);
        }
      }
    }
    if (car.scraping) {
      const s = rnd() < 0.5 ? -1 : 1;
      for (let n = due('spark', dt * 90 * pace); n > 0; n--) emit(KIND.spark, car.pos.x - fz * s * 1.1 + fx * spread(2), y + 0.4 + rnd() * 0.5, car.pos.z + fx * s * 1.1 + fz * spread(2), vx * 0.7 + spread(3), 0.6 + rnd() * 3, vz * 0.7 + spread(3), 0.25 + rnd() * 0.4, 0.024, 0.01, t);
    }
    const boost = car.boosting ? 1 : 0;
    for (let n = due('fume', dt * (boost ? 22 : 7)); n > 0; n--) {
      const s = rnd() < 0.5 ? -0.3 : 0.3;
      emit(KIND.smoke, car.pos.x - fx * 2.45 - fz * s, y + 1.05, car.pos.z - fz * 2.45 + fx * s, vx * 0.6 - fx * 1.5 + spread(0.3), 0.3, vz * 0.6 - fz * 1.5 + spread(0.3), 0.35 + rnd() * 0.3, 0.14, 0.55 + 0.4 * boost, t);
    }
    if (boost) {
      for (let n = due('flame', dt * 85); n > 0; n--) {
        const s = rnd() < 0.5 ? -0.3 : 0.3;
        emit(KIND.fire, car.pos.x - fx * 2.4 - fz * s, y + 1.03, car.pos.z - fz * 2.4 + fx * s, vx - fx * 7 + spread(0.4), spread(0.4), vz - fz * 7 + spread(0.4), 0.09 + rnd() * 0.09, 0.34, 0.12, t);
      }
    }
    upload();
  }
  const _wheel = [0, 0];

  function tick(dt, camera = null) {
    shared.uCalm.value = settings?.state?.reducedFlash ? 1 : 0;
    if (dt > 0) {
      shared.uTime.value += dt;
      if (camera) {
        const flow = shared.uFlow.value;
        if (lastCam) {
          camAt.copy(camera.position).sub(lastCam).divideScalar(dt);
          if (camAt.lengthSq() > 3600) camAt.set(0, 0, 0); // a cut, not a move
          flow.lerp(camAt, 1 - Math.exp(-9 * dt));
        } else lastCam = new THREE.Vector3();
        lastCam.copy(camera.position);
      }
    }
    upload();
    syncVisible();
  }

  function setQuality(tier = settings?.quality) {
    density = fxDensity(tier, settings?.qualityMode);
    airGeo.instanceCount = Math.ceil((AIR.then + AIR.now) * density);
  }
  setQuality();
  syncVisible();

  return {
    object: root,
    setVisible(on) {
      shown = Boolean(on);
      if (!shown) clear();
      syncVisible();
    },
    setTimeline(t) {
      era = t === 1 ? 1 : 0;
      shared.uEra.value = era;
    },
    setQuality,
    /** Boot: both programs drawn in front of the camera. */
    setWarmupVisible(on, camera = null) {
      warming = Boolean(on);
      clear();
      if (warming && camera) {
        camAt.set(0, 0, -5).applyMatrix4(camera.matrixWorld);
        burst('explosion', camAt);
        upload();
      }
      syncVisible();
    },
    setDepthProxy(on) {
      proxy = Boolean(on);
      syncVisible();
    },
    burst,
    drive,
    tick,
    getState: () => ({ visible: root.visible, timeline: era, live: lastDeath > shared.uTime.value, thrown: head }),
    dispose() {
      root.removeFromParent();
      poolGeo.dispose();
      airGeo.dispose();
      quad.dispose();
      poolMat.dispose();
      airMat.dispose();
    },
  };
}
