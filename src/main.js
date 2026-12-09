import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createLoop } from './core/loop.js';
import { createSettings } from './core/settings.js';
import { TwoStageSpring, damp } from './core/math.js';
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
camera.position.set(0, 1.72, 6.2);
camera.lookAt(0, 1.35, -1.5);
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

/**
 * Simple lit PBR test room for U1 so GTAO contact shadows, shadows, bloom,
 * GradePass split-tone, AgX tone mapping, and SMAA are visually verifiable.
 * Replaced by the full Merrow street block in U3.
 */
function buildTestRoom(targetScene) {
  const roomGroup = new THREE.Group();
  roomGroup.name = 'u1-test-room';

  const keyLight = new THREE.DirectionalLight('#ffe1b0', 2.4);
  keyLight.position.set(6.5, 9.5, 5.5);
  keyLight.castShadow = true;
  const shadowSize = settings.getShadowMapSize();
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 28;
  keyLight.shadow.camera.left = -9;
  keyLight.shadow.camera.right = 9;
  keyLight.shadow.camera.top = 9;
  keyLight.shadow.camera.bottom = -9;
  keyLight.shadow.bias = -0.0004;
  targetScene.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#9ec0dc', '#3d3932', 0.5);
  targetScene.add(hemiLight);

  const fillPoint = new THREE.PointLight('#ff9b42', 4.5, 14, 2);
  fillPoint.position.set(-3.6, 2.8, -1.2);
  targetScene.add(fillPoint);

  // Floor slab
  const floorMat = new THREE.MeshStandardMaterial({
    color: '#524e47',
    roughness: 0.82,
    metalness: 0.06,
  });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(16, 0.4, 16), floorMat);
  floor.position.set(0, -0.2, 0);
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // Back and side architectural walls to bounce AO and ground depth
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#6b655c',
    roughness: 0.86,
    metalness: 0.04,
  });
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(16, 5.2, 0.4), wallMat);
  backWall.position.set(0, 2.6, -6.2);
  backWall.receiveShadow = true;
  backWall.castShadow = true;
  roomGroup.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.2, 16), wallMat);
  leftWall.position.set(-7.8, 2.6, 0);
  leftWall.receiveShadow = true;
  roomGroup.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.2, 16), wallMat);
  rightWall.position.set(7.8, 2.6, 0);
  rightWall.receiveShadow = true;
  roomGroup.add(rightWall);

  // Hero test blocks: sandstone plinth, brushed gunmetal crate, matte ceramic block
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

  const blocks = [
    { size: [2.2, 1.4, 2.2], pos: [-2.1, 0.7, -1.6], rotY: 0.22, mat: stoneMat },
    { size: [1.3, 2.6, 1.3], pos: [2.1, 1.3, -2.4], rotY: -0.35, mat: metalMat },
    { size: [1.5, 0.9, 1.5], pos: [0.2, 0.45, -0.4], rotY: 0.08, mat: ceramicMat },
    { size: [0.85, 0.85, 0.85], pos: [-1.6, 1.825, -1.45], rotY: -0.42, mat: metalMat },
    { size: [1.1, 1.8, 1.1], pos: [-4.2, 0.9, -3.4], rotY: 0.1, mat: oliveMat },
    { size: [1.0, 3.6, 1.0], pos: [4.6, 1.8, -4.0], rotY: 0.0, mat: stoneMat },
  ];

  for (const b of blocks) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...b.size), b.mat);
    mesh.position.set(...b.pos);
    mesh.rotation.y = b.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    roomGroup.add(mesh);
  }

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

const roomRig = buildTestRoom(scene);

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

// Subtle camera settle spring ready for U2/U4 integration.
const idleBreathSpring = new TwoStageSpring({ attackDecay: 16, settleRate: 8 });
let baseCameraY = camera.position.y;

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

// Fixed-order rAF loop (PLAN.md section 2).
const loop = createLoop({
  sampleInput() {
    return null;
  },
  resolveShift() {
    // Shift state machine lands in U4.
  },
  tickPlayer() {
    // Player movement and collision land in U2.
  },
  tickCombat() {
    // Weapon firing and target logic land in U7.
  },
  tickPresentation(dt) {
    const breathTarget = Math.sin(loop.telemetry.elapsedSeconds * 1.35) * 0.012;
    idleBreathSpring.setTarget(breathTarget);
    const offset = idleBreathSpring.step(dt);
    camera.position.y = damp(camera.position.y, baseCameraY + offset, 12, dt);
  },
  render(dt) {
    post.render(dt);
  },
});

// Expose window.__sh debug and verification hook.
createDebugHook({
  renderer,
  post,
  loop,
  settings,
  state: appState,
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
  if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
    canvas.requestPointerLock();
  }
}

playOverlay.addEventListener('click', requestLock);
playOverlay.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' || event.code === 'Space') {
    event.preventDefault();
    requestLock();
  }
});

document.addEventListener('pointerlockchange', () => {
  appState.pointerLocked = document.pointerLockElement === canvas;
  if (!appState.testMode && appState.ready) {
    playOverlay.classList.toggle('hidden', appState.pointerLocked);
  }
});

document.addEventListener('pointerlockerror', () => {
  appState.pointerLocked = false;
  if (!appState.testMode && appState.ready) {
    playOverlay.classList.remove('hidden');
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
