/**
 * Provost-11: the officer's sidearm of the Containment Companies. A long blued slide over a squared frame, the magazine
 * ahead of the trigger guard where the left hand takes it, a company stamp worn half away, a lanyard ring at the heel.
 * Modelled in code in the SMG's own space (cm, +Z muzzle, +Y up, +X screen left): the authored hands and clips fit it, the
 * magazine rides the SMG's magazine node and the slide its bolt node, so both move when the hands move them.
 *
 * `createProvost` is called without the nodes; they are found in `reset()`, once the group hangs in the viewmodel.
 */
import * as THREE from 'three';
import { createGunPart, createWearTextures } from '../gunBuilder.js';

const BORE = 7.88;
const SIGHT_Y = 15.17; // the SMG's sight line
export const PROVOST_MUZZLE = Object.freeze([0, BORE, 40.6]);
export const PROVOST_EJECT = Object.freeze([-2.2, 8.31, 13.76]);
const CLIP_NODE = Object.freeze([0, -5.31, 18.12]); // rest position of the magazine node
const BOLT_NODE = Object.freeze([0, 11.32, 31.89]);
const CLIP_TILT = -0.22; // how the magazine node leans
const SLIDE_BACK = -4.2; // cm, locked open on an empty magazine
const RING = Object.freeze([0, 14.5]);

