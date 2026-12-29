/**
 * The Jackal: a works scout car of 2650, open cab under a roll cage, a gun ring behind the seats. It is there in both
 * eras, like the people in it. Okafor stands in the ring, Holt drives. Nose at -Z, origin on the ground between the axles.
 *
 * Body, ring mount, gun, wheels, lamps, windscreen and the light and shadow on the deck are one draw each.
 */
import * as THREE from 'three';
import { createGunPart } from '../viewmodel/gunBuilder.js';
import { createPoser } from '../cinematics/actorPoses.js';
import { deckAt } from '../world/transit/layout.js';
import { acrossX, bakeHull, bakeLamps, createDeckGlow, createHullMaterial, createLampMaterial, createTubes, shadeFor, wheelPart } from './vehicleKit.js';

const WHEEL_R = 0.46;
const AXLE = 1.45;
const TRACK = 0.88;
/** In the body's frame, metres: middle of the gun ring, its floor, the driver's seat floor. */
export const RING = Object.freeze({ x: 0, y: 1.62, z: 0.9 });
const WELL_Y = 0.61;
const SEAT = Object.freeze({ x: -0.4, y: 0.6, z: 0.14 });
const GUN_Y = 0.23; // bore over the ring
const GUN_Z = -0.42; // the pintle, ahead of the middle of the ring
const MUZZLE_Z = -1.36; // from the pintle

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** How the two sit and stand, in the actor's own space (see cinematics/actorPoses.js). */
export const DRIVER_POSE = Object.freeze({
  hip: [0, 0.2, -0.02], pelvis: [-0.22, 0, 0], chest: [0.02, 0, 0], head: [0.06, 0, 0],
  footL: { at: [0.17, 0.08, 0.72], toe: [0.1, 0.55, 0.85], knee: [0.25, 1, 0.1] },
  footR: { at: [-0.13, 0.08, 0.74], toe: [-0.05, 0.6, 0.8], knee: [-0.15, 1, 0.1] },
  handR: { at: [-0.17, 0.52, 0.4], gun: [0.2, 1.15, 0.2], elbow: [-0.9, -0.5, -0.3] },
  handL: { at: [0.17, 0.56, 0.42], dir: [-0.25, 0.2, 1], elbow: [0.9, -0.5, -0.3] },
});
export const GUNNER_POSE = Object.freeze({
  hip: [0, 0.89, -0.06], pelvis: [0.08, 0, 0], chest: [0.2, 0, 0], head: [-0.02, 0, 0],
  footL: { at: [0.17, 0.04, 0.12], toe: [0.25, 0, 1], knee: [0.15, 0, 1] },
  footR: { at: [-0.17, 0.04, -0.12], toe: [-0.35, 0, 1], knee: [-0.15, 0, 1] },
  handR: { at: [-0.13, 1.22, 0.24], gun: [0, 0, 0], elbow: [-1, -0.45, -0.35] },
  handL: { at: [0.13, 1.24, 0.27], dir: [-0.1, 0.05, 1], elbow: [1, -0.45, -0.35] },
});

