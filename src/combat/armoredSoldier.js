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
    surface: Object.freeze({ wear: 1.0, dirt: 0.42, armored: 0, bands: 1, dirtColor: [0.085, 0.078, 0.068], plateTint: [0.95, 1.0, 1.06], accent: [0.62, 0.3, 0.03], optic: [0.05, 0.24, 0.42] }),
    emissiveIntensity: 2.6,
    envMapIntensityHigh: 1.25,
    envMapIntensityLow: 1.05,
    normalScaleHigh: 1.32,
    normalScaleLow: 1.2,
    roughnessScale: 1.04,
    rimColorTop: [0.34, 0.58, 0.78], // cool cyan-steel tactical edge
    rimColorBottom: [0.46, 0.28, 0.16],
    rimStrengthHigh: 0.36,
    rimStrengthLow: 0.27,
  }),
  salvage: Object.freeze({
    surface: Object.freeze({ wear: 1.0, dirt: 0.55, armored: 0, bands: 0, dirtColor: [0.11, 0.08, 0.05], plateTint: [1.05, 1.0, 0.92], accent: [0.5, 0.2, 0.05], optic: [0.2, 0.085, 0.015] }),
    emissiveIntensity: 2.25,
    envMapIntensityHigh: 1.18,
    envMapIntensityLow: 1.02,
    normalScaleHigh: 1.32,
    normalScaleLow: 1.2,
    roughnessScale: 1.04,
    rimColorTop: [0.64, 0.44, 0.24], // warm amber/copper edge for desert/rust gear
    rimColorBottom: [0.38, 0.24, 0.16],
    rimStrengthHigh: 0.34,
    rimStrengthLow: 0.26,
  }),
  watch: Object.freeze({
    surface: Object.freeze({ wear: 0.85, dirt: 0.36, armored: 0, bands: 0, dirtColor: [0.09, 0.08, 0.062], plateTint: [1.08, 1.05, 0.98], accent: [0.5, 0.36, 0.12], optic: [0.04, 0.13, 0.13] }),
    emissiveIntensity: 2.1,
    envMapIntensityHigh: 1.21,
    envMapIntensityLow: 1.03,
    normalScaleHigh: 1.28,
    normalScaleLow: 1.18,
    roughnessScale: 1.04,
    rimColorTop: [0.32, 0.6, 0.58], // harbour teal & brass rim
    rimColorBottom: [0.54, 0.4, 0.2],
    rimStrengthHigh: 0.34,
    rimStrengthLow: 0.25,
  }),
  voss: Object.freeze({
    surface: Object.freeze({ wear: 0.3, dirt: 0.12, armored: 0, bands: 0, dirtColor: [0.06, 0.055, 0.05], plateTint: [1.0, 1.0, 1.0], accent: [0.3, 0.02, 0.03], optic: [0.22, 0.012, 0.018] }),
    emissiveIntensity: 1.55,
    envMapIntensityHigh: 1.19,
    envMapIntensityLow: 1.0,
    normalScaleHigh: 1.22,
    normalScaleLow: 1.14,
    roughnessScale: 1.04,
    rimColorTop: [0.46, 0.3, 0.34],
    rimColorBottom: [0.36, 0.2, 0.16],
    rimStrengthHigh: 0.3,
    rimStrengthLow: 0.22,
  }),
  holt: Object.freeze({
    surface: Object.freeze({ wear: 0.0, dirt: 0.0, armored: 0, bands: 0, dirtColor: [0.06, 0.055, 0.05], plateTint: [1.0, 1.0, 1.0], accent: [0.2, 0.2, 0.2], optic: [0, 0, 0] }),
    emissiveIntensity: 1.45,
    envMapIntensityHigh: 1.38,
    envMapIntensityLow: 1.2,
    normalScaleHigh: 1.18,
    normalScaleLow: 1.12,
    roughnessScale: 0.98,
    rimColorTop: [0.3, 0.52, 0.58],
    rimColorBottom: [0.34, 0.28, 0.22],
    rimStrengthHigh: 0.28,
    rimStrengthLow: 0.21,
  }),
});