function parts() {
  const body = createGunPart();
  const slide = createGunPart();
  const magazine = createGunPart();

  // --- Frame: squared steel under the slide, a dust cover that runs to the muzzle, the magazine well ahead of the guard.
  body.slab('blued', [[-7.6, 4.4], [-8.4, 6.4], [-7.4, 7.0], [38.4, 7.0], [38.9, 5.6], [37.4, 4.2], [25.4, 3.6], [24.8, 2.2], [11.2, 2.2], [10.2, 3.0], [0.4, 3.0], [-4.6, 3.2]], 1.75, { c: 0.28 });
  body.slab('blued', [[11.0, 3.2], [10.6, -1.4], [11.4, -2.2], [24.6, -2.2], [25.2, -1.4], [25.2, 3.4]], 2.15, { c: 0.35 });
  body.slab('dark', [[11.0, -2.0], [10.8, -2.9], [24.9, -2.9], [24.7, -2.0]], 2.35, { c: 0.2 }); // the lip of the well
  for (const s of [-1, 1]) {
    body.slab('dark', [[13.0, -0.9], [13.0, 2.2], [23.2, 2.2], [23.2, -0.9]], 0.08, { c: 0.03, x: s * 2.16 }); // stamp panel
    // 4 C C, punched by hand once and polished by a holster since.
    const pin = (z, y, d, h) => body.box('stamp', [s * 2.27, y, z], [0.07, h, d], { c: 0.02 });
    pin(15.0, 1.15, 0.26, 0.9); pin(15.5, 0.75, 1.1, 0.24); pin(16.0, 0.65, 0.26, 1.9);
    for (const z of [18.0, 20.6]) { pin(z, 0.65, 0.26, 1.5); pin(z + 0.65, 1.45, 1.1, 0.24); pin(z + 0.65, -0.15, 1.1, 0.24); }
    for (const [y, z] of [[5.6, -5.6], [5.6, 8.6], [5.4, 27.4], [5.4, 35.8]]) body.lathe('trim', [s * 1.72, y], [[z - 0.5, 0], [z - 0.5, 0.34], [z + 0.5, 0.34], [z + 0.5, 0]], { seg: 8 });
    body.box('trim', [s * 1.95, 5.9, 2.8], [0.5, 0.7, 3.2], { c: 0.16 }); // safety and slide stop
    body.box('trim', [s * 1.95, 5.5, 12.6], [0.45, 0.6, 2.2], { c: 0.16 });
  }
  for (const z of [30, 32.4, 34.8]) body.box('dark', [0, 4.1, z], [2.4, 0.5, 1.1], { c: 0.12 });

  // --- Trigger, a square guard, chequered walnut, the ring for the lanyard.
  body.slab('blued', [[0.8, 3.0], [1.4, 0.3], [2.8, -1.0], [8.4, -1.0], [10.0, 0.2], [10.0, 1.1], [8.2, -0.1], [3.2, -0.1], [2.2, 0.8], [1.7, 3.0]], 0.52, { c: 0.12 });
  body.slab('trim', [[4.4, 3.2], [5.6, 3.2], [5.5, 2.0], [6.1, 0.7], [5.6, 0.5], [4.6, 1.8]], 0.4, { c: 0.1 });
  body.slab('blued', [[-4.2, 3.8], [1.2, 3.8], [0.7, 1.4], [0.0, -0.4], [-0.3, -2.4], [-0.2, -3.6], [-0.8, -5.2], [-0.8, -6.4], [-1.4, -9.4], [-6.6, -9.9], [-5.8, -5.5], [-5.0, -1.4], [-5.2, 0.8], [-7.2, 3.0]], 1.2, { c: 0.3 });
  for (const s of [-1, 1]) {
    body.slab('walnut', [[-3.9, 2.4], [0.3, 2.2], [-0.5, -0.6], [-0.8, -3.4], [-1.3, -6.2], [-1.8, -8.8], [-5.9, -9.1], [-5.3, -5.4], [-4.5, -1.3], [-4.7, 0.8]], 0.42, { c: 0.26, x: s * 1.36, edge: 1.25 });
    for (let i = 0; i < 8; i++) body.box('walnutDark', [s * 1.79, 0.4 - i * 0.95, -2.5 - i * 0.16], [0.07, 0.14, 2.6], { c: 0.02, pitch: 0.5 });
    body.lathe('brass', [s * 1.7, -3.4], [[-3.6, 0], [-3.6, 0.42], [-2.8, 0.42], [-2.8, 0]], { seg: 12 });
  }
  body.box('trim', [0, -10.2, -4.4], [0.9, 0.7, 1.3], { c: 0.18 });
  body.lathe('trim', [0, -11.4], [[-4.6, 0.85], [-4.6, 1.2], [-4.4, 1.3, 1.4], [-4.2, 1.2], [-4.2, 0.85], [-4.6, 0.85]], { seg: 22 });
  // A hammer spur and the tang over the web of the hand.
  body.slab('blued', [[-7.0, 6.2], [-9.6, 5.4], [-9.8, 4.6], [-7.4, 4.4], [-5.0, 3.2], [-5.0, 5.2]], 0.95, { c: 0.25 });
  body.slab('trim', [[-8.2, 7.2], [-9.4, 8.6], [-10.6, 9.9], [-10.0, 10.3], [-8.4, 9.4], [-7.0, 7.4]], 0.42, { c: 0.12 });

  // --- The barrel, seen at the muzzle and through the port, and the sight on its bridge.
  body.lathe('trim', [0, BORE], [[10, 1.15], [39.4, 1.15], [40.2, 1.05, 1.4], [40.5, 0.8, 1.4], [40.4, 0.62, 0.5], [36.0, 0.6, 0.2]], { seg: 20 });
  body.slab('blued', [[3.4, 7.0], [3.0, 11.2], [4.4, 12.1], [9.8, 12.1], [11.0, 11.2], [10.8, 7.0]], 0.34, { c: 0.1, x: 2.2 });
  body.slab('blued', [[3.4, 7.0], [3.0, 11.2], [4.4, 12.1], [9.8, 12.1], [11.0, 11.2], [10.8, 7.0]], 0.34, { c: 0.1, x: -2.2 });
  body.box('blued', [0, 12.1, 7.1], [4.9, 0.6, 5.6], { c: 0.16 });
  body.lathe('dark', RING, [[5.0, 1.95], [5.0, 2.3, 1.5], [5.4, 2.45], [8.8, 2.45], [9.2, 2.3, 1.5], [9.2, 1.95], [5.0, 1.95]], { seg: 32 });
  body.lathe('trim', [2.6, 14.5], [[6.4, 0], [6.4, 0.6], [7.8, 0.6], [7.8, 0]], { flutes: 6, fluteDepth: 0.12, fluteSpan: [6.3, 7.9] });

  // --- Slide, on the bolt node: long and flat, serrated at both ends, the port cut in its right side.
  const z = (v) => v - BOLT_NODE[2];
  const y = (v) => v - BOLT_NODE[1];
  slide.slab('blued', [[z(-6.9), y(7.1)], [z(-7.3), y(10.0)], [z(-6.3), y(10.9)], [z(37.6), y(10.9)], [z(39.3), y(9.6)], [z(39.3), y(7.1)]], 1.9, { c: 0.42 });
  slide.slab('dark', [[z(13.2), y(7.9)], [z(13.2), y(10.3)], [z(19.8), y(10.3)], [z(19.8), y(7.9)]], 0.1, { c: 0.03, x: -1.88 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) slide.box('blued', [s * 1.9, y(8.9), z(-5.4 + i * 0.92)], [0.2, 2.7, 0.44], { c: 0.08, pitch: -0.18 });
    for (let i = 0; i < 5; i++) slide.box('blued', [s * 1.9, y(8.9), z(31.0 + i * 0.92)], [0.2, 2.5, 0.44], { c: 0.08, pitch: -0.18 });
    slide.box('trim', [s * 1.93, y(7.5), z(16)], [0.06, 0.16, 38], { c: 0.02 }); // the finish gone along the lower edge
  }
  slide.box('trim', [0, y(11.1), z(36.4)], [0.5, 0.6, 1.5], { c: 0.12 });
  slide.box('trim', [2.3, y(10.3), BOLT_NODE[2] - BOLT_NODE[2]], [1.3, 0.7, 1.5], { c: 0.2 }); // the ear the hand racks it by

  // --- Magazine, on its node: a flat steel box with witness holes and a brass round at the lips.
  magazine.slab('steel', [[-5.0, 8.0], [5.4, 8.0], [5.4, -5.6], [-5.0, -5.6]], 1.5, { c: 0.25 });
  magazine.slab('walnut', [[-5.6, 3.0], [6.0, 3.0], [6.2, -3.2], [6.4, -5.4], [-5.8, -5.4], [-5.8, -1.0]], 1.85, { c: 0.55, edge: 1.2 });
  magazine.slab('dark', [[-6.2, -5.2], [6.8, -5.2], [6.8, -6.5], [-6.0, -6.7]], 2.05, { c: 0.3 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) magazine.lathe('brass', [s * 1.32, 6.9 - i * 0.95], [[2.6, 0], [2.6, 0.26], [3.1, 0.26], [3.1, 0]], { seg: 10 });
  magazine.lathe('brass', [0, 8.3], [[-4.4, 0], [-4.4, 0.62], [-4.1, 0.55, 1.3], [1.2, 0.55], [1.6, 0.5]], { seg: 14 });
  magazine.lathe('copper', [0, 8.3], [[1.6, 0.5], [3.0, 0.42], [3.9, 0.16], [4.0, 0]], { seg: 14 });
  return { body, slide, magazine };
}

function createSurfaces() {
  const wear = createWearTextures(256);
  const surface = (color, roughness, metalness, normal, envMapIntensity) =>
    new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity, vertexColors: true,
      map: wear.map, normalMap: wear.normal, roughnessMap: wear.orm, metalnessMap: wear.orm, normalScale: new THREE.Vector2(normal, normal),
    });
  const materials = {
    blued: surface('#27313f', 0.44, 1.0, 0.4, 1.5),
    steel: surface('#4a5058', 0.52, 0.95, 0.5, 1.3),
    dark: surface('#16181b', 0.8, 0.3, 0.6, 0.9),
    trim: surface('#9aa0a8', 0.4, 1.0, 0.4, 1.4),
    stamp: surface('#b9b2a2', 0.55, 0.7, 0.3, 1.2),
    walnut: surface('#4a2a18', 0.72, 0.0, 0.5, 0.8),
    walnutDark: surface('#26150c', 0.85, 0.0, 0.5, 0.6),
    brass: surface('#b88a45', 0.36, 1.0, 0.25, 1.4),
    copper: surface('#a5603a', 0.4, 1.0, 0.25, 1.3),
  };
  return {
    materials,
    dispose() {
      for (const t of Object.values(wear)) t.dispose();
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}

/** One small collimated dot with a hair ring: it stays on the bore wherever the eye is. */
function createReticle() {
  const geometry = new THREE.CircleGeometry(1.95, 28).rotateY(Math.PI).translate(RING[0], RING[1], 6.6);
  const material = new THREE.ShaderMaterial({
    name: 'ProvostReticle',
    vertexShader: /* glsl */ `
      varying vec3 vView; varying vec3 vRight; varying vec3 vUp; varying vec3 vBore;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = mv.xyz;
        vRight = normalize(modelViewMatrix[0].xyz);
        vUp = normalize(modelViewMatrix[1].xyz);
        vBore = normalize(modelViewMatrix[2].xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vView; varying vec3 vRight; varying vec3 vUp; varying vec3 vBore;
      void main() {
        vec3 d = normalize(vView);
        vec2 p = vec2(dot(d, vRight), dot(d, vUp)) / max(dot(d, vBore), 0.05);
        float r = length(p);
        float w = max(fwidth(r), 1e-5);
        float mark = 1.0 - smoothstep(0.0024, 0.0024 + w, r);
        mark = max(mark, 0.5 * (1.0 - smoothstep(0.0007, 0.0007 + w, abs(r - 0.017))));
        gl_FragColor = vec4(vec3(3.2, 1.25, 0.3) * (mark + exp(-r * r * 1200.0) * 0.05), 1.0);
      }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'vm-provost-reticle';
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}

/** The gun in hand, if there is one: the mission tells it when the magazine has run dry. */
let inHand = null;
export const setProvostEmpty = (empty) => inHand?.setEmpty(empty);

export function createProvost() {
  const surfaces = createSurfaces();
  const built = Object.fromEntries(Object.entries(parts()).map(([name, part]) => [name, part.build(`vm-provost-${name}`, surfaces.materials)]));
  const reticle = createReticle();
  built.body.add(reticle);
  const group = new THREE.Group(); // only the anchor the viewmodel hangs and takes away
  group.name = 'vm-provost';
  const upright = new THREE.Group(); // the magazine node leans, the magazine does not
  upright.name = 'vm-provost-clip';
  upright.rotation.x = -CLIP_TILT;
  upright.add(built.magazine);
  const pieces = [built.body, built.slide, upright];
  let hung = false;
  let fallen = null;
  let visible = false;
  let empty = false;

  function hang() {
    if (hung || !group.parent) return;
    const node = (name) => group.parent.getObjectByName(name);
    const [base, clip, bolt] = [node('base') ?? node('smg45'), node('clip'), node('bolt')];
    if (!base || !clip || !bolt) return;
    base.add(built.body);
    bolt.add(built.slide);
    clip.add(upright);
    const dropped = node('vm-smg-mag-drop');
    if (dropped) {
      fallen = upright.clone();
      dropped.add(fallen);
    }
    hung = true;
    show();
  }
  function show() {
    for (const p of pieces) p.visible = visible;
    if (fallen) fallen.visible = visible;
  }
  const gun = {
    group,
    setVisible(on) {
      visible = Boolean(on);
      hang();
      show();
    },
    fire() {},
    /** The slide stays back on an empty magazine and runs home with the next one. */
    setEmpty(on) {
      if (empty === Boolean(on)) return;
      empty = Boolean(on);
      built.slide.position.z = empty ? SLIDE_BACK : 0;
    },
    reset() {
      hang();
      gun.setEmpty(false);
    },
    dispose() {
      if (inHand === gun) inHand = null;
      for (const p of [...pieces, fallen]) p?.removeFromParent();
      for (const p of pieces) p.traverse((o) => o.geometry?.dispose());
      reticle.material.dispose();
      surfaces.dispose();
    },
  };
  inHand = gun;
  show();
  return gun;
}

/** The same gun as a thing in the world, 1 unit to the metre. */
export function createProvostProp(layer = 2) {
  const surfaces = createSurfaces();
  const group = new THREE.Group();
  const at = { slide: BOLT_NODE, magazine: CLIP_NODE };
  for (const [name, part] of Object.entries(parts())) {
    const g = part.build(`provost-${name}`, surfaces.materials);
    if (at[name]) g.position.fromArray(at[name]);
    group.add(g);
  }
  group.traverse((o) => {
    o.layers.set(layer);
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  group.scale.setScalar(0.01);
  return {
    group,
    dispose() {
      group.removeFromParent();
      group.traverse((o) => o.geometry?.dispose());
      surfaces.dispose();
    },
  };
}
