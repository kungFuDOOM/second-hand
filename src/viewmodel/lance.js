/**
 * Cinder-8: a door cutter's thermal lance. Two gas bottles in a quick-change saddle under a yellow housing, a braided
 * hose up to a mixing block, a caged lance pipe and a ceramic nozzle that glows as long as the cut does. Modelled in
 * code in the SMG's own space (cm, +Z muzzle, +Y up, +X screen left) like the Breach-40: the authored hands, magazine and
 * bolt clips fit it, the bottles ride the SMG's magazine node by their carry post and the striker its bolt node.
 *
 * Only ever loaded through `viewmodel.loadLance()`: nothing of it exists before level 7.
 */
import * as THREE from 'three';
import { createGunPart, createWearTextures } from './gunBuilder.js';

const BORE = 7.9;
export const LANCE_MUZZLE = Object.freeze([0, BORE, 58.6]);
export const LANCE_EJECT = Object.freeze([-2.8, 9.4, 12]);
const SIGHT_Y = 15.17; // the SMG's sight line
const RING = Object.freeze([0.35, 14.35]); // the window's middle, where that line crosses it with the gun at the eye
/** Clip speeds: quicker than the Breach-40's drum, slower than a magazine. The empty one strikes the igniter again. */
export const LANCE_RELOAD_SECONDS = Object.freeze({ reload_tac: 2.3, reload_empty: 2.9 });
const CLIP_NODE = Object.freeze([0, -5.31, 18.12]); // rest position of the magazine node
const BOLT_NODE = Object.freeze([0, 11.32, 31.89]);
const CLIP_TILT = -0.22; // how the magazine node leans
const BOTTLES_AT = Object.freeze([0, 4.35, 0.4]); // the pair's middle in the magazine node's frame
const GAUGE_AT = Object.freeze([4.7, 11.9, 0.6]); // faces the eye, clear of the sight line
const GAUGE_SWEEP = 2.2; // radians either side of straight up
export const HEAT_RISE = 4.5; // how fast the ceramic follows the cut, per second
export const HEAT_FALL = 0.85; // and how slowly it lets go of it

/** The outline of a pressure bottle along z, valve end first. */
const bottle = (r, z0, z1) => [
  [z0, 0], [z0, r * 0.62], [z0 + 0.5, r * 0.82], [z0 + 1.3, r * 0.97, 1.3], [z0 + 1.9, r], [z1 - 2.6, r], [z1 - 1.5, r * 0.94, 1.15], [z1 - 0.6, r * 0.72, 1.3], [z1 - 0.1, r * 0.34], [z1, 0],
];

