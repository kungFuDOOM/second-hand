import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Wreck fire, smoke and embers (unit C): camera facing instanced quads animated entirely in the vertex
 * shader, one draw call for the flames, one for the smoke, one for the ground glow.
 */
const VERT = /* glsl */ `
  attribute vec4 aEmitter; // xyz origin, w size
  attribute vec4 aSeed;
  uniform float uTime;
  uniform float uSmoke;
  varying vec2 vUv;
  varying float vAge;
  varying float vSeed;
  void main() {
    vUv = uv;
    vSeed = aSeed.w;
    float life = mix(0.55 + aSeed.x * 0.6, 3.2 + aSeed.x * 1.8, uSmoke);
    float age = fract(uTime / life + aSeed.y);
    vAge = age;
    float s = aEmitter.w;
    float ang = aSeed.z * 6.2831;
    float rad = sqrt(aSeed.w) * 0.42 * s * (1.0 - age * mix(0.7, 0.0, uSmoke));
    vec3 p = aEmitter.xyz + vec3(cos(ang) * rad, 0.0, sin(ang) * rad);
    p.y += mix(age * 1.15 * s, 0.6 * s + age * 4.6, uSmoke);
    p.x += mix(0.12, 1.5, uSmoke) * age * age + sin(uTime * 2.1 + ang) * 0.06 * age;
    float w = mix(0.62 * s * (1.0 - age * 0.65), (0.5 + age * 1.9) * s, uSmoke);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    mv.xy += position.xy * w * vec2(1.0, mix(1.45, 1.0, uSmoke));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSmoke;
  varying vec2 vUv;
  varying float vAge;
  varying float vSeed;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 q = vUv * 2.0 - 1.0;
    float n = vnoise(vUv * 3.5 + vec2(vSeed * 17.0, -uTime * mix(2.6, 0.35, uSmoke)));
    n = n * 0.65 + vnoise(vUv * 8.0 - vec2(0.0, uTime * 3.0)) * 0.35;
    float a = smoothstep(1.0, 0.15, length(q) + (n - 0.5) * 1.1);
    if (uSmoke > 0.5) {
      a *= smoothstep(0.0, 0.18, vAge) * (1.0 - vAge) * 0.5;
      vec3 c = mix(vec3(0.09, 0.05, 0.035), vec3(0.035, 0.037, 0.045), vAge) * (0.7 + n * 0.6);
      gl_FragColor = vec4(c, a);
    } else {
      a *= smoothstep(0.0, 0.1, vAge) * (1.0 - vAge);
      vec3 c = mix(vec3(3.4, 1.9, 0.45), vec3(1.5, 0.2, 0.02), smoothstep(0.05, 0.7, vAge + (n - 0.5) * 0.4));
      gl_FragColor = vec4(c, a * 0.85);
    }
  }
`;

function billboards(emitters, perEmitter, smoke, uTime) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const count = emitters.length * perEmitter;
  const em = new Float32Array(count * 4);
  const seed = new Float32Array(count * 4);
  let s = 12345;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // Interleave emitters so lowering instanceCount thins every fire instead of removing one.
  for (let i = 0; i < count; i++) {
    const e = emitters[i % emitters.length];
    em.set([e.x, e.y, e.z, e.size], i * 4);
    seed.set([rand(), (Math.floor(i / emitters.length) + rand() * 0.5) / perEmitter, rand(), rand()], i * 4);
  }
  geo.setAttribute('aEmitter', new THREE.InstancedBufferAttribute(em, 4));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime, uSmoke: { value: smoke ? 1 : 0 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.fullCount = count;
  mesh.renderOrder = smoke ? 3 : 4;
  return mesh;
}

export function createLevelFire({ emitters }) {
  const uTime = { value: 0 };
  const group = new THREE.Group();
  group.name = 'level-fire';
  const flames = billboards(emitters, 36, false, uTime);
  const smoke = billboards(emitters, 22, true, uTime);

  // Flickering spill light faked as additive pools on the floor (no extra scene lights).
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { uFlicker: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'uniform float uFlicker; varying vec2 vUv; void main(){ float d = clamp(1.0 - length(vUv * 2.0 - 1.0), 0.0, 1.0); gl_FragColor = vec4(vec3(1.0, 0.36, 0.07) * d * d * 0.34 * uFlicker, 1.0); }',
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const quads = emitters.map((e) => {
    const g = new THREE.PlaneGeometry(e.size * 6, e.size * 6);
    g.rotateX(-Math.PI / 2);
    g.translate(e.x, 0.19, e.z);
    return g;
  });
  const glows = new THREE.Mesh(mergeGeometries(quads), glowMat);
  group.add(flames, smoke, glows);

  return {
    group,
    setLow(low) {
      flames.geometry.instanceCount = Math.round(flames.userData.fullCount * (low ? 0.35 : 1));
      smoke.geometry.instanceCount = Math.round(smoke.userData.fullCount * (low ? 0.3 : 1));
      glows.visible = !low;
    },
    tick(dt) {
      uTime.value += dt;
      const t = uTime.value;
      glowMat.uniforms.uFlicker.value = 0.8 + 0.12 * Math.sin(t * 11.3) + 0.08 * Math.sin(t * 23.7 + 1.7);
    },
  };
}
