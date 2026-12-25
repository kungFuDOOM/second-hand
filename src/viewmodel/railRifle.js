/**
 * Halden R-6 rail rifle: a dockyard rivet driver that Recovery turned into a weapon. Modelled in code in
 * the SMG's own space (cm, +Z muzzle, +Y up, +X screen left), so the authored hands, magazine and bolt
 * clips fit it: the grip and foregrip sit where the hands already close, the power cell rides the SMG's
 * magazine node and the cocking lever its bolt node. The same parts, in level materials, lie in the case.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Bore height matches the SMG's; the sights share its sight line, so ADS needs no pose of its own. */
export const RAIL_MUZZLE = Object.freeze([0, 7.9, 64]);
export const RAIL_EJECT = Object.freeze([-2.8, 9.4, 12]);
export const RAIL_SIGHT_Y = 15.17;
/** Reload clips run slower than the SMG's: the cell is heavy. */
export const RAIL_RELOAD_SCALE = Object.freeze({ reload_tac: 0.8, reload_empty: 0.85 });
const CLIP_NODE = new THREE.Vector3(0, -5.31, 18.12); // rest position of the magazine node
const BOLT_NODE = new THREE.Vector3(0, 11.32, 31.89);
export const SHROUD_TRAVEL = 5.5; // cm the heat shroud slides forward to vent

