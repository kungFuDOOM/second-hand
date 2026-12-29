/**
 * The ASF interceptor of 2650: a closed armoured wedge with a ram for a nose, a slit for a windscreen and a light bar.
 * One geometry set and one program for all of them; each car owns its material values (soot, lamps). Nose at -Z.
 */
import * as THREE from 'three';
import { createGunPart } from '../viewmodel/gunBuilder.js';
import { LAYER_NOW } from '../world/layers.js';
import { acrossX, bakeHull, bakeLamps, createDeckGlow, createHullMaterial, createLampMaterial, createTubes, shadeFor, wheelPart } from './vehicleKit.js';

const R = 0.43;
const AXLE = 1.42;
const TRACK = 0.84;
const LAMP_COLORS = { head: '#dcecff', tail: '#ff2a18', brake: '#4f8dff', alarm: '#ff2010' };

function hullParts() {
  const p = createGunPart();
  const t = createTubes();
  const e = 1.45;
  p.slab('dark', [[-212, 54], [-196, 32], [170, 32], [222, 46], [222, 62], [-212, 70]], 52, { c: 4, edge: 1.3 });
  // The wedge: one line from the ram to the tail, cut off square behind.
  p.slab('navy', [[-222, 62], [-226, 96], [-204, 112], [-120, 128], [-70, 134], [-6, 132], [78, 98], [196, 74], [226, 60], [222, 48], [150, 52], [-150, 52]], 56, { c: 7, edge: e });
  p.slab('navy', [[-116, 124], [-104, 144], [-34, 146], [22, 124], [30, 112], [-116, 112]], 47, { c: 6, edge: e });
  // Glass: a slit in front, one down each side.
  p.slab('glass', [[-30, 141.6], [-18, 142], [24, 125], [16, 121]], 40, { c: 1 });
  for (const s of [-1, 1]) {
    p.slab('glass', [[-98, 128], [-92, 139], [-36, 140], [-8, 129], [-10, 126]], 0.8, { c: 0.3, x: s * 47.2 });
    p.box('dark', [s * 47.4, 133, -64], [2.4, 14, 5], { c: 0.6 });
    // Haunches over the wheels, cut in facets.
    p.slab('navy', [[84, 74], [96, 94], [116, 101], [168, 97], [196, 84], [206, 66], [198, 66], [186, 80], [164, 90], [120, 93], [104, 87], [92, 72]], 21, { c: 2, x: s * 85, edge: e });
    p.slab('navy', [[-206, 74], [-200, 98], [-176, 110], [-118, 110], [-94, 99], [-84, 72], [-92, 72], [-102, 92], [-122, 101], [-170, 101], [-190, 91], [-197, 74]], 22, { c: 2, x: s * 86, edge: e });
    p.slab('navy', [[-88, 40], [-88, 98], [-60, 112], [40, 100], [90, 84], [92, 40]], 13, { c: 3, x: s * 72, edge: e });
    // The white flash of the force, and a red line under it.
    p.slab('bone', [[-80, 84], [-66, 100], [34, 90], [72, 78]], 0.7, { c: 0.2, x: s * 85.4 });
    p.slab('orange', [[-80, 79], [-79, 81], [74, 75.4], [76, 73.6]], 0.7, { c: 0.2, x: s * 85.4 });
    p.box('dark', [s * 85.4, 58, 0], [1.8, 16, 120], { c: 0.6 });
    p.box('steel', [s * 85.8, 96, -44], [2, 3, 12], { c: 0.6 });
    p.box('dark', [s * 82, 40, 0], [16, 8, 150], { c: 2 });
    p.box('dark', [s * 40, 78, -223], [34, 16, 6], { c: 1.6 });
    p.lathe('copper', [s * 16, 62], [[-232, 6.6], [-233, 8], [-216, 8]], { seg: 16 });
    p.lathe('dark', [s * 16, 62], [[-216, 5], [-232, 6.6]], { seg: 16 });
    p.box('dark', [s * 38, 66, 210], [26, 9, 20], { c: 2 });
    for (let i = 0; i < 4; i++) p.box('dark', [s * 30, 91.4 - i * 3.6, 100 + i * 16], [26, 3, 6], { c: 0.8, pitch: 0.2 });
    // A fin on each rear corner.
    p.slab('navy', [[-226, 98], [-232, 128], [-216, 128], [-176, 108], [-176, 98]], 3, { c: 1, x: s * 62, edge: e });
  }
  p.box('bone', [0, 100.6, 72], [16, 1.2, 60], { c: 0.3, pitch: 0.24 });
  // The ram: a steel plough on two horns.
  p.slab('steel', [[206, 36], [240, 40], [248, 58], [236, 72], [214, 72]], 74, { c: 4, edge: e });
  p.slab('stripe', [[243, 47], [248.6, 58], [241, 68], [238, 66], [244, 57], [240, 48]], 30, { c: 0.6 });
  for (const s of [-1, 1]) p.box('dark', [s * 52, 55, 210], [12, 16, 40], { c: 2 });
  // Rear deck louvres, light bar, a stubby gun in the roof, aerials.
  for (let i = 0; i < 7; i++) p.box('dark', [0, 125 - i * 2, -128 - i * 11.5], [76, 3, 7], { c: 0.8, pitch: -0.2 });
  p.box('dark', [0, 149, -52], [78, 6, 17], { c: 2 });
  p.box('dark', [0, 153, -14], [18, 11, 28], { c: 3, pitch: 0.1 });
  p.lathe('steel', [0, 154], [[-4, 3], [34, 2.4], [34, 3.4], [42, 3.4], [42, 1.6]], { seg: 14 });
  p.box('steel', [0, 50, -220], [112, 14, 8], { c: 2 });
  t.bar('dark', [38, 128, -110], [42, 214, -132], 0.8, 6);
  t.bar('dark', [-38, 128, -110], [-40, 182, -124], 0.8, 6);
  for (const s of [-1, 1]) for (const z of [-142, 142]) t.bar('steel', [s * 46, 48, z], [s * 74, 43, z], 4);
  return [p, t];
}