function parts() {
  const body = createGunPart();
  const nozzle = createGunPart();
  const cell = createGunPart();
  const post = createGunPart();
  const striker = createGunPart();

  // --- Housing: a pressed yellow shell over a steel frame, black at the wear edges, with a hazard panel each side.
  body.slab('steel', [[-8.4, 4.2], [-7.6, 6.6], [27.2, 6.6], [28.4, 5.0], [26.8, 3.0], [10.2, 3.0], [9.2, 2.4], [-4.2, 2.4]], 2.3, { c: 0.32 });
  body.slab('paint', [[-8.6, 6.4], [-8.2, 9.2], [-6.0, 11.0], [12.4, 11.0], [15.2, 10.2], [25.0, 10.2], [27.6, 8.8], [27.6, 6.4]], 3.1, { c: 0.6 });
  body.slab('steel', [[14.4, 10.0], [16.0, 11.1], [24.0, 11.1], [25.8, 9.8]], 2.2, { c: 0.25 }); // valve cover
  for (const s of [-1, 1]) {
    body.slab('dark', [[-3.2, 7.2], [-3.2, 9.8], [13.4, 9.8], [13.4, 7.2]], 0.1, { c: 0.04, x: s * 3.1 });
    for (let i = 0; i < 5; i++) {
      const z = -2.6 + i * 3.2;
      body.slab('stripe', [[z, 7.4], [z + 1.5, 9.6], [z + 3.0, 9.6], [z + 1.5, 7.4]], 0.08, { c: 0.02, x: s * 3.19 });
    }
    for (const [y, z] of [[7.4, -6.4], [9.4, -5.6], [7.3, 15.4], [7.4, 25.6], [9.2, 24.2], [4.6, -5.4], [4.6, 12.0], [4.8, 25.4]]) body.box('trim', [s * (y > 6.6 ? 3.12 : 2.32), y, z], [0.4, 0.85, 0.85], { c: 0.25 });
    for (let i = 0; i < 4; i++) body.box('dark', [s * 3.06, 8.5, 17.0 + i * 1.75], [0.16, 1.9, 0.75], { c: 0.05, pitch: -0.3 }); // louvres
  }

  // What the eye sees with the gun shouldered: a black kick plate with its stripes, and grip tape up to the rail.
  body.box('dark', [0, 7.9, -8.5], [4.6, 1.9, 0.5], { c: 0.12 });
  for (const x of [-1.5, 0, 1.5]) body.box('stripe', [x, 7.9, -8.74], [0.62, 1.7, 0.12], { c: 0.03, roll: 0.5 });
  body.slab('rubber', [[-7.9, 9.55], [-6.05, 11.12], [-4.2, 11.12], [-4.2, 10.7], [-5.9, 10.7], [-7.6, 9.3]], 1.5, { c: 0.08 });

  // --- The saddle the bottles dock in: two cheeks, a manifold behind them, a red isolation wheel.
  for (const z of [10.0, 27.0]) body.slab('steel', [[z - 0.6, 3.6], [z - 0.6, -0.4], [z, -2.4], [z + 0.5, -2.4], [z + 0.8, -0.4], [z + 0.8, 3.6]], 2.3, { c: 0.25 });
  body.slab('trim', [[8.2, 2.6], [8.2, -0.8], [9.4, -1.8], [10.0, -1.8], [10.0, 2.6]], 3.4, { c: 0.3 });
  body.lathe('trim', [4.0, 0.7], [[6.6, 0], [6.6, 0.85], [7.0, 1.05, 1.4], [9.2, 1.05], [9.2, 0]], { seg: 6 }); // hose union
  body.lathe('red', [-4.2, 0.6], [[5.6, 0], [5.6, 1.5], [5.8, 1.75, 1.3], [6.5, 1.75, 1.3], [6.7, 1.5], [6.7, 0]], { flutes: 7, fluteDepth: 0.34, fluteSpan: [5.5, 6.8] });
  body.lathe('trim', [-4.2, 0.6], [[5.3, 0], [5.3, 0.5], [8.4, 0.5], [8.4, 0]], { seg: 10 });

  // --- Trigger group, rear grip and a tube stock with a scorched pad.
  body.slab('steel', [[0.8, 3.0], [1.4, 0.5], [3.0, -0.9], [7.6, -0.9], [8.2, 0.7], [8.2, 1.2], [7.2, -0.05], [3.4, -0.05], [2.2, 0.9], [1.7, 3.0]], 0.5, { c: 0.12 });
  body.slab('red', [[4.4, 3.2], [5.6, 3.2], [5.5, 2.0], [6.1, 0.7], [5.6, 0.5], [4.6, 1.8]], 0.42, { c: 0.1 });
  body.slab('rubber', [[-4.0, 3.6], [1.2, 3.6], [0.7, 1.4], [0.0, -0.4], [-0.3, -2.4], [-0.2, -3.6], [-0.8, -5.2], [-0.8, -6.4], [-1.4, -8.6], [-6.2, -9.0], [-5.6, -5.5], [-4.8, -1.4], [-5.0, 0.8], [-5.8, 2.4]], 1.65, { c: 0.6, edge: 1.15 });
  for (const [y, z0] of [[7.9, -30], [4.2, -29]]) body.lathe('steel', [0, y], [[z0, 0], [z0, 1.05], [-7, 1.05], [-7, 0]], { seg: 16 });
  body.slab('steel', [[-20.4, 4.6], [-20.0, 9.4], [-18.2, 9.4], [-18.6, 4.6]], 0.7, { c: 0.15 });
  body.slab('dark', [[-32.6, 1.2], [-33.0, 11.0], [-29.4, 11.0], [-28.0, 9.0], [-28.0, 4.0], [-29.6, 1.0]], 1.7, { c: 0.4 });
  body.slab('rubber', [[-35.6, 0.4], [-36.0, 5.4], [-35.6, 11.2], [-32.6, 11.4], [-32.2, 0.5]], 2.1, { c: 0.6, edge: 1.15 });

  // --- Front grip under the authored left hand, and the mixing block it carries.
  body.slab('steel', [[27.4, 5.4], [27.4, 3.2], [28.4, 2.6], [40.2, 2.6], [41.6, 3.6], [41.6, 5.4]], 2.1, { c: 0.35 });
  body.slab('rubber', [[27.2, 3.0], [39.6, 3.0], [36.6, 1.6], [33.6, 0.2], [32.6, -1.4], [32.2, -4.4], [32.5, -6.0], [32.0, -9.0], [27.6, -9.4], [27.8, -4.0], [27.2, 0.4]], 1.5, { c: 0.5, edge: 1.15 });
  body.slab('trim', [[27.0, 5.0], [27.0, 10.4], [28.2, 11.2], [36.2, 11.2], [38.2, 10.0], [38.2, 5.0]], 2.7, { c: 0.45 });
  for (const z of [29.4, 31.6, 33.8]) body.box('steel', [0, 11.2, z], [4.4, 0.5, 1.1], { c: 0.12 });
  for (const s of [-1, 1]) for (const [y, z] of [[6.2, 28.6], [6.2, 36.6], [9.6, 28.6], [9.6, 36.0]]) body.box('steel', [s * 2.74, y, z], [0.4, 1.0, 1.0], { c: 0.28 });
  body.lathe('trim', [3.4, 7.2], [[31.0, 0], [31.0, 1.05], [31.4, 1.2, 1.4], [33.6, 1.2], [33.6, 0]], { seg: 6 }); // the hose ends here

  // --- The lance: a thick pipe with its two feeds, inside a rod cage that keeps hands off it.
  body.lathe('scorched', [0, BORE], [[38, 1.5], [40, 1.75, 1.3], [41, 1.55], [51.6, 1.55]], { seg: 20 });
  for (const s of [-1, 1]) body.lathe('trim', [s * 1.25, BORE + 1.75], [[37.6, 0], [37.6, 0.42], [49.4, 0.42], [50.2, 0]], { seg: 10 });
  for (const z of [38.0, 43.6, 49.2]) body.lathe('steel', [0, BORE], [[z, 3.0], [z, 3.55, 1.5], [z + 1.0, 3.55, 1.5], [z + 1.0, 3.0], [z, 3.0]], { seg: 26 });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    body.lathe('steel', [Math.sin(a) * 3.28, BORE + Math.cos(a) * 3.28], [[38, 0.26], [50.2, 0.26]], { seg: 6 });
  }

  // --- Top rail, the round welder's glass and its dark plate folded forward out of the way.
  body.box('steel', [0, 11.4, 3.4], [1.9, 0.9, 14], { c: 0.12 });
  body.slab('steel', [[-0.8, 11.4], [0.2, 12.1], [6.6, 12.1], [7.8, 11.4]], 1.5, { c: 0.25 });
  body.lathe('dark', RING, [[1.4, 2.55], [1.4, 3.05, 1.5], [1.9, 3.2], [6.0, 3.2], [6.5, 3.05, 1.5], [6.5, 2.55], [1.4, 2.55]], { seg: 32 });
  body.slab('dark', [[5.6, 17.3], [5.6, 17.8], [11.4, 18.7], [11.5, 18.2]], 2.7, { c: 0.1, x: RING[0] });
  body.box('trim', [RING[0], 17.55, 5.5], [6.2, 0.6, 0.6], { c: 0.18 });
  for (const s of [-1, 1]) body.box('red', [RING[0] + s * 3.3, 17.55, 5.5], [0.7, 1.0, 1.0], { c: 0.2 });

  // --- The gauge: a brass bezel on a bracket, its face to the eye.
  const [gx, gy, gz] = GAUGE_AT;
  body.slab('steel', [[gz + 0.4, gy - 2.6], [gz + 0.4, gy - 0.4], [gz + 2.0, gy - 0.4], [gz + 3.2, gy - 2.6]], 0.5, { c: 0.12, x: gx - 1.1 });
  body.box('steel', [gx - 1.5, gy - 2.1, gz + 1.8], [2.4, 0.7, 2.0], { c: 0.15 });
  body.lathe('brass', [gx, gy], [[gz + 0.25, 1.62], [gz - 0.3, 1.66, 1.3], [gz - 0.4, 1.8, 1.5], [gz - 0.2, 1.98, 1.3], [gz + 1.4, 1.98], [gz + 1.8, 1.5], [gz + 1.8, 0]], { seg: 28 });
  body.lathe('face', [gx, gy], [[gz + 0.2, 0], [gz + 0.2, 1.68]], { seg: 28 });
  for (let i = 0; i <= 10; i++) {
    const a = -GAUGE_SWEEP + (i / 10) * GAUGE_SWEEP * 2;
    const long = i % 5 === 0;
    const r = long ? 1.2 : 1.32;
    // Seen from behind the gun, +X is on the left: the empty end is there.
    body.box(i < 3 ? 'red' : 'dark', [gx - Math.sin(a) * r, gy + Math.cos(a) * r, gz + 0.16], [long ? 0.16 : 0.1, long ? 0.5 : 0.3, 0.05], { c: 0.01, roll: a });
  }

  // --- The nozzle, on a node of its own: steel collar, finned ceramic, a hot throat.
  nozzle.lathe('trim', [0, BORE], [[50.0, 1.6], [50.0, 2.5], [50.4, 2.75, 1.4], [51.6, 2.75], [52.0, 2.5, 1.4], [52.0, 1.6]], { flutes: 6, fluteDepth: 0.22, fluteSpan: [50.3, 51.7] });
  const fins = [[52.0, 1.7]];
  for (let i = 0; i < 4; i++) {
    const z = 52.1 + i * 0.85;
    const r = 2.55 - i * 0.13;
    fins.push([z, r, 1.1], [z + 0.4, r], [z + 0.44, r - 0.55, 0.6], [z + 0.82, r - 0.55, 0.6]);
  }
  nozzle.lathe('ceramic', [0, BORE], [...fins, [55.6, 1.9], [58.2, 1.45, 1.15], [58.5, 1.3], [58.4, 0.95, 0.7], [55.4, 0.8, 0.4]], { seg: 28 });
  nozzle.lathe('throat', [0, BORE], [[58.3, 0.94], [55.6, 0.8], [55.6, 0]], { seg: 20 });

  // --- The bottle pair, fuel in red and oxygen in grey, strapped together. Axis along its own Z.
  for (const s of [-1, 1]) {
    cell.lathe(s > 0 ? 'red' : 'grey', [s * 2.6, 0], bottle(2.5, -7.4, 8.2), { seg: 26 });
    cell.lathe('stripe', [s * 2.6, 0], [[3.2, 2.5], [3.2, 2.54], [4.6, 2.54], [4.6, 2.5]], { seg: 26 });
    cell.lathe('brass', [s * 2.6, 0], [[-9.0, 0], [-9.0, 0.6], [-8.6, 0.78, 1.4], [-7.9, 0.78], [-7.9, 1.25], [-7.2, 1.25], [-7.2, 0]], { seg: 14 });
    for (const z of [-4.6, 1.0]) cell.lathe('steel', [s * 2.6, 0], [[z, 2.48], [z, 2.68, 1.5], [z + 1.0, 2.68, 1.5], [z + 1.0, 2.48]], { seg: 26 });
  }
  for (const z of [-4.1, 1.5]) cell.box('steel', [0, 0, z], [1.6, 3.2, 1.0], { c: 0.15 });
  cell.box('stripe', [0, 2.3, 0.2], [1.1, 0.24, 9.4], { c: 0.05 });

  // --- The carry post the left hand closes on, and the tray over it.
  post.slab('rubber', [[-2.4, 0.6], [2.6, 0.6], [2.8, -3.8], [3.6, -8.2], [-1.8, -8.6], [-2.6, -3.8]], 1.6, { c: 0.5, edge: 1.15 });
  post.slab('dark', [[-3.2, -8.0], [4.8, -7.6], [5.0, -9.4], [4.3, -10.0], [-2.8, -10.2]], 1.95, { c: 0.35 });
  post.slab('steel', [[-6.0, 1.0], [6.4, 1.0], [6.4, 1.9], [-6.0, 1.9]], 3.0, { c: 0.2 });
  post.slab('steel', [[-3.4, 0.2], [3.6, 0.2], [4.6, 1.2], [-4.4, 1.2]], 2.2, { c: 0.2 });
  post.box('stripe', [0, -8.8, 4.92], [2.2, 0.8, 0.12], { c: 0.03, pitch: 0.08 });

  // --- The striker: a flint slide with a ring to pull it by.
  striker.slab('trim', [[-5.0, 0.5], [-4.0, 1.2], [1.6, 1.2], [2.2, 0.5]], 0.75, { c: 0.15 });
  striker.box('steel', [2.2, 0.9, 0], [4.2, 0.7, 0.8], { c: 0.15 });
  striker.lathe('red', [5.0, 0.9], [[-0.5, 0.75], [-0.5, 1.3], [-0.25, 1.45, 1.4], [0.25, 1.45, 1.4], [0.5, 1.3], [0.5, 0.75], [-0.5, 0.75]], { seg: 18 });
  return { body, nozzle, cell, post, striker };
}

