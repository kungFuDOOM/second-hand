/**
 * Breach-40: a six shot drum grenade launcher. A fat smoothbore under a slotted heat shield, a revolving drum hung
 * below the receiver and a range ladder in the sight. Modelled in code in the SMG's own space (cm, +Z muzzle,
 * +Y up, +X screen left) like the Kestrel-9: the authored hands, magazine and bolt clips fit it, the drum rides the
 * SMG's magazine node by its carry post and the charging handle its bolt node.
 *
 * Only ever loaded through `viewmodel.loadLauncher()`: nothing of it exists before level 6.
 */
import * as THREE from 'three';
import { createGunPart, createWearTextures } from './gunBuilder.js';
import { holdOver } from '../combat/grenades.js';

const BORE = 7.9;
export const LAUNCHER_MUZZLE = Object.freeze([0, BORE, 54.5]);
export const LAUNCHER_EJECT = Object.freeze([-2.8, 9.4, 12]);
const SIGHT_Y = 15.17; // the SMG's sight line
/** Clip speeds: a full drum is a heavy thing. Tactical 2.6 s, empty 3.1 s with the handle pulled. */
export const LAUNCHER_RELOAD_SECONDS = Object.freeze({ reload_tac: 2.6, reload_empty: 3.1 });
const CLIP_NODE = Object.freeze([0, -5.31, 18.12]); // rest position of the magazine node
const BOLT_NODE = Object.freeze([0, 11.32, 31.89]);
const CLIP_TILT = -0.22; // how the magazine node leans
export const CHAMBERS = 6;
const STEP = (Math.PI * 2) / CHAMBERS;
export const TURN_SECONDS = 0.34; // the drum indexing, well inside the fire interval
const THROW = 2.6; // cm the barrel comes back

const DRUM_AT = Object.freeze([0, 3.5, 0]); // drum axis in the magazine node's frame

