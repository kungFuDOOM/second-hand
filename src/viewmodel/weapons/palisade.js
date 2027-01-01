/**
 * Palisade-60: a company machine gun off its mount. Stamped steel under grey paint that is worn to the metal, a carrying
 * handle, a jacketed barrel, a canvas belt box with a strip of brass running into the side of the receiver. Modelled in
 * code in the SMG's own space (cm, +Z muzzle, +Y up, +X screen left) so that the authored hands, magazine and bolt clips
 * fit it: the belt box rides the magazine's node, the charging handle the bolt's.
 */
import * as THREE from 'three';
import { createGunPart, createWearTextures } from '../gunBuilder.js';

const BORE = 8.2;
const SIGHT_Y = 15.17; // the SMG's sight line
const CLIP_TILT = -0.22; // how the magazine node leans
const ROUNDS = 9;
export const PALISADE_MUZZLE = Object.freeze([0, BORE, 62.4]);
export const PALISADE_EJECT = Object.freeze([-3.4, 8.6, 12]);

function parts() {
  const body = createGunPart();
  const hot = createGunPart();
  const box = createGunPart();
  const knob = createGunPart();

  // --- Receiver: two stampings riveted together, a feed cover with a latch, ribs pressed into the sides.
  body.slab('paint', [[-9, 4.2], [-9, 9.6], [-7.6, 10.6], [24, 10.6], [26.4, 9.4], [26.4, 4.6], [24.8, 3.4], [-7, 3.4]], 3.1, { c: 0.4, edge: 1.7 });
  body.slab('paint', [[-5, 10.5], [-4, 12.2], [15.4, 12.2], [17.4, 10.5]], 2.5, { c: 0.45, edge: 1.8 });
  body.box('steel', [0, 11.9, -4.4], [2.2, 0.9, 1.4], { c: 0.2 });
  for (const s of [-1, 1]) {
    body.slab('paint', [[-5.6, 6.9], [-5.6, 7.7], [6.2, 7.7], [6.2, 6.9]], 0.22, { c: 0.1, x: s * 3.16, edge: 1.8 });
    body.slab('paint', [[-5.6, 5.2], [-5.6, 6.0], [20.4, 6.0], [20.4, 5.2]], 0.22, { c: 0.1, x: s * 3.16, edge: 1.8 });
    for (const [y, z] of [[9.2, -7.4], [4.4, -6], [9.2, 21.4], [4.6, 23.6], [9.2, 7.6]]) body.lathe('steel', [s * 3.0, y], [[z - 0.42, 0], [z - 0.42, 0.42], [z + 0.42, 0.42], [z + 0.42, 0]], { seg: 10 });
  }
  // The feed tray on the left, where the belt goes in, and the port on the right.
  body.slab('steel', [[7.4, 8.3], [7.4, 10.3], [13.8, 10.3], [13.8, 8.3]], 0.9, { c: 0.15, x: 3.7 });
  body.box('dark', [-3.1, 8.6, 12], [0.3, 1.9, 5.2], { c: 0.05 });

  // --- Trigger group, grip, a plain stock with a shoulder rest.
  body.slab('steel', [[0.8, 3.4], [1.4, 0.5], [3.0, -0.9], [7.6, -0.9], [8.2, 0.7], [8.2, 1.4], [7.2, -0.05], [3.4, -0.05], [2.2, 0.9], [1.7, 3.4]], 0.55, { c: 0.12 });
  body.slab('steel', [[4.4, 3.4], [5.6, 3.4], [5.5, 2.0], [6.1, 0.7], [5.6, 0.5], [4.6, 1.8]], 0.42, { c: 0.1 });
  body.slab('rubber', [[-4.0, 3.6], [1.2, 3.6], [0.7, 1.4], [0.0, -0.4], [-0.3, -2.4], [-0.2, -3.6], [-0.8, -5.2], [-0.8, -6.4], [-1.4, -8.6], [-6.2, -9.0], [-5.6, -5.5], [-4.8, -1.4]], 1.5, { c: 0.5, edge: 1.2 });
  body.slab('paint', [[-28, 3.2], [-28.4, 10.2], [-22, 10.4], [-9, 9.4], [-9, 5.2], [-21, 4.4]], 1.5, { c: 0.5, edge: 1.7 });
  body.slab('rubber', [[-31.4, 1.2], [-31.8, 11.6], [-28.2, 11.4], [-27.8, 1.6]], 2.1, { c: 0.6, edge: 1.2 });

  // --- Front grip under the authored left hand, the legs of the bipod folded back along the jacket.
  body.slab('steel', [[26.2, 5.6], [26.2, 3.4], [28.2, 2.6], [40.0, 2.6], [41.4, 3.8], [41.4, 5.6]], 2.0, { c: 0.35 });
  body.slab('rubber', [[27.2, 3.0], [39.6, 3.0], [36.6, 1.6], [33.6, 0.2], [32.6, -1.4], [32.2, -4.4], [32.5, -6.0], [32.0, -9.0], [27.6, -9.4], [27.8, -4.0], [27.2, 0.4]], 1.5, { c: 0.5, edge: 1.2 });
  for (const s of [-1, 1]) {
    body.slab('steel', [[30, 4.2], [30, 5.0], [52, 5.6], [52, 4.8]], 0.36, { c: 0.1, x: s * 2.7 });
    body.box('steel', [s * 2.7, 4.5, 29.4], [0.9, 0.7, 2.2], { c: 0.15 });
  }
  body.box('steel', [0, 5.6, 51.4], [6.4, 1.1, 1.6], { c: 0.2 });

  // --- The jacket with its slots, and the barrel in it, which is what gets hot.
  body.lathe('paint', [0, BORE], [[26, 2.1], [26, 2.5, 1.5], [27, 2.7, 1.5], [49, 2.7], [50, 2.4, 1.5], [50, 1.6]], { seg: 20 });
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) body.box('dark', [s * 2.5, BORE + 0.4, 30.4 + i * 4.1], [0.5, 1.2, 2.6], { c: 0.08 });
  hot.lathe('barrel', [0, BORE], [[49, 1.35], [57.2, 1.25], [57.2, 1.0]], { seg: 18 });
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) hot.box('barrel', [s * 2.66, BORE + 0.4, 30.4 + i * 4.1], [0.24, 0.5, 2.2], { c: 0.04 });
  body.lathe('steel', [0, BORE], [[56.8, 1.2], [56.8, 1.9, 1.5], [57.4, 2.1, 1.5], [61.6, 2.1], [62.2, 1.8, 1.5], [62.2, 0.8]], { seg: 20, flutes: 8, fluteDepth: 0.22, fluteSpan: [57.6, 61.4] });
  body.lathe('dark', [0, BORE], [[62.1, 0.82], [52, 0.8], [52, 0]], { seg: 14 });

  // --- Carrying handle, off to the left so that the sights stay free, and the sights.
  body.box('steel', [2.6, 12.0, 20.6], [0.7, 3.4, 0.9], { c: 0.15, roll: -0.4 });
  body.box('steel', [2.6, 12.0, 29.8], [0.7, 3.4, 0.9], { c: 0.15, roll: -0.4 });
  body.lathe('rubber', [3.3, 13.5], [[19.6, 0], [19.6, 0.9], [20.2, 1.05, 1.3], [30.2, 1.05, 1.3], [30.8, 0.9], [30.8, 0]], { seg: 14, flutes: 7, fluteDepth: 0.1 });
  body.slab('steel', [[2.2, 12.1], [2.6, 14.2], [3.8, 14.2], [4.2, 12.1]], 1.5, { c: 0.15 });
  for (const s of [-1, 1]) body.box('steel', [s * 0.95, SIGHT_Y - 0.4, 3.2], [0.5, 1.5, 0.9], { c: 0.1 });
  body.slab('steel', [[46.6, 10.6], [47.6, 13.4], [48.4, 13.4], [49.4, 10.6]], 0.4, { c: 0.1 });
  body.box('mark', [0, SIGHT_Y - 0.7, 48], [0.34, 1.9, 0.5], { c: 0.06 });

  // --- The belt box: canvas over a wire frame, a steel lid, a strap.
  box.slab('canvas', [[-5.4, 2.2], [6.8, 2.2], [7.4, -6.6], [6.4, -9.6], [-4.6, -9.8], [-5.8, -6.6]], 3.5, { c: 1.0, edge: 1.15 });
  box.slab('steel', [[-5.2, 2.2], [-5.2, 3.3], [6.4, 3.3], [6.4, 2.2]], 3.2, { c: 0.2 });
  for (const z of [-3.2, 4.0]) box.box('rubber', [0, -3.8, z], [7.5, 12.2, 1.0], { c: 0.2 });
  box.box('steel', [3.7, -2.6, -3.2], [0.4, 1.3, 1.5], { c: 0.1 });
  box.box('steel', [3.7, -2.6, 4.0], [0.4, 1.3, 1.5], { c: 0.1 });

  knob.box('steel', [-2.6, 0.2, 0], [3.4, 0.8, 1.0], { c: 0.15 });
  knob.lathe('rubber', [-4.6, 0.2], [[-1.2, 0], [-1.2, 0.8], [1.2, 0.8], [1.2, 0]], { seg: 12 });
  return { body, hot, box, knob };
}