/** The braided hose from the manifold up to the mixing block: one tube with ferrules and a fine weave. */
function createHose() {
  const curve = new THREE.CatmullRomCurve3([
    [4.0, 0.7, 7.0], [4.4, 0.8, 4.6], [5.5, 2.6, 3.2], [5.6, 5.2, 6.4], [4.9, 6.0, 13.0], [4.7, 5.2, 20.0], [5.0, 5.9, 26.0], [4.6, 7.0, 29.4], [3.4, 7.2, 31.6],
  ].map((p) => new THREE.Vector3(...p)));
  const rows = 150;
  const seg = 10;
  const g = new THREE.TubeGeometry(curve, rows, 0.78, seg, false);
  const { position: p, normal: n } = g.attributes;
  const color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const row = Math.floor(i / (seg + 1));
    const ferrule = row < 7 || row > rows - 7;
    const weave = row % 2 ? 0.055 : -0.035;
    const k = ferrule ? 0.2 : weave;
    p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i) + n.getY(i) * k, p.getZ(i) + n.getZ(i) * k);
    color.fill(ferrule ? 3.4 : row % 2 ? 1.9 : 0.8, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}

function createSurfaces() {
  const wear = createWearTextures(256);
  const surface = (color, roughness, metalness, normal, envMapIntensity, emissive = '#000000') =>
    new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity, vertexColors: true, emissive, emissiveIntensity: emissive === '#000000' ? 1 : 0,
      map: wear.map, normalMap: wear.normal, roughnessMap: wear.orm, metalnessMap: wear.orm,
      normalScale: new THREE.Vector2(normal, normal),
    });
  return {
    materials: {
      steel: surface('#3f444a', 0.6, 0.95, 0.6, 1.25),
      paint: surface('#86500a', 0.92, 0.06, 0.55, 0.7), // works yellow, thumbed down to the primer
      dark: surface('#1d1f21', 0.85, 0.25, 0.6, 0.9),
      stripe: surface('#a86c0c', 0.85, 0.05, 0.4, 0.75),
      red: surface('#8e1f14', 0.62, 0.12, 0.4, 1.05),
      grey: surface('#7d8790', 0.6, 0.2, 0.4, 1.1),
      trim: surface('#8d9299', 0.46, 1.0, 0.45, 1.35),
      brass: surface('#b88a45', 0.4, 1.0, 0.25, 1.4),
      rubber: surface('#17191b', 1.0, 0.02, 0.9, 0.7),
      face: surface('#cfc8b2', 0.9, 0.0, 0.1, 0.6),
      scorched: surface('#54433c', 0.55, 0.9, 0.7, 1.2, '#ff3c08'), // the pipe, blued by years of this
      ceramic: surface('#b9ab94', 0.95, 0.0, 0.5, 0.8, '#ff5a16'),
      throat: new THREE.MeshStandardMaterial({ color: '#160b07', roughness: 0.7, metalness: 0.2, emissive: '#ff8a34', emissiveIntensity: 0.25, side: THREE.DoubleSide }),
    },
    dispose() {
      for (const t of Object.values(wear)) t.dispose();
      for (const m of Object.values(this.materials)) m.dispose();
    },
  };
}

