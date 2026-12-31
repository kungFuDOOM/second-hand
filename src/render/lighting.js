import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HARBOUR_NOW_LIGHTS, HARBOUR_THEN_LIGHTS, hazardPulse } from './harbourLights.js';
import { blackoutBlend, blackoutLevel, cutFill, emergencyGain, lampGain, RECOVERY_NOW_LIGHTS, RECOVERY_THEN_LIGHTS } from './recoveryLights.js';
import { TRANSIT_NOW_LIGHTS, TRANSIT_THEN_LIGHTS } from './transitLights.js';
import { BULWARK_NOW_LIGHTS, BULWARK_THEN_LIGHTS } from './bulwarkLights.js';
import { ORIGIN_X as SPINE_X } from '../world/transit/layout.js';
import { indoorShadowRadius, softShadowsReady } from './softShadows.js';

const BASE_URL = import.meta.env.BASE_URL || '/';
const LAYER_THEN = 1;

function assetUrl(relativePath) {
  return `${BASE_URL}${relativePath.replace(/^\/+/, '')}`;
}

/**
 * Per-timeline lighting, environment, sky, and fog presets (PLAN.md section 5).
 * Both timelines share the exact same fixed light pool:
 *   1 shadowed DirectionalLight + 1 HemisphereLight + 4 local PointLights.
 * No light is ever added or removed at runtime.
 */
const TIMELINE_PRESETS = Object.freeze({
  // THEN (2411): luminous late-morning coastal sun with golden architectural highlights,
  // warm limestone/foliage bounce fill, deeper cerulean shadows, and crisp coastal aerial haze.
  0: {
    key: {
      color: '#ffe5bc',
      intensity: 2.82,
      position: [-16, 19, -11],
      target: [1, 0, 0],
      shadowRadius: 2.2,
      shadowBounds: [-24, 24, 18, -18],
    },
    hemi: {
      skyColor: '#58afff',
      groundColor: '#b59462',
      intensity: 0.92,
    },
    points: [
      // Under North arcade (west) - warm cafe lantern
      { position: [-9.5, 2.85, -7.8], color: '#ffba48', intensity: 14.5, distance: 15, decay: 2 },
      // Under North arcade (east) - warm shop lantern
      { position: [8.5, 2.85, -7.8], color: '#ffba48', intensity: 14.5, distance: 15, decay: 2 },
      // Tram stop canopy warm overhead lamp
      { position: [0.0, 2.95, 4.1], color: '#ffc964', intensity: 8.5, distance: 12, decay: 2 },
      // East plaza lamp post warm fill (also muzzle-flash borrow slot)
      { position: [12.0, 4.0, -2.5], color: '#ffbc52', intensity: 11.0, distance: 14, decay: 2 },
    ],
    fogColor: '#82c8f8',
    fogDensity: 0.0048,
    envIntensity: 0.82,
    envRotY: Math.PI * 0.22,
    fallbackBg: '#5aaef0',
  },

  // NOW (2650): gritty cinematic sci-fi storm & enclosed industrial lid — deep slate-navy shadows
  // carved by strong raking moonlight/storm key, fiery sodium amber pools, and razor-cold cyan Authority LEDs.
  1: {
    key: {
      color: '#a8d4fa',
      intensity: 2.35,
      position: [-12, 20, -7],
      target: [0, 0, 0],
      shadowRadius: 2.6,
      shadowBounds: [-24, 24, 18, -18],
    },
    hemi: {
      skyColor: '#4a749a',
      groundColor: '#2a3442',
      intensity: 0.62,
    },
    points: [
      // West avenue sodium overhead fixture (molten amber industrial pool)
      { position: [-7.8, 4.9, -1.2], color: '#ff7a16', intensity: 88.0, distance: 28, decay: 2, flicker: 0.06 },
      // Central Ration Block 17 bulkhead + bronze plaque razor-cold Authority LED
      { position: [3.2, 3.2, -3.2], color: '#68dcff', intensity: 60.0, distance: 24, decay: 2, flicker: 0.015 },
      // South security checkpoint / converted tram stop sodium lamp
      { position: [0.2, 3.1, 3.6], color: '#ff7814', intensity: 78.0, distance: 24, decay: 2, flicker: 0.05 },
      // East containment bulkhead cold Authority LED (also muzzle-flash borrow slot)
      { position: [13.5, 4.8, 0.2], color: '#64d6ff', intensity: 66.0, distance: 26, decay: 2, flicker: 0.018 },
    ],
    fogColor: '#101c28',
    fogDensity: 0.022,
    envIntensity: 0.68,
    envRotY: 0,
    fallbackBg: '#0b141e',
  },
});

