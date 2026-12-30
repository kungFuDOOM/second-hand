/**
 * The camera behind the Jackal. It rides over the roof gun so the road stays readable, swings behind the way the car
 * is going, and may be looked round with (Okafor fires where it looks); hands off, it comes back. The first person rig
 * keeps running underneath: its shake, kicks and field of view punches are carried over, and boarding and getting out
 * blend between the two.
 */
import * as THREE from 'three';
import { horizontalToVerticalFov } from '../player/camera.js';
import { BAY, DECK_HALF, EAST, SOLIDS } from '../world/transit/layout.js';

export const CHASE_TUNING = Object.freeze({
  distance: 7.4,
  height: 3.75,
  pitch: -0.13,
  yawRate: 5.5,
  sideRate: 9,
  heightRate: 11,
  speedFov: 7, // degrees at top speed
  boostFov: 2, // and the boost on top: 5 to 9 in all once it moves
  fovRate: 4.5,
  recentreAfter: 1.1,
  recentreRate: 2.6,
  maxOrbit: 2.9,
  minPitch: -0.55,
  maxPitch: 0.5,
  blendIn: 0.8,
  blendOut: 0.5,
});
const T = CHASE_TUNING;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (k) => k * k * (3 - 2 * k);
/** Tall enough to swallow the camera. Low things pass under it. */
const tallOf = (list) => list.filter((s) => s.h > T.height - 0.9);
/** The road of level 6: walls at the sides, wider in the bay. */
const ROAD = Object.freeze({ tall: tallOf(SOLIDS), side: (carX) => (carX < BAY.maxX - 2 ? 11 : DECK_HALF - 0.5) });

/** Degrees of field of view the speed adds. */
export const speedFov = (speed, boosting, top = 27) => T.speedFov * clamp(speed / top, 0, 1) ** 1.4 + (boosting ? T.boostFov : 0);

