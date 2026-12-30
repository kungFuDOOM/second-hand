/**
 * 2650: the Tier 3 Commons, a market square at the bottom of a canyon of ration blocks. The walls are one 10 m bay, 46 m
 * tall, drawn round the square in two versions; the panes and the people behind them are windows.js. What stands on the
 * floor stands where layout.js says; the rest is wear: lanes the Bulwark has beaten into the slab, dead planters, notices.
 */
import * as THREE from 'three';
import { FLAT, GHOST, N, NO_SHADOW, placeAt, prefab } from '../transit/build.js';
import { ARMOR, BLOCK_H, CACHES, COVER, DOORS, FOOT_Z, NOW, ORIGIN_X, STAIRS, TERRACE } from './layout.js';
import { CELL } from './windows.js';

const X = (x) => ORIGIN_X + x;
const BIG = { boxUvScale: 0.2 };

/** One bay of a block, its face at z 0 and looking to +z. */
const bay = (kind) => (b) => {
  const { vis, cyl, bar } = b;
  const far = { ...FLAT, ...BIG };
  vis(N, 'blockWall', -5, 0, -0.6, 5, BLOCK_H, 0, far);
  // The pier between two bays, stepped, and a plinth that has been driven into for a century.
  vis(N, 'blockWall', -5.55, 0, 0, -4.45, BLOCK_H, 0.95, { ...BIG, bevel: 0.05 });
  vis(N, 'blockDark', -5.25, 0, 0.9, -4.75, BLOCK_H - 3, 1.25, far);
  vis(N, 'blockDark', -4.5, 0, 0, 4.5, 1.1, 0.45, { ...BIG, bevel: 0.05 });
  vis(N, 'safetyYellow', -4.5, 1.1, 0.02, 4.5, 1.34, 0.08, { ...FLAT, boxUvScale: 0.5 });
  for (let r = 0; r < 9; r++) {
    const y = CELL.from + r * CELL.h;
    const deep = kind === 1 && r % 3 === 1 ? 1.5 : 0.72;
    vis(N, r % 3 === 1 ? 'blockWall' : 'blockDark', -4.6, y - 0.38, 0, 4.6, y, deep, { ...BIG, castShadow: false });
    if (deep > 1) {
      vis(N, 'corrugated', -4.5, y, deep - 0.08, 4.5, y + 0.95, deep, { ...NO_SHADOW, boxUvScale: 0.5 });
      for (const x of [-2.1, 1.7]) vis(N, x > 0 ? 'cloth' : 'canvasBlue', x - 0.7, y + 0.2, deep + 0.005, x + 0.5, y + 1.12, deep + 0.04, NO_SHADOW);
    }
    for (let c = 0; c < 4; c++) {
      const x = -3.75 + c * CELL.w;
      const id = (r * 7 + c * 5 + kind * 3) % 11;
      if (id < 3) vis(N, 'trayPaint', x - 0.5, y + 0.12, 0, x + 0.42, y + 0.8, 0.5, { ...NO_SHADOW, boxUvScale: 0.6 }); // a cooler under the window
      if (id === 5) bar(N, 'pipeDark', [x + 1.2, y + 0.1, 0.12], [x + 1.2, y + CELL.h - 0.4, 0.12], 0.14, NO_SHADOW);
      if (id === 8) vis(N, 'corrugated', x - 0.95, y + 1.0, 0.02, x + 0.95, y + 3.5, 0.1, { ...NO_SHADOW, boxUvScale: 0.6 }); // boarded up
    }
  }
  const px = kind ? 4.1 : -4.1;
  for (const o of [0, 0.34]) cyl(N, o ? 'rust' : 'pipeDark', px + o, BLOCK_H / 2, 0.86, 0.13, 0.13, BLOCK_H, 8, NO_SHADOW);
  for (let y = 7; y < BLOCK_H; y += 6.5) vis(N, 'legSteel', px - 0.24, y, 0.6, px + 0.6, y + 0.16, 1.05, NO_SHADOW);
  vis(N, 'blockDark', -5, BLOCK_H - 1.2, 0, 5, BLOCK_H, 1.7, far);
};