// Zone lighting overrides reusing the exact same 4 pooled PointLights
// (zero added lights, zero shader program changes) + tighter shadow frustums.
const NOW_ZONE_OVERRIDES = {
  merrow: null,
  'then-arcade': null,
  'pod-bay': Object.freeze({
    keyIntensity: 0.18,
    hemiIntensity: 0.36,
    envIntensity: 0.48,
    fogColor: '#0c151f',
    fogDensity: 0.024,
    shadowTarget: Object.freeze([-70, 0, 0]),
    shadowBounds: Object.freeze([-9, 9, 8, -8]),
    points: Object.freeze([
      Object.freeze({ position: [-67.4, 1.1, 3.15], color: '#ff6414', intensity: 22.0, distance: 12, decay: 2, flicker: 0.075 }),
      Object.freeze({ position: [-69.4, 2.85, -0.8], color: '#8cd4ff', intensity: 24.0, distance: 13, decay: 2, flicker: 0.015 }),
      Object.freeze({ position: [-71.9, 0.9, 0.9], color: '#1ef2e8', intensity: 16.0, distance: 9, decay: 2, flicker: 0.018 }),
      Object.freeze({ position: [-66.2, 2.5, 0.0], color: '#6acaff', intensity: 15.0, distance: 11, decay: 2, flicker: 0.012 }),
    ]),
  }),
  'ration-corridor': Object.freeze({
    keyIntensity: 0.14,
    hemiIntensity: 0.34,
    envIntensity: 0.46,
    fogColor: '#0d1722',
    fogDensity: 0.024,
    shadowTarget: Object.freeze([-45, 0, -2]),
    shadowBounds: Object.freeze([-20, 20, 20, -20]),
    points: Object.freeze([
      // 0: Warm sodium pendant over the central kiosk
      Object.freeze({ position: [-45, 6.5, 0.5], color: '#ff8a30', intensity: 110.0, distance: 30, decay: 2, flicker: 0.05 }),
      // 1: Cold LED pendant on the arrival side, reaching the west stair and barriers
      Object.freeze({ position: [-56, 6, 3], color: '#6ad8ff', intensity: 100.0, distance: 30, decay: 2, flicker: 0.016 }),
      // 2: Bulkhead approach cold LED + crisp red status contrast
      Object.freeze({ position: [-22.6, 2.70, 0.0], color: '#64d0ff', intensity: 34.0, distance: 14, decay: 2, flicker: 0.016 }),
      // 3: Amber lamp that marks the atrium exit (also muzzle-flash borrow slot)
      Object.freeze({ position: [-29.9, 3.6, 0.0], color: '#ff8c2c', intensity: 34.0, distance: 13, decay: 2, flicker: 0.03 }),
    ]),
  }),
  // The Harbour Works under the Arc: enclosed, so the moon key is all but gone.
  'harbour-gallery': Object.freeze({
    keyIntensity: 0.12,
    hemiIntensity: 0.34,
    envIntensity: 0.46,
    fogColor: '#0d1722',
    fogDensity: 0.022,
    shadowTarget: Object.freeze([33, 0, 0]),
    shadowBounds: Object.freeze([-12, 12, 10, -10]),
    points: Object.freeze([
      Object.freeze({ position: [30.5, 5.2, 2.9], color: '#ff8a30', intensity: 44.0, distance: 16, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [36.5, 5.2, -2.0], color: '#6ad8ff', intensity: 46.0, distance: 16, decay: 2, flicker: 0.016 }),
      Object.freeze({ position: [39.0, 4.2, 0.4], color: '#1ef2e8', intensity: 16.0, distance: 9, decay: 2, flicker: 0.02 }),
      Object.freeze({ position: [27.2, 3.6, 0.4], color: '#ff8c2c', intensity: 22.0, distance: 11, decay: 2, flicker: 0.03 }),
    ]),
  }),
  'harbour-intake': Object.freeze({
    keyIntensity: 0.12,
    hemiIntensity: 0.36,
    envIntensity: 0.5,
    fogColor: '#0d1722',
    fogDensity: 0.02,
    shadowTarget: Object.freeze([54, 0, -3]),
    shadowBounds: Object.freeze([-18, 18, 16, -16]),
    points: Object.freeze([
      Object.freeze({ position: [45.0, 7.4, -1.5], color: '#ff8a30', intensity: 120.0, distance: 30, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [61.0, 7.4, -4.0], color: '#6ad8ff', intensity: 110.0, distance: 30, decay: 2, flicker: 0.016 }),
      Object.freeze({ position: [53.0, -1.0, 0.0], color: '#1ef2e8', intensity: 26.0, distance: 14, decay: 2, flicker: 0.02 }),
      Object.freeze({ position: [66.4, 3.2, -12.0], color: '#ff8c2c', intensity: 36.0, distance: 14, decay: 2, flicker: 0.03 }),
    ]),
  }),
  'harbour-breakwater': Object.freeze({
    keyIntensity: 0.1,
    hemiIntensity: 0.3,
    envIntensity: 0.42,
    fogColor: '#0c151f',
    fogDensity: 0.026,
    shadowTarget: Object.freeze([82, 0, -12]),
    shadowBounds: Object.freeze([-16, 16, 8, -8]),
    points: Object.freeze([
      Object.freeze({ position: [72.5, 3.2, -12.0], color: '#6ad8ff', intensity: 30.0, distance: 12, decay: 2, flicker: 0.016 }),
      Object.freeze({ position: [80.0, 3.2, -12.0], color: '#6ad8ff', intensity: 30.0, distance: 12, decay: 2, flicker: 0.02 }),
      Object.freeze({ position: [85.6, 3.0, -12.0], color: '#ff7814', intensity: 28.0, distance: 11, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [91.0, 3.2, -12.0], color: '#6ad8ff', intensity: 30.0, distance: 12, decay: 2, flicker: 0.016 }),
    ]),
  }),
  'harbour-stack': Object.freeze({
    keyIntensity: 0.12,
    hemiIntensity: 0.36,
    envIntensity: 0.48,
    fogColor: '#0d1722',
    fogDensity: 0.02,
    shadowTarget: Object.freeze([104, 0, -12]),
    shadowBounds: Object.freeze([-14, 14, 14, -14]),
    points: Object.freeze([
      Object.freeze({ position: [98.0, 8.4, -18.0], color: '#ff8a30', intensity: 110.0, distance: 28, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [112.6, 12.8, -12.0], color: '#6ad8ff', intensity: 90.0, distance: 26, decay: 2, flicker: 0.016 }),
      Object.freeze({ position: [101.0, 6.0, -6.0], color: '#6acaff', intensity: 46.0, distance: 18, decay: 2, flicker: 0.02 }),
      Object.freeze({ position: [110.8, 3.6, -3.2], color: '#ff8c2c', intensity: 30.0, distance: 12, decay: 2, flicker: 0.03 }),
    ]),
  }),
  // Level 2, THE SCRUBBER HALLS (world/scrubber): sodium beacons over black water, and a cold key
  // through the roof seams (the 2650 roofs cast nothing) so drums, rails and blades throw real shadows.
  'scrubber-intake': Object.freeze({
    keyIntensity: 0.62,
    hemiIntensity: 0.33,
    envIntensity: 0.5,
    fogColor: '#141a1e',
    fogDensity: 0.02,
    shadowTarget: Object.freeze([415, 0, 0]),
    shadowBounds: Object.freeze([-17, 17, 13, -13]),
    points: Object.freeze([
      Object.freeze({ position: [404.5, 5.4, 0], color: '#ff8a30', intensity: 95.0, distance: 24, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [415, 6.4, 0], color: '#6ad0ff', intensity: 70.0, distance: 24, decay: 2, flicker: 0.016 }),
      Object.freeze({ position: [426, 5.0, -6.0], color: '#ff7a1c', intensity: 85.0, distance: 22, decay: 2, flicker: 0.06 }),
      Object.freeze({ position: [426.4, 4.4, 6.4], color: '#ff8a30', intensity: 62.0, distance: 18, decay: 2, flicker: 0.04 }),
    ]),
  }),
  'scrubber-gallery': Object.freeze({
    keyIntensity: 0.6,
    hemiIntensity: 0.32,
    envIntensity: 0.46,
    fogColor: '#10181d',
    fogDensity: 0.022,
    shadowTarget: Object.freeze([448, 0, 0]),
    shadowBounds: Object.freeze([-20, 20, 11, -11]),
    points: Object.freeze([
      Object.freeze({ position: [434.2, 5.2, -3.0], color: '#ff8a30', intensity: 80.0, distance: 20, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [447, -2.6, 0], color: '#2fb8b0', intensity: 70.0, distance: 22, decay: 2, flicker: 0.03 }),
      Object.freeze({ position: [460.4, 5.4, -3.6], color: '#ff7a1c', intensity: 90.0, distance: 22, decay: 2, flicker: 0.06 }),
      Object.freeze({ position: [464.6, 3.6, 3.0], color: '#6ad0ff', intensity: 44.0, distance: 16, decay: 2, flicker: 0.016 }),
    ]),
  }),
  'scrubber-core': Object.freeze({
    keyIntensity: 0.62,
    hemiIntensity: 0.33,
    envIntensity: 0.5,
    fogColor: '#15191b',
    fogDensity: 0.016,
    shadowTarget: Object.freeze([486, 0, 0]),
    shadowBounds: Object.freeze([-20, 20, 20, -20]),
    points: Object.freeze([
      Object.freeze({ position: [475.0, 7.6, -6.0], color: '#ff8a30', intensity: 150.0, distance: 32, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [486, -3.2, 0], color: '#ff6a18', intensity: 100.0, distance: 26, decay: 2, flicker: 0.08 }),
      Object.freeze({ position: [497.4, 8.4, 0.0], color: '#ff7a1c', intensity: 95.0, distance: 30, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [486, 9.6, 9.0], color: '#6ad0ff', intensity: 85.0, distance: 32, decay: 2, flicker: 0.016 }),
    ]),
  }),
  // Level 3, THE SPINE (world/spine): cold light down from the reservoir head, deep teal off the water,
  // and a sodium lamp at each place Holt has to reach.
  'spine-atrium': Object.freeze({
    keyIntensity: 0.74,
    hemiIntensity: 0.42,
    envIntensity: 0.56,
    fogColor: '#0e1a24',
    fogDensity: 0.016,
    shadowTarget: Object.freeze([817, 0, 0]),
    shadowBounds: Object.freeze([-21, 21, 17, -17]),
    points: Object.freeze([
      Object.freeze({ position: [805.4, 5.6, 0], color: '#ff9a48', intensity: 80.0, distance: 20, decay: 2, flicker: 0.04 }),
      Object.freeze({ position: [812, -1.6, -4], color: '#3cb4dc', intensity: 95.0, distance: 24, decay: 2, flicker: 0.03 }),
      Object.freeze({ position: [831.4, 5.2, 2.4], color: '#ff8a30', intensity: 90.0, distance: 22, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [819.6, 7.6, 1.5], color: '#8ad2ff', intensity: 110.0, distance: 28, decay: 2, flicker: 0.016 }),
    ]),
  }),
  'spine-shaft': Object.freeze({
    keyIntensity: 0.74,
    hemiIntensity: 0.44,
    envIntensity: 0.56,
    fogColor: '#0e1a24',
    fogDensity: 0.015,
    shadowTarget: Object.freeze([848, 8, 0]),
    shadowBounds: Object.freeze([-22, 22, 17, -17]),
    points: Object.freeze([
      Object.freeze({ position: [839.2, 2.4, -4.6], color: '#3cb4dc', intensity: 70.0, distance: 22, decay: 2, flicker: 0.03 }),
      Object.freeze({ position: [852.0, 8.4, -3.0], color: '#ff9a48', intensity: 75.0, distance: 20, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [838.5, 13.0, 4.0], color: '#8ad2ff', intensity: 100.0, distance: 24, decay: 2, flicker: 0.016 }),
      Object.freeze({ position: [860.4, 15.6, -1.0], color: '#ff8a30', intensity: 85.0, distance: 20, decay: 2, flicker: 0.05 }),
    ]),
  }),
  'spine-spillway': Object.freeze({
    keyIntensity: 0.74,
    hemiIntensity: 0.42,
    envIntensity: 0.56,
    fogColor: '#0e1a25',
    fogDensity: 0.008,
    shadowTarget: Object.freeze([886, 12, 0]),
    shadowBounds: Object.freeze([-24, 24, 20, -20]),
    points: Object.freeze([
      Object.freeze({ position: [871, 17.6, -5], color: '#ff9440', intensity: 110.0, distance: 26, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [885, 10.4, 0], color: '#3cb4dc', intensity: 130.0, distance: 28, decay: 2, flicker: 0.03 }),
      Object.freeze({ position: [897, 17.6, 6], color: '#ff8a30', intensity: 115.0, distance: 26, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [887, 21.0, -8], color: '#8ad2ff', intensity: 130.0, distance: 34, decay: 2, flicker: 0.016 }),
    ]),
  }),
  'spine-crown': Object.freeze({
    keyIntensity: 0.74,
    hemiIntensity: 0.42,
    envIntensity: 0.56,
    fogColor: '#101c27',
    fogDensity: 0.013,
    shadowTarget: Object.freeze([919, 18.4, 0]),
    shadowBounds: Object.freeze([-19, 19, 17, -17]),
    points: Object.freeze([
      Object.freeze({ position: [910.6, 23.0, 2.4], color: '#ff9440', intensity: 95.0, distance: 22, decay: 2, flicker: 0.05 }),
      Object.freeze({ position: [917.2, 21.4, -4.6], color: '#3cc4ec', intensity: 80.0, distance: 20, decay: 2, flicker: 0.02 }),
      Object.freeze({ position: [924, 24.6, 5], color: '#8ad2ff', intensity: 115.0, distance: 28, decay: 2, flicker: 0.016 }),
      Object.freeze({ position: [927.6, 22.6, 0.6], color: '#46e0d8', intensity: 70.0, distance: 18, decay: 2, flicker: 0.02 }),
    ]),
  }),
  // Level 4, Old Harbour.
  ...HARBOUR_NOW_LIGHTS,
  // Level 5, RECOVERY.
  ...RECOVERY_NOW_LIGHTS,
  // Level 6, Transit Spine.
  ...TRANSIT_NOW_LIGHTS,
  // Level 7, Bulwark.
  ...BULWARK_NOW_LIGHTS,
};

