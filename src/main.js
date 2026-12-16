import * as THREE from 'three';
import { createLoop } from './core/loop.js';
import { createSettings } from './core/settings.js';
import { createTimeController } from './core/time.js';
import { createEventBus } from './core/events.js';
import { createInput, getControlPrompts, normalizeCommand } from './core/input.js';
import { clamp } from './core/math.js';
import { AIM_ASSIST_TUNING, createAimAssistState, stepAimAssist } from './core/aimAssist.js';
import {
  buildLevelMerrow,
  LAYER_NOW,
  LAYER_SHARED,
  LAYER_THEN,
} from './world/levelMerrow.js';
import { buildRationCorridorSection } from './world/sealing/rationCorridor.js';
import { buildThenArcadeSection } from './world/sealing/thenArcade.js';
import { buildThenMarketSection } from './world/sealing/thenMarket.js';
import { buildHarbourWorksSection } from './world/sealing/harbourWorks.js';
import { createLevelDressing } from './world/levelDressing.js';
import { CHECKPOINT_STORAGE_KEY, createSealingMission } from './mission/sealing.js';
import { createEndCard } from './ui/endCard.js';
import { createShiftSystem } from './world/shift.js';
import { createAudioEngine } from './fx/audio.js';
import { createMusicDirector } from './fx/musicDirector.js';
import { createCombatFx } from './fx/fx.js';
import { createTargets } from './combat/targets.js';
import { createEnemies, ENEMY_TUNING } from './combat/enemies.js';
import { loadSoldierModel } from './combat/soldierModel.js';
import { createPickups } from './combat/pickups.js';
import { createWeapon } from './combat/weapon.js';
import { createFpsOverlay } from './ui/fpsOverlay.js';
import { createPlayer } from './player/player.js';
import { createCameraRig, horizontalToVerticalFov } from './player/camera.js';
import { createLightingRig } from './render/lighting.js';
import { createAtmosphere } from './render/atmosphere.js';
import { createPostStack } from './render/post.js';
import { warmupRenderer } from './render/warmup.js';
import { createViewmodel } from './viewmodel/viewmodel.js';
import { createHud } from './ui/hud.js';
import { createCinematicDirector } from './cinematics/director.js';
import { CUTSCENES, sceneVoiceIds } from './cinematics/scenes.js';
import { createIntroStage } from './cinematics/introSet.js';
import { loadBaseKit } from './world/sealing/baseKit.js';
import { buildPodBaySection } from './world/sealing/podBay.js';
import { createDebugHook } from './debug/hook.js';

const params = new URLSearchParams(window.location.search);
const isTestMode = params.get('test') === '1';
const isProfileMode = params.get('profile') === '1';
const isFpsMode = params.get('fps') === '1';
const missionParam = params.get('mission');
const isSandboxMode = params.get('sandbox') === '1';
// Cutscenes: off in ?test=1 sandbox runs unless ?cutscenes=1, and off everywhere with ?nocutscenes=1.
const cutscenesEnabled = params.get('nocutscenes') !== '1' && (!isTestMode || params.get('cutscenes') === '1');
const startInSealingMission = missionParam === 'sealing' || (!isTestMode && !isSandboxMode);

const canvas = document.getElementById('viewport');
const loadingScreen = document.getElementById('loading-screen');
const loadingStatus = document.getElementById('loading-status');
const playOverlay = document.getElementById('play-overlay');
const playCta = document.getElementById('play-cta');
const playStatus = document.getElementById('play-status');
const playControls = document.getElementById('play-controls');
const touchContainer = document.getElementById('touch-controls');
const hudContainer = document.getElementById('hud');

const settings = createSettings(window.location.search);
const time = createTimeController();

const appState = {
  ready: false,
  timeline: 0, // 0 = THEN (2411), 1 = NOW (2650)
  testMode: isTestMode,
  playing: isTestMode,
  pointerLocked: false,
  activeDevice: 'kbm',
  warmup: null,
};

// WebGLRenderer configured for AgX HDR post-processing and soft shadows.
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;

// Probe WebGL GPU capabilities once at boot so Auto quality selects Low on mobile/weak GPUs immediately.
settings.probeGpu(renderer);

// World scene and primary camera (layers: 0 shared, 1 THEN, 2 NOW).
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  horizontalToVerticalFov(settings.state.fov, 16 / 9),
  window.innerWidth / Math.max(1, window.innerHeight),
  0.1,
  180
);
camera.layers.disableAll();
camera.layers.enable(LAYER_SHARED);
camera.layers.enable(LAYER_THEN);

// Separate viewmodel scene and camera (FOV 54 deg, near 0.02, far 4.0 per PLAN.md section 5).
const vmScene = new THREE.Scene();
const vmCamera = new THREE.PerspectiveCamera(
  54,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.02,
  4.0
);

// Runtime world references populated during async boot().
let level = null;
let dressing = null;
let lighting = null;
let atmosphere = null;
let viewmodel = null;
let targets = null;
let enemies = null;
let pickups = null;
let fx = null;
let hud = null;
let fpsOverlay = null;
let mission = null;
let cine = null;
let activeCollision = null;

// Scratch vectors for per-frame Web Audio spatial listener sync & gamepad aim friction.
const _listenerPos = new THREE.Vector3();
const _listenerFwd = new THREE.Vector3();
const _aimCamPos = new THREE.Vector3();
const _aimCamFwd = new THREE.Vector3();
const _aimToEnemy = new THREE.Vector3();

// Two-step title: the first tap anywhere unlocks audio and starts the Outer Rim menu track,
// then the overlay shows a Play button. The Play tap starts the game (intro cutscene).
let titleAwaitingSound = true;
// The end of mission card (created on first use); while it is up the play overlay stays hidden.
let endCard = null;
const endCardUp = () => Boolean(endCard?.visible);
let titleSoundStarted = false;

