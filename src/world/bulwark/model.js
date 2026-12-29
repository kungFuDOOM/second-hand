/**
 * The Bulwark: what walker.js moves. The hull hangs on one group in deck space (x to the stern, y up from the deck
 * plate, z south). The six legs are four parts each, drawn as instances and laid along the bones of the IK, so the whole
 * machine is about thirty draws. What is broken shows: a dead joint goes dark, the core opens when the last one goes.
 */
import * as THREE from 'three';
import { createLightShafts } from '../scrubber/ambience.js';
import { FLAT, GHOST, N, NO_SHADOW, createBuilder, prefab } from '../transit/build.js';
import { ACTUATORS, CANNON, CORE, DECK, DECK_SOLIDS, HIPS } from './layout.js';
import { WALKER_TUNING as W } from './walker.js';

const UP = new THREE.Vector3(0, 1, 0);
const PLATE = { boxUvScale: 0.34 };

function hull(b) {
  const { vis, cyl, bar, push, pipeX, pipeZ, both } = b;
  const [hx, hz] = [DECK.halfX, DECK.halfZ];
  // The body: one long keel, wide at the shoulders and narrow at the belly.
  const ring = [[-hz, -0.24], [hz, -0.24], [hz + 0.55, -1.9], [4.5, -4.5], [-4.5, -4.5], [-hz - 0.55, -1.9]];
  const shape = new THREE.Shape(ring.map(([z, y]) => new THREE.Vector2(z, y)));
  push(N, 'hullDark', new THREE.ExtrudeGeometry(shape, { depth: hx * 2 - 1.2, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.6, bevelSegments: 1 }), { pos: [-hx + 0.6, 0, 0], rot: [0, Math.PI / 2, 0], boxUvScale: 0.3 });
  // Deck: plates with seams, a grated walk down each side.
  for (let x = -hx; x < hx - 0.1; x += 3.25) vis(N, 'hullDark', x + 0.02, -0.26, -4.1, x + 3.23, 0, 4.1, { bevel: 0.03, ...PLATE });
  both((s) => vis(N, 'grate', -hx, -0.2, s > 0 ? 4.12 : -hz, hx, 0, s > 0 ? hz : -4.12, { boxUvScale: 0.6 }));
  both((s) => vis(N, 'safetyYellow', -hx + 0.1, 0.002, s * 4.1 - 0.13, hx - 0.1, 0.014, s * 4.1 + 0.13, { ...FLAT, boxUvScale: 0.5 }));
  both((s) => vis(N, 'safetyYellow', s * 3.0 - 0.13, 0.003, -3, s * 3.0 + 0.13, 0.015, 3, FLAT));
  // Armour: slabs hung on the shoulders, one between every two hips, with a gap you can see the ribs through.
  both((s) => {
    for (const x of [-11.6, -4.8, 4.8, 11.6]) {
      const w = Math.abs(x) > 8 ? 1.5 : 2.9;
      push(N, 'hullPlate', new THREE.BoxGeometry(w * 2, 2.5, 0.34), { pos: [x, -1.15, s * (hz + 0.62)], rot: [s * 0.32, 0, 0], ...PLATE });
      push(N, 'hullPlate', new THREE.BoxGeometry(w * 1.7, 1.7, 0.3), { pos: [x, -3.15, s * 5.9], rot: [-s * 0.78, 0, 0], ...PLATE });
      vis(N, 'hazardOrange', x - w, -0.12, s * (hz + 0.36) - 0.24, x + w, 0.02, s * (hz + 0.36) + 0.24, { bevel: 0.02 });
    }
    // Running lights along the shoulder: they draw its outline when the hull is black against black.
    for (const [x0, x1] of [[-12.4, -11.2], [-7.6, -6.4], [-3.4, 3.4], [6.4, 7.6], [11.2, 12.4]]) vis(N, 'edgeLight', x0, -0.2, s * (hz + 0.62) - 0.05, x1, -0.1, s * (hz + 0.62) + 0.05, GHOST);
    // Sealant tanks slung under the shoulders, with a lit level glass.
    for (const x of [-4.8, 4.8]) {
      pipeX(N, 'trayPaint', x - 2.5, x + 2.5, -4.0, s * 5.2, 0.95, { seg: 18 });
      for (const e of [-1, 1]) cyl(N, 'legSteel', x + e * 1.6, -4.0, s * 5.2, 1.03, 1.03, 0.22, 18, { rot: [0, 0, Math.PI / 2] });
      vis(N, 'tankGlow', x - 1.2, -4.25, s * 5.2 + s * 0.92 - 0.05, x + 1.2, -3.8, s * 5.2 + s * 0.92 + 0.05, GHOST);
      pipeZ(N, 'pipeDark', s > 0 ? 2 : -5, s > 0 ? 5 : -2, x, -4.72, 0.18);
    }
    // Rails.
    for (let x = -hx + 0.2; x <= hx; x += 2.1) vis(N, 'safetyYellow', x - 0.04, 0, s * (hz - 0.08) - 0.04, x + 0.04, 1.1, s * (hz - 0.08) + 0.04, { boxUvScale: 0.9 });
    for (const y of [0.55, 1.1]) pipeX(N, 'trayPaint', -hx + 0.1, hx - 0.1, y, s * (hz - 0.08), 0.045, { seg: 6 });
    vis(N, 'trayPaint', -hx, 0, s * (hz - 0.05) - 0.03, hx, 0.16, s * (hz - 0.05) + 0.03, NO_SHADOW);
    // Work lamps along the edge, looking down.
    for (const x of [-7.2, -2.4, 2.4, 7.2]) {
      vis(N, 'hullDark', x - 0.4, -2.45, s * 7.2 - 0.2, x + 0.4, -2.1, s * 7.2 + 0.2, NO_SHADOW);
      vis(N, 'coldTube', x - 0.32, -2.5, s * 7.2 - 0.14, x + 0.32, -2.44, s * 7.2 + 0.14, GHOST);
    }
  });
  for (const e of [-1, 1]) for (const y of [0.55, 1.1]) pipeZ(N, 'trayPaint', -hz + 0.1, hz - 0.1, e * (hx - 0.1), y, 0.045, { seg: 6 });
  // Hip housings: what the legs hang on.
  for (const h of HIPS) {
    const s = h.side;
    vis(N, 'hullPlate', h.x - 1.75, -2.1, Math.min(s * 5.7, s * 7.0), h.x + 1.75, 0.32, Math.max(s * 5.7, s * 7.0), { bevel: 0.12, ...PLATE });
    cyl(N, 'legSteel', h.x, h.y, s * 7.35, 1.2, 1.2, 1.1, 20, { rot: [Math.PI / 2, 0, 0] });
    for (const e of [-1, 1]) bar(N, 'hazardOrange', [h.x + e * 1.5, 0.3, s * 6.3], [h.x + e * 1.05, 0.95, s * 7.3], [0.36, 0.3]);
    vis(N, 'safetyYellow', h.x - 1.6, 0.325, s * 6.4 - 0.22, h.x + 1.6, 0.34, s * 6.4 + 0.22, FLAT);
  }
  // The head: a wedge under the bow, two rows of red eyes, and the cannon between them.
  push(N, 'hullPlate', new THREE.CylinderGeometry(2.5, 3.9, 3.0, 4, 1), { pos: [-13.6, -2.3, 0], rot: [0, Math.PI / 4, Math.PI / 2], scale: [0.78, 1, 1.12], ...PLATE });
  vis(N, 'hullPlate', -15.0, -0.75, -4.6, -12.2, 0.12, 4.6, { bevel: 0.16, ...PLATE });
  vis(N, 'hazardOrange', -15.06, -0.5, -4.3, -14.96, -0.16, 4.3, NO_SHADOW);
  both((s) => {
    vis(N, 'hullPlate', -15.4, -3.9, s * 3.0 - 0.75, -12.4, -0.9, s * 3.0 + 0.75, { bevel: 0.16, ...PLATE });
    for (const y of [-1.5, -2.2, -2.9]) vis(N, 'beaconRed', -15.46, y - 0.13, s * 3.0 - 0.5, -15.36, y + 0.13, s * 3.0 + 0.5, GHOST);
    cyl(N, 'legSteel', -15.0, -0.95, s * 4.1, 0.42, 0.36, 0.5, 14, { rot: [0, 0, Math.PI / 2] });
    cyl(N, 'floodGlow', -15.27, -0.95, s * 4.1, 0.32, 0.32, 0.06, 14, { rot: [0, 0, Math.PI / 2], ...GHOST });
  });
  // The cabin, a mast with a turning light, the dish.
  const cab = DECK_SOLIDS.find((d) => d.id === 'cabin');
  vis(N, 'hullPlate', cab.minX, 0, cab.minZ, cab.maxX, 2.55, cab.maxZ, { bevel: 0.14, ...PLATE });
  vis(N, 'hullDark', cab.minX - 0.15, 2.5, cab.minZ - 0.15, cab.maxX + 0.15, cab.h, cab.maxZ + 0.15, { bevel: 0.12 });
  vis(N, 'warmHall', cab.maxX - 0.02, 1.55, -2.5, cab.maxX + 0.03, 1.95, -0.9, GHOST);
  vis(N, 'warmHall', cab.maxX - 0.02, 1.55, 0.9, cab.maxX + 0.03, 1.95, 2.5, GHOST);
  vis(N, 'warmHall', cab.minX - 0.03, 1.45, -2.6, cab.minX + 0.02, 2.05, 2.6, GHOST);
  vis(N, 'hazardOrange', cab.maxX, 0.05, -0.62, cab.maxX + 0.08, 2.1, 0.62, { bevel: 0.03 });
  for (const [x, z, h] of [[-12, -2.4, 3.4], [-12, 2.4, 2.2], [-10.2, 2.5, 4.4]]) cyl(N, 'pipeDark', x, cab.h + h / 2, z, 0.03, 0.06, h, 6);
  cyl(N, 'legSteel', -11, cab.h + 0.35, -1.2, 0.5, 0.7, 0.7, 16);
  push(N, 'hullPlate', new THREE.SphereGeometry(0.9, 18, 8, 0, Math.PI * 2, 0, 1.0), { pos: [-11, cab.h + 1.2, -1.2], rot: [0, 0.4, 2.3] });
  // The core: a cage of four posts and a cap. The plates and the light in it are parts of their own.
  const k = CORE.half;
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    vis(N, 'legSteel', x * k - (x > 0 ? 0.42 : 0), 0, z * k - (z > 0 ? 0.42 : 0), x * k + (x > 0 ? 0 : 0.42), CORE.h, z * k + (z > 0 ? 0 : 0.42), { bevel: 0.05 });
    pipeX(N, 'pipeDark', x > 0 ? k : -5.2, x > 0 ? 5.2 : -k, 0.18, z * 1.1, 0.16);
  }
  vis(N, 'hazardOrange', -k - 0.1, 0, -k - 0.1, k + 0.1, 0.22, k + 0.1, { bevel: 0.05 });
  vis(N, 'hullPlate', -k - 0.12, CORE.h - 0.3, -k - 0.12, k + 0.12, CORE.h + 0.12, k + 0.12, { bevel: 0.1, ...PLATE });
  cyl(N, 'legSteel', 0, CORE.h + 0.4, 0, 0.7, 1.2, 0.6, 20);
  // Crates and the winch.
  for (const d of DECK_SOLIDS) {
    if (d.kind === 'crate') {
      vis(N, 'trayPaint', d.minX, 0, d.minZ, d.maxX, d.h, d.maxZ, { bevel: 0.06 });
      vis(N, 'safetyYellow', d.minX - 0.01, d.h * 0.42, d.minZ - 0.01, d.maxX + 0.01, d.h * 0.58, d.maxZ + 0.01, NO_SHADOW);
      for (const z of [d.minZ + 0.2, d.maxZ - 0.2]) vis(N, 'legSteel', d.minX - 0.03, 0, z - 0.06, d.maxX + 0.03, d.h + 0.03, z + 0.06, NO_SHADOW);
    } else if (d.kind === 'winch') {
      pipeZ(N, 'pipeDark', d.minZ + 0.3, d.maxZ - 0.3, (d.minX + d.maxX) / 2, 0.62, 0.45, { seg: 16 });
      for (const z of [d.minZ, d.maxZ - 0.3]) vis(N, 'hazardOrange', d.minX, 0, z, d.maxX, d.h, z + 0.3, { bevel: 0.05 });
    }
  }
  // The belly: ribs, pipes and a red strip down the keel, for whoever stands under it.
  for (let x = -10.5; x <= 10.6; x += 3) vis(N, 'legSteel', x - 0.22, -4.95, -4.3, x + 0.22, -4.5, 4.3, { bevel: 0.05 });
  for (const z of [-2.6, -0.9, 0.9, 2.6]) pipeX(N, z * z < 1 ? 'hazardOrange' : 'pipeDark', -11, 11, -4.78, z, 0.17);
  vis(N, 'beaconRed', -9, -5.02, -0.16, 9, -4.96, 0.16, GHOST);
}

