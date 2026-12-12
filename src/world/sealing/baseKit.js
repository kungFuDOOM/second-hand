/**
 * Loader and materials for the Blender base kit (tools/blender/base_kit.py), shared by the intro set
 * and the playable pod room. Meshes are named `core_<mat>`, `detail_<mat>` or `Door_<mat>`.
 * Geometry is shared between users and flagged `userData.shared`: never dispose it.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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
