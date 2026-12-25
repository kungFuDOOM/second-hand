import * as THREE from 'three';
import { clamp, lerp } from '../core/math.js';
import { createArm } from './pistol.js';
import { createGunPart, createWearTextures } from './gunBuilder.js';

/**
 * The found long guns in first person: the Tollgate-12 breaching shotgun and the Meridian DMR. Both are
 * modelled in code (gunBuilder.js) around the SMG's own idle hand poses, in the same centimetre rig space
 * (+Z muzzle, +Y up, +X screen left): the right hand closes on a pistol grip and the left on a vertical
 * foregrip, and the sight line sits at the SMG's height, so hip, aim and sprint poses are shared.
 * Motion is keyed tracks that move the gun; both arms follow it with the pistol's two-bone IK.
 */
const SIGHT_Y = 20.96;
const PIVOT = new THREE.Vector3(0, 6, 9); // middle of the pistol grip
const PUMP_TRAVEL = 6.5;
const EDGE_TINT = 1.8; // rubbed rims on turned parts
const FINGERS = ['thumb', 'point', 'middle', 'ring', 'pink'];
// When the left hand drops off screen the arm goes down with it, so no elbow pops up into view.
const LOW_ARM = Object.freeze({
  forearm: new THREE.Vector3(0.35, -0.85, -0.4).normalize(),
  upper: new THREE.Vector3(0.2, -0.3, -1).normalize(),
});
const NO_AIM = Object.freeze({ forearm: new THREE.Vector3(), upper: new THREE.Vector3() });

const CHANNELS = ['gx', 'gy', 'gz', 'pitch', 'yaw', 'roll', 'lx', 'ly', 'lz', 'lroll', 'open', 'pump', 'bolt', 'trigger', 'item'];

const DRAW = [
  { t: 0, gx: -8, gy: -30, gz: -10, pitch: -0.6, roll: -0.45 },
  { t: 0.22, gy: 1.1, pitch: 0.06, roll: 0.03 },
  { t: 0.3 },
];
const HOLSTER = [{ t: 0 }, { t: 0.2, gx: -9, gy: -32, gz: -12, pitch: -0.7, roll: -0.5 }];
const MELEE = [
  { t: 0 },
  { t: 0.13, gx: -5, gy: 2, gz: -7, yaw: -0.25, roll: -0.25 },
  { t: 0.24, gx: 6, gy: 1, gz: 12, pitch: 0.1, yaw: 0.45, roll: 0.5 },
  { t: 0.36, gx: 5, gy: 0.5, gz: 8, yaw: 0.35, roll: 0.35 },
  { t: 0.6 },
];

/** Timing of the shell-by-shell reload, in seconds. */
export const SHELL_RELOAD = Object.freeze({ intro: 0.34, shell: 0.4, seat: 0.27, outro: 0.34, rack: 0.5 });

// Left hand (offsets from the foregrip) with a shell under the loading port, and as it pushes it home.
const PORT = Object.freeze({ lx: 0.6, ly: -4.6, lz: -14.5 });
const CANT = Object.freeze({ gx: 1.5, gy: 4.5, gz: -2, pitch: 0.2, yaw: -0.05, roll: 0.62 });

/** Keys and beats for topping up `count` shells; an empty gun also racks the pump at the end. */
export function planShellReload(count, empty) {
  const r = SHELL_RELOAD;
  const shells = Math.max(1, Math.floor(count) || 1);
  const low = { lx: 4, ly: -24, lz: -17, open: 0.15 };
  const track = [{ t: 0 }, { t: r.intro, ...CANT, ...low, item: 1 }];
  const beats = [];
  for (let i = 0; i < shells; i++) {
    const t = r.intro + i * r.shell;
    track.push({ t: t + r.seat * 0.72, ...CANT, gy: CANT.gy - 0.3, ...PORT, open: 0.12, item: 1 });
    track.push({ t: t + r.seat, ...CANT, gy: CANT.gy + 0.5, ...PORT, ly: PORT.ly + 2.3, lz: PORT.lz + 2.4, open: 0.12, item: 1 });
    track.push({ t: t + r.seat + 0.001, ...CANT, gy: CANT.gy + 0.5, ...PORT, ly: PORT.ly + 2.3, lz: PORT.lz + 2.4, open: 0.12, item: 0 });
    beats.push({ time: t + r.seat, event: 'shell_in', commit: true, repeat: true });
    if (i < shells - 1) track.push({ t: t + r.shell - 0.02, ...CANT, ...low, item: 0 }, { t: t + r.shell, ...CANT, ...low, item: 1 });
  }
  let t = r.intro + shells * r.shell;
  track.push({ t: t + r.outro * 0.7, gy: 1, roll: 0.1, open: 0.05 });
  if (empty) {
    track.push({ t: t + r.outro + 0.16, gy: 0.6, gz: -1.2, pitch: 0.06, pump: PUMP_TRAVEL });
    track.push({ t: t + r.outro + 0.32, gz: 0.7, pitch: -0.02 });
    beats.push({ time: t + r.outro + 0.1, event: 'pump_back', commit: false });
    beats.push({ time: t + r.outro + 0.27, event: 'pump_forward', commit: false });
    t += r.rack;
  }
  track.push({ t: t + r.outro });
  return { track, beats, duration: t + r.outro };
}

