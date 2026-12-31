import { clamp, damp, lerp } from '../core/math.js';
import { stepViewmodelSway } from '../core/feelMath.js';
import { FEEL } from './feelConfig.js';

/**
 * Second-order spring (underdamped for overshoot & settle; critically damped when zeta >= 1).
 * Sub-stepped internally for unconditional stability across 30..240 Hz frame rates.
 */
export class SecondOrderSpring {
  constructor({ omega = 18, zeta = 0.72, value = 0 } = {}) {
    this.omega = omega;
    this.zeta = zeta;
    this.value = value;
    this.velocity = 0;
  }

  step(target, dt, omega = this.omega, zeta = this.zeta) {
    if (dt <= 0) return this.value;
    const substeps = dt > 0.01 ? Math.ceil(dt / 0.008) : 1;
    const h = dt / substeps;
    const w2 = omega * omega;
    const c = 2 * zeta * omega;
    let x = this.value;
    let v = this.velocity;
    for (let i = 0; i < substeps; i++) {
      const acc = (target - x) * w2 - v * c;
      v += acc * h;
      x += v * h;
    }
    this.value = x;
    this.velocity = v;
    return x;
  }

  impulse(dv) {
    this.velocity += dv;
  }

  /** Impulse sized so a spring at rest swings out to about `peak`. */
  punch(peak) {
    const z = Math.min(this.zeta, 0.999);
    const reach = Math.exp((-z / Math.sqrt(1 - z * z)) * Math.acos(z));
    this.velocity += (peak * this.omega) / reach;
  }

  reset(value = 0) {
    this.value = value;
    this.velocity = 0;
  }
}

const AXES = ['x', 'y', 'z', 'pitch', 'yaw', 'roll'];

function springSet(config) {
  return Object.fromEntries(AXES.map((axis) => [axis, new SecondOrderSpring(config)]));
}

/** Blend spring that lands exactly on its target once it is close enough. */
function stepBlend(spring, target, dt) {
  spring.step(target, dt);
  if (Math.abs(spring.value - target) < 1e-4 && Math.abs(spring.velocity) < 1e-3) spring.reset(target);
  return clamp(spring.value, 0, 1);
}

/**
 * Procedural gun-feel layer: ADS and sprint blends, turn inertia, footstep bob, fire kick and
 * reload jolts. Outputs one additive offset for the `feelPose` group.
 */
