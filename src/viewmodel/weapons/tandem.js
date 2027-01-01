/**
 * Tandem-2: a LONGCASE survey gun. Instrument first, gun second: a cream enamel case like a theodolite's, worn brass
 * collars and limb, a bubble level across the top, two barrels side by side under one sighting ring. Modelled in code in
 * the SMG's own space (cm, +Z muzzle, +Y up, +X screen left) so that the authored hands, magazine and bolt clips fit it.
 *
 * viewmodel.loadWeapon('tandem') makes it without a word about the SMG's nodes, so it looks for them itself once it
 * hangs in the viewmodel, and rides them from then on. If they are not there it stays where it was put.
 */
import * as THREE from 'three';
import { createGunPart, createWearTextures } from '../gunBuilder.js';

const BORE = 7.9;
const APART = 1.72; // half the distance between the bores
const SIGHT_Y = 15.17; // the SMG's sight line
export const TANDEM_MUZZLE = Object.freeze([0, BORE, 52.4]);
export const TANDEM_EJECT = Object.freeze([-2.8, 9.4, 13]);
export const TANDEM_RELOAD_SECONDS = Object.freeze({ reload_tac: 2.2, reload_empty: 2.7 });
const CLIP_TILT = -0.22; // how the magazine node leans
const LEVEL_AT = Object.freeze([0, 12.35, 6.2]);
const RING_Z = 21.5;

