/**
 * Lighting zones of level 5 (world/recovery). Both eras are interiors under a roof that throws a shadow, so the
 * one shadowed light does the drawing: in 2650 it stands almost overhead and only comes through the lamp wells
 * (hard white pools, black between them), in 2411 it is a low October sun through the north clerestory. Fill is
 * kept low. Points 0 and 1 carry each room; 2 and 3 are borrowed by blasts and muzzle flashes.
 */
import { CELLS, CORE, DECON, INTAKE, ORIGIN_X, TRENCH_Y } from '../world/recovery/layout.js';

const lamp = (x, y, z, color, intensity, distance, flicker = 0.03, beacon = 0) =>
  Object.freeze({ position: [ORIGIN_X + x, y, z], color, intensity, distance, decay: 2, flicker, beacon });
const RED = '#ff2412';
const AMBER = '#ff8a1e';
const COLD = '#9ad8ff';
/** A floor level emergency strip. */
const strip = (x, y, z, intensity, distance) => lamp(x, y, z, '#ff6a2a', intensity, distance, 0.04);

/**
 * The shadow frustum that just holds a room, in the light's own axes: [left, right, top, bottom] for a light at
 * `offset` from `target`. The light is parallel, so whatever throws a shadow into the room is inside it too.
 * Fitting it per room instead of using one generous box halves the size of a shadow texel in the smaller rooms.
 */
export function fitShadowBounds(room, target, offset, { marginX = 4, wall = 0.6, floorY = 0, pad = 0.4 } = {}) {
  const len = Math.hypot(...offset);
  const f = offset.map((v) => v / len); // the shadow camera's +z
  const flat = Math.hypot(f[0], f[2]);
  const r = [f[2] / flat, 0, -f[0] / flat]; // up x f
  const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
  const b = [Infinity, -Infinity, -Infinity, Infinity];
  for (const x of [room.minX - marginX, room.maxX + marginX]) {
    for (const y of [floorY, room.height + wall]) {
      for (const z of [-room.halfZ - wall, room.halfZ + wall]) {
        const d = [x - target[0], y - target[1], z - target[2]];
        const px = d[0] * r[0] + d[2] * r[2];
        const py = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
        b[0] = Math.min(b[0], px - pad);
        b[1] = Math.max(b[1], px + pad);
        b[2] = Math.max(b[2], py + pad);
        b[3] = Math.min(b[3], py - pad);
      }
    }
  }
  return b;
}

/** `indoor`: outside the shadow map there is roof, not sky, so it counts as shadow (render/softShadows.js). */
const zone = (room, keyPosition, floorY, fields) => {
  const shadowTarget = Object.freeze([(room.minX + room.maxX) / 2, 0, 0]);
  return Object.freeze({
    keyPosition,
    shadowTarget,
    shadowBounds: Object.freeze(fitShadowBounds(room, shadowTarget, keyPosition, { floorY })),
    indoor: true,
    ...fields,
  });
};

/** `keyPosition`: offset of the shadowed light from its target. Its azimuth keeps the shadow map square to the rooms. */
export const NOW_KEY = Object.freeze([0.8, 27, -5.4]);
export const THEN_KEY = Object.freeze([-7, 18.4, -26]);

const now = (room, points, emergency, floorY = 0) =>
  zone(room, NOW_KEY, floorY, {
    keyColor: '#d6ecff',
    keyIntensity: 5.6,
    // Cold from the ceiling, a little rust off the floor, so nothing in the shade is plain grey.
    hemiSky: '#54758e',
    hemiGround: '#3a2c20',
    hemiIntensity: 0.46,
    envIntensity: 0.5,
    fogColor: '#23272b',
    fogDensity: 0.0052,
    points: Object.freeze(points),
    // The grid is down: the wells are dead, two low strips show the way and the haze stands a little lighter
    // than what is in it, so a soldier is a dark shape against it even where no lamp reaches him. The fill comes
    // from straight above over a dark floor: it draws helmets, shoulders and the tops of cover, and nothing else.
    blackout: Object.freeze({
      keyColor: '#86a8c4',
      keyIntensity: 0.2,
      hemiSky: '#4f86ae',
      hemiGround: '#0c1114',
      hemiIntensity: 0.38,
      envIntensity: 0.17,
      fogColor: '#182026',
      fogDensity: 0.0105,
      points: Object.freeze(emergency),
    }),
  });
const then = (room, points) =>
  zone(room, THEN_KEY, 0, {
    keyColor: '#ffcf8e',
    keyIntensity: 5.4,
    // The bounce of a room, not of a sky: cream plaster above, sunlit walnut and terrazzo below.
    hemiSky: '#ffe3bd',
    hemiGround: '#b87f4a',
    hemiIntensity: 0.27,
    envIntensity: 0.3,
    fogColor: '#7a6347',
    fogDensity: 0.0056,
    points: Object.freeze(points),
  });

/**
 * How dark 2650 is right now, 0..1, and 0 in 2411. Set by lighting.js, read by the fog and grade passes and by
 * the hands and gun, which have lights of their own. `flash` is how bright a flash may be (the flash settings).
 */
export const blackoutLevel = { value: 0, flash: 1 };

