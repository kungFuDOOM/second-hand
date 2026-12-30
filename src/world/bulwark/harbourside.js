/**
 * 2411: the Harbourside on Lantern Night. A setted street between the houses and the quay, stalls, a bandstand, boats
 * with their lamps lit, and the way up: a flat roof, a sail loft, the customs house, and the scaffold somebody built to
 * hang the last lantern from. festival.js puts the people and the lanterns into it.
 */
import * as THREE from 'three';
import { FLAT, GHOST, NO_SHADOW, T, placeAt, prefab } from '../transit/build.js';
import { ARMOR, CACHES, FLIGHTS, GANTRY, ORIGIN_X, QUAY_Z, ROOFS, SEA_Y, STAIRS, STALLS, THEN, TOWER, TOWER_POSTS } from './layout.js';

const X = (x) => ORIGIN_X + x;
const WALL = { boxUvScale: 0.3 };

function gable(b, mat, w, d, h, y, over = 0.35) {
  const s = new THREE.Shape([[-d / 2 - over, 0], [d / 2 + over, 0], [0, h]].map(([u, v]) => new THREE.Vector2(u, v)));
  b.push(T, mat, new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }), { pos: [-w / 2, y, -d / 2], rot: [0, Math.PI / 2, 0], boxUvScale: 0.5 });
}

/** A house 9 m wide, its door on the street at z 0. */
const house = (wall, trim, roof, floors, seed) => (b) => {
  const { vis, bar } = b;
  const h = 3.7 + floors * 3.1;
  vis(T, wall, -4.5, 0, -9, 4.5, h, 0, WALL);
  vis(T, 'paleStone', -4.55, 0, -0.2, 4.55, 0.7, 0.08, WALL);
  for (const e of [-4.4, 4.4]) vis(T, trim, e - 0.18, 0, -0.1, e + 0.18, h, 0.1, WALL);
  vis(T, trim, -4.6, 3.4, 0, 4.6, 3.66, 0.2, WALL);
  vis(T, trim, -4.7, h - 0.3, -0.2, 4.7, h, 0.34, WALL);
  // The shop: a lit window, a door, an awning.
  vis(T, 'timberDark', -3.7, 0.75, 0, 0.7, 2.95, 0.12, NO_SHADOW);
  vis(T, 'windowLit', -3.5, 0.95, 0.1, 0.5, 2.75, 0.15, GHOST);
  for (const x of [-2.2, -0.8]) vis(T, 'timberDark', x - 0.05, 0.95, 0.12, x + 0.05, 2.75, 0.2, NO_SHADOW);
  for (let i = 0; i < 4; i++) vis(T, ['brass', 'coat', 'canvasBlue', 'timber'][(i + seed) % 4], -3.3 + i, 0.95, 0.13, -2.8 + i, 1.3 + ((i * 7 + seed) % 5) * 0.12, 0.2, NO_SHADOW);
  vis(T, 'timberDark', 1.7, 0, 0, 3.1, 2.7, 0.14, NO_SHADOW);
  vis(T, 'timber', 1.85, 0.05, 0.12, 2.95, 2.5, 0.18, NO_SHADOW);
  vis(T, 'windowLit', 2.0, 1.5, 0.17, 2.8, 2.35, 0.2, GHOST);
  b.push(T, ['canvasRed', 'canvasCream', 'canvasBlue'][seed % 3], new THREE.BoxGeometry(4.8, 0.05, 1.7), { pos: [-1.5, 2.95, 0.8], rot: [0.42, 0, 0] });
  for (let f = 0; f < floors; f++) {
    const y = 4.3 + f * 3.1;
    for (let c = 0; c < 3; c++) {
      const x = -2.9 + c * 2.9;
      vis(T, 'timberDark', x - 0.68, y, 0, x + 0.68, y + 1.9, 0.1, NO_SHADOW);
      const lit = (f * 5 + c * 3 + seed) % 4 !== 0;
      vis(T, lit ? 'windowLit' : 'darkGlass', x - 0.56, y + 0.1, 0.08, x + 0.56, y + 1.8, 0.13, GHOST);
      vis(T, 'timberDark', x - 0.03, y + 0.1, 0.1, x + 0.03, y + 1.8, 0.17, NO_SHADOW);
      vis(T, 'timberDark', x - 0.56, y + 1.05, 0.1, x + 0.56, y + 1.11, 0.17, NO_SHADOW);
      for (const s of [-1, 1]) vis(T, (seed + f) % 2 ? 'girderGreen' : 'canvasBlue', x + s * 0.98 - 0.26, y, 0, x + s * 0.98 + 0.26, y + 1.9, 0.09, { ...NO_SHADOW, boxUvScale: 0.6 });
      vis(T, trim, x - 0.8, y - 0.14, 0, x + 0.8, y, 0.24, NO_SHADOW);
      if (lit && c === 1 && f % 2 === 0) {
        vis(T, 'timber', x - 0.7, y - 0.02, 0.2, x + 0.7, y + 0.2, 0.42, NO_SHADOW);
        for (let k = 0; k < 5; k++) vis(T, k % 2 ? 'leafGold' : 'leafRust', x - 0.62 + k * 0.26, y + 0.14, 0.2, x - 0.42 + k * 0.26, y + 0.36 + (k % 3) * 0.05, 0.42, NO_SHADOW);
      }
    }
  }
  gable(b, roof, 9.3, 9, 3.0, h);
  vis(T, 'brick', 2.2, h + 0.6, -5.4, 3.2, h + 3.7, -4.4, WALL);
  vis(T, 'paleStone', 2.1, h + 3.7, -5.5, 3.3, h + 3.86, -4.3);
  bar(T, 'wireDark', [-4.4, 3.0, 0.1], [-4.4, 3.0, 1.0], 0.06);
};

