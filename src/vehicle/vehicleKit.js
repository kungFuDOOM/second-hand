/**
 * What the vehicles of level 6 are built with. Parts are modelled with the long guns' hard surface kit (centimetres,
 * +Z the nose, +X the left side) and baked into metres with the nose at -Z, as the driving code wants them.
 *
 * A whole body is one draw: its paint, steel, rubber and glass differ only in vertex attributes (colour, roughness,
 * metalness). Its lamps are a second draw, dimmed by group, and its soft light and shadow on the deck a third.
 */
import * as THREE from 'three';
import { createWearTextures } from '../viewmodel/gunBuilder.js';

/** Colour, roughness, metalness of everything a vehicle is made of. */
export const FINISH = Object.freeze({
  ochre: ['#9a7a3e', 0.74, 0.08],
  sand: ['#6f6350', 0.86, 0.04],
  navy: ['#2b3946', 0.52, 0.32],
  bone: ['#a9aca6', 0.6, 0.12],
  orange: ['#c4501a', 0.66, 0.06],
  stripe: ['#c9a227', 0.68, 0.05],
  steel: ['#4c5258', 0.5, 0.9],
  dark: ['#22262a', 0.68, 0.65],
  bright: ['#a4abb0', 0.34, 1.0],
  rubber: ['#17181a', 0.96, 0.0],
  canvas: ['#4d4a38', 0.98, 0.0],
  seat: ['#2b2622', 0.9, 0.0],
  glass: ['#0a1016', 0.07, 0.75],
  copper: ['#8a5a36', 0.42, 0.95],
});

/** Lamp groups: they are dimmed one by one. */
export const LAMPS = Object.freeze({ head: 0, tail: 1, brake: 2, alarm: 3 });

const UV = 0.13; // against the gun kit's 9 cm tile: one tile of wear every 70 cm
const _c = new THREE.Color();

function read(part) {
  // The kit builds one mesh per material name; only the geometry is wanted here.
  const names = new Proxy({}, { get: () => undefined });
  return part.build('part', names).children.map((m) => ({ key: m.name.slice('part-'.length), geometry: m.geometry }));
}

function merged(list, extra) {
  const total = list.reduce((n, s) => n + s.geometry.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  const arrays = { position: new Float32Array(total * 3), normal: new Float32Array(total * 3), color: new Float32Array(total * 3), uv: new Float32Array(total * 2), [extra.name]: new Float32Array(total * extra.size) };
  let at = 0;
  for (const { key, geometry } of list) {
    const { position, normal, uv, color } = geometry.attributes;
    const look = extra.look(key);
    for (let i = 0; i < position.count; i++, at++) {
      // Half a turn about Y and centimetres to metres.
      arrays.position.set([-position.getX(i) * 0.01, position.getY(i) * 0.01, -position.getZ(i) * 0.01], at * 3);
      arrays.normal.set([-normal.getX(i), normal.getY(i), -normal.getZ(i)], at * 3);
      arrays.uv.set([uv.getX(i) * UV, uv.getY(i) * UV], at * 2);
      const tint = color.getX(i);
      arrays.color.set([look.color.r * tint, look.color.g * tint, look.color.b * tint], at * 3);
      arrays[extra.name].set(look.extra, at * extra.size);
    }
    geometry.dispose();
  }
  const sizes = { position: 3, normal: 3, color: 3, uv: 2, [extra.name]: extra.size };
  for (const [name, data] of Object.entries(arrays)) out.setAttribute(name, new THREE.BufferAttribute(data, sizes[name]));
  out.computeBoundingSphere();
  return out;
}

/** Bakes gun kit parts whose material names are keys of FINISH into one geometry. */
export function bakeHull(...parts) {
  return merged(parts.flatMap(read), {
    name: 'aSurf', size: 2,
    look(key) {
      const f = FINISH[key];
      if (!f) throw new Error(`no finish called ${key}`);
      return { color: _c.set(f[0]).clone(), extra: [f[1], f[2]] };
    },
  });
}

/** The same for lamps: material names 'head', 'tail', 'brake', 'alarm', with their colours. */
export function bakeLamps(part, colors) {
  return merged(read(part), {
    name: 'aLamp', size: 1,
    look: (key) => ({ color: _c.set(colors[key]).clone(), extra: [LAMPS[key]] }),
  });
}

/** Turns a baked geometry so that what was turned about the length lies across: wheels. */
export function acrossX(geometry) {
  geometry.rotateY(Math.PI / 2);
  return geometry;
}

let wear = null;
let wearUsers = 0;

/** The body material. `uWear`: x burnt 0..1, y damage 0..1. Every vehicle has its own, all share one program. */
export function createHullMaterial() {
  wear ??= createWearTextures(256);
  wearUsers += 1;
  const uniforms = { uWear: { value: new THREE.Vector2(0, 0) } };
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff', roughness: 1, metalness: 1, vertexColors: true, envMapIntensity: 1.1,
    map: wear.map, normalMap: wear.normal, roughnessMap: wear.orm, normalScale: new THREE.Vector2(0.5, 0.5),
  });
  material.name = 'l6-hull';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWear = uniforms.uWear;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSurf;\nvarying vec2 vSurf;\nvarying vec3 vBodyAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;\nvBodyAt = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec2 uWear;
