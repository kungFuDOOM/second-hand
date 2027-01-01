/**
 * Lighting zones of level 10 (world/opendoor), pure data for the fixed light pool in lighting.js.
 *
 * 2650: the way down in emergency light, every second sodium lamp out, red where a door is, dust in all of it. 2411: an
 * evening in October, the sun a hand over the river, long warm light between the trees and the lamps just lit. While the
 * door is open he stands in 2411, so the key light and the shadow map are the evening's.
 */
import { fitShadowBounds } from './recoveryLights.js';
import { ORIGIN_X as SPINE_X } from '../world/transit/layout.js';
import { ORIGIN_X, X } from '../world/opendoor/layout.js';

const freeze = (o) => Object.freeze(o);
const lamp = (x, y, z, color, intensity, distance, extra = {}) =>
  freeze({ position: freeze([ORIGIN_X - SPINE_X + x, y, z]), color, intensity, distance, decay: 2, ...extra });
const FOLLOW = freeze({ pitch: 1e6, lead: 0, step: 4 });
const SODIUM = '#ff9636';
const COLD = '#a8d6ff';
const RED = '#ff2a14';
const LAMP = '#ffc27a';
const hum = freeze({ flicker: 0.05 });
const tired = freeze({ flicker: 0.2 });
const led = freeze({ flicker: 0.016 });
const beacon = freeze({ flicker: 0.02, beacon: 0.55 });

/** Offsets of the shadowed key from its target. The evening sun is low, over the river, to the south west. */
export const DIG_KEY = freeze([6, 28, -8]);
export const DUSK_KEY = freeze([-20, 15, 24]);
export const OPENDOOR_FOG = freeze({ now: '#2c241b', then: '#b98a68' });
const TARGET = freeze([0, 0, 0]);
const around = (offset) => freeze(fitShadowBounds({ minX: -30, maxX: 30, halfZ: 18, height: 14 }, [0, 0, 0], offset, { marginX: 0, wall: 0.4 }));

const now = (points, fields = {}) =>
  freeze({
    keyColor: '#ffd2a0', keyIntensity: 1.35, keyPosition: DIG_KEY,
    hemiSky: '#85888c', hemiGround: '#68492c', hemiIntensity: 1.4, envIntensity: 0.5,
    fogColor: OPENDOOR_FOG.now, fogDensity: 0.015, follow: FOLLOW, shadowTarget: TARGET, shadowBounds: around(DIG_KEY),
    ...fields, points: freeze(points),
  });
export const OPENDOOR_NOW_LIGHTS = freeze({
  'l10-mouth': now([lamp(10, 17.6, -6, SODIUM, 210, 26, hum), lamp(26, 17.6, 5, SODIUM, 210, 26, tired), lamp(41, 17.4, -4, COLD, 200, 24, led), lamp(49, 16.4, 0, RED, 90, 14, beacon)]),
  'l10-tier1': now([lamp(58, 18.4, -4, SODIUM, 200, 26, hum), lamp(83, 18, 4, RED, 170, 24, beacon), lamp(108, 18.4, -3, SODIUM, 200, 26, tired), lamp(131, 15.4, 0, COLD, 170, 24, led)]),
  'l10-tier2': now([lamp(146, 14, 4, SODIUM, 200, 26, hum), lamp(168, 13.4, -4, COLD, 220, 26, led), lamp(192, 14, 4, SODIUM, 200, 26, tired), lamp(211, 12.4, 0, RED, 130, 18, beacon)]),
  'l10-tier3': now([lamp(236, 9.6, -4, SODIUM, 180, 24, tired), lamp(259, 9, 0, RED, 130, 18, beacon), lamp(276, 9.6, 4, COLD, 180, 24, led), lamp(305, 9.6, -4, SODIUM, 190, 26, hum)]),
  'l10-chamber': now([lamp(342, 9, -8, SODIUM, 300, 32, hum), lamp(354, 9, 8, COLD, 280, 32, led), lamp(362.6, 7, 0, RED, 190, 24, beacon), lamp(349, 4, 0, SODIUM, 90, 16, tired)]),
  'l10-path': now([lamp(376, 9, -8, SODIUM, 300, 34, tired), lamp(402, 9, 8, RED, 240, 32, beacon), lamp(428, 9, -8, SODIUM, 300, 34, hum), lamp(452, 8, 6, COLD, 240, 32, led)]),
});

