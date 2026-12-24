/** Ground movement feel for soldiers: momentum, body turns and spacing. Pure math, no allocation. */

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Eases a ground velocity toward (tx, tz), never changing it faster than `maxAccel` (m/s2), so a
 * soldier leans into a start and has to brake out of a run instead of switching speed.
 */
export function approachVelocity(vel, tx, tz, rate, maxAccel, dt) {
  const k = 1 - Math.exp(-rate * dt);
  let dx = (tx - vel.x) * k;
  let dz = (tz - vel.z) * k;
  const step = Math.hypot(dx, dz);
  const limit = maxAccel * dt;
  if (step > limit) {
    dx *= limit / step;
    dz *= limit / step;
  }
  vel.x += dx;
  vel.z += dz;
  return vel;
}

export const MAX_TURN_RATE = 7.5; // rad/s

/**
 * Critically damped turn: `turn` is { yaw, rate } and keeps its turn rate between calls, so the body
 * winds up into a turn and settles out of it. `sharpness` matches the old exponential turn rates.
 */
export function turnToward(turn, target, sharpness, dt) {
  if (dt <= 0) return turn.yaw;
  const smoothTime = 1.5 / sharpness;
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const reach = MAX_TURN_RATE * smoothTime;
  const change = Math.max(-reach, Math.min(reach, wrap(turn.yaw - target)));
  const temp = (turn.rate + omega * change) * dt;
  turn.rate = (turn.rate - omega * temp) * decay;
  turn.yaw = wrap(turn.yaw - change + (change + temp) * decay);
  return turn.yaw;
}

/**
 * Which way to sidestep around a target: away from the nearest squad mate as seen from the target, so
 * a squad opens out into a crossfire. Returns +1 or -1 (soldier's local X), or `fallback` when no mate
 * is within `spread` radians.
 */
export function pickStrafeSign(self, target, mates, fallback, spread = 0.6) {
  const own = Math.atan2(self.x - target.x, self.z - target.z);
  let nearest = spread;
  let sign = fallback;
  for (let i = 0; i < mates.length; i++) {
    const m = mates[i];
    if (m === self) continue;
    const gap = wrap(Math.atan2(m.x - target.x, m.z - target.z) - own);
    if (Math.abs(gap) >= nearest) continue;
    nearest = Math.abs(gap);
    // Facing the target, moving along local +X lowers this bearing.
    sign = gap >= 0 ? 1 : -1;
  }
  return sign;
}