const SHOTGUN = Object.freeze({
  clips: Object.freeze({
    idle: { duration: 1 },
    fire: {
      duration: 0.72,
      track: [
        { t: 0 },
        { t: 0.03, trigger: 0.5 },
        { t: 0.2, gz: -0.4, pitch: 0.03 },
        { t: 0.34, gx: 0.4, gy: 0.5, gz: -1.6, pitch: 0.07, roll: 0.07, pump: PUMP_TRAVEL, bolt: PUMP_TRAVEL },
        { t: 0.5, gz: 0.9, pitch: -0.025, roll: 0.02 },
        { t: 0.72 },
      ],
      beats: [
        { time: 0.24, event: 'pump_back', commit: false },
        { time: 0.42, event: 'pump_forward', commit: false },
      ],
    },
    draw: { duration: 0.3, track: DRAW },
    holster: { duration: 0.2, track: HOLSTER },
    melee: { duration: 0.6, track: MELEE },
  }),
  muzzle: [0, 14.6, 63],
  eject: [-2.3, 14.4, 21],
  itemCentre: [-0.6, 9.4, 38.4], // where the held shell sits, relative to the left hand at rest
});

const MAG_GRAB = Object.freeze({ lx: 0.2, ly: -6.6, lz: -14.4 });
const MAG_CANT = Object.freeze({ gx: 0.5, gy: 3.6, gz: -1.5, pitch: 0.16, yaw: 0.02, roll: 0.42 });
const MAG_OUT = Object.freeze({ lx: 2.5, ly: -19, lz: -17 });
const MAG_LOW = Object.freeze({ lx: 4, ly: -44, lz: -8 });
const MAG_KEYS = [
  { t: 0 },
  { t: 0.26, ...MAG_CANT, ...MAG_GRAB, open: 0.3 },
  { t: 0.34, ...MAG_CANT, ...MAG_GRAB, open: 0.1 },
  { t: 0.341, ...MAG_CANT, ...MAG_GRAB, open: 0.1, item: 1 },
  { t: 0.52, ...MAG_CANT, gy: 4.6, roll: 0.46, ...MAG_OUT, open: 0.1, item: 1 },
  { t: 0.7, ...MAG_CANT, gy: -1.5, pitch: 0.05, roll: 0.2, ...MAG_LOW, open: 0.1, item: 1 },
  { t: 0.98, ...MAG_CANT, ...MAG_OUT, ly: -15, open: 0.1, item: 1 },
  { t: 1.14, ...MAG_CANT, gy: 3.2, ...MAG_GRAB, ly: MAG_GRAB.ly - 2.6, open: 0.1, item: 1 },
  { t: 1.22, ...MAG_CANT, gy: 5, pitch: 0.2, ...MAG_GRAB, open: 0.1, item: 1 },
  { t: 1.221, ...MAG_CANT, gy: 5, pitch: 0.2, ...MAG_GRAB, open: 0.1 },
];

