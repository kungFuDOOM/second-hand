/**
 * 2650: the way down to Dig Nine. Poured walls that have begun to give, tiers with their bars showing, a mesh fence with
 * the service gallery behind it, the chamber where the cuff was dug up, and past its bulkhead what used to be four tiers.
 * Each room is a group of its own, so that what is far away is not drawn.
 */
import { FLAT, GHOST, N, NO_SHADOW } from '../transit/build.js';
import { CACHES, COVER, GALLERY, GUN, NOW, PADS, PATH, PIT, ROOMS, STEPS_PER_STAIR, WALLS, X, roomAt } from './layout.js';

const BIG = { boxUvScale: 0.22 };
const order = (a, b) => [Math.min(a, b), Math.max(a, b)];
const DARK = { bg: '#1a2024', fg: '#f0ead8', accent: '#ffa04a' };
const WARN = { bg: '#e0aa20', fg: '#141414', accent: '#141414', stripes: '#141414' };

export function createDig({ builders, groups, boards, rand, pools }) {
  const cacheSpots = [];
  const indexAt = (x) => ROOMS.indexOf(roomAt(X(x)));

  for (const [i, r] of ROOMS.entries()) {
    const b = builders[i];
    const { vis, bar, cyl, pipeX } = b;
    const tier = r.half === 9;
    const foot = r.id === 'tier1' ? PIT.floor - 0.3 : r.y1 - 0.3; // beside the cut they go on down
    const roof = r.y + r.top;
    const [x0, x1] = [X(r.x0), X(r.x1)];
    const south = tier ? GALLERY.z1 : r.half;

    // Walls with a rib every five metres, a dado and its yellow line.
    for (const [s, half] of [[-1, r.half], [1, south]]) {
      const z = (a, c) => order(s * (half - a), s * (half - c));
      const [w0, w1] = z(0, -0.9);
      vis(N, 'blockWall', x0, foot, w0, x1, roof, w1, { ...BIG, castShadow: false });
      if (!r.stair && r.id !== 'path') {
        const [d0, d1] = z(0.07, 0);
        vis(N, 'blockDark', x0, r.y, d0, x1, r.y + 1.05, d1, { ...FLAT, ...BIG });
        vis(N, 'safetyYellow', x0, r.y + 1.05, d0, x1, r.y + 1.16, d1, { ...FLAT, boxUvScale: 0.5 });
      }
      for (let x = r.x0 + 2.5; x < r.x1; x += 5) {
        const [q0, q1] = z(0.34, 0);
        vis(N, 'blockDark', X(x - 0.28), foot, q0, X(x + 0.28), roof, q1, { ...BIG, castShadow: false });
      }
      if (r.stair) continue;
      const y = roof - (s > 0 ? 1.1 : 1.7);
      pipeX(N, s > 0 ? 'rust' : 'pipeDark', x0, x1, y, s * (half - 0.4), 0.17, NO_SHADOW);
      pipeX(N, 'pipeDark', x0, x1, y - 0.46, s * (half - 0.34), 0.09, { ...NO_SHADOW, seg: 6 });
    }
    // The roof over it, in beams; where the collapse is, half of it hangs.
    if (r.id !== 'path') {
      vis(N, 'blockDark', x0, roof, -r.half - 0.9, x1, roof + 0.5, south + 0.9, { ...FLAT, ...BIG });
      for (let x = r.x0 + 4; x < r.x1; x += 8) vis(N, 'blockWall', X(x - 0.35), roof - 0.55, -r.half, X(x + 0.35), roof, south, { ...FLAT, ...BIG });
    }

    // Where the next roof is lower, the step in it.
    const next = ROOMS[i + 1];
    if (next && r.id !== 'chamber' && next.y + next.top < roof) vis(N, 'blockWall', x1 - 0.4, next.y + next.top, -r.half - 0.9, x1, roof, south + 0.9, { ...FLAT, ...BIG });
    if (i === 0) vis(N, 'blockWall', x0 - 0.8, r.y, -r.half - 0.9, x0, roof, south + 0.9, { ...BIG, castShadow: false });

    // Floors and stairs.
    if (r.stair) {
      const run = (r.x1 - r.x0) / STEPS_PER_STAIR;
      for (let n = 0; n < STEPS_PER_STAIR; n++) {
        const y = r.y + ((r.y1 - r.y) * (n + 1)) / STEPS_PER_STAIR;
        vis(N, 'commons', X(r.x0 + n * run), y - 0.9, -r.half, X(r.x0 + (n + 1) * run), y, south, { castShadow: false, boxUvScale: 0.4 });
        vis(N, 'safetyYellow', X(r.x0 + (n + 1) * run - 0.06), y, -r.half, X(r.x0 + (n + 1) * run + 0.005), y + 0.012, r.half, GHOST);
      }
      for (const z of [-3, 3]) bar(N, 'legSteel', [X(r.x0), r.y + 0.95, z], [X(r.x1), r.y1 + 0.95, z], 0.06, NO_SHADOW);
    } else if (r.id === 'tier1') {
      for (const p of PADS) {
        if (p.era === 0) continue;
        vis(N, 'commons', X(p.x0), 11.5, -r.half, X(p.x1), 12, r.half, { boxUvScale: 0.26 });
        for (const [edge, dir] of [[p.x0, -1], [p.x1, 1]]) {
          if (edge <= 50 || edge >= 126) continue;
          vis(N, 'safetyYellow', X(edge - (dir > 0 ? 0.3 : 0)), 12.002, -r.half, X(edge + (dir > 0 ? 0 : 0.3)), 12.016, r.half, FLAT);
          for (let z = -8.6; z < 8.8; z += 0.7) bar(N, 'rust', [X(edge), 11.75, z], [X(edge + dir * (0.2 + rand() * 0.45)), 11.66 - rand() * 0.25, z + (rand() - 0.5) * 0.3], 0.04, NO_SHADOW);
        }
      }
      vis(N, 'commons', X(r.x0), 11.6, r.half, X(r.x1), 12, south, { castShadow: false, boxUvScale: 0.26 });
      // The tier below, where the floor went: slabs on their edges in the dark.
      vis(N, 'blockDark', X(PIT.x0 - 2), PIT.floor - 0.3, -r.half, X(PIT.x1 + 2), PIT.floor, r.half, { ...FLAT, ...BIG });
      for (const [a, c] of [[PIT.x0 - 0.9, PIT.x0 - 0.1], [PIT.x1 + 0.1, PIT.x1 + 0.9]]) vis(N, 'blockWall', X(a), PIT.floor, -r.half, X(c), 11.5, r.half, { ...FLAT, ...BIG });
      vis(N, 'blockWall', X(PIT.x0 - 0.9), PIT.floor, r.half + 0.02, X(PIT.x1 + 0.9), 11.62, r.half + 0.2, { ...FLAT, ...BIG });
      for (let n = 0; n < 16; n++) {
        const x = PIT.x0 + 1 + rand() * (PIT.x1 - PIT.x0 - 2);
        b.batcher.addBox(N, n % 3 ? 'blockWall' : 'commons', X(x), PIT.floor + 0.5, -7.5 + rand() * 15, 2 + rand() * 2.4, 0.4, 2 + rand() * 2, { rot: [(rand() - 0.5) * 0.9, rand() * 3, (rand() - 0.5) * 0.9], boxUvScale: 0.3 });
      }
    } else vis(N, 'commons', x0, r.y - 0.3, -r.half, x1, r.y, south, { castShadow: false, boxUvScale: 0.26 });

    // The mesh fence, and what runs behind it.
    if (tier) {
      const fence = (x) => r.y + (r.stair ? ((r.y1 - r.y) * (x - r.x0)) / (r.x1 - r.x0) : 0);
      for (let x = r.x0; x < r.x1; x += 2) {
        vis(N, 'legSteel', X(x), fence(x), 9.04, X(x + 0.09), fence(x) + GALLERY.fence, 9.13, NO_SHADOW);
        for (const h of [0.1, 1.05, 2.1, GALLERY.fence - 0.05]) bar(N, 'legSteel', [X(x), fence(x) + h, 9.09], [X(Math.min(r.x1, x + 2)), fence(Math.min(r.x1, x + 2)) + h, 9.09], 0.045, NO_SHADOW);
        for (let k = 0.25; k < 2; k += 0.25) bar(N, 'wireDark', [X(x + k), fence(x + k) + 0.1, 9.09], [X(x + k), fence(x + k) + GALLERY.fence - 0.05, 9.09], 0.014, GHOST);
      }
    }

    // Lamps: every second one is out.
    if (!r.stair && r.id !== 'path') {
      let n = 0;
      for (let x = r.x0 + 6; x < r.x1 - 2; x += 9, n++) {
        for (const z of [-r.half * 0.45, r.half * 0.45]) {
          const dead = (n + (z > 0 ? 1 : 0)) % 2 === 1;
          const cold = (n + i) % 3 === 1;
          const y = roof - 0.75;
          vis(N, 'trayPaint', X(x - 0.85), y + 0.05, z - 0.17, X(x + 0.85), y + 0.2, z + 0.17, NO_SHADOW);
          vis(N, dead ? 'darkGlass' : cold ? 'coldTube' : 'sodiumLamp', X(x - 0.75), y - 0.02, z - 0.1, X(x + 0.75), y + 0.05, z + 0.1, GHOST);
          if (!dead && !(r.id === 'tier1' && x > PIT.x0 && x < PIT.x1)) pools.push({ at: [X(x), r.y, z], n: [0, 1, 0], r: 4.6, color: cold ? '#9ecbff' : '#ffa04a', gain: 1, tired: n % 3 === 0 });
        }
      }
    }
    // Spoil and litter along the walls.
    for (let k = 0; k < Math.round((r.x1 - r.x0) / 7) && !r.stair && r.id !== 'path'; k++) {
      const x = r.x0 + 2 + rand() * (r.x1 - r.x0 - 4);
      if (r.id === 'tier1' && x > PIT.x0 - 1 && x < PIT.x1 + 1) continue;
      const z = -(r.half - 0.6);
      if (rand() < 0.4) cyl(N, 'rust', X(x), r.y + 0.42, z, 0.27, 0.27, 0.84, 12);
      else b.batcher.addBox(N, 'blockWall', X(x), r.y + 0.16, z, 0.7 + rand(), 0.34, 0.6, { rot: [0, rand() * 3, (rand() - 0.5) * 0.4], boxUvScale: 0.5 });
    }
  }

  // --- The walls across, each with its opening --------------------------------------------------------------------------------
  for (const w of WALLS) {
    const i = indexAt(w.x);
    const r = ROOMS[i];
    const { vis } = builders[i];
    const [a, c] = [X(w.x), X(w.x + 0.8)];
    const top = r.y + r.top;
    for (const s of [-1, 1]) {
      const [z0, z1] = order(s * w.half, s * r.half);
      vis(N, 'blockWall', a, r.y, z0, c, top, z1, BIG);
      const [f0, f1] = order(s * w.half, s * (w.half + 0.3));
      vis(N, 'safetyYellow', a - 0.05, r.y, f0, c + 0.05, r.y + w.h + 0.3, f1, { ...FLAT, boxUvScale: 0.5 });
    }
    vis(N, 'blockWall', a, r.y + w.h, -w.half, c, top, w.half, BIG);
    vis(N, 'safetyYellow', a - 0.05, r.y + w.h, -w.half, c + 0.05, r.y + w.h + 0.3, w.half, { ...FLAT, boxUvScale: 0.5 });
    vis(N, 'beaconRed', a - 0.12, r.y + w.h + 0.45, -0.18, a - 0.02, r.y + w.h + 0.62, 0.18, GHOST);
  }

  // --- Cover ----------------------------------------------------------------------------------------------------------------------
  for (const c of COVER) {
    const i = indexAt(c.x);
    const { y } = ROOMS[i];
    const { vis, bar } = builders[i];
    const [x0, x1, z0, z1] = [X(c.x - c.w / 2), X(c.x + c.w / 2), c.z - c.d / 2, c.z + c.d / 2];
    if (c.kind === 'cart') {
      vis(N, 'corrugated', x0 + 0.05, y + 0.25, z0 + 0.05, x1 - 0.05, y + c.h - 0.1, z1 - 0.05, { bevel: 0.04, boxUvScale: 0.7 });
      vis(N, 'legSteel', x0, y + c.h - 0.1, z0, x1, y + c.h, z1, { boxUvScale: 0.5 });
      for (const e of [x0 + 0.1, x1 - 0.25]) vis(N, 'legSteel', e, y, z0 + 0.1, e + 0.15, y + 0.25, z1 - 0.1, NO_SHADOW);
      continue;
    }
    vis(N, 'blockDark', x0, y, z0, x1, y + 0.28, z1, { ...BIG, bevel: 0.04 });
    vis(N, 'blockWall', x0 + 0.08, y + 0.28, z0 + 0.08, x1 - 0.08, y + c.h, z1 - 0.08, { ...BIG, bevel: 0.06 });
    vis(N, 'safetyYellow', x0 + 0.06, y + c.h - 0.3, z0 + 0.06, x1 - 0.06, y + c.h - 0.17, z1 - 0.06, { ...FLAT, boxUvScale: 0.5 });
    if (c.kind === 'planter') bar(N, 'rust', [x0 + 0.2, y + c.h, c.z], [x1 - 0.2, y + c.h + 0.3, c.z + 0.1], 0.04, NO_SHADOW);
  }

  // --- The mount on the landing ----------------------------------------------------------------------------------------------------
  {
    const { vis, bar, cyl } = builders[indexAt(168)];
    cyl(N, 'legSteel', GUN.x, GUN.y + 0.5, GUN.z, 0.07, 0.1, 1.0, 10);
    for (let k = 0; k < 3; k++) bar(N, 'legSteel', [GUN.x, GUN.y + 0.55, GUN.z], [GUN.x + Math.cos(k * 2.09) * 0.75, GUN.y, GUN.z + Math.sin(k * 2.09) * 0.75], 0.07);
    for (const [dx, dz, n] of [[0.9, -1.2, 4], [-0.2, -1.6, 3], [0.9, 0.9, 2]]) for (let k = 0; k < n; k++) vis(N, 'sacking', GUN.x + dx - 0.45, GUN.y + k * 0.2, GUN.z + dz - 0.25, GUN.x + dx + 0.45, GUN.y + k * 0.2 + 0.19, GUN.z + dz + 0.25, { bevel: 0.08, boxUvScale: 1 });
  }

  // --- The chamber: the pit the cuff came out of, its frame and lamps, the numbered pegs -------------------------------------------
  {
    const i = indexAt(349);
    const { vis, bar, cyl } = builders[i];
    for (const s of [-1, 1]) {
      vis(N, 'safetyYellow', X(344), 0.005, s * 5.4 - 0.1, X(355), 0.02, s * 5.4 + 0.1, FLAT);
      for (let x = 344; x <= 355; x += 2.75) bar(N, 'safetyYellow', [X(x), 0, s * 7.2], [X(x), 1.05, s * 7.2], 0.05);
      bar(N, 'safetyYellow', [X(344), 1.05, s * 7.2], [X(355), 1.05, s * 7.2], 0.05);
      // Sieves and trays of finds along both walls.
      for (let x = 341; x < 352; x += 3.4) {
        if (s < 0 && Math.abs(x - 346) < 1.4) continue;
        vis(N, 'trayPaint', X(x), 0.8, s * 11.6 - 0.6, X(x + 2), 0.88, s * 11.6 + 0.6);
        for (const e of [0.1, 1.8]) vis(N, 'legSteel', X(x + e), 0, s * 11.6 - 0.5, X(x + e + 0.08), 0.8, s * 11.6 + 0.5, NO_SHADOW);
        for (let k = 0; k < 4; k++) vis(N, k % 2 ? 'sacking' : 'rust', X(x + 0.2 + k * 0.45), 0.88, s * 11.6 - 0.2, X(x + 0.45 + k * 0.45), 1.0, s * 11.6 + 0.15, NO_SHADOW);
      }
    }
    for (const z of [-4.6, 4.6]) {
      cyl(N, 'legSteel', X(349), 3, z, 0.08, 0.1, 6, 8);
      vis(N, 'floodGlow', X(348.7), 5.8, z - 0.25, X(349.3), 6.2, z + 0.25, GHOST);
      pools.push({ at: [X(349), 0, z * 0.5], n: [0, 1, 0], r: 6, color: '#ffe0b0', gain: 1.1 });
    }
    boards.add(groups[i], ['DIG NINE', 'FIND 1: LEVEL 0, LOCKED'], 4.2, X(334.7), 5.2, -5, Math.PI / 2, DARK);
    boards.add(groups[i], ['STRUCTURE UNSAFE', 'NO ENTRY PAST THIS LINE'], 5, X(363.1), 7.6, 0, -Math.PI / 2, WARN);
  }

  // --- Past the bulkhead: four tiers, one on top of the other -----------------------------------------------------------------------
  {
    const i = ROOMS.length - 1;
    const r = ROOMS[i];
    const { vis, bar, batcher } = builders[i];
    for (let x = r.x0 + 3; x < r.x1; x += 11) for (const s of [-1, 1]) {
      vis(N, 'blockDark', X(x - 0.7), 0, s * 12.6 - 0.7, X(x + 0.7), 14, s * 12.6 + 0.7, BIG);
      for (const y of [4.2, 8.4]) {
        const tilt = (rand() - 0.5) * 0.24;
        const w = 4 + rand() * 3;
        batcher.addBox(N, 'blockWall', X(x + 4.5), y + rand(), s * (15.6 - w / 2), 8.4, 0.5, w, { rot: [s * (0.1 + rand() * 0.25), 0, tilt], boxUvScale: 0.25 });
        for (let k = 0; k < 4; k++) bar(N, 'rust', [X(x + 2 + k * 1.6), y + 0.2, s * (15 - w)], [X(x + 2 + k * 1.6 + rand() * 0.4), y - 0.5 - rand(), s * (14.4 - w)], 0.045, NO_SHADOW);
      }
    }
    for (let n = 0; n < 130; n++) {
      const s = n % 2 ? 1 : -1;
      const big = rand();
      batcher.addBox(N, n % 3 ? 'blockWall' : 'blockDark', X(r.x0 + 1 + rand() * 98), 0.05 + big * 0.1, s * (PATH.half + 0.9 + rand() * 9.6), 0.5 + big * 1.4, 0.3 + big * 0.3, 0.4 + big, { rot: [(rand() - 0.5) * 0.5, rand() * 3, (rand() - 0.5) * 0.5], boxUvScale: 0.5 });
    }
    vis(N, 'blockWall', X(r.x1 - 0.1), 0, -16, X(r.x1 + 1), 14, 16, BIG);
    for (let x = r.x0 + 6; x < r.x1; x += 22) vis(N, 'blockDark', X(x), 13.2, -16, X(x + 9), 14, 16, { ...FLAT, ...BIG });
  }

  // --- Lockers, signs -------------------------------------------------------------------------------------------------------------------
  for (const c of CACHES) {
    if (c.timeline !== NOW) continue;
    const i = ROOMS.indexOf(roomAt(c.x));
    const s = Math.sign(c.z);
    builders[i].vis(N, 'trayPaint', c.x - 0.55, c.y, c.z - 0.28 + s * 0.3, c.x + 0.55, c.y + 1.5, c.z + 0.28 + s * 0.3, { bevel: 0.03, boxUvScale: 0.6 });
    cacheSpots.push({ id: c.id, layer: N, group: groups[i], at: [c.x, c.y + 1.56, c.z + s * 0.1] });
  }
  boards.add(groups[0], ['BLOCK 17 RESIDENTS', 'RETURN TO YOUR FLOOR'], 4.2, X(20), 16.6, -12.4, 0, WARN);
  boards.add(groups[0], ['DIG NINE', 'THREE TIERS DOWN'], 3.2, X(49.9), 17, 0, -Math.PI / 2, DARK);
  boards.add(groups[1], ['TIER MINUS 4', 'FLOOR LOAD: NONE'], 3.4, X(55), 15, -8.9, 0, WARN);
  boards.add(groups[3], ['FOURTH COMPANY', 'GUN LANDING'], 3.4, X(148), 11.4, -8.9, 0, DARK);
  boards.add(groups[5], ['STORM DRAINS', 'KEEP GRATES CLEAR'], 3.4, X(236), 7.2, -8.9, 0, DARK);
  return { cacheSpots };
}