function hullParts() {
  const p = createGunPart();
  const t = createTubes();
  const e = 1.4; // rubbed edges of big panels
  // --- Frame, floor, belly.
  p.slab('dark', [[-206, 52], [-192, 37], [150, 37], [214, 60], [214, 72], [-206, 74]], 50, { c: 4, edge: 1.3 });
  p.box('dark', [0, 58, 0], [146, 6, 142], { c: 1.5 });
  p.slab('steel', [[186, 40], [234, 64], [230, 74], [184, 60]], 46, { c: 2, edge: e });
  for (const x of [-30, -10, 10, 30]) p.box('dark', [x, 56, 212], [7, 3, 26], { c: 0.8, pitch: -0.46 });

  // --- Nose: a wedge with a raised spine, two louvred panels, a grille.
  p.slab('ochre', [[64, 62], [64, 109], [74, 111], [126, 104], [206, 86], [224, 72], [216, 60]], 54, { c: 5, edge: e });
  p.slab('ochre', [[70, 108], [76, 117], [118, 111], [172, 98], [176, 92]], 17, { c: 2.5, edge: e });
  p.box('dark', [0, 112.5, 121], [26, 5, 5], { c: 1 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) p.box('dark', [s * 35, 104.4 - i * 2.35, 112 + i * 11], [24, 3, 5], { c: 0.8, pitch: 0.22 });
    p.box('orange', [s * 50.4, 97, 96], [8, 1.2, 48], { c: 0.3, pitch: 0.2 });
    p.box('dark', [s * 44, 79, 219], [27, 20, 15], { c: 2.5 });
    p.box('bright', [s * 44, 79, 226], [22, 15, 3], { c: 1.2 });
    p.box('steel', [s * 25, 113, 70], [3, 4, 9], { c: 0.8 });
  }
  p.box('dark', [0, 78, 219], [54, 15, 9], { c: 1.6 });
  for (let i = -3; i <= 3; i++) p.box('steel', [i * 7.4, 78, 223.6], [2.2, 14, 3], { c: 0.5 });

  // --- Fenders, front and rear, with rubber lips.
  for (const s of [-1, 1]) {
    p.slab('ochre', [[88, 82], [98, 101], [118, 109], [166, 109], [192, 98], [204, 78], [197, 78], [185, 92], [163, 101.5], [121, 101.5], [105, 95], [96, 82]], 22, { c: 1.6, x: s * 88, edge: e });
    p.slab('ochre', [[-204, 80], [-195, 100], [-170, 110], [-122, 110], [-97, 100], [-86, 80], [-94, 80], [-103, 94], [-125, 102.5], [-167, 102.5], [-187, 94], [-196, 80]], 22, { c: 1.6, x: s * 88, edge: e });
    p.box('rubber', [s * 88, 80, 90.5], [43, 9, 2.4], { c: 0.7, pitch: -0.4 });
    p.box('rubber', [s * 88, 74, -201], [43, 22, 2.2], { c: 0.7, pitch: 0.12 });
    p.box('stripe', [s * 88, 110, 142], [30, 1.4, 34], { c: 0.4 });
    p.box('dark', [s * 88, 110, 142], [34, 1, 38], { c: 0.3 });
    // --- Cab sides, sill lockers, steps.
    p.slab('ochre', [[-66, 60], [-68, 108], [-52, 109], [-34, 98], [28, 97], [46, 106], [66, 109], [76, 60]], 5, { c: 1.8, x: s * 70, edge: e });
    p.box('orange', [s * 75.4, 88, 2], [0.8, 5, 74], { c: 0.2 });
    p.box('dark', [s * 90, 60, 0], [30, 24, 146], { c: 3, edge: 1.3 });
    p.box('ochre', [s * 91, 66, -34], [30, 22, 62], { c: 2.4, edge: e });
    p.box('ochre', [s * 91, 66, 36], [30, 22, 62], { c: 2.4, edge: e });
    for (const z of [-34, 36]) {
      p.box('steel', [s * 106.6, 68, z], [1.6, 4, 12], { c: 0.6 });
      p.box('dark', [s * 91, 77.6, z], [26, 1, 56], { c: 0.3 });
    }
    p.box('steel', [s * 100, 46, 0], [18, 3, 132], { c: 1 });
    // --- Gunner's well and the armour round it.
    p.slab('ochre', [[-64, 60], [-64, 112], [-124, 118], [-126, 60]], 4, { c: 1.4, x: s * 58, edge: e });
    p.box('steel', [s * 63, 98, -94], [2, 16, 34], { c: 0.8 });
    // --- Running gear.
    for (const z of [-145, 145]) {
      t.bar('steel', [s * 46, 50, z - 24], [s * 78, 46, z], 3);
      t.bar('steel', [s * 46, 50, z + 24], [s * 78, 46, z], 3);
      t.bar('bright', [s * 54, 92, z - 10], [s * 74, 54, z - 4], 2);
      for (let i = 0; i < 6; i++) t.ring('orange', [s * (57 + i * 2.6), 86 - i * 5, z - 9 + i * 0.8], 5.2, 1.1, { seg: 12 });
    }
  }

  // --- Engine deck behind the well: grille, turbine pipes, spare wheel cradle.
  p.slab('ochre', [[-124, 60], [-124, 114], [-150, 116], [-196, 108], [-216, 92], [-218, 60]], 54, { c: 5, edge: e });
  p.box('dark', [0, 114.5, -162], [80, 3, 58], { c: 1, pitch: -0.1 });
  for (const s of [-1, 1]) {
    p.lathe('copper', [s * 30, 103], [[-236, 7.6], [-237, 9.2], [-230, 9.8], [-204, 9.4], [-196, 7]], { seg: 20 });
    p.lathe('dark', [s * 30, 103], [[-196, 6], [-222, 7.6], [-236, 7.6]], { seg: 20 });
    p.lathe('steel', [s * 30, 103], [[-216, 9.5], [-216, 11], [-211, 11], [-211, 9.5]], { seg: 20 });
    for (let i = 0; i < 5; i++) p.box('dark', [s * 54.6, 100 - i * 6, -168], [2, 3, 38], { c: 0.6, roll: s * 0.3 });
    p.box('sand', [s * 64, 122, -150], [15, 34, 26], { c: 3 });
    p.box('sand', [s * 64, 140, -150], [5, 4, 13], { c: 1 });
    p.box('dark', [s * 64, 124, -150], [16.6, 3, 27.6], { c: 0.6 });
    p.box('dark', [s * 44, 80, -219], [30, 24, 4], { c: 1.4 });
  }
  p.box('steel', [0, 60, -222], [104, 14, 9], { c: 2.4 });
  for (const s of [-1, 1]) p.box('orange', [s * 34, 60, -227], [22, 5, 1], { c: 0.3 });
  p.box('dark', [0, 60, -231], [12, 9, 14], { c: 2 });
  t.bar('canvas', [-46, 124, -201], [46, 124, -201], 10, 14);
  for (const x of [-28, 28]) t.ring('rubber', [x, 124, -201], 10.4, 0.9, { seg: 18, tilt: Math.PI / 2 });

  // --- Cab: dash, wheel, seats, levers.
  p.slab('dark', [[40, 84], [38, 103], [44, 109], [66, 109], [66, 84]], 65, { c: 2.4 });
  for (const x of [-46, -30, 28, 52]) p.box('steel', [x, 99, 38.4], [11, 8, 2], { c: 1 });
  t.ring('rubber', [40, 105, 29], 17, 1.7, { seg: 28, tilt: Math.PI / 2 - 0.35 });
  t.bar('steel', [40, 105, 29], [40, 96, 46], 2.2);
  t.bar('dark', [24, 105, 29], [56, 105, 29], 1.4);
  for (const s of [-1, 1]) {
    p.box('seat', [s * 40, 70, -14], [46, 14, 48], { c: 4 });
    p.box('seat', [s * 40, 100, -43], [44, 58, 11], { c: 4, pitch: -0.14 });
    p.box('seat', [s * 40, 134, -49], [24, 14, 9], { c: 3.4, pitch: -0.14 });
    p.box('orange', [s * 40 - 12, 101, -36.4], [4, 56, 1], { c: 0.3, pitch: -0.14 });
    p.box('orange', [s * 40 + 12, 101, -36.4], [4, 56, 1], { c: 0.3, pitch: -0.14 });
  }
  p.box('dark', [0, 76, 8], [20, 28, 60], { c: 3 });
  t.bar('bright', [4, 90, 14], [6, 106, 18], 1.2).ball('orange', [6, 107, 18], 3);

  // --- Roll cage, windscreen frame, light bar.
  for (const s of [-1, 1]) {
    t.run('steel', [[s * 70, 104, 62], [s * 62, 168, 24], [s * 60, 173, -58], [s * 70, 106, -62]], 3.1, 12);
    t.run('steel', [[s * 60, 173, -58], [s * 56, 162, -94], [s * 52, 114, -150]], 3.1, 12);
    t.bar('steel', [s * 70, 108, -58], [s * 6, 171, -58], 2);
    t.bar('steel', [s * 56, 162, -94], [s * 43, 162, -92], 3);
  }
  t.bar('steel', [-62, 168, 24], [62, 168, 24], 3, 12).bar('steel', [-60, 173, -58], [60, 173, -58], 3, 12);
  t.bar('dark', [-69, 107, 60], [69, 107, 60], 2.6).bar('dark', [0, 107, 60], [0, 167, 25], 2.2);
  t.bar('steel', [-52, 114, -150], [52, 114, -150], 3);
  t.ring('steel', [0, 162, -90], 45, 3.4, { seg: 44 });
  t.ring('dark', [0, 157, -90], 47, 2.2, { seg: 44 });
  p.box('dark', [0, 175.5, 27], [112, 11, 10], { c: 2.4 });
  t.run('dark', [[-58, 114, -196], [-59, 150, -198], [-62, 246, -214]], 0.9, 6);
  p.box('dark', [-58, 113, -196], [9, 9, 9], { c: 2 });

  // --- Bull bar and the winch behind it.
  t.run('steel', [[-52, 62, 222], [-50, 92, 236], [50, 92, 236], [52, 62, 222]], 3.2, 12);
  t.bar('steel', [-51, 74, 230], [51, 74, 230], 2.6);
  for (const s of [-1, 1]) t.bar('steel', [s * 20, 60, 222], [s * 19, 92, 236], 2.6);
  p.box('dark', [0, 66, 226], [30, 10, 12], { c: 2 });
  for (const s of [-1, 1]) p.box('orange', [s * 40, 60, 229], [9, 12, 5], { c: 1.6 });
  return [p, t];
}

