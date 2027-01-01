/**
 * What stands still in level 11: the park, the harbour street, the bridge, the barrier and the office on it. Each
 * stretch goes into its own builder, so what is far behind or far ahead is not drawn. Houses, trees and lamps repeat
 * as instances. Everything stands in 2411 (layer T); there is no other side.
 */
import * as THREE from 'three';
import { createFoliageClusterGeometry } from '../levelMerrow.js';
import { FLAT, GHOST, NO_SHADOW, T, createScatter, placeAt, prefab } from '../transit/build.js';
import { BOARD_DATE, LAMPS, OFFICE, OFFICE_DOOR, OFFICE_WINDOW, ORIGIN_X, PROPS, SEA_Y, TRAM_BOARD, TREES, X } from './layout.js';

const WALL = { boxUvScale: 0.3 };
const prop = (id) => PROPS.find((p) => p.id === id);
const SHOPS = ['HALE AND DAUGHTER', 'ROPE  TWINE  SAIL', 'BREAD', 'THE LAMPLIGHTER', 'FISH', 'BOOKS', 'MERROW SAVINGS', 'TEA ROOMS', 'CLOCKS MENDED', 'CHANDLER'];
const SHOP_BG = ['#23483c', '#5a2420', '#20364a', '#3b2d22'];

/** A house 10 m wide, its front on z 0, looking to +z. */
const house = ([wall, trim, roof, awning, door], floors) => (b) => {
  const { vis } = b;
  const h = 3.7 + floors * 3;
  vis(T, wall, -5, 0, -9, 5, h, 0, WALL);
  vis(T, 'paleStone', -5.05, 0, -0.2, 5.05, 0.62, 0.08, WALL);
  for (const e of [-4.9, 4.9]) vis(T, trim, e - 0.16, 0, -0.1, e + 0.16, h, 0.1, WALL);
  vis(T, trim, -5.1, 3.4, 0, 5.1, 3.64, 0.2, WALL);
  vis(T, trim, -5.2, h - 0.3, -0.2, 5.2, h, 0.34, WALL);
  vis(T, door, -4.1, 0.62, 0, 0.9, 3.3, 0.1, NO_SHADOW);
  vis(T, 'darkGlass', -3.9, 0.86, 0.08, 0.7, 2.66, 0.13, GHOST);
  for (const x of [-2.4, -0.8]) vis(T, door, x - 0.05, 0.8, 0.1, x + 0.05, 2.7, 0.2, NO_SHADOW);
  for (let i = 0; i < 6; i++) vis(T, ['brass', 'coat', 'canvasCream', 'timber'][i % 4], -3.7 + i * 0.74, 0.86, 0.12, -3.3 + i * 0.74, 1.1 + ((i * 7 + floors) % 5) * 0.1, 0.17, NO_SHADOW);
  vis(T, door, 1.9, 0, 0, 3.3, 2.7, 0.13, NO_SHADOW);
  vis(T, 'darkGlass', 2.2, 1.3, 0.12, 3.0, 2.4, 0.16, GHOST);
  vis(T, 'brass', 2.06, 1.02, 0.13, 2.14, 1.16, 0.22, NO_SHADOW);
  b.push(T, awning, new THREE.BoxGeometry(5.2, 0.05, 1.5), { pos: [-1.6, 3.02, 0.7], rot: [0.4, 0, 0] });
  for (let f = 0; f < floors; f++) {
    const y = 4.3 + f * 3;
    for (let c = 0; c < 3; c++) {
      const x = -3.1 + c * 3.1;
      vis(T, 'stuccoWhite', x - 0.7, y, 0, x + 0.7, y + 1.8, 0.1, NO_SHADOW);
      vis(T, 'darkGlass', x - 0.58, y + 0.1, 0.08, x + 0.58, y + 1.7, 0.12, GHOST);
      vis(T, 'stuccoWhite', x - 0.03, y + 0.1, 0.1, x + 0.03, y + 1.7, 0.16, NO_SHADOW);
      vis(T, 'stuccoWhite', x - 0.58, y + 1.0, 0.1, x + 0.58, y + 1.06, 0.16, NO_SHADOW);
      for (const s of [-1, 1]) vis(T, door, x + s * 1.0 - 0.26, y, 0, x + s * 1.0 + 0.26, y + 1.8, 0.09, { ...NO_SHADOW, boxUvScale: 0.6 });
      vis(T, trim, x - 0.85, y - 0.14, 0, x + 0.85, y, 0.24, NO_SHADOW);
      if ((f + c + floors) % 2) {
        vis(T, 'timber', x - 0.7, y, 0.18, x + 0.7, y + 0.2, 0.42, NO_SHADOW);
        for (let k = 0; k < 5; k++) vis(T, k % 2 ? 'leafOlive' : 'leafRust', x - 0.62 + k * 0.26, y + 0.14, 0.2, x - 0.42 + k * 0.26, y + 0.36 + (k % 3) * 0.05, 0.42, NO_SHADOW);
      }
    }
  }
  const gable = new THREE.Shape([[-4.9, 0], [4.9, 0], [0, 3.2]].map(([u, v]) => new THREE.Vector2(u, v)));
  b.push(T, roof, new THREE.ExtrudeGeometry(gable, { depth: 10.4, bevelEnabled: false }), { pos: [-5.2, h, -4.5], rot: [0, Math.PI / 2, 0], boxUvScale: 0.5 });
  vis(T, 'brick', 2.6, h + 0.8, -5.4, 3.6, h + 4, -4.4, WALL);
};
const HOUSES = [
  house(['stucco', 'paleStone', 'roofTile', 'canvasRed', 'girderGreen'], 2),
  house(['brick', 'paleStone', 'slate', 'canvasCream', 'timberDark'], 3),
  house(['stuccoRose', 'stuccoWhite', 'roofTile', 'canvasBlue', 'tramMaroon'], 2),
  house(['stuccoBlue', 'stuccoWhite', 'slate', 'canvasCream', 'girderGreen'], 3),
];

