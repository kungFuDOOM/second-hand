/**
 * Intro-only staging sets: planet from space, the raided Merrow Watch base and the stasis pod bay.
 * They sit far outside the level (no collision, beyond the camera far plane from the corridor),
 * are built when the intro starts and their geometry is disposed when it ends. Materials are kept
 * so shader programs stay compiled. Lights are borrowed from the shared pool (no light count change).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const SPACE_Z = 600;
export const BASE_Z = 300;
export const POD_X = 60;

const BLAST_T = 7.0;
const DRAIN_T = 36.0;
const FP_T = 39.0;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function radialTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 63);
  for (const [at, col] of stops) grad.addColorStop(at, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Ragged flame blob: hot core with licking tongues, drawn from overlapping soft circles. */
function flameTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) {
    const h = hash(i + 300);
    const y = 104 - h * 84;
    const x = 64 + (hash(i + 400) - 0.5) * 62 * (1 - h);
    const r = 6 + (1 - h) * 20 * hash(i + 500);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.3)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function shaftTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

const PLANET_VERT = `
varying vec3 vN; varying vec3 vP; varying vec3 vView;
void main() {
  vP = normalize(position);
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vView = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const PLANET_FRAG = `
uniform vec3 uSun;
varying vec3 vN; varying vec3 vP; varying vec3 vView;
float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n(p); p *= 2.07; a *= 0.5; } return s; }
void main() {
  float land = smoothstep(0.49, 0.53, fbm(vP * 3.1));
  vec3 sea = mix(vec3(0.010, 0.040, 0.085), vec3(0.02, 0.09, 0.14), fbm(vP * 9.0));
  vec3 ground = mix(vec3(0.11, 0.09, 0.065), vec3(0.20, 0.17, 0.13), fbm(vP * 14.0));
  vec3 col = mix(sea, ground, land);
  float cloud = smoothstep(0.50, 0.75, fbm(vP * 5.3 + vec3(fbm(vP * 8.0) * 1.6)));
  col = mix(col, vec3(0.55, 0.58, 0.62), cloud * 0.8);
  float d = dot(vN, uSun);
  float day = smoothstep(-0.12, 0.35, d);
  float city = step(0.78, n(vP * 90.0)) * smoothstep(0.55, 0.66, fbm(vP * 11.0)) * land * (1.0 - cloud);
  vec3 lit = col * (0.04 + 1.5 * max(d, 0.0)) + vec3(1.6, 0.85, 0.35) * city * (1.0 - day);
  float rim = pow(1.0 - max(dot(vN, vView), 0.0), 2.5);
  lit += vec3(0.16, 0.45, 0.95) * rim * (0.15 + day);
  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ATMO_FRAG = `
uniform vec3 uSun;
varying vec3 vN; varying vec3 vP; varying vec3 vView;
void main() {
  float e = clamp(-dot(vN, vView), 0.0, 1.0);
  float glow = pow(e / 0.42, 3.0) * (1.0 - smoothstep(0.42, 0.5, e));
  float day = smoothstep(-0.35, 0.6, dot(vN, uSun));
  gl_FragColor = vec4(vec3(0.22, 0.55, 1.0) * glow * (0.12 + 1.3 * day), 1.0);
}`;

export function createIntroStage({ scene, lighting, getTier = () => 'High' }) {
  // ---- materials (created once, never disposed: keeps programs compiled) ----
  const std = (color, roughness, metalness, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const glowTex = radialTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
  const smokeTex = radialTexture([[0, 'rgba(255,255,255,0.8)'], [0.6, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
  const flameTex = flameTexture();
  const mats = {
    floor: std('#2a2e33', 0.32, 0.55),
    podFloor: std('#1b2228', 0.18, 0.6, { transparent: true, opacity: 0.8 }),
    wall: std('#3a3f45', 0.85, 0.15),
    trim: std('#1a1d21', 0.55, 0.6),
    crate: std('#4a4232', 0.8, 0.2),
    lamp: std('#200000', 0.5, 0.0, { emissive: new THREE.Color('#ff1a10'), emissiveIntensity: 3 }),
    strip: std('#0a1416', 0.5, 0.0, { emissive: new THREE.Color('#9fd8e8'), emissiveIntensity: 1.6 }),
    fluid: std('#063f48', 0.2, 0.0, { emissive: new THREE.Color('#00a7b0'), emissiveIntensity: 0.5, transparent: true, opacity: 0.27, depthWrite: false }),
    under: std('#171b20', 0.85, 0.1),
    skin: std('#a97f60', 0.7, 0.0),
    escapement: std('#08181a', 0.3, 0.7, { emissive: new THREE.Color('#46d8d2'), emissiveIntensity: 1.8 }),
  };
  const shaftMat = new THREE.MeshBasicMaterial({ color: '#8fc8e0', map: shaftTexture(), transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const planetUniforms = { uSun: { value: new THREE.Vector3(-0.75, 0.35, 0.55).normalize() } };
  const planetMat = new THREE.ShaderMaterial({ uniforms: planetUniforms, vertexShader: PLANET_VERT, fragmentShader: PLANET_FRAG });
  const atmoMat = new THREE.ShaderMaterial({ uniforms: planetUniforms, vertexShader: PLANET_VERT, fragmentShader: ATMO_FRAG, side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const voidMat = new THREE.MeshBasicMaterial({ color: '#010207', side: THREE.BackSide, fog: false });
  const starMat = new THREE.PointsMaterial({ color: '#dfe8ff', size: 1.6, sizeAttenuation: false, fog: false });
  const sparkMat = new THREE.PointsMaterial({ color: '#ffb45a', size: 0.09, map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const bubbleMat = new THREE.PointsMaterial({ color: '#c8ffff', size: 0.04, map: glowTex, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const spriteMat = (map, color, additive) =>
    new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const flashMat = spriteMat(glowTex, '#fff1d0', true);
  const fireMats = Array.from({ length: 26 }, (_, i) => spriteMat(flameTex, i % 3 === 0 ? '#ffd27a' : i % 3 === 1 ? '#ff7a1e' : '#e8400c', true));
  const smokeMats = Array.from({ length: 22 }, () => spriteMat(smokeTex, '#26211f', false));

  let pod = null;
  let debris = null;
  const base = import.meta.env?.BASE_URL || '/';
  const loader = new GLTFLoader();
  const load = () =>
    Promise.all([
      loader.loadAsync(`${base}assets/models/intro_pod.glb`),
      loader.loadAsync(`${base}assets/models/intro_debris.glb`),
    ])
      .then(([p, d]) => {
        pod = p.scene;
        debris = d.scene;
        pod.traverse((o) => {
          if (!o.isMesh) return;
          if (o.material.name === 'pod_glass') {
            o.material.depthWrite = false;
            o.material.side = THREE.DoubleSide;
            o.material.envMapIntensity = 1.6;
            o.material.opacity = 0.11;
          }
          if (o.material.name === 'pod_glow') o.material.emissiveIntensity = 2.2;
        });
      })
      .catch((error) => console.error('[intro] prop models failed to load', error));

  let rt = null; // built runtime, null when disposed

  function build() {
    const high = getTier() !== 'Low';
    const root = new THREE.Group();
    root.name = 'intro-stage';
    const box = (parent, w, h, d, x, y, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    const points = (parent, count, mat) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const p = new THREE.Points(geo, mat);
      p.frustumCulled = false;
      parent.add(p);
      return p;
    };
    const group = (x, z) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      root.add(g);
      return g;
    };
    const shaft = (parent, x, y, z) => {
      if (!high) return;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 1.1, y, 20, 1, true), shaftMat);
      m.position.set(x, y / 2, z);
      parent.add(m);
    };

    // ---- space ----
    const space = group(0, SPACE_Z);
    const detail = high ? 96 : 48;
    const planet = new THREE.Mesh(new THREE.SphereGeometry(20, detail, detail), planetMat);
    space.add(planet);
    space.add(new THREE.Mesh(new THREE.SphereGeometry(22.4, detail, detail / 2), atmoMat));
    space.add(new THREE.Mesh(new THREE.SphereGeometry(105, 24, 16), voidMat));
    const stars = points(space, high ? 1600 : 700, starMat);
    const sp = stars.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < sp.count; i++) {
      v.set(hash(i) - 0.5, hash(i + 5000) - 0.5, hash(i + 9000) - 0.5).normalize().multiplyScalar(100);
      sp.setXYZ(i, v.x, v.y, v.z);
    }

    // ---- base hangar ----
    const hall = group(0, BASE_Z);
    box(hall, 16, 0.2, 34, 0, -0.1, -4, mats.floor);
    for (const s of [-1, 1]) {
      box(hall, 0.4, 6, 34, s * 7, 3, -4, mats.wall);
      for (let z = -15; z <= 11; z += 5.2) {
        box(hall, 0.6, 6, 0.5, s * 6.6, 3, z, mats.trim);
        box(hall, 0.12, 0.22, 0.5, s * 6.25, 3.4, z, mats.lamp);
      }
      box(hall, 5.2, 6, 0.8, s * 4.4, 3, -12, mats.wall); // blast wall halves
      box(hall, 0.5, 4, 1.1, s * 1.95, 2, -12, mats.trim);
      box(hall, 1.2, 1.1, 1.2, s * 4.2, 0.55, -3 + s, mats.crate);
      box(hall, 0.9, 0.9, 0.9, s * 4.6, 0.45, -0.8 + s, mats.crate);
    }
    box(hall, 3.8, 2.2, 0.8, 0, 4.9, -12, mats.wall);
    box(hall, 16, 6, 0.3, 0, 3, -18, mats.under);
    for (const z of [-7, 0, 7]) {
      box(hall, 3, 0.08, 0.25, 0, 5.6, z, mats.strip);
      shaft(hall, 0, 5.6, z);
    }
    // Door panel that the blast throws into the room.
    const door = box(hall, 3.4, 3.8, 0.3, 0, 1.9, -12, mats.trim);
    const chunks = [];
    const chunkSrc = debris ? debris.children : [];
    for (let i = 0; i < (high ? 26 : 12); i++) {
      if (!chunkSrc.length) break;
      const c = chunkSrc[i % chunkSrc.length].clone();
      c.scale.setScalar(0.35 + hash(i) * 0.65);
      c.userData = {
        to: new THREE.Vector3((hash(i + 1) - 0.5) * 9, 0.15, -11 + hash(i + 2) * 9),
        lift: 0.8 + hash(i + 3) * 3,
        spin: (hash(i + 4) - 0.5) * 12,
      };
      c.visible = false;
      hall.add(c);
      chunks.push(c);
    }
    const sprite = (mat) => {
      const s = new THREE.Sprite(mat);
      s.visible = false;
      hall.add(s);
      return s;
    };
    const flash = sprite(flashMat);
    const fire = fireMats.slice(0, high ? 26 : 10).map(sprite);
    const smoke = smokeMats.slice(0, high ? 22 : 8).map(sprite);
    const sparks = points(hall, high ? 260 : 80, sparkMat);

    // ---- pod bay ----
    const bay = group(POD_X, BASE_Z);
    box(bay, 10, 0.02, 10, 0, 0, 0, mats.podFloor);
    box(bay, 10, 5, 0.3, 0, 2.5, -4.4, mats.wall);
    for (const s of [-1, 1]) box(bay, 0.3, 5, 10, s * 4.6, 2.5, 0, mats.wall);
    box(bay, 0.12, 2.8, 1.8, 4.4, 1.4, 1.8, mats.strip); // lit doorway
    for (let i = -2; i <= 2; i++) {
      box(bay, 0.25, 5, 0.25, i * 1.9, 2.5, -4.2, mats.trim);
      box(bay, 0.08, 0.5, 0.08, i * 1.9 + 0.2, 3.3, -4.1, i % 2 ? mats.lamp : mats.strip);
    }
    box(bay, 0.6, 1, 0.5, -2, 0.5, -2.6, mats.trim);
    box(bay, 0.5, 0.3, 0.04, -2, 1.15, -2.34, mats.strip);
    shaft(bay, 0, 4.6, -1.5);

    const podGroup = new THREE.Group();
    podGroup.position.set(0, 0, -1.5);
    bay.add(podGroup);
    const parts = {};
    if (pod) {
      for (const child of pod.children) {
        const c = child.clone();
        parts[c.name] = c;
        podGroup.add(c);
      }
    }
    // Mask and tubes are modelled around the mouth / chest.
    const mouth = new THREE.Vector3(0, 1.93, 0.17);
    parts.PodMask?.position.copy(mouth);
    parts.PodHose?.position.copy(mouth);
    const tubes = [0, 1, 2, 3].map((i) => parts[`PodTube${i}`]).filter(Boolean);
    for (const t of tubes) t.position.set(0, 1.52, 0.2);
    if (high) {
      // Cheap wet floor reflection: a mirrored copy of the pod seen through the glossy floor.
      const mirror = new THREE.Group();
      for (const n of ['PodBase', 'PodFrame', 'PodGlass']) if (parts[n]) mirror.add(parts[n].clone());
      mirror.scale.y = -1;
      mirror.position.copy(podGroup.position);
      bay.add(mirror);
    }
    const fluidGeo = new THREE.CylinderGeometry(0.53, 0.53, 1.98, 32);
    fluidGeo.translate(0, 0.99, 0);
    const fluid = new THREE.Mesh(fluidGeo, mats.fluid);
    fluid.position.y = 0.4;
    fluid.renderOrder = 2;
    podGroup.add(fluid);
    const bubbles = points(podGroup, high ? 120 : 45, bubbleMat);

    // ---- first person hands (camera space) ----
    const hands = new THREE.Group();
    hands.visible = false;
    root.add(hands);
    const arm = (side) => {
      const g = new THREE.Group();
      const add = (geo, mat, x, y, z, rx = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.x = rx;
        g.add(m);
      };
      add(new THREE.CylinderGeometry(0.035, 0.055, 0.34, 14), mats.under, 0, 0, 0.17, -Math.PI / 2);
      add(new THREE.BoxGeometry(0.075, 0.035, 0.09), mats.skin, 0, 0, -0.04);
      for (let f = 0; f < 4; f++) add(new THREE.CapsuleGeometry(0.008, 0.05, 3, 8), mats.skin, -0.027 + f * 0.018, -0.008, -0.11, -1.2);
      add(new THREE.CapsuleGeometry(0.01, 0.04, 3, 8), mats.skin, -side * 0.048, -0.01, -0.06, -1.3);
      if (side < 0) add(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 18), mats.escapement, 0, 0, 0.06, -Math.PI / 2);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.01, -0.07),
        new THREE.Vector3(-side * 0.08, -0.1, -0.12),
        new THREE.Vector3(-side * 0.16, -0.3, 0.05),
      ]);
      add(new THREE.TubeGeometry(curve, 20, 0.009, 8), mats.trim, 0, 0, 0);
      g.scale.setScalar(1.1);
      hands.add(g);
      return g;
    };
    const armL = arm(-1);
    const armR = arm(1);

    // Holt's Escapement and other shared bits stay inside their own groups.
    scene.add(root);
    return { root, space, hall, bay, planet, door, chunks, flash, fire, smoke, sparks, parts, tubes, fluid, bubbles, hands, armL, armR };
  }

  // ---- borrowed lights ----
  let lightsBorrowed = false;
  function light(i, x, y, z, color, intensity, distance = 18) {
    const l = lighting?.pointLights?.[i];
    if (!l) return;
    lightsBorrowed = true;
    l.position.set(x, y, z);
    l.color.set(color);
    l.intensity = intensity;
    l.distance = distance;
    l.decay = 2;
  }

  function updateHall(t) {
    const b = t - BLAST_T;
    const after = b >= 0;
    const alarm = after ? (Math.sin(t * 7) > 0 ? 1 : 0.12) : 0.12;
    mats.lamp.emissiveIntensity = 4 * alarm;
    const fly = after ? Math.min(1, b / 0.7) : 0;
    rt.door.position.set(-5.2 * fly, 1.9 + Math.sin(fly * Math.PI) * 1.6 - 1.7 * fly, -12 + 4 * fly);
    rt.door.rotation.set((fly * Math.PI) / 2, fly * 0.7, fly * 0.25);
    for (const c of rt.chunks) {
      c.visible = after;
      const u = clamp01(b / (0.7 + c.userData.lift * 0.15));
      c.position.set(c.userData.to.x * u, c.userData.to.y + Math.sin(u * Math.PI) * c.userData.lift + (1 - u) * 1.4, -12 + (c.userData.to.z + 12) * u);
      c.rotation.set(c.userData.spin * u, c.userData.spin * 0.6 * u, 0);
    }
    rt.flash.visible = after && b < 0.7;
    if (rt.flash.visible) {
      rt.flash.position.set(0, 1.8, -11);
      rt.flash.scale.setScalar(4 + b * 22);
      flashMat.opacity = 1 - b / 0.7;
    }
    rt.fire.forEach((s, i) => {
      s.visible = after;
      if (!after) return;
      const burst = i < 9 && b < 1.4;
      const life = burst ? clamp01(b / 1.4) : ((b * (0.7 + hash(i) * 0.6) + hash(i + 7)) % 1);
      if (burst) {
        const r = smooth(b / 0.5) * 3.4;
        s.position.set((hash(i + 1) - 0.5) * r * 1.7, 1.6 + (hash(i + 2) - 0.3) * r, -10.6 + hash(i + 3) * r * 0.7);
        s.scale.setScalar(1.8 + r);
        s.material.opacity = 1 - life * 0.85;
      } else {
        // Five standing fires: flames are born low and wide, then stretch up and thin out.
        const k = i % 5;
        const size = 1 - life * 0.65;
        s.position.set([-4.4, -1.9, 2.0, 4.8, 0.4][k] + (hash(i + 1) - 0.5) * 0.9, 0.5 + life * 1.6, [-8.5, -11, -10.5, -7, -11.6][k] + (hash(i + 3) - 0.5) * 0.6);
        s.scale.set(1.5 * size, 2.2 * size, 1);
        s.material.opacity = Math.min(1, 1.5 * Math.sin(life * Math.PI));
      }
    });
    rt.smoke.forEach((s, i) => {
      s.visible = after && b > 0.15;
      if (!s.visible) return;
      const life = (b * 0.16 + hash(i + 40)) % 1;
      s.position.set((hash(i + 41) - 0.5) * 7, 0.6 + life * 4.2, -11.6 + hash(i + 42) * 2 + life * 4);
      s.scale.setScalar(1.6 + life * 3.2);
      s.material.opacity = 0.62 * Math.sin(life * Math.PI) * smooth(b);
    });
    const sp = rt.sparks.geometry.attributes.position;
    rt.sparks.visible = after;
    for (let i = 0; i < sp.count; i++) {
      // First a radial burst, then showers that keep falling from broken wiring.
      if (b < 1.6) {
        const k = Math.max(0, b);
        sp.setXYZ(i, (hash(i) - 0.5) * 12 * k, Math.max(0.03, 1.8 + hash(i + 1) * 6 * k - 6 * k * k), -11.4 + hash(i + 2) * 9 * k);
      } else {
        const life = (b * (0.9 + hash(i) * 0.5) + hash(i + 3)) % 1;
        const src = i % 3;
        sp.setXYZ(i, [-5.8, 5.8, 1.6][src] + (hash(i + 4) - 0.5) * 1.4 * life, Math.max(0.03, [3.2, 3.6, 4.2][src] - life * life * 4), [-6, -2, -11][src] + (hash(i + 5) - 0.5) * 1.4 * life);
      }
    }
    sp.needsUpdate = true;
    const boom = after ? Math.max(0, 1 - b / 0.8) : 0;
    const flicker = after ? 0.8 + 0.2 * Math.sin(t * 23) * Math.sin(t * 37) : 0;
    light(0, 0, 2.2, BASE_Z - 9.5, '#ff7a26', 70 * flicker + 320 * boom, 24);
    light(1, -5, 3.2, BASE_Z - 2, '#ff1808', 55 * (after ? alarm : 0), 16);
    if (t > 12 && t < 19) light(2, 1.4, 2.8, BASE_Z - 2.6, '#b8cce0', 26, 14);
    else light(2, 2, 4.5, BASE_Z + 3, '#9fc4e0', after ? 22 : 45, 18);
    light(3, 5, 3.2, BASE_Z - 6, '#ff1808', 55 * (after ? 1.1 - alarm : 0), 16);
  }

  function updateBay(t, camera) {
    const alarm = Math.sin(t * 6) > 0 ? 1 : 0.15;
    mats.lamp.emissiveIntensity = 4 * alarm;
    const drain = smooth((t - DRAIN_T) / 2.0);
    rt.fluid.scale.y = Math.max(0.001, 1 - drain);
    rt.fluid.visible = drain < 0.99;
    const glass = rt.parts.PodGlass;
    if (glass) {
      const open = smooth((t - DRAIN_T - 1.4) / 1.4);
      glass.position.y = open * 2.05;
      glass.visible = open < 0.98 && t < FP_T;
    }
    const top = 0.4 + 1.98 * (1 - drain);
    const bp = rt.bubbles.geometry.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const y = 0.45 + ((t * (0.18 + hash(i) * 0.3) + hash(i + 1)) % 1) * Math.max(0, top - 0.5);
      const a = hash(i + 2) * Math.PI * 2 + Math.sin(t * 2 + i) * 0.1;
      const r = 0.2 + hash(i + 3) * 0.3;
      bp.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
    }
    bp.needsUpdate = true;
    rt.bubbles.visible = drain < 0.9 && t < FP_T;
    const fp = t >= FP_T;
    if (rt.parts.PodMask) rt.parts.PodMask.visible = !fp;
    if (rt.parts.PodHose) rt.parts.PodHose.visible = !fp;
    rt.tubes.forEach((tube) => (tube.visible = !fp));
    rt.hands.visible = fp;
    if (fp && camera) {
      rt.hands.position.copy(camera.position);
      rt.hands.quaternion.copy(camera.quaternion);
      const u = t - FP_T;
      const rise = smooth(u / 0.7);
      for (const [arm, s, at] of [[rt.armL, -1, 1.2], [rt.armR, 1, 2.0]]) {
        const yank = smooth((u - at) / 0.45);
        arm.position.set(s * (0.13 - 0.06 * smooth((u - at + 0.7) / 0.6) + 0.22 * yank), -0.32 + 0.22 * rise - 0.04 * yank, -0.42 + 0.07 * yank);
        arm.rotation.set(0.35, s * (0.35 - 0.5 * yank), s * -0.5 * yank);
      }
    }
    light(0, POD_X, 0.75, BASE_Z - 0.6, '#35e0e0', 9 * (1 - drain * 0.8), 8);
    light(1, POD_X - 3.4, 3.4, BASE_Z + 1, '#ff1808', 40 * alarm, 14);
    light(2, POD_X + 2.2, 3.2, BASE_Z + 2.4, '#ffd7b0', 26, 14);
    light(3, POD_X - 0.8, 3.0, BASE_Z - 3.2, '#62b8ff', 24, 10);
  }

  let current = 'space';
  return {
    load,
    begin() {
      if (!rt) rt = build();
      current = 'space';
    },
    show(name) {
      current = name;
    },
    update(t, camera) {
      if (!rt) return;
      rt.space.visible = current === 'space';
      rt.hall.visible = current === 'base';
      rt.bay.visible = current === 'pod';
      if (current !== 'pod') rt.hands.visible = false;
      if (current === 'space') rt.planet.rotation.y = 2.1 + t * 0.018;
      else if (current === 'base') updateHall(t);
      else updateBay(t, camera);
    },
    end() {
      if (!rt) return;
      scene.remove(rt.root);
      rt.root.traverse((o) => o.geometry?.dispose?.()); // sprites share one geometry, three re-uploads it
      rt = null;
      if (lightsBorrowed) {
        lightsBorrowed = false;
        lighting.setTimeline(lighting.timeline);
      }
    },
    /** Boot warmup: draw every intro material once so no program is compiled mid scene. */
    setWarmupVisible(visible, camera) {
      if (visible) {
        this.begin();
        for (const g of [rt.space, rt.hall, rt.bay, rt.hands]) g.visible = true;
        rt.hands.position.copy(camera.position);
        rt.root.traverse((o) => {
          o.visible = true;
          o.frustumCulled = false;
        });
      } else {
        this.end();
      }
    },
    get built() {
      return Boolean(rt);
    },
  };
}
