/**
 * 40 mm shells in flight: an arc under gravity, traced step by step so nothing is flown through, and a blast that
 * weakens with distance. Pure (no three.js), so the unit tests fly the shells the game does. What a shell can hit and
 * what a blast does comes in with the launch: a shell belongs to the era and the world it was fired in, and
 * goes on there when Holt shifts away.
 */
export const SHELL_TUNING = Object.freeze({
  speed: 56,
  gravity: 11, // flat enough to learn in three shots: 5 degrees of hold over at 45 m
  life: 3.2, // seconds before it goes off by itself
  pool: 8,
  step: 1 / 120,
});

/** Share of the blast that reaches `distance` metres out: all of it inside `core`, `min` at the rim, 0 beyond. */
export function splashShare(distance, { radius, core, min }) {
  if (distance >= radius) return 0;
  if (distance <= core) return 1;
  const k = (distance - core) / (radius - core);
  return 1 - k * (1 - min);
}

/** Launch pitch above the sight line that drops a shell on a point `distance` ahead, for the sight's range marks. */
export const holdOver = (distance, { speed, gravity } = SHELL_TUNING) => {
  const s = Math.min(1, (gravity * distance) / (speed * speed));
  return 0.5 * Math.asin(s);
};

export function createShells(tuning = SHELL_TUNING) {
  const shells = Array.from({ length: tuning.pool }, () => ({
    active: false, age: 0, timeline: 0,
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    /** What left the barrel, drawn from the muzzle: fades to nothing over the first metres. */
    offset: { x: 0, y: 0, z: 0 },
    trace: null, burst: null,
  }));
  let cursor = 0;

  /**
   * `trace(from, dir, distance, timeline)` answers what is in the way: { point, normal, distance, ... } or null.
   * `burst(shell, hit)` is called once, with the hit or null when it ran out of time. `from` is where it is seen
   * to leave, `origin` the eye it really flies from.
   */
  function launch({ origin, dir, from = origin, timeline, trace, burst }) {
    const s = shells[cursor];
    cursor = (cursor + 1) % shells.length;
    s.active = true;
    s.age = 0;
    s.timeline = timeline;
    for (const a of ['x', 'y', 'z']) {
      s.pos[a] = origin[a];
      s.vel[a] = dir[a] * tuning.speed;
      s.offset[a] = from[a] - origin[a];
    }
    s.trace = trace;
    s.burst = burst;
    return s;
  }

  function finish(s, hit) {
    s.active = false;
    const { burst } = s;
    s.trace = s.burst = null;
    burst?.(s, hit);
  }

  const _dir = { x: 0, y: 0, z: 0 };
  function tick(dt) {
    if (!(dt > 0)) return;
    for (const s of shells) {
      if (!s.active) continue;
      let left = dt;
      while (s.active && left > 1e-9) {
        const h = Math.min(tuning.step * 2, left);
        left -= h;
        s.age += h;
        s.vel.y -= tuning.gravity * h;
        const speed = Math.hypot(s.vel.x, s.vel.y, s.vel.z);
        const reach = speed * h;
        _dir.x = s.vel.x / speed;
        _dir.y = s.vel.y / speed;
        _dir.z = s.vel.z / speed;
        const hit = s.trace?.(s.pos, _dir, reach, s.timeline) ?? null;
        const go = hit ? Math.min(reach, hit.distance) : reach;
        s.pos.x += _dir.x * go;
        s.pos.y += _dir.y * go;
        s.pos.z += _dir.z * go;
        if (hit) finish(s, hit);
        else if (s.age >= tuning.life || s.pos.y < -30) finish(s, null);
      }
    }
  }

  return {
    shells,
    launch,
    tick,
    clear() {
      for (const s of shells) {
        s.active = false;
        s.trace = s.burst = null;
      }
    },
    get flying() {
      let n = 0;
      for (const s of shells) if (s.active) n += 1;
      return n;
    },
  };
}
