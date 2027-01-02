import * as THREE from 'three';
import { createLoop } from './core/loop.js';
import { createSettings } from './core/settings.js';
import { createTimeController } from './core/time.js';
import { createEventBus } from './core/events.js';
import { createInput, getControlPrompts, normalizeCommand } from './core/input.js';
import { clamp } from './core/math.js';
import { LAYER_NOW, LAYER_SHARED, LAYER_THEN } from './world/layers.js';
import { createEndCard } from './ui/endCard.js';
import { createShiftSystem } from './world/shift.js';
import { createShiftBleed } from './world/bleedGhosts.js';
import { createAudioEngine } from './fx/audio.js';
import { createMusicDirector } from './fx/musicDirector.js';
import { createCombatFx } from './fx/fx.js';
import { createTargets } from './combat/targets.js';
import { createEnemies, ENEMY_TUNING } from './combat/enemies.js';
import { loadSoldierModel } from './combat/soldierModel.js';
import { createPickups } from './combat/pickups.js';
import { createWeapon } from './combat/weapon.js';
import { createArsenalStore, loadoutFor } from './combat/arsenal.js';
import { MISSION_IDS, RELEASED_IDS, missionById, nextReleased, endCardFor, thenDates, titleMissions } from './mission/registry.js';
import { createShiftModes } from './world/shiftModes.js';
import { createEraGhost } from './render/eraGhost.js';
import { createCast } from './cast/index.js';
import { createPairs } from './combat/pairs.js';
import { characterById } from './player/characters.js';
import { createCampaignProgress, describeEntry } from './core/campaignProgress.js';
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
import { createSceneFx } from './cinematics/sceneFx.js';
import { hitStopSeconds, tetherTrauma } from './viewmodel/feelConfig.js';
import { createDebugHook } from './debug/hook.js';
import { createLoadingScreen } from './ui/loadingScreen.js';
import { FAILED_TEXT, createStaleDeployRecovery, isChunkLoadError } from './core/staleDeploy.js';
import { bindContextRecovery } from './render/contextRecovery.js';
import { releaseSceneCanvases } from './render/canvasMemory.js';

const params = new URLSearchParams(window.location.search);
const isTestMode = params.get('test') === '1';
const isProfileMode = params.get('profile') === '1';
const isFpsMode = params.get('fps') === '1';
const missionParam = params.get('mission');
const previewMode = params.get('preview') === '1';
const releasedOverride = params.get('released') === '11' ? MISSION_IDS : RELEASED_IDS;
const MISSION_STORAGE_KEY = 'sh-mission'; // last mission played, so a reload comes back to it
const isSandboxMode = params.get('sandbox') === '1';
// Cutscenes: off in ?test=1 sandbox runs unless ?cutscenes=1, and off everywhere with ?nocutscenes=1.
const cutscenesEnabled = params.get('nocutscenes') !== '1' && (!isTestMode || params.get('cutscenes') === '1');
// ?mission= still enters that mission before ready. The title screen itself builds no world.
const canOpenMission = (id) => releasedOverride.includes(id) || (previewMode && MISSION_IDS.includes(id));
const startInMission = canOpenMission(missionParam);
const startInSandbox = isTestMode && !startInMission && !missionParam;

const canvas = document.getElementById('viewport');
const loadingScreenEl = document.getElementById('loading-screen');
const loading = createLoadingScreen();
const contextLostEl = document.getElementById('context-lost');
const contextLostStatus = document.getElementById('context-lost-status');
const playOverlay = document.getElementById('play-overlay');
const playCta = document.getElementById('play-cta');
const playStatus = document.getElementById('play-status');
const playControls = document.getElementById('play-controls');
const touchContainer = document.getElementById('touch-controls');
const hudContainer = document.getElementById('hud');

const settings = createSettings(window.location.search);
const browserStorage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null; // blocked: unlocks and records last for this visit
  }
})();
const arsenal = createArsenalStore(browserStorage);
const campaign = createCampaignProgress(releasedOverride, browserStorage);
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

const loadingHidden = () => loadingScreenEl.classList.contains('hidden');
const staleDeploy = createStaleDeployRecovery({
  canReload: () => !appState.playing,
  onFailed: () => {
    if (!loadingHidden()) loading.setProgress(loading.progress, FAILED_TEXT);
  },
});
/** On the title with no world built or loading: the only place the page may reload by itself. */
const isTitleIdle = () => appState.ready && !appState.playing && !loadedWorldId && loadingHidden();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') staleDeploy.check(isTitleIdle);
});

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
let level = null; // the world being played: levels.sealing (Merrow), levels.scrubber, levels.spine, levels.harbour, levels.recovery, levels.transit or levels.bulwark
const levels = { sealing: null, scrubber: null, spine: null, harbour: null, recovery: null, transit: null, bulwark: null, garrick: null, overlap: null, opendoor: null, threedays: null };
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
let mission = null; // the active one of `missions`
const missions = { sealing: null, scrubber: null, spine: null, harbour: null, recovery: null, transit: null, bulwark: null, garrick: null, overlap: null, opendoor: null, threedays: null };
let packRuntime = null; // the loaded pack handle: { pack, built, late }
let shiftModes = null;
let eraGhost = null;
let cast = null;
let lateArsenal = null;
let weaponPicker = null;
let sceneFx = null;
let recoveryFx = null; // level 5's own particles
let transit = null; // level 6's own systems: { fx, audio, jackal, pursuit, driveHud, autodrive }
let bulwark = null; // level 7's own systems: { fx, audio, jackal, driveHud, fight, sound, launcher, lance }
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

// Title mission choice. `pending`: Play has to load the chosen mission instead of resuming this run.
const missionPick = { selected: 'sealing', loaded: null, finished: false, inRun: false, pending: false };
let run = { full: false, shotsFired: 0, hits: 0 }; // the run in progress, for the campaign record
function fillTitleCards(ids = releasedOverride) {
  const root = document.getElementById('mission-select');
  const pipRoot = document.querySelector('#campaign-progress .campaign-pips');
  if (!root) return;
  root.classList.toggle('two-rows', ids.length > 7);
  root.replaceChildren(...titleMissions(ids).map((mission, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mission-option';
    button.setAttribute('role', 'radio');
    button.dataset.mission = mission.id;
    button.setAttribute('aria-checked', i === 0 ? 'true' : 'false');
    button.innerHTML = `<span>Mission ${mission.number}</span><b>${mission.title}</b><small data-progress>Not cleared</small>`;
    return button;
  }));
  if (pipRoot) pipRoot.replaceChildren(...ids.map(() => document.createElement('i')));
}
fillTitleCards();
let missionButtons = [...document.querySelectorAll('#mission-select [data-mission]')];

function updatePlayOverlayCopy(device) {
  const prompts = getControlPrompts(device);
  if (titleAwaitingSound) {
    playCta.textContent = prompts.cta.includes('TAP') ? 'TAP FOR SOUND' : 'CLICK FOR SOUND';
    playStatus.textContent = prompts.status;
    playControls.textContent = prompts.controls;
    return;
  }
  if (titleSoundStarted || missionPick.pending) {
    playCta.textContent = missionPick.pending && missionPick.inRun ? `START MISSION ${MISSION_IDS.indexOf(missionPick.selected) + 1}` : 'PLAY';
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
    audio.unlock();
    // A pad starts straight away, so the sound step is over: pause must offer Play, not sound.
    titleAwaitingSound = false;
    titleSoundStarted = false;
    commitMissionPick().then(() => resumePlay('gamepad'));
  },
});

appState.activeDevice = input.activeDevice;
updatePlayOverlayCopy(input.activeDevice);

/** Hands control to the player on the device they used. Call inside the gesture that asked for it. */
function resumePlay(device) {
  settings.holdDynamicRes();
  input.setActiveDevice(device);
  if (device === 'kbm') {
    input.requestLock(); // play starts when the lock is granted (onLockChange)
    return;
  }
  appState.playing = true;
  input.setGameplayActive(true);
  playOverlay.classList.add('hidden');
  hud?.sync();
  if (device === 'touch') tryFullscreenLandscape();
  // Try pointer lock for desktop browser parity, but continue seamlessly if denied.
  else input.requestLock();
}

function selectMission(id) {
  if (!releasedOverride.includes(id) && !(previewMode && MISSION_IDS.includes(id))) return;
  missionPick.selected = id;
  missionPick.pending = missionPick.loaded !== null && (id !== missionPick.loaded || missionPick.finished);
  for (const button of missionButtons) {
    const on = button.dataset.mission === id;
    button.setAttribute('aria-checked', String(on));
    button.tabIndex = on ? 0 : -1;
  }
  updatePlayOverlayCopy(input.activeDevice);
}