function lampParts() {
  const p = createGunPart();
  for (const s of [-1, 1]) {
    p.box('head', [s * 44, 79, 227.8], [17, 10, 1.4], { c: 0.6 });
    p.box('tail', [s * 44, 86, -221.6], [22, 5, 1.6], { c: 0.6 });
    p.box('brake', [s * 44, 76, -221.6], [22, 7, 1.6], { c: 0.6 });
    p.lathe('alarm', [s * 30, 103], [[-226, 0], [-226, 7.4]], { seg: 16 }); // the turbines at full boost
  }
  for (let i = -2; i <= 2; i++) p.box('head', [i * 21, 175.5, 32.4], [15, 6.4, 1.2], { c: 0.5 });
  return p;
}
const LAMP_COLORS = { head: '#ffe9c4', tail: '#ff2a18', brake: '#ff1c10', alarm: '#ff8a34' };

/** The part of the mount that only turns, about the middle of the ring. */
function mountParts() {
  const p = createGunPart();
  const t = createTubes();
  p.box('dark', [0, 4, 41], [24, 6, 14], { c: 2 });
  p.box('steel', [0, 11, 42], [8, 14, 8], { c: 1.6 });
  for (const s of [-1, 1]) p.box('steel', [s * 7.5, 19, 42], [2.4, 14, 9], { c: 0.8 });
  t.run('steel', [[-20, 3, 40], [-34, 2, 28], [-43, 1, 6]], 2);
  t.run('steel', [[20, 3, 40], [34, 2, 28], [43, 1, 6]], 2);
  return [p, t];
}