const THEN_ARCADE_POINTS = Object.freeze([
  // 0: West stone arcade hanging lantern glow
  Object.freeze({ position: [-22.4, 3.85, 0.0], color: '#ffc966', intensity: 14.0, distance: 15, decay: 2 }),
  // 1: East stone arcade archway lantern onto Merrow market street
  Object.freeze({ position: [-18.0, 3.85, 0.0], color: '#ffcb6e', intensity: 13.5, distance: 15, decay: 2 }),
  // 2: Nearby Merrow North arcade warm cafe lantern
  Object.freeze({ position: [-9.5, 2.85, -7.8], color: '#ffc259', intensity: 10.0, distance: 14, decay: 2 }),
  // 3: Tram stop canopy warm overhead lamp (also muzzle-flash borrow slot)
  Object.freeze({ position: [0.0, 2.95, 4.1], color: '#ffce6e', intensity: 6.5, distance: 12, decay: 2 }),
]);

const THEN_ZONE_OVERRIDES = {
  merrow: null,
  'ration-corridor': Object.freeze({
    shadowTarget: Object.freeze([-22, 0, 0]),
    shadowBounds: Object.freeze([-20, 20, 16, -16]),
    points: THEN_ARCADE_POINTS,
  }),
  'then-arcade': Object.freeze({
    shadowTarget: Object.freeze([-18, 0, 0]),
    shadowBounds: Object.freeze([-18, 18, 16, -16]),
    points: THEN_ARCADE_POINTS,
  }),
  // The open 2411 harbour: the sun does the work, the lamps only warm the shade.
  'harbour-gallery': Object.freeze({
    shadowTarget: Object.freeze([34, 0, 0]),
    shadowBounds: Object.freeze([-20, 20, 16, -16]),
    points: Object.freeze([
      Object.freeze({ position: [33.0, 3.5, 7.6], color: '#ffc259', intensity: 7.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [43.0, 3.5, 7.6], color: '#ffc259', intensity: 7.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [35.3, 3.0, -8.2], color: '#ffba48', intensity: 8.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [29.0, 2.6, 0.0], color: '#ffce6e', intensity: 4.0, distance: 12, decay: 2 }),
    ]),
  }),
  'harbour-intake': Object.freeze({
    shadowTarget: Object.freeze([56, 0, -3]),
    shadowBounds: Object.freeze([-20, 20, 16, -16]),
    points: Object.freeze([
      Object.freeze({ position: [49.2, 3.5, 0.0], color: '#ffc259', intensity: 7.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [57.0, 3.5, 0.0], color: '#ffc259', intensity: 7.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [61.0, 3.6, 5.2], color: '#ffba48', intensity: 9.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [67.4, 3.5, -12.0], color: '#ffce6e', intensity: 6.0, distance: 12, decay: 2 }),
    ]),
  }),
  'harbour-breakwater': Object.freeze({
    shadowTarget: Object.freeze([82, 0, -12]),
    shadowBounds: Object.freeze([-18, 18, 12, -12]),
    points: Object.freeze([
      Object.freeze({ position: [71.5, 3.1, -10.6], color: '#ffc259', intensity: 6.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [84.0, 3.1, -10.6], color: '#ffc259', intensity: 6.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [91.0, 3.1, -10.6], color: '#ffc259', intensity: 6.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [78.0, 1.5, -12.0], color: '#ffce6e', intensity: 3.0, distance: 10, decay: 2 }),
    ]),
  }),
  'harbour-stack': Object.freeze({
    shadowTarget: Object.freeze([104, 0, -12]),
    shadowBounds: Object.freeze([-16, 16, 16, -16]),
    points: Object.freeze([
      Object.freeze({ position: [104.0, 18.9, -12.0], color: '#ffd27a', intensity: 40.0, distance: 22, decay: 2 }),
      Object.freeze({ position: [104.0, 5.6, -12.0], color: '#ffba48', intensity: 12.0, distance: 10, decay: 2 }),
      Object.freeze({ position: [105.6, 12.2, -13.0], color: '#ffc259', intensity: 9.0, distance: 9, decay: 2 }),
      Object.freeze({ position: [98.0, 3.0, -8.0], color: '#ffce6e', intensity: 6.0, distance: 12, decay: 2 }),
    ]),
  }),
  // Level 2 in 2411: glass roofs, so the sun does the work and the lamps only warm the shade.
  'scrubber-intake': Object.freeze({
    keyIntensity: 2.3,
    hemiIntensity: 0.6,
    envIntensity: 0.62,
    fogColor: '#b8d0da',
    fogDensity: 0.005,
    shadowTarget: Object.freeze([415, 0, 0]),
    shadowBounds: Object.freeze([-18, 18, 15, -15]),
    points: Object.freeze([
      Object.freeze({ position: [404, 4.2, -6.0], color: '#ffd9a0', intensity: 14.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [404, 4.2, 6.0], color: '#ffd9a0', intensity: 14.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [426, 4.2, 0.0], color: '#ffd9a0', intensity: 16.0, distance: 15, decay: 2 }),
      Object.freeze({ position: [415, 3.4, 0.0], color: '#ffe2b4', intensity: 9.0, distance: 13, decay: 2 }),
    ]),
  }),
  'scrubber-gallery': Object.freeze({
    keyIntensity: 2.3,
    hemiIntensity: 0.58,
    envIntensity: 0.6,
    fogColor: '#b9d2c8',
    fogDensity: 0.005,
    shadowTarget: Object.freeze([448, 0, 0]),
    shadowBounds: Object.freeze([-21, 21, 13, -13]),
    points: Object.freeze([
      Object.freeze({ position: [434, 3.6, 0.0], color: '#ffd9a0', intensity: 10.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [447, -0.6, 0], color: '#8cf0d8', intensity: 7.0, distance: 16, decay: 2 }),
      Object.freeze({ position: [460, 3.6, -5.0], color: '#ffd9a0', intensity: 14.0, distance: 13, decay: 2 }),
      Object.freeze({ position: [464, 3.6, 3.0], color: '#ffe2b4', intensity: 10.0, distance: 12, decay: 2 }),
    ]),
  }),
  'scrubber-core': Object.freeze({
    keyIntensity: 2.3,
    hemiIntensity: 0.6,
    envIntensity: 0.62,
    fogColor: '#dfe4d2',
    fogDensity: 0.005,
    shadowTarget: Object.freeze([486, 0, 0]),
    shadowBounds: Object.freeze([-21, 21, 21, -21]),
    points: Object.freeze([
      Object.freeze({ position: [486, -2.6, 0], color: '#ffb648', intensity: 170.0, distance: 24, decay: 2 }),
      Object.freeze({ position: [474, 4.4, -8.0], color: '#ffd9a0', intensity: 18.0, distance: 16, decay: 2 }),
      Object.freeze({ position: [498, 2.6, 0.0], color: '#ffd9a0', intensity: 18.0, distance: 16, decay: 2 }),
      Object.freeze({ position: [486, 3.2, 14.0], color: '#ffe2b4', intensity: 12.0, distance: 14, decay: 2 }),
    ]),
  }),
  // Level 3 in 2411: the exchange under its skylight on 1 October, low gold sun and warm bounce off the stone.
  'spine-atrium': Object.freeze({
    keyIntensity: 2.15,
    hemiIntensity: 0.52,
    envIntensity: 0.55,
    fogColor: '#d8cdb6',
    fogDensity: 0.0055,
    shadowTarget: Object.freeze([817, 0, 0]),
    shadowBounds: Object.freeze([-22, 22, 18, -18]),
    points: Object.freeze([
      Object.freeze({ position: [804, 4.0, -5.0], color: '#ffd29a', intensity: 12.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [813, 4.0, 6.0], color: '#ffd29a', intensity: 10.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [828, 4.4, -6.0], color: '#ffcf90', intensity: 14.0, distance: 15, decay: 2 }),
      Object.freeze({ position: [831, 4.0, 4.0], color: '#ffd29a', intensity: 12.0, distance: 14, decay: 2 }),
    ]),
  }),
  'spine-shaft': Object.freeze({
    keyIntensity: 2.15,
    hemiIntensity: 0.54,
    envIntensity: 0.56,
    fogColor: '#d8cdb6',
    fogDensity: 0.0055,
    shadowTarget: Object.freeze([848, 8, 0]),
    shadowBounds: Object.freeze([-22, 22, 18, -18]),
    points: Object.freeze([
      Object.freeze({ position: [840, 2.6, 3.0], color: '#ffd29a', intensity: 14.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [850, 8.4, -4.0], color: '#ffcf90', intensity: 14.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [838, 11.4, 4.0], color: '#ffd29a', intensity: 14.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [860, 15.0, 0.0], color: '#ffd29a', intensity: 16.0, distance: 14, decay: 2 }),
    ]),
  }),
  'spine-spillway': Object.freeze({
    keyIntensity: 2.15,
    hemiIntensity: 0.52,
    envIntensity: 0.55,
    fogColor: '#d9d0bc',
    fogDensity: 0.005,
    shadowTarget: Object.freeze([886, 12, 0]),
    shadowBounds: Object.freeze([-25, 25, 21, -21]),
    points: Object.freeze([
      Object.freeze({ position: [870, 16.0, 0], color: '#ffd29a', intensity: 14.0, distance: 16, decay: 2 }),
      Object.freeze({ position: [885, 9.6, 0], color: '#ffdca8', intensity: 16.0, distance: 16, decay: 2 }),
      Object.freeze({ position: [898, 16.4, -9], color: '#ffcf90', intensity: 14.0, distance: 15, decay: 2 }),
      Object.freeze({ position: [898, 16.4, 9], color: '#ffd29a', intensity: 14.0, distance: 15, decay: 2 }),
    ]),
  }),
  'spine-crown': Object.freeze({
    keyIntensity: 2.15,
    hemiIntensity: 0.54,
    envIntensity: 0.56,
    fogColor: '#dcd2be',
    fogDensity: 0.005,
    shadowTarget: Object.freeze([919, 18.4, 0]),
    shadowBounds: Object.freeze([-20, 20, 18, -18]),
    points: Object.freeze([
      Object.freeze({ position: [911, 22.0, 4], color: '#ffd29a', intensity: 12.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [920, 20.6, 0], color: '#ffe0b0', intensity: 10.0, distance: 12, decay: 2 }),
      Object.freeze({ position: [925, 22.0, -6], color: '#ffcf90', intensity: 12.0, distance: 14, decay: 2 }),
      Object.freeze({ position: [927, 21.6, 5], color: '#ffd29a', intensity: 12.0, distance: 14, decay: 2 }),
    ]),
  }),
  // Level 4, Old Harbour in October.
  ...HARBOUR_THEN_LIGHTS,
  // Level 5, RECOVERY.
  ...RECOVERY_THEN_LIGHTS,
  // Level 6, Transit Spine.
  ...TRANSIT_THEN_LIGHTS,
  // Level 7, Bulwark.
  ...BULWARK_THEN_LIGHTS,
};

