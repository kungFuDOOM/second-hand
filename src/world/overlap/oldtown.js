/**
 * 2411: Merrow Old Town on 10 October, under a grey lid of cloud. Lanes of crooked houses whose upper floors lean in over
 * wet setts, shop fronts with a lamp behind the glass, washing nobody has taken in, and on every screen the same storm.
 * On the ground it is the same plan as the underways: what looks narrow here is narrow overhead.
 */
import * as THREE from 'three';
import { FLAT, GHOST, NO_SHADOW, T } from '../transit/build.js';
import { CACHES, COVER, CUTS, DOORWAY, GATE, NOTICE, PARAPET, PLATFORM_Y, ROOMS, STAIR, STORM, THEN, X } from './layout.js';

const WALL = { boxUvScale: 0.3 };
const PAINT = ['stucco', 'stuccoRose', 'stuccoBlue', 'brick'];
const CLOTH = ['canvasCream', 'canvasBlue', 'cloth', 'canvasRed', 'canvasCream'];
const SHOPS = [['CHANDLER', 'ROPE, TAR, LAMPS'], ['BAKERY', 'OPEN FROM FIVE'], ['NETS MENDED', 'ASK INSIDE'], ['TEA ROOM', 'UP THE STAIR'], ['CLOCKS', 'AND SPECTACLES'], ['FISH', 'LANDED TODAY']];

/** A house front `w` wide whose face is the plane z = `z`, looking towards -s (s: the side of the lane it stands on). */
function front(b, boards, group, { x, w, z, s, h, kind, seed, y = 0, shop = true }) {
  const { vis, bar } = b;
  const at = (a, c) => [Math.min(z + s * a, z + s * c), Math.max(z + s * a, z + s * c)];
  const put = (mat, x0, y0, a, x1, y1, c, opts) => {
    const [z0, z1] = at(a, c);
    vis(T, mat, X(x + x0), y + y0, z0, X(x + x1), y + y1, z1, opts);
  };
  const wall = PAINT[kind % 4];
  const k = w / 2;
  put(wall, -k, 0, 0, k, 3.25, 0.7, WALL);
  put('paleStone', -k, 0, -0.05, k, 0.5, 0.1, { ...FLAT, ...WALL });
  // The upper floors lean out over the lane, on brackets.
  const lean = 0.55 + (seed % 3) * 0.16;
  put(wall, -k, 3.25, -lean, k, h, 0.7, WALL);
  put('timberDark', -k, 3.1, -lean - 0.05, k, 3.32, 0.1, { ...WALL, castShadow: false });
  for (let i = 0; i <= Math.floor(w / 2.2); i++) {
    const e = -k + 0.15 + (i * (w - 0.3)) / Math.floor(w / 2.2);
    bar(T, 'timberDark', [X(x + e), y + 2.5, z], [X(x + e), y + 3.15, z - s * lean], 0.13, NO_SHADOW);
  }
  for (const e of [-k + 0.1, k - 0.1]) put('timberDark', e - 0.1, 3.3, -lean - 0.03, e + 0.1, h, -lean + 0.05, NO_SHADOW);
  // Ground floor: a shop window with its lamp on, a door.
  if (shop) {
    const d = seed % 2 ? 1 : -1;
    put('timberDark', d * k * 0.1 - w * 0.28, 0.6, -0.1, d * k * 0.1 + w * 0.28, 2.55, 0.02, NO_SHADOW);
    put('windowLit', d * k * 0.1 - w * 0.25, 0.75, -0.13, d * k * 0.1 + w * 0.25, 2.42, -0.08, GHOST);
    for (const e of [-0.12, 0, 0.12]) put('timberDark', d * k * 0.1 + e * w - 0.035, 0.75, -0.17, d * k * 0.1 + e * w + 0.035, 2.42, -0.11, GHOST);
    for (let i = 0; i < 4; i++) put(['brass', 'timber', 'canvasBlue', 'canvasRed'][(i + seed) % 4], d * k * 0.1 - w * 0.22 + i * w * 0.11, 0.75, -0.16, d * k * 0.1 - w * 0.16 + i * w * 0.11, 1.0 + ((i * 5 + seed) % 4) * 0.13, -0.12, GHOST);
    const q = d * (-k + 0.75);
    put('timberDark', q - 0.55, 0, -0.06, q + 0.55, 2.35, 0.02, NO_SHADOW);
    put(seed % 3 ? 'timber' : 'girderGreen', q - 0.45, 0.04, -0.1, q + 0.45, 2.22, -0.04, NO_SHADOW);
    if (seed % 2 === 0) {
      const [z0] = [z - s * 0.72];
      b.push(T, CLOTH[seed % 5], new THREE.BoxGeometry(w * 0.6, 0.05, 1.2), { pos: [X(x + d * k * 0.1), y + 2.72, z0 + s * 0.14], rot: [s * -0.38, 0, 0] });
    } else boards.add(group, SHOPS[seed % SHOPS.length], Math.min(2.8, w * 0.5), X(x + d * k * 0.1), y + 2.82, z - s * 0.16, s > 0 ? Math.PI : 0, { bg: ['#27382f', '#3a2420', '#22303c'][seed % 3], fg: '#ead9a8', accent: '#c79a4a', serif: true });
  }
  // Upper windows: some lit, all of them with shutters.
  for (let f = 0; y + 4.0 + f * 2.5 + 1.5 < y + h; f++) {
    const n = Math.max(1, Math.floor(w / 2.4));
    for (let c = 0; c < n; c++) {
      const e = -k + (w * (c + 0.5)) / n;
      const v = 3.95 + f * 2.5;
      const lit = (seed * 3 + f * 5 + c * 7) % 5 < 2;
      put('timberDark', e - 0.46, v, -lean - 0.06, e + 0.46, v + 1.4, -lean + 0.02, NO_SHADOW);
      put(lit ? 'windowLit' : 'darkGlass', e - 0.38, v + 0.08, -lean - 0.09, e + 0.38, v + 1.32, -lean - 0.04, GHOST);
      put('timberDark', e - 0.03, v + 0.08, -lean - 0.12, e + 0.03, v + 1.32, -lean - 0.06, GHOST);
      for (const o of [-1, 1]) put(seed % 2 ? 'girderGreen' : 'canvasBlue', e + o * 0.68 - 0.2, v, -lean - 0.08, e + o * 0.68 + 0.2, v + 1.4, -lean + 0.01, { ...NO_SHADOW, boxUvScale: 0.6 });
    }
  }
  // Eaves.
  put('slate', -k - 0.05, h, -lean - 0.35, k + 0.05, h + 0.18, 0.8, { boxUvScale: 0.5 });
}

