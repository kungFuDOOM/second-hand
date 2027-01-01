/**
 * 2650: the command post, the gantry over the Dig, the LONGCASE workshop, the rig stores, the head of the Dig and the
 * pilot's room. Poured concrete and painted steel, tidy where the company works and worn where LONGCASE did. Also the
 * corner of the Commons the opening recording was shot in, 140 m south of everything, where nobody can walk.
 */
import { FLAT, GHOST, N, NO_SHADOW } from '../transit/build.js';
import { CACHES, DATE, NOW, ORIGIN_X, PIT_Y, ROOMS } from './layout.js';

const X = (x) => ORIGIN_X + x;
const BIG = { boxUvScale: 0.22 };
const LOOK = Object.freeze({ dark: { bg: '#10161a', fg: '#dfe6e6', accent: '#ff9a4a' }, yellow: { bg: '#d9a021', fg: '#15130d', stripes: '#15130d' }, old: { bg: '#2a3a34', fg: '#e6dcc0', accent: '#c9a050' } });
export const ROOM_SIGNS = Object.freeze([
  ['4TH CONTAINMENT COMPANY', `COMMAND POST / ${DATE.now}`], ['DIG NINE', 'GANTRY CLOSED. WALKWAY CUT'], ['LONGCASE', 'TETHER WORKSHOP'], ['NO WAY THROUGH', 'DOOR SEALED 2594'],
  ['RIG STORES', 'SIGN FOR EVERYTHING'], ['HEAD OF THE DIG', 'HARD HATS'], ['TRANSIT PILOT', 'O. GARRICK'], ['YOUR PATIENCE', 'KEEPS THE ARC STANDING'],
]);

/** A tether rig on its stand: forearm frame, cable, one dial. `r` is a spot of RIGS; the thing itself lies beyond it. */
export function buildRig({ vis, cyl, pipeX }, r) {
  const [x, y, z] = { shelf: [r.x, 1.32, r.z + 1.35], mezzanine: [r.x, r.y + 1.02, r.z - 1.25], bench: [r.x + 1.5, 1.02, r.z] }[r.id];
  for (const s of [-0.09, 0.09]) vis(N, 'legSteel', x - 0.24, y - 0.05, z + s - 0.018, x + 0.24, y + 0.07, z + s + 0.018, { bevel: 0.01 });
  for (const e of [-0.2, 0, 0.2]) vis(N, 'rigRed', x + e - 0.025, y - 0.07, z - 0.12, x + e + 0.025, y + 0.1, z + 0.12, { bevel: 0.01 });
  cyl(N, 'brass', x + 0.02, y + 0.13, z, 0.065, 0.065, 0.05, 16);
  pipeX(N, 'rubber', x - 0.34, x + 0.3, y + 0.03, z + 0.15, 0.022);
  vis(N, 'goldGlow', x - 0.16, y + 0.1, z - 0.02, x - 0.12, y + 0.13, z + 0.02, GHOST);
}

const SKINS = Object.freeze({
  deck: ['commons', { castShadow: false, boxUvScale: 0.2 }], wall: ['blockWall', { ...BIG, castShadow: false }], steel: ['legSteel', { boxUvScale: 0.5 }],
  stair: ['legSteel', { boxUvScale: 0.5 }], timber: ['timberDark', { bevel: 0.02, boxUvScale: 0.6 }],
});