/** The gun, about its pintle: long heavy barrel in a slotted jacket, a shield, a box of belt, spade grips. */
function gunParts() {
  const p = createGunPart();
  const t = createTubes();
  p.box('dark', [0, 0, 4], [11, 14, 46], { c: 2 });
  p.box('steel', [0, 7.6, 2], [9, 3, 38], { c: 1 });
  p.box('dark', [0, -1, 32], [13, 12, 14], { c: 2.4 });
  p.lathe('steel', [0, 0], [[36, 5.4], [38, 6], [84, 6], [86, 5]], { flutes: 6, fluteDepth: 1.6, fluteSpan: [40, 82] });
  p.lathe('dark', [0, 0], [[84, 3.4], [122, 3.1], [122, 5], [124, 5.4], [135, 5.4], [136, 4.6], [136, 2.6], [124, 2.4]], { seg: 20 });
  for (let i = 0; i < 6; i++) p.box('bright', [Math.sin(i * 1.047) * 5.3, Math.cos(i * 1.047) * 5.3, 129.5], [1.4, 0.8, 7], { c: 0.3, roll: -i * 1.047 });
  p.box('sand', [16, -2, 6], [18, 24, 30], { c: 2 });
  p.box('orange', [25.4, 0, 6], [0.8, 6, 18], { c: 0.2 });
  p.box('copper', [8, 7, 6], [8, 3, 10], { c: 0.8 });
  // Two swept shield plates with a slot over the gun.
  for (const s of [-1, 1]) {
    p.slab('ochre', [[24, -16], [20, 22], [22.4, 22], [26.4, -16]], 13, { c: 0.8, x: s * 21, edge: 1.4 });
    p.slab('ochre', [[12, -14], [8, 20], [10.4, 20], [14.4, -14]], 6, { c: 0.8, x: s * 40, edge: 1.4 });
    p.box('dark', [s * 34, 2, 19], [3, 34, 8], { c: 0.6 });
    p.box('stripe', [s * 21, 13, 24.4], [20, 3, 0.6], { c: 0.2, pitch: 0 });
    t.run('steel', [[s * 4, -3, -18], [s * 13, -3, -20], [s * 13, 9, -21]], 1.6);
    t.bar('rubber', [s * 13, -2, -20], [s * 13, 8, -21], 2.3);
  }
  p.box('steel', [0, 11.5, 14], [2, 5, 3], { c: 0.5 });
  t.ring('steel', [0, 17, 14], 4, 0.6, { seg: 16, tilt: Math.PI / 2 });
  return [p, t];
}

