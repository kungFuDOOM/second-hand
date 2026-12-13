/**
 * Loader and materials for the Blender base kit (tools/blender/base_kit.py), shared by the intro set
 * and the playable pod room. Meshes are named `core_<mat>`, `detail_<mat>` or `Door_<mat>`.
 * Geometry is shared between users and flagged `userData.shared`: never dispose it.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const assets = { hall: null, bay: null, pod: null };
let loading = null;

export function loadBaseKit() {
  const base = import.meta.env?.BASE_URL || '/';
  const loader = new GLTFLoader();
  const get = (key, file) =>
    loader
      .loadAsync(`${base}assets/models/${file}`)
      .then((gltf) => {
        gltf.scene.traverse((o) => {
          if (o.geometry) o.geometry.userData.shared = true;
        });
        assets[key] = gltf.scene;
      })
      .catch((error) => console.error(`[base kit] ${file} failed to load`, error));
  loading ??= Promise.all([get('hall', 'base_hall.glb'), get('bay', 'base_podbay.glb'), get('pod', 'intro_pod.glb')]);
  return loading;
}

export const getKitAsset = (key) => assets[key];

const sharedKitHigh = { value: 1.0 };

export function setKitQuality(isHigh) {
  sharedKitHigh.value = isHigh ? 1.0 : 0.0;
}

/** A fresh material set (same programs), so one user can flash its lamps without touching the other. */
export function createKitMaterials() {
  const std = (color, roughness, metalness, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true, ...extra });
  const glow = (color, emissive, intensity) =>
    std(color, 0.45, 0, { emissive: new THREE.Color(emissive), emissiveIntensity: intensity });
  return {
    under: std('#1c222a', 0.9, 0.1),
    dark: std('#2c343e', 0.38, 0.74),
    paint: std('#4a555e', 0.5, 0.3),
    steel: std('#7d8892', 0.24, 0.9),
    floor: std('#353d46', 0.24, 0.7),
    olive: std('#424b37', 0.76, 0.18),
    rust: std('#6e3a22', 0.74, 0.4),
    rubber: std('#171a1e', 0.86, 0),
    hazard: std('#c89516', 0.48, 0.28),
    lamp: glow('#240000', '#ff2414', 4.2),
    strip: glow('#0a161a', '#a8e4f6', 2.2),
    screen: glow('#041c20', '#38e4d8', 1.85),
  };
}

/** Clone a kit model with runtime materials. Returns { group, door, details }. */
export function instantiateKit(key, materials) {
  const group = new THREE.Group();
  group.name = `base-kit-${key}`;
  const door = new THREE.Group();
  const details = [];
  for (const child of assets[key]?.children ?? []) {
    const mesh = child.clone();
    const [kind, ...rest] = mesh.name.split('_');
    mesh.material = materials[rest.join('_')] ?? materials.dark;
    mesh.receiveShadow = true;
    if (kind === 'detail') details.push(mesh);
    (kind === 'Door' ? door : group).add(mesh);
  }
  if (door.children.length) group.add(door);
  return { group, door, details };
}