/** `world` { solids: [then, now], minX, maxX, minZ, maxZ }: open ground to drive on instead of the road, see jackal.js. */
export function createChaseCamera({ settings = null, world = null } = {}) {
  const ground = world ? { tall: world.solids.flatMap((list, timeline) => tallOf(list).map((s) => ({ ...s, timeline }))) } : ROAD;
  let blend = 0; // 0 first person, 1 behind the car
  let on = false;
  let yaw = EAST;
  let orbit = 0;
  let tilt = 0;
  let idle = 9;
  let fov = 0;
  let pull = 0;
  const pivot = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const quat = new THREE.Quaternion();
  const shake = new THREE.Quaternion();

  const viewYaw = () => wrap(yaw + orbit);
  const viewPitch = () => clamp(T.pitch + tilt, -1.2, 1.2);

  /** Where the car is heading: its nose at a crawl, the way it slides at speed, east when it stands. */
  function heading(car) {
    const flat = Math.hypot(car.vel.x, car.vel.z);
    if (flat < 4 || car.speed < 0) return car.yaw;
    const travel = Math.atan2(-car.vel.x, -car.vel.z);
    return wrap(car.yaw + wrap(travel - car.yaw) * 0.5);
  }

  function snap(car) {
    yaw = heading(car);
    orbit = tilt = 0;
    idle = 9;
    pivot.set(car.pos.x, car.pos.y, car.pos.z);
    fov = speedFov(car.speed, car.boosting);
    pull = 0;
  }

  /** The player's look this tick, radians to the right and up. */
  function look(right, up, dt) {
    if (Math.abs(right) + Math.abs(up) > 2e-4) {
      idle = 0;
      orbit = clamp(orbit - right, -T.maxOrbit, T.maxOrbit);
      tilt = clamp(tilt + up, T.minPitch, T.maxPitch);
      return;
    }
    idle += dt;
    if (idle < T.recentreAfter) return;
    orbit = damp(orbit, 0, T.recentreRate, dt);
    tilt = damp(tilt, 0, T.recentreRate, dt);
  }

  /** Follows the car. Once per driving tick. */
  function follow(car, dt) {
    if (!(dt > 0)) return;
    yaw = wrap(yaw + wrap(heading(car) - yaw) * (1 - Math.exp(-T.yawRate * dt)));
    pivot.x = car.pos.x;
    pivot.z = damp(pivot.z, car.pos.z, T.sideRate, dt);
    pivot.y = damp(pivot.y, Math.max(-5, car.pos.y - car.dip * 0.5), T.heightRate, dt);
    fov = damp(fov, speedFov(car.speed, car.boosting), T.fovRate, dt);
    pull = damp(pull, car.boosting ? 0.9 : car.braking ? -0.9 : 0, 3, dt); // left behind by the boost, close up on the brakes
  }

  /** Where the camera stands, clear of what the car has just shifted past. */
  function place(car, timeline, open) {
    const y = viewYaw();
    const p = viewPitch();
    const back = T.distance + pull;
    eye.set(pivot.x + Math.sin(y) * back, pivot.y + T.height - Math.sin(p - T.pitch) * back * 0.7, pivot.z + Math.cos(y) * back);
    eye.y = Math.max(eye.y, pivot.y + 1.1);
    if (world) {
      eye.x = clamp(eye.x, world.minX + 0.6, world.maxX - 0.6);
      eye.z = clamp(eye.z, world.minZ + 0.6, world.maxZ - 0.6);
    } else eye.z = clamp(eye.z, -ground.side(car.pos.x), ground.side(car.pos.x));
    for (const s of ground.tall) {
      if (s.timeline !== timeline || open?.has(s.id) || s.minZ > eye.z + 0.4 || s.maxZ < eye.z - 0.4 || eye.y > s.h + 0.3) continue;
      if (world && (eye.x < s.minX - 0.4 || eye.x > s.maxX + 0.4)) continue;
      if (world && car.pos.z > s.maxZ) eye.z = Math.max(eye.z, s.maxZ + 0.6);
      else if (world && car.pos.z < s.minZ) eye.z = Math.min(eye.z, s.minZ - 0.6);
      else if (car.pos.x > s.maxX && eye.x < s.maxX + 0.7) eye.x = Math.min(s.maxX + 0.7, car.pos.x - 0.6);
      else if (car.pos.x < s.minX && eye.x > s.minX - 0.7) eye.x = Math.max(s.minX - 0.7, car.pos.x + 0.6);
    }
  }

  /**
   * After the first person rig has posed `camera` from `riderYaw`, `riderPitch`. `dt` is real time: a blend goes on
   * through a pause of the world.
   */
  function apply(dt, camera, car, { riderYaw, riderPitch, timeline, open = null }) {
    blend = clamp(blend + (on ? dt / T.blendIn : -dt / T.blendOut), 0, 1);
    if (blend <= 0) return false;
    const k = smooth(blend);
    const base = settings?.state?.fov ?? 80;
    // What the rig added this frame: the shake, the kicks, the surge.
    shake.setFromEuler(euler.set(riderPitch, riderYaw, 0)).invert().multiply(camera.quaternion);
    const punch = clamp(camera.fov - horizontalToVerticalFov(base), -8, 12);
    place(car, timeline, open);
    quat.setFromEuler(euler.set(viewPitch(), viewYaw(), -car.roll * 0.25)).multiply(shake);
    camera.position.lerp(eye, k);
    camera.quaternion.slerp(quat, k);
    const want = horizontalToVerticalFov(clamp(base + fov, 52, 112)) + punch;
    const next = camera.fov + (want - camera.fov) * k;
    if (Math.abs(next - camera.fov) > 1e-4) {
      camera.fov = next;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    return true;
  }

  return {
    snap,
    look,
    follow,
    apply,
    /** Behind the car, or back in Holt's eyes. `cut`: at once. */
    setActive(value, { cut = false } = {}) {
      on = Boolean(value);
      if (cut) blend = on ? 1 : 0;
    },
    get yaw() {
      return viewYaw();
    },
    get pitch() {
      return viewPitch();
    },
    get blend() {
      return blend;
    },
    get speedFov() {
      return fov;
    },
    eye,
  };
}
