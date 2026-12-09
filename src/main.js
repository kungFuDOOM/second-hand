import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createLoop } from './core/loop.js';
import { createSettings } from './core/settings.js';
import { createInput, normalizeCommand } from './core/input.js';
import { clamp } from './core/math.js';
import { CollisionWorld } from './world/collision.js';
import { createPlayer } from './player/player.js';
import { createCameraRig } from './player/camera.js';
import { createPostStack } from './render/post.js';
import { warmupRenderer } from './render/warmup.js';
import { createDebugHook } from './debug/hook.js';

const params = new URLSearchParams(window.location.search);
const isTestMode = params.get('test') === '1';

const canvas = document.getElementById('viewport');
const loadingScreen = document.getElementById('loading-screen');
const loadingStatus = document.getElementById('loading-status');
const playOverlay = document.getElementById('play-overlay');

const settings = createSettings(window.location.search);

const appState = {
  ready: false,
  timeline: 0, // 0 = THEN (2411), 1 = NOW (2650)
  testMode: isTestMode,
  pointerLocked: false,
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
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;

// World scene and primary camera (layers: 0 shared, 1 THEN, 2 NOW).
const scene = new THREE.Scene();
scene.background = new THREE.Color('#27313d');
scene.fog = new THREE.FogExp2('#27313d', 0.022);
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(
  settings.state.fov,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.1,
  180
);
camera.layers.enable(0);
camera.layers.enable(1);

// Separate viewmodel scene and camera placeholder (populated with arms in U5).
const vmScene = new THREE.Scene();
const vmCamera = new THREE.PerspectiveCamera(
  54,
  window.innerWidth / Math.max(1, window.innerHeight),
  0.02,
  4.0
);

// Pre-filtered PMREM RoomEnvironment so PBR materials have realistic specular IBL.
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const roomEnv = new RoomEnvironment();
const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
scene.environment = envRT.texture;
vmScene.environment = envRT.texture;
roomEnv.dispose();
pmremGenerator.dispose();

// Active collision world (U4 swaps between THEN and NOW CollisionWorld instances).
let activeCollision = new CollisionWorld('u2-test-room');

/**
 * Lit PBR test room from U1 extended with axis-aligned step-up stairs (0.25 m risers),
 * a jumpable 0.90 m ledge box, and a 1.32 m slide-under lintel for U2 movement tests.
 * Replaced by the full Merrow street block in U3.
 */
function buildTestRoom(targetScene, collisionWorld) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'u2-test-room';

  const keyLight = new THREE.DirectionalLight('#ffe1b0', 2.4);
  keyLight.position.set(6.5, 9.5, 5.5);
  keyLight.castShadow = true;
  const shadowSize = settings.getShadowMapSize();
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.camera.left = -10;
  keyLight.shadow.camera.right = 10;
  keyLight.shadow.camera.top = 10;
  keyLight.shadow.camera.bottom = -10;
  keyLight.shadow.bias = -0.0004;
  targetScene.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#9ec0dc', '#3d3932', 0.5);
  targetScene.add(hemiLight);

  const fillPoint = new THREE.PointLight('#ff9b42', 4.5, 14, 2);
  fillPoint.position.set(-3.6, 2.8, -1.2);
  targetScene.add(fillPoint);

  function addSolidBox(size, pos, mat, meta = {}) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...pos);
    if (meta.rotY) mesh.rotation.y = meta.rotY;
    mesh.castShadow = meta.castShadow ?? true;
    mesh.receiveShadow = meta.receiveShadow ?? true;
    roomGroup.add(mesh);

    if (meta.rotY) {
      collisionWorld.addFromMesh(mesh, meta);
    } else {
      collisionWorld.addFromCenterSize(
        pos[0],
        pos[1],
        pos[2],
        size[0],
        size[1],
        size[2],
        { ...meta, mesh }
      );
    }
    return mesh;
  }

  // Floor slab (top surface at y = 0).
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#524e47',
    roughness: 0.82,
    metalness: 0.06,
  });
  addSolidBox([16, 0.4, 16], [0, -0.2, 0], floorMat, {
    id: 'floor',
    tag: 'floor',
    castShadow: false,
  });

  // Perimeter architectural walls.
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#6b655c',
    roughness: 0.86,
    metalness: 0.04,
  });
  addSolidBox([16, 5.2, 0.4], [0, 2.6, -6.2], wallMat, {
    id: 'wall-back',
    tag: 'wall',
  });
  addSolidBox([16, 5.2, 0.4], [0, 2.6, 7.8], wallMat, {
    id: 'wall-front',
    tag: 'wall',
    castShadow: false,
  });
  addSolidBox([0.4, 5.2, 16], [-7.8, 2.6, 0], wallMat, {
    id: 'wall-left',
    tag: 'wall',
    castShadow: false,
  });
  addSolidBox([0.4, 5.2, 16], [7.8, 2.6, 0], wallMat, {
    id: 'wall-right',
    tag: 'wall',
    castShadow: false,
  });

  // Hero test blocks: sandstone plinth, brushed gunmetal crate, matte ceramic block.
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#9c8364',
    roughness: 0.76,
    metalness: 0.04,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#384049',
    roughness: 0.3,
    metalness: 0.88,
  });
  const ceramicMat = new THREE.MeshStandardMaterial({
    color: '#999d98',
    roughness: 0.62,
    metalness: 0.05,
  });
  const oliveMat = new THREE.MeshStandardMaterial({
    color: '#465641',
    roughness: 0.72,
    metalness: 0.1,
  });
  const stepMat = new THREE.MeshStandardMaterial({
    color: '#7a756c',
    roughness: 0.8,
    metalness: 0.06,
  });
  const trimYellowMat = new THREE.MeshStandardMaterial({
    color: '#d9a528',
    roughness: 0.55,
    metalness: 0.12,
  });

  const blocks = [
    { id: 'block-stone-left', size: [2.2, 1.4, 2.2], pos: [-2.1, 0.7, -1.6], rotY: 0.22, mat: stoneMat },
    { id: 'block-metal-right', size: [1.3, 2.6, 1.3], pos: [2.1, 1.3, -2.4], rotY: -0.35, mat: metalMat },
    { id: 'block-center', size: [1.5, 0.9, 1.5], pos: [0.2, 0.45, -0.4], rotY: 0.08, mat: ceramicMat },
    { id: 'block-cube-top', size: [0.85, 0.85, 0.85], pos: [-1.6, 1.825, -1.45], rotY: -0.42, mat: metalMat },
    { id: 'block-olive', size: [1.1, 1.8, 1.1], pos: [-4.2, 0.9, -3.4], rotY: 0.1, mat: oliveMat },
    { id: 'block-pillar', size: [1.0, 3.6, 1.0], pos: [4.6, 1.8, -4.0], rotY: 0.0, mat: stoneMat },
  ];

  for (const b of blocks) {
    addSolidBox(b.size, b.pos, b.mat, { id: b.id, tag: 'block', rotY: b.rotY });
  }

  // U2 Step-up flight on the right side (0.25 m risers <= 0.35 m step-up limit).
  addSolidBox([2.2, 0.25, 1.0], [4.5, 0.125, 2.9], stepMat, { id: 'step-1', tag: 'step' });
  addSolidBox([2.2, 0.5, 1.0], [4.5, 0.25, 1.9], stepMat, { id: 'step-2', tag: 'step' });
  addSolidBox([2.2, 0.75, 1.6], [4.5, 0.375, 0.6], stepMat, { id: 'step-3', tag: 'step' });

  // U2 Jumpable 0.90 m ledge box on the left side (above 0.35 m step-up, below 1.12 m jump apex).
  addSolidBox([2.2, 0.9, 1.8], [-4.6, 0.45, 2.4], stoneMat, { id: 'ledge-1', tag: 'ledge' });
  // Non-colliding safety-yellow lip cue along the jumpable ledge front edge.
  const ledgeTrim = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.08), trimYellowMat);
  ledgeTrim.position.set(-4.6, 0.88, 3.28);
  ledgeTrim.castShadow = false;
  ledgeTrim.receiveShadow = true;
  roomGroup.add(ledgeTrim);

  // U2 Low clearance lintel (underside at y = 1.32 m) for crouch/slide headroom testing.
  addSolidBox([2.6, 0.48, 0.6], [-4.6, 1.56, 0.2], metalMat, { id: 'lintel-beam', tag: 'overhang' });
  addSolidBox([0.28, 1.8, 0.6], [-6.04, 0.9, 0.2], metalMat, { id: 'lintel-post-l', tag: 'wall' });
  addSolidBox([0.28, 1.8, 0.6], [-3.16, 0.9, 0.2], metalMat, { id: 'lintel-post-r', tag: 'wall' });

  // Subtle HDR emissive marker strips to exercise UnrealBloomPass (threshold 1.05).
  const goldBeaconMat = new THREE.MeshStandardMaterial({
    color: '#1f2328',
    emissive: new THREE.Color('#f4b942'),
    emissiveIntensity: 2.2,
    roughness: 0.35,
    metalness: 0.5,
  });
  const goldStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.08), goldBeaconMat);
  goldStrip.position.set(-2.2, 3.4, -5.95);
  roomGroup.add(goldStrip);

  const tealBeaconMat = new THREE.MeshStandardMaterial({
    color: '#1f2328',
    emissive: new THREE.Color('#46d8d2'),
    emissiveIntensity: 2.0,
    roughness: 0.35,
    metalness: 0.5,
  });
  const tealStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.08), tealBeaconMat);
  tealStrip.position.set(2.2, 3.4, -5.95);
  roomGroup.add(tealStrip);

  // Metallic reference sphere resting on the central ceramic plinth for specular IBL check.
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), metalMat);
  sphere.position.set(0.2, 1.26, -0.4);
  sphere.castShadow = true;
  sphere.receiveShadow = true;
  roomGroup.add(sphere);

  targetScene.add(roomGroup);
  return { keyLight, hemiLight, fillPoint, sphere };
}

