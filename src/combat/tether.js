/**
 * Tether crossings of the Recovery troopers: who follows Holt into the other era, when, and where he lands.
 * Decisions only, no rendering and no level imports; enemies.js acts on the events and tetherGhost.js draws them.
 */
export const TETHER_TUNING = Object.freeze({
  maxCrossings: 2, // telegraphs running at once, over the whole level
  followMin: 0.35, // beat between Holt leaving and the telegraph, seconds
  followMax: 0.95,
  telegraph: 0.4,
  firstTelegraph: 0.8, // the one after armFirstCrossing()
  rest: 0.6, // after arriving, before he may start to aim
  stagger: 1.0, // after a snap
  cooldownMin: 2.6, // before he may follow again
  cooldownMax: 4.2,
  snapCooldown: 4.5,
  pursueSeconds: 10, // how long he remembers that he was in a fight with Holt
  retrySeconds: 0.3, // no slot or no place to land: try again after this
  holdSeconds: 0.5, // longest he waits for Holt to step off the arrival point
});

export const ARRIVAL_TUNING = Object.freeze({
  minDistance: 5.5, // metres from Holt, on the ground
  minUnseen: 8.5, // the same when it is not in front of him
  landDistance: 2.2, // Holt may have run closer by the time the telegraph ends
  near: 8,
  far: 17,
  spacing: 2.2, // from other soldiers and other arrival points
  clearance: 0.14, // free room round the body on top of his radius
  footing: 0.5, // the floor must reach this far out on every side
  viewCos: 0.62, // about 52 degrees either side of the crosshair counts as in view
});

/** The crossings of one level share this: it limits how many run at once and holds the armed first one. */
export function createTetherGate(max = TETHER_TUNING.maxCrossings) {
  const holders = new Set();
  let armed = false;
  let solo = null; // the slowed first crossing runs alone
  return {
    claim(id) {
      if (holders.has(id)) return true;
      if (holders.size >= (armed || solo ? 1 : max)) return false;
      holders.add(id);
      return true;
    },
    release(id) {
      holders.delete(id);
      if (solo === id) solo = null;
    },
    arm() {
      armed = true;
    },
    /** True once after arm(): this crossing gets the long telegraph. */
    takeFirst(id) {
      if (!armed) return false;
      armed = false;
      solo = id;
      return true;
    },
    reset() {
      holders.clear();
      armed = false;
      solo = null;
    },
    get active() {
      return holders.size;
    },
    get armed() {
      return armed;
    },
  };
}

/**
 * One trooper's tether. `step` runs once per tick and returns what just happened: 'telegraph', 'arrive', 'snap',
 * 'cancel' (the telegraph ended without a crossing) or null. On 'arrive' the caller changes his era.
 *
 * idle -> follow -> telegraph -> rest -> cooldown -> idle, or telegraph -> snapped -> cooldown -> idle.
 */