/** One round in its link, nose forward. */
function beltRound() {
  const p = createGunPart();
  p.lathe('brass', [0, 0], [[-2.4, 0], [-2.4, 0.5], [0.9, 0.5], [1.3, 0.34], [1.5, 0.34]], { seg: 10 });
  p.lathe('copper', [0, 0], [[1.5, 0.33], [2.4, 0.26], [3.1, 0]], { seg: 10 });
  p.lathe('dark', [0, 0], [[-1.2, 0.5], [-1.2, 0.6], [0.2, 0.6], [0.2, 0.5]], { seg: 10 });
  return p;
}
/** Where the belt runs: up out of the box and over into the tray. `k` from 0 (box) to 1 (gone in). */
function beltAt(k, out) {
  const a = k * 1.45;
  return out.set(7.0 - Math.sin(a) * 3.4, 1.6 + Math.sin(Math.min(1.5, a * 1.06)) * 7.4, 10.6);
}

function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,0.8)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function createSurfaces() {
  const wear = createWearTextures(256);
  const surface = (color, roughness, metalness, normal, envMapIntensity, extra = {}) =>
    new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity, vertexColors: true,
      map: wear.map, normalMap: wear.normal, roughnessMap: wear.orm, metalnessMap: wear.orm, normalScale: new THREE.Vector2(normal, normal), ...extra,
    });
  const materials = {
    paint: surface('#6d7471', 0.66, 0.35, 0.6, 0.9),
    steel: surface('#3c4044', 0.5, 0.95, 0.5, 1.2),
    dark: surface('#141617', 0.9, 0.2, 0.5, 0.7),
    rubber: surface('#1e1f1f', 0.95, 0.02, 0.8, 0.5),
    canvas: surface('#6a6444', 1, 0, 1.1, 0.5),
    mark: surface('#d8d2b8', 0.7, 0.05, 0.3, 0.8),
    brass: surface('#b08a44', 0.42, 1, 0.3, 1.4),
    copper: surface('#a05c38', 0.45, 1, 0.3, 1.3),
    barrel: surface('#33363a', 0.55, 0.9, 0.4, 1.1, { emissive: new THREE.Color('#ff3c0c'), emissiveIntensity: 0 }),
  };
  const dot = softDot();
  const smoke = new THREE.MeshBasicMaterial({ map: dot, color: '#c9c6c0', transparent: true, opacity: 0, depthWrite: false });
  return {
    materials, smoke,
    dispose() {
      for (const t of Object.values(wear)) t.dispose();
      dot.dispose();
      smoke.dispose();
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}

function assemble(surfaces) {
  const made = parts();
  const built = Object.fromEntries(Object.entries(made).map(([name, part]) => [name, part.build(`vm-palisade-${name}`, surfaces.materials)]));
  const belt = new THREE.Group();
  belt.name = 'vm-palisade-belt';
  const proto = beltRound().build('vm-palisade-round', surfaces.materials);
  const rounds = Array.from({ length: ROUNDS }, (_, i) => {
    const r = i ? proto.clone() : proto;
    belt.add(r);
    return r;
  });
  const lay = (slide) => rounds.forEach((r, i) => {
    beltAt((i + slide) / ROUNDS, r.position);
    r.rotation.z = -0.4 * (i / ROUNDS);
  });
  lay(0);
  return { ...built, belt, lay };
}

export function createPalisade() {
  const surfaces = createSurfaces();
  const made = assemble(surfaces);
  const wisps = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), surfaces.smoke);
    m.name = 'vm-palisade-smoke';
    m.renderOrder = 3;
    m.frustumCulled = false;
    made.body.add(m);
    return m;
  });
  const cell = new THREE.Group();
  cell.name = 'vm-palisade-pack';
  cell.rotation.x = -CLIP_TILT;
  cell.add(made.box);
  const group = new THREE.Group();
  group.name = 'vm-palisade';
  // Until the SMG's nodes are found the parts stand where those rest.
  cell.position.set(0, -5.31, 18.12);
  made.knob.position.set(0, 11.32, 31.89);
  made.body.add(made.hot, made.belt);
  group.add(made.body, cell, made.knob);
  const pieces = [made.body, cell, made.knob];
  let fallen = null;
  let mounted = false;
  let heat = 0;
  let slide = 0;
  let last = 0;

  function mount() {
    const anchor = group.parent;
    const base = anchor?.getObjectByName('base') ?? anchor?.getObjectByName('smg45');
    if (mounted || !base) return;
    mounted = true;
    base.add(made.body);
    for (const [piece, node] of [[cell, anchor.getObjectByName('clip')], [made.knob, anchor.getObjectByName('bolt')]]) {
      if (!node) {
        base.add(piece);
        continue;
      }
      piece.position.set(0, 0, 0);
      node.add(piece);
    }
    const dropped = anchor.getObjectByName('vm-smg-mag-drop');
    if (dropped) {
      fallen = cell.clone();
      fallen.visible = false;
      dropped.add(fallen);
    }
  }
  function show() {
    surfaces.materials.barrel.emissiveIntensity = Math.max(0, heat - 0.25) * 1.5;
    surfaces.smoke.opacity = Math.max(0, heat - 0.35) * 0.32;
    made.lay(slide);
  }
  // Nobody ticks a late gun, so what moves on it moves when it is drawn.
  const anyMesh = made.body.getObjectByProperty('isMesh', true);
  anyMesh.onBeforeRender = () => {
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0, now - last));
    last = now;
    heat = Math.max(0, heat - dt * 0.13);
    slide = Math.max(0, slide - dt * 11);
    wisps.forEach((m, i) => {
      const k = (now * 0.55 + i / 3) % 1;
      m.position.set(Math.sin(now * 1.7 + i * 2) * 0.9 * k, BORE + 2.5 + k * 9, 53 - i * 7);
      m.rotation.set(0, Math.PI, i);
      m.scale.setScalar(2.5 + k * 6);
    });
    show();
  };

  const api = {
    group,
    get heat() {
      return heat;
    },
    setVisible(on) {
      mount();
      group.visible = Boolean(on);
      for (const p of pieces) p.visible = Boolean(on);
    },
    /** One round out: the belt is drawn on by one, the barrel a little hotter. */
    fire() {
      heat = Math.min(1, heat + 0.022);
      slide = 1;
    },
    reset() {
      mount();
      heat = slide = 0;
      show();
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

/** The whole gun as still meshes in metres, muzzle down +Z, for the mount it is taken off. */
export function createPalisadeProp(layers) {
  const surfaces = createSurfaces();
  const made = assemble(surfaces);
  const group = new THREE.Group();
  made.box.position.set(0, -5.31, 18.12);
  made.knob.position.set(0, 11.32, 31.89);
  group.add(made.body, made.hot, made.box, made.knob, made.belt);
  group.traverse((o) => {
    o.layers.disableAll();
    for (const l of layers) o.layers.enable(l);
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  group.scale.setScalar(0.0125);
  return {
    group,
    dispose() {
      group.removeFromParent();
      group.traverse((o) => o.geometry?.dispose());
      surfaces.dispose();
    },
  };
}