function updatePlayOverlayCopy(device) {
  const prompts = getControlPrompts(device);
  if (titleAwaitingSound) {
    playCta.textContent = prompts.cta.includes('TAP') ? 'TAP FOR SOUND' : 'CLICK FOR SOUND';
    playStatus.textContent = prompts.status;
    playControls.textContent = prompts.controls;
    return;
  }
  if (titleSoundStarted) {
    playCta.textContent = 'PLAY';
    playStatus.textContent = prompts.status;
    playControls.textContent = prompts.controls;
    return;
  }
  if (playCta) playCta.textContent = prompts.cta;
  if (playStatus) playStatus.textContent = prompts.status;
  if (playControls) playControls.textContent = prompts.controls;
}

function tryFullscreenLandscape() {
  try {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (typeof req === 'function' && !document.fullscreenElement) {
      const result = req.call(el);
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    }
  } catch {
    // Silently ignore unsupported or blocked fullscreen requests.
  }

  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      const result = screen.orientation.lock('landscape');
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    }
  } catch {
    // Silently ignore unsupported or blocked orientation lock requests.
  }
}

// Unified input controller (keyboard/mouse, standard gamepad, and multi-touch).
const input = createInput({
  canvas,
  touchContainer,
  settings,
  isTestMode,
  onLockChange(locked) {
    const wasLocked = appState.pointerLocked;
    appState.pointerLocked = locked;
    if (locked) {
      settings.holdDynamicRes();
      appState.playing = true;
      hud?.setSettingsOpen(false);
      input.setGameplayActive(true);
      if (!appState.testMode && appState.ready) {
        playOverlay.classList.add('hidden');
      }
      hud?.sync();
    } else if (wasLocked || input.activeDevice === 'kbm') {
      settings.holdDynamicRes();
      appState.playing = false;
      input.setGameplayActive(false);
      if (!appState.testMode && appState.ready && !endCardUp()) {
        updatePlayOverlayCopy(input.activeDevice);
        playOverlay.classList.remove('hidden');
      }
      hud?.sync();
    }
  },
  onLockError() {
    appState.pointerLocked = false;
    if (input.activeDevice === 'kbm' && !appState.testMode && appState.ready && !endCardUp()) {
      appState.playing = false;
      input.setGameplayActive(false);
      updatePlayOverlayCopy(input.activeDevice);
      playOverlay.classList.remove('hidden');
    }
  },
  onDeviceChange(device) {
    appState.activeDevice = device;
    updatePlayOverlayCopy(device);
    hud?.sync();
  },
  onGamepadStart() {
    if (!appState.ready || appState.testMode || hud?.settingsOpen || cine?.isActive || endCardUp()) return;
    settings.holdDynamicRes();
    audio.unlock();
    appState.playing = true;
    input.setActiveDevice('gamepad');
    input.setGameplayActive(true);
    playOverlay.classList.add('hidden');
    hud?.sync();
    // Try pointer lock for desktop browser parity, but continue seamlessly if denied.
    input.requestLock();
  },
});

appState.activeDevice = input.activeDevice;
updatePlayOverlayCopy(input.activeDevice);

/** Through the hatch at the end of The Sealing: stop play and show the end card. */
function showEndCard(stats) {
  if (!endCard) {
    endCard = createEndCard({
      onReplay() {
        try {
          sessionStorage.removeItem(CHECKPOINT_STORAGE_KEY);
        } catch {}
        window.location.reload();
      },
    });
  }
  if (!appState.testMode) {
    appState.playing = false;
    input.setGameplayActive(false);
    if (input.pointerLocked) input.exitLock();
    playOverlay.classList.add('hidden');
  }
  endCard.show(stats);
  events.emit('missionComplete', stats);
  hud?.sync();
}

function pauseGameplay() {
  if (appState.testMode || !appState.ready || endCardUp()) return;
  settings.holdDynamicRes();
  appState.playing = false;
  input.setGameplayActive(false);
  if (input.pointerLocked) {
    input.exitLock();
  }
  updatePlayOverlayCopy(input.activeDevice);
  playOverlay.classList.remove('hidden');
  hud?.sync();
}

const events = createEventBus();

const player = createPlayer({
  settings,
  events,
  spawn: { x: -7.8, y: 0, z: -0.25, yaw: -1.52, pitch: 0.04 },
});

const cameraRig = createCameraRig({
  camera,
  settings,
});
cameraRig.snap(player);

// Subtle gamepad aim slowdown when the center ray passes over a live enemy in the active timeline.
// Pure scalar/scratch math with zero per-frame allocations.
const AIM_FRICTION_COS_OUTER = Math.cos((5.5 * Math.PI) / 180);
const AIM_FRICTION_COS_INNER = Math.cos((1.6 * Math.PI) / 180);
const AIM_FRICTION_MAX_DIST_SQ = 42 * 42;
function getAimFriction() {
  const list = enemies?.enemies;
  if (!list || list.length === 0) return 1.0;
  const tl = appState.timeline;
  camera.getWorldPosition(_aimCamPos);
  camera.getWorldDirection(_aimCamFwd);
  let bestDot = AIM_FRICTION_COS_OUTER;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e.active || e.timeline !== tl || e.state === 'DEAD') continue;
    const dx = e.pos.x - _aimCamPos.x;
    const dy = e.pos.y + 1.25 - _aimCamPos.y;
    const dz = e.pos.z - _aimCamPos.z;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq < 0.25 || dSq > AIM_FRICTION_MAX_DIST_SQ) continue;
    const invD = 1 / Math.sqrt(dSq);
    const dot = (dx * _aimCamFwd.x + dy * _aimCamFwd.y + dz * _aimCamFwd.z) * invD;
    if (dot > bestDot) bestDot = dot;
  }
  if (bestDot <= AIM_FRICTION_COS_OUTER) return 1.0;
  const t = Math.min(
    1,
    (bestDot - AIM_FRICTION_COS_OUTER) / (AIM_FRICTION_COS_INNER - AIM_FRICTION_COS_OUTER)
  );
  // Slow stick turn up to 42% near target center so controller tracking feels locked-in like BVS.
  return 1.0 - t * 0.42;
}

