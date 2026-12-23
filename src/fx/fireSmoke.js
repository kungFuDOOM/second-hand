/**
 * Instanced billboard fire, smoke and embers. Three draw calls per system, all motion in the vertex
 * shader, so the CPU only writes one time uniform. Flame shape is noise eroded in the fragment shader.
 *
 * createFireSystem({ emitters, high }) -> { object, update(t), flicker(t), setDetail(high), dispose() }
 * Emitter: { x, y, z, size = 1, burst = 0 }. `burst` > 0 is a one shot explosion lasting that many seconds.
 */
import * as THREE from 'three';

const NOISE = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.1 + 7.3) + 0.15 * vn(p * 4.3 + 3.1); }`;

const VERT = `
attribute vec4 aOrigin;   // xyz, size
attribute vec4 aSeed;     // phase, rate, burst seconds, random
uniform float uTime;
uniform int uKind;        // 0 flame, 1 smoke, 2 ember
varying vec2 vUv; varying float vLife; varying float vRand; varying float vGround; varying float vGain;
float hh(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float burst = aSeed.z;
  float speed = uKind == 0 ? aSeed.y : uKind == 1 ? aSeed.y * 0.22 : aSeed.y * 0.55;
  float cycle = uTime * speed + aSeed.x;
  float life = burst > 0.0 ? clamp(uTime / burst, 0.0, 1.0) : fract(cycle);
  float k = floor(cycle) + aSeed.w * 31.0;
  float s = aOrigin.w;
  vec2 j = vec2(hh(k + 1.3), hh(k + 2.7)) - 0.5;
  vec3 c = aOrigin.xyz;
  vec2 dim;
  if (burst > 0.0) {
    vec3 dir = vec3(hh(aSeed.w * 7.0) - 0.5, hh(aSeed.w * 13.0) - 0.3, hh(aSeed.w * 19.0) - 0.2);
    float r = 1.0 - pow(1.0 - life, 3.0);
    c += dir * r * 4.2 * s;
    dim = vec2((uKind == 2 ? 0.07 : 0.9 + r * 1.6) * s);
    if (life >= 1.0) dim = vec2(0.0);
  } else if (uKind == 0) {
    c.xz += j * s * 0.85 * (1.0 - life * 0.7);
    c.y += s * (0.22 + life * life * 1.35 + life * 0.35);
    dim = vec2(0.62, 0.95) * s * (1.0 - life * 0.55) * (0.75 + aSeed.w * 0.5);
  } else if (uKind == 1) {
    c.xz += j * s * 0.7 + vec2(sin(uTime * 0.6 + aSeed.w * 6.0), life) * life * s * 0.6;
    c.y += s * (1.1 + life * 3.4);
    dim = vec2(s * (0.55 + life * 1.7));
  } else {
    c.xz += j * s * 0.8 + vec2(sin(uTime * 3.0 + k), cos(uTime * 2.3 + k)) * 0.22 * life * s;
    c.y += s * (0.3 + life * 3.0);
    dim = vec2(0.018 + 0.018 * aSeed.w) * (1.0 - life);
  }
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  float spin = uKind == 1 ? aSeed.w * 6.283 + uTime * 0.15 * (aSeed.w - 0.5) : 0.0;
  mat2 rot = mat2(cos(spin), sin(spin), -sin(spin), cos(spin));
  mv.xy += rot * position.xy * dim;
  gl_Position = projectionMatrix * mv;
  // Depth is taken a little nearer than the card stands, so a wall behind it does not slice it off in a line.
  vec4 near = projectionMatrix * vec4(mv.xy, min(mv.z + 0.6 * dim.y, -0.12), 1.0);
  gl_Position.z = near.z / near.w * gl_Position.w;
  // Height of this corner over the emitter's own ground, so cards melt into the deck instead of being cut by it.
  float up = dot(viewMatrix[1].xyz, mv.xyz) + cameraPosition.y;
  vGround = burst > 0.0 || uKind == 2 ? 1.0 : (up - (modelMatrix * vec4(aOrigin.xyz, 1.0)).y) / (0.32 * s);
  vGain = burst > 0.0 ? 0.36 : 0.64; // a burst stacks every card in one spot
  vUv = uv; vLife = life; vRand = aSeed.w;
}`;

const FRAG = `
uniform float uTime;
uniform int uKind;
varying vec2 vUv; varying float vLife; varying float vRand; varying float vGround; varying float vGain;
${NOISE}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float ground = smoothstep(0.0, 1.0, vGround);
  if (uKind == 0) {
    float n1 = fbm(vUv * vec2(3.4, 2.5) + vec2(vRand * 17.0, -uTime * 2.8));
    float n2 = vn(vUv * vec2(7.5, 5.5) + vec2(vRand * 43.0 + n1 * 0.6, -uTime * 5.2));
    float n = n1 * 0.72 + n2 * 0.28;
    p.x += (n - 0.5) * 0.95 * vUv.y;
    float shape = 1.0 - length(vec2(p.x * (1.0 + max(p.y, 0.0) * 1.18), p.y));
    float a = smoothstep(0.0, 0.34, shape + (n - 0.54) * 1.18 - vLife * 0.28);
    a *= smoothstep(0.0, 0.1, vLife) * (1.0 - smoothstep(0.58, 1.0, vLife));
    float heat = clamp(shape * 1.65 + (n - 0.48) * 1.15 - vLife * 0.78, 0.0, 1.0);
    // Linear HDR blackbody ramp so UnrealBloomPass lifts incandescent cores while edges stay fiery crimson.
    vec3 col = mix(vec3(0.75, 0.035, 0.005), vec3(2.15, 0.42, 0.025), smoothstep(0.06, 0.46, heat));
    col = mix(col, vec3(4.2, 2.25, 0.68), smoothstep(0.52, 0.96, heat));
    gl_FragColor = vec4(col, a * vGain * ground);
  } else if (uKind == 1) {
    float n1 = fbm(vUv * 3.2 + vec2(vRand * 29.0, -uTime * 0.38));
    float n2 = vn(vUv * 7.2 + vec2(vRand * 11.0, -uTime * 0.75));
    float n = n1 * 0.75 + n2 * 0.25;
    float radial = length(p);
    float a = smoothstep(0.0, 0.72, 1.0 - radial + (n - 0.54) * 1.25);
    a *= smoothstep(0.0, 0.18, vLife) * (1.0 - smoothstep(0.52, 1.0, vLife));
    // Volumetric dark soot with warm fire underlighting near the base and subtle rim lift above.
    float underGlow = (1.0 - smoothstep(0.0, 0.48, vLife)) * clamp(1.0 - vUv.y * 1.15, 0.0, 1.0);
    vec3 soot = vec3(0.022, 0.024, 0.030) * (0.72 + n * 0.65);
    vec3 rim = vec3(0.042, 0.048, 0.058) * smoothstep(0.25, 0.9, vUv.y) * n1;
    vec3 fireBounce = vec3(0.42, 0.12, 0.025) * underGlow * (0.65 + n * 0.6);
    gl_FragColor = vec4(soot + rim + fireBounce, a * 0.82 * ground);
  } else {
    float d = length(p);
    float core = smoothstep(0.65, 0.0, d);
    float halo = smoothstep(1.0, 0.15, d);
    float pulse = 0.75 + 0.25 * sin(uTime * 16.0 + vRand * 41.0);
    float a = halo * (1.0 - vLife);
    vec3 col = mix(vec3(2.4, 0.55, 0.06), vec3(5.0, 2.8, 0.9), core) * pulse;
    gl_FragColor = vec4(col, a);
  }
}`;

const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function createFireSystem({ emitters, high = true }) {
  const time = { value: 0 };
  const object = new THREE.Group();
  object.name = 'fire-smoke';
  const quad = new THREE.PlaneGeometry(1, 1);
  const layers = [
    // Draw order: smoke behind, then flames, then embers.
    { kind: 1, per: 14, rate: 1, additive: false },
    { kind: 0, per: 22, rate: 1.25, additive: true },
    { kind: 2, per: 18, rate: 1, additive: true },
  ].map(({ kind, per, rate, additive }, order) => {
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    const origin = [];
    const seed = [];
    // Interleaved across emitters, so trimming instanceCount for Low thins every fire evenly.
    for (let i = 0; i < per; i++) {
      emitters.forEach((e, k) => {
        if (e.burst && kind === 1) return;
        const n = i * 37 + k * 101 + kind * 977;
        origin.push(e.x, e.y, e.z, e.size ?? 1);
        seed.push((i + hash(n) * 0.6) / per, rate * (0.75 + hash(n + 1) * 0.55), e.burst ?? 0, hash(n + 2));
      });
    }
    geo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(origin), 4));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uKind: { value: kind } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3 + order;
    object.add(mesh);
    return { geo, material, total: origin.length / 4 };
  });

  const setDetail = (isHigh) => {
    for (const l of layers) l.geo.instanceCount = isHigh ? l.total : Math.ceil(l.total * 0.4);
  };
  setDetail(high);

  return {
    object,
    setDetail,
    update(t) {
      object.visible = t >= 0;
      time.value = t;
    },
    /** Light multiplier around 1, matching the flame turbulence. */
    flicker(t) {
      return 0.82 + 0.13 * Math.sin(t * 23) * Math.sin(t * 37) + 0.09 * Math.sin(t * 9.3 + 1.7);
    },
    dispose() {
      for (const l of layers) {
        l.geo.dispose();
        l.material.dispose();
      }
    },
  };
}
