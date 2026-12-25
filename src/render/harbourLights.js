/**
 * Level 4, Old Harbour: the light in both eras, for the fixed light pool in lighting.js.
 *
 * 2650 is a night storm: little fill, one hard cold key and sodium, cyan and red pools cut into the dark.
 * 2411 is the last hour of an October sun: low, long shadowed and gold. `strobe` marks a hazard beacon; the
 * lamp it belongs to blinks on the same clock (hazardPulse). Slot 3 is lent to the muzzle flash, slot 2 to
 * blasts, so what a room cannot do without sits in slots 0 and 1.
 */
const freeze = (o) => Object.freeze(o);
const X0 = 1200; // ORIGIN_X in world/harbour/layout.js

const SODIUM = '#ff8b32';
const COLD = '#7ccbff';
const CYAN = '#2fd4ee';
const RED = '#ff2a14';
const LANTERN = '#ffb765';

const lamp = (x, y, z, color, intensity, distance, extra = {}) =>
  freeze({ position: [X0 + x, y, z], color, intensity, distance, decay: 2, ...extra });
const hum = { flicker: 0.05 };
const led = { flicker: 0.016 };
const strobe = { strobe: true };

/** Beacon brightness 0..1 at `seconds`: a sweep past the eye, twice in quick succession, then dark. */
export function hazardPulse(seconds) {
  const p = (seconds * 0.8) % 1;
  const beat = (at, w) => Math.max(0, 1 - Math.abs(p - at) / w);
  const v = Math.max(beat(0.14, 0.13), beat(0.42, 0.13));
  return v * v * (3 - 2 * v);
}

const now = (x, y, z, bounds, points, extra = {}) =>
  freeze({
    keyColor: '#b9d6f6', keyIntensity: 2.7, hemiIntensity: 0.3, envIntensity: 0.36,
    fogColor: '#18212a', fogDensity: 0.0095,
    shadowTarget: freeze([X0 + x, y, z]), shadowBounds: freeze(bounds), points: freeze(points), ...extra,
  });

export const HARBOUR_NOW_LIGHTS = freeze({
  'l4-quay': now(18, 0, 0, [-24, 24, 20, -20], [
    lamp(6, 4.0, -8, SODIUM, 190, 22, hum),
    lamp(33, 4.0, 6, SODIUM, 190, 22, hum),
    lamp(22, 5.2, -11.6, COLD, 170, 26, led),
    lamp(35.2, 4.6, -2.6, RED, 70, 13, strobe),
  ]),
  'l4-docks': now(55, 0, 0, [-24, 24, 20, -20], [
    lamp(41, 4.0, -8, SODIUM, 190, 22, hum),
    lamp(70, 4.0, 7, SODIUM, 200, 22, hum),
    lamp(58, 8.4, 10.8, COLD, 190, 28, led),
    lamp(73.2, 4.6, -2.6, RED, 70, 13, strobe),
  ]),
  'l4-lock': now(87, 0, 0, [-22, 22, 20, -20], [
    lamp(79, 4.0, -8, SODIUM, 190, 22, hum),
    lamp(96, 6.0, 12.4, SODIUM, 170, 20, hum),
    lamp(92, 5.2, -11.6, COLD, 170, 26, led),
    lamp(99.2, 4.6, -2.6, RED, 70, 13, strobe),
  ]),
  'l4-sluice': now(117, 0, 0, [-24, 24, 20, -20], [
    lamp(103.4, 4.0, 10, SODIUM, 190, 22, hum),
    lamp(129.6, 4.0, -6, SODIUM, 200, 22, hum),
    lamp(116, 9.2, -11.2, COLD, 230, 30, led),
    lamp(124.4, -0.6, 0, CYAN, 60, 15, led),
  ]),
  // Down on the dock floor, in front of Bulkhead 09: a tighter shadow frustum and lights of its own.
  'l4-pit': now(116, -3, 0, [-14, 14, 12, -12], [
    lamp(112.4, 0.6, 5.4, SODIUM, 175, 20, hum),
    lamp(123.2, -0.5, 4.7, '#ff7d26', 95, 14, hum),
    lamp(125.0, -0.9, -2.7, RED, 85, 13, strobe),
    lamp(124.6, -1.6, 0.4, CYAN, 42, 12, led),
  ], { keyIntensity: 3.1, hemiIntensity: 0.26, envIntensity: 0.32 }),
});

