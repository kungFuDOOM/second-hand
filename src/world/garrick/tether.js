/**
 * The pull home, as level 8 needs it: four seconds in 2411, a warning for the last one, and a place to land.
 *
 * The shared shift modes own this behaviour (shiftModes.setMode('tether')). While they only hold a plain tap shift, this
 * runs the clock instead; the first `tetherCross` they send says that they have it, and from then on this only listens.
 */
export const TETHER = Object.freeze({ seconds: 4, warn: 1, reach: 3, ring: 0.3, drop: 0.6, level: 0.35 });

/** Free floor in 2650 for somebody at (x, y, z): there, or the nearest within reach, or null. */
export function landingFor(world, { x, y, z }, { radius = 0.38, height = 1.8, bounds = null } = {}) {
  const ok = (px, pz) => {
    if (bounds && (px < bounds.minX || px > bounds.maxX || pz < bounds.minZ || pz > bounds.maxZ)) return null;
    const s = world.isSafeLanding(px, y, pz, radius, height, { maxFloorDrop: TETHER.drop });
    return s.ok ? { x: px, y: s.floorY, z: pz } : null;
  };
  const here = ok(x, z);
  if (here) return here;
  for (let r = TETHER.ring; r <= TETHER.reach + 1e-6; r += TETHER.ring) {
    const n = Math.max(12, Math.round((Math.PI * 2 * r) / 0.4));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const at = ok(x + Math.cos(a) * r, z + Math.sin(a) * r);
      if (at) return at;
    }
  }
  return null;
}

export function createTether({ shift, shiftModes = null, player, getNow, bounds, fallback, onCross, onWarn, onReturn }) {
  let left = 0;
  let warned = false;
  let shared = false; // the shared modes run the clock
  let returning = '';
  let enabled = false;
  const home = { x: 0, y: 0, z: 0, known: false };

  const body = () => ({ radius: player.tuning?.radius ?? 0.38, height: player.height ?? 1.8, bounds });
  const place = () => landingFor(getNow(), player.pos, body()) ?? (home.known ? { x: home.x, y: home.y, z: home.z } : fallback());

  /** shift.js asks this instead of its own clearance search. Null leaves it to shift.js. */
  function solve({ to }) {
    if (!enabled || shared || to !== 1) return null;
    const p = place();
    const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
    player.pos.x = p.x;
    player.pos.y = p.y;
    player.pos.z = p.z;
    return { ok: true, pushed: d > 0.01, pushDist: d, blockingBox: null };
  }
  shift?.setVehicleSolver?.(solve);

  function crossed(seconds) {
    left = seconds;
    warned = false;
    onCross?.();
  }
  function home_(reason) {
    left = 0;
    warned = false;
    onReturn?.(reason);
  }
  const offs = [
    shift?.on?.('shift', () => {
      if (!enabled || shared) return;
      if (shift.timeline === 0) crossed(TETHER.seconds);
      else home_(returning || 'press');
    }),
    shiftModes?.on?.('tetherCross', (ev) => {
      if (!enabled) return;
      const first = !shared;
      shared = true;
      if (first && left > 0) left = ev?.seconds ?? TETHER.seconds; // the plain shift just before it has said so already
      else crossed(ev?.seconds ?? TETHER.seconds);
    }),
    shiftModes?.on?.('tetherWarn', () => {
      if (enabled) onWarn?.();
    }),
    shiftModes?.on?.('tetherReturn', (ev) => {
      if (enabled) home_(ev?.reason ?? 'time');
    }),
  ];

  return {
    setEnabled(on) {
      enabled = Boolean(on);
      left = 0;
      warned = false;
      home.known = false;
    },
    /** Remembers the last good ground in 2650, and runs the clock in 2411. */
    tick(dt, era) {
      if (!enabled) return;
      if (era === 1) {
        left = 0;
        // Collision looks down from 0.25 m above his feet, so `level` is floor at most 0.1 m under them.
        if (player.grounded !== false && getNow().isSafeLanding(player.pos.x, player.pos.y, player.pos.z, 0.38, 1.8, { maxFloorDrop: TETHER.level }).ok) {
          Object.assign(home, { x: player.pos.x, y: player.pos.y, z: player.pos.z, known: true });
        }
        return;
      }
      left = Math.max(0, left - dt);
      if (shared) return;
      if (!warned && left <= TETHER.warn) {
        warned = true;
        onWarn?.();
      }
      if (left > 0) return;
      returning = 'time';
      shift.attemptShift({ targetTimeline: 1, respectLockout: false });
      returning = '';
    },
    /** Seconds of 2411 left, 0 at home. */
    get left() {
      return left;
    },
    get home() {
      return home.known ? { x: home.x, y: home.y, z: home.z } : null;
    },
    get shared() {
      return shared;
    },
    dispose() {
      enabled = false;
      shift?.setVehicleSolver?.(null);
      for (const off of offs) off?.();
    },
  };
}