varying vec2 vSurf;
varying vec3 vBodyAt;
float vkDust;
float vkBurn;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  // Road dirt climbs from the sills, soot spreads with the damage. Both break up along the wear map.
  float grain = texture2D(map, vBodyAt.zy * 0.9 + vBodyAt.x * 0.31).r;
  float blot = texture2D(map, vBodyAt.zx * 0.21 + vBodyAt.y * 0.17).r;
  vkDust = smoothstep(1.05, 0.25, vBodyAt.y + (grain - 0.75) * 0.9) * 0.62 * smoothstep(0.02, 0.2, vSurf.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.145, 0.118, 0.088), vkDust);
  vkBurn = clamp(uWear.x + smoothstep(1.0 - 0.34 * uWear.y, 1.06 - 0.3 * uWear.y, blot * 1.25) * step(0.001, uWear.y), 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.016, 0.015) * (0.5 + grain), vkBurn * 0.94);
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(mix(mix(vSurf.x, vSurf.x * roughnessFactor * 1.25, 0.8), 0.95, max(vkDust, vkBurn)), 0.05, 1.0);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.y * (1.0 - max(vkDust, vkBurn * 0.8));');
  };
  material.customProgramCacheKey = () => 'l6-hull-1';
  return {
    material,
    wear: uniforms.uWear.value,
    dispose() {
      material.dispose();
      wearUsers -= 1;
      if (wearUsers > 0 || !wear) return;
      for (const t of Object.values(wear)) t.dispose();
      wear = null;
    },
  };
}

/** Lamp faces: unlit, brighter than white, one level per lamp group. */
export function createLampMaterial() {
  const levels = new THREE.Vector4(1, 1, 0, 0);
  const material = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true });
  material.name = 'l6-lamps';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLevels = { value: levels };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLamp;\nuniform vec4 uLevels;\nvarying float vLevel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLevel = aLamp < 0.5 ? uLevels.x : aLamp < 1.5 ? uLevels.y : aLamp < 2.5 ? uLevels.z : uLevels.w;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLevel;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.05 + vLevel;');
  };
  material.customProgramCacheKey = () => 'l6-lamps-1';
  return { material, levels };
}

/**
 * Soft light and shadow that a vehicle lays on the deck, and the haze in its headlights: one draw, premultiplied.
 * `shape`: { halfWidth, halfLength, lampY, lampZ, lampX, color }.
 */