function parts() {
  const body = createGunPart();
  const cell = createGunPart();
  const knob = createGunPart();

  // --- The case: cream enamel over steel, the corners thumbed through to the primer.
  body.slab('steel', [[-8.2, 4.2], [-7.4, 6.4], [26.6, 6.4], [28.0, 5.0], [26.4, 3.0], [10.0, 3.0], [9.0, 2.4], [-4.2, 2.4]], 2.3, { c: 0.3 });
  body.slab('enamel', [[-8.8, 6.2], [-8.4, 9.0], [-6.4, 11.0], [14.6, 11.0], [17.4, 10.4], [25.4, 10.4], [27.6, 9.0], [27.6, 6.2]], 3.2, { c: 0.7, edge: 1.3 });
  for (const s of [-1, 1]) {
    body.slab('enamel', [[-5.8, 7.0], [-5.8, 10.0], [12.8, 10.0], [12.8, 7.0]], 0.14, { c: 0.08, x: s * 3.24, edge: 1.2 });
    for (const [y, z] of [[6.9, -7.2], [6.9, 15.4], [6.9, 25.8], [9.6, 24.4], [9.6, 15.4]]) body.lathe('brass', [s * 3.0, y], [[z - 0.5, 0], [z - 0.5, 0.5], [z + 0.5, 0.5], [z + 0.5, 0]], { seg: 10 });
  }
  // The limb: a graduated brass arc on the left side, with its pointer.
  for (let i = 0; i <= 12; i++) {
    const a = -1.15 + (i / 12) * 2.3;
    body.box('brass', [3.42, 7.1 + Math.cos(a) * 2.3, 20.4 + Math.sin(a) * 3.2], [0.16, 0.62, 0.86], { c: 0.05, pitch: -a * 0.8 });
    if (i % 3 === 0) body.box('dark', [3.53, 7.1 + Math.cos(a) * 2.3, 20.4 + Math.sin(a) * 3.2], [0.06, 0.5, 0.12], { c: 0.01, pitch: -a * 0.8 });
  }
  body.box('brass', [3.46, 7.7, 20.4], [0.14, 1.8, 0.3], { c: 0.04 });

  // --- Trigger group, grip and a slim stock with a leather pad: it was made to be carried all day.
  body.slab('steel', [[0.8, 3.0], [1.4, 0.5], [3.0, -0.9], [7.6, -0.9], [8.2, 0.7], [8.2, 1.2], [7.2, -0.05], [3.4, -0.05], [2.2, 0.9], [1.7, 3.0]], 0.5, { c: 0.12 });
  body.slab('brass', [[4.4, 3.2], [5.6, 3.2], [5.5, 2.0], [6.1, 0.7], [5.6, 0.5], [4.6, 1.8]], 0.42, { c: 0.1 });
  body.slab('leather', [[-4.0, 3.6], [1.2, 3.6], [0.7, 1.4], [0.0, -0.4], [-0.3, -2.4], [-0.2, -3.6], [-0.8, -5.2], [-0.8, -6.4], [-1.4, -8.6], [-6.2, -9.0], [-5.6, -5.5], [-4.8, -1.4], [-5.0, 0.8], [-5.8, 2.4]], 1.6, { c: 0.6, edge: 1.25 });
  for (const [y, z0] of [[8.0, -30], [4.4, -29]]) body.lathe('brass', [0, y], [[z0, 0], [z0, 0.9], [-7, 0.9], [-7, 0]], { seg: 14 });
  body.slab('enamel', [[-32.4, 1.4], [-32.8, 11.0], [-29.2, 11.0], [-27.6, 9.0], [-27.6, 4.0], [-29.4, 1.2]], 1.7, { c: 0.5, edge: 1.3 });
  body.slab('leather', [[-35.2, 0.6], [-35.6, 5.4], [-35.2, 11.2], [-32.4, 11.4], [-32.0, 0.7]], 2.0, { c: 0.6, edge: 1.2 });

  // --- Front grip under the authored left hand.
  body.slab('steel', [[27.0, 5.4], [27.0, 3.2], [28.2, 2.6], [40.0, 2.6], [41.4, 3.6], [41.4, 5.4]], 2.1, { c: 0.35 });
  body.slab('leather', [[27.2, 3.0], [39.6, 3.0], [36.6, 1.6], [33.6, 0.2], [32.6, -1.4], [32.2, -4.4], [32.5, -6.0], [32.0, -9.0], [27.6, -9.4], [27.8, -4.0], [27.2, 0.4]], 1.5, { c: 0.5, edge: 1.2 });

  // --- Two barrels in brass collars, each with its own crown.
  for (const s of [-1, 1]) {
    const at = [s * APART, BORE];
    body.lathe('steel', at, [[26, 1.15], [51.4, 1.05], [52.0, 0.95], [52.0, 0.62], [44, 0.6]], { seg: 20 });
    body.lathe('enamel', at, [[27.2, 1.1], [27.2, 1.5], [39.6, 1.5], [40.0, 1.1]], { seg: 20 });
    body.lathe('brass', at, [[48.6, 1.0], [48.6, 1.5, 1.4], [49.0, 1.62, 1.4], [51.2, 1.62], [51.6, 1.45, 1.4], [51.6, 1.0]], { seg: 20, flutes: 10, fluteDepth: 0.08, fluteSpan: [49.1, 51.1] });
    body.lathe('bore', at, [[51.9, 0.62], [44, 0.6], [44, 0]], { seg: 14 });
  }
  for (const z of [30.4, 40.2, 46.2]) body.slab('brass', [[z, 6.1], [z, 9.7], [z + 0.9, 9.7], [z + 0.9, 6.1]], 3.3, { c: 0.3 });

  // --- The top: a rail, the cradle of the level, the sighting ring.
  body.box('steel', [0, 11.3, 8], [1.9, 0.8, 24], { c: 0.12 });
  for (const x of [-2.2, 2.2]) body.box('brass', [LEVEL_AT[0] + x, LEVEL_AT[1] - 0.1, LEVEL_AT[2]], [0.5, 1.4, 1.5], { c: 0.16 });
  body.box('brass', [0, LEVEL_AT[1] - 0.78, LEVEL_AT[2]], [4.9, 0.3, 1.5], { c: 0.1 });
  body.slab('brass', [[RING_Z - 0.8, 11.3], [RING_Z - 0.4, 12.9], [RING_Z + 0.4, 12.9], [RING_Z + 0.8, 11.3]], 0.9, { c: 0.15 });
  body.lathe('brass', [0, SIGHT_Y], [[RING_Z - 0.35, 2.0], [RING_Z - 0.35, 2.3, 1.4], [RING_Z + 0.35, 2.3, 1.4], [RING_Z + 0.35, 2.0], [RING_Z - 0.35, 2.0]], { seg: 32 });
  for (const s of [-1, 1]) body.box('dark', [s * 1.35, SIGHT_Y, RING_Z], [1.3, 0.1, 0.12], { c: 0.01 }); // stadia wires
  body.box('dark', [0, SIGHT_Y - 1.35, RING_Z], [0.1, 1.3, 0.12], { c: 0.01 });

  // --- The magazine: a flat cream box with a brass foot, and the knob that stands for a bolt.
  cell.slab('enamel', [[-2.4, 3.4], [2.6, 3.4], [2.9, -3.8], [3.5, -7.6], [-1.7, -8.0], [-2.6, -3.8]], 1.55, { c: 0.4, edge: 1.3 });
  cell.slab('brass', [[-2.1, -7.6], [3.9, -7.2], [4.1, -8.8], [-1.9, -9.2]], 1.8, { c: 0.3 });
  for (let i = 0; i < 4; i++) cell.box('dark', [1.6, 1.2 - i * 1.9, 0.3 + i * 0.25], [0.1, 0.5, 2.2], { c: 0.02 });
  knob.lathe('brass', [3.4, 0.6], [[-0.9, 0], [-0.9, 0.9], [-0.6, 1.1, 1.4], [0.6, 1.1, 1.4], [0.9, 0.9], [0.9, 0]], { seg: 16, flutes: 8, fluteDepth: 0.12 });
  knob.box('steel', [1.7, 0.6, 0], [3.0, 0.7, 0.8], { c: 0.12 });
  return { body, cell, knob };
}

