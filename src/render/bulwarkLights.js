/**
 * Lighting zones of level 7 (world/bulwark), pure data for the fixed light pool in lighting.js.
 *
 * 2650: one cold well in the lid, high over the Commons, so the Bulwark carries a long hard shadow wherever it walks;
 * sodium and red round the edges. 2411: a moon over the harbour and the light of four hundred paper lanterns.
 * The shadow map follows the camera (`follow` in transitLights.js) but the lamps hang where they hang: a pitch this
 * long never repeats. Their x is counted from level 6's origin, which is what `lamp` takes care of.
 */
import { fitShadowBounds } from './recoveryLights.js';
import { ORIGIN_X as SPINE_X } from '../world/transit/layout.js';
import { ORIGIN_X } from '../world/bulwark/layout.js';

const freeze = (o) => Object.freeze(o);
const lamp = (x, y, z, color, intensity, distance, extra = {}) =>
  freeze({ position: freeze([ORIGIN_X - SPINE_X + x, y, z]), color, intensity, distance, decay: 2, ...extra });
const FOLLOW = freeze({ pitch: 1e6, lead: 0, step: 4 });

const RED = '#ff2412';
const AMBER = '#ff8a2a';
const COLD = '#9ad4ff';
const LANTERN = '#ffa850';
const hum = freeze({ flicker: 0.04 });
const led = freeze({ flicker: 0.016 });
const beacon = freeze({ flicker: 0.02, beacon: 0.55 });

/** Offsets of the shadowed key from its target. */
export const BULWARK_KEY = freeze([13, 34, -15]);
export const BULWARK_MOON = freeze([-15, 28, 21]);
export const BULWARK_FOG = freeze({ now: '#27323e', then: '#1b1728', density: 0.0094 });

const TARGET = freeze([0, 0, 0]);
const around = (offset) => freeze(fitShadowBounds({ minX: -34, maxX: 34, halfZ: 27, height: 18 }, [0, 0, 0], offset, { marginX: 0, wall: 0.4 }));

const now = (fields) =>
  freeze({
    keyColor: '#c4dcf6', keyIntensity: 3.6, keyPosition: BULWARK_KEY,
    hemiSky: '#6f8fae', hemiGround: '#6b5a4a', hemiIntensity: 1.25, envIntensity: 0.75,
    fogColor: BULWARK_FOG.now, fogDensity: BULWARK_FOG.density, follow: FOLLOW, shadowTarget: TARGET, shadowBounds: around(BULWARK_KEY),
    ...fields, points: freeze(fields.points),
  });
export const BULWARK_NOW_LIGHTS = freeze({
  'l7-terrace': now({
    points: [
      lamp(20, 9.4, -29, AMBER, 190, 22, hum), // over the rack
      lamp(13, 9.6, -31.5, RED, 110, 17, beacon), // Nell's door
      lamp(38, 9, -24, COLD, 210, 27, led), // the stairs
      lamp(55, 6, -30, AMBER, 300, 30, hum), // the Jackal
    ],
  }),
  'l7-square': now({
    points: [
      lamp(56, 6.4, -30, AMBER, 420, 34, hum),
      lamp(104, 6.5, -28, RED, 420, 36, beacon),
      lamp(74, 7, 28, COLD, 430, 38, led),
      lamp(112, 7, 24, AMBER, 420, 36, hum),
    ],
  }),
  'l7-high': now({
    keyIntensity: 4.1, fogDensity: 0.0084,
    points: [
      lamp(50, 20, -9, COLD, 260, 30, led),
      lamp(66, 19, 10, AMBER, 240, 30, hum),
      lamp(58, 18, 0, '#ff7a30', 130, 22, led),
      lamp(80, 19, -8, RED, 230, 28, beacon),
    ],
  }),
});

const then = (fields) =>
  freeze({
    keyColor: '#a9bdf0', keyIntensity: 1.25, keyPosition: BULWARK_MOON,
    hemiSky: '#4a5a94', hemiGround: '#94552a', hemiIntensity: 1.15, envIntensity: 0.1,
    fogColor: BULWARK_FOG.then, fogDensity: 0.0052, follow: FOLLOW, shadowTarget: TARGET, shadowBounds: around(BULWARK_MOON),
    ...fields, points: freeze(fields.points),
  });
export const BULWARK_THEN_LIGHTS = freeze({
  'l7-terrace': then({
    points: [
      lamp(15, 9.3, -27, LANTERN, 130, 20, hum),
      lamp(29, 9.0, -23, LANTERN, 120, 20, hum),
      lamp(41, 6.4, -23, LANTERN, 120, 20, hum),
      lamp(27, 5.2, 9, LANTERN, 260, 28, hum), // the band
    ],
  }),
  'l7-square': then({
    points: [
      lamp(50, 5.4, 7, LANTERN, 230, 27, hum),
      lamp(66, 5.6, -4, LANTERN, 230, 28, hum),
      lamp(84, 5.4, 6, LANTERN, 230, 28, hum),
      lamp(102, 5.4, 3, LANTERN, 230, 28, hum),
    ],
  }),
  'l7-high': then({
    points: [
      lamp(42, 10.4, -29, LANTERN, 110, 19, hum),
      lamp(55, 14.0, -27, LANTERN, 130, 21, hum),
      lamp(60, 17.6, -11.4, LANTERN, 100, 17, hum),
      lamp(60, 9.0, 3, LANTERN, 210, 26, hum),
    ],
  }),
});

/** What the fog and post passes do differently here (fogLook and postLook of the level). */
export const BULWARK_FOG_LOOK = freeze({
  now: freeze({ density: 0.021, color: [0.024, 0.031, 0.042], horizon: [0.026, 0.038, 0.054], sunTint: [0.02, 0.028, 0.04], sunDir: BULWARK_KEY }),
  then: freeze({ density: 0.0075, color: [0.06, 0.04, 0.045], horizon: [0.045, 0.04, 0.075], sunTint: [0.02, 0.024, 0.04], sunDir: BULWARK_MOON }),
});
export const BULWARK_POST_LOOK = freeze({
  ao: freeze({ radius: 1.1, scale: 1.25, blend: 0.95 }),
  now: freeze({ contrast: 0.1, split: 0.26, vignette: 0.1, gain: 0.1, bloom: 0.34, bloomThreshold: 1.08 }),
  then: freeze({ contrast: 0.08, split: 0.2, vignette: 0.1, gain: 0.06, bloom: 0.42, bloomThreshold: 1.0 }),
});
