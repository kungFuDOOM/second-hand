import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, damp, lerp, TwoStageSpring } from '../core/math.js';
import { PLAYER_TUNING } from '../player/player.js';
import { createEscapement } from './escapement.js';

const BASE_URL = import.meta.env.BASE_URL || '/';

function assetUrl(relativePath) {
  return `${BASE_URL}${relativePath.replace(/^\/+/, '')}`;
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
  // Tactical low-ready sprint offset layered on top of hip pose (lowered + canted inward).
  sprintOffset: {
    pos: new THREE.Vector3(-0.115, -0.052, 0.025),
    rot: new THREE.Euler(-0.095, 0.36, 0.2, 'YXZ'),
  },
};

// Dedicated 3-point viewmodel lighting presets tinted subtly per timeline
// so the Sexton-45 and Vaughn's gloved hands remain crisp and readable in both THEN and NOW.
const VM_LIGHT_PRESETS = Object.freeze({
  0: {
    // THEN (2411): warm sunlit autumn key, soft sky fill, subtle crisp rim.
    keyColor: '#ffecd0',
    keyIntensity: 2.35,
    keyPos: [1.4, 2.2, 1.3],
    rimColor: '#cfe6ff',
    rimIntensity: 1.55,
    rimPos: [-1.8, 1.3, -1.6],
    fillSky: '#b7d6f2',
    fillGround: '#594e3c',
    fillIntensity: 0.95,
    envIntensity: 0.85,
  },
  1: {
    // NOW (2650): cool overhead Authority key, warm sodium edge rim, slate concrete fill.
    keyColor: '#d2e4f5',
    keyIntensity: 2.15,
    keyPos: [1.2, 2.4, 1.2],
    rimColor: '#ffb873',
    rimIntensity: 1.65,
    rimPos: [-1.8, 1.2, -1.5],
    fillSky: '#8ca4ba',
    fillGround: '#2e3842',
    fillIntensity: 0.85,
    envIntensity: 0.78,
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
        mat.normalScale.set(1.0, 1.0);
      }

      // Preserve double-sided only where needed (gun interiors/sights are authored double-sided).
      if (isGun) {
        mat.side = THREE.DoubleSide;
        mat.envMapIntensity = 1.1;
        mat.aoMapIntensity = 0.85;
      } else if (isArms) {
        mat.side = THREE.FrontSide;
        mat.envMapIntensity = 0.65;
        mat.aoMapIntensity = 0.8;
      } else {
        mat.envMapIntensity = 0.9;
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

  return {
    group,
    keyLight,
    rimLight,
    fillLight,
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
    },
  };
}

/**
 * Loads the authored arms + Sexton-45 GLB, splits `allanims` into pop-free subclips,
 * sets up the dedicated 3-point viewmodel lighting, parent procedural motion rig,
 * clip-time-driven reload beats, sprint-cancel crossfading, and debug inspection hooks.
 */
export async function createViewmodel({ vmScene, vmCamera, renderer, initialTimeline = 0 }) {
  const vmLights = createViewmodelLights(vmScene);
  vmLights.applyTimeline(initialTimeline);

  // Strict parent procedural rig hierarchy (PLAN.md section 3):
  // vmAnchor -> adsOffset -> sprintPose -> swayBob -> recoilShiftKick -> modelRoot
  // All procedural layers run exclusively on these parent groups; bones stay 100% artist-driven.
  const vmAnchor = new THREE.Group();
  vmAnchor.name = 'vmAnchor';

  const adsOffset = new THREE.Group();
  adsOffset.name = 'adsOffset';
  adsOffset.rotation.order = 'YXZ';

  const sprintPose = new THREE.Group();
  sprintPose.name = 'sprintPose';
  sprintPose.rotation.order = 'YXZ';

  const swayBob = new THREE.Group();
  swayBob.name = 'swayBob';
  swayBob.rotation.order = 'YXZ';

  const recoilShiftKick = new THREE.Group();
  recoilShiftKick.name = 'recoilShiftKick';
  recoilShiftKick.rotation.order = 'YXZ';

  const modelRoot = new THREE.Group();
  modelRoot.name = 'vmModelRoot';
  modelRoot.scale.setScalar(0.01); // Exported in cm -> meters
  modelRoot.rotation.y = Math.PI; // +Z muzzle -> -Z down vmCamera view axis

  vmAnchor.add(adsOffset);
  adsOffset.add(sprintPose);
  sprintPose.add(swayBob);
  swayBob.add(recoilShiftKick);
  recoilShiftKick.add(modelRoot);
  vmScene.add(vmAnchor);

  // Load authored GLB asset.
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(assetUrl('assets/models/fps_animated_smg.glb'));
  const assetRoot = gltf.scene;
  assetRoot.name = 'fps_animated_smg';
  modelRoot.add(assetRoot);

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

  // Mount LONGCASE ESC-2 Escapement directly onto L_wrist_03 (PLAN.md section 4).
  const wristBone = nodesByName.get('L_wrist_03');
  if (!wristBone) {
    throw new Error('Viewmodel GLB is missing left wrist bone `L_wrist_03`.');
  }
  const escapement = createEscapement({
    wristBone,
    renderer,
    initialTimeline,
  });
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

  const mixer = new THREE.AnimationMixer(assetRoot);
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
    const beats = RELOAD_BEATS[clipName];
    if (!beats) return;
    for (let i = 0; i < beats.length; i++) {
      if (reloadState.firedBeatIndices.has(i)) continue;
      if (clipTime >= beats[i].time) {
        reloadState.firedBeatIndices.add(i);
        if (beats[i].commit) {
          reloadState.committed = true;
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

  function play(name, options = {}) {
    const { fade = 0.08, timeScale = 1.0, startTime = 0 } = options;
    frozen = false;

    if (name === 'reload_tac' || name === 'reload_empty') {
      resetReloadState();
      reloadState.active = true;
      reloadState.type = name;
      reloadState.lastCancelResult = null;
      emitReloadEvent({ type: 'start', clip: name });
    } else if (reloadState.active) {
      resetReloadState();
    }

    transitionTo(name, fade, { timeScale, startTime });
    mixer.update(0);
    updateHierarchyMatrices();
    return getState();
  }

  function startReload(kind = 'tac') {
    const clipName = kind === 'empty' || kind === 'reload_empty' ? 'reload_empty' : 'reload_tac';
    return play(clipName, { fade: 0.08, timeScale: 1.0 });
  }

  function cancelReloadForSprint() {
    if (!reloadState.active) {
      return { cancelled: false, ammoKept: false, wasReloading: false };
    }
    const prevType = reloadState.type;
    const ammoKept = reloadState.committed;
    const fadeSeconds = ammoKept ? 0.12 : 0.14;
    resetReloadState();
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
    const fadeSeconds = 0.06;
    resetReloadState();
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

  function playDraw() {
    return play('draw', { fade: 0.0, timeScale: 1.0 });
  }

  function playFire() {
    // PLAN.md section 3: fire subclip triggered per shot at timeScale = 1.6
    // so bolt/carrier/trigger cycle inside the 0.098 s fire interval.
    if (reloadState.active) return;
    frozen = false;
    transitionTo('fire', 0.02, { timeScale: 1.6 });
  }

  function playMelee() {
    if (reloadState.active) {
      resetReloadState();
    }
    return play('melee', { fade: 0.05, timeScale: 1.0 });
  }

  // Procedural rig state (all damped, applied strictly to parent groups).
  let adsBlend = 0;
  let sprintBlend = 0;
  let bobPhase = 0;
  let bobWeight = 0;
  let strafeTilt = 0;

  let swayX = 0;
  let swayY = 0;
  let swayYaw = 0;
  let swayPitch = 0;
  let swayRoll = 0;

  // Damped landing dip spring.
  const landDipSpring = new TwoStageSpring({ attackDecay: 24, settleRate: 11 });

  // Recoil springs (kickback Z, pitch climb, subtle roll/yaw).
  const recoilZ = new TwoStageSpring({ attackDecay: 34, settleRate: 15 });
  const recoilPitch = new TwoStageSpring({ attackDecay: 32, settleRate: 14 });
  const recoilYaw = new TwoStageSpring({ attackDecay: 28, settleRate: 14 });
  const recoilRoll = new TwoStageSpring({ attackDecay: 26, settleRate: 13 });

  // Shift kick (PLAN/campaign: +0.4 impulse, decay 18) and deny lateral jolt.
  const shiftKickSpring = new TwoStageSpring({ attackDecay: 36, settleRate: 18 });
  const denyJoltSpring = new TwoStageSpring({ attackDecay: 42, settleRate: 19 });
  let denyJoltPhase = 0;
  let denyJoltAmp = 0;

  function triggerRecoil({ kickZ = 0.026, pitch = 0.042, yaw = 0, roll = 0 } = {}) {
    const adsScale = lerp(1.0, 0.55, adsBlend);
    recoilZ.kick(kickZ * adsScale);
    recoilPitch.kick(pitch * adsScale);
    recoilYaw.kick(yaw * adsScale);
    recoilRoll.kick(roll * adsScale);
  }

  function triggerShiftKick(payload = {}) {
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
    denyJoltSpring.kick(0.55);
    denyJoltAmp = 1.0;
    denyJoltPhase = 0;
    escapement.onDeny({
      lockout: payload?.lockout ?? 0.35,
    });
  }

  function resetProceduralOffsets() {
    bobWeight = 0;
    strafeTilt = 0;
    swayX = 0;
    swayY = 0;
    swayYaw = 0;
    swayPitch = 0;
    swayRoll = 0;
    landDipSpring.reset(0, 0);
    recoilZ.reset(0, 0);
    recoilPitch.reset(0, 0);
    recoilYaw.reset(0, 0);
    recoilRoll.reset(0, 0);
    shiftKickSpring.reset(0, 0);
    denyJoltSpring.reset(0, 0);
    denyJoltAmp = 0;
    denyJoltPhase = 0;
  }

  function applyRigTransforms() {
    // 0. Viewmodel camera FOV blend between hip and ADS (suspended during macro Escapement inspect).
    if (vmCamera && !inspectState.enabled) {
      const targetVmFov = lerp(VM_FOV.hip, VM_FOV.ads, adsBlend);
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

    // 2. Sprint lower + cant on sprintPose (suppressed during ADS and reload).
    const reloadSuppress = reloadState.active ? 0.0 : 1.0;
    const effSprint = sprintBlend * (1 - adsBlend) * reloadSuppress;
    sprintPose.position.set(
      VM_POSES.sprintOffset.pos.x * effSprint,
      VM_POSES.sprintOffset.pos.y * effSprint,
      VM_POSES.sprintOffset.pos.z * effSprint
    );
    sprintPose.rotation.set(
      VM_POSES.sprintOffset.rot.x * effSprint,
      VM_POSES.sprintOffset.rot.y * effSprint,
      VM_POSES.sprintOffset.rot.z * effSprint,
      'YXZ'
    );

    // 3. Mouse sway + walk/sprint figure-8 bob + landing dip + strafe tilt on swayBob.
    const adsAtten = lerp(1.0, 0.2, adsBlend);
    const sprintBobBoost = lerp(1.0, 1.55, effSprint);
    const bobX = Math.cos(bobPhase) * 0.0085 * bobWeight * sprintBobBoost * adsAtten;
    const bobY = -Math.abs(Math.sin(bobPhase)) * 0.0095 * bobWeight * sprintBobBoost * adsAtten;
    const bobRoll = Math.cos(bobPhase) * 0.016 * bobWeight * sprintBobBoost * adsAtten;

    const landY = -landDipSpring.value * 0.032 * adsAtten;
    const landPitch = -landDipSpring.value * 0.05 * adsAtten;

    swayBob.position.set(swayX + bobX, swayY + bobY + landY, 0);
    swayBob.rotation.set(
      swayPitch + landPitch,
      swayYaw,
      swayRoll + bobRoll + strafeTilt * adsAtten,
      'YXZ'
    );

    // 4. Recoil spring + shift kick + deny jolt on recoilShiftKick.
    const shiftVal = shiftKickSpring.value;
    const denySide =
      Math.sin(denyJoltPhase) * 0.018 * denyJoltAmp + denyJoltSpring.value * 0.022;
    const denyRoll = Math.sin(denyJoltPhase) * 0.065 * denyJoltAmp;

    recoilShiftKick.position.set(
      denySide,
      -shiftVal * 0.012 + recoilPitch.value * 0.04,
      recoilZ.value + shiftVal * 0.034
    );
    recoilShiftKick.rotation.set(
      recoilPitch.value + shiftVal * 0.035,
      recoilYaw.value,
      recoilRoll.value + denyRoll + shiftVal * 0.04,
      'YXZ'
    );
  }

  function updateHierarchyMatrices() {
    escapement.syncForearmBasis();
    vmAnchor.updateMatrixWorld(true);
    assetRoot.traverse((obj) => {
      if (obj.isSkinnedMesh && obj.skeleton) {
        obj.skeleton.update();
      }
    });
    if (inspectState.enabled && vmCamera) {
      inspectState.lastCamera = escapement.applyInspectCamera(vmCamera, inspectState.options);
    }
  }

  function tick(dt, player, cmd, options = null) {
    // Handle sprint-cancel during reload if player begins sprinting live.
    if (!frozen && !poseOverride && reloadState.active && player?.sprinting) {
      cancelReloadForSprint();
    }

    // Advance AnimationMixer unless frozen via debug seek() or 3-frame hitstop
    // (reload action.time never pauses across shift per PLAN.md section 3).
    const hitstopPause = Boolean(options?.hitstopFrozen) && !reloadState.active;
    if (!frozen && !hitstopPause && dt > 0) {
      mixer.update(dt);
      if (reloadState.active && currentAction && currentClipName === reloadState.type) {
        evaluateReloadBeats(reloadState.type, currentAction.time);
      }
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
      adsBlend = damp(adsBlend, targetAds, 15, dt);
      sprintBlend = damp(sprintBlend, targetSprint, 11, dt);

      // Mouse sway with lag (suppressed when poseOverride is active for clean static shots).
      const adsSwayScale = lerp(1.0, 0.2, adsBlend);
      const lookX = !poseOverride && cmd ? clamp(cmd.lookX || 0, -0.25, 0.25) : 0;
      const lookY = !poseOverride && cmd ? clamp(cmd.lookY || 0, -0.25, 0.25) : 0;
      const targetSwayX = clamp(-lookX * 0.14, -0.028, 0.028) * adsSwayScale;
      const targetSwayY = clamp(lookY * 0.12, -0.024, 0.024) * adsSwayScale;
      const targetSwayYaw = clamp(-lookX * 0.35, -0.08, 0.08) * adsSwayScale;
      const targetSwayPitch = clamp(-lookY * 0.28, -0.06, 0.06) * adsSwayScale;
      const targetSwayRoll = clamp(lookX * 0.45, -0.09, 0.09) * adsSwayScale;

      swayX = damp(swayX, targetSwayX, 12, dt);
      swayY = damp(swayY, targetSwayY, 12, dt);
      swayYaw = damp(swayYaw, targetSwayYaw, 12, dt);
      swayPitch = damp(swayPitch, targetSwayPitch, 12, dt);
      swayRoll = damp(swayRoll, targetSwayRoll, 10, dt);

      // Walk & sprint figure-8 bob.
      if (!poseOverride && player && player.grounded && !player.sliding && player.horizSpeed > 0.25) {
        const speedNorm = clamp(player.horizSpeed / PLAYER_TUNING.walkSpeed, 0.35, 1.7);
        const freq = player.sprinting ? 10.6 : 7.8;
        bobPhase = (bobPhase + dt * freq * speedNorm) % (Math.PI * 2);
        const targetWeight = clamp(player.horizSpeed / PLAYER_TUNING.walkSpeed, 0, 1.35);
        bobWeight = damp(bobWeight, targetWeight, 10, dt);
      } else {
        bobWeight = damp(bobWeight, 0, 10, dt);
      }

      // Strafe roll tilt.
      const targetStrafeTilt = !poseOverride && player ? -player.strafeInput * 0.032 : 0;
      strafeTilt = damp(strafeTilt, targetStrafeTilt, 10, dt);

      // Landing dip impulse.
      if (!poseOverride && player && player.lastLanded && player.lastLandSpeed > 1.2) {
        landDipSpring.kick(clamp(player.lastLandSpeed / 6.5, 0, 1.8));
      }
      landDipSpring.step(dt);

      // Recoil, shift kick, and deny jolt springs.
      recoilZ.step(dt);
      recoilPitch.step(dt);
      recoilYaw.step(dt);
      recoilRoll.step(dt);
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
    applyRigTransforms();
    updateHierarchyMatrices();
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
    adsBlend = pose === 'ads' ? 1 : 0;
    sprintBlend = pose === 'sprint' ? 1 : 0;
    resetProceduralOffsets();

    // Ensure idle clip is active if we aren't seeking another clip.
    if (!frozen && currentClipName !== 'idle') {
      transitionTo('idle', 0);
      mixer.update(0);
    }

    applyRigTransforms();
    updateHierarchyMatrices();
    return getState();
  }

  /**
   * Debug freeze & seek (`__sh.vm.seek(name, seconds)`):
   * Switches to `name`, freezes mixer progression at `seconds`, evaluates bones,
   * and updates world matrices so screenshots capture exact animation frames.
   */
  function seek(name, seconds = 0) {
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
    if (name === 'reload_tac' || name === 'reload_empty') {
      resetReloadState();
      reloadState.active = true;
      reloadState.type = name;
      evaluateReloadBeats(name, clampedTime);
    } else {
      resetReloadState();
    }

    mixer.update(0);
    applyRigTransforms();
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
      vmCamera.fov = lerp(VM_FOV.hip, VM_FOV.ads, adsBlend);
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
      clip: currentClipName,
      time: currentAction ? Number(currentAction.time.toFixed(4)) : 0,
      duration: currentAction ? Number(currentAction.getClip().duration.toFixed(4)) : 0,
      frozen,
      poseOverride,
      adsBlend: Number(adsBlend.toFixed(3)),
      sprintBlend: Number(sprintBlend.toFixed(3)),
      reloading: reloadState.active,
      reloadType: reloadState.type,
      reloadCommitted: reloadState.committed,
      lastCancelResult: reloadState.lastCancelResult,
      shiftKick: Number(shiftKickSpring.value.toFixed(4)),
      denyJolt: Number(denyJoltSpring.value.toFixed(4)),
      recoilZ: Number(recoilZ.value.toFixed(4)),
      vmFov: vmCamera ? vmCamera.fov : 54,
      anchorPos: {
        x: Number(adsOffset.position.x.toFixed(4)),
        y: Number(adsOffset.position.y.toFixed(4)),
        z: Number(adsOffset.position.z.toFixed(4)),
      },
      inspectingEscapement: inspectState.enabled,
      escapement: escapement.getState(),
      materials,
    };
  }

  function dispose() {
    beatListeners.clear();
    reloadListeners.clear();
    mixer.stopAllAction();
    escapement.dispose();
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
  mixer.update(0);
  applyRigTransforms();
  updateHierarchyMatrices();

  return {
    vmAnchor,
    adsOffset,
    sprintPose,
    swayBob,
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
    playFire,
    playMelee,
    startReload,
    cancelReloadForSprint,
    cancelReloadForFire,
    setPose,
    seek,
    resume,
    setTimeline,
    inspectEscapement,
    triggerRecoil,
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
