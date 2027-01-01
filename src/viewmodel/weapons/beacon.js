/**
 * Beacon-3: the signal pistol of the Barrier Authority. A fat brass barrel on a red enamelled frame, hinged in front of
 * the guard, a walnut grip with a lanyard, a stamp on the side. Modelled in code in the SMG's own space (cm, +Z muzzle,
 * +Y up, +X screen left): the authored hands and clips fit it. The barrel drops open by itself during the reload and
 * the flare rides the SMG's magazine node, so the left hand brings it.
 */
import * as THREE from 'three';
import { createGunPart, createWearTextures } from '../gunBuilder.js';

const BORE = 8.2;
export const BEACON_MUZZLE = Object.freeze([0, BORE, 37]);
export const BEACON_EJECT = Object.freeze([-2.2, 8.4, 12]);
const HINGE = Object.freeze([0, 4.4, 24]);
const CLIP_TILT = -0.22; // how the magazine node leans
const DROP = 0.62; // radians, broken open

function parts() {
  const frame = createGunPart();
  const barrel = createGunPart();
  const shell = createGunPart();

  // --- Frame: two red cheeks, a brass back plate, the hinge in front.
  frame.slab('enamel', [[-6.4, 4.0], [-7.2, 7.4], [-5.2, 11.2], [6.4, 11.6], [8.2, 10.2], [8.4, 6.6], [25.4, 5.4], [25.8, 3.4], [23.6, 2.5], [9.6, 2.8], [-3.6, 2.9]], 2.5, { c: 0.5 });
  frame.box('brass', [0, 8.1, 8.3], [5.6, 6.6, 0.7], { c: 0.2 });
  frame.lathe('steel', [0, HINGE[1]], [[23.2, 0], [23.2, 1.5], [24.8, 1.5], [24.8, 0]], { seg: 16 });
  for (const s of [-1, 1]) {
    frame.slab('brass', [[-2.6, 5.4], [-2.6, 9.4], [5.2, 9.8], [5.2, 5.2]], 0.09, { c: 0.04, x: s * 2.54 }); // the Authority's plate
    for (const z of [-1.5, 0.1, 1.7, 3.3]) frame.box('dark', [s * 2.65, 7.5, z], [0.06, 1.5 + (z > 0 ? 0.6 : 0), 0.34], { c: 0.02 }); // and its stamp: four gates
    frame.box('dark', [s * 2.65, 6.0, 1.2], [0.06, 0.28, 6.0], { c: 0.02 });
    for (const [y, z] of [[4.3, -4.6], [4.4, 21.4], [9.9, 6.6]]) frame.box('steel', [s * 2.5, y, z], [0.5, 0.9, 0.9], { c: 0.28 });
  }
  frame.slab('steel', [[-6.0, 9.4], [-8.4, 11.2], [-9.8, 13.0], [-8.9, 13.5], [-6.9, 12.0], [-4.4, 11.0]], 0.5, { c: 0.14 }); // hammer
  frame.slab('steel', [[0.8, 3.0], [1.4, 0.3], [2.8, -1.0], [8.6, -1.0], [10.2, 0.3], [10.2, 3.0], [9.2, 3.0], [9.2, 0.9], [8.2, -0.1], [3.2, -0.1], [2.2, 0.8], [1.7, 3.0]], 0.52, { c: 0.12 });
  frame.slab('brass', [[4.4, 3.2], [5.6, 3.2], [5.5, 2.0], [6.1, 0.7], [5.6, 0.5], [4.6, 1.8]], 0.42, { c: 0.1 });
  frame.slab('walnut', [[-4.2, 3.6], [1.0, 3.6], [0.6, 1.4], [0.0, -0.4], [-0.3, -2.4], [-0.2, -3.6], [-0.8, -5.2], [-0.8, -6.4], [-1.5, -9.2], [-6.6, -9.6], [-5.8, -5.5], [-5.0, -1.4], [-5.2, 0.8], [-6.4, 3.0]], 1.6, { c: 0.6, edge: 1.2 });
  frame.slab('brass', [[-1.4, -9.0], [-6.8, -9.4], [-7.0, -10.4], [-1.4, -10.1]], 1.7, { c: 0.25 });
  // The lanyard: a ring at the heel and a cord that hangs.
  frame.lathe('brass', [0, -11.5], [[-4.6, 0.85], [-4.6, 1.2], [-4.2, 1.2], [-4.2, 0.85], [-4.6, 0.85]], { seg: 20 });
  for (let i = 0; i < 6; i++) frame.box('cord', [0.4 * Math.sin(i), -13.3 - i * 1.7, -4.5 - i * 0.35], [0.55, 1.9, 0.55], { c: 0.2, pitch: 0.2 });

  // --- Barrel, round its hinge: bore as wide as a fist, a flared lip, a fore grip in wood under it.
  const [hy, hz] = [BORE - HINGE[1], -HINGE[2]];
  const tube = [[8.9 + hz, 2.1], [8.9 + hz, 3.1], [12 + hz, 3.1], [12.4 + hz, 2.75], [33 + hz, 2.6], [34.4 + hz, 2.9], [36.6 + hz, 3.35], [37 + hz, 3.2], [36.8 + hz, 2.3], [33 + hz, 2.05], [9 + hz, 2.05]];
  barrel.lathe('brass', [0, hy], tube, { seg: 28 });
  for (const z of [15, 29]) barrel.lathe('enamel', [0, hy], [[z + hz, 2.6], [z + hz, 3.0], [z + 1.6 + hz, 3.0], [z + 1.6 + hz, 2.6]], { seg: 28 });
  barrel.slab('steel', [[14 + hz, hy - 2.4], [14 + hz, 0.9], [25 + hz, -1.1], [33 + hz, -0.6], [33 + hz, hy - 2.3]], 0.9, { c: 0.2 });
  barrel.slab('walnut', [[26.6 + hz, -0.4], [39 + hz, -0.4], [36.6 + hz, -3.0], [33.6 + hz, -4.4], [32.6 + hz, -6.0], [32.2 + hz, -9.0], [32.4 + hz, -12.6], [28.0 + hz, -13.0], [27.6 + hz, -8.0]], 1.4, { c: 0.5, edge: 1.2 });
  barrel.slab('brass', [[35.2 + hz, hy + 3.1], [35.0 + hz, 10.8], [36.2 + hz, 10.8], [36.6 + hz, hy + 3.1]], 0.3, { c: 0.1 }); // front sight, up to the sight line
  barrel.slab('steel', [[9.2 + hz, hy + 2.9], [9.0 + hz, 10.3], [10.6 + hz, 10.3], [10.8 + hz, hy + 2.9]], 1.1, { c: 0.15 });

  // --- A flare: a red paper case with a brass base.
  shell.lathe('paper', [0, 2.6], [[-3.8, 0], [-3.8, 1.95], [4.2, 1.95], [4.5, 1.7], [4.5, 0]], { seg: 20 });
  shell.lathe('brass', [0, 2.6], [[-5.2, 0], [-5.2, 2.2], [-4.8, 2.2], [-4.7, 2.0], [-2.6, 2.0], [-2.6, 0]], { seg: 20 });
  return { frame, barrel, shell };
}