const SURFACE_SHADER = {
  vertex: [
    [
      '#include <common>',
      '#include <common>\nattribute vec2 aSurface;\nattribute vec4 aGlow;\nvarying vec2 vSurface;\nvarying vec4 vGlow;\nvarying vec3 vKitWorldPos;\nvarying vec3 vKitWorldNormal;',
    ],
    [
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvSurface = aSurface;\nvGlow = aGlow;\nvKitWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvKitWorldNormal = normalize(mat3(modelMatrix) * objectNormal);',
    ],
  ],
  fragment: [
    [
      '#include <common>',
      `#include <common>
uniform float uLamp;
uniform float uKitHigh;
varying vec2 vSurface;
varying vec4 vGlow;
varying vec3 vKitWorldPos;
varying vec3 vKitWorldNormal;
float kitHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kitNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(kitHash(i), kitHash(i + vec2(1.0, 0.0)), f.x), mix(kitHash(i + vec2(0.0, 1.0)), kitHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec2 kitFaceUv(vec3 wp, vec3 wn) {
  vec3 w = abs(wn);
  return w.y > 0.65 ? wp.xz : (w.x > w.z ? wp.zy : wp.xy);
}
float kitDetail(vec2 uv) {
  float macro = kitNoise(uv * 2.4);
  float grain = kitNoise(vec2(uv.x * 26.0, uv.y * 5.6));
  return macro * 0.62 + grain * 0.38;
}`,
    ],
    [
      '#include <color_fragment>',
      `#include <color_fragment>
vec2 kitUv = kitFaceUv(vKitWorldPos, vKitWorldNormal);
float kitD = kitDetail(kitUv);
float kitEdge = 0.0;
float kitFloorOil = 0.0;
float kitScratch = 0.0;
float kitStain = 0.0;
float floorGrime = 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.55, vKitWorldPos.y)) * smoothstep(0.22, 0.85, kitD);
float grimeMod = mix(0.82, 1.16, kitD) * floorGrime;
diffuseColor.rgb *= grimeMod;
if (uKitHigh > 0.5) {
  // Curvature-based chipped steel edge wear along bulkhead ribs, bevels, and frame seams.
  vec3 nW = normalize(vKitWorldNormal);
  float curv = length(fwidth(nW));
  float edgeNoise = kitNoise(kitUv * 6.8 + vec2(2.1, -3.7));
  kitEdge = smoothstep(0.038, 0.16, curv) * smoothstep(0.28, 0.78, edgeNoise) * smoothstep(0.18, 0.65, vSurface.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 1.45, vec3(0.74, 0.80, 0.86), 0.5), kitEdge * 0.85);
  // Soot / oil blotches, and fine scuffs on the metals (faded by pixel footprint to avoid shimmer).
  kitStain = smoothstep(0.55, 0.80, kitNoise(kitUv * 1.5 + vec2(7.1, 2.3)) * 0.68 + kitNoise(kitUv * 5.1) * 0.32);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.70, 0.66, 0.60), kitStain * 0.7);
  float scFade = 1.0 - smoothstep(0.005, 0.018, length(fwidth(kitUv)));
  float sc = max(kitNoise(vec2(kitUv.x * 3.0 + kitUv.y, kitUv.y * 58.0)), kitNoise(vec2(kitUv.x * 47.0, kitUv.y * 2.4)) - 0.05);
  kitScratch = smoothstep(0.72, 0.92, sc) * scFade * smoothstep(0.2, 0.7, vSurface.y);
  diffuseColor.rgb *= 1.0 + 0.6 * kitScratch;
  // Subtle oily sheen patches on floor deck plating.
  float upMask = smoothstep(0.78, 0.96, nW.y) * (1.0 - smoothstep(0.05, 0.32, vKitWorldPos.y));
  kitFloorOil = upMask * smoothstep(0.46, 0.74, kitNoise(vKitWorldPos.xz * 1.65 + vec2(2.3, -4.1)));
  diffuseColor.rgb *= mix(1.0, 0.74, kitFloorOil);
}`,
    ],
    [
      '#include <roughnessmap_fragment>',
      `float roughnessFactor = clamp(vSurface.x + (kitD - 0.5) * mix(0.20, 0.42, vSurface.y), 0.10, 0.96);
if (uKitHigh > 0.5) {
  roughnessFactor = mix(roughnessFactor, 0.34, kitStain * 0.6);
  roughnessFactor = mix(roughnessFactor, 0.14, kitScratch * 0.85);
  roughnessFactor = mix(roughnessFactor, 0.16, kitEdge * 0.8);
  roughnessFactor = mix(roughnessFactor, 0.14, kitFloorOil * 0.78);
}`,
    ],
    [
      '#include <metalnessmap_fragment>',
      'float metalnessFactor = clamp(vSurface.y + kitEdge * 0.22, 0.0, 1.0);',
    ],
    [
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
if (uKitHigh > 0.5) {
  float kitDistFade = 1.0 - smoothstep(3.0, 14.0, length(vViewPosition));
  if (kitDistFade > 0.01) {
    float bumpH = (kitD * 0.65 + kitNoise(kitUv * 16.0 + vec2(5.1, -2.3)) * 0.35) * kitDistFade;
    vec3 dPosX = dFdx(vViewPosition);
    vec3 dPosY = dFdy(vViewPosition);
    float dHdx = dFdx(bumpH);
    float dHdy = dFdy(bumpH);
    vec3 r1 = cross(dPosY, normal);
    vec3 r2 = cross(normal, dPosX);
    float det = dot(dPosX, r1);
    if (abs(det) > 1e-5) {
      float bumpScale = mix(0.024, 0.036, vSurface.y);
      vec3 surfGrad = sign(det) * (dHdx * r1 + dHdy * r2) / max(abs(det), 1e-3);
      normal = normalize(normal - clamp(surfGrad, vec3(-0.22), vec3(0.22)) * bumpScale);
    }
  }
}`,
    ],
    [
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
if (uKitHigh > 0.5) {
  // Subtle cold-steel grazing Fresnel rim catch in dark sci-fi corridors.
  vec3 kitV = normalize(vViewPosition);
  float kitFresnel = pow(1.0 - clamp(dot(normal, kitV), 0.0, 1.0), 3.6);
  float kitUpBias = 0.45 + 0.55 * clamp(vKitWorldNormal.y * 0.5 + 0.5, 0.0, 1.0);
  reflectedLight.indirectSpecular += vec3(0.11, 0.19, 0.25) * kitFresnel * (0.28 + 0.72 * vSurface.y) * kitUpBias * (1.0 - roughnessFactor * 0.65);
}`,
    ],
    ['#include <emissivemap_fragment>', 'totalEmissiveRadiance = vGlow.rgb * mix( 1.0, uLamp, vGlow.a );'],
  ],
};

