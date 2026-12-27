/**
 * 2650, dressed: the LONGCASE laboratory the way its people left it (chairs pushed back, clocks stopped at eight
 * minutes to five, files on the desks) and what ASF Recovery has carried in over the top of it: floodlights,
 * cases, tether chargers and cable. x is local to the level, like the plan in layout.js.
 */
import { CELLS, CONSOLE, CORE, DECON, DOOR_H, DOOR_HALF, GALLERY_Y, INTAKE, TRENCH, TRENCH_Y, VESSEL } from './layout.js';

const PI = Math.PI;
const WEST = -PI / 2; // on an east wall, read by someone walking east
const EAST = PI / 2;
const SODIUM = '#ffa04a';
const RED = '#ff2c16';
const COLD = '#a8dcf4';
const STRIP = '#ff6a2a';

export function dressLab(k) {
  const { N, X, vis, cyl, bar, col, pipeX, pipeZ, section, stencil, wallStencil, dust, panels, mainPools, emergencyPools, cones, beacon, note, sign, props, STYLE } = k;
  const { local, rand, drape, mug, cable, longcase, wallClock, NO_SHADOW, FLAT, GHOST } = props;

  // ---------------------------------------------------------------------------------------------------------
  // Furniture of the program
  // ---------------------------------------------------------------------------------------------------------
  /** Steel tube chair with a cracked seat. Front towards +z. */
  const chair = props.instanced('lab-chair', N, (p, b) => {
    p('labPaint', -0.21, 0.44, -0.2, 0.21, 0.48, 0.21, { bevel: 0.015 });
    p('labPaint', -0.2, 0.66, -0.245, 0.2, 0.92, -0.215, { bevel: 0.012 });
    for (const x of [-0.19, 0.19]) {
      p('labPaint', x - 0.012, 0, 0.17, x + 0.012, 0.44, 0.195);
      p('labPaint', x - 0.012, 0, -0.235, x + 0.012, 0.9, -0.21);
      p('labPaint', x - 0.01, 0.2, -0.22, x + 0.01, 0.22, 0.18);
    }
    b.addBox(N, 'labPaint', 0, 0.21, -0.02, 0.38, 0.02, 0.02, {});
  });
  /** Swivel chair of the operators, on five feet. */
  const swivel = props.instanced('lab-swivel', N, (p, b) => {
    p('rubber', -0.24, 0.45, -0.22, 0.24, 0.53, 0.24, { bevel: 0.03 });
    b.addBox(N, 'rubber', 0, 0.84, -0.27, 0.42, 0.5, 0.06, { rot: [-0.14, 0, 0], bevel: 0.025, segments: 1 });
    b.addCylinder(N, 'rubber', 0, 0.27, 0, 0.03, 0.03, 0.36, 8, {});
    for (let i = 0; i < 5; i++) b.addBox(N, 'rubber', Math.sin(i * 1.257) * 0.15, 0.07, Math.cos(i * 1.257) * 0.15, 0.045, 0.035, 0.3, { rot: [0, i * 1.257, 0] });
  });
  const fileBox = props.instanced('lab-file-box', N, (p) => p('fileBox', -0.17, 0, -0.2, 0.17, 0.3, 0.2, { boxUvScale: 2.6 }));
  /** File boxes in a row along the piece's own x, some leaning, some gone. */
  function boxes(x, y, z, ry, count, rows = 1, miss = 0.18) {
    const [c, s] = [Math.cos(ry), Math.sin(ry)];
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < count; i++) {
        if (rand() < miss) continue;
        const [lx, lz] = [(i - (count - 1) / 2) * 0.37, (rand() - 0.5) * 0.07];
        fileBox(x + lx * c + lz * s, y + r * 0.44, z - lx * s + lz * c, ry + (rand() - 0.5) * 0.12);
      }
    }
  }
  function terminal(put, x, z, { lit = false, h = 0.92 } = {}) {
    put('labCream', x - 0.23, h, z - 0.22, x + 0.23, h + 0.4, z + 0.12, { bevel: 0.04 });
    put(lit ? 'screenGlow' : 'oldLens', x - 0.17, h + 0.09, z + 0.12, x + 0.17, h + 0.34, z + 0.13, NO_SHADOW);
    put('labPaint', x - 0.24, h, z + 0.2, x + 0.24, h + 0.035, z + 0.38, NO_SHADOW);
    put('rubber', x - 0.21, h + 0.035, z + 0.22, x + 0.21, h + 0.045, z + 0.36, NO_SHADOW);
  }
  /** Oscilloscope, or with `reel` a tape deck. */
  function instrument(put, x, z, { reel = false, h = 0.92 } = {}) {
    put('labPaint', x - 0.27, h, z - 0.2, x + 0.27, h + 0.34, z + 0.16, { bevel: 0.02 });
    if (reel) {
      for (const dx of [-0.13, 0.13]) {
        put.rod('oldBrass', x + dx, h + 0.2, z + 0.17, 0.105, 0.02, { seg: 18, rot: [PI / 2, put.ry, 0] });
        put.rod('rubber', x + dx, h + 0.2, z + 0.175, 0.07, 0.02, { seg: 14, rot: [PI / 2, put.ry, 0] });
      }
    } else {
      put.rod('oldLens', x - 0.12, h + 0.19, z + 0.165, 0.1, 0.02, { seg: 18, rot: [PI / 2, put.ry, 0] });
      for (let i = 0; i < 6; i++) put.rod('labCream', x + 0.07 + (i % 3) * 0.075, h + 0.12 + Math.floor(i / 3) * 0.12, z + 0.17, 0.02, 0.025, { seg: 8, rot: [PI / 2, put.ry, 0] });
    }
  }
  const turned = (x, y, z, ry) => Object.assign(local(N, X(x), y, z, ry), { ry });
  /** A lab bench against a wall, `kit` along it: t terminal, l lit terminal, o scope, r tape deck, f files, b boxes, . nothing. */
  function bench(x, z, ry, w, kit, { solid = true, deep = 0.8 } = {}) {
    const put = turned(x, 0, z, ry);
    put('labCream', -w / 2, 0.86, -0.38, w / 2, 0.92, 0.38, { bevel: 0.015 });
    put('labPaint', -w / 2 + 0.04, 0.1, -0.36, -w / 2 + 0.5, 0.86, 0.3);
    for (const y of [0.16, 0.41, 0.63]) {
      put('labPaint', -w / 2 + 0.07, y, 0.3, -w / 2 + 0.47, y + 0.2, 0.32, NO_SHADOW);
      put('oldBrass', -w / 2 + 0.2, y + 0.13, 0.32, -w / 2 + 0.34, y + 0.15, 0.345, NO_SHADOW);
    }
    for (const lz of [-0.33, 0.3]) put('labPaint', w / 2 - 0.08, 0, lz - 0.03, w / 2 - 0.02, 0.86, lz + 0.03);
    put('labPaint', -w / 2, 0.92, -0.38, w / 2, 1.0, -0.35, NO_SHADOW);
    [...kit].forEach((what, i) => {
      const lx = -w / 2 + (w * (i + 0.5)) / kit.length;
      if (what === 't' || what === 'l') terminal(put, lx, -0.08, { lit: what === 'l' });
      else if (what === 'o' || what === 'r') instrument(put, lx, -0.1, { reel: what === 'r' });
      else if (what === 'f') {
        put.note(i % 2 ? 'logB' : 'logA', 0.21, lx - 0.08, 0.925, 0.12, { flat: 0.2 });
        put.note('logC', 0.21, lx + 0.12, 0.928, 0.06, { flat: -0.35 });
        const [mx, mz] = put.at(lx + 0.02, 0.27);
        mug(N, mx, 0.92, mz);
      } else if (what === 'b') {
        const [bx, bz] = put.at(lx, -0.12);
        boxes(bx, 0.92, bz, ry, 2, 1, 0);
      }
    });
    if (solid) {
      // `deep`: how far it is solid from the wall, less where soldiers walk close by.
      const [ax, az] = put.at(-w / 2, -0.4);
      const [bx, bz] = put.at(w / 2, deep - 0.4);
      col(N, Math.min(ax, bx), 0, Math.min(az, bz), Math.max(ax, bx), 0.95, Math.max(az, bz), `bench-${x}-${z}`, 'cover');
    }
    return put;
  }
  /** Lab coats still on their hooks, on a side wall. */
  function coats(x, z, s, count) {
    const put = turned(x, 0, z, s > 0 ? PI : 0);
    put('oldWood', -count * 0.2 - 0.1, 1.74, 0, count * 0.2 + 0.1, 1.84, 0.04, NO_SHADOW);
    for (let i = 0; i < count; i++) {
      const lx = (i - (count - 1) / 2) * 0.42;
      put('oldBrass', lx - 0.012, 1.7, 0.03, lx + 0.012, 1.78, 0.1, NO_SHADOW);
      if (i === 1) continue; // one of them went home in his
      const [cx, cz] = put.at(lx, 0.12);
      drape(N, 'dustSheet', cx, 0, cz, put.ry, 0.13, 0.05, 1.72, 0.72 + (i % 3) * 0.06);
    }
  }

  // ---------------------------------------------------------------------------------------------------------
  // What Recovery brought
  // ---------------------------------------------------------------------------------------------------------
  /** A pair of floods on a tripod with its battery, throwing towards `yaw`. */
  function floodTower(x, z, yaw, { h = 2.7, solid = true, warm = true } = {}) {
    const put = turned(x, 0, z, yaw);
    for (let i = 0; i < 3; i++) {
      const a = yaw + (i / 3) * PI * 2;
      bar(N, 'pipeDark', [X(x) + Math.sin(a) * 0.42, 0.02, z + Math.cos(a) * 0.42], [X(x), 0.85, z], 0.04);
    }
    put.rod('piston', 0, (h + 0.7) / 2, 0, 0.028, h - 0.7, { seg: 8 });
    put('pipeDark', -0.55, h - 0.03, -0.03, 0.55, h + 0.03, 0.03, NO_SHADOW);
    for (const dx of [-0.34, 0.34]) {
      put('safetyYellow', dx - 0.2, h + 0.03, -0.12, dx + 0.2, h + 0.33, 0.1, { bevel: 0.03 });
      put(warm ? 'floodGlow' : 'lampWell', dx - 0.165, h + 0.065, 0.1, dx + 0.165, h + 0.295, 0.115, GHOST);
      for (const e of [-0.1, 0, 0.1]) put('pipeDark', dx + e - 0.006, h + 0.05, 0.13, dx + e + 0.006, h + 0.31, 0.14, NO_SHADOW);
    }
    put('pipePaint', -0.2, 0, -0.16, 0.2, 0.34, 0.16, { bevel: 0.03 });
    put('beaconAmber', -0.12, 0.24, 0.16, 0.0, 0.27, 0.165, GHOST);
    const color = warm ? SODIUM : COLD;
    const [fx, fz] = put.at(0, 2.6);
    mainPools.push({ at: [fx, 0, fz], n: [0, 1, 0], r: 3.6, color, gain: 1.7 });
    for (const across of [[1, 0], [0, 1]]) {
      const [bx, bz] = put.at(0, 3.4);
      cones.push({ top: [X(x), h + 0.18, z], bottom: [bx, 0.2, bz], width: 0.5, spread: 5, color, gain: 0.075, across });
    }
    if (solid) col(N, X(x) - 0.3, 0, z - 0.3, X(x) + 0.3, h, z + 0.3, `flood-${x}-${z}`, 'cover');
  }
  /** Work lamp hung from the roof, shining down. Stands over a point light of render/recoveryLights.js. */
  function hangFlood(x, y, z, top, { cold = false, r = 4.2, gain = 1.5 } = {}) {
    for (const dx of [-0.5, 0.5]) cyl(N, 'pipeDark', X(x) + dx, (y + 0.52 + top) / 2, z, 0.012, 0.012, top - y - 0.52, 5, NO_SHADOW);
    vis(N, 'pipeDark', X(x) - 0.62, y + 0.48, z - 0.04, X(x) + 0.62, y + 0.54, z + 0.04, NO_SHADOW);
    for (const dx of [-0.36, 0.36]) {
      vis(N, cold ? 'labPaint' : 'safetyYellow', X(x) + dx - 0.24, y + 0.26, z - 0.18, X(x) + dx + 0.24, y + 0.48, z + 0.18, { bevel: 0.03 });
      vis(N, cold ? 'lampWell' : 'floodGlow', X(x) + dx - 0.2, y + 0.245, z - 0.14, X(x) + dx + 0.2, y + 0.26, z + 0.14, GHOST);
    }
    const color = cold ? COLD : SODIUM;
    mainPools.push({ at: [X(x), 0, z], n: [0, 1, 0], r, color, gain });
    for (const across of [[1, 0], [0, 1]]) cones.push({ top: [X(x), y + 0.24, z], bottom: [X(x), 0.1, z], width: 1.0, spread: 3.4, color, gain: 0.05, across });
  }
  /** Red lockdown bar on a drop rod. */
  function hangRed(x, y, z, top) {
    cyl(N, 'pipeDark', X(x), (y + 0.4 + top) / 2, z, 0.03, 0.03, top - y - 0.4, 7, NO_SHADOW);
    vis(N, 'pipeDark', X(x) - 0.14, y + 0.3, z - 0.8, X(x) + 0.14, y + 0.42, z + 0.8, { bevel: 0.03 });
    for (const dz of [-0.55, 0, 0.55]) cyl(N, 'beaconRed', X(x), y + 0.22, z + dz, 0.1, 0.075, 0.16, 12, GHOST);
    mainPools.push({ at: [X(x), 0, z], n: [0, 1, 0], r: 3.8, color: RED, gain: 1.1 });
  }
  /** The lab's own long luminaire. `slack`: one chain has gone and it hangs by the other. */
  function tube(x, y, z, top, len = 2.4, { slack = false, lit = true } = {}) {
    const tilt = slack ? 0.32 : 0;
    const o = { rot: [0, 0, tilt], ...NO_SHADOW };
    k.push.addBox(N, 'labCream', X(x), y + 0.1, z, len, 0.07, 0.34, o);
    for (const dz of [-0.09, 0.09]) k.push.addCylinder(N, lit ? 'cellStrip' : 'oldLens', X(x), y + 0.045, z + dz, 0.022, 0.022, len * 0.94, 8, { rot: [0, 0, PI / 2 + tilt], ...GHOST });
    for (const dx of slack ? [len * 0.42] : [-len * 0.42, len * 0.42]) {
      const at = y + 0.13 + (slack ? Math.sin(tilt) * dx : 0);
      cyl(N, 'pipeDark', X(x) + dx, (at + top) / 2, z, 0.01, 0.01, top - at, 5, NO_SHADOW);
    }
    if (slack) bar(N, 'rubber', [X(x) - len * 0.42, y - 0.1, z], [X(x) - len * 0.42 + 0.1, y - 1.0, z], 0.02);
  }
  /** Tether rigs on charge: backpack units in a frame, forearm rigs hung in front of them. */
  function tetherCradle(x, z, ry, count) {
    const put = turned(x, 0, z, ry);
    const w = count * 0.62;
    put('pipeDark', -w / 2 - 0.08, 0, -0.32, w / 2 + 0.08, 0.16, 0.32, { bevel: 0.02 });
    put('rivet', -w / 2 - 0.06, 0.16, -0.32, w / 2 + 0.06, 1.95, -0.22, { boxUvScale: 0.9 });
    for (const y of [0.92, 1.86]) put('safetyYellow', -w / 2 - 0.08, y, -0.24, w / 2 + 0.08, y + 0.06, -0.18, NO_SHADOW);
    for (let i = 0; i < count; i++) {
      const cx = (i - (count - 1) / 2) * 0.62;
      const out = i === 1; // one is in use
      if (!out) {
        put('pipePaint', cx - 0.2, 0.98, -0.22, cx + 0.2, 1.6, 0.0, { bevel: 0.05 });
        put.rod('piston', cx - 0.1, 1.3, 0.02, 0.05, 0.44, { seg: 10 });
        put.rod('oldBrass', cx + 0.09, 1.34, 0.01, 0.09, 0.03, { seg: 16, rot: [PI / 2, ry, 0] });
        put.rod('piston', cx, 0.6, 0.04, 0.085, 0.3, { seg: 12 });
        put.rod('rubber', cx, 0.6, 0.04, 0.095, 0.1, { seg: 12 });
        const [ax, az] = put.at(cx + 0.1, 0.06);
        const [bx, bz] = put.at(cx + 0.22, 0.12);
        const [ex, ez] = put.at(cx + 0.06, 0.08);
        bar(N, 'rubber', [ax, 1.05, az], [bx, 0.78, bz], 0.024);
        bar(N, 'rubber', [bx, 0.78, bz], [ex, 0.62, ez], 0.024);
      }
      put(out ? 'beaconRed' : 'scanTeal', cx - 0.08, 1.7, -0.22, cx + 0.08, 1.74, -0.2, GHOST);
      put('pipeDark', cx - 0.16, 0.36, -0.22, cx + 0.16, 0.4, 0.16, NO_SHADOW);
    }
    const [hx, hz] = Math.abs(Math.sin(ry)) > 0.5 ? [0.34, w / 2 + 0.08] : [w / 2 + 0.08, 0.34];
    col(N, X(x) - hx, 0, z - hz, X(x) + hx, 1.95, z + hz, `cradle-${x}`, 'cover');
    const [sx, sz] = put.at(0, -0.16);
    sign(N, ['TETHER RIGS', 'RETURN THEM CHARGED'], Math.min(1.7, w), sx, 2.28, sz, ry, STYLE.asf);
  }
  /** Three cores of Recovery's cable under a yellow ramp, across a way through. */
  function ramp(x, z, len, alongX = false) {
    const [hx, hz] = alongX ? [len / 2, 0.22] : [0.22, len / 2];
    vis(N, 'safetyYellow', X(x) - hx, 0, z - hz, X(x) + hx, 0.035, z + hz, { ...FLAT, bevel: 0.015 });
    vis(N, 'rubber', X(x) - hx * (alongX ? 1 : 0.5), 0.03, z - hz * (alongX ? 0.5 : 1), X(x) + hx * (alongX ? 1 : 0.5), 0.045, z + hz * (alongX ? 0.5 : 1), FLAT);
  }
  const drift = (x, z, w, d, turn, y = 0) => dust.push({ cell: 'drift', x: X(x), y: y + 0.006, z, w, h: d, turn });
  const film = (cell, x, z, w, turn = 0) => dust.push({ cell, x: X(x), y: 0.007, z, w, h: w, turn });
  /** Dust gathered along both side walls of a room, never where the way through is. */
  function driftWalls(x0, x1, half, skip = []) {
    for (const s of [-1, 1]) {
      for (let x = x0 + 1; x < x1 - 1; x += 1.5 + rand() * 1.4) {
        const d = 0.7 + rand() * 1.1;
        if (skip.some(([a, b, side]) => x > a && x < b && (!side || side === s))) continue;
        drift(x, s * (half - d / 2), 2.4 + rand() * 1.8, d, s < 0 ? 0 : PI);
      }
    }
  }
  /** One flush strip of the emergency way out, and the bigger lens at each lamp of the blackout. */
  function way(x0, x1, z) {
    for (let x = x0; x + 0.7 <= x1 + 0.01; x += 1.25) {
      vis(N, 'pipeDark', X(x) - 0.06, 0, z - 0.07, X(x) + 0.76, 0.008, z + 0.07, FLAT);
      panels.push({ box: [X(x), 0.004, z - 0.028, X(x) + 0.7, 0.014, z + 0.028], color: STRIP, gain: 3.4, mode: 'emergency' });
    }
  }
  function wayAcross(x, z0, z1) {
    for (let z = Math.min(z0, z1); z + 0.7 <= Math.max(z0, z1) + 0.01; z += 1.1) {
      vis(N, 'pipeDark', X(x) - 0.07, 0, z - 0.06, X(x) + 0.07, 0.008, z + 0.76, FLAT);
      panels.push({ box: [X(x) - 0.028, 0.004, z, X(x) + 0.028, 0.014, z + 0.7], color: STRIP, gain: 3.4, mode: 'emergency' });
    }
  }
  function lens(x, z, r = 3.2) {
    vis(N, 'pipeDark', X(x) - 0.24, 0, z - 0.24, X(x) + 0.24, 0.01, z + 0.24, FLAT);
    for (const d of [-0.12, 0, 0.12]) panels.push({ box: [X(x) - 0.18, 0.006, z + d - 0.03, X(x) + 0.18, 0.018, z + d + 0.03], color: STRIP, gain: 5, mode: 'emergency' });
    emergencyPools.push({ at: [X(x), 0, z], n: [0, 1, 0], r, color: STRIP, gain: 2.4 });
  }
  /** An emergency lantern on the face of something: `n` is the way it looks. */
  function lantern(x, y, z, n) {
    const [hx, hz] = n[0] ? [0.05, 0.16] : [0.16, 0.05];
    vis(N, 'pipeDark', X(x) + n[0] * 0.05 - hx, y - 0.11, z + n[1] * 0.05 - hz, X(x) + n[0] * 0.05 + hx, y + 0.11, z + n[1] * 0.05 + hz, NO_SHADOW);
    const f = 0.104;
    const [px, pz] = [X(x) + n[0] * f, z + n[1] * f];
    const [lx, lz] = n[0] ? [0.005, 0.12] : [0.12, 0.005];
    panels.push({ box: [px - lx, y - 0.07, pz - lz, px + lx, y + 0.07, pz + lz], color: STRIP, gain: 5, mode: 'emergency' });
    emergencyPools.push({ at: [X(x) + n[0] * 1.2, 0, z + n[1] * 1.2], n: [0, 1, 0], r: 2.8, color: STRIP, gain: 2.4 });
  }

  // =========================================================================================================
  // 1. Lab intake
  // =========================================================================================================
  section(0);
  const wallS = INTAKE.halfZ;
  hangRed(4.2, 3.6, 0, 5.75);
  hangFlood(15.6, 4.6, 0, INTAKE.height, { gain: 1.8 });
  hangFlood(22.2, 2.75, -5.0, INTAKE.height, { r: 3.0, gain: 1.6 });
  hangRed(31.4, 4.6, 0, INTAKE.height);
  tube(10.4, 5.0, -4.6, INTAKE.height, 2.6, { slack: true, lit: false });
  tube(12.4, 5.4, 4.8, INTAKE.height, 2.6);
  tube(20.4, 5.4, 4.6, INTAKE.height, 2.6, { lit: false });
  tube(29.0, 5.4, -5.0, INTAKE.height, 2.6);
  // The reception side, as they left it.
  bench(11.2, wallS - 0.42, PI, 3.4, 'tfo');
  swivel(X(10.6), 0, 6.75, 2.5);
  swivel(X(12.3), 0, 6.45, 0.7);
  chair(X(9.4), 0, -6.7, 1.0);
  chair(X(9.5), 0, 6.3, -1.9, { roll: 0 });
  wallClock(N, X(12.6), 2.5, -wallS, [0, 1], 0.32);
  note(N, 'program', 1.9, X(10.4), 2.15, -wallS + 0.02, { rotY: 0 });
  note(N, 'rollCall', 0.62, X(13.9), 1.75, -wallS + 0.02, { rotY: 0 });
  note(N, 'taskOrder', 0.36, X(14.5), 1.8, -wallS + 0.021, { rotY: 0, roll: 0.05 });
  floodTower(9.6, -6.0, 1.0, { h: 2.5 });
  ramp(13.0, 0, 3.4);
  cable([[X(9.6), -5.7], [X(10.8), -4.2], [X(13), -2.4], [X(13), 2.4], [X(14.2), 5.2], [X(16.4), 7.2]]);
  cable([[X(9.8), -5.6], [X(11.6), -4.6], [X(12.9), -2.3], [X(12.9), 2.3], [X(15.6), 3.6], [X(16.6), 5.4]], 0.02, 'pipePaint');
  stencil('program', X(10.4), 0, 3.6, PI / 2);
  sign(N, ['LONGCASE LABORATORY', 'TIER MINUS 6   SEALED 2594'], 5.4, X(16.76), 7.35, 0, WEST, STYLE.lab);
  wallStencil('years', X(14.9), 4.45, wallS - 0.012, 3.0, [0, -1]);
  wallStencil('longcase', X(14.2), 4.5, -wallS + 0.012, 3.6, [0, 1]);
  // The arms room: two eras of kit on the same floor.
  sign(N, ['ASF RECOVERY', 'FOURTH COMPANY   CORDON'], 3.6, X(26.24), 5.5, 0, WEST, STYLE.asf);
  tetherCradle(22.4, wallS - 0.36, PI, 3);
  note(N, 'blueprint', 1.0, X(19.5), 3.0, -wallS + 0.02, { rotY: 0 });
  note(N, 'chart', 0.7, X(24.9), 2.95, -wallS + 0.02, { rotY: 0 });
  floodTower(18.8, 5.0, 2.2, { h: 2.4 });
  cable([[X(18.9), 4.7], [X(19.6), 3.4], [X(20.8), 5.9], [X(22.2), 6.9]]);
  cable([[X(22.4), 6.9], [X(23), 5.4], [X(25), 2.6], [X(26), 2.0]], 0.02, 'pipePaint');
  chair(X(25.2), 0, -6.3, -0.7);
  stencil('recovery', X(20.8), 0.4, 3.4, PI / 2);
  // The guard room: a night shift that never signed out.
  bench(28.6, -wallS + 0.4, 0, 2.4, 'rf', { deep: 0.4 });
  swivel(X(28.9), 0, -6.7, 3.5);
  wallClock(N, X(30.6), 2.6, -wallS, [0, 1]);
  note(N, 'rollCall', 0.7, X(31.7), 1.8, -wallS + 0.02, { rotY: 0 });
  coats(29.4, wallS, 1, 4);
  note(N, 'taskOrder', 0.36, X(31.2), 1.8, wallS - 0.02, { rotY: PI });
  wallStencil('tier', X(32.6), 4.5, -wallS + 0.012, 2.6, [0, 1]);
  driftWalls(8.8, 16.8, wallS, [[9.4, 13, 1]]);
  driftWalls(18.2, 26.2, wallS, [[20.6, 24, -1], [21, 24, 1]]);
  driftWalls(27, 34, wallS);
  for (const [x, z, w, a] of [[12.4, -2.2, 3.4, 0.4], [20.6, 3.6, 3.0, 2.2], [31.6, -5.6, 2.6, 1.0], [30.4, 5.6, 2.8, 4]]) film('film', x, z, w, a);
  film('prints', 11.4, 1.0, 2.4, -PI / 2);
  film('prints', 24.8, 1.0, 2.4, -PI / 2 + 0.2);
  film('drag', 19.8, -4.4, 2.6, 0.2);
  way(9.2, 16.4, -1.85);
  way(9.2, 16.4, 1.85);
  way(18.6, 25.8, -1.85);
  way(18.6, 25.8, 1.85);
  way(27.2, 33.4, 1.35);
  way(27.2, 33.4, -1.75);
  lens(6.0, 2.6);
  lantern(31.0, 0.72, -3.4, [1, 0]);
  lantern(13.8, 0.62, 5.0, [1, 0]);
  lantern(22.4, 0.5, -7.0, [0, 1]);

  // =========================================================================================================
  // 2. The specimen hall
  // =========================================================================================================
  section(1);
  const hallTop = CELLS.height;
  hangFlood(45, 5.4, -4, hallTop, { r: 5, gain: 1.7 });
  hangFlood(56, 6.4, 7.5, hallTop, { cold: true, r: 5 });
  hangFlood(61, 6.6, -8, hallTop, { r: 5 });
  hangRed(70.6, 5.0, 0, hallTop);
  tube(41, 7.4, 6.4, hallTop, 3.2);
  tube(41, 7.4, -7.4, hallTop, 3.2, { slack: true, lit: false });
  tube(51.4, 7.4, 1.4, hallTop, 3.2, { lit: false });
  tube(66.4, 7.4, 5.2, hallTop, 3.2);
  tube(66.4, 7.4, -3.4, hallTop, 3.2, { slack: true, lit: false });

  /** A bay behind glass: what the program sent, brought back, or watched. */
  const BAY = {
    clocks(mid, s, ry) {
      for (const [dx, dz, a, h] of [[-0.95, 14.2, 0.12, 2.2], [0.02, 14.35, -0.05, 2.05], [0.95, 14.1, -0.2, 2.3]]) longcase(N, X(mid + dx), s * dz, ry + a, h);
      const [x, z] = [mid + 0.4, s * 12.5];
      fileBox(X(x), 0, z, 0.4);
    },
    desk(mid, s, ry) {
      bench(mid - 0.3, s * 14.3, ry, 2.2, 'tf', { solid: false });
      swivel(X(mid + 0.2), 0, s * 13.0, ry + 0.8);
      boxes(X(mid + 1.2), 0, s * 14.1, ry, 1, 2, 0);
      note(N, 'blueprint', 0.9, X(mid - 0.2), 2.2, s * 14.72, { rotY: ry });
    },
    sheets(mid, s, ry) {
      drape(N, 'dustSheet', X(mid - 0.6), 0, s * 13.6, ry + 0.1, 1.5, 0.9, 1.25);
      drape(N, 'dustSheet', X(mid + 0.85), 0, s * 14.1, ry - 0.2, 0.66, 0.56, 2.2);
      chair(X(mid + 0.7), 0, s * 12.4, ry + 2.4);
    },
    chairAlone(mid, s, ry) {
      chair(X(mid), 0, s * 13.4, ry);
      stencil('tier', X(mid), s * 12.5, 1.1, ry);
      note(N, 'chart', 0.9, X(mid - 0.8), 1.9, s * 14.72, { rotY: ry });
      note(N, 'logC', 0.3, X(mid + 0.3), 1.8, s * 14.72, { rotY: ry, roll: -0.06 });
      wallClock(N, X(mid + 0.95), 2.3, s * 14.75, [0, -s], 0.28);
    },
    shelves(mid, s, ry) {
      const put = turned(mid, 0, s * 14.4, ry);
      for (const lx of [-1.35, 0, 1.35]) for (const lz of [-0.22, 0.22]) put('labPaint', lx - 0.02, 0, lz - 0.02, lx + 0.02, 2.5, lz + 0.02);
      for (let i = 0; i < 5; i++) {
        put('labPaint', -1.36, 0.14 + i * 0.5, -0.24, 1.36, 0.17 + i * 0.5, 0.24, NO_SHADOW);
        boxes(X(mid), 0.17 + i * 0.5, s * 14.4, ry, 7, 1, 0.2);
      }
      fileBox(X(mid + 0.6), 0, s * 12.9, 1.1);
      note(N, 'logB', 0.21, X(mid - 0.4), 0.008, s * 12.7, { flat: 0.9 });
    },
    rig(mid, s, ry) {
      // A bench model of the first device: an escape wheel in a stand.
      const put = turned(mid, 0, s * 13.7, ry);
      put('labPaint', -0.6, 0, -0.35, 0.6, 0.8, 0.35, { bevel: 0.03 });
      for (const lx of [-0.5, 0.5]) put('pipeDark', lx - 0.035, 0.8, -0.05, lx + 0.035, 2.1, 0.05);
      put('pipeDark', -0.55, 2.05, -0.06, 0.55, 2.14, 0.06);
      const [cx, cz] = put.at(0, 0);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * PI * 2;
        k.push.addBox(N, 'oldBrass', cx + Math.cos(a) * 0.4, 1.42 + Math.sin(a) * 0.4, cz, 0.13, 0.05, 0.05, { rot: [0, 0, a + 0.7], ...NO_SHADOW });
        k.push.addBox(N, 'oldBrass', cx + Math.cos(a) * 0.36, 1.42 + Math.sin(a) * 0.36, cz, 0.05, 0.14, 0.05, { rot: [0, 0, a], ...NO_SHADOW });
      }
      for (let i = 0; i < 5; i++) k.push.addBox(N, 'oldBrass', cx, 1.42, cz, 0.7, 0.035, 0.03, { rot: [0, 0, (i / 5) * PI], ...NO_SHADOW });
      bar(N, 'piston', [cx - 0.42, 1.76, cz], [cx, 2.05, cz], 0.05);
      bar(N, 'piston', [cx + 0.42, 1.76, cz], [cx, 2.05, cz], 0.05);
      put.note('logA', 0.21, 0.2, 0.808, 0.2, { flat: 0.2 });
      swivel(X(mid + 1.05), 0, s * 13.0, ry + 2.0);
    },
  };
  const NORTH = ['clocks', 'desk', 'rig', 'sheets', 'shelves', 'chairAlone', 'clocks', 'desk', 'shelves', 'rig'];
  const SOUTH = ['sheets', 'shelves', 'chairAlone', 'clocks', 'desk', 'rig', 'shelves', 'chairAlone', 'clocks', 'sheets'];
  for (const { index, side, x0, x1, sealed } of k.bays) {
    const mid = (x0 + x1) / 2;
    const ry = side < 0 ? 0 : PI;
    const number = String(side < 0 ? index + 1 : index + 11).padStart(2, '0');
    sign(N, [`BAY ${number}`, sealed ? 'SEALED   ########' : ['ANCHOR RUN ######', 'REGULATORS', 'PILOT REST', 'WINDOW MODEL'][(index + (side > 0 ? 1 : 0)) % 4]], 0.92, X(x0) + 0.75, 3.24, side * 11.285, ry, { ...STYLE.lab, px: 256 });
    if (!sealed) BAY[(side < 0 ? NORTH : SOUTH)[index]](mid, side, ry);
  }
  for (const s of [-1, 1]) {
    // On the catwalks, where only the wall side is clear: papers, boxes, a clock.
    for (const [x, kind, w] of [[52.2, 'blueprint', 0.8], [60.1, 'logB', 0.3], [60.5, 'logA', 0.3], [68, 'chart', 0.7]]) note(N, kind, w, X(x), GALLERY_Y + 1.7, s * 14.98, { rotY: s < 0 ? 0 : PI });
    wallStencil('longcase', X(s < 0 ? 44.6 : 50.4), 10.6, s * 14.985, 6.4, [0, -s]);
    wallStencil('years', X(66.2), 10.6, s * 14.985, 5.0, [0, -s]);
  }
  floodTower(36.0, -9.8, 0.9);
  floodTower(52.4, 10.3, 3.6);
  floodTower(53.6, -10.4, -0.7, { warm: false });
  tetherCradle(37.6, -10.86, 0, 3);
  ramp(43.6, -0.2, 3.6);
  ramp(59.4, 0, 4.2);
  cable([[X(36), -9.5], [X(38.6), -9.6], [X(43.4), -7.2], [X(43.6), -2.2], [X(43.6), 2.4], [X(46.2), 6.4], [X(52.2), 10]]);
  cable([[X(36.2), -9.5], [X(39.4), -9.2], [X(43.7), -6.6], [X(43.7), -2.1], [X(43.7), 2.3], [X(49.6), 3.2], [X(54.9), 3.0]], 0.02, 'pipePaint');
  cable([[X(53.6), -10], [X(55), -10.4], [X(58.4), -8.6], [X(59.4), -2.4], [X(59.4), 2.4], [X(62.8), 8.2], [X(70.6), 10.4]]);
  chair(X(38.6), 0, -7.8, 0.6);
  chair(X(50.2), 0, -9.8, 2.6);
  chair(X(56.9), 0, 9.8, -2.2);
  swivel(X(66.2), 0, -9.9, 1.0);
  swivel(X(35.4), 0, 6.0, -1.2);
  wallClock(N, X(73.96), 9.4, 0, [-1, 0], 0.95);
  wallStencil('years', X(34.62), 9.6, 0, 7.0, [1, 0]);
  sign(N, ['OBSERVATION', 'NO TALKING DURING A RUN'], 4.0, X(54.2), 6.3, 0, WEST, STYLE.lab);
  sign(N, ['DECONTAMINATION', 'LANES A AND B'], 4.4, X(73.9), 6.6, 0, WEST, STYLE.asf);
  driftWalls(35, 74, 11.24, [[35.4, 39.4, -1]]);
  for (const [x, z, w, a] of [[42.6, -8.2, 3.8, 1], [46.4, 5.6, 3.4, 2], [58.4, 6.6, 3.6, 0.4], [66.8, -7.8, 4, 3], [72.2, 7.6, 3, 5]]) film('film', x, z, w, a);
  for (const [x, z, a] of [[39.6, 1.4, -PI / 2], [46.2, 2.0, -PI / 2 - 0.3], [57.8, -1.4, -PI / 2 + 0.2], [70.8, 2.2, -PI / 2]]) film('prints', x, z, 2.5, a);
  film('drag', 50.0, -3.6, 3.0, 1.4);
  film('drag', 63.4, 4.2, 3.0, 1.8);
  for (const z of [-1.85, 1.85]) {
    way(35.2, 54.8, z);
    way(56.8, 73.4, z);
  }
  lens(38, 3.4);
  lens(48.4, -8.6);
  lens(58.2, 8.8);
  lens(70.4, 0);

  // =========================================================================================================
  // 3. Decontamination
  // =========================================================================================================
  section(2);
  const half = DECON.halfZ;
  hangFlood(80, 4.6, -5, DECON.height, { r: 3.8 });
  hangRed(94, 4.6, 0, DECON.height);
  hangFlood(100.4, 4.8, 0, DECON.height, { cold: true, r: 4.4 });
  tube(77.0, 6.0, 5.6, DECON.height, 2.8, { slack: true, lit: false });
  tube(98.8, 6.0, -5.6, DECON.height, 2.8);
  // The burner behind the curtain's header is the hot lamp in the steam.
  vis(N, 'emberGlow', X(87.72), 3.86, 1.0, X(88.28), 3.98, 9.4, GHOST);
  mainPools.push({ at: [X(87.4), 0, 5.4], n: [0, 1, 0], r: 3.2, color: '#ff5c1c', gain: 1.4 });
  coats(76.7, -half, -1, 5);
  note(N, 'rollCall', 0.66, X(75.2), 1.8, -half + 0.02, { rotY: 0 });
  bench(79.65, half - 0.42, PI, 1.3, 'of');
  swivel(X(79.6), 0, 8.5, 2.2);
  wallClock(N, X(75.6), 2.7, half, [0, -1]);
  note(N, 'taskOrder', 0.4, X(76.4), 1.8, half - 0.02, { rotY: PI });
  for (const [x, z] of [[79.4, 5.2], [79.4, -5.2]]) stencil('arrow', X(x) + 1.4, z, 2.4);
  // Wash down drains along both lanes, wall rails, hoses on their hooks.
  for (const [x0, x1, z] of [[79.4, 82.4, -2.6], [84, 91, -2.6], [79.2, 87.4, 2.6], [88.6, 93.6, 2.6]]) {
    vis(N, 'grate', X(x0), 0, z - 0.17, X(x1), 0.012, z + 0.17, { ...FLAT, boxUvScale: 1.4 });
    for (const e of [-0.19, 0.19]) vis(N, 'pipeDark', X(x0), 0, z + e - 0.02, X(x1), 0.016, z + e + 0.02, FLAT);
  }
  for (const s of [-1, 1]) {
    pipeX(N, 'piston', X(79.2), X(90.8), 1.02, s * 0.6, 0.028, NO_SHADOW);
    for (let x = 80; x < 91; x += 1.8) vis(N, 'pipeDark', X(x) - 0.03, 0.98, Math.min(s * 0.5, s * 0.6), X(x) + 0.03, 1.06, Math.max(s * 0.5, s * 0.6), NO_SHADOW);
    for (const x of [81.4, 85.2, 89.8]) {
      cyl(N, 'rubber', X(x), 1.7, s * 0.56, 0.24, 0.24, 0.08, 18, { rot: [PI / 2, 0, 0], ...NO_SHADOW });
      cyl(N, 'rust', X(x), 1.7, s * 0.58, 0.1, 0.1, 0.12, 12, { rot: [PI / 2, 0, 0], ...NO_SHADOW });
      bar(N, 'rubber', [X(x) + 0.22, 1.6, s * 0.57], [X(x) + 0.26, 0.5, s * 0.57], 0.045);
    }
    wallStencil('longcase', X(86.6), 7.2, s * 0.512, 3.8, [0, s]);
    wallStencil('years', X(80.6), 7.3, s * 0.512, 2.6, [0, s]);
  }
  stencil('lanes', X(76.9), 0, 3.4, PI / 2);
  note(N, 'program', 1.8, X(100.2), 3.4, half - 0.02, { rotY: PI });
  wallClock(N, X(103.94), 2.9, 5.0, [-1, 0], 0.4);
  wallStencil('longcase', X(103.985), 5.4, 5.6, 4.4, [-1, 0]);
  wallStencil('esc', X(103.985), 5.4, -5.6, 3.4, [-1, 0]);
  tetherCradle(102.9, half - 0.36, PI, 3);
  chair(X(97.6), 0, 7.4, 2.4);
  cable([[X(102.4), 9.2], [X(101.4), 7.2], [X(99), 6.4], [X(97.2), 3.4]]);
  cable([[X(97), -2.6], [X(98.2), -5.8], [X(99.2), -9]], 0.02, 'pipePaint');
  driftWalls(75, 82.4, half, [[79, 81, 1]]);
  driftWalls(97, 104, half);
  drift(93.4, 9.5, 3, 0.9, PI);
  drift(82.0, -8.6, 2.2, 0.9, PI / 2);
  for (const [x, z, w, a] of [[77.2, 4.4, 3, 1], [81.2, -6.4, 2.8, 2], [101.6, 5.8, 3, 3]]) film('film', x, z, w, a);
  film('prints', 76.0, 1.4, 2.4, -PI / 2);
  film('prints', 100.6, -1.6, 2.4, -PI / 2);
  for (const z of [-1.85, 1.85]) {
    way(75.0, 78.4, z);
    way(97.2, 103.6, z);
  }
  way(79.4, 87.2, 1.35);
  way(84.2, 90.4, -1.35);
  way(91.8, 95.4, -1.35);
  way(91.8, 95.4, 1.35);
  lens(77.4, 0);
  lens(86.6, -7.8);
  lens(91.6, 7.6);
  lens(101, 2.2);

  // =========================================================================================================
  // 4. The device hall
  // =========================================================================================================
  section(3);
  const coreHalf = CORE.halfZ;
  hangFlood(110, 6.6, 8, CORE.height, { r: 5.6, gain: 1.8 });
  hangFlood(123, 8.4, -11, CORE.height, { r: 5.6 });
  hangRed(137.6, 6.2, 0, CORE.height);
  for (const [x, z, slack] of [[108.4, -7.6, true], [115, 9.6, false], [130.6, 9.4, false], [130.6, -9.4, true]]) tube(x, 9.2, z, CORE.height, 3.4, { slack, lit: !slack });

  // The archive: every wall above the catwalks is racks, and they light in turn as the copy reads them.
  const bays = Math.round((CORE.maxX - CORE.minX) / 4);
  const step = (CORE.maxX - CORE.minX) / bays;
  const units = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < bays; i++) {
      const x0 = CORE.minX + step * i + 0.5;
      const w = step - 1.0;
      const [y0, y1] = [7.0, 10.3];
      const [z0, z1] = s < 0 ? [-coreHalf, -coreHalf + 0.26] : [coreHalf - 0.26, coreHalf];
      const face = s < 0 ? z1 : z0;
      vis(N, 'pipeDark', x0 - 0.06, y0 - 0.12, z0, x0 + w + 0.06, y1 + 0.12, z1, { boxUvScale: 0.6 });
      vis(N, 'servers', x0, y0, face - 0.008, x0 + w, y1, face + 0.008, { ...GHOST, boxUvScale: 0.714 });
      vis(N, 'labCream', x0 - 0.08, y1 + 0.12, Math.min(face, face - s * 0.06), x0 + w + 0.08, y1 + 0.3, Math.max(face, face - s * 0.06), NO_SHADOW);
      const n = 4;
      for (let u = 0; u <= n; u++) vis(N, 'labPaint', x0 + (w * u) / n - 0.035, y0 - 0.1, Math.min(face, face - s * 0.05), x0 + (w * u) / n + 0.035, y1 + 0.1, Math.max(face, face - s * 0.05), NO_SHADOW);
      for (let u = 0; u < n; u++) units.push({ x: x0 + (w * (u + 0.5)) / n, z: face - s * 0.03, y0: y0 + 0.1, y1: y1 - 0.1, half: w / n / 2 - 0.07, s });
    }
  }
  for (const r of k.rackUnits) units.push(r);
  // Nearest the console first, both sides in step, so the light runs out along the walls.
  units.sort((a, b) => Math.abs(a.x - CONSOLE.x) - Math.abs(b.x - CONSOLE.x) || a.y0 - b.y0);
  units.forEach((u, i) => {
    const order = 0.01 + (i / units.length) * 0.96;
    const lamp = (x0, y0, x1, y1, gain) => panels.push({ box: [x0, y0, u.z - 0.014, x1, y1, u.z + 0.014], color: '#4cf0d4', gain, mode: 'copy', order });
    lamp(u.x - u.half, u.y1 - 0.07, u.x + u.half, u.y1, 3.2);
    lamp(u.x - u.half, u.y0, u.x - u.half + 0.035, u.y1 - 0.12, 2.2);
    lamp(u.x - u.half, u.y0, u.x + u.half, u.y0 + 0.03, 1.8);
  });

  // The west side, where the program kept its watch on the device.
  tetherCradle(105.05, 7.2, EAST, 4);
  bench(105.05, -7.6, EAST, 3.0, 'rto');
  swivel(X(106.3), 0, -7.0, -1.2);
  swivel(X(106.5), 0, -8.7, -2.1);
  wallClock(N, X(104.66), 3.4, -7.6, [1, 0], 0.42);
  note(N, 'program', 2.4, X(104.64), 2.6, -11.6, { rotY: EAST });
  note(N, 'blueprint', 1.3, X(104.64), 2.6, 10.6, { rotY: EAST });
  wallStencil('longcase', X(104.62), 12.2, 0, 11, [1, 0]);
  sign(N, ['ESC 1', 'FIRST DEVICE   SEALED 2594'], 4.4, X(104.68), 7.4, 0, EAST, STYLE.lab);
  floodTower(107.6, -11.8, 1.9);
  floodTower(112.6, 11.9, 2.4);
  floodTower(115.4, -12.1, 0.5, { warm: false });
  floodTower(117.2, 12.1, 2.7);
  drape(N, 'dustSheet', X(117.6), 0, -14.0, 0.1, 1.5, 0.9, 1.3);
  col(N, X(116.85), 0, -14.45, X(118.35), 1.3, -13.55, 'sheeted-core', 'cover');
  longcase(N, X(112.9), -15.4, 0, 2.3);
  col(N, X(112.6), 0, -15.7, X(113.2), 2.3, -15.2, 'regulator-core', 'cover');
  chair(X(111.6), 0, -11.8, 2.2);
  chair(X(119.4), 0, 12.0, 3.6);
  note(N, 'blueprint', 1.4, X(118.4), 2.3, coreHalf - 0.02, { rotY: PI });
  note(N, 'chart', 1.0, X(120.2), 2.2, coreHalf - 0.02, { rotY: PI });
  bench(110.4, coreHalf - 0.42, PI, 3.0, 'tob');
  swivel(X(110.8), 0, 14.4, 2.6);
  cable([[X(107.6), -11.5], [X(109.4), -8], [X(112.8), -6.6], [X(116.4), -2.4], [X(116.9), -1.4]]);
  cable([[X(105.6), 6.4], [X(108.2), 6.8], [X(112.4), 6.6], [X(116.2), 2.6], [X(116.9), 1.4]]);
  cable([[X(112.6), 11.6], [X(111.8), 7.0], [X(108.6), 6.6]], 0.02, 'pipePaint');
  cable([[X(115.4), -11.8], [X(117.6), -8.4], [X(117.7), -6.5]]);
  cable([[X(117.2), 11.8], [X(117.8), 8.4], [X(117.7), 6.5]]);
  stencil('esc', X(112.2), 0, 3.4, PI / 2);
  stencil('program', X(112.4), -11.4, 3.4, PI / 2);
  driftWalls(105, 139.8, coreHalf, [[129.2, 134.8, 0], [108.8, 112, 1]]);
  for (const [x, z, w, a] of [[108.8, -1.6, 3.4, 1], [113.6, 11.6, 3.4, 2], [124.4, -8.2, 3.2, 0], [136.6, 8.8, 3.6, 4], [136.8, -11.6, 3.6, 5]]) film('film', x, z, w, a);
  film('prints', 108.8, 1.9, 2.5, -PI / 2);
  film('prints', 124.6, 7.6, 2.4, -PI / 2);
  film('drag', 111.8, -6.8, 3, 1.9);

  // Down in the trench: a service ladder, valves, and old cabling dropped over the lip.
  for (const s of [-1, 1]) {
    const z = s * (TRENCH.halfZ - 0.1);
    for (const x of [119.4, 119.9]) vis(N, 'safetyYellow', X(x) - 0.02, TRENCH_Y, z - 0.02, X(x) + 0.02, -0.05, z + 0.02, NO_SHADOW);
    for (let y = TRENCH_Y + 0.3; y < -0.1; y += 0.34) vis(N, 'safetyYellow', X(119.4), y, z - 0.015, X(119.9), y + 0.03, z + 0.015, NO_SHADOW);
    for (const x of [121.6, 121.8, 122.05, 125.2, 125.5]) cyl(N, 'rubber', X(x), TRENCH_Y / 2, s * (TRENCH.halfZ - 0.07), 0.045, 0.045, -TRENCH_Y, 7, NO_SHADOW);
  }

  // Way out: up both sides of the trench, together again at the lift.
  for (const z of [-1.85, 1.85]) {
    way(105.2, 115.6, z);
    way(131.4, 139.4, z);
  }
  for (const s of [-1, 1]) {
    wayAcross(115.9, s * 2.3, s * 6.4);
    way(116.2, 130.6, s * 6.85);
    wayAcross(131, s * 2.3, s * 6.4);
  }
  lens(114, -9.8, 3.8);
  lens(127.6, 10.6, 3.8);
  lens(134, 0, 3.4);
  // The lift has its own supply.
  vis(N, 'pipeDark', X(139.32), DOOR_H + 1.14, -1.2, X(139.5), DOOR_H + 1.4, 1.2, { bevel: 0.02 });
  vis(N, 'liftGlow', X(139.3), DOOR_H + 1.19, -1.05, X(139.33), DOOR_H + 1.34, 1.05, GHOST);
  emergencyPools.push({ at: [X(137.6), 0, 0], n: [0, 1, 0], r: 4.2, color: '#ffd2a0', gain: 2.6 });

  // The console: Recovery's copy deck cabled into the program's own desk.
  {
    const x = CONSOLE.x;
    vis(N, 'pipePaint', x + 0.16, 1.0, 1.02, x + 0.62, 1.16, 1.38, { bevel: 0.03 });
    vis(N, 'scanTeal', x + 0.15, 1.05, 1.1, x + 0.16, 1.08, 1.2, GHOST);
    bar(N, 'rubber', [x + 0.4, 1.15, 1.04], [x + 0.62, 1.5, 0.8], 0.026);
    bar(N, 'rubber', [x + 0.3, 1.02, 1.38], [x + 0.2, 0.03, 1.72], 0.03);
    mug(N, x + 0.26, 1.0, -1.28);
    note(N, 'logB', 0.21, x + 0.05, 0.62, -1.14, { rotY: WEST, roll: 0.05 });
    note(N, 'logA', 0.21, x + 0.05, 0.62, 1.16, { rotY: WEST, roll: -0.03 });
    swivel(x - 1.1, 0, 1.5, 0.5);
    swivel(x - 1.3, 0, -1.7, 2.3);
  }

  // Loose pages wherever somebody was in a hurry.
  const pages = [[0, 10.6, 5.6], [0, 13.8, -4.2], [0, 28.2, -6.0], [0, 29.8, -5.7], [1, 39.8, -6.6], [1, 49.8, 8.2], [1, 62.4, -8.8], [1, 71.2, 5.2], [2, 78.6, 7.4], [2, 80.2, 7.8], [2, 98.6, 6.6], [3, 107.2, -6.2], [3, 107.8, -8.2], [3, 113.2, -1.6], [3, 115.4, 2.2], [3, 114.6, -2.4], [3, 119.4, 9.4], [3, 122.4, 13.6]];
  pages.forEach(([i, x, z], n) => {
    section(i);
    note(N, ['logA', 'logB', 'logC'][n % 3], 0.21, X(x), 0.009 + n * 0.0001, z, { flat: rand() * 6.28 });
    if (n % 2) note(N, ['logC', 'chart', 'logA'][n % 3], 0.21, X(x) + 0.3, 0.0085, z + 0.24, { flat: rand() * 6.28 });
  });
}