function createSurfaces() {
  const wear = createWearTextures(256);
  const surface = (color, roughness, metalness, normal, envMapIntensity) =>
    new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity, vertexColors: true,
      map: wear.map, normalMap: wear.normal, roughnessMap: wear.orm, metalnessMap: wear.orm, normalScale: new THREE.Vector2(normal, normal),
    });
  const materials = {
    brass: surface('#c0934c', 0.34, 1.0, 0.3, 1.4),
    enamel: surface('#a32416', 0.36, 0.1, 0.25, 1.1),
    steel: surface('#565c62', 0.5, 0.95, 0.5, 1.3),
    dark: surface('#1b1a18', 0.8, 0.3, 0.5, 0.8),
    walnut: surface('#55301a', 0.7, 0.0, 0.5, 0.8),
    cord: surface('#c9bb98', 0.95, 0.0, 0.5, 0.7),
    paper: surface('#b8402a', 0.85, 0.0, 0.3, 0.8),
  };
  return {
    materials,
    dispose() {
      for (const t of Object.values(wear)) t.dispose();
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}

/** The pistol in hand, if there is one: the mission tells it how far the barrel is open and whether a flare is on its way in. */
let inHand = null;
export const setBeaconOpen = (k, loading = false) => inHand?.setOpen(k, loading);

export function createBeacon() {
  const surfaces = createSurfaces();
  const built = Object.fromEntries(Object.entries(parts()).map(([name, part]) => [name, part.build(`vm-beacon-${name}`, surfaces.materials)]));
  built.barrel.position.fromArray(HINGE);
  const group = new THREE.Group(); // only the anchor the viewmodel hangs and takes away
  group.name = 'vm-beacon';
  const upright = new THREE.Group(); // the magazine node leans, the flare does not
  upright.name = 'vm-beacon-clip';
  upright.rotation.x = -CLIP_TILT;
  upright.add(built.shell);
  const pieces = [built.frame, built.barrel];
  let hung = false;
  let visible = false;
  let loading = false;

  function hang() {
    if (hung || !group.parent) return;
    const node = (name) => group.parent.getObjectByName(name);
    const [base, clip] = [node('base') ?? node('smg45'), node('clip')];
    if (!base || !clip) return;
    base.add(...pieces);
    clip.add(upright);
    hung = true;
  }
  function show() {
    for (const p of pieces) p.visible = visible;
    upright.visible = visible && loading;
  }
  const gun = {
    group,
    setVisible(on) {
      visible = Boolean(on);
      hang();
      show();
    },
    fire() {},
    setOpen(k, flare = false) {
      built.barrel.rotation.x = DROP * Math.min(1, Math.max(0, k));
      if (loading === flare) return;
      loading = flare;
      show();
    },
    reset() {
      hang();
      gun.setOpen(0);
    },
    dispose() {
      if (inHand === gun) inHand = null;
      for (const p of [...pieces, upright]) {
        p.removeFromParent();
        p.traverse((o) => o.geometry?.dispose());
      }
      surfaces.dispose();
    },
  };
  inHand = gun;
  show();
  return gun;
}
