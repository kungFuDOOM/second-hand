import { clamp, lerp } from '../core/math.js';

/**
 * The Verger-9 trick inspect, as data. src/viewmodel/pistol.js turns a sample into a pose.
 *
 *   0 - 1 s  pull the gun back, barrel tipping up and left
 *   1 - 2 s  slide locks back, a wrist flick throws the magazine out downward
 *   2 - 4 s  toss into a vertical 360 flip; the left hand floats the magazine in from bottom left
 *   4 - 5 s  right hand catches the grip and dips under the weight
 *   5 - 7 s  left hand seats the magazine, slide snaps forward
 *   7 - 8 s  settle to idle
 *
 * Units are the pistol rig's: centimetres and radians, +X screen left, +Y up, +Z downrange.
 */
export const PISTOL_INSPECT_SECONDS = 8;

/** When the gun leaves the hand and when it is back in it. */
export const TOSS = Object.freeze({ from: 2.12, to: 4.0 });

/** View-only camera kicks, fired once as the clock passes `time`. */
export const PISTOL_INSPECT_KICKS = Object.freeze([
  { time: 1.5, event: 'eject', pitch: -0.012, roll: 0.008 },
  { time: 4.0, event: 'catch', pitch: -0.022, roll: -0.009 },
  { time: 5.95, event: 'seat', pitch: -0.015, roll: 0.007 },
]);

// Keys are [time, value, ease]; `ease` shapes the move arriving at that key.
const EASE = Object.freeze({
  smooth: (u) => u * u * (3 - 2 * u),
  snap: (u) => 1 - (1 - u) ** 4, // leaves fast, arrives softly
  whip: (u) => u * u * u, // accelerates into the key
  linear: (u) => u,
});