const boat = (paint, mast) => (b) => {
  const { vis, bar, cyl } = b;
  // A hull from three rings, bow to -x.
  const rings = [[-4.6, 0.1, 1.5], [-3.2, 1.0, 1.15], [0, 1.45, 0.95], [3.2, 1.25, 1.0], [4.2, 0.9, 1.1]];
  const [pos, idx] = [[], []];
  for (const [x, w, y] of rings) pos.push(x, y, -w, x + 0.2, -0.5, -w * 0.45, x + 0.2, -0.5, w * 0.45, x, y, w);
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < 3; k++) {
    const [p, q] = [i * 4 + k, (i + 1) * 4 + k];
    idx.push(p, p + 1, q, q, p + 1, q + 1);
  }
  const e = (rings.length - 1) * 4;
  idx.push(e, e + 1, e + 2, e, e + 2, e + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count * 2), 2));
  b.push(T, paint, flat, NO_SHADOW);
  vis(T, 'timber', -3.6, 0.72, -0.95, 3.9, 0.8, 0.95, FLAT);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const [a, c] = [rings[i], rings[i + 1]];
    bar(T, 'hullWhite', [a[0], a[2] + 0.03, s * a[1]], [c[0], c[2] + 0.03, s * c[1]], 0.1, NO_SHADOW);
  }
  vis(T, 'hullWhite', 0.8, 0.8, -0.75, 2.9, 2.2, 0.75, { ...NO_SHADOW, bevel: 0.08 });
  vis(T, 'windowLit', 0.77, 1.45, -0.55, 0.8, 1.95, 0.55, GHOST);
  for (const s of [-1, 1]) vis(T, 'windowLit', 1.1, 1.45, s * 0.76 - 0.01, 2.6, 1.95, s * 0.76 + 0.01, GHOST);
  if (mast) {
    cyl(T, 'timber', -0.6, 3.4, 0, 0.05, 0.08, 5.4, 8, NO_SHADOW);
    bar(T, 'wireDark', [-4.4, 1.5, 0], [-0.6, 6.0, 0], 0.025, GHOST);
    bar(T, 'wireDark', [4.1, 1.2, 0], [-0.6, 6.0, 0], 0.025, GHOST);
  }
};