// Controller and touch aim assist (see core/aimAssist.js). Mouse aim is never assisted.
const aimAssistState = createAimAssistState();
const _assistBest = { id: null, yaw: 0, pitch: 0, distance: 0 };
const _assistArgs = { dt: 0, viewYaw: 0, viewPitch: 0, adsBlend: 0, steering: false, adsPressed: false, scale: 1, best: null };
const _assistEye = new THREE.Vector3();
const _assistAim = new THREE.Vector3();
const _assistDir = new THREE.Vector3();
function getAimAssist(dt, cmd, viewYaw, viewPitch, adsBlend) {
  const device = input.activeDevice;
  const list = enemies?.enemies;
  let best = null;
  if ((device === 'gamepad' || device === 'touch') && list && list.length && activeCollision && !player.dead) {
    const tl = appState.timeline;
    _assistEye.set(player.pos.x, player.pos.y + player.targetEyeHeight, player.pos.z);
    let bestOff = AIM_ASSIST_TUNING.snapConeRad;
    let bestEnemy = null;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.active || e.timeline !== tl || e.state === 'DEAD' || !e.getWorldAimPoint) continue;
      e.getWorldAimPoint(_assistAim);
      const dx = _assistAim.x - _assistEye.x;
      const dy = _assistAim.y - _assistEye.y;
      const dz = _assistAim.z - _assistEye.z;
      const flat = Math.hypot(dx, dz);
      const dist = Math.hypot(flat, dy);
      if (dist < 1 || dist > AIM_ASSIST_TUNING.maxDistance) continue;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, flat);
      let offYaw = yaw - viewYaw;
      if (offYaw > Math.PI) offYaw -= Math.PI * 2;
      else if (offYaw < -Math.PI) offYaw += Math.PI * 2;
      const off = Math.hypot(offYaw, pitch - viewPitch);
      if (off >= bestOff) continue;
      bestOff = off;
      bestEnemy = e;
      _assistBest.id = e.id;
      _assistBest.yaw = yaw;
      _assistBest.pitch = pitch;
      _assistBest.distance = dist;
    }
    if (bestEnemy) {
      // Only through clear air: one raycast for the chosen soldier.
      _assistDir.set(-Math.sin(_assistBest.yaw) * Math.cos(_assistBest.pitch), Math.sin(_assistBest.pitch), -Math.cos(_assistBest.yaw) * Math.cos(_assistBest.pitch));
      const wall = activeCollision.raycast(_assistEye, _assistDir, _assistBest.distance - 0.3);
      if (!wall) best = _assistBest;
    }
  }
  const steering = Boolean(cmd && (cmd.padX || cmd.padY || cmd.moveX || cmd.moveZ || cmd.lookX || cmd.lookY));
  _assistArgs.dt = dt;
  _assistArgs.viewYaw = viewYaw;
  _assistArgs.viewPitch = viewPitch;
  _assistArgs.adsBlend = adsBlend;
  _assistArgs.steering = steering;
  _assistArgs.adsPressed = Boolean(cmd?.adsPressed);
  _assistArgs.scale = device === 'touch' ? AIM_ASSIST_TUNING.touchScale : 1;
  _assistArgs.best = best;
  return stepAimAssist(aimAssistState, _assistArgs);
}

const playerTickHelpers = {
  consumeRecoilPullDown(dy) {
    return cameraRig.consumeRecoilPullDown(dy);
  },
  getAimFriction,
  getAimAssist,
};

// Subtle camera flinch on player damage (distinct from shift, which never shakes).
events.on('playerDamaged', (ev) => {
  const dirSign = ev.yaw >= 0 ? 1 : -1;
  cameraRig.addDamageKick(-0.015, dirSign * 0.022);
});

// Build post-processing composer stack.
const post = createPostStack({
  renderer,
  scene,
  camera,
  vmScene,
  vmCamera,
  settings,
  width: window.innerWidth,
  height: window.innerHeight,
});
post.setTimeline(appState.timeline);

if (isFpsMode) {
  fpsOverlay = createFpsOverlay({
    renderer,
    settings,
    post,
    getLoop: () => loop,
  });
}

// Web Audio engine (preloaded shift/gun/hit/enemy samples, positional panners, dual ambience beds).
const audio = createAudioEngine({ initialTimeline: appState.timeline, settings });

// Sexton-45 weapon state machine (30/120 ammo, hitscan, spread, 10-shot recoil, clip-synced reload).
const weapon = createWeapon({
  player,
  cameraRig,
  getViewmodel: () => viewmodel,
  getCollision: () => activeCollision,
  getTargets: () => targets,
  getEnemies: () => enemies,
  getFx: () => fx,
  audio,
  events,
  input,
  getTimeline: () => appState.timeline,
});

const musicDirector = createMusicDirector({
  audio,
  player,
  getEnemies: () => enemies,
  getTimeline: () => appState.timeline,
  isCinematic: () => Boolean(cine?.isActive),
  isLive: () => appState.ready && (appState.playing || appState.testMode),
  getMission: () => mission,
  isMenu: () => !appState.testMode && !playOverlay.classList.contains('hidden'),
});

/**
 * Performs the instant world swap (no load, no compile):
 * camera layer flip + active CollisionWorld swap + shared light pool + fog/env + AO history reset.
 */
function applyTimelineSwap(timeline) {
  const next = timeline === 1 || timeline === 'NOW' ? 1 : 0;
  appState.timeline = next;

  camera.layers.disableAll();
  camera.layers.enable(LAYER_SHARED);
  camera.layers.enable(next === 0 ? LAYER_THEN : LAYER_NOW);

  if (level) {
    activeCollision = next === 0 ? level.collision.then : level.collision.now;
  }
  if (lighting) {
    lighting.setTimeline(next);
  }
  if (viewmodel) {
    viewmodel.setTimeline(next);
  }

  post.resetTemporalHistory();
  return next;
}

