/**
 * The places of level 6 that stand once: the staging bay (2411: tram depot), the main gate with its control room
 * (2411: the bridge keeper's house and stop) and the overlook. Geometry and collision side by side.
 */
import * as THREE from 'three';
import { FLAT, GHOST, N, NO_SHADOW, T, side } from './build.js';
import { gateFrame } from './spineNow.js';
import { APRON, BAY, CACHES, CONSOLE, COUNTER, COVER, DECK_HALF, DOORS, GLASS, ORIGIN_X, PARTITION, RACK, ROOM } from './layout.js';

const X = (x) => ORIGIN_X + x;
const EASTWARD = -Math.PI / 2; // a sign read by someone walking east
const BOTH = [T, N];
const FAR = Object.freeze({ castShadow: false, receiveShadow: false, boxUvScale: 0.14 });

export function createPlaces({ chunk, boards, col, rand, screens }) {
  /** Visible and solid. Coordinates from the origin of the level. */
  const solidIn = (b) => (layer, mat, x0, y0, z0, x1, y1, z1, id, opts = {}, tag = 'wall') => {
    b.vis(layer, mat, X(x0), y0, z0, X(x1), y1, z1, opts);
    if (id) col(layer, X(x0), y0, z0, X(x1), y1, z1, id, tag);
  };

  // =================================================================================================
  // The staging bay, x 0 to 60
  // =================================================================================================
  {
    const n = chunk('bay-now', -20, 74);
    const t = chunk('bay-then', -20, 74);
    const solid = solidIn(n.b);
    const solidT = solidIn(t.b);
    const { vis, cyl, bar, pipeX, push } = n.b;
    const H = BAY.height;
    const Z = BAY.halfZ;
    const vx = (mat, x0, y0, z0, x1, y1, z1, o) => vis(N, mat, X(x0), y0, z0, X(x1), y1, z1, o);
    for (const layer of BOTH) col(layer, X(0), -6, -Z, X(60), 0, Z, `bay-floor-${layer}`, 'floor');
    vx('spineDeck', 0, -0.5, -Z, 60, 0, Z, { castShadow: false, boxUvScale: 0.2 });
    for (const s of [-1, 1]) {
      const [a, c] = side(s, Z, Z + 0.6);
      solid(N, 'spineWall', -0.6, 0, a, 60, H, c, `bay-wall-${s}`, { boxUvScale: 0.17 });
      for (let x = 1; x < 58; x += 6) {
        const [d, e] = side(s, Z - 0.14, Z);
        vx('ribSteel', x, 0, d, x + 5.4, 3.0, e, { bevel: 0.04, boxUvScale: 0.3 });
        const [f, g] = side(s, Z - 0.5, Z);
        vx('ribSteel', x - 0.6, 0, f, x - 0.1, H, g, { boxUvScale: 0.32 });
      }
      const [y0, y1] = side(s, Z - 0.16, Z - 0.13);
      vx('safetyYellow', 0, 0.02, y0, 58.6, 0.3, y1, NO_SHADOW);
      pipeX(N, 'rust', X(0), X(58.6), 4.2, s * (Z - 0.35), 0.18, { seg: 10 });
      pipeX(N, 'trayPaint', X(0), X(58.6), 4.7, s * (Z - 0.3), 0.1, { seg: 8 });
      vx('trayPaint', 0, 5.4, side(s, Z - 0.8, Z)[0], 58.6, 5.46, side(s, Z - 0.8, Z)[1], NO_SHADOW);
      // Crane rails.
      vx('ribSteel', 0, 8.6, side(s, Z - 1.0, Z - 0.5)[0], 58.6, 9.1, side(s, Z - 1.0, Z - 0.5)[1], { boxUvScale: 0.32 });
    }
    // Roof with four lamp slots; the biggest hangs over the Jackal.
    const wells = [[9, 14, -4.6, 1.4], [21, 25, 0, 7], [36.6, 46.4, -4.4, 4.4], [51, 55, -5, 5]];
    let from = -0.6;
    for (const [x0, x1, z0, z1] of wells) {
      vx('spineDark', from, H, -Z - 0.6, x0, H + 0.5, Z + 0.6, { boxUvScale: 0.17 });
      vx('spineDark', x0, H, -Z - 0.6, x1, H + 0.5, z0, { boxUvScale: 0.17 });
      vx('spineDark', x0, H, z1, x1, H + 0.5, Z + 0.6, { boxUvScale: 0.17 });
      vx('wellGlow', x0 - 0.3, H + 2.2, z0 - 0.3, x1 + 0.3, H + 2.3, z1 + 0.3, GHOST);
      for (const x of [x0 - 0.1, x1]) vx('ribSteel', x, H - 0.4, z0, x + 0.1, H + 2.3, z1, FLAT);
      for (const z of [z0 - 0.1, z1]) vx('ribSteel', x0, H - 0.4, z, x1, H + 2.3, z + 0.1, FLAT);
      for (let x = x0 + 2.4; x < x1 - 1; x += 2.4) vx('ribSteel', x - 0.1, H - 0.2, z0, x + 0.1, H + 0.4, z1);
      from = x1;
    }
    vx('spineDark', from, H, -Z - 0.6, 60.4, H + 0.5, Z + 0.6, { boxUvScale: 0.17 });
    for (const x of [3, 18, 30, 49, 57]) {
      vx('ribSteel', x - 0.25, H - 0.9, -Z, x + 0.25, H - 0.1, Z, { boxUvScale: 0.32 });
      for (const s of [-1, 1]) bar(N, 'ribSteel', [X(x), H - 2.6, s * (Z - 0.3)], [X(x), H - 0.6, s * (Z - 3)], 0.26, NO_SHADOW);
    }
    // Gantry crane across the bay with its hook.
    vx('safetyYellow', 28.4, 9.0, -Z + 0.6, 29.2, 9.8, Z - 0.6, { boxUvScale: 0.3 });
    vx('ribSteel', 27.8, 8.5, 1.6, 29.8, 9.1, 3.6, { bevel: 0.06 });
    cyl(N, 'wireDark', X(28.8), 7.2, 2.6, 0.03, 0.03, 2.8, 6, NO_SHADOW);
    vx('safetyYellow', 28.55, 5.5, 2.4, 29.05, 5.9, 2.8, { bevel: 0.05 });
    // Ends: the airlock Holt came by, and the wall round the roller door.
    solid(N, 'spineWall', -0.6, 0, -Z, 0, H, Z, 'bay-west', { boxUvScale: 0.17 });
    vx('ribSteel', 0, 0, 1.6, 0.2, 3.5, 4.8, { bevel: 0.05, boxUvScale: 0.4 });
    vx('shutterRed', 0.2, 0.05, 1.95, 0.26, 3.1, 4.45, { bevel: 0.02 });
    vx('beaconRed', 0.24, 3.2, 2.6, 0.28, 3.3, 3.8, GHOST);
    for (const s of [-1, 1]) solid(N, 'spineWall', 58.6, 0, side(s, 7.0, Z)[0], 60, H, side(s, 7.0, Z)[1], `bay-east-${s}`, { boxUvScale: 0.17 });
    solid(N, 'spineWall', 58.6, DOORS.bay.h, -7, 60, H, 7, 'bay-east-top', { boxUvScale: 0.17 });
    for (const s of [-1, 1]) vx('safetyYellow', 58.5, 0, side(s, 6.86, 7.3)[0], 58.62, DOORS.bay.h + 0.3, side(s, 6.86, 7.3)[1], NO_SHADOW);
    vx('safetyYellow', 58.5, DOORS.bay.h, -7, 58.62, DOORS.bay.h + 0.4, 7, NO_SHADOW);
    vx('ribSteel', 57.4, DOORS.bay.h + 0.5, -7.4, 58.6, DOORS.bay.h + 1.9, 7.4, { bevel: 0.1, boxUvScale: 0.32 }); // the drum
    cyl(N, 'pipeDark', X(57.7), 5.7, 5.6, 0.2, 0.24, 0.2, 14, NO_SHADOW);
    cyl(N, 'beaconRed', X(57.7), 5.5, 5.6, 0.16, 0.18, 0.3, 14, GHOST);
    boards.add(n.group, ['TRANSIT SPINE', 'AUTHORISED VEHICLES ONLY'], 5.2, X(57.38), 8.1, 0, EASTWARD, { bg: '#161a1c', fg: '#ffa63c', accent: '#c06a22' });

    // The pad the Jackal stands on: painted box, jacks, hoses, a tool trolley, light stands.
    for (const z of [-2.1, 2.0]) vx('safetyYellow', 38.6, 0.002, z, 45.6, 0.012, z + 0.12, FLAT);
    for (const x of [38.6, 45.5]) vx('safetyYellow', x, 0.002, -2.1, x + 0.12, 0.012, 2.12, FLAT);
    const crate = (x, z, w, h, d, mat = 'ribSteel', y = 0) => {
      solid(N, mat, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, `bay-crate-${x}-${z}-${y}`, { bevel: 0.05, boxUvScale: 0.55 }, 'cover');
      vx('pipeDark', x - w / 2 - 0.015, y + h * 0.62, z - d / 2 - 0.015, x + w / 2 + 0.015, y + h * 0.7, z + d / 2 + 0.015, NO_SHADOW);
    };
    crate(34.2, -9.6, 1.6, 1.2, 1.4);
    crate(35.9, -10.2, 1.2, 0.9, 1.2, 'trayPaint');
    crate(34.4, -9.7, 1.1, 0.8, 1.1, 'trayPaint', 1.2);
    crate(48.4, 9.8, 2.2, 1.3, 1.6);
    crate(50.6, 10.2, 1.4, 1.0, 1.4, 'shutterRed');
    crate(18.2, -10.3, 3.4, 0.92, 1.4); // workbench
    crate(6.4, 9.9, 2.4, 1.5, 1.8);
    crate(31.4, 10.4, 2.8, 2.1, 1.5, 'trayPaint');
    // Tool wall over the bench.
    vx('pipeDark', 15.4, 1.3, -Z + 0.14, 21.2, 3.1, -Z + 0.2, NO_SHADOW);
    for (let i = 0; i < 17; i++) {
      const x = 15.7 + i * 0.32;
      const len = 0.3 + rand() * 0.7;
      vx(i % 4 ? 'chrome' : 'shutterRed', x, 2.9 - len, -Z + 0.2, x + 0.05 + rand() * 0.07, 2.9, -Z + 0.25, NO_SHADOW);
    }
    vx('coldTube', 16, 3.3, -Z + 0.3, 20.6, 3.36, -Z + 0.42, GHOST);
    for (const [x, z, r] of [[25.2, -10.9, 0.34], [24.4, -10.7, 0.34], [24.9, -10.1, 0.34], [53.4, -10.6, 0.34], [54.2, -10.9, 0.34]]) {
      cyl(N, 'rust', X(x), 0.48, z, r, r, 0.96, 16);
      for (const y of [0.3, 0.66]) cyl(N, 'pipeDark', X(x), y, z, r + 0.015, r + 0.015, 0.05, 16, NO_SHADOW);
      col(N, X(x) - r, 0, z - r, X(x) + r, 0.96, z + r, `bay-drum-${x}`, 'cover');
    }
    for (let i = 0; i < 4; i++) push(N, 'wireDark', new THREE.TorusGeometry(0.36, 0.15, 8, 20), { pos: [X(46.8), 0.16 + i * 0.29, -9.8], rot: [Math.PI / 2, 0, i * 0.3] });
    col(N, X(46.3), 0, -10.3, X(47.3), 1.2, -9.3, 'bay-tyres', 'cover');
    // A second Jackal's bare frame up on stands.
    for (const z of [8.4, 9.8]) vx('ribSteel', 37.2, 0.86, z, 42.2, 1.06, z + 0.16, { boxUvScale: 0.6 });
    for (const x of [37.4, 39.4, 41.8]) vx('ribSteel', x, 0.8, 8.0, x + 0.2, 1.0, 10.4);
    for (const x of [37.6, 41.8]) for (const z of [8.1, 10.2]) cyl(N, 'pipeDark', X(x), 0.42, z, 0.06, 0.16, 0.84, 8);
    vx('rust', 40.4, 1.05, 8.5, 41.9, 1.75, 9.9, { bevel: 0.08 });
    bar(N, 'pipeDark', [X(38.2), 1.06, 8.4], [X(37.7), 2.2, 8.6], 0.08);
    bar(N, 'pipeDark', [X(38.2), 1.06, 9.9], [X(37.7), 2.2, 9.7], 0.08);
    bar(N, 'pipeDark', [X(37.7), 2.2, 8.6], [X(37.7), 2.2, 9.7], 0.08);
    col(N, X(37.2), 0, 7.9, X(42.2), 1.8, 10.5, 'bay-frame', 'cover');
    // The notices, on arms from the walls.
    screens.push({ x: X(13), y: 5.4, z: -9.6, w: 6.6, yaw: -0.5 }, { x: X(30), y: 5.6, z: 9.4, w: 6.6, yaw: Math.PI + 0.55 }, { x: X(50), y: 6.2, z: -9.6, w: 7.2, yaw: -0.62 });

    // --- 2411: the tram depot ---
    const tx = (mat, x0, y0, z0, x1, y1, z1, o) => t.b.vis(T, mat, X(x0), y0, z0, X(x1), y1, z1, o);
    tx('setts', 0, -0.45, -Z, 60, 0, Z, { castShadow: false, boxUvScale: 0.42 });
    for (const lane of [-1, 1]) for (const g of [-0.56, 0.56]) tx('chrome', 4, 0, lane * 4.2 + g - 0.035, 60, 0.016, lane * 4.2 + g + 0.035, FLAT);
    solidT(T, 'girderRed', -0.6, 0, -Z - 0.6, 0, H, Z + 0.6, 'depot-west', { boxUvScale: 0.3 });
    solidT(T, 'girderRed', 0, 0, Z, 60, H, Z + 0.6, 'depot-south', { boxUvScale: 0.3 });
    solidT(T, 'girderRed', 0, 0, -Z - 0.6, 60, 2.1, -Z, 'depot-north', { boxUvScale: 0.3 });
    col(T, X(0), 2.1, -Z - 0.6, X(60), H, -Z, 'depot-glass', 'wall');
    for (const s of [-1, 1]) solidT(T, 'girderRed', 59, 0, side(s, 7.6, Z + 0.6)[0], 60, H, side(s, 7.6, Z + 0.6)[1], `depot-east-${s}`, { boxUvScale: 0.3 });
    tx('girderRed', 59, 7.6, -7.6, 60, H, 7.6, { boxUvScale: 0.3 });
    tx('paleStone', 58.9, 7.2, -7.8, 60.1, 7.7, 7.8, { bevel: 0.05 });
    for (const s of [-1, 1]) tx('tramGreen', 60, 0, side(s, 7.4, 7.6)[0], 63.6, 7.2, side(s, 7.4, 7.6)[1], { boxUvScale: 0.5 }); // the doors, folded back
    // North side: iron sashes, all glass, and the sun through them.
    tx('glassPane', 0, 2.1, -Z - 0.3, 60, H - 0.8, -Z - 0.26, GHOST);
    for (let x = 0; x <= 60; x += 2) tx('girderDark', x - 0.05, 2.1, -Z - 0.36, x + 0.05, H - 0.8, -Z - 0.2);
    for (const y of [3.6, 5.1, 6.6, 8.1]) tx('girderDark', 0, y, -Z - 0.34, 60, y + 0.07, -Z - 0.22);
    tx('girderRed', 0, H - 0.8, -Z - 0.6, 60, H, -Z, { boxUvScale: 0.3 });
    // Roof: boards on iron trusses, a run of rooflight.
    tx('warmWood', -0.6, H, -Z - 0.6, 60, H + 0.2, -2.4, { boxUvScale: 0.3 });
    tx('warmWood', -0.6, H, 2.4, 60, H + 0.2, Z + 0.6, { boxUvScale: 0.3 });
    tx('glassPane', 0, H + 0.05, -2.4, 60, H + 0.1, 2.4, GHOST);
    for (let x = 6; x < 60; x += 6) {
      const c = X(x);
      t.b.vis(T, 'girderGreen', c - 0.1, H - 0.3, -Z, c + 0.1, H - 0.1, Z);
      t.b.vis(T, 'girderGreen', c - 0.08, H - 2.0, -Z, c + 0.08, H - 1.86, Z);
      for (let z = -12; z < 12; z += 3) t.b.bar(T, 'girderGreen', [c, H - 1.9, z], [c, H - 0.2, z + 1.5], 0.09, NO_SHADOW), t.b.bar(T, 'girderGreen', [c, H - 1.9, z + 3], [c, H - 0.2, z + 1.5], 0.09, NO_SHADOW);
      for (const s of [-1, 1]) {
        t.b.cyl(T, 'girderGreen', c, H / 2 - 1, s * (Z - 0.3), 0.14, 0.18, H - 2, 12);
        t.b.cyl(T, 'girderGreen', c, 0.25, s * (Z - 0.3), 0.28, 0.32, 0.5, 12);
      }
    }
    for (const [x, z] of [[14, -5.5], [30, 5.5], [44, -5.5], [55, 5.5]]) {
      t.b.cyl(T, 'wireDark', X(x), 7.5, z, 0.02, 0.02, 3.2, 6, NO_SHADOW);
      t.b.cyl(T, 'tramGreen', X(x), 5.9, z, 0.08, 0.42, 0.28, 16, NO_SHADOW);
      t.b.cyl(T, 'lanternGlow', X(x), 5.74, z, 0.16, 0.12, 0.14, 12, GHOST);
    }
    // Benches, wheelsets, spare boards along the south wall.
    solidT(T, 'warmWood', 16, 0.78, 10.2, 24, 0.9, 11.6, 'depot-bench', { boxUvScale: 0.6 }, 'cover');
    for (const x of [16.3, 20, 23.6]) tx('warmWood', x - 0.1, 0, 10.3, x + 0.1, 0.78, 11.5);
    for (let i = 0; i < 5; i++) {
      for (const z of [9.6, 10.7]) t.b.cyl(T, 'girderDark', X(33 + i * 1.1), 0.42, z, 0.42, 0.42, 0.12, 18, { rot: [Math.PI / 2, 0, 0] });
      t.b.cyl(T, 'chrome', X(33 + i * 1.1), 0.42, 10.15, 0.06, 0.06, 1.4, 10, { rot: [Math.PI / 2, 0, 0] });
    }
    col(T, X(32.4), 0, 9.4, X(38), 0.85, 10.9, 'depot-wheels', 'cover');
    boards.add(t.group, ['MERROW HARBOUR TRAMWAY', 'EAST DEPOT'], 6.4, X(58.94), 8.9, 0, EASTWARD, { bg: '#1c3a2c', fg: '#f2e2b8', accent: '#d2a552', serif: true });
    boards.add(t.group, ['6 OCTOBER 2411', 'LINES 2, 5 AND 12 TO THE BRIDGE'], 3.6, X(28), 3.4, Z - 0.03, Math.PI, { bg: '#1c3a2c', fg: '#f2e2b8', accent: '#d2a552', serif: true });
  }

  // =================================================================================================
  // The main gate and its control room, x 1690 to 1770
  // =================================================================================================
  {
    const n = chunk('gate-now', 1660, 1786);
    const t = chunk('gate-then', 1660, 1786);
    const solid = solidIn(n.b);
    const solidT = solidIn(t.b);
    const { cyl, bar, push, pipeX } = n.b;
    const nx = (mat, x0, y0, z0, x1, y1, z1, o) => n.b.vis(N, mat, X(x0), y0, z0, X(x1), y1, z1, o);
    const tx = (mat, x0, y0, z0, x1, y1, z1, o) => t.b.vis(T, mat, X(x0), y0, z0, X(x1), y1, z1, o);
    const L = (v) => v - ORIGIN_X;
    const [r0, r1, H] = [L(ROOM.minX), L(ROOM.maxX), ROOM.height];
    const [z0, z1] = [ROOM.minZ, ROOM.maxZ];
    const F = z0 - 0.35; // the deck side face of the front wall
    const door = DOORS.room;
    const [d0, d1] = [L(door.x) - door.half, L(door.x) + door.half];
    const [g0, g1] = [L(GLASS.minX), L(GLASS.maxX)];

    // --- Floors: apron and room, both eras ---
    for (const layer of BOTH) {
      col(layer, APRON.minX, -6, APRON.minZ, APRON.maxX, 0, APRON.maxZ, `apron-${layer}`, 'floor');
      col(layer, ROOM.minX, -6, z0, ROOM.maxX, 0, z1, `room-floor-${layer}`, 'floor');
    }
    nx('spineDeck', L(APRON.minX), -0.5, 7.4, L(APRON.maxX), 0, F, { castShadow: false, boxUvScale: 0.2 });
    nx('grate', L(APRON.minX), 0, 7.0, L(APRON.maxX), 0.015, 7.5, FLAT);
    nx('dockFloor', r0, -0.4, F, r1, 0, z1, { castShadow: false, boxUvScale: 0.24 });
    tx('paleStone', L(APRON.minX), -0.45, 7.4, L(APRON.maxX), 0, F, { castShadow: false, boxUvScale: 0.3 });
    tx('warmWood', r0, -0.4, F, r1, 0, z1, { castShadow: false, boxUvScale: 0.34 });
    for (const layer of BOTH) for (const x of [L(APRON.minX), L(APRON.maxX)]) {
      const [a, c] = x < 1710 ? [x - 0.4, x] : [x, x + 0.4];
      col(layer, X(a), 0, 7.0, X(c), 3, z0, `apron-end-${x}-${layer}`, 'bound', { seeThrough: true });
      (layer === N ? nx : tx)(layer === N ? 'ribSteel' : 'paleStone', a, 0, 7.4, c, 1.2, F, { boxUvScale: 0.4 });
    }

    // --- 2650 front wall, x 1695 to 1770, up to the roof ---
    const front = (x0, x1, y0, y1, id, solidWall = true) => (solidWall ? solid : (l, m, ...r) => solid(l, m, ...r.slice(0, 6), null, r[7]))(N, 'spineWall', x0, y0, F, x1, y1, z0, id, { boxUvScale: 0.17 });
    front(1695, d0, -0.7, 11, 'gate-front-a');
    front(d0, d1, door.h, 11, 'gate-front-b');
    front(d1, g0, -0.7, 11, 'gate-front-c');
    front(g0, g1, -0.7, GLASS.y0, 'gate-front-d');
    front(g0, g1, GLASS.y1, 11, 'gate-front-e');
    front(g1, 1770, -0.7, 11, 'gate-front-f');
    col(N, GLASS.minX, GLASS.y0, F, GLASS.maxX, GLASS.y1, z0, 'gate-glass', 'glass');
    nx('blastGlass', g0, GLASS.y0, z0 - 0.2, g1, GLASS.y1, z0 - 0.14, GHOST);
    for (let x = g0; x <= g1 + 0.1; x += 3.2) nx('ribSteel', x - 0.12, GLASS.y0 - 0.1, F - 0.1, x + 0.12, GLASS.y1 + 0.1, z0 + 0.06);
    for (const y of [GLASS.y0 - 0.14, GLASS.y1]) nx('ribSteel', g0 - 0.2, y, F - 0.14, g1 + 0.2, y + 0.16, z0 + 0.1);
    nx('spineDark', 1695, -1.0, 7.4, L(APRON.minX), -0.7, F, FLAT);
    nx('spineDark', L(APRON.maxX), -1.0, 7.4, 1770, -0.7, F, FLAT);
    pipeX(N, 'rust', X(1723), X(1770), -0.35, 8.1, 0.26, { seg: 12 });
    pipeX(N, 'trayPaint', X(1695), X(1770), 6.4, F - 0.3, 0.16, { seg: 10 });
    pipeX(N, 'pipeDark', X(1695), X(1770), 6.9, F - 0.24, 0.1, { seg: 8 });
    for (let x = 1696.5; x < 1770; x += 5) if ((x < 1705 || x > 1716) && !(x > 1727 && x < 1747)) nx('ribSteel', x, 0.2, F - 0.12, x + 4.4, 3.0, F, { bevel: 0.04, boxUvScale: 0.3 });
    // The door's frame, its lamp and number.
    for (const s of [-1, 1]) {
      const x = L(door.x) + s * (door.half + 0.22);
      nx('ribSteel', x - 0.24, 0, F - 0.3, x + 0.24, door.h + 0.5, z0 + 0.2, { bevel: 0.04, boxUvScale: 0.5 });
      nx('safetyYellow', x - 0.26 * s - 0.03, 0.1, F - 0.32, x - 0.26 * s + 0.03, door.h, F - 0.28, NO_SHADOW);
    }
    nx('ribSteel', d0 - 0.4, door.h, F - 0.3, d1 + 0.4, door.h + 0.55, z0 + 0.2, { bevel: 0.04, boxUvScale: 0.5 });
    nx('beaconRed', d0 + 0.5, door.h + 0.2, F - 0.34, d1 - 0.5, door.h + 0.3, F - 0.3, GHOST);
    boards.add(n.group, ['GATE CONTROL', 'SPINE 6 / OVERRIDE'], 3.0, X(1717.4), 3.8, F - 0.14, Math.PI, { bg: '#161a1c', fg: '#ffa63c', accent: '#c06a22' });

    // --- 2650 room ---
    solid(N, 'spineWall', r0 - 0.5, 0, F, r0, H, z1 + 0.5, 'room-west', { boxUvScale: 0.17 });
    solid(N, 'spineWall', r1, 0, F, r1 + 0.5, H, z1 + 0.5, 'room-east', { boxUvScale: 0.17 });
    solid(N, 'spineWall', r0, 0, z1, r1, H, z1 + 0.5, 'room-south', { boxUvScale: 0.17 });
    const wells = [[1714, 1718.4, 13.6, 18.8], [1732.6, 1738.4, 14.4, 19.8]];
    let from = r0 - 0.5;
    for (const [x0, x1, a, c] of wells) {
      nx('spineDark', from, H, z0, x0, H + 0.4, z1 + 0.5, { boxUvScale: 0.17 });
      nx('spineDark', x0, H, z0, x1, H + 0.4, a, { boxUvScale: 0.17 });
      nx('spineDark', x0, H, c, x1, H + 0.4, z1 + 0.5, { boxUvScale: 0.17 });
      nx('wellGlow', x0 - 0.2, H + 1.8, a - 0.2, x1 + 0.2, H + 1.9, c + 0.2, GHOST);
      for (const x of [x0 - 0.08, x1]) nx('ribSteel', x, H - 0.25, a, x + 0.08, H + 1.9, c, FLAT);
      for (const z of [a - 0.08, c]) nx('ribSteel', x0, H - 0.25, z, x1, H + 1.9, z + 0.08, FLAT);
      for (let x = x0 + 1.4; x < x1 - 0.4; x += 1.5) nx('ribSteel', x - 0.06, H, a, x + 0.06, H + 0.3, c);
      from = x1;
    }
    nx('spineDark', from, H, z0, r1 + 0.5, H + 0.4, z1 + 0.5, { boxUvScale: 0.17 });
    for (let x = r0 + 4; x < r1; x += 8) {
      nx('ribSteel', x - 0.18, H - 0.5, z0, x + 0.18, H, z1, { boxUvScale: 0.4 });
      for (const z of [z0 + 0.2, z1 - 0.2]) nx('ribSteel', x - 0.22, 0, z - 0.2, x + 0.22, H - 0.4, z + 0.2, { boxUvScale: 0.4 });
    }
    for (const z of [z0 + 0.02, z1 - 0.1]) for (const [a, c] of [[r0, d0 - 0.6], [d1 + 0.6, 1727], [1728, r1]]) if (z > 20 || a > 1712) nx('ribSteel', a, 0, z, c, 0.9, z + 0.08, { boxUvScale: 0.4 });
    pipeX(N, 'trayPaint', ROOM.minX, ROOM.maxX, 5.4, z1 - 0.3, 0.14, { seg: 8 });
    pipeX(N, 'rust', ROOM.minX, ROOM.maxX, 5.0, z1 - 0.26, 0.09, { seg: 8 });
    // Lamps where the pooled lights hang.
    for (const [x, z, k] of [[1716, 17, 'sodiumLamp'], [1738, 14.5, 'coldTube']]) {
      nx('pipeDark', x - 1.1, 4.96, z - 0.2, x + 1.1, 5.14, z + 0.2, NO_SHADOW);
      nx(k, x - 1.0, 4.9, z - 0.12, x + 1.0, 4.97, z + 0.12, GHOST);
      for (const dx of [-0.9, 0.9]) cyl(N, 'wireDark', X(x + dx), 5.7, z, 0.02, 0.02, 1.3, 6, NO_SHADOW);
    }
    // The blast shutter that cuts the room in two.
    const [p0, p1] = [L(PARTITION.minX), L(PARTITION.maxX)];
    col(N, PARTITION.minX, 0, z0, PARTITION.maxX, H, z1, 'partition', 'wall');
    for (let y = 0; y < H - 0.1; y += 0.8) {
      nx('shutterRed', p0 + 0.2, y + 0.04, z0, p1 - 0.2, Math.min(H, y + 0.76), z1, { bevel: 0.07, boxUvScale: 0.42 });
      nx('pipeDark', p0 + 0.34, y + 0.74, z0, p1 - 0.34, y + 0.86, z1, NO_SHADOW);
    }
    for (const z of [z0 + 0.3, 17, z1 - 0.3]) nx('ribSteel', p0, 0, z - 0.3, p1, H, z + 0.3, { bevel: 0.05, boxUvScale: 0.4 });
    nx('safetyYellow', p0 + 0.14, 0, z0, p1 - 0.14, 0.42, z1, { boxUvScale: 0.4 });
    boards.add(n.group, ['SEALED', 'BLAST SHUTTER / NO RELEASE IN THIS ERA OF SERVICE'], 3.4, X(p0) + 0.16, 3.2, 14, EASTWARD, { bg: '#7a1c10', fg: '#f4dcc0', accent: '#f0a070' });
    // Rack with the Breach-40, west half.
    const [kx, kz] = [L(RACK.x), RACK.z];
    solid(N, 'ribSteel', kx - 1.3, 0, kz + 0.25, kx + 1.3, 2.5, z1, 'launcher-rack', { bevel: 0.05, boxUvScale: 0.5 }, 'cover');
    nx('pipeDark', kx - 1.15, 0.95, kz + 0.1, kx + 1.15, 2.3, kz + 0.28, { bevel: 0.02 });
    nx('coldTube', kx - 1.0, 2.34, kz + 0.02, kx + 1.0, 2.4, kz + 0.16, GHOST);
    nx('safetyYellow', kx - 1.3, 2.42, kz + 0.2, kx + 1.3, 2.56, kz + 0.26, NO_SHADOW);
    for (const dx of [-0.32, 0.34]) nx('trayPaint', kx + dx - 0.05, 1.34, kz - 0.1, kx + dx + 0.05, 1.46, kz + 0.14, NO_SHADOW);
    for (let i = 0; i < 6; i++) cyl(N, i % 3 ? 'pipeDark' : 'brass', X(kx - 0.8 + i * 0.32), 0.62, kz + 0.1, 0.085, 0.085, 0.3, 12, NO_SHADOW);
    nx('trayPaint', kx - 1.1, 0.4, kz - 0.08, kx + 1.1, 0.48, kz + 0.3, NO_SHADOW);
    boards.add(n.group, ['BREACH-40', 'GATE CREW ONLY'], 2.0, X(kx), 2.9, z1 - 0.09, Math.PI, { bg: '#161a1c', fg: '#ffa63c', accent: '#c06a22' });
    // The console under the glass, east half.
    const cx = L(CONSOLE.x);
    solid(N, 'ribSteel', cx - 3.4, 0, z0 + 0.1, cx + 3.4, 0.86, CONSOLE.z, 'console', { bevel: 0.05, boxUvScale: 0.5 }, 'cover');
    push(N, 'pipeDark', new THREE.BoxGeometry(6.8, 0.06, 1.0), { pos: [X(cx), 1.0, z0 + 0.86], rot: [0.32, 0, 0] });
    for (let i = 0; i < 26; i++) push(N, ['signalGlow', 'deepLight', 'beaconIdle', 'chrome'][Math.floor(rand() * 4)], new THREE.BoxGeometry(0.1, 0.03, 0.07), { pos: [X(cx - 3.1 + (i % 13) * 0.5), 1.04 + (i > 12 ? 0.09 : -0.03), z0 + (i > 12 ? 0.6 : 0.98)], rot: [0.32, 0, 0], ...NO_SHADOW });
    // Desks with screens, server racks along the south wall, a plot table.
    for (const c of COVER.filter((k) => k.kind === 'desk')) {
      const [a, e] = [L(c.minX), L(c.maxX)];
      const long = c.maxZ - c.minZ > e - a;
      solid(N, 'ribSteel', a, 0, c.minZ, e, 0.8, c.maxZ, `cover-${c.id}`, { bevel: 0.04, boxUvScale: 0.6 }, 'cover');
      col(N, c.minX, 0.8, c.minZ, c.maxX, c.h, c.maxZ, `cover-${c.id}-top`, 'cover');
      nx('pipeDark', a - 0.05, 0.8, c.minZ - 0.05, e + 0.05, 0.86, c.maxZ + 0.05, NO_SHADOW);
      const m = Math.round((long ? c.maxZ - c.minZ : e - a) / 0.85);
      for (let i = 0; i < m; i++) {
        const k = (i + 0.5) / m;
        const [x, z] = long ? [(a + e) / 2, c.minZ + (c.maxZ - c.minZ) * k] : [a + (e - a) * k, (c.minZ + c.maxZ) / 2];
        const [hx, hz] = long ? [0.03, 0.33] : [0.33, 0.03];
        nx('pipeDark', x - hx - 0.01, 0.92, z - hz - 0.01, x + hx + 0.01, 1.32, z + hz + 0.01, NO_SHADOW);
        const [ox, oz] = long ? [0.045, 0] : [0, 0.045];
        nx(i % 3 === 1 ? 'deepLight' : 'signalGlow', x - (long ? 0.004 : 0.3) + ox, 0.95, z - (long ? 0.3 : 0.004) + oz, x + (long ? 0.004 : 0.3) + ox, 1.29, z + (long ? 0.3 : 0.004) + oz, GHOST);
      }
    }
    for (let x = 1729.6; x < 1745; x += 1.25) {
      if (x > 1738.4 && x < 1739.4) continue;
      solid(N, 'pipeDark', x, 0, z1 - 1.0, x + 1.1, 2.4, z1, `server-${x.toFixed(1)}`, { bevel: 0.03, boxUvScale: 0.6 });
      for (let i = 0; i < 9; i++) nx(rand() < 0.7 ? 'signalGlow' : 'deepLight', x + 0.12 + rand() * 0.75, 0.3 + i * 0.22, z1 - 1.012, x + 0.2 + rand() * 0.02 + 0.75 * rand() * 0.2, 0.33 + i * 0.22, z1 - 1.0, GHOST);
    }
    screens.push({ x: X(1735.2), y: 4.1, z: z1 - 0.5, w: 4.2, yaw: Math.PI }, { x: X(r0) + 0.6, y: 3.7, z: 17.4, w: 4.0, yaw: Math.PI / 2 }, { x: X(1700), y: 6.8, z: -6.8, w: 6.4, yaw: -0.6 });

    // --- The main gate's frame (the leaf moves, see transitLevel.js) and the deck in front of it ---
    gateFrame(n.b, X(1760), 9);
    for (const c of COVER.filter((k) => k.kind === 'barrier')) {
      const [a, e] = [L(c.minX), L(c.maxX)];
      col(N, c.minX, 0, c.minZ, c.maxX, c.h, c.maxZ, `cover-${c.id}`, 'cover');
      nx('spineWall', a, 0, c.minZ, e, 0.42, c.maxZ, { bevel: 0.07, boxUvScale: 0.4 });
      nx('ribSteel', a + 0.32, 0.4, c.minZ, e - 0.32, c.h, c.maxZ, { bevel: 0.04, boxUvScale: 0.5 });
      nx('safetyYellow', a + 0.29, 0.6, c.minZ + 0.05, e - 0.29, 0.98, c.maxZ - 0.05, NO_SHADOW);
      for (const z of [c.minZ + 0.3, c.maxZ - 0.3]) bar(N, 'pipeDark', [X(e) - 0.04, 0.4, z], [X(a) + 0.6, c.h - 0.1, z], 0.08);
    }
    for (const x of [1710, 1695, 1725, 1740, 1755]) col(N, X(x) - 0.34, 0, 7.62, X(x) + 0.34, 7, 8.3, `gate-rib-${x}`, 'wall');
    // The pooled lights' fixtures over the deck.
    cyl(N, 'pipeDark', X(1757), 6.95, -3.4, 0.24, 0.28, 0.14, 14, NO_SHADOW);
    cyl(N, 'beaconRed', X(1757), 6.72, -3.4, 0.18, 0.2, 0.36, 14, GHOST);
    bar(N, 'pipeDark', [X(1757), 7.0, -3.4], [X(1757), 9.9, -5.6], 0.1, NO_SHADOW);
    nx('pipeDark', 1716.6, 6.36, -5.36, 1719.4, 6.54, -5.0, NO_SHADOW);
    nx('coldTube', 1716.7, 6.28, -5.3, 1719.3, 6.36, -5.06, GHOST);
    bar(N, 'pipeDark', [X(1718), 6.5, -5.2], [X(1718), 9.4, -8.4], 0.08, NO_SHADOW);

    // --- 2411: the bridge keeper's house ---
    const wall = (x0, x1, y0, y1, id) => {
      solidT(T, 'girderRed', x0, y0, F, x1, y1, z0, id, { boxUvScale: 0.3 });
      tx('ivory', x0, y0, z0, x1, y1, z0 + 0.05, { castShadow: false, boxUvScale: 0.4 });
    };
    const windows = [[1717.6, 1721.4], [1724.4, 1728.2], [1730.6, 1734.4], [1736.4, 1740.2], [1742.4, 1746.2]];
    wall(r0, d0, 0, H, 'house-front-a');
    wall(d0, d1, door.h, H, 'house-front-b');
    let at = d1;
    windows.forEach(([a, c], i) => {
      wall(at, a, 0, H, `house-front-w${i}`);
      wall(a, c, 0, 0.95, `house-sill-${i}`);
      wall(a, c, 3.5, H, `house-head-${i}`);
      col(T, X(a), 0.95, F, X(c), 3.5, z0, `house-glass-${i}`, 'glass');
      tx('glassPane', a, 0.95, z0 - 0.2, c, 3.5, z0 - 0.17, GHOST);
      tx('paleStone', a - 0.15, 0.8, F - 0.12, c + 0.15, 0.98, z0 + 0.2, { bevel: 0.03 });
      tx('paleStone', a - 0.15, 3.5, F - 0.08, c + 0.15, 3.78, z0, { bevel: 0.03 });
      for (let k = 0; k <= 4; k++) tx('warmWood', a + ((c - a) * k) / 4 - 0.04, 0.95, z0 - 0.24, a + ((c - a) * k) / 4 + 0.04, 3.5, z0 - 0.12);
      tx('warmWood', a, 2.6, z0 - 0.24, c, 2.68, z0 - 0.12);
      at = c;
    });
    wall(at, r1, 0, H, 'house-front-z');
    solidT(T, 'girderRed', r0 - 0.5, 0, F, r0, H, z1 + 0.5, 'house-west', { boxUvScale: 0.3 });
    solidT(T, 'girderRed', r1, 0, F, r1 + 0.5, H, z1 + 0.5, 'house-east', { boxUvScale: 0.3 });
    solidT(T, 'girderRed', r0, 0, z1, r1, H, z1 + 0.5, 'house-south', { boxUvScale: 0.3 });
    tx('ivory', r0, 0, z0, r0 + 0.05, H, z1, { ...FLAT, boxUvScale: 0.4 });
    tx('ivory', r1 - 0.05, 0, z0, r1, H, z1, { ...FLAT, boxUvScale: 0.4 });
    tx('ivory', r0, 0, z1 - 0.05, r1, H, z1, { ...FLAT, boxUvScale: 0.4 });
    for (const [a, c, u, v] of [[r0, r1, z1 - 0.12, z1 - 0.04], [r0 + 0.04, r0 + 0.12, z0, z1], [r1 - 0.12, r1 - 0.04, z0, z1]]) {
      tx('warmWood', a, 0, u, c, 1.3, v, { boxUvScale: 0.5 });
      tx('brass', a - 0.01, 1.3, u - 0.02, c + 0.01, 1.36, v + 0.02, NO_SHADOW);
    }
    tx('warmWood', r0 - 0.5, H, F, r1 + 0.5, H + 0.2, z1 + 0.5, { boxUvScale: 0.3 });
    for (let x = r0 + 3; x < r1; x += 5) tx('warmWood', x - 0.12, H - 0.35, z0, x + 0.12, H, z1, { boxUvScale: 0.5 });
    push(T, 'slate', new THREE.CylinderGeometry(0.5, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4), { pos: [X((r0 + r1) / 2), H + 1.9, (F + z1) / 2], scale: [r1 - r0 + 2.4, 3.4, z1 - F + 2.4], boxUvScale: 0.3, receiveShadow: true });
    // Awning over the stop, its posts and bench, the clock.
    push(T, 'tramGreen', new THREE.BoxGeometry(18, 0.1, 2.0), { pos: [X(1713), 3.75, 7.7], rot: [0.12, 0, 0] });
    for (const x of [1704.6, 1709.4, 1717, 1721.4]) {
      t.b.cyl(T, 'girderGreen', X(x), 1.8, 7.06, 0.05, 0.08, 3.6, 10);
      col(T, X(x) - 0.08, 0, 6.98, X(x) + 0.08, 3.6, 7.14, `stop-post-${x}`, 'column');
    }
    t.b.cyl(T, 'brass', X(1718.8), 2.9, F - 0.12, 0.42, 0.42, 0.14, 24, { rot: [Math.PI / 2, 0, 0] });
    t.b.cyl(T, 'ivory', X(1718.8), 2.9, F - 0.2, 0.36, 0.36, 0.04, 24, { rot: [Math.PI / 2, 0, 0], ...NO_SHADOW });
    bar2(t.b, X(1718.8), 2.9, F - 0.23);
    boards.add(t.group, ['HARBOUR BRIDGE', 'TRAMS TO THE EAST SHORE'], 5.2, X(1734), 4.7, F - 0.02, Math.PI, { bg: '#1c3a2c', fg: '#f2e2b8', accent: '#d2a552', serif: true });
    boards.add(t.group, ['6 OCTOBER 2411', 'BRIDGE LIFTS AT HALF PAST FOUR'], 3.4, X(1723), 3.4, z1 - 0.14, Math.PI, { bg: '#1c3a2c', fg: '#f2e2b8', accent: '#d2a552', serif: true });
    // Benches, the ticket counter, lamps, a stove.
    for (const c of COVER.filter((k) => k.kind === 'bench')) {
      const [a, e] = [L(c.minX), L(c.maxX)];
      col(T, c.minX, 0, c.minZ, c.maxX, c.h, c.maxZ, `cover-${c.id}`, 'cover');
      const mid = (c.minZ + c.maxZ) / 2;
      tx('warmWood', a, 0.4, c.minZ, e, 0.48, c.maxZ, { boxUvScale: 0.8 });
      tx('warmWood', a, 0.48, mid - 0.05, e, c.h, mid + 0.05, { boxUvScale: 0.8 });
      for (const x of [a, (a + e) / 2 - 0.05, e - 0.1]) tx('girderGreen', x, 0, c.minZ + 0.05, x + 0.1, 0.42, c.maxZ - 0.05);
    }
    const [u0, u1] = [L(COUNTER.minX), L(COUNTER.maxX)];
    solidT(T, 'warmWood', u0, 0, z0, u1, COUNTER.h, COUNTER.maxZ, 'counter', { boxUvScale: 0.5 }, 'cover');
    col(T, COUNTER.minX, COUNTER.h, z0, COUNTER.maxX, 2.9, COUNTER.maxZ, 'counter-screen', 'bound', { seeThrough: true });
    tx('brass', u0 - 0.06, COUNTER.h, z0, u1 + 0.06, COUNTER.h + 0.05, COUNTER.maxZ, NO_SHADOW);
    for (let z = z0 + 0.4; z < COUNTER.maxZ; z += 0.22) t.b.cyl(T, 'brass', X((u0 + u1) / 2), 2.0, z, 0.012, 0.012, 1.7, 6, NO_SHADOW);
    tx('warmWood', u0 + 0.3, 2.8, z0, u1 - 0.3, 2.95, COUNTER.maxZ, { boxUvScale: 0.6 });
    for (const [x, z] of [[1717, 17], [1737, 16]]) {
      t.b.cyl(T, 'brass', X(x), 5.1, z, 0.02, 0.02, 2.4, 6, NO_SHADOW);
      t.b.cyl(T, 'tramGreen', X(x), 4.06, z, 0.1, 0.46, 0.26, 18, NO_SHADOW);
      t.b.cyl(T, 'lanternGlow', X(x), 3.9, z, 0.17, 0.13, 0.14, 12, GHOST);
    }
    t.b.cyl(T, 'girderDark', X(1710.2), 0.6, 21.8, 0.34, 0.4, 1.2, 16);
    t.b.cyl(T, 'girderDark', X(1710.2), 3.9, 21.8, 0.09, 0.09, 5.4, 10);
    t.b.vis(T, 'emberGlow', X(1710.54), 0.4, 21.66, X(1710.6), 0.62, 21.94, GHOST);
    col(T, X(1709.8), 0, 21.4, X(1710.6), 1.3, 22.2, 'stove', 'cover');
  }

  // =================================================================================================
  // The overlook: 2650's perimeter of Block 17, x 2990 to 3090
  // =================================================================================================
  {
    const n = chunk('overlook-now', 2900, 3200);
    const solid = solidIn(n.b);
    const { cyl, bar } = n.b;
    const nx = (mat, x0, y0, z0, x1, y1, z1, o) => n.b.vis(N, mat, X(x0), y0, z0, X(x1), y1, z1, o);
    const FACE = 3084;
    // The block's own wall: courses of slab with lit slits, and the way in, shut.
    for (const s of [-1, 1]) solid(N, 'ribSteel', FACE, 0, side(s, 1.5, DECK_HALF + 0.4)[0], FACE + 2, 7.4, side(s, 1.5, DECK_HALF + 0.4)[1], `block-17-${s}`, { boxUvScale: 0.28 });
    solid(N, 'ribSteel', FACE, 3, -1.5, FACE + 2, 7.4, 1.5, 'block-17-top', { boxUvScale: 0.28 });
    // A lit hallway behind the door.
    nx('warmHall', FACE + 5.6, 0, -1.5, FACE + 5.7, 3, 1.5, GHOST);
    for (const s of [-1, 1]) nx('ivory', FACE + 2, 0, side(s, 1.5, 1.7)[0], FACE + 5.6, 3, side(s, 1.5, 1.7)[1], { ...FLAT, boxUvScale: 0.4 });
    nx('spineDeck', FACE, -0.3, -1.6, FACE + 5.6, 0, 1.6, FLAT);
    nx('ivory', FACE + 2, 3, -1.6, FACE + 5.6, 3.1, 1.6, FLAT);
    nx('sodiumLamp', FACE + 2.6, 2.9, -0.5, FACE + 4.6, 2.97, 0.5, GHOST);
    for (let k = 0; k < 5; k++) {
      const y = -34 + k * 13;
      if (y < 7 && y + 13 > 0) {
        for (const s of [-1, 1]) nx('spineWall', FACE, y, side(s, 7.4, 46)[0], FACE + 16, y + 12.6, side(s, 7.4, 46)[1], { ...FAR, receiveShadow: true, boxUvScale: 0.1 });
      } else nx('spineWall', FACE + (y > 0 ? 1.4 : 0), y, -46, FACE + 16, y + 12.6, 46, { ...FAR, receiveShadow: true, boxUvScale: 0.1 });
      nx('ribSteel', FACE - 0.7, y + 12.2, -46, FACE + 1, y + 13, 46, { ...FAR, boxUvScale: 0.2 });
      for (let i = 0; i < 22; i++) {
        const z = -44 + rand() * 88;
        if (Math.abs(z) < 9 && y < 8) continue;
        const wy = y + 2 + Math.floor(rand() * 3) * 3.4;
        nx(rand() < 0.75 ? 'deepLight' : 'coldTube', FACE - 0.1 + (y > 7 ? 1.4 : 0), wy, z, FACE + (y > 7 ? 1.4 : 0), wy + 0.5, z + 1.2, GHOST);
      }
    }
    nx('ribSteel', FACE - 0.4, 3.02, -2.3, FACE, 3.9, 2.3, { bevel: 0.08, boxUvScale: 0.4 });
    nx('sodiumLamp', FACE - 0.44, 3.2, -1.2, FACE - 0.4, 3.32, 1.2, GHOST);
    for (const s of [-1, 1]) {
      const [a, c] = side(s, 1.52, 2.3);
      nx('ribSteel', FACE - 0.4, 0, a, FACE, 3.1, c, { bevel: 0.08, boxUvScale: 0.4 });
      nx('safetyYellow', FACE - 0.43, 0.05, side(s, 1.56, 1.76)[0], FACE - 0.4, 3.0, side(s, 1.56, 1.76)[1], NO_SHADOW);
      nx('trayPaint', FACE - 0.16, 0.6, side(s, 3.0, 6.4)[0], FACE, 5.6, side(s, 3.0, 6.4)[1], { bevel: 0.08, boxUvScale: 0.35 });
      nx('sodiumLamp', FACE - 0.9, 6.7, side(s, 5.0, 6.4)[0], FACE - 0.6, 6.9, side(s, 5.0, 6.4)[1], GHOST);
    }
    boards.add(n.group, ['BLOCK 17', 'TIER 3 / RESIDENTS ONLY'], 5.6, X(FACE) - 0.18, 4.95, 0, EASTWARD, { bg: '#161a1c', fg: '#e8edf0', accent: '#ffa63c' });
    screens.push({ x: X(3079), y: 5.2, z: -12.2, w: 8.4, yaw: EASTWARD + 0.35 });
    // Pylons that hold the platform up, cables, floodlights on masts; an old checkpoint.
    for (const x of [3000, 3040]) for (const s of [-1, 1]) {
      nx('ribSteel', x - 0.6, -30, side(s, 8.2, 9.6)[0], x + 0.6, 9, side(s, 8.2, 9.6)[1], { boxUvScale: 0.28 });
      bar(N, 'wireDark', [X(x), 8.8, s * 8.9], [X(x + 40), 6.4, s * 8.6], 0.09, NO_SHADOW);
      nx('pipeDark', x - 0.9, 8.6, side(s, 7.0, 9.8)[0], x + 0.9, 9.0, side(s, 7.0, 9.8)[1]);
      nx('coldTube', x - 0.7, 8.5, side(s, 7.0, 7.6)[0], x + 0.7, 8.6, side(s, 7.0, 7.6)[1], GHOST);
    }
    for (const [x, z] of [[3066, -5.9], [3066, 5.9]]) {
      nx('spineWall', x, 0, z - 1.3, x + 1, 0.9, z + 1.3, { bevel: 0.1, boxUvScale: 0.4 });
      col(N, X(x), 0, z - 1.3, X(x + 1), 0.9, z + 1.3, `check-${x}-${z}`, 'cover');
    }
    cyl(N, 'beaconRed', X(3066.5), 1.1, -5.9, 0.12, 0.14, 0.3, 12, GHOST);
    for (const [y, z0, z1] of [[-22, -40, -12], [-30, 12, 44]]) {
      nx('spineDark', 2980, y - 1, z0, FACE, y, z1, { ...FAR, boxUvScale: 0.08 });
      for (let i = 0; i < 14; i++) nx(rand() < 0.7 ? 'deepLight' : 'coldTube', 2984 + rand() * 94, y + 0.1, z0 + 1 + rand() * (z1 - z0 - 3), 2986 + rand() * 94, y + 0.3, z0 + 2 + rand() * (z1 - z0 - 3), GHOST);
    }
  }

  // --- Lockers: ammunition and first aid ---
  const lamps = {};
  for (const c of CACHES) {
    const layer = c.timeline === 1 ? N : T;
    const x = c.x - ORIGIN_X;
    const ch = chunk(`cache-${c.id}`, x - 60, x + 60);
    const back = c.z > 0 ? 1 : -1;
    const m = layer === N ? 'trayPaint' : 'tramGreen';
    ch.b.vis(layer, m, c.x - 0.6, 0, c.z - 0.34, c.x + 0.6, 0.82, c.z + 0.34, { bevel: 0.05, boxUvScale: 0.7 });
    ch.b.vis(layer, layer === N ? 'pipeDark' : 'brass', c.x - 0.62, 0.5, c.z - 0.36, c.x + 0.62, 0.58, c.z + 0.36, NO_SHADOW);
    ch.b.push(layer, m, new THREE.BoxGeometry(1.2, 0.08, 0.68), { pos: [c.x, 1.12, c.z + back * 0.3], rot: [back * 1.1, 0, 0] });
    col(layer, c.x - 0.6, 0, c.z - 0.34, c.x + 0.6, 0.84, c.z + 0.34, `cache-${c.id}`, 'cover');
    const group = new THREE.Group();
    ch.group.add(group);
    const lampB = ch.extra(group);
    lampB.vis(layer, 'aidGreen', c.x - 0.45, 0.84, c.z - 0.2, c.x + 0.45, 0.88, c.z - 0.12, GHOST);
    lampB.vis(layer, 'aidGreen', c.x - 0.2, 0.62, c.z - back * 0.36 - 0.01, c.x + 0.2, 0.7, c.z - back * 0.36 + 0.01, GHOST);
    lampB.vis(layer, 'aidGreen', c.x - 0.04, 0.6, c.z - back * 0.365 - 0.01, c.x + 0.04, 0.76, c.z - back * 0.365 + 0.01, GHOST);
    lamps[c.id] = group;
  }
  return { cacheLamps: lamps };
}

/** Clock hands at half past four, on a face that looks to -z. */
function bar2(b, x, y, z) {
  b.push(T, 'wireDark', new THREE.BoxGeometry(0.03, 0.28, 0.01), { pos: [x, y - 0.13, z], ...NO_SHADOW });
  b.push(T, 'wireDark', new THREE.BoxGeometry(0.03, 0.2, 0.01), { pos: [x - 0.07, y - 0.07, z], rot: [0, 0, -0.78], ...NO_SHADOW });
}
