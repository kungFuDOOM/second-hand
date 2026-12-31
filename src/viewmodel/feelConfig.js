import { lateFeel } from '../combat/weapons/index.js';

/**
 * Gun feel tunables: every spring that layers on top of the authored viewmodel clips.
 *
 * Springs are `omega` (stiffness, rad/s: higher = faster) and `zeta` (damping: < 1 overshoots,
 * 1 = no overshoot). Impulse sizes are the peak displacement they produce (metres or radians).
 * Viewmodel space: +x right, +y up, +z toward the eye; +pitch muzzle up, +yaw muzzle left.
 */

const LATE_FEEL = lateFeel();

export const FEEL = Object.freeze({
  // Turn inertia: the gun trails the look direction, then springs back.
  turn: {
    pos: { omega: 14, zeta: 0.62 },
    rot: { omega: 13, zeta: 0.58 },
    posGain: 0.0052, // m per rad/s of look speed
    yawGain: 0.019, // rad per rad/s
    pitchGain: 0.014,
    rollGain: 0.022,
    maxPos: 0.032,
    maxRot: 0.095,
    adsScale: 0.18,
  },

  // Figure-8 walk bob, phase-locked to the camera's footstep clock.
  bob: {
    x: 0.0095, // side to side, once per stride
    y: 0.0065, // up and down, once per footfall
    roll: 0.017,
    pitch: 0.006,
    phaseLag: 0.25, // rad the gun trails the head
    weightRate: 10,
    sprintBoost: 2.1,
    adsScale: 0.14,
  },

  // Sprint: gun carried diagonally across the chest (offset from the hip pose).
  sprint: {
    pos: [-0.17, -0.035, 0.035],
    rot: [0.04, 0.68, 0.34], // pitch, yaw, roll
    blend: { omega: 13, zeta: 0.82 },
    // The pistol is brought up to a compact ready, muzzle high.
    pistol: { pos: [-0.03, -0.045, 0.03], rot: [0.42, 0.3, 0.22] },
  },

  // Hip <-> ADS. Critically damped; reaches 95% in about 0.16 s.
  ads: { omega: 30, zeta: 1 },

  // Per-shot kick. `camPunch`, `camRoll` and the shake move the view only, never the aim, so they stay
  // tiny and short: a bigger or slower punch reads as the crosshair drifting off target.
  kick: {
    smg: {
      back: 0.024,
      pitch: 0.04,
      lift: 0.0016,
      yaw: 0.012,
      roll: 0.024,
      omega: 30,
      zeta: 0.6,
      adsScale: 0.55,
      camPunch: 0.0018, // about 1.5 px at 720p
      camRoll: 0.0025,
      shakeRoll: 0.0035,
      shakePos: 0.003, // m
    },
    // Uses the SMG's spring stiffness; only the sizes differ. More muzzle flip, one heavy hit.
    pistol: {
      back: 0.03,
      pitch: 0.11,
      lift: 0.004,
      yaw: 0.01,
      roll: 0.02,
      adsScale: 0.5,
      camPunch: 0.0034,
      camRoll: 0.002,
      shakeRoll: 0.0045,
      shakePos: 0.004,
    },
    // One big shove: the gun jumps back and up and the view rocks with it.
    shotgun: {
      back: 0.085,
      pitch: 0.17,
      lift: 0.012,
      yaw: 0.02,
      roll: 0.05,
      adsScale: 0.62,
      camPunch: 0.012,
      camRoll: 0.008,
      shakeRoll: 0.013,
      shakePos: 0.012,
    },
    // Sharp and straight back: the sight leaves the target and drops onto it again.
    carbine: {
      back: 0.05,
      pitch: 0.075,
      lift: 0.004,
      yaw: 0.008,
      roll: 0.022,
      adsScale: 0.5,
      camPunch: 0.0062,
      camRoll: 0.003,
      shakeRoll: 0.006,
      shakePos: 0.0055,
    },
    // Each of the three rails in a burst: mostly straight back, heavy, with the shoulder in it.
    rail: {
      back: 0.052,
      pitch: 0.075,
      lift: 0.006,
      yaw: 0.014,
      roll: 0.034,
      adsScale: 0.5,
      camPunch: 0.0052,
      camRoll: 0.004,
      shakeRoll: 0.0075,
      shakePos: 0.007,
    },
    // The Kestrel-9: a deep shove into the shoulder with a hard twist, every shot.
    arc: {
      back: 0.044,
      pitch: 0.066,
      lift: 0.005,
      yaw: 0.017,
      roll: 0.036,
      adsScale: 0.5,
      camPunch: 0.0042,
      camRoll: 0.0036,
      shakeRoll: 0.0068,
      shakePos: 0.006,
    },
    // The Breach-40: a hollow thump. It rides far back and the muzzle climbs slow and high.
    launcher: {
      back: 0.092,
      pitch: 0.15,
      lift: 0.014,
      yaw: 0.014,
      roll: 0.042,
      adsScale: 0.6,
      camPunch: 0.0105,
      camRoll: 0.007,
      shakeRoll: 0.011,
      shakePos: 0.01,
    },
    // The Cinder-8, twelve times a second: no kick to speak of, only a pipe trembling in the hands.
    lance: {
      back: 0.0022,
      pitch: 0.0034,
      lift: 0.0006,
      yaw: 0.0026,
      roll: 0.0062,
      adsScale: 0.55,
      camPunch: 0.0002,
      camRoll: 0.0005,
      shakeRoll: 0.0011,
      shakePos: 0.0011,
    },
    ...LATE_FEEL.kick,
  },

  // Reload contacts: gun jolt plus a camera dip (negative pitch = view drops).
  reload: {
    spring: { omega: 22, zeta: 0.55 },
    magIn: {
      gun: { y: -0.016, z: 0.004, pitch: -0.035, roll: 0.02 },
      camPitch: -0.014,
      camRoll: 0.004,
    },
    shellIn: {
      gun: { y: 0.007, z: 0.003, pitch: 0.014, roll: 0.012 },
      camPitch: -0.004,
      camRoll: 0.002,
    },
    pump: {
      gun: { y: -0.004, z: 0.016, pitch: 0.018, roll: -0.024 },
      camPitch: -0.004,
      camRoll: -0.004,
    },
    boltPull: {
      gun: { y: -0.004, z: 0.026, pitch: 0.03, roll: -0.04 },
      camPitch: -0.008,
      camRoll: -0.007,
    },
  },

  // Visual-only camera springs. `camera` carries the reload dip; `fireCamera` smooths the shot punch
  // and is back on the aim within about 80 ms. The fire shake fades out over `fireShakeSeconds`.
  camera: { omega: 30, zeta: 0.68 },
  fireCamera: { omega: 75, zeta: 0.85 },
  fireShakeSeconds: 0.08,

  // Damage flinch: view-only camera spring kick scaled by hit severity.
  damage: {
    camera: { omega: 24, zeta: 0.58 },
    pitchBase: -0.018,
    pitchMax: -0.052,
    rollBase: 0.024,
    rollMax: 0.068,
    traumaMax: 0.34,
    gun: { y: -0.01, z: 0.014, pitch: -0.026, roll: 0.038 },
  },

  // A reload or weapon-use press that lands while the hands are busy is kept this long.
  inputBufferSeconds: 0.12,

  // World-only hit stop on a kill, in seconds (core/time.js). Aim, movement and sound run on.
  // `chain`: the Kestrel's arc jumped to a second man. `snap`: a tether trooper torn back to the era he left.
  hitStop: { kill: 0.035, headshot: 0.06, shotgun: 0.055, carbineHead: 0.075, rail: 0.028, arc: 0.022, chain: 0.034, snap: 0.07, blast: 0.045, blastKill: 0.075, ...LATE_FEEL.hitStop },

  // Level 5's tethers: camera trauma at the spot, fading to nothing at `reach` metres.
  tether: { arrive: 0.16, snap: 0.34, reach: 22 },

  // Directional shove of the view, away from a blast or a hit (metres at full strength).
  shove: { spring: { omega: 20, zeta: 0.6 }, maxPos: 0.05, rail: 0.34, arc: 0.26, launcher: 0.42, ...LATE_FEEL.shove },

  // A 40 mm burst: camera trauma right beside it, fading to nothing 26 m out, and the push of the air inside 9 m.
  launcher: { blastTrauma: 0.62, blastShove: 1.0 },

  // Rendered frames held on a headshot kill (0 = never stall rendering on kills).
  headshotHitStopFrames: 0,
});