let loop = null;

// U4/U13 shift state machine (buffer, lockout, 0.6 m clearance, denial ghost wireframe, shift surge).
const shift = createShiftSystem({
  scene,
  player,
  cameraRig,
  post,
  audio,
  input,
  time,
  getLevel: () => level,
  getFrame: () => (loop ? loop.telemetry.frameCount : 0),
  applyTimelineSwap,
  initialTimeline: appState.timeline,
});

// Wire shift/deny feedback onto the viewmodel rig & Escapement (never resets reload or clips).
shift.on('shift', (payload) => {
  viewmodel?.triggerShiftKick(payload);
});
shift.on('deny', (payload) => {
  viewmodel?.triggerDenyJolt(payload);
});

// U8 military sci-fi DOM HUD, hitmarkers, shift meter, death screen, and settings drawer.
hud = createHud({
  container: hudContainer,
  playOverlay,
  settings,
  input,
  player,
  shift,
  weapon,
  post,
  events,
  getEnemies: () => enemies,
  getPickups: () => pickups,
  getCamera: () => camera,
  getCollision: () => activeCollision,
  getTimeline: () => appState.timeline,
  isPlaying: () => appState.playing || appState.testMode,
  onInspect() {
    if (!appState.ready || player.dead) return;
    audio.unlock();
    if (!appState.playing) {
      appState.playing = true;
      input.setGameplayActive(true);
      playOverlay.classList.add('hidden');
      if (input.activeDevice === 'kbm' && !appState.testMode) {
        input.requestLock();
      }
      hud?.sync();
    }
    viewmodel?.startInspect?.();
  },
});

// Sync shadow map size, atmosphere, and texture tier whenever quality changes via HUD settings, Auto governor, or debug API.
settings.onChange((state, changedKey) => {
  if (changedKey === 'quality') {
    lighting?.updateShadowResolution();
    atmosphere?.setQuality?.(state.quality);
    level?.setQuality?.(state.quality);
    level?.extensions?.['sealing-pod']?.setQuality(state.quality);
    enemies?.setQuality?.(state.quality);
    viewmodel?.setQuality(state.quality);
    hud?.sync();
  } else if (changedKey === 'dynamicRes') {
    lighting?.updateShadowResolution();
    atmosphere?.resize?.(
      window.innerHeight || 720,
      Math.min(window.devicePixelRatio || 1, settings.getMaxPixelRatio())
    );
  }
});

/**
 * Silent timeline jump for boot and debug vantage switches (`window.__sh.setTimeline`).
 * Does not fire shift arrival flash/sweep/audio SFX.
 */
function applyTimeline(timeline, { renderNow = false } = {}) {
  const next = applyTimelineSwap(timeline);
  time.reset();
  audio.setTimeScale(1.0);
  post.setTimeline(next);
  shift.syncTimeline(next);
  audio.setTimelineImmediate(next);
  hud?.sync();

  if (renderNow && appState.ready) {
    post.render(1 / 60);
  }

  return next;
}

function respawnPlayer() {
  if (!level) return;
  if (mission?.isActive && mission.handleRespawn()) {
    return;
  }
  time.reset();
  audio.setTimeScale(1.0);
  player.resetHealth();
  player.resetArmor();
  player.teleport(
    level.spawn.x,
    level.spawn.y,
    level.spawn.z,
    level.spawn.yaw,
    level.spawn.pitch,
    activeCollision
  );
  cameraRig.snap(player);
  lighting?.invalidateShadows?.();
  weapon.reset();
  targets?.resetAll();
  enemies?.resetAll();
  pickups?.resetAll();
  post.setDeathFade(0);

  events.emit('playerRespawned', {
    health: player.health,
    maxHealth: player.maxHealth,
    spawn: { ...level.spawn },
    timeline: appState.timeline,
  });
}

function resolveShiftStage(dt, cmd) {
  // Always handled FIRST in the tick before player movement (PLAN.md section 2).
  // Input is locked while dead.
  shift.tick(dt, player.dead || cine?.isActive ? null : cmd, loop ? loop.telemetry.frameCount : 0);
}

function tickPlayerStage(dt, cmd) {
  if (!activeCollision) return;
  player.tick(dt, player.dead || cine?.isActive ? null : cmd, activeCollision, playerTickHelpers);
  if (player.readyToRespawn) {
    respawnPlayer();
  }
}

function tickCombatStage(dt, cmd) {
  // Player weapon responsiveness stays on real dt; world actors/targets use global timeScale.
  const cineActive = Boolean(cine?.isActive);
  weapon.tick(dt, player.dead || cineActive ? null : cmd);
  // The world holds still behind the title and pause overlay, so nobody is shot before pressing play.
  // Cutscenes freeze enemies, AI and mission timers the same way.
  const worldDt = !cineActive && (appState.playing || appState.testMode) ? time.scaleDt(dt) : 0;
  if (targets) {
    targets.tick(worldDt);
  }
  if (enemies) {
    enemies.tick(worldDt, appState.timeline);
  }
  pickups?.tick(worldDt, appState.timeline);
  if (mission) {
    mission.tick(worldDt);
    // A set piece that plays under a cutscene (the finale's sendoff) keeps moving while the rest holds.
    if (cineActive && (appState.playing || appState.testMode)) mission.tickCinematic?.(time.scaleDt(dt));
  }
}