/** One line of washing from wall to wall over the lane at x. */
function washing(b, rand, x, half, y) {
  const { bar } = b;
  const sag = (u) => y - 0.9 * u * (1 - u) * 4 * 0.35;
  let last = [X(x), y, -half];
  for (let i = 1; i <= 8; i++) {
    const u = i / 8;
    const p = [X(x), sag(u), -half + half * 2 * u];
    bar(T, 'wireDark', last, p, 0.02, GHOST);
    last = p;
  }
  for (let z = -half + 1.2, i = Math.floor(rand() * 5); z < half - 1.2; z += 0.9 + rand() * 0.5, i++) {
    const u = (z + half) / (2 * half);
    const [w, h] = [0.5 + rand() * 0.45, 0.6 + rand() * 0.7];
    b.push(T, CLOTH[i % 5], new THREE.PlaneGeometry(w, h, 1, 1), { pos: [X(x), sag(u) - h / 2, z], rot: [0, Math.PI / 2 + (rand() - 0.5) * 0.3, (rand() - 0.5) * 0.08] });
  }
}

export function createOldTown({ builders, groups, boards, rand, pools }) {
  const cacheSpots = [];
  const screens = []; // storm warnings, put up as boards that glow
  const H = [0, 8.4, 8.6, 7.4, 8.8, 8.4, 9.4, 8];

  for (const [i, r] of ROOMS.entries()) {
    const b = builders[i];
    const group = groups[i];
    const { vis, bar, cyl } = b;
    const upper = r.id === 'stairs';
    // Fronts down both sides.
    for (const s of [-1, 1]) {
      let x = upper ? 0 : r.x0 - 0.5;
      let n = i * 5 + (s > 0 ? 2 : 0);
      const end = upper ? STAIR.x0 : r.x1 + 0.5;
      while (x < end - 0.1) {
        const left = end - x;
        const w = left < 9 ? left : 4.4 + ((n * 7) % 4) * 0.8;
        front(b, boards, group, { x: x + w / 2, w, z: s * r.half, s, h: upper ? 5 + (n % 3) * 0.6 : H[i] + ((n * 3) % 4) * 0.45, kind: n * 3 + i, seed: n, y: upper ? PLATFORM_Y : 0 });
        if (!upper) pools.push({ at: [X(x + w / 2), 0, s * (r.half - 1.2)], n: [0, 1, 0], r: [w * 0.5, 1.7], color: '#ffb468', gain: 0.5 });
        x += w;
        n += 1;
      }
    }
    // The lane: setts, a gutter, a kerb of pale stone.
    const cut = upper ? null : i === 1 ? CUTS[1] : null;
    const floor = (a, c) => vis(T, 'setts', X(a), -0.3, -r.half - 0.1, X(c), 0, r.half + 0.1, { castShadow: false, boxUvScale: 0.36 });
    if (!upper) {
      if (cut) {
        floor(r.x0 - 1.2, cut.x0);
        floor(cut.x1, r.x1 + 1);
      } else floor(r.x0 - (i === 2 ? 0 : 1), r.x1 + (i === ROOMS.length - 1 ? 1 : 0));
      for (const s of [-1, 1]) {
        for (const [a, c] of cut ? [[r.x0, cut.x0], [cut.x1, r.x1]] : [[r.x0, r.x1]]) vis(T, 'paleStone', X(a), 0, Math.min(s * (r.half - 0.7), s * (r.half - 0.05)), X(c), 0.045, Math.max(s * (r.half - 0.7), s * (r.half - 0.05)), { ...FLAT, boxUvScale: 0.4 });
      }
    }
    // An arch with a room over it where the lane goes on.
    if (i < ROOMS.length - 1) {
      const wide = Math.max(r.half, ROOMS[i + 1].half) + 0.6;
      const top = 7.4;
      const [a, c] = [X(r.x1), X(r.x1 + 1)];
      const mat = ['brick', 'stuccoRose', 'stucco'][i % 3];
      for (const s of [-1, 1]) vis(T, mat, a, 0, Math.min(s * DOORWAY.half, s * wide), c, top, Math.max(s * DOORWAY.half, s * wide), WALL);
      vis(T, mat, a, DOORWAY.h, -DOORWAY.half, c, top, DOORWAY.half, WALL);
      // Voussoirs on both faces.
      for (const f of [a - 0.06, c - 0.02]) {
        for (const s of [-1, 1]) vis(T, 'paleStone', f, 0, Math.min(s * DOORWAY.half, s * (DOORWAY.half + 0.3)), f + 0.08, DOORWAY.h, Math.max(s * DOORWAY.half, s * (DOORWAY.half + 0.3)), { ...FLAT, ...WALL });
        vis(T, 'paleStone', f, DOORWAY.h, -DOORWAY.half - 0.3, f + 0.08, DOORWAY.h + 0.34, DOORWAY.half + 0.3, { ...FLAT, ...WALL });
      }
      for (const z of [-3.2, 0, 3.2]) {
        if (Math.abs(z) > wide - 0.6) continue;
        vis(T, 'timberDark', a - 0.08, 4.5, z - 0.5, a + 0.02, 5.9, z + 0.5, NO_SHADOW);
        vis(T, (i + z) % 2 ? 'windowLit' : 'darkGlass', a - 0.11, 4.6, z - 0.4, a - 0.06, 5.8, z + 0.4, GHOST);
      }
      vis(T, 'slate', a - 0.3, top, -wide, c + 0.3, top + 0.2, wide, { boxUvScale: 0.5 });
      // A lantern under it.
      bar(T, 'wireDark', [a + 0.5, DOORWAY.h, 0], [a + 0.5, DOORWAY.h - 0.25, 0], 0.03, GHOST);
      vis(T, 'lanternGlow', a + 0.38, DOORWAY.h - 0.52, -0.12, a + 0.62, DOORWAY.h - 0.25, 0.12, GHOST);
    } else vis(T, 'brick', X(r.x1 - 0.1), 0, -r.half, X(r.x1 + 1), 8, r.half, WALL);
    if (!upper) for (let x = r.x0 + 4 + rand() * 3; x < r.x1 - 2; x += 8 + rand() * 5) washing(b, rand, x, r.half - 0.6, 5.6 + rand() * 1.2);
    // Lamps on brackets, barrels and pots against the walls.
    for (let x = r.x0 + 7; x < r.x1 - 2; x += 15) {
      if (upper) break;
      const s = (x + i) % 2 ? 1 : -1;
      bar(T, 'girderDark', [X(x), 2.9, s * r.half], [X(x), 3.05, s * (r.half - 0.9)], 0.05, NO_SHADOW);
      vis(T, 'lanternGlow', X(x - 0.12), 2.62, s * (r.half - 0.9) - 0.12, X(x + 0.12), 2.96, s * (r.half - 0.9) + 0.12, GHOST);
      cyl(T, 'timber', X(x + 1.6), 0.45, -s * (r.half - 0.42), 0.26, 0.26, 0.9, 12);
      for (let k = 0; k < 3; k++) cyl(T, 'roofTile', X(x - 1.8 + k * 0.5), 0.17, -s * (r.half - 0.34), 0.17, 0.12, 0.34, 9, NO_SHADOW);
    }
    if (!upper) {
      const s = i % 2 ? 1 : -1;
      const x = r.x0 + Math.min(9, (r.x1 - r.x0) * 0.4);
      screens.push([group, 1.9, X(x), 1.65, s * (r.half - 0.2), s > 0 ? Math.PI : 0]);
    }
  }

  // --- The terrace over the first lane, and the gallery that runs on from it ---------------------------------------------------
  {
    const b = builders[0];
    const { vis, bar } = b;
    const [cut] = CUTS;
    vis(T, 'stucco', X(-0.9), 0, -6.8, X(0), 13, 6.8, WALL);
    vis(T, 'paleStone', X(0), -0.6, -6, X(cut.x0), PLATFORM_Y, 6, { boxUvScale: 0.34 });
    // Old boards on beams: this is the floor that is only here.
    for (let z = -5.9, n = 0; z < 5.8; z += 0.42, n++) vis(T, n % 3 ? 'timber' : 'timberDark', X(cut.x0), PLATFORM_Y - 0.09, z, X(cut.split - cut.strip - (n % 4) * 0.03), PLATFORM_Y, z + 0.39, { boxUvScale: 0.7 });
    for (const z of [-4.5, 0, 4.5]) {
      vis(T, 'timberDark', X(cut.x0), PLATFORM_Y - 0.35, z - 0.12, X(cut.split - cut.strip - 0.1), PLATFORM_Y - 0.09, z + 0.12, WALL);
      bar(T, 'timberDark', [X(cut.x0), 3.2, z], [X(cut.split - 1.2), PLATFORM_Y - 0.3, z], 0.2);
    }
    vis(T, 'darkGlass', X(cut.x0), -0.6, -6, X(cut.x1), 0.3, 6, FLAT);
    vis(T, 'paleStone', X(cut.x1), -0.6, -6, X(STAIR.x0), PLATFORM_Y, 6, { boxUvScale: 0.34 });
    const rise = PLATFORM_Y / STAIR.steps;
    const run = (STAIR.x1 - STAIR.x0) / STAIR.steps;
    for (let i = 0; i < STAIR.steps - 1; i++) {
      const y = PLATFORM_Y - (i + 1) * rise;
      vis(T, 'paleStone', X(STAIR.x0 + i * run), Math.max(-0.6, y - 0.9), -STAIR.half, X(STAIR.x0 + (i + 1) * run + 0.02), y, STAIR.half, { boxUvScale: 0.5, castShadow: false });
    }
    for (const s of [-1, 1]) {
      const [z0, z1] = [Math.min(s * STAIR.half, s * 6.8), Math.max(s * STAIR.half, s * 6.8)];
      vis(T, s > 0 ? 'stuccoRose' : 'brick', X(STAIR.x0), -0.6, z0, X(STAIR.x1), PLATFORM_Y + 1.1, z1, WALL);
      vis(T, 'paleStone', X(STAIR.x0 - 0.1), PLATFORM_Y + 1.1, z0 - 0.08, X(STAIR.x1), PLATFORM_Y + 1.2, z1 + 0.08, { ...FLAT, ...WALL });
      for (let x = STAIR.x0 + 1; x < STAIR.x1; x += 2.2) cylPot(b, X(x), PLATFORM_Y + 1.2, s * (STAIR.half + 0.5));
    }
    vis(T, 'paleStone', X(-0.5), -0.6, -6.8, X(STAIR.x1 + 1), -0.3, 6.8, FLAT);
    washing(b, rand, 3.5, 5.4, PLATFORM_Y + 4.2);
    washing(b, rand, 11, 5.4, PLATFORM_Y + 3.9);
    washing(b, rand, 24, 3.2, PLATFORM_Y + 3);
    screens.push([groups[0], 2, X(6.2), PLATFORM_Y + 1.7, 5.78, Math.PI]);
  }

  // --- The cut in the lane: a canal, and the near half of the bridge over it ------------------------------------------------------
  {
    const b = builders[1];
    const { vis, bar } = b;
    const cut = CUTS[1];
    vis(T, 'paleStone', X(cut.x0 - 0.3), cut.bottom, -5.5, X(cut.x0), 0, 5.5, WALL);
    vis(T, 'paleStone', X(cut.x1), cut.bottom, -5.5, X(cut.x1 + 0.3), 0, 5.5, WALL);
    vis(T, 'darkGlass', X(cut.x0), cut.bottom, -5.5, X(cut.x1), -0.9, 5.5, FLAT);
    for (let z = -5.4, n = 0; z < 5.3; z += 0.42, n++) vis(T, n % 3 ? 'timber' : 'timberDark', X(cut.x0), -0.1, z, X(cut.split - cut.strip - (n % 4) * 0.03), 0, z + 0.39, { boxUvScale: 0.7 });
    for (const z of [-4, 0, 4]) {
      vis(T, 'timberDark', X(cut.x0), -0.34, z - 0.14, X(cut.split - cut.strip - 0.1), -0.1, z + 0.14, WALL);
      bar(T, 'timberDark', [X(cut.split - 1), -0.3, z], [X(cut.split - 1), cut.bottom, z], 0.22);
    }
    boards.add(groups[1], NOTICE.text, 0.92, NOTICE.x, NOTICE.y, NOTICE.z, 0, { bg: '#e9e2cc', fg: '#22262a', accent: '#22262a', serif: true });
  }

  // --- Cover: carts, stalls, barrels ------------------------------------------------------------------------------------------------
  for (const c of COVER) {
    const i = ROOMS.findIndex((r) => c.x < r.x1 + 0.5);
    const { vis, cyl, bar } = builders[i];
    const [x0, x1, z0, z1] = [c.x - c.w / 2, c.x + c.w / 2, c.z - c.d / 2, c.z + c.d / 2];
    const long = c.d > c.w;
    if (c.kind === 'pump') {
      // A wellhouse of brick, with a pump of its own.
      vis(T, 'brick', X(x0), 0, z0, X(x1), c.h - 0.3, z1, WALL);
      vis(T, 'paleStone', X(x0 - 0.08), c.h - 0.3, z0 - 0.08, X(x1 + 0.08), c.h, z1 + 0.08, WALL);
      vis(T, 'timberDark', X(x0 - 0.04), 0, c.z - 0.6, X(x0 + 0.02), 2.1, c.z + 0.6, NO_SHADOW);
      vis(T, 'windowLit', X(x0 - 0.06), 1.3, c.z - 0.35, X(x0), 1.9, c.z + 0.35, GHOST);
      b2pump(builders[i], X(x1 + 0.02), c.z);
    } else if (c.kind === 'cart') {
      vis(T, 'timber', X(x0), 0.5, z0, X(x1), c.h, z1, { boxUvScale: 0.6 });
      vis(T, 'canvasCream', X(x0 + 0.1), c.h - 0.06, z0 + 0.1, X(x1 - 0.1), c.h + 0.05, z1 - 0.1, NO_SHADOW);
      for (const e of [-1, 1]) for (const f of [-1, 1]) {
        const [cx, cz] = long ? [c.x + e * c.w * 0.5, c.z + f * c.d * 0.3] : [c.x + e * c.w * 0.3, c.z + f * c.d * 0.5];
        cyl(T, 'timberDark', X(cx), 0.42, cz, 0.42, 0.42, 0.09, 16, { rot: long ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0] });
      }
    } else if (c.kind === 'barrels') {
      vis(T, 'timberDark', X(x0), 0, z0, X(x1), 0.2, z1, WALL);
      const n = Math.max(2, Math.round((long ? c.d : c.w) / 0.75));
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n;
        const [cx, cz] = long ? [c.x, z0 + u * c.d] : [x0 + u * c.w, c.z];
        cyl(T, k % 2 ? 'timber' : 'timberDark', X(cx), 0.66, cz, 0.38, 0.38, 0.94, 14);
        for (const y of [0.4, 0.95]) cyl(T, 'girderDark', X(cx), y, cz, 0.4, 0.4, 0.05, 14, NO_SHADOW);
      }
    } else if (c.kind === 'stall') {
      vis(T, 'timber', X(x0), 0, z0, X(x1), c.h - 0.1, z1, { boxUvScale: 0.6 });
      vis(T, 'timberDark', X(x0 - 0.06), c.h - 0.1, z0 - 0.06, X(x1 + 0.06), c.h, z1 + 0.06, NO_SHADOW);
      for (const [ex, ez] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) bar(T, 'timberDark', [X(ex), c.h, ez], [X(ex), 2.35, ez], 0.06, NO_SHADOW);
      vis(T, c.x % 2 ? 'canvasRed' : 'canvasBlue', X(x0 - 0.3), 2.35, z0 - 0.3, X(x1 + 0.3), 2.42, z1 + 0.3);
      for (let k = 0; k < 5; k++) {
        const u = (k + 0.5) / 5;
        const [cx, cz] = long ? [c.x, z0 + u * c.d] : [x0 + u * c.w, c.z];
        vis(T, ['leafGold', 'leafRust', 'leafOlive', 'canvasCream', 'brass'][k], X(cx - 0.2), c.h, cz - 0.2, X(cx + 0.2), c.h + 0.16, cz + 0.2, NO_SHADOW);
      }
    } else {
      const n = long ? Math.round(c.d / 1.05) : Math.round(c.w / 1.05);
      for (let k = 0; k < n; k++) {
        const [a, d] = [k / n, (k + 1) / n];
        const q = long ? [x0, x1, z0 + a * c.d, z0 + d * c.d] : [x0 + a * c.w, x0 + d * c.w, z0, z1];
        vis(T, k % 2 ? 'timber' : 'timberDark', X(q[0] + 0.02), 0, q[2] + 0.02, X(q[1] - 0.02), c.h - (k % 2) * 0.05, q[3] - 0.02, { bevel: 0.02, boxUvScale: 0.7 });
      }
    }
  }
  {
    const p = PARAPET;
    const { vis } = builders[6];
    vis(T, 'brick', X(p.x0), 0, p.z0, X(p.x1), p.h - 0.12, p.z1, WALL);
    vis(T, 'paleStone', X(p.x0 - 0.06), p.h - 0.12, p.z0 - 0.06, X(p.x1 + 0.06), p.h, p.z1 + 0.06, WALL);
  }
  {
    // The survey office keeps its instruments where the store will be.
    const { vis } = builders[3];
    vis(T, 'timber', X(147.4), 0, -5.5, X(149.6), 2.3, -5.3, WALL);
    for (const e of [147.4, 149.5]) vis(T, 'timberDark', X(e), 0, -5.5, X(e + 0.1), 2.3, -5.05, NO_SHADOW);
    for (const y of [0, 0.85, 2.2]) vis(T, 'timberDark', X(147.4), y, -5.5, X(149.6), y + 0.1, -5.05, NO_SHADOW);
    vis(T, 'lanternGlow', X(147.6), 2.14, -5.2, X(149.4), 2.19, -5.12, GHOST);
    boards.add(groups[3], ['HARBOUR SURVEY', 'LEVELS AND SOUNDINGS'], 2.6, X(148.5), 2.75, -5.3, 0, { bg: '#27382f', fg: '#ead9a8', accent: '#c79a4a', serif: true });
    const g = builders[7].vis;
    for (const s of [-1, 1]) g(T, 'paleStone', X(GATE.x - 0.4), 0, Math.min(s * (GATE.half - 0.7), s * GATE.half), X(GATE.x + 0.9), GATE.h + 0.6, Math.max(s * (GATE.half - 0.7), s * GATE.half), WALL);
    g(T, 'paleStone', X(GATE.x - 0.4), GATE.h, -GATE.half, X(GATE.x + 0.9), GATE.h + 0.7, GATE.half, WALL);
  }
  for (const c of CACHES) {
    if (c.timeline !== THEN) continue;
    const i = ROOMS.findIndex((r) => c.x < X(r.x1 + 0.5));
    const s = Math.sign(c.z);
    builders[i].vis(T, 'timber', c.x - 0.55, 0, c.z - 0.28 + s * 0.3, c.x + 0.55, 1.5, c.z + 0.28 + s * 0.3, { bevel: 0.03, boxUvScale: 0.6 });
    cacheSpots.push({ id: c.id, layer: T, group: groups[i], at: [c.x, 1.56, c.z + s * 0.1] });
  }
  return { cacheSpots, screens };
}