/** World-size box UVs, so one small wear texture covers every part at the same scale. */
function boxUv(geo, scale = 0.075) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const [u, v] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getZ(i), p.getX(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u * scale;
    uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/**
 * Merged geometry per moving node and material: { body, shroud, cell, lever } each { material: geometry }.
 * Materials: steel, paint, rail, grip, coil (the glow).
 */
export function buildRailRifleGeometry() {
  const parts = {};
  let node = 'body';
  const put = (mat, geo) => ((parts[node] ??= {})[mat] ??= []).push(geo.index ? geo.toNonIndexed() : geo);
  const place = (geo, x, y, z, rot) => {
    if (rot) geo.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
    return geo.translate(x, y, z);
  };
  const box = (mat, x0, y0, z0, x1, y1, z1, { bevel = 0.25, rot = null } = {}) => {
    const [w, h, d] = [x1 - x0, y1 - y0, z1 - z0];
    const r = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3);
    put(mat, place(r > 0.05 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, rot));
  };
  /** A cylinder along Z. */
  const rod = (mat, x, y, z0, z1, r, seg = 18, r1 = r) => put(mat, place(new THREE.CylinderGeometry(r1, r, z1 - z0, seg), x, y, (z0 + z1) / 2, [Math.PI / 2, 0, 0]));
  /** A cylinder along X. */
  const pin = (mat, x0, x1, y, z, r, seg = 12) => put(mat, place(new THREE.CylinderGeometry(r, r, x1 - x0, seg), (x0 + x1) / 2, y, z, [0, 0, Math.PI / 2]));

  // Receiver: a painted casting on a steel frame.
  box('steel', -2.3, 3.0, -7, 2.3, 6.2, 22, { bevel: 0.4 });
  box('paint', -2.7, 5.8, -5.5, 2.7, 10.4, 19.5, { bevel: 0.7 });
  box('steel', -2.45, 9.9, -4.5, 2.45, 11.0, 18.5, { bevel: 0.3 });
  for (const z of [-3.8, 4.4, 12.6, 18]) for (const s of [-1, 1]) pin('steel', s * 2.7 - 0.22, s * 2.7 + 0.22, 7.1, z, 0.42);
  box('steel', -2.86, 7.6, 4.8, -2.6, 9.8, 13.8, { bevel: 0.08 }); // vent plate, right side
  for (let i = 0; i < 5; i++) box('grip', -2.95, 7.9, 5.4 + i * 1.7, -2.8, 9.5, 6.2 + i * 1.7, { bevel: 0 });
  // Capacitor bank down the left side, where the player sees it charge.
  for (let i = 0; i < 3; i++) {
    const y = 5.5 + i * 1.95;
    rod('steel', 3.35, y, 2.6, 16.4, 0.86);
    for (const z of [3.2, 15.2]) rod('rail', 3.35, y, z, z + 0.7, 0.98);
    for (const z of [6.2, 9.2, 12.2]) rod('coil', 3.35, y, z, z + 0.55, 0.93);
  }
  box('steel', 2.4, 3.9, 1.6, 4.3, 10.5, 2.7, { bevel: 0.3 });
  box('steel', 2.4, 3.9, 16.3, 4.3, 10.5, 17.4, { bevel: 0.3 });
  // Trigger group and grip.
  box('steel', -0.45, -0.7, 2.4, 0.45, 0.0, 9.0, { bevel: 0.2 });
  box('steel', -0.45, -0.4, 8.4, 0.45, 3.4, 9.1, { bevel: 0.2 });
  box('steel', -0.3, 0.6, 5.0, 0.3, 3.4, 5.8, { bevel: 0.15, rot: [0.18, 0, 0] });
  box('grip', -1.55, -8.6, -4.6, 1.55, 3.6, -0.2, { bevel: 1.0, rot: [0.2, 0, 0] });
  for (let i = 0; i < 4; i++) box('steel', -1.62, -5.6 + i * 1.7, -5.0 + i * 0.32, 1.62, -5.3 + i * 1.7, -0.4 + i * 0.32, { bevel: 0.08 });
  // Skeleton stock: two rods, a recoil buffer and a rubber butt.
  rod('steel', 0, 8.3, -30, -6, 0.95);
  rod('rail', 0, 8.3, -14, -8, 1.3);
  box('steel', -0.7, 2.6, -29.5, 0.7, 4.0, -6, { bevel: 0.3, rot: [-0.05, 0, 0] });
  box('grip', -1.7, 0.4, -33.6, 1.7, 10.6, -29.6, { bevel: 0.9 });
  box('paint', -1.2, 9.2, -26, 1.2, 10.5, -11, { bevel: 0.5 }); // cheek rest
  // Magazine well.
  box('steel', -2.5, -1.8, 12.6, 2.5, 3.4, 23.4, { bevel: 0.4 });
  // Fore end and foregrip, under the authored left hand.
  box('steel', -2.1, 2.0, 21, 2.1, 5.4, 41, { bevel: 0.5 });
  box('grip', -1.35, -8.6, 28.0, 1.35, 2.4, 32.2, { bevel: 1.0, rot: [-0.06, 0, 0] });
  // The rails: two copper bars with the bore between them, held apart by ceramic yokes.
  box('rail', -0.95, 8.95, 19, 0.95, 10.35, 62, { bevel: 0.15 });
  box('rail', -0.95, 5.45, 19, 0.95, 6.85, 62, { bevel: 0.15 });
  box('coil', -0.28, 7.72, 20, 0.28, 8.08, 60.5, { bevel: 0 });
  for (let i = 0; i < 6; i++) {
    const z = 24 + i * 6.4;
    box(i % 2 ? 'steel' : 'grip', -1.95, 4.7, z, 1.95, 11.1, z + 1.5, { bevel: 0.35 });
  }
  // Muzzle: a slotted steel collar.
  box('steel', -2.2, 4.4, 59.4, 2.2, 6.4, 64, { bevel: 0.4 });
  box('steel', -2.2, 9.4, 59.4, 2.2, 11.4, 64, { bevel: 0.4 });
  for (const s of [-1, 1]) box('steel', s * 1.75 - 0.42, 4.6, 59.8, s * 1.75 + 0.42, 11.2, 63.6, { bevel: 0.2 });
  // Sights on a raised spine: rear notch and front post on the SMG's sight line.
  box('steel', -0.55, 10.9, -3.4, 0.55, 12.0, 36.4, { bevel: 0.2 });
  box('steel', -1.7, 11.8, -3.0, 1.7, 13.9, -1.0, { bevel: 0.3 });
  for (const s of [-1, 1]) box('steel', s * 1.15 - 0.5, 13.6, -2.8, s * 1.15 + 0.5, 15.45, -1.4, { bevel: 0.18 });
  box('steel', -0.8, 11.0, 33.4, 0.8, 12.6, 36.2, { bevel: 0.25 });
  box('steel', -0.16, 12.4, 34.2, 0.16, RAIL_SIGHT_Y, 34.8, { bevel: 0 });
  for (const s of [-1, 1]) box('steel', s * 1.2 - 0.16, 12.2, 34.0, s * 1.2 + 0.16, 15.0, 35.0, { bevel: 0.05 });

  // Heat shroud over the rails: slides forward to vent.
  node = 'shroud';
  for (const s of [-1, 1]) {
    box('paint', s * 2.35 - 0.3, 5.6, 23, s * 2.35 + 0.3, 10.4, 44, { bevel: 0.2 });
    for (let i = 0; i < 5; i++) box('grip', s * 2.68 - 0.06, 6.5, 24.6 + i * 3.9, s * 2.68 + 0.06, 9.5, 27.0 + i * 3.9, { bevel: 0 });
  }
  box('paint', -2.6, 10.9, 37.2, 2.6, 11.5, 44, { bevel: 0.2 });

  // Power cell, in the magazine node's frame.
  node = 'cell';
  box('steel', -1.95, -9.4, -4.4, 1.95, 7.6, 4.4, { bevel: 0.6 });
  box('paint', -2.15, -10.4, -4.7, 2.15, -7.4, 4.7, { bevel: 0.6 });
  for (const y of [-5.2, -2.4, 0.4]) box('coil', 1.9, y, -2.6, 2.06, y + 1.2, 2.6, { bevel: 0 });
  box('rail', -1.1, 7.4, -3.2, 1.1, 8.3, 3.2, { bevel: 0.15 });

  // Cocking lever, in the bolt node's frame: it clears the capacitors on the left.
  node = 'lever';
  box('steel', -0.7, -0.6, -6, 0.7, 0.5, 2, { bevel: 0.2 });
  pin('steel', 0, 4.6, 0, 0, 0.42);
  pin('grip', 3.0, 5.4, 0, 0, 0.78, 14);

  const out = {};
  for (const [name, mats] of Object.entries(parts)) {
    out[name] = {};
    for (const [mat, list] of Object.entries(mats)) {
      out[name][mat] = boxUv(mergeGeometries(list, false));
      for (const g of list) g.dispose();
    }
  }
  return out;
}