/** Cleared missions and their best runs on the mission cards. */
function syncCampaignPanel() {
  for (const button of missionButtons) {
    const entry = campaign.get(button.dataset.mission);
    button.classList.toggle('cleared', Boolean(entry));
    button.querySelector('[data-progress]').textContent = describeEntry(entry);
  }
  document.querySelectorAll('#campaign-progress i').forEach((pip, i) => pip.classList.toggle('done', Boolean(campaign.get(releasedOverride[i]))));
  document.getElementById('campaign-count').textContent = `${campaign.completed} / ${releasedOverride.length}`;
}
syncCampaignPanel();

async function commitMissionPick() {
  if (missionPick.pending || missionPick.loaded !== missionPick.selected) {
    await startMission(missionPick.selected, { fresh: missionPick.finished && missionPick.selected === missionPick.loaded });
  }
  missionPick.inRun = true;
}

/** Makes a level the world: what is drawn, collided with, lit and fogged. */
function enterLevel(id) {
  const next = levels[id];
  if (!next) return;
  const inMerrow = id === 'sealing';
  level = next;
  if (levels.sealing?.root) levels.sealing.root.visible = inMerrow;
  levels.scrubber?.setVisible(id === 'scrubber');
  levels.spine?.setVisible(id === 'spine');
  levels.harbour?.setVisible(id === 'harbour');
  levels.recovery?.setVisible(id === 'recovery');
  recoveryFx?.setVisible(id === 'recovery');
  levels.transit?.setVisible(id === 'transit');
  transit?.fx.setVisible(id === 'transit');
  levels.bulwark?.setVisible(id === 'bulwark');
  bulwark?.fx.setVisible(id === 'bulwark');
  packRuntime?.built?.setVisible?.(missionById(id)?.pack && id === loadedWorldId);
  if (missionById(id)?.pack && packRuntime?.pack) {
    const zone = packRuntime.pack.zoneFor?.(next.spawn.x, next.spawn.y, next.spawn.z) ?? packRuntime.pack.zones?.[0];
    if (zone) lighting?.setZone?.(zone);
  }
  dressing?.setAway(inMerrow ? null : next.fogVolumes, next.fogLook ?? null);
  post.setLook(next.postLook ?? null);
  if (atmosphere) atmosphere.group.visible = inMerrow;
  // The spine and the Commons have their own sky, farther out: the shared dome would stand in front of water and boats.
  if (lighting) lighting.skyDome.visible = id !== 'transit' && id !== 'bulwark';
  activeCollision = appState.timeline === 0 ? level.collision.then : level.collision.now;
  lighting?.invalidateShadows?.();
}

const yieldFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
let missionLoad = Promise.resolve();
let worldKit = null;
let introStage = null;
let soldierAsset = null;
let loadedWorldId = null;
let sealingSpawns = null;

const stageProxy = {
  load: (...args) => introStage?.load?.(...args),
  begin: (...args) => introStage?.begin?.(...args),
  show: (...args) => introStage?.show?.(...args),
  update: (...args) => introStage?.update?.(...args),
  end: (...args) => introStage?.end?.(...args),
  setWarmupVisible: (...args) => introStage?.setWarmupVisible?.(...args),
};