/** How long the world holds for a combat event (core/events.js), in seconds. 0 for one that does not land. */
export function hitStopSeconds(name, ev = null) {
  const h = FEEL.hitStop;
  if (name === 'kill') {
    const heavy = ev?.weapon === 'shotgun' ? h.shotgun : ev?.weapon === 'carbine' && ev.isHead ? h.carbineHead : 0;
    return Math.max(ev?.isHead ? h.headshot : h.kill, heavy);
  }
  if (name === 'tetherSnap') return h.snap;
  if (name === 'grenadeBurst') return ev?.seen === false || !ev?.hit ? 0 : ev.killed ? h.blastKill : h.blast;
  if (!ev?.hit || ev.killed) return 0; // a kill reports itself, and holds longer
  if (name === 'railShot') return h.rail;
  if (name === 'arcShot') return ev.chained ? h.chain : h.arc;
  return 0;
}

/** Camera trauma for a tether trooper arriving (`tetherArrive`) or snapping (`tetherSnap`) `distance` metres away. */
export function tetherTrauma(name, distance) {
  const peak = name === 'tetherSnap' ? FEEL.tether.snap : name === 'tetherArrive' ? FEEL.tether.arrive : 0;
  return peak * Math.max(0, 1 - Math.max(0, distance || 0) / FEEL.tether.reach);
}
