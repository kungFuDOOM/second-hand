/**
 * 2411, dressed: Merrow Central Library and Records Hall on a warm October morning, in use. Chairs pulled out,
 * tea going cold, a cardigan over a chair back, the paper with the barrier story on every table and nobody
 * reading that page. x is local to the level, like the plan in layout.js.
 */
import { CELLS, COVER, DECON, GALLERY_Y, INTAKE, ORIGIN_X, VESSEL, sectionFor } from './layout.js';

const PI = Math.PI;
const WEST = -PI / 2;
const EAST = PI / 2;

export function dressLibrary(k) {
  const { T, X, vis, cyl, bar, col, section, note, sign, props, bookcase, pendant, rugs, push, STYLE } = k;
  const { local, rand, drape, mug, longcase, wallClock, bookRow, bookPile, NO_SHADOW, FLAT, GHOST } = props;

  const chair = props.instanced('library-chair', T, (p) => {
    p('leather', -0.21, 0.45, -0.19, 0.21, 0.495, 0.21, { bevel: 0.018 });
    p('warmWood', -0.22, 0.4, -0.21, 0.22, 0.45, 0.22);
    for (const x of [-0.195, 0.195]) {
      p('warmWood', x - 0.02, 0, 0.17, x + 0.02, 0.42, 0.21);
      p('warmWood', x - 0.02, 0, -0.22, x + 0.02, 0.95, -0.18);
      p('warmWood', x - 0.012, 0.18, -0.2, x + 0.012, 0.21, 0.19);
    }
    p('warmWood', -0.21, 0.85, -0.215, 0.21, 0.96, -0.18);
    p('warmWood', -0.19, 0.62, -0.21, 0.19, 0.67, -0.19);
    for (const x of [-0.08, 0, 0.08]) p('warmWood', x - 0.012, 0.66, -0.208, x + 0.012, 0.86, -0.192);
  });
  const radiator = props.instanced('library-radiator', T, (p, b) => {
    for (let i = 0; i < 13; i++) b.addCylinder(T, 'enamel', -0.6 + i * 0.1, 0.46, 0, 0.042, 0.042, 0.66, 8, {});
    for (const y of [0.16, 0.76]) b.addCylinder(T, 'enamel', 0, y, 0, 0.035, 0.035, 1.3, 8, { rot: [0, 0, PI / 2] });
    for (const x of [-0.55, 0.55]) p('enamel', x - 0.03, 0, -0.05, x + 0.03, 0.14, 0.05);
    b.addCylinder(T, 'enamel', 0.68, 0.1, 0, 0.02, 0.02, 0.2, 6, {});
  });
  const truck = props.instanced('library-truck', T, (p, b) => {
    for (const y of [0.24, 0.62]) p('warmWood', -0.46, y, -0.21, 0.46, y + 0.03, 0.21);
    for (const x of [-0.47, 0.47]) p('walnut', x - 0.02, 0.12, -0.22, x + 0.02, 1.02, 0.22, { boxUvScale: 1.2 });
    for (const x of [-0.4, 0.4]) for (const z of [-0.17, 0.17]) b.addCylinder(T, 'ironWork', x, 0.06, z, 0.06, 0.06, 0.03, 12, { rot: [PI / 2, 0, 0] });
  });
  const turned = (x, y, z, ry) => local(T, X(x), y, z, ry);

  /** A returns trolley with books on both decks. */
  function trolley(x, z, solid = true) {
    truck(X(x), 0, z, 0);
    for (const y of [0.27, 0.65]) bookRow(X(x) - 0.42, X(x) + (y > 0.5 ? 0.12 : 0.4), y, z + 0.08, 1, { tall: 0.28, gaps: 0.2 });
    bookPile(X(x) + 0.28, 0.65, z, 3);
    if (solid) col(T, X(x) - 0.5, 0, z - 0.24, X(x) + 0.5, 1.02, z + 0.24, `trolley-${x}`, 'cover');
  }
  /** A framed sheet on a wall: `rotY` as for a sign. */
  function framed(kind, w, x, y, z, rotY, ratio = 0.7) {
    const [nx, nz] = [Math.sin(rotY), Math.cos(rotY)];
    const h = w * ratio;
    const [hx, hz] = Math.abs(nx) > 0.5 ? [0.02, w / 2 + 0.07] : [w / 2 + 0.07, 0.02];
    vis(T, 'walnut', X(x) + nx * 0.03 - hx, y - h / 2 - 0.07, z + nz * 0.03 - hz, X(x) + nx * 0.03 + hx, y + h / 2 + 0.07, z + nz * 0.03 + hz, NO_SHADOW);
    note(T, kind, w, X(x) + nx * 0.056, y, z + nz * 0.056, { rotY });
  }
  /** Shelves across the end of a room, `n` the way they look along x. */
  function endCase(x, z0, z1, h, n) {
    const [a, b] = [Math.min(x, x + n * 0.4), Math.max(x, x + n * 0.4)].map(X);
    const face = X(x + n * 0.33);
    vis(T, 'books', Math.min(face, X(x)), 0.24, z0 + 0.05, Math.max(face, X(x)), h - 0.16, z1 - 0.05, { boxUvScale: 0.625 });
    vis(T, 'walnut', a, 0, z0, b, 0.24, z1, { boxUvScale: 0.9 });
    vis(T, 'walnut', a - (n < 0 ? 0.06 : 0), h - 0.16, z0 - 0.06, b + (n > 0 ? 0.06 : 0), h, z1 + 0.06, { boxUvScale: 0.9 });
    const count = Math.max(1, Math.round((z1 - z0) / 1.6));
    for (let i = 0; i <= count; i++) vis(T, 'walnut', a, 0, z0 + ((z1 - z0) * i) / count - 0.05, b, h - 0.1, z0 + ((z1 - z0) * i) / count + 0.05, { boxUvScale: 0.9 });
    col(T, Math.min(X(x), X(x + n * 0.3)), 0, z0, Math.max(X(x), X(x + n * 0.3)), h, z1, `endcase-${x}-${z0}`);
  }
  /** A coat hung on the back of a chair that stands at x, z turned by `ry`. */
  const cardigan = (x, z, ry) => {
    const put = turned(x, 0, z, ry);
    const [cx, cz] = put.at(0, -0.2);
    drape(T, 'wool', cx, 0, cz, ry, 0.42, 0.07, 0.99, 0.42);
  };
  const satchel = (x, z, ry = 0) => {
    const put = turned(x, 0, z, ry);
    put('leather', -0.18, 0, -0.06, 0.18, 0.28, 0.06, { bevel: 0.03 });
    put('leather', -0.19, 0.12, 0.05, 0.19, 0.3, 0.075, { bevel: 0.012 });
    put('brass', -0.02, 0.13, 0.075, 0.02, 0.17, 0.082, NO_SHADOW);
  };
  /** Inlaid border round a floor. */
  function inlay(x0, x1, half, inset = 0.7) {
    for (const [mat, d, w] of [['clinicTile', 0, 0.24], ['brass', 0.3, 0.03]]) {
      const [a, b, z] = [X(x0 + inset + d), X(x1 - inset - d), half - inset - d];
      for (const s of [-1, 1]) {
        vis(T, mat, a, 0, s * z - w / 2, b, 0.004, s * z + w / 2, FLAT);
        const e = s < 0 ? a : b;
        vis(T, mat, e - w / 2, 0, -z, e + w / 2, 0.0036, z, FLAT);
      }
    }
  }
  const rug = (x0, z0, x1, z1) => rugs.push({ cell: 'all', x: X((x0 + x1) / 2), y: 0.009, z: (z0 + z1) / 2, w: x1 - x0, h: z1 - z0, turn: 0 });

  // Every reading desk of the plan: chairs, work left open, tea.
  for (const [n, c] of COVER.filter((d) => d.kind === 'desk').entries()) {
    section(sectionFor(c.minX));
    const [x0, x1] = [c.minX - ORIGIN_X, c.maxX - ORIGIN_X];
    const [xc, zc, top] = [(x0 + x1) / 2, (c.minZ + c.maxZ) / 2, c.h - 0.224];
    if (c.maxZ - c.minZ < x1 - x0) {
      // The front desk: the librarian's side is the wall side.
      chair(X(xc - 0.8), 0, c.minZ - 0.42, 0.3);
      note(T, 'openBook', 0.46, X(xc - 0.4), top, zc - 0.34, { flat: 0 });
      note(T, 'hours', 0.2, X(x1) - 0.07, 0.45, zc, { rotY: EAST });
      bookPile(X(x0 + 0.5), top, zc + 0.3, 5);
      mug(T, X(xc + 1.5), top, zc - 0.3, 'china');
      continue;
    }
    for (const s of [-1, 1]) {
      const pulled = rand() < 0.4 ? 0.3 + rand() * 0.2 : 0;
      const z = zc + s * 1.35;
      chair(X(x0 - 0.3 - pulled), 0, z + rand() * 0.16, EAST + (pulled ? rand() * 1.1 - 0.55 : 0));
      chair(X(x1 + 0.3 + (rand() < 0.3 ? 0.26 : 0)), 0, z - rand() * 0.16, WEST + rand() * 0.3 - 0.15);
      note(T, s * (n % 2 ? 1 : -1) > 0 ? 'openBook' : 'newspaper', s * (n % 2 ? 1 : -1) > 0 ? 0.42 : 0.5, X(xc - 0.44), top, zc + s * 1.5, { flat: EAST + rand() * 0.5 - 0.25 });
      if (rand() < 0.7) note(T, 'openBook', 0.4, X(xc + 0.44), top + 0.002, zc + s * 0.62, { flat: WEST + rand() * 0.6 - 0.3 });
      if (rand() < 0.6) mug(T, X(xc - 0.5), top, zc + s * 1.02, 'china');
    }
    bookPile(X(xc + 0.42), top, zc - 1.3, 4);
    if (n % 3 === 1) cardigan(x0 - 0.3, zc - 1.27, EAST);
    if (n % 2) satchel(x0 - 0.26, zc + 0.62, EAST);
  }

  // =========================================================================================================
  // 1. The entrance hall
  // =========================================================================================================
  section(0);
  const hall = INTAKE.halfZ;
  sign(T, ['MERROW CENTRAL LIBRARY', 'READING ROOM   MAPS   RECORDS HALL'], 4.6, X(7.94), 5.3, 0, WEST, STYLE.library);
  sign(T, ['TO THE READING ROOM', 'MIND THE STEP'], 3.4, X(33.94), 5.4, 0, WEST, STYLE.library);
  sign(T, ['PLEASE SIGN IN AT THE DESK', 'TUESDAY 4 OCTOBER 2411'], 2.4, X(17.24), 3.0, -4.6, WEST, STYLE.library);
  // Vestibule: the street doors behind, hooks, the paper of the day.
  longcase(T, X(7.72), -4.4, WEST, 2.3);
  col(T, X(7.5), 0, -4.72, X(8), 2.3, -4.08, 'hall-clock', 'cover');
  framed('harbourMap', 2.0, 7.94, 2.3, 4.8, WEST, 0.714);
  framed('storyHour', 0.8, 0.1, 2.1, 3.4, EAST, 1.36);
  framed('hours', 0.8, 0.1, 2.1, -3.4, EAST, 1.27);
  for (const x of [3, 5.6]) note(T, 'newspaper', 0.5, X(x + 0.3), 0.466, x < 4 ? 5.8 : -5.8, { flat: 0.4 });
  rug(1.4, -1.5, 7.4, 1.5);
  {
    // Coats on the south wall: people are in.
    const put = turned(3.6, 0, hall, PI);
    put('walnut', -1.3, 1.7, 0, 1.3, 1.86, 0.05, NO_SHADOW);
    for (let i = 0; i < 6; i++) {
      const lx = -1.1 + i * 0.44;
      put('brass', lx - 0.012, 1.66, 0.04, lx + 0.012, 1.76, 0.12, NO_SHADOW);
      if (i === 2 || i === 5) continue;
      const [cx, cz] = put.at(lx, 0.14);
      drape(T, i % 3 ? 'wool' : 'leather', cx, 0, cz, PI, 0.14, 0.06, 1.68, 0.6 + (i % 3) * 0.12);
    }
  }
  // The hall with the front desk.
  framed('barrierPlan', 1.5, 10.2, 1.7, -hall, 0, 0.62);
  framed('portrait', 0.7, 16.2, 1.7, -hall, 0, 1.3);
  note(T, 'lostCat', 0.3, X(12.3), 0.42, -5.47, { rotY: 0 });
  wallClock(T, X(8.64), 4.5, 0, [1, 0], 0.5);
  trolley(9.6, -7.2);
  trolley(20.2, -7.2);
  rug(9.6, -1.7, 16.6, 1.7);
  rug(18.6, -0.9, 25.6, 3.6);
  for (const x of [5.6, 13.2, 19.0, 23.0]) radiator(X(x), 0, -hall + 0.16, 0);
  chair(X(24.8), 0, -5.6, 0.9);
  chair(X(23.6), 0, -5.9, -0.6);
  framed('storyHour', 0.8, 26.36, 1.8, 6.0, WEST, 1.36);
  framed('hours', 0.8, 26.36, 1.8, -6.2, WEST, 1.27);
  inlay(8.6, 17.3, hall);
  inlay(17.5, 26.3, hall);
  inlay(26.9, 34, hall);
  framed('harbourMap', 1.6, 28.6, 1.6, -hall, 0, 0.714);
  radiator(X(31.4), 0, -hall + 0.16, 0);
  trolley(28.4, -6.9);
  for (const z of [-5.4, 5.4]) framed('portrait', 0.8, 33.98, 2.1, z, WEST, 1.3);

  // =========================================================================================================
  // 2. The reading room
  // =========================================================================================================
  section(1);
  const hallR = CELLS.halfZ;
  for (const s of [-1, 1]) {
    endCase(74, Math.min(s * 3.2, s * 10.8), Math.max(s * 3.2, s * 10.8), 3.4, -1);
    endCase(34.6, Math.min(s * 3.2, s * 8.6), Math.max(s * 3.2, s * 8.6), 3.4, 1);
    for (const [z, kind, ratio] of [[4.4, 'portrait', 1.3], [7.4, 'harbourMap', 0.714], [10.6, 'portrait', 1.3]]) framed(kind, kind === 'portrait' ? 1.1 : 2.2, 73.98, 5.2, s * z, WEST, ratio);
    for (const [z, kind, ratio] of [[4.6, 'barrierPlan', 0.62], [8.4, 'portrait', 1.3]]) framed(kind, kind === 'portrait' ? 1.1 : 2.4, 34.62, 5.4, s * z, EAST, ratio);
  }
  bookcase(X(49.4), X(73.2), GALLERY_Y, 5.16, -hallR, -1, 0.36);
  rug(38.8, -8.0, 51.6, -1.8);
  rug(38.8, 1.8, 51.6, 8.0);
  rug(58.8, -6.8, 70.4, 6.8);
  inlay(34.6, 74, 11.2, 0.5);
  for (const x of [43.4, 52.6, 57.0, 65.4]) trolley(x, x < 50 || x > 60 ? 9.9 : -9.8);
  for (const [x, z, ry] of [[44.6, 9.8, 2.6], [58.6, 9.6, -2.8], [64.2, -9.4, 0.4], [54.4, 9.7, 3.4]]) chair(X(x), 0, z, ry);
  for (const [x, z] of [[53.4, -13.6], [62.8, -13.6], [66.8, 13.2], [40.2, 13.4]]) {
    // Somewhere to sit on the galleries.
    chair(X(x), GALLERY_Y, z, z < 0 ? 0.4 : PI - 0.4);
    bookPile(X(x + 0.5), GALLERY_Y, z, 4);
  }
  wallClock(T, X(34.66), 9.4, 0, [1, 0], 0.8);

  // =========================================================================================================
  // 3. Map room, stacks and vault
  // =========================================================================================================
  section(2);
  const mid = DECON.halfZ;
  sign(T, ['MAP ROOM', 'NORTH AISLE'], 2.6, X(78.98), 3.6, -2.0, WEST, STYLE.library);
  sign(T, ['BOILER ROOM', 'BOXES FOR REMOVAL   DO NOT STACK HERE'], 2.6, X(78.98), 3.6, 2.0, WEST, STYLE.library);
  for (const s of [-1, 1]) endCase(74.6, Math.min(s * 3.0, s * 8.2), Math.max(s * 3.0, s * 8.2), 3.2, 1);
  // A free standing range of the closed stacks, books both sides.
  for (const s of [-1, 1]) bookcase(X(75.6), X(79.6), 0, 2.5, 6.9, s, 0.3, { real: true, solid: false });
  col(T, X(75.5), 0, 6.56, X(79.7), 2.5, 7.24, 'stack-range');
  trolley(78.6, 5.4);
  framed('hours', 0.8, 78.9, 1.95, 0, WEST, 1.27);
  bookcase(X(83.6), X(93.6), 0, 2.4, -mid, -1, 0.42, { real: true });
  bookcase(X(83.6), X(93.4), 0, 3.4, -0.5, 1, 0.38, { real: true });
  bookcase(X(83.4), X(93.6), 0, 3.4, 0.5, -1, 0.38);
  // Plan chests down the aisles, a map out on top of each.
  for (const [x, z] of k.chests) {
    vis(T, 'walnut', X(x), 0, z - 0.45, X(x + 2), 0.6, z + 0.45, { boxUvScale: 0.9 });
    vis(T, 'warmWood', X(x - 0.03), 0.58, z - 0.48, X(x + 2.03), 0.62, z + 0.48, { bevel: 0.012, segments: 1 });
    for (const face of [-1, 1]) {
      for (let y = 0.08; y < 0.5; y += 0.13) {
        for (const lx of [0.05, 1.03]) vis(T, 'warmWood', X(x + lx), y, z + face * 0.455 - 0.006, X(x + lx + 0.92), y + 0.11, z + face * 0.455 + 0.006, NO_SHADOW);
        for (const lx of [0.3, 0.62, 1.28, 1.6]) vis(T, 'brass', X(x + lx), y + 0.045, z + face * 0.47 - 0.01, X(x + lx + 0.1), y + 0.075, z + face * 0.47 + 0.01, NO_SHADOW);
      }
    }
    note(T, x > 87 ? 'harbourMap' : 'barrierPlan', 1.1, X(x + 0.9), 0.626, z, { flat: rand() * 0.3 - 0.15 });
    bookPile(X(x + 1.75), 0.62, z - 0.2, 3);
  }
  for (const [x, z, ry] of [[88.0, -8.7, WEST], [92.0, -5.6, 2.4], [88.4, 1.8, WEST + 0.3], [77.0, -5.8, 0.6]]) chair(X(x), 0, z, ry);
  rug(84.4, -7.4, 93.0, -1.6);
  for (const s of [-1, 1]) {
    // Behind the vault: shelves to the roof beams, with their ladder.
    bookcase(X(95.4), X(103.4), s < 0 ? 0 : 3.6, s < 0 ? 2.6 : 6.4, s * mid, s, 0.45);
    endCase(104, Math.min(s * 3.0, s * 9.2), Math.max(s * 3.0, s * 9.2), 3.4, -1);
    endCase(94.6, Math.min(s * 2.2, s * 9.2), Math.max(s * 2.2, s * 9.2), 3.4, 1);
  }
  for (const dx of [-0.24, 0.24]) bar(T, 'warmWood', [X(99.2 + dx), 0, 8.3], [X(99.2 + dx), 5.4, 9.5], 0.06, {});
  for (let i = 1; i < 13; i++) vis(T, 'warmWood', X(98.96), i * 0.41, 8.3 + i * 0.0911 - 0.04, X(99.44), i * 0.41 + 0.04, 8.3 + i * 0.0911 + 0.04, NO_SHADOW);
  rug(96.4, -5.6, 102.4, 5.6);
  
  // =========================================================================================================
  // 4. The records rotunda
  // =========================================================================================================
  section(3);
  sign(T, ['RECORDS HALL', 'BIRTHS   DEEDS   HARBOUR LOGS'], 5.0, X(139.9), 6.2, 0, WEST, STYLE.library);
  const { x: vx } = VESSEL;
  for (const s of [-1, 1]) {
    endCase(140, Math.min(s * 3.2, s * 11), Math.max(s * 3.2, s * 11), 3.6, -1);
    endCase(104.6, Math.min(s * 3.2, s * 11), Math.max(s * 3.2, s * 11), 3.6, 1);
    for (const [z, kind, w, ratio] of [[5.4, 'portrait', 1.2, 1.3], [9.0, 'barrierPlan', 2.6, 0.62]]) {
      framed(kind, w, 139.98, 5.6, s * z, WEST, ratio);
      framed(kind, w, 104.62, 5.6, s * z, EAST, ratio);
    }
  }
  wallClock(T, X(104.66), 9.4, 0, [1, 0], 0.9);
  // Rings laid in the floor round the desk.
  for (const [r, w, mat] of [[3.6, 0.1, 'brass'], [4.6, 0.5, 'clinicTile'], [5.1, 0.05, 'brass'], [7.4, 0.3, 'clinicTile'], [7.8, 0.05, 'brass']]) {
    const ring = k.ringGeometry(r - w / 2, r + w / 2);
    push.push(T, mat, ring, { pos: [vx, 0.005 + r * 0.0003, 0], rot: [-PI / 2, 0, 0], castShadow: false, boxUvScale: 0.5 });
    ring.dispose();
  }
  // A ring of opal lamps over all of it.
  for (let i = 0; i < 18; i++) {
    const [a, b] = [(i / 18) * PI * 2, ((i + 1) / 18) * PI * 2];
    bar(T, 'brass', [vx + Math.cos(a) * 3.4, 8.6, Math.sin(a) * 3.4], [vx + Math.cos(b) * 3.4, 8.6, Math.sin(b) * 3.4], 0.07);
    if (i % 2) continue;
    push.addCylinder(T, 'lampLight', vx + Math.cos(a) * 3.4, 8.42, Math.sin(a) * 3.4, 0.11, 0.15, 0.24, 12, GHOST);
    push.addCylinder(T, 'brass', vx + Math.cos(a) * 3.4, 8.56, Math.sin(a) * 3.4, 0.05, 0.12, 0.06, 10, NO_SHADOW);
    if (i % 6 === 0) bar(T, 'brass', [vx + Math.cos(a) * 3.4, 8.6, Math.sin(a) * 3.4], [vx, 12.4, 0], 0.03);
  }
  cyl(T, 'brass', vx, 14.6, 0, 0.03, 0.03, 4.6, 8, NO_SHADOW);
  for (const [x, z, ry] of [[126.6, 8.0, 2.2], [119.8, 7.6, -2.6], [134.6, 5.2, -1.4], [106.4, 5.4, 1.5]]) chair(X(x), 0, z, ry);
  trolley(114.6, 9.9);
  trolley(130.6, 9.4);
  note(T, 'newspaper', 0.5, X(114.5), 0.466, -5.4, { flat: 0.5 });
  for (const s of [-1, 1]) for (const a of [0.5, 1.2, 2.0, 2.7]) note(T, a > 1.5 ? 'openBook' : 'newspaper', 0.46, vx + Math.cos(a) * 1.75, 1.104, s * Math.sin(a) * 1.75, { flat: (s > 0 ? PI / 2 - a : PI / 2 + a) + PI / 2 });
}

