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
  varying float vGround;
  void main() {
    vUv = uv;
    vSeed = aSeed.w;
    float life = mix(0.52 + aSeed.x * 0.58, 3.3 + aSeed.x * 1.9, uSmoke);
    float age = fract(uTime / life + aSeed.y);
    vAge = age;
    float s = aEmitter.w;
    float ang = aSeed.z * 6.2831;
    float rad = sqrt(aSeed.w) * 0.44 * s * (1.0 - age * mix(0.72, 0.0, uSmoke));
    vec3 p = aEmitter.xyz + vec3(cos(ang) * rad, 0.0, sin(ang) * rad);
    p.y += mix(age * (0.45 + age * 0.9) * s, 0.55 * s + age * 4.8, uSmoke);
    p.x += mix(0.14, 1.65, uSmoke) * age * age + sin(uTime * 2.2 + ang) * mix(0.08, 0.24, uSmoke) * age;
    p.z += cos(uTime * 1.7 + ang * 1.3) * mix(0.05, 0.18, uSmoke) * age;
    float w = mix(0.64 * s * (1.0 - age * 0.62), (0.55 + age * 2.1) * s, uSmoke);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float spin = uSmoke * (aSeed.z * 6.2831 + uTime * 0.22 * (aSeed.w - 0.5));
    float cs = cos(spin), sn = sin(spin);
    vec2 local = mat2(cs, sn, -sn, cs) * (position.xy * w * vec2(1.0, mix(1.52, 1.05, uSmoke)));
    mv.xy += local;
    // Corner height over the wreck's ground: the cards melt into the street instead of being cut by it.
    vGround = (dot(viewMatrix[1].xyz, mv.xyz) + cameraPosition.y - aEmitter.y) / (0.3 * s);
    gl_Position = projectionMatrix * mv;
    // Depth is taken a little nearer than the card stands, so a wall behind it does not slice it off in a line.
    vec4 near = projectionMatrix * vec4(mv.xy, min(mv.z + 0.5 * w, -0.12), 1.0);
    gl_Position.z = near.z / near.w * gl_Position.w;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSmoke;
  varying vec2 vUv;
  varying float vAge;
  varying float vSeed;
  varying float vGround;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm3(vec2 p) {
    return vnoise(p) * 0.55 + vnoise(p * 2.15 + vec2(7.3, 1.9)) * 0.30 + vnoise(p * 4.4 + vec2(3.1, 9.7)) * 0.15;
  }
  void main() {
    vec2 q = vUv * 2.0 - 1.0;
    float ground = smoothstep(0.0, 1.0, vGround);
    float n = fbm3(vUv * mix(vec2(3.4, 2.6), vec2(3.0, 3.0), uSmoke) + vec2(vSeed * 19.0, -uTime * mix(2.9, 0.38, uSmoke)));
    if (uSmoke > 0.5) {
      float a = smoothstep(1.0, 0.14, length(q) + (n - 0.52) * 1.15);
      a *= smoothstep(0.0, 0.18, vAge) * (1.0 - smoothstep(0.45, 1.0, vAge)) * 0.58;
      float underLit = (1.0 - smoothstep(0.0, 0.48, vAge)) * clamp(1.0 - vUv.y * 1.1, 0.0, 1.0);
      vec3 soot = mix(vec3(0.042, 0.036, 0.036), vec3(0.028, 0.032, 0.040), vAge) * (0.68 + n * 0.68);
      vec3 rim = vec3(0.036, 0.046, 0.058) * smoothstep(0.25, 0.92, vUv.y) * n;
      vec3 fireBounce = vec3(0.55, 0.16, 0.03) * underLit * (0.65 + n * 0.55);
      gl_FragColor = vec4(soot + rim + fireBounce, a * ground);
    } else {
      // Taper and lick flame tongues upward.
      q.x += (n - 0.5) * 0.82 * vUv.y;
      float taper = 1.0 + max(q.y, 0.0) * 1.05;
      float shape = 1.0 - length(vec2(q.x * taper, q.y));
      float a = smoothstep(0.02, 0.36, shape + (n - 0.52) * 1.08 - vAge * 0.24);
      a *= smoothstep(0.0, 0.1, vAge) * (1.0 - smoothstep(0.55, 1.0, vAge));
      float heat = clamp(shape * 1.55 + (n - 0.46) * 1.05 - vAge * 0.72, 0.0, 1.0);
      vec3 c = mix(vec3(1.15, 0.08, 0.01), vec3(2.8, 0.62, 0.04), smoothstep(0.08, 0.48, heat));
      c = mix(c, vec3(4.5, 2.55, 0.82), smoothstep(0.54, 0.96, heat));
      gl_FragColor = vec4(c, a * 0.84 * ground);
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

  // Flickering spill light faked as warm multi-lobe additive pools on the wet asphalt (no extra scene lights).
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { uFlicker: { value: 1 }, uTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uFlicker;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float d = clamp(1.0 - r, 0.0, 1.0);
        float ripple = 0.90 + 0.10 * sin(p.x * 5.0 + uTime * 3.8) * cos(p.y * 5.0 - uTime * 3.1);
        vec3 outerCol = vec3(1.15, 0.34, 0.05) * (d * d * 0.38);
        vec3 innerCol = vec3(1.85, 0.82, 0.22) * pow(d, 4.5) * 0.36;
        gl_FragColor = vec4((outerCol + innerCol) * uFlicker * ripple, 1.0);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const quads = emitters.map((e) => {
    const g = new THREE.PlaneGeometry(e.size * 6.8, e.size * 6.8);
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
      glowMat.uniforms.uFlicker.value = 0.82 + 0.12 * Math.sin(t * 11.3) + 0.09 * Math.sin(t * 23.7 + 1.7);
    },
  };
}