// Every channel rests at 0 except `held` / `lheld` (hands on the gun) and `magShow`.
const TRACKS = Object.freeze({
  // Gun, offset from the hip carry.
  cx: [[0, 0], [0.45, 2, 'snap'], [1.0, 2.4], [1.34, 2.6], [1.5, 1.2, 'whip'], [2.0, 2.4], [4.0, 1], [5.0, -1.5], [6.0, -2], [7.0, -1], [7.8, 0]],
  cy: [[0, 0], [0.45, 2.2, 'snap'], [1.34, 3.6], [1.5, -0.6, 'whip'], [1.75, 2.4, 'snap'], [2.02, 0.2], [2.12, 3, 'whip'], [4.0, 1], [4.14, -4.6, 'snap'], [4.38, 1.1], [4.62, -0.4], [5.1, 3.4], [5.9, 3.2], [5.97, 5.2, 'snap'], [6.2, 3], [6.46, 3], [6.53, 1.8, 'snap'], [6.75, 3], [7.8, 0]],
  cz: [[0, 0], [0.45, -7, 'snap'], [1.0, -7.6], [1.5, -6], [2.0, -7], [2.12, -4, 'whip'], [4.0, -2], [4.14, -5, 'snap'], [4.6, -3], [5.1, -4], [6.46, -4], [6.53, -2.2, 'snap'], [6.8, -3.6], [7.8, 0]],
  pitch: [[0, 0], [0.45, 0.46, 'snap'], [1.0, 0.54], [1.15, 0.54], [1.21, 0.66, 'snap'], [1.34, 0.74], [1.5, 0.12, 'whip'], [1.7, 0.42, 'snap'], [2.02, 0.2], [2.12, 0.5, 'whip'], [3.0, 0], [4.0, 0], [4.14, -0.2, 'snap'], [4.4, 0.08], [5.1, 0.28], [5.9, 0.24], [5.97, 0.36, 'snap'], [6.2, 0.22], [6.46, 0.2], [6.53, 0.04, 'snap'], [6.75, 0.14], [7.8, 0]],
  yaw: [[0, 0], [0.45, 0.34, 'snap'], [1.0, 0.4], [2.0, 0.32], [2.4, 0.1], [4.0, 0], [5.1, 0.06], [7.0, 0.04], [7.8, 0]],
  roll: [[0, 0], [0.45, 0.36, 'snap'], [1.0, 0.44], [1.34, 0.7], [1.5, -0.34, 'whip'], [1.72, 0.16, 'snap'], [2.1, 0.1], [4.0, 0], [4.14, 0.14, 'snap'], [4.5, 0], [5.1, 0.52], [6.2, 0.46], [6.53, 0.2, 'snap'], [6.8, 0.26], [7.8, 0]],
  slide: [[0, 0], [1.14, 0], [1.2, 3.4, 'snap'], [6.45, 3.4], [6.5, 0, 'whip']],

  // Right hand: `held` follows the gun; otherwise it sits at its rest pose plus r*.
  held: [[0, 1], [2.1, 1], [2.3, 0, 'snap'], [3.68, 0], [4.0, 1, 'whip']],
  ry: [[0, 0], [2.12, 3], [2.32, 8, 'snap'], [2.9, -3.5], [3.55, -2.5], [4.0, 1]],
  rz: [[0, 0], [2.12, -4], [2.32, -1, 'snap'], [2.9, -5], [4.0, -2]],
  rpitch: [[0, 0], [2.12, 0.5], [2.32, 0.7, 'snap'], [2.9, 0.05], [4.0, 0]],
  // Finger curl: 0 closed on the grip, 1 flat open. Snaps shut as the grip lands.
  ropen: [[0, 0], [2.1, 0], [2.26, 0.7, 'snap'], [3.6, 0.55], [3.86, 0.85], [3.99, 0.8], [4.09, 0, 'snap']],

  // Left hand: `lheld` is the support pose plus g* in gun space; otherwise rest plus l* in rig space.
  lheld: [[0, 1], [0.3, 1], [0.95, 0], [5.0, 0], [5.55, 1], [8, 1]],
  lx: [[0, 0], [0.95, 12, 'smooth'], [2.1, 22], [3.0, 12, 'snap'], [3.6, 12], [4.4, 12.5], [5.0, 8]],
  ly: [[0, 0], [0.95, -26, 'smooth'], [2.1, -30], [3.0, 1.5, 'snap'], [3.6, 3], [4.15, 1], [4.6, 2.2], [5.0, 0]],
  lz: [[0, 0], [0.95, -8], [2.1, -10], [3.0, 2, 'snap'], [5.0, 1]],
  lpitch: [[0, 0], [2.1, 0], [3.0, -0.25], [5.0, -0.2]],
  lroll: [[0, 0], [2.1, -0.4], [3.0, -1.25, 'snap'], [3.6, -1.4], [5.0, -1.1]],
  gx: [[0, 0], [0.3, 0], [0.6, 2.5], [5.0, -1.5], [5.55, -1.5], [5.95, -1.5], [6.25, -1], [6.7, 1.5], [7.6, 0]],
  gy: [[0, 0], [0.3, 0], [0.6, -5], [5.0, -13], [5.55, -13], [5.82, -12], [5.95, -8, 'whip'], [6.2, -9.5], [6.7, -5], [7.6, 0]],
  gz: [[0, 0], [5.0, -3], [5.55, -3.2], [5.95, -2, 'whip'], [6.2, -3], [6.7, -2], [7.6, 0]],
  lopen: [[0, 0], [0.3, 0], [0.7, 0.4], [2.2, 0.55], [3.0, 0.5], [3.5, 0.42], [5.0, 0.4], [5.55, 0.25], [6.3, 0.3], [6.7, 0.45], [7.6, 0]],

  // Turns the free left hand palm up toward the eye, under the floating magazine.
  cup: [[0, 0], [2.1, 0], [2.9, 1, 'snap'], [4.9, 1], [5.45, 0]],

  // Magazine: `mag` slides it down the well, `drop` lets it fall, `float` hands it to the left hand.
  mag: [[0, 0], [1.46, 0], [1.5, 1.5, 'whip'], [1.66, 11, 'linear'], [2.2, 11], [2.21, 0], [5.0, 0], [5.55, 5], [5.82, 4.2], [5.95, 0, 'whip']],
  drop: [[0, 0], [1.6, 0], [2.05, 36, 'whip'], [2.2, 36], [2.21, 0]],
  float: [[0, 0], [2.2, 0], [2.21, 1], [4.95, 1], [5.55, 0]],
  magShow: [[0, 1], [2.04, 1], [2.05, 0], [2.3, 0], [2.31, 1]],
  // Floating magazine: offset from the left wrist and its own slow tumble.
  fx: [[0, -3.5], [3.0, -3.5], [3.6, -4], [4.3, -3.2], [5.0, -3.5]],
  fy: [[0, 6.5], [3.0, 8.2], [3.6, 9.4], [4.15, 7.7], [4.6, 8.8], [5.0, 7]],
  fz: [[0, 1], [5.0, 1]],
  mpitch: [[0, 0.2], [2.4, -0.2], [3.6, 0.1], [4.6, -0.1], [5.0, 0.1]],
  myaw: [[0, 0], [2.4, -0.3], [5.0, 0.4, 'linear']],
  mroll: [[0, 0.3], [2.4, 1.3], [3.6, 1.05], [5.0, 1.2]],

  // Camera tilt (up is positive): follows the toss and comes home for the catch.
  camera: [[0, 0], [2.1, 0], [2.85, 0.2, 'snap'], [3.25, 0.19], [4.05, 0]],
});

export const PISTOL_INSPECT_CHANNELS = Object.freeze(Object.keys(TRACKS));

function sampleKeys(keys, t) {
  let i = 0;
  while (i < keys.length - 1 && t >= keys[i + 1][0]) i += 1;
  if (i === keys.length - 1 || t <= keys[i][0]) return keys[i][1];
  const [ta, a] = keys[i];
  const [tb, b, ease = 'smooth'] = keys[i + 1];
  return lerp(a, b, EASE[ease]((t - ta) / (tb - ta)));
}

/** Writes every channel at `time` seconds into `out`, including the toss arc and flip. */
export function samplePistolInspect(time, out) {
  const t = clamp(time, 0, PISTOL_INSPECT_SECONDS);
  for (const c of PISTOL_INSPECT_CHANNELS) out[c] = sampleKeys(TRACKS[c], t);
  const u = (t - TOSS.from) / (TOSS.to - TOSS.from);
  if (u > 0 && u < 1) {
    const edge = Math.abs(2 * u - 1);
    const arc = Math.sin(u * Math.PI);
    out.cx += 9 * arc;
    out.cy += 21 * (1 - edge ** 2.4); // flat-topped, so it hangs at the apex
    out.cz += 9 * arc;
    // One full turn, fastest on the way up and down and lazy at the top.
    out.pitch += Math.PI * 2 * (u + (0.45 * Math.sin(u * Math.PI * 2)) / (Math.PI * 2));
  }
  return out;
}

/** The camera tilt alone, for the caller that owns the view. */
export function pistolInspectTilt(time) {
  return sampleKeys(TRACKS.camera, time);
}
