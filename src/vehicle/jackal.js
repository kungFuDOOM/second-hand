/**
 * The Jackal's physics: an arcade light utility vehicle on the deck of world/transit/layout.js. Pure numbers, no
 * three.js and no CollisionWorld, so the mission, the tests and the autodriver all run the same car.
 *
 * Somewhere else than on that road it takes a `world`: { solids: [then, now] sorted by minX, groundAt(era, x, z),
 * minX, maxX, minZ, maxZ, free }. `free`: open ground, so the wheel does not settle along the road.
 *
 * Yaw as everywhere: forward = (-sin yaw, -cos yaw), right = (cos yaw, -sin yaw), east is -PI/2. `pos` is on the
 * ground at the middle of the wheelbase.
 */
import { BAY, COVER, DECK_HALF, EAST, END_X, NOW, SOLIDS, THEN, deckAt } from '../world/transit/layout.js';

export const JACKAL_TUNING = Object.freeze({
  length: 4.6,
  halfWidth: 1.1,
  topSpeed: 27,
  boostSpeed: 32,
  reverseSpeed: 8,
  accel: 15,
  boostAccel: 21,
  brake: 27,
  coast: 2.6,
  gravity: 12, // light, so the jump hangs long enough to shift in
  lateralAccel: 24, // what the tyres hold: sets how tight it turns at speed
  maxYawRate: 2.1,
  steerRate: 6.5, // how fast the wheel follows the stick, per second
  grip: 7.5, // how fast a slide dies, per second
  driftGrip: 1.7,
  align: 1.7, // hands off the wheel, it settles along the road
  boostSeconds: 3.4,
  boostRefill: 7.5,
  boostMin: 0.12, // no boost from a nearly empty tank
  pushOut: 1.0, // a late shift may move the car this far
  restitution: 0.12,
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Barriers the gate squad stands behind are solid for the car too. */
const DECK_COVER = Object.freeze(COVER.filter((c) => c.minZ < DECK_HALF).map((c) => Object.freeze({ ...c })));
const STATIC = Object.freeze([
  Object.freeze([...SOLIDS, ...DECK_COVER].filter((s) => s.timeline === THEN).sort((a, b) => a.minX - b.minX)),
  Object.freeze([...SOLIDS, ...DECK_COVER].filter((s) => s.timeline === NOW).sort((a, b) => a.minX - b.minX)),
]);
/** The roller door of the bay, 2650, until the engine starts. */
export const BAY_DOOR = Object.freeze({ id: 'bay', timeline: NOW, minX: BAY.maxX - 1.3, maxX: BAY.maxX - 0.7, minZ: -DECK_HALF, maxZ: DECK_HALF, h: 6.5 });
/** The road of level 6, which is where a Jackal drives unless it is told otherwise. */
const ROAD = Object.freeze({
  solids: STATIC,
  groundAt: (timeline, x, z) => deckAt(timeline, x, clamp(z, -DECK_HALF, DECK_HALF)),
  side: (x) => (x < BAY.maxX - 1.5 ? BAY.halfZ : DECK_HALF),
  minX: BAY.minX,
  maxX: END_X,
  bayDoor: true,
  free: false,
});
/** The body is three discs along its length: slides along walls instead of catching on them. */
const DISCS = Object.freeze([1.2, 0, -1.2]);

export function createJackal({ tuning = {}, world = ROAD } = {}) {
  const T = { ...JACKAL_TUNING, ...tuning };
  const R = T.halfWidth;
  const tramBox = { id: '', minX: 0, maxX: 0, minZ: 0, maxZ: 0, h: 3.5 };
  const contact = { impact: 0, id: null };

  const car = {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    yaw: EAST,
    pitch: 0,
    roll: 0,
    /** Along the nose, negative in reverse. */
    speed: 0,
    steer: 0,
    throttle: 0,
    /** 0..1, how sideways it is going. */
    slip: 0,
    grounded: true,
    airTime: 0,
    /** One tick: wheels down after a flight or a shift, and how hard. */
    landed: false,
    landSpeed: 0,
    /** 0..1 this tick: a joint in the deck, a kerb. */
    bump: 0,
    /** One tick: speed into a wall in m/s, or 0, and what it was. */
    hitWall: 0,
    hitId: null,
    /** Rubbing along something. */
    scraping: false,
    boost: 1,
    boosting: false,
    braking: false,
    integrity: 100,
    /** Suspension: how far the body sits below rest, metres. */
    dip: 0,
    wheels: [0, 1, 2, 3].map(() => ({ compression: 0, spin: 0 })), // front left, front right, rear left, rear right
    timeline: NOW,
    lost: false,
    reset,
    tick,
    tryShift,
    damage(amount) {
      car.integrity = clamp(car.integrity - amount, 0, 100);
      return car.integrity;
    },
    kick,
    tuning: T,
  };
  let dipV = 0;
  let pitchV = 0;
  let rollV = 0;
  let joint = 0;
  let lastBoost = false;

  function reset(spot, { timeline = spot.timeline ?? NOW, integrity = 100 } = {}) {
    car.pos.x = spot.x;
    car.pos.y = spot.y ?? 0;
    car.pos.z = spot.z ?? 0;
    car.yaw = spot.yaw ?? EAST;
    const speed = spot.speed ?? 0;
    car.vel.x = -Math.sin(car.yaw) * speed;
    car.vel.y = 0;
    car.vel.z = -Math.cos(car.yaw) * speed;
    car.speed = speed;
    car.pitch = car.roll = car.steer = car.throttle = car.slip = car.airTime = car.landSpeed = car.bump = car.hitWall = car.dip = 0;
    car.hitId = null;
    car.landed = car.scraping = car.boosting = car.braking = car.lost = lastBoost = false;
    car.grounded = true;
    car.boost = 1;
    car.integrity = integrity;
    car.timeline = timeline;
    dipV = pitchV = rollV = 0;
    joint = Math.floor(car.pos.x / 12);
    for (const w of car.wheels) w.compression = w.spin = 0;
  }

  /** Shoves the body: a ram, a blast. */
  function kick(vx, vz, up = 0) {
    car.vel.x += vx;
    car.vel.z += vz;
    dipV += 1.2 + up;
    rollV += clamp(vz * 0.25, -1.6, 1.6);
  }

  /** Deck under the car: the middle, or either axle when the middle hangs over an edge. */
  function support(timeline, x, z, yaw) {
    const mid = world.groundAt(timeline, x, z);
    if (mid > -Infinity) return mid;
    const fx = -Math.sin(yaw) * 1.1;
    return Math.max(world.groundAt(timeline, x + fx, z), world.groundAt(timeline, x - fx, z));
  }

  const isOpen = (id, env) => Boolean(env?.open?.has(id));

  /** Calls `visit(box, vx)` for everything solid near x in an era; stops when it returns true. */
  function eachSolid(timeline, x, env, visit) {
    for (const s of world.solids[timeline]) {
      if (s.maxX < x - 6) continue;
      if (s.minX > x + 6) break; // sorted by minX
      if (isOpen(s.id, env)) continue;
      if (visit(s, 0)) return true;
    }
    if (world.bayDoor && timeline === NOW && !isOpen('bay', env) && Math.abs(x - BAY_DOOR.minX) < 8 && visit(BAY_DOOR, 0)) return true;
    if (timeline === THEN && env?.trams) {
      for (const t of env.trams) {
        if (Math.abs(t.x - x) > t.len / 2 + 6) continue;
        tramBox.id = t.id;
        tramBox.minX = t.x - t.len / 2;
        tramBox.maxX = t.x + t.len / 2;
        tramBox.minZ = t.z - t.half;
        tramBox.maxZ = t.z + t.half;
        if (visit(tramBox, t.moving ? (t.vx ?? 0) : 0)) return true;
      }
    }
    return false;
  }

  const maxSide = (x) => (world.side ? world.side(x) : world.maxZ) - R;
  const minSide = (x) => (world.side ? -world.side(x) : world.minZ) + R;

  /** Does the body, standing at x, z, touch anything solid? Leaves the box in `blocker`. */
  let blocker = null;
  function overlaps(timeline, x, y, z, yaw, env) {
    blocker = null;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    return eachSolid(timeline, x, env, (s) => {
      if (y > s.h) return false;
      for (const d of DISCS) {
        const cx = x + fx * d;
        const cz = z + fz * d;
        const dx = cx - clamp(cx, s.minX, s.maxX);
        const dz = cz - clamp(cz, s.minZ, s.maxZ);
        if (dx * dx + dz * dz < R * R - 1e-6) {
          blocker = s;
          return true;
        }
      }
      return false;
    });
  }

  function strike(nx, nz, relX, id) {
    const into = -((car.vel.x - relX) * nx + car.vel.z * nz);
    if (into <= 0) return;
    if (into > contact.impact) {
      contact.impact = into;
      contact.id = id;
    }
    car.scraping = true;
    const back = into * (1 + (into > 4 ? T.restitution : 0));
    car.vel.x += nx * back;
    car.vel.z += nz * back;
  }

  function collide(env) {
    const { pos } = car;
    for (let pass = 0; pass < 2; pass++) {
      const fx = -Math.sin(car.yaw);
      const fz = -Math.cos(car.yaw);
      eachSolid(car.timeline, pos.x, env, (s, vx) => {
        if (pos.y > s.h) return false;
        for (const d of DISCS) {
          const cx = pos.x + fx * d;
          const cz = pos.z + fz * d;
          const px = clamp(cx, s.minX, s.maxX);
          const pz = clamp(cz, s.minZ, s.maxZ);
          let nx = cx - px;
          let nz = cz - pz;
          const dist = Math.hypot(nx, nz);
          if (dist >= R) continue;
          let depth = R - dist;
          if (dist > 1e-5) {
            nx /= dist;
            nz /= dist;
          } else {
            // The disc's centre is inside: out by the nearest face.
            const west = cx - s.minX;
            const east = s.maxX - cx;
            const north = cz - s.minZ;
            const south = s.maxZ - cz;
            const least = Math.min(west, east, north, south);
            nx = least === west ? -1 : least === east ? 1 : 0;
            nz = nx !== 0 ? 0 : least === north ? -1 : 1;
            depth = R + least;
          }
          pos.x += nx * depth;
          pos.z += nz * depth;
          strike(nx, nz, vx, s.id);
        }
        return false;
      });
      const nose = Math.abs(fz) * 1.2;
      const south = maxSide(pos.x) - nose;
      const north = minSide(pos.x) + nose;
      if (pos.z > south) {
        pos.z = south;
        strike(0, -1, 0, 'parapet');
      } else if (pos.z < north) {
        pos.z = north;
        strike(0, 1, 0, 'parapet');
      }
      const west = world.minX + 2.4;
      if (pos.x < west) {
        pos.x = west;
        strike(1, 0, 0, 'wall');
      } else if (pos.x > world.maxX - 2.6) {
        pos.x = world.maxX - 2.6;
        strike(-1, 0, 0, 'wall');
      }
    }
  }

  function drive(dt, control) {
    const { vel } = car;
    const wantSteer = clamp(control.steer ?? 0, -1, 1);
    car.steer = damp(car.steer, wantSteer, T.steerRate * (Math.abs(wantSteer) < 0.05 ? 1.5 : 1), dt);
    car.throttle = clamp(control.throttle ?? 0, -1, 1);
    let fx = -Math.sin(car.yaw);
    let fz = -Math.cos(car.yaw);
    let along = vel.x * fx + vel.z * fz;
    let aside = vel.x * -fz + vel.z * fx; // right is (-fz, fx)
    const pace = Math.abs(along);

    const wants = Boolean(control.boost) && car.throttle > 0.1;
    car.boosting = wants && car.boost > (lastBoost ? 0 : T.boostMin);
    lastBoost = car.boosting;
    car.boost = clamp(car.boost + (car.boosting ? -dt / T.boostSeconds : dt / T.boostRefill), 0, 1);

    if (car.grounded) {
      const drift = Boolean(control.handbrake) && pace > 2;
      // The wheel turns the nose, less at speed, and the other way round in reverse.
      const rate = Math.min(T.maxYawRate, T.lateralAccel / Math.max(pace, 4)) * clamp(pace / 5, 0, 1) * (drift ? 1.5 : 1);
      let turn = -car.steer * rate * Math.sign(along || 1);
      if (!world.free && Math.abs(wantSteer) < 0.05 && pace > 6 && !drift) {
        const off = wrap(car.yaw - EAST);
        const road = Math.abs(off) < 0.7 ? 0 : Math.abs(off) > Math.PI - 0.7 ? Math.PI * Math.sign(off) : null;
        if (road !== null) turn -= clamp((off - road) * T.align * 2, -T.align, T.align);
      }
      car.yaw = wrap(car.yaw + turn * dt);
      fx = -Math.sin(car.yaw);
      fz = -Math.cos(car.yaw);
      along = vel.x * fx + vel.z * fz;
      aside = vel.x * -fz + vel.z * fx;

      // Tyres: the slide dies, and most of it comes back as speed along the nose.
      const before = Math.hypot(along, aside);
      aside = damp(aside, 0, drift ? T.driftGrip : T.grip, dt);
      if (!drift && Math.abs(along) > 1) along = Math.sign(along) * Math.max(Math.abs(along), Math.sqrt(Math.max(0, before * before - aside * aside)) * 0.998);

      const top = car.boosting ? T.boostSpeed : T.topSpeed;
      car.braking = false;
      if (car.throttle > 0.02) {
        if (along < -0.3) {
          along = Math.min(0, along + T.brake * dt);
          car.braking = true;
        } else if (along < top * car.throttle) {
          const power = car.boosting ? T.boostAccel : T.accel;
          along = Math.min(top * car.throttle, along + power * (1.12 - Math.min(1, along / top)) * dt);
        } else {
          along -= T.coast * dt * 1.6; // off the boost, it settles back
        }
      } else if (car.throttle < -0.02) {
        if (along > 0.3) {
          along = Math.max(0, along + T.brake * car.throttle * dt);
          car.braking = true;
        } else {
          along = Math.max(-T.reverseSpeed, along + T.accel * 0.6 * car.throttle * dt);
        }
      } else {
        const drop = (T.coast + Math.abs(along) * 0.05) * dt;
        along = Math.abs(along) <= drop ? 0 : along - Math.sign(along) * drop;
      }
      if (control.handbrake) {
        const drop = T.brake * 0.42 * dt;
        along = Math.abs(along) <= drop ? 0 : along - Math.sign(along) * drop;
        car.braking = true;
      }
      vel.x = fx * along - fz * aside;
      vel.z = fz * along + fx * aside;
      car.slip = clamp((Math.abs(aside) - 0.6) / 6, 0, 1);
    } else {
      car.yaw = wrap(car.yaw - car.steer * 0.35 * dt); // a little say in the air
      car.slip = damp(car.slip, 0, 6, dt);
      car.braking = false;
    }
  }

  function move(dt, env) {
    const { pos, vel } = car;
    const n = Math.max(1, Math.ceil((Math.hypot(vel.x, vel.z) * dt) / 0.4));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      pos.x += vel.x * h;
      pos.z += vel.z * h;
      collide(env);
      const deck = support(car.timeline, pos.x, pos.z, car.yaw);
      if (car.grounded) {
        if (deck === -Infinity || deck < pos.y - 0.35) {
          car.grounded = false; // keeps the climb it had on a ramp
          car.airTime = 0;
        } else {
          vel.y = (deck - pos.y) / h;
          pos.y = deck;
        }
      }
      if (!car.grounded) {
        car.airTime += h;
        vel.y -= T.gravity * h;
        pos.y += vel.y * h;
        if (deck > -Infinity && pos.y <= deck) {
          if (pos.y > deck - 1.0) {
            car.landSpeed = Math.max(0, -vel.y);
            car.landed = true;
            car.grounded = true;
            pos.y = deck;
            vel.y = 0;
            dipV += Math.min(5, 0.8 + car.landSpeed * 0.42);
          } else {
            // Under the edge of the deck already: it meets the end of the span.
            strike(vel.x > 0 ? -1 : 1, 0, 0, 'span');
            pos.x -= Math.sign(vel.x || 1) * 0.05;
          }
        }
      }
    }
  }

  /** Springs of the body. Only for looks and the camera: nothing of it goes back into the driving. */
  function suspension(dt, along0) {
    const accel = dt > 0 ? (car.speed - along0) / dt : 0;
    const cell = Math.floor(car.pos.x / 12);
    if (cell !== joint) {
      joint = cell;
      if (car.grounded) {
        car.bump = clamp(Math.abs(car.speed) / T.topSpeed, 0, 1) * 0.45; // expansion joints of the deck
        dipV += car.bump * 0.55;
      }
    }
    const steps = Math.max(1, Math.ceil(dt / 0.009));
    const h = dt / steps;
    const slope = car.grounded ? Math.atan2(car.vel.y, Math.max(4, Math.abs(car.speed))) * Math.sign(car.speed || 1) : clamp(car.vel.y * 0.022, -0.3, 0.2);
    const pitchTo = slope + clamp(accel * 0.0032, -0.075, 0.055);
    const rollTo = car.grounded ? clamp(car.steer * Math.abs(car.speed) * 0.0042, -0.12, 0.12) : 0;
    for (let i = 0; i < steps; i++) {
      dipV += (-150 * car.dip - 13 * dipV) * h;
      car.dip += dipV * h;
      pitchV += ((pitchTo - car.pitch) * 120 - 15 * pitchV) * h;
      car.pitch += pitchV * h;
      rollV += ((rollTo - car.roll) * 90 - 11 * rollV) * h;
      car.roll += rollV * h;
    }
    car.dip = clamp(car.dip, -0.16, 0.3);
    const air = car.grounded ? 0 : -0.14;
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i];
      const front = i < 2 ? 1 : -1;
      const right = i % 2 ? 1 : -1;
      w.compression = damp(w.compression, clamp(air + car.dip - car.pitch * front * 0.9 * (car.grounded ? 1 : 0) + car.roll * right * 0.8, -0.16, 0.24), 26, dt);
      w.spin += (car.speed / 0.46) * dt;
    }
  }

  /** control: { throttle -1..1, steer -1..1 (right is +), boost, handbrake }. env: { open: Set of ids, trams }. */
  function tick(dt, control = {}, env = null) {
    car.landed = false;
    car.landSpeed = 0;
    car.bump = 0;
    car.hitWall = 0;
    car.hitId = null;
    car.scraping = false;
    if (!(dt > 0)) return;
    contact.impact = 0;
    contact.id = null;
    const along0 = car.speed;
    drive(dt, control);
    move(dt, env);
    car.speed = car.vel.x * -Math.sin(car.yaw) + car.vel.z * -Math.cos(car.yaw);
    if (contact.impact > 2.2) {
      car.hitWall = contact.impact;
      car.hitId = contact.id;
      dipV += Math.min(2.5, contact.impact * 0.14);
    }
    if (car.pos.y < -7) car.lost = true;
    suspension(dt, along0);
  }

  const answer = { ok: false, pushed: false, pushDist: 0, blockingBox: null, reason: null };
  const boxOut = { id: '', minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 };
  function deny(reason, s) {
    answer.ok = answer.pushed = false;
    answer.pushDist = 0;
    answer.reason = reason;
    answer.blockingBox = null;
    if (s) {
      boxOut.id = s.id;
      boxOut.minX = s.minX;
      boxOut.maxX = s.maxX;
      boxOut.minZ = s.minZ;
      boxOut.maxZ = s.maxZ;
      boxOut.minY = 0;
      boxOut.maxY = s.h ?? 3;
      answer.blockingBox = boxOut;
    }
    return answer;
  }

  const TRY = [0, 0.25, 0.5, 0.75, 1];
  /**
   * Is there room in the other era? Looks up to `pushOut` metres around, sideways first, then ahead, then back, and
   * lifts a car that is just dropping past the edge back onto the deck. Velocity is never touched.
   */
  function tryShift(to, env = null) {
    const { pos } = car;
    let first = null;
    const fall = !car.grounded && pos.y < 0;
    if (pos.y < -T.pushOut) return deny('below-deck', null);
    for (const k of TRY) {
      const d = k * T.pushOut;
      if (d > 0 && Math.hypot(d, fall ? pos.y : 0) > T.pushOut + 1e-6) break;
      for (let side = 0; side < (d === 0 ? 1 : 4); side++) {
        const x = pos.x + (side === 2 ? d : side === 3 ? -d : 0);
        const z = pos.z + (side === 0 ? d : side === 1 ? -d : 0);
        if (z > maxSide(x) + 1e-6 || z < minSide(x) - 1e-6) continue;
        const deck = support(to, x, z, car.yaw);
        const flying = !car.grounded && pos.y >= 0;
        if (deck === -Infinity && !flying) {
          first ??= { id: 'no-road', minX: x - 3, maxX: x + 3, minZ: -DECK_HALF, maxZ: DECK_HALF, h: 0.4, road: true };
          continue;
        }
        const y = deck === -Infinity ? pos.y : Math.max(pos.y, deck);
        if (y - pos.y > T.pushOut) continue;
        if (overlaps(to, x, y, z, car.yaw, env)) {
          first ??= { ...blocker };
          continue;
        }
        const lift = y - pos.y;
        pos.x = x;
        pos.y = y;
        pos.z = z;
        car.timeline = to;
        if (car.grounded && y > (deck === -Infinity ? 0 : deck) + 0.35) car.grounded = false;
        dipV += 1.1; // new road under the wheels
        answer.ok = true;
        answer.pushDist = Math.hypot(d, lift);
        answer.pushed = answer.pushDist > 1e-6;
        answer.blockingBox = null;
        answer.reason = null;
        return answer;
      }
    }
    return deny(first?.road ? 'no-road' : 'blocked', first);
  }

  return car;
}