const CARBINE = Object.freeze({
  clips: Object.freeze({
    idle: { duration: 1 },
    fire: {
      duration: 0.19,
      track: [{ t: 0 }, { t: 0.04, bolt: 5.5, trigger: 0.45 }, { t: 0.12, bolt: 0, trigger: 0.3 }, { t: 0.19 }],
    },
    draw: { duration: 0.3, track: DRAW },
    holster: { duration: 0.2, track: HOLSTER },
    melee: { duration: 0.6, track: MELEE },
    reload_tac: {
      duration: 1.85,
      track: [...MAG_KEYS, { t: 1.34, ...MAG_CANT, gy: 2.6, ...MAG_GRAB, open: 0.4 }, { t: 1.62, gy: 0.4, roll: 0.05, open: 0.15 }, { t: 1.85 }],
      beats: [
        { time: 0.36, event: 'mag_release', commit: false },
        { time: 0.44, event: 'mag_out', commit: false },
        { time: 1.2, event: 'mag_in', commit: true },
      ],
    },
    reload_empty: {
      duration: 2.35,
      // The bolt is locked back on the empty magazine; the left hand slaps the catch on the receiver.
      track: [
        ...MAG_KEYS.map((k) => ({ ...k, bolt: 5.5 })),
        { t: 1.4, ...MAG_CANT, gy: 2.6, lx: 3, ly: 1.5, lz: -15, open: 0.6, bolt: 5.5 },
        { t: 1.58, gx: 0.5, gy: 2.2, roll: 0.3, lx: 0.6, ly: 3.4, lz: -16, open: 0.5, bolt: 5.5 },
        { t: 1.66, gx: 0.2, gy: 1.6, gz: 1, roll: 0.22, lx: 0.2, ly: 3.2, lz: -16, open: 0.5, bolt: 0 },
        { t: 2.05, gy: 0.4, roll: 0.04, open: 0.15 },
        { t: 2.35 },
      ],
      beats: [
        { time: 0.36, event: 'mag_release', commit: false },
        { time: 0.44, event: 'mag_out', commit: false },
        { time: 1.2, event: 'mag_in', commit: false },
        { time: 1.58, event: 'bolt_pull', commit: false },
        { time: 1.64, event: 'bolt_release', commit: true },
      ],
    },
  }),
  muzzle: [0, 14.8, 78.5],
  eject: [-2.3, 14.8, 22],
});

export const LONG_GUNS = Object.freeze({ shotgun: SHOTGUN, carbine: CARBINE });

/** Shared by both guns: every opaque surface has the same maps, so they all use one shader program. */
function createMaterials() {
  const { map, orm, normal } = createWearTextures();
  const make = (name, color, roughness, metalness, bump, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      map,
      normalMap: normal,
      roughnessMap: orm,
      metalnessMap: orm,
      vertexColors: true,
      envMapIntensity: 1.35,
      ...extra,
    });
    m.name = `longgun-${name}`;
    m.normalScale.set(bump, bump);
    return m;
  };
  const glow = (name, color, power) =>
    make(name, '#0b0d0c', 0.4, 0, 0.2, { emissive: new THREE.Color(color), emissiveIntensity: power });
  return {
    steel: make('steel', '#565c63', 0.52, 0.92, 0.8),
    dark: make('dark', '#23272c', 0.66, 0.78, 0.7),
    polymer: make('polymer', '#1b1d1f', 0.92, 0.0, 0.9),
    olive: make('olive', '#4d5138', 0.8, 0.12, 0.8),
    sand: make('sand', '#7d6a4b', 0.78, 0.12, 0.8),
    brass: make('brass', '#b98a3c', 0.42, 0.95, 0.5),
    hull: make('hull', '#8e1f16', 0.62, 0.0, 0.4),
    hazard: make('hazard', '#c9861c', 0.7, 0.1, 0.6),
    void: make('void', '#050607', 0.95, 0.0, 0.2),
    tritium: glow('tritium', '#4dff9a', 2.4),
    amber: glow('amber', '#ff9a2e', 1.5),
  };
}

const rail = (part, y, z0, z1) => {
  part.box('dark', [0, y, (z0 + z1) / 2], [1.9, 0.5, z1 - z0], { c: 0.12 });
  for (let z = z0 + 0.5; z < z1 - 0.4; z += 1) part.box('dark', [0, y + 0.42, z], [2.1, 0.42, 0.55], { c: 0.1 });
};

const pistolGrip = (part, mat) => {
  part.slab(mat, [[13.2, 9.4], [5, 9.4], [4.4, 6.6], [2.6, -1.6], [8.4, -2.9], [9.6, 1.6], [11, 6.2]], 1.5, { c: 0.5, edge: 1.3 });
  for (let i = 0; i < 6; i++) part.box(mat, [0, 5.2 - i * 1.15, 7.3 - i * 0.34], [3.24, 0.34, 4], { c: 0.12, pitch: 0.24, edge: 1.4 });
  // Trigger guard.
  part.box('dark', [0, 4.5, 16], [1.1, 0.5, 8.2], { c: 0.15 });
  part.box('dark', [0, 6.8, 20], [1.1, 4.8, 0.5], { c: 0.15, pitch: 0.18 });
};

const foregrip = (part, mat, top) => {
  part.slab(mat, [[42, top], [36.6, top], [37.1, 4], [36.7, -2.2], [41.4, -2.6], [41.7, 4]], 1.55, { c: 0.55, edge: 1.3 });
  for (let i = 0; i < 6; i++) part.box(mat, [0, 6.4 - i * 1.5, 39.3], [3.24, 0.4, 4.2], { c: 0.12, edge: 1.4 });
};

