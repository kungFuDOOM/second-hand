/**
 * Lighting zones of level 11 (world/threedays), pure data for the fixed light pool in lighting.js. One day: a low sun
 * through mist over the harbour, a clear noon in the street, the light going white on the bridge, and a dusk with lamps.
 * Only 2411 exists. Both eras get the same presets, so nothing can light the place wrong.
 * The shadow map follows the camera (`follow` in transitLights.js), the lamps hang where they hang.
 */
import { fitShadowBounds } from './recoveryLights.js';
import { ORIGIN_X as SPINE_X } from '../world/transit/layout.js';
import { ORIGIN_X } from '../world/threedays/layout.js';

const freeze = (o) => Object.freeze(o);
const lamp = (x, y, z, color, intensity, distance, extra = {}) =>
  freeze({ position: freeze([ORIGIN_X - SPINE_X + x, y, z]), color, intensity, distance, decay: 2, ...extra });
const FOLLOW = freeze({ pitch: 1e6, lead: 0, step: 4 });
const TARGET = freeze([0, 0, 0]);
const around = (offset) => freeze(fitShadowBounds({ minX: -36, maxX: 36, halfZ: 27, height: 14 }, [0, 0, 0], offset, { marginX: 0, wall: 0.4 }));

/** Offsets of the shadowed key from its target: over the water in the morning, behind him at the end of the day. */
export const MORNING_SUN = freeze([13, 15, 25]);
export const NOON_SUN = freeze([9, 24, 21]);
export const EVENING_SUN = freeze([-28, 11, 13]);
const WARM = '#ffbe78';
const LAMP = '#ffb060';

const zone = (sun, fields) => freeze({
  keyPosition: sun, follow: FOLLOW, shadowTarget: TARGET, shadowBounds: around(sun),
  ...fields, points: freeze(fields.points),
});
export const THREEDAYS_LIGHTS = freeze({
  'l11-park': zone(MORNING_SUN, {
    keyColor: '#ffd2a0', keyIntensity: 3.5, hemiSky: '#a9c0dc', hemiGround: '#6d7a42', hemiIntensity: 1.25, envIntensity: 0.55, fogColor: '#c9c4b8', fogDensity: 0.0098,
    points: [
      lamp(27, 1.3, 5.5, LAMP, 9, 8, { flicker: 0.12 }), // the stove
      lamp(50, 3.2, 4.6, WARM, 10, 11), lamp(54, 3, -12, WARM, 16, 12), lamp(88, 3.4, 0, WARM, 12, 12),
    ],
  }),
  'l11-street': zone(NOON_SUN, {
    keyColor: '#ffe6c2', keyIntensity: 4.1, hemiSky: '#a8c6ea', hemiGround: '#8f7c60', hemiIntensity: 1.2, envIntensity: 0.6, fogColor: '#bccbd8', fogDensity: 0.0082,
    points: [lamp(118, 2.6, -11, WARM, 16, 11), lamp(146, 2.6, -11.5, WARM, 16, 11), lamp(178, 2.6, -11.5, WARM, 16, 11), lamp(210, 2.6, -11.5, WARM, 16, 11)],
  }),
  'l11-bridge': zone(NOON_SUN, {
    keyColor: '#fff0dc', keyIntensity: 3.5, hemiSky: '#a3bad2', hemiGround: '#70808a', hemiIntensity: 1.3, envIntensity: 0.6, fogColor: '#b4c2cc', fogDensity: 0.0086,
    points: [lamp(357, 3.4, -5, '#ffe0b0', 12, 9), lamp(375.6, 2.6, 0.2, LAMP, 14, 9), lamp(351, 3.6, 13, LAMP, 8, 10), lamp(371, 2.6, -5, LAMP, 20, 10)],
  }),
  'l11-office': zone(NOON_SUN, {
    keyColor: '#f4e6d0', keyIntensity: 2.9, hemiSky: '#9fb2c6', hemiGround: '#77654c', hemiIntensity: 0.95, envIntensity: 0.42, fogColor: '#a9b6c0', fogDensity: 0.0086,
    points: [lamp(371, 2.5, -7, LAMP, 20, 9), lamp(377.5, 2.6, -4, LAMP, 16, 8), lamp(357, 3.4, -5, '#ffe0b0', 14, 9), lamp(375.6, 2.6, 0.2, LAMP, 8, 7)],
  }),
  'l11-barrier': zone(EVENING_SUN, {
    keyColor: '#ff9a5c', keyIntensity: 2.3, hemiSky: '#66789c', hemiGround: '#5a4a48', hemiIntensity: 1.0, envIntensity: 0.32, fogColor: '#5f6675', fogDensity: 0.0092,
    points: [lamp(410, 3.5, 6.9, LAMP, 46, 16), lamp(432, 3.5, 6.9, LAMP, 46, 16), lamp(454, 3.5, 6.9, LAMP, 50, 16), lamp(474, 3.5, 6.9, LAMP, 46, 16)],
  }),
});

const mist = (density, color, horizon, sunTint) => freeze({ density, color, horizon, sunTint, sunDir: MORNING_SUN });
const MIST = mist(0.012, [0.62, 0.58, 0.52], [0.6, 0.66, 0.74], [0.22, 0.14, 0.07]);
export const THREEDAYS_FOG_LOOK = freeze({ now: MIST, then: MIST });
const GRADE = freeze({ contrast: 0.08, split: 0.16, vignette: 0.1, gain: 0.04, bloom: 0.2, bloomThreshold: 1.35 });
export const THREEDAYS_POST_LOOK = freeze({ ao: freeze({ radius: 0.9, scale: 1.1, blend: 0.85 }), now: GRADE, then: GRADE });
