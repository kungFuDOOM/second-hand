/** The flight of a flare from the Beacon-3, and when Holt will not raise it. Pure numbers, no three.js. */
export const FLARE = Object.freeze({
  count: 3, // all there are
  climb: 1.6, // seconds to the burst
  drift: 14, // seconds under the parachute
  speed: 46, // metres a second out of the barrel
  rise: 0.62, // it is never fired flatter than this, in radians
  fall: 1.25, // metres a second under the parachute
  clearAngle: (25 * Math.PI) / 180,
  clearRange: 40,
});
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** What leaves the barrel: { x, y, z, vx, vy, vz } for a shot from `eye` with the look of the player. */
export function launch(eye, yaw, pitch) {
  const up = clamp(pitch, FLARE.rise, 1.45);
  const flat = Math.cos(up) * FLARE.speed;
  return { x: eye.x, y: eye.y, z: eye.z, vx: -Math.sin(yaw) * flat, vy: Math.sin(up) * FLARE.speed, vz: -Math.cos(yaw) * flat };
}

/** Where it is `t` seconds after the shot, and how bright from 0 to 1. Writes into `out`. `calm`: reduced flashing. */
export function flareAt(shot, t, out = {}, calm = false) {
  const c = Math.min(t, FLARE.climb);
  const ease = c * (1 - (0.5 * c) / FLARE.climb); // it has slowed to nothing where it bursts
  out.x = shot.x + shot.vx * ease;
  out.y = shot.y + shot.vy * ease;
  out.z = shot.z + shot.vz * ease;
  out.phase = t < FLARE.climb ? 'climb' : t < FLARE.climb + FLARE.drift ? 'drift' : 'out';
  const d = clamp(t - FLARE.climb, 0, FLARE.drift);
  if (d > 0) {
    out.x += d * 0.7 + Math.sin(d * 0.9) * 0.6;
    out.z += Math.cos(d * 0.7) * 0.5 - 0.5;
    out.y -= d * FLARE.fall;
  }
  const grow = calm ? 1.6 : 0.16;
  out.light = out.phase === 'climb' ? 0.12 : out.phase === 'out' ? 0 : clamp(d / grow, 0.12, 1) * clamp((FLARE.drift - d) / 2.5, 0, 1);
  return out;
}

/** True when somebody stands in front of the muzzle. `people`: [{ x, y, z }], their feet. */
export function wouldCover(eye, yaw, pitch, people) {
  const flat = Math.cos(pitch);
  const dir = [-Math.sin(yaw) * flat, Math.sin(pitch), -Math.cos(yaw) * flat];
  const limit = Math.cos(FLARE.clearAngle);
  for (const p of people) {
    if (!p) continue;
    for (const h of [0.3, 1.1, 1.6]) {
      const [dx, dy, dz] = [p.x - eye.x, p.y + h - eye.y, p.z - eye.z];
      const far = Math.hypot(dx, dy, dz);
      if (far > FLARE.clearRange) continue;
      if (far < 0.5 || (dx * dir[0] + dy * dir[1] + dz * dir[2]) / far > limit) return true;
    }
  }
  return false;
}