/** A 12 gauge shell along Z, centred on (x, y, z), nose toward +Z. */
const shell = (part, [x, y, z]) => {
  part.lathe('brass', [x, y], [[z - 3, 0], [z - 3, 1.08], [z - 2.75, 1.08], [z - 2.7, 0.98], [z - 1.2, 0.98]], { seg: 14 });
  part.lathe('hull', [x, y], [[z - 1.2, 0.95], [z + 2.6, 0.95, 0.8], [z + 3, 0.7], [z + 2.8, 0]], { seg: 14 });
};

function modelShotgun(materials) {
  const body = createGunPart();
  // Receiver, with a dropped rear and a sculpted flank panel.
  body.slab('olive', [[31, 17], [5.5, 17], [1.5, 15.6], [1.5, 10.4], [5, 9], [30, 9], [31, 10]], 2.1, { c: 0.38 });
  body.slab('dark', [[29.4, 13.2], [14, 13.2], [12.5, 11.6], [12.5, 10], [29.4, 10]], 2.22, { c: 0.14 });
  body.box('dark', [0, 9, 22.5], [2.8, 0.5, 11], { c: 0.14 });
  body.box('void', [0, 8.86, 23.5], [2.1, 0.4, 7.4], { c: 0.05, edge: 1 }); // loading port
  body.box('void', [-2.06, 14.5, 21.4], [0.18, 2, 6.4], { c: 0.04, edge: 1 }); // ejection port
  for (const [y, z] of [[15.4, 7], [11.2, 6.4], [15.4, 28.6]]) body.box('steel', [2.12, y, z], [0.24, 0.8, 0.8], { c: 0.2, pitch: 0.4 });
  body.box('hazard', [2.12, 15.4, 12], [0.1, 0.7, 5.4], { c: 0.03, edge: 1.2 });
  pistolGrip(body, 'polymer');
  // Short stock with a rubber butt.
  body.slab('polymer', [[3, 14.8], [-13, 13.8], [-13, 11.7], [-3, 12.2], [3, 10.8]], 1.35, { c: 0.4, edge: 1.3 });
  body.slab('polymer', [[3, 11.6], [3, 9.8], [-1.6, 9.4], [-13, 4.6], [-13, 6.8]], 1.1, { c: 0.34, edge: 1.3 });
  body.slab('polymer', [[-11.4, 13], [-14.2, 13.4], [-14.2, 4.6], [-11.4, 5.2]], 1.45, { c: 0.36, edge: 1.3 });
  body.box('olive', [0, 14.3, -6.4], [2.3, 0.9, 9.6], { c: 0.3, pitch: -0.062 });
  body.box('void', [0, 9.3, -14.6], [3.2, 9, 1.3], { c: 0.4, edge: 1.6 });
  rail(body, 17.1, 8, 30);
  // Side saddle: four spare shells on the left flank, standing nose up.
  body.box('polymer', [2.45, 11.9, 24.2], [0.7, 1.3, 9.4], { c: 0.16 });
  for (let i = 0; i < 4; i++) {
    const z = 20.8 + i * 2.25;
    body.box('hull', [3.2, 12.6, z], [1.7, 3.8, 1.7], { c: 0.48, edge: 1.15 });
    body.box('brass', [3.2, 10.2, z], [1.8, 1.2, 1.8], { c: 0.46, edge: 1.3 });
  }
  // Ghost ring rear sight.
  body.box('dark', [0, 18.6, 11], [2.3, 1.3, 2.6], { c: 0.2 });
  body.lathe('dark', [0, SIGHT_Y], [[10.6, 1.12], [10.6, 1.5], [11.6, 1.5], [11.6, 1.12], [10.6, 1.12]], { seg: 24 });
  for (const s of [1, -1]) body.box('dark', [s * 1.75, 20, 11.1], [0.36, 3, 1.8], { c: 0.12 });
  // Barrel, muzzle and toothed breaching standoff.
  body.lathe('steel', [0, 14.6], [[30, 1.25], [57.6, 1.25], [57.8, 1.72], [62.4, 1.72], [62.6, 1.5], [62.6, 0.95], [57, 0.92]], { seg: 24 });
  body.lathe('void', [0, 14.6], [[59, 0.93], [59, 0]], { seg: 16 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    body.box('steel', [Math.sin(a) * 1.52, 14.6 + Math.cos(a) * 1.52, 63], [0.62, 0.62, 1.2], { c: 0.14, roll: -a });
  }
  // Vented heat shield: ribs and rails with open slots between them.
  const arc = { seg: 14, from: -2.05, to: 2.05 };
  for (let i = 0; i < 6; i++) {
    const z = 31 + i * 4.5;
    const w = i === 0 || i === 5 ? 2 : 1.1;
    body.lathe('dark', [0, 14.6], [[z, 1.75, EDGE_TINT], [z, 2.05, EDGE_TINT], [z + w, 2.05], [z + w, 1.75, EDGE_TINT]], arc);
  }
  for (const a of [-1.95, -1.17, -0.39, 0.39, 1.17, 1.95]) {
    body.box('dark', [Math.sin(a) * 1.92, 14.6 + Math.cos(a) * 1.92, 43], [0.72, 0.26, 24.4], { c: 0.08, roll: -a });
  }
  // Magazine tube, end cap and barrel clamp.
  body.lathe('steel', [0, 11.1], [[30, 1.12], [53.4, 1.12], [53.4, 1.34], [55.6, 1.34], [56, 1], [56, 0]], { seg: 20 });
  body.slab('dark', [[52.6, 16.4], [50.8, 16.4], [50.8, 9.6], [52.6, 9.6]], 1.7, { c: 0.3 });
  // Front post with its tritium bead on the sight line.
  body.slab('dark', [[57.4, 16.2], [51.6, 16.2], [54, 20.3], [55.4, 20.3]], 0.42, { c: 0.12 });
  body.lathe('steel', [0, SIGHT_Y - 0.12], [[54, 0], [54, 0.44], [55.2, 0.44], [55.2, 0]], { seg: 14 });
  body.lathe('tritium', [0, SIGHT_Y - 0.12], [[53.9, 0], [53.9, 0.27], [54.05, 0.27]], { seg: 14 });

  const pump = createGunPart();
  pump.slab('polymer', [[48.4, 12.9], [32.6, 12.9], [31.6, 12], [31.6, 9.9], [33, 8.9], [47.8, 8.9], [48.8, 10]], 2.35, { c: 0.5, edge: 1.3 });
  for (let i = 0; i < 9; i++) pump.box('polymer', [0, 10.9, 33.8 + i * 1.7], [5, 3, 0.7], { c: 0.22, edge: 1.5 });
  foregrip(pump, 'polymer', 9.4);

  const bolt = createGunPart();
  bolt.box('steel', [-1.94, 14.5, 21.4], [0.3, 1.7, 6.2], { c: 0.1 });
  const trigger = createGunPart();
  trigger.slab('steel', [[15, 9.2], [13.6, 9.2], [13.8, 6.8], [14.6, 5.4], [15.1, 5.6], [14.6, 7]], 0.42, { c: 0.1 });
  const item = createGunPart();
  shell(item, [0, 0, 0]);

  const group = new THREE.Group();
  const parts = { bolt: bolt.build('shotgun-bolt', materials), pump: pump.build('shotgun-pump', materials), trigger: trigger.build('shotgun-trigger', materials), item: item.build('shotgun-shell', materials) };
  group.add(body.build('shotgun-body', materials), ...Object.values(parts));
  return { group, parts };
}

/** Reflex reticle: a dot in a broken ring, drawn additively in the window. */
function createReticle() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const r = Math.hypot(dx, dy) * 2;
      const soft = (d, w) => Math.max(0, 1 - Math.abs(d) / w);
      const gap = Math.min(Math.abs(dx), Math.abs(dy)) < 0.045 ? 0 : 1;
      const v = Math.min(1, soft(r, 0.075) * 1.6 + soft(r - 0.72, 0.05) * gap * 0.9 + Math.max(0, 1 - r / 0.5) ** 3 * 0.16);
      const p = Math.round(v * 255);
      data.set([p, p, p, 255], (y * size + x) * 4);
    }
  }
  const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map,
      color: new THREE.Color(2.6, 0.5, 0.12),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    })
  );
  mesh.name = 'carbine-reticle';
  mesh.frustumCulled = false;
  return mesh;
}

