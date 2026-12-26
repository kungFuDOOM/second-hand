/**
 * Lighting zones of level 5 (world/recovery). Both eras are interiors under a roof that throws a shadow, so the
 * one shadowed light does the drawing: in 2650 it stands almost overhead and only comes through the lamp wells
 * (hard white pools, black between them), in 2411 it is a low October sun through the north clerestory. Fill is
 * kept low. Points 0 and 1 carry each room; 2 and 3 are borrowed by blasts and muzzle flashes.
 */
import { ORIGIN_X } from '../world/recovery/layout.js';

const lamp = (x, y, z, color, intensity, distance, flicker = 0.03, beacon = 0) =>
  Object.freeze({ position: [ORIGIN_X + x, y, z], color, intensity, distance, decay: 2, flicker, beacon });
const RED = '#ff2412';
const AMBER = '#ff8a1e';
const COLD = '#9ad8ff';

/** `keyPosition`: offset of the shadowed light from its target. Its azimuth keeps the shadow map square to the rooms. */
const now = (centre, halfX, points, extra = {}) =>
  Object.freeze({
    keyColor: '#d6ecff',
    keyIntensity: 5.6,
    keyPosition: Object.freeze([0.8, 27, -5.4]),
    hemiIntensity: 0.15,
    envIntensity: 0.24,
    fogColor: '#0a0d10',
    fogDensity: 0.011,
    shadowTarget: Object.freeze([ORIGIN_X + centre, 0, 0]),
    shadowBounds: Object.freeze([-halfX, halfX, 19, -19]),
    points: Object.freeze(points),
    ...extra,
  });
const then = (centre, halfX, points, extra = {}) =>
  Object.freeze({
    keyColor: '#ffcf8e',
    keyIntensity: 5.4,
    keyPosition: Object.freeze([-7, 18.4, -26]),
    hemiIntensity: 0.34,
    envIntensity: 0.3,
    fogColor: '#8a7352',
    fogDensity: 0.0024,
    shadowTarget: Object.freeze([ORIGIN_X + centre, 0, 0]),
    shadowBounds: Object.freeze([-halfX, halfX, 20, -20]),
    points: Object.freeze(points),
    ...extra,
  });

export const RECOVERY_NOW_LIGHTS = Object.freeze({
  'l5-intake': now(17, 21, [
    lamp(4.2, 3.6, 0, RED, 62, 13, 0.02, 0.8),
    lamp(15.6, 4.6, 0, AMBER, 80, 17, 0.05),
    lamp(22.2, 2.6, -5.0, '#ffb070', 26, 9, 0.02),
    lamp(31.4, 4.6, 0, RED, 58, 14, 0.02, 0.55),
  ]),
  'l5-cells': now(54.4, 25, [
    lamp(45, 5.4, -4, AMBER, 105, 21, 0.05),
    lamp(70.6, 5.0, 0, RED, 110, 20, 0.02, 0.7),
    lamp(56, 6.4, 7.5, COLD, 60, 18, 0.02),
    lamp(61, 6.6, -8, AMBER, 80, 19, 0.06),
  ]),
  'l5-decon': now(89.4, 20, [
    lamp(80, 4.6, -5, AMBER, 74, 16, 0.05),
    lamp(94, 4.6, 0, RED, 90, 16, 0.02, 0.8),
    lamp(87.6, 2.4, 5.4, '#ff6a24', 52, 11, 0.12),
    lamp(100.4, 4.8, 0, COLD, 54, 14, 0.02),
  ]),
  'l5-core': now(122.4, 25, [
    lamp(123, 1.2, 0, '#48e0e8', 120, 19, 0.05),
    lamp(137.6, 6.2, 0, RED, 130, 24, 0.02, 0.6),
    lamp(110, 6.6, 8, AMBER, 100, 22, 0.05),
    lamp(123, 8.4, -11, AMBER, 90, 22, 0.05),
  ]),
});

export const RECOVERY_THEN_LIGHTS = Object.freeze({
  'l5-intake': then(17, 23, [
    lamp(12.6, 2.4, -5.6, '#ffbe78', 11, 9),
    lamp(23, 3.6, 3, '#ffbe78', 14, 12),
    lamp(6, 3.6, 4, '#ffbe78', 12, 12),
    lamp(30, 3.6, 0, '#ffbe78', 10, 12),
  ]),
  'l5-cells': then(54.4, 27, [
    lamp(48.8, 2.6, 5, '#ffbe78', 18, 13),
    lamp(62, 2.8, 0, '#ffbe78', 18, 13),
    lamp(55, 6.6, 12.6, '#ffb468', 26, 16),
    lamp(70, 6.6, -12.6, '#ffb468', 22, 16),
  ]),
  'l5-decon': then(89.4, 22, [
    lamp(80, 3.6, -5, '#ffc88c', 14, 12),
    lamp(88, 3.2, 5.6, '#ffc88c', 18, 12),
    lamp(90, 3.6, -5, '#ffc88c', 14, 12),
    lamp(100, 3.6, 0, '#ffc88c', 12, 12),
  ]),
  'l5-core': then(122.4, 27, [
    lamp(123, 3.4, 0, '#ffbe78', 30, 15),
    lamp(111, 2.6, 4, '#ffbe78', 16, 13),
    lamp(133, 3.0, 5, '#ffbe78', 18, 14),
    lamp(123, 7.0, 13, '#ffb468', 26, 17),
  ]),
});