/** Armored troopers (spec.armored): the ASF look in charcoal, with amber markings and an amber visor. */
export const HEAVY_LOOK_PROFILE = Object.freeze({
  ...SOLDIER_LOOK_PROFILES.asf,
  emissiveTint: [2.2, 0.42, 0.04], // turns the pale blue emission map amber
  rimColorTop: [0.74, 0.5, 0.26],
  rimStrengthHigh: 0.4,
  rimStrengthLow: 0.3,
  envMapIntensityHigh: 1.4,
  envMapIntensityLow: 1.2,
  surface: Object.freeze({
    ...SOLDIER_LOOK_PROFILES.asf.surface,
    armored: 1,
    bands: 0,
    plateTint: [0.62, 0.59, 0.57],
    optic: [1.1, 0.3, 0.02],
  }),
});

/** Coil light of the tether rigs, linear. The arrival ghost and the charge glow use it too (enemies.js). */
export const TETHER_LIGHT = Object.freeze([0.62, 0.2, 1.0]);

const recoveryLook = (surface) =>
  Object.freeze({
    ...SOLDIER_LOOK_PROFILES.asf,
    emissiveTint: [3.6, 0.42, 2.0], // turns the pale blue emission map violet
    rimColorTop: [0.6, 0.42, 0.86],
    rimColorBottom: [0.36, 0.28, 0.44],
    rimStrengthHigh: 0.42,
    rimStrengthLow: 0.32,
    surface: Object.freeze({
      ...SOLDIER_LOOK_PROFILES.asf.surface,
      wear: 0.8,
      armored: 2,
      bands: 0,
      plateTint: [0.86, 0.84, 0.94],
      accent: [0.62, 0.56, 0.74],
      optic: [0.72, 0.12, 1.1],
      ...surface,
    }),
  });

/** Named characters in the trooper's armour: same mesh family, textures and shader program, own paint. */
export const CHARACTER_LOOK_PROFILES = Object.freeze({
  // Colonel Garrick: midnight blue plate kept clean, brass rank and trim, a white hot visor.
  garrick: Object.freeze({
    ...SOLDIER_LOOK_PROFILES.asf,
    emissiveTint: [2.6, 2.1, 1.7],
    rimColorTop: [0.86, 0.84, 0.78],
    rimColorBottom: [0.4, 0.34, 0.24],
    rimStrengthHigh: 0.5,
    rimStrengthLow: 0.38,
    envMapIntensityHigh: 1.5,
    envMapIntensityLow: 1.25,
    surface: Object.freeze({
      ...SOLDIER_LOOK_PROFILES.asf.surface,
      wear: 0.4,
      dirt: 0.12,
      armored: 2,
      bands: 0,
      plateTint: [0.42, 0.5, 0.68],
      accent: [0.78, 0.5, 0.14],
      optic: [1.15, 1.05, 0.9],
    }),
  }),
  // Corporal Okafor: olive plate, his own orange on the shoulder, a green visor.
  okafor: Object.freeze({
    ...SOLDIER_LOOK_PROFILES.asf,
    emissiveTint: [0.35, 1.7, 1.0],
    rimColorTop: [0.56, 0.7, 0.42],
    surface: Object.freeze({
      ...SOLDIER_LOOK_PROFILES.asf.surface,
      dirt: 0.5,
      armored: 2,
      plateTint: [0.74, 0.88, 0.5],
      accent: [0.85, 0.3, 0.04],
      optic: [0.03, 0.42, 0.24],
    }),
  }),
  // Recovery trooper (spec.tether) under his tether rig: cold grey plate, violet coil, dial and visor.
  recovery: recoveryLook({}),
  // Private Marsh: the same rig after a bad fall, dust to the collar.
  marsh: recoveryLook({ wear: 1, dirt: 0.85 }),
});

/** Recovery Marksman (spec.role 'marksman'): ash green cowl and plates, bone markings, crimson optics. */
export const MARKSMAN_LOOK_PROFILE = Object.freeze({
  ...SOLDIER_LOOK_PROFILES.asf,
  emissiveTint: [5, 0.1, 0.05],
  tint: [1.12, 1.4, 1.06], // over the whole map, so the cloth takes it too
  rimColorTop: [0.72, 0.3, 0.26],
  rimColorBottom: [0.3, 0.34, 0.3],
  rimStrengthHigh: 0.4,
  rimStrengthLow: 0.32,
  surface: Object.freeze({
    ...SOLDIER_LOOK_PROFILES.asf.surface,
    wear: 0.7,
    dirt: 0.5,
    armored: 0.55,
    bands: 0,
    plateTint: [0.6, 0.72, 0.6],
    accent: [0.4, 0.38, 0.3],
    optic: [3.4, 0.1, 0.07],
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