/** Scratches, grime and edge polish in one tile: roughness in G, a height the normal map is cut from. */
function wearTextures() {
  const N = 256;
  let seed = 97;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const h = new Float32Array(N * N).fill(0.5);
  const add = (x, y, v) => (h[((y + N) % N) * N + ((x + N) % N)] += v);
  for (let i = 0; i < N * N; i++) h[i] += (rand() - 0.5) * 0.16;
  for (let i = 0; i < 90; i++) {
    // Mostly along the gun, like anything dragged in and out of a crate.
    const [x, y, len, depth] = [rand() * N, rand() * N, 12 + rand() * 70, 0.12 + rand() * 0.4];
    const slope = (rand() - 0.5) * 0.5;
    for (let k = 0; k < len; k++) add(Math.floor(x + k), Math.floor(y + k * slope), -depth * Math.sin((k / len) * Math.PI));
  }
  for (let i = 0; i < 26; i++) {
    const [x, y, r, v] = [rand() * N, rand() * N, 4 + rand() * 18, (rand() - 0.4) * 0.3];
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (a * a + b * b < r * r) add(Math.floor(x + a), Math.floor(y + b), v * (1 - Math.hypot(a, b) / r));
  }
  const rough = new Uint8Array(N * N * 4);
  const normal = new Uint8Array(N * N * 4);
  const albedo = new Uint8Array(N * N * 4);
  const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      const v = at(x, y);
      rough.set([255, byte(0.62 + (v - 0.5) * 0.7), 255, 255], i);
      const dx = (at(x - 1, y) - at(x + 1, y)) * 0.9;
      const dy = (at(x, y - 1) - at(x, y + 1)) * 0.9;
      const l = Math.hypot(dx, dy, 1);
      normal.set([byte(dx / l / 2 + 0.5), byte(dy / l / 2 + 0.5), byte(1 / l / 2 + 0.5), 255], i);
      const c = byte(0.86 + (v - 0.5) * 0.4);
      albedo.set([c, c, byte(0.84 + (v - 0.5) * 0.4), 255], i);
    }
  }
  return [albedo, rough, normal].map((data, i) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    if (i === 0) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  });
}