function tickPresentationStage(dt, cmd) {
  const worldDt = time.scaleDt(dt);
  cameraRig.tick(dt, player);
  // Cutscene director owns the camera while a scene plays (and blends it back afterwards).
  if (cine) {
    cine.tick(dt);
    cine.applyCamera();
  }
  // The pod room only looks down the sealed ration corridor, so drop what it cannot see.
  syncSealedView();
  // Same fade uniform for dying, waking up at the start of the mission, and cutscene dips to black.
  post.setDeathFade(
    player.dead ? player.deathProgress : Math.max(mission?.wakeFade ?? 0, cine?.fade ?? 0)
  );

  // Sync Web Audio spatial listener with world camera for positional enemy gunfire.
  camera.updateMatrixWorld();
  camera.getWorldPosition(_listenerPos);
  camera.getWorldDirection(_listenerFwd);
  audio.updateListener(_listenerPos, _listenerFwd, camera.up);

  if (viewmodel) {
    const cineActive = Boolean(cine?.isActive);
    if (!player.dead && !cineActive && cmd?.meleePressed) {
      viewmodel.playMelee();
    }
    if (cineActive) viewmodel.cancelInspect('cinematic');
    viewmodel.tick(dt, player, player.dead || cineActive ? null : cmd, {
      hitstopFrozen: time.isHitstop,
      bobPhase: cameraRig.bobPhase,
    });
    // The inspect's camera follow and kicks; they land on the next camera tick.
    cameraRig.setViewTilt(viewmodel.viewTilt);
    const kick = viewmodel.takeViewKick();
    if (kick) cameraRig.addViewPunch(kick.pitch, kick.roll);
  }
  if (fx) {
    fx.tick(worldDt, dt);
  }
  if (lighting) {
    lighting.tick(worldDt, camera);
  }
  if (level?.tick) {
    level.tick(worldDt);
  }
  if (atmosphere) {
    atmosphere.tick(worldDt);
  }
  dressing?.tick(worldDt, { timeline: appState.timeline });
  cine?.lateTick();
  post.tickEffects(dt);
  shift.tickEffects(dt);
  audio.setAmbienceAllowed(appState.playing || appState.testMode);
  audio.tick(dt, time.scale);
  musicDirector.tick(dt);
  {
    // Ambience ducks while troopers are fighting the player (zero-allocation scan over live array).
    const list = enemies?.enemies;
    let fighting = false;
    if (list) {
      const px = player.pos.x;
      const pz = player.pos.z;
      const tl = appState.timeline;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e.active || e.timeline !== tl || e.state === 'IDLE' || e.state === 'DEAD') continue;
        const dx = e.pos.x - px;
        const dz = e.pos.z - pz;
        if (dx * dx + dz * dz <= 35 * 35) {
          fighting = true;
          break;
        }
      }
    }
    audio.setAmbienceFight?.(fighting);
  }
  hud?.tick(dt);

  // Advance hitstop / time-slow envelope at end of tick so every system saw this frame's scale.
  time.advance(dt);
}

// Fixed-order rAF loop (PLAN.md section 2).
loop = createLoop({
  sampleInput(dt) {
    const cmd = input.sample(dt);
    if (cmd.pausePressed && appState.playing && !appState.testMode && appState.ready) {
      pauseGameplay();
    }
    return cmd;
  },
  resolveShift: resolveShiftStage,
  tickPlayer: tickPlayerStage,
  tickCombat: tickCombatStage,
  tickPresentation: tickPresentationStage,
  render(dt) {
    lighting?.scheduleShadows?.(camera.position);
    post.render(dt);
  },
  onFrameSample(frameDeltaMs, workMs) {
    fpsOverlay?.update(frameDeltaMs, workMs);
    if (appState.ready) {
      settings.recordFrameTime(frameDeltaMs);
      if ((appState.playing || appState.testMode) && !cine?.isActive) {
        settings.adaptFrameTime(frameDeltaMs * 0.001);
      }
    }
  },
});

if (isProfileMode) {
  loop.setProfiling(true);
  post.setProfiling(true);
}

/**
 * Deterministic fixed-step simulation driver for automated movement tests
 * (`window.__sh.simulate(cmd, seconds)`). Runs the exact frame order without
 * waiting on wall-clock rAF timing, then renders one frame so screenshots match.
 */
