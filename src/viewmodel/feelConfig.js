/**
 * Gun feel tunables: every spring that layers on top of the authored viewmodel clips.
 *
 * Springs are `omega` (stiffness, rad/s: higher = faster) and `zeta` (damping: < 1 overshoots,
 * 1 = no overshoot). Impulse sizes are the peak displacement they produce (metres or radians).
 * Viewmodel space: +x right, +y up, +z toward the eye; +pitch muzzle up, +yaw muzzle left.
 */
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
  },

  // Hip <-> ADS. Critically damped; reaches 95% in about 0.16 s.
  ads: { omega: 30, zeta: 1 },

  // Per-shot kick. `camPunch` moves the view only, never the aim.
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
      camPunch: 0.0045,
      camRoll: 0.0035,
    },
  },

  // Reload contacts: gun jolt plus a camera dip (negative pitch = view drops).
  reload: {
    spring: { omega: 22, zeta: 0.55 },
    magIn: {
      gun: { y: -0.016, z: 0.004, pitch: -0.035, roll: 0.02 },
      camPitch: -0.014,
      camRoll: 0.004,
    },
    boltPull: {
      gun: { y: -0.004, z: 0.026, pitch: 0.03, roll: -0.04 },
      camPitch: -0.008,
      camRoll: -0.007,
    },
  },

  // Visual-only camera spring driven by the punches above.
  camera: { omega: 30, zeta: 0.68 },
});