/** Parts of a leg, each along its own +x from joint to joint. */
const coxa = (b) => {
  b.cyl(N, 'legSteel', W.coxa / 2, 0, 0, 0.72, 0.9, W.coxa + 0.5, 16, { rot: [0, 0, Math.PI / 2] });
  b.cyl(N, 'hazardOrange', W.coxa, 0, 0, 1.0, 1.0, 1.7, 18, { rot: [Math.PI / 2, 0, 0] });
};
const femur = (b) => {
  const L = W.femur;
  for (const s of [-1, 1]) {
    b.vis(N, 'legSteel', 0.2, -0.62, s * 0.62 - 0.14, L - 0.2, 0.5, s * 0.62 + 0.14, { bevel: 0.05 });
    b.vis(N, 'hullPlate', 1.3, -0.3, s * 0.86 - 0.1, L - 1.5, 0.92, s * 0.86 + 0.1, { bevel: 0.06, ...PLATE });
    b.pipeX(N, 'chrome', 1.2, L - 1.6, -0.95, s * 0.34, 0.13, { seg: 10 });
    b.pipeX(N, 'pipeDark', 1.0, L * 0.55, -0.95, s * 0.34, 0.26, { seg: 12 });
  }
  b.vis(N, 'hullPlate', 0.9, 0.72, -0.86, L - 1.1, 1.06, 0.86, { bevel: 0.1, ...PLATE });
  for (const s of [-1, 1]) b.vis(N, 'edgeLight', 1.8, 0.3, s * 0.97 - 0.03, L - 2.0, 0.38, s * 0.97 + 0.03, GHOST);
  b.vis(N, 'safetyYellow', L * 0.62, 1.05, -0.8, L * 0.76, 1.075, 0.8, NO_SHADOW);
  for (let x = 1.6; x < L - 1; x += 1.5) b.vis(N, 'hullDark', x, -0.5, -0.5, x + 0.3, 0.4, 0.5, NO_SHADOW);
  b.cyl(N, 'legSteel', L, 0, 0, 1.18, 1.18, 1.5, 22, { rot: [Math.PI / 2, 0, 0] });
  b.cyl(N, 'hazardOrange', L, 0, 0, 0.72, 0.72, 2.1, 16, { rot: [Math.PI / 2, 0, 0] });
};
const tibia = (b) => {
  const L = W.tibia;
  const taper = (mat, x0, x1, h0, h1, d0, d1, y = 0) => {
    const g = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1);
    g.rotateY(Math.PI / 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = p.getY(i) + 0.5;
      p.setXYZ(i, x0 + (x1 - x0) * k, y - p.getX(i) * (h0 + (h1 - h0) * k), p.getZ(i) * (d0 + (d1 - d0) * k));
    }
    g.computeVertexNormals();
    b.push(N, mat, g, PLATE);
  };
  taper('hullDark', 0.4, L - 1.6, 1.5, 0.72, 1.1, 0.62);
  taper('hullPlate', 0.9, L * 0.44, 0.62, 0.42, 1.5, 1.05, 0.72); // the shin
  taper('hullPlate', L * 0.47, L * 0.8, 0.4, 0.26, 1.0, 0.8, 0.44);
  b.vis(N, 'hazardOrange', L * 0.445, -0.62, -0.5, L * 0.465, 0.66, 0.5, NO_SHADOW);
  b.vis(N, 'safetyYellow', L * 0.81, -0.46, -0.42, L * 0.87, 0.46, 0.42, NO_SHADOW);
  for (const s of [-1, 1]) {
    b.pipeX(N, 'pipeDark', 1.4, L * 0.4, -0.86, s * 0.32, 0.2, { seg: 10 });
    b.pipeX(N, 'chrome', L * 0.4, L * 0.7, -0.72, s * 0.28, 0.1, { seg: 8 });
  }
  b.pipeX(N, 'chrome', L - 1.9, L - 0.1, 0, 0, 0.3, { seg: 14 });
  for (const s of [-1, 1]) b.vis(N, 'edgeLight', L * 0.5, 0.2, s * 0.47 - 0.03, L * 0.78, 0.28, s * 0.47 + 0.03, GHOST);
  b.vis(N, 'coldTube', L * 0.3, -0.98, -0.18, L * 0.34, -0.92, 0.18, GHOST);
};
const foot = (b) => {
  b.cyl(N, 'hullDark', 0, 0.22, 0, 1.45, 1.75, 0.44, 20);
  b.cyl(N, 'legSteel', 0, 0.75, 0, 0.55, 1.2, 0.7, 18);
  b.push(N, 'hazardOrange', new THREE.SphereGeometry(0.58, 16, 10), { pos: [0, 1.2, 0] });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.push(N, 'hullPlate', new THREE.BoxGeometry(1.7, 0.42, 0.86), { pos: [Math.cos(a) * 1.35, 0.42, -Math.sin(a) * 1.35], rot: [0, a, -0.2], ...PLATE });
    b.push(N, 'legSteel', new THREE.ConeGeometry(0.3, 0.9, 6), { pos: [Math.cos(a) * 2.2, 0.2, -Math.sin(a) * 2.2], rot: [0, a, -Math.PI / 2 - 0.25] });
  }
};
const joint = (b) => {
  b.cyl(N, 'hullDark', 0, 0, 0, 0.98, 0.98, 1.5, 22, { rot: [0, 0, Math.PI / 2] });
  for (const s of [-1, 1]) b.cyl(N, 'legSteel', s * 0.86, 0, 0, 0.7, 0.8, 0.26, 18, { rot: [0, 0, (s * Math.PI) / 2] });
  const hub = HIPS[0].y - ACTUATORS[0].y;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    b.bar(N, 'legSteel', [Math.cos(a) * 1.36, hub + Math.sin(a) * 1.36, -0.84], [Math.cos(a) * 1.36, hub + Math.sin(a) * 1.36, 0.84], [0.2, 0.2]);
    for (const s of [-1, 1]) b.bar(N, 'legSteel', [Math.cos(a) * 0.8, hub + Math.sin(a) * 0.8, s * 0.79], [Math.cos(a) * 1.4, hub + Math.sin(a) * 1.4, s * 0.79], [0.16, 0.12]);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.vis(N, 'legSteel', -0.7, Math.sin(a) * 0.98 - 0.1, Math.cos(a) * 0.98 - 0.1, 0.7, Math.sin(a) * 0.98 + 0.1, Math.cos(a) * 0.98 + 0.1, NO_SHADOW);
  }
};
const jointLight = (b) => {
  for (const x of [-0.42, 0.42]) b.cyl(N, 'jointGlow', x, 0, 0, 1.08, 1.08, 0.4, 24, { rot: [0, 0, Math.PI / 2], ...GHOST });
  // And round the hub under it, which is what the people on the ground see of it.
  b.cyl(N, 'jointGlow', 0, HIPS[0].y - ACTUATORS[0].y, 0, 1.34, 1.34, 1.5, 28, { rot: [Math.PI / 2, 0, 0], ...GHOST });
};

