/**
 * Lighting zones of level 9 (world/overlap), pure data for the fixed light pool in lighting.js.
 *
 * 2650: the underways, sodium lamps with every third one dead, cold panels where somebody still looks after them, and
 * haze that lies knee deep. 2411: Old Town under a heavy grey sky, all of it soft light from above, and warm windows.
 * The shadow map follows the camera, the lamps hang where they hang (see bulwarkLights.js).
 */
import { fitShadowBounds } from './recoveryLights.js';
import { ORIGIN_X as SPINE_X } from '../world/transit/layout.js';
import { ORIGIN_X, X } from '../world/overlap/layout.js';

const freeze = (o) => Object.freeze(o);
const lamp = (x, y, z, color, intensity, distance, extra = {}) =>
  freeze({ position: freeze([ORIGIN_X - SPINE_X + x, y, z]), color, intensity, distance, decay: 2, ...extra });
const FOLLOW = freeze({ pitch: 1e6, lead: 0, step: 4 });

const SODIUM = '#ff9636';
const COLD = '#a8d6ff';
const RED = '#ff2a14';
const WARM = '#ffb468';
const hum = freeze({ flicker: 0.04 });
const tired = freeze({ flicker: 0.14 });
const led = freeze({ flicker: 0.016 });
const beacon = freeze({ flicker: 0.02, beacon: 0.55 });

/** Offsets of the shadowed key from its target. */
export const UNDERWAY_KEY = freeze([7, 26, -8]);
export const OLDTOWN_KEY = freeze([-12, 30, 11]);
export const OVERLAP_FOG = freeze({ now: '#33291e', then: '#9aa3a8' });

const TARGET = freeze([0, 0, 0]);
const around = (offset) => freeze(fitShadowBounds({ minX: -26, maxX: 26, halfZ: 14, height: 11 }, [0, 0, 0], offset, { marginX: 0, wall: 0.4 }));

const now = (fields) =>
  freeze({
    keyColor: '#ffdcb0', keyIntensity: 1.5, keyPosition: UNDERWAY_KEY,
    hemiSky: '#8d8f92', hemiGround: '#6d5233', hemiIntensity: 1.5, envIntensity: 0.55,
    fogColor: OVERLAP_FOG.now, fogDensity: 0.016, follow: FOLLOW, shadowTarget: TARGET, shadowBounds: around(UNDERWAY_KEY),
    ...fields, points: freeze(fields.points),
  });
export const OVERLAP_NOW_LIGHTS = freeze({
  'l9-stairs': now({ points: [lamp(4, 9.4, -4.6, SODIUM, 120, 18, hum), lamp(16, 9.6, 4.6, COLD, 110, 18, led), lamp(25, 7.4, -3, SODIUM, 120, 18, tired), lamp(11, 2.2, 0, RED, 60, 13, beacon)] }),
  'l9-alley': now({ points: [lamp(36, 4.3, -4, SODIUM, 120, 19, hum), lamp(52, 4.3, 4, SODIUM, 120, 19, tired), lamp(66, 4.3, -4, COLD, 120, 19, led), lamp(82, 4.3, 4, SODIUM, 120, 19, hum)] }),
  'l9-pairs': now({ points: [lamp(97, 5.6, -6, SODIUM, 190, 24, hum), lamp(114, 5.6, 6, COLD, 190, 24, led), lamp(131, 5.6, -5, SODIUM, 200, 24, hum), lamp(148.5, 3.9, -2.6, COLD, 110, 15, led)] }),
  'l9-gallery': now({ points: [lamp(164, 6, 6, SODIUM, 200, 25, hum), lamp(180, 6, -6, SODIUM, 200, 25, tired), lamp(196, 6, 6, COLD, 200, 25, led), lamp(211, 6, -4, RED, 190, 24, beacon)] }),
  'l9-column': now({ points: [lamp(221, 4.8, -4.6, SODIUM, 130, 20, hum), lamp(236, 4.8, 4.6, SODIUM, 130, 20, tired), lamp(250, 4.8, -4.6, COLD, 130, 20, led), lamp(265, 4.8, 4.6, SODIUM, 130, 20, hum)] }),
  'l9-pump': now({ points: [lamp(277, 8, -8, SODIUM, 260, 28, hum), lamp(290, 8, 7, COLD, 270, 30, led), lamp(303, 8, -8, SODIUM, 260, 28, hum), lamp(292, 3.4, 11.4, SODIUM, 120, 20, tired)] }),
  'l9-gate': now({ points: [lamp(316, 4.8, -4, SODIUM, 130, 20, hum), lamp(325, 4.6, 4, COLD, 130, 18, led), lamp(329, 4.9, 0, RED, 100, 15, beacon), lamp(336, 4.6, 0, SODIUM, 120, 18, hum)] }),
});

