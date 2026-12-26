/**
 * The ironwork of 2650's Old Harbour: structural frames, plated and piped walls, caged lamps, blast door
 * gear, the Bulkhead 09 set piece and every kind of cover. It only draws; the builder (harbourLevel.js) owns
 * the plan and nearly all colliders. Two rules keep play honest:
 *   - cover is dressed strictly inside the box layout.js gives it, so what stops a bullet is what you see;
 *   - anything without a collider hugs a wall (within 0.35 m) or hangs above head height.
 * Everything goes into the level's merged batches. Lamps also hand back light pools and shafts to draw.
 */
import * as THREE from 'three';

const NO_SHADOW = { castShadow: false };
const FLAT = { castShadow: false, receiveShadow: true };
const GHOST = { castShadow: false, receiveShadow: false };
const SODIUM = '#ff9a45';
const COLD = '#8ccdf4';
const HAZARD = '#ff3018';

export function createIndustry({ N, X, vis, cyl, bar, pipeX, pipeZ, col, push, rand, HALF, WALL_H }) {
  const pools = [];
  const shafts = [];
  const marks = []; // wear decals that belong to a fixing: rust under a bracket, scorch round a lamp

  // --- Sections of steel ----------------------------------------------------------------------------------
  /** I-beams, by the axis they run along. `w` flange width, `h` depth between the flanges. */
  const beamY = (mat, x, z, y0, y1, w, h, alongX = false, opts = {}) => {
    const t = 0.035;
    if (alongX) {
      for (const s of [-1, 1]) vis(N, mat, x + (s * h) / 2 - t, y0, z - w / 2, x + (s * h) / 2 + t, y1, z + w / 2, opts);
      vis(N, mat, x - h / 2, y0, z - t * 0.7, x + h / 2, y1, z + t * 0.7, NO_SHADOW);
    } else {
      for (const s of [-1, 1]) vis(N, mat, x - w / 2, y0, z + (s * h) / 2 - t, x + w / 2, y1, z + (s * h) / 2 + t, opts);
      vis(N, mat, x - t * 0.7, y0, z - h / 2, x + t * 0.7, y1, z + h / 2, NO_SHADOW);
    }
  };
  const beamX = (mat, x0, x1, y, z, w, h, opts = {}) => {
    for (const s of [-1, 1]) vis(N, mat, x0, y + (s * h) / 2 - 0.035, z - w / 2, x1, y + (s * h) / 2 + 0.035, z + w / 2, opts);
    vis(N, mat, x0, y - h / 2, z - 0.025, x1, y + h / 2, z + 0.025, NO_SHADOW);
  };
  const beamZ = (mat, z0, z1, x, y, w, h, opts = {}) => {
    for (const s of [-1, 1]) vis(N, mat, x - w / 2, y + (s * h) / 2 - 0.035, z0, x + w / 2, y + (s * h) / 2 + 0.035, z1, opts);
    vis(N, mat, x - 0.025, y - h / 2, z0, x + 0.025, y + h / 2, z1, NO_SHADOW);
    for (let z = z0 + 0.9; z < z1 - 0.3; z += 1.8) vis(N, mat, x - w / 2 + 0.02, y - h / 2, z - 0.02, x + w / 2 - 0.02, y + h / 2, z + 0.02, NO_SHADOW);
  };
  const boltX = (x, y, z, r = 0.045) => cyl(N, 'gunSteel', x, y, z, r, r, 0.05, 6, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
  const boltZ = (x, y, z, r = 0.045) => cyl(N, 'gunSteel', x, y, z, r, r, 0.05, 6, { rot: [Math.PI / 2, 0, 0], ...NO_SHADOW });

  /** A hanging chain: links turned a quarter each, with a hook block at the end. */
  function chain(x, y0, y1, z, hook = true) {
    const pitch = 0.13;
    const n = Math.floor((y0 - y1) / pitch);
    for (let i = 0; i < n; i++) {
      const y = y0 - (i + 0.5) * pitch;
      const [dx, dz] = i % 2 ? [0.035, 0] : [0, 0.035];
      for (const s of [-1, 1]) vis(N, 'gunSteel', x + s * dx - 0.012, y - 0.08, z + s * dz - 0.012, x + s * dx + 0.012, y + 0.08, z + s * dz + 0.012, NO_SHADOW);
    }
    if (!hook) return;
    vis(N, 'safetyYellow', x - 0.09, y1 - 0.24, z - 0.13, x + 0.09, y1 + 0.04, z + 0.13, { bevel: 0.03 });
    bar(N, 'gunSteel', [x, y1 - 0.22, z], [x, y1 - 0.42, z], 0.05);
    bar(N, 'gunSteel', [x, y1 - 0.42, z], [x, y1 - 0.48, z + 0.12], 0.05);
    bar(N, 'gunSteel', [x, y1 - 0.48, z + 0.12], [x, y1 - 0.36, z + 0.18], 0.045);
  }

  /** Ladder tray along X with a few cables lying in it, sagging between the rungs. */
  function cableTray(x0, x1, y, z, w = 0.4, cables = 3) {
    for (const s of [-1, 1]) vis(N, 'gunSteel', x0, y, z + (s * w) / 2 - 0.015, x1, y + 0.09, z + (s * w) / 2 + 0.015, NO_SHADOW);
    for (let x = x0 + 0.3; x < x1; x += 0.6) vis(N, 'gunSteel', x - 0.02, y, z - w / 2, x + 0.02, y + 0.02, z + w / 2, NO_SHADOW);
    for (let i = 0; i < cables; i++) pipeX(N, i === 1 ? 'pipeDark' : 'rubber', x0, x1, y + 0.05, z - w * 0.32 + (i * w * 0.64) / Math.max(1, cables - 1), 0.028 + (i % 2) * 0.012, NO_SHADOW);
  }

  /** A caged bulkhead lamp on a wall that faces `n` ([x, z]). Lights the wall round it and the floor below. */
  function wallLamp(x, y, z, n, { cold = false, floorY = 0, gain = 1, tired = false } = {}) {
    const at = (d, s, h) => [x + n[0] * d - n[1] * s, y + h, z + n[1] * d + n[0] * s];
    const box = (mat, d0, d1, s0, s1, h0, h1, o) => {
      const [a, b] = [at(d0, s0, h0), at(d1, s1, h1)];
      vis(N, mat, Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2]), Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2]), o);
    };
    box('gunSteel', 0, 0.06, -0.14, 0.14, -0.2, 0.2, NO_SHADOW);
    box(cold ? 'coldLedEmissive' : 'floodGlow', 0.06, 0.15, -0.075, 0.075, -0.13, 0.13, GHOST);
    for (const s of [-0.1, 0, 0.1]) box('pipeDark', 0.16, 0.18, s - 0.008, s + 0.008, -0.17, 0.17, NO_SHADOW);
    for (const h of [-0.17, 0, 0.15]) box('pipeDark', 0.05, 0.18, -0.11, 0.11, h, h + 0.018, NO_SHADOW);
    box('gunSteel', 0, 0.24, -0.16, 0.16, 0.2, 0.23, NO_SHADOW);
    const color = cold ? COLD : SODIUM;
    pools.push({ at: [x, y - 0.5, z], n: [n[0], 0, n[1]], r: [1.7, 2.1], color, gain: 5.5 * gain, tired });
    pools.push({ at: [x + n[0] * 1.1, floorY, z + n[1] * 1.1], n: [0, 1, 0], r: 2.7, color, gain: 4.2 * gain, tired });
  }

  /** A caged floodlight hung from above and tipped along `dir` ([x, z]). */
  function flood(x, y, z, dir, { cold = false, floorY = 0, throwBy = 1.6, r = 3.4, gain = 1, stem = 0.5, shaft = 0.09 } = {}) {
    vis(N, 'gunSteel', x - 0.02, y + 0.16, z - 0.02, x + 0.02, y + 0.16 + stem, z + 0.02, NO_SHADOW);
    const yaw = Math.atan2(-dir[1], dir[0]);
    const part = (mat, dx, dy, sx, sy, sz, o = NO_SHADOW) =>
      push(N, mat, new THREE.BoxGeometry(sx, sy, sz).translate(dx, dy, 0), { pos: [x, y, z], rot: [0, yaw, -0.95], ...o });
    part('safetyYellow', -0.08, 0, 0.16, 0.36, 0.5);
    part('gunSteel', -0.2, 0, 0.1, 0.24, 0.36);
    part(cold ? 'coldLedEmissive' : 'floodGlow', 0.03, 0, 0.05, 0.28, 0.42, GHOST);
    for (const k of [-0.14, 0, 0.14]) part('pipeDark', 0.09, k, 0.02, 0.018, 0.5);
    for (const k of [-0.2, -0.07, 0.07, 0.2]) push(N, 'pipeDark', new THREE.BoxGeometry(0.02, 0.36, 0.018).translate(0.1, 0, k), { pos: [x, y, z], rot: [0, yaw, -0.95], ...NO_SHADOW });
    const color = cold ? COLD : SODIUM;
    const foot = [x + dir[0] * throwBy, floorY, z + dir[1] * throwBy];
    pools.push({ at: foot, n: [0, 1, 0], r, color, gain: 6 * gain });
    for (const across of [[1, 0], [0, 1], [0.7, 0.7], [0.7, -0.7]]) shafts.push({ top: [x, y, z], bottom: [foot[0], floorY + 0.1, foot[2]], width: 0.4, spread: r * 2.6, color, gain: shaft * gain, across });
  }

  /** A beacon under its cage. It blinks on the hazard clock with the red pooled light. */
  function beacon(x, y, z, floorPool = null) {
    cyl(N, 'gunSteel', x, y, z, 0.13, 0.15, 0.07, 14, NO_SHADOW);
    cyl(N, 'beaconRed', x, y + 0.13, z, 0.085, 0.1, 0.19, 14, GHOST);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.4;
      bar(N, 'pipeDark', [x + Math.cos(a) * 0.125, y + 0.03, z + Math.sin(a) * 0.125], [x + Math.cos(a) * 0.1, y + 0.27, z + Math.sin(a) * 0.1], 0.014);
    }
    cyl(N, 'pipeDark', x, y + 0.27, z, 0.11, 0.11, 0.02, 12, NO_SHADOW);
    if (floorPool) pools.push({ ...floorPool, color: HAZARD, strobe: true });
  }

  /** A hydraulic ram between two points on one axis: barrel, gland, chromed rod, clevis at each end. */
  function ram(a, b, r, reach = 0.56) {
    const axis = [0, 1, 2].reduce((m, i) => (Math.abs(b[i] - a[i]) > Math.abs(b[m] - a[m]) ? i : m), 0);
    const rot = axis === 0 ? [0, 0, Math.PI / 2] : axis === 1 ? [0, 0, 0] : [Math.PI / 2, 0, 0];
    const len = Math.abs(b[axis] - a[axis]);
    const at = (k) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k);
    const rod = (mat, k0, k1, radius, seg = 16) => cyl(N, mat, ...at((k0 + k1) / 2), radius, radius, len * (k1 - k0), seg, { rot });
    rod('frameSteel', 0.05, reach, r);
    for (const k of [0.07, reach * 0.5, reach - 0.02]) rod('gunSteel', k - 0.02, k + 0.02, r * 1.2);
    rod('chrome', reach, 0.94, r * 0.5);
    for (const k of [0.02, 0.97]) {
      const c = at(k);
      vis(N, 'craneRust', c[0] - r * 1.1, c[1] - r * 1.1, c[2] - r * 1.1, c[0] + r * 1.1, c[1] + r * 1.1, c[2] + r * 1.1, { bevel: 0.02 });
    }
  }

  // --- Walls ------------------------------------------------------------------------------------------------
  /**
   * What is bolted to the sea wall between two buttresses, `x` its middle: repair plate, switch gear,
   * corrugated patching, a ladder, or an extract fan. `skip(x)` leaves openings alone.
   */
  function seaWallBay(x, i) {
    const w = X(x);
    const z = -HALF;
    const kind = i % 5;
    if (kind === 0) {
      vis(N, 'frameSteel', w - 1.35, 0.7, z, w + 1.35, 3.5, z + 0.05, FLAT);
      for (const s of [-1.2, -0.4, 0.4, 1.2]) for (const y of [0.85, 3.35]) boltZ(w + s, y, z + 0.06);
      vis(N, 'craneRust', w - 1.4, 2.0, z, w + 1.4, 2.16, z + 0.12, NO_SHADOW);
      marks.push({ kind: 'rust', x: w + 0.5, y: 1.2, z: z + 0.07, w: 1.4, h: 1.7, wall: [0, 1] });
    } else if (kind === 1) {
      vis(N, 'pipePaint', w - 0.75, 0.55, z, w + 0.75, 2.45, z + 0.3, { bevel: 0.03, boxUvScale: 0.5 });
      vis(N, 'gunSteel', w - 0.02, 0.62, z + 0.3, w + 0.02, 2.4, z + 0.315, NO_SHADOW);
      for (let k = 0; k < 5; k++) vis(N, 'pipeDark', w - 0.62, 0.74 + k * 0.08, z + 0.3, w - 0.14, 0.78 + k * 0.08, z + 0.315, NO_SHADOW);
      for (const [dx, m] of [[0.22, 'tealStatus'], [0.36, 'sodiumEmissive'], [0.5, 'beaconRed']]) vis(N, m, w + dx - 0.03, 2.12, z + 0.3, w + dx + 0.03, 2.18, z + 0.32, GHOST);
      vis(N, 'safetyYellow', w - 0.6, 1.5, z + 0.3, w - 0.2, 1.9, z + 0.312, NO_SHADOW);
      for (const dx of [-0.5, -0.2, 0.1, 0.4]) cyl(N, 'pipeDark', w + dx, 3.55, z + 0.12, 0.045, 0.045, 2.3, 8, NO_SHADOW);
    } else if (kind === 2) {
      vis(N, 'corrugated', w - 1.5, 0.15, z, w + 0.1, 3.7, z + 0.04, { ...FLAT, boxUvScale: 0.5 });
      push(N, 'corrugated', new THREE.BoxGeometry(1.5, 3.1, 0.04), { pos: [w + 0.75, 1.8, z + 0.09], rot: [0, 0, 0.035], boxUvScale: 0.5, ...NO_SHADOW });
      for (const y of [0.6, 3.1]) vis(N, 'craneRust', w - 1.6, y, z, w + 1.55, y + 0.1, z + 0.14, NO_SHADOW);
    } else if (kind === 3) {
      for (const s of [-0.24, 0.24]) vis(N, 'rust', w + s - 0.025, 0.2, z + 0.16, w + s + 0.025, 6.6, z + 0.2, NO_SHADOW);
      for (let y = 0.45; y < 6.5; y += 0.32) vis(N, 'rust', w - 0.24, y, z + 0.165, w + 0.24, y + 0.03, z + 0.195, NO_SHADOW);
      for (const y of [1.2, 3.4, 5.6]) for (const s of [-0.24, 0.24]) vis(N, 'gunSteel', w + s - 0.04, y, z, w + s + 0.04, y + 0.06, z + 0.17, NO_SHADOW);
      marks.push({ kind: 'rust', x: w, y: 1.7, z: z + 0.03, w: 1.1, h: 3.2, wall: [0, 1] });
    } else {
      vis(N, 'frameSteel', w - 0.85, 1.5, z, w + 0.85, 3.2, z + 0.16, { bevel: 0.03, boxUvScale: 0.5 });
      cyl(N, 'rubber', w, 2.35, z + 0.17, 0.68, 0.68, 0.03, 28, { rot: [Math.PI / 2, 0, 0], ...NO_SHADOW });
      for (let k = 0; k < 6; k++) push(N, 'gunSteel', new THREE.BoxGeometry(0.2, 0.6, 0.02).translate(0, 0.34, 0), { pos: [w, 2.35, z + 0.2], rot: [0.0, 0, (k * Math.PI) / 3 + 0.3], ...NO_SHADOW });
      cyl(N, 'gunSteel', w, 2.35, z + 0.21, 0.12, 0.12, 0.07, 14, { rot: [Math.PI / 2, 0, 0], ...NO_SHADOW });
      for (let k = -3; k <= 3; k++) vis(N, 'pipeDark', w + k * 0.2 - 0.012, 1.7, z + 0.25, w + k * 0.2 + 0.012, 3.0, z + 0.27, NO_SHADOW);
    }
  }
  function seaWall(x0, x1, skip = () => false) {
    cableTray(X(x0), X(x1), 6.15, -HALF + 0.3, 0.42, 4);
    vis(N, 'frameSteel', X(x0), 6.55, -HALF, X(x1), 6.8, -HALF + 0.2, { boxUvScale: 0.5 });
    for (let x = x0 + 2.4, i = Math.round(x0); x < x1 - 1; x += 5, i++) {
      if (!skip(x)) wallLamp(X(x), 3.1, -HALF + 0.46, [0, 1], { cold: i % 3 === 1, tired: i % 4 === 2 });
      if (x + 2.5 < x1 - 1 && !skip(x + 2.5)) seaWallBay(x + 2.5, i);
    }
  }

  /** The west face of a gate wall: blast door jambs, lifting rams, beacons, plated ribs, a tray above. */
  function blastGate(x, halfDoor, doorH) {
    const f = x - 0.3; // the wall's face
    for (const s of [-1, 1]) {
      const z = s * (halfDoor + 0.55);
      beamY('craneRust', f - 0.16, z, 0, 5.3, 0.36, 0.28, true);
      for (let y = 0.5; y < 5; y += 0.75) boltX(f - 0.34, y, z + 0.1);
      vis(N, 'safetyYellow', f - 0.345, 0.05, z - 0.17, f - 0.335, 1.3, z + 0.17, NO_SHADOW);
      ram([f - 0.2, 0.25, s * (halfDoor + 1.12)], [f - 0.2, 4.5, s * (halfDoor + 1.12)], 0.12);
      hoseDrop(f - 0.12, s * (halfDoor + 1.42));
      for (const zz of [5.9, 9.3]) {
        beamY('frameSteel', f - 0.15, s * zz, 0, WALL_H - 0.4, 0.3, 0.26, true);
        for (let y = 0.6; y < 6; y += 1.1) boltX(f - 0.32, y, s * zz + 0.08);
      }
      vis(N, 'frameSteel', f - 0.05, 0.4, s > 0 ? 6.3 : -8.9, f, 3.3, s > 0 ? 8.9 : -6.3, FLAT);
      vis(N, 'corrugated', f - 0.05, 0.1, s > 0 ? 9.7 : -13.2, f, 4.0, s > 0 ? 13.2 : -9.7, { ...FLAT, boxUvScale: 0.5 });
      wallLamp(f - 0.34, 3.7, s * 5.9, [-1, 0], { tired: s < 0 });
    }
    vis(N, 'craneRust', f - 0.36, doorH + 1.35, -halfDoor - 1.4, f, doorH + 1.75, halfDoor + 1.4, { bevel: 0.03, boxUvScale: 0.5 });
    vis(N, 'safetyYellow', f - 0.375, doorH + 1.42, -halfDoor - 0.9, f - 0.36, doorH + 1.6, halfDoor + 0.9, NO_SHADOW);
    for (const s of [-1, 1]) beacon(f - 0.22, doorH + 1.76, s * (halfDoor + 1.0), { at: [f - 1.7, 0, s * 2.2], n: [0, 1, 0], r: 3.2, gain: 5 });
    pools.push({ at: [f, 2.4, 0], n: [-1, 0, 0], r: [5.2, 3.2], color: HAZARD, gain: 3.2, strobe: true });
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [2.9, 13.6] : [-13.6, -2.9];
      pipeZ(N, 'pipeDark', a, b, f - 0.14, 6.3, 0.05, NO_SHADOW);
      pipeZ(N, 'rubber', a, b, f - 0.14, 6.16, 0.04, NO_SHADOW);
    }
  }
  function hoseDrop(x, z) {
    const curve = new THREE.CatmullRomCurve3([[x, 4.3, z], [x - 0.12, 3.2, z + 0.05], [x - 0.05, 1.8, z - 0.06], [x, 0.5, z]].map((p) => new THREE.Vector3(...p)));
    push(N, 'rubber', new THREE.TubeGeometry(curve, 14, 0.032, 6), NO_SHADOW);
  }

  /** Drainage trench: a dark slot, bearing bars across it, an angle iron frame. Flush with the floor at `y`. */
  function trench(x0, x1, z, y, w = 0.42) {
    vis(N, 'rubber', x0, y - 0.02, z - w / 2, x1, y + 0.004, z + w / 2, FLAT);
    for (const s of [-1, 1]) vis(N, 'gunSteel', x0, y - 0.02, z + (s * w) / 2 - 0.03, x1, y + 0.016, z + (s * w) / 2 + 0.03, FLAT);
    for (let x = x0 + 0.06; x < x1; x += 0.13) vis(N, 'gunSteel', x - 0.016, y - 0.01, z - w / 2, x + 0.016, y + 0.013, z + w / 2, FLAT);
  }
  function drain(x, z, y, r = 0.42) {
    cyl(N, 'gunSteel', x, y + 0.004, z, r, r, 0.018, 24, FLAT);
    cyl(N, 'rubber', x, y + 0.008, z, r * 0.84, r * 0.84, 0.018, 24, FLAT);
    for (let k = -3; k <= 3; k++) {
      const half = Math.sqrt(Math.max(0, 0.7 - (k / 3.6) ** 2)) * r;
      vis(N, 'gunSteel', x + (k * r) / 3.8 - 0.02, y, z - half, x + (k * r) / 3.8 + 0.02, y + 0.024, z + half, FLAT);
    }
    marks.push({ kind: 'oil', x, y: y + 0.012, z, w: r * 5, h: r * 5, turn: rand() * 6 });
  }

  // --- Cover -------------------------------------------------------------------------------------------------
  /** Splits a cover box into its long axis: `at(l0, l1, y0, y1, s0, s1)` in fractions of nothing, metres from the corner. */
  function frameOf(c) {
    const longZ = c.maxZ - c.minZ >= c.maxX - c.minX;
    const L = longZ ? c.maxZ - c.minZ : c.maxX - c.minX;
    const D = longZ ? c.maxX - c.minX : c.maxZ - c.minZ;
    const box = (mat, l0, l1, y0, y1, d0, d1, o) =>
      longZ ? vis(N, mat, c.minX + d0, c.y + y0, c.minZ + l0, c.minX + d1, c.y + y1, c.minZ + l1, o) : vis(N, mat, c.minX + l0, c.y + y0, c.minZ + d0, c.minX + l1, c.y + y1, c.minZ + d1, o);
    const point = (l, y, d) => (longZ ? [c.minX + d, c.y + y, c.minZ + l] : [c.minX + l, c.y + y, c.minZ + d]);
    /** Rotation that lays a Y cylinder along the long axis, or across it. */
    const lengthwise = longZ ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2];
    const across = longZ ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
    return { L, D, H: c.h, box, point, lengthwise, across, yaw: longZ ? Math.PI / 2 : 0 };
  }

  /** Reinforced steel barrier: riveted plate on a welded frame, raking stays behind, hazard kick strip. */
  function steelBarrier(c) {
    const { L, D, H, box, point } = frameOf(c);
    box('frameSteel', 0, L, 0, 0.12, 0, D, { bevel: 0.03 });
    box('craneRust', 0.04, L - 0.04, 0.12, H - 0.06, D * 0.3, D * 0.56, { bevel: 0.02, boxUvScale: 0.62 });
    box('frameSteel', 0, L, H - 0.14, H, D * 0.18, D * 0.68, { bevel: 0.03 });
    for (const l of [0, L / 2 - 0.07, L - 0.14]) {
      box('frameSteel', l, l + 0.14, 0.1, H - 0.04, D * 0.14, D * 0.72, { bevel: 0.02 });
      for (const y of [0.3, 0.62, 0.94]) {
        const [x, yy, z] = point(l + 0.07, y, D * 0.13);
        cyl(N, 'gunSteel', x, yy, z, 0.035, 0.035, 0.04, 6, { rot: frameOf(c).across, ...NO_SHADOW });
      }
      bar(N, 'frameSteel', point(l + 0.07, 0.14, D * 0.95), point(l + 0.07, H * 0.72, D * 0.62), 0.08, {});
    }
    for (const d of [D * 0.285, D * 0.565]) box('safetyYellow', 0.16, L - 0.16, 0.16, 0.4, d, d + 0.014, { ...NO_SHADOW, boxUvScale: 0.7 });
    box('rubber', L * 0.2, L * 0.36, H - 0.4, H - 0.3, D * 0.27, D * 0.59, NO_SHADOW); // vision slot
  }

  /** Sandbagged barricade: headers and stretchers, each bag sat a little differently, on a plank. */
  function sandbags(c) {
    const { L, D, H, point, yaw, box } = frameOf(c);
    box('sacking', 0.08, L - 0.08, 0, H - 0.16, 0.1, D - 0.1, NO_SHADOW); // no daylight between the bags
    const rows = 5;
    const rh = H / rows;
    for (let r = 0; r < rows; r++) {
      const header = r % 2 === 1;
      const w = header ? 0.34 : 0.6;
      const n = Math.max(2, Math.round(L / w));
      const deep = header ? 1 : 2;
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < deep; k++) {
          const size = [L / n, rh * 1.12, D / deep];
          const [x, y, z] = point(((i + 0.5) * L) / n, rh * (r + 0.5) - 0.005, (D * (k + 0.5)) / deep);
          push(N, 'sacking', pillow(size[0] * 0.98, Math.min(size[1], (H - rh * (r + 0.5)) * 2), size[2] * 0.98), { pos: [x, y, z], rot: [(rand() - 0.5) * 0.05, yaw + (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.04], boxUvScale: 0.9 });
        }
      }
    }
  }
  /** A filled bag: a low sphere pushed out toward its box, so the ends stay plump and the seams pinch. */
  function pillow(w, h, d) {
    const g = new THREE.SphereGeometry(1, 10, 6);
    const p = g.attributes.position;
    const soft = (v, e) => Math.sign(v) * Math.abs(v) ** e;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, (soft(p.getX(i), 0.5) * w) / 2, (soft(p.getY(i), 0.75) * h) / 2, (soft(p.getZ(i), 0.5) * d) / 2);
    g.computeVertexNormals();
    return g;
  }

  /** Cast barrier: the splayed road section, lifting eyes, a steel cap where trucks have caught it. */
  function castBarrier(c) {
    const { L, D, H, box, yaw } = frameOf(c);
    const half = D / 2;
    const shape = new THREE.Shape([[-half, 0], [half, 0], [half, 0.12], [half * 0.62, 0.4], [half * 0.46, H - 0.05], [-half * 0.46, H - 0.05], [-half * 0.62, 0.4], [-half, 0.12]].map(([x, y]) => new THREE.Vector2(x, y)));
    const body = new THREE.ExtrudeGeometry(shape, { depth: L, bevelEnabled: false }).translate(0, 0, -L / 2);
    push(N, 'nowConcrete', body, { pos: [(c.minX + c.maxX) / 2, c.y, (c.minZ + c.maxZ) / 2], rot: [0, yaw === 0 ? Math.PI / 2 : 0, 0], boxUvScale: 0.42 });
    box('craneRust', 0, L, H - 0.09, H, D * 0.24, D * 0.76, { bevel: 0.02 });
    for (const l of [0.02, L - 0.1]) box('frameSteel', l, l + 0.08, 0.02, H - 0.05, D * 0.2, D * 0.8, NO_SHADOW);
    for (const d of [0.012, D - 0.03]) box('safetyYellow', 0.12, L - 0.12, 0.01, 0.11, d - 0.012, d + 0.03, { ...NO_SHADOW, boxUvScale: 0.7 });
  }

  /** Winch housing: a motor and gearcase at one end, the drum and its rope between side plates. */
  function winch(c) {
    const { L, D, H, box, point, lengthwise } = frameOf(c);
    box('frameSteel', 0, L, 0, 0.16, 0, D, { bevel: 0.03 });
    const plates = [L * 0.36, L * 0.95];
    for (const l of plates) box('craneRust', l - 0.05, l + 0.05, 0.14, H - 0.04, D * 0.08, D * 0.92, { bevel: 0.03, boxUvScale: 0.6 });
    const mid = (plates[0] + plates[1]) / 2;
    const span = plates[1] - plates[0] - 0.1;
    const roll = (mat, l, y, d, r, len, seg = 20, o = {}) => cyl(N, mat, ...point(l, y, d), r, r, len, seg, { rot: lengthwise, ...o });
    const drum = Math.min(D * 0.4, H * 0.4);
    roll('gunSteel', mid, H * 0.54, D / 2, drum * 0.78, span);
    for (let i = 0, n = Math.floor(span / 0.075); i < n; i++) roll('rust', plates[0] + 0.09 + i * 0.075, H * 0.54, D / 2, drum * 0.86, 0.05, 18, NO_SHADOW);
    for (const l of [plates[0] + 0.07, plates[1] - 0.07]) roll('frameSteel', l, H * 0.54, D / 2, drum, 0.04, 24);
    box('pipePaint', 0.05, L * 0.33, 0.16, H - 0.02, D * 0.1, D * 0.9, { bevel: 0.05, boxUvScale: 0.6 });
    for (let i = 0; i < 5; i++) box('pipeDark', L * 0.07 + i * L * 0.05, L * 0.09 + i * L * 0.05, H * 0.4, H * 0.82, D * 0.07, D * 0.93, NO_SHADOW);
    box('safetyYellow', 0.03, L * 0.35, 0.2, 0.36, D * 0.08, D * 0.92, { ...NO_SHADOW, boxUvScale: 0.7 });
    box('frameSteel', plates[0], plates[1], H - 0.08, H, D * 0.3, D * 0.7, { bevel: 0.02 });
  }

  /** Strapped cargo container: corrugated sides in a corner post frame, door bars, webbing and ratchets. */
  function container(c) {
    const { L, D, H, box, point, across } = frameOf(c);
    box('corrugated', 0.07, L - 0.07, 0.14, H - 0.07, 0.05, D - 0.05, { boxUvScale: 0.8 });
    for (const l of [0, L - 0.13]) for (const d of [0, D - 0.13]) {
      box('craneRust', l, l + 0.13, 0, H, d, d + 0.13);
      for (const y of [0, H - 0.13]) box('gunSteel', l - 0.0, l + 0.13, y, y + 0.13, d, d + 0.13, { bevel: 0.02 });
    }
    for (const y of [0.06, H - 0.09]) for (const d of [0, D - 0.09]) box('craneRust', 0.1, L - 0.1, y, y + 0.09, d, d + 0.09, NO_SHADOW);
    for (const y of [0.06, H - 0.09]) for (const l of [0, L - 0.09]) box('craneRust', l, l + 0.09, y, y + 0.09, 0.1, D - 0.1, NO_SHADOW);
    box('frameSteel', 0.08, L - 0.08, H - 0.05, H - 0.02, 0.08, D - 0.08, NO_SHADOW);
    for (const k of [0.3, 0.7]) {
      box('safetyYellow', L * k - 0.04, L * k + 0.04, 0.02, H + 0.008, -0.006, D + 0.006, { ...NO_SHADOW, boxUvScale: 2 });
      for (const d of [0.0, D]) {
        const [x, y, z] = point(L * k, H * 0.62, d);
        cyl(N, 'gunSteel', x, y, z, 0.05, 0.05, 0.1, 10, { rot: across, ...NO_SHADOW });
      }
    }
    box('safetyYellow', L * 0.42, L * 0.58, H * 0.4, H * 0.7, D - 0.05, D - 0.035, { ...NO_SHADOW, boxUvScale: 1.2 });
  }

  /** Picks a dressing for a 2650 cover piece, so neighbours differ. */
  function cover(c, index) {
    if (c.kind === 'crate') container(c);
    else if (c.kind === 'winch') winch(c);
    else if (c.kind === 'sandbags') sandbags(c);
    else if (c.kind === 'cast') castBarrier(c);
    else steelBarrier(c, index);
    // Grounded: a dark contact stain round every piece.
    const [w, d] = [c.maxX - c.minX, c.maxZ - c.minZ];
    marks.push({ kind: 'oil', x: (c.minX + c.maxX) / 2, y: c.y + 0.012, z: (c.minZ + c.maxZ) / 2, w: w + 1.0, h: d + 1.0, turn: 0 });
  }

  function bollard(x, z) {
    cyl(N, 'frameSteel', X(x), 0.03, z, 0.34, 0.36, 0.06, 18, NO_SHADOW);
    cyl(N, 'craneRust', X(x), 0.27, z, 0.17, 0.22, 0.44, 16);
    cyl(N, 'safetyYellow', X(x), 0.36, z, 0.186, 0.2, 0.11, 16, { ...NO_SHADOW, boxUvScale: 1.6 });
    cyl(N, 'craneRust', X(x), 0.53, z, 0.27, 0.22, 0.1, 16);
    cyl(N, 'gunSteel', X(x), 0.6, z, 0.2, 0.27, 0.05, 16, NO_SHADOW);
    for (let i = 0; i < 6; i++) cyl(N, 'gunSteel', X(x) + Math.cos(i * 1.047) * 0.28, 0.075, z + Math.sin(i * 1.047) * 0.28, 0.03, 0.03, 0.04, 6, NO_SHADOW);
  }

  // --- The dry dock and Bulkhead 09 ---------------------------------------------------------------------------
  /** Portal frames over the dock with the ruin of its louvred roof: moonlight comes through in bars. */
  function dockRoof(dock) {
    const frames = [X(109), X(117.4), X(126.4)];
    for (const x of frames) {
      for (const s of [-1, 1]) {
        beamY('craneRust', x, s * 13.42, 0, 5.3, 0.36, 0.34);
        vis(N, 'frameSteel', x - 0.28, 0, s * 13.42 - 0.28, x + 0.28, 0.07, s * 13.42 + 0.28, NO_SHADOW);
        bar(N, 'craneRust', [x, 3.9, s * 13.3], [x, 5.1, s * 11.9], 0.2, {});
        col(N, x - 0.2, 0, s * 13.42 - 0.22, x + 0.2, 5.4, s * 13.42 + 0.22, `roof-post-${x}-${s}`);
        flood(x + 0.35, 4.55, s * 9.4, [0.35, -s * 0.94], { cold: x === frames[1], throwBy: 1.0, r: 3.6, gain: 0.8, stem: 0.4 });
      }
      beamZ('craneRust', -13.5, 13.5, x, 5.28, 0.34, 0.5);
    }
    for (const z of [-10.4, -6.7, -2.2, 2.2, 6.7, 10.4]) beamX('frameSteel', X(107.2), X(128.4), 5.68, z, 0.2, 0.26);
    // Louvre blades, some gone and some hanging.
    for (let x = dock.minX + 1.6, i = 0; x < dock.maxX - 0.2; x += 0.92, i++) {
      if (i % 7 === 4 || i % 11 === 6) continue;
      const loose = i % 9 === 2;
      const [z0, z1] = i % 5 === 1 ? [-6.8, 2.1] : i % 5 === 3 ? [-2.1, 6.8] : [-6.8, 6.8];
      push(N, 'corrugated', new THREE.BoxGeometry(0.56, 0.035, z1 - z0), { pos: [x, loose ? 5.62 : 5.86, (z0 + z1) / 2], rot: [loose ? 0.05 : 0, 0, 0.42], boxUvScale: 0.5 });
    }
    cableTray(X(107.6), X(127.6), 4.82, -4.6, 0.5, 4);
    cableTray(X(107.6), X(127.6), 4.82, 4.9, 0.4, 3);
    for (const x of [108.2, 112.6, 119.8, 123.6]) for (const z of [-4.6, 4.9]) for (const s of [-0.2, 0.2]) vis(N, 'gunSteel', X(x) - 0.01, 4.82, z + s - 0.01, X(x) + 0.01, 5.55, z + s + 0.01, NO_SHADOW);
    pipeX(N, 'pipePaint', X(107.4), X(128), 5.2, 3.4, 0.13);
    pipeX(N, 'rust', X(107.4), X(128), 5.25, 3.0, 0.07, NO_SHADOW);
    // Tackle over the dock, all of it above anyone's head.
    chain(X(112.6), 5.5, -1.1, -3.3);
    chain(X(119.6), 5.5, -0.2, 3.9);
    chain(X(121.9), 5.5, 0.9, -4.4);
    chain(X(119.95), 5.5, 2.4, 3.9, false);
  }

  /** The walls of the dock: ribs, walers, pipes on the north side, cable trays on the south. */
  function dockWalls(dock, y0) {
    for (const s of [-1, 1]) {
      const face = s * 7;
      for (const x of [107.5, 110.2, 112.0, 118.0, 120.0, 124.0]) {
        if (s > 0 && x < 112.4) continue; // the stair
        beamY('craneRust', X(x), face - s * 0.14, y0, -0.5, 0.34, 0.24);
        vis(N, 'frameSteel', X(x) - 0.26, y0, Math.min(face, face - s * 0.34), X(x) + 0.26, y0 + 0.08, Math.max(face, face - s * 0.34), NO_SHADOW);
        for (const y of [-3.4, -2.5, -1.6]) boltZ(X(x) + 0.1, y, face - s * 0.3);
        marks.push({ kind: 'rust', x: X(x), y: -2.4, z: face - s * 0.32, w: 0.34, h: 2.6, wall: [0, -s] });
      }
      const west = s > 0 ? X(112.6) : dock.minX;
      for (const y of [-0.62, -2.05]) vis(N, 'frameSteel', west, y, s > 0 ? 6.78 : -7, dock.maxX, y + 0.2, s > 0 ? 7 : -6.78, { boxUvScale: 0.5 });
    }
    // North: a fire main and a steam line on brackets, with a valve.
    pipeX(N, 'pipePaint', dock.minX, dock.maxX - 0.1, -1.2, -6.76, 0.13);
    pipeX(N, 'rust', dock.minX, dock.maxX - 0.1, -1.5, -6.8, 0.075, NO_SHADOW);
    for (let x = 107; x < 126; x += 2.1) cyl(N, 'gunSteel', X(x), -1.2, -6.76, 0.18, 0.18, 0.07, 14, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    push(N, 'beaconRed', new THREE.TorusGeometry(0.16, 0.022, 7, 20), { pos: [X(119), -1.2, -6.54], ...NO_SHADOW });
    // South: trays under the coping.
    cableTray(X(112.8), dock.maxX, -1.0, 6.72, 0.3, 3);
    cableTray(X(112.8), dock.maxX, -1.42, 6.72, 0.3, 3);
    // The catwalk's own steel: a truss each side, chains off it.
    for (const x of [X(114.1), X(116.9)]) {
      vis(N, 'craneRust', x - 0.06, -1.12, -7, x + 0.06, -0.98, 7);
      for (let z = -7, i = 0; z < 6.9; z += 1.4, i++) {
        bar(N, 'craneRust', [x, i % 2 ? -0.3 : -1.05, z], [x, i % 2 ? -1.05 : -0.3, z + 1.4], 0.08, {});
        vis(N, 'craneRust', x - 0.04, -1.05, z - 0.04, x + 0.04, -0.3, z + 0.04, NO_SHADOW);
      }
    }
    for (let z = -5.6; z < 7; z += 2.8) bar(N, 'frameSteel', [X(114.1), -1.05, z], [X(116.9), -1.05, z], 0.08);
    chain(X(114.1), -1.1, -1.75, -4.9, false);
    chain(X(116.9), -1.1, -1.95, 5.2, false);
    flood(X(117.25), -1.0, -3.7, [0.86, 0.5], { floorY: y0, throwBy: 2.4, r: 3.9, stem: 0.1, gain: 1.25, shaft: 0.13 });
    flood(X(117.25), -1.0, 3.9, [0.9, -0.42], { floorY: y0, throwBy: 2.2, r: 3.4, stem: 0.1, gain: 1.0, shaft: 0.11 });
    flood(X(113.8), -1.0, 1.4, [-0.95, -0.3], { cold: true, floorY: y0, throwBy: 2.6, r: 3.6, stem: 0.1, gain: 0.8, shaft: 0.07 });
    wallLamp(X(121.1), -1.75, -6.76, [0, 1], { floorY: y0, gain: 0.8, tired: true });
    wallLamp(X(121.1), -1.75, 6.76, [0, -1], { floorY: y0, gain: 0.8 });
    wallLamp(X(106.8), -1.75, -6.76, [0, 1], { cold: true, floorY: y0, gain: 0.8 });
    // Underfoot: trench drains, keel plates, the rails of the block carriage running up to the door.
    for (const z of [-3.4, 3.4]) trench(dock.minX + 0.5, dock.maxX - 0.9, z, y0);
    for (const s of [-1, 1]) {
      vis(N, 'gunSteel', dock.minX + 0.8, y0 - 0.02, s * 0.78 - 0.045, dock.maxX - 0.1, y0 + 0.035, s * 0.78 + 0.045, FLAT);
      vis(N, 'frameSteel', dock.minX + 0.8, y0 - 0.02, s * 0.78 - 0.16, dock.maxX - 0.1, y0 + 0.012, s * 0.78 + 0.16, FLAT);
    }
    for (let x = 108.6; x < 125.4; x += 1.9) {
      vis(N, 'frameSteel', X(x) - 0.13, y0 - 0.02, -1.15, X(x) + 0.13, y0 + 0.016, 1.15, FLAT);
      for (const s of [-1, 1]) for (const d of [-0.07, 0.07]) cyl(N, 'gunSteel', X(x) + d, y0 + 0.02, s * 1.02, 0.025, 0.025, 0.025, 6, FLAT);
    }
    drain(X(110.6), 2.2, y0);
    drain(X(119.6), -5.2, y0);
    drain(X(123.6), 4.6, y0, 0.34);
    vis(N, 'safetyYellow', dock.maxX - 1.5, y0 - 0.02, -2.2, dock.maxX - 1.15, y0 + 0.008, 2.2, { ...FLAT, boxUvScale: 0.6 });
  }

  /**
   * Bulkhead 09, on the west face of the dock's end wall at `bx`. A ring frame in two steps, the locking
   * bolts and rams that hold the leaf, gear trains either side (the wheels turn: harbourLevel hangs them), beacons.
   */
  function bulkhead(bx, y0, halfDoor) {
    const top = -0.8;
    for (const s of [-1, 1]) {
      const z = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
      const jamb = (mat, d, a, b, y1, o) => vis(N, mat, bx - d, y0, z(a, b)[0], bx, y1, z(a, b)[1], o);
      jamb('frameSteel', 0.3, halfDoor + 0.02, halfDoor + 0.62, top + 0.3, { bevel: 0.05, boxUvScale: 0.6 });
      jamb('craneRust', 0.42, halfDoor + 0.16, halfDoor + 0.46, top + 0.2, { bevel: 0.04, boxUvScale: 0.7 });
      jamb('safetyYellow', 0.43, halfDoor + 0.2, halfDoor + 0.42, y0 + 1.1, { ...NO_SHADOW, boxUvScale: 0.6 });
      // Mitred corner of the ring.
      bar(N, 'craneRust', [bx - 0.2, top - 0.5, s * (halfDoor + 0.36)], [bx - 0.2, top + 0.2, s * (halfDoor - 0.42)], 0.3, {});
      // Locking bolts: chromed, driven through collars in the jamb.
      for (const y of [-3.55, -2.75, -1.95]) {
        cyl(N, 'gunSteel', bx - 0.42, y, s * (halfDoor + 0.31), 0.17, 0.17, 0.16, 18, { rot: [0, 0, Math.PI / 2] });
        cyl(N, 'chrome', bx - 0.5, y, s * (halfDoor + 0.31), 0.1, 0.1, 0.08, 18, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
        cyl(N, 'chrome', bx - 0.24, y, s * (halfDoor - 0.02), 0.085, 0.085, 0.34, 14, { rot: [Math.PI / 2, 0, 0] });
        for (let k = 0; k < 6; k++) boltX(bx - 0.51, y + Math.sin(k * 1.047) * 0.135, s * (halfDoor + 0.31) + Math.cos(k * 1.047) * 0.135, 0.02);
      }
      vis(N, 'tealStatus', bx - 0.33, y0 + 0.35, s * (halfDoor + 0.06) - 0.025, bx - 0.3, top - 0.5, s * (halfDoor + 0.06) + 0.025, GHOST);
      // The big rams that throw the leaf, in a housing against the wall.
      vis(N, 'frameSteel', bx - 0.12, y0, z(halfDoor + 0.62, 6.7)[0], bx, top + 0.1, z(halfDoor + 0.62, 6.7)[1], { ...FLAT, boxUvScale: 0.5 });
      ram([bx - 0.3, y0 + 0.42, s * 6.3], [bx - 0.3, y0 + 0.42, s * (halfDoor + 0.62)], 0.15);
      ram([bx - 0.3, y0 + 0.86, s * 6.3], [bx - 0.3, y0 + 0.86, s * (halfDoor + 0.62)], 0.11, 0.66);
      vis(N, 'gunSteel', bx - 0.46, y0, z(3.9, 4.1)[0], bx, y0 + 1.1, z(3.9, 4.1)[1], { bevel: 0.03 });
      vis(N, 'gunSteel', bx - 0.46, y0, z(6.1, 6.5)[0], bx, y0 + 1.1, z(6.1, 6.5)[1], { bevel: 0.03 });
      col(N, bx - 0.5, y0, z(halfDoor + 0.62, 6.6)[0], bx, y0 + 1.1, z(halfDoor + 0.62, 6.6)[1], `bulkhead-rams-${s}`, 'cover', { drained: true });
      // Hydraulic lines down to the rams, and the control cabinet.
      for (let k = 0; k < 3; k++) {
        const zz = s * (5.3 + k * 0.16);
        cyl(N, k === 1 ? 'rust' : 'pipeDark', bx - 0.16, (y0 + 1.0 + top) / 2, zz, 0.035, 0.035, top - y0 - 0.9, 8, NO_SHADOW);
      }
      beacon(bx - 0.3, top + 0.42, s * (halfDoor + 0.95), { at: [bx - 1.9, y0, s * 2.6], n: [0, 1, 0], r: 3.0, gain: 6 });
      pools.push({ at: [bx - 0.12, -1.9, s * 3.6], n: [-1, 0, 0], r: [2.6, 2.2], color: HAZARD, gain: 4.5, strobe: true });
      flood(bx - 0.62, -0.55, s * 4.75, [-0.95, -s * 0.3], { floorY: y0, throwBy: 1.3, r: 2.5, stem: 0.25, gain: 0.9, shaft: 0.1 });
      marks.push({ kind: 'rust', x: bx - 0.14, y: y0 + 1.9, z: s * 5.9, w: 1.1, h: 2.0, wall: [-1, 0] });
    }
    // Lintel: box girder, capped, with the interlock lamps under the sign.
    vis(N, 'craneRust', bx - 0.44, top + 0.06, -halfDoor - 0.62, bx, top + 0.44, halfDoor + 0.62, { bevel: 0.05, boxUvScale: 0.6 });
    vis(N, 'frameSteel', bx - 0.5, top + 0.44, -halfDoor - 1.3, bx, top + 0.56, halfDoor + 1.3, { bevel: 0.03 });
    for (let zz = -halfDoor - 0.45; zz < halfDoor + 0.5; zz += 0.41) boltX(bx - 0.46, top + 0.12, zz, 0.035);
    pools.push({ at: [bx - 1.0, y0, 0], n: [0, 1, 0], r: [2.0, 2.6], color: '#3ad8f0', gain: 3.4 });
    vis(N, 'safetyYellow', bx - 0.02, y0, -halfDoor, bx + 0.02, y0 + 0.03, halfDoor, FLAT);
  }

  /** The leaf of Bulkhead 09, in door coordinates (x -0.36..0.2, y 0..h, z -half..half). `p` draws a box, `b` is its batch. */
  function bulkheadLeaf(p, b, h, half) {
    p('authoritySteel', -0.14, 0, -half, 0.16, h, half, { bevel: 0.03, boxUvScale: 0.62 });
    p('frameSteel', -0.24, 0, -half + 0.02, -0.1, 0.34, half - 0.02, { bevel: 0.03 });
    p('frameSteel', -0.24, h - 0.3, -half + 0.02, -0.1, h, half - 0.02, { bevel: 0.03 });
    for (const s of [-1, 1]) p('frameSteel', -0.24, 0.3, s * (half - 0.18) - 0.16, -0.1, h - 0.28, s * (half - 0.18) + 0.16, { bevel: 0.03 });
    p('safetyYellow', -0.255, 0.05, -half + 0.1, -0.24, 0.28, half - 0.1, { ...NO_SHADOW, boxUvScale: 0.62 });
    const spoke = (a, len, w, x0, x1, mat) => b.push(N, mat, new THREE.BoxGeometry(x1 - x0, w, len).translate((x0 + x1) / 2, 0, 0), { pos: [0, 1.62, 0], rot: [a, 0, 0], boxUvScale: 0.6 });
    // Braces from the locking wheel out to the four corners.
    for (const a of [0.62, -0.62]) spoke(a, 2.9, 0.2, -0.22, -0.12, 'craneRust');
    const disc = (r, x0, x1, mat, seg = 32) => b.addCylinder(N, mat, (x0 + x1) / 2, 1.62, 0, r, r, x1 - x0, seg, { rot: [0, 0, Math.PI / 2], boxUvScale: 0.6 });
    disc(0.74, -0.26, -0.1, 'frameSteel');
    disc(0.6, -0.3, -0.2, 'craneRust');
    disc(0.42, -0.33, -0.28, 'gunSteel');
    for (let k = 0; k < 12; k++) b.addCylinder(N, 'gunSteel', -0.28, 1.62 + Math.sin(k * 0.5236) * 0.67, Math.cos(k * 0.5236) * 0.67, 0.035, 0.035, 0.06, 6, { rot: [0, 0, Math.PI / 2], ...NO_SHADOW });
    for (let k = 0; k < 3; k++) spoke((k * Math.PI) / 3 + 0.3, 0.8, 0.07, -0.37, -0.33, 'chrome');
    disc(0.13, -0.39, -0.32, 'chrome', 20);
    // 09, stencilled in plate either side of the hub's top.
    const seg = (z, bits) => {
      const [w, t, u, y] = [0.26, 0.06, 0.24, 2.62];
      const S = [[0, u * 2, w, t], [w, u, t, u], [w, 0, t, u], [0, 0, w, t], [0, 0, t, u], [0, u, t, u], [0, u, w, t]];
      S.forEach(([dz, dy, sw, sh], i) => bits[i] && p('hullWhite', -0.155, y + dy, z + dz, -0.138, y + dy + (sh === t ? t : u + t), z + dz + (sw === t ? t : w + t), NO_SHADOW));
    };
    seg(-1.18, [1, 1, 1, 1, 1, 1, 0]);
    seg(-0.72, [1, 1, 1, 1, 0, 1, 1]);
    for (const z of [0.72, 0.9, 1.08]) p(z < 1 ? 'tealStatus' : 'beaconRed', -0.16, 2.78, z - 0.05, -0.138, 2.92, z + 0.05, GHOST);
  }

  /** One spur gear about the X axis, centred on the origin. `b` is a batch of its own. */
  function gear(b, r, teeth, mat = 'gunSteel') {
    const put = (geo, m = mat) => b.push(N, m, geo, { boxUvScale: 0.7 });
    const turn = (g) => g.rotateZ(Math.PI / 2);
    put(turn(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.12, teeth * 2)));
    put(turn(new THREE.CylinderGeometry(r * 0.3, r * 0.34, 0.22, 18)));
    for (let i = 0; i < teeth; i++) put(new THREE.BoxGeometry(0.12, r * 0.26, ((Math.PI * 2 * r) / teeth) * 0.46).translate(0, r * 0.96, 0).rotateX((i / teeth) * Math.PI * 2));
    for (let i = 0; i < 5; i++) put(new THREE.BoxGeometry(0.16, r * 0.62, r * 0.13).translate(0, r * 0.56, 0).rotateX((i / 5) * Math.PI * 2));
  }

  return { pools, shafts, marks, seaWall, blastGate, trench, drain, cover, bollard, dockRoof, dockWalls, bulkhead, bulkheadLeaf, gear, flood, wallLamp, cableTray, chain, beamX, beamZ, beamY };
}
