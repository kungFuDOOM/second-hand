import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clamp, damp, lerp, TwoStageSpring } from '../core/math.js';
import { PLAYER_TUNING } from '../player/player.js';
import { createEscapement } from './escapement.js';
import { createArmSkin } from './armSkin.js';
import { createViewmodelFeel, SecondOrderSpring } from './feel.js';
import { blackoutLevel } from '../render/recoveryLights.js';
import { ARC_EJECT, ARC_MUZZLE, ARC_RELOAD_SCALE, createArcCarbine } from './arcCarbine.js';
import { createRailRifle, RAIL_EJECT, RAIL_MUZZLE, RAIL_RELOAD_SCALE } from './railRifle.js';
import { createPistol } from './pistol.js';
import { createLongGuns } from './longGun.js';
import { createSmgMagSwap } from './smgMagSwap.js';
import { PISTOL_INSPECT_SECONDS, PISTOL_INSPECT_KICKS, pistolInspectTilt } from './pistolInspect.js';
import { FEEL } from './feelConfig.js';
import { lateMuzzleFlash } from '../combat/weapons/index.js';
import { createTetherRig } from './tetherRig.js';
import { BRACE } from '../player/characters.js';

const BASE_URL = import.meta.env.BASE_URL || '/';

function assetUrl(relativePath) {
  return `${BASE_URL}${relativePath.replace(/^\/+/, '')}`;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const LEFT_ARM_LAG_S = 0.1; // 100 ms follow lag (gun leads, left arm follows 80 to 120 ms behind)
const MUZZLE_FLASH_SCALE = { smg: 1, pistol: 0.7, shotgun: 1.55, carbine: 1.15, rail: 1, arc: 1, launcher: 1.6, lance: 1, ...lateMuzzleFlash() };
/** Clip speeds of the guns that borrow the SMG's skeleton and clips. */
const NODE_GUN_RELOAD_SCALE = { rail: RAIL_RELOAD_SCALE, arc: ARC_RELOAD_SCALE }; // and the launcher's and the lance's, once they are loaded
const NODE_GUN_FIRE_SCALE = Object.freeze({ rail: 2.4, arc: 1.25, launcher: 0.9 });
const RELOAD_CANCEL_BLEND_S = 0.12; // Smooth blend back on cancelled reload
const INSPECT_CANCEL_BLEND_S = 0.08; // Cancels inspect cleanly within 0.1 s
const INSPECT_DURATION_S = 7.2; // 6 to 8 s procedural handling loop matching reference beats
const MAX_HANDLING_ROLL_RAD = 33.5 * DEG2RAD;

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Keyframed handling tracks (angles authored in degrees; evaluated with eased cubic curves
 * and quadratic arc midpoints so motion sweeps through arcs rather than straight lines).
 *
 * Sign convention in handlingPose (YXZ Euler, camera looking down -Z):
 * - px < 0: pull toward screen center (left)
 * - py > 0: lift up, py < 0: dip down
 * - pz > 0: pull slightly closer to camera
 * - rx > 0: nose/scope tilts up, rx < 0: muzzle dips down
 * - ry > 0: nose turns toward camera left (exposes receiver side)
 * - rz < 0: clockwise roll on screen (top tilts right, magwell & left flank cant up)
 */
const RELOAD_EMPTY_TRACK = Object.freeze([
  Object.freeze({ t: 0.0, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }),
  Object.freeze({ t: 0.2, px: -0.056, py: 0.026, pz: 0.018, rx: 5.5, ry: 8.5, rz: -13.5, arcY: 0.014 }),
  Object.freeze({
    t: 0.56,
    px: -0.108,
    py: 0.014,
    pz: 0.032,
    rx: 7.0,
    ry: 15.0,
    rz: -26.0,
    arcY: 0.016,
    arcX: -0.012,
  }),
  Object.freeze({ t: 0.86, px: -0.098, py: -0.008, pz: 0.028, rx: 2.0, ry: 13.0, rz: -23.0, arcY: -0.01 }),
  Object.freeze({ t: 1.08, px: -0.092, py: -0.022, pz: 0.024, rx: -4.5, ry: 11.5, rz: -19.5, arcY: -0.014 }),
  Object.freeze({ t: 1.38, px: -0.088, py: 0.012, pz: 0.026, rx: 6.5, ry: 14.5, rz: -24.0, arcY: 0.014 }),
  Object.freeze({
    t: 1.62,
    px: -0.076,
    py: 0.026,
    pz: 0.034,
    rx: 10.5,
    ry: 17.0,
    rz: -28.5,
    arcY: 0.012,
    arcX: -0.01,
  }),
  Object.freeze({ t: 1.94, px: -0.056, py: 0.004, pz: 0.014, rx: 2.5, ry: 9.0, rz: -15.0, arcY: -0.01 }),
  Object.freeze({ t: 2.26, px: 0.006, py: 0.006, pz: -0.003, rx: 1.4, ry: -1.2, rz: 1.8, arcY: 0.012 }),
  Object.freeze({ t: 2.433, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }),
]);

const RELOAD_TAC_TRACK = Object.freeze([
  Object.freeze({ t: 0.0, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }),
  Object.freeze({ t: 0.2, px: -0.042, py: 0.018, pz: 0.012, rx: 3.5, ry: 6.0, rz: -10.0, arcY: 0.01 }),
  Object.freeze({
    t: 0.54,
    px: -0.094,
    py: 0.014,
    pz: 0.026,
    rx: 6.0,
    ry: 12.5,
    rz: -23.5,
    arcY: 0.014,
    arcX: -0.01,
  }),
  Object.freeze({ t: 0.84, px: -0.088, py: -0.006, pz: 0.022, rx: 1.5, ry: 10.5, rz: -20.0, arcY: -0.008 }),
  Object.freeze({ t: 1.07, px: -0.082, py: -0.02, pz: 0.018, rx: -4.0, ry: 9.0, rz: -17.0, arcY: -0.012 }),
  Object.freeze({ t: 1.42, px: 0.005, py: 0.006, pz: -0.002, rx: 1.3, ry: -1.0, rz: 1.6, arcY: 0.012 }),
  Object.freeze({ t: 1.6, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }),
]);

// 7.2 s procedural weapon inspect loop matching the reference handling beats
// (anticipation -> clockwise roll to show side -> pull center & nose left -> swing right with
// sight/scope high -> low-left presentation -> eased overshoot & settle back to rest).
const INSPECT_TRACK = Object.freeze([
  Object.freeze({ t: 0.0, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }),
  Object.freeze({ t: 0.55, px: 0.012, py: -0.01, pz: 0.006, rx: -2.5, ry: -2.0, rz: 3.5, arcY: -0.006 }),
  Object.freeze({
    t: 1.6,
    px: -0.092,
    py: 0.03,
    pz: 0.048,
    rx: 8.0,
    ry: 16.0,
    rz: -25.0,
    arcY: 0.022,
    arcX: -0.014,
  }),
  Object.freeze({ t: 2.55, px: -0.142, py: 0.018, pz: 0.066, rx: 5.5, ry: 31.0, rz: -22.0, arcY: 0.01 }),
  Object.freeze({ t: 3.3, px: -0.136, py: 0.012, pz: 0.062, rx: 4.0, ry: 28.5, rz: -20.0, arcY: -0.006 }),
  Object.freeze({
    t: 4.55,
    px: -0.028,
    py: 0.046,
    pz: 0.028,
    rx: 19.5,
    ry: 7.0,
    rz: 14.0,
    arcY: 0.024,
    arcX: 0.014,
  }),
  Object.freeze({ t: 5.75, px: -0.086, py: -0.006, pz: 0.04, rx: -6.5, ry: 21.0, rz: -15.5, arcY: -0.014 }),
  Object.freeze({ t: 6.75, px: 0.008, py: 0.008, pz: -0.004, rx: 1.8, ry: -1.5, rz: 2.2, arcY: 0.014 }),
  Object.freeze({ t: INSPECT_DURATION_S, px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 }),
]);

/**
 * Evaluates a keyframed handling track at `time` into `out` (radians for rx/ry/rz).
 * Uses smooth cubic easing plus quadratic arc bulge so every beat sweeps through an arc.
 */
function sampleHandlingTrack(track, time, out) {
  const count = track.length;
  if (count === 0) {
    out.px = 0;
    out.py = 0;
    out.pz = 0;
    out.rx = 0;
    out.ry = 0;
    out.rz = 0;
    return out;
  }
  if (time <= track[0].t) {
    const k = track[0];
    out.px = k.px;
    out.py = k.py;
    out.pz = k.pz;
    out.rx = k.rx * DEG2RAD;
    out.ry = k.ry * DEG2RAD;
    out.rz = k.rz * DEG2RAD;
    return out;
  }
  const last = track[count - 1];
  if (time >= last.t) {
    out.px = last.px;
    out.py = last.py;
    out.pz = last.pz;
    out.rx = last.rx * DEG2RAD;
    out.ry = last.ry * DEG2RAD;
    out.rz = last.rz * DEG2RAD;
    return out;
  }

  let idx = 0;
  for (let i = 0; i < count - 1; i++) {
    if (time <= track[i + 1].t) {
      idx = i;
      break;
    }
  }

  const a = track[idx];
  const b = track[idx + 1];
  const span = Math.max(1e-5, b.t - a.t);
  const u = clamp((time - a.t) / span, 0, 1);
  const s = easeInOutCubic(u);
  const arc = 4 * s * (1 - s);

  out.px = lerp(a.px, b.px, s) + arc * (b.arcX || 0);
  out.py = lerp(a.py, b.py, s) + arc * (b.arcY || 0);
  out.pz = lerp(a.pz, b.pz, s);
  out.rx = lerp(a.rx, b.rx, s) * DEG2RAD;
  out.ry = lerp(a.ry, b.ry, s) * DEG2RAD;
  out.rz = lerp(a.rz, b.rz, s) * DEG2RAD;
  return out;
}

export const VM_CLIPS_FPS = 30;

/**
 * Authored subclip frame ranges verified against `allanims` (234 frames @ 30 fps)
 * in `public/assets/models/fps_animated_smg.glb` (PLAN.md section 3).
 * Every clip starts and ends on exact neutral hold (except holster <-> draw handoff at f140).
 */
export const VM_CLIP_DEFS = Object.freeze({
  fire: { start: 0, end: 6, loop: false },
  reload_empty: { start: 8, end: 81, loop: false },
  reload_tac: { start: 81, end: 129, loop: false },
  holster: { start: 130, end: 140, loop: false },
  draw: { start: 140, end: 176, loop: false },
  idle: { start: 186, end: 214, loop: true },
  melee: { start: 215, end: 234, loop: false },
});

/**
 * Clip-time reload beats driven directly from AnimationAction.time (PLAN.md section 3).
 * `commit: true` marks the exact beat where the fresh magazine commits to weapon ammo.
 */
export const RELOAD_BEATS = Object.freeze({
  reload_tac: Object.freeze([
    { time: 0.4, event: 'mag_release', commit: false },
    { time: 0.55, event: 'mag_out', commit: false },
    { time: 1.07, event: 'mag_in', commit: true },
  ]),
  reload_empty: Object.freeze([
    { time: 0.55, event: 'mag_out', commit: false },
    { time: 1.07, event: 'mag_in', commit: false },
    { time: 1.57, event: 'bolt_pull', commit: false },
    { time: 1.93, event: 'bolt_release', commit: true },
  ]),
});

/**
 * Viewmodel camera vertical FOV (degrees) blended smoothly between hip and ADS.
 * Keeping hip and ADS at the same 68 deg FOV eliminates perspective warp across the
 * hip-to-ADS blend while framing the Sexton-45 compactly in both stances.
 */
export const VM_FOV = Object.freeze({
  hip: 68,
  ads: 68,
  // The pistol is small and held far out, so its sights zoom the viewmodel (not the world).
  pistolAds: 24,
});

/**
 * Framing poses in vmCamera space (near 0.02, far 4.0).
 * Applied strictly to parent transform nodes above the GLB root; bones are never hand-posed.
 *
 * Model orientation: scale 0.01 (cm -> m), rotated Math.PI around Y so muzzle aims down -Z.
 * In scaled rotated model space at neutral idle:
 *   - Rear sight U-notch:         (0, +0.196..+0.211, -0.068)
 *   - Front sight post tip:       (0, +0.2099, -0.434)
 *   - Muzzle tip:                 (0, +0.137, -0.494)
 */
export const VM_POSES = {
  // Modern AAA hip-fire framing (lower-right third): weapon pushed forward and lower right,
  // muzzle angled slightly inward toward screen center, both full gloved hands clearly visible,
  // forearms/sleeves exiting cleanly off the bottom edge, folding stock tucked off bottom-right.
  hip: {
    pos: new THREE.Vector3(0.295, -0.292, -0.44),
    rot: new THREE.Euler(0.025, 0.125, -0.055, 'YXZ'),
  },
  // Clean modern iron-sight ADS: rear sight held a short distance in front of the eye,
  // front sight post tip aligned dead-center on screen center inside the rear U-notch,
  // with the narrow receiver centered below and open peripheral world visibility around it.
  ads: {
    pos: new THREE.Vector3(0.0, -0.2096, -0.155),
    rot: new THREE.Euler(0.0, 0.0, 0.0, 'YXZ'),
  },
  // Diagonal carry across the chest, layered on top of the hip pose (see feelConfig.js).
  sprintOffset: {
    pos: new THREE.Vector3(...FEEL.sprint.pos),
    rot: new THREE.Euler(...FEEL.sprint.rot, 'YXZ'),
  },
  pistolSprintOffset: {
    pos: new THREE.Vector3(...FEEL.sprint.pistol.pos),
    rot: new THREE.Euler(...FEEL.sprint.pistol.rot, 'YXZ'),
  },
};

// Dedicated 3-point viewmodel lighting presets tinted subtly per timeline
// so the Sexton-45 and Vaughn's gloved hands remain crisp and readable in both THEN and NOW.
const VM_LIGHT_PRESETS = Object.freeze({
  0: {
    // THEN (2411): warm sunlit autumn key, crisp sky rim, balanced fill.
    keyColor: '#ffecd0',
    keyIntensity: 2.65,
    keyPos: [1.4, 2.2, 1.3],
    rimColor: '#c4e4ff',
    rimIntensity: 1.9,
    rimPos: [-1.8, 1.3, -1.6],
    fillSky: '#a8cef0',
    fillGround: '#594b38',
    fillIntensity: 0.82,
    envIntensity: 1.02,
  },
  1: {
    // NOW (2650): razor-cold overhead Authority key vs molten sodium rim light for gritty sci-fi contrast.
    keyColor: '#bce0ff',
    keyIntensity: 2.55,
    keyPos: [1.2, 2.5, 1.1],
    rimColor: '#ff9a3c',
    rimIntensity: 2.45,
    rimPos: [-1.9, 1.15, -1.45],
    fillSky: '#6888a8',
    fillGround: '#1a232e',
    fillIntensity: 0.62,
    envIntensity: 1.05,
  },
});

/**
 * Extracts a pop-free subclip from `sourceClip` over `[startFrame, endFrame]` at `fps`.
 * Unlike stock `AnimationUtils.subclip` (which can drop Float32 boundary frames by ~1e-7 s
 * and omit tracks that hold a constant pose across the slice), this samples exact
 * interpolated boundary values for every track in `sourceClip`, ensuring 0.000 pose pop
 * at clip boundaries and seamless looping.
 */
function extractPopFreeSubclip(sourceClip, name, startFrame, endFrame, fps = VM_CLIPS_FPS) {
  const startTime = startFrame / fps;
  const endTime = endFrame / fps;
  const duration = Math.max(0, endTime - startTime);
  const eps = 1e-4;

  const outTracks = [];

  for (const track of sourceClip.tracks) {
    const valueSize = track.getValueSize();
    const interpolant = track.createInterpolant();
    const isQuat = track instanceof THREE.QuaternionKeyframeTrack;

    const times = [];
    const values = [];

    const pushSample = (localTime, sampleArr) => {
      times.push(localTime);
      if (isQuat && valueSize === 4) {
        const len = Math.hypot(sampleArr[0], sampleArr[1], sampleArr[2], sampleArr[3]) || 1;
        values.push(
          sampleArr[0] / len,
          sampleArr[1] / len,
          sampleArr[2] / len,
          sampleArr[3] / len
        );
      } else {
        for (let c = 0; c < valueSize; c++) {
          values.push(sampleArr[c]);
        }
      }
    };

    // Exact start boundary sample at t = 0.
    const startSample = Array.from(interpolant.evaluate(startTime));
    pushSample(0, startSample);

    // Interior keyframes strictly within (startTime, endTime).
    const srcTimes = track.times;
    const srcVals = track.values;
    for (let i = 0; i < srcTimes.length; i++) {
      const t = srcTimes[i];
      if (t > startTime + eps && t < endTime - eps) {
        times.push(t - startTime);
        const base = i * valueSize;
        for (let c = 0; c < valueSize; c++) {
          values.push(srcVals[base + c]);
        }
      }
    }

    // Exact end boundary sample at t = duration.
    const endSample = Array.from(interpolant.evaluate(endTime));
    pushSample(duration, endSample);

    const TrackCtor = track.constructor;
    const clonedTrack = new TrackCtor(track.name, times, values);
    outTracks.push(clonedTrack);
  }

  return new THREE.AnimationClip(name, duration, outTracks);
}

/**
 * Configures authored PBR textures and material properties on the loaded GLB
 * without replacing the artist's authored maps.
 */
function polishViewmodelMaterials(root, renderer) {
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const materialReport = [];

  root.traverse((obj) => {
    if (!obj.isMesh) return;

    // Skinned arms deform well outside bind-pose bounds during reload/melee; never frustum-cull.
    obj.frustumCulled = false;
    obj.castShadow = false;
    obj.receiveShadow = false;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;

      const isGun = mat.name === 'smg45';
      const isArms = mat.name === 'arms';

      if (mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
        mat.map.anisotropy = maxAniso;
        mat.map.needsUpdate = true;
      }

      const linearMaps = [mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.aoMap];
      for (const tex of linearMaps) {
        if (!tex) continue;
        tex.colorSpace = THREE.NoColorSpace;
        tex.anisotropy = maxAniso;
        tex.needsUpdate = true;
      }

      if (mat.normalMap) {
        mat.normalMapType = THREE.TangentSpaceNormalMap;
        mat.normalScale.set(isGun ? 1.14 : 1.08, isGun ? 1.14 : 1.08);
      }

      // Preserve double-sided only where needed (gun interiors/sights are authored double-sided).
      if (isGun) {
        mat.side = THREE.DoubleSide;
        mat.envMapIntensity = 1.54;
        mat.aoMapIntensity = 0.92;
      } else if (isArms) {
        mat.side = THREE.FrontSide;
        mat.envMapIntensity = 0.86;
        mat.aoMapIntensity = 0.88;
      } else {
        mat.envMapIntensity = 1.12;
      }

      mat.needsUpdate = true;

      if (!materialReport.some((m) => m.name === mat.name)) {
        materialReport.push({
          name: mat.name,
          side: mat.side === THREE.DoubleSide ? 'double' : 'front',
          hasMap: Boolean(mat.map),
          hasNormal: Boolean(mat.normalMap),
          hasRoughness: Boolean(mat.roughnessMap),
          hasMetalness: Boolean(mat.metalnessMap),
          hasAo: Boolean(mat.aoMap),
          envMapIntensity: mat.envMapIntensity,
        });
      }
    }
  });

  return materialReport;
}

