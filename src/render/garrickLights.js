/**
 * Lighting zones of level 8 (world/garrick), pure data for the fixed light pool in lighting.js: one shadowed key and four
 * lamps a zone. 2650: cold LED and screen glow in the command post with one warm desk lamp, sodium and hard shadows in the
 * workshop, one lamp in the pilot's room. 2411: an overcast afternoon, soft and green.
 */
import { fitShadowBounds } from './recoveryLights.js';
import { ORIGIN_X } from '../world/garrick/layout.js';

const freeze = Object.freeze;
const lamp = (x, y, z, color, intensity, distance, extra = {}) => freeze({ position: freeze([ORIGIN_X + x, y, z]), color, intensity, distance, decay: 2, ...extra });

const COLD = '#a8dcff';
const SCREEN = '#5fb8e8';
const SODIUM = '#ff9a3c';
const DESK = '#ffc27a';
const RED = '#ff3a1c';
const hum = freeze({ flicker: 0.04 });
const led = freeze({ flicker: 0.014 });

/** Offsets of the shadowed key from its target. The workshop's rakes, so what hangs there lies long on the floor. */
export const GARRICK_KEY = freeze([6, 24, -7]);
const RAKE = freeze([-11, 19, -8]);
export const GARRICK_SKY = freeze([-9, 27, 13]);
export const GARRICK_FOG = freeze({ now: '#1d262d', then: '#a9b8b4' });

const placed = (x0, x1, halfZ, height, offset) => {
  const shadowTarget = freeze([ORIGIN_X + (x0 + x1) / 2, 0, 0]);
  const room = { minX: ORIGIN_X + x0, maxX: ORIGIN_X + x1, halfZ, height };
  return { keyPosition: offset, shadowTarget, shadowBounds: freeze(fitShadowBounds(room, shadowTarget, offset, { marginX: 1, wall: 0.5 })) };
};
const now = (x0, x1, halfZ, height, fields, offset = GARRICK_KEY) =>
  freeze({
    ...placed(x0, x1, halfZ, height, offset), indoor: true,
    keyColor: '#c9e2f4', keyIntensity: 1.9, hemiSky: '#7c99ad', hemiGround: '#4d4944', hemiIntensity: 0.95, envIntensity: 0.55,
    fogColor: GARRICK_FOG.now, fogDensity: 0.008, ...fields, points: freeze(fields.points),
  });