/** The rifle in Holt's hands. Hangs its pieces on the SMG's own animated nodes. */
export function createRailRifle({ baseNode, clipNode, boltNode }) {
  const geometry = buildRailRifleGeometry();
  const [map, roughnessMap, normalMap] = wearTextures();
  const surface = (color, roughness, metalness, normal = 0.5) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, map, roughnessMap, normalMap, normalScale: new THREE.Vector2(normal, normal) });
  const materials = {
    steel: surface('#50565c', 0.62, 0.86),
    paint: surface('#a3702a', 0.88, 0.3, 0.7), // dockyard ochre
    rail: surface('#c0764a', 0.5, 0.95, 0.35),
    grip: surface('#1d1f21', 1.0, 0.05, 0.8),
    coil: new THREE.MeshStandardMaterial({ color: '#2a1608', emissive: '#ffa23c', emissiveIntensity: 0.6, roughness: 0.4 }),
  };
  const groups = {};
  const homes = { body: baseNode, shroud: baseNode, cell: clipNode, lever: boltNode };
  for (const [name, mats] of Object.entries(geometry)) {
    const g = new THREE.Group();
    g.name = `vm-rail-${name}`;
    for (const [mat, geo] of Object.entries(mats)) {
      const mesh = new THREE.Mesh(geo, materials[mat]);
      mesh.name = `vm-rail-${name}-${mat}`;
      mesh.frustumCulled = false;
      g.add(mesh);
    }
    g.visible = false;
    homes[name]?.add(g);
    groups[name] = g;
  }

  let charge = 0;
  let heat = 0;
  let vent = 0;
  return {
    groups,
    materials,
    setVisible(visible) {
      for (const g of Object.values(groups)) g.visible = visible;
    },
    setCharge(k) {
      charge = k;
    },
    /** One rail gone: the coils flare and the shroud jumps. */
    fire() {
      heat = Math.min(1.4, heat + 0.55);
      vent = Math.max(vent, 0.35);
    },
    /** `reloadTime` is the clip time of a running reload, or null. */
    update(dt, reloadTime = null) {
      heat = Math.max(0, heat - dt * 1.5);
      const open = reloadTime !== null && reloadTime > 0.25 && reloadTime < 1.2;
      vent += ((open ? 1 : 0) - vent) * Math.min(1, dt * (open ? 9 : 13));
      groups.shroud.position.z = vent * SHROUD_TRAVEL;
      // With the cell out the coils are dead; a fresh one brings them back up.
      const powered = open && reloadTime > 0.5 && reloadTime < 1.07 ? 0.04 : 1;
      materials.coil.emissiveIntensity = powered * (0.6 + charge * charge * 4.6 + heat * 2.6);
    },
    reset() {
      charge = heat = vent = 0;
      groups.shroud.position.z = 0;
    },
    getState: () => ({ charge, heat, vent }),
    dispose() {
      for (const mats of Object.values(geometry)) for (const g of Object.values(mats)) g.dispose();
      for (const m of Object.values(materials)) m.dispose();
      for (const t of [map, roughnessMap, normalMap]) t.dispose();
    },
  };
}

/** The whole rifle as still meshes in metres, muzzle down +Z, for the case it is found in. */
export function createRailRifleProp(materials) {
  const group = new THREE.Group();
  const geometry = buildRailRifleGeometry();
  const offsets = { cell: CLIP_NODE, lever: BOLT_NODE };
  for (const [name, mats] of Object.entries(geometry)) {
    for (const [mat, geo] of Object.entries(mats)) {
      const mesh = new THREE.Mesh(geo, materials[mat]);
      if (offsets[name]) mesh.position.copy(offsets[name]);
      if (name === 'cell') mesh.rotation.x = -0.22;
      mesh.castShadow = mat !== 'coil';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  group.scale.setScalar(0.01);
  return {
    group,
    dispose() {
      for (const mats of Object.values(geometry)) for (const g of Object.values(mats)) g.dispose();
    },
  };
}