const lampPost = (b) => {
  const { vis, cyl } = b;
  cyl(T, 'girderDark', 0, 0.2, 0, 0.16, 0.2, 0.4, 10);
  cyl(T, 'girderDark', 0, 1.9, 0, 0.05, 0.08, 3.1, 8);
  vis(T, 'girderDark', -0.34, 3.3, -0.03, 0.34, 3.35, 0.03, NO_SHADOW);
  cyl(T, 'lampOn', 0, 3.72, 0, 0.19, 0.12, 0.44, 8, GHOST);
  cyl(T, 'girderDark', 0, 4.02, 0, 0.03, 0.25, 0.18, 8, NO_SHADOW);
};
const trunk = (b) => {
  const { cyl } = b;
  cyl(T, 'treeBark', 0, 1.5, 0, 0.17, 0.3, 3.1, 8);
  for (const [x, z, rx, rz] of [[0.42, 0.24, 0.38, -0.52], [-0.38, -0.26, -0.36, 0.48], [-0.16, 0.38, 0.46, 0.22], [0.18, -0.36, -0.44, -0.24]]) cyl(T, 'treeBark', x, 3.2, z, 0.06, 0.12, 1.7, 6, { rot: [rx, 0, rz] });
};
const bench = (b) => {
  for (const z of [-0.18, 0, 0.18]) b.vis(T, 'timber', -1, 0.44, z - 0.07, 1, 0.5, z + 0.07);
  for (const y of [0.68, 0.86]) b.vis(T, 'timber', -1, y, 0.27, 1, y + 0.12, 0.32);
  for (const x of [-0.8, 0.8]) b.vis(T, 'girderDark', x - 0.03, 0, -0.25, x + 0.03, 0.95, 0.33, NO_SHADOW);
};
const boat = (b) => {
  const { vis, cyl, bar } = b;
  const hull = new THREE.Shape([[-4.4, 1.25], [-3.4, 0], [3.6, 0], [4.3, 1.0]].map(([u, v]) => new THREE.Vector2(u, v)));
  b.push(T, 'tramGreen', new THREE.ExtrudeGeometry(hull, { depth: 2.2, bevelEnabled: true, bevelSize: 0.2, bevelThickness: 0.35, bevelSegments: 2 }), { pos: [0, -0.5, -1.1] });
  vis(T, 'timber', -3.6, 0.62, -1.1, 4, 0.7, 1.1, FLAT);
  vis(T, 'stuccoWhite', 0.6, 0.7, -0.8, 3, 2.2, 0.8, { bevel: 0.08 });
  for (const s of [-1, 1]) vis(T, 'darkGlass', 0.9, 1.4, s * 0.81 - 0.01, 2.7, 1.95, s * 0.81 + 0.01, GHOST);
  cyl(T, 'timber', -0.8, 3.2, 0, 0.05, 0.08, 5.2, 8);
  bar(T, 'wireDark', [-4.2, 0.9, 0], [-0.8, 5.7, 0], 0.025, GHOST);
  bar(T, 'wireDark', [4, 0.9, 0], [-0.8, 5.7, 0], 0.025, GHOST);
};

/** A rail from (x0, z0) to (x1, z1), at his hip. */
function railing(b, x0, z0, x1, z1, mat = 'girderGreen') {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2));
  for (let i = 0; i <= n; i++) {
    const [x, z] = [X(x0 + ((x1 - x0) * i) / n), z0 + ((z1 - z0) * i) / n];
    b.vis(T, mat, x - 0.04, 0, z - 0.04, x + 0.04, 1.06, z + 0.04);
  }
  for (const [y, t] of [[0.36, 0.035], [0.7, 0.035], [1.08, 0.07]]) b.bar(T, y > 1 ? 'timber' : mat, [X(x0), y, z0], [X(x1), y, z1], t);
}

