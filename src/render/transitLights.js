/**
 * Lighting zones of level 6 (world/transit), pure data for the fixed light pool in lighting.js.
 *
 * 2650 is the spine under lockdown: a cold key straight down through the lamp wells of the vault, so the deck
 * runs in bars of light and dark, with red and amber lamps between. 2411 is an October afternoon turning to gold,
 * the sun low behind Holt's left shoulder, so everything ahead of him is lit and throws its shadow forward.
 *
 * `follow: { pitch }` (the two long runs): the level repeats every `pitch` metres, counted from ORIGIN_X.
 *   points[i].position[0] is an offset inside one pitch: the lamp stands at ORIGIN_X + offset + n * pitch, with n
 *   picked so that it is the one nearest to `camera.x + lead`. The fixtures of transitLevel.js hang on the same spots.
 *   shadowTarget[0] is an offset ahead of the camera, whose x is taken in steps of `step` metres.
 */
import { fitShadowBounds } from './recoveryLights.js';
import { APRON, BAY, ORIGIN_X, ROOM } from '../world/transit/layout.js';

const freeze = (o) => Object.freeze(o);
const lamp = (x, y, z, color, intensity, distance, extra = {}) => freeze({ position: freeze([x, y, z]), color, intensity, distance, decay: 2, ...extra });
const at = (x, ...rest) => lamp(ORIGIN_X + x, ...rest);

const RED = '#ff2412';
const AMBER = '#ff8a2a';
const COLD = '#9ad4ff';
const LANTERN = '#ffb765';
const hum = freeze({ flicker: 0.04 });
const led = freeze({ flicker: 0.016 });
const beacon = freeze({ flicker: 0.02, beacon: 0.55 });

export const FOLLOW = freeze({ pitch: 60, lead: 16, step: 4 });
/** Where the lamps of the spine hang inside each pitch: [offset, y, z, kind]. Shared with the level builder. */
export const SPINE_LAMPS = freeze([freeze([7.5, 5.7, 6.3, 'cold']), freeze([22.5, 5.7, -6.3, 'amber']), freeze([37.5, 5.7, 6.3, 'amber']), freeze([52.5, 5.7, -6.3, 'red'])]);
/** The lamp posts of the tramway, the same way. */
export const TRAM_LAMPS = freeze([freeze([7.5, 4.7, 7.7]), freeze([22.5, 4.7, -7.7]), freeze([37.5, 4.7, 7.7]), freeze([52.5, 4.7, -7.7])]);

/** Offset of the shadowed key from its target. */
export const TRANSIT_KEY = freeze([1.4, 27, -5.2]);
/** Where the sun stands in 2411: over the drive, and lower and redder over the bridge. */
export const TRANSIT_SUN = freeze([-23, 14.5, -15]);
export const BRIDGE_SUN = freeze([-26, 10.5, -14]);

export const TRANSIT_FOG = freeze({ now: '#1b222b', bay: '#20262c', then: '#cdb48e', bridge: '#dba974' });

const box = (r, target, offset, o) => freeze(fitShadowBounds({ minX: r.minX, maxX: r.maxX, halfZ: r.halfZ, height: r.height }, target, offset, o));
const RUN_BOX = freeze({ minX: 0, maxX: 64, halfZ: 11.5, height: 11 });
const RUN_TARGET = freeze([24, 0, 0]);
const RUN_BOUNDS = (offset, pad = 0) => box({ ...RUN_BOX, halfZ: RUN_BOX.halfZ + pad }, [32, 0, 0], offset, { marginX: 0, wall: 0.4 });
const BAY_TARGET = freeze([(BAY.minX + BAY.maxX) / 2, 0, 0]);
const GATE = freeze({ minX: ORIGIN_X + 1692, maxX: ORIGIN_X + 1768, midZ: 8, halfZ: 17.5 });
const GATE_TARGET = freeze([(GATE.minX + GATE.maxX) / 2, 0, GATE.midZ]);
const GATE_FLAT = freeze([GATE_TARGET[0], 0, 0]); // fitShadowBounds counts z from the middle of the room

const now = (fields) =>
  freeze({
    keyColor: '#cfe6ff', keyIntensity: 5.2, keyPosition: TRANSIT_KEY, indoor: true,
    hemiSky: '#5b7f9c', hemiGround: '#40291e', hemiIntensity: 0.62, envIntensity: 0.55,
    fogColor: TRANSIT_FOG.now, fogDensity: 0.0098, ...fields, points: freeze(fields.points),
  });
const SPINE_POWER = { cold: [COLD, 170, 26, led], amber: [AMBER, 185, 26, hum], red: [RED, 165, 26, beacon] };
const spine = (extra = {}) =>
  now({
    follow: FOLLOW, shadowTarget: RUN_TARGET, shadowBounds: RUN_BOUNDS(TRANSIT_KEY),
    points: SPINE_LAMPS.map(([x, y, z, kind]) => lamp(x, y - 0.7, z * 0.9, ...SPINE_POWER[kind])), ...extra,
  });

