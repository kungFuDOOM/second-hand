/**
 * The tether on Colonel Garrick's left wrist: a bulky forearm frame cut down from the first Escapement, a cable, one cheap
 * dial and a number painted by hand. It takes the place of the Escapement while a level asks for it
 * (viewmodel.setWristDevice('tether')). The frame is on the `L_wrist_03` bone; `tick` turns the needle.
 */
import * as THREE from 'three';
import { createGunPart, createWearTextures } from './gunBuilder.js';

/** Seated like the Escapement: the same roll about the forearm, its face to the player, the hand at -Z of the bone. */
const MOUNT = Object.freeze({ roll: (42 * Math.PI) / 180, z: 4.02, scale: 1.34 });
const SWEEP = 2.3; // radians of needle from full to empty
const DIAL = Object.freeze([0, 5.05, 1.2]); // the middle of its face, in the rig's own cm

function paintedNumber() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  g.font = '700 58px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#e9dfc4';
  g.translate(64, 34);
  g.rotate(-0.05);
  g.fillText('No 3', 0, 0);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 26; i++) g.fillRect(((i * 37) % 124) - 62, ((i * 23) % 60) - 30, 2 + (i % 5), 1.5);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shape() {
  const p = createGunPart();
  const needle = createGunPart();
  // Two side rails along the forearm, three hoops, a plate on top. +Y stands off the back of the wrist, +Z to the hand.
  for (const s of [-1, 1]) {
    p.slab('steel', [[-9.4, 1.0], [-9.0, 2.2], [4.4, 2.2], [5.0, 1.4], [4.6, 0.2], [-8.8, 0.2]], 0.38, { c: 0.14, x: s * 3.9 });
    for (const z of [-7.8, -2.6, 2.8]) p.box('trim', [s * 4.34, 1.2, z], [0.34, 0.7, 0.7], { c: 0.2 });
  }
  for (const z of [-7.8, -2.6, 2.8]) {
    p.box('red', [0, 3.25, z], [7.0, 0.7, 1.4], { c: 0.22 });
    for (const s of [-1, 1]) {
      p.box('red', [s * 3.75, 2.55, z], [0.85, 1.7, 1.4], { c: 0.22, roll: s * 0.42 });
      p.box('strap', [s * 3.65, -1.2, z], [0.4, 3.2, 1.3], { c: 0.12, roll: s * -0.16 });
    }
    p.box('strap', [0, -2.9, z], [6.8, 0.4, 1.3], { c: 0.12 });
  }
  p.slab('steel', [[-6.9, 3.4], [-6.6, 4.3], [3.6, 4.3], [4.2, 3.4]], 2.5, { c: 0.25 });
  // The dial: a bought gauge in a cut pipe, four screws, none of them alike.
  p.box('dark', [0, 4.5, DIAL[2]], [4.3, 0.5, 4.3], { c: 0.2 });
  for (const [x, z, m] of [[-1.8, -0.6, 'trim'], [1.8, -0.6, 'brass'], [-1.8, 3.0, 'brass'], [1.8, 3.0, 'trim']]) p.box(m, [x, 4.85, z], [0.5, 0.3, 0.5], { c: 0.12 });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    p.box('brass', [Math.sin(a) * 1.72, 4.95, DIAL[2] + Math.cos(a) * 1.72], [0.5, 0.75, 0.5], { c: 0.12 });
  }
  for (let i = 0; i <= 8; i++) {
    const a = -SWEEP / 2 + (i / 8) * SWEEP;
    p.box(i < 3 ? 'red' : 'dark', [Math.sin(a) * 1.15, 4.94, DIAL[2] + Math.cos(a) * 1.15], [0.11, 0.04, 0.11], { c: 0.01 });
  }
  p.box('face', [0, 4.84, DIAL[2]], [2.9, 0.16, 2.9], { c: 0.05 });
  // What is left of the Escapement inside it, and the coil pack the company bolted on.
  p.box('ceramic', [-0.5, 4.5, -4.1], [3.4, 1.0, 3.6], { c: 0.35 });
  p.lathe('brass', [2.1, 4.9], [[-6.2, 0], [-6.2, 0.62], [-5.8, 0.74, 1.3], [-2.4, 0.74], [-2.0, 0.62], [-2.0, 0]], { flutes: 8, fluteDepth: 0.14, fluteSpan: [-5.9, -2.3] });
  p.box('lamp', [-1.7, 5.12, -3.0], [0.55, 0.3, 0.55], { c: 0.1 });
  needle.box('red', [0, 0, 0.5], [0.13, 0.07, 1.35], { c: 0.02 });
  needle.box('dark', [0, 0.02, 0], [0.36, 0.14, 0.36], { c: 0.08 });
  return { p, needle };
}