/** What is left of the room's own lamps at blackout `k`: gone by the half way point. */
export const lampGain = (k) => Math.max(0, 1 - 2 * k);
/** 0 up to 0.85, the dark that is fought in, and 1 at the moment of the cut, when only flashes light the room. */
export const cutDepth = (k) => Math.max(0, Math.min(1, (k - 0.85) / 0.15));
/** The emergency strips: up from the half way point, full at 0.8. At 1 they only glow. */
export function emergencyGain(k) {
  if (k <= 0.5) return 0;
  const up = Math.min(1, (k - 0.5) / 0.3);
  return up * up * (3 - 2 * up) * (1 - 0.74 * cutDepth(k));
}
/** What the cut leaves of the fill and the haze: enough for an outline, no more. */
export const cutFill = (k) => 1 - 0.5 * cutDepth(k);
/** Key, fill and haze go faster than the count: by 0.6 the wells are dark. */
export const blackoutBlend = (k) => Math.max(0, Math.min(1, k / 0.6));

export const RECOVERY_NOW_LIGHTS = Object.freeze({
  'l5-intake': now(INTAKE, [
    lamp(4.2, 3.6, 0, RED, 62, 13, 0.02, 0.8),
    lamp(15.6, 4.6, 0, AMBER, 80, 17, 0.05),
    lamp(22.2, 2.6, -5.0, '#ffb070', 26, 9, 0.02),
    lamp(31.4, 4.6, 0, RED, 58, 14, 0.02, 0.55),
  ], [strip(30.8, 0.7, -3.4, 52, 15), strip(13.6, 0.6, 5.4, 44, 14), strip(22.4, 0.7, -6.2, 30, 11), strip(6, 0.6, 2.6, 30, 11)]),
  'l5-cells': now(CELLS, [
    lamp(45, 5.4, -4, AMBER, 135, 23, 0.05),
    lamp(70.6, 5.0, 0, RED, 110, 20, 0.02, 0.7),
    lamp(56, 6.4, 7.5, COLD, 100, 21, 0.02),
    lamp(61, 6.6, -8, AMBER, 80, 19, 0.06),
  ], [strip(70.4, 0.8, 0, 66, 18), strip(48.4, 0.7, -8.6, 58, 17), strip(58.2, 0.7, 8.8, 48, 15), strip(38, 0.7, 3.4, 40, 14)]),
  'l5-decon': now(DECON, [
    lamp(80, 4.6, -5, AMBER, 74, 16, 0.05),
    lamp(94, 4.6, 0, RED, 90, 16, 0.02, 0.8),
    lamp(87.6, 2.4, 5.4, '#ff6a24', 52, 11, 0.12),
    lamp(100.4, 4.8, 0, COLD, 54, 14, 0.02),
  ], [strip(101, 0.7, 2.2, 56, 15), strip(86.6, 0.6, -7.8, 48, 14), strip(91.6, 0.6, 7.6, 44, 14), strip(77.4, 0.7, 0, 36, 12)]),
  'l5-core': now(CORE, [
    lamp(123, 3.4, 0, '#48e0e8', 215, 27, 0.05), // the vessel, the brightest thing in the level
    lamp(137.6, 6.2, 0, RED, 100, 22, 0.02, 0.6),
    lamp(110, 6.6, 8, AMBER, 80, 20, 0.05),
    lamp(123, 8.4, -11, AMBER, 70, 20, 0.05),
  ], [lamp(137.4, 1.5, 0, '#ffd2a0', 92, 21, 0.03), strip(114, 0.8, -9.8, 62, 18), lamp(123, -0.6, 0, '#2a93a0', 60, 17, 0.08), strip(127.6, 0.8, 10.6, 54, 16)], TRENCH_Y),
});

// The pendants of 2411. Each light hangs about a metre under its shade: closer, it burns the enamel out.
export const RECOVERY_THEN_LIGHTS = Object.freeze({
  'l5-intake': then(INTAKE, [
    lamp(12.6, 1.7, -5.6, '#ffbe78', 11, 9),
    lamp(23, 2.9, 3, '#ffbe78', 14, 12),
    lamp(6, 2.9, 4, '#ffbe78', 12, 12),
    lamp(30, 2.9, 0, '#ffbe78', 10, 12),
  ]),
  'l5-cells': then(CELLS, [
    lamp(48.8, 1.9, 5, '#ffbe78', 18, 13),
    lamp(62, 2.1, 0, '#ffbe78', 18, 13),
    lamp(55, 5.9, 12.6, '#ffb468', 26, 16),
    lamp(70, 5.9, -12.6, '#ffb468', 22, 16),
  ]),
  'l5-decon': then(DECON, [
    lamp(80, 2.9, -5, '#ffc88c', 14, 12),
    lamp(88, 2.5, 5.6, '#ffc88c', 12, 12),
    lamp(90, 2.9, -5, '#ffc88c', 14, 12),
    lamp(100, 2.9, 0, '#ffc88c', 12, 12),
  ]),
  'l5-core': then(CORE, [
    lamp(123, 2.7, 0, '#ffbe78', 30, 15),
    lamp(111, 1.9, 4, '#ffbe78', 16, 13),
    lamp(133, 2.3, 5, '#ffbe78', 18, 14),
    lamp(123, 6.3, 13, '#ffb468', 26, 17),
  ]),
});