export function createBulwarkModel({ kit, mats }) {
  const group = new THREE.Group();
  group.name = 'l7-bulwark';
  const body = new THREE.Group();
  group.add(body);
  const own = [];
  const part = (build, into = body) => {
    const b = createBuilder(kit, mats);
    build(b);
    own.push(...b.flush(into));
    return into;
  };
  part(hull);
  const sub = (build, x, y, z) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    body.add(g);
    return part(build, g);
  };
  const cannon = sub((b) => {
    b.push(N, 'hullPlate', new THREE.SphereGeometry(1.25, 20, 14), {});
    b.pipeX(N, 'legSteel', -3.6, -0.8, 0, 0, 0.55, { seg: 18 });
    b.pipeX(N, 'hazardOrange', -3.9, -3.3, 0, 0, 0.72, { seg: 18 });
    b.pipeX(N, 'pipeDark', -3.95, -3.88, 0, 0, 0.5, { seg: 18 });
    for (const z of [-0.62, 0.62]) b.pipeX(N, 'chrome', -3.0, -0.6, 0.42, z, 0.1);
  }, CANNON.x - 0.6, CANNON.y - 0.4, CANNON.z);
  const maw = sub((b) => b.cyl(N, 'jointGlow', 0, 0, 0, 0.46, 0.46, 0.05, 18, { rot: [0, 0, Math.PI / 2], ...GHOST }), 0, 0, 0);
  cannon.add(maw);
  maw.position.set(-3.98, 0, 0);
  const core = sub((b) => {
    b.cyl(N, 'coreGlow', 0, 0, 0, 0.95, 0.95, 2.5, 24, GHOST);
    for (const y of [-0.9, -0.3, 0.3, 0.9]) b.cyl(N, 'legSteel', 0, y, 0, 1.12, 1.12, 0.12, 24);
  }, 0, CORE.y, 0);
  // The kit lays its sheets on from the sides, which leaves steps in the threads: wind this one round the drum.
  core.traverse((o) => {
    if (o.material !== mats.coreGlow) return;
    const { position, uv } = o.geometry.attributes;
    const index = o.geometry.index;
    const turn = (i) => Math.atan2(position.getZ(i), position.getX(i)) / (Math.PI * 2);
    for (let t = 0; t < (index ? index.count : position.count); t += 3) {
      const tri = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
      const first = turn(tri[0]);
      for (const i of tri) {
        const u = turn(i);
        uv.setXY(i, 2 * (u - Math.round(u - first)), position.getY(i) / 2.5);
      }
    }
    uv.needsUpdate = true;
  });
  // Four plates over the core. They drop into the deck when the last joint goes.
  const shutters = sub((b) => {
    const k = CORE.half - 0.16;
    for (const s of [-1, 1]) {
      b.vis(N, 'hullPlate', s * k - 0.12, -1.25, -k + 0.3, s * k + 0.12, 1.15, k - 0.3, { bevel: 0.05, ...PLATE });
      b.vis(N, 'hullPlate', -k + 0.3, -1.25, s * k - 0.12, k - 0.3, 1.15, s * k + 0.12, { bevel: 0.05, ...PLATE });
      b.vis(N, 'safetyYellow', s * (k + 0.13) - 0.01, -0.15, -k + 0.3, s * (k + 0.13) + 0.01, 0.15, k - 0.3, NO_SHADOW);
      b.vis(N, 'safetyYellow', -k + 0.3, -0.15, s * (k + 0.13) - 0.01, k - 0.3, 0.15, s * (k + 0.13) + 0.01, NO_SHADOW);
    }
  }, 0, CORE.y, 0);
  const lamp = sub((b) => {
    b.vis(N, 'beaconRed', -0.34, -0.12, -0.1, 0.34, 0.12, 0.1, GHOST);
    b.cyl(N, 'pipeDark', 0, -0.2, 0, 0.12, 0.16, 0.18, 10);
  }, -10.2, 4.0, -2.3);

  // Beams from its headlamps and work lamps. They hang on the hull and go where it goes.
  const cones = [];
  for (const s of [-1, 1]) {
    for (const across of [[0, 1], [0.35, 1]]) cones.push({ top: [-15.3, -0.95, s * 4.1], bottom: [-36, -12.6, s * 6.4], width: 0.8, spread: 9, color: '#ffd8a4', gain: 0.15, across });
    for (const x of [-7.2, 2.4]) for (const across of [[1, 0], [0, 1]]) cones.push({ top: [x, -2.5, s * 7.2], bottom: [x, -13.2, s * 8.6], width: 0.6, spread: 7, color: '#b8d8ff', gain: 0.075, across });
  }
  const beams = createLightShafts(cones, N);
  beams.name = 'l7-bulwark-beams';
  beams.frustumCulled = false;
  beams.userData.skipAO = true;
  body.add(beams);

  const instanced = [];
  const legPart = (build) => {
    const meshes = prefab(kit, mats, build).map((p, i) => {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, 6);
      mesh.name = `l7-leg-${i}`;
      mesh.layers.mask = p.layer;
      mesh.castShadow = p.castShadow;
      mesh.receiveShadow = p.receiveShadow;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(mesh);
      instanced.push(mesh);
      return mesh;
    });
    return meshes;
  };
  const parts = { coxa: legPart(coxa), femur: legPart(femur), tibia: legPart(tibia), foot: legPart(foot), joint: legPart(joint), light: legPart(jointLight) };

  const _m = new THREE.Matrix4();
  const _x = new THREE.Vector3();
  const _y = new THREE.Vector3();
  const _z = new THREE.Vector3();
  const _a = new THREE.Vector3();
  const _v = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _one = new THREE.Vector3(1, 1, 1);
  const put = (meshes, i) => {
    for (const m of meshes) _m.toArray(m.instanceMatrix.array, i * 16);
  };
  /** Lays a part from a to b, its back up. */
  function along(meshes, i, a, b) {
    _x.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
    _z.crossVectors(_x, UP);
    if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1);
    _z.normalize();
    _y.crossVectors(_z, _x);
    _m.makeBasis(_x, _y, _z).setPosition(a.x, a.y, a.z);
    put(meshes, i);
  }
  const state = { open: 0, openTarget: 0, charge: 0, dead: false, time: 0, flash: new Float32Array(6), aim: new THREE.Vector3(), aiming: false };
  const local = new THREE.Vector3();

  function update(w, dt = 0) {
    state.time += dt;
    body.position.set(w.pos.x, w.pos.y, w.pos.z);
    // Deck space x runs to the stern: bow down is +x up.
    body.rotation.set(-w.roll, 0, w.pitch);
    body.updateMatrixWorld(true);
    for (const leg of w.legs) {
      const i = leg.index;
      _a.set(HIPS[i].x, HIPS[i].y, HIPS[i].z).applyMatrix4(body.matrixWorld);
      const dx = leg.foot.x - _a.x;
      const dz = leg.foot.z - _a.z;
      const d = Math.hypot(dx, dz) || 1;
      _v.set(_a.x + (dx / d) * W.coxa, _a.y, _a.z + (dz / d) * W.coxa);
      along(parts.coxa, i, _a, _v);
      along(parts.femur, i, _v, leg.knee);
      along(parts.tibia, i, leg.knee, { x: leg.foot.x, y: leg.foot.y + 1.2, z: leg.foot.z });
      _q.setFromAxisAngle(UP, leg.yaw + i);
      _m.compose(_v.set(leg.foot.x, leg.foot.y, leg.foot.z), _q, _one);
      put(parts.foot, i);
      const act = ACTUATORS[i];
      _m.makeRotationX(leg.alive ? 0 : act.z > 0 ? 0.4 : -0.4).setPosition(act.x, act.y - (leg.alive ? 0 : 0.35), act.z).premultiply(body.matrixWorld);
      put(parts.joint, i);
      const lit = leg.alive ? 1 + 0.12 * state.flash[i] : 0.0001;
      _m.compose(_v.set(act.x, act.y, act.z), _q.identity(), local.setScalar(lit)).premultiply(body.matrixWorld);
      put(parts.light, i);
      state.flash[i] = Math.max(0, state.flash[i] - dt * 7);
    }
    for (const m of instanced) m.instanceMatrix.needsUpdate = true;

    state.open += Math.sign(state.openTarget - state.open) * Math.min(Math.abs(state.openTarget - state.open), dt * 0.7);
    const k = state.open * state.open * (3 - 2 * state.open);
    shutters.position.y = CORE.y - 2.55 * k;
    core.rotation.y += dt * (0.4 + 2.6 * k);
    lamp.rotation.y += dt * 4.2;
    mats.coreGlow.emissiveIntensity = state.dead ? 0.2 : 1.6 + 1.2 * k + (0.4 + 0.8 * k) * Math.sin(state.time * (3 + 6 * k));
    mats.edgeLight.emissiveIntensity = state.dead ? 0.05 : 1.5;
    mats.jointGlow.emissiveIntensity = 0.85 + 0.25 * Math.sin(state.time * 5.2) + 5 * state.charge * state.charge;
    maw.scale.setScalar(state.charge > 0.02 ? 0.5 + 1.1 * state.charge : 0.0001);
    // The cannon looks where it is going to fire.
    if (state.aiming) body.worldToLocal(local.copy(state.aim)).sub(cannon.position);
    else local.set(-1, -0.34, 0);
    const yaw = Math.atan2(local.z, -local.x);
    const pitch = Math.atan2(local.y, Math.hypot(local.x, local.z));
    const follow = Math.min(1, dt * 5);
    cannon.rotation.order = 'YZX';
    cannon.rotation.y += (THREE.MathUtils.clamp(yaw, -1.25, 1.25) - cannon.rotation.y) * follow;
    cannon.rotation.z += (THREE.MathUtils.clamp(-pitch, -0.35, 1.25) - cannon.rotation.z) * follow;
    beams.material.uniforms.uTime.value = state.time;
  }

  return {
    group,
    beams,
    update,
    state,
    /** Where the cannon's mouth is, in the world. */
    muzzle: (out) => out.set(-4.0, 0, 0).applyMatrix4(cannon.matrixWorld),
    /** Deck space to the world, tilt and all. */
    toWorld: (out) => out.applyMatrix4(body.matrixWorld),
    aimAt(p) {
      state.aiming = Boolean(p);
      if (p) state.aim.copy(p);
    },
    setCharge: (k) => (state.charge = k),
    flashJoint: (i) => (state.flash[i] = 1),
    openCore(open, { immediate = false } = {}) {
      state.openTarget = open ? 1 : 0;
      if (immediate) state.open = state.openTarget;
    },
    setDead(dead) {
      state.dead = dead;
      beams.visible = !dead;
      lamp.visible = !dead;
    },
    dispose() {
      for (const m of own) m.geometry.dispose();
      for (const m of instanced) {
        m.geometry.dispose();
        m.dispose();
      }
      beams.geometry.dispose();
      beams.material.dispose();
    },
  };
}