const then = (fields) =>
  freeze({
    keyColor: '#e6e4dc', keyIntensity: 2.0, keyPosition: OLDTOWN_KEY,
    hemiSky: '#b9c6ce', hemiGround: '#6f6250', hemiIntensity: 2.1, envIntensity: 0.55,
    fogColor: OVERLAP_FOG.then, fogDensity: 0.0125, follow: FOLLOW, shadowTarget: TARGET, shadowBounds: around(OLDTOWN_KEY),
    ...fields, points: freeze(fields.points),
  });
const windows = (...xz) => then({ points: xz.map(([x, z, k = 1, y = 2.6]) => lamp(x, y, z, WARM, 70 * k, 15, hum)) });
export const OVERLAP_THEN_LIGHTS = freeze({
  'l9-stairs': windows([3, -4.8, 1, 8.2], [11, 4.8, 1, 8.2], [22, -4.6, 1, 8.4], [28, 2.4, 1, 3.4]),
  'l9-alley': windows([37, -4.4], [50, 4.4], [66, -4.4], [82, 4.4]),
  'l9-pairs': windows([98, -7.6, 1.5], [114, 7.6, 1.5], [131, -7.6, 1.5], [148.5, -3.4]),
  'l9-gallery': windows([164, 7.6, 1.5], [180, -7.6, 1.5], [196, 7.6, 1.5], [211, -7.6, 1.5]),
  'l9-column': windows([221, -5], [236, 5], [250, -5], [265, 5]),
  'l9-pump': windows([276, -11, 1.8], [290, 11, 1.8], [303, -11, 1.8], [309, 8, 1.5]),
  'l9-gate': windows([316, -4.6], [323, 4.6], [329, -4.6], [336, 4.6]),
});

/** What the fog and post passes do differently here (fogLook and postLook of the level). */
export const OVERLAP_FOG_LOOK = freeze({
  now: freeze({ density: 0.026, color: [0.046, 0.033, 0.02], horizon: [0.04, 0.032, 0.024], sunTint: [0.05, 0.034, 0.016], sunDir: UNDERWAY_KEY }),
  then: freeze({ density: 0.014, color: [0.3, 0.33, 0.35], horizon: [0.34, 0.37, 0.39], sunTint: [0.04, 0.04, 0.036], sunDir: OLDTOWN_KEY }),
});
export const OVERLAP_POST_LOOK = freeze({
  ao: freeze({ radius: 1.0, scale: 1.25, blend: 0.95 }),
  now: freeze({ contrast: 0.1, split: 0.22, vignette: 0.12, gain: 0.08, bloom: 0.34, bloomThreshold: 1.08 }),
  then: freeze({ contrast: 0.07, split: 0.14, vignette: 0.08, gain: 0.02, bloom: 0.2, bloomThreshold: 1.4 }),
});

/** Shapes of coloured air for the fog pass, by room: the level hands over the ones near the camera. */
export const OVERLAP_AIR = freeze([
  freeze({ x: X(11), y: 1.6, z: 0, r: 7, color: [0.44, 0.06, 0.03], strength: 0.26 }),
  freeze({ x: X(52), y: 3.2, z: 2, r: 7, color: [0.5, 0.26, 0.07], strength: 0.24 }),
  freeze({ x: X(114), y: 4, z: 4, r: 9, color: [0.16, 0.25, 0.33], strength: 0.24 }),
  freeze({ x: X(180), y: 4, z: -4, r: 9, color: [0.5, 0.26, 0.07], strength: 0.24 }),
  freeze({ x: X(211), y: 4, z: -4, r: 8, color: [0.46, 0.07, 0.03], strength: 0.24 }),
  freeze({ x: X(243), y: 3, z: 0, r: 8, color: [0.5, 0.26, 0.07], strength: 0.24 }),
  freeze({ x: X(292), y: 5, z: 0, r: 13, color: [0.2, 0.23, 0.25], strength: 0.22 }),
  freeze({ x: X(329), y: 3.4, z: 0, r: 7, color: [0.46, 0.07, 0.03], strength: 0.24 }),
]);
