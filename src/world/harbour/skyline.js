/**
 * What stands across the water from Old Harbour, always drawn and never walked on. Everything keeps inside
 * the sky dome (142 m from the camera) and leans on the fog for depth.
 *   2650: the outer sea wall with its breaks, drowned gantries, arc-city stacks with a few lit decks.
 *   2411: Merrow's far quay in autumn sun, a lighthouse on the mole, ferries and buoys.
 */
import * as THREE from 'three';

const FAR = { castShadow: false, receiveShadow: false, boxUvScale: 0.1 };

export function buildSkyline({ N, T, X, vis, cyl, bar, lattice, push, rand, SEA_Y }) {
  const at = (lo, hi) => lo + (hi - lo) * rand();
  const far = (layer, mat, x, z, w, d, y0, y1) => vis(layer, mat, X(x) - w / 2, y0, z - d / 2, X(x) + w / 2, y1, z + d / 2, FAR);

  // --- 2650 ------------------------------------------------------------------------------------------
  // The outer wall: segments of the old flood defence, some down.
  for (let x = -70, i = 0; x < 210; x += 14, i++) {
    if (i % 7 === 3) {
      push(N, 'nowConcreteDark', new THREE.BoxGeometry(12, 7, 3), { ...FAR, pos: [X(x), SEA_Y - 0.6, 64], rot: [0.5, 0.12, 0.28] });
      continue;
    }
    const h = 5.4 + (i % 3) * 0.5;
    far(N, 'nowConcrete', x, 62, 13.7, 3.4, SEA_Y - 1, h);
    far(N, 'nowConcreteDark', x - 6.4, 60.6, 1.4, 1.8, SEA_Y - 1, h + 0.8);
    if (i % 4 === 1) far(N, 'sodiumEmissive', x, 60.2, 0.5, 0.2, h - 0.9, h - 0.6);
  }
  // Drowned gantries between the quay and the wall.
  for (const [x, z, s, lean] of [[14, 38, 1, 0.05], [70, 44, 1.2, -0.04], [128, 36, 1, 0.07]]) {
    for (const dx of [-5, 5]) for (const dz of [-3.4, 3.4]) bar(N, 'craneRust', [X(x + dx * s), SEA_Y - 1, z + dz * s], [X(x + dx * s * 0.7) + lean * 60, 14 * s, z + dz * s * 0.6], 0.62 * s, FAR);
    const top = X(x) + lean * 60;
    vis(N, 'craneRust', top - 5 * s, 14 * s, z - 2.4 * s, top + 5 * s, 15.6 * s, z + 2.4 * s, FAR);
    vis(N, 'pipePaint', top - 1.6 * s, 15.6 * s, z - 1.6 * s, top + 1.8 * s, 18.4 * s, z + 1.6 * s, FAR);
    lattice(N, 'rust', [top, 17 * s, z], [top + 17 * s, (24 + lean * 90) * s, z - 5 * s], 1.4 * s, 8, 0.2);
    lattice(N, 'rust', [top, 17 * s, z], [top - 9 * s, 19 * s, z + 2 * s], 1.3 * s, 4, 0.2);
    vis(N, 'alarmGlow', top - 0.2, 18.4 * s, z - 0.2, top + 0.2, 18.4 * s + 0.4, z + 0.2, FAR);
  }
  // A freighter on her side against the wall.
  push(N, 'rust', new THREE.BoxGeometry(46, 10, 9), { ...FAR, pos: [X(98), SEA_Y + 0.6, 52], rot: [0.42, 0.06, 0.03] });
  push(N, 'pipeDark', new THREE.BoxGeometry(8, 9, 7), { ...FAR, pos: [X(114), SEA_Y + 8, 50], rot: [0.42, 0.06, 0.03] });
  // Arc-city stacks in the murk, terraced, with a deck or two lit.
  for (const [x, z, w, h] of [[-48, 92, 24, 52], [-14, 104, 18, 70], [22, 96, 26, 44], [58, 108, 20, 82], [92, 98, 24, 58], [130, 104, 22, 74], [168, 88, 26, 50], [196, 70, 22, 62]]) {
    let [cw, y] = [w, SEA_Y];
    for (let k = 0; k < 4; k++) {
      const dy = (h / 4) * (1.15 - k * 0.1);
      far(N, 'nowConcreteDark', x + (k % 2 ? 1 : -1) * k * 0.8, z, cw, cw * 0.7, y, y + dy);
      far(N, 'pipeDark', x, z - 0.4, cw * 0.98, cw * 0.72, y + dy - 0.9, y + dy + 0.2);
      for (let j = 0; j < 3 && k < 3; j++) {
        const deck = y + dy * at(0.25, 0.75);
        far(N, j === 1 ? 'sodiumEmissive' : 'coldLedEmissive', x + at(-0.34, 0.34) * cw, z - cw * 0.36 - 0.1, at(1.2, 3.4), 0.2, deck, deck + 0.35);
      }
      y += dy;
      cw *= 0.78;
    }
  }

  // --- 2411 ------------------------------------------------------------------------------------------
  // The far quay and the town on it: plaster, brick and stone, stepping up a low hill.
  far(T, 'sandstone', 60, 92, 260, 12, SEA_Y - 1, 0.6);
  far(T, 'paleStone', 60, 86.2, 260, 0.8, 0.5, 0.9);
  for (let row = 0; row < 3; row++) {
    const z = 92 + row * 9;
    for (let x = -62 + row * 3; x < 186; ) {
      const w = at(6, 11);
      const h = at(6, 11.5) + row * 5.4;
      const mat = ['paintedPlaster', 'sandstone', 'brick', 'creamSteel'][Math.floor(rand() * 4)];
      far(T, mat, x + w / 2, z, w - 0.3, 7, 0, h);
      push(T, 'tramRed', new THREE.CylinderGeometry(0.4, w * 0.62, 2.6, 4, 1), { ...FAR, pos: [X(x + w / 2), h + 1.3, z], rot: [0, Math.PI / 4, 0], scale: [1, 1, 0.8] });
      if (row === 0) {
        for (let y = 1.6; y < h - 1.4; y += 2.6) for (let k = 0; k < 3; k++) far(T, 'windowGlass', x + w * (0.24 + k * 0.26), z - 3.55, 0.9, 0.1, y, y + 1.4);
        if (rand() < 0.5) far(T, 'awningCream', x + w / 2, z - 4.2, w * 0.7, 1.4, 2.7, 2.9);
      }
      x += w;
    }
  }
  // Autumn trees along it, in clumps, dark enough to ground the pale fronts.
  for (let x = -58; x < 182; x += 7.5) {
    const r = at(1.5, 2.3);
    push(T, 'moss', new THREE.IcosahedronGeometry(r, 1), { ...FAR, pos: [X(x + at(-1.6, 1.6)), 3.4, 86.6], scale: [1.15, 0.95, 1] });
    cyl(T, 'treeBark', X(x), 1.4, 86.6, 0.16, 0.22, 2.8, 6, FAR);
  }
  // Clock tower.
  far(T, 'sandstone', 44, 96, 5, 5, 0, 27);
  far(T, 'paleStone', 44, 96, 6, 6, 21, 21.8);
  cyl(T, 'hullWhite', X(44), 24.4, 93.45, 1.5, 1.5, 0.2, 24, { ...FAR, rot: [Math.PI / 2, 0, 0] });
  push(T, 'craneGreen', new THREE.CylinderGeometry(0.1, 3.7, 6, 4, 1), { ...FAR, pos: [X(44), 30, 96], rot: [0, Math.PI / 4, 0] });
  // Working cranes on the far side.
  for (const [x, z] of [[-24, 84], [84, 84], [112, 85]]) {
    for (const dx of [-2, 2]) for (const dz of [-1.5, 1.5]) bar(T, 'craneGreen', [X(x + dx), 0.5, z + dz], [X(x + dx * 0.5), 11, z + dz * 0.5], 0.36, FAR);
    vis(T, 'hullWhite', X(x) - 1.5, 11, z - 1.3, X(x) + 1.5, 13.6, z + 1.3, FAR);
    lattice(T, 'craneGreen', [X(x), 12.6, z], [X(x + 8), 25, z - 5], 1, 7, 0.16);
  }
  // The mole and the lighthouse, seen over the parapet at the end of the level.
  vis(T, 'sandstone', X(178), SEA_Y - 1, 10, X(212), 0.4, 15, FAR);
  cyl(T, 'hullWhite', X(182), 7.5, 12.5, 1.5, 2.3, 14.6, 18, FAR);
  cyl(T, 'boatRed', X(182), 8, 12.5, 1.74, 1.96, 3, 18, FAR);
  cyl(T, 'goldGlow', X(182), 15.7, 12.5, 1.0, 1.0, 1.7, 12, FAR);
  cyl(T, 'craneGreen', X(182), 17.2, 12.5, 0.1, 1.5, 1.4, 14, FAR);
  cyl(T, 'craneGreen', X(182), 14.8, 12.5, 2.0, 2.0, 0.2, 18, FAR);
  // Headland to the east.
  for (const [x, z, r] of [[222, -52, 24], [236, -20, 19], [214, -84, 26]]) push(T, 'moss', new THREE.IcosahedronGeometry(r, 2), { ...FAR, pos: [X(x), SEA_Y - r * 0.32, z], scale: [1, 0.62, 1.3] });

  // Ferries: white over green, a funnel, a run of windows.
  for (const [x, z, yaw, k] of [[34, 40, 0.12, 1], [92, 56, -0.2, 0.9], [168, -14, 1.3, 0.8]]) {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const part = (mat, geo, dx, y, dz) => push(T, mat, geo, { ...FAR, pos: [X(x) + c * dx * k + s * dz * k, SEA_Y + y * k, z - s * dx * k + c * dz * k], rot: [0, yaw, 0], scale: [k, k, k] });
    const hull = new THREE.CylinderGeometry(2.9, 2.3, 2.2, 20).scale(4.2, 1, 1);
    part('craneGreen', hull, 0, 0.7, 0);
    part('hullWhite', new THREE.CylinderGeometry(2.95, 2.9, 0.35, 20).scale(4.2, 1, 1), 0, 1.9, 0);
    part('hullWhite', new THREE.BoxGeometry(15, 2.2, 4.2), -0.6, 3.1, 0);
    part('windowGlass', new THREE.BoxGeometry(14.2, 0.9, 4.3), -0.6, 3.4, 0);
    part('hullWhite', new THREE.BoxGeometry(9, 1.9, 3.4), 0, 5.1, 0);
    part('windowGlass', new THREE.BoxGeometry(8.4, 0.8, 3.5), 0, 5.4, 0);
    part('boatRed', new THREE.CylinderGeometry(0.7, 0.8, 3, 14), -1.4, 7.4, 0);
    part('ironWork', new THREE.CylinderGeometry(0.72, 0.72, 0.6, 14), -1.4, 8.9, 0);
    part('ironWork', new THREE.CylinderGeometry(0.06, 0.09, 6, 6), 5.6, 7.2, 0);
  }
  for (const [x, z] of [[8, 25], [52, 24], [76, 28], [118, 26], [152, 4]]) {
    cyl(T, 'boatRed', X(x), SEA_Y + 0.4, z, 0.5, 0.7, 1.1, 12, FAR);
    cyl(T, 'hullWhite', X(x), SEA_Y + 1.5, z, 0.12, 0.4, 1.2, 10, FAR);
  }
}