const then = (points, fields = {}) =>
  freeze({
    keyColor: '#ffb573', keyIntensity: 3.3, keyPosition: DUSK_KEY,
    hemiSky: '#a9a6c0', hemiGround: '#7a5a3a', hemiIntensity: 1.5, envIntensity: 0.55,
    fogColor: OPENDOOR_FOG.then, fogDensity: 0.0062, follow: FOLLOW, shadowTarget: TARGET, shadowBounds: around(DUSK_KEY),
    ...fields, points: freeze(points),
  });
const lamps = (y, ...xz) => then(xz.map(([x, z]) => lamp(x, y, z, LAMP, 75, 16, hum)));
export const OPENDOOR_THEN_LIGHTS = freeze({
  'l10-mouth': lamps(15.6, [10, -11], [24, 11], [38, -11], [50, 4]),
  'l10-tier1': lamps(15.6, [56, -8], [83, 8], [110, -8], [130, 8]),
  'l10-tier2': lamps(11.6, [146, -8], [168, 8], [190, -8], [210, 8]),
  'l10-tier3': lamps(7.6, [236, 8], [256, -5], [276, 8], [305, -8]),
  'l10-chamber': lamps(3.6, [338, -12], [348, 12], [358, -12], [362, 7]),
  'l10-path': lamps(3.6, [376, -6.4], [402, 6.4], [428, -6.4], [452, 6.4]),
});

/** What the fog and post passes do differently here (fogLook and postLook of the level). */
export const OPENDOOR_FOG_LOOK = freeze({
  now: freeze({ density: 0.026, color: [0.05, 0.036, 0.022], horizon: [0.044, 0.034, 0.024], sunTint: [0.06, 0.036, 0.016], sunDir: DIG_KEY }),
  then: freeze({ density: 0.01, color: [0.44, 0.3, 0.2], horizon: [0.56, 0.36, 0.22], sunTint: [0.5, 0.26, 0.1], sunDir: DUSK_KEY }),
});
export const OPENDOOR_POST_LOOK = freeze({
  ao: freeze({ radius: 1.0, scale: 1.25, blend: 0.95 }),
  now: freeze({ contrast: 0.1, split: 0.22, vignette: 0.12, gain: 0.08, bloom: 0.34, bloomThreshold: 1.08 }),
  then: freeze({ contrast: 0.08, split: 0.2, vignette: 0.1, gain: 0.03, bloom: 0.28, bloomThreshold: 1.3 }),
});
/** Shapes of coloured air for the fog pass: the level hands over the ones near the camera. */
export const OPENDOOR_AIR = freeze([
  freeze({ x: X(26), y: 15, z: 0, r: 11, color: [0.5, 0.26, 0.07], strength: 0.24 }),
  freeze({ x: X(83), y: 11, z: 0, r: 11, color: [0.46, 0.08, 0.03], strength: 0.26 }),
  freeze({ x: X(168), y: 11, z: -2, r: 9, color: [0.17, 0.25, 0.33], strength: 0.24 }),
  freeze({ x: X(210), y: 10, z: 0, r: 8, color: [0.46, 0.07, 0.03], strength: 0.24 }),
  freeze({ x: X(274), y: 6, z: 0, r: 9, color: [0.5, 0.26, 0.07], strength: 0.24 }),
  freeze({ x: X(349), y: 4, z: 0, r: 12, color: [0.5, 0.27, 0.09], strength: 0.26 }),
  freeze({ x: X(400), y: 4, z: 0, r: 15, color: [0.5, 0.3, 0.14], strength: 0.24 }),
  freeze({ x: X(440), y: 4, z: 0, r: 15, color: [0.5, 0.3, 0.14], strength: 0.22 }),
]);