export function dressNow({ b, group, boards, screens, solids, rand }) {
  const { vis, cyl, bar, pipeX, pipeZ } = b;
  const pools = [];
  const cones = [];
  const sign = (i, w, x, y, z, yaw, style = LOOK.dark) => boards.add(group, ROOM_SIGNS[i], w, X(x), y, z, yaw, style);
  const pool = (x, z, r, color, gain, y = 0) => pools.push({ at: [X(x), y, z], n: [0, 1, 0], r: Array.isArray(r) ? r : [r, r], color, gain });

  // --- Every solid, in what it is made of ---------------------------------------------------------------------------
  for (const s of solids) {
    if (s.timeline !== NOW) continue;
    const [x0, y0, z0, x1, y1, z1] = [s.minX, s.minY, s.minZ, s.maxX, s.maxY, s.maxZ];
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const skin = SKINS[s.mat];
    if (skin) vis(N, skin[0], x0, y0, z0, x1, y1, z1, skin[1]);
    else if (s.mat === 'grate') {
      vis(N, 'grate', x0, y1 - 0.04, z0, x1, y1, z1, { boxUvScale: 0.7 });
      for (const z of [z0, z1 - 0.18]) vis(N, 'legSteel', x0, y0 - 0.2, z, x1, y1 - 0.01, z + 0.18, { boxUvScale: 0.5 });
      for (let x = x0; x < x1 - 0.1; x += 2.4) vis(N, 'legSteel', x, y0 - 0.08, z0, x + 0.16, y1 - 0.05, z1, { boxUvScale: 0.5 });
    } else if (s.mat === 'rail') {
      const alongX = x1 - x0 > z1 - z0;
      for (const h of [0.55, 1.08]) {
        if (alongX) pipeX(N, 'legSteel', x0, x1, y0 + h, cz, 0.032);
        else pipeZ(N, 'legSteel', z0, z1, cx, y0 + h, 0.032);
      }
      const len = alongX ? x1 - x0 : z1 - z0;
      const n = Math.max(1, Math.round(len / 1.6));
      for (let i = 0; i <= n; i++) cyl(N, 'legSteel', alongX ? x0 + (len * i) / n : cx, y0 + 0.54, alongX ? cz : z0 + (len * i) / n, 0.028, 0.028, 1.08, 6);
      vis(N, 'safetyYellow', x0, y0, z0, x1, y0 + 0.1, z1, FLAT);
    } else if (s.mat === 'bench') {
      vis(N, 'timber', x0 - 0.05, y1 - 0.1, z0 - 0.05, x1 + 0.05, y1, z1 + 0.05, { bevel: 0.02, boxUvScale: 0.7 });
      vis(N, 'trayPaint', x0 + 0.1, 0, z0 + 0.1, x1 - 0.1, y1 - 0.1, z1 - 0.1, { bevel: 0.03, boxUvScale: 0.6 });
      for (let i = 0; i < 4; i++) vis(N, 'legSteel', x0 + 0.24 + i * 0.68, 0.18, z0 + 0.06, x0 + 0.8 + i * 0.68, 0.86, z1 - 0.06, { bevel: 0.02, castShadow: false });
      for (let i = 0; i < 5; i++) {
        const x = x0 + 0.3 + rand() * (x1 - x0 - 0.7);
        const z = z0 + 0.2 + rand() * (z1 - z0 - 0.5);
        vis(N, ['rigRed', 'legSteel', 'brass', 'rubber', 'canvasBlue'][i], x, y1, z, x + 0.12 + rand() * 0.3, y1 + 0.05 + rand() * 0.16, z + 0.1 + rand() * 0.16, { bevel: 0.01 });
      }
      cyl(N, 'legSteel', x1 - 0.3, y1 + 0.14, z0 + 0.3, 0.1, 0.13, 0.28, 10); // a vice
    } else if (s.mat === 'crate') {
      vis(N, 'corrugated', x0 + 0.04, y0, z0 + 0.04, x1 - 0.04, y1 - 0.05, z1 - 0.04, { boxUvScale: 0.7 });
      vis(N, 'legSteel', x0, y1 - 0.1, z0, x1, y1, z1, { bevel: 0.02, boxUvScale: 0.5 });
      vis(N, 'legSteel', x0, y0, z0, x1, y0 + 0.12, z1, { bevel: 0.02, boxUvScale: 0.5 });
      for (const x of [x0, cx - 0.05, x1 - 0.1]) vis(N, 'legSteel', x, y0, z0, x + 0.1, y1, z1, { boxUvScale: 0.5 });
      if (x1 - x0 > 2) vis(N, 'safetyYellow', x0 + 0.4, y0 + 0.42, z0 - 0.005, x0 + 1.1, y0 + 0.7, z1 + 0.005, FLAT);
    } else if (s.mat === 'shelf') {
      for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 4) vis(N, 'legSteel', Math.min(x, x1 - 0.1), 0, z0, Math.min(x, x1 - 0.1) + 0.1, y1, z1, { boxUvScale: 0.5 });
      for (const y of [0.12, 1.18, 2.3]) {
        vis(N, 'trayPaint', x0, y, z0, x1, y + 0.07, z1, { boxUvScale: 0.6 });
        for (let x = x0 + 0.2; x < x1 - 1; x += 1 + rand() * 0.9) {
          if (y > 1 && y < 2 && Math.abs(x + 0.3 - X(156)) < 1.1) continue; // the rig lies there
          vis(N, ['corrugated', 'trayPaint', 'timber', 'rigRed'][Math.floor(rand() * 4)], x, y + 0.07, z0 + 0.15, x + 0.5 + rand() * 0.35, y + 0.35 + rand() * 0.45, z1 - 0.2, { bevel: 0.02, boxUvScale: 0.7 });
        }
      }
    } else if (s.mat === 'barred') {
      vis(N, 'trayPaint', x0, y0, z0, x1, y1, z1, { bevel: 0.03, boxUvScale: 0.5 });
      for (const [a, c] of [[0.5, 2.5], [2.5, 0.5]]) for (const x of [x0 - 0.06, x1 + 0.06]) bar(N, 'safetyYellow', [x, a, z0 + 0.1], [x, c, z1 - 0.1], [0.24, 0.06], {});
    } else if (s.mat === 'desk') {
      vis(N, 'hullDark', x0 + 0.06, y0, z0 + 0.06, x1 - 0.06, y1 - 0.08, z1 - 0.06, { bevel: 0.03, boxUvScale: 0.6 });
      vis(N, 'legSteel', x0, y1 - 0.08, z0, x1, y1, z1, { bevel: 0.02, boxUvScale: 0.5 });
      vis(N, 'coldTube', x0 + 0.1, 0.06, z0 + 0.03, x1 - 0.1, 0.09, z0 + 0.06, GHOST);
    }
  }

  // --- Ceilings, skirtings, trays, lamps -----------------------------------------------------------------------------
  for (const r of Object.values(ROOMS)) {
    const open = r.id === 'gallery';
    vis(N, 'blockDark', r.minX, r.h, r.minZ - 0.5, r.maxX + 0.5, r.h + 0.3, r.maxZ + 0.5, { ...FLAT, ...BIG });
    for (let x = r.minX + 3; x < r.maxX - 1; x += open ? 8 : 5) vis(N, 'hullDark', x, r.h - 0.34, r.minZ, x + 0.3, r.h, r.maxZ, { ...FLAT, boxUvScale: 0.4 });
    if (open) continue;
    for (const s of [-1, 1]) {
      const z = s * r.maxZ;
      const [a, c] = s < 0 ? [z, z + 0.07] : [z - 0.07, z];
      if (r.id === 'standoff' && s < 0) {
        vis(N, 'blockDark', r.minX + 0.5, 0, a, X(198), 0.9, c, { ...FLAT, ...BIG });
        vis(N, 'blockDark', X(201), 0, a, r.maxX, 0.9, c, { ...FLAT, ...BIG });
      } else vis(N, 'blockDark', r.minX + 0.5, 0, a, r.maxX, 0.9, c, { ...FLAT, ...BIG });
      for (const [i, y] of [r.h - 0.75, r.h - 1.0].entries()) pipeX(N, i ? 'rust' : 'pipeDark', r.minX + 0.6, r.maxX - 0.1, y, z - s * 0.22, 0.07 + i * 0.03, NO_SHADOW);
    }
  }
  const tube = (x, y, z, len = 2.4) => {
    vis(N, 'hullDark', X(x) - len / 2, y, z - 0.14, X(x) + len / 2, y + 0.1, z + 0.14, { castShadow: false });
    vis(N, 'coldTube', X(x) - len / 2 + 0.08, y - 0.03, z - 0.06, X(x) + len / 2 - 0.08, y, z + 0.06, GHOST);
  };
  const sodium = (x, y, z) => {
    cyl(N, 'hullDark', X(x), y + 0.16, z, 0.16, 0.34, 0.3, 14, NO_SHADOW);
    cyl(N, 'sodiumLamp', X(x), y, z, 0.24, 0.24, 0.05, 14, GHOST);
    pool(x, z, [4.2, 4.2], '#ff9a3c', 1.1);
    for (const face of [[1, 0], [0, 1]]) cones.push({ top: [X(x), y, z], bottom: [X(x), 0.05, z], width: 0.5, spread: 6, color: '#ff9a3c', gain: 0.05, across: face });
  };
  for (const x of [6, 14, 22, 30, 38]) for (const z of [-5.5, 5.5]) {
    tube(x, 4.16, z);
    pool(x, z, [3.6, 2.8], '#9ad4ff', 0.5);
  }

  // --- Command post: the wall of screens, Brandt's desk, the window, his own desk and lamp --------------------------------
  const cells = ['feed', 'map', 'roster', 'feed', 'feed', 'map', 'roster', 'feed', 'feed', 'map', 'feed', 'roster', 'map', 'feed', 'roster'];
  for (let i = 0; i < 15; i++) {
    const [x, y] = [X(11.4 + (i % 5) * 2.44), 1.24 + Math.floor(i / 5) * 1.34];
    vis(N, 'hullDark', x - 1.19, y - 0.65, -10.98, x + 1.19, y + 0.65, -10.84, { castShadow: false, bevel: 0.02 });
    screens.push({ cell: cells[i], x, y, z: -10.82, w: 2.24, yaw: 0 });
  }
  for (const [x, cell] of [[11.8, 'map'], [13, 'trace'], [14.2, 'roster'], [20, 'roster'], [22, 'map']]) {
    vis(N, 'hullDark', X(x) - 0.42, 1.06, -1.72, X(x) + 0.42, 1.58, -1.66, { bevel: 0.01 });
    screens.push({ cell, x: X(x), y: 1.32, z: -1.735, w: 0.78, yaw: Math.PI });
    vis(N, 'rubber', X(x) - 0.26, 1.05, -2.08, X(x) + 0.26, 1.08, -1.9, {});
    cyl(N, 'legSteel', X(x), 0.25, -3.9 + (x === 13 ? 0.9 : 0), 0.22, 0.26, 0.5, 12);
  }
  screens.push({ cell: 'map', x: X(29.5), y: 0.97, z: 4.4, w: 3.4, yaw: 0, tilt: -Math.PI / 2 });
  // Order 7, on a stand of its own, its face to the room.
  vis(N, 'hullDark', X(35.55), 1.3, -9.1, X(35.72), 2.3, -7.1, { bevel: 0.02 });
  screens.push({ cell: 'list', x: X(35.53), y: 1.8, z: -8.1, w: 1.72, yaw: -Math.PI / 2 });
  // The window: the tier outside, rows of lit panes a long way off behind dark glass.
  vis(N, 'hullDark', X(14), 0.85, 10.86, X(28), 0.98, 11, {});
  vis(N, 'hullDark', X(14), 3.3, 10.86, X(28), 3.42, 11, {});
  for (let x = 14; x <= 28; x += 2.8) vis(N, 'hullDark', X(x) - 0.06, 0.9, 10.88, X(x) + 0.06, 3.4, 11, {});
  vis(N, 'darkGlass', X(14), 0.98, 10.95, X(28), 3.3, 10.99, GHOST);
  for (let i = 0; i < 74; i++) {
    const [x, y] = [14.2 + rand() * 13.5, 1.05 + Math.floor(rand() * 12) * 0.18];
    vis(N, i % 5 ? 'warmHall' : 'coldTube', X(x), y, 10.93, X(x + 0.07 + rand() * 0.05), y + 0.05, 10.945, GHOST);
  }
  cyl(N, 'brass', X(6.2), 0.88, 4.9, 0.1, 0.12, 0.05, 14);
  bar(N, 'brass', [X(6.2), 0.9, 4.9], [X(6.2), 1.34, 4.76], 0.025, {});
  cyl(N, 'brass', X(6.2), 1.36, 4.7, 0.05, 0.15, 0.16, 14, {});
  cyl(N, 'goldGlow', X(6.2), 1.27, 4.7, 0.1, 0.1, 0.02, 12, GHOST);
  vis(N, 'canvasCream', X(5.5), 0.85, 4.9, X(5.9), 0.9, 5.4, {});
  vis(N, 'timber', X(6), 0, 6.2, X(6.6), 0.48, 6.8, { bevel: 0.03 });
  sign(0, 5, 22.6, 3.9, -10.9, 0);
  sign(7, 4, 0.05, 3.2, 0, Math.PI / 2);

  // --- The Dig: shaft walls down into the dark, ribs, work lamps at the bottom, the walkway cut off short -------------------
  for (const z of [-30.5, 30]) vis(N, 'blockWall', X(45), PIT_Y, z, X(95.5), 12, z + 0.5, { ...FLAT, ...BIG });
  for (const x of [45, 95]) vis(N, 'blockWall', X(x), PIT_Y, -30, X(x + 0.5), 0, 30, { ...FLAT, ...BIG });
  vis(N, 'soil', X(45), PIT_Y - 0.4, -30, X(95.5), PIT_Y, 30, { ...FLAT, ...BIG });
  for (let x = 49; x < 95; x += 7.5) for (const z of [-29.9, 29.4]) {
    vis(N, 'legSteel', X(x), PIT_Y, z, X(x + 0.5), 12, z + 0.5, { ...FLAT, boxUvScale: 0.4 });
    for (const y of [-14, -7, 0.4, 7]) vis(N, 'coldTube', X(x + 2.4), y, z > 0 ? 29.9 : -30, X(x + 4.4), y + 0.12, z > 0 ? 30 : -29.9, GHOST);
  }
  for (const y of [-15, -9, -3.6, 5]) for (const z of [-29.7, 29.2]) vis(N, 'hullDark', X(45), y, z, X(95), y + 0.5, z + 0.5, { ...FLAT, boxUvScale: 0.4 });
  for (const [x, z] of [[54, -18], [68, -12], [82, -20], [60, 16], [76, 20], [88, 14], [70, 4]]) {
    cyl(N, 'legSteel', X(x), PIT_Y + 1.6, z, 0.08, 0.08, 3.2, 6, NO_SHADOW);
    vis(N, 'floodGlow', X(x) - 0.5, PIT_Y + 3.1, z - 0.1, X(x) + 0.5, PIT_Y + 3.5, z + 0.1, GHOST);
    pool(x, z, [6, 6], '#ffb868', 2.2, PIT_Y);
  }
  for (const [x, z] of [[46.5, -4.6], [46.5, 4.4], [55, -4.6], [55, 4.4], [65, -4.6], [65, 4.4], [74, -4.6], [74, 4.4], [81, 3.3], [81, 11.5], [93, 3.3], [93, 11.5]]) {
    vis(N, 'legSteel', X(x), PIT_Y, z, X(x + 0.3), -0.3, z + 0.3, { ...FLAT, boxUvScale: 0.5 });
    vis(N, 'hullDark', X(x + 0.11), 0, z + 0.11, X(x + 0.19), 12, z + 0.19, NO_SHADOW);
  }
  // Where it was cut: bent ends, hazard paint, a strip of light.
  for (const [x, dir, z0, z1] of [[56, 1, -5, 5], [64, -1, -5, 5], [75, 1, -5, 5], [80, -1, 3, 12]]) {
    vis(N, 'safetyYellow', X(Math.min(x, x - dir * 0.5)), 0, z0, X(Math.max(x, x - dir * 0.5)), 0.012, z1, FLAT);
    for (let z = z0 + 0.3; z < z1; z += 0.9) bar(N, 'rust', [X(x), -0.15, z], [X(x + dir * (0.3 + rand() * 0.7)), -0.3 - rand() * 0.5, z + (rand() - 0.5) * 0.3], 0.07, NO_SHADOW);
    vis(N, 'beaconRed', X(x - dir * 0.04), -0.2, z0 + 0.3, X(x + dir * 0.02), -0.14, z1 - 0.3, GHOST);
  }
  sign(1, 3.2, 49, 2.5, -5.1, 0, LOOK.yellow);
  for (const x of [47.5, 50.5]) cyl(N, 'legSteel', X(x), 1.5, -5.05, 0.04, 0.04, 3, 6);
  tube(51, 5.8, 0, 3.6);
  tube(87, 5.8, 7.5, 3.6);
  sodium(69.5, 5.6, 0);

  // --- Workshop: sodium through a crowd of hanging rigs -----------------------------------------------------------------------
  for (const [x, z] of [[104, -5], [108.5, 7], [126, -5]]) sodium(x, 5.2, z);
  tube(133, 5.9, 6, 3);
  for (const z of [-7.6, 2.2, 9.4]) for (let x = 98; x < 138; x += 2.7) {
    if (Math.abs(x - 118) < 1.6) continue;
    const y = 2.95 + rand() * 0.5;
    const zz = z + (rand() - 0.5) * 0.8;
    cyl(N, 'hullDark', X(x), (y + 6.3) / 2, zz, 0.018, 0.018, 6.3 - y, 5);
    for (const e of [-0.11, 0.11]) vis(N, 'legSteel', X(x) - 0.3, y - 0.1, zz + e - 0.02, X(x) + 0.3, y + 0.06, zz + e + 0.02, {});
    for (const e of [-0.24, 0.02, 0.24]) vis(N, rand() < 0.5 ? 'rigRed' : 'legSteel', X(x) + e - 0.03, y - 0.14, zz - 0.15, X(x) + e + 0.03, y + 0.1, zz + 0.15, {});
    if (rand() < 0.5) bar(N, 'rubber', [X(x) - 0.26, y - 0.1, zz], [X(x) - 0.34, y - 0.75, zz + 0.1], 0.03, {});
  }
  for (const z of [-7.6, 2.2, 9.4]) vis(N, 'hullDark', X(96), 6.24, z - 0.1, X(139.6), 6.4, z + 0.1, { boxUvScale: 0.5 });
  sign(2, 4.4, 95.56, 3.9, 7.5, Math.PI / 2, LOOK.old);
  sign(2, 3.4, 94.95, 3.6, 7.5, -Math.PI / 2, LOOK.old);
  sign(3, 2.6, 117.95, 3.5, -7.5, -Math.PI / 2, LOOK.yellow);
  sign(4, 3.4, 139.95, 3.9, 0, -Math.PI / 2, LOOK.dark);

  // --- Rig stores ------------------------------------------------------------------------------------------------------------------
  for (const [x, z] of [[147, 4], [163, 1], [155, 7.6], [172, 7]]) {
    tube(x, 6.4, z, 3.4);
    pool(x, z, [4.4, 3.4], '#9ad4ff', 0.8);
  }
  sodium(167, 6.2, -9.4);
  sodium(179, 5.6, 5);
  for (let x = 152; x < 179; x += 4.2) vis(N, rand() < 0.5 ? 'corrugated' : 'trayPaint', X(x), 3.2, -12.9, X(x + 1.5 + rand()), 4.1 + rand() * 0.6, -12.3, { bevel: 0.02, boxUvScale: 0.6 });
  for (let x = 151; x < 180; x += 3.4) vis(N, 'coldTube', X(x), 2.9, -6.1, X(x + 1.2), 2.94, -6.02, GHOST);

  // --- Head of the Dig: the headframe and its winch, a red lamp, the side way out ------------------------------------------------------
  cyl(N, 'legSteel', X(210.6), 7, -10, 0.9, 0.9, 0.3, 24, { rot: [Math.PI / 2, 0, 0] });
  for (const x of [208.6, 212.2]) for (const z of [-12, -8.4]) vis(N, 'hullPlate', X(x), 5, z, X(x + 0.4), 9, z + 0.4, { boxUvScale: 0.5 });
  vis(N, 'beaconRed', X(210.3), 5.02, -8.1, X(210.9), 5.3, -7.98, GHOST);
  sodium(203, 6.8, 1);
  tube(191, 7.4, 5, 3.4);
  tube(200, 2.86, -15.2, 1.6);
  for (let x = 186.4; x < 214; x += 1.9) vis(N, 'safetyYellow', X(x), 0.002, -7.66, X(x + 1.1), 0.01, -7.5, FLAT);
  sign(5, 4.4, 185.56, 4.3, 0, Math.PI / 2);
  sign(5, 3, 184.95, 3.9, 0, -Math.PI / 2);

  // --- The pilot's room: nobody has moved a thing ------------------------------------------------------------------------------------------
  tube(221, 3.06, 0, 1.6);
  sign(6, 1.9, 227.95, 2.9, 0, -Math.PI / 2, LOOK.old);
  screens.push({ cell: 'log', x: X(243.72), y: 1.42, z: 0, w: 1.3, yaw: -Math.PI / 2 }, { cell: 'photo', x: X(243.6), y: 1.14, z: 1.45, w: 0.3, yaw: -Math.PI / 2, tilt: -0.2 });
  vis(N, 'hullDark', X(243.75), 1.0, -0.74, X(243.95), 1.84, 0.74, { bevel: 0.03 });
  for (let i = 0; i < 14; i++) cyl(N, i % 4 ? 'legSteel' : 'brass', X(243.56), 1.015, -1.8 + i * 0.1, 0.02, 0.024, 0.03, 8);
  cyl(N, 'brass', X(244.2), 1.03, 1.5, 0.1, 0.12, 0.05, 14);
  bar(N, 'brass', [X(244.2), 1.05, 1.5], [X(243.9), 1.78, 1.36], 0.028, {});
  cyl(N, 'brass', X(243.84), 1.8, 1.34, 0.06, 0.18, 0.18, 14, {});
  cyl(N, 'goldGlow', X(243.84), 1.7, 1.34, 0.12, 0.12, 0.02, 12, GHOST);
  vis(N, 'timber', X(242.02), 0.5, 1.7, X(242.1), 1.05, 2.4, { bevel: 0.01 });
  vis(N, 'canvasBlue', X(231), 0.55, -6.9, X(233.2), 0.68, -5.8, { bevel: 0.03 });
  vis(N, 'cloth', X(238.4), 2, 6.3, X(239.2), 2.2, 6.8, { bevel: 0.03 }); // his cap, or a folded shirt
  pool(243.2, 1.2, [2.6, 2.2], '#ffb45e', 1.6);

  // --- Supply lockers --------------------------------------------------------------------------------------------------------------------------
  for (const c of CACHES) {
    const [z0, z1] = c.face < 0 ? [c.z, c.z + 0.75] : [c.z - 0.75, c.z];
    vis(N, 'trayPaint', c.x - 0.55, 0, z0, c.x + 0.55, 1.9, z1, { bevel: 0.03, boxUvScale: 0.6 });
    for (const x of [-0.27, 0.27]) vis(N, 'legSteel', c.x + x - 0.24, 0.12, c.z - 0.02, c.x + x + 0.24, 1.78, c.z + 0.02, { bevel: 0.01 });
  }

  // --- The corner of the Commons on the recording: a slab, a rail, a wall of windows, nothing behind it ---------------------------------------
  vis(N, 'commons', X(4), -0.5, 138, X(36), 0, 162, { ...FLAT, boxUvScale: 0.17 });
  vis(N, 'blockWall', X(0), -1, 160, X(40), 22, 161, { ...FLAT, ...BIG });
  for (let r = 0; r < 6; r++) {
    vis(N, 'blockDark', X(0), 2.1 + r * 3, 159.3, X(40), 2.5 + r * 3, 160, { ...FLAT, ...BIG });
    for (let i = 0; i < 16; i++) if ((r * 7 + i * 5) % 9 < 6) vis(N, (r + i) % 4 ? 'warmHall' : 'coldTube', X(1 + i * 2.4), 2.9 + r * 3, 159.9, X(2.3 + i * 2.4), 4.3 + r * 3, 159.98, GHOST);
  }
  for (const x of [14, 26]) vis(N, 'corrugated', X(x), 0, 153, X(x + 2.6), 1.1, 154, { boxUvScale: 0.6 });
  return { pools, cones };
}