/**
 * Paints the upper half of the equirectangular sky with fbm clouds. Directions match
 * THREE.SphereGeometry UVs, so the deck is seamless in U and the lit sides agree with the sun disc.
 */
function paintThenClouds(ctx, w, h, sunDir) {
  const rows = h >> 1;
  const img = ctx.getImageData(0, 0, w, rows);
  const px = img.data;

  const hash = (x, y) => {
    let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const noise = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let fx = x - xi;
    let fy = y - yi;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const a = hash(xi, yi);
    const b = hash(xi, yi + 1);
    const top = a + (hash(xi + 1, yi) - a) * fx;
    return top + (b + (hash(xi + 1, yi + 1) - b) * fx - top) * fy;
  };
  const fbm = (x, y, octaves) => {
    let sum = 0;
    let amp = 0.5;
    for (let o = 0; o < octaves; o++) {
      sum += noise(x, y) * amp;
      x = x * 2.03 + 17.1;
      y = y * 2.03 + 9.2;
      amp *= 0.5;
    }
    return sum / (1 - amp * 2);
  };
  const step = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const col = [0, 0, 0];
  const blend = (r, g, b, t) => {
    col[0] += (r - col[0]) * t;
    col[1] += (g - col[1]) * t;
    col[2] += (b - col[2]) * t;
  };

  const sunLen = Math.hypot(sunDir.x, sunDir.z) || 1;
  const sx = sunDir.x / sunLen;
  const sz = sunDir.z / sunLen;

  for (let y = 0; y < rows; y++) {
    const theta = ((y + 0.5) / h) * Math.PI;
    const dy = Math.cos(theta);
    const flat = Math.sin(theta);
    for (let x = 0; x < w; x++) {
      const phi = ((x + 0.5) / w) * Math.PI * 2;
      const dx = -Math.cos(phi) * flat;
      const dz = Math.sin(phi) * flat;
      const i = (y * w + x) * 4;
      col[0] = px[i];
      col[1] = px[i + 1];
      col[2] = px[i + 2];

      // 1 toward the sun azimuth, 0 away: golden on one side of the sky, cool blue on the other.
      const toward = Math.pow(Math.max(0, ((dx * sx + dz * sz) / (flat || 1)) * 0.5 + 0.5), 2.4);
      const low = 1 - step(0.02, 0.3, dy);
      blend(255, 196, 132, low * toward * 0.7);

      const inv = 1 / (dy + 0.17);
      const cu = dx * inv;
      const cv = dz * inv;

      if (dy > 0.16) {
        const streak = fbm((cu * 0.8 + cv * 0.6) * 0.9 + 40, (cv * 0.8 - cu * 0.6) * 5.5, 4);
        blend(228, 238, 255, step(0.5, 0.85, streak) * step(0.16, 0.42, dy) * 0.5);
      }

      const p = cu * 1.55;
      const q = cv * 1.55;
      const n = fbm(p, q, 5);
      const cover = step(0.5, 0.66, n) * step(0.03, 0.14, dy);
      if (cover > 0.002) {
        const nSun = fbm(p + sx * 0.2, q + sz * 0.2, 5);
        const lit = Math.min(1, Math.max(0, 0.48 + (n - nSun) * 4.6));
        const core = step(0.6, 0.78, n);
        const rim = cover * (1 - cover) * 4;
        const bright = Math.min(1, lit + rim * toward * 0.7);
        const r0 = col[0];
        const g0 = col[1];
        const b0 = col[2];
        col[0] = 74 + (255 - 74) * bright;
        col[1] = 104 + (240 - 104) * bright;
        col[2] = 158 + (214 - 158) * bright;
        blend(96, 122, 176, core * (1 - lit) * 0.6);
        blend(196, 218, 244, low * 0.45);
        const t = cover * 0.95;
        col[0] = r0 + (col[0] - r0) * t;
        col[1] = g0 + (col[1] - g0) * t;
        col[2] = b0 + (col[2] - b0) * t;
      }

      // Cumulus towers standing on the sea horizon.
      if (dy < 0.3) {
        const tower = 0.015 + 0.34 * Math.max(0, fbm(dx * 3.1 + 5, dz * 3.1 - 2, 4) - 0.34);
        const edge = tower - dy + (fbm(dx * 15 + dy * 13, dz * 15 - dy * 17, 4) - 0.5) * 0.09;
        if (edge > 0) {
          const crown = 1 - step(0.008, 0.07, edge);
          const puff = fbm(dx * 24 - dy * 31, dz * 24 + dy * 29, 3);
          const t = step(0, 0.022, edge) * 0.92;
          const lift = Math.min(1, crown * 0.75 + step(0.45, 0.72, puff) * 0.5);
          const r0 = col[0];
          const g0 = col[1];
          const b0 = col[2];
          col[0] = 122 + (255 - 122) * lift;
          col[1] = 152 + (228 - 152) * lift;
          col[2] = 196 + (204 - 196) * lift;
          blend(255, 190, 138, toward * 0.35);
          col[0] = r0 + (col[0] - r0) * t;
          col[1] = g0 + (col[1] - g0) * t;
          col[2] = b0 + (col[2] - b0) * t;
        }
      }

      px[i] = col[0];
      px[i + 1] = col[1];
      px[i + 2] = col[2];
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Generates a high-detail 1536x768 equirectangular coastal sky texture once at boot:
 * deep sapphire zenith -> rich cerulean -> luminous turquoise mid-sky -> warm coastal
 * horizon haze, with delicate high-altitude cirrus wisps and 3-tone painterly sunlit
 * cumulus cloud banks (cool sky-slate bases, pearl mid-bodies, warm cream-gold crowns).
 * Single texture tap per pixel keeps mobile & SwiftShader rendering blazing fast.
 */
function createBakedThenSkyTexture(sunDir, quality = 'High') {
  const w = quality === 'Low' ? 768 : 1536;
  const h = quality === 'Low' ? 384 : 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // 1. Multi-stop coastal Mediterranean sky gradient (y = 0 zenith -> y = h/2 horizon -> y = h nadir).
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#06206a');   // deep atmospheric sapphire zenith
  grad.addColorStop(0.16, '#0a3ea6');  // crisp cobalt upper sky
  grad.addColorStop(0.31, '#1868d2');  // rich cerulean mid-sky
  grad.addColorStop(0.425, '#3fa0e6'); // luminous coastal turquoise
  grad.addColorStop(0.482, '#a8d4f2'); // bright aerial-haze horizon
  grad.addColorStop(0.504, '#e6d4b8'); // warm sunlit coastal mist band
  grad.addColorStop(0.56, '#7fb8e0');  // below-horizon coastal reflection haze
  grad.addColorStop(1.0, '#4f92c8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 2. Cirrus, a cumulus deck and horizon cloud towers, lit from the sun direction. Baked once,
  // so both tiers keep a single texture tap per sky pixel.
  paintThenClouds(ctx, w, h, sunDir);

  // Subtle warm-tinted mist veil across horizon seam so fog merges seamlessly.
  const hazeGrad = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.56);
  hazeGrad.addColorStop(0.0, 'rgba(182, 226, 255, 0.0)');
  hazeGrad.addColorStop(0.55, 'rgba(234, 236, 228, 0.36)');
  hazeGrad.addColorStop(1.0, 'rgba(155, 210, 242, 0.0)');
  ctx.fillStyle = hazeGrad;
  ctx.fillRect(0, h * 0.42, w, h * 0.14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a single-draw-call stylized HDR sky dome for THEN (2411):
 * samples the prebaked gradient + multi-lit cloud texture (1 texture tap per pixel)
 * plus physically inspired Mie forward solar scatter, golden horizon warmth, subtle
 * solar crepuscular rays, and a crisp HDR sun disc/corona.
 */
function createThenSkyDome(sunDir, quality = 'High') {
  const skyTex = createBakedThenSkyTexture(sunDir.clone().normalize(), quality);
  const uniforms = {
    tSky: { value: skyTex },
    uCloudOffset: { value: 0 },
    uSunDir: { value: sunDir.clone().normalize() },
    uSunColor: { value: new THREE.Color(2.45, 1.98, 1.36) },
    uHorizonWarm: { value: new THREE.Color(0.42, 0.27, 0.14) },
  };

  const material = new THREE.ShaderMaterial({
    name: 'SecondHandThenSkyShader',
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      varying vec2 vUv;
      void main() {
        vDir = normalize(position);
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSky;
      uniform float uCloudOffset;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHorizonWarm;

      varying vec3 vDir;
      varying vec2 vUv;

      void main() {
        vec2 uv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
        // Texture is uploaded as SRGB8_ALPHA8 (hardware-linearized by WebGL2); no extra pow(2.2).
        vec3 sky = texture2D(tSky, uv).rgb * 0.86;
        // Keep the blues rich through AgX and let the sunlit cloud crowns push into HDR.
        float skyLum = dot(sky, vec3(0.2126, 0.7152, 0.0722));
        sky = max(mix(vec3(skyLum), sky, 1.2), 0.0) * (1.0 + smoothstep(0.42, 0.8, skyLum) * 0.75);

        vec3 dir = normalize(vDir + vec3(1e-5));
        float sunDot = clamp(dot(dir, uSunDir), 0.0, 1.0);
        float horizonBand = pow(clamp(1.0 - abs(dir.y), 0.0, 1.0), 3.6);

        // Broad atmospheric Mie scattering + warm sunlit horizon glow + delicate solar rays.
        float s2 = sunDot * sunDot;
        float s4 = s2 * s2;
        float s8 = s4 * s4;
        float mieWide = s2 * 0.025 + s4 * 0.07;
        float sunHalo = s8 * 0.24;
        float sunCorona = pow(max(0.0001, sunDot), 64.0) * 0.7;
        float sunCore = smoothstep(0.9984, 0.9996, sunDot) * 3.1;

        // Subtle radial sunbeams fanning softly from the solar azimuth near the horizon.
        vec3 side = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
        vec3 upS = cross(side, uSunDir);
        float ang = atan(dot(dir, upS), dot(dir, side));
        float rayWave = 0.5 + 0.5 * sin(ang * 9.0 + uCloudOffset * 18.0) * sin(ang * 5.0 - 1.1);
        float rays = pow(sunDot, 4.5) * (1.0 - smoothstep(0.985, 0.999, sunDot)) * rayWave * rayWave * 0.34;

        sky += uHorizonWarm * horizonBand * (0.06 + 0.9 * s2);
        sky += uSunColor * (mieWide + sunHalo + sunCorona + sunCore + rays);

        gl_FragColor = vec4(max(sky, 0.0), 1.0);
      }
    `,
  });

  const geometry = new THREE.SphereGeometry(142, 28, 16);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'merrow-then-sky-dome';
  mesh.layers.set(LAYER_THEN);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Render AFTER opaque world geometry (order 0) so Early-Z skips occluded sky pixels.
  mesh.renderOrder = 2;

  return { mesh, uniforms, geometry, material, texture: skyTex };
}

/** Brightest radiance level 5's reflections may hold. */
const LAB_ENV_PEAK = 0.9;

/** Scales every half float RGBA pixel brighter than `peak` down to it, keeping its hue. */
function dimHighlights(data, peak) {
  const { fromHalfFloat, toHalfFloat } = THREE.DataUtils;
  for (let i = 0; i < data.length; i += 4) {
    const r = fromHalfFloat(data[i]);
    const g = fromHalfFloat(data[i + 1]);
    const b = fromHalfFloat(data[i + 2]);
    const top = Math.max(r, g, b);
    if (top <= peak) continue;
    data[i] = toHalfFloat((r * peak) / top);
    data[i + 1] = toHalfFloat((g * peak) / top);
    data[i + 2] = toHalfFloat((b * peak) / top);
  }
}

/**
 * Creates the fixed light pool, pre-filters Poly Haven CC0 HDRIs via PMREMGenerator,
 * builds the stylized THEN sky dome, and exposes `setTimeline(t)` to swap lighting,
 * PMREM env, sky background, and fog without adding/removing lights or shader recompiles.
 */
export async function createLightingRig({ renderer, scene, vmScene, settings }) {
  const lightGroup = new THREE.Group();
  lightGroup.name = 'shared-light-pool';

  // 1. Shadowed DirectionalLight (sun in THEN, lid overhead key in NOW).
  const keyLight = new THREE.DirectionalLight('#ffefd0', 2.85);
  keyLight.name = 'key-directional';
  keyLight.castShadow = true;
  const shadowSize = settings.getShadowMapSize();
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 62;
  keyLight.shadow.camera.left = -24;
  keyLight.shadow.camera.right = 24;
  keyLight.shadow.camera.top = 18;
  keyLight.shadow.camera.bottom = -18;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.036;
  keyLight.shadow.radius = TIMELINE_PRESETS[0].key.shadowRadius;
  lightGroup.add(keyLight);
  lightGroup.add(keyLight.target);

  // 2. HemisphereLight (strong sky-blue / warm sandstone bounce in THEN, steel/slate bounce in NOW).
  const hemiLight = new THREE.HemisphereLight('#72beff', '#b5a176', 1.04);
  hemiLight.name = 'hemi-fill';
  lightGroup.add(hemiLight);

  // 3. Four pooled local PointLights (shared across both timelines).
  const pointLights = [];
  for (let i = 0; i < 4; i++) {
    const p = TIMELINE_PRESETS[0].points[i];
    const light = new THREE.PointLight(p.color, p.intensity, p.distance, p.decay);
    light.name = `pooled-point-${i}`;
    light.position.set(p.position[0], p.position[1], p.position[2]);
    lightGroup.add(light);
    pointLights.push(light);
  }

  // Ensure lights affect shared (0), THEN (1), and NOW (2) layers.
  lightGroup.traverse((obj) => {
    obj.layers.enable(0);
    obj.layers.enable(1);
    obj.layers.enable(2);
  });

  scene.add(lightGroup);

  // Stylized THEN sky dome aligned with the upper-left late-morning sun direction.
  const thenPreset = TIMELINE_PRESETS[0];
  const sunDir = new THREE.Vector3(
    thenPreset.key.position[0] - thenPreset.key.target[0],
    thenPreset.key.position[1] - thenPreset.key.target[1],
    thenPreset.key.position[2] - thenPreset.key.target[2]
  ).normalize();
  const skyDome = createThenSkyDome(sunDir, settings.quality);
  scene.add(skyDome.mesh);

  // Single FogExp2 instance whose color and density swap per timeline (zero shader churn).
  const fog = new THREE.FogExp2(TIMELINE_PRESETS[0].fogColor, TIMELINE_PRESETS[0].fogDensity);
  scene.fog = fog;

  const nowBgColor = new THREE.Color(TIMELINE_PRESETS[1].fallbackBg);
  const thenFallbackBg = new THREE.Color(TIMELINE_PRESETS[0].fallbackBg);

  // Pre-filter both Poly Haven HDRIs plus a neutral studio env for the viewmodel scene.
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const roomEnv = new RoomEnvironment();
  const vmEnvRT = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  if (vmScene) {
    vmScene.environment = vmEnvRT.texture;
  }

  const hdrLoader = new HDRLoader();
  hdrLoader.setDataType(THREE.HalfFloatType);

  let thenEnvRT = null;
  let nowEnvRT = null;

  const [thenHdr, nowHdr] = await Promise.all([
    hdrLoader.loadAsync(assetUrl('assets/env/autumn_field_puresky_1k.hdr')),
    hdrLoader.loadAsync(assetUrl('assets/env/aircraft_workshop_01_1k.hdr')),
  ]);

  thenHdr.mapping = THREE.EquirectangularReflectionMapping;
  thenHdr.minFilter = THREE.LinearFilter;
  thenHdr.magFilter = THREE.LinearFilter;
  thenEnvRT = pmrem.fromEquirectangular(thenHdr);
  thenHdr.dispose();

  nowHdr.mapping = THREE.EquirectangularReflectionMapping;
  nowEnvRT = pmrem.fromEquirectangular(nowHdr);
  // Level 5 is sealed underground: the same hall with its windows dimmed, so no daylight shines in a wet floor.
  dimHighlights(nowHdr.image.data, LAB_ENV_PEAK);
  nowHdr.needsUpdate = true;
  const labEnvRT = pmrem.fromEquirectangular(nowHdr);
  nowHdr.dispose();

  pmrem.dispose();

  let currentTimeline = 0;
  let currentZone = 'merrow';
  let muzzleLightActive = false;
  let flickerClock = 0;

  // Dedicated slot in the existing 4-light pool reused momentarily for muzzle flashes
  // so no light is ever added to or removed from the scene.
  const MUZZLE_POOL_INDEX = 3;
  // A second borrowed slot for big set piece blasts (the finale), so it never fights the muzzle flash.
  const BLAST_POOL_INDEX = 2;
  let blastLightActive = false;

  function getActivePoints(timeline = currentTimeline) {
    if (timeline === 1 && NOW_ZONE_OVERRIDES[currentZone]?.points) {
      return NOW_ZONE_OVERRIDES[currentZone].points;
    }
    if (timeline === 0 && THEN_ZONE_OVERRIDES[currentZone]?.points) {
      return THEN_ZONE_OVERRIDES[currentZone].points;
    }
    return TIMELINE_PRESETS[timeline === 1 ? 1 : 0].points;
  }

  // Level 5's blackout: what 2650 has lost, 0..1. It waits while Holt is in 2411 and holds for the next shift.
  const BLACKOUT_SECONDS = 0.8;
  const blackout = { k: 0, target: 0, shown: 0 };
  const inRecovery = (zone) => zone.startsWith('l5-');
  const registeredZones = { now: [], then: [] };
  let registeredAir = null;
  const inLate = (zone) => /^l(8|9|10|11)-/.test(zone);
  const inTransit = (zone) => zone.startsWith('l6-') || zone.startsWith('l7-') || (inLate(zone) && registeredAir === 'lab'); // level 7 keeps the same air and the same following key
  function registerZones({ now = {}, then = {}, air = 'open' } = {}) {
    registeredAir = air;
    for (const [name, spec] of Object.entries(now)) {
      NOW_ZONE_OVERRIDES[name] = spec;
      registeredZones.now.push(name);
    }
    for (const [name, spec] of Object.entries(then)) {
      THEN_ZONE_OVERRIDES[name] = spec;
      registeredZones.then.push(name);
    }
  }
  function unregisterZones() {
    for (const name of registeredZones.now) delete NOW_ZONE_OVERRIDES[name];
    for (const name of registeredZones.then) delete THEN_ZONE_OVERRIDES[name];
    registeredZones.now.length = 0;
    registeredZones.then.length = 0;
    registeredAir = null;
    if (inLate(currentZone)) currentZone = 'merrow';
  }
  /** Rooms with a real roof reflect the dimmed hall instead of the open canyon. */
  const nowEnv = () => (inRecovery(currentZone) || inTransit(currentZone) ? labEnvRT.texture : nowEnvRT.texture);
  /** The dark preset in force, or null. */
  const darkPreset = () => (currentTimeline === 1 && blackout.shown > 0 ? (NOW_ZONE_OVERRIDES[currentZone]?.blackout ?? null) : null);

  /** What lamp slot `index` is right now: the room's own, or the emergency strip that takes its place. */
  function pointSource(index) {
    const dark = darkPreset();
    return dark && blackout.shown >= 0.5 ? dark.points[index] : getActivePoints(currentTimeline)[index];
  }
  const pointGain = () => (darkPreset() ? (blackout.shown < 0.5 ? lampGain(blackout.shown) : emergencyGain(blackout.shown)) : 1);

  /** Key, fill and haze for the era, zone and blackout in force, written into one scratch object. */
  const level = { key: 0, hemi: 0, env: 0, fogDensity: 0, keyColor: new THREE.Color(), fogColor: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color() };
  const _darkColor = new THREE.Color();
  function resolveLevel() {
    const preset = TIMELINE_PRESETS[currentTimeline];
    const own = (currentTimeline === 1 ? NOW_ZONE_OVERRIDES : THEN_ZONE_OVERRIDES)[currentZone];
    level.key = own?.keyIntensity ?? preset.key.intensity;
    level.hemi = own?.hemiIntensity ?? preset.hemi.intensity;
    level.env = own?.envIntensity ?? preset.envIntensity;
    level.fogDensity = own?.fogDensity ?? preset.fogDensity;
    level.keyColor.set(own?.keyColor ?? preset.key.color);
    level.fogColor.set(own?.fogColor ?? preset.fogColor);
    level.sky.set(own?.hemiSky ?? preset.hemi.skyColor);
    level.ground.set(own?.hemiGround ?? preset.hemi.groundColor);
    const dark = darkPreset();
    blackoutLevel.value = dark ? blackout.shown : 0;
    if (!dark) return level;
    const k = blackoutBlend(blackout.shown);
    const mix = THREE.MathUtils.lerp;
    // Phones draw without the grade pass that lifts the dark for the others, and get looked at in daylight.
    const ungraded = settings.quality === 'Low' || settings.getDynamicRung?.().directRender;
    const lift = (ungraded ? 1.45 : 1) * cutFill(blackout.shown);
    level.key = mix(level.key, dark.keyIntensity, k);
    level.hemi = mix(level.hemi, dark.hemiIntensity * lift, k);
    level.env = mix(level.env, dark.envIntensity * lift, k);
    level.fogDensity = mix(level.fogDensity, dark.fogDensity, k);
    level.keyColor.lerp(_darkColor.set(dark.keyColor), k);
    level.fogColor.lerp(_darkColor.set(dark.fogColor).multiplyScalar(cutFill(blackout.shown)), k);
    level.sky.lerp(_darkColor.set(dark.hemiSky), k);
    level.ground.lerp(_darkColor.set(dark.hemiGround), k);
    return level;
  }

  function applyLevel() {
    const l = resolveLevel();
    keyLight.color.copy(l.keyColor);
    keyLight.intensity = l.key;
    hemiLight.intensity = l.hemi;
    hemiLight.color.copy(l.sky);
    hemiLight.groundColor.copy(l.ground);
    scene.environmentIntensity = l.env;
    if (currentTimeline === 1) scene.environment = nowEnv();
    fog.color.copy(l.fogColor);
    fog.density = l.fogDensity;
  }

  /**
   * Level 6 is 3 km long: its lamps repeat every `pitch` metres (`follow` in transitLights.js), and the four lights
   * leapfrog along the row so the ones nearest the camera are always the ones that are lit.
   */
  const follow = { x: SPINE_X, at: 0 };
  const ownZone = () => (currentTimeline === 1 ? NOW_ZONE_OVERRIDES : THEN_ZONE_OVERRIDES)[currentZone];
  const lampX = (src, f) => SPINE_X + src.position[0] + Math.round((follow.x + f.lead - SPINE_X - src.position[0]) / f.pitch) * f.pitch;
  const shadowStep = (f) => (settings.quality === 'Low' ? f.step * 2 : f.step);

  function stepFollow(cameraX) {
    follow.x = cameraX;
    const own = ownZone();
    const f = own?.follow;
    if (!f) return;
    for (let i = 0; i < pointLights.length; i++) {
      if (isBorrowed(i)) continue;
      const src = own.points[i];
      if (src) pointLights[i].position.x = lampX(src, f);
    }
    const step = shadowStep(f);
    if (Math.round(cameraX / step) * step !== follow.at) applyShadowFrustum(TIMELINE_PRESETS[currentTimeline], own);
  }

  function restorePointLightSlot(index) {
    const src = pointSource(index);
    const dst = pointLights[index];
    if (!src || !dst) return;
    const f = ownZone()?.follow;
    dst.position.set(f ? lampX(src, f) : src.position[0], src.position[1], src.position[2]);
    dst.color.set(src.color);
    dst.intensity = src.intensity * pointGain();
    dst.distance = src.distance;
    dst.decay = src.decay;
  }

  /**
   * The power going in 2650, 0..1: the lamp wells and room lamps die, then low emergency strips come up on the
   * way to the lift. At 1 the strips only glow, 0.8 is the state to fight in. Lights are re-aimed, never added.
   */
  function setBlackout(k, { immediate = false } = {}) {
    const next = inRecovery(currentZone) ? THREE.MathUtils.clamp(Number(k) || 0, 0, 1) : 0;
    blackout.target = next;
    if (immediate || !inRecovery(currentZone)) {
      const changed = blackout.k !== next || blackout.shown !== next;
      blackout.k = blackout.shown = next;
      if (changed) {
        fade.left = 0;
        applyZoneLighting();
      }
    }
  }

  function stepBlackout(dt) {
    if (blackout.k === blackout.target) return;
    const step = dt / BLACKOUT_SECONDS;
    const falling = blackout.target > blackout.k;
    blackout.k = falling ? Math.min(blackout.target, blackout.k + step) : Math.max(blackout.target, blackout.k - step * 0.6);
    // On the way down the lamps catch twice before they let go. Not with reduced flashing.
    const p = blackout.target > 0 ? blackout.k / blackout.target : 1;
    const caught = falling && !settings.state?.reducedFlash && ((p > 0.2 && p < 0.3) || (p > 0.42 && p < 0.48));
    blackout.shown = caught ? blackout.k * 0.3 : blackout.k;
    if (blackout.k === blackout.target) blackout.shown = blackout.k;
    if (fade.left > 0) return; // the zone fade reads the same levels
    applyLevel();
    for (let i = 0; i < pointLights.length; i++) if (!isBorrowed(i)) restorePointLightSlot(i);
  }

  const flashScale = () => (settings.state?.reducedFlash ? 0.25 : Math.max(0.25, Math.min(1, settings.state?.flashIntensity ?? 1)));

  /** How much further a muzzle flash reaches with the lamps out. Follows the flash settings. */
  function flashReach() {
    const dark = darkPreset();
    if (!dark) return 0;
    return blackoutBlend(blackout.shown) * flashScale();
  }

  function applyShadowFrustum(preset, override) {
    const target = override?.shadowTarget ?? preset.key.target;
    let targetX = target[0];
    if (override?.follow) {
      const step = shadowStep(override.follow);
      follow.at = Math.round(follow.x / step) * step;
      targetX += follow.at;
    }
    const bounds = override?.shadowBounds ?? preset.key.shadowBounds;
    // Keep directional light direction identical while snapping anchor to shadow texel grid.
    const sun = override?.keyPosition; // an offset from the target, for a level with its own sun
    const dx = sun ? sun[0] : preset.key.position[0] - preset.key.target[0];
    const dy = sun ? sun[1] : preset.key.position[1] - preset.key.target[1];
    const dz = sun ? sun[2] : preset.key.position[2] - preset.key.target[2];
    if (currentTimeline === 0) skyDome.uniforms.uSunDir.value.set(dx, dy, dz).normalize();
    const texelX = (bounds[1] - bounds[0]) / Math.max(1, keyLight.shadow.mapSize.x);
    const texelZ = (bounds[2] - bounds[3]) / Math.max(1, keyLight.shadow.mapSize.y);
    const tx = Math.round(targetX / texelX) * texelX;
    const ty = target[1];
    const tz = Math.round(target[2] / texelZ) * texelZ;

    keyLight.target.position.set(tx, ty, tz);
    keyLight.position.set(tx + dx, ty + dy, tz + dz);
    keyLight.target.updateMatrixWorld();

    const sc = keyLight.shadow.camera;
    if (
      sc.left !== bounds[0] ||
      sc.right !== bounds[1] ||
      sc.top !== bounds[2] ||
      sc.bottom !== bounds[3]
    ) {
      sc.left = bounds[0];
      sc.right = bounds[1];
      sc.top = bounds[2];
      sc.bottom = bounds[3];
      sc.updateProjectionMatrix();
    }
    applyShadowFilter();
    keyLight.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  }

  /** Under a roof the map's edge is dark, and on High the penumbra follows the height of the caster. */
  function applyShadowFilter() {
    const own = (currentTimeline === 1 ? NOW_ZONE_OVERRIDES : THEN_ZONE_OVERRIDES)[currentZone];
    const sc = keyLight.shadow.camera;
    const size = keyLight.shadow.mapSize.x;
    keyLight.shadow.radius = own?.indoor && softShadowsReady
      ? indoorShadowRadius(sc.right - sc.left, sc.top - sc.bottom, size, size >= 2048 && settings.quality !== 'Low')
      : (TIMELINE_PRESETS[currentTimeline].key.shadowRadius ?? 2.6);
  }

  function applyZoneLighting() {
    const t = currentTimeline;
    const preset = TIMELINE_PRESETS[t];
    const override = t === 1 ? NOW_ZONE_OVERRIDES[currentZone] : THEN_ZONE_OVERRIDES[currentZone];

    applyLevel();
    applyShadowFrustum(preset, override);

    for (let i = 0; i < pointLights.length; i++) {
      if (i === MUZZLE_POOL_INDEX && muzzleLightActive) continue;
      if (i === BLAST_POOL_INDEX && blastLightActive) continue;
      restorePointLightSlot(i);
    }
  }

  // Old Harbour and the Transit Spine are open and Recovery's rooms look into each other, so their zones melt together: the
  // lamps of the old zone go down, then the new ones come up, while key, fill and fog slide across. A jump
  // (teleport, respawn) cuts.
  const FADE_SECONDS = 0.55;
  const fade = { left: 0, swapped: true, key: 0, hemi: 0, env: 0, fogDensity: 0, keyColor: new THREE.Color(), fogColor: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color(), points: pointLights.map(() => 0) };
  const lastCam = new THREE.Vector3(Infinity, 0, 0);
  let cutUntil = 0; // on flickerClock
  const melts = (from, to) => (from.startsWith('l4-') && to.startsWith('l4-')) || (inRecovery(from) && inRecovery(to)) || (inTransit(from) && inTransit(to));

  function startFade() {
    fade.left = FADE_SECONDS;
    fade.swapped = false;
    fade.key = keyLight.intensity;
    fade.hemi = hemiLight.intensity;
    fade.env = scene.environmentIntensity;
    fade.fogDensity = fog.density;
    fade.keyColor.copy(keyLight.color);
    fade.fogColor.copy(fog.color);
    fade.sky.copy(hemiLight.color);
    fade.ground.copy(hemiLight.groundColor);
    pointLights.forEach((l, i) => (fade.points[i] = l.intensity));
  }

  function stepFade(dt) {
    fade.left = Math.max(0, fade.left - dt);
    const k = 1 - fade.left / FADE_SECONDS;
    const to = resolveLevel();
    const mix = THREE.MathUtils.lerp;
    keyLight.intensity = mix(fade.key, to.key, k);
    hemiLight.intensity = mix(fade.hemi, to.hemi, k);
    scene.environmentIntensity = mix(fade.env, to.env, k);
    fog.density = mix(fade.fogDensity, to.fogDensity, k);
    keyLight.color.copy(fade.keyColor).lerp(to.keyColor, k);
    fog.color.copy(fade.fogColor).lerp(to.fogColor, k);
    hemiLight.color.copy(fade.sky).lerp(to.sky, k);
    hemiLight.groundColor.copy(fade.ground).lerp(to.ground, k);
    if (k >= 0.5 && !fade.swapped) {
      fade.swapped = true;
      for (let i = 0; i < pointLights.length; i++) if (!isBorrowed(i)) restorePointLightSlot(i);
    }
    const gain = pointGain();
    for (let i = 0; i < pointLights.length; i++) {
      if (isBorrowed(i)) continue;
      const src = pointSource(i);
      pointLights[i].intensity = k < 0.5 ? fade.points[i] * (1 - 2 * k) : src.intensity * gain * liveScale(src, i) * (2 * k - 1);
    }
    // A blackout can have moved the lamps on while the zones melted.
    if (fade.left === 0) for (let i = 0; i < pointLights.length; i++) if (!isBorrowed(i)) restorePointLightSlot(i);
  }

  const isBorrowed = (i) => (i === MUZZLE_POOL_INDEX && muzzleLightActive) || (i === BLAST_POOL_INDEX && (blastLightActive || shotFlash.left > 0));

  /** Ballast hum, LED shimmer or a beacon's sweep, as a factor on the preset's intensity. */
  function liveScale(src, i) {
    if (currentTimeline !== 1) return 1;
    if (src.strobe) return settings.state?.reducedFlash ? 0.4 : 0.06 + 0.94 * hazardPulse(flickerClock);
    const amp = src.flicker || 0;
    if (!amp) return 1;
    const wave =
      Math.sin(flickerClock * (7.3 + i * 2.9) + i * 1.7) * 0.55 +
      Math.sin(flickerClock * (23.7 + i * 5.1) + i * 3.1) * 0.30 +
      Math.sin(flickerClock * (41.0 + i * 3.7)) * 0.15;
    // A lockdown beacon sweeps past once a second or so; `beacon` is how far it dips in between.
    const sweep = src.beacon ? 1 - src.beacon * (0.5 - 0.5 * Math.cos(flickerClock * 5.2 + i * 1.9)) : 1;
    return (1.0 + wave * amp) * sweep;
  }

  function setZone(zoneName = 'merrow') {
    const nextZone =
      Object.prototype.hasOwnProperty.call(NOW_ZONE_OVERRIDES, zoneName) ||
      Object.prototype.hasOwnProperty.call(THEN_ZONE_OVERRIDES, zoneName)
        ? zoneName
        : 'merrow';
    if (nextZone === currentZone) return currentZone;
    const melt = melts(currentZone, nextZone) && flickerClock > cutUntil;
    if (melt) startFade();
    currentZone = nextZone;
    if (!inRecovery(currentZone)) blackout.k = blackout.target = blackout.shown = 0;
    if (melt) {
      const to = (currentTimeline === 1 ? NOW_ZONE_OVERRIDES : THEN_ZONE_OVERRIDES)[currentZone];
      applyShadowFrustum(TIMELINE_PRESETS[currentTimeline], to);
    } else {
      fade.left = 0;
      applyZoneLighting();
    }
    return currentZone;
  }

  /** `look`: a weapon's own flash, { color, intensity, distance }, instead of burning powder. */
  function setMuzzleFlashLight(worldPos, strength = 0, look = null) {
    const dst = pointLights[MUZZLE_POOL_INDEX];
    if (!dst) return;
    if (strength > 0.01 && worldPos) {
      muzzleLightActive = true;
      dst.position.set(worldPos.x, worldPos.y, worldPos.z);
      dst.color.set(look?.color ?? '#ffd48e');
      const reach = flashReach(); // in a blackout the flash is the room light
      dst.intensity = (look?.intensity ?? 28.0) * strength * (1 + (look ? 0.7 : 1.9) * reach);
      dst.distance = (look?.distance ?? 12.5) * (1 + 0.6 * reach);
      dst.decay = 2;
    } else if (muzzleLightActive) {
      muzzleLightActive = false;
      restorePointLightSlot(MUZZLE_POOL_INDEX);
    }
  }

  // In a blackout a soldier's own shot lights him for a moment. Same slot as the blasts, which go first.
  const SHOT_FLASH_SECONDS = 0.075;
  const shotFlash = { left: 0, peak: 0 };
  function flashShot(worldPos) {
    const reach = flashReach();
    if (reach < 0.3 || blastLightActive || settings.state?.reducedFlash || !worldPos) return;
    const dst = pointLights[BLAST_POOL_INDEX];
    shotFlash.left = SHOT_FLASH_SECONDS;
    shotFlash.peak = 46 * reach;
    dst.position.set(worldPos.x, worldPos.y + 0.1, worldPos.z);
    dst.color.set('#ffc27a');
    dst.intensity = shotFlash.peak;
    dst.distance = 15;
    dst.decay = 2;
  }
  function stepShotFlash(dt) {
    if (shotFlash.left <= 0) return;
    shotFlash.left = Math.max(0, shotFlash.left - dt);
    if (blastLightActive) shotFlash.left = 0;
    else if (shotFlash.left > 0) pointLights[BLAST_POOL_INDEX].intensity = (shotFlash.peak * shotFlash.left) / SHOT_FLASH_SECONDS;
    else restorePointLightSlot(BLAST_POOL_INDEX);
  }

  /** Borrows a pooled light for an explosion flash: hot orange, fading with `strength` (0 hands it back). */
  function setBlastLight(worldPos, strength = 0, color = '#ff9a4a') {
    const dst = pointLights[BLAST_POOL_INDEX];
    if (!dst) return;
    if (strength > 0.01 && worldPos) {
      blastLightActive = true;
      dst.position.set(worldPos.x, worldPos.y, worldPos.z);
      dst.color.set(color);
      dst.intensity = 140.0 * strength;
      dst.distance = 46.0;
      dst.decay = 1.6;
    } else if (blastLightActive) {
      blastLightActive = false;
      restorePointLightSlot(BLAST_POOL_INDEX);
    }
  }

  function setTimeline(timeline) {
    const t = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    currentTimeline = t;
    const preset = TIMELINE_PRESETS[t];

    // Swap shadowed directional light.
    keyLight.color.set(preset.key.color);
    keyLight.intensity = preset.key.intensity;

    // Swap hemisphere light.
    hemiLight.color.set(preset.hemi.skyColor);
    hemiLight.groundColor.set(preset.hemi.groundColor);
    hemiLight.intensity = preset.hemi.intensity;

    // Swap the 4 pooled point lights in place (also cancels any transient muzzle flash borrow).
    muzzleLightActive = false;
    blastLightActive = false;
    shotFlash.left = 0;
    fade.left = 0;
    for (let i = 0; i < pointLights.length; i++) {
      restorePointLightSlot(i);
    }

    // Swap PMREM environment, fallback sky background, and fog uniforms.
    scene.environment = t === 0 ? thenEnvRT.texture : nowEnv();
    scene.environmentIntensity = preset.envIntensity;
    scene.environmentRotation.set(0, preset.envRotY || 0, 0);

    scene.background = t === 0 ? thenFallbackBg : nowBgColor;
    scene.backgroundIntensity = 1.0;
    scene.backgroundBlurriness = 0.0;
    scene.backgroundRotation.set(0, 0, 0);

    fog.color.set(preset.fogColor);
    fog.density = preset.fogDensity;

    // Re-apply active zone override & shadow frustum (bakes Low shadows on swap).
    applyZoneLighting();

    return t;
  }

  function tick(dt, camera = null) {
    blackoutLevel.flash = flashScale();
    if (dt > 0) {
      skyDome.uniforms.uCloudOffset.value = (skyDome.uniforms.uCloudOffset.value + dt * 0.00075) % 1.0;
      flickerClock += dt;
      stepBlackout(dt);
      stepShotFlash(dt);

      if (fade.left > 0) stepFade(dt);
      // Subtle living sodium ballast hum, cold LED micro-shimmer and hazard beacons in NOW (zero allocations).
      else if (currentTimeline === 1) {
        const gain = pointGain();
        for (let i = 0; i < pointLights.length; i++) {
          const src = pointSource(i);
          if (isBorrowed(i) || !(src?.flicker || src?.strobe)) continue;
          pointLights[i].intensity = src.intensity * gain * liveScale(src, i);
        }
      }
    }
    if (camera) {
      if (inTransit(currentZone)) stepFollow(camera.position.x);
      // The Jackal does 32 m/s: a slow frame of driving is not a jump.
      if (lastCam.distanceToSquared(camera.position) > (inTransit(currentZone) ? 100 : 9)) {
        cutUntil = flickerClock + 0.4;
        if (fade.left > 0) {
          fade.left = 0;
          applyZoneLighting();
        }
      }
      lastCam.copy(camera.position);
      skyDome.mesh.position.copy(camera.position);
    }
  }

  /**
   * The lowest phone rung goes without shadows. Under the roofs of level 5 the shadow is what keeps the key light
   * out of the room, so there it stays: baked once per era and zone, it costs a phone next to nothing.
   */
  function shadowsWanted(rung) {
    if (!rung || rung.shadows) return true;
    return Boolean((currentTimeline === 1 ? NOW_ZONE_OVERRIDES : THEN_ZONE_OVERRIDES)[currentZone]?.indoor);
  }

  let shadowFrameCounter = 0;
  let shadowDirty = true;
  let lastShadowCamX = Infinity;
  let lastShadowCamZ = Infinity;

  function invalidateShadows() {
    shadowDirty = true;
    keyLight.shadow.needsUpdate = true;
    renderer.shadowMap.needsUpdate = true;
  }

  function scheduleShadows(cameraPos = null) {
    const rung = settings.getDynamicRung ? settings.getDynamicRung() : null;
    const shadowsEnabled = shadowsWanted(rung);
    if (keyLight.castShadow !== shadowsEnabled) {
      keyLight.castShadow = shadowsEnabled;
      shadowDirty = true;
    }
    if (!shadowsEnabled) return;

    const every = rung ? rung.shadowEvery : settings.getShadowMapSize() <= 1024 ? 0 : 2;
    let movedFar = false;
    if (cameraPos) {
      const dx = cameraPos.x - lastShadowCamX;
      const dz = cameraPos.z - lastShadowCamZ;
      if (dx * dx + dz * dz > 6.25) {
        movedFar = true;
        lastShadowCamX = cameraPos.x;
        lastShadowCamZ = cameraPos.z;
      }
    }

    if (shadowDirty || (every > 0 && (movedFar || shadowFrameCounter % every === 0))) {
      keyLight.shadow.needsUpdate = true;
      renderer.shadowMap.needsUpdate = true;
      shadowDirty = false;
    }
    shadowFrameCounter = (shadowFrameCounter + 1) & 0x7fffffff;
  }

  function updateShadowResolution() {
    const rung = settings.getDynamicRung ? settings.getDynamicRung() : null;
    const size = settings.getShadowMapSize();
    const shadowsEnabled = shadowsWanted(rung);
    // Never auto-render shadow maps every single frame; scheduleShadows() drives baked/periodic updates.
    renderer.shadowMap.autoUpdate = false;
    keyLight.castShadow = shadowsEnabled;
    if (keyLight.shadow.mapSize.x !== size) {
      keyLight.shadow.mapSize.set(size, size);
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
    }
    applyShadowFilter();
    invalidateShadows();
  }

  function dispose() {
    thenEnvRT?.dispose();
    nowEnvRT?.dispose();
    labEnvRT.dispose();
    vmEnvRT?.dispose();
    skyDome.texture?.dispose();
    skyDome.geometry.dispose();
    skyDome.material.dispose();
    scene.remove(skyDome.mesh);
  }

  // Initialize shadow policy and THEN (2411) preset.
  updateShadowResolution();
  setTimeline(0);

  return {
    lightGroup,
    keyLight,
    hemiLight,
    pointLights,
    /** Puts borrowed pooled lights back on the active zone preset. */
    restorePointLights() {
      for (let i = 0; i < pointLights.length; i++) {
        if (i === MUZZLE_POOL_INDEX && muzzleLightActive) continue;
        if (i === BLAST_POOL_INDEX && blastLightActive) continue;
        restorePointLightSlot(i);
      }
    },
    setBlackout,
    /** How dark 2650 is meant to be, 0..1 (it is not shown in 2411). */
    get blackout() {
      return blackout.target;
    },
    flashShot,
    skyDome: skyDome.mesh,
    fog,
    get timeline() {
      return currentTimeline;
    },
    get zone() {
      return currentZone;
    },
    /** Hazard beacon brightness 0..1 this frame, for the lamps that go with `strobe` lights. */
    get hazard() {
      return settings.state?.reducedFlash ? 0.4 : hazardPulse(flickerClock);
    },
    getLightPositions(timeline = currentTimeline) {
      const pts = getActivePoints(timeline);
      return pts.map((p) => [...p.position]);
    },
    setZone,
    registerZones,
    unregisterZones,
    setTimeline,
    setMuzzleFlashLight,
    setBlastLight,
    tick,
    invalidateShadows,
    scheduleShadows,
    updateShadowResolution,
    dispose,
  };
}