export const GARRICK_NOW_LIGHTS = freeze({
  'l8-post': now(0, 45, 11, 4.6, {
    points: [
      lamp(17, 2.9, -8.4, SCREEN, 60, 15, led), // the wall of screens
      lamp(6.2, 1.7, 4.6, DESK, 15, 8, hum), // his desk
      lamp(21, 3.9, 6.5, COLD, 46, 15, led), // the window
      lamp(36, 3.9, -3, COLD, 52, 17, led),
    ],
  }),
  'l8-gallery': now(45, 95, 13, 6, {
    keyIntensity: 2.3, hemiIntensity: 0.8, fogDensity: 0.011,
    points: [
      lamp(51, 5.2, 0, COLD, 92, 20, led),
      lamp(69.5, 5.2, 0, SODIUM, 100, 21, hum),
      lamp(87, 5.2, 7.5, COLD, 92, 20, led),
      lamp(70, -14, -10, '#ffb060', 260, 34, hum), // work lamps at the bottom
    ],
  }),
  'l8-workshop': now(95, 140, 13, 6.6, {
    keyColor: '#ffb469', keyIntensity: 3.1, hemiSky: '#8d7c66', hemiGround: '#5a4632', hemiIntensity: 0.72, envIntensity: 0.4,
    points: [
      lamp(104, 4.9, -5, SODIUM, 96, 19, hum),
      lamp(108.5, 4.9, 7, SODIUM, 84, 18, hum),
      lamp(126, 4.9, -5, SODIUM, 96, 19, hum),
      lamp(133, 4.9, 6, COLD, 62, 17, led),
    ],
  }, RAKE),
  'l8-stores': now(140, 185, 13, 7.4, {
    points: [
      lamp(147, 5.6, 4, COLD, 92, 20, led),
      lamp(163, 5.9, 1, COLD, 104, 22, led),
      lamp(167, 5.8, -9.4, SODIUM, 66, 15, hum), // upstairs
      lamp(179, 5.2, 5, SODIUM, 92, 19, hum),
    ],
  }),
  'l8-standoff': now(185, 215, 13, 9, {
    keyIntensity: 2.6, hemiIntensity: 0.75,
    points: [
      lamp(191, 6, 5, COLD, 96, 20, led),
      lamp(203, 6.4, 1, SODIUM, 130, 23, hum),
      lamp(210.4, 5.8, -6.8, RED, 70, 17, freeze({ flicker: 0.02, beacon: 0.5 })),
      lamp(200, 2.6, -15.2, COLD, 18, 8, led),
    ],
  }),
  'l8-log': now(215, 250, 7, 3.6, {
    keyIntensity: 0.25, hemiIntensity: 0.36, envIntensity: 0.22, fogDensity: 0.006,
    points: [
      lamp(243.1, 2.1, 1.3, DESK, 24, 11, hum), // the one lamp
      lamp(221, 2.8, 0, COLD, 9, 9, led),
      lamp(244, 1.5, -0.7, SCREEN, 3.4, 5, led),
      lamp(229.6, 2.6, 0, COLD, 2.5, 6, led),
    ],
  }),
});

const then = (x0, x1, fields = {}) =>
  freeze({
    ...placed(x0, x1, 15, 6, GARRICK_SKY),
    keyColor: '#e4ece8', keyIntensity: 1.25, hemiSky: '#c3d2d6', hemiGround: '#6f8352', hemiIntensity: 2.0, envIntensity: 0.5,
    fogColor: GARRICK_FOG.then, fogDensity: 0.0092, ...fields,
    points: freeze(fields.points ?? [x0 + 6, x0 + 18, x0 + 30, x1 - 4].map((x, i) => lamp(x, 3.4, i % 2 ? 11 : -11, '#dfe9d8', 9, 14))),
  });
export const GARRICK_THEN_LIGHTS = freeze({
  'l8-post': then(0, 45),
  'l8-gallery': then(45, 95),
  'l8-workshop': then(95, 140, {
    points: [lamp(106, 3.9, 4, '#ffd9a0', 34, 15, hum), lamp(112, 3.9, -8, '#ffd9a0', 30, 14, hum), lamp(124, 3.9, -7, '#ffd9a0', 34, 15, hum), lamp(132, 3.9, 6, '#ffd9a0', 30, 14, hum)],
  }),
  'l8-stores': then(140, 185),
  'l8-standoff': then(185, 215),
  'l8-log': then(215, 250),
});

export const GARRICK_FOG_LOOK = freeze({
  now: freeze({ density: 0.013, color: [0.018, 0.026, 0.033], horizon: [0.02, 0.03, 0.04], sunTint: [0.02, 0.026, 0.032], sunDir: GARRICK_KEY }),
  then: freeze({ density: 0.0085, color: [0.3, 0.35, 0.34], horizon: [0.42, 0.48, 0.47], sunTint: [0.06, 0.065, 0.06], sunDir: GARRICK_SKY }),
});
export const GARRICK_POST_LOOK = freeze({
  ao: freeze({ radius: 1.0, scale: 1.3, blend: 0.95 }),
  now: freeze({ contrast: 0.1, split: 0.2, vignette: 0.12, gain: 0.05, bloom: 0.3, bloomThreshold: 1.1 }),
  then: freeze({ contrast: 0.03, split: 0.06, vignette: 0.06, gain: 0.02, bloom: 0.14, bloomThreshold: 1.4 }),
});
