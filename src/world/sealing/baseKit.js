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

/** A fresh material set (same programs), so one user can flash its lamps without touching the other. */
export function createKitMaterials() {
  const std = (color, roughness, metalness, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true, ...extra });
  const glow = (color, emissive, intensity) =>
    std(color, 0.5, 0, { emissive: new THREE.Color(emissive), emissiveIntensity: intensity });
  return {
    under: std('#15191e', 0.85, 0.15),
    dark: std('#23282e', 0.5, 0.65),
    paint: std('#4d565c', 0.62, 0.3),
    steel: std('#6b737a', 0.36, 0.8),
    floor: std('#333a40', 0.3, 0.65),
    olive: std('#3f4636', 0.7, 0.3),
    rust: std('#5a3423', 0.66, 0.5),
    rubber: std('#0c0d0f', 0.62, 0),
    hazard: std('#b98a14', 0.55, 0.25),
    lamp: glow('#200000', '#ff1a10', 3),
    strip: glow('#0a1416', '#9fd8e8', 1.6),
    screen: glow('#04181a', '#2fd0c4', 0.9),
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
float kitDetail(vec3 wp, vec3 wn) {
  vec3 w = abs(wn);
  vec2 uv = w.y > 0.65 ? wp.xz : (w.x > w.z ? wp.zy : wp.xy);
  float macro = kitNoise(uv * 2.4);
  float grain = kitNoise(vec2(uv.x * 26.0, uv.y * 5.5));
  return macro * 0.65 + grain * 0.35;
}`,
    ],
    [
      '#include <color_fragment>',
      `#include <color_fragment>
float kitD = kitDetail(vKitWorldPos, vKitWorldNormal);
float floorGrime = 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.42, vKitWorldPos.y)) * smoothstep(0.25, 0.85, kitD);
float grimeMod = mix(0.89, 1.08, kitD) * floorGrime;
diffuseColor.rgb *= grimeMod;`,
    ],
    [
      '#include <roughnessmap_fragment>',
      'float roughnessFactor = clamp(vSurface.x + (kitD - 0.5) * mix(0.16, 0.24, vSurface.y), 0.12, 0.96);',
    ],
    ['#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;'],
    ['#include <emissivemap_fragment>', 'totalEmissiveRadiance = vGlow.rgb * mix( 1.0, uLamp, vGlow.a );'],
  ],
};

/** One material for any mix of untextured surfaces: colour, roughness, metalness and glow per vertex. */
function createSurfaceMaterial(lamp) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 1.15 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLamp = lamp;
    for (const [from, to] of SURFACE_SHADER.vertex) shader.vertexShader = shader.vertexShader.replace(from, to);
    for (const [from, to] of SURFACE_SHADER.fragment) shader.fragmentShader = shader.fragmentShader.replace(from, to);
  };
  material.customProgramCacheKey = () => 'kit-surface-v2';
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
  return { mesh, setDetail: (high) => geometry.setDrawRange(0, high ? Infinity : coreCount) };
}