function createFlash() {
  const geometry = new THREE.BufferGeometry();
  const pos = [];
  const uv = [];
  const quad = (a, b, c, d) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  };
  quad([-0.3, -0.3, -0.06], [0.3, -0.3, -0.06], [0.3, 0.3, -0.06], [-0.3, 0.3, -0.06]);
  quad([-0.16, 0, 0.1], [0.16, 0, 0.1], [0.16, 0, -0.85], [-0.16, 0, -0.85]);
  quad([0, -0.16, 0.1], [0, 0.16, 0.1], [0, 0.16, -0.85], [0, -0.16, -0.85]);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const uniforms = { uGlow: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    name: 'l6-roof-flash', uniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform float uGlow;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float d = length(q);
  float star = 0.62 + 0.38 * cos(atan(q.y, q.x) * 5.0);
  float k = smoothstep(star, 0.0, d);
  gl_FragColor = vec4(mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.9, 0.66), k) * k * uGlow * 4.0, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'l6-roof-flash';
  mesh.userData.skipAO = true;
  mesh.renderOrder = 9;
  mesh.visible = false;
  return { mesh, uniforms, dispose: () => (geometry.dispose(), material.dispose()) };
}

const QUARTER = new THREE.Matrix4().makeRotationZ(Math.PI / 2);