export function createTether(id, gate, { tuning = TETHER_TUNING, random = Math.random } = {}) {
  let phase = 'idle';
  let timer = 0;
  let duration = 0;
  let pursuit = 0; // seconds left of wanting to go after Holt
  let first = false;
  let held = 0;
  let charge = 0;
  let crossings = 0;
  let snaps = 0;

  const between = (a, b) => a + (b - a) * random();
  function enter(next, seconds) {
    phase = next;
    timer = duration = seconds;
  }

  /**
   * @param {number} era where he stands
   * @param {number} holtEra where Holt is
   * @param {boolean} engaged he is in a fight, or was sent after Holt
   * @param {() => boolean} findArrival picks a landing point; false when there is none now
   * @param {() => boolean} canLand false while Holt stands on that point
   */
  function step(dt, era, holtEra, engaged, findArrival, canLand = null) {
    const apart = era !== holtEra;
    pursuit = engaged ? tuning.pursueSeconds : Math.max(0, pursuit - dt);
    timer = Math.max(0, timer - dt);

    if (phase === 'idle') {
      charge = Math.max(0, charge - dt * 2);
      if (apart && pursuit > 0) enter('follow', between(tuning.followMin, tuning.followMax));
      return null;
    }
    if (phase === 'follow') {
      charge = 0.35 * (1 - timer / Math.max(duration, 1e-3));
      if (!apart || pursuit <= 0) {
        enter('idle', 0);
        return null;
      }
      if (timer > 0) return null;
      if (!gate.claim(id)) {
        timer = tuning.retrySeconds;
        return null;
      }
      if (!findArrival()) {
        gate.release(id);
        timer = tuning.retrySeconds;
        return null;
      }
      first = gate.takeFirst(id);
      held = 0;
      enter('telegraph', first ? tuning.firstTelegraph : tuning.telegraph);
      return 'telegraph';
    }
    if (phase === 'telegraph') {
      if (!apart) {
        // Holt came back while the line was taut.
        gate.release(id);
        snaps += 1;
        enter('snapped', tuning.stagger);
        return 'snap';
      }
      charge = 0.35 + 0.65 * (1 - timer / duration);
      if (timer > 0) return null;
      if (canLand && !canLand()) {
        held += dt;
        if (held < tuning.holdSeconds) return null;
        gate.release(id);
        if (first) gate.arm(); // the slowed one is still owed
        enter('follow', tuning.retrySeconds);
        return 'cancel';
      }
      gate.release(id);
      crossings += 1;
      charge = 1;
      enter('rest', tuning.rest);
      return 'arrive';
    }
    if (phase === 'rest') {
      charge = 0.25 + 0.75 * (timer / duration);
      if (timer <= 0) enter('cooldown', between(tuning.cooldownMin, tuning.cooldownMax));
      return null;
    }
    if (phase === 'snapped') {
      // The coil sputters out.
      charge = (timer / duration) * (Math.sin(timer * 47) > 0 ? 0.9 : 0.25);
      if (timer <= 0) enter('cooldown', tuning.snapCooldown);
      return null;
    }
    charge = Math.max(0, charge - dt * 1.5);
    if (timer <= 0) enter('idle', 0);
    return null;
  }

  /** Drops whatever is running (death, reset, switched off). True when a telegraph was cut short. */
  function abort() {
    const cut = phase === 'telegraph';
    gate.release(id);
    if (cut && first) gate.arm(); // nobody saw it land, so the next one is still the first
    phase = 'idle';
    timer = duration = pursuit = charge = held = 0;
    first = false;
    return cut;
  }

  return {
    step,
    abort,
    reset() {
      const cut = abort();
      crossings = snaps = 0;
      return cut;
    },
    get phase() {
      return phase;
    },
    get timer() {
      return timer;
    },
    get duration() {
      return duration;
    },
    /** 0 to 1: how brightly the coil burns. */
    get charge() {
      return charge;
    },
    get first() {
      return first;
    },
    get crossings() {
      return crossings;
    },
    get snaps() {
      return snaps;
    },
    /** He stands still and does nothing else. */
    get busy() {
      return phase === 'telegraph' || phase === 'snapped';
    },
    /** False from the start of the telegraph until his rest is over. */
    get canAttack() {
      return phase !== 'telegraph' && phase !== 'snapped' && phase !== 'rest';
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Where he lands
// ---------------------------------------------------------------------------------------------
const TAU = Math.PI * 2;
const OWN_RINGS = [1.3, 2.6, 4.2];
const VIEW_ANGLES = [0, 0.2, -0.2, 0.42, -0.42, 0.68, -0.68];
const VIEW_REACH = [8.5, 11.5, 14.5];
const GRID = 5;
const _from = { x: 0, y: 0, z: 0 };
const _dir = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };

/** Height of the floor under (x, z) at about `y`, or null when a soldier cannot stand there. */
export function standingY(collision, x, z, y, radius, height, t = ARRIVAL_TUNING) {
  const floor = collision.floorAt(x, z, y + 0.3, 0.05, 0.75);
  if (!Number.isFinite(floor)) return null;
  for (let i = 0; i < 4; i++) {
    const ox = i === 0 ? t.footing : i === 1 ? -t.footing : 0;
    const oz = i === 2 ? t.footing : i === 3 ? -t.footing : 0;
    const rim = collision.floorAt(x + ox, z + oz, floor + 0.05, 0.05, 0.2);
    if (!Number.isFinite(rim) || Math.abs(rim - floor) > 0.08) return null;
  }
  return collision.testOverlap(x, floor + 0.02, z, radius + t.clearance, height) ? null : floor;
}

/**
 * Picks where a trooper arrives and writes { x, y, z, yaw, seen } to `out`. Returns false when nowhere is good.
 * Best is close to where he stood, 8 to 17 m from Holt, in front of him and in the open.
 *
 * @param {object} q
 * @param q.collision the world he arrives in
 * @param q.bounds {minX,maxX,minZ,maxZ,y?} he has to stay in there; `y` when that is on another floor
 * @param q.from where he stands now
 * @param q.holt {x,y,z,yaw}, yaw 0 faces -Z
 * @param q.taken places other soldiers have
 */
export function chooseArrival({ collision, bounds, from, holt, taken = [], radius = 0.38, height = 1.8 }, out, t = ARRIVAL_TUNING) {
  if (!collision || !bounds) return false;
  const level = bounds.y ?? from.y;
  const fx = -Math.sin(holt.yaw);
  const fz = -Math.cos(holt.yaw);
  let best = Infinity;

  function consider(x, z) {
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return;
    const dx = x - holt.x;
    const dz = z - holt.z;
    const d = Math.hypot(dx, dz);
    if (d < t.minDistance) return;
    const facing = (dx * fx + dz * fz) / d;
    const ahead = facing >= t.viewCos;
    if (!ahead && d < t.minUnseen) return;
    let cost = 0.35 * Math.min(12, Math.hypot(x - from.x, z - from.z));
    cost += d < t.near ? (t.near - d) * 1.2 : d > t.far ? (d - t.far) * 0.8 : 0;
    if (!ahead) cost += 10 + 8 * (t.viewCos - facing);
    if (cost >= best) return;
    for (let i = 0; i < taken.length; i++) {
      if (Math.hypot(taken[i].x - x, taken[i].z - z) < t.spacing) return;
    }
    const y = standingY(collision, x, z, level, radius, height, t);
    if (y === null) return;
    // From Holt's eyes to his chest.
    _from.x = holt.x;
    _from.y = holt.y + 1.6;
    _from.z = holt.z;
    const dy = y + 1.25 - _from.y;
    const reach = Math.hypot(dx, dy, dz);
    const open = !collision.raycast(_from, _dir.set(dx / reach, dy / reach, dz / reach), reach - 0.4);
    if (!open) cost += 14;
    if (cost >= best) return;
    best = cost;
    out.x = x;
    out.y = y;
    out.z = z;
    out.yaw = Math.atan2(-dx, -dz);
    out.seen = open && ahead;
  }

  const cx = Math.min(bounds.maxX, Math.max(bounds.minX, from.x));
  const cz = Math.min(bounds.maxZ, Math.max(bounds.minZ, from.z));
  consider(cx, cz);
  for (let r = 0; r < OWN_RINGS.length; r++) {
    for (let i = 0; i < 12; i++) consider(cx + Math.sin((i / 12) * TAU) * OWN_RINGS[r], cz + Math.cos((i / 12) * TAU) * OWN_RINGS[r]);
  }
  for (let r = 0; r < VIEW_REACH.length; r++) {
    for (let i = 0; i < VIEW_ANGLES.length; i++) {
      const a = holt.yaw + VIEW_ANGLES[i];
      consider(holt.x - Math.sin(a) * VIEW_REACH[r], holt.z - Math.cos(a) * VIEW_REACH[r]);
    }
  }
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      consider(
        bounds.minX + ((bounds.maxX - bounds.minX) * (i + 0.5)) / GRID,
        bounds.minZ + ((bounds.maxZ - bounds.minZ) * (j + 0.5)) / GRID
      );
    }
  }
  return best < Infinity;
}
