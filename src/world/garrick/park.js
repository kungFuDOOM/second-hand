/**
 * 2411: Merrow Riverside Park on an overcast afternoon. A gravel path along the embankment, hedges, the boathouse with its
 * arch, a brick service yard, and over the river the far bank, where people walk their dogs. Nobody here can be hit:
 * they are scenery and never enter the enemy list.
 */
import * as THREE from 'three';
import { FLAT, GHOST, NO_SHADOW, T, createBuilder } from '../transit/build.js';
import { DATE, ORIGIN_X, THEN } from './layout.js';

const X = (x) => ORIGIN_X + x;
const BRICK = { boxUvScale: 0.4 };
export const PARK_SIGNS = Object.freeze([['MERROW RIVERSIDE PARK', 'DOGS ON A LEAD, PLEASE'], ['BOATHOUSE', `LAST HIRE ${DATE.then}`], ['SERVICE YARD', 'GARDENERS ONLY'], ['BOATS FOR HIRE', 'ONE CROWN THE HOUR']]);
const PAINT = { bg: '#1f4a38', fg: '#f0e6c8', accent: '#d8b45a', serif: true };

export function dressThen({ b, group, boards, solids, rand }) {
  const { vis, cyl, bar } = b;
  for (const s of solids) {
    if (s.timeline !== THEN) continue;
    const [x0, y0, z0, x1, y1, z1] = [s.minX, s.minY, s.minZ, s.maxX, s.maxY, s.maxZ];
    if (s.mat === 'grass') vis(T, 'grass', x0, y0, z0, x1, y1, 14.6, { castShadow: false, boxUvScale: 0.3 });
    else if (s.mat === 'hedge') {
      vis(T, 'hedge', x0, y0, z0, x1, y1 - 0.25, z1, { bevel: 0.2, boxUvScale: 0.5 });
      const alongX = x1 - x0 > z1 - z0;
      const len = alongX ? x1 - x0 : z1 - z0;
      for (let d = 0.5; d < len; d += 1.7) {
        const [x, z] = alongX ? [x0 + d, (z0 + z1) / 2] : [(x0 + x1) / 2, z0 + d];
        const r = 0.5 + rand() * 0.25;
        vis(T, 'hedge', x - r * 1.5, y1 - 0.7, z - r, x + r * 1.5, y1 - 0.25 + rand() * 0.3, z + r, { bevel: 0.3, boxUvScale: 0.6 });
      }
    } else if (s.mat === 'brick') {
      vis(T, 'stuccoRose', x0, y0, z0, x1, y1, z1, BRICK);
      vis(T, 'paleStone', x0 - 0.08, y1, z0, x1 + 0.08, y1 + 0.14, z1, { bevel: 0.03 });
      if (s.maxY - s.minY > 2) vis(T, 'paleStone', x0 - 0.05, 0, z0, x1 + 0.05, 0.3, z1, { bevel: 0.03 });
    } else if (s.mat === 'stone') {
      vis(T, 'paleStone', x0, y0 - 2, z0, x1, y1 - 0.12, z1, { boxUvScale: 0.4 });
      vis(T, 'paleStone', x0, y1 - 0.12, z0 - 0.08, x1, y1, z1 + 0.08, { bevel: 0.03 });
    } else if (s.mat === 'boat') {
      const [cz, w] = [(z0 + z1) / 2, (z1 - z0) / 2];
      for (const x of [x0 + 1.2, x1 - 1.5]) vis(T, 'timberDark', x, 0, z0, x + 0.3, 0.55, z1, {});
      for (let i = 0; i < 9; i++) {
        const k = (i - 4) / 4.4;
        const half = w * (1 - k * k * 0.85);
        const x = x0 + ((x1 - x0) * i) / 9;
        vis(T, i % 8 === 0 ? 'timberDark' : 'tramGreen', x, 0.5 + k * k * 0.2, cz - half, x + (x1 - x0) / 9 + 0.02, 1.16 + k * k * 0.16, cz + half, { bevel: 0.05, boxUvScale: 0.6 });
      }
      vis(T, 'timber', x0 + 1.4, 1.17, cz - w * 0.5, x1 - 1.4, 1.27, cz + w * 0.5, {});
    } else {
      vis(T, 'timber', x0, y0, z0, x1, y1, z1, { bevel: 0.04, boxUvScale: 0.5 });
    }
  }

  // The path: gravel between two stone kerbs, from end to end and through the boathouse.
  vis(T, 'setts', X(-3), 0, 7.2, X(252), 0.012, 10.6, { ...FLAT, boxUvScale: 0.35 });
  vis(T, 'setts', X(45), 0, -2.8, X(96), 0.01, 0.2, { ...FLAT, boxUvScale: 0.35 });
  vis(T, 'setts', X(77), 0, 0.2, X(82), 0.01, 7.2, { ...FLAT, boxUvScale: 0.35 });
  vis(T, 'paleStone', X(95.5), 0, -15, X(140), 0.014, 14.5, { ...FLAT, boxUvScale: 0.25 });
  vis(T, 'setts', X(140.5), 0, -15, X(185), 0.014, 14.5, { ...FLAT, boxUvScale: 0.35 });
  for (let x = 2; x < 250; x += 16) {
    if (x > 94 && x < 141) continue;
    cyl(T, 'girderDark', X(x), 1.7, 13.4, 0.05, 0.08, 3.4, 8);
    vis(T, 'paleStone', X(x) - 0.16, 3.4, 13.24, X(x) + 0.16, 3.86, 13.56, { bevel: 0.04 });
  }
  for (const x of [8, 34, 53, 88, 222, 238]) {
    vis(T, 'timber', X(x), 0.42, 11.6, X(x + 1.9), 0.48, 12.1, { bevel: 0.01 });
    vis(T, 'timber', X(x), 0.6, 12.12, X(x + 1.9), 0.95, 12.18, { bevel: 0.01 });
    for (const e of [0.1, 1.7]) vis(T, 'girderDark', X(x + e), 0, 11.65, X(x + e + 0.08), 0.95, 12.2, {});
  }

  // The boathouse: trusses and a tarred roof with daylight at the eaves, oars on the wall, rope.
  vis(T, 'slate', X(95), 5.9, -15.4, X(140.5), 6.1, 15, { ...FLAT, boxUvScale: 0.4 });
  for (let x = 97; x < 140; x += 5.2) {
    vis(T, 'timberDark', X(x), 4.8, -15, X(x + 0.3), 5.15, 14.5, {});
    for (const s of [-1, 1]) bar(T, 'timberDark', [X(x + 0.15), 5.1, s * 7], [X(x + 0.15), 5.9, 0], 0.2, NO_SHADOW);
  }
  for (const x of [104, 111, 124, 131]) {
    vis(T, 'girderDark', X(x) - 0.14, 4.1, -0.14, X(x) + 0.14, 4.5, 0.14, NO_SHADOW);
    vis(T, 'lanternGlow', X(x) - 0.1, 4.14, -0.1, X(x) + 0.1, 4.42, 0.1, GHOST);
  }
  for (let i = 0; i < 7; i++) bar(T, 'timber', [X(99 + i * 0.5), 0.1, 14.2], [X(99.2 + i * 0.5), 3.4, 14.42], 0.07, {});
  for (const z of [-9.6, -5.4]) vis(T, 'paleStone', X(117.9), 0, z - 0.25, X(118.6), 3.4, z + 0.25, { bevel: 0.04 });
  for (const x of [112, 135]) for (let i = 0; i < 4; i++) cyl(T, 'sacking', X(x), 0.08 + i * 0.1, -12.6, 0.5 - i * 0.06, 0.5 - i * 0.06, 0.1, 16);

  boards.add(group, PARK_SIGNS[0], 3.2, X(50), 2.2, -4.2, 0, PAINT);
  for (const x of [48.6, 51.4]) cyl(T, 'timberDark', X(x), 1.2, -4.25, 0.06, 0.06, 2.4, 8);
  boards.add(group, PARK_SIGNS[1], 4.6, X(94.9), 3.9, 4, -Math.PI / 2, PAINT);
  boards.add(group, PARK_SIGNS[3], 2.6, X(25.5), 2.2, -11.34, 0, PAINT);
  boards.add(group, PARK_SIGNS[2], 3, X(140.6), 3.2, 4, Math.PI / 2, PAINT);

  // Trees behind the hedge and along the far lawn, with the first leaves down.
  const tree = (x, z, h) => {
    cyl(T, 'timberDark', X(x), h * 0.3, z, 0.14, 0.26, h * 0.6, 8);
    for (let i = 0; i < 5; i++) {
      const r = h * (0.2 + rand() * 0.1);
      const [ox, oz] = [(rand() - 0.5) * h * 0.5, (rand() - 0.5) * h * 0.4];
      cyl(T, ['leafOlive', 'leafOlive', 'leafGold', 'leafRust'][Math.floor(rand() * 4)], X(x) + ox, h * (0.62 + rand() * 0.3), z + oz, r * 0.45, r, r * 1.1, 7, { rot: [rand() * 0.5, rand() * 3, rand() * 0.5] });
    }
  };
  for (let x = 0; x < 252; x += 8 + rand() * 5) tree(x, -18.5 - rand() * 5, 7 + rand() * 4);
  for (const x of [14, 38, 57, 90, 194, 211, 228, 246]) tree(x, x % 4 ? -10.5 : 12.6, 6 + rand() * 2);
  for (let i = 0; i < 260; i++) {
    const [x, z] = [rand() * 250, -14 + rand() * 28];
    if (x > 94 && x < 186) continue;
    vis(T, i % 3 ? 'leafGold' : 'leafRust', X(x), 0.012, z, X(x + 0.12), 0.022, z + 0.09, FLAT);
  }

  // The river and the other side of it.
  vis(T, 'darkGlass', X(-60), -1.7, 15, X(310), -1.6, 52, GHOST);
  vis(T, 'paleStone', X(-60), -2, 52, X(310), 0.2, 53, { ...FLAT, boxUvScale: 0.3 });
  vis(T, 'grass', X(-60), -0.4, 53, X(310), 0.1, 110, { ...FLAT, boxUvScale: 0.2 });
  vis(T, 'setts', X(-60), 0.1, 55, X(310), 0.12, 58, { ...FLAT, boxUvScale: 0.3 });
  for (let x = -50; x < 300; x += 11 + rand() * 7) tree(x, 62 + rand() * 12, 9 + rand() * 4);
  for (let x = -50; x < 300; x += 15 + rand() * 9) {
    const [w, h] = [9 + rand() * 7, 8 + rand() * 9];
    vis(T, ['stucco', 'stuccoRose', 'stuccoBlue'][Math.floor(rand() * 3)], X(x), 0, 86, X(x + w), h, 94, { ...NO_SHADOW, boxUvScale: 0.2 });
    vis(T, 'roofTile', X(x - 0.4), h, 85.6, X(x + w + 0.4), h + 1.2, 94.4, { ...NO_SHADOW, bevel: 0.5 });
  }
}