/**
 * The hall's regulator, on the ring desk where the vessel will stand: a skeleton clock in a brass frame, going.
 * `movable` makes what turns. Returns `step(dt)`.
 */
export function buildRegulator({ T, vis, cyl, bar, movable, group, note }) {
  const { x } = VESSEL;
  const DIAL = 5.0;
  cyl(T, 'walnut', x, 1.32, 0, 1.1, 1.25, 0.46, 32, { boxUvScale: 0.9 });
  cyl(T, 'brass', x, 1.57, 0, 1.14, 1.14, 0.05, 32, { castShadow: false });
  for (const dx of [-0.42, 0.42]) {
    for (const s of [-1, 1]) {
      bar(T, 'brass', [x + dx, 1.58, s * 0.98], [x + dx, 4.4, s * 0.62], 0.11, {});
      bar(T, 'brass', [x + dx, 4.4, s * 0.62], [x + dx, 6.05, 0], 0.09, {});
      cyl(T, 'brass', x + dx, 1.66, s * 0.98, 0.09, 0.13, 0.16, 14);
    }
    vis(T, 'brass', x + dx - 0.04, 2.66, -0.84, x + dx + 0.04, 2.76, 0.84);
    vis(T, 'brass', x + dx - 0.04, 4.1, -0.68, x + dx + 0.04, 4.2, 0.68);
  }
  cyl(T, 'brass', x, 6.1, 0, 0.05, 0.12, 0.3, 14);
  for (const s of [-1, 1]) {
    cyl(T, 'walnut', x + s * 0.5, DIAL, 0, 0.9, 0.9, 0.1, 40, { rot: [0, 0, Math.PI / 2], boxUvScale: 1 });
    cyl(T, 'brass', x + s * 0.54, DIAL, 0, 0.84, 0.84, 0.08, 40, { rot: [0, 0, Math.PI / 2] });
    note(T, 'hallClock', 1.52, x + s * 0.585, DIAL, 0, { rotY: s * (Math.PI / 2), glow: 0.12 });
  }
  const gear = (r, teeth, width) => (p, b) => {
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      b.addBox(T, 'brass', 0, Math.sin(a) * r, Math.cos(a) * r, width, 0.12, ((Math.PI * 2 * r) / teeth) * 0.98, { rot: [-a + Math.PI / 2, 0, 0] });
      b.addBox(T, 'brass', 0, Math.sin(a) * (r + 0.08), Math.cos(a) * (r + 0.08), width, 0.07, 0.08, { rot: [-a, 0, 0] });
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.addBox(T, 'brass', 0, (Math.sin(a) * r) / 2, (Math.cos(a) * r) / 2, width * 0.7, 0.07, r, { rot: [-a, 0, 0] });
    }
    b.addCylinder(T, 'brass', 0, 0, 0, 0.1, 0.1, 0.4, 12, { rot: [0, 0, Math.PI / 2] });
  };
  const great = movable(group, T, gear(0.72, 30, 0.08));
  great.position.set(x + 0.14, 2.72, 0.16);
  const escape = movable(group, T, gear(0.4, 15, 0.07));
  escape.position.set(x - 0.08, 3.72, -0.22);
  const pendulum = movable(group, T, (p, b) => {
    p('brass', -0.018, -2.5, -0.022, 0.018, 0, 0.022);
    b.addCylinder(T, 'brass', 0, -2.5, 0, 0.27, 0.27, 0.09, 28, { rot: [0, 0, Math.PI / 2] });
  });
  pendulum.position.set(x - 0.28, 4.62, 0);
  let t = 0;
  return {
    step(dt) {
      t += dt;
      const whole = Math.floor(t);
      const k = Math.min(1, (t - whole) / 0.12);
      escape.rotation.x = (whole + k) * ((Math.PI * 2) / 15);
      great.rotation.x = -(whole + k) * ((Math.PI * 2) / 180);
      pendulum.rotation.x = Math.sin(t * Math.PI) * 0.13;
    },
  };
}