export function createViewmodelFeel() {
  let swayGain = 1;
  let braceSway = 1;
  const adsSpring = new SecondOrderSpring(FEEL.ads);
  const sprintSpring = new SecondOrderSpring(FEEL.sprint.blend);
  const turn = {
    x: new SecondOrderSpring(FEEL.turn.pos),
    y: new SecondOrderSpring(FEEL.turn.pos),
    pitch: new SecondOrderSpring(FEEL.turn.rot),
    yaw: new SecondOrderSpring(FEEL.turn.rot),
    roll: new SecondOrderSpring(FEEL.turn.rot),
  };
  const kickSprings = springSet(FEEL.kick.smg);
  const joltSprings = springSet(FEEL.reload.spring);
  const dynamicSprings = [
    ...Object.values(kickSprings),
    ...Object.values(joltSprings),
  ];
  const allResetSprings = [
    ...Object.values(turn),
    ...dynamicSprings,
  ];
  const swayState = { x: 0, y: 0 };
  const offset = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };

  let adsBlend = 0;
  let sprintBlend = 0;
  let bobWeight = 0;
  let bobPhase = 0;

  /** Zeroes every additive spring; the ADS / sprint blends hold their current values. */
  function reset() {
    for (let i = 0; i < allResetSprings.length; i++) allResetSprings[i].reset(0);
    swayState.x = 0;
    swayState.y = 0;
    adsSpring.reset(adsBlend);
    sprintSpring.reset(sprintBlend);
    bobWeight = 0;
  }

  function snapBlends(ads, sprint) {
    adsBlend = ads;
    sprintBlend = sprint;
    reset();
  }

  /**
   * @param lookX look delta this frame in radians (positive = turning right)
   * @param lookY look delta this frame in radians (positive = looking down)
   * @param speed horizontal speed as a multiple of walk speed, 0 when not stepping
   */
  function step(dt, { targetAds, targetSprint, lookX, lookY, speed, phase }) {
    if (dt <= 0) return;
    adsBlend = stepBlend(adsSpring, targetAds, dt);
    sprintBlend = stepBlend(sprintSpring, targetSprint, dt);

    const t = FEEL.turn;
    stepViewmodelSway(swayState, lookX || 0, lookY || 0, adsBlend, dt, {
      maxX: t.maxPos,
      maxY: t.maxPos,
      gain: 0.72 * swayGain * braceSway,
      rate: 12,
    });
    turn.x.step(swayState.x, dt);
    turn.y.step(swayState.y, dt);
    turn.yaw.step(clamp(-swayState.x * 2.7, -t.maxRot, t.maxRot), dt);
    turn.pitch.step(clamp(swayState.y * 2.1, -t.maxRot, t.maxRot), dt);
    turn.roll.step(clamp(-swayState.x * 2.9, -t.maxRot, t.maxRot), dt);

    bobWeight = damp(bobWeight, speed, FEEL.bob.weightRate, dt);
    bobPhase = phase;

    for (let i = 0; i < dynamicSprings.length; i++) {
      dynamicSprings[i].step(0, dt);
    }
  }

  /** Sums the layers into one offset. `sprint` is the effective (ADS-suppressed) sprint blend. */
  function sample(sprint) {
    const b = FEEL.bob;
    const w = bobWeight * lerp(1, b.sprintBoost, sprint) * lerp(1, b.adsScale, adsBlend);
    const p = bobPhase - b.phaseLag;
    // cos(p) with sin(2p) traces the figure 8; the camera bob uses the same pair.
    const side = Math.cos(p);
    const lift = Math.sin(p * 2);
    for (const axis of AXES) offset[axis] = kickSprings[axis].value + joltSprings[axis].value;
    offset.x += turn.x.value + side * b.x * w;
    offset.y += turn.y.value + lift * b.y * w;
    offset.pitch += turn.pitch.value + lift * b.pitch * w;
    offset.yaw += turn.yaw.value;
    offset.roll += turn.roll.value + side * b.roll * w;
    return offset;
  }

  /** One shot. `yawNorm` (-1..1) picks the sideways lean from the recoil pattern. */
  function kick({ yawNorm = 0, kickZ, pitch, yaw, roll } = {}, weapon = 'smg') {
    const k = FEEL.kick[weapon] ?? FEEL.kick.smg;
    const scale = lerp(1, k.adsScale, adsBlend);
    kickSprings.z.punch((kickZ ?? k.back) * scale);
    kickSprings.y.punch(k.lift * scale);
    kickSprings.pitch.punch((pitch ?? k.pitch) * scale);
    kickSprings.yaw.punch((yaw ?? k.yaw * yawNorm) * scale);
    kickSprings.roll.punch((roll ?? k.roll * yawNorm) * scale);
  }

  /** Reload contact: 'magIn' or 'boltPull'. */
  function jolt(name) {
    const gun = FEEL.reload[name]?.gun;
    if (!gun) return;
    for (const [axis, peak] of Object.entries(gun)) joltSprings[axis].punch(peak);
  }

  return {
    setHandling({ sway = 1 } = {}) {
      swayGain = Number(sway) || 1;
    },
    setBraceSway(scale) {
      braceSway = Number(scale) || 1;
    },
    step,
    sample,
    kick,
    jolt,
    reset,
    snapBlends,
    get adsBlend() {
      return adsBlend;
    },
    get sprintBlend() {
      return sprintBlend;
    },
    get kickBack() {
      return kickSprings.z.value;
    },
  };
}