/** LONGCASE, and what it is: paint through a cut plate, half rubbed off. */
function stencil() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext('2d');
  g.fillStyle = '#1d2a2c';
  g.textBaseline = 'middle';
  g.font = '800 62px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  g.fillText('LONGCASE', 8, 38);
  g.font = '700 24px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  g.fillText('SURVEY 2', 300, 28);
  g.fillText('TWIN BORE 12', 300, 56);
  g.globalCompositeOperation = 'destination-out';
  for (let x = 30; x < 300; x += 33) g.fillRect(x, 0, 3, 96); // the bridges of the plate
  for (let i = 0; i < 90; i++) {
    const [x, y] = [(i * 97) % 512, (i * 41) % 96];
    g.globalAlpha = 0.5;
    g.fillRect(x, y, 2 + (i % 9), 1 + (i % 3));
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function createSurfaces() {
  const wear = createWearTextures(256);
  const surface = (color, roughness, metalness, normal, envMapIntensity) =>
    new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity, vertexColors: true,
      map: wear.map, normalMap: wear.normal, roughnessMap: wear.orm, metalnessMap: wear.orm, normalScale: new THREE.Vector2(normal, normal),
    });
  const mark = stencil();
  const materials = {
    enamel: surface('#c9bf9f', 0.5, 0.04, 0.35, 0.95),
    brass: surface('#a97e3e', 0.45, 1.0, 0.35, 1.4),
    steel: surface('#3d4248', 0.55, 0.95, 0.5, 1.2),
    dark: surface('#17191a', 0.85, 0.2, 0.5, 0.8),
    leather: surface('#4a2e1e', 0.95, 0.02, 0.9, 0.6),
    bore: surface('#08090a', 0.9, 0.3, 0.3, 0.4),
  };
  const ink = new THREE.MeshStandardMaterial({ map: mark, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
  const glass = new THREE.MeshStandardMaterial({ color: '#9fb848', roughness: 0.06, metalness: 0.1, envMapIntensity: 1.3, transparent: true, opacity: 0.55, depthWrite: false });
  const air = new THREE.MeshStandardMaterial({ color: '#eef4d8', roughness: 0.15, emissive: '#c8d890', emissiveIntensity: 0.35 });
  return {
    materials, ink, glass, air,
    dispose() {
      for (const t of Object.values(wear)) t.dispose();
      mark.dispose();
      for (const m of [...Object.values(materials), ink, glass, air]) m.dispose();
    },
  };
}

/** Stencils, the vial and its bubble: what is not plain metal. */
function fittings(surfaces) {
  const list = [];
  for (const s of [-1, 1]) {
    const plane = new THREE.PlaneGeometry(16.5, 3.1).rotateY((s * Math.PI) / 2).translate(s * 3.4, 8.5, 3.4);
    list.push(new THREE.Mesh(plane, surfaces.ink));
  }
  const vial = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 3.4, 4, 12).rotateZ(Math.PI / 2).translate(...LEVEL_AT), surfaces.glass);
  vial.renderOrder = 1;
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8).scale(1.7, 0.8, 0.9), surfaces.air);
  bubble.position.set(LEVEL_AT[0], LEVEL_AT[1] + 0.14, LEVEL_AT[2]);
  list.push(vial, bubble);
  for (const m of list) m.frustumCulled = false;
  return { list, bubble };
}