const roomRig = buildTestRoom(scene, activeCollision);

// Core U2 player, camera rig, and raw input controller.
const input = createInput({
  canvas,
  isTestMode,
  onLockChange(locked) {
    appState.pointerLocked = locked;
    if (!appState.testMode && appState.ready) {
      playOverlay.classList.toggle('hidden', locked);
    }
  },
  onLockError() {
    appState.pointerLocked = false;
    if (!appState.testMode && appState.ready) {
      playOverlay.classList.remove('hidden');
    }
  },
});

const player = createPlayer({
  settings,
  spawn: { x: 0, y: 0, z: 5.8, yaw: 0, pitch: -0.04 },
});

const cameraRig = createCameraRig({
  camera,
  settings,
});
cameraRig.snap(player);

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

function updateShadowResolution() {
  const size = settings.getShadowMapSize();
  if (roomRig.keyLight.shadow.mapSize.x !== size) {
    roomRig.keyLight.shadow.mapSize.set(size, size);
    if (roomRig.keyLight.shadow.map) {
      roomRig.keyLight.shadow.map.dispose();
      roomRig.keyLight.shadow.map = null;
    }
  }
}

function resolveShiftStage(_dt, _cmd) {
  // Shift state machine lands in U4 (always runs before player movement).
}

function tickPlayerStage(dt, cmd) {
  player.tick(dt, cmd, activeCollision);
}