function simulate(cmdOrFn = {}, seconds = 0.5, stepDt = 1 / 60, options = {}) {
  const renderNow = options?.renderNow !== false;
  const dt = clamp(Number(stepDt) || 1 / 60, 1 / 240, 0.05);
  const totalSeconds = Math.max(0, Number(seconds) || 0);
  const steps = Math.max(1, Math.round(totalSeconds / dt));
  const isFn = typeof cmdOrFn === 'function';
  const scratchCmd = normalizeCommand();

  const start = { ...player.getState(), ...cameraRig.getState() };
  let maxY = player.pos.y;
  let minY = player.pos.y;
  let maxHorizSpeed = player.horizSpeed;
  let maxSpeed = player.speed;
  let maxFov = camera.fov;
  let minFov = camera.fov;
  let landedCount = 0;
  let hitWallCount = 0;
  let steppedUpCount = 0;
  let elapsed = 0;

  for (let i = 0; i < steps; i++) {
    const raw = isFn ? cmdOrFn(elapsed, i) || {} : cmdOrFn || {};
    normalizeCommand(raw, scratchCmd);

    if (!isFn) {
      // Static command object: edge triggers fire on step 0 only.
      if (i === 0) {
        if (raw.jump && raw.jumpPressed !== false) scratchCmd.jumpPressed = true;
        if (raw.crouch && raw.crouchPressed !== false) scratchCmd.crouchPressed = true;
        if (raw.shift && raw.shiftPressed !== false) scratchCmd.shiftPressed = true;
        if (raw.reload && raw.reloadPressed !== false) scratchCmd.reloadPressed = true;
        if (raw.melee && raw.meleePressed !== false) scratchCmd.meleePressed = true;
        if (raw.inspect && raw.inspectPressed !== false) scratchCmd.inspectPressed = true;
        if (raw.fire && raw.firePressed !== false) scratchCmd.firePressed = true;
        if (raw.weapon1 && raw.weapon1Pressed !== false) scratchCmd.weapon1Pressed = true;
        if (raw.weapon2 && raw.weapon2Pressed !== false) scratchCmd.weapon2Pressed = true;
        if (raw.weaponNext && raw.weaponNextPressed !== false) scratchCmd.weaponNextPressed = true;
      } else {
        scratchCmd.weapon1Pressed = false;
        scratchCmd.weapon2Pressed = false;
        scratchCmd.weaponNextPressed = false;
        scratchCmd.jumpPressed = false;
        scratchCmd.crouchPressed = false;
        scratchCmd.sprintPressed = false;
        scratchCmd.adsPressed = false;
        scratchCmd.firePressed = false;
        scratchCmd.reloadPressed = false;
        scratchCmd.shiftPressed = false;
        scratchCmd.meleePressed = false;
        scratchCmd.inspectPressed = false;
        scratchCmd.interrupt = false;
        scratchCmd.shiftReleased = false;
      }
    }

    loop.telemetry.frameCount += 1;
    loop.telemetry.elapsedSeconds += dt;
    loop.telemetry.lastDt = dt;

    resolveShiftStage(dt, scratchCmd);
    tickPlayerStage(dt, scratchCmd);
    tickCombatStage(dt, scratchCmd);
    tickPresentationStage(dt, scratchCmd);

    elapsed += dt;
    if (player.pos.y > maxY) maxY = player.pos.y;
    if (player.pos.y < minY) minY = player.pos.y;
    const hSpeed = player.horizSpeed;
    const fSpeed = player.speed;
    if (hSpeed > maxHorizSpeed) maxHorizSpeed = hSpeed;
    if (fSpeed > maxSpeed) maxSpeed = fSpeed;
    if (camera.fov > maxFov) maxFov = camera.fov;
    if (camera.fov < minFov) minFov = camera.fov;
    if (player.lastLanded) landedCount += 1;
    if (player.lastHitWall) hitWallCount += 1;
    if (player.lastSteppedUp) steppedUpCount += 1;
  }

  if (renderNow) {
    post.render(dt);
  }

  const end = { ...player.getState(), ...cameraRig.getState() };
  return {
    steps,
    elapsed: Number(elapsed.toFixed(4)),
    start,
    end,
    maxY: Number(maxY.toFixed(4)),
    minY: Number(minY.toFixed(4)),
    maxHorizSpeed: Number(maxHorizSpeed.toFixed(4)),
    maxSpeed: Number(maxSpeed.toFixed(4)),
    maxFov: Number(maxFov.toFixed(3)),
    minFov: Number(minFov.toFixed(3)),
    landedCount,
    hitWallCount,
    steppedUpCount,
    timeline: appState.timeline,
    shift: shift.getState(),
    shiftFx: post.getShiftFxState(),
    weapon: weapon.getState(),
  };
}

function syncSealedView() {
  const inPodRoom = level?.extensions?.['sealing-pod']?.updateView(camera) ?? false;
  const inSealedWest =
    inPodRoom ||
    (appState.timeline === 1 && camera.position.x < -20.5 && Math.abs(camera.position.z) < 26);
  level?.setSealedView(inSealedWest);
  // Zone culling: the harbour is drawn only from the city eastwards, and the whole city block is
  // skipped once the player is sealed into the NOW harbour behind the pump gallery door.
  const harbour = level?.extensions?.['sealing-s4'];
  if (harbour) {
    harbour.setVisible(!inSealedWest && camera.position.x > -17, camera.position.x);
    level.setCityHidden?.(appState.timeline === 1 && harbour.backDoorShut && camera.position.x > 27.0);
  }
  dressing?.setSealedView?.(inSealedWest, { inPodRoom });
  atmosphere?.setSealedView?.(inSealedWest);
  pickups?.setSealedView?.(inSealedWest);
  if (enemies?.updateViewLod) {
    enemies.updateViewLod(camera.position, inSealedWest, inPodRoom);
  } else {
    enemies?.setFarDetail?.(inPodRoom);
  }
  targets?.setVisible(!inPodRoom);
  return inPodRoom;
}

// Expose window.__sh debug and verification hook.
createDebugHook({
  renderer,
  post,
  loop,
  settings,
  time,
  input,
  events,
  state: appState,
  player,
  cameraRig,
  shift,
  audio,
  weapon,
  hud,
  getCollision: () => activeCollision,
  getLevel: () => level,
  getLighting: () => lighting,
  getAtmosphere: () => atmosphere,
  getViewmodel: () => viewmodel,
  getTargets: () => targets,
  getEnemies: () => enemies,
  getPickups: () => pickups,
  getFx: () => fx,
  getMission: () => mission,
  getCinematics: () => cine,
  simulate,
  onTeleport() {
    syncSealedView();
    lighting?.invalidateShadows?.();
    level?.extensions?.['sealing-pod']?.updateLights?.(lighting, player);
    dressing?.tick?.(0, { timeline: appState.timeline });
  },
  onFire(n = 1, options = {}) {
    const count = Math.max(1, Math.floor(Number(n) || 1));
    const hitsBefore = weapon.getState().hits;
    let fired = 0;
    let lastShot = null;

    for (let i = 0; i < count; i++) {
      const st = weapon.getState();
      if (st.reloading && !(st.ammo > 0 && (st.reloadType === 'reload_tac' || st.reloadCommitted))) {
        break;
      }
      if (st.ammo <= 0) {
        if (i === 0) {
          weapon.tick(0, { fire: true, firePressed: true });
        }
        break;
      }

      lastShot = weapon.fireRound({
        spreadScale: options.spreadScale ?? 1.0,
      });
      if (!lastShot.fired) break;
      fired += 1;

      const stepDt = count > 1 ? weapon.tuning.fireInterval : 1 / 60;
      targets?.tick(stepDt);
      enemies?.tick(stepDt, appState.timeline);
      cameraRig.tick(stepDt, player);
      viewmodel?.tick(stepDt, player, null, { bobPhase: cameraRig.bobPhase });
      fx?.tick(stepDt);
    }

    if (options.renderNow !== false && appState.ready) {
      post.render(1 / 60);
    }
    hud?.sync();

    const afterState = weapon.getState();
    return {
      ok: fired > 0,
      requested: count,
      fired,
      hits: afterState.hits - hitsBefore,
      lastShot,
      weapon: afterState,
    };
  },
  onReload(options = {}) {
    const result = weapon.startReload();
    hud?.sync();
    if (options.renderNow !== false && appState.ready) {
      post.render(1 / 60);
    }
    return { ...result, weapon: weapon.getState() };
  },
  onShift(options = {}) {
    const frame = loop.telemetry.frameCount;
    const result = shift.attemptShift({
      targetTimeline: options.targetTimeline ?? null,
      frame,
      requestFrame: frame,
      respectLockout: Boolean(options.respectLockout),
    });
    hud?.sync();
    if (options.renderNow !== false && appState.ready) {
      post.render(0);
    }
    return result;
  },
  onTimelineChange(timeline) {
    return applyTimeline(timeline, { renderNow: true });
  },
  onQualityChange(tier) {
    lighting?.updateShadowResolution();
    atmosphere?.setQuality?.(tier);
    level?.setQuality?.(tier);
    level?.extensions?.['sealing-pod']?.setQuality(tier);
    enemies?.setQuality?.(tier);
    viewmodel?.setQuality(tier);
  },
});