/** Collimated like the others: a ring the size of a cut, a dot, and an arc round it that fills as the cut heats. */
function createReticleMaterial() {
  return new THREE.ShaderMaterial({
    name: 'CinderReticle',
    uniforms: { uAds: { value: 0 }, uGain: { value: 1 }, uHeat: { value: 0 }, uCenter: { value: new THREE.Vector2(0, SIGHT_Y) } },
    vertexShader: /* glsl */ `
      varying vec3 vView; varying vec2 vPane;
      varying vec3 vRight; varying vec3 vUp; varying vec3 vBore;
      uniform vec2 uCenter;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = mv.xyz;
        vPane = position.xy - uCenter;
        vRight = normalize(modelViewMatrix[0].xyz);
        vUp = normalize(modelViewMatrix[1].xyz);
        vBore = normalize(modelViewMatrix[2].xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAds; uniform float uGain; uniform float uHeat;
      varying vec3 vView; varying vec2 vPane;
      varying vec3 vRight; varying vec3 vUp; varying vec3 vBore;
      void main() {
        vec3 d = normalize(vView);
        vec2 sight = vec2(dot(d, vRight), dot(d, vUp)) / max(dot(d, vBore), 0.05);
        vec2 p = mix(vPane / 26.0, sight, uAds);
        float r = length(p);
        float w = max(fwidth(r), 1e-5);
        float mark = 1.0 - smoothstep(0.0026, 0.0026 + w, r);
        float turn = abs(atan(p.x, p.y)) / 3.14159265; // 0 at the top .. 1 at the bottom, both ways round
        float gaps = smoothstep(0.03, 0.05, abs(turn - 0.5));
        mark = max(mark, (1.0 - smoothstep(0.0009, 0.0009 + w, abs(r - 0.021))) * gaps);
        float hot = (1.0 - smoothstep(0.0016, 0.0016 + w, abs(r - 0.0265))) * step(1.0 - uHeat, turn) * step(0.01, uHeat);
        float halo = exp(-r * r * 900.0) * 0.05;
        gl_FragColor = vec4((vec3(0.5, 2.4, 2.1) * (mark + halo) + vec3(3.4, 1.0, 0.16) * hot) * uGain, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

/** The flame at the lip: a cone that fades to nothing at its tip. A pilot light when the trigger is up. */
function createFlame() {
  const g = new THREE.ConeGeometry(0.95, 1, 14, 4, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const { position: p } = g.attributes;
  const color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) color.fill((1 - p.getZ(i)) ** 1.6, i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  const m = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'vm-lance-flame';
  mesh.position.set(0, BORE, 57.6);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}

const PILOT = new THREE.Color(0.16, 0.42, 1.3);
const BURNING = new THREE.Color(3.4, 1.9, 0.8);

/** The lance in Holt's hands. Hangs its pieces on the SMG's own animated nodes. */
export function createLance({ baseNode, clipNode, boltNode, droppedMag = null }) {
  const surfaces = createSurfaces();
  const { materials } = surfaces;
  const built = Object.fromEntries(Object.entries(parts()).map(([name, part]) => [name, part.build(`vm-lance-${name}`, materials)]));

  // The magazine node leans; the bottles inside it stay true to the bore.
  const cell = new THREE.Group();
  cell.name = 'vm-lance-pack';
  cell.rotation.x = -CLIP_TILT;
  built.cell.position.fromArray(BOTTLES_AT);
  cell.add(built.cell, built.post);

  const hose = new THREE.Mesh(createHose(), materials.rubber);
  hose.name = 'vm-lance-hose';
  hose.frustumCulled = false;
  const flame = createFlame();

  const needle = createGunPart();
  needle.box('red', [0, 0.5, 0], [0.13, 1.5, 0.07], { c: 0.02 });
  needle.lathe('dark', [0, 0], [[-0.12, 0], [-0.12, 0.2], [0.06, 0.24], [0.06, 0]], { seg: 10 });
  const hand = needle.build('vm-lance-needle', materials);
  hand.position.set(GAUGE_AT[0], GAUGE_AT[1], GAUGE_AT[2] + 0.02);

  const glassMat = new THREE.MeshStandardMaterial({ color: '#17302a', roughness: 0.05, metalness: 0.4, envMapIntensity: 1.1, transparent: true, opacity: 0.16, depthWrite: false });
  const reticleMat = createReticleMaterial();
  const pane = new THREE.CircleGeometry(2.6, 32).rotateY(Math.PI);
  const glass = new THREE.Mesh(pane.clone().translate(...RING, 4.4), glassMat);
  const reticle = new THREE.Mesh(pane.clone().translate(...RING, 4.3), reticleMat);
  const dial = new THREE.Mesh(new THREE.CircleGeometry(1.62, 24).rotateY(Math.PI).translate(GAUGE_AT[0], GAUGE_AT[1], GAUGE_AT[2] - 0.22), glassMat);
  pane.dispose();
  for (const [mesh, name, order] of [[glass, 'glass', 1], [reticle, 'reticle', 2], [dial, 'dial', 1]]) {
    mesh.name = `vm-lance-${name}`;
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
  }
  built.nozzle.add(flame);
  built.body.add(hose, hand, glass, reticle, dial);

  const groups = { body: built.body, nozzle: built.nozzle, cell, striker: built.striker };
  baseNode?.add(built.body, built.nozzle);
  clipNode?.add(cell);
  boltNode?.add(built.striker);
  for (const g of Object.values(groups)) g.visible = false;
  // The spent pair that drops free in a reload: the same meshes under the falling copy of the magazine.
  let fallen = null;
  if (droppedMag) {
    fallen = cell.clone();
    fallen.visible = false;
    droppedMag.add(fallen);
  }

  let clock = 0;
  let burning = false;
  let heat = 0; // of the cut
  let glow = 0; // of the ceramic, which lags behind it
  let jet = 0; // 0 pilot light .. 1 full flame
  let fuel = 1;
  let shown = 1; // where the needle is
  function light() {
    const g = glow * glow;
    materials.ceramic.emissiveIntensity = 2.7 * g;
    materials.scorched.emissiveIntensity = 0.5 * g * glow;
    materials.throat.emissiveIntensity = 0.25 + 7 * glow;
  }
  function pose(ads, pressure) {
    const flutter = 0.86 + 0.14 * Math.sin(clock * 71) * Math.sin(clock * 29);
    flame.material.color.copy(PILOT).lerp(BURNING, jet).multiplyScalar(pressure);
    flame.scale.set(0.42 + 0.5 * jet, 0.42 + 0.5 * jet, (1.5 + (5.5 + 3.5 * heat) * jet) * flutter * (0.15 + 0.85 * pressure));
    // Under load the hose and the needle shiver with the flow.
    const shiver = jet * 0.035;
    hose.position.set(Math.sin(clock * 83) * shiver, Math.sin(clock * 97 + 1) * shiver, 0);
    hand.rotation.z = -GAUGE_SWEEP + shown * GAUGE_SWEEP * 2 + Math.sin(clock * 67) * 0.03 * jet;
    built.nozzle.position.z = -0.35 * jet;
    reticleMat.uniforms.uAds.value = ads;
    reticleMat.uniforms.uHeat.value = heat;
    reticleMat.uniforms.uGain.value = 0.35 + 0.65 * pressure;
  }
  const api = {
    groups,
    materials,
    setVisible(visible) {
      for (const g of Object.values(groups)) g.visible = visible;
    },
    /** One tick of fuel. The flame is `setBurn`'s: nothing cycles. */
    fire() {},
    setBurn(on, cutHeat = 0, level = fuel) {
      burning = Boolean(on);
      heat = burning ? Math.min(1, Math.max(0, cutHeat)) : 0;
      fuel = Math.min(1, Math.max(0, level));
    },
    /** `reloadTime` is the clip time of a running reload, or null; `ads` is 0..1. */
    update(dt, reloadTime = null, ads = 0) {
      clock = (clock + dt) % 600;
      const swapping = reloadTime !== null && reloadTime > 0.45 && reloadTime < 1.07;
      const want = burning ? 0.42 + 0.58 * heat : 0;
      glow = want > glow ? Math.min(want, glow + dt * HEAT_RISE * (0.25 + want - glow)) : Math.max(want, glow - dt * HEAT_FALL * (0.25 + glow));
      jet = burning ? Math.min(1, jet + dt * 22) : Math.max(0, jet - dt * 9);
      // No bottle, no pressure: the needle drops to the pin and swings up again with the new one.
      const target = swapping ? 0 : fuel;
      shown += (target - shown) * Math.min(1, dt * 9);
      light();
      pose(ads, swapping ? 0 : 1);
    },
    reset() {
      burning = false;
      heat = glow = jet = 0;
      shown = fuel;
      light();
      pose(0, 1);
    },
    getState: () => ({ burning, heat: Number(heat.toFixed(3)), glow: Number(glow.toFixed(3)), jet: Number(jet.toFixed(3)), needle: Number(shown.toFixed(3)) }),
    dispose() {
      for (const g of Object.values(groups)) {
        g.removeFromParent();
        g.traverse((o) => o.geometry?.dispose());
      }
      fallen?.removeFromParent();
      flame.material.dispose();
      glassMat.dispose();
      reticleMat.dispose();
      surfaces.dispose();
    },
  };
  return api;
}

/** The whole lance as still meshes in metres, muzzle down +Z, for the rack it is found in. Brings its own materials. */
export function createLanceProp(a = 2, b = null) {
  const layer = typeof a === 'number' ? a : (b ?? 2);
  const surfaces = createSurfaces();
  const group = new THREE.Group();
  const at = {
    cell: CLIP_NODE.map((v, i) => v + BOTTLES_AT[i]),
    post: CLIP_NODE,
    striker: BOLT_NODE,
  };
  const pieces = Object.entries(parts()).map(([name, part]) => {
    const g = part.build(`cinder-${name}`, surfaces.materials);
    if (at[name]) g.position.fromArray(at[name]);
    return g;
  });
  const hose = new THREE.Mesh(createHose(), surfaces.materials.rubber);
  hose.name = 'cinder-hose';
  group.add(...pieces, hose);
  group.traverse((o) => {
    o.layers.set(layer);
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = true;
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