export function createTandem() {
  const surfaces = createSurfaces();
  const built = Object.fromEntries(Object.entries(parts()).map(([name, part]) => [name, part.build(`vm-tandem-${name}`, surfaces.materials)]));
  const extra = fittings(surfaces);
  built.body.add(...extra.list);
  const cell = new THREE.Group();
  cell.name = 'vm-tandem-pack';
  cell.rotation.x = -CLIP_TILT;
  cell.add(built.cell);
  const group = new THREE.Group();
  group.name = 'vm-tandem';
  // Until the nodes are found the parts stand where those rest.
  cell.position.set(0, -5.31, 18.12);
  built.knob.position.set(0, 11.32, 31.89);
  group.add(built.body, cell, built.knob);
  const pieces = [built.body, cell, built.knob];
  let fallen = null;
  let mounted = false;
  let slosh = 0; // the bubble runs away from the kick and comes back
  let speed = 0;

  function mount() {
    const anchor = group.parent;
    const base = anchor?.getObjectByName('base') ?? anchor?.getObjectByName('smg45');
    if (mounted || !base) return;
    mounted = true;
    base.add(built.body);
    for (const [piece, node] of [[cell, anchor.getObjectByName('clip')], [built.knob, anchor.getObjectByName('bolt')]]) {
      if (!node) {
        base.add(piece);
        continue;
      }
      piece.position.set(0, 0, 0);
      node.add(piece);
    }
    // The spent magazine that drops free: the same meshes under the falling copy.
    const dropped = anchor.getObjectByName('vm-smg-mag-drop');
    if (dropped) {
      fallen = cell.clone();
      fallen.visible = false;
      dropped.add(fallen);
    }
  }
  // The bubble moves whenever the gun is drawn: nobody ticks it.
  extra.bubble.onBeforeRender = () => {
    speed += (-slosh * 90 - speed * 7) * (1 / 60);
    slosh += speed * (1 / 60);
    extra.bubble.position.x = LEVEL_AT[0] + Math.max(-1.1, Math.min(1.1, slosh));
  };

  const api = {
    group,
    setVisible(on) {
      mount();
      group.visible = Boolean(on);
      for (const p of pieces) p.visible = Boolean(on);
    },
    fire() {
      speed += 16;
    },
    reset() {
      mount();
      slosh = speed = 0;
    },
    dispose() {
      for (const p of pieces) {
        p.removeFromParent();
        p.traverse((o) => o.geometry?.dispose());
      }
      fallen?.removeFromParent();
      group.removeFromParent();
      surfaces.dispose();
    },
  };
  api.setVisible(false);
  return api;
}

/** The whole gun as still meshes in metres, muzzle down +Z, for the locker it is found in. */
export function createTandemProp(layers) {
  const surfaces = createSurfaces();
  const group = new THREE.Group();
  const made = parts();
  const body = made.body.build('tandem-body', surfaces.materials);
  body.add(...fittings(surfaces).list);
  const cell = made.cell.build('tandem-cell', surfaces.materials);
  cell.position.set(0, -5.31, 18.12);
  const knob = made.knob.build('tandem-knob', surfaces.materials);
  knob.position.set(0, 11.32, 31.89);
  group.add(body, cell, knob);
  group.traverse((o) => {
    o.layers.disableAll();
    for (const l of layers) o.layers.enable(l);
    if (o.isMesh) o.castShadow = o.receiveShadow = o.material !== surfaces.glass && o.material !== surfaces.ink;
  });
  group.scale.setScalar(0.011);
  return {
    group,
    dispose() {
      group.removeFromParent();
      group.traverse((o) => o.geometry?.dispose());
      surfaces.dispose();
    },
  };
}