function tickCombatStage(_dt, _cmd) {
  // Weapon firing and target logic land in U7.
}

function tickPresentationStage(dt, _cmd) {
  cameraRig.tick(dt, player);
}

// Fixed-order rAF loop (PLAN.md section 2).
const loop = createLoop({
  sampleInput(dt) {
    return input.sample(dt);
  },
  resolveShift: resolveShiftStage,
  tickPlayer: tickPlayerStage,
  tickCombat: tickCombatStage,
  tickPresentation: tickPresentationStage,
  render(dt) {
    post.render(dt);
  },
});

/**
 * Deterministic fixed-step simulation driver for automated movement tests
 * (`window.__sh.simulate(cmd, seconds)`). Runs the exact frame order without
 * waiting on wall-clock rAF timing, then renders one frame so screenshots match.
 */
function simulate(cmdOrFn = {}, seconds = 0.5, stepDt = 1 / 60) {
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
        if (raw.fire && raw.firePressed !== false) scratchCmd.firePressed = true;
      } else {
        scratchCmd.jumpPressed = false;
        scratchCmd.crouchPressed = false;
        scratchCmd.sprintPressed = false;
        scratchCmd.adsPressed = false;
        scratchCmd.firePressed = false;
        scratchCmd.reloadPressed = false;
        scratchCmd.shiftPressed = false;
        scratchCmd.meleePressed = false;
        scratchCmd.shiftReleased = false;
      }
    }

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

  post.render(dt);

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
  };
}

// Expose window.__sh debug and verification hook.
createDebugHook({
  renderer,
  post,
  loop,
  settings,
  state: appState,
  player,
  cameraRig,
  getCollision: () => activeCollision,
  simulate,
  onTimelineChange(timeline) {
    // Recolor key light in test room so THEN/NOW grade differences read clearly.
    if (timeline === 0) {
      roomRig.keyLight.color.set('#ffe1b0');
      roomRig.keyLight.intensity = 3.0;
      scene.background.set('#272b30');
      scene.fog.color.set('#272b30');
    } else {
      roomRig.keyLight.color.set('#9ab6cc');
      roomRig.keyLight.intensity = 1.9;
      scene.background.set('#181f26');
      scene.fog.color.set('#181f26');
    }
  },
  onQualityChange() {
    updateShadowResolution();
  },
});

// Pointer lock overlay wiring (skipped automatically when ?test=1).
function requestLock() {
  if (appState.testMode || !appState.ready) return;
  input.requestLock();
}

playOverlay.addEventListener('click', requestLock);
playOverlay.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    requestLock();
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
});

// Bootstrap: warm up shaders and post stack, then start rendering.
async function boot() {
  loadingStatus.textContent = 'Warming shaders and post pipeline...';

  appState.warmup = await warmupRenderer({
    renderer,
    scene,
    camera,
    vmScene,
    vmCamera,
    post,
    warmFrames: 2,
  });

  loadingScreen.classList.add('hidden');
  if (!appState.testMode) {
    playOverlay.classList.remove('hidden');
  }

  loop.start();
  appState.ready = true;
}

boot().catch((error) => {
  console.error('SECOND HAND boot failed:', error);
  loadingStatus.textContent = 'Initialization failed. Check console for details.';
});