// Music and sound on or off: the round touch button (sh-touch-tap) and the M key.
function toggleMute() {
  const muted = audio.setMuted(!audio.isMuted());
  window.dispatchEvent(new CustomEvent('sh-mute-changed', { detail: { muted } }));
}
window.addEventListener('sh-touch-tap', (event) => {
  if (event?.detail?.action === 'mute') toggleMute();
});
window.addEventListener('keydown', (event) => {
  if (event.code === 'KeyM' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) toggleMute();
});

// Every gesture unlocks: iOS can interrupt the context at any time. Capture phase, so overlays
// that stop propagation do not get in the way.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
  window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
}

// Play overlay wiring: touch starts directly without pointer lock; desktop uses pointer lock.
let lastOverlayPointerType = null;

playOverlay.addEventListener('pointerdown', (event) => {
  lastOverlayPointerType = event.pointerType || null;
  event.stopPropagation();
});

function handleOverlayActivate() {
  // Inside the tap gesture: unlock and resume the AudioContext (iPhone Safari needs this).
  audio.unlock();
  if (titleAwaitingSound && !appState.testMode && appState.ready && !hud?.settingsOpen) {
    titleAwaitingSound = false;
    titleSoundStarted = true;
    lastOverlayPointerType = null;
    musicDirector.startMenu();
    updatePlayOverlayCopy(input.activeDevice);
    return;
  }
  titleSoundStarted = false;
  if (!appState.testMode && appState.ready) musicDirector.startMenu();
  if (appState.testMode || !appState.ready || hud?.settingsOpen) return;

  const isTouchTap =
    lastOverlayPointerType === 'touch' ||
    (lastOverlayPointerType !== 'mouse' && input.isTouchDevice);
  lastOverlayPointerType = null;

  if (isTouchTap) {
    settings.holdDynamicRes();
    appState.playing = true;
    input.setActiveDevice('touch');
    input.setGameplayActive(true);
    playOverlay.classList.add('hidden');
    hud?.sync();
    tryFullscreenLandscape();
    return;
  }

  settings.holdDynamicRes();
  input.setActiveDevice('kbm');
  input.requestLock();
}

playOverlay.addEventListener('click', (event) => {
  event.stopPropagation();
  handleOverlayActivate();
});
playOverlay.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    lastOverlayPointerType = 'mouse';
    handleOverlayActivate();
  }
});

// Responsive viewport resize handling.
window.addEventListener('resize', () => {
  const width = window.innerWidth;
  const height = Math.max(1, window.innerHeight);
  const aspect = width / height;

  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  vmCamera.aspect = aspect;
  vmCamera.updateProjectionMatrix();
  post.resize(width, height);
  atmosphere?.resize?.(height, Math.min(window.devicePixelRatio || 1, settings.getMaxPixelRatio()));
});