function lampParts() {
  const p = createGunPart();
  for (const s of [-1, 1]) {
    p.box('head', [s * 38, 66, 220.6], [22, 3.4, 1.6], { c: 0.5 });
    p.box('tail', [s * 40, 80, -226.6], [30, 3, 1.4], { c: 0.5 });
    p.box(s < 0 ? 'brake' : 'alarm', [s * 20, 149.6, -52], [34, 5.4, 18.4], { c: 1.2 }); // the light bar: blue and red
    p.box('alarm', [s * 66, 56, 247], [10, 5, 3], { c: 0.6 });
  }
  return p;
}

let shared = null;
function lease() {
  if (!shared) {
    const hull = bakeHull(...hullParts());
    const lamps = bakeLamps(lampParts(), LAMP_COLORS);
    const wheel = acrossX(bakeHull(wheelPart(createGunPart(), { r: 43, w: 32, rim: 'dark', hub: 'steel', lugs: 16 })));
    shared = { hull, lamps, wheel, users: 0 };
  }
  shared.users += 1;
  return shared;
}
function giveBack() {
  if (!shared || --shared.users > 0) return;
  shared.hull.dispose();
  shared.lamps.dispose();
  shared.wheel.dispose();
  shared = null;
}

export function createInterceptorModel({ quality = null, settings = null } = {}) {
  const parts = lease();
  const group = new THREE.Group();
  group.name = 'interceptor';
  const body = new THREE.Group();
  group.add(body);
  const hull = createHullMaterial();
  const lamps = createLampMaterial();
  const add = (geometry, material, name) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `interceptor-${name}`;
    body.add(mesh);
    return mesh;
  };
  const shell = add(parts.hull, hull.material, 'hull');
  shell.castShadow = shell.receiveShadow = true;
  add(parts.lamps, lamps.material, 'lamps');
  const wheels = new THREE.InstancedMesh(parts.wheel, hull.material, 4);
  wheels.name = 'interceptor-wheels';
  wheels.castShadow = wheels.receiveShadow = true;
  wheels.frustumCulled = false;
  wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  body.add(wheels);
  const glow = createDeckGlow({ halfWidth: 1.02, halfLength: 2.35, lampX: 0.38, lampY: 0.66, lampZ: -2.2, color: '#cfe4ff' });
  group.add(glow.mesh);

  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _p = new THREE.Vector3();
  const _one = new THREE.Vector3(1, 1, 1);
  const _e = new THREE.Euler(0, 0, 0, 'YXZ');
  let spin = 0;
  let steer = 0;
  let time = Math.random() * 7;
  let wrecked = false;

  function turnWheels() {
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? TRACK : -TRACK;
      const z = i < 2 ? -AXLE : AXLE;
      // A wreck has its wheels knocked out of true.
      _q.setFromEuler(_e.set(-spin, (i < 2 ? -steer * 0.4 : 0) + (wrecked ? (i - 1.4) * 0.35 : 0), wrecked ? (i % 2 ? 0.3 : -0.42) : 0));
      wheels.setMatrixAt(i, _m.compose(_p.set(x, R + (wrecked && i === 1 ? 0.16 : 0), z), _q, _one));
    }
    wheels.instanceMatrix.needsUpdate = true;
  }

  function update(dt, { speed = 0, steer: to = 0, telegraph = 0, damage = 0 } = {}) {
    time += dt;
    spin = (spin + (speed / R) * dt) % (Math.PI * 200);
    steer += (to - steer) * (dt > 0 ? 1 - Math.exp(-10 * dt) : 1);
    const pace = Math.min(1, Math.abs(speed) / 26);
    body.rotation.z = steer * pace * 0.07;
    body.rotation.x = Math.sin(time * 9.1) * 0.004 * pace - telegraph * 0.02;
    body.position.y = Math.sin(time * 13.7) * 0.008 * pace;
    turnWheels();
    hull.wear.y = damage;
    if (wrecked) {
      lamps.levels.set(0, 0, 0, 0);
      glow.uniforms.uBeam.value = 0;
      glow.uniforms.uShade.value = 0;
      return;
    }
    // Blue and red take turns on the bar; before an attack everything flares at once. Slow and dim with less flashing.
    const calm = Boolean(settings?.state?.reducedFlash);
    const beat = calm ? 0.5 : Math.sin(time * 9) > 0 ? 1 : 0;
    const flare = telegraph * (calm ? 0.5 : 0.75 + 0.25 * Math.sin(time * 44));
    lamps.levels.set(4.2 + flare * 11, 1.5, 0.4 + beat * 4 + flare * 3, 0.4 + (1 - beat) * 3.6 + flare * 9);
    glow.uniforms.uBeam.value = 0.8 + flare * 1.5;
  }

  function setQuality(tier = quality ?? settings?.quality) {
    glow.uniforms.uShade.value = shadeFor(tier);
  }
  setQuality();
  group.traverse((o) => o.layers.set(LAYER_NOW));
  update(0);

  return {
    group,
    update,
    setQuality,
    setWreck(on) {
      wrecked = Boolean(on);
      hull.wear.x = wrecked ? 0.82 : 0;
      hull.wear.y = wrecked ? 1 : 0;
      glow.mesh.visible = !wrecked;
      if (!wrecked) setQuality();
      update(0, { damage: wrecked ? 1 : 0 });
    },
    dispose() {
      group.removeFromParent();
      wheels.dispose();
      hull.dispose();
      lamps.material.dispose();
      glow.dispose();
      giveBack();
    },
  };
}
