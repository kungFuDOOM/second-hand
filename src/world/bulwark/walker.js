/**
 * How the Bulwark walks. Pure numbers (no three.js): a body that moves along x between two points, six feet that stand
 * on the ground until it is their turn, and the leg IK that joins them. Two tripods take turns, so three feet carry the
 * weight at any time. What is broken shows here: a dead leg drags, the body sags over it and the stride gets shorter.
 *
 * `pos` is the middle of the deck plate, `velocity` what the deck really did this tick, in m/s: whoever stands on it
 * gets exactly that (the mission carries them). `footfalls` lists the feet that came down this tick.
 */
import { DECK_Y, FOOT_Z, HIPS, ORIGIN_X, WRECK } from './layout.js';

export const WALKER_TUNING = Object.freeze({
  speed: 2.3, // m/s, body
  stride: 5.2, // metres a foot goes in one step
  swing: 1.15, // seconds a foot is in the air
  lift: 3.4,
  settle: 0.55, // both tripods down between steps
  bob: 0.22,
  surge: 0.35, // the body leans into each step
  femur: 9.2,
  tibia: 19.6,
  coxa: 1.5, // from the hip to the first joint
  sagPerLeg: 0.16,
  slowPerLeg: 0.12,
  fallSeconds: 7.2,
});
const T = WALKER_TUNING;
const TRIPODS = Object.freeze([Object.freeze([0, 3, 4]), Object.freeze([1, 2, 5])]);

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (k) => k * k * (3 - 2 * k);
const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);

/**
 * Two bones from `hip` to `foot` with the knee up and out. Writes { yaw, knee: {x,y,z}, reach } into `out`. A foot out
 * of reach stretches the leg straight at it; the caller sees `reach` above 1.
 */
export function solveLeg(hip, foot, out, { femur = T.femur, tibia = T.tibia } = {}) {
  const dx = foot.x - hip.x;
  const dz = foot.z - hip.z;
  const flat = Math.hypot(dx, dz) || 1e-6;
  const dy = foot.y - hip.y;
  const far = Math.hypot(flat, dy);
  const d = clamp(far, Math.abs(tibia - femur) + 0.05, femur + tibia - 0.05);
  const down = Math.atan2(dy, flat);
  const a = Math.acos(clamp((femur * femur + d * d - tibia * tibia) / (2 * femur * d), -1, 1));
  const up = down + a;
  const ux = dx / flat;
  const uz = dz / flat;
  out.yaw = Math.atan2(ux, uz);
  out.reach = far / (femur + tibia);
  out.knee.x = hip.x + ux * Math.cos(up) * femur;
  out.knee.y = hip.y + Math.sin(up) * femur;
  out.knee.z = hip.z + uz * Math.cos(up) * femur;
  return out;
}