const doorway = (b, d, boards, group) => {
  const { vis } = b;
  const s = d.out;
  const zz = (a, c) => [d.z + Math.min(s * a, s * c), d.z + Math.max(s * a, s * c)];
  const [z0, z1] = zz(-0.1, 0.62);
  for (const e of [-1, 1]) {
    vis(N, 'blockDark', d.x + e * d.half + (e < 0 ? -0.7 : 0), d.y, z0, d.x + e * d.half + (e < 0 ? 0 : 0.7), d.y + d.h + 0.7, z1, { ...BIG, bevel: 0.06 });
    const [y0, y1] = zz(0.6, 0.66);
    vis(N, 'safetyYellow', d.x + e * (d.half + 0.35) - 0.2, d.y + 0.1, y0, d.x + e * (d.half + 0.35) + 0.2, d.y + d.h + 0.4, y1, FLAT);
  }
  vis(N, 'blockDark', d.x - d.half, d.y + d.h, z0, d.x + d.half, d.y + d.h + 0.7, z1, { ...BIG, bevel: 0.06 });
  const [g0, g1] = zz(0.04, 0.12);
  vis(N, 'warmHall', d.x - d.half, d.y, g0, d.x + d.half, d.y + d.h, g1, GHOST); // the hall behind it, seen when the leaf goes up
  const [w0, w1] = zz(0.12, 0.2);
  for (const e of [-0.45, 0.3]) vis(N, 'blockDark', d.x + e * d.half - 0.1, d.y, w0, d.x + e * d.half + 0.1, d.y + d.h, w1, NO_SHADOW);
  boards.add(group, [`BLOCK ${d.block}`, 'RATIONS 0600 TO 0640'], d.half * 2, d.x, d.y + d.h + 1.45, d.z + s * 0.16, s > 0 ? 0 : Math.PI, { bg: '#10161a', fg: '#dfe6e6', accent: '#ff9a4a' });
};