const WALKERS = 9;
/** People and their dogs on the far bank, 45 m off: one draw each, a slow bob, no faces to see from here. */
export function createPark({ kit, mats }) {
  const group = new THREE.Group();
  group.name = 'l8-walkers';
  const part = (build) => {
    const b = createBuilder(kit, mats);
    build(b);
    const g = new THREE.Group();
    b.flush(g);
    return g.children.map((m) => ({ geometry: m.geometry, material: m.material }));
  };
  const person = part(({ vis, cyl }) => {
    vis(T, 'coat', -0.2, 0.75, -0.14, 0.2, 1.5, 0.14, { bevel: 0.06 });
    cyl(T, 'stucco', 0, 1.64, 0, 0.1, 0.11, 0.24, 8);
    for (const x of [-0.1, 0.1]) vis(T, 'girderDark', x - 0.07, 0, -0.08 + x, x + 0.07, 0.8, 0.08 + x, {});
  });
  const dog = part(({ vis }) => {
    vis(T, 'timberDark', -0.1, 0.26, -0.32, 0.1, 0.5, 0.3, { bevel: 0.05 });
    vis(T, 'timberDark', -0.07, 0.44, 0.26, 0.07, 0.64, 0.5, { bevel: 0.04 });
    for (const x of [-0.07, 0.07]) for (const z of [-0.24, 0.22]) vis(T, 'timberDark', x - 0.03, 0, z - 0.03, x + 0.03, 0.3, z + 0.03, {});
  });
  const make = (pieces, n) => pieces.map(({ geometry, material }) => {
    const mesh = new THREE.InstancedMesh(geometry, material, n);
    mesh.layers.set(T);
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  });
  const people = make(person, WALKERS);
  const dogs = make(dog, WALKERS);
  const at = Array.from({ length: WALKERS }, (_, i) => ({ x: X(4 + i * 29), z: 55.6 + (i % 3) * 0.9, dir: i % 2 ? 1 : -1, v: 0.9 + (i % 4) * 0.12 }));
  const m = new THREE.Matrix4();
  let t = 0;
  function pose() {
    at.forEach((p, i) => {
      const yaw = p.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      m.makeRotationY(yaw).setPosition(p.x, 0.12 + Math.abs(Math.sin(t * 4.4 + i)) * 0.04, p.z);
      for (const mesh of people) mesh.setMatrixAt(i, m);
      m.makeRotationY(yaw + Math.sin(t * 0.8 + i) * 0.3).setPosition(p.x + p.dir * (1.3 + Math.sin(t * 0.5 + i) * 0.4), 0.12 + Math.abs(Math.sin(t * 8 + i)) * 0.04, p.z + 0.5);
      for (const mesh of dogs) mesh.setMatrixAt(i, m);
    });
    for (const mesh of group.children) mesh.instanceMatrix.needsUpdate = true;
  }
  pose();
  return {
    group,
    setLow: (low) => {
      for (const mesh of group.children) mesh.count = low ? Math.ceil(WALKERS * 0.4) : WALKERS;
    },
    tick(dt) {
      t += dt;
      for (const p of at) {
        p.x += p.dir * p.v * dt;
        if (p.x > X(275)) p.dir = -1;
        if (p.x < X(-25)) p.dir = 1;
      }
      pose();
    },
  };
}
