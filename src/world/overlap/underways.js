/**
 * 2650: the stairwell of Block 17 and the underways of Tier 3. Poured walls with a rib every four metres, pipes and cable
 * trays that somebody numbered and nobody has read since, sodium lamps with every third one dead, and a wet floor.
 * Each room is a group of its own, so that what is far away is not drawn.
 */
import { FLAT, GHOST, N, NO_SHADOW } from '../transit/build.js';
import { CACHES, COVER, CUTS, DOORWAY, GATE, NOW, PARAPET, PLATFORM_Y, ROOMS, STAIR, X } from './layout.js';

const BIG = { boxUvScale: 0.22 };

export function createUnderways({ builders, groups, boards, rand, pools }) {
  const cacheSpots = [];

  for (const [i, r] of ROOMS.entries()) {
    const b = builders[i];
    const { vis, cyl, bar, pipeX, pipeZ } = b;
    const group = groups[i];
    const x0 = r.x0 - 0.5;
    const x1 = r.x1 + 0.5;
    const foot = r.id === 'stairs' ? -0.6 : 0;
    // Walls, a dado that has been driven into, and the line of yellow over it.
    for (const s of [-1, 1]) {
      const z = (a, c) => [Math.min(s * (r.half - a), s * (r.half - c)), Math.max(s * (r.half - a), s * (r.half - c))];
      const [w0, w1] = z(0, -0.8);
      vis(N, 'blockWall', X(x0), foot, w0, X(x1), r.top, w1, { ...BIG, castShadow: false });
      if (r.id !== 'stairs') {
        const [d0, d1] = z(0.06, 0);
        vis(N, 'blockDark', X(x0), 0, d0, X(x1), 1.05, d1, { ...FLAT, ...BIG });
        const [y0, y1] = z(0.075, 0);
        vis(N, 'safetyYellow', X(x0), 1.05, y0, X(x1), 1.17, y1, { ...FLAT, boxUvScale: 0.5 });
      }
      for (let x = r.x0 + 2; x < r.x1; x += 4) {
        const [q0, q1] = z(0.28, 0);
        vis(N, 'blockDark', X(x - 0.25), foot, q0, X(x + 0.25), r.top, q1, { ...BIG, castShadow: false });
      }
      // Pipes and a tray, higher on one side than on the other.
      const y = r.top - (s > 0 ? 1.0 : 1.5);
      const at = s * (r.half - 0.34);
      pipeX(N, s > 0 ? 'rust' : 'pipeDark', X(x0), X(x1), y, at, 0.15, { ...NO_SHADOW, seg: 8 });
      pipeX(N, 'pipeDark', X(x0), X(x1), y - 0.42, at + s * 0.06, 0.09, { ...NO_SHADOW, seg: 7 });
      const [t0, t1] = z(0.75, 0.3);
      vis(N, 'trayPaint', X(x0), y + 0.42, t0, X(x1), y + 0.5, t1, { ...NO_SHADOW, boxUvScale: 0.6 });
      for (let x = r.x0 + 4; x < r.x1; x += 8) cyl(N, 'legSteel', X(x), y, at, 0.2, 0.2, 0.1, 10, { ...NO_SHADOW, rot: [0, 0, Math.PI / 2] });
    }
    // Roof: a slab and its beams, and the lamps between them.
    vis(N, 'blockDark', X(x0), r.top, -r.half - 0.8, X(x1), r.top + 0.5, r.half + 0.8, { ...FLAT, ...BIG });
    for (let x = r.x0 + 4; x < r.x1; x += 8) vis(N, 'blockWall', X(x - 0.3), r.top - 0.45, -r.half, X(x + 0.3), r.top, r.half, { ...FLAT, ...BIG });
    let n = 0;
    for (let x = r.x0 + 6; x < r.x1 - 1; x += r.half > 8 ? 8 : 9, n++) {
      for (const z of r.half > 8 ? [-r.half * 0.45, r.half * 0.45] : [n % 2 ? 1.6 : -1.6]) {
        const dead = (n + (z > 0 ? 1 : 0) + i) % 3 === 2;
        const cold = (n + i) % 4 === 1;
        const y = r.top - 0.62;
        vis(N, 'trayPaint', X(x - 0.85), y + 0.04, z - 0.16, X(x + 0.85), y + 0.2, z + 0.16, NO_SHADOW);
        vis(N, dead ? 'darkGlass' : cold ? 'coldTube' : 'sodiumLamp', X(x - 0.75), y - 0.02, z - 0.1, X(x + 0.75), y + 0.05, z + 0.1, GHOST);
        for (const e of [-0.6, 0.6]) bar(N, 'wireDark', [X(x + e), y + 0.2, z], [X(x + e), r.top, z], 0.03, GHOST);
        if (!dead && r.id !== 'stairs') pools.push({ at: [X(x), 0, z], n: [0, 1, 0], r: r.half > 8 ? 5 : 4.2, color: cold ? '#9ecbff' : '#ffa04a', gain: cold ? 0.85 : 1.1, tired: (n + i) % 5 === 0 });
      }
    }
    // The wall to the next room, with the opening he goes through.
    if (i < ROOMS.length - 1) {
      const top = Math.max(r.top, ROOMS[i + 1].top) + 0.5;
      const wide = Math.max(r.half, ROOMS[i + 1].half) + 0.8;
      const [a, c] = [X(r.x1), X(r.x1 + 1)];
      for (const s of [-1, 1]) {
        vis(N, 'blockWall', a, 0, Math.min(s * DOORWAY.half, s * wide), c, top, Math.max(s * DOORWAY.half, s * wide), BIG);
        vis(N, 'safetyYellow', a - 0.05, 0, Math.min(s * DOORWAY.half, s * (DOORWAY.half + 0.28)), c + 0.05, DOORWAY.h + 0.28, Math.max(s * DOORWAY.half, s * (DOORWAY.half + 0.28)), { ...FLAT, boxUvScale: 0.5 });
      }
      vis(N, 'blockWall', a, DOORWAY.h, -DOORWAY.half, c, top, DOORWAY.half, BIG);
      vis(N, 'safetyYellow', a - 0.05, DOORWAY.h, -DOORWAY.half, c + 0.05, DOORWAY.h + 0.28, DOORWAY.half, { ...FLAT, boxUvScale: 0.5 });
    } else {
      vis(N, 'blockWall', X(r.x1 - 0.2), 0, -r.half, X(r.x1 + 1), r.top, r.half, BIG);
      vis(N, 'blockDark', X(r.x1 - 0.3), 0, -2, X(r.x1 - 0.1), 3.4, 2, BIG);
    }
    // What lies about: a hose, a drum, litter of the trade.
    for (let k = 0; k < Math.round((r.x1 - r.x0) / 9); k++) {
      if (r.id === 'stairs') break;
      const x = r.x0 + 3 + rand() * (r.x1 - r.x0 - 6);
      const s = rand() < 0.5 ? -1 : 1;
      const z = s * (r.half - 0.55);
      if (rand() < 0.5) cyl(N, 'rust', X(x), 0.42, z, 0.27, 0.27, 0.84, 12);
      else vis(N, 'corrugated', X(x - 0.5), 0, z - 0.25, X(x + 0.5), 0.5 + rand() * 0.4, z + 0.25, { boxUvScale: 0.7 });
    }
    boards.add(group, [`TIER 3 UNDERWAY ${i + 1}`, i < 7 ? `DIG NINE ${360 - r.x0} M` : 'DIG NINE'], 2.6, X(r.x0 + 1.4 + (r.id === 'stairs' ? 18 : 0)), r.id === 'stairs' ? 8.6 : 2.5, -(r.half - 0.3), 0, { bg: '#20262a', fg: '#e8e4d6', accent: '#ffa04a' });
  }

  // --- The stairwell -------------------------------------------------------------------------------------------------
  {
    const b = builders[0];
    const { vis, bar, cyl } = b;
    const [cut] = CUTS;
    vis(N, 'blockWall', X(-0.9), 0, -6.8, X(0), 12, 6.8, BIG);
    vis(N, 'trayPaint', X(0), PLATFORM_Y, -1.1, X(0.12), PLATFORM_Y + 2.4, 1.1, BIG); // the door he came through
    vis(N, 'safetyYellow', X(0), PLATFORM_Y + 2.4, -1.3, X(0.16), PLATFORM_Y + 2.56, 1.3, FLAT);
    vis(N, 'commons', X(0), -0.6, -6, X(cut.x0), PLATFORM_Y, 6, { boxUvScale: 0.3 });
    vis(N, 'commons', X(cut.split + cut.strip), PLATFORM_Y - 0.35, -6, X(STAIR.x0), PLATFORM_Y, 6, { boxUvScale: 0.3 });
    vis(N, 'blockDark', X(cut.x1), -0.6, -6, X(STAIR.x0), PLATFORM_Y - 0.35, 6, BIG);
    // The broken edge, bars and all, and the rail that is left on this side of it.
    for (let z = -5.6; z < 5.8; z += 0.55) {
      const l = 0.16 + rand() * 0.26;
      bar(N, 'rust', [X(cut.split + cut.strip), PLATFORM_Y - 0.17, z], [X(cut.split + cut.strip - l), PLATFORM_Y - 0.22 - rand() * 0.12, z + (rand() - 0.5) * 0.2], 0.035, NO_SHADOW);
    }
    vis(N, 'safetyYellow', X(cut.x0 - 0.3), PLATFORM_Y + 0.005, -6, X(cut.x0), PLATFORM_Y + 0.02, 6, FLAT);
    for (const s of [-1, 1]) {
      for (let x = cut.split + 1; x <= cut.x1 + 2; x += 1.6) bar(N, 'safetyYellow', [X(x), PLATFORM_Y, s * 5.86], [X(x), PLATFORM_Y + 1.05, s * 5.86], 0.05);
      bar(N, 'safetyYellow', [X(cut.split + 0.8), PLATFORM_Y + 1.05, s * 5.86], [X(cut.x1 + 2), PLATFORM_Y + 1.05, s * 5.86], 0.06);
      bar(N, 'safetyYellow', [X(cut.split + 0.8), PLATFORM_Y + 0.55, s * 5.86], [X(cut.x1 + 2), PLATFORM_Y + 0.55, s * 5.86], 0.04);
    }
    vis(N, 'darkGlass', X(cut.x0), -0.6, -6, X(cut.x1), 0.35, 6, FLAT); // water at the bottom of the shaft
    const rise = PLATFORM_Y / STAIR.steps;
    const run = (STAIR.x1 - STAIR.x0) / STAIR.steps;
    for (let i = 0; i < STAIR.steps - 1; i++) {
      const y = PLATFORM_Y - (i + 1) * rise;
      vis(N, 'commons', X(STAIR.x0 + i * run), Math.max(-0.6, y - 0.9), -STAIR.half, X(STAIR.x0 + (i + 1) * run), y, STAIR.half, { boxUvScale: 0.4, castShadow: false });
      vis(N, 'safetyYellow', X(STAIR.x0 + (i + 1) * run - 0.07), y, -STAIR.half, X(STAIR.x0 + (i + 1) * run + 0.005), y + 0.012, STAIR.half, GHOST);
    }
    for (const s of [-1, 1]) {
      const [z0, z1] = [Math.min(s * STAIR.half, s * 6), Math.max(s * STAIR.half, s * 6)];
      vis(N, 'blockWall', X(STAIR.x0), -0.6, z0, X(STAIR.x1), PLATFORM_Y + 1.1, z1, BIG);
      bar(N, 'legSteel', [X(STAIR.x0), PLATFORM_Y + 0.95, s * (STAIR.half - 0.12)], [X(STAIR.x1), 0.95, s * (STAIR.half - 0.12)], 0.06, NO_SHADOW);
    }
    cyl(N, 'pipeDark', X(cut.x0 + 1.2), 5.4, -5.5, 0.22, 0.22, 12, 12, NO_SHADOW);
    cyl(N, 'rust', X(cut.x0 + 1.9), 5.4, -5.6, 0.12, 0.12, 12, 10, NO_SHADOW);
    boards.add(groups[0], ['BLOCK 17', 'STAIR C, LANDING 4'], 3.4, X(4.2), 8.9, -5.9, 0, { bg: '#1a2024', fg: '#f0ead8', accent: '#ffa04a' });
    boards.add(groups[0], ['CLOSED', 'NO WAY DOWN'], 2.4, X(0.2), 9.3, 0, Math.PI / 2, { bg: '#e0aa20', fg: '#141414', accent: '#141414', stripes: '#141414' });
  }

  // --- The floor, and the flooded cut in it ------------------------------------------------------------------------------
  for (const [i, r] of ROOMS.entries()) {
    if (i === 0) continue;
    const { vis, bar } = builders[i];
    const cut = i === 1 ? CUTS[1] : null;
    const floor = (a, c) => vis(N, 'commons', X(a), -0.3, -r.half - 0.1, X(c), 0, r.half + 0.1, { castShadow: false, boxUvScale: 0.26 });
    if (cut) {
      floor(r.x0 - 1.2, cut.x0);
      floor(cut.split + cut.strip, r.x1 + 1);
      vis(N, 'blockDark', X(cut.x0 - 0.3), cut.bottom, -r.half, X(cut.x0), -0.3, r.half, BIG);
      vis(N, 'blockDark', X(cut.x1), cut.bottom, -r.half, X(cut.x1 + 0.3), -0.3, r.half, BIG);
      vis(N, 'darkGlass', X(cut.x0), cut.bottom, -r.half, X(cut.x1), -0.95, r.half, FLAT);
      vis(N, 'safetyYellow', X(cut.x0 - 0.3), 0.005, -r.half, X(cut.x0), 0.02, r.half, FLAT);
      for (let z = -r.half + 0.3; z < r.half; z += 0.6) bar(N, 'rust', [X(cut.split + cut.strip), -0.15, z], [X(cut.split + cut.strip - 0.2 - rand() * 0.25), -0.24, z], 0.035, NO_SHADOW);
      for (const z of [-4, 0, 4]) bar(N, 'legSteel', [X(cut.split + 1), -0.35, z], [X(cut.x1), -2.4, z], 0.16, NO_SHADOW);
    } else floor(r.x0 - (i === 2 ? 0 : 1), r.x1 + (i === ROOMS.length - 1 ? 1 : 0));
    // A gutter down the middle, grated.
    for (let x = r.x0; x < r.x1 - 1; x += 2) {
      if (cut && x > cut.x0 - 2 && x < cut.x1) continue;
      vis(N, 'grate', X(x + 0.06), 0.004, -0.22, X(x + 1.94), 0.022, 0.22, { ...FLAT, boxUvScale: 1.1 });
    }
  }

  // --- Cover: barriers, plinths, pumps -----------------------------------------------------------------------------------
  for (const c of COVER) {
    const i = ROOMS.findIndex((r) => c.x < r.x1 + 0.5);
    const { vis, cyl, bar } = builders[i];
    const [x0, x1, z0, z1] = [c.x - c.w / 2, c.x + c.w / 2, c.z - c.d / 2, c.z + c.d / 2];
    if (c.kind === 'pump') {
      vis(N, 'blockDark', X(x0), 0, z0, X(x1), 0.5, z1, { ...BIG, bevel: 0.05 });
      cyl(N, 'trayPaint', X(c.x), 1.5, c.z, 1.25, 1.4, 2.1, 20);
      cyl(N, 'legSteel', X(c.x), 2.7, c.z, 0.8, 1.25, 0.4, 20);
      cyl(N, 'safetyYellow', X(c.x), 1.1, c.z, 1.44, 1.46, 0.2, 20, NO_SHADOW);
      cyl(N, 'pipeDark', X(c.x), 6.2, c.z, 0.34, 0.34, 7, 12, NO_SHADOW);
      for (const s of [-1, 1]) {
        cyl(N, 'rust', X(c.x), 0.95, c.z + s * 1.45, 0.3, 0.3, 0.5, 12, { ...NO_SHADOW, rot: [Math.PI / 2, 0, 0] });
        bar(N, 'legSteel', [X(x0 + 0.15), 0.5, c.z + s * 1.5], [X(x0 + 0.15), 2.5, c.z + s * 1.2], 0.12, NO_SHADOW);
      }
      continue;
    }
    // A cast barrier with a foot, and a stripe where a trolley would hit it.
    vis(N, 'blockDark', X(x0), 0, z0, X(x1), 0.28, z1, { ...BIG, bevel: 0.04 });
    vis(N, 'blockWall', X(x0 + 0.08), 0.28, z0 + 0.08, X(x1 - 0.08), c.h - 0.08, z1 - 0.08, { ...BIG, bevel: 0.06 });
    vis(N, 'safetyYellow', X(x0 + 0.06), c.h - 0.34, z0 + 0.06, X(x1 - 0.06), c.h - 0.2, z1 - 0.06, { ...FLAT, boxUvScale: 0.5 });
    vis(N, 'legSteel', X(x0 + 0.02), c.h - 0.08, z0 + 0.02, X(x1 - 0.02), c.h, z1 - 0.02, { ...NO_SHADOW, boxUvScale: 0.5 });
  }
  {
    const p = PARAPET;
    const { vis } = builders[6];
    vis(N, 'blockWall', X(p.x0), 0, p.z0, X(p.x1), p.h - 0.1, p.z1, BIG);
    vis(N, 'safetyYellow', X(p.x0 - 0.04), p.h - 0.1, p.z0 - 0.04, X(p.x1 + 0.04), p.h, p.z1 + 0.04, { boxUvScale: 0.5 });
  }

  // --- The survey locker, the last gate's frame, supply lockers -----------------------------------------------------------
  {
    const { vis } = builders[3];
    vis(N, 'trayPaint', X(147.4), 0, -5.5, X(149.6), 2.3, -5.3, { boxUvScale: 0.6 });
    for (const e of [147.4, 149.5]) vis(N, 'trayPaint', X(e), 0, -5.5, X(e + 0.1), 2.3, -5.05, NO_SHADOW);
    for (const y of [0, 0.85, 2.2]) vis(N, 'legSteel', X(147.4), y, -5.5, X(149.6), y + 0.1, -5.05, NO_SHADOW);
    vis(N, 'coldTube', X(147.6), 2.14, -5.2, X(149.4), 2.19, -5.12, GHOST);
    boards.add(groups[3], ['LONGCASE', 'SURVEY STORE, DIG NINE'], 2.6, X(148.5), 2.75, -5.4, 0, { bg: '#d8cfae', fg: '#1d2a2c', accent: '#7a5a24', serif: true });
    const g = builders[7].vis;
    for (const s of [-1, 1]) g(N, 'legSteel', X(GATE.x - 0.3), 0, Math.min(s * (GATE.half - 0.5), s * GATE.half), X(GATE.x + 0.8), GATE.h, Math.max(s * (GATE.half - 0.5), s * GATE.half), BIG);
    boards.add(groups[7], ['GATE 11', 'TWO KEEPERS, BOTH WHEELS'], 3, X(326.6), 4.1, -5.7, 0, { bg: '#20262a', fg: '#e8e4d6', accent: '#ff5a3a' });
  }
  for (const c of CACHES) {
    if (c.timeline !== NOW) continue;
    const i = ROOMS.findIndex((r) => c.x < X(r.x1 + 0.5));
    const s = Math.sign(c.z);
    builders[i].vis(N, 'trayPaint', c.x - 0.55, 0, c.z - 0.28 + s * 0.3, c.x + 0.55, 1.5, c.z + 0.28 + s * 0.3, { bevel: 0.03, boxUvScale: 0.6 });
    cacheSpots.push({ id: c.id, layer: N, group: groups[i], at: [c.x, 1.56, c.z + s * 0.1] });
  }
  return { cacheSpots };
}