export function createDeckGlow({ halfWidth, halfLength, lampX, lampY, lampZ, color, reach = 17 }) {
  const position = [];
  const uv = [];
  const kind = [];
  const index = [];
  const quad = (k, corners) => {
    const base = position.length / 3;
    for (const c of corners) position.push(...c);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    kind.push(k, k, k, k);
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const w = halfWidth * 1.45;
  const l = halfLength * 1.3;
  quad(0, [[-w, 0.02, l], [w, 0.02, l], [w, 0.02, -l], [-w, 0.02, -l]]);
  const near = -lampZ + 0.4;
  quad(1, [[-1.6, 0.035, -near], [1.6, 0.035, -near], [5.4, 0.035, -near - reach], [-5.4, 0.035, -near - reach]].map(([x, y, z]) => [x, y, z]));
  for (const s of [-1, 1]) {
    // Two crossed cards per lamp: thin from any side, and the chase camera only ever sees them from behind.
    const x = s * lampX;
    const z = lampZ - 0.05;
    quad(2, [[x, lampY - 0.07, z], [x, lampY + 0.07, z], [x * 1.25, lampY + 0.75, z - 7], [x * 1.25, lampY - 1.05, z - 7]]);
    quad(2, [[x - 0.07, lampY, z], [x + 0.07, lampY, z], [x * 1.25 + 0.95, lampY - 0.15, z - 7], [x * 1.25 - 0.95, lampY - 0.15, z - 7]]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  geometry.setIndex(index);
  const uniforms = {
    uShade: { value: 0.5 }, // the shadow under the car
    uBeam: { value: 0 }, // the headlights
    uLift: { value: 0 }, // height over the deck: the shadow and the pool fade away
    uColor: { value: new THREE.Color(color) },
  };
  const material = new THREE.ShaderMaterial({
    name: 'l6-deck-glow',
    uniforms,
    vertexShader: /* glsl */ `
attribute float aKind;
uniform float uLift;
varying vec2 vUv;
varying float vKind;
varying float vFar;
void main() {
  vUv = uv;
  vKind = aKind;
  vec3 p = position;
  if (aKind < 1.5) p.y -= uLift;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFar = -mv.z;
  gl_Position = projectionMatrix * mv;
  // A touch nearer than it lies, so it never fights the deck.
  if (aKind < 1.5) gl_Position.z -= 0.0006 * gl_Position.w;
}`,
    fragmentShader: /* glsl */ `
uniform float uShade;
uniform float uBeam;
uniform float uLift;
uniform vec3 uColor;
varying vec2 vUv;
varying float vKind;
varying float vFar;
void main() {
  float a = 0.0;
  vec3 light = vec3(0.0);
  float ground = 1.0 - smoothstep(0.1, 1.9, uLift);
  if (vKind < 0.5) {
    vec2 q = abs(vUv * 2.0 - 1.0);
    float d = length(max(q - vec2(0.32, 0.5), 0.0) / vec2(0.68, 0.5));
    a = uShade * pow(1.0 - smoothstep(0.0, 1.0, d), 1.4) * ground;
  } else if (vKind < 1.5) {
    float x = vUv.x * 2.0 - 1.0;
    float two = exp(-pow((abs(x) - 0.34) * 2.6, 2.0));
    float along = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.7);
    light = uColor * two * along * (1.0 - smoothstep(0.75, 1.0, abs(x))) * uBeam * 0.34 * ground;
  } else {
    // UVs run across at u = side of the lamp, v = out along the beam.
    float x = vUv.x * 2.0 - 1.0;
    float along = pow(1.0 - vUv.y, 2.2);
    light = uColor * exp(-x * x * 5.0) * (1.0 - smoothstep(0.7, 1.0, abs(x))) * along * uBeam * 0.05 * smoothstep(0.6, 2.5, vFar);
  }
  if (a + light.r + light.g + light.b < 0.0015) discard;
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * step(0.5, vKind), a);
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'l6-deck-glow';
  mesh.userData.skipAO = true;
  mesh.renderOrder = 4;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  return {
    mesh, uniforms,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/** The contact shadow is all there is on Low, where the sun's shadows are baked. */
export const shadeFor = (tier) => (tier === 'Low' ? 0.74 : 0.5);

/** An all terrain wheel lying along Z, centimetres. `r` radius, `w` width. */
export function wheelPart(part, { r = 46, w = 34, rim = 'steel', hub = 'dark', lugs = 18 } = {}) {
  const h = w / 2;
  const seg = lugs * 6;
  part.lathe('rubber', [0, 0], [[-h, r * 0.6], [-h, r * 0.86], [-h + 3, r * 0.97], [-h + 4, r]], { seg: 40 });
  part.lathe('rubber', [0, 0], [[-h + 4, r], [-2, r + 0.4]], { flutes: lugs, fluteDepth: 4, fluteSpan: [-h, 0], seg });
  part.lathe('rubber', [0, 0], [[-2, r - 3.6], [2, r - 3.6]], { seg: 40 });
  part.lathe('rubber', [0, 0], [[2, r + 0.4], [h - 4, r]], { flutes: lugs, fluteDepth: 4, fluteSpan: [0, h], seg });
  part.lathe('rubber', [0, 0], [[h - 4, r], [h - 3, r * 0.97], [h, r * 0.86], [h, r * 0.6]], { seg: 40 });
  for (const s of [-1, 1]) {
    // A dished rim with a bolted beadlock ring on both faces, so either side can be the outside.
    const ring = s > 0 ? [[h - 5, r * 0.3], [h - 7, r * 0.52], [h - 1, r * 0.57], [h + 1, r * 0.6], [h + 1, r * 0.66], [h - 0.4, r * 0.68]] : [[-h + 0.4, r * 0.68], [-h - 1, r * 0.66], [-h - 1, r * 0.6], [-h + 1, r * 0.57], [-h + 7, r * 0.52], [-h + 5, r * 0.3]];
    part.lathe(rim, [0, 0], ring, { seg: 28 });
    part.lathe(hub, [0, 0], s > 0 ? [[h - 5, r * 0.3], [h - 1, r * 0.2], [h + 1.5, r * 0.17], [h + 1.5, 0]] : [[-h - 1.5, 0], [-h - 1.5, r * 0.17], [-h + 1, r * 0.2], [-h + 5, r * 0.3]], { seg: 16 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      part.box('dark', [Math.sin(a) * r * 0.42, Math.cos(a) * r * 0.42, s * (h - 4)], [5, 9, 4], { c: 0.8, roll: -a });
      part.box('bright', [Math.sin(a + 0.5) * r * 0.63, Math.cos(a + 0.5) * r * 0.63, s * (h + 1)], [2, 2, 1.4], { c: 0.4 });
    }
  }
  return part;
}

/** Round bars in any direction, centimetres, in the frame of the gun kit. Goes into bakeHull like any other part. */
export function createTubes() {
  const list = [];
  const _a = new THREE.Vector3();
  const _b = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);
  const _q = new THREE.Quaternion();
  const push = (key, geometry) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    list.push({ name: `part-${key}`, geometry: g });
  };
  const tubes = {
    bar(key, a, b, r = 2.4, seg = 10) {
      _a.fromArray(a);
      _b.fromArray(b);
      const length = _a.distanceTo(_b);
      const g = new THREE.CylinderGeometry(r, r, length, seg, 1, false);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 0.7, (uv.getY(i) * length) / 9);
      g.applyQuaternion(_q.setFromUnitVectors(_up, _b.clone().sub(_a).normalize()));
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
      push(key, g);
      return tubes;
    },
    /** A bent bar through all the points, with round knees. */
    run(key, points, r = 2.4, seg = 10) {
      for (let i = 0; i < points.length - 1; i++) tubes.bar(key, points[i], points[i + 1], r, seg);
      for (let i = 1; i < points.length - 1; i++) tubes.ball(key, points[i], r * 1.02);
      return tubes;
    },
    ball(key, at, r) {
      push(key, new THREE.SphereGeometry(r, 10, 6).translate(...at));
      return tubes;
    },
    /** A ring lying flat (axis Y), or standing across with `tilt`. */
    ring(key, at, radius, r = 2, { seg = 36, tilt = 0 } = {}) {
      push(key, new THREE.TorusGeometry(radius, r, 8, seg).rotateX(Math.PI / 2 - tilt).translate(...at));
      return tubes;
    },
    build: () => ({ children: list }),
  };
  return tubes;
}