// Bootstrap: load HDRIs, PBR textures, Merrow block, and authored arms GLB, warm shaders, then start loop.
async function boot() {
  loadingStatus.textContent = 'Loading environments, Merrow block, and arms...';

  // The context exists as soon as preload() is called; decoding works before any gesture.
  const samplesReady = audio.preload();
  if (cutscenesEnabled) {
    // Not awaited: the intro should have its sound ready, without holding up the Play screen.
    audio.preloadScore();
    audio.preloadVoices(sceneVoiceIds(CUTSCENES.intro));
  }

  const [loadedLighting, loadedLevel, loadedViewmodel, , soldierAsset] = await Promise.all([
    createLightingRig({ renderer, scene, vmScene, settings }),
    // Extensions build synchronously, so the base kit models load first.
    loadBaseKit().then(() =>
      buildLevelMerrow({
        renderer,
        scene,
        settings,
        extensions: [buildRationCorridorSection, buildPodBaySection, buildThenArcadeSection, buildThenMarketSection, buildHarbourWorksSection],
      })
    ),
    createViewmodel({ vmScene, vmCamera, renderer, initialTimeline: appState.timeline, quality: settings.quality }),
    samplesReady,
    // Animated enemy soldier GLB; resolves null on failure so enemies fall back to primitives.
    loadSoldierModel({ height: ENEMY_TUNING.height, quality: settings.quality }),
  ]);

  lighting = loadedLighting;
  level = loadedLevel;
  viewmodel = loadedViewmodel;
  activeCollision = level.collision.then;

  // Blender prop dressing, storm, fire, fog and reflections (before warmup so shaders compile once).
  dressing = await createLevelDressing({
    renderer,
    scene,
    camera,
    level,
    post,
    audio,
    settings,
    onBeforeDepthExtra: () => {
      enemies?.setDepthProxy?.(true);
      level?.extensions?.['sealing-pod']?.setDepthProxy?.(true);
    },
    onAfterDepthExtra: () => {
      enemies?.setDepthProxy?.(false);
      level?.extensions?.['sealing-pod']?.setDepthProxy?.(false);
    },
  });

  // Build lightweight per-timeline atmosphere (THEN drifting petals, NOW dust motes, lamp light cards).
  atmosphere = createAtmosphere({ scene, settings });
  atmosphere.resize(
    window.innerHeight || 720,
    Math.min(window.devicePixelRatio || 1, settings.getMaxPixelRatio())
  );

  // Build reactive range targets, pooled combat FX, and 6 salvage-crew enemies (4 NOW, 2 THEN).
  targets = createTargets({ scene });
  fx = createCombatFx({ scene, vmScene, camera, vmCamera, lighting, viewmodel });
  enemies = createEnemies({
    scene,
    getLevel: () => level,
    player,
    fx,
    audio,
    events,
    soldierAsset,
    quality: settings.quality,
  });
  pickups = createPickups({ scene, player, audio, events });
  weapon.attachViewmodel(viewmodel);

  level.extensions['sealing-pod']?.setQuality(settings.quality);
  const introStage = createIntroStage({ scene, lighting, getTier: () => settings.quality });
  if (cutscenesEnabled) await introStage.load();

  cine = createCinematicDirector({
    stage: introStage,
    camera,
    cameraRig,
    player,
    vmScene,
    hud,
    input,
    audio,
    settings,
    getEnemies: () => enemies,
    isPlaying: () => appState.playing || appState.testMode,
    enabled: cutscenesEnabled,
  });

  mission = createSealingMission({
    cutscenes: cine,
    level,
    player,
    cameraRig,
    weapon,
    targets,
    enemies,
    pickups,
    shift,
    hud,
    lighting,
    post,
    time,
    audio,
    events,
    input,
    applyTimeline,
    getTimeline: () => appState.timeline,
    getCollision: () => activeCollision,
    onComplete: showEndCard,
  });

  player.teleport(
    level.spawn.x,
    level.spawn.y,
    level.spawn.z,
    level.spawn.yaw,
    level.spawn.pitch,
    activeCollision
  );
  cameraRig.snap(player);

  // Capture the reflection probes under NOW lighting, then start in THEN (2411).
  applyTimeline(1, { renderNow: false });
  dressing.captureReflections();
  applyTimeline(0, { renderNow: false });

  loadingStatus.textContent = 'Warming shaders and post pipeline...';

  appState.warmup = await warmupRenderer({
    renderer,
    scene,
    camera,
    vmScene,
    vmCamera,
    post,
    lighting,
    beforeWarmup() {
      shift.setWarmupVisible(true, camera);
      viewmodel?.setWarmupVisible(true);
      fx?.setWarmupVisible(true, camera);
      enemies?.setWarmupVisible(true, camera);
      pickups?.setWarmupVisible(true, camera);
      level?.extensions?.['sealing-pod']?.setWarmupVisible(true);
      level?.extensions?.['sealing-s2']?.setWarmupVisible?.(true);
      level?.extensions?.['sealing-s3']?.setWarmupVisible?.(true);
      level?.extensions?.['sealing-s4']?.setWarmupVisible?.(true);
      if (cutscenesEnabled) introStage.setWarmupVisible(true, camera);
      post.uniforms.uFlash.value = 0.12;
      post.uniforms.uSweepIntensity.value = 0.5;
      post.uniforms.uSweepProgress.value = 0.5;
      post.uniforms.uShockwaveProgress.value = 0.45;
      post.uniforms.uShockwaveStrength.value = 0.85;
      post.uniforms.uSurgeProgress.value = 0.4;
      post.uniforms.uSurgeIntensity.value = 0.85;
      post.uniforms.uTickStep.value = 0.25;
      post.uniforms.uTickStepDecay.value = 0.6;
    },
    afterWarmup() {
      shift.setWarmupVisible(false, camera);
      viewmodel?.setWarmupVisible(false);
      fx?.setWarmupVisible(false, camera);
      enemies?.setWarmupVisible(false, camera);
      pickups?.setWarmupVisible(false);
      level?.extensions?.['sealing-pod']?.setWarmupVisible(false);
      level?.extensions?.['sealing-s2']?.setWarmupVisible?.(false);
      level?.extensions?.['sealing-s3']?.setWarmupVisible?.(false);
      level?.extensions?.['sealing-s4']?.setWarmupVisible?.(false);
      if (cutscenesEnabled) introStage.setWarmupVisible(false, camera);
      post.uniforms.uFlash.value = 0.0;
      post.uniforms.uSweepIntensity.value = 0.0;
      post.uniforms.uSweepProgress.value = 0.0;
      post.uniforms.uShockwaveProgress.value = 0.0;
      post.uniforms.uShockwaveStrength.value = 0.0;
      post.uniforms.uSurgeProgress.value = 0.0;
      post.uniforms.uSurgeIntensity.value = 0.0;
      post.uniforms.uTickStep.value = 0.0;
      post.uniforms.uTickStepDecay.value = 0.0;
    },
    warmFrames: 2,
  });

  // Clear warmup AO history before the first live frame.
  post.resetTemporalHistory();
  audio.unlock();

  // Start "The Sealing" mission on normal launch or ?mission=sealing; keep ?test=1 in Merrow sandbox.
  if (startInSealingMission && mission) {
    mission.start({ useSavedCheckpoint: true, renderNow: false });
  }

  // Play authored weapon draw animation on start (enters EQUIP weapon state).
  weapon.startEquip();

  loadingScreen.classList.add('hidden');
  if (!appState.testMode) {
    appState.playing = false;
    input.setGameplayActive(false);
    updatePlayOverlayCopy(input.activeDevice);
    playOverlay.classList.remove('hidden');
  } else {
    appState.playing = true;
    input.setGameplayActive(true);
  }
  hud?.sync();

  loop.start();
  appState.ready = true;
}

boot().catch((error) => {
  console.error('SECOND HAND boot failed:', error);
  loadingStatus.textContent = 'Initialization failed. Check console for details.';
});