function cylPot(b, x, y, z) {
  b.cyl(T, 'roofTile', x, y + 0.17, z, 0.2, 0.14, 0.34, 9, NO_SHADOW);
  for (let k = 0; k < 4; k++) b.vis(T, ['leafGold', 'leafRust', 'leafOlive'][k % 3], x - 0.16 + k * 0.07, y + 0.3, z - 0.1 + (k % 2) * 0.1, x - 0.02 + k * 0.07, y + 0.52 + (k % 3) * 0.07, z + 0.06 + (k % 2) * 0.1, NO_SHADOW);
}
function b2pump(b, x, z) {
  b.cyl(T, 'girderDark', x + 0.22, 0.7, z, 0.1, 0.13, 1.4, 10);
  b.bar(T, 'girderDark', [x + 0.22, 1.3, z], [x + 0.6, 0.9, z + 0.1], 0.06, NO_SHADOW);
}

/** A house that stands out into the lane: three sides and a roof. Drawn in 2411 always, in 2650 while it is there. */
export function standingHouse(b, h, n) {
  const { vis, bar } = b;
  const wall = PAINT[(n + 1) % 4];
  const s = h.z0 > -1 ? -1 : 1; // the side its door looks to
  const face = s < 0 ? h.z0 : h.z1;
  vis(T, wall, X(h.x0), 0, h.z0, X(h.x1), h.h, h.z1, WALL);
  vis(T, 'paleStone', X(h.x0 - 0.06), 0, h.z0 - 0.06, X(h.x1 + 0.06), 0.6, h.z1 + 0.06, WALL);
  vis(T, 'timberDark', X(h.x0 - 0.05), 2.9, h.z0 - 0.05, X(h.x1 + 0.05), 3.1, h.z1 + 0.05, NO_SHADOW);
  vis(T, 'slate', X(h.x0 - 0.35), h.h, h.z0 - 0.35, X(h.x1 + 0.35), h.h + 0.2, h.z1 + 0.35, { boxUvScale: 0.5 });
  vis(T, 'timberDark', X(h.x0 + 1), 0, Math.min(face, face + s * 0.08), X(h.x0 + 2.1), 2.3, Math.max(face, face + s * 0.08), NO_SHADOW);
  vis(T, 'girderGreen', X(h.x0 + 1.1), 0.05, Math.min(face, face + s * 0.12), X(h.x0 + 2.0), 2.2, Math.max(face, face + s * 0.12), NO_SHADOW);
  for (const [x, y] of [[3.0, 0.9], [1.0, 3.5], [3.6, 3.5]]) {
    vis(T, 'timberDark', X(h.x0 + x), y, Math.min(face, face + s * 0.08), X(h.x0 + x + 1.5), y + 1.5, Math.max(face, face + s * 0.08), NO_SHADOW);
    vis(T, 'windowLit', X(h.x0 + x + 0.1), y + 0.1, Math.min(face, face + s * 0.11), X(h.x0 + x + 1.4), y + 1.4, Math.max(face, face + s * 0.11), GHOST);
    vis(T, 'timberDark', X(h.x0 + x + 0.71), y + 0.1, Math.min(face, face + s * 0.14), X(h.x0 + x + 0.79), y + 1.4, Math.max(face, face + s * 0.14), GHOST);
  }
  const mid = (h.z0 + h.z1) / 2;
  for (const x of [h.x0 - 0.08, h.x1]) for (const y of [1.0, 3.5]) {
    vis(T, 'timberDark', X(x), y, mid - 0.7, X(x + 0.08), y + 1.4, mid + 0.7, NO_SHADOW);
    vis(T, 'windowLit', X(x - 0.02), y + 0.1, mid - 0.6, X(x + 0.1), y + 1.3, mid + 0.6, GHOST);
  }
  for (const e of [h.x0 + 0.1, h.x1 - 0.1]) bar(T, 'timberDark', [X(e), 0, face + s * 0.03], [X(e), h.h, face + s * 0.03], 0.18, NO_SHADOW);
}