function parts() {
  const body = createGunPart();
  const barrel = createGunPart();
  const drum = createGunPart();
  const post = createGunPart();
  const lever = createGunPart();

  // --- Receiver: slab sided lower in steel under a painted upper with a hump over the feed.
  body.slab('steel', [[-8, 4.0], [-7.2, 6.8], [24.5, 6.8], [26.6, 4.6], [25.4, 2.8], [10.6, 2.8], [9.4, 2.4], [-4.2, 2.4]], 2.35, { c: 0.32 });
  body.slab('paint', [[-8, 6.8], [-7.6, 9.8], [-5.4, 11.0], [15.0, 11.0], [18.6, 11.9], [25.6, 11.9], [27.2, 10.6], [27.2, 6.8]], 3.0, { c: 0.55 });
  for (const s of [-1, 1]) {
    body.slab('steel', [[3.4, 7.4], [2.6, 9.8], [16.2, 9.8], [17.4, 7.4]], 0.12, { c: 0.05, x: s * 3.04 });
    for (let i = 0; i < 5; i++) body.box('rubber', [s * 3.14, 8.6, 5.2 + i * 2.2], [0.14, 1.5, 0.9], { c: 0.04 });
    for (const [y, z] of [[4.6, -5.4], [4.6, 10.4], [5.2, 22.6], [10.0, -4.6], [10.2, 23.2]]) body.box('trim', [s * 2.98, y, z], [0.5, 0.9, 0.9], { c: 0.28, roll: 0 });
    body.box('orange', [s * 3.06, 11.0, 21.8], [0.1, 0.9, 5.2], { c: 0.03 }); // hazard flash on the hump
  }
  // Drum yoke: the drum hangs between two cheeks with a big axle nut in front.
  for (const z of [10.9, 25.3]) body.slab('steel', [[z - 0.7, 3.2], [z - 0.7, -0.6], [z - 0.2, -3.2], [z + 0.5, -3.2], [z + 0.8, -0.6], [z + 0.8, 3.2]], 2.2, { c: 0.25 });

  // --- Trigger group, rear grip, stock with a deep rubber pad.
  body.slab('steel', [[0.8, 3.0], [1.4, 0.5], [3.0, -0.9], [8.0, -0.9], [9.6, 0.7], [10.0, 3.0], [9.2, 3.0], [8.8, 1.2], [7.6, -0.05], [3.4, -0.05], [2.2, 0.9], [1.7, 3.0]], 0.5, { c: 0.12 });
  body.slab('trim', [[4.6, 3.2], [5.5, 3.2], [5.4, 2.0], [6.0, 0.7], [5.6, 0.55], [4.7, 1.8]], 0.3, { c: 0.08 });
  body.slab('rubber', [[-4.0, 3.6], [1.2, 3.6], [0.7, 1.4], [0.0, -0.4], [-0.3, -2.4], [-0.2, -3.6], [-0.8, -5.2], [-0.8, -6.4], [-1.4, -8.6], [-6.2, -9.0], [-5.6, -5.5], [-4.8, -1.4], [-5.0, 0.8], [-5.8, 2.4]], 1.65, { c: 0.6, edge: 1.15 });
  body.lathe('steel', [0, 8.6], [[-27, 0.0], [-27, 1.5], [-8, 1.5], [-8, 0]], { seg: 18 });
  for (const z of [-24, -20.6, -17.2, -13.8]) body.lathe('trim', [0, 8.6], [[z, 1.5], [z, 1.85], [z + 1.2, 1.85], [z + 1.2, 1.5]], { seg: 18 });
  body.slab('paint', [[-33, -0.8], [-33.4, 10.6], [-30.6, 11.4], [-25.4, 10.6], [-26.2, 6.6], [-28.0, 4.8], [-28.4, 0.6], [-30.2, -1.2]], 2.0, { c: 0.45 });
  body.slab('rubber', [[-36.4, -1.4], [-36.8, 5.0], [-36.4, 10.9], [-33.2, 11.1], [-32.8, -1.3]], 2.15, { c: 0.6, edge: 1.15 });
  body.slab('steel', [[-28, 4.6], [-28, 5.5], [-8, 6.2], [-8, 5.1]], 0.5, { c: 0.12 });

  // --- Fore end and front grip under the authored left hand.
  body.slab('steel', [[26, 4.8], [26, 3.0], [27.4, 2.4], [41.4, 2.4], [43, 3.4], [43, 4.8]], 2.2, { c: 0.35 });
  body.slab('rubber', [[27.2, 3.0], [39.6, 3.0], [36.6, 1.6], [33.6, 0.2], [32.6, -1.4], [32.2, -4.4], [32.5, -6.0], [32.0, -9.0], [27.6, -9.4], [27.8, -4.0], [27.2, 0.4]], 1.5, { c: 0.5, edge: 1.15 });

  // --- Slotted heat shield: three quarter bands standing off the barrel on two rails.
  for (let i = 0; i < 6; i++) {
    const z = 27.6 + i * 3.1;
    body.lathe('paint', [0, BORE], [[z, 3.35], [z + 0.15, 3.85], [z + 1.85, 3.85], [z + 2.0, 3.35], [z, 3.35]], { seg: 22, from: -1.9, to: 1.9 });
  }
  for (const a of [-1.75, -0.62, 0.62, 1.75]) body.box('steel', [Math.sin(a) * 3.62, BORE + Math.cos(a) * 3.62, 36.4], [0.55, 0.55, 18.8], { c: 0.12 });

  // --- Top rail and the hooded sight.
  body.box('steel', [0, 11.5, 6.5], [1.9, 0.8, 26], { c: 0.12 });
  for (let i = 0; i < 14; i++) body.box('steel', [0, 12.0, -5.4 + i * 1.8], [2.3, 0.5, 0.9], { c: 0.1 });
  body.slab('steel', [[-2.4, 12.1], [-2.4, 13.0], [-1.2, 13.6], [8.4, 13.6], [9.8, 12.9], [9.8, 12.1]], 2.2, { c: 0.25 });
  for (const s of [-1, 1]) body.slab('steel', [[1.6, 13.2], [2.4, 17.6], [6.6, 17.6], [7.4, 13.2]], 0.24, { c: 0.1, x: s * 2.75 });
  body.box('steel', [0, 17.8, 4.5], [6.0, 0.5, 4.2], { c: 0.18 });
  body.box('orange', [0, 18.1, 4.5], [1.2, 0.12, 3.0], { c: 0.03 });

  // --- The barrel, a 40 mm tube with a stepped collar. It slides back on its own node.
  barrel.lathe('steel', [0, BORE], [[22, 2.6], [23, 3.0], [45.6, 3.0], [45.9, 3.5, 1.5], [46.2, 3.7], [51.6, 3.7], [52.2, 3.4, 1.6], [54, 3.2, 1.6], [54, 2.15, 1.4], [44, 2.05, 0.35], [30, 2.05, 0.05], [30, 0, 0.02]], { seg: 28 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    barrel.box('steel', [Math.sin(a) * 3.62, BORE + Math.cos(a) * 3.62, 49], [0.7, 0.5, 4.2], { c: 0.12, roll: -a });
  }
  barrel.lathe('orange', [0, BORE], [[45.95, 3.72], [46.05, 3.78], [46.85, 3.78], [46.95, 3.72]], { seg: 28 });
  barrel.box('trim', [0, BORE + 4.3, 50.2], [0.45, 1.3, 0.9], { c: 0.12 }); // front post, below the sight line

  // --- The drum: fluted body, face plates, six shells showing at both ends. Axis along its own Z.
  drum.lathe('steel', [0, 0], [[-6.4, 0], [-6.4, 4.1], [-6.0, 4.6, 1.4], [-5.0, 4.75], [5.0, 4.75], [6.0, 4.6, 1.4], [6.4, 4.1], [6.4, 0]], { flutes: CHAMBERS, fluteDepth: 0.75, fluteSpan: [-4.0, 4.0] });
  drum.lathe('trim', [0, 0], [[6.3, 1.2], [6.9, 1.1], [7.2, 0.7], [7.2, 0]], { seg: 12 });
  drum.lathe('trim', [0, 0], [[-6.9, 0], [-6.9, 1.1], [-6.3, 1.2]], { seg: 12 });
  for (let i = 0; i < CHAMBERS; i++) {
    const a = i * STEP;
    const at = [Math.sin(a) * 2.95, Math.cos(a) * 2.95];
    drum.lathe('shell', at, [[6.35, 1.22], [6.7, 1.2], [7.35, 0.85], [7.6, 0.4], [7.65, 0]], { seg: 14 });
    drum.lathe('brass', at, [[-6.75, 0], [-6.75, 1.25], [-6.35, 1.3]], { seg: 14 });
    drum.lathe('steel', at, [[-6.8, 0], [-6.8, 0.35, 0.5], [-6.74, 0.36]], { seg: 8 }); // primer
  }

  // --- The carry post the left hand closes on, with a latch ring round the drum.
  post.slab('rubber', [[-2.4, 0.6], [2.6, 0.6], [2.8, -3.8], [3.6, -8.2], [-1.8, -8.6], [-2.6, -3.8]], 1.6, { c: 0.5, edge: 1.15 });
  post.slab('steel', [[-3.4, -8.0], [5.2, -7.6], [5.5, -9.8], [4.7, -10.4], [-3.0, -10.6]], 2.0, { c: 0.35 });
  post.slab('steel', [[-3.4, 0.2], [3.6, 0.2], [3.6, 1.2], [-3.4, 1.2]], 2.4, { c: 0.2 });
  post.box('orange', [0, -9.1, 5.32], [2.2, 0.8, 0.12], { c: 0.03, pitch: 0.08 });

  lever.slab('trim', [[-5.0, 0.6], [-4.0, 1.3], [1.6, 1.3], [2.2, 0.6]], 0.75, { c: 0.15 });
  lever.box('steel', [2.4, 1.0, 0], [4.8, 0.8, 0.8], { c: 0.15 });
  lever.lathe('rubber', [4.6, 1.0], [[-1.5, 0], [-1.5, 0.9], [1.5, 0.9], [1.5, 0]], { seg: 12 });
  return { body, barrel, drum, post, lever };
}

function createSurfaces() {
  const wear = createWearTextures(256);
  const surface = (color, roughness, metalness, normal, envMapIntensity) =>
    new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity, vertexColors: true,
      map: wear.map, normalMap: wear.normal, roughnessMap: wear.orm, metalnessMap: wear.orm,
      normalScale: new THREE.Vector2(normal, normal),
    });
  return {
    materials: {
      steel: surface('#3b4148', 0.62, 0.95, 0.6, 1.25),
      paint: surface('#4d5340', 0.86, 0.12, 0.5, 0.95), // olive, rubbed to the metal at the edges
      trim: surface('#8d9299', 0.46, 1.0, 0.45, 1.35),
      rubber: surface('#17191b', 1.0, 0.02, 0.9, 0.7),
      orange: surface('#d2561a', 0.8, 0.05, 0.35, 0.9),
      shell: surface('#c08a2c', 0.62, 0.35, 0.2, 1.1),
      brass: surface('#b88a45', 0.4, 1.0, 0.25, 1.4),
    },
    dispose() {
      for (const t of Object.values(wear)) t.dispose();
      for (const m of Object.values(this.materials)) m.dispose();
    },
  };
}