export function createJackalModel({ quality = null, settings = null, acquireActor = null, releaseActor = null } = {}) {
  const group = new THREE.Group();
  group.name = 'jackal';
  group.rotation.order = 'YXZ';
  const body = new THREE.Group();
  body.rotation.order = 'YXZ';
  group.add(body);

  const hull = createHullMaterial();
  const lamps = createLampMaterial();
  const glassMat = new THREE.MeshStandardMaterial({ color: '#0d161c', roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.6 });
  const geometries = [];
  const solid = (geometry, parent, material = hull.material, name = 'hull') => {
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `jackal-${name}`;
    mesh.castShadow = mesh.receiveShadow = material === hull.material;
    parent.add(mesh);
    return mesh;
  };
  solid(bakeHull(...hullParts()), body);
  solid(bakeLamps(lampParts(), LAMP_COLORS), body, lamps.material, 'lamps');

  // The armoured windscreen: two panes leaning back.
  const pane = new THREE.BufferGeometry();
  {
    const at = [];
    for (const [x0, x1] of [[-0.66, -0.02], [0.02, 0.66]]) {
      const [a, b, c, d] = [[x0, 1.08, -0.6], [x1, 1.08, -0.6], [x1 * 0.92, 1.67, -0.25], [x0 * 0.92, 1.67, -0.25]];
      at.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    pane.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    pane.computeVertexNormals();
  }
  const glass = solid(pane, body, glassMat, 'glass');
  glass.userData.skipAO = true;
  glass.renderOrder = 5;

  // The gun ring.
  const mount = new THREE.Group();
  mount.position.set(RING.x, RING.y, RING.z);
  body.add(mount);
  solid(bakeHull(...mountParts()), mount, hull.material, 'mount');
  const gun = new THREE.Group();
  gun.position.set(0, GUN_Y, GUN_Z);
  mount.add(gun);
  solid(bakeHull(...gunParts()), gun, hull.material, 'gun');
  const flash = createFlash();
  flash.mesh.position.z = MUZZLE_Z - 0.02;
  gun.add(flash.mesh);

  // Four wheels and the spare on the engine deck.
  const wheelGeo = acrossX(bakeHull(wheelPart(createGunPart())));
  geometries.push(wheelGeo);
  const wheels = new THREE.InstancedMesh(wheelGeo, hull.material, 5);
  wheels.name = 'jackal-wheels';
  wheels.castShadow = wheels.receiveShadow = true;
  wheels.frustumCulled = false;
  wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  body.add(wheels);
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _one = new THREE.Vector3(1, 1, 1);
  const _e = new THREE.Euler(0, 0, 0, 'YXZ');
  wheels.setMatrixAt(4, _m.compose(_p.set(0, 1.36, 1.64), _q.setFromEuler(_e.set(0.1, 0, 0)), _one).multiply(QUARTER));

  const glow = createDeckGlow({ halfWidth: 1.1, halfLength: 2.3, lampX: 0.44, lampY: 0.79, lampZ: -2.3, color: '#ffe2b4' });
  group.add(glow.mesh);

  // --- State -----------------------------------------------------------------------------------------------------
  const travel = new Float32Array(4);
  let shown = true;
  let warming = false;
  let headlights = 1;
  let damage = 0;
  let boosting = 0;
  let aimYaw = null; // world
  let aimPitch = 0;
  let gunYaw = 0; // against the body
  let gunPitch = 0;
  let recoil = 0;
  let flashAge = 1;
  let time = 0;
  let steer = 0;
  let wantGunner = false;
  let wantDriver = null; // null: from the first metre driven until the gunner gets off
  let rolling = false;
  let gunner = null;
  let driver = null;

  function board(variant, pose, fallback) {
    const actor = acquireActor?.(variant);
    if (!actor) return null;
    actor.play('Idle_Neutral', { fade: 0 });
    actor.update(0);
    actor.root.position.set(0, 0, 0);
    actor.root.quaternion.identity();
    const poser = createPoser(actor.root);
    if (poser) {
      // Solved once: from here on only the holder moves, so nobody pays for a skeleton solve per frame.
      if (!poser.set(pose)) poser.set(fallback);
      poser.update(1e-4);
    }
    const head = actor.root.getObjectByName('Head') ?? null;
    return { actor, poser, head, still: head ? head.quaternion.clone() : null };
  }
  function letGo(seat) {
    if (!seat) return null;
    seat.poser?.release();
    seat.actor.root.rotation.set(0, 0, 0);
    releaseActor?.(seat.actor);
    return null;
  }
  function crew() {
    const aboard = shown || warming;
    const drives = aboard && (wantDriver ?? (wantGunner && rolling));
    if (aboard && wantGunner && !gunner) gunner = board('okafor', GUNNER_POSE, 'standing');
    if (!(aboard && wantGunner) && gunner) gunner = letGo(gunner);
    if (drives && !driver) driver = board('holt', DRIVER_POSE, 'wary');
    if (!drives && driver) driver = letGo(driver);
  }

  const _at = new THREE.Vector3();
  const _turn = new THREE.Quaternion();
  const _half = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  const _look = new THREE.Quaternion();
  /** Puts an actor (who faces +Z) into the body's frame. */
  function seat(who, x, y, z, yaw, nod, turn) {
    const { root } = who.actor;
    root.position.copy(_at.set(x, y, z).applyMatrix4(body.matrixWorld));
    body.getWorldQuaternion(root.quaternion);
    root.quaternion.multiply(_turn.setFromEuler(_e.set(0, yaw, 0))).multiply(_half);
    if (who.head) who.head.quaternion.copy(who.still).multiply(_look.setFromEuler(_e.set(nod, turn, 0)));
  }
  function placeCrew() {
    if (!gunner && !driver) return;
    body.updateWorldMatrix(true, false);
    const sway = Math.sin(time * 1.7) * 0.02;
    // He stands behind the gun and walks round the ring with it.
    if (gunner) seat(gunner, RING.x + Math.sin(gunYaw) * 0.06, WELL_Y, RING.z + Math.cos(gunYaw) * 0.06, gunYaw, -gunPitch * 0.3 + sway, 0);
    if (driver) seat(driver, SEAT.x, SEAT.y, SEAT.z, 0, sway * 0.6, -steer * 0.3);
  }

  function placeWheels(jackal, dt) {
    const sp = Math.sin(body.rotation.x);
    const sr = Math.sin(body.rotation.z);
    const c = Math.cos(group.rotation.y);
    const s = Math.sin(group.rotation.y);
    for (let i = 0; i < 4; i++) {
      const z = i < 2 ? -AXLE : AXLE;
      const x = i % 2 ? TRACK : -TRACK;
      let up = -0.13;
      if (jackal.grounded) {
        // Where the deck is under this wheel, seen from the leaning body.
        const deck = deckAt(jackal.timeline, group.position.x + x * c + z * s, group.position.z - x * s + z * c);
        up = Number.isFinite(deck) ? deck - group.position.y - body.position.y + z * sp - x * sr : -0.13;
      }
      travel[i] = dt > 0 ? damp(travel[i], clamp(up, -0.15, 0.22), 30, dt) : clamp(up, -0.15, 0.22);
      _q.setFromEuler(_e.set(-(jackal.wheels?.[i]?.spin ?? 0), i < 2 ? -steer * 0.42 : 0, 0));
      wheels.setMatrixAt(i, _m.compose(_p.set(x, WHEEL_R + travel[i], z), _q, _one));
    }
    wheels.instanceMatrix.needsUpdate = true;
  }

  const REST = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, steer: 0, dip: 0, grounded: true, wheels: [], timeline: 1 };
  /** Follows the driving state (vehicle/jackal.js). Fine with dt 0. */
  function update(dt, jackal = REST) {
    time += dt;
    group.position.set(jackal.pos.x, jackal.pos.y, jackal.pos.z);
    group.rotation.y = jackal.yaw;
    const idle = Math.abs(jackal.speed) < 6 ? Math.sin(time * 41) * 0.0016 : 0; // the engine ticking over
    body.position.y = -(jackal.dip ?? 0) + idle;
    body.rotation.x = jackal.pitch ?? 0;
    body.rotation.z = -(jackal.roll ?? 0);
    steer = dt > 0 ? damp(steer, jackal.steer ?? 0, 14, dt) : jackal.steer ?? 0;
    placeWheels(jackal, dt);

    if (Math.abs(jackal.speed) > 0.4) rolling = true;
    crew();

    const toYaw = aimYaw === null ? 0 : wrap(aimYaw - jackal.yaw);
    gunYaw = wrap(gunYaw + wrap(toYaw - gunYaw) * (dt > 0 ? 1 - Math.exp(-13 * dt) : 1));
    gunPitch = dt > 0 ? damp(gunPitch, clamp(aimPitch - body.rotation.x * Math.cos(gunYaw), -0.32, 0.7), 14, dt) : gunPitch;
    recoil = damp(recoil, 0, 16, dt);
    mount.rotation.y = gunYaw;
    gun.rotation.x = gunPitch;
    gun.position.z = GUN_Z + recoil * 0.07;
    flashAge += dt;
    flash.mesh.visible = warming || flashAge < 0.045;

    const { levels } = lamps;
    const slowing = (jackal.throttle ?? 0) < -0.05 || jackal.braking;
    boosting = damp(boosting, jackal.boosting ? 1 : 0, 9, dt);
    const flicker = damage > 0.65 && Math.sin(time * 37) * Math.sin(time * 5.3) > 0.55 ? 0.25 : 1;
    levels.set(headlights * 5.5 * flicker, 1.6 * Math.max(0.25, headlights), slowing ? 4.5 : 0.35, 0.12 + boosting * (5 + Math.sin(time * 53)));
    glow.uniforms.uBeam.value = headlights * flicker * (jackal.timeline === 0 ? 0.35 : 1);
    const deck = deckAt(jackal.timeline ?? 1, jackal.pos.x, jackal.pos.z);
    glow.uniforms.uLift.value = Number.isFinite(deck) ? Math.max(0, jackal.pos.y - deck) : 9;
    glow.mesh.rotation.x = jackal.grounded ? body.rotation.x : 0;
    placeCrew();
  }

  function setLayers(mask) {
    group.traverse((o) => {
      if (o.isMesh) o.layers.mask = mask;
    });
  }
  function setQuality(tier = quality ?? settings?.quality) {
    glow.uniforms.uShade.value = shadeFor(tier);
  }
  setQuality();
  setLayers(1);
  update(0, REST);

  return {
    group,
    update,
    /** Okafor climbs into the ring, or gets off (and his actor goes back to the pool). */
    setGunner(on) {
      wantGunner = Boolean(on);
      if (!wantGunner) rolling = false;
      crew();
      placeCrew();
    },
    /** Holt behind the wheel: true, false, or null for "as soon as it rolls with a gunner". */
    setDriver(on) {
      wantDriver = on === null ? null : Boolean(on);
      crew();
      placeCrew();
    },
    /** World yaw (as the player's: 0 looks along -Z) and pitch, up positive. */
    aimGun(yaw, pitch = 0) {
      aimYaw = Number.isFinite(yaw) ? yaw : null;
      aimPitch = pitch;
    },
    fireGun() {
      recoil = 1;
      flashAge = 0;
      flash.mesh.rotation.z = (time * 17.3) % 6.283;
      flash.uniforms.uGlow.value = settings?.state?.reducedFlash ? 0.35 : 1;
      flash.mesh.visible = true;
    },
    muzzleWorld(out) {
      gun.updateWorldMatrix(true, false);
      return out.set(0, 0, MUZZLE_Z).applyMatrix4(gun.matrixWorld);
    },
    /** The driver's hips. */
    seatWorld(out) {
      body.updateWorldMatrix(true, false);
      return out.set(SEAT.x, SEAT.y + 0.2, SEAT.z).applyMatrix4(body.matrixWorld);
    },
    setHeadlights(k) {
      headlights = clamp(k, 0, 1);
    },
    /** 0 as new to 1 a wreck: soot, and headlights that flicker. */
    setDamage(k) {
      damage = clamp(k, 0, 1);
      hull.wear.y = damage;
    },
    setVisible(on) {
      shown = Boolean(on);
      group.visible = shown || warming;
      crew();
    },
    setQuality,
    /** Boot: the whole car in front of the camera, flash and all, so every program exists. */
    setWarmupVisible(on, camera = null) {
      warming = Boolean(on);
      group.visible = shown || warming;
      flash.mesh.visible = warming;
      if (warming && camera) {
        group.position.set(0, -1.6, -7).applyMatrix4(camera.matrixWorld);
        group.rotation.y = 0.6;
      }
    },
    getState: () => ({ gunner: Boolean(gunner), driver: Boolean(driver), gunYaw, gunPitch, damage, headlights }),
    dispose() {
      gunner = letGo(gunner);
      driver = letGo(driver);
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      wheels.dispose();
      hull.dispose();
      lamps.material.dispose();
      glassMat.dispose();
      glow.dispose();
      flash.dispose();
    },
  };
}