function modelCarbine(materials) {
  const body = createGunPart();
  // Upper and lower receiver.
  body.slab('dark', [[33, 17.2], [2.5, 17.2], [1, 16], [1, 12.6], [33, 12.6]], 1.95, { c: 0.34 });
  body.slab('sand', [[31.4, 12.8], [2, 12.8], [2, 9.8], [5, 9], [20.6, 9], [21.2, 6.2], [31.2, 7.4]], 1.85, { c: 0.32 });
  body.box('void', [-1.9, 14.9, 22.4], [0.2, 1.8, 7], { c: 0.04, edge: 1 }); // ejection port
  body.box('steel', [1.9, 10.9, 24.6], [0.36, 1.3, 1.9], { c: 0.16 }); // bolt catch
  body.box('steel', [1.88, 11.2, 10.6], [0.36, 0.7, 1.8], { c: 0.16, pitch: 0.5 }); // selector
  body.box('amber', [1.96, 15.9, 27.4], [0.1, 0.28, 2.6], { c: 0.02, edge: 1 }); // witness strip
  for (const z of [6, 19]) body.box('steel', [1.88, 10.4, z], [0.24, 0.7, 0.7], { c: 0.2, pitch: 0.4 });
  pistolGrip(body, 'polymer');
  // Buffer tube and skeleton stock.
  body.lathe('dark', [0, 14], [[-9, 0], [-9, 1.3], [1.4, 1.3]], { seg: 16 });
  body.slab('polymer', [[-3, 15.6], [-16, 15.6], [-16, 13], [-3, 12.4]], 1.6, { c: 0.4, edge: 1.3 });
  body.slab('polymer', [[-13.4, 13.4], [-16.6, 13.4], [-16.6, 4.4], [-14, 4.4]], 1.5, { c: 0.36, edge: 1.3 });
  body.slab('polymer', [[-4, 12.8], [-6, 12.8], [-15, 6.6], [-15, 4.8]], 0.9, { c: 0.26, edge: 1.3 });
  rail(body, 17.2, 4, 55);
  // Slotted handguard.
  body.slab('sand', [[56, 17.2], [33, 17.2], [33, 16], [56, 16]], 1.9, { c: 0.3 });
  body.slab('sand', [[56, 13], [33, 13], [33, 11.6], [55, 11.6]], 1.9, { c: 0.3 });
  for (let i = 0; i < 6; i++) {
    const z = 33.8 + i * 4.3;
    body.slab('sand', [[z + 1.4, 16.4], [z, 16.4], [z - 0.4, 12.6], [z + 1, 12.6]], 2.02, { c: 0.2 });
  }
  body.lathe('steel', [0, 14.7], [[32, 0.8], [57, 0.8]], { seg: 12 }); // gas tube and barrel root through the slots
  body.box('dark', [0, 11.3, 39.4], [2.6, 0.8, 8], { c: 0.2 });
  foregrip(body, 'polymer', 11);
  // Fluted barrel, gas block and three-port brake.
  body.lathe('steel', [0, 14.8], [[55, 1.35], [57.6, 1.35], [58, 1.12], [58.6, 1.12]], { seg: 20 });
  body.lathe('steel', [0, 14.8], [[58.6, 1.12], [59.4, 1.12], [60.2, 1.12], [69.4, 1.12], [70.2, 1.12], [71.4, 1.12]], { flutes: 6, fluteDepth: 0.42, fluteSpan: [59.8, 69.8] });
  body.slab('dark', [[60.6, 17.4], [57.2, 17.4], [56.8, 13.2], [60.6, 13.2]], 1.3, { c: 0.3 });
  body.lathe('dark', [0, 14.8], [[71, 1], [71, 1.55], [73, 1.55], [73, 1.05], [73.7, 1.05], [73.7, 1.55], [75, 1.55], [75, 1.05], [75.7, 1.05], [75.7, 1.55], [77.8, 1.55], [78.2, 1.3], [78.2, 0.6], [74, 0.6]], { seg: 20 });
  body.lathe('void', [0, 14.8], [[75.6, 0.62], [75.6, 0]], { seg: 12 });
  // Reflex sight: riser, open window and hood.
  body.slab('dark', [[25.4, 19.2], [15.6, 19.2], [16.4, 17.6], [24.6, 17.6]], 1.25, { c: 0.2 });
  body.slab('dark', [[25, 19.7], [15.4, 19.7], [15.4, 18.9], [25, 18.9]], 1.95, { c: 0.2 });
  for (const s of [1, -1]) {
    body.slab('dark', [[25, 22.6], [21.4, 22.6], [19.6, 21], [17, 19.4], [25, 19.4]], 0.2, { c: 0.08, x: s * 1.78 });
  }
  body.box('dark', [0, 22.75, 23.2], [3.96, 0.42, 3.8], { c: 0.14 });
  body.box('dark', [0, 19.95, 17], [1.5, 0.5, 2.2], { c: 0.16 }); // emitter housing
  body.box('amber', [0, 20.1, 18.12], [0.36, 0.16, 0.06], { c: 0.01, edge: 1 });
  body.box('steel', [2.14, 19.3, 20], [0.5, 0.9, 1.6], { c: 0.2 }); // brightness dial

  const mag = createGunPart();
  mag.slab('dark', [[30.4, 9], [23.2, 9], [22.6, 2], [20.8, -5.4], [27.6, -7], [29.6, 1.2]], 1.25, { c: 0.3 });
  for (const [z, y] of [[25.8, 4.6], [25.2, 1.6], [24.5, -1.6]]) mag.box('dark', [0, y, z + 0.6], [2.66, 0.36, 5.4], { c: 0.1, pitch: 0.12 });
  mag.box('sand', [0, -6.4, 24.1], [2.8, 1, 7.4], { c: 0.26, pitch: 0.23 });
  mag.box('amber', [1.27, 0, 27], [0.06, 5, 0.34], { c: 0.02, pitch: -0.2, edge: 1 }); // round-count window

  const bolt = createGunPart();
  bolt.box('steel', [-1.78, 14.9, 22.6], [0.3, 1.5, 6.6], { c: 0.12 });
  bolt.box('steel', [-2.6, 15.2, 25], [1.5, 0.6, 0.8], { c: 0.18 });
  const trigger = createGunPart();
  trigger.slab('steel', [[15, 9.2], [13.6, 9.2], [13.8, 6.8], [14.6, 5.4], [15.1, 5.6], [14.6, 7]], 0.42, { c: 0.1 });

  const group = new THREE.Group();
  const parts = { bolt: bolt.build('carbine-bolt', materials), mag: mag.build('carbine-mag', materials), trigger: trigger.build('carbine-trigger', materials) };
  const reticle = createReticle();
  reticle.position.set(0, SIGHT_Y, 24.4);
  group.add(body.build('carbine-body', materials), ...Object.values(parts), reticle);
  return { group, parts };
}