async function ensureSharedCombat() {
  if (enemies) return;
  loading.setProgress(0.18, 'Loading soldiers and weapons...');
  const samplesReady = audio.preload();
  const [loadedLighting, loadedViewmodel, , soldier] = await Promise.all([
    lighting ? Promise.resolve(lighting) : createLightingRig({ renderer, scene, vmScene, settings }),
    viewmodel ? Promise.resolve(viewmodel) : createViewmodel({ vmScene, vmCamera, renderer, initialTimeline: appState.timeline, quality: settings.quality }),
    samplesReady,
    soldierAsset ? Promise.resolve(soldierAsset) : loadSoldierModel({ height: ENEMY_TUNING.height, quality: settings.quality }),
  ]);
  lighting = loadedLighting;
  viewmodel = loadedViewmodel;
  soldierAsset = soldier;
  atmosphere ??= createAtmosphere({ scene, settings });
  atmosphere.resize(window.innerHeight || 720, Math.min(window.devicePixelRatio || 1, settings.getMaxPixelRatio()));
  targets ??= createTargets({ scene });
  fx ??= createCombatFx({ scene, vmScene, camera, vmCamera, lighting, viewmodel });
  enemies ??= createEnemies({
    scene,
    getLevel: () => level,
    player,
    fx,
    audio,
    events,
    soldierAsset,
    quality: settings.quality,
  });
  pickups ??= createPickups({ scene, player, weapon, audio, events, createWeaponModel: viewmodel.createWorldModel });
  shiftModes ??= createShiftModes({ getTimeline: () => appState.timeline });
  eraGhost ??= createEraGhost({ scene });
  cast ??= createCast({ enemies });
  weapon.attachViewmodel(viewmodel);
  sceneFx ??= createSceneFx({
    scenes: CUTSCENES,
    scene,
    post,
    lighting,
    fx,
    getTimeline: () => appState.timeline,
    getTier: () => settings.quality,
  });
  cine ??= createCinematicDirector({
    stage: stageProxy,
    sceneFx,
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
}

async function ensureKit() {
  if (worldKit) return worldKit;
  const { buildLevelMerrow } = await import('./world/levelMerrow.js');
  worldKit = await buildLevelMerrow({ renderer, scene, settings, kitOnly: true });
  return worldKit;
}

function disposeWorld(id) {
  if (!id) return;
  if (id === 'sealing') {
    dressing?.dispose?.();
    dressing = null;
    introStage = null;
    levels.sealing?.dispose?.();
    levels.sealing = null;
  } else {
    levels[id]?.dispose?.();
    levels[id] = null;
  }
  if (id === 'recovery') {
    recoveryFx?.dispose?.();
    recoveryFx = null;
  }
  if (id === 'transit') disposeTransit();
  if (id === 'bulwark') disposeBulwark();
  if (missionById(id)?.pack) disposePack();
  missions[id]?.dispose?.();
  missions[id] = null;
  if (loadedWorldId === id) loadedWorldId = null;
  if (level && levels[id] == null) {
    level = null;
    activeCollision = null;
  }
}

/** Everything level 6 brought along besides its world: nothing of it stays behind in the other missions. */
function disposeTransit() {
  if (!transit) return;
  const { fx: transitFx, audio: transitAudio, jackal, pursuit, driveHud } = transit;
  transit = null;
  weapon.setExtraTargets?.(null);
  shift.setVehicleSolver(null);
  shift.setSurge(null);
  input.setDriving(false);
  for (const part of [pursuit, jackal, transitFx, transitAudio, driveHud]) part?.dispose?.();
  viewmodel?.unloadLauncher?.();
  vmScene.visible = true;
}

/** Level 6: the world, the Jackal, the pursuit, the Breach-40 and the drive's own sound, particles and HUD. */
async function buildTransit(kit) {
  const [{ buildTransitLevel }, { createTransitMission }, { createTransitFx }, { createTransitAudio }, { createJackalModel }, { createInterceptorModel }, { createPursuit }, { createDriveHud }, { autodrive }] = await Promise.all([
    import('./world/transit/transitLevel.js'),
    import('./mission/transit.js'),
    import('./fx/transitFx.js'),
    import('./fx/transitAudio.js'),
    import('./vehicle/jackalModel.js'),
    import('./vehicle/interceptorModel.js'),
    import('./combat/pursuit.js'),
    import('./ui/driveHud.js'),
    import('./vehicle/autodriver.js'),
    viewmodel.loadLauncher(),
  ]);
  await yieldFrame();
  loading.setProgress(0.5, 'Laying the Transit Spine...');
  const { quality } = settings;
  levels.transit = buildTransitLevel({ scene, kit, quality, settings });
  await yieldFrame();
  loading.setProgress(0.57, 'Fuelling the Jackal...');
  const transitFx = createTransitFx({ scene, settings });
  transitFx.setVisible(false);
  const transitAudio = createTransitAudio({ audio, settings });
  const jackal = createJackalModel({ quality, settings, acquireActor: enemies.acquireActor, releaseActor: enemies.releaseActor });
  scene.add(jackal.group);
  const pursuit = createPursuit({
    scene, settings, fx, audio, transitAudio, transitFx, events, cameraRig,
    createModel: () => createInterceptorModel({ quality, settings }),
    getTimeline: () => appState.timeline,
  });
  weapon.setExtraTargets?.(pursuit);
  const driveHud = createDriveHud({ container: hudContainer });
  transit = { fx: transitFx, audio: transitAudio, jackal, pursuit, driveHud, autodrive };
  missions.transit = createTransitMission({
    ...missionDeps(), cutscenes: cine, level: levels.transit, transitFx, transitAudio, jackalModel: jackal, pursuit, driveHud, camera, settings,
  });
}

/** Warmup: level 6's own systems on screen for a frame, so their programs compile behind the loading card. */
function warmTransit(visible) {
  if (!transit) return;
  transit.fx.setWarmupVisible(visible, camera);
  transit.jackal.setWarmupVisible(visible, camera);
  transit.pursuit.setWarmupVisible(visible, camera);
}

/** Level 7: the world, the Bulwark, the Cinder-8, and level 6's Jackal with its sound, particles and HUD. */
async function buildBulwark(kit) {
  const [{ buildBulwarkLevel }, { createBulwarkMission }, { createBulwarkFight }, { createBulwarkAudio }, { createTransitFx }, { createTransitAudio }, { createJackalModel }, { createDriveHud }, { createLauncherKit }, { createLanceKit }] = await Promise.all([
    import('./world/bulwark/bulwarkLevel.js'),
    import('./mission/bulwark.js'),
    import('./combat/bulwark.js'),
    import('./fx/bulwarkAudio.js'),
    import('./fx/transitFx.js'),
    import('./fx/transitAudio.js'),
    import('./vehicle/jackalModel.js'),
    import('./ui/driveHud.js'),
    import('./viewmodel/launcherKit.js'),
    import('./viewmodel/lanceKit.js'),
    viewmodel.loadLauncher(),
    viewmodel.loadLance(),
  ]);
  await yieldFrame();
  loading.setProgress(0.5, 'Hanging the lanterns...');
  const { quality } = settings;
  const getTimeline = () => appState.timeline;
  levels.bulwark = buildBulwarkLevel({ scene, kit, quality, settings });
  await yieldFrame();
  loading.setProgress(0.57, 'Walking the Bulwark in...');
  const transitFx = createTransitFx({ scene, settings });
  transitFx.setVisible(false);
  const transitAudio = createTransitAudio({ audio, settings });
  const jackal = createJackalModel({ quality, settings, acquireActor: enemies.acquireActor, releaseActor: enemies.releaseActor });
  scene.add(jackal.group);
  const driveHud = createDriveHud({ container: hudContainer });
  const sound = createBulwarkAudio({ audio, settings });
  const launcher = createLauncherKit({ scene, audio, transitFx, fx, settings, getTimeline });
  const lance = createLanceKit({ scene, audio, fx, settings, getTimeline });
  const fight = createBulwarkFight({
    scene, level: levels.bulwark, player, enemies, fx, audio, sound, transitFx, events, cameraRig, time, settings, getTimeline,
    getWeapon: () => weapon.active, launcher, lance,
  });
  weapon.setExtraTargets(fight);
  bulwark = { fx: transitFx, audio: transitAudio, jackal, driveHud, fight, sound, launcher, lance };
  missions.bulwark = createBulwarkMission({
    ...missionDeps(), cutscenes: cine, level: levels.bulwark, fight, sound, transitFx, transitAudio, jackalModel: jackal, driveHud, camera, settings,
  });
}

function warmBulwark(visible) {
  if (!bulwark) return;
  for (const part of [bulwark.fx, bulwark.jackal, bulwark.fight, bulwark.launcher, bulwark.lance]) part.setWarmupVisible(visible, camera);
}

function disposeBulwark() {
  if (!bulwark) return;
  const { fx: transitFx, audio: transitAudio, jackal, driveHud, fight, sound, launcher, lance } = bulwark;
  bulwark = null;
  weapon.setExtraTargets(null);
  shift.setVehicleSolver(null);
  shift.setSurge(null);
  input.setDriving(false);
  for (const part of [fight, launcher, lance, jackal, transitFx, transitAudio, sound, driveHud]) part.dispose();
  viewmodel?.unloadLauncher?.();
  viewmodel?.unloadLance?.();
  vmScene.visible = true;
}

function resetSharedMissionState() {
  player.setCharacter?.('holt');
  player.setSpeedCap?.(null);
  viewmodel?.setHandling?.({ sway: 1 });
  viewmodel?.setWristDevice?.('escapement');
  viewmodel?.setDial?.(null);
  shiftModes?.reset?.();
  hud?.setMeter?.(null);
  weapon.setExtraTargets?.(null);
  weapon.setDamageFilter?.(null);
  shift.setVehicleSolver?.(null);
  shift.setSurge?.(null);
  audio.setEraMix?.(null);
  lighting?.unregisterZones?.();
  if (packRuntime?.pack?.scenes) cine?.unregisterScenes?.(Object.keys(packRuntime.pack.scenes));
  for (const id of ['provost', 'tandem', 'palisade', 'beacon']) viewmodel?.unloadWeapon?.(id);
  input.setShiftHoldMode?.(false);
}

async function buildPack(id, kit) {
  const entry = missionById(id);
  const pack = (await entry.loadPack()).default;
  shiftModes ??= createShiftModes({ getTimeline: () => appState.timeline });
  eraGhost ??= createEraGhost({ scene });
  cast ??= createCast({ enemies });
  const loadout = typeof pack.loadout === 'function' ? pack.loadout(arsenal.found) : loadoutFor(id, arsenal.found);
  const { createLateArsenal } = await import('./combat/lateArsenal.js');
  lateArsenal = await createLateArsenal({
    scene, audio, fx, settings, viewmodel, getTimeline: () => appState.timeline, loadout,
  });
  const ctx = {
    scene, vmScene, camera, kit, settings, hudContainer, deps: missionDeps(), cine, enemies, fx, audio, weapon, viewmodel,
    shiftModes, eraGhost, createPairs, cast, lateArsenal, getTimeline: () => appState.timeline,
    progress: (p, text) => loading.setProgress(p, text),
    yieldFrame, hud,
  };
  const built = await pack.build(ctx);
  levels[id] = built.level;
  missions[id] = built.mission;
  packRuntime = { pack, built, late: lateArsenal };
  lighting?.registerZones?.(pack.lights ?? {});
  if (pack.scenes) cine?.registerScenes?.(pack.scenes);
  player.setCharacter?.(pack.character ?? 'holt');
  viewmodel?.setHandling?.({ sway: characterById(pack.character ?? 'holt').sway });
  weapon.setExtraTargets?.(lateArsenal.provider);
}

function disposePack() {
  resetSharedMissionState();
  packRuntime?.built?.dispose?.();
  packRuntime?.late?.dispose?.();
  packRuntime = null;
  lateArsenal = null;
}

async function buildMissionWorld(id) {
  if (loadedWorldId === id && levels[id]) return levels[id];
  if (loadedWorldId && loadedWorldId !== id) {
    loading.setProgress(0.22, 'Clearing the last mission...');
    disposeWorld(loadedWorldId);
    if (id === 'sealing' || loadedWorldId === 'sealing') {
      worldKit?.dispose?.();
      worldKit = null;
    }
    await yieldFrame();
  }

  loading.setProgress(0.3, 'Loading mission code...');
  await ensureSharedCombat();
  await yieldFrame();

  if (id === 'sealing') {
    loading.setProgress(0.4, 'Building Merrow...');
    const [
      { buildLevelMerrow },
      { buildRationCorridorSection },
      { buildPodBaySection },
      { buildThenArcadeSection },
      { buildThenMarketSection },
      harbourWorks,
      { loadBaseKit },
      { createLevelDressing },
      { createIntroStage },
      { createSealingMission },
    ] = await Promise.all([
      import('./world/levelMerrow.js'),
      import('./world/sealing/rationCorridor.js'),
      import('./world/sealing/podBay.js'),
      import('./world/sealing/thenArcade.js'),
      import('./world/sealing/thenMarket.js'),
      import('./world/sealing/harbourWorks.js'),
      import('./world/sealing/baseKit.js'),
      import('./world/levelDressing.js'),
      import('./cinematics/introSet.js'),
      import('./mission/sealing.js'),
    ]);
    await loadBaseKit();
    const { buildHarbourWorksSection } = harbourWorks;
    const loadedLevel = await buildLevelMerrow({
      renderer,
      scene,
      settings,
      extensions: [buildRationCorridorSection, buildPodBaySection, buildThenArcadeSection, buildThenMarketSection, buildHarbourWorksSection],
    });
    levels.sealing = loadedLevel;
    worldKit = loadedLevel;
    level = loadedLevel;
    loadedWorldId = 'sealing';
    await yieldFrame();
    loading.setProgress(0.55, 'Dressing Merrow...');
    dressing = await createLevelDressing({
      renderer,
      scene,
      camera,
      level: loadedLevel,
      post,
      audio,
      settings,
      onBeforeDepthExtra: () => {
        enemies?.setDepthProxy?.(true);
        level?.extensions?.['sealing-pod']?.setDepthProxy?.(true);
        levels.transit?.setDepthProxy(true);
        transit?.fx.setDepthProxy?.(true);
        levels.bulwark?.setDepthProxy(true);
        bulwark?.fx.setDepthProxy?.(true);
      },
      onAfterDepthExtra: () => {
        enemies?.setDepthProxy?.(false);
        level?.extensions?.['sealing-pod']?.setDepthProxy?.(false);
        levels.transit?.setDepthProxy(false);
        transit?.fx.setDepthProxy?.(false);
        levels.bulwark?.setDepthProxy(false);
        bulwark?.fx.setDepthProxy?.(false);
      },
    });
    loadedLevel.extensions['sealing-pod']?.setQuality(settings.quality);
    introStage = createIntroStage({ scene, lighting, getTier: () => settings.quality });
    if (cutscenesEnabled) await introStage.load();
    sealingSpawns = harbourWorks;
    missions.sealing = createSealingMission({ ...missionDeps(), cutscenes: cine, level: loadedLevel });
    applyTimeline(1, { renderNow: false });
    dressing.captureReflections();
    applyTimeline(0, { renderNow: false });
    return loadedLevel;
  }

  const kit = await ensureKit();
  await yieldFrame();
  if (id === 'scrubber') {
    loading.setProgress(0.45, 'Building the Scrubber Halls...');
    const [{ buildScrubberLevel }, { createScrubberMission }] = await Promise.all([
      import('./world/scrubber/scrubberLevel.js'),
      import('./mission/scrubberHalls.js'),
    ]);
    levels.scrubber = buildScrubberLevel({ scene, kit, quality: settings.quality });
    missions.scrubber = createScrubberMission({ ...missionDeps(), cutscenes: cine, level: levels.scrubber });
  } else if (id === 'spine') {
    loading.setProgress(0.45, 'Building the Spine...');
    const [{ buildSpineLevel }, { createSpineMission }] = await Promise.all([
      import('./world/spine/spineLevel.js'),
      import('./mission/spine.js'),
    ]);
    levels.spine = buildSpineLevel({ scene, kit, quality: settings.quality });
    missions.spine = createSpineMission({ ...missionDeps(), cutscenes: cine, level: levels.spine });
  } else if (id === 'harbour') {
    loading.setProgress(0.45, 'Building Old Harbour...');
    const [{ buildHarbourLevel }, { createHarbourMission }] = await Promise.all([
      import('./world/harbour/harbourLevel.js'),
      import('./mission/harbour.js'),
    ]);
    levels.harbour = buildHarbourLevel({ scene, kit, quality: settings.quality, settings, audio, getTimeline: () => appState.timeline, getHazard: () => lighting?.hazard ?? 0 });
    missions.harbour = createHarbourMission({ ...missionDeps(), level: levels.harbour });
  } else if (id === 'recovery') {
    loading.setProgress(0.45, 'Building Recovery...');
    const [{ buildRecoveryLevel }, { createRecoveryMission }, { createRecoveryFx }] = await Promise.all([
      import('./world/recovery/recoveryLevel.js'),
      import('./mission/recovery.js'),
      import('./fx/recoveryFx.js'),
    ]);
    levels.recovery = buildRecoveryLevel({ scene, kit, quality: settings.quality });
    recoveryFx = createRecoveryFx({ scene, settings });
    recoveryFx.setVisible(false);
    missions.recovery = createRecoveryMission({ ...missionDeps(), cutscenes: cine, level: levels.recovery, recoveryFx });
  } else if (id === 'transit') {
    loading.setProgress(0.45, 'Building the Transit Spine...');
    await buildTransit(kit);
  } else if (id === 'bulwark') {
    loading.setProgress(0.45, 'Building the Tier 3 Commons...');
    await buildBulwark(kit);
  } else if (missionById(id)?.pack) {
    loading.setProgress(0.45, 'Building the mission...');
    await buildPack(id, kit);
  }
  loadedWorldId = id;
  return levels[id];
}

function missionDeps() {
  return {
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
  };
}

async function warmMission(id) {
  loading.setProgress(0.62, 'Warming shaders...');
  appState.warmup = await warmupRenderer({
    renderer,
    scene,
    camera,
    vmScene,
    vmCamera,
    post,
    lighting,
    onProgress(p, text) {
      loading.setProgress(0.62 + p * 0.3, text);
    },
    beforeWarmup() {
      shift.setWarmupVisible(true, camera);
      shiftBleed.setWarmupVisible(true, camera);
      post.uniforms.uPushback.value = 0.5;
      viewmodel?.setWarmupVisible(true);
      fx?.setWarmupVisible(true, camera);
      enemies?.setWarmupVisible(true, camera);
      pickups?.setWarmupVisible(true, camera);
      level?.extensions?.['sealing-pod']?.setWarmupVisible(true);
      level?.extensions?.['sealing-s2']?.setWarmupVisible?.(true);
      level?.extensions?.['sealing-s3']?.setWarmupVisible?.(true);
      level?.extensions?.['sealing-s4']?.setWarmupVisible?.(true);
      if (cutscenesEnabled) introStage?.setWarmupVisible?.(true, camera);
      sceneFx?.setWarmupVisible(true);
      levels[id]?.setWarmupVisible?.(true);
      if (id === 'recovery') recoveryFx?.setWarmupVisible(true, camera);
      warmTransit(true);
      warmBulwark(true);
      packRuntime?.built?.setWarmupVisible?.(true, camera);
      packRuntime?.late?.setWarmupVisible?.(true, camera);
      eraGhost?.setWarmupVisible?.(true);
      shiftModes?.setWarmupVisible?.(true);
      cast?.setWarmupVisible?.(true);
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
      shiftBleed.setWarmupVisible(false, camera);
      post.uniforms.uPushback.value = 0;
      viewmodel?.setWarmupVisible(false);
      fx?.setWarmupVisible(false, camera);
      enemies?.setWarmupVisible(false, camera);
      pickups?.setWarmupVisible(false);
      level?.extensions?.['sealing-pod']?.setWarmupVisible(false);
      level?.extensions?.['sealing-s2']?.setWarmupVisible?.(false);
      level?.extensions?.['sealing-s3']?.setWarmupVisible?.(false);
      level?.extensions?.['sealing-s4']?.setWarmupVisible?.(false);
      if (cutscenesEnabled) introStage?.setWarmupVisible?.(false, camera);
      sceneFx?.setWarmupVisible(false);
      levels[id]?.setWarmupVisible?.(false);
      if (id === 'recovery') recoveryFx?.setWarmupVisible(false, camera);
      warmTransit(false);
      warmBulwark(false);
      packRuntime?.built?.setWarmupVisible?.(false, camera);
      packRuntime?.late?.setWarmupVisible?.(false, camera);
      eraGhost?.setWarmupVisible?.(false);
      shiftModes?.setWarmupVisible?.(false);
      cast?.setWarmupVisible?.(false);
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
    hiddenToo: id === 'transit' || id === 'bulwark' || Boolean(missionById(id)?.pack),
  });

  if (id !== 'sealing' && levels[id]) {
    let views = [[1, lighting.zone], [0, lighting.zone]];
    if (id === 'scrubber') views = [[1, 'scrubber-core'], [0, 'scrubber-core'], [0, 'scrubber-gallery']];
    if (id === 'spine') {
      views = ['spine-atrium', 'spine-shaft', 'spine-spillway', 'spine-crown'].flatMap((zone) => [[1, zone], [0, zone]]);
    }
    if (id === 'harbour') {
      const { HARBOUR_LIGHT_ZONES } = await import('./world/harbour/layout.js');
      views = HARBOUR_LIGHT_ZONES.flatMap((zone) => [[1, zone], [0, zone]]);
    }
    if (id === 'recovery') {
      const { RECOVERY_ZONES } = await import('./world/recovery/layout.js');
      views = RECOVERY_ZONES.flatMap((zone) => [[1, zone], [0, zone]]);
    }
    if (id === 'transit') {
      const { TRANSIT_ZONES } = await import('./world/transit/layout.js');
      views = TRANSIT_ZONES.flatMap((zone) => [[1, zone], [0, zone]]);
    }
    if (id === 'bulwark') {
      const { BULWARK_ZONES } = await import('./world/bulwark/layout.js');
      views = BULWARK_ZONES.flatMap((zone) => [[1, zone], [0, zone]]);
    }
    if (missionById(id)?.pack && packRuntime?.pack?.zones) {
      views = packRuntime.pack.zones.flatMap((zone) => [[1, zone], [0, zone]]);
    }
    const { x, y, z } = levels[id].spawn;
    enterLevel(id);
    levels[id].setWarmupVisible?.(true);
    if (id === 'recovery') recoveryFx?.setWarmupVisible(true, camera);
    camera.position.set(x, y + 1.6, z);
    camera.rotation.set(0, -Math.PI / 2, 0);
    camera.updateMatrixWorld(true);
    warmTransit(true);
    warmBulwark(true);
    packRuntime?.built?.setWarmupVisible?.(true, camera);
    packRuntime?.late?.setWarmupVisible?.(true, camera);
    const zones = views.length ? views : [[1, lighting.zone], [0, lighting.zone]];
    for (const [t, shadowZone] of zones) {
      if (shadowZone) lighting.setZone(shadowZone);
      applyTimelineSwap(t);
      post.setTimeline(t);
      lighting.invalidateShadows();
      post.render(1 / 60);
      await yieldFrame();
    }
    levels[id].setWarmupVisible?.(false);
    if (id === 'recovery') recoveryFx?.setWarmupVisible(false, camera);
    warmTransit(false);
    warmBulwark(false);
    packRuntime?.built?.setWarmupVisible?.(false, camera);
    packRuntime?.late?.setWarmupVisible?.(false, camera);
  }

  post.resetTemporalHistory();
  releaseSceneCanvases(scene, renderer);
  releaseSceneCanvases(vmScene, renderer);
}

/**
 * Loads a mission, building and warming only that world.
 * `fresh` ignores and clears the saved checkpoint.
 */
function beginLoadedMission(id, { fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
  if (!missions[id]) return null;
  cine?.reset();
  if (mission?.isActive) mission.stop({ restoreSandbox: false });
  endCard?.hide();
  time.reset();
  audio.setTimeScale(1.0);
  audio.stopVoice?.();
  audio.stopStings?.();
  player.resetHealth();
  const pack = packRuntime?.pack;
  const loadout = typeof pack?.loadout === 'function' ? pack.loadout(arsenal.found) : loadoutFor(id, arsenal.found);
  weapon.setUnlocked(loadout);
  shiftModes?.reset?.();
  shiftModes?.setMode?.('tap');
  input.setShiftHoldMode?.(Boolean(shiftModes?.usesHold));
  shiftBleed.reset();
  weapon.reset();
  fx?.clear();
  post.setDeathFade(0);
  hud?.reset();
  mission = missions[id];
  enterLevel(id);
  Object.assign(missionPick, { loaded: id, finished: false });
  selectMission(id);
  try {
    sessionStorage.setItem(MISSION_STORAGE_KEY, id);
  } catch {
    // Storage can be blocked; a reload then starts at mission 1.
  }
  hud?.setThenDate(THEN_DATES[id] ?? null);
  audio.preloadVoices?.(MISSION_VOICES[id] ?? missionById(id)?.voices ?? []);
  player.teleport(level.spawn.x, level.spawn.y, level.spawn.z, level.spawn.yaw, level.spawn.pitch, activeCollision);
  cameraRig.snap(player);
  const state = mission.start({ fresh, useSavedCheckpoint, renderNow });
  const { shotsFired, hits } = weapon.getState();
  run = { full: state?.stepIndex === 0, shotsFired, hits };
  hud?.sync();
  return state;
}

async function startMission(id, { fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
  if (!canOpenMission(id)) return null;
  if (loadedWorldId === id && missions[id]) return beginLoadedMission(id, { fresh, useSavedCheckpoint, renderNow });
  const runLoad = async () => {
    loading.show(`Loading mission ${MISSION_IDS.indexOf(id) + 1}...`);
    appState.playing = false;
    cine?.reset();
    if (mission?.isActive) mission.stop({ restoreSandbox: false });
    await buildMissionWorld(id);
    await warmMission(id);
    const state = beginLoadedMission(id, { fresh, useSavedCheckpoint, renderNow });
    loading.hide();
    return state;
  };
  missionLoad = missionLoad.then(runLoad, runLoad);
  return missionLoad;
}

/** What the 2411 clock reads, where it is not the day of the Sealing. */
const THEN_DATES = { ...thenDates(), harbour: '2 OCT 2411' };

const MISSION_VOICES = {
  sealing: [...sceneVoiceIds(CUTSCENES.sendoff), ...sceneVoiceIds(CUTSCENES.outro)],
  scrubber: ['l2_wren_intro', 'l2_wren_shift_hint', 'l2_voss_stalker', 'l2_wren_core', 'l2_wren_purge', 'l2_wren_clear', ...sceneVoiceIds(CUTSCENES.l2_outro)],
  spine: ['l3_wren_intro', 'l3_wren_shaft', 'l3_voss_spine', 'l3_wren_spillway', 'l3_wren_crown', 'l3_wren_extract', ...sceneVoiceIds(CUTSCENES.l3_outro)],
  harbour: ['l4_wren_intro', 'l4_wren_rail', 'l4_wren_docks', 'l4_voss_harbour', 'l4_wren_lock', 'l4_wren_sluice', 'l4_wren_drain', 'l4_garrick_breach', 'l4_wren_extract'],
  recovery: ['l5_wren_intro', 'l5_sato_lab', 'l5_wren_kestrel', 'l5_garrick_tethers', 'l5_okafor_followed', 'l5_okafor_snap', 'l5_brandt_steam', 'l5_brandt_lock', 'l5_sato_core', 'l5_log_transit', 'l5_sato_redacted', 'l5_garrick_hold', 'l5_wren_blackout', 'l5_sato_copied', 'l5_okafor_lift', ...sceneVoiceIds(CUTSCENES.l5_outro)],
  transit: sceneVoiceIds(CUTSCENES.l6_outro), // the mission preloads its own radio lines (transitLines.js)
  bulwark: [...sceneVoiceIds(CUTSCENES.l7_intro), ...sceneVoiceIds(CUTSCENES.l7_outro)], // and so does this one
};

const END_CARDS = {
  sealing: {
    kicker: 'Merrow Arc / 2411 : 2650',
    title: 'THE SEALING',
    nextTitle: 'NEXT SHIFT',
    nextText: 'Voss came through the same tear. The Scrubber Halls are the only way on.',
    actions: [
      { id: 'next', label: 'Next shift: The Scrubber Halls' },
      { id: 'replay', label: 'Replay' },
      { id: 'select', label: 'Mission select' },
    ],
  },
  scrubber: {
    kicker: 'Merrow Arc / Mission 2',
    title: 'THE SCRUBBER HALLS',
    nextTitle: 'NEXT SHIFT',
    nextText: 'The relay is running. Wren is taking you up to the Spine.',
    actions: [
      { id: 'next', label: 'Next shift: The Spine' },
      { id: 'replay', label: 'Replay' },
      { id: 'select', label: 'Mission select' },
    ],
  },
  spine: {
    kicker: 'Merrow Arc / Mission 3',
    title: 'THE SPINE',
    nextTitle: 'NEXT SHIFT',
    nextText: 'The crown lift is dropping to Old Harbour. Colonel Garrick has the hunt now.',
    actions: [
      { id: 'next', label: 'Next shift: Old Harbour' },
      { id: 'replay', label: 'Replay' },
      { id: 'select', label: 'Mission select' },
    ],
  },
  harbour: {
    kicker: 'Merrow Arc / Mission 4',
    title: 'OLD HARBOUR',
    nextTitle: 'NEXT SHIFT',
    nextText: 'The Harbour Bulkhead has shut behind Holt. It leads under Dig Nine, to a laboratory that is on no drawing.',
    actions: [
      { id: 'next', label: 'Next shift: Recovery' },
      { id: 'replay', label: 'Replay' },
      { id: 'select', label: 'Mission select' },
    ],
  },
  recovery: {
    kicker: 'Merrow Arc / Mission 5',
    title: 'RECOVERY',
    nextTitle: 'NEXT SHIFT',
    nextText: 'The LONGCASE files are out. So is the power, on every tier. The Transit Spine is the only way still open.',
    actions: [
      { id: 'next', label: 'Next shift: Transit Spine' },
      { id: 'replay', label: 'Replay' },
      { id: 'select', label: 'Mission select' },
    ],
  },
  transit: {
    kicker: 'Merrow Arc / Mission 6',
    title: 'TRANSIT SPINE',
    nextTitle: 'NEXT SHIFT',
    nextText: 'Nell Pryce has the door open at Block 17. A Bulwark is already walking there, to seal it.',
    actions: [
      { id: 'next', label: 'Next shift: Bulwark' },
      { id: 'replay', label: 'Replay' },
      { id: 'select', label: 'Mission select' },
    ],
  },
  bulwark: {
    kicker: 'Merrow Arc / Mission 7',
    title: 'BULWARK',
    nextTitle: 'TO BE CONTINUED',
    nextText: 'All of Tier 3 saw it. Garrick has a direct order, and a man who can go where no wall is.',
    actions: [
      { id: 'replay', label: 'Replay' },
      { id: 'select', label: 'Mission select' },
    ],
  },
};

/** The next released mission, or null on the last released level. Never wraps round to Level 1. */
const nextMission = () => nextReleased(missionPick.loaded, releasedOverride);

function onEndCardAction(action) {
  audio.unlock();
  if (action === 'select') {
    endCard.hide();
    missionPick.inRun = false;
    selectMission(nextMission());
    if (!appState.testMode) playOverlay.classList.remove('hidden');
    hud?.sync();
    return;
  }
  if (!appState.testMode && input.activeDevice === 'kbm') input.requestLock();
  const nextId = action === 'next' ? nextMission() : missionPick.loaded;
  if (!nextId) return;
  startMission(nextId, { fresh: true }).then(() => {
    if (!appState.testMode) resumePlay(input.activeDevice);
  });
}

/** The end of a mission: stop play and show its end card. */
function showEndCard(stats) {
  endCard ??= createEndCard({ onAction: onEndCardAction });
  const { shotsFired, hits } = weapon.getState();
  campaign.record(missionPick.loaded, { ...stats, shots: shotsFired - run.shotsFired, hits: hits - run.hits, full: run.full });
  syncCampaignPanel();
  // The run is over, so the next start of this mission is from the top.
  mission?.clearCheckpoint();
  missionPick.finished = true;
  if (!appState.testMode) {
    appState.playing = false;
    input.setGameplayActive(false);
    if (input.pointerLocked) input.exitLock();
    playOverlay.classList.add('hidden');
  }
  hud?.clearBanner({ immediate: true }); // the card is see-through while it fades in
  endCard.show(stats, endCardFor(missionPick.loaded, releasedOverride) ?? END_CARDS[missionPick.loaded] ?? END_CARDS.sealing);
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

const playerTickHelpers = {
  consumeRecoilPullDown(dy) {
    return cameraRig.consumeRecoilPullDown(dy);
  },
  getAimFriction,
};

// Severity-scaled camera flinch and brief trauma shake on player damage.
events.on('playerDamaged', (ev) => {
  const dirSign = (ev?.yaw ?? 0) >= 0 ? 1 : -1;
  const amount = Number(ev?.amount) || 0;
  const absorbed = Number(ev?.absorbed) || 0;
  const severity = clamp((amount - absorbed * 0.55) / 22, 0.45, 1.6);
  const trauma = clamp((severity / 1.6) * 0.3, 0, 0.3);
  cameraRig.addDamageKick(-0.015 * severity, dirSign * 0.022 * severity, { trauma });
  cameraRig.addShove(ev?.sourcePos, player, severity * 0.4);
  if (input.activeDevice === 'touch') input.vibrate(severity > 1 ? 34 : 20);
  else if (input.activeDevice === 'gamepad') input.rumble(0.5, 0.35, 90);
});

// Kills land: the world hitches for a couple of frames and a phone taps the hand.
events.on('kill', (ev) => {
  time.hitStop(hitStopSeconds('kill', ev));
  if (input.activeDevice === 'touch') input.vibrate(ev?.isHead ? [14, 24, 26] : 18);
});

// A rail slug that lands on a body checks the world for a frame, kill or not. A kill holds longer, above.
events.on('railShot', (ev) => time.hitStop(hitStopSeconds('railShot', ev)));
// The Kestrel's arc does the same, more lightly: it fires far faster.
events.on('arcShot', (ev) => time.hitStop(hitStopSeconds('arcShot', ev)));
events.on('tetherSnap', () => time.hitStop(hitStopSeconds('tetherSnap')));
for (const name of ['tetherArrive', 'tetherSnap']) {
  events.on(name, (ev) => {
    if (ev?.pos) cameraRig.addShakeTrauma?.(tetherTrauma(name, Math.hypot(ev.pos.x - player.pos.x, ev.pos.z - player.pos.z)));
  });
}

// A found weapon is kept for every later mission and visit.
events.on('pickup', (ev) => {
  if (ev?.kind !== 'weapon') return;
  arsenal.unlock(ev.weapon);
  cameraRig.addShakeTrauma?.(0.12);
  if (input.activeDevice === 'touch') input.vibrate([18, 30, 40]);
  else if (input.activeDevice === 'gamepad') input.rumble(0.4, 0.6, 140);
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

events.on('footstep', (ev) => audio.playFootstep(ev));

// Sexton-45 weapon state machine (30/240 ammo, hitscan, spread, 10-shot recoil, clip-synced reload).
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
  getShiftModes: () => shiftModes,
  getCollisionForEra: (era) => (level ? (era === 0 ? level.collision.then : level.collision.now) : activeCollision),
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
  recoveryFx?.setTimeline(next);
  transit?.fx.setTimeline(next);
  bulwark?.fx.setTimeline(next);
  packRuntime?.built?.setTimeline?.(next);
  eraGhost?.setTimeline?.(next);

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

// What the other era has nearby shows through here, and 2650 pushes back on hurried shifts.
const shiftBleed = createShiftBleed({
  scene,
  player,
  shift,
  post,
  audio,
  settings,
  getLevel: () => level,
  getEnemies: () => enemies,
  getTimeline: () => appState.timeline,
  isLive: () => Boolean(level) && appState.ready && !cine?.isActive && (appState.playing || appState.testMode),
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

function setTransitQuality(tier) {
  levels.transit?.setQuality(tier);
  levels.bulwark?.setQuality(tier);
  for (const part of [transit?.fx, transit?.jackal, transit?.pursuit, bulwark?.fx, bulwark?.jackal]) part?.setQuality?.(tier);
}

// Sync shadow map size, atmosphere, and texture tier whenever quality changes via HUD settings, Auto governor, or debug API.
settings.onChange((state, changedKey) => {
  if (changedKey === 'quality') {
    lighting?.updateShadowResolution();
    atmosphere?.setQuality?.(state.quality);
    levels.sealing?.setQuality?.(state.quality);
    levels.scrubber?.setQuality(state.quality);
    levels.spine?.setQuality(state.quality);
    levels.harbour?.setQuality(state.quality);
    levels.recovery?.setQuality(state.quality);
    recoveryFx?.setQuality(state.quality);
    setTransitQuality(state.quality);
    packRuntime?.built?.setQuality?.(state.quality);
    packRuntime?.late?.setQuality?.(state.quality);
    levels.sealing?.extensions?.['sealing-pod']?.setQuality(state.quality);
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
  shiftModes?.reset?.();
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
  if (cmd) shiftModes?.tick?.(dt, cmd);
}

/** Level 7's last beat: a man with every gun on him walks slowly, and does not run, jump or duck. */
const walkCmd = {};
function slowWalk(cmd, k) {
  Object.assign(walkCmd, cmd, { sprint: false, sprintToggle: false, sprintPressed: false, jump: false, jumpPressed: false, crouch: false, crouchPressed: false, ads: false, adsPressed: false, fire: false });
  walkCmd.moveX = (cmd.moveX || 0) * k;
  walkCmd.moveZ = (cmd.moveZ || 0) * k;
  return walkCmd;
}

function tickPlayerStage(dt, cmd) {
  if (!activeCollision) return;
  const playerCmd = player.dead || cine?.isActive ? null : cmd;
  // Levels 6 and 7: at the wheel the Jackal moves Holt, and holds still behind the pause overlay and in cutscenes.
  // Dead at the wheel he is the player's again: that is where the death fade and the respawn run.
  if (mission?.driving && !player.dead) mission.tickDriving(!cine?.isActive && (appState.playing || appState.testMode) ? dt : 0, playerCmd, playerTickHelpers);
  else player.tick(dt, mission?.handsDown && playerCmd ? slowWalk(playerCmd, mission.walkScale) : playerCmd, activeCollision, playerTickHelpers);
  if (player.readyToRespawn) {
    respawnPlayer();
  }
}

function tickCombatStage(dt, cmd) {
  // Player weapon responsiveness stays on real dt; world actors/targets use global timeScale.
  const cineActive = Boolean(cine?.isActive);
  weapon.tick(dt, player.dead || cineActive || mission?.driving || mission?.handsDown ? null : cmd);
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
    mission.tick(worldDt, cineActive ? null : cmd);
    // A set piece that plays under a cutscene (the finale's sendoff) keeps moving while the rest holds.
    if (cineActive && (appState.playing || appState.testMode)) mission.tickCinematic?.(time.scaleDt(dt));
  }
}

function tickPresentationStage(dt, cmd) {
  const worldDt = time.scaleDt(dt);
  cameraRig.tick(dt, player);
  if (transit || bulwark) {
    // The chase camera; it blends out by itself when Holt gets off. Hands and gun wait until he is on foot.
    if (!cine?.isActive) vmScene.visible = !mission?.driving && !mission?.handsDown;
    mission?.applyCamera?.(dt, camera);
  }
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
    if (!player.dead && !cineActive && !mission?.driving && !mission?.handsDown && cmd?.meleePressed) {
      viewmodel.playMelee();
    }
    if (cineActive) viewmodel.cancelInspect('cinematic');
    viewmodel.tick(dt, player, player.dead || cineActive || mission?.driving || mission?.handsDown ? null : cmd, {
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
  if (level && level === levels.recovery) recoveryFx?.tick(worldDt, camera);
  const vehicle = transit ?? bulwark;
  if (vehicle) {
    vehicle.fx.tick(worldDt, camera);
    vehicle.audio.tick(dt);
  }
  dressing?.tick(worldDt, { timeline: appState.timeline });
  cine?.lateTick();
  post.tickEffects(dt);
  shift.tickEffects(dt);
  shiftBleed.tick(dt);
  eraGhost?.tick?.(dt);
  cast?.tick?.(dt);
  packRuntime?.late?.tick?.(worldDt, camera);
  if (shiftModes?.meter) hud?.setMeter?.(shiftModes.mode === 'tap' ? null : shiftModes.meter);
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
    pollMissionPad();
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
        if (raw.use && raw.usePressed !== false) scratchCmd.usePressed = true;
        if (raw.melee && raw.meleePressed !== false) scratchCmd.meleePressed = true;
        if (raw.inspect && raw.inspectPressed !== false) scratchCmd.inspectPressed = true;
        if (raw.fire && raw.firePressed !== false) scratchCmd.firePressed = true;
        if (raw.weapon1 && raw.weapon1Pressed !== false) scratchCmd.weapon1Pressed = true;
        if (raw.weapon2 && raw.weapon2Pressed !== false) scratchCmd.weapon2Pressed = true;
        if (raw.weapon3 && raw.weapon3Pressed !== false) scratchCmd.weapon3Pressed = true;
        if (raw.weapon4 && raw.weapon4Pressed !== false) scratchCmd.weapon4Pressed = true;
        if (raw.weapon5 && raw.weapon5Pressed !== false) scratchCmd.weapon5Pressed = true;
        if (raw.weapon6 && raw.weapon6Pressed !== false) scratchCmd.weapon6Pressed = true;
        if (raw.weapon7 && raw.weapon7Pressed !== false) scratchCmd.weapon7Pressed = true;
        if (raw.weapon8 && raw.weapon8Pressed !== false) scratchCmd.weapon8Pressed = true;
        if (raw.weapon9 && raw.weapon9Pressed !== false) scratchCmd.weapon9Pressed = true;
        if (raw.weapon10 && raw.weapon10Pressed !== false) scratchCmd.weapon10Pressed = true;
        if (raw.weapon11 && raw.weapon11Pressed !== false) scratchCmd.weapon11Pressed = true;
        if (raw.weapon12 && raw.weapon12Pressed !== false) scratchCmd.weapon12Pressed = true;
        if (raw.weaponNext && raw.weaponNextPressed !== false) scratchCmd.weaponNextPressed = true;
        if (raw.weaponPrev && raw.weaponPrevPressed !== false) scratchCmd.weaponPrevPressed = true;
        if (raw.weaponLast && raw.weaponLastPressed !== false) scratchCmd.weaponLastPressed = true;
      } else {
        scratchCmd.weapon1Pressed = false;
        scratchCmd.weapon2Pressed = false;
        scratchCmd.weapon3Pressed = false;
        scratchCmd.weapon4Pressed = false;
        scratchCmd.weapon5Pressed = false;
        scratchCmd.weapon6Pressed = false;
        scratchCmd.weapon7Pressed = false;
        scratchCmd.weapon8Pressed = false;
        scratchCmd.weapon9Pressed = false;
        scratchCmd.weapon10Pressed = false;
        scratchCmd.weapon11Pressed = false;
        scratchCmd.weapon12Pressed = false;
        scratchCmd.weaponNextPressed = false;
        scratchCmd.weaponPrevPressed = false;
        scratchCmd.weaponLastPressed = false;
        scratchCmd.jumpPressed = false;
        scratchCmd.crouchPressed = false;
        scratchCmd.sprintPressed = false;
        scratchCmd.adsPressed = false;
        scratchCmd.firePressed = false;
        scratchCmd.reloadPressed = false;
        scratchCmd.shiftPressed = false;
        scratchCmd.usePressed = false;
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
    shiftBleed: shiftBleed.getState(),
    weapon: weapon.getState(),
  };
}

let mistFloor = 0;
let mistX = 0;
function syncSealedView() {
  if (level !== levels.sealing) {
    // Merrow and its culling zones are switched off as a whole; soldier detail follows the camera.
    level?.updateView?.(camera.position);
    if (level?.mistFloorFor) {
      // Eased, so the mist rises with Holt; a jump of more than a flight (a teleport) goes straight there.
      const floor = level.mistFloorFor(camera.position.x);
      const rise = floor - mistFloor;
      mistFloor = Math.abs(rise) < 0.02 || Math.abs(camera.position.x - mistX) > 4 ? floor : mistFloor + rise * 0.04;
      mistX = camera.position.x;
      dressing?.setMistFloor(mistFloor);
    }
    enemies?.updateViewLod?.(camera.position, false, false);
    pickups?.setSealedView?.(false);
    targets?.setVisible(false);
    return false;
  }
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
  pickups?.setSealedView?.(inSealedWest, { inPodRoom });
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
  getMissionId: () => (mission?.isActive ? missionPick.loaded : null),
  onLoadMission: startMission,
  onJump: jumpTo,
  simulate,
  getTransit: () => transit,
  getBulwark: () => bulwark,
  getPack: () => packRuntime?.pack ?? null,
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
    levels.sealing?.setQuality?.(tier);
    levels.scrubber?.setQuality(tier);
    levels.spine?.setQuality(tier);
    levels.harbour?.setQuality(tier);
    levels.recovery?.setQuality(tier);
    recoveryFx?.setQuality(tier);
    setTransitQuality(tier);
    packRuntime?.built?.setQuality?.(tier);
    packRuntime?.late?.setQuality?.(tier);
    levels.sealing?.extensions?.['sealing-pod']?.setQuality(tier);
    enemies?.setQuality?.(tier);
    viewmodel?.setQuality(tier);
    packRuntime?.built?.setQuality?.(tier);
  },
});

input.setWeaponPickerHandler(async (pointerId) => {
  if (!weaponPicker) {
    const { createWeaponPicker } = await import('./ui/weaponPicker.js');
    weaponPicker = createWeaponPicker({
      getWeapon: () => ({
        ...weapon.getState(),
        unlocked: weapon.unlocked,
        active: weapon.active,
        roundsOf: (id) => weapon.roundsOf(id),
        labelOf: (id) => weapon.labelOf(id),
      }),
      onPick: (id) => weapon.switchTo(id),
    });
  }
  weaponPicker.show(pointerId);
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
const lastOverlayPoint = { x: 0, y: 0 };

playOverlay.addEventListener('pointerdown', (event) => {
  lastOverlayPointerType = event.pointerType || null;
  lastOverlayPoint.x = event.clientX;
  lastOverlayPoint.y = event.clientY;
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
  if (appState.testMode || !appState.ready || hud?.settingsOpen) return;
  titleSoundStarted = false;
  musicDirector.startMenu();

  const isTouchTap =
    lastOverlayPointerType === 'touch' ||
    (lastOverlayPointerType !== 'mouse' && input.isTouchDevice);
  lastOverlayPointerType = null;
  const device = isTouchTap ? 'touch' : 'kbm';
  // Pointer lock and fullscreen must start inside the gesture; mission load is async.
  if (device === 'kbm') input.requestLock();
  else if (device === 'touch') tryFullscreenLandscape();

  commitMissionPick().then(() => resumePlay(device));
}

/** Mobile browsers move a near miss onto the closest button; true when the finger was really on this one. */
function touchedInside(button) {
  const r = button.getBoundingClientRect();
  const { x, y } = lastOverlayPoint;
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}

// Mission choice on the title and pause overlay. Mouse: click a mission to choose it, click it again (or
// anywhere else) to play. Touch: tapping a mission only ever chooses it; PLAY or anywhere else plays.
// Keys: arrows, or 1 to 6, then Enter. Pad: d-pad, then any button.
function stepMission(delta, { focus = false } = {}) {
  const i = Math.max(0, Math.min(releasedOverride.length - 1, releasedOverride.indexOf(missionPick.selected) + delta));
  selectMission(releasedOverride[i]);
  if (focus) missionButtons[i]?.focus({ preventScroll: true });
}
for (const button of missionButtons) {
  button.addEventListener('click', (event) => {
    if (lastOverlayPointerType === 'touch') {
      if (!touchedInside(button)) return; // a tap beside the cards is a tap on the overlay
      if (appState.ready) selectMission(button.dataset.mission);
      if (!titleAwaitingSound) {
        lastOverlayPointerType = null;
        event.stopPropagation();
      }
      return;
    }
    if (titleAwaitingSound || button.dataset.mission === missionPick.selected) {
      if (appState.ready) selectMission(button.dataset.mission);
      return; // the overlay handles it: sound on the first tap, then play
    }
    event.stopPropagation();
    if (appState.ready) selectMission(button.dataset.mission);
  });
}

const titleOpen = () => appState.ready && !appState.testMode && !playOverlay.classList.contains('hidden') && !hud?.settingsOpen;
let missionPadPrev = false;
function pollMissionPad() {
  if (!titleOpen()) return;
  const back = input.isPadButtonDown([12, 14]);
  const next = input.isPadButtonDown([13, 15]);
  if ((back || next) && !missionPadPrev) stepMission(next ? 1 : -1);
  missionPadPrev = back || next;
}
const MISSION_KEYS = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
window.addEventListener('keydown', (event) => {
  if (!titleOpen()) return;
  if (MISSION_KEYS[event.code]) {
    event.preventDefault();
    stepMission(MISSION_KEYS[event.code], { focus: true });
  } else if (event.code.startsWith('Digit') || event.code === 'Minus') {
    const n = event.code === 'Digit0' ? 10 : event.code === 'Minus' ? 11 : Number(event.code.replace('Digit', ''));
    const id = releasedOverride[n - 1];
    if (id) stepMission(releasedOverride.indexOf(id) - releasedOverride.indexOf(missionPick.selected), { focus: true });
  } else if ((event.code === 'Enter' || event.code === 'NumpadEnter') && document.activeElement === document.body && !event.repeat) {
    // Nothing focused yet: Enter plays, as it does on the overlay itself.
    event.preventDefault();
    lastOverlayPointerType = 'mouse';
    handleOverlayActivate();
  }
});

const LATER_ENDINGS = {
  'l2-outro': { mission: 'scrubber', step: 'relay_airlock', scene: 'l2_outro', at: [508, 0, 0] },
  'l3-outro': { mission: 'spine', step: 'crown_lift', scene: 'l3_outro', at: [933, 18.4, 0] },
  'l5-outro': { mission: 'recovery', step: 'core_escape', scene: 'l5_outro', at: [1743, 0, 0] },
  'l6-outro': { mission: 'transit', step: 'overlook', scene: 'l6_outro', drive: true },
  'l7-outro': { mission: 'bulwark', step: 'kneel', scene: 'l7_outro', drive: true },
};

/**
 * Debug jump (window.__sh.jump, scripts): 'sendoff', 'outro' and 'l1-end' run level 1's ending through the
 * real mission flow, 'l2-outro', 'l3-outro', 'l5-outro', 'l6-outro' and 'l7-outro' the endings of levels 2, 3 and 5 to 7, 'scrubber' or 'scrubber:<step>' loads level 2,
 * 'spine:<step>' level 3, 'harbour:<step>' level 4, 'recovery:<step>' level 5, 'transit:<step>' level 6, 'bulwark:<step>' level 7,
 * 'sealing:<step>' level 1.
 */
function jumpMissionId(target) {
  const [id] = String(target).split(':');
  if (MISSION_IDS.includes(id)) return id;
  const packEnding = packRuntime?.pack?.endings?.[id];
  if (packEnding) return loadedWorldId;
  if (LATER_ENDINGS[id]) return LATER_ENDINGS[id].mission;
  if (['sendoff', 'outro', 'l1-end'].includes(id)) return 'sealing';
  return null;
}

function jumpTo(target) {
  const needed = jumpMissionId(target);
  if (needed && (loadedWorldId !== needed || !missions[needed])) {
    return Promise.resolve(startMission(needed, { fresh: true })).then(() => jumpNow(target));
  }
  return jumpNow(target);
}

function jumpNow(target) {
  const [id, stepId] = String(target).split(':');
  if (MISSION_IDS.includes(id)) {
    startMission(id, { fresh: true });
    if (stepId) run.full = false;
    return stepId ? mission.skipTo(stepId, { renderNow: false }) : { ok: true, state: mission.getState() };
  }
  const packEnding = packRuntime?.pack?.endings?.[id];
  if (packEnding) {
    if (packEnding.step) mission.skipTo(packEnding.step, { renderNow: false });
    if (packEnding.at) {
      player.teleport(...packEnding.at, -Math.PI / 2, 0, activeCollision);
      cameraRig.snap(player);
    }
    if (packEnding.scene) {
      cine.setEnabled(true);
      cine.play(packEnding.scene, { force: true });
    }
    return { ok: true, state: mission.getState(), cinematics: cine.getState() };
  }
  const ending = LATER_ENDINGS[id];
  if (ending) {
    startMission(ending.mission, { fresh: true });
    run.full = false;
    cine.setEnabled(true);
    mission.skipTo(ending.step, { renderNow: false });
    if (ending.drive) {
      mission.completeStep({ renderNow: false }); // rolls the Jackal onto the overlook, or answers Garrick
    } else {
      player.teleport(...ending.at, -Math.PI / 2, 0, activeCollision);
      cameraRig.snap(player);
    }
    simulate({}, 1 / 60, 1 / 60, { renderNow: false }); // standing in the lift: the mission starts the scene
    return { ok: cine.getState().current === ending.scene, state: mission.getState(), cinematics: cine.getState() };
  }
  if (!['sendoff', 'outro', 'l1-end'].includes(id)) return { ok: false, reason: `Unknown jump: ${target}` };
  startMission('sealing', { fresh: true });
  run.full = false;
  cine.setEnabled(true);
  const { S4_SPAWNS, S4_TRIGGERS } = sealingSpawns;
  const place = (sp) => {
    player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, activeCollision);
    cameraRig.snap(player);
  };
  if (id === 'sendoff') {
    mission.skipTo('charge', { renderNow: false });
    applyTimeline(1);
    place({ x: 108.7, y: 10.5, z: -18, yaw: -Math.PI / 2, pitch: 0 });
    // Walk the charge out of the breach; the scene starts as it goes over the lip.
    for (let i = 0; i < 480 && !cine.isActive; i++) simulate({ moveZ: 1 }, 1 / 60, 1 / 60, { renderNow: false });
  } else if (id === 'outro') {
    mission.skipTo('charge', { renderNow: false });
    applyTimeline(1);
    place(S4_SPAWNS.crewDoor);
    mission.completeStep({ renderNow: false });
  } else {
    mission.skipTo('crew_door', { renderNow: false });
    place({ ...S4_SPAWNS.crewDoor, z: S4_TRIGGERS.hatch.z - 0.6 });
  }
  const ok = id === 'l1-end' || cine.getState().current === id;
  return { ok, state: mission.getState(), cinematics: cine.getState() };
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

function getBootMission() {
  if (canOpenMission(missionParam)) return missionParam;
  try {
    const last = sessionStorage.getItem(MISSION_STORAGE_KEY);
    if (releasedOverride.includes(last)) return last;
  } catch {
    // Storage can be blocked.
  }
  return 'sealing';
}

// Bootstrap: title first. A mission world is built only when that mission starts.
async function boot() {
  loading.show('Starting...');
  loading.setProgress(0.08, 'Starting audio and renderer...');

  bindContextRecovery({
    canvas,
    onLost() {
      contextLostEl?.classList.remove('hidden');
      if (contextLostStatus) contextLostStatus.textContent = 'The GPU reset the picture. Restoring...';
      loop?.stop?.();
    },
    onRestored() {
      if (contextLostStatus) contextLostStatus.textContent = 'Restored. Reloading the mission...';
      window.location.reload();
    },
  });

  audio.preload();
  if (cutscenesEnabled) {
    audio.preloadScore();
    audio.preloadVoices(sceneVoiceIds(CUTSCENES.intro));
  }

  loading.setProgress(0.2, 'Loading lights and viewmodel...');
  await ensureSharedCombat();
  await yieldFrame();

  loading.setProgress(0.55, 'Warming the title screen...');
  appState.warmup = await warmupRenderer({
    renderer,
    scene,
    camera,
    vmScene,
    vmCamera,
    post,
    lighting,
    onProgress(p, text) {
      loading.setProgress(0.55 + p * 0.3, text);
    },
    warmFrames: 2,
  });

  audio.unlock();
  audio.preloadStings?.();
  weapon.startEquip();

  const bootMission = startInMission ? getBootMission() : startInSandbox ? 'sealing' : null;
  if (bootMission) {
    loading.setProgress(0.88, `Loading mission ${MISSION_IDS.indexOf(bootMission) + 1}...`);
    await startMission(bootMission, { fresh: false, useSavedCheckpoint: true });
  } else {
    selectMission(getBootMission());
  }

  loading.hide();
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
  staleDeploy.check(isTitleIdle);
  import('./ui/weaponPicker.js').then(({ createWeaponPicker }) => {
    weaponPicker = createWeaponPicker({
      getWeapon: () => ({
        ...weapon.getState(),
        unlocked: weapon.unlocked,
        active: weapon.active,
        roundsOf: (id) => weapon.roundsOf(id),
        labelOf: (id) => weapon.labelOf(id),
      }),
      onPick: (id) => weapon.switchTo(id),
    });
  });
}

boot().catch((error) => {
  console.error('SECOND HAND boot failed:', error);
  if (isChunkLoadError(error)) {
    staleDeploy.handleFailure();
    return;
  }
  loading.setProgress(1, 'Initialization failed. Check console for details.');
});