/**
 * Creates the dedicated 3-point viewmodel lighting rig inside `vmScene`.
 */
function createViewmodelLights(vmScene) {
  const group = new THREE.Group();
  group.name = 'vm-lighting-rig';

  const keyLight = new THREE.DirectionalLight('#ffecd0', 2.35);
  keyLight.name = 'vm-key-light';
  keyLight.position.set(1.4, 2.2, 1.3);
  group.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#cfe6ff', 1.55);
  rimLight.name = 'vm-rim-light';
  rimLight.position.set(-1.8, 1.3, -1.6);
  group.add(rimLight);

  const fillLight = new THREE.HemisphereLight('#b7d6f2', '#594e3c', 0.95);
  fillLight.name = 'vm-fill-light';
  group.add(fillLight);

  vmScene.add(group);

  // The gun has lights of its own, so a dark room has to be told to it (level 5's blackout, render/recoveryLights.js),
  // and so does the flash of a shot: in the dark for every gun, and always for the Kestrel's open arc.
  let shown = VM_LIGHT_PRESETS[0];
  let flare = 0;
  let flareGain = 0;
  let resting = true;
  const flareColor = new THREE.Color('#ffbe86');
  const _rimHome = new THREE.Color();

  return {
    group,
    keyLight,
    rimLight,
    fillLight,
    flash(arc) {
      flare = 1;
      flareGain = arc ? 1 : 0;
    },
    /** A light that stays: the Cinder-8's beam. Call it every frame it burns. */
    hold(level) {
      flare = Math.max(flare, level);
      flareGain = 1;
    },
    /** Intensities and one colour only, and nothing at all while the lamps are on and no arc is burning. */
    update(dt) {
      const dark = blackoutLevel.value;
      const gain = Math.max(flareGain, dark) * blackoutLevel.flash;
      const f = flare * flare * gain;
      flare = Math.max(0, flare - dt * 11);
      if (dark === 0 && f < 1e-4) {
        if (!resting) this.applyPreset();
        return;
      }
      resting = false;
      keyLight.intensity = shown.keyIntensity * (1 - 0.86 * dark) + 1.5 * f * dark;
      fillLight.intensity = shown.fillIntensity * (1 - 0.62 * dark);
      vmScene.environmentIntensity = shown.envIntensity * (1 - 0.7 * dark);
      rimLight.color.copy(_rimHome.set(shown.rimColor)).lerp(flareColor, Math.min(1, f * 1.5));
      rimLight.intensity = shown.rimIntensity * (1 - 0.62 * dark) + 3.2 * f;
    },
    applyPreset() {
      resting = true;
      keyLight.intensity = shown.keyIntensity;
      fillLight.intensity = shown.fillIntensity;
      vmScene.environmentIntensity = shown.envIntensity;
      rimLight.color.set(shown.rimColor);
      rimLight.intensity = shown.rimIntensity;
    },
    applyTimeline(timeline) {
      const preset = VM_LIGHT_PRESETS[timeline === 1 || timeline === 'NOW' ? 1 : 0];
      keyLight.color.set(preset.keyColor);
      keyLight.intensity = preset.keyIntensity;
      keyLight.position.set(preset.keyPos[0], preset.keyPos[1], preset.keyPos[2]);

      rimLight.color.set(preset.rimColor);
      rimLight.intensity = preset.rimIntensity;
      rimLight.position.set(preset.rimPos[0], preset.rimPos[1], preset.rimPos[2]);

      fillLight.color.set(preset.fillSky);
      fillLight.groundColor.set(preset.fillGround);
      fillLight.intensity = preset.fillIntensity;

      vmScene.environmentIntensity = preset.envIntensity;
      shown = preset;
      resting = true;
    },
  };
}

/**
 * Loads the authored arms + Sexton-45 GLB, splits `allanims` into pop-free subclips,
 * sets up the dedicated 3-point viewmodel lighting, parent procedural motion rig,
 * clip-time-driven reload beats, sprint-cancel crossfading, and debug inspection hooks.
 */