function sampleTrack(track, time, out) {
  let i = 0;
  while (i < track.length - 2 && time > track[i + 1].t) i += 1;
  const a = track[i];
  const b = track[i + 1];
  const u = clamp((time - a.t) / Math.max(1e-5, b.t - a.t), 0, 1);
  const s = u * u * (3 - 2 * u);
  for (const c of CHANNELS) out[c] = lerp(a[c] || 0, b[c] || 0, s);
  return out;
}

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();

/**
 * Builds both guns beside the SMG. Call `captureIdle` once the idle clip has posed the skeleton. Each
 * returned rig has the same interface as the pistol, plus `clipLength`, `clipBeats` and `planReload`.
 */
export function createLongGuns({ parent, bones, bindPose }) {
  const materials = createMaterials();
  const find = (prefix) => bones.find((b) => b.name.startsWith(prefix));
  let arms = null;
  let fingers = [];

  function captureIdle() {
    const chain = (s) => [find(`${s}_arm_`), find(`${s}_elbow_`), find(`${s}_wrist_`)];
    arms = { right: createArm(...chain('R')), left: createArm(...chain('L')) };
    fingers = [];
    for (const side of ['R', 'L']) {
      const add = (bone, digit) => fingers.push({ bone, left: side === 'L', digit, grip: bone.quaternion.clone(), open: bindPose.get(bone.name) });
      FINGERS.forEach((name, digit) => {
        for (let j = 1; j <= 3; j++) add(find(`${side}_${name}${j}_`), digit);
      });
      add(find(`${side}_palm_`), 2);
    }
  }

  function createRig(id, spec, model) {
    const { group, parts } = model;
    group.name = `vm-${id}`;
    group.visible = false;
    parent.add(group);
    const anchor = ([x, y, z]) => {
      const o = new THREE.Object3D();
      o.position.set(x, y, z);
      group.add(o);
      return o;
    };
    const muzzleAnchor = anchor(spec.muzzle);
    const ejectAnchor = anchor(spec.eject);

    let plan = null; // the current shell reload
    const clip = (name) => (plan && /^reload/.test(name) ? plan : spec.clips[name]);
    const pose = {};
    const from = {};
    let blend = 0;
    const rightPos = new THREE.Vector3();
    const leftPos = new THREE.Vector3();
    const rightQuat = new THREE.Quaternion();
    const leftQuat = new THREE.Quaternion();

    function apply({ clip: name = 'idle', time = 0, locked = false }) {
      const track = clip(name)?.track;
      if (track) sampleTrack(track, time, pose);
      else for (const c of CHANNELS) pose[c] = 0;
      const item = pose.item > 0.5;
      if (blend > 0) {
        const w = blend * blend * (3 - 2 * blend);
        for (const c of CHANNELS) pose[c] = lerp(pose[c], from[c] ?? 0, w);
      }

      // The gun turns about its grip; both hands ride on it.
      _euler.set(-pose.pitch, pose.yaw, pose.roll, 'YXZ');
      group.quaternion.setFromEuler(_euler);
      group.position.copy(PIVOT).applyQuaternion(group.quaternion).multiplyScalar(-1).add(PIVOT);
      group.position.x += pose.gx;
      group.position.y += pose.gy;
      group.position.z += pose.gz;

      rightPos.copy(arms.right.idle.pos).applyQuaternion(group.quaternion).add(group.position);
      rightQuat.copy(group.quaternion).multiply(arms.right.idle.quat);
      leftPos.copy(arms.left.idle.pos);
      leftPos.x += pose.lx;
      leftPos.y += pose.ly;
      leftPos.z += pose.lz - pose.pump;
      leftPos.applyQuaternion(group.quaternion).add(group.position);
      _euler.set(0, 0, pose.lroll, 'YXZ');
      leftQuat.copy(group.quaternion).multiply(_q.setFromEuler(_euler)).multiply(arms.left.idle.quat);

      parts.trigger.position.z = -pose.trigger;
      parts.bolt.position.z = -(locked && !/^reload/.test(name) ? spec === CARBINE ? 5.5 : 0 : pose.bolt);
      if (parts.pump) parts.pump.position.z = -pose.pump;
      if (parts.item) {
        const [x, y, z] = spec.itemCentre;
        parts.item.visible = item;
        parts.item.position.set(x + pose.lx, y + pose.ly, z + pose.lz);
      }
      if (parts.mag) {
        // Locked to the hand from the moment it grabs the magazine until it is seated again.
        if (item) parts.mag.position.set(pose.lx - MAG_GRAB.lx, pose.ly - MAG_GRAB.ly, pose.lz - MAG_GRAB.lz);
        else parts.mag.position.set(0, 0, 0);
      }

      arms.right.solve(rightPos, rightQuat, NO_AIM, 0);
      arms.left.solve(leftPos, leftQuat, LOW_ARM, clamp((-pose.ly - 16) / 14, 0, 1));
      for (const f of fingers) f.bone.quaternion.copy(f.grip).slerp(f.open, f.left ? clamp(pose.open, 0, 1) : 0);
    }

    return {
      id,
      group,
      muzzleAnchor,
      ejectAnchor,
      clipLength: (name) => clip(name)?.duration,
      clipBeats: (name) => clip(name)?.beats ?? null,
      /** Shotgun only: sets how many shells the next reload puts in. */
      planReload(kind, shells) {
        if (spec === SHOTGUN) plan = planShellReload(shells, /empty/.test(kind));
      },
      apply,
      beginBlend() {
        Object.assign(from, pose);
        blend = 1;
      },
      endInspect() {},
      advance(dt) {
        blend = Math.max(0, blend - dt / 0.14);
      },
      clearBlend() {
        blend = 0;
      },
      restoreArms() {
        arms.right.reset();
        arms.left.reset();
      },
      getState: () => ({
        gun: group.position.toArray().map((v) => Number(v.toFixed(3))),
        pump: Number((pose.pump || 0).toFixed(3)),
        bolt: Number((pose.bolt || 0).toFixed(3)),
      }),
    };
  }

  /** A copy for the world (a pickup), in metres, centred on the gun. Shares geometry and materials. */
  function createWorldModel(id) {
    const source = { shotgun: shotgun.group, carbine: carbine.group }[id];
    if (!source) return null;
    const model = new THREE.Group();
    source.traverse((o) => {
      if (!o.isMesh || o.name === 'carbine-reticle' || /shell/.test(o.name) || /shell/.test(o.parent?.name)) return;
      model.add(new THREE.Mesh(o.geometry, o.material));
    });
    model.name = `world-${id}`;
    const bounds = new THREE.Box3().setFromObject(model);
    const centre = bounds.getCenter(new THREE.Vector3());
    for (const mesh of model.children) mesh.position.copy(centre).negate();
    const pivot = new THREE.Group();
    pivot.add(model);
    model.scale.setScalar(0.01);
    return pivot;
  }

  const shotgun = modelShotgun(materials);
  const carbine = modelCarbine(materials);
  return {
    captureIdle,
    createWorldModel,
    rigs: {
      shotgun: createRig('shotgun', SHOTGUN, shotgun),
      carbine: createRig('carbine', CARBINE, carbine),
    },
  };
}