export const TRANSIT_NOW_LIGHTS = freeze({
  'l6-bay': now({
    shadowTarget: BAY_TARGET, shadowBounds: box(BAY, BAY_TARGET, TRANSIT_KEY), fogColor: TRANSIT_FOG.bay, fogDensity: 0.0062,
    points: [
      at(42, 6.2, -5.4, COLD, 170, 25, led), // over the Jackal
      at(55.4, 5.6, 5.6, RED, 120, 21, beacon), // the roller door
      at(17, 5.2, -7.4, AMBER, 150, 23, hum), // tool racks
      at(26, 5.4, 7.6, AMBER, 120, 21, hum),
    ],
  }),
  'l6-spine': spine(),
  'l6-gate': now({
    shadowTarget: GATE_TARGET, shadowBounds: box({ minX: GATE.minX, maxX: GATE.maxX, halfZ: GATE.halfZ, height: 11 }, GATE_FLAT, TRANSIT_KEY), fogDensity: 0.0078,
    hemiIntensity: 1.9, envIntensity: 1.3, // wide and high: four lamps alone leave the walls black
    points: [
      at(1716, 4.6, 17, AMBER, 330, 28, hum), // west half of the control room
      at(1738, 4.4, 14.5, '#7fd4ff', 150, 24, led), // consoles, east half
      at(1757, 6.6, -3.4, RED, 270, 32, beacon), // the main gate
      at(1718, 6.0, -5.2, COLD, 460, 38, led), // the deck by the apron
    ],
  }),
  'l6-run': spine({ hemiIntensity: 0.58 }),
  'l6-bridge': spine({ fogDensity: 0.0088, hemiIntensity: 0.72 }),
});

const then = (fields) =>
  freeze({
    keyColor: '#ffc182', keyIntensity: 3.7, keyPosition: TRANSIT_SUN,
    hemiSky: '#b9c6d6', hemiGround: '#a07c54', hemiIntensity: 0.62, envIntensity: 0.5,
    fogColor: TRANSIT_FOG.then, fogDensity: 0.0076, ...fields, points: freeze(fields.points),
  });
const tramway = (extra = {}) =>
  then({
    follow: FOLLOW, shadowTarget: RUN_TARGET, shadowBounds: RUN_BOUNDS(TRANSIT_SUN, 2),
    points: TRAM_LAMPS.map(([x, y, z]) => lamp(x, y - 0.8, z * 0.88, LANTERN, 26, 14)), ...extra,
  });

export const TRANSIT_THEN_LIGHTS = freeze({
  // The tram depot: a roof with a glazed north side, the sun comes in under it.
  'l6-bay': then({
    indoor: true, shadowTarget: BAY_TARGET, shadowBounds: box(BAY, BAY_TARGET, TRANSIT_SUN), hemiIntensity: 0.5, fogDensity: 0.0046,
    points: [at(14, 5.4, -5.5, LANTERN, 70, 20), at(30, 5.4, 5.5, LANTERN, 70, 20), at(44, 5.4, -5.5, LANTERN, 62, 20), at(55, 5.4, 5.5, LANTERN, 56, 18)],
  }),
  'l6-spine': tramway(),
  'l6-gate': then({
    shadowTarget: GATE_TARGET, shadowBounds: box({ minX: GATE.minX, maxX: GATE.maxX, halfZ: GATE.halfZ, height: 9 }, GATE_FLAT, TRANSIT_SUN), fogDensity: 0.0066,
    points: [
      at((ROOM.minX - ORIGIN_X) + 9, 3.9, 17, LANTERN, 44, 17),
      at((ROOM.maxX - ORIGIN_X) - 11, 3.9, 16, LANTERN, 44, 17),
      at((APRON.minX - ORIGIN_X) + 9, 3.2, 7.4, LANTERN, 24, 12),
      at(1752, 4.2, -6.4, LANTERN, 26, 14),
    ],
  }),
  'l6-run': tramway(),
  'l6-bridge': tramway({
    keyColor: '#ffad62', keyIntensity: 3.9, keyPosition: BRIDGE_SUN, shadowBounds: RUN_BOUNDS(BRIDGE_SUN, 2),
    hemiSky: '#a9b4cc', hemiGround: '#a8774c', fogColor: TRANSIT_FOG.bridge, fogDensity: 0.006,
  }),
});

/** What the fog and post passes do differently here (fogLook and postLook of the level). */
export const TRANSIT_FOG_LOOK = freeze({
  now: freeze({ density: 0.024, color: [0.02, 0.026, 0.036], horizon: [0.018, 0.028, 0.042], sunTint: [0.012, 0.018, 0.026] }),
  then: freeze({ density: 0.0062, color: [0.6, 0.45, 0.29], horizon: [0.56, 0.5, 0.45], sunTint: [0.3, 0.17, 0.07], sunDir: TRANSIT_SUN }),
});
export const TRANSIT_POST_LOOK = freeze({
  ao: freeze({ radius: 0.95, scale: 1.25, blend: 0.95 }),
  now: freeze({ contrast: 0.1, split: 0.28, vignette: 0.1, gain: 0.1, bloom: 0.36, bloomThreshold: 1.08 }),
  then: freeze({ contrast: 0.1, split: 0.22, vignette: 0.07, gain: 0, bloom: 0.22, bloomThreshold: 1.45 }),
});
