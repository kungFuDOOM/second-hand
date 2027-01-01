/**
 * 2411: Merrow Riverside Park on 11 October, half an hour before dark. Garden terraces step down the hill to the lawn,
 * a promenade runs along their south side, and beyond it lie the grass, the river and the lit windows of the far bank.
 * On the ground it is the same plan as the way down to Dig Nine.
 */
import * as THREE from 'three';
import { createFoliageClusterGeometry } from '../levelMerrow.js';
import { FLAT, GHOST, NO_SHADOW, T } from '../transit/build.js';
import { CACHES, COVER, GALLERY, NOTICE, PADS, PIT, ROOMS, STEPS_PER_STAIR, THEN, WALLS, X, roomAt } from './layout.js';

const order = (a, b) => [Math.min(a, b), Math.max(a, b)];
const STONE = { boxUvScale: 0.35 };
const PAINT = { bg: '#1f4a38', fg: '#f0e6c8', accent: '#d8b45a', serif: true };
const LEAVES = ['#d0a13a', '#c98a2a', '#a8451f', '#b8651f', '#8d7a2c'];
const FALLEN = ['leafGold', 'leafRust', 'leafOlive'];

export function createParkside({ builders, groups, far, farGroup, boards, rand, pools, leafCard }) {
  const cacheSpots = [];
  const indexAt = (x) => ROOMS.indexOf(roomAt(X(x)));

  /**
   * A tree: a trunk, its limbs and a crown of the same leaf cards the harbour's trees have, in autumn colours. The cards of
   * one room are one draw; `plant` puts them there when everything stands.
   */
  const crowns = new Map();
  const tint = new THREE.Color();
  const tree = (b, x, y, z, h, { cheap = false } = {}) => {
    const home = b === far ? farGroup : groups[builders.indexOf(b)];
    if (!crowns.has(home)) crowns.set(home, { at: [], colors: [], shade: !cheap });
    const { at, colors } = crowns.get(home);
    b.cyl(T, 'treeBark', X(x), y + h * 0.33, z, 0.1, 0.25, h * 0.66, cheap ? 5 : 8, NO_SHADOW);
    const tone = Math.floor(rand() * LEAVES.length);
    const cards = cheap ? 7 : 22;
    for (let i = 0; i < cards; i++) {
      // An egg of cards: wide in the middle, a few on top, darker and browner inside.
      const up = (i + 0.5) / cards;
      const a = i * 2.4 + rand() * 0.8;
      const out = h * 0.27 * Math.sin(Math.PI * (0.16 + up * 0.76)) * (0.45 + rand() * 0.6);
      const p = [X(x) + Math.cos(a) * out, y + h * (0.46 + up * 0.48), z + Math.sin(a) * out];
      if (!cheap && i % 5 === 1) b.bar(T, 'treeBark', [X(x), y + h * 0.42, z], p, 0.07, NO_SHADOW);
      const size = h * (cheap ? 0.36 : 0.23 + rand() * 0.08);
      at.push(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.5, rand() * 6.28, (rand() - 0.5) * 0.5)), new THREE.Vector3(size, size, size)));
      tint.set(LEAVES[(tone + (rand() < 0.25 ? 1 : 0)) % LEAVES.length]).multiplyScalar(0.72 + up * 0.35);
      colors.push(tint.r, tint.g, tint.b);
    }
  };
  const plant = () => {
    for (const [home, { at, colors, shade }] of crowns) {
      const mesh = new THREE.InstancedMesh(createFoliageClusterGeometry(), leafCard, at.length);
      mesh.name = 'l10-leaves';
      at.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceColor = new THREE.InstancedBufferAttribute(Float32Array.from(colors), 3);
      mesh.layers.set(T);
      mesh.castShadow = shade;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      home.add(mesh);
    }
  };
  const lampPost = (b, x, y, z) => {
    b.cyl(T, 'girderDark', X(x), y + 1.7, z, 0.05, 0.08, 3.4, 8);
    b.vis(T, 'lanternGlow', X(x) - 0.15, y + 3.36, z - 0.15, X(x) + 0.15, y + 3.76, z + 0.15, GHOST);
    b.vis(T, 'girderDark', X(x) - 0.2, y + 3.76, z - 0.2, X(x) + 0.2, y + 3.84, z + 0.2, NO_SHADOW);
    pools.push({ at: [X(x), y, z], n: [0, 1, 0], r: 3.6, color: '#ffc27a', gain: 0.8 });
  };
  const hedge = (b, x0, x1, y, z0, z1, h) => {
    b.vis(T, 'hedge', X(x0), y, z0, X(x1), y + h - 0.2, z1, { boxUvScale: 0.5 });
    for (let x = x0 + 0.6; x < x1; x += 1.5) b.vis(T, 'hedge', X(x - 0.8), y + h - 0.6, z0 - 0.06, X(x + 0.7), y + h - 0.2 + rand() * 0.3, z1 + 0.06, { bevel: 0.16, boxUvScale: 0.6, castShadow: false });
  };

  for (const [i, r] of ROOMS.entries()) {
    const b = builders[i];
    const { vis, bar } = b;
    const tier = r.half === 9;
    const south = tier ? GALLERY.z1 : r.half;
    const [x0, x1] = [X(r.x0), X(r.x1)];
    // The hill on the north side: a retaining wall, a hedge on it, trees behind.
    const wallTop = r.y + (r.id === 'path' ? 0.5 : 2.3);
    vis(T, 'brick', x0, r.y1 - 0.4, -r.half - 0.7, x1, wallTop, -r.half, { ...STONE, castShadow: false });
    vis(T, 'paleStone', x0, wallTop, -r.half - 0.85, x1, wallTop + 0.14, -r.half + 0.1, { ...FLAT, ...STONE });
    hedge(b, r.x0, r.x1, wallTop + 0.1, -r.half - 1.9, -r.half - 0.8, 1.5);
    for (let x = r.x0 + 3; x < r.x1; x += 9 + rand() * 4) tree(b, x, wallTop, -r.half - 4 - rand() * 3, 8 + rand() * 3);

    // Floors: setts on the walk, grass beside it.
    if (r.stair) {
      const run = (r.x1 - r.x0) / STEPS_PER_STAIR;
      for (let n = 0; n < STEPS_PER_STAIR; n++) {
        const y = r.y + ((r.y1 - r.y) * (n + 1)) / STEPS_PER_STAIR;
        vis(T, 'paleStone', X(r.x0 + n * run), y - 0.9, -r.half, X(r.x0 + (n + 1) * run), y, south, { castShadow: false, ...STONE });
      }
      for (const z of [-3, 3]) bar(T, 'girderDark', [X(r.x0), r.y + 0.95, z], [X(r.x1), r.y1 + 0.95, z], 0.06, NO_SHADOW);
    } else if (r.id === 'tier1') {
      for (const p of PADS) {
        if (p.era === 1) continue;
        vis(T, 'paleStone', X(p.x0), 11.5, -r.half, X(p.x1), 12, r.half, STONE);
        vis(T, 'setts', X(p.x0 + 0.5), 12, -4, X(p.x1 - 0.5), 12.014, 4, { ...FLAT, ...STONE });
      }
      vis(T, 'setts', x0, 11.6, r.half, x1, 12, south, { castShadow: false, ...STONE });
      // The sunk garden between the terraces.
      vis(T, 'grass', X(PIT.x0 - 2), PIT.floor - 0.3, -r.half, X(PIT.x1 + 2), PIT.floor, r.half, { ...FLAT, boxUvScale: 0.3 });
      for (const edge of [PIT.x0, PIT.x1]) vis(T, 'brick', X(edge) - 0.1, PIT.floor, -r.half, X(edge) + 0.1, 11.5, r.half, STONE);
      for (let x = PIT.x0 + 3; x < PIT.x1 - 2; x += 5) hedge(b, x, x + 2.4, PIT.floor, -7 + rand() * 9, -5.4 + rand() * 9, 0.9);
    } else if (r.id === 'chamber' || r.id === 'path') {
      vis(T, 'grass', x0, -0.3, -r.half, x1, 0, r.half, { castShadow: false, boxUvScale: 0.3 });
      vis(T, 'setts', x0, 0, -4.6, x1, 0.012, 4.6, { ...FLAT, ...STONE });
      for (const s of [-1, 1]) vis(T, 'paleStone', x0, 0, s * 4.7 - 0.1, x1, 0.05, s * 4.7 + 0.1, { ...FLAT, ...STONE });
    } else vis(T, 'setts', x0, r.y - 0.3, -r.half, x1, r.y, south, { castShadow: false, ...STONE });

    // The south side: a rail, the promenade, a balustrade, and the drop to the lawn.
    if (tier) {
      const at = (x) => r.y + (r.stair ? ((r.y1 - r.y) * (x - r.x0)) / (r.x1 - r.x0) : 0);
      for (let x = r.x0; x < r.x1; x += 2) {
        vis(T, 'girderDark', X(x), at(x), 9.05, X(x + 0.07), at(x) + 1.1, 9.12, NO_SHADOW);
        for (const h of [0.35, 1.08]) bar(T, 'girderDark', [X(x), at(x) + h, 9.09], [X(Math.min(r.x1, x + 2)), at(Math.min(r.x1, x + 2)) + h, 9.09], 0.05, NO_SHADOW);
        vis(T, 'paleStone', X(x), at(Math.min(r.x1, x + 2)) - 0.1, 12.6, X(Math.min(r.x1, x + 2)), at(x) + 0.95, 12.85, { ...STONE, castShadow: false });
      }
      vis(T, 'brick', x0, -0.5, 12.85, x1, r.y1, 13.2, { ...STONE, castShadow: false });
    } else if (r.id === 'gathering') {
      vis(T, 'paleStone', x0, r.y, r.half, x1, r.y + 1, r.half + 0.25, STONE);
      vis(T, 'brick', x0, -0.5, r.half + 0.25, x1, r.y, r.half + 0.6, { ...STONE, castShadow: false });
    } else hedge(b, r.x0, r.x1, 0, r.half, r.half + 0.9, 1.0);
    if (!r.stair) {
      for (let x = r.x0 + 8; x < r.x1 - 2; x += 15) {
        if (r.id === 'tier1' && x > PIT.x0 - 1 && x < PIT.x1 + 1) continue;
        lampPost(b, x, r.y, (Math.floor(x / 15) % 2 ? 1 : -1) * (r.id === 'path' ? 6.4 : r.half - 0.9));
      }
      for (let n = 0; n < Math.round((r.x1 - r.x0) * 0.9); n++) {
        const [x, z] = [r.x0 + rand() * (r.x1 - r.x0 - 0.3), -r.half + rand() * (r.half * 2 - 0.3)];
        if (r.id === 'tier1' && x > PIT.x0 - 1 && x < PIT.x1 + 1) continue;
        vis(T, FALLEN[n % 3], X(x), r.y + 0.014, z, X(x + 0.13), r.y + 0.024, z + 0.1, GHOST);
      }
    }
  }
  // Trees that stand on the lawn beside the walk, clear of everything that has to be walked through.
  for (const [x, z] of [[340, -9.4], [360, 9.6], [373, 13], [391, -13.4], [410, 13.4], [426, -13.6], [431, 12.8], [449, -12.6], [456, 12.8]]) tree(builders[indexAt(x)], x, 0, z, 7.5 + rand() * 2);

  // --- Garden walls with an arch in them, the park gates ---------------------------------------------------------------------------
  for (const w of WALLS) {
    const i = indexAt(w.x);
    const r = ROOMS[i];
    const { vis } = builders[i];
    const [a, c] = [X(w.x), X(w.x + 0.8)];
    const top = r.y + w.h + 0.7;
    for (const s of [-1, 1]) {
      const [z0, z1] = order(s * w.half, s * r.half);
      vis(T, 'brick', a, r.y, z0, c, top, z1, STONE);
      vis(T, 'paleStone', a - 0.08, top, z0, c + 0.08, top + 0.16, z1, { ...STONE, castShadow: false });
      const [p0, p1] = order(s * w.half, s * (w.half + 0.55));
      vis(T, 'paleStone', a - 0.14, r.y, p0, c + 0.14, top + 0.5, p1, STONE);
      vis(T, 'lanternGlow', a + 0.25, top + 0.5, (p0 + p1) / 2 - 0.15, a + 0.55, top + 0.86, (p0 + p1) / 2 + 0.15, GHOST);
    }
    vis(T, 'paleStone', a, r.y + w.h, -w.half, c, top, w.half, STONE);
  }

  // --- Cover: planters, benches, a gardener's cart ------------------------------------------------------------------------------------
  for (const c of COVER) {
    const i = indexAt(c.x);
    const { y } = ROOMS[i];
    const b = builders[i];
    const [x0, x1, z0, z1] = [X(c.x - c.w / 2), X(c.x + c.w / 2), c.z - c.d / 2, c.z + c.d / 2];
    if (c.kind === 'cart') {
      b.vis(T, 'timber', x0, y + 0.45, z0, x1, y + c.h, z1, { bevel: 0.03, boxUvScale: 0.6 });
      const long = c.w > c.d;
      for (const s of [-1, 1]) b.cyl(T, 'timberDark', long ? X(c.x) : X(c.x + s * (c.w / 2)), y + 0.42, long ? c.z + s * (c.d / 2) : c.z, 0.42, 0.42, 0.1, 14, { rot: long ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2] });
      b.vis(T, 'leafRust', x0 + 0.1, y + c.h, z0 + 0.1, x1 - 0.1, y + c.h + 0.16, z1 - 0.1, { bevel: 0.07, castShadow: false });
    } else {
      const stone = c.kind === 'planter';
      b.vis(T, stone ? 'paleStone' : 'timberDark', x0, y, z0, x1, y + c.h - (stone ? 0.3 : 0), z1, { bevel: 0.04, ...STONE });
      if (stone) b.vis(T, 'hedge', x0 + 0.12, y + c.h - 0.36, z0 + 0.12, x1 - 0.12, y + c.h + 0.14, z1 - 0.12, { bevel: 0.14, boxUvScale: 0.6 });
      else for (let k = 0; k < 2; k++) b.vis(T, 'timber', x0 + 0.06, y + 0.2 + k * 0.5, z0 - 0.02, x1 - 0.06, y + 0.55 + k * 0.5, z1 + 0.02, { ...NO_SHADOW, boxUvScale: 0.6 });
    }
  }

  // --- The notice board by the gate, lockers, signs -----------------------------------------------------------------------------------
  {
    const i = indexAt(361);
    const b = builders[i];
    for (const s of [-1, 1]) b.cyl(T, 'timberDark', NOTICE.x, 1.2, NOTICE.z + s * 1.25, 0.06, 0.06, 2.4, 8);
    boards.add(groups[i], NOTICE.text, 2.4, NOTICE.x - 0.08, NOTICE.y, NOTICE.z, -Math.PI / 2, { bg: '#e9dfc4', fg: '#2a2018', accent: '#9a3a22', serif: true });
    boards.add(groups[i], ['MERROW RIVERSIDE PARK', 'GATES CLOSE AT DUSK'], 4.4, X(363), 7.4, 0, -Math.PI / 2, PAINT);
  }
  boards.add(groups[0], ['UPPER TERRACE', 'STEPS TO THE RIVER'], 3, X(49.8), 16.6, 0, -Math.PI / 2, PAINT);
  boards.add(groups[3], ['ROSE TERRACE', 'PLEASE KEEP TO THE WALK'], 2.8, X(145), 9.9, -8.9, 0, PAINT);
  for (const c of CACHES) {
    if (c.timeline !== THEN) continue;
    const i = ROOMS.indexOf(roomAt(c.x));
    const s = Math.sign(c.z);
    builders[i].vis(T, 'timber', c.x - 0.55, c.y, c.z - 0.28 + s * 0.3, c.x + 0.55, c.y + 1.1, c.z + 0.28 + s * 0.3, { bevel: 0.03, boxUvScale: 0.6 });
    builders[i].vis(T, 'girderDark', c.x - 0.58, c.y + 0.7, c.z - 0.31 + s * 0.3, c.x + 0.58, c.y + 0.8, c.z + 0.31 + s * 0.3, NO_SHADOW);
    cacheSpots.push({ id: c.id, layer: T, group: groups[i], at: [c.x, c.y + 1.16, c.z + s * 0.1] });
  }

  // --- The lawn, the river, the other side ------------------------------------------------------------------------------------------------
  {
    const { vis } = far;
    vis(T, 'grass', X(-60), -0.5, 13, X(620), -0.02, 64, { castShadow: false, boxUvScale: 0.16 });
    vis(T, 'grass', X(464), -0.5, -60, X(620), -0.02, 13, { castShadow: false, boxUvScale: 0.16 });
    vis(T, 'setts', X(464), -0.02, -4.6, X(560), 0.0, 4.6, { ...FLAT, ...STONE });
    vis(T, 'paleStone', X(-60), -2, 64, X(620), 0.5, 64.8, { ...FLAT, boxUvScale: 0.3 });
    vis(T, 'riverDusk', X(-200), -1.8, 64.8, X(760), -1.7, 190, GHOST);
    vis(T, 'paleStone', X(-200), -2, 190, X(760), 0.6, 191, { ...FLAT, boxUvScale: 0.2 });
    for (let x = -30; x < 600; x += 17 + rand() * 11) tree(far, x, 0, 50 + rand() * 9, 9 + rand() * 4, { cheap: true });
    for (let x = 480; x < 600; x += 13) for (const s of [-1, 1]) tree(far, x, 0, s * (11 + rand() * 14), 9 + rand() * 3, { cheap: true });
    for (let x = -160; x < 720; x += 15 + rand() * 9) {
      const [w, h, z] = [11 + rand() * 9, 9 + rand() * 15, 196 + rand() * 20];
      vis(T, ['stucco', 'stuccoRose', 'stuccoBlue', 'brick'][Math.floor(rand() * 4)], X(x), 0, z, X(x + w), h, z + 12, { ...GHOST, boxUvScale: 0.1 });
      vis(T, 'slate', X(x - 0.6), h, z - 0.5, X(x + w + 0.6), h + 1.6, z + 12.5, { ...GHOST, boxUvScale: 0.2 });
      for (let y = 2.4; y < h - 1.6; y += 3.2) for (let q = 1.4; q < w - 1.2; q += 2.6) if (rand() < 0.42) vis(T, 'windowLit', X(x + q), y, z - 0.12, X(x + q + 1), y + 1.5, z - 0.02, GHOST);
    }
    // The flood barrier, far down the river: a row of piers with one lamp red.
    for (let n = 0; n < 7; n++) {
      vis(T, 'paleStone', X(560 + n * 3), -2, 76 + n * 16, X(566 + n * 3), 13, 80 + n * 16, { ...GHOST, boxUvScale: 0.15 });
      vis(T, n === 3 ? 'beaconRed' : 'lanternGlow', X(562 + n * 3), 13, 77.4 + n * 16, X(563 + n * 3), 14, 78.4 + n * 16, GHOST);
    }
    farGroup.name = 'l10-far';
  }
  plant();
  return { cacheSpots };
}