export async function createViewmodel({ vmScene, vmCamera, renderer, initialTimeline = 0, quality = 'High' }) {
  const vmLights = createViewmodelLights(vmScene);
  vmLights.applyTimeline(initialTimeline);

  // Strict parent procedural rig hierarchy (PLAN.md section 3 + U12 handling layer):
  // vmAnchor -> adsOffset -> sprintPose -> handlingPose -> swayBob -> feelPose -> recoilShiftKick -> modelRoot
  // Authored GLB clips remain the base; procedural handling layers smoothly on top.
  const vmAnchor = new THREE.Group();
  vmAnchor.name = 'vmAnchor';

  const adsOffset = new THREE.Group();
  adsOffset.name = 'adsOffset';
  adsOffset.rotation.order = 'YXZ';

  const sprintPose = new THREE.Group();
  sprintPose.name = 'sprintPose';
  sprintPose.rotation.order = 'YXZ';

  const handlingPose = new THREE.Group();
  handlingPose.name = 'handlingPose';
  handlingPose.rotation.order = 'YXZ';

  const swayBob = new THREE.Group();
  swayBob.name = 'swayBob';
  swayBob.rotation.order = 'YXZ';

  const feelPose = new THREE.Group();
  feelPose.name = 'feelPose';
  feelPose.rotation.order = 'YXZ';

  const recoilShiftKick = new THREE.Group();
  recoilShiftKick.name = 'recoilShiftKick';
  recoilShiftKick.rotation.order = 'YXZ';

  const modelRoot = new THREE.Group();
  modelRoot.name = 'vmModelRoot';
  modelRoot.scale.setScalar(0.01); // Exported in cm -> meters
  modelRoot.rotation.y = Math.PI; // +Z muzzle -> -Z down vmCamera view axis

  vmAnchor.add(adsOffset);
  adsOffset.add(sprintPose);
  sprintPose.add(handlingPose);
  handlingPose.add(swayBob);
  swayBob.add(feelPose);
  feelPose.add(recoilShiftKick);
  recoilShiftKick.add(modelRoot);
  vmScene.add(vmAnchor);

  // Load authored GLB asset (meshopt-compressed with WebP textures).
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(assetUrl('assets/models/fps_animated_smg.glb'));
  const assetRoot = gltf.scene;
  assetRoot.name = 'fps_animated_smg';
  modelRoot.add(assetRoot);

  // Original gloved hands and sleeves replace the authored arm mesh; gun, skeleton and clips stay.
  const armSkin = createArmSkin({ assetRoot, loader, renderer, url: assetUrl });
  await armSkin.setQuality(quality);

  const materials = polishViewmodelMaterials(assetRoot, renderer);

  // Index named bones and weapon nodes for U6 (Escapement) and U7 (muzzle/eject FX).
  const nodesByName = new Map();
  assetRoot.traverse((obj) => {
    if (obj.name && !nodesByName.has(obj.name)) {
      nodesByName.set(obj.name, obj);
    }
  });

  // Attach measured weapon FX anchors in weapon local space (cm).
  const baseNode = nodesByName.get('base') || nodesByName.get('smg45') || modelRoot;
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.name = 'vm-muzzle-anchor';
  muzzleAnchor.position.set(0, 7.88, 40.6);
  baseNode.add(muzzleAnchor);

  const ejectAnchor = new THREE.Object3D();
  ejectAnchor.name = 'vm-eject-anchor';
  ejectAnchor.position.set(-2.2, 8.31, 13.76);
  baseNode.add(ejectAnchor);
  const muzzleHome = muzzleAnchor.position.clone();
  const ejectHome = ejectAnchor.position.clone();

  // Left-arm bones for subtle 100 ms follow-lag additive offsets (restored from mixer pose every frame).
  const leftArmBone = nodesByName.get('L_arm_01') || null;
  const leftElbowBone = nodesByName.get('L_elbow_02') || null;
  const leftWristBone = nodesByName.get('L_wrist_03') || null;
  const leftArmBaseQuat = new THREE.Quaternion();
  const leftElbowBaseQuat = new THREE.Quaternion();
  const leftWristBaseQuat = new THREE.Quaternion();
  let leftBaseQuatsCaptured = false;
  const _additiveEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const _additiveQuat = new THREE.Quaternion();
  let leftArmAdditiveDeg = 0;

  // Mount LONGCASE ESC-2 Escapement directly onto L_wrist_03 (PLAN.md section 4).
  const wristBone = leftWristBone;
  if (!wristBone) {
    throw new Error('Viewmodel GLB is missing left wrist bone `L_wrist_03`.');
  }
  const escapement = createEscapement({
    wristBone,
    renderer,
    initialTimeline,
  });
  const tetherRig = createTetherRig();
  wristBone.add(tetherRig.group);
  let wristDevice = 'escapement';
  let activeTimeline = initialTimeline === 1 || initialTimeline === 'NOW' ? 1 : 0;
  const inspectState = {
    enabled: false,
    options: {},
    lastCamera: null,
  };

  // Extract all 7 subclips from `allanims` with pop-free boundary sampling.
  const sourceClip =
    gltf.animations.find((c) => c.name === 'allanims') || gltf.animations[0];
  if (!sourceClip) {
    throw new Error('Viewmodel GLB is missing animation clip `allanims`.');
  }

  // The Verger-9 sits beside the SMG and poses both arms itself while it is out. Record the open
  // hand before any clip runs.
  const smgNode = nodesByName.get('smg45');
  const armBones = [];
  for (const name of ['L_arm_01', 'R_arm_024']) nodesByName.get(name)?.traverse((o) => armBones.push(o));
  const bindPose = new Map(armBones.map((bone) => [bone.name, bone.quaternion.clone()]));
  const pistol = await createPistol({
    parent: smgNode.parent,
    bones: armBones,
    bindPose,
    loader,
    renderer,
    url: assetUrl,
  });
  const longGuns = createLongGuns({ parent: smgNode.parent, bones: armBones, bindPose });
  // Guns posed by code rather than by the SMG's authored clips (the rail rifle and the Kestrel-9 borrow those, see below). They share one interface.
  const rigs = { pistol, ...longGuns.rigs };
  let weaponId = 'smg';
  let rig = null; // the drawn gun's entry in `rigs`, or null for the SMG, the rail rifle and the Kestrel-9
  let slideLocked = false;
  const rigClock = { name: 'idle', time: 0, timeScale: 1 };

  // The rail rifle and the Kestrel-9 hang on the SMG's nodes and use its clips, so the hands need nothing of
  // their own. They go on before the magazine swap clones the clip node: their dropped cells are part of that clone.
  const smgMeshes = [];
  smgNode.traverse((o) => o.isMesh && smgMeshes.push(o));
  const smgNodes = { baseNode, clipNode: nodesByName.get('clip'), boltNode: nodesByName.get('bolt') };
  const rail = createRailRifle(smgNodes);
  const arc = createArcCarbine(smgNodes);
  const nodeGuns = { rail, arc }; // and the Breach-40 and the Cinder-8, while the levels that carry them are loaded
  let launcherLoading = null;
  let launcherAnchors = null;
  let lanceLoading = null;
  let lanceAnchors = null;
  let droppedMag = null;
  /** Swaps the metal round the SMG's skeleton: the SMG's own parts, or those of the gun `id` that borrows it. */
  function dressSmgNode(id, all = false) {
    const own = nodeGuns[id] ? id : 'smg';
    droppedMag ??= vmAnchor.getObjectByName('vm-smg-mag-drop') ?? null;
    for (const m of smgMeshes) m.visible = all || own === 'smg';
    for (const [gunId, gun] of Object.entries(nodeGuns)) gun.setVisible(all || gunId === own);
    droppedMag?.traverse((o) => {
      const owner = /^vm-(rail|arc|launcher|lance|provost|tandem|palisade|beacon)-/.exec(o.name)?.[1] ?? 'smg';
      if (o.isMesh || owner !== 'smg') o.visible = owner === own;
    });
  }

  const mixer = new THREE.AnimationMixer(assetRoot);

  // The mixer only rewrites a bone when its animated value changes, so anything posed on top of it
  // has to be undone before the next update.
  const mixerPose = armBones.map((bone) => ({ bone, quat: bone.quaternion.clone() }));
  function restoreMixerPose() {
    for (const entry of mixerPose) entry.bone.quaternion.copy(entry.quat);
  }
  function stepMixer(dt) {
    restoreMixerPose();
    mixer.update(dt);
    for (const entry of mixerPose) entry.quat.copy(entry.bone.quaternion);
  }

  const clips = {};
  const actions = {};

  for (const [name, def] of Object.entries(VM_CLIP_DEFS)) {
    const clip = extractPopFreeSubclip(sourceClip, name, def.start, def.end, VM_CLIPS_FPS);
    clips[name] = clip;
    const action = mixer.clipAction(clip);
    action.setLoop(def.loop ? THREE.LoopRepeat : THREE.LoopOnce, def.loop ? Infinity : 1);
    action.clampWhenFinished = name === 'holster';
    actions[name] = action;
  }

  // The old SMG magazine drops free instead of leaving in the hand.
  const smgMagSwap = createSmgMagSwap({
    clipNode: nodesByName.get('clip') || null,
    anchor: vmAnchor,
    clips: { reload_tac: clips.reload_tac, reload_empty: clips.reload_empty },
  });
  function updateMagSwap(dt) {
    const reloading = !rig && reloadState.active && currentClipName === reloadState.type;
    smgMagSwap.update(currentClipName, currentAction ? currentAction.time : 0, reloading, dt);
  }

  // Event listeners for reload beats and reload lifecycle (consumed by U7 weapon/audio).
  const beatListeners = new Set();
  const reloadListeners = new Set();

  function emitBeat(payload) {
    for (const cb of beatListeners) cb(payload);
  }

  function emitReloadEvent(payload) {
    for (const cb of reloadListeners) cb(payload);
  }

  // Animation state
  let currentClipName = 'idle';
  let currentAction = actions.idle;
  let frozen = false;
  let poseOverride = null; // null | 'idle' | 'ads' | 'sprint'

  // Reload state driven directly by AnimationAction.time
  const reloadState = {
    active: false,
    type: null, // 'reload_tac' | 'reload_empty'
    committed: false,
    firedBeatIndices: new Set(),
    lastCancelResult: null,
  };

  function resetReloadState() {
    reloadState.active = false;
    reloadState.type = null;
    reloadState.committed = false;
    reloadState.firedBeatIndices.clear();
  }

  function captureLeftArmBaseQuats() {
    if (leftArmBone) leftArmBaseQuat.copy(leftArmBone.quaternion);
    if (leftElbowBone) leftElbowBaseQuat.copy(leftElbowBone.quaternion);
    if (leftWristBone) leftWristBaseQuat.copy(leftWristBone.quaternion);
    leftBaseQuatsCaptured = true;
  }

  function restoreLeftArmBaseQuats() {
    if (!leftBaseQuatsCaptured) return;
    if (leftArmBone) leftArmBone.quaternion.copy(leftArmBaseQuat);
    if (leftElbowBone) leftElbowBone.quaternion.copy(leftElbowBaseQuat);
    if (leftWristBone) leftWristBone.quaternion.copy(leftWristBaseQuat);
  }

  // Reload and inspect procedural handling state (layered on top of authored GLB clips).
  const handlingSprings = {
    px: new SecondOrderSpring({ omega: 17, zeta: 0.72 }),
    py: new SecondOrderSpring({ omega: 18, zeta: 0.7 }),
    pz: new SecondOrderSpring({ omega: 17, zeta: 0.74 }),
    rx: new SecondOrderSpring({ omega: 18, zeta: 0.7 }),
    ry: new SecondOrderSpring({ omega: 17, zeta: 0.72 }),
    rz: new SecondOrderSpring({ omega: 18, zeta: 0.72 }),
  };

  const handlingTarget = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 };
  const handlingCurrent = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 };
  const handlingDelayed = { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 };

  // Circular history buffer for exact 100 ms left-arm follow-lag (zero per-frame allocations).
  const LAG_HISTORY_SIZE = 32;
  const lagHistory = Array.from({ length: LAG_HISTORY_SIZE }, () => ({
    t: 0,
    px: 0,
    py: 0,
    pz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
  }));
  let lagHistoryHead = 0;
  let lagHistoryCount = 0;
  let handlingClock = 0;

  function resetLagHistory(pose = handlingCurrent) {
    lagHistoryHead = 0;
    lagHistoryCount = 1;
    const slot = lagHistory[0];
    slot.t = handlingClock;
    slot.px = pose.px;
    slot.py = pose.py;
    slot.pz = pose.pz;
    slot.rx = pose.rx;
    slot.ry = pose.ry;
    slot.rz = pose.rz;
  }

  function pushLagHistory(pose) {
    lagHistoryHead = (lagHistoryHead + 1) % LAG_HISTORY_SIZE;
    if (lagHistoryCount < LAG_HISTORY_SIZE) {
      lagHistoryCount += 1;
    }
    const slot = lagHistory[lagHistoryHead];
    slot.t = handlingClock;
    slot.px = pose.px;
    slot.py = pose.py;
    slot.pz = pose.pz;
    slot.rx = pose.rx;
    slot.ry = pose.ry;
    slot.rz = pose.rz;
  }

  function sampleLagHistory(delaySeconds, out) {
    if (lagHistoryCount === 0) {
      out.px = 0;
      out.py = 0;
      out.pz = 0;
      out.rx = 0;
      out.ry = 0;
      out.rz = 0;
      return out;
    }
    const targetTime = handlingClock - delaySeconds;
    const oldestIdx = (lagHistoryHead - lagHistoryCount + 1 + LAG_HISTORY_SIZE) % LAG_HISTORY_SIZE;
    const oldest = lagHistory[oldestIdx];
    if (targetTime <= oldest.t || lagHistoryCount === 1) {
      out.px = oldest.px;
      out.py = oldest.py;
      out.pz = oldest.pz;
      out.rx = oldest.rx;
      out.ry = oldest.ry;
      out.rz = oldest.rz;
      return out;
    }

    // Walk backward from newest to oldest to bracket targetTime.
    let newerIdx = lagHistoryHead;
    for (let step = 1; step < lagHistoryCount; step++) {
      const olderIdx = (lagHistoryHead - step + LAG_HISTORY_SIZE) % LAG_HISTORY_SIZE;
      const older = lagHistory[olderIdx];
      const newer = lagHistory[newerIdx];
      if (older.t <= targetTime) {
        const span = Math.max(1e-5, newer.t - older.t);
        const alpha = clamp((targetTime - older.t) / span, 0, 1);
        out.px = lerp(older.px, newer.px, alpha);
        out.py = lerp(older.py, newer.py, alpha);
        out.pz = lerp(older.pz, newer.pz, alpha);
        out.rx = lerp(older.rx, newer.rx, alpha);
        out.ry = lerp(older.ry, newer.ry, alpha);
        out.rz = lerp(older.rz, newer.rz, alpha);
        return out;
      }
      newerIdx = olderIdx;
    }

    out.px = oldest.px;
    out.py = oldest.py;
    out.pz = oldest.pz;
    out.rx = oldest.rx;
    out.ry = oldest.ry;
    out.rz = oldest.rz;
    return out;
  }

  // Smooth cancel return blend (0.12 s for cancelled reloads, 0.08 s for cancelled inspect).
  const cancelBlend = {
    active: false,
    reason: null,
    elapsed: 0,
    duration: RELOAD_CANCEL_BLEND_S,
    start: { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 },
  };

  function beginCancelBlend(durationSeconds, reason = null) {
    const mag =
      Math.abs(handlingCurrent.px) +
      Math.abs(handlingCurrent.py) +
      Math.abs(handlingCurrent.pz) +
      Math.abs(handlingCurrent.rx) +
      Math.abs(handlingCurrent.ry) +
      Math.abs(handlingCurrent.rz);
    if (mag < 1e-4) {
      cancelBlend.active = false;
      cancelBlend.elapsed = 0;
      return;
    }
    cancelBlend.active = true;
    cancelBlend.reason = reason;
    cancelBlend.elapsed = 0;
    cancelBlend.duration = Math.max(0.04, durationSeconds);
    cancelBlend.start.px = handlingCurrent.px;
    cancelBlend.start.py = handlingCurrent.py;
    cancelBlend.start.pz = handlingCurrent.pz;
    cancelBlend.start.rx = handlingCurrent.rx;
    cancelBlend.start.ry = handlingCurrent.ry;
    cancelBlend.start.rz = handlingCurrent.rz;
  }

  function resetHandlingState() {
    handlingSprings.px.reset(0);
    handlingSprings.py.reset(0);
    handlingSprings.pz.reset(0);
    handlingSprings.rx.reset(0);
    handlingSprings.ry.reset(0);
    handlingSprings.rz.reset(0);
    handlingTarget.px = 0;
    handlingTarget.py = 0;
    handlingTarget.pz = 0;
    handlingTarget.rx = 0;
    handlingTarget.ry = 0;
    handlingTarget.rz = 0;
    handlingCurrent.px = 0;
    handlingCurrent.py = 0;
    handlingCurrent.pz = 0;
    handlingCurrent.rx = 0;
    handlingCurrent.ry = 0;
    handlingCurrent.rz = 0;
    handlingDelayed.px = 0;
    handlingDelayed.py = 0;
    handlingDelayed.pz = 0;
    handlingDelayed.rx = 0;
    handlingDelayed.ry = 0;
    handlingDelayed.rz = 0;
    cancelBlend.active = false;
    cancelBlend.elapsed = 0;
    leftArmAdditiveDeg = 0;
    resetLagHistory(handlingCurrent);
  }

  // Weapon inspect state (7.2 s procedural handling loop layered over idle).
  const weaponInspect = {
    active: false,
    elapsed: 0,
    duration: INSPECT_DURATION_S,
    lastCancelReason: null,
    lastCancelDuration: 0,
    viewTilt: 0, // camera pitch the pistol inspect asks for (view only)
    pendingKick: null,
    wasMoving: false,
  };

  // Continuous subtle breathing sway clock (idle feel tuned to reference).
  let breathTime = 0;

  /** The mag seat and bolt pull jolts live in the feel layer (`triggerReloadJolt`), not here. */
  function applyReloadBeatImpulse(eventName, clipName) {
    if (eventName === 'mag_release') {
      handlingSprings.rz.impulse(-0.24);
      handlingSprings.py.impulse(0.06);
    } else if (eventName === 'mag_out') {
      // Unload release lift & roll emphasis as magazine clears the well.
      handlingSprings.py.impulse(0.14);
      handlingSprings.rz.impulse(-0.34);
      handlingSprings.ry.impulse(0.22);
    } else if (eventName === 'bolt_release' && clipName === 'reload_empty') {
      // Snappy forward slap and counter-roll when releasing the bolt.
      handlingSprings.pz.impulse(-0.26);
      handlingSprings.py.impulse(-0.14);
      handlingSprings.rx.impulse(-0.62);
      handlingSprings.rz.impulse(1.15);
    }
  }

  function startInspect() {
    if (reloadState.active || frozen) {
      return { started: false, reason: reloadState.active ? 'reloading' : 'frozen' };
    }
    const busy = rig ? ['melee', 'holster', 'draw'] : ['melee', 'holster'];
    if (busy.includes(currentClipName)) {
      return { started: false, reason: 'busy' };
    }
    if (currentClipName !== 'idle') {
      transitionTo('idle', 0.1);
    }
    cancelBlend.active = false;
    weaponInspect.active = true;
    weaponInspect.elapsed = 0;
    weaponInspect.duration = weaponId === 'pistol' ? PISTOL_INSPECT_SECONDS : INSPECT_DURATION_S;
    weaponInspect.pendingKick = null;
    rig?.clearBlend();
    weaponInspect.lastCancelReason = null;
    weaponInspect.lastCancelDuration = 0;
    return { started: true, duration: weaponInspect.duration };
  }

  function cancelInspect(reason = 'input') {
    if (!weaponInspect.active) {
      return { cancelled: false, reason };
    }
    weaponInspect.active = false;
    weaponInspect.elapsed = 0;
    weaponInspect.lastCancelReason = reason;
    weaponInspect.lastCancelDuration = INSPECT_CANCEL_BLEND_S;
    beginCancelBlend(INSPECT_CANCEL_BLEND_S, `inspect_${reason}`);
    rig?.endInspect();
    weaponInspect.pendingKick = null;
    // A shot must leave from where the crosshair is drawn, so firing drops the tilt at once.
    if (reason === 'fire') weaponInspect.viewTilt = 0;
    return { cancelled: true, reason, blendSeconds: INSPECT_CANCEL_BLEND_S };
  }

  // Smoothly return to idle when non-looping clips finish.
  mixer.addEventListener('finished', (event) => {
    if (frozen) return;
    const finishedAction = event.action;
    // Ignore stale actions finishing while crossfading out (e.g. `fire` fading into `reload_empty`).
    if (finishedAction !== currentAction) return;
    const finishedName = finishedAction?.getClip?.().name;

    if (finishedName === 'reload_tac' || finishedName === 'reload_empty') {
      if (reloadState.active && reloadState.type === finishedName) {
        // Ensure any final beat fires even if finished landed on exact boundary.
        evaluateReloadBeats(finishedName, finishedAction.getClip().duration);
        const committed = reloadState.committed;
        resetReloadState();
        emitReloadEvent({ type: 'complete', clip: finishedName, committed });
      }
      transitionTo('idle', 0.12);
    } else if (finishedName === 'draw' || finishedName === 'fire' || finishedName === 'melee') {
      transitionTo('idle', 0.1);
    }
  });

  function evaluateReloadBeats(clipName, clipTime) {
    const beats = rig ? rig.clipBeats(clipName) : RELOAD_BEATS[clipName];
    if (!beats) return;
    for (let i = 0; i < beats.length; i++) {
      if (reloadState.firedBeatIndices.has(i)) continue;
      if (clipTime >= beats[i].time) {
        reloadState.firedBeatIndices.add(i);
        if (beats[i].commit) {
          reloadState.committed = true;
        }
        if (!frozen && !rig) {
          applyReloadBeatImpulse(beats[i].event, clipName);
        }
        emitBeat({
          clip: clipName,
          event: beats[i].event,
          time: beats[i].time,
          actionTime: Number(clipTime.toFixed(4)),
          commit: beats[i].commit,
        });
      }
    }
  }

  function transitionTo(name, fadeSeconds = 0.1, { timeScale = 1.0, startTime = 0 } = {}) {
    if (rig) {
      if (!rig.clipLength(name)) throw new Error(`Unknown ${weaponId} clip: ${name}`);
      const cutShort = /^(reload|melee)/.test(rigClock.name) && rigClock.time < rig.clipLength(rigClock.name) - 0.02;
      if (cutShort && !frozen) rig.beginBlend();
      rigClock.name = name;
      rigClock.time = clamp(startTime, 0, rig.clipLength(name));
      fireBeatsDone = 0;
      rigClock.timeScale = timeScale;
      currentClipName = name;
      currentAction = null;
      return null;
    }
    const nextAction = actions[name];
    if (!nextAction) {
      throw new Error(`Unknown viewmodel clip: ${name}`);
    }

    const prevAction = currentAction;
    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(timeScale);
    nextAction.setEffectiveWeight(1.0);
    nextAction.reset();
    if (startTime > 0) {
      nextAction.time = clamp(startTime, 0, nextAction.getClip().duration);
    }
    nextAction.play();

    if (prevAction && prevAction !== nextAction) {
      if (fadeSeconds > 0) {
        prevAction.crossFadeTo(nextAction, fadeSeconds, false);
      } else {
        prevAction.stop();
      }
    }

    currentClipName = name;
    currentAction = nextAction;
    return nextAction;
  }

  /** Beats of the firing clip (the shotgun's pump), reported like reload beats but never committing ammo. */
  let fireBeatsDone = 0;
  function evaluateFireBeats() {
    const beats = rig.clipBeats('fire');
    while (beats && fireBeatsDone < beats.length && rigClock.time >= beats[fireBeatsDone].time) {
      const beat = beats[fireBeatsDone++];
      emitBeat({ clip: 'fire', event: beat.event, time: beat.time, actionTime: rigClock.time, commit: false });
    }
  }

  /** Advances a procedural gun's clip, its beats and the return to idle. */
  function stepRigClip(dt) {
    rig.advance(dt);
    const duration = rig.clipLength(rigClock.name);
    rigClock.time += dt * rigClock.timeScale;
    if (rigClock.name === 'fire') evaluateFireBeats();
    if (reloadState.active && rigClock.name === reloadState.type) {
      evaluateReloadBeats(reloadState.type, Math.min(rigClock.time, duration));
    }
    if (rigClock.name === 'idle') {
      rigClock.time %= duration;
    } else if (rigClock.time >= duration) {
      rigClock.time = duration;
      if (rigClock.name === 'holster') return;
      if (reloadState.active && rigClock.name === reloadState.type) {
        const clip = reloadState.type;
        const committed = reloadState.committed;
        resetReloadState();
        emitReloadEvent({ type: 'complete', clip, committed });
      }
      transitionTo('idle');
    }
  }

  /** Shows the other gun. Call between `playHolster` and `playDraw`. */
  function setWeapon(id) {
    if (id == null) {
      weaponId = null;
      smgNode.visible = false;
      for (const gun of Object.values(nodeGuns)) gun.setVisible?.(false);
      if (rig) rig.group.visible = false;
      rig = null;
      return;
    }
    const next = rigs[id] || nodeGuns[id] ? id : 'smg';
    if (next === weaponId) return;
    if (weaponInspect.active) cancelInspect('switch');
    resetReloadState();
    frozen = false;
    const fromRig = Boolean(rig);
    if (rig) {
      rig.clearBlend();
      rig.restoreArms();
      rig.group.visible = false;
    } else {
      transitionTo('idle', 0);
      stepMixer(0);
    }
    weaponId = next;
    rig = rigs[next] ?? null;
    if (rig) {
      transitionTo('idle');
    } else if (fromRig) {
      restoreMixerPose();
      currentClipName = 'idle';
      currentAction = actions.idle;
    }
    smgNode.visible = !rig;
    if (rig) rig.group.visible = true;
    else dressSmgNode(next);
    for (const gun of Object.values(nodeGuns)) gun.reset();
    // The FX sprite and ejected brass follow these anchors to whichever gun is out.
    for (const [node, home, onRig] of [
      [muzzleAnchor, muzzleHome, rig?.muzzleAnchor],
      [ejectAnchor, ejectHome, rig?.ejectAnchor],
    ]) {
      (onRig ?? baseNode).add(node);
      if (rig) node.position.set(0, 0, 0);
      else node.position.copy(home);
    }
    if (next === 'rail') {
      muzzleAnchor.position.set(...RAIL_MUZZLE);
      ejectAnchor.position.set(...RAIL_EJECT);
    }
    if (next === 'arc') {
      muzzleAnchor.position.set(...ARC_MUZZLE);
      ejectAnchor.position.set(...ARC_EJECT);
    }
    if (next === 'launcher') {
      muzzleAnchor.position.set(...launcherAnchors.muzzle);
      ejectAnchor.position.set(...launcherAnchors.eject);
    }
    if (next === 'lance') {
      muzzleAnchor.position.set(...lanceAnchors.muzzle);
      ejectAnchor.position.set(...lanceAnchors.eject);
    }
    muzzleAnchor.scale.setScalar(MUZZLE_FLASH_SCALE[next] ?? 1);
  }

  const lateLoading = {};
  function loadWeapon(id) {
    if (id === 'launcher') return loadLauncher();
    if (id === 'lance') return loadLance();
    if (!['provost', 'tandem', 'palisade', 'beacon'].includes(id)) return Promise.resolve();
    const loaders = {
      provost: () => import('./weapons/provost.js'),
      tandem: () => import('./weapons/tandem.js'),
      palisade: () => import('./weapons/palisade.js'),
      beacon: () => import('./weapons/beacon.js'),
    };
    lateLoading[id] ??= loaders[id]().then((mod) => {
      if (!lateLoading[id]) return;
      const create = mod.createProvost || mod.createTandem || mod.createPalisade || mod.createBeacon;
      droppedMag ??= vmAnchor.getObjectByName('vm-smg-mag-drop') ?? null;
      nodeGuns[id] = create();
      vmAnchor.add(nodeGuns[id].group);
      nodeGuns[id].reset();
      if (!rig) dressSmgNode(weaponId);
    });
    return lateLoading[id];
  }

  function unloadWeapon(id) {
    if (id === 'launcher') return unloadLauncher();
    if (id === 'lance') return unloadLance();
    lateLoading[id] = null;
    if (!nodeGuns[id]) return;
    if (weaponId === id) setWeapon('smg');
    nodeGuns[id].dispose();
    nodeGuns[id].group.removeFromParent();
    delete nodeGuns[id];
  }

  /**
   * Brings the Breach-40 in (its own chunk) and hangs it on the SMG's nodes, hidden. Call it before shaders are warmed up.
   * Nothing of it exists before that, or after `unloadLauncher`.
   */
  function loadLauncher() {
    launcherLoading ??= import('./launcher.js').then(({ createLauncher, LAUNCHER_EJECT, LAUNCHER_MUZZLE, LAUNCHER_RELOAD_SECONDS }) => {
      if (!launcherLoading) return; // unloaded again while it was on its way
      droppedMag ??= vmAnchor.getObjectByName('vm-smg-mag-drop') ?? null;
      nodeGuns.launcher = createLauncher({ ...smgNodes, droppedMag });
      launcherAnchors = { muzzle: LAUNCHER_MUZZLE, eject: LAUNCHER_EJECT };
      NODE_GUN_RELOAD_SCALE.launcher = Object.fromEntries(Object.entries(LAUNCHER_RELOAD_SECONDS).map(([clip, s]) => [clip, clips[clip].duration / s]));
      nodeGuns.launcher.reset();
      if (!rig) dressSmgNode(weaponId);
    });
    return launcherLoading;
  }

  function unloadLauncher() {
    launcherLoading = null;
    if (!nodeGuns.launcher) return;
    if (weaponId === 'launcher') setWeapon('smg');
    nodeGuns.launcher.dispose();
    delete nodeGuns.launcher;
    delete NODE_GUN_RELOAD_SCALE.launcher;
    launcherAnchors = null;
  }

  /** The Cinder-8, the same way as the Breach-40: only between this call and `unloadLance`. */
  function loadLance() {
    lanceLoading ??= import('./lance.js').then(({ createLance, LANCE_EJECT, LANCE_MUZZLE, LANCE_RELOAD_SECONDS }) => {
      if (!lanceLoading || nodeGuns.lance) return;
      droppedMag ??= vmAnchor.getObjectByName('vm-smg-mag-drop') ?? null;
      nodeGuns.lance = createLance({ ...smgNodes, droppedMag });
      lanceAnchors = { muzzle: LANCE_MUZZLE, eject: LANCE_EJECT };
      NODE_GUN_RELOAD_SCALE.lance = Object.fromEntries(Object.entries(LANCE_RELOAD_SECONDS).map(([clip, s]) => [clip, clips[clip].duration / s]));
      nodeGuns.lance.reset();
      if (!rig) dressSmgNode(weaponId);
    });
    return lanceLoading;
  }

  function unloadLance() {
    lanceLoading = null;
    if (!nodeGuns.lance) return;
    if (weaponId === 'lance') setWeapon('smg');
    nodeGuns.lance.dispose();
    delete nodeGuns.lance;
    delete NODE_GUN_RELOAD_SCALE.lance;
    lanceAnchors = null;
  }

  function playHolster(duration = 0.2) {
    const length = rig ? rig.clipLength('holster') : clips.holster.duration;
    return play('holster', { fade: 0.04, timeScale: length / duration });
  }

  function play(name, options = {}) {
    const { fade = 0.08, timeScale = 1.0, startTime = 0 } = options;
    frozen = false;

    if (weaponInspect.active && name !== 'idle') {
      cancelInspect(name);
    }

    if (name === 'reload_tac' || name === 'reload_empty') {
      cancelBlend.active = false;
      resetReloadState();
      reloadState.active = true;
      reloadState.type = name;
      reloadState.lastCancelResult = null;
      emitReloadEvent({ type: 'start', clip: name });
    } else if (reloadState.active) {
      resetReloadState();
      beginCancelBlend(RELOAD_CANCEL_BLEND_S, 'clip_change');
    }

    transitionTo(name, fade, { timeScale, startTime });
    stepMixer(0);
    captureLeftArmBaseQuats();
    applyArmPose();
    updateHierarchyMatrices();
    return getState();
  }

  /** `shells` is how many rounds a shell-fed gun is about to take. */
  function startReload(kind = 'tac', { shells = 1 } = {}) {
    if (weaponInspect.active) {
      cancelInspect('reload');
    }
    const clipName = kind === 'empty' || kind === 'reload_empty' ? 'reload_empty' : 'reload_tac';
    rig?.planReload?.(clipName, shells);
    return play(clipName, { fade: 0.08, timeScale: NODE_GUN_RELOAD_SCALE[weaponId]?.[clipName] ?? 1.0 });
  }

  function cancelReloadForSprint() {
    if (!reloadState.active) {
      return { cancelled: false, ammoKept: false, wasReloading: false };
    }
    const prevType = reloadState.type;
    const ammoKept = reloadState.committed;
    const fadeSeconds = RELOAD_CANCEL_BLEND_S;
    resetReloadState();
    beginCancelBlend(RELOAD_CANCEL_BLEND_S, 'reload_sprint_cancel');
    const result = {
      wasReloading: true,
      clip: prevType,
      cancelled: !ammoKept,
      ammoKept,
      fadeSeconds,
      reason: 'sprint',
    };
    reloadState.lastCancelResult = result;
    transitionTo('idle', fadeSeconds);
    emitReloadEvent({ type: ammoKept ? 'sprint_finish' : 'sprint_cancel', ...result });
    return result;
  }

  function cancelReloadForFire() {
    if (!reloadState.active) {
      return { cancelled: false, ammoKept: false, wasReloading: false };
    }
    const prevType = reloadState.type;
    const ammoKept = reloadState.committed;
    const fadeSeconds = RELOAD_CANCEL_BLEND_S;
    resetReloadState();
    beginCancelBlend(RELOAD_CANCEL_BLEND_S, 'reload_fire_cancel');
    const result = {
      wasReloading: true,
      clip: prevType,
      cancelled: !ammoKept,
      ammoKept,
      fadeSeconds,
      reason: 'fire',
    };
    reloadState.lastCancelResult = result;
    transitionTo('idle', fadeSeconds);
    emitReloadEvent({ type: ammoKept ? 'fire_finish' : 'fire_cancel', ...result });
    return result;
  }

  function playDraw(duration = null) {
    if (weaponInspect.active) {
      cancelInspect('draw');
    }
    const length = rig ? rig.clipLength('draw') : clips.draw.duration;
    return play('draw', { fade: 0.0, timeScale: duration ? length / duration : 1.0 });
  }

  function playFire() {
    // PLAN.md section 3: fire subclip triggered per shot at timeScale = 1.6
    // so bolt/carrier/trigger cycle inside the 0.098 s fire interval.
    if (weaponInspect.active) {
      cancelInspect('fire');
    }
    if (reloadState.active) return;
    frozen = false;
    nodeGuns[weaponId]?.fire?.();
    if (weaponId === 'lance') {
      // A torch has no action to cycle: the hands stay closed on it, and the tremble is the feel layer's.
      if (currentClipName !== 'idle') transitionTo('idle', 0.06);
      return;
    }
    transitionTo('fire', 0.02, { timeScale: rig ? 1 : NODE_GUN_FIRE_SCALE[weaponId] ?? 1.6 });
  }

  function playMelee() {
    if (weaponInspect.active) {
      cancelInspect('melee');
    }
    if (reloadState.active) {
      resetReloadState();
      beginCancelBlend(RELOAD_CANCEL_BLEND_S, 'reload_melee_cancel');
    }
    return play('melee', { fade: 0.05, timeScale: 1.0 });
  }

  // Procedural rig state (all damped, applied strictly to parent groups).
  const feel = createViewmodelFeel();
  let strafeTilt = 0;

  // Damped landing dip spring.
  const landDipSpring = new TwoStageSpring({ attackDecay: 24, settleRate: 11 });

  // Shift kick (PLAN/campaign: +0.4 impulse, decay 18) and deny lateral jolt.
  const shiftKickSpring = new TwoStageSpring({ attackDecay: 36, settleRate: 18 });
  const denyJoltSpring = new TwoStageSpring({ attackDecay: 42, settleRate: 19 });
  let denyJoltPhase = 0;
  let denyJoltAmp = 0;

  function triggerRecoil(shot) {
    feel.kick(shot, weaponId);
    if (weaponId !== 'lance') vmLights.flash(weaponId === 'arc');
  }

  /** Extra gun jolt when the magazine seats ('mag_in') or the bolt is pulled ('bolt_pull'). */
  function triggerReloadJolt(event) {
    feel.jolt({ mag_in: 'magIn', bolt_pull: 'boltPull', shell_in: 'shellIn', pump_back: 'pump' }[event] ?? null);
  }

  function triggerShiftKick(payload = {}) {
    if (weaponInspect.active) {
      cancelInspect('shift');
    }
    // Campaign 4.2: +0.4 kick, decay 18.
    shiftKickSpring.kick(0.4);
    const nextTimeline =
      payload && payload.to !== undefined ? payload.to : activeTimeline;
    activeTimeline = nextTimeline === 1 || nextTimeline === 'NOW' ? 1 : 0;
    escapement.onShift(activeTimeline, {
      lockout: payload?.lockout ?? 0.18,
    });
  }

  function triggerDenyJolt(payload = {}) {
    if (weaponInspect.active) {
      cancelInspect('shift');
    }
    denyJoltSpring.kick(0.55);
    denyJoltAmp = 1.0;
    denyJoltPhase = 0;
    escapement.onDeny({
      lockout: payload?.lockout ?? 0.35,
    });
  }

  function resetProceduralOffsets() {
    feel.reset();
    for (const id in rigs) rigs[id].clearBlend();
    strafeTilt = 0;
    landDipSpring.reset(0, 0);
    shiftKickSpring.reset(0, 0);
    denyJoltSpring.reset(0, 0);
    denyJoltAmp = 0;
    denyJoltPhase = 0;
    weaponInspect.active = false;
    weaponInspect.elapsed = 0;
    weaponInspect.viewTilt = 0;
    weaponInspect.pendingKick = null;
    resetHandlingState();
  }

  /**
   * Applies subtle additive left-arm rotations driven by the 100 ms delayed handling delta
   * (gun leads, left arm follows 80 to 120 ms behind) plus a gentle wrist presentation tilt
   * during inspect showcase beats. Always restores the post-mixer bone base first so
   * authored clips stay the exact foundation and offsets never drift.
   */
  function applyLeftArmFollowLag() {
    restoreLeftArmBaseQuats();
    if (!leftBaseQuatsCaptured || poseOverride) {
      leftArmAdditiveDeg = 0;
      return;
    }

    const lagRx = handlingDelayed.rx - handlingCurrent.rx;
    const lagRy = handlingDelayed.ry - handlingCurrent.ry;
    const lagRz = handlingDelayed.rz - handlingCurrent.rz;
    const lagPx = handlingDelayed.px - handlingCurrent.px;
    const lagPy = handlingDelayed.py - handlingCurrent.py;

    // During inspect showcase beats (1.4..3.5 s and 5.0..6.0 s), subtly angle the left wrist
    // so the Escapement dial catches key light without leaving the handguard.
    let inspectWristPitch = 0;
    let inspectWristRoll = 0;
    if (weaponInspect.active) {
      const t = weaponInspect.elapsed;
      const sideShow =
        t > 1.2 && t < 3.6 ? Math.sin(clamp((t - 1.2) / 2.4, 0, 1) * Math.PI) : 0;
      const lowShow =
        t > 4.8 && t < 6.2 ? Math.sin(clamp((t - 4.8) / 1.4, 0, 1) * Math.PI) : 0;
      const w = Math.max(sideShow, lowShow * 0.75);
      inspectWristPitch = w * 0.055;
      inspectWristRoll = w * 0.075;
    }

    const armX = clamp(lagRx * 0.16, -0.09, 0.09);
    const armY = clamp(lagRy * 0.16, -0.09, 0.09);
    const armZ = clamp(lagRz * 0.22, -0.1, 0.1);

    const elbowX = clamp(lagRx * 0.14 - lagPy * 1.1, -0.09, 0.09);
    const elbowY = clamp(lagRy * 0.14 + lagPx * 0.9, -0.09, 0.09);
    const elbowZ = clamp(lagRz * 0.16, -0.09, 0.09);

    const wristX = clamp(lagRx * 0.08 + inspectWristPitch, -0.09, 0.09);
    const wristY = clamp(lagRy * 0.08, -0.08, 0.08);
    const wristZ = clamp(lagRz * 0.1 + inspectWristRoll, -0.1, 0.1);

    const mag =
      Math.abs(armX) +
      Math.abs(armY) +
      Math.abs(armZ) +
      Math.abs(elbowX) +
      Math.abs(elbowY) +
      Math.abs(elbowZ) +
      Math.abs(wristX) +
      Math.abs(wristY) +
      Math.abs(wristZ);

    if (mag < 1e-5) {
      leftArmAdditiveDeg = 0;
      return;
    }

    if (leftArmBone) {
      _additiveEuler.set(armX, armY, armZ, 'YXZ');
      _additiveQuat.setFromEuler(_additiveEuler);
      leftArmBone.quaternion.multiply(_additiveQuat);
    }
    if (leftElbowBone) {
      _additiveEuler.set(elbowX, elbowY, elbowZ, 'YXZ');
      _additiveQuat.setFromEuler(_additiveEuler);
      leftElbowBone.quaternion.multiply(_additiveQuat);
    }
    if (leftWristBone) {
      _additiveEuler.set(wristX, wristY, wristZ, 'YXZ');
      _additiveQuat.setFromEuler(_additiveEuler);
      leftWristBone.quaternion.multiply(_additiveQuat);
    }

    leftArmAdditiveDeg = Math.hypot(armZ + elbowZ + wristZ, armX + elbowX + wristX) * RAD2DEG;
  }

  /** Final arm pose for the frame: a procedural gun's IK, or the left-arm follow lag on the SMG clips. */
  function applyArmPose() {
    if (!rig) {
      applyLeftArmFollowLag();
      return;
    }
    leftArmAdditiveDeg = 0;
    rig.apply({
      clip: rigClock.name,
      time: rigClock.time,
      ads: feel.adsBlend,
      locked: slideLocked,
      inspecting: weaponId === 'pistol' && weaponInspect.active ? weaponInspect.elapsed : null,
    });
  }

  /** Runs the pistol inspect's clock, camera tilt and camera kicks. The pose itself is in pistol.js. */
  function stepPistolInspect(dt) {
    const before = weaponInspect.elapsed;
    weaponInspect.elapsed += dt;
    if (weaponInspect.elapsed >= weaponInspect.duration) {
      weaponInspect.active = false;
      weaponInspect.elapsed = 0;
      weaponInspect.viewTilt = 0;
      return;
    }
    weaponInspect.viewTilt = pistolInspectTilt(weaponInspect.elapsed);
    for (const kick of PISTOL_INSPECT_KICKS) {
      if (before < kick.time && weaponInspect.elapsed >= kick.time) weaponInspect.pendingKick = kick;
    }
  }

  function stepHandlingLayer(dt) {
    if (dt <= 0) return;
    handlingClock += dt;
    if (weaponInspect.active && weaponId === 'pistol') stepPistolInspect(dt);
    else weaponInspect.viewTilt = Math.max(0, weaponInspect.viewTilt - dt * 2.5);

    if (cancelBlend.active) {
      cancelBlend.elapsed += dt;
      const u = clamp(cancelBlend.elapsed / cancelBlend.duration, 0, 1);
      const keep = 1 - easeOutCubic(u);
      handlingCurrent.px = cancelBlend.start.px * keep;
      handlingCurrent.py = cancelBlend.start.py * keep;
      handlingCurrent.pz = cancelBlend.start.pz * keep;
      handlingCurrent.rx = cancelBlend.start.rx * keep;
      handlingCurrent.ry = cancelBlend.start.ry * keep;
      handlingCurrent.rz = cancelBlend.start.rz * keep;

      handlingSprings.px.reset(handlingCurrent.px);
      handlingSprings.py.reset(handlingCurrent.py);
      handlingSprings.pz.reset(handlingCurrent.pz);
      handlingSprings.rx.reset(handlingCurrent.rx);
      handlingSprings.ry.reset(handlingCurrent.ry);
      handlingSprings.rz.reset(handlingCurrent.rz);

      if (u >= 1) {
        cancelBlend.active = false;
        handlingCurrent.px = 0;
        handlingCurrent.py = 0;
        handlingCurrent.pz = 0;
        handlingCurrent.rx = 0;
        handlingCurrent.ry = 0;
        handlingCurrent.rz = 0;
        resetLagHistory(handlingCurrent);
      } else {
        pushLagHistory(handlingCurrent);
      }
      sampleLagHistory(LEFT_ARM_LAG_S, handlingDelayed);
      return;
    }

    let springOmega = 18;
    let springZeta = 0.72;

    if (reloadState.active && currentAction && currentClipName === reloadState.type) {
      const track = reloadState.type === 'reload_empty' ? RELOAD_EMPTY_TRACK : RELOAD_TAC_TRACK;
      sampleHandlingTrack(track, currentAction.time, handlingTarget);
      springOmega = 18;
      springZeta = 0.72;
      if (weaponId === 'arc' || weaponId === 'launcher' || weaponId === 'lance') {
        // Too much gun to roll over like the SMG: it is hauled in, muzzle high, while the cell is changed.
        const t = currentAction.time;
        const k = clamp(t / 0.32, 0, 1) * clamp((currentAction.getClip().duration - t) / 0.4, 0, 1);
        handlingTarget.px *= 0.66;
        handlingTarget.py -= 0.026 * k;
        handlingTarget.pz += 0.04 * k;
        handlingTarget.rx += 0.14 * k;
        handlingTarget.rz *= 0.55;
        springOmega = 14;
        springZeta = 0.68;
      }
      if (weaponId === 'rail') {
        // Too heavy to roll over like the SMG: it is hugged in, muzzle up, while the cell is changed.
        const t = currentAction.time;
        const k = clamp(t / 0.35, 0, 1) * clamp((currentAction.getClip().duration - t) / 0.4, 0, 1);
        handlingTarget.px *= 0.6;
        handlingTarget.py -= 0.034 * k;
        handlingTarget.pz += 0.05 * k;
        handlingTarget.rx += 0.17 * k;
        handlingTarget.rz *= 0.45;
        springOmega = 13;
        springZeta = 0.66;
      }
    } else if (weaponInspect.active && weaponId !== 'pistol') {
      weaponInspect.elapsed += dt;
      if (weaponInspect.elapsed >= weaponInspect.duration) {
        weaponInspect.active = false;
        weaponInspect.elapsed = 0;
        handlingTarget.px = 0;
        handlingTarget.py = 0;
        handlingTarget.pz = 0;
        handlingTarget.rx = 0;
        handlingTarget.ry = 0;
        handlingTarget.rz = 0;
        springOmega = 16;
        springZeta = 0.76;
      } else {
        sampleHandlingTrack(INSPECT_TRACK, weaponInspect.elapsed, handlingTarget);
        springOmega = 13.5;
        springZeta = 0.72;
      }
    } else {
      handlingTarget.px = 0;
      handlingTarget.py = 0;
      handlingTarget.pz = 0;
      handlingTarget.rx = 0;
      handlingTarget.ry = 0;
      handlingTarget.rz = 0;
      // Critically/lightly damped settle back to rest after reload/inspect finishes.
      springOmega = 19;
      springZeta = 0.84;
    }

    handlingCurrent.px = handlingSprings.px.step(handlingTarget.px, dt, springOmega, springZeta);
    handlingCurrent.py = handlingSprings.py.step(handlingTarget.py, dt, springOmega, springZeta);
    handlingCurrent.pz = handlingSprings.pz.step(handlingTarget.pz, dt, springOmega, springZeta);
    handlingCurrent.rx = handlingSprings.rx.step(handlingTarget.rx, dt, springOmega, springZeta);
    handlingCurrent.ry = handlingSprings.ry.step(handlingTarget.ry, dt, springOmega, springZeta);
    handlingCurrent.rz = clamp(
      handlingSprings.rz.step(handlingTarget.rz, dt, springOmega, springZeta),
      -MAX_HANDLING_ROLL_RAD,
      MAX_HANDLING_ROLL_RAD
    );

    // Clamp tiny residual spring tail to exact zero when idle so rest stays < 0.01 deg.
    if (
      !reloadState.active &&
      !weaponInspect.active &&
      Math.abs(handlingCurrent.rz) < 0.0005 &&
      Math.abs(handlingSprings.rz.velocity) < 0.005 &&
      Math.abs(handlingCurrent.px) < 0.0002 &&
      Math.abs(handlingCurrent.py) < 0.0002
    ) {
      handlingCurrent.px = 0;
      handlingCurrent.py = 0;
      handlingCurrent.pz = 0;
      handlingCurrent.rx = 0;
      handlingCurrent.ry = 0;
      handlingCurrent.rz = 0;
      handlingSprings.px.reset(0);
      handlingSprings.py.reset(0);
      handlingSprings.pz.reset(0);
      handlingSprings.rx.reset(0);
      handlingSprings.ry.reset(0);
      handlingSprings.rz.reset(0);
    }

    pushLagHistory(handlingCurrent);
    sampleLagHistory(LEFT_ARM_LAG_S, handlingDelayed);
  }

  const adsVmFov = () => (weaponId === 'pistol' ? VM_FOV.pistolAds : VM_FOV.ads);

  function applyRigTransforms() {
    const adsBlend = feel.adsBlend;

    // 0. Viewmodel camera FOV blend between hip and ADS (suspended during macro Escapement inspect).
    if (vmCamera && !inspectState.enabled) {
      const targetVmFov = lerp(VM_FOV.hip, adsVmFov(), feel.adsBlend);
      if (Math.abs(vmCamera.fov - targetVmFov) > 0.001) {
        vmCamera.fov = targetVmFov;
        vmCamera.updateProjectionMatrix();
      }
    }

    // 1. Hip <-> ADS blend on adsOffset.
    adsOffset.position.lerpVectors(VM_POSES.hip.pos, VM_POSES.ads.pos, adsBlend);
    adsOffset.rotation.set(
      lerp(VM_POSES.hip.rot.x, VM_POSES.ads.rot.x, adsBlend),
      lerp(VM_POSES.hip.rot.y, VM_POSES.ads.rot.y, adsBlend),
      lerp(VM_POSES.hip.rot.z, VM_POSES.ads.rot.z, adsBlend),
      'YXZ'
    );

    // 2. Sprint carry on sprintPose (suppressed during ADS; reload and inspect spring it out, or
    // drop it at once on frozen debug frames).
    const handlingSuppress = frozen && (reloadState.active || weaponInspect.active) ? 0.0 : 1.0;
    const effSprint = feel.sprintBlend * (1 - adsBlend) * handlingSuppress;
    const carryOffset = weaponId === 'pistol' ? VM_POSES.pistolSprintOffset : VM_POSES.sprintOffset;
    sprintPose.position.copy(carryOffset.pos).multiplyScalar(effSprint);
    sprintPose.rotation.set(
      carryOffset.rot.x * effSprint,
      carryOffset.rot.y * effSprint,
      carryOffset.rot.z * effSprint,
      'YXZ'
    );

    // 2b. Procedural reload & inspect handling layer + subtle constant idle breathing sway.
    const breathScale =
      poseOverride || frozen
        ? 0
        : lerp(1.0, 0.15, adsBlend) * lerp(1.0, 0.25, effSprint) * (reloadState.active ? 0.25 : 1.0);
    const breathX = Math.sin(breathTime * Math.PI * 2 * 0.28) * 0.0024 * breathScale;
    const breathY = Math.sin(breathTime * Math.PI * 2 * 0.56 - 0.5) * 0.003 * breathScale;
    const breathPitch = Math.sin(breathTime * Math.PI * 2 * 0.56 - 0.9) * 0.0055 * breathScale;
    const breathRoll = Math.cos(breathTime * Math.PI * 2 * 0.28) * 0.0065 * breathScale;

    // Suppress handlingPose smoothly if ADS takes over.
    const handlingWeight = 1 - adsBlend;
    handlingPose.position.set(
      handlingCurrent.px * handlingWeight + breathX,
      handlingCurrent.py * handlingWeight + breathY,
      handlingCurrent.pz * handlingWeight
    );
    handlingPose.rotation.set(
      handlingCurrent.rx * handlingWeight + breathPitch,
      handlingCurrent.ry * handlingWeight,
      handlingCurrent.rz * handlingWeight + breathRoll,
      'YXZ'
    );

    // 3. Landing dip + strafe tilt on swayBob.
    const adsAtten = lerp(1.0, 0.2, adsBlend);
    const landY = -landDipSpring.value * 0.032 * adsAtten;
    const landPitch = -landDipSpring.value * 0.05 * adsAtten;

    swayBob.position.set(0, landY, 0);
    swayBob.rotation.set(landPitch, 0, strafeTilt * adsAtten, 'YXZ');

    // 3b. Turn inertia, footstep bob, fire kick and reload jolts on feelPose.
    const f = feel.sample(effSprint);
    feelPose.position.set(f.x, f.y, f.z);
    feelPose.rotation.set(f.pitch, f.yaw, f.roll, 'YXZ');

    // 4. Shift kick + deny jolt on recoilShiftKick.
    const shiftVal = shiftKickSpring.value;
    const denySide =
      Math.sin(denyJoltPhase) * 0.018 * denyJoltAmp + denyJoltSpring.value * 0.022;
    const denyRoll = Math.sin(denyJoltPhase) * 0.065 * denyJoltAmp;

    recoilShiftKick.position.set(
      denySide,
      -shiftVal * 0.012,
      shiftVal * 0.034
    );
    recoilShiftKick.rotation.set(
      shiftVal * 0.035,
      0,
      denyRoll + shiftVal * 0.04,
      'YXZ'
    );
  }

  const skinnedMeshes = [];
  function refreshSkinnedMeshes() {
    skinnedMeshes.length = 0;
    assetRoot.traverse((obj) => {
      if (obj.isSkinnedMesh && obj.skeleton) {
        skinnedMeshes.push(obj);
      }
    });
  }
  refreshSkinnedMeshes();

  function updateHierarchyMatrices() {
    escapement.syncForearmBasis();
    vmAnchor.updateMatrixWorld(true);
    for (let i = 0; i < skinnedMeshes.length; i++) {
      skinnedMeshes[i].skeleton.update();
    }
    if (inspectState.enabled && vmCamera) {
      inspectState.lastCamera = escapement.applyInspectCamera(vmCamera, inspectState.options);
    }
  }

  function anyPress(cmd) {
    if (!cmd) return false;
    if (cmd.interrupt) return true;
    for (const key in cmd) {
      if (cmd[key] === true && key.endsWith('Pressed')) return true;
    }
    return false;
  }

  const _feelStepParams = {
    targetAds: 0,
    targetSprint: 0,
    lookX: 0,
    lookY: 0,
    speed: 0,
    phase: 0,
  };

  function tick(dt, player, cmd, options = null) {
    // Handle sprint-cancel during reload if player begins sprinting live.
    if (!frozen && !poseOverride && reloadState.active && player?.sprinting) {
      cancelReloadForSprint();
    }

    // Inspect start / instant cancel on any combat or shift input (within 0.1 s).
    // The pistol inspect also yields to any other key, button or touch, and to starting to move.
    const moving = Boolean(cmd && (cmd.moveX || cmd.moveZ));
    const startedMoving = moving && !weaponInspect.wasMoving;
    weaponInspect.wasMoving = moving;
    if (!frozen && !poseOverride) {
      if (weaponInspect.active) {
        let cancelReason = null;
        if (player?.dead) cancelReason = 'dead';
        else if (cmd?.fire || cmd?.firePressed) cancelReason = 'fire';
        else if (cmd?.ads || cmd?.adsPressed || player?.ads) cancelReason = 'ads';
        else if (cmd?.sprint || cmd?.sprintPressed || player?.sprinting) cancelReason = 'sprint';
        else if (cmd?.reload || cmd?.reloadPressed || reloadState.active) cancelReason = 'reload';
        else if (cmd?.shift || cmd?.shiftPressed) cancelReason = 'shift';
        else if (cmd?.melee || cmd?.meleePressed) cancelReason = 'melee';
        else if (weaponId === 'pistol' && (startedMoving || anyPress(cmd))) cancelReason = 'input';
        if (cancelReason) {
          cancelInspect(cancelReason);
        }
      } else if (
        cmd?.inspectPressed &&
        !player?.dead &&
        !reloadState.active &&
        !player?.ads &&
        !player?.sprinting &&
        !cmd?.fire &&
        !cmd?.ads &&
        !cmd?.sprint &&
        !cmd?.reload &&
        !cmd?.shift
      ) {
        startInspect();
      }
    }

    // Advance AnimationMixer unless frozen via debug seek() or 3-frame hitstop
    // (reload action.time never pauses across shift per PLAN.md section 3).
    const hitstopPause = Boolean(options?.hitstopFrozen) && !reloadState.active;
    if (!frozen && !hitstopPause && dt > 0) {
      stepMixer(dt);
      captureLeftArmBaseQuats();
      if (rig) {
        stepRigClip(dt);
      } else if (reloadState.active && currentAction && currentClipName === reloadState.type) {
        evaluateReloadBeats(reloadState.type, currentAction.time);
      }
    }

    // Advance continuous breathing sway and procedural reload/inspect handling layer.
    if (!frozen && !poseOverride && dt > 0) {
      breathTime += dt;
      stepHandlingLayer(dt);
    }

    // Determine target ADS & sprint blends (poseOverride takes precedence for debug/shots).
    let targetAds = 0;
    let targetSprint = 0;
    if (poseOverride === 'ads') {
      targetAds = 1;
      targetSprint = 0;
    } else if (poseOverride === 'sprint') {
      targetAds = 0;
      targetSprint = 1;
    } else if (poseOverride === 'idle') {
      targetAds = 0;
      targetSprint = 0;
    } else if (player) {
      targetAds = reloadState.active ? 0 : player.ads ? 1 : 0;
      targetSprint = player.sprinting && !reloadState.active ? 1 : 0;
    }

    if (dt > 0) {
      // Turn inertia and footstep bob rest while a debug pose override holds the gun still.
      const live = !poseOverride;
      const stepping = live && player && player.grounded && !player.sliding && player.horizSpeed > 0.25;
      _feelStepParams.targetAds = targetAds;
      _feelStepParams.targetSprint = weaponInspect.active ? 0 : targetSprint;
      _feelStepParams.lookX = live && cmd ? (cmd.lookX || 0) + (cmd.padX || 0) : 0;
      _feelStepParams.lookY = live && cmd ? (cmd.lookY || 0) + (cmd.padY || 0) : 0;
      _feelStepParams.speed = stepping ? clamp(player.horizSpeed / PLAYER_TUNING.walkSpeed, 0, 1.35) : 0;
      _feelStepParams.phase = options?.bobPhase ?? 0;
      feel.setBraceSway?.(1 - (player?.braceBlend ?? 0) * (1 - BRACE.sway));
      feel.step(dt, _feelStepParams);

      // Strafe roll tilt.
      const targetStrafeTilt = !poseOverride && player ? -player.strafeInput * 0.032 : 0;
      strafeTilt = damp(strafeTilt, targetStrafeTilt, 10, dt);

      // Landing dip impulse.
      if (!poseOverride && player && player.lastLanded && player.lastLandSpeed > 1.2) {
        landDipSpring.kick(clamp(player.lastLandSpeed / 6.5, 0, 1.8));
      }
      landDipSpring.step(dt);

      // Shift kick and deny jolt springs.
      shiftKickSpring.step(dt);
      denyJoltSpring.step(dt);

      if (denyJoltAmp > 0.001) {
        denyJoltPhase += dt * 46;
        denyJoltAmp = damp(denyJoltAmp, 0, 14, dt);
      } else {
        denyJoltAmp = 0;
      }
    }

    escapement.tick(dt);
    vmLights.update(dt);
    applyRigTransforms();
    applyArmPose();
    updateHierarchyMatrices();
    updateMagSwap(dt);
    if (weaponId === 'rail') rail.update(dt, reloadState.active && currentAction ? currentAction.time : null);
    if (weaponId === 'arc') arc.update(dt, reloadState.active && currentAction ? currentAction.time : null, feel.adsBlend);
    if (weaponId === 'launcher') nodeGuns.launcher.update(dt, reloadState.active && currentAction ? currentAction.time : null, feel.adsBlend);
    if (weaponId === 'lance') nodeGuns.lance.update(dt, reloadState.active && currentAction ? currentAction.time : null, feel.adsBlend);
  }

  /**
   * Debug pose setter (`__sh.vm.setPose('idle'|'ads'|'sprint'|null)`).
   * Snaps pose blend immediately and zeros procedural offsets for clean inspection.
   */
  function setPose(pose) {
    if (pose === null || pose === 'live') {
      poseOverride = null;
      return getState();
    }
    if (pose !== 'idle' && pose !== 'ads' && pose !== 'sprint') {
      throw new Error(`Invalid viewmodel pose: ${pose}. Use 'idle', 'ads', 'sprint', or 'live'.`);
    }
    poseOverride = pose;
    feel.snapBlends(pose === 'ads' ? 1 : 0, pose === 'sprint' ? 1 : 0);
    resetProceduralOffsets();

    // Ensure idle clip is active if we aren't seeking another clip.
    if (!frozen && currentClipName !== 'idle') {
      transitionTo('idle', 0);
      stepMixer(0);
      captureLeftArmBaseQuats();
    }

    applyRigTransforms();
    applyArmPose();
    updateHierarchyMatrices();
    return getState();
  }

  /**
   * Debug freeze & seek (`__sh.vm.seek(name, seconds)`):
   * Switches to `name`, freezes mixer progression at `seconds`, evaluates bones,
   * and updates world matrices so screenshots capture exact animation frames.
   */
  function seek(name, seconds = 0) {
    if (rig) return seekRig(name, seconds);
    const action = actions[name];
    if (!action) {
      throw new Error(`Unknown viewmodel clip: ${name}`);
    }

    // Stop all other actions cleanly so zero crossfade weight contaminates the frozen pose.
    for (const [clipName, act] of Object.entries(actions)) {
      if (clipName !== name) {
        act.stop();
      }
    }

    frozen = true;
    const duration = action.getClip().duration;
    const clampedTime = clamp(Number(seconds) || 0, 0, duration);

    action.enabled = true;
    action.setEffectiveTimeScale(1.0);
    action.setEffectiveWeight(1.0);
    action.reset();
    action.play();
    action.time = clampedTime;

    currentClipName = name;
    currentAction = action;

    // Keep pose clean (hip) unless ADS/sprint was explicitly requested; reset reload suppression cleanly.
    weaponInspect.active = false;
    weaponInspect.elapsed = 0;
    weaponInspect.viewTilt = 0;
    cancelBlend.active = false;
    if (name === 'reload_tac' || name === 'reload_empty') {
      resetReloadState();
      reloadState.active = true;
      reloadState.type = name;
      evaluateReloadBeats(name, clampedTime);
      const track = name === 'reload_empty' ? RELOAD_EMPTY_TRACK : RELOAD_TAC_TRACK;
      sampleHandlingTrack(track, clampedTime, handlingCurrent);
      handlingSprings.px.reset(handlingCurrent.px);
      handlingSprings.py.reset(handlingCurrent.py);
      handlingSprings.pz.reset(handlingCurrent.pz);
      handlingSprings.rx.reset(handlingCurrent.rx);
      handlingSprings.ry.reset(handlingCurrent.ry);
      handlingSprings.rz.reset(handlingCurrent.rz);
      sampleHandlingTrack(track, Math.max(0, clampedTime - LEFT_ARM_LAG_S), handlingDelayed);
    } else {
      resetReloadState();
      resetHandlingState();
    }

    stepMixer(0);
    captureLeftArmBaseQuats();
    feel.reset(); // after the beats above, so a seeked frame carries no kick or jolt
    applyRigTransforms();
    applyArmPose();
    updateHierarchyMatrices();
    updateMagSwap(0);
    return getState();
  }

  function seekRig(name, seconds) {
    if (/^reload/.test(name)) rig.planReload?.(name, 2);
    if (!rig.clipLength(name)) throw new Error(`Unknown ${weaponId} clip: ${name}`);
    frozen = true;
    resetReloadState();
    resetHandlingState();
    weaponInspect.active = false;
    weaponInspect.viewTilt = 0;
    const time = clamp(Number(seconds) || 0, 0, rig.clipLength(name));
    transitionTo(name, 0, { startTime: time });
    if (name === 'reload_tac' || name === 'reload_empty') {
      reloadState.active = true;
      reloadState.type = name;
      evaluateReloadBeats(name, time);
    }
    feel.reset();
    rig.clearBlend();
    applyRigTransforms();
    applyArmPose();
    updateHierarchyMatrices();
    return getState();
  }

  function resume() {
    frozen = false;
    poseOverride = null;
    return getState();
  }

  function setTimeline(timeline) {
    activeTimeline = timeline === 1 || timeline === 'NOW' ? 1 : 0;
    vmLights.applyTimeline(activeTimeline);
    escapement.setTimeline(activeTimeline);
  }

  /**
   * Moves `vmCamera` to a crisp macro close-up aimed at the left-wrist Escapement
   * (`enabled = true`) or restores the standard first-person viewmodel camera (`enabled = false`).
   */
  function inspectEscapement(enabled = true, options = {}) {
    const nextEnabled = Boolean(enabled);
    inspectState.enabled = nextEnabled;
    inspectState.options = options || {};

    if (nextEnabled) {
      updateHierarchyMatrices();
      return {
        enabled: true,
        camera: inspectState.lastCamera,
        escapement: escapement.getState(),
      };
    }

    inspectState.lastCamera = null;
    if (vmCamera) {
      vmCamera.position.set(0, 0, 0);
      vmCamera.up.set(0, 1, 0);
      vmCamera.quaternion.identity();
      vmCamera.near = 0.02;
      vmCamera.fov = lerp(VM_FOV.hip, adsVmFov(), feel.adsBlend);
      vmCamera.updateProjectionMatrix();
      vmCamera.updateMatrixWorld(true);
    }
    return {
      enabled: false,
      camera: null,
      escapement: escapement.getState(),
    };
  }

  function getBone(name) {
    return nodesByName.get(name) || null;
  }

  function getClips() {
    const out = {};
    for (const [name, clip] of Object.entries(clips)) {
      out[name] = {
        duration: Number(clip.duration.toFixed(4)),
        tracks: clip.tracks.length,
        startFrame: VM_CLIP_DEFS[name].start,
        endFrame: VM_CLIP_DEFS[name].end,
        loop: VM_CLIP_DEFS[name].loop,
      };
    }
    return out;
  }

  function getState() {
    return {
      weapon: weaponId,
      slideLocked,
      pistol: weaponId === 'pistol' ? pistol.getState() : null,
      arc: weaponId === 'arc' ? arc.getState() : null,
      rail: weaponId === 'rail' ? rail.getState() : null,
      launcher: weaponId === 'launcher' ? nodeGuns.launcher.getState() : null,
      lance: weaponId === 'lance' ? nodeGuns.lance.getState() : null,
      gun: rig && rig !== pistol ? rig.getState() : null,
      clip: currentClipName,
      time: Number((currentAction ? currentAction.time : rigClock.time).toFixed(4)),
      duration: Number((currentAction ? currentAction.getClip().duration : rig.clipLength(currentClipName)).toFixed(4)),
      frozen,
      poseOverride,
      adsBlend: Number(feel.adsBlend.toFixed(3)),
      sprintBlend: Number(feel.sprintBlend.toFixed(3)),
      reloading: reloadState.active,
      reloadType: reloadState.type,
      reloadCommitted: reloadState.committed,
      lastCancelResult: reloadState.lastCancelResult,
      shiftKick: Number(shiftKickSpring.value.toFixed(4)),
      denyJolt: Number(denyJoltSpring.value.toFixed(4)),
      recoilZ: Number(feel.kickBack.toFixed(4)),
      vmFov: vmCamera ? vmCamera.fov : 54,
      anchorPos: {
        x: Number(adsOffset.position.x.toFixed(4)),
        y: Number(adsOffset.position.y.toFixed(4)),
        z: Number(adsOffset.position.z.toFixed(4)),
      },
      inspectingEscapement: inspectState.enabled,
      inspect: {
        active: weaponInspect.active,
        elapsed: Number(weaponInspect.elapsed.toFixed(4)),
        duration: weaponInspect.duration,
        cancelling: cancelBlend.active && String(cancelBlend.reason || '').startsWith('inspect'),
        lastCancelReason: weaponInspect.lastCancelReason,
        lastCancelDuration: Number(weaponInspect.lastCancelDuration.toFixed(4)),
      },
      handling: {
        rollDeg: Number((handlingCurrent.rz * RAD2DEG).toFixed(2)),
        absRollDeg: Number((Math.abs(handlingCurrent.rz) * RAD2DEG).toFixed(2)),
        pitchDeg: Number((handlingCurrent.rx * RAD2DEG).toFixed(2)),
        yawDeg: Number((handlingCurrent.ry * RAD2DEG).toFixed(2)),
        posX: Number(handlingCurrent.px.toFixed(4)),
        posY: Number(handlingCurrent.py.toFixed(4)),
        posZ: Number(handlingCurrent.pz.toFixed(4)),
        leftArmLagMs: Math.round(LEFT_ARM_LAG_S * 1000),
        leftArmOffsetDeg: Number(leftArmAdditiveDeg.toFixed(2)),
        cancelBlending: cancelBlend.active,
        cancelReason: cancelBlend.reason,
        cancelElapsed: Number(cancelBlend.elapsed.toFixed(4)),
        cancelDuration: Number(cancelBlend.duration.toFixed(4)),
      },
      escapement: escapement.getState(),
      materials,
    };
  }

  function dispose() {
    beatListeners.clear();
    reloadListeners.clear();
    mixer.stopAllAction();
    escapement.dispose();
    unloadLauncher();
    unloadLance();
    arc.dispose();
    rail.dispose();
    vmScene.remove(vmAnchor);
    vmScene.remove(vmLights.group);
    assetRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m?.map?.dispose();
          m?.normalMap?.dispose();
          m?.roughnessMap?.dispose();
          m?.metalnessMap?.dispose();
          m?.aoMap?.dispose();
          m?.dispose();
        }
      }
    });
  }

  // Initialize cleanly into idle pose so warmup compiles skinned shaders cleanly.
  transitionTo('idle', 0);
  stepMixer(0);
  captureLeftArmBaseQuats();
  pistol.captureIdle();
  longGuns.captureIdle();
  resetLagHistory(handlingCurrent);
  applyRigTransforms();
  applyArmPose();
  updateHierarchyMatrices();

  return {
    vmAnchor,
    adsOffset,
    sprintPose,
    handlingPose,
    swayBob,
    feelPose,
    recoilShiftKick,
    modelRoot,
    assetRoot,
    muzzleAnchor,
    ejectAnchor,
    escapement,
    mixer,
    clips,
    actions,
    lights: vmLights,
    poses: VM_POSES,

    play,
    playDraw,
    playHolster,
    setWeapon,
    loadLauncher,
    unloadLauncher,
    get launcherReady() {
      return Boolean(nodeGuns.launcher);
    },
    loadLance,
    unloadLance,
    loadWeapon,
    unloadWeapon,
    setHandling(opts) {
      feel.setHandling?.(opts);
    },
    setDial(state) {
      escapement.setDial?.(state);
    },
    setWristDevice(kind) {
      wristDevice = kind === 'tether' ? 'tether' : 'escapement';
      tetherRig.setVisible(wristDevice === 'tether');
    },
    get lanceReady() {
      return Boolean(nodeGuns.lance);
    },
    /** The Cinder-8's beam is on or off, how hot (0..1) and how full its canister is (0..1). */
    setLanceBurn(on, heat = 0, fuel = 1) {
      nodeGuns.lance?.setBurn(on, heat, fuel);
      if (on && weaponId === 'lance') vmLights.hold(0.5 + 0.28 * heat);
    },
    setSlideLocked(locked) {
      slideLocked = Boolean(locked);
    },
    /** A found gun's model for its pickup in the world. */
    createWorldModel: longGuns.createWorldModel,
    /** Shows every gun while shaders compile so their programs exist before first use. */
    setWarmupVisible(visible) {
      for (const id in rigs) rigs[id].group.visible = Boolean(visible) || weaponId === id;
      dressSmgNode(weaponId, Boolean(visible));
    },
    /** 0..1: how far the rail rifle's capacitors are up. */
    setRailCharge: rail.setCharge,
    playFire,
    playMelee,
    startReload,
    cancelReloadForSprint,
    cancelReloadForFire,
    startInspect,
    cancelInspect,
    get weaponId() {
      return weaponId;
    },
    get isReloading() {
      return reloadState.active;
    },
    get currentClip() {
      return currentClipName;
    },
    /** Camera pitch (rad, up positive) the inspect wants on top of the view. Never moves the aim. */
    get viewTilt() {
      return weaponInspect.viewTilt;
    },
    /** The inspect's latest camera kick (`{ pitch, roll }`), handed out once. */
    takeViewKick() {
      const kick = weaponInspect.pendingKick;
      weaponInspect.pendingKick = null;
      return kick;
    },
    setQuality(tier) {
      const res = armSkin.setQuality(tier);
      refreshSkinnedMeshes();
      return res;
    },
    setPose,
    seek,
    resume,
    setTimeline,
    inspectEscapement,
    triggerRecoil,
    triggerReloadJolt,
    triggerShiftKick,
    triggerDenyJolt,
    tick,
    getBone,
    getClips,
    getState,
    onBeat(cb) {
      beatListeners.add(cb);
      return () => beatListeners.delete(cb);
    },
    onReload(cb) {
      reloadListeners.add(cb);
      return () => reloadListeners.delete(cb);
    },
    dispose,
  };
}