export function createTetherRig() {
  const group = new THREE.Group();
  group.name = 'tether-rig';
  group.visible = false;
  let made = null;
  let warn = 0;
  let clock = 0;

  /** Built the first time a level asks for it: Levels 1 to 7 never pay for it. */
  function make() {
    if (made) return;
    const wear = createWearTextures(128);
    const surface = (color, roughness, metalness, emissive = '#000000') =>
      new THREE.MeshStandardMaterial({
        color, roughness, metalness, vertexColors: true, emissive, emissiveIntensity: 1, envMapIntensity: 1.1,
        map: wear.map, normalMap: wear.normal, roughnessMap: wear.orm, metalnessMap: wear.orm, normalScale: new THREE.Vector2(0.5, 0.5),
      });
    const materials = {
      steel: surface('#565d64', 0.6, 0.9), trim: surface('#989ea4', 0.45, 1), red: surface('#7e2718', 0.72, 0.15), dark: surface('#17191b', 0.85, 0.2),
      brass: surface('#b08844', 0.42, 1), strap: surface('#2c2a24', 1, 0), face: surface('#d9cfb2', 0.9, 0), ceramic: surface('#8d918c', 0.7, 0.05), lamp: surface('#3a1206', 0.5, 0, '#ff5a1c'),
    };
    const { p, needle } = shape();
    const frame = p.build('tether-frame', materials);
    const hand = needle.build('tether-needle', materials);
    hand.position.set(DIAL[0], DIAL[1], DIAL[2]);
    const curve = new THREE.CatmullRomCurve3([[2.1, 4.9, -2.1], [3.6, 5.4, -0.8], [4.9, 4.2, 0.6], [5.1, 2.4, -2.4], [4.9, 1.6, -6.6], [4.2, 1.8, -10.4], [3.2, 0.8, -13.2]].map((v) => new THREE.Vector3(...v)));
    const tube = new THREE.TubeGeometry(curve, 48, 0.42, 8, false);
    tube.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tube.attributes.position.count * 3).fill(1), 3));
    const cable = new THREE.Mesh(tube, materials.strap);
    const number = paintedNumber();
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 1.5).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(-0.5, 5.03, -4.1),
      new THREE.MeshStandardMaterial({ map: number, transparent: true, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    const seat = new THREE.Group();
    seat.name = 'tether-seat';
    seat.rotation.set(0, Math.PI, -MOUNT.roll, 'YXZ');
    seat.position.z = MOUNT.z;
    seat.scale.setScalar(MOUNT.scale);
    seat.add(frame, hand, cable, label);
    group.add(seat);
    group.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.layers.mask = group.parent ? group.parent.layers.mask : o.layers.mask;
    });
    made = { wear, materials, hand, number, label };
  }

  /** The Escapement shares the wrist and gives it up while this is on. */
  function hideEscapement(hidden) {
    for (const o of group.parent?.children ?? []) if (o !== group && /esc/i.test(o.name)) o.visible = !hidden;
  }

  const api = {
    group,
    setVisible(on) {
      if (on) make();
      group.visible = Boolean(on);
      hideEscapement(group.visible);
    },
    /** `left` 1 to 0: how much of the crossing is still there. `state` 'warn' makes the lamp blink. */
    tick(dt, { left = 1, state = 'idle' } = {}) {
      if (!made || !group.visible) return;
      clock += dt;
      const target = SWEEP / 2 - (1 - left) * SWEEP;
      made.hand.rotation.y += (target - made.hand.rotation.y) * (1 - Math.exp(-14 * dt));
      warn = state === 'warn' ? 1 : 0;
      made.materials.lamp.emissiveIntensity = state === 'idle' ? 0.5 : warn ? 1.2 + 3.2 * (Math.sin(clock * 22) > 0 ? 1 : 0) : 2;
    },
    dispose() {
      hideEscapement(false);
      group.removeFromParent();
      if (!made) return;
      group.traverse((o) => o.geometry?.dispose());
      for (const t of Object.values(made.wear)) t.dispose();
      for (const m of Object.values(made.materials)) m.dispose();
      made.label.material.dispose();
      made.number.dispose();
      made = null;
    },
  };
  return api;
}