export function createHarbourside({ kit, mats, b, group, boards, col, rand }) {
  const { vis, cyl, bar, pipeX, pipeZ } = b;
  const pools = [];
  const cacheLamps = {};
  const lines = []; // strings of lanterns: [from, to, sag, how many]
  const hung = []; // single lanterns: [x, y, z, size]

  // --- Ground --------------------------------------------------------------------------------------------------
  vis(T, 'setts', X(-14), -0.5, -35, X(144), 0, QUAY_Z, { castShadow: false, boxUvScale: 0.36 });
  vis(T, 'paleStone', X(-14), -4, QUAY_Z - 0.9, X(144), 0.06, QUAY_Z + 0.25, { castShadow: false, boxUvScale: 0.3 });
  vis(T, 'paleStone', X(44), 0, -19.6, X(130), 0.05, -17.9, { ...FLAT, boxUvScale: 0.4 });
  col(T, X(-2), -4, -36, X(132), 0, QUAY_Z + 0.2, 'street', 'floor');
  col(T, X(-2), -4, QUAY_Z, X(132), 5, QUAY_Z + 0.4, 'quay', 'bound', { seeThrough: true });
  col(T, X(-2), -4, -36, X(0.6), 12, QUAY_Z + 1, 'west');
  col(T, X(129.4), -4, -36, X(132), 12, QUAY_Z + 1, 'east');
  for (let x = 3; x < 130; x += 6.4) {
    cyl(T, 'girderDark', X(x), 0.36, QUAY_Z - 0.35, 0.17, 0.24, 0.66, 10);
    cyl(T, 'girderDark', X(x), 0.72, QUAY_Z - 0.35, 0.25, 0.2, 0.14, 10);
    if (x < 122) {
      let last = [X(x), 0.6, QUAY_Z - 0.35];
      for (let k = 1; k <= 5; k++) {
        const at = [X(x + (6.4 * k) / 5), 0.6 - 0.26 * Math.sin((Math.PI * k) / 5), QUAY_Z - 0.35];
        bar(T, 'wireDark', last, at, 0.05, NO_SHADOW);
        last = at;
      }
    }
  }

  // --- Houses ----------------------------------------------------------------------------------------------------
  const kinds = [['stucco', 'paleStone', 'roofTile', 2, 0], ['stuccoRose', 'hullWhite', 'slate', 3, 1], ['stuccoBlue', 'paleStone', 'roofTile', 2, 2], ['brick', 'paleStone', 'slate', 3, 3]];
  const sites = kinds.map(() => []);
  const site = (k, x, y, z, yaw) => sites[k % 4].push(placeAt(x, y, z, yaw));
  for (let i = 0; i < 7; i++) site(i, X(76.6 + i * 9.1), 0, -20, 0);
  for (let i = 0; i < 9; i++) site(i * 3 + 1, X(3 + i * 9.1), i % 2 ? 4.4 : 3, -34.4, 0); // the next street up the hill
  for (let i = 0; i < 6; i++) {
    site(i + 2, X(0.4), 0, -15.6 + i * 9.1, Math.PI / 2);
    site(i, X(129.6), 0, -15.6 + i * 9.1, -Math.PI / 2);
  }
  const houses = [];
  const instance = (parts, list, name) => {
    for (const p of parts) {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, list.length);
      mesh.name = `l7-${name}`;
      mesh.layers.mask = p.layer;
      mesh.castShadow = false;
      mesh.receiveShadow = p.receiveShadow;
      mesh.frustumCulled = false;
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      houses.push(mesh);
    }
  };
  kinds.forEach((k, i) => instance(prefab(kit, mats, house(...k)), sites[i], `house-${i}`));
  col(T, X(72), 0, -36, X(131), 12, -20, 'north');

  // --- The way up: three roofs --------------------------------------------------------------------------------------
  const roofBlock = (r, wall, floor) => {
    vis(T, wall, r.minX, 0, r.minZ, r.maxX, r.y - 0.12, r.maxZ, WALL);
    vis(T, floor, r.minX, r.y - 0.14, r.minZ, r.maxX, r.y, r.maxZ, { ...FLAT, boxUvScale: 0.5 });
    vis(T, 'paleStone', r.minX - 0.1, r.y - 0.55, r.maxZ - 0.05, r.maxX + 0.1, r.y - 0.12, r.maxZ + 0.28, WALL);
    col(T, r.minX, 0, r.minZ - 2, r.maxX, r.y, r.maxZ, r.id, 'floor');
  };
  const parapet = (x0, x1, z0, z1, y, id, h = 0.95) => {
    vis(T, 'brick', x0, y, z0, x1, y + h - 0.12, z1, WALL);
    vis(T, 'paleStone', x0 - 0.06, y + h - 0.12, z0 - 0.06, x1 + 0.06, y + h, z1 + 0.06, WALL);
    col(T, x0, y, z0, x1, y + h, z1, id, 'cover');
  };
  const [chandler, loft, customs] = ROOFS;
  roofBlock(chandler, 'stuccoRose', 'slate');
  roofBlock(loft, 'timber', 'timberDark');
  roofBlock(customs, 'stucco', 'slate');
  // The chandler's: shop windows on the street, planters and a skylight on top.
  parapet(chandler.minX, X(33.9), -20.3, -20, 6, 'par-chandler');
  parapet(X(33.7), X(34), -29.8, -26, 6, 'par-chandler-e');
  parapet(X(33.7), X(34), -22, -20.3, 6, 'par-chandler-e2');
  for (let x = 7; x < 32; x += 6) {
    vis(T, 'timberDark', X(x - 1.8), 0.7, -20.02, X(x + 1.8), 3.2, -19.86, NO_SHADOW);
    vis(T, 'windowLit', X(x - 1.6), 0.9, -19.88, X(x + 1.6), 3.0, -19.82, GHOST);
    for (const e of [-0.55, 0.55]) vis(T, 'timberDark', X(x + e) - 0.05, 0.9, -19.86, X(x + e) + 0.05, 3.0, -19.76, NO_SHADOW);
    b.push(T, x % 4 === 3 ? 'canvasRed' : 'canvasCream', new THREE.BoxGeometry(4.2, 0.05, 1.8), { pos: [X(x), 3.35, -19.1], rot: [0.42, 0, 0] });
    pools.push({ at: [X(x), 0, -18.2], n: [0, 1, 0], r: [3.2, 2.4], color: '#ffa04a', gain: 1.6 });
  }
  boards.add(group, ['BELL AND ROPE', 'SHIPS CHANDLER, EST. 2288'], 5.4, X(19), 4.55, -19.7, 0, { bg: '#1d2f2a', fg: '#f0dcae', accent: '#c9a45c', serif: true });
  vis(T, 'timberDark', X(24), 6, -27, X(27.4), 6.5, -24.4, WALL);
  vis(T, 'windowLit', X(24.15), 6.5, -26.85, X(27.25), 6.58, -24.55, GHOST);
  for (const x of [25, 26, 27]) vis(T, 'timberDark', X(x) - 0.32, 6.5, -26.9, X(x) - 0.26, 6.64, -24.5, NO_SHADOW);
  col(T, X(24), 6, -27, X(27.4), 6.6, -24.4, 'skylight', 'cover');
  vis(T, 'brick', X(6), 6, -32, X(7.4), 9.4, -30.6, WALL);
  vis(T, 'paleStone', X(5.9), 9.4, -32.1, X(7.5), 9.6, -30.5, WALL);
  col(T, X(6), 6, -32, X(7.4), 9.6, -30.6, 'chimney');
  for (const [x, z] of [[12, -32.6], [16.6, -32.8], [21, -32.6], [29.6, -21.2]]) {
    vis(T, 'timber', X(x) - 0.9, 6, z - 0.4, X(x) + 0.9, 6.5, z + 0.4, { bevel: 0.03 });
    for (let k = 0; k < 9; k++) vis(T, ['leafGold', 'leafRust', 'leafOlive'][k % 3], X(x) - 0.8 + k * 0.18, 6.42, z - 0.3 + (k % 3) * 0.16, X(x) - 0.55 + k * 0.18, 6.72 + (k % 4) * 0.09, z - 0.05 + (k % 3) * 0.16, NO_SHADOW);
    col(T, X(x) - 0.9, 6, z - 0.4, X(x) + 0.9, 6.6, z + 0.4, `planter-${x}`, 'cover');
  }
  // The street stairs: the same twenty steps the Commons still has.
  const step = (STAIRS.maxX - STAIRS.minX) / STAIRS.steps;
  for (let i = 0; i < STAIRS.steps; i++) {
    const y = 6 - (i + 1) * (6 / STAIRS.steps);
    const x = STAIRS.minX + i * step;
    if (y < 0.01) continue;
    vis(T, 'paleStone', x, 0, STAIRS.minZ, x + step + 0.03, y, STAIRS.maxZ, { ...WALL, castShadow: i % 4 === 0 });
    col(T, x, -1, STAIRS.minZ, x + step, y, STAIRS.maxZ, `stair-${i}`, 'floor');
  }
  for (const z of [STAIRS.minZ - 0.12, STAIRS.maxZ + 0.12]) {
    bar(T, 'girderDark', [X(34), 7.0, z], [X(44), 1.0, z], 0.07);
    for (let i = 0; i <= 5; i++) vis(T, 'girderDark', X(34 + i * 2) - 0.03, 6 - i * 1.2, z - 0.03, X(34 + i * 2) + 0.03, 7 - i * 1.2, z + 0.03);
    for (let i = 0; i < 5; i++) col(T, X(34 + i * 2), 0, z - 0.1, X(36 + i * 2), 6 - i * 1.2 + 0.9, z + 0.1, `stair-rail-${z}-${i}`, 'bound', { seeThrough: true });
  }
  // The sail loft: boards, a hoist, canvas drying.
  parapet(loft.minX, X(44), -26.7, -26.4, 7.2, 'par-loft');
  for (let x = 35; x < 50; x += 2.5) vis(T, 'timberDark', X(x), 0, -26.42, X(x + 0.24), 7, -26.28, WALL);
  for (const x of [37.6, 46.4]) {
    vis(T, 'timberDark', X(x) - 1.3, 2.6, -26.36, X(x) + 1.3, 5.4, -26.24, NO_SHADOW);
    vis(T, 'windowLit', X(x) - 1.1, 2.8, -26.26, X(x) + 1.1, 5.2, -26.2, GHOST);
  }
  for (const [x0, m] of [[36.2, 'canvasCream'], [39.6, 'canvasRed']]) {
    for (const x of [x0, x0 + 2.8]) cyl(T, 'timber', X(x), 8.5, -32.4, 0.05, 0.06, 2.6, 8);
    b.push(T, m, new THREE.PlaneGeometry(2.5, 1.9, 1, 1), { pos: [X(x0 + 1.4), 8.75, -32.4], rot: [0.05, 0, 0] });
  }
  boards.add(group, ['SAIL LOFT', 'FLAGS, AWNINGS, WINGS'], 4.4, X(42), 6.3, -26.1, 0, { bg: '#e7d7ae', fg: '#4a2a1c', accent: '#8a4a30', serif: true });
  // The customs house: stone, tall windows, a balustrade with a gap where the scaffold starts.
  for (const [x0, x1] of [[50, 56.2], [59, 72]]) parapet(X(x0), X(x1), -20.3, -20, 10.8, `par-customs-${x0}`);
  parapet(X(71.7), X(72), -34, -20.3, 10.8, 'par-customs-e');
  parapet(X(50), X(50.3), -28.8, -20.3, 10.8, 'par-customs-w');
  for (let x = 52; x < 72; x += 4) {
    for (const [y, h] of [[0.9, 3.2], [5.6, 3.4]]) {
      vis(T, 'paleStone', X(x) - 0.95, y - 0.2, -20.03, X(x) + 0.95, y + h + 0.25, -19.86, NO_SHADOW);
      vis(T, 'windowLit', X(x) - 0.65, y, -19.9, X(x) + 0.65, y + h, -19.82, GHOST);
      vis(T, 'timberDark', X(x) - 0.04, y, -19.86, X(x) + 0.04, y + h, -19.76, NO_SHADOW);
      vis(T, 'timberDark', X(x) - 0.65, y + h * 0.6, -19.86, X(x) + 0.65, y + h * 0.6 + 0.08, -19.76, NO_SHADOW);
    }
    if (x > 53) vis(T, 'paleStone', X(x) - 2.2, 0, -20.05, X(x) - 1.8, 10.2, -19.72, WALL);
  }
  vis(T, 'paleStone', X(50), 4.6, -20.05, X(72), 5.0, -19.66, WALL);
  // Its side over the loft roof: a sign painted on the plaster, one window, quoins.
  for (let i = 0; i < 7; i++) for (const z of [-20.4, -28.2]) if (7.3 + i * 0.5 < 10.3) vis(T, 'paleStone', X(49.9), 7.3 + i * 0.5, z - (i % 2 ? 0.5 : 0.34), X(50.04), 7.72 + i * 0.5, z + (i % 2 ? 0.5 : 0.34), NO_SHADOW);
  boards.add(group, ['LANTERN NIGHT', 'EVERY FAMILY LIGHTS ONE'], 4.2, X(49.93), 9.0, -25.6, -Math.PI / 2, { bg: '#4a2f3c', fg: '#ffe2a8', accent: '#f0a850', serif: true });
  vis(T, 'timberDark', X(49.9), 7.9, -22.9, X(50.02), 9.9, -21.5, NO_SHADOW);
  vis(T, 'windowLit', X(49.86), 8.05, -22.75, X(49.92), 9.75, -21.65, GHOST);
  vis(T, 'timberDark', X(49.82), 8.05, -22.24, X(49.9), 9.75, -22.16, NO_SHADOW);
  hung.push([X(49.4), 9.4, -23.8, 1.1]);
  boards.add(group, ['HARBOUR CUSTOMS', ''], 6.4, X(66), 9.7, -19.7, 0, { bg: '#2b2f3a', fg: '#f0e2ba', accent: '#c9a45c', serif: true });
  // On its roof: a cupola with a clock, and crates of lanterns.
  vis(T, 'paleStone', X(65.6), 10.8, -30.6, X(69.6), 14.2, -26.6, { ...WALL, bevel: 0.06 });
  vis(T, 'windowLit', X(66.6), 11.8, -26.62, X(68.6), 13.6, -26.56, GHOST);
  cyl(T, 'girderGreen', X(67.6), 15.1, -28.6, 0.3, 2.6, 1.9, 8);
  cyl(T, 'brass', X(67.6), 16.6, -28.6, 0.03, 0.05, 1.4, 6);
  col(T, X(65.6), 10.8, -30.6, X(69.6), 15.4, -26.6, 'cupola');
  for (const [x, z] of [[52, -24], [53.3, -23.6], [62.4, -31.6]]) {
    vis(T, 'timber', X(x) - 0.5, 10.8, z - 0.45, X(x) + 0.5, 11.5, z + 0.45, { bevel: 0.03 });
    col(T, X(x) - 0.5, 10.8, z - 0.45, X(x) + 0.5, 11.5, z + 0.45, `crate-${x}`, 'cover');
    hung.push([X(x), 11.72, z, 0.8]);
  }

  // --- Flights: painted boards on trestles -----------------------------------------------------------------------------
  for (const f of FLIGHTS) {
    const alongX = f.axis === 'x';
    const n = f.steps;
    const [a0, a1] = alongX ? [f.minX, f.maxX] : [f.minZ, f.maxZ];
    const run = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const y = f.y0 + ((i + 1) * (f.y1 - f.y0)) / n;
      const u = a0 + i * run;
      const box = alongX ? [u, f.minZ, u + run, f.maxZ] : [f.minX, u, f.maxX, u + run];
      vis(T, 'timber', box[0], y - 0.09, box[1], box[2] + (alongX ? 0.05 : 0), y, box[3] + (alongX ? 0 : 0.05), { boxUvScale: 0.7 });
      col(T, box[0], y - 0.4, box[1], box[2], y, box[3], `${f.id}-${i}`, 'floor');
    }
    for (const e of [0, 1]) {
      const side = alongX ? (e ? f.maxZ : f.minZ) : e ? f.maxX : f.minX;
      const p = (u, y) => (alongX ? [u, y, side] : [side, y, u]);
      bar(T, 'timberDark', p(a0, f.y0 - 0.05), p(a1, f.y1 - 0.18), [0.24, 0.1]);
      bar(T, 'timberDark', p(a0, f.y0 + 1.0), p(a1, f.y1 + 1.0), 0.07);
      for (const k of [0, 0.5, 1]) bar(T, 'timberDark', p(a0 + (a1 - a0) * k, f.y0 + (f.y1 - f.y0) * k - 0.1), p(a0 + (a1 - a0) * k + 0.001, f.y0 + (f.y1 - f.y0) * k + 1.0), 0.07);
      if (f.id !== 'f1') {
        for (let i = 0; i < 4; i++) {
          const [u0, u1] = [a0 + ((a1 - a0) * i) / 4, a0 + ((a1 - a0) * (i + 1)) / 4];
          const y = f.y0 + ((f.y1 - f.y0) * i) / 4;
          if (alongX) col(T, u0, y, side - 0.06, u1, y + 1.9, side + 0.06, `${f.id}-r${e}${i}`, 'bound', { seeThrough: true });
          else col(T, side - 0.06, y, u0, side + 0.06, y + 1.9, u1, `${f.id}-r${e}${i}`, 'bound', { seeThrough: true });
        }
      }
    }
  }

  // --- The lantern tower and the gantry ------------------------------------------------------------------------------------
  const t = TOWER;
  const planks = (r, y, skip = null) => {
    for (let x = r.minX; x < r.maxX - 0.02; x += 0.5) if (!skip || x < skip[0] || x >= skip[1]) vis(T, 'timber', x + 0.015, y - 0.07, r.minZ, Math.min(r.maxX, x + 0.485), y, r.maxZ, { boxUvScale: 0.6 });
  };
  for (const p of TOWER_POSTS) {
    vis(T, 'timberDark', p.x - 0.2, 0, p.z - 0.2, p.x + 0.2, 17.6, p.z + 0.2, { boxUvScale: 0.5 });
    vis(T, 'paleStone', p.x - 0.5, 0, p.z - 0.5, p.x + 0.5, 0.45, p.z + 0.5, WALL);
    col(T, p.x - p.half, 0, p.z - p.half, p.x + p.half, t.y, p.z + p.half, `post-${p.x}-${p.z}`);
  }
  for (const y of [4.8, 9.6, t.y - 0.1]) {
    for (const z of [-13.5, -9.1]) bar(T, 'timberDark', [X(54.6), y - 0.25, z], [X(65.4), y - 0.25, z], [0.3, 0.16]);
    for (const x of [55, 60, 65]) bar(T, 'timberDark', [X(x), y - 0.25, -14], [X(x), y - 0.25, -8.6], [0.3, 0.16]);
  }
  for (const [y0, y1] of [[0.4, 4.6], [4.8, 9.4], [9.6, 14.1]]) {
    for (const z of [-13.6, -9.0]) {
      bar(T, 'timberDark', [X(55), y0, z], [X(65), y1, z], [0.18, 0.08]);
      bar(T, 'timberDark', [X(65), y0, z], [X(55), y1, z], [0.18, 0.08]);
    }
    for (const x of [54.9, 65.1]) bar(T, 'timberDark', [X(x), y0, -13.5], [X(x), y1, -9.1], [0.18, 0.08]);
  }
  for (const y of [4.8, 9.6]) planks({ minX: X(55), maxX: X(65), minZ: -13.4, maxZ: -9.2 }, y);
  planks(t, t.y);
  col(T, t.minX, t.y - 0.4, t.minZ, t.maxX, t.y, t.maxZ, 'tower-top', 'floor');
  planks(GANTRY, GANTRY.y);
  col(T, GANTRY.minX, GANTRY.y - 0.4, GANTRY.minZ, GANTRY.maxX, GANTRY.y, GANTRY.maxZ, 'gantry', 'floor');
  for (const x of [GANTRY.minX + 0.1, GANTRY.maxX - 0.1]) {
    vis(T, 'timberDark', x - 0.09, GANTRY.y - 0.42, GANTRY.minZ, x + 0.09, GANTRY.y - 0.08, GANTRY.maxZ, WALL);
    bar(T, 'wireDark', [x, 19.8, -8.9], [x, GANTRY.y, 0.5], 0.05, NO_SHADOW);
    bar(T, 'wireDark', [x, 19.8, -8.9], [x, GANTRY.y, 4.3], 0.05, NO_SHADOW);
    bar(T, 'timberDark', [x, 10, -9.1], [x, GANTRY.y - 0.3, -2.5], [0.2, 0.1]);
  }
  const rope = (p, q, id) => {
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2));
    for (let i = 0; i <= n; i++) {
      const [x, z] = [p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n];
      vis(T, 'timberDark', x - 0.05, t.y, z - 0.05, x + 0.05, t.y + 1.05, z + 0.05);
    }
    for (const h of [0.55, 1.02]) bar(T, h > 1 ? 'canvasCream' : 'timberDark', [p[0], t.y + h, p[1]], [q[0], t.y + h, q[1]], 0.06);
    col(T, Math.min(p[0], q[0]) - 0.06, t.y, Math.min(p[1], q[1]) - 0.06, Math.max(p[0], q[0]) + 0.06, t.y + 2.2, Math.max(p[1], q[1]) + 0.06, id, 'bound', { seeThrough: true });
  };
  rope([t.minX, t.minZ], [t.minX, t.maxZ], 'rope-w');
  rope([t.maxX, t.minZ], [t.maxX, t.maxZ], 'rope-e');
  rope([X(58.9), t.minZ], [t.maxX, t.minZ], 'rope-n');
  rope([t.minX, t.minZ], [X(56.3), t.minZ], 'rope-nw');
  rope([t.minX, t.maxZ], [GANTRY.minX, t.maxZ], 'rope-sw');
  rope([GANTRY.maxX, t.maxZ], [t.maxX, t.maxZ], 'rope-se');
  rope([GANTRY.minX, t.maxZ], [GANTRY.minX, GANTRY.maxZ], 'rope-gw');
  rope([GANTRY.maxX, t.maxZ], [GANTRY.maxX, GANTRY.maxZ], 'rope-ge');
  rope([GANTRY.minX, GANTRY.maxZ], [GANTRY.maxX, GANTRY.maxZ], 'rope-gs');
  // The frame over the top, for the lantern that goes last.
  for (const x of [58.6, 61.4]) {
    bar(T, 'timberDark', [X(x), t.y, -11.3], [X(60 + (x - 60) * 0.3), 21.4, -11.3], [0.2, 0.14]);
    bar(T, 'timberDark', [X(x), t.y, -8.9], [X(x), 19.9, -8.9], [0.2, 0.14]);
  }
  bar(T, 'timberDark', [X(58.4), 19.8, -8.9], [X(61.6), 19.8, -8.9], [0.18, 0.14]);
  hung.push([X(60), 18.6, -11.3, 5.2]);

  // --- Stalls and the bandstand ---------------------------------------------------------------------------------------------
  STALLS.forEach((s, i) => {
    const [cx, cz] = [(s.minX + s.maxX) / 2, (s.minZ + s.maxZ) / 2];
    if (s.kind === 'bandstand') {
      cyl(T, 'paleStone', cx, 0.45, cz, 4.4, 4.6, 0.9, 8, { boxUvScale: 0.4 });
      cyl(T, 'timber', cx, 0.92, cz, 4.3, 4.3, 0.06, 8);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        const [x, z] = [cx + Math.sin(a) * 4.0, cz + Math.cos(a) * 4.0];
        cyl(T, 'girderGreen', x, 2.7, z, 0.07, 0.1, 3.6, 8);
        hung.push([cx + Math.sin(a) * 4.25, 4.1, cz + Math.cos(a) * 4.25, 0.8]);
        const c = a + Math.PI / 4;
        bar(T, 'girderGreen', [x, 1.9, z], [cx + Math.sin(c) * 4.0, 1.9, cz + Math.cos(c) * 4.0], 0.06);
        bar(T, 'girderGreen', [x, 4.45, z], [cx + Math.sin(c) * 4.0, 4.45, cz + Math.cos(c) * 4.0], [0.26, 0.08]);
      }
      cyl(T, 'girderGreen', cx, 5.3, cz, 0.5, 4.9, 1.7, 8);
      cyl(T, 'brass', cx, 6.6, cz, 0.05, 0.3, 1.0, 8);
      pools.push({ at: [cx, 0.95, cz], n: [0, 1, 0], r: [4.2, 4.2], color: '#ffb257', gain: 2.6 }, { at: [cx, 0, cz], n: [0, 1, 0], r: [9, 9], color: '#ffa24a', gain: 1.5 });
      col(T, s.minX, 0, s.minZ, s.maxX, s.h, s.maxZ, s.id, 'cover');
      return;
    }
    const cloth = ['canvasRed', 'canvasCream', 'canvasBlue'][i % 3];
    for (const x of [s.minX + 0.1, s.maxX - 0.1]) for (const z of [s.minZ + 0.1, s.maxZ - 0.1]) vis(T, 'timberDark', x - 0.05, 0, z - 0.05, x + 0.05, 2.6, z + 0.05);
    vis(T, 'timber', s.minX, 0, s.minZ + 0.2, s.maxX, 0.95, s.maxZ - 0.5, { bevel: 0.03 });
    vis(T, cloth, s.minX - 0.02, 0.25, s.minZ + 0.17, s.maxX + 0.02, 0.92, s.maxZ - 0.47, NO_SHADOW);
    for (const e of [-1, 1]) b.push(T, e > 0 ? cloth : 'canvasCream', new THREE.BoxGeometry(s.maxX - s.minX + 0.7, 0.05, 1.75), { pos: [cx, 2.85, cz + e * 0.75], rot: [e * 0.42, 0, 0] });
    for (let k = 0; k < 8; k++) {
      const x = s.minX + 0.3 + k * 0.4;
      if (i % 2) cyl(T, k % 2 ? 'brass' : 'coat', x, 1.08, cz - 0.1 + (k % 3) * 0.2, 0.12, 0.14, 0.26, 10);
      else vis(T, ['leafGold', 'leafRust', 'timber'][k % 3], x - 0.15, 0.95, cz - 0.3 + (k % 2) * 0.36, x + 0.15, 1.12 + (k % 3) * 0.08, cz + (k % 2) * 0.36, { bevel: 0.03 });
    }
    hung.push([s.minX + 0.3, 2.25, s.minZ - 0.1, 0.7], [cx, 2.2, s.minZ - 0.1, 0.8], [s.maxX - 0.3, 2.25, s.minZ - 0.1, 0.7]);
    pools.push({ at: [cx, 0, cz], n: [0, 1, 0], r: [4.6, 4.2], color: '#ffa24a', gain: 2.2 });
    col(T, s.minX, 0, s.minZ, s.maxX, s.h, s.maxZ, s.id, 'cover');
  });

  // --- Lamp posts and the strings between them ---------------------------------------------------------------------------------
  const posts = [];
  for (let i = 0; i < 9; i++) {
    const x = X(12 + i * 14);
    posts.push(x);
    const z = 19.5;
    cyl(T, 'girderGreen', x, 2.6, z, 0.07, 0.13, 5.2, 10);
    cyl(T, 'girderGreen', x, 0.3, z, 0.2, 0.28, 0.6, 10);
    vis(T, 'girderGreen', x - 0.75, 4.7, z - 0.04, x + 0.75, 4.78, z + 0.04);
    for (const s of [-1, 1]) hung.push([x + s * 0.68, 4.3, z, 0.95]);
    pools.push({ at: [x, 0, z], n: [0, 1, 0], r: [6.2, 5.4], color: '#ffa04a', gain: 1.8 });
    col(T, x - 0.14, 0, z - 0.14, x + 0.14, 5, z + 0.14, `lamp-${i}`, 'cover');
  }
  const north = (x) => (x < X(34) ? [5.6, -19.6] : x < X(50) ? [6.8, -26.2] : x < X(72) ? [10.2, -19.6] : [8.2, -19.6]);
  posts.forEach((x, i) => {
    for (const d of [-7, 0, 7]) {
      const [y, z] = north(x + d);
      if (x + d > X(52) && x + d < X(67)) continue; // the tower has its own
      lines.push([[x, 5.2, 19.5], [x + d, y, z], 1.5, 15]);
    }
    if (posts[i + 1]) lines.push([[x, 5.1, 19.5], [posts[i + 1], 5.1, 19.5], 0.9, 8]);
  });
  // From the top of the tower to everything round it.
  for (const [x, y, z, n] of [[39, 9.8, -30, 14], [50.4, 12.4, -20.6, 8], [71.6, 12.6, -20.6, 9], [82, 5.1, 19.5, 18], [40, 5.1, 19.5, 18], [90, 8.4, -19.6, 16], [31, 6.2, 9, 18]]) lines.push([[X(60), 21, -10.4], [X(x), y, z], 2.2, n]);
  lines.push([[X(9), 9.5, -31], [X(36.4), 9.6, -32.2], 1.2, 12], [[X(9), 9.5, -31], [X(33.6), 8.8, -20.4], 1.0, 12], [[X(37), 9.7, -32.2], [X(50.6), 13.2, -29], 0.9, 8], [[X(50.6), 13.2, -29], [X(66), 14.0, -28], 0.7, 8], [[X(50.6), 13.2, -29], [X(55), 17.4, -13.5], 0.9, 9]);
  for (const [x, z] of [[9, -31], [33.6, -20.6], [50.6, -29]]) {
    const y = x > 50 ? 10.8 : 6;
    cyl(T, 'timber', X(x), y + 1.6, z, 0.05, 0.07, 3.6, 8);
  }
  for (const [x, y, z, r] of [[15, 6, -27, 7], [29, 6, -23, 5], [41, 7.2, -30, 6], [55, 10.8, -27, 7], [60, 14.4, -11.3, 5.6], [60, 14.4, -2, 3.2]]) {
    pools.push({ at: [X(x), y, z], n: [0, 1, 0], r: [r, Math.min(r, y > 14 ? 2.7 : 6)], color: '#ffa04a', gain: 1.5, clip: y > 14 ? [y > 14 && z > -5 ? GANTRY : TOWER] : undefined });
  }

  // --- The harbour ---------------------------------------------------------------------------------------------------------------
  const moored = [[], []];
  for (let i = 0; i < 22; i++) {
    const near = i < 10;
    const x = near ? 6 + i * 13 + rand() * 4 : -20 + rand() * 170;
    const z = near ? 32.4 + rand() * 2.5 : 42 + rand() * 60;
    moored[i % 2].push(placeAt(X(x), SEA_Y + 0.1, z, near ? rand() * 0.3 - 0.15 : rand() * 6.28, 0.95 + rand() * 0.35));
    hung.push([X(x), SEA_Y + 3.4, z, 0.8, 1], [X(x) + 1.6, SEA_Y + 3.0, z + 0.4, 0.7, 1]);
  }
  const boats = new THREE.Group();
  const from = houses.length;
  instance(prefab(kit, mats, boat('boatRed', true)), moored[0], 'boat-0');
  instance(prefab(kit, mats, boat('canvasBlue', false)), moored[1], 'boat-1');
  boats.add(...houses.splice(from));

  for (const c of CACHES) {
    if (c.timeline !== THEN) continue;
    vis(T, 'timber', c.x - 0.6, c.y, c.z - 0.36, c.x + 0.6, c.y + 0.62, c.z + 0.36, { bevel: 0.05 });
    vis(T, 'brass', c.x - 0.61, c.y + 0.3, c.z - 0.37, c.x + 0.61, c.y + 0.38, c.z + 0.37, NO_SHADOW);
    const g = new THREE.Group();
    group.add(g);
    cacheLamps[c.id] = { group: g, at: [c.x, c.y + 0.66, c.z], layer: T };
    col(T, c.x - 0.6, c.y, c.z - 0.36, c.x + 0.6, c.y + 0.62, c.z + 0.36, `cache-${c.id}`, 'cover');
  }
  for (const a of ARMOR) if (a.timeline === THEN) vis(T, 'timberDark', a.x - 0.45, a.y, a.z - 0.45, a.x + 0.45, a.y + 0.06, a.z + 0.45, { bevel: 0.02 });
  pipeX(T, 'girderDark', X(50), X(72), 10.6, -19.55, 0.09, NO_SHADOW);
  pipeZ(T, 'girderDark', -34, -20, X(72.1), 10.6, 0.09, NO_SHADOW);
  return { houses, boats, pools, lines, hung, cacheLamps };
}