/** Collimated like the Kestrel's, with a ladder under the dot: where a shell comes down at 20 and 35 metres. */
function createReticleMaterial() {
  return new THREE.ShaderMaterial({
    name: 'BreachReticle',
    uniforms: {
      uAds: { value: 0 }, uGain: { value: 1 }, uCenter: { value: new THREE.Vector2(0, SIGHT_Y) },
      uDrop: { value: new THREE.Vector2(Math.tan(holdOver(20)), Math.tan(holdOver(35))) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vView; varying vec2 vPane;
      varying vec3 vRight; varying vec3 vUp; varying vec3 vBore;
      uniform vec2 uCenter;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = mv.xyz;
        vPane = position.xy - uCenter;
        vRight = normalize(modelViewMatrix[0].xyz);
        vUp = normalize(modelViewMatrix[1].xyz);
        vBore = normalize(modelViewMatrix[2].xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAds; uniform float uGain; uniform vec2 uDrop;
      varying vec3 vView; varying vec2 vPane;
      varying vec3 vRight; varying vec3 vUp; varying vec3 vBore;
      float line(float d, float half_, float w) { return 1.0 - smoothstep(half_ - w * 0.5, half_ + w, abs(d)); }
      void main() {
        vec3 d = normalize(vView);
        vec2 sight = vec2(dot(d, vRight), dot(d, vUp)) / max(dot(d, vBore), 0.05);
        vec2 p = mix(vPane / 26.0, sight, uAds);
        float w = max(fwidth(p.x) + fwidth(p.y), 1e-5) * 0.6;
        vec2 q = abs(p);
        float mark = 1.0 - smoothstep(0.0032, 0.0032 + w, length(p));
        // A chevron over the dot, then a rung for each range, narrower the further out.
        mark = max(mark, line(p.y + q.x * 0.9 - 0.016, 0.0010, w) * step(q.x, 0.020));
        mark = max(mark, line(p.y + uDrop.x, 0.0010, w) * step(q.x, 0.020));
        mark = max(mark, line(p.y + uDrop.y, 0.0010, w) * step(q.x, 0.012));
        mark = max(mark, line(p.x, 0.0007, w) * step(0.008, -p.y) * step(-p.y, uDrop.y));
        float halo = exp(-dot(p, p) * 900.0) * 0.05;
        gl_FragColor = vec4(vec3(0.34, 3.0, 0.62) * (mark + halo) * uGain, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

const smooth = (k) => k * k * (3 - 2 * k);

/** The launcher in Holt's hands. Hangs its pieces on the SMG's own animated nodes. */
export function createLauncher({ baseNode, clipNode, boltNode, droppedMag = null }) {
  const surfaces = createSurfaces();
  const { materials } = surfaces;
  const built = Object.fromEntries(Object.entries(parts()).map(([name, part]) => [name, part.build(`vm-launcher-${name}`, materials)]));

  // The magazine node leans; the drum inside it stays true to the bore.
  const cell = new THREE.Group();
  cell.name = 'vm-launcher-cell';
  cell.rotation.x = -CLIP_TILT;
  built.drum.position.fromArray(DRUM_AT);
  cell.add(built.drum, built.post);

  const pane = new THREE.PlaneGeometry(5.0, 3.9);
  const glassMat = new THREE.MeshStandardMaterial({ color: '#20352a', roughness: 0.05, metalness: 0.4, envMapIntensity: 1.1, transparent: true, opacity: 0.14, depthWrite: false });
  const reticleMat = createReticleMaterial();
  const glass = new THREE.Mesh(pane, glassMat);
  const reticle = new THREE.Mesh(pane, reticleMat);
  glass.name = 'vm-launcher-glass';
  reticle.name = 'vm-launcher-reticle';
  for (const [mesh, z, order] of [[glass, 5.4, 1], [reticle, 5.3, 2]]) {
    mesh.rotation.y = Math.PI;
    mesh.position.set(0, 15.6, z);
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
  }
  // The reticle's shader works in the gun's own axes, so its plane is baked instead of turned.
  const reticleGeo = pane.clone().rotateY(Math.PI).translate(0, 15.6, 5.3);
  reticle.geometry = reticleGeo;
  reticle.rotation.set(0, 0, 0);
  reticle.position.set(0, 0, 0);
  built.body.add(glass, reticle);

  const groups = { body: built.body, barrel: built.barrel, cell, lever: built.lever };
  baseNode?.add(built.body, built.barrel);
  clipNode?.add(cell);
  boltNode?.add(built.lever);
  for (const g of Object.values(groups)) g.visible = false;
  // The empty drum that drops free in a reload: the same meshes under the falling copy of the magazine.
  let fallen = null;
  if (droppedMag) {
    fallen = cell.clone();
    fallen.visible = false;
    droppedMag.add(fallen);
  }

  let turned = 0; // chambers gone round
  let turn = 1; // 0 as the shot goes .. 1 the next chamber is up
  let throwBack = 0;
  let kick = 0;
  return {
    groups,
    materials,
    setVisible(visible) {
      for (const g of Object.values(groups)) g.visible = visible;
    },
    fire() {
      turned += 1;
      turn = 0;
      throwBack = 1;
      kick = 1;
    },
    /** `reloadTime` is the clip time of a running reload, or null; `ads` is 0..1. */
    update(dt, reloadTime = null, ads = 0) {
      turn = Math.min(1, turn + dt / TURN_SECONDS);
      throwBack = Math.max(0, throwBack - dt * 5.2);
      kick = Math.max(0, kick - dt * 6);
      const swapping = reloadTime !== null && reloadTime > 0.45 && reloadTime < 1.07;
      // The pawl drags it past the notch and lets it fall back.
      const k = turn < 1 ? smooth(turn) + Math.sin(turn * Math.PI) * 0.09 : 1;
      built.drum.rotation.z = -(turned - 1 + k) * STEP;
      built.barrel.position.z = -smooth(throwBack) * THROW;
      reticleMat.uniforms.uAds.value = ads;
      reticleMat.uniforms.uGain.value = swapping ? 0.3 : 1 + kick * 0.6;
    },
    reset() {
      turned = 0;
      turn = 1;
      throwBack = kick = 0;
      built.drum.rotation.z = 0;
      built.barrel.position.z = 0;
    },
    getState: () => ({ chamber: turned % CHAMBERS, turn: Number(turn.toFixed(3)), barrel: Number(built.barrel.position.z.toFixed(3)) }),
    dispose() {
      for (const g of Object.values(groups)) {
        g.removeFromParent();
        g.traverse((o) => o.geometry?.dispose());
      }
      fallen?.removeFromParent();
      glassMat.dispose();
      reticleMat.dispose();
      surfaces.dispose();
    },
  };
}

/**
 * The whole launcher as still meshes in metres, muzzle down +Z, for the rack it is found in. Brings its own materials.
 * The layer may come first or, like the Kestrel's, second.
 */
export function createLauncherProp(a = 2, b = null) {
  const layer = typeof a === 'number' ? a : (b ?? 2);
  const surfaces = createSurfaces();
  const group = new THREE.Group();
  const built = parts();
  const at = {
    drum: [CLIP_NODE[0] + DRUM_AT[0], CLIP_NODE[1] + DRUM_AT[1], CLIP_NODE[2] + DRUM_AT[2]],
    post: CLIP_NODE,
    lever: BOLT_NODE,
  };
  for (const [name, part] of Object.entries(built)) {
    const g = part.build(`breach-${name}`, surfaces.materials);
    if (at[name]) g.position.fromArray(at[name]);
    g.traverse((o) => {
      o.layers.set(layer);
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = true;
    });
    group.add(g);
  }
  group.scale.setScalar(0.01);
  return {
    group,
    dispose() {
      group.removeFromParent();
      group.traverse((o) => o.geometry?.dispose());
      surfaces.dispose();
    },
  };
}