/** The sheet on the office wall: what Gate 4 said week by week, and the track of a storm. */
function officeSheet() {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 1024, height: 512 });
  const g = canvas.getContext('2d');
  g.fillStyle = '#e8e1cd';
  g.fillRect(0, 0, 1024, 512);
  const ink = (size, text, x, y, color = '#22303a', weight = 600) => {
    g.fillStyle = color;
    g.font = `${weight} ${size}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
    g.fillText(text, x, y);
  };
  // Left: the gate.
  ink(40, 'GATE 4   SEAL PRESSURE', 26, 54, '#22303a', 800);
  g.strokeStyle = 'rgba(34,48,58,0.25)';
  for (let i = 0; i < 9; i++) for (const [a, b, c, d] of [[40, 110 + i * 34, 480, 110 + i * 34], [40 + i * 55, 110, 40 + i * 55, 382]]) {
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(c, d);
    g.stroke();
  }
  g.lineWidth = 6;
  g.strokeStyle = '#a5301f';
  g.beginPath();
  [138, 142, 150, 149, 176, 204, 240, 262, 318].forEach((y, i) => (i ? g.lineTo(40 + i * 55, y) : g.moveTo(40, y)));
  g.stroke();
  g.setLineDash([12, 10]);
  g.strokeStyle = '#22303a';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(40, 290);
  g.lineTo(480, 290);
  g.stroke();
  g.setLineDash([]);
  ink(24, 'LOWEST SAFE', 352, 284);
  ink(34, 'REFIT POSTPONED', 40, 440, '#a5301f', 800);
  ink(24, 'six letters, no answer.  I.M.', 40, 478);
  // Right: the storm.
  g.fillStyle = '#c4d2d6';
  g.fillRect(540, 24, 460, 464);
  g.fillStyle = '#d8cfae';
  g.beginPath();
  g.moveTo(540, 24);
  g.lineTo(700, 24);
  g.bezierCurveTo(660, 130, 740, 190, 690, 270);
  g.bezierCurveTo(650, 340, 680, 420, 640, 488);
  g.lineTo(540, 488);
  g.fill();
  g.strokeStyle = 'rgba(34,48,58,0.5)';
  g.lineWidth = 2;
  for (let r = 22; r < 150; r += 20) {
    g.beginPath();
    g.ellipse(872, 352, r * 1.25, r, 0.5, 0, 6.3);
    g.stroke();
  }
  g.strokeStyle = '#a5301f';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(980, 470);
  g.quadraticCurveTo(880, 360, 800, 300);
  g.stroke();
  g.setLineDash([14, 12]);
  g.beginPath();
  g.moveTo(800, 300);
  g.lineTo(700, 222);
  g.stroke();
  g.setLineDash([]);
  ink(58, 'ALDER', 820, 90, '#a5301f', 900);
  ink(26, 'MON  nothing', 800, 130);
  ink(26, 'TUE  gale', 800, 162);
  ink(26, 'TODAY  storm', 800, 194, '#a5301f', 800);
  ink(26, 'MERROW', 566, 214, '#22303a', 800);
  g.fillStyle = '#22303a';
  g.fillRect(676, 204, 14, 14);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createPlaces({ kit, mats, boards, groups, rand, root, builder }) {
  const disposables = [];
  const own = (o) => (disposables.push(o), o);

  // --- Riverside Park ------------------------------------------------------------------------------------------------
  builder(groups.park, (b) => {
    const { vis, cyl, bar } = b;
    vis(T, 'lawn', X(-40), -0.4, -60, X(92), 0, 24.4, { castShadow: false, boxUvScale: 0.3 });
    vis(T, 'paleStone', X(-40), -4.4, 23.7, X(92), 0.05, 24.7, { castShadow: false, boxUvScale: 0.3 });
    for (let x = -8; x < 92; x += 4) vis(T, 'path', X(x), -0.02, -1.9 + 0.35 * Math.sin(x * 0.11), X(x + 4.02), 0.014, 1.9 + 0.35 * Math.sin(x * 0.11 + 1), { ...FLAT, boxUvScale: 0.35 });
    railing(b, -2, 24.1, 91.6, 24.1);
    for (let x = -2; x < 92; x += 3) vis(T, x % 2 ? 'leafOlive' : 'lawn', X(x), 0, -29.6 - (x % 2) * 0.3, X(x + 3.1), 1.6 + 0.3 * rand(), -28.1, { boxUvScale: 0.5 }); // the hedge
    vis(T, 'lawn', X(-3), 0, -30, X(-0.4), 1.9, 25, { boxUvScale: 0.5 });
    // The wall and the gate to the street.
    for (const [z0, z1] of [[-30, -3.9], [3.9, 24.4]]) {
      vis(T, 'brick', X(91.7), 0, z0, X(92.3), 1.9, z1, WALL);
      vis(T, 'paleStone', X(91.6), 1.9, z0, X(92.4), 2.06, z1, WALL);
    }
    for (const s of [-1, 1]) {
      vis(T, 'paleStone', X(91.4), 0, s * 3.65 - 0.4, X(92.6), 3.5, s * 3.65 + 0.4, WALL);
      cyl(T, 'paleStone', X(92), 3.8, s * 3.65, 0.1, 0.45, 0.6, 12);
      for (let i = 0; i < 9; i++) bar(T, 'girderDark', [X(91.7 - i * 0.28), 0.15, s * (3.1 + i * 0.05)], [X(91.7 - i * 0.28), 2.5, s * (3.1 + i * 0.05)], 0.035); // the leaf, folded back
      for (const y of [0.3, 2.3]) bar(T, 'girderDark', [X(91.9), y, s * 3.1], [X(89.3), y, s * 3.55], 0.05);
    }
    bar(T, 'girderDark', [X(92), 3.5, -3.4], [X(92), 3.5, 3.4], 0.08);
    // The bandstand.
    const s = prop('bandstand');
    cyl(T, 'paleStone', s.x, 0.4, s.z, 3.6, 3.7, 0.8, 8);
    cyl(T, 'timber', s.x, 0.82, s.z, 3.5, 3.5, 0.08, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283 + 0.39;
      cyl(T, 'stuccoWhite', s.x + Math.cos(a) * 3.1, 2.3, s.z + Math.sin(a) * 3.1, 0.07, 0.09, 2.9, 8);
    }
    cyl(T, 'slate', s.x, 4.5, s.z, 0.2, 4.1, 1.5, 8);
    cyl(T, 'brass', s.x, 5.5, s.z, 0.03, 0.12, 0.7, 8);
    // Breakfast out of nothing: a door on two crates, buckets, tins, a stove.
    const t = prop('tea-table');
    vis(T, 'timberDark', t.minX, 0.78, t.minZ, t.maxX, 0.84, t.maxZ);
    for (const x of [-1.1, 1.1]) vis(T, 'timber', t.x + x - 0.28, 0, t.z - 0.3, t.x + x + 0.28, 0.78, t.z + 0.3);
    for (let i = 0; i < 9; i++) cyl(T, 'enamelTin', t.x - 1.2 + (i % 5) * 0.28, 0.89, t.z - 0.24 + Math.floor(i / 5) * 0.2, 0.045, 0.04, 0.1, 10);
    cyl(T, 'girderDark', t.x + 1.0, 1.05, t.z, 0.17, 0.2, 0.42, 14);
    for (const [x, z] of [[-2.1, 0.2], [-2.4, -0.5], [2.1, 0.4]]) cyl(T, 'enamelTin', t.x + x, 0.17, t.z + z, 0.18, 0.13, 0.34, 14);
    // Coats, blankets and bags, as people drop them.
    for (let i = 0; i < 70; i++) {
      const [x, z] = [3 + rand() * 84, -25 + rand() * 46];
      if (Math.abs(z) < 3) continue;
      const w = 0.5 + rand() * 0.5;
      if (i % 3) b.push(T, ['blanket', 'blanketRust', 'canvasBlue', 'linen'][i % 4], new THREE.BoxGeometry(w * 2, 0.035, w * 1.5), { pos: [X(x), 0.025, z], rot: [0, rand() * 3, 0], ...NO_SHADOW });
      else b.push(T, ['coat', 'timberDark', 'blanket'][i % 3], new THREE.SphereGeometry(0.28, 8, 6), { pos: [X(x), 0.16, z], scale: [1.3, 0.7, 1] });
    }
  });

  // --- Harbour street -------------------------------------------------------------------------------------------------
  builder(groups.street, (b) => {
    const { vis, cyl, bar } = b;
    vis(T, 'setts', X(92), -0.5, -9.6, X(232), 0, 22.2, { castShadow: false, boxUvScale: 0.36 });
    vis(T, 'paleStone', X(92), -0.3, -14.2, X(232), 0.03, -9.6, { ...FLAT, boxUvScale: 0.4 });
    vis(T, 'paleStone', X(92), -4.4, 21.6, X(232.5), 0.06, 22.6, { castShadow: false, boxUvScale: 0.3 });
    vis(T, 'paleStone', X(231.6), -4.4, -30, X(232.5), 0.05, 22.6, { castShadow: false, boxUvScale: 0.3 });
    for (const g of [-0.56, 0.56]) {
      vis(T, 'chrome', X(-40), 0, 11 + g - 0.035, X(206), 0.016, 11 + g + 0.035, FLAT);
      bar(T, 'chrome', [X(206), 0.006, 11 + g], [X(236), 0.006, 4.1 + g], [0.02, 0.07], FLAT);
    }
    bar(T, 'wireDark', [X(92), 5.7, 11], [X(206), 5.7, 11], 0.022, GHOST);
    bar(T, 'wireDark', [X(206), 5.7, 11], [X(236), 5.7, 4.1], 0.022, GHOST);
    railing(b, 92.4, 22.1, 231.8, 22.1);
    railing(b, 232, 22.1, 232, 6.2);
    railing(b, 232, -6.2, 232, -13.8);
    for (let x = 97; x < 230; x += 7) {
      cyl(T, 'girderDark', X(x), 0.32, 21.2, 0.16, 0.22, 0.6, 10);
      cyl(T, 'girderDark', X(x), 0.66, 21.2, 0.24, 0.19, 0.13, 10);
    }
    for (let i = 0; i < 5; i++) { // washing, over the side street end and between the houses
      const x = 106 + i * 26;
      bar(T, 'wireDark', [X(x), 7.4, -13.8], [X(x + 9), 7.2, -13.2], 0.02, GHOST);
      for (let k = 0; k < 6; k++) vis(T, ['linen', 'canvasBlue', 'linen', 'canvasRed', 'canvasCream', 'linen'][(k + i) % 6], X(x + 1 + k * 1.25), 6.3 - (k % 3) * 0.15, -13.66 + k * 0.05, X(x + 1.8 + k * 1.25), 7.3, -13.63 + k * 0.05);
    }
    // The newspaper stand.
    const k = prop('kiosk');
    vis(T, 'girderGreen', k.minX, 0, k.minZ, k.maxX, 1.0, k.maxZ, { boxUvScale: 0.6 });
    for (const x of [k.minX + 0.06, k.maxX - 0.06]) for (const z of [k.minZ + 0.06, k.maxZ - 0.06]) bar(T, 'girderGreen', [x, 1, z], [x, 2.5, z], 0.1);
    vis(T, 'canvasCream', k.minX - 0.3, 2.5, k.minZ - 0.2, k.maxX + 0.3, 2.62, k.maxZ + 0.6);
    for (let i = 0; i < 10; i++) vis(T, 'paperWhite', k.minX + 0.14 + i * 0.28, 1.0, k.maxZ - 0.6, k.minX + 0.36 + i * 0.28, 1.05 + (i % 3) * 0.05, k.maxZ - 0.14, NO_SHADOW);
    boards.add(groups.street, ['MERROW COURIER', 'GATE 4 REFIT PUT OFF AGAIN'], 2.4, k.x, 0.55, k.maxZ + 0.02, 0, { bg: '#e9e3d2', fg: '#1c2022', serif: true });
    boards.add(groups.street, ['WEDNESDAY 12 OCTOBER', 'ALDER NOW A GALE, MAY PASS'], 1.5, k.maxX + 0.05, 1.7, k.z, Math.PI / 2, { bg: '#e9e3d2', fg: '#1c2022', serif: true });
    // Carts and the fish stall.
    for (const id of ['cart-a', 'cart-b']) {
      const c = prop(id);
      vis(T, 'timber', c.minX, 0.6, c.minZ, c.maxX, 0.95, c.maxZ);
      for (const x of [-0.8, 0.8]) for (const z of [c.minZ - 0.05, c.maxZ + 0.05]) cyl(T, 'timberDark', c.x + x, 0.42, z, 0.42, 0.42, 0.06, 16, { rot: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 14; i++) b.push(T, ['leafGold', 'leafRust', 'canvasRed', 'leafOlive'][(i + (id === 'cart-a' ? 0 : 1)) % 4], new THREE.SphereGeometry(0.13, 8, 6), { pos: [c.minX + 0.25 + (i % 7) * 0.34, 1.02 + (i % 2) * 0.06, c.z - 0.3 + Math.floor(i / 7) * 0.5] });
      b.push(T, id === 'cart-a' ? 'canvasRed' : 'canvasBlue', new THREE.BoxGeometry(3, 0.04, 2), { pos: [c.x, 2.25, c.z], rot: [0.12, 0, 0] });
      for (const x of [c.minX, c.maxX]) bar(T, 'timberDark', [x, 0.9, c.z], [x, 2.25, c.z], 0.06);
    }
    const f = prop('fish-stall');
    vis(T, 'enamelTin', f.minX, 0.72, f.minZ, f.maxX, 0.86, f.maxZ);
    for (const x of [f.minX + 0.2, f.maxX - 0.2]) vis(T, 'timberDark', x - 0.06, 0, f.minZ + 0.1, x + 0.06, 0.72, f.maxZ - 0.1);
    for (let i = 0; i < 16; i++) b.push(T, 'chrome', new THREE.SphereGeometry(0.15, 7, 5), { pos: [f.minX + 0.3 + (i % 8) * 0.48, 0.9, f.z - 0.25 + Math.floor(i / 8) * 0.5], scale: [0.45, 0.3, 1.3], ...NO_SHADOW });
    boards.add(groups.street, ['HERRING  4', 'OFF THE BOAT THIS MORNING'], 1.7, f.x, 1.5, f.maxZ + 0.02, 0, { bg: '#20364a', fg: '#efe6cc' });
    // The tram stop in the street.
    bar(T, 'girderDark', [X(150), 0, 13.4], [X(150), 2.7, 13.4], 0.08);
    boards.add(groups.street, ['LINE 11', 'HARBOUR BRIDGE  BARRIER'], 1.3, X(150), 2.5, 13.34, Math.PI, { bg: '#5a2420', fg: '#efe6cc' });
  });

  // --- Harbour Bridge ---------------------------------------------------------------------------------------------------
  builder(groups.bridge, (b) => {
    const { vis, bar, cyl } = b;
    vis(T, 'setts', X(232), -0.5, -6.5, X(348), 0, 6.5, { castShadow: false, boxUvScale: 0.42 });
    vis(T, 'girderGreen', X(232), -1.5, -6.7, X(348), -0.5, 6.7, { castShadow: false, boxUvScale: 0.42 });
    for (const s of [-1, 1]) vis(T, 'paleStone', X(232), 0, s > 0 ? 5.9 : -6.3, X(348), 0.1, s > 0 ? 6.3 : -5.9, { ...FLAT, boxUvScale: 0.5 });
    for (const g of [-0.56, 0.56]) vis(T, 'chrome', X(236), 0, 4.1 + g - 0.035, X(350), 0.016, 4.1 + g + 0.035, FLAT);
    bar(T, 'wireDark', [X(236), 5.7, 4.1], [X(350), 5.7, 4.1], 0.022, GHOST);
    railing(b, 232, 6.2, 348, 6.2);
    railing(b, 232, -6.2, 348, -6.2);
    // Two great arches over it, hangers down to the deck.
    for (const [x0, x1] of [[236, 290], [290, 344]]) for (const z of [-6.9, 6.9]) {
      let last = null;
      for (let i = 0; i <= 18; i++) {
        const u = i / 18;
        const p = [X(x0 + (x1 - x0) * u), 13 * 4 * u * (1 - u) - 0.4, z];
        if (last) {
          bar(T, 'girderGreen', last, p, [0.62, 0.42], { boxUvScale: 0.5 });
          if (i < 18 && i > 1) bar(T, 'girderDark', p, [p[0], 0, z], 0.06, NO_SHADOW);
        }
        last = p;
        if (z > 0 && i > 4 && i < 14 && i % 3 === 0) bar(T, 'girderGreen', p, [p[0], p[1], -z], [0.3, 0.22], { boxUvScale: 0.5 });
      }
    }
    for (const x of [236, 290, 344]) {
      vis(T, 'paleStone', X(x - 2.4), SEA_Y - 4, -8.2, X(x + 2.4), -1.4, 8.2, WALL);
      for (const z of [-7.3, 7.3]) {
        vis(T, 'paleStone', X(x - 1), -1.4, z - 0.7, X(x + 1), 3.4, z + 0.7, WALL);
        cyl(T, 'paleStone', X(x), 3.75, z, 0.2, 0.9, 0.7, 4, { rot: [0, Math.PI / 4, 0] });
      }
    }
  });

  // --- The barrier --------------------------------------------------------------------------------------------------------
  const [o, win] = [OFFICE, OFFICE_WINDOW];
  builder(groups.barrier, (b) => {
    const { vis, bar, cyl, pipeX } = b;
    vis(T, 'setts', X(348), -0.5, -15.5, X(364), 0, 15.5, { castShadow: false, boxUvScale: 0.42 });
    vis(T, 'paleStone', X(348), -6, -15.6, X(364), -0.5, 15.6, { ...WALL, castShadow: false });
    vis(T, 'deckStone', X(364), -0.5, -9.5, X(484), 0, 8.5, { castShadow: false, boxUvScale: 0.22 });
    vis(T, 'nowConcrete', X(364), -7, -9.9, X(484), -0.5, 8.9, { castShadow: false, boxUvScale: 0.2 });
    railing(b, 348, -6.2, 348, -15.2, 'girderDark');
    railing(b, 348, 15.2, 348, 6.4, 'girderDark');
    for (const s of [-1, 1]) railing(b, 348, s * 15.2, 364, s * 15.2, 'girderDark');
    railing(b, 364, -15.2, 364, -9.2, 'girderDark');
    railing(b, 364, 15.2, 364, 8.2, 'girderDark');
    railing(b, 380.2, -9.2, 480, -9.2, 'girderDark');
    railing(b, 364, 8.2, 480, 8.2, 'girderDark');
    railing(b, 480, -9.2, 480, 8.2, 'girderDark');
    // The gates: a tower at each side, a steel drum between them, half out of the water. Gate 4 wears its rust.
    for (let n = 1; n <= 6; n++) {
      const x = 368 + n * 19;
      for (const z of [-15, 14.4]) {
        vis(T, 'paleStone', X(x - 2.2), -7, z - 2.4, X(x + 2.2), 5.4, z + 2.4, WALL);
        vis(T, 'slate', X(x - 2.5), 5.4, z - 2.7, X(x + 2.5), 5.9, z + 2.7);
        vis(T, 'darkGlass', X(x - 1.2), 3.4, z + (z < 0 ? 2.39 : -2.43), X(x + 1.2), 4.5, z + (z < 0 ? 2.43 : -2.39), GHOST);
      }
      for (const z of [-15, 14.4]) b.push(T, n === 4 ? 'craneRust' : 'girderGreen', new THREE.CylinderGeometry(3.6, 3.6, 14.4, 24, 1, false, 0, Math.PI), { pos: [X(x + 9.5), SEA_Y - 0.4, z], rot: [0, 0, Math.PI / 2], boxUvScale: 0.3 });
      if (n <= 5) boards.add(groups.barrier, [`GATE ${n}`, n === 4 ? 'REFIT POSTPONED' : 'IN SERVICE'], 1.7, X(x + 9.5), 0.62, -9.06, 0, { bg: n === 4 ? '#5a2420' : '#23483c', fg: '#efe6cc' });
    }
    for (const id of ['winch-a', 'winch-b', 'winch-c']) {
      const w = prop(id);
      vis(T, 'girderDark', w.minX, 0, w.minZ, w.maxX, 0.3, w.maxZ);
      pipeX(T, 'drumSteel', w.minX + 0.5, w.maxX - 0.5, 0.95, w.z, 0.52, { seg: 20 });
      for (const x of [w.minX + 0.35, w.maxX - 0.35]) cyl(T, 'craneRust', x, 0.95, w.z, 0.78, 0.78, 0.16, 24, { rot: [0, 0, Math.PI / 2] });
      vis(T, 'girderGreen', w.maxX - 0.2, 0.3, w.z - 0.4, w.maxX + 0.1, 1.5, w.z + 0.4, { bevel: 0.05 });
    }
    // The stop outside her window, and its board.
    const t = TRAM_BOARD;
    for (const z of [t.z - t.w / 2 + 0.2, t.z + t.w / 2 - 0.2]) bar(T, 'girderDark', [t.x - 0.08, 0, z], [t.x - 0.08, t.y + 0.6, z], 0.1);
    vis(T, 'girderDark', t.x - 0.16, t.y - 1.2, t.z - t.w / 2 - 0.1, t.x - 0.02, t.y + 0.68, t.z + t.w / 2 + 0.1);
    boards.add(groups.barrier, [BOARD_DATE], t.w, t.x, t.y, t.z, Math.PI / 2, { bg: '#0d0f10', fg: '#ffcf6a' });
    boards.add(groups.barrier, ['11  PARK', 'DUE 14.52   LATE'], 2.1, t.x, t.y - 0.86, t.z - 1.1, Math.PI / 2, { bg: '#0d0f10', fg: '#ffcf6a' });
    boards.add(groups.barrier, ['BARRIER', 'END OF THE LINE'], 2.1, t.x, t.y - 0.86, t.z + 1.1, Math.PI / 2, { bg: '#0d0f10', fg: '#ffcf6a' });
  });
  builder(groups.office, (b) => {
    const { vis, bar, cyl } = b;
    const h = o.height;
    vis(T, 'timber', o.minX, 0, o.minZ, o.maxX, 0.02, o.maxZ, FLAT);
    const skin = (x0, y0, z0, x1, y1, z1) => vis(T, 'stucco', x0, y0, z0, x1, y1, z1, WALL);
    skin(o.minX, 0, o.minZ - 0.2, o.maxX, h, o.minZ + 0.1);
    skin(o.maxX - 0.15, 0, o.minZ, o.maxX + 0.1, h, o.maxZ);
    skin(o.minX - 0.1, 0, o.minZ, o.minX + 0.15, win.y0, o.maxZ);
    skin(o.minX - 0.1, win.y1, o.minZ, o.minX + 0.15, h, o.maxZ);
    skin(o.minX - 0.1, win.y0, o.minZ, o.minX + 0.15, win.y1, win.minZ);
    skin(o.minX - 0.1, win.y0, win.maxZ, o.minX + 0.15, win.y1, o.maxZ);
    skin(o.minX, 0, o.maxZ - 0.15, OFFICE_DOOR.minX, h, o.maxZ + 0.1);
    skin(OFFICE_DOOR.maxX, 0, o.maxZ - 0.15, o.maxX, h, o.maxZ + 0.1);
    skin(OFFICE_DOOR.minX, OFFICE_DOOR.height, o.maxZ - 0.15, OFFICE_DOOR.maxX, h, o.maxZ + 0.1);
    vis(T, 'stuccoWhite', o.minX, h, o.minZ, o.maxX, h + 0.1, o.maxZ);
    vis(T, 'slate', o.minX - 0.5, h + 0.1, o.minZ - 0.5, o.maxX + 0.5, h + 0.45, o.maxZ + 0.6);
    for (let z = win.minZ; z <= win.maxZ + 0.01; z += (win.maxZ - win.minZ) / 2) bar(T, 'timberDark', [o.minX, win.y0, z], [o.minX, win.y1, z], 0.09);
    for (const y of [win.y0, win.y1]) bar(T, 'timberDark', [o.minX + 0.05, y, win.minZ], [o.minX + 0.05, y, win.maxZ], 0.12);
    bar(T, 'timberDark', [OFFICE_DOOR.minX, 0, o.maxZ], [OFFICE_DOOR.minX, OFFICE_DOOR.height, o.maxZ], 0.14);
    bar(T, 'timberDark', [OFFICE_DOOR.maxX, 0, o.maxZ], [OFFICE_DOOR.maxX, OFFICE_DOOR.height, o.maxZ], 0.14);
    vis(T, 'girderGreen', OFFICE_DOOR.maxX, 0.03, o.maxZ - 0.1, OFFICE_DOOR.maxX + 0.06, OFFICE_DOOR.height, o.maxZ + 1.75); // it stands open
    boards.add(groups.office, ['BARRIER OFFICE', 'I. MOREAU, ENGINEER'], 1.9, X(372.4), 2.2, o.maxZ + 0.12, 0, { bg: '#23483c', fg: '#efe6cc' });
    const d = prop('desk');
    vis(T, 'timberDark', d.minX, 0.76, d.minZ, d.maxX, 0.84, d.maxZ, { bevel: 0.02 });
    for (const x of [d.minX + 0.35, d.maxX - 0.35]) vis(T, 'timberDark', x - 0.3, 0, d.minZ + 0.05, x + 0.3, 0.76, d.maxZ - 0.08);
    for (let i = 0; i < 12; i++) b.push(T, 'paperWhite', new THREE.BoxGeometry(0.3, 0.006, 0.42), { pos: [d.minX + 0.3 + (i % 6) * 0.72, 0.845 + i * 0.002, d.z - 0.2 + Math.floor(i / 6) * 0.42], rot: [0, (rand() - 0.5) * 0.7, 0], ...FLAT });
    cyl(T, 'brass', d.maxX - 0.5, 1.02, d.z - 0.3, 0.02, 0.1, 0.36, 10);
    cyl(T, 'lampOn', d.maxX - 0.5, 1.26, d.z - 0.3, 0.09, 0.19, 0.17, 14, GHOST);
    cyl(T, 'enamelTin', d.x + 0.3, 0.9, d.z + 0.3, 0.045, 0.04, 0.1, 12);
    const c = prop('cabinet');
    vis(T, 'timberDark', c.minX, 0, c.minZ, c.maxX, 1.5, c.maxZ);
    for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) vis(T, 'timber', c.minX - 0.02, 0.12 + k * 0.34, c.minZ + 0.1 + i * 1.03, c.minX, 0.4 + k * 0.34, c.minZ + 1.03 + i * 1.03, NO_SHADOW);
    for (let i = 0; i < 7; i++) b.cyl(T, 'paperWhite', c.x, 1.56 + (i % 2) * 0.1, c.minZ + 0.4 + i * 0.36, 0.05, 0.05, 0.8, 8, { rot: [0, 0, Math.PI / 2] }); // rolled plans
    vis(T, 'glassPane', o.minX + 0.02, win.y0, win.minZ, o.minX + 0.03, win.y1, win.maxZ, GHOST);
  });
  const sheet = own(officeSheet());
  const paper = new THREE.Mesh(own(new THREE.PlaneGeometry(4.4, 2.2)), own(new THREE.MeshStandardMaterial({ map: sheet, roughness: 0.9 })));
  paper.position.set(X(371.4), 1.95, o.minZ + 0.12);
  paper.layers.set(T);
  paper.receiveShadow = true;
  groups.office.add(paper);

  // --- What repeats --------------------------------------------------------------------------------------------------------
  const scatters = [];
  const scatter = (build, places, options) => {
    const s = createScatter(prefab(kit, mats, build), places, options);
    scatters.push(s);
    root.add(...s.meshes);
    return s;
  };
  for (let v = 0; v < HOUSES.length; v++) scatter(HOUSES[v], Array.from({ length: 14 }, (_, i) => i).filter((i) => (i * 3 + Math.floor(i / 4)) % 4 === v).map((i) => placeAt(X(97.1 + i * 10.02), 0, -14)), { name: `l11-house-${v}`, behind: 180 });
  for (let i = 0; i < SHOPS.length; i++) boards.add(groups.street, [SHOPS[i]], 3.6, X(97.1 + i * 10.02 - 1.6), 3.9, -13.72, 0, { bg: SHOP_BG[i % 4], fg: '#efe0b4', serif: true });
  scatter(lampPost, [...LAMPS].sort((a, c) => a.x - c.x).map((l) => placeAt(l.x, 0, l.z)), { name: 'l11-lamp', behind: 180 });
  scatter(trunk, [...TREES].sort((a, c) => a.x - c.x).map((t, i) => placeAt(t.x, 0, t.z, i * 1.7, 1 + (i % 3) * 0.16)), { name: 'l11-tree', behind: 180 });
  scatter(bench, PROPS.filter((p) => p.id.startsWith('bench')).sort((a, c) => a.x - c.x).map((p) => placeAt(p.x, 0, p.z, Math.PI)), { name: 'l11-bench', behind: 180 });
  const boats = prefab(kit, mats, boat);
  const fleet = new THREE.Group();
  const moored = [[104, 27, 0.05], [131, 26.5, 3.1], [158, 28, 0], [189, 27, 3.2], [216, 29, 0.1], [262, 44, 0.8], [300, -38, 2.4], [330, 62, 0.3], [70, 52, 0.5], [392, 52, 2.8]];
  for (const p of boats) {
    const m = new THREE.InstancedMesh(own(p.geometry), p.material, moored.length);
    moored.forEach(([x, z, yaw], i) => m.setMatrixAt(i, placeAt(X(x), SEA_Y + 0.1, z, yaw)));
    Object.assign(m, { castShadow: false, receiveShadow: p.receiveShadow, frustumCulled: false });
    m.layers.mask = p.layer;
    fleet.add(own(m));
  }
  root.add(fleet);

  // Crowns of the trees: the leaf clusters of level 1, in October.
  const LEAVES = ['#a86e20', '#e29d26', '#f4c43e', '#d96f28', '#6ca83a', '#5da838', '#3b7c2f'].map((c) => new THREE.Color(c));
  const PER_TREE = 26;
  const crown = own(new THREE.InstancedMesh(own(createFoliageClusterGeometry()), kit.materials.foliageCard, TREES.length * PER_TREE));
  const [m4, q, e, v, s] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), new THREE.Vector3()];
  TREES.forEach((t, n) => {
    const green = n % 3 === 0 ? 4 : 0;
    for (let i = 0; i < PER_TREE; i++) {
      const a = rand() * 6.283;
      const r = Math.sqrt(rand()) * 1.9;
      const y = 3.5 + rand() * 2.5 * (1 - r / 3.4) + 0.3;
      m4.compose(v.set(t.x + Math.cos(a) * r, y, t.z + Math.sin(a) * r), q.setFromEuler(e.set(rand() - 0.5, a, rand() - 0.5)), s.setScalar(1.8 + rand() * 1.1));
      crown.setMatrixAt(n * PER_TREE + i, m4);
      crown.setColorAt(n * PER_TREE + i, LEAVES[green + Math.floor(rand() * (green ? 3 : 4))]);
    }
  });
  crown.layers.set(T);
  Object.assign(crown, { name: 'l11-crowns', castShadow: true, receiveShadow: true, frustumCulled: false });
  root.add(crown);

  // Wet grass: tufts of four blades, more of them on High.
  const blade = new THREE.BufferGeometry();
  const pos = [];
  const nrm = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.9;
    const [cx, cz] = [Math.cos(a) * 0.07, Math.sin(a) * 0.07];
    const [wx, wz] = [Math.sin(a * 2.3) * 0.016, Math.cos(a * 2.3) * 0.016];
    pos.push(cx - wx, 0, cz - wz, cx + wx, 0, cz + wz, cx * 1.9, 0.14 + i * 0.022, cz * 1.9);
    for (let k = 0; k < 3; k++) nrm.push(0, 1, 0);
  }
  blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  const TUFTS = 15000;
  const grass = own(new THREE.InstancedMesh(own(blade), own(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, envMapIntensity: 0.3, side: THREE.DoubleSide })), TUFTS));
  const tone = new THREE.Color();
  for (let i = 0; i < TUFTS; i++) {
    let z = -27.6 + rand() * 51;
    if (Math.abs(z) < 2.2) z += z < 0 ? -2.4 : 2.4;
    m4.compose(v.set(X(rand() * 91), 0, z), q.setFromEuler(e.set(0, rand() * 6.3, 0)), s.setScalar(0.75 + rand() * 0.8));
    grass.setMatrixAt(i, m4);
    grass.setColorAt(i, tone.setHSL(0.2 + rand() * 0.07, 0.5, 0.13 + rand() * 0.1));
  }
  grass.layers.set(T);
  Object.assign(grass, { name: 'l11-grass', receiveShadow: true, castShadow: false, frustumCulled: false });
  root.add(grass);

  return {
    fleet, scatters,
    setQuality(low, medium) {
      grass.count = low ? TUFTS * 0.25 : medium ? TUFTS * 0.6 : TUFTS;
      crown.castShadow = !low;
    },
    /** Parts of the way that are out of sight are not drawn. */
    update(x) {
      for (const sc of scatters) sc.update(x);
      const near = (a, c) => x > X(a) - 176 && x < X(c) + 176;
      groups.park.visible = near(-40, 92);
      crown.visible = near(0, 92);
      grass.visible = x < X(92) + 50;
      groups.street.visible = near(92, 232);
      groups.bridge.visible = near(232, 348);
      groups.barrier.visible = near(348, 484);
      groups.office.visible = x > X(366) - 120;
    },
    setWarming(on) {
      for (const sc of scatters) sc.setWarming(on);
      if (on) for (const o2 of [...Object.values(groups), crown, grass]) o2.visible = true;
    },
    dispose() {
      for (const sc of scatters) sc.dispose();
      for (const d of disposables) d.dispose?.();
    },
  };
}
