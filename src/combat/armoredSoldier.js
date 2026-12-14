import * as THREE from 'three';

/**
 * Per-variant PBR presentation profiles and shared ground contact-shadow helper
 * for the Cycles-baked skinned soldier GLBs (`soldier_<variant>[_low].glb`).
 *
 * Each GLB already carries sculpted human anatomy, armor plates, pouches, baked
 * weapons, normal maps, AO/roughness/metalness maps, and visor/optic emission maps.
 * These profiles tune material contrast, visor/optic luminescence, armor specular
 * separation, and tactical rim lighting so every faction reads crisply in both
 * dark NOW corridors and bright THEN daylight.
 */

export const SOLDIER_LOOK_PROFILES = Object.freeze({
  asf: Object.freeze({
    emissiveIntensity: 2.4,
    envMapIntensityHigh: 1.52,
    envMapIntensityLow: 1.28,
    normalScaleHigh: 1.32,
    normalScaleLow: 1.2,
    roughnessScale: 0.92,
    rimColorTop: [0.34, 0.58, 0.78], // cool cyan-steel tactical edge
    rimColorBottom: [0.46, 0.28, 0.16],
    rimStrengthHigh: 0.72,
    rimStrengthLow: 0.54,
  }),
  salvage: Object.freeze({
    emissiveIntensity: 2.25,
    envMapIntensityHigh: 1.44,
    envMapIntensityLow: 1.24,
    normalScaleHigh: 1.32,
    normalScaleLow: 1.2,
    roughnessScale: 0.94,
    rimColorTop: [0.64, 0.44, 0.24], // warm amber/copper edge for desert/rust gear
    rimColorBottom: [0.38, 0.24, 0.16],
    rimStrengthHigh: 0.68,
    rimStrengthLow: 0.52,
  }),
  watch: Object.freeze({
    emissiveIntensity: 2.1,
    envMapIntensityHigh: 1.48,
    envMapIntensityLow: 1.26,
    normalScaleHigh: 1.28,
    normalScaleLow: 1.18,
    roughnessScale: 0.93,
    rimColorTop: [0.32, 0.6, 0.58], // harbour teal & brass rim
    rimColorBottom: [0.54, 0.4, 0.2],
    rimStrengthHigh: 0.68,
    rimStrengthLow: 0.5,
  }),
  voss: Object.freeze({
    emissiveIntensity: 1.55,
    envMapIntensityHigh: 1.45,
    envMapIntensityLow: 1.22,
    normalScaleHigh: 1.22,
    normalScaleLow: 1.14,
    roughnessScale: 0.95,
    rimColorTop: [0.46, 0.3, 0.34],
    rimColorBottom: [0.36, 0.2, 0.16],
    rimStrengthHigh: 0.58,
    rimStrengthLow: 0.44,
  }),
  holt: Object.freeze({
    emissiveIntensity: 1.45,
    envMapIntensityHigh: 1.38,
    envMapIntensityLow: 1.2,
    normalScaleHigh: 1.18,
    normalScaleLow: 1.12,
    roughnessScale: 0.98,
    rimColorTop: [0.3, 0.52, 0.58],
    rimColorBottom: [0.34, 0.28, 0.22],
    rimStrengthHigh: 0.54,
    rimStrengthLow: 0.42,
  }),
});

let sharedContactShadow = null;

/**
 * Soft radial ground contact-shadow disc placed directly under each soldier's boots
 * so stances, strides, and cover crouches stay visibly grounded on asphalt and stone.
 */
export function getSharedContactShadow() {
  if (sharedContactShadow) return sharedContactShadow;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;

  const geometry = new THREE.PlaneGeometry(0.86, 0.86);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  sharedContactShadow = { geometry, material, texture };
  return sharedContactShadow;
}