export function createWalker() {
  const vec = () => ({ x: 0, y: 0, z: 0 });
  const legs = HIPS.map((h, i) => ({
    index: i, side: h.side, alive: true,
    hip: vec(), foot: vec(), from: vec(), to: vec(), knee: vec(), yaw: 0, reach: 0,
    swing: -1, // 0..1 while it is in the air
    drag: 0,
  }));
  const w = {
    pos: { x: ORIGIN_X + 124, y: DECK_Y, z: 0 },
    velocity: vec(),
    pitch: 0, // bow down is positive
    roll: 0, // north side down is positive
    legs,
    footfalls: [],
    state: 'walk', // 'walk' | 'stand' | 'fall' | 'down'
    fallAge: 0,
    dead: 0,
    patrol: { from: 0, to: 0 },
    dir: -1,
    place, setPatrol, stand, breakLeg, repair, fall, drop, tick,
  };
  let phase = 0; // which tripod steps next
  let clock = 0; // into the current step, seconds
  let anchorX = 0; // the body's own track, without surge and bob
  let speed = 0;
  let sag = 0;
  let kick = 0;
  let kickV = 0;
  let tiltP = 0;
  let tiltR = 0;
  let time = 0;

  const homeX = (leg) => anchorX + HIPS[leg.index].x;
  const pace = () => T.speed * Math.max(0.35, 1 - T.slowPerLeg * w.dead);
  const cycle = () => T.swing * (1 + 0.1 * w.dead) + T.settle * (1 + 0.35 * w.dead);

  /** Puts it down somewhere, standing. */
  function place(x, { dead = [] } = {}) {
    anchorX = x;
    speed = 0;
    phase = 0;
    clock = 0;
    kick = kickV = 0;
    sag = dead.length * T.sagPerLeg;
    w.dead = dead.length;
    w.state = 'walk';
    w.fallAge = 0;
    w.dir = -1;
    w.footfalls.length = 0;
    for (const leg of legs) {
      leg.alive = !dead.includes(leg.index);
      leg.swing = -1;
      leg.drag = leg.alive ? 0 : 1;
      leg.foot.x = homeX(leg) + (TRIPODS[0].includes(leg.index) ? 1.1 : -1.1);
      leg.foot.y = 0;
      leg.foot.z = leg.side * FOOT_Z;
    }
    [tiltP, tiltR] = lean();
    pose(0);
    w.velocity.x = w.velocity.y = w.velocity.z = 0;
  }
  function setPatrol({ from, to }) {
    w.patrol.from = Math.max(from, to) + ORIGIN_X;
    w.patrol.to = Math.min(from, to) + ORIGIN_X;
    if (w.state === 'stand') w.state = 'walk';
  }
  function stand() {
    if (w.state === 'walk') w.state = 'stand';
  }
  function breakLeg(i) {
    const leg = legs[i];
    if (!leg?.alive) return false;
    leg.alive = false;
    w.dead += 1;
    kickV -= 3.2; // it drops onto the others
    return true;
  }
  function repair() {
    for (const leg of legs) leg.alive = true;
    w.dead = 0;
  }
  /** The core is gone: it comes down over T.fallSeconds, with whoever is on it. */
  function fall() {
    if (w.state === 'fall' || w.state === 'down') return;
    w.state = 'fall';
    w.fallAge = 0;
  }
  /** Already down, as the wreck. */
  function drop() {
    place(WRECK.x, { dead: [0, 1, 2, 3, 4, 5] });
    w.state = 'down';
    w.fallAge = T.fallSeconds;
    pose(0);
  }

  /** The side with more dead legs hangs lower: [pitch, roll]. */
  function lean() {
    let p = 0;
    let r = 0;
    for (const leg of legs) {
      if (leg.alive) continue;
      p += HIPS[leg.index].x < -1 ? 1 : HIPS[leg.index].x > 1 ? -1 : 0;
      r += -leg.side;
    }
    return [p * 0.011, r * 0.013];
  }

  function startStep() {
    const ahead = clamp(speed * cycle() * 1.02, -T.stride, T.stride);
    for (const i of TRIPODS[phase]) {
      const leg = legs[i];
      leg.swing = 0;
      Object.assign(leg.from, leg.foot);
      leg.to.x = homeX(leg) + ahead * (leg.alive ? 1.5 : 1.1);
      leg.to.y = 0;
      leg.to.z = leg.side * (FOOT_Z + (leg.alive ? 0 : 0.8));
    }
  }

  function walk(dt) {
    const wantStop = w.state === 'stand';
    if (anchorX <= w.patrol.to + 0.4) w.dir = 1;
    else if (anchorX >= w.patrol.from - 0.4) w.dir = -1;
    const swinging = legs.some((l) => l.swing >= 0);
    // The body only pushes while a tripod is in the air: it goes in heaves, not on rails.
    const push = swinging ? 1.35 : 0.35;
    speed = damp(speed, wantStop ? 0 : w.dir * pace() * push, 2.1, dt);
    anchorX += speed * dt;
    clock += dt;
    const swingTime = T.swing * (1 + 0.1 * w.dead);
    for (const leg of legs) {
      if (leg.swing < 0) continue;
      leg.swing = Math.min(1, leg.swing + dt / swingTime);
      const k = smooth(leg.swing);
      leg.foot.x = leg.from.x + (leg.to.x - leg.from.x) * k;
      leg.foot.z = leg.from.z + (leg.to.z - leg.from.z) * k;
      // Up fast, held, then dropped: the last part is what the ground feels.
      const arc = Math.sin(Math.PI * Math.min(1, leg.swing ** 0.8));
      leg.foot.y = arc * T.lift * (leg.alive ? 1 : 0.16);
      if (leg.swing >= 1) {
        leg.swing = -1;
        leg.foot.y = 0;
        w.footfalls.push(leg.index);
        kickV -= leg.alive ? 0.95 : 0.4;
      }
    }
    if (clock >= cycle()) {
      const moving = Math.abs(speed) > 0.06 || !wantStop;
      if (moving) {
        clock = 0;
        phase = 1 - phase;
        startStep();
      }
    }
  }

  function collapse(dt) {
    w.fallAge = Math.min(T.fallSeconds, w.fallAge + dt);
    speed = damp(speed, 0, 1.4, dt);
    anchorX += speed * dt;
    // The feet slide out from under it.
    for (const leg of legs) {
      const h = HIPS[leg.index];
      leg.swing = -1;
      leg.foot.y = damp(leg.foot.y, 0, 6, dt);
      const k = clamp(w.fallAge / T.fallSeconds, 0, 1);
      leg.foot.z = damp(leg.foot.z, leg.side * (FOOT_Z + 8.5 * k), 2, dt);
      leg.foot.x = damp(leg.foot.x, anchorX + h.x * (1 + 0.7 * k), 1.2, dt);
    }
    if (w.fallAge >= T.fallSeconds) w.state = 'down';
  }
  /** Height it has lost, 0 to 1: one lurch, a hang, then all of it. */
  function fallen() {
    const k = clamp(w.fallAge / T.fallSeconds, 0, 1);
    const lurch = smooth(clamp(k / 0.22, 0, 1)) * 0.2;
    const hang = smooth(clamp((k - 0.34) / 0.2, 0, 1)) * 0.16;
    const drop = clamp((k - 0.62) / 0.36, 0, 1) ** 2 * 0.64;
    return lurch + hang + drop;
  }

  function pose(dt) {
    const [p, r] = lean();
    const down = w.state === 'fall' || w.state === 'down';
    const f = down ? fallen() : 0;
    const k = clamp(w.fallAge / T.fallSeconds, 0, 1);
    tiltP = damp(tiltP, down ? 0.13 * smooth(clamp(k * 1.6, 0, 1)) : p + speed * -0.004, down ? 1.6 : 1.1, dt);
    tiltR = damp(tiltR, down ? 0.075 * Math.sin(k * 5.2) + (k >= 1 ? 0.05 : 0) : r, down ? 1.6 : 1.1, dt);
    sag = damp(sag, w.dead * T.sagPerLeg, 1.6, dt);
    if (dt > 0) {
      const n = Math.max(1, Math.ceil(dt / 0.01));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        kickV += (-46 * kick - 6.4 * kickV) * h;
        kick += kickV * h;
      }
    }
    const swing = legs.find((l) => l.swing >= 0)?.swing ?? 0;
    const heave = down ? 0 : Math.sin(Math.PI * swing);
    w.pos.x = anchorX + (down ? 0 : T.surge * heave * Math.sign(speed) * Math.min(1, Math.abs(speed)));
    w.pos.y = DECK_Y + T.bob * heave + clamp(kick, -0.9, 0.5) * (1 - f) - sag - (DECK_Y - WRECK.deckY) * f;
    w.pos.z = down ? 0 : 0.16 * Math.sin(time * 0.9) * Math.min(1, Math.abs(speed));
    w.pitch = tiltP + (down ? 0 : 0.006 * Math.sin(time * 1.3));
    w.roll = tiltR + (down ? 0 : 0.012 * Math.sin(time * 0.82));
    for (const leg of legs) {
      const h = HIPS[leg.index];
      leg.hip.x = w.pos.x + h.x;
      leg.hip.y = w.pos.y + h.y - h.x * w.pitch * -1 - h.z * w.roll * -1;
      leg.hip.z = w.pos.z + h.z;
      // The first joint stands a little out from the hip, towards the foot.
      const dx = leg.foot.x - leg.hip.x;
      const dz = leg.foot.z - leg.hip.z;
      const d = Math.hypot(dx, dz) || 1;
      _root.x = leg.hip.x + (dx / d) * T.coxa;
      _root.y = leg.hip.y;
      _root.z = leg.hip.z + (dz / d) * T.coxa;
      solveLeg(_root, leg.foot, leg);
    }
  }
  const _root = vec();

  function tick(dt) {
    w.footfalls.length = 0;
    if (!(dt > 0)) return;
    time += dt;
    const { x, y, z } = w.pos;
    if (w.state === 'walk' || w.state === 'stand') walk(dt);
    else if (w.state === 'fall') collapse(dt);
    pose(dt);
    w.velocity.x = (w.pos.x - x) / dt;
    w.velocity.y = (w.pos.y - y) / dt;
    w.velocity.z = (w.pos.z - z) / dt;
  }

  place(ORIGIN_X + 124);
  return w;
}

/** Height of the tilted deck plate over its flat one at a point in deck space. Only for looks: the floor stays flat. */
export const deckTilt = (w, x, z) => x * w.pitch + z * w.roll;