/** One material for any mix of untextured surfaces: colour, roughness, metalness and glow per vertex. */
function createSurfaceMaterial(lamp) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 1.55 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLamp = lamp;
    shader.uniforms.uKitHigh = sharedKitHigh;
    for (const [from, to] of SURFACE_SHADER.vertex) shader.vertexShader = shader.vertexShader.replace(from, to);
    for (const [from, to] of SURFACE_SHADER.fragment) shader.fragmentShader = shader.fragmentShader.replace(from, to);
  };
  material.customProgramCacheKey = () => 'kit-surface-v5';
  return material;
}

/**
 * Bakes static, untextured, opaque meshes (world matrices up to date) into one geometry, so they cost
 * one draw call. `lampMaterial` marks the surfaces whose glow follows `lamp.value`.
 */
function bakeSurfaces(meshes, lampMaterial) {
  const parts = meshes.map((mesh) => {
    const { geometry: source, material } = mesh;
    const count = source.attributes.position.count;
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(source.index.clone());
    // Kit attributes are quantized: expand to floats before applying the transform.
    for (const name of ['position', 'normal']) {
      const from = source.attributes[name];
      const to = new THREE.Float32BufferAttribute(count * 3, 3);
      for (let i = 0; i < count; i++) to.setXYZ(i, from.getX(i), from.getY(i), from.getZ(i));
      geometry.setAttribute(name, to);
    }
    geometry.applyMatrix4(mesh.matrixWorld);
    const isLamp = material === lampMaterial;
    const glow = material.emissive.clone().multiplyScalar(isLamp ? 1 : material.emissiveIntensity);
    const tint = material.vertexColors ? source.attributes.color : null;
    const color = new Float32Array(count * 3);
    const surface = new Float32Array(count * 2);
    const glows = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const c = material.color;
      color.set([c.r * (tint?.getX(i) ?? 1), c.g * (tint?.getY(i) ?? 1), c.b * (tint?.getZ(i) ?? 1)], i * 3);
      surface.set([material.roughness, material.metalness], i * 2);
      glows.set([glow.r, glow.g, glow.b, isLamp ? 1 : 0], i * 4);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('aSurface', new THREE.BufferAttribute(surface, 2));
    geometry.setAttribute('aGlow', new THREE.BufferAttribute(glows, 4));
    return geometry;
  });
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return merged;
}

/**
 * Single mesh for `core` then `detail` meshes. Returns { mesh, setDetail(high) }: detail is a draw
 * range at the end, so Low drops it without a second mesh.
 */
export function mergeSurfaces({ core, detail = [], lampMaterial = null, lamp = { value: 0 } }) {
  const geometry = bakeSurfaces([...core, ...detail], lampMaterial);
  const coreCount = core.reduce((n, mesh) => n + mesh.geometry.index.count, 0);
  const mesh = new THREE.Mesh(geometry, createSurfaceMaterial(lamp));
  mesh.receiveShadow = true;
  return {
    mesh,
    setDetail: (high) => {
      sharedKitHigh.value = high ? 1.0 : 0.0;
      geometry.setDrawRange(0, high ? Infinity : coreCount);
    },
  };
}