export function createCommons({ kit, mats, b, group, boards, col, rand, screens }) {
  const { vis, cyl, bar, pipeX, pipeZ } = b;
  const pools = [];
  const cones = [];
  const cacheLamps = {};

  // --- The walls ---------------------------------------------------------------------------------------------
  const places = [[], []];
  const put = (x, z, yaw, i) => places[i % 2].push(placeAt(x, 0, z, yaw));
  for (let i = 0; i < 13; i++) {
    put(X(5 + i * 10), -34, 0, i);
    put(X(5 + i * 10), 34, Math.PI, i + 1);
  }
  for (let i = 0; i < 7; i++) {
    put(X(0), -30 + i * 10, Math.PI / 2, i);
    put(X(130), -30 + i * 10, -Math.PI / 2, i + 1);
  }
  const walls = [];
  [0, 1].forEach((kind) => {
    for (const p of prefab(kit, mats, bay(kind))) {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, places[kind].length);
      mesh.name = `l7-bay-${kind}`;
      mesh.layers.mask = p.layer;
      mesh.castShadow = false; // the key comes over the top of them
      mesh.receiveShadow = p.receiveShadow;
      mesh.frustumCulled = false;
      places[kind].forEach((m, i) => mesh.setMatrixAt(i, m));
      walls.push(mesh);
    }
  });
  col(N, X(-1), -1, -36, X(131), BLOCK_H, -34, 'north');
  col(N, X(-1), -1, 34, X(131), BLOCK_H, 36, 'south');
  col(N, X(-2), -1, -36, X(0), BLOCK_H, 36, 'west');
  col(N, X(130), -1, -36, X(132), BLOCK_H, 36, 'east');

  // --- The floor -----------------------------------------------------------------------------------------------
  vis(N, 'commons', X(-1), -0.6, -35, X(131), 0, 35, { castShadow: false, boxUvScale: 0.17 });
  col(N, X(-2), -3, -36, X(132), 0, 36, 'floor', 'floor');
  for (const z of [-9.4, 9.4]) {
    vis(N, 'grate', X(0), 0, z - 0.42, X(130), 0.012, z + 0.42, { ...FLAT, boxUvScale: 0.7 });
    for (const e of [-0.5, 0.5]) vis(N, 'blockDark', X(0), 0, z + e - 0.08, X(130), 0.03, z + e + 0.08, FLAT);
  }
  for (const z of [-20, 20]) for (let x = 46; x < 128; x += 6) vis(N, 'safetyYellow', X(x), 0.002, z - 0.14, X(x + 3.6), 0.01, z + 0.14, { ...FLAT, boxUvScale: 0.5 });
  // Where it has walked before: round dents in two lanes, cracked at the rim.
  for (let i = 0; i < 26; i++) {
    const x = X(34 + i * 3.7 + rand() * 1.6);
    const z = (i % 2 ? 1 : -1) * (FOOT_Z + (rand() - 0.5) * 1.1);
    cyl(N, 'blockDark', x, 0.008, z, 1.75, 1.95, 0.02, 18, FLAT);
    cyl(N, 'soil', x, 0.012, z, 1.25, 1.35, 0.02, 14, FLAT);
    for (let k = 0; k < 5; k++) {
      const a = rand() * 6.28;
      const r = 1.9 + rand() * 0.7;
      b.batcher.addBox(N, 'blockDark', x + Math.cos(a) * r, 0.04, z + Math.sin(a) * r, 0.3 + rand() * 0.5, 0.1, 0.24 + rand() * 0.3, { rot: [rand() * 0.3, a, rand() * 0.3], ...NO_SHADOW });
    }
  }

  // --- The terrace of Block 17, and the stairs down ---------------------------------------------------------------
  const t = TERRACE;
  vis(N, 'blockWall', t.minX, 0, t.minZ, t.maxX, t.y - 0.02, t.maxZ, BIG);
  vis(N, 'commons', t.minX, t.y - 0.05, t.minZ, t.maxX, t.y, t.maxZ, { ...FLAT, boxUvScale: 0.24 });
  vis(N, 'blockDark', t.minX, t.y - 0.6, t.maxZ - 0.1, t.maxX, t.y + 0.12, t.maxZ + 0.35, { ...BIG, bevel: 0.05 });
  for (let x = 6; x < 34; x += 7) {
    vis(N, 'blockDark', X(x), 0, -20.05, X(x + 1.1), t.y - 0.5, -19.3, { ...BIG, bevel: 0.06 });
    vis(N, 'corrugated', X(x + 1.6), 0.1, -20.02, X(x + 6.4), 3.6, -19.92, { boxUvScale: 0.4 }); // shuttered stalls under it
    vis(N, 'coldTube', X(x + 3.2), 4.1, -19.9, X(x + 4.8), 4.2, -19.8, GHOST);
    pools.push({ at: [X(x + 4), 0, -17.6], n: [0, 1, 0], r: [4.4, 2.8], color: '#9ad4ff', gain: 1.0 });
  }
  col(N, t.minX - 4, -1, t.minZ - 1, t.maxX, t.y, t.maxZ, 'terrace', 'floor');
  vis(N, 'blockWall', X(0), 0, -34, X(4), 14, -20, BIG); // the corner tower
  col(N, X(-1), 0, -35, X(4), 14, -20, 'corner');
  const railing = (x0, x1, z, y) => {
    for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 2.4))) vis(N, 'legSteel', x - 0.05, y, z - 0.05, x + 0.05, y + 1.1, z + 0.05, { boxUvScale: 0.8 });
    for (const h of [0.55, 1.08]) pipeX(N, h > 1 ? 'safetyYellow' : 'legSteel', x0, x1, y + h, z, 0.045, { seg: 6 });
  };
  railing(t.minX, t.maxX, -20.12, t.y);
  col(N, t.minX, t.y, -20.3, t.maxX, t.y + 1.1, -20, 'terrace-rail', 'bound', { seeThrough: true });
  railing(X(4.2), X(4.3), -20.12, t.y);
  // North part of the terrace's east edge, beside the stairs.
  for (const [z0, z1] of [[-33.9, -26], [-22, -20.2]]) {
    pipeZ(N, 'safetyYellow', z0, z1, X(33.9), t.y + 1.08, 0.045, { seg: 6 });
    pipeZ(N, 'legSteel', z0, z1, X(33.9), t.y + 0.55, 0.045, { seg: 6 });
    for (const z of [z0 + 0.05, (z0 + z1) / 2, z1 - 0.05]) vis(N, 'legSteel', X(33.85), t.y, z - 0.05, X(33.95), t.y + 1.1, z + 0.05);
    col(N, X(33.8), t.y, z0, X(34), t.y + 1.1, z1, `edge-${z0}`, 'bound', { seeThrough: true });
  }
  const step = (STAIRS.maxX - STAIRS.minX) / STAIRS.steps;
  for (let i = 0; i < STAIRS.steps; i++) {
    const y = t.y - (i + 1) * (t.y / STAIRS.steps);
    const x = STAIRS.minX + i * step;
    if (y > 0.01) {
      vis(N, 'blockDark', x, 0, STAIRS.minZ, x + step, y, STAIRS.maxZ, { ...BIG, castShadow: i % 4 === 0 });
      vis(N, 'safetyYellow', x + step - 0.07, y - 0.05, STAIRS.minZ, x + step + 0.004, y + 0.004, STAIRS.maxZ, { ...FLAT, boxUvScale: 0.5 });
      col(N, x, -1, STAIRS.minZ, x + step, y, STAIRS.maxZ, `stair-${i}`, 'floor');
    }
  }
  for (const z of [STAIRS.minZ - 0.15, STAIRS.maxZ + 0.15]) {
    bar(N, 'blockDark', [X(34), t.y - 0.3, z], [X(44), -0.3, z], [0.9, 0.3], BIG);
    bar(N, 'safetyYellow', [X(34), t.y + 1.0, z], [X(44), 1.0, z], 0.08);
    for (let i = 0; i <= 4; i++) vis(N, 'legSteel', X(34 + i * 2.5) - 0.04, t.y - i * 1.5 - 0.1, z - 0.04, X(34 + i * 2.5) + 0.04, t.y - i * 1.5 + 1.0, z + 0.04);
    for (let i = 0; i < 5; i++) col(N, X(34 + i * 2), 0, z - 0.15, X(36 + i * 2), t.y - i * 1.2 + 0.9, z + 0.15, `stair-rail-${z}-${i}`, 'bound', { seeThrough: true });
  }
  // On the terrace: ration crates, the cutters' bench and the rack the lance hangs on.
  for (const [x, z, w, h, d] of [[25.4, -33, 1.9, 1.1, 1.4], [25.8, -33.1, 1.1, 1.9, 1.0], [7, -32.8, 1.6, 1.2, 1.4]]) {
    vis(N, 'trayPaint', X(x) - w / 2, t.y, z - d / 2, X(x) + w / 2, t.y + h, z + d / 2, { bevel: 0.05 });
    vis(N, 'safetyYellow', X(x) - w / 2 - 0.01, t.y + h * 0.4, z - d / 2 - 0.01, X(x) + w / 2 + 0.01, t.y + h * 0.55, z + d / 2 + 0.01, NO_SHADOW);
    col(N, X(x) - w / 2, t.y, z - d / 2, X(x) + w / 2, t.y + h, z + d / 2, `crate-${x}`, 'cover');
  }
  {
    const [x, z] = [X(20), -29];
    vis(N, 'legSteel', x - 1.5, t.y, z - 0.35, x + 1.5, t.y + 0.86, z + 0.25, { bevel: 0.04 });
    vis(N, 'hazardOrange', x - 1.55, t.y + 0.86, z - 0.4, x + 1.55, t.y + 0.94, z + 0.3, { bevel: 0.03 });
    vis(N, 'corrugated', x - 1.5, t.y + 0.94, z - 0.4, x + 1.5, t.y + 2.4, z - 0.3, { boxUvScale: 0.5 });
    vis(N, 'coldTube', x - 0.9, t.y + 2.26, z - 0.28, x + 0.9, t.y + 2.34, z - 0.18, GHOST);
    for (const s of [-0.95, 0.9]) cyl(N, s < 0 ? 'hazardOrange' : 'trayPaint', x + s, t.y + 1.3, z - 0.1, 0.13, 0.13, 0.72, 14); // gas bottles
    col(N, x - 1.55, t.y, z - 0.4, x + 1.55, t.y + 2.4, z + 0.3, 'rack', 'cover');
    boards.add(group, ['DOOR CUTTERS', 'BLOCK 17 RESIDENTS COMMITTEE'], 2.2, x, t.y + 2.75, z - 0.33, 0, { bg: '#7a2c10', fg: '#ffe6cc', accent: '#ffb27a' });
  }

  // --- Doors, notices, numbers ------------------------------------------------------------------------------------
  for (const d of DOORS) doorway(b, d, boards, group);
  const big = { bg: '#14191c', fg: '#c9d2d2', accent: '#ff8a3a' };
  boards.add(group, ['17', 'TIER 3'], 7, X(24), 13.4, -32.6, 0, big);
  boards.add(group, ['16', 'TIER 3'], 7, X(74), 11.6, -32.6, 0, big);
  boards.add(group, ['15', 'TIER 3'], 7, X(104), 11.6, -32.6, 0, big);
  boards.add(group, ['18', 'TIER 3'], 7, X(46), 11.6, 32.6, Math.PI, big);
  boards.add(group, ['19', 'TIER 3'], 7, X(96), 11.6, 32.6, Math.PI, big);
  boards.add(group, ['TIER 3 COMMONS', 'MARKET DAY SUSPENDED'], 11, X(128.6), 9.5, 0, -Math.PI / 2, big);
  screens.push({ x: X(58), y: 8.6, z: -31.6, w: 9, yaw: 0 }, { x: X(88), y: 9.2, z: -31.6, w: 9, yaw: 0 }, { x: X(70), y: 9.4, z: 31.6, w: 9, yaw: Math.PI }, { x: X(114), y: 8.8, z: 31.6, w: 9, yaw: Math.PI });

  // --- Cover, as in layout.js -----------------------------------------------------------------------------------------
  for (const c of COVER) {
    const [cx, cz] = [(c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2];
    if (c.kind === 'barrier') {
      vis(N, 'blockWall', c.minX, 0, c.minZ, c.maxX, 0.4, c.maxZ, { ...BIG, bevel: 0.08 });
      vis(N, 'blockWall', c.minX + 0.05, 0.3, cz - 0.24, c.maxX - 0.05, c.h, cz + 0.24, { ...BIG, bevel: 0.1 });
      for (const s of [-1, 1]) vis(N, 'safetyYellow', c.minX + 0.12, 0.62, cz + s * 0.245 - 0.008, c.maxX - 0.12, 0.98, cz + s * 0.245 + 0.008, { ...FLAT, boxUvScale: 0.5 });
      vis(N, 'beaconRed', c.maxX - 0.3, c.h, cz - 0.07, c.maxX - 0.14, c.h + 0.13, cz + 0.07, GHOST);
    } else if (c.kind === 'planter') {
      vis(N, 'blockWall', c.minX, 0, c.minZ, c.maxX, c.h - 0.1, c.maxZ, { ...BIG, bevel: 0.08 });
      vis(N, 'soil', c.minX + 0.16, c.h - 0.12, c.minZ + 0.16, c.maxX - 0.16, c.h - 0.04, c.maxZ - 0.16, FLAT);
      for (let i = 0; i < 9; i++) {
        const [x, z] = [c.minX + 0.4 + rand() * (c.maxX - c.minX - 0.8), c.minZ + 0.35 + rand() * (c.maxZ - c.minZ - 0.7)];
        bar(N, 'timberDark', [x, c.h - 0.1, z], [x + (rand() - 0.5) * 0.5, c.h + 0.3 + rand() * 0.75, z + (rand() - 0.5) * 0.5], 0.045);
      }
      for (const s of [-1, 1]) pipeX(N, 'pipeDark', c.minX + 0.2, c.maxX - 0.2, c.h, cz + s * 0.5, 0.04, { seg: 6 });
      vis(N, 'coldTube', c.minX + 0.5, c.h + 1.06, cz - 0.05, c.maxX - 0.5, c.h + 1.12, cz + 0.05, GHOST);
      for (const e of [c.minX + 0.3, c.maxX - 0.3]) vis(N, 'legSteel', e - 0.05, c.h - 0.1, cz - 0.05, e + 0.05, c.h + 1.14, cz + 0.05);
      pools.push({ at: [cx, 0, cz], n: [0, 1, 0], r: [4.4, 3.6], color: '#9ad4ff', gain: 0.85 });
    } else {
      vis(N, 'corrugated', c.minX, 0, c.minZ, c.maxX, 2.3, c.maxZ, { boxUvScale: 0.4, bevel: 0.05 });
      vis(N, 'hazardOrange', c.minX - 0.3, 2.3, c.minZ - 0.3, c.maxX + 0.3, 2.55, c.maxZ + 0.3, { bevel: 0.06 });
      vis(N, 'blockDark', c.minX + 0.4, 2.55, c.minZ + 0.4, c.maxX - 0.4, c.h, c.maxZ - 0.4, NO_SHADOW);
      const s = cz > 0 ? -1 : 1;
      const face = s > 0 ? c.maxZ : c.minZ;
      vis(N, 'sodiumLamp', c.minX + 0.5, 2.12, face - 0.03, c.maxX - 0.5, 2.2, face + 0.03, GHOST);
      boards.add(group, ['WATER 2 L', 'CARD AND BOTTLE'], 2.4, cx, 1.35, face + s * 0.03, s > 0 ? 0 : Math.PI, { bg: '#12303a', fg: '#d8eef2', accent: '#7fd4ff' });
      pools.push({ at: [cx, 0, face + s * 1.6], n: [0, 1, 0], r: [3.6, 2.6], color: '#ff9a3c', gain: 1.4 });
    }
    col(N, c.minX, 0, c.minZ, c.maxX, c.h, c.maxZ, c.id, c.h > 2 ? 'wall' : 'cover');
  }

  // --- Lamps on the walls, bridges over the square, cables ----------------------------------------------------------------
  const lamp = (x, y, z, s, kind) => {
    const amber = kind === 'amber';
    bar(N, 'legSteel', [x, y + 0.5, z], [x, y + 0.35, z + s * 1.7], 0.12);
    vis(N, 'legSteel', x - 0.55, y + 0.1, z + s * 1.7 - 0.24, x + 0.55, y + 0.36, z + s * 1.7 + 0.24, { bevel: 0.05 });
    vis(N, amber ? 'sodiumLamp' : 'coldTube', x - 0.45, y + 0.04, z + s * 1.7 - 0.18, x + 0.45, y + 0.11, z + s * 1.7 + 0.18, GHOST);
    const color = amber ? '#ff9236' : '#9ad4ff';
    pools.push({ at: [x, 0, z + s * 3], n: [0, 1, 0], r: [6.4, 4.8], color, gain: 1.6 }, { at: [x, y - 2.6, z + s * 0.05], n: [0, 0, s], r: [3.6, 4.2], color, gain: 1.5 });
    for (const across of [[1, 0], [0, 1]]) cones.push({ top: [x, y, z + s * 1.7], bottom: [x, 0.05, z + s * 2.6], width: 0.7, spread: 7, color, gain: 0.07, across });
  };
  [[56, 'amber'], [66, 'cold'], [84, 'amber'], [94, 'cold'], [114, 'amber'], [124, 'cold']].forEach(([x, k]) => lamp(X(x), 6.6, -34 + 0.9, 1, k));
  [[14, 'cold'], [30, 'amber'], [56, 'cold'], [82, 'cold'], [106, 'amber'], [122, 'cold']].forEach(([x, k]) => lamp(X(x), 6.8, 34 - 0.9, -1, k));
  for (const [x, y] of [[17, 27], [71, 32], [115, 26]]) {
    vis(N, 'blockDark', X(x) - 2, y, -34, X(x) + 2, y + 0.7, 34, { ...FLAT, ...BIG });
    for (const e of [-2, 2]) {
      vis(N, 'corrugated', X(x) + e - 0.08, y + 0.6, -34, X(x) + e + 0.08, y + 3.4, 34, { ...FLAT, boxUvScale: 0.3 });
      for (let z = -30; z <= 30; z += 7.5) vis(N, 'warmHall', X(x) + e * 1.05 - 0.02, y + 1.7, z - 1.1, X(x) + e * 1.05 + 0.02, y + 2.5, z + 1.1, GHOST);
    }
    vis(N, 'blockDark', X(x) - 2.3, y + 3.4, -34, X(x) + 2.3, y + 3.8, 34, { ...FLAT, ...BIG });
    for (let z = -28; z <= 28; z += 8) {
      vis(N, 'beaconRed', X(x) - 0.25, y - 0.14, z - 0.25, X(x) + 0.25, y, z + 0.25, GHOST);
      for (const e of [-1.6, 1.6]) bar(N, 'legSteel', [X(x) + e, y, z - 4], [X(x) + e, y - 1.6, z], 0.24, NO_SHADOW);
    }
    pipeZ(N, 'pipeDark', -34, 34, X(x) + 1.2, y - 0.4, 0.3, NO_SHADOW);
  }
  for (let i = 0; i < 9; i++) {
    const x = 26 + i * 12 + rand() * 5;
    const y = 18 + rand() * 9;
    let last = [X(x), y, -33];
    for (let k = 1; k <= 8; k++) {
      const u = k / 8;
      const at = [X(x + (i % 2 ? 6 : -5) * u), y - 5 * Math.sin(Math.PI * u) + (rand() - 0.5) * 0.2, -33 + 66 * u];
      bar(N, 'wireDark', last, at, 0.07, GHOST);
      last = at;
    }
  }
  // The well in the lid: long bars of cold light standing in the middle of the square.
  for (const x of [40, 62, 84, 106]) {
    for (const across of [[1, 0], [0, 1]]) cones.push({ top: [X(x) + 15, 45, -17], bottom: [X(x), 0.1, 2], width: 7, spread: 1.25, color: '#a9cdf2', gain: 0.05, across });
  }

  // --- Litter ----------------------------------------------------------------------------------------------------------
  for (let i = 0; i < 64; i++) {
    const x = 47 + rand() * 80;
    const z = (rand() > 0.5 ? 1 : -1) * (16.5 + rand() * 15);
    const s = 0.2 + rand() * 0.5;
    b.batcher.addBox(N, ['trayPaint', 'corrugated', 'timberDark', 'cloth'][i % 4], X(x), s * 0.22, z, s * 1.4, s * 0.44, s, { rot: [0, rand() * 6.28, (rand() - 0.5) * 0.2], castShadow: s > 0.4 });
  }
  for (const [x, z] of [[52, 30], [60, 30.6], [88, 30.4], [104, 30.6], [92, -31], [112, -31.4]]) {
    vis(N, 'legSteel', X(x) - 1.1, 0, z - 0.35, X(x) + 1.1, 0.46, z + 0.35, { bevel: 0.04 });
    vis(N, 'timberDark', X(x) - 1.1, 0.46, z - 0.4, X(x) + 1.1, 0.54, z + 0.4);
  }
  // Ammunition and armour points.
  for (const c of CACHES) {
    if (c.timeline !== NOW) continue;
    vis(N, 'trayPaint', c.x - 0.6, c.y, c.z - 0.36, c.x + 0.6, c.y + 0.62, c.z + 0.36, { bevel: 0.05 });
    vis(N, 'safetyYellow', c.x - 0.61, c.y + 0.3, c.z - 0.37, c.x + 0.61, c.y + 0.4, c.z + 0.37, NO_SHADOW);
    const g = new THREE.Group();
    group.add(g);
    cacheLamps[c.id] = { group: g, at: [c.x, c.y + 0.66, c.z], layer: N };
    col(N, c.x - 0.6, c.y, c.z - 0.36, c.x + 0.6, c.y + 0.62, c.z + 0.36, `cache-${c.id}`, 'cover');
  }
  for (const a of ARMOR) if (a.timeline === NOW) vis(N, 'blockDark', a.x - 0.45, a.y, a.z - 0.45, a.x + 0.45, a.y + 0.08, a.z + 0.45, { bevel: 0.02 });

  return {
    walls, pools, cones, cacheLamps,
    // 6 cm off the wall: at 1 cm the depth buffer lost whole walls of windows from across the square.
    windowWalls: [
      { from: [X(0), -33.94], to: [X(130), -33.94], top: BLOCK_H - 1 },
      { from: [X(130), 33.94], to: [X(0), 33.94], top: BLOCK_H - 1 },
      { from: [X(0.06), 35], to: [X(0.06), -35], top: BLOCK_H - 1 },
      { from: [X(129.94), -35], to: [X(129.94), 35], top: BLOCK_H - 1 },
    ],
    smears: [
      { x: X(74), y: 5.2, z: -33.4, out: [0, 1], w: 9, h: 5, n: 16 }, { x: X(104), y: 5.2, z: -33.4, out: [0, 1], w: 10, h: 6, n: 18 },
      { x: X(46), y: 5.0, z: 33.4, out: [0, -1], w: 9, h: 5, n: 14 }, { x: X(96), y: 5.0, z: 33.4, out: [0, -1], w: 10, h: 6, n: 18 },
      { x: X(13), y: 10.2, z: -33.4, out: [0, 1], w: 6, h: 3, n: 9 }, { x: X(129.2), y: 3, z: 14, out: [-1, 0], w: 9, h: 6, n: 14 },
    ],
  };
}