/**
 * The first device, ESC 1, inside its vessel: an escape wheel as tall as a man, its anchor and its pendulum, in a
 * ring of light. `movable` makes the three parts that turn. Returns `pose(seconds, power)`.
 */
export function buildDevice({ N, vis, cyl, bar, movable, group }) {
  const { x, z } = VESSEL;
  const FACE = x - 0.35; // the wheel's plane: square to the way in
  const HUB = 3.75;
  // The frame that carries it.
  for (const dx of [-0.42, 0.42]) {
    for (const s of [-1, 1]) {
      bar(N, 'pipeDark', [FACE + dx, 1.5, z + s * 1.5], [FACE + dx, 6.75, z + s * 0.95], 0.13, {});
      bar(N, 'labPaint', [FACE + dx, 1.65, z + s * 1.45], [FACE + dx, 3.4, z + s * 0.2], 0.08, {});
    }
    for (const y of [1.62, 6.62]) vis(N, 'labPaint', FACE + dx - 0.07, y - 0.09, z - 1.5 + (y > 5 ? 0.5 : 0), FACE + dx + 0.07, y + 0.09, z + 1.5 - (y > 5 ? 0.5 : 0), { bevel: 0.02 });
  }
  cyl(N, 'piston', FACE, HUB, z, 0.09, 0.09, 1.2, 16, { rot: [0, 0, Math.PI / 2] });
  cyl(N, 'piston', FACE, 6.05, z, 0.06, 0.06, 1.1, 12, { rot: [0, 0, Math.PI / 2] });
  // A segmented ring of light behind the wheel, and the coil that fed it.
  const SEG = 28;
  for (let i = 0; i < SEG; i++) {
    const [a, b] = [(i / SEG) * Math.PI * 2, ((i + 0.78) / SEG) * Math.PI * 2];
    const at = (t, r, dx) => [FACE + 0.62 + dx, HUB + Math.sin(t) * r, z + Math.cos(t) * r];
    bar(N, 'vesselGlow', at(a, 1.52, 0), at(b, 1.52, 0), 0.075, { castShadow: false, receiveShadow: false });
    bar(N, 'labCream', at(a, 1.66, 0.04), at(b, 1.66, 0.04), 0.17);
  }
  cyl(N, 'vesselGlow', FACE + 0.95, HUB, z, 0.62, 0.62, 0.06, 28, { rot: [0, 0, Math.PI / 2], castShadow: false, receiveShadow: false });
  for (let i = 0; i < 3; i++) cyl(N, i === 1 ? 'oldBrass' : 'pipeDark', FACE + 1.05 + i * 0.12, HUB, z, 0.86 - i * 0.1, 0.86 - i * 0.1, 0.1, 28, { rot: [0, 0, Math.PI / 2] });

  const TEETH = 30;
  const wheel = movable(group, N, (p, b) => {
    for (let i = 0; i < TEETH; i++) {
      const a = (i / TEETH) * Math.PI * 2;
      const ring = 1.14;
      b.addBox(N, 'oldBrass', 0, Math.sin(a) * ring, Math.cos(a) * ring, 0.1, 0.25, 0.1, { rot: [-a, 0, 0] });
      // Raked teeth, all leaning the way it runs.
      b.addBox(N, 'oldBrass', 0, Math.sin(a) * 1.3, Math.cos(a) * 1.3, 0.09, 0.055, 0.27, { rot: [-a - 0.42, 0, 0] });
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.addBox(N, 'oldBrass', 0, Math.sin(a) * 0.62, Math.cos(a) * 0.62, 0.07, 0.12, 0.92, { rot: [-a, 0, 0] });
    }
    b.addCylinder(N, 'oldBrass', 0, 0, 0, 0.24, 0.24, 0.16, 20, { rot: [0, 0, Math.PI / 2] });
    b.addCylinder(N, 'piston', -0.1, 0, 0, 0.13, 0.13, 0.08, 16, { rot: [0, 0, Math.PI / 2] });
  });
  wheel.position.set(FACE, HUB, z);
  const anchor = movable(group, N, (p, b) => {
    for (const s of [-1, 1]) {
      b.addBox(N, 'piston', 0, -0.42, s * 0.42, 0.09, 0.15, 1.14, { rot: [s * 0.72, 0, 0] });
      b.addBox(N, 'piston', 0, -0.93, s * 0.76, 0.12, 0.36, 0.09, { rot: [s * 0.2, 0, 0] });
    }
    b.addCylinder(N, 'oldBrass', 0, 0, 0, 0.17, 0.17, 0.16, 18, { rot: [0, 0, Math.PI / 2] });
    p('piston', 0.2, -3.7, -0.03, 0.25, 0, 0.03);
    b.addCylinder(N, 'oldBrass', 0.24, -3.75, 0, 0.42, 0.42, 0.1, 28, { rot: [0, 0, Math.PI / 2] });
    b.addCylinder(N, 'piston', 0.18, -3.75, 0, 0.25, 0.25, 0.04, 24, { rot: [0, 0, Math.PI / 2] });
  });
  anchor.position.set(FACE, 6.05, z);

  let beat = 0;
  return {
    /** Lets out one tooth a second while there is power; without it, it stops where it is. */
    step(dt, power) {
      if (power > 0.05) beat += dt;
      const whole = Math.floor(beat);
      const k = Math.min(1, (beat - whole) / 0.14);
      wheel.rotation.x = -(whole + k * k * (3 - 2 * k)) * ((Math.PI * 2) / TEETH);
      anchor.rotation.x = Math.cos(beat * Math.PI) * 0.055;
    },
  };
}