/** Low in the west, 30 degrees up. The sky, the water glitter and the sun shafts all use this direction. */
export const HARBOUR_SUN = freeze([-20, 14, -13.75]);
const then = (x, bounds, points, extra = {}) =>
  freeze({
    keyColor: '#ffbf7c', keyIntensity: 3.0, keyPosition: HARBOUR_SUN, hemiIntensity: 0.42, envIntensity: 0.42,
    fogColor: '#c9bda8', fogDensity: 0.0032,
    shadowTarget: freeze([X0 + x, 0, 0]), shadowBounds: freeze(bounds), points: freeze(points), ...extra,
  });

export const HARBOUR_THEN_LIGHTS = freeze({
  'l4-quay': then(18, [-25, 25, 19, -19], [
    lamp(5.6, 4.4, -19, LANTERN, 34, 17), lamp(17, 4.4, -19, LANTERN, 34, 17),
    lamp(28, 4.4, -19, LANTERN, 34, 17), lamp(31.4, 3.6, 10.4, LANTERN, 16, 12),
  ]),
  'l4-docks': then(55, [-25, 25, 19, -19], [
    lamp(40, 3.6, -9, LANTERN, 16, 12), lamp(43.8, 3.6, 6.2, LANTERN, 16, 12),
    lamp(66.6, 3.6, -10, LANTERN, 16, 12), lamp(66.8, 3.6, 9.2, LANTERN, 16, 12),
  ]),
  'l4-lock': then(87, [-23, 23, 19, -19], [
    lamp(79, 3.6, -8.2, LANTERN, 16, 12), lamp(79, 3.6, 8.4, LANTERN, 16, 12),
    lamp(95.6, 3.6, 9.8, LANTERN, 16, 12), lamp(90.4, 3.6, -8.2, LANTERN, 16, 12),
  ]),
  'l4-sluice': then(117, [-25, 25, 19, -19], [
    lamp(104.8, 3.6, -9.2, LANTERN, 16, 12), lamp(104.8, 3.6, 9.4, LANTERN, 16, 12),
    lamp(127.4, 3.6, 9.2, LANTERN, 16, 12), lamp(127.4, 3.6, -9.4, LANTERN, 16, 12),
  ]),
  'l4-pit': then(116, [-15, 15, 13, -13], [
    lamp(104.8, 3.6, -9.2, LANTERN, 16, 12), lamp(104.8, 3.6, 9.4, LANTERN, 16, 12),
    lamp(127.4, 3.6, 9.2, LANTERN, 16, 12), lamp(124.6, -1.2, 0, LANTERN, 14, 10),
  ]),
});

/** What the fog and post passes do differently here. Every other level keeps their defaults. */
export const HARBOUR_FOG_LOOK = freeze({
  now: freeze({ density: 0.021, color: [0.017, 0.022, 0.03], horizon: [0.022, 0.036, 0.056], sunTint: [0.02, 0.034, 0.055] }),
  then: freeze({ density: 0.0065, color: [0.6, 0.46, 0.32], horizon: [0.46, 0.52, 0.62], sunTint: [0.34, 0.19, 0.075], sunDir: HARBOUR_SUN }),
});
export const HARBOUR_POST_LOOK = freeze({
  ao: freeze({ radius: 1.05, scale: 1.3, blend: 0.95 }),
  now: freeze({ contrast: 0.14, split: 0.3, vignette: 0.1, gain: 0.12, bloom: 0.36, bloomThreshold: 1.08 }),
  then: freeze({ contrast: 0.1, split: 0.25, vignette: 0.06, gain: 0, bloom: 0.22, bloomThreshold: 1.45 }),
});
