/**
 * What a tether crossing looks like: a flickering silhouette of the trooper where he is about to land, his
 * afterimages closing in on it, a ring that winds shut on the floor and a thin beam over his head, so the spot
 * reads from behind cover too. Then a burst when he arrives, or when the line snaps.
 *
 * Fixed pools and two shader programs, both drawn during warmup. The output is premultiplied: a dark body that
 * stands out against the bright library, with a rim over 1 that stands out in the dark lab.
 */
import * as THREE from 'three';
import { TETHER_TUNING } from './tether.js';

const GHOSTS = TETHER_TUNING.maxCrossings;
const BURSTS = 4;
const OUT_SECONDS = 0.16; // the silhouette giving way to the man
const TEAR_SECONDS = 0.34; // the same silhouette pulled apart by a snap
const BURST_SECONDS = 0.42;
const BEAM_H = 3.1;

const premultiplied = {
  transparent: true,
  premultipliedAlpha: true,
  depthWrite: false,
  toneMapped: false,
  fog: false,
};

function bodyMaterial(tint) {
  return new THREE.ShaderMaterial({
    name: 'TetherGhost',
    uniforms: {
      uTime: { value: 0 },
      uGather: { value: 0 }, // 0 torn apart, 1 whole
      uFade: { value: 1 },
      uTint: { value: new THREE.Color(...tint) },
    },
    vertexShader: /* glsl */ `
      attribute float aEcho; // 0 the silhouette, -1 and 1 its afterimages
      uniform float uTime; uniform float uGather;
      varying vec3 vNormal; varying vec3 vView; varying float vHeight; varying float vEcho;
      float h(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
      void main() {
        float loose = 1.0 - uGather;
        vec3 p = position + normal * (0.012 + 0.05 * loose);
        // Slices of him jump sideways, fewer and shorter as he firms up.
        float slice = floor(position.y * 11.0);
        float beat = floor(uTime * 22.0);
        float jump = h(slice * 3.7 + beat * 7.3);
        p.x += (step(0.72, jump) * (h(slice + beat) - 0.5)) * (0.1 + 0.55 * loose);
        p.x += aEcho * (0.06 + 0.95 * loose * loose);
        p.z -= abs(aEcho) * 0.5 * loose;
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vNormal = normalMatrix * normal; vView = -view.xyz; vHeight = position.y; vEcho = abs(aEcho);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uGather; uniform float uFade; uniform vec3 uTint;
      varying vec3 vNormal; varying vec3 vView; varying float vHeight; varying float vEcho;
      float h(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 1.7);
        float line = 0.72 + 0.28 * sin(vHeight * 90.0 - uTime * 34.0);
        float sweep = smoothstep(0.09, 0.0, abs(fract(vHeight * 0.55 - uTime * 2.1) - 0.5));
        float flicker = 0.7 + 0.3 * h(floor(uTime * 26.0)); // never dark: this is a warning
        float body = mix(0.42, 0.8, uGather);
        vec3 light = uTint * (0.3 + 2.9 * rim * line + 1.1 * sweep) + vec3(1.5, 1.35, 1.6) * rim * rim * uGather;
        float share = mix(1.0, 0.42, vEcho) * uFade * flicker;
        gl_FragColor = vec4(light * share, body * share);
      }`,
    ...premultiplied,
  });
}

function markMaterial(tint) {
  return new THREE.ShaderMaterial({
    name: 'TetherMark',
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0 }, // telegraph progress, or the age of a burst
      uBurst: { value: 0 }, // 0 mark, 1 arrival, 2 snap
      uFade: { value: 1 },
      uTint: { value: new THREE.Color(...tint) },
    },
    vertexShader: /* glsl */ `
      attribute float aPart; // 0 the ring on the floor, 1 the beam
      varying vec2 vUv; varying float vPart;
      void main() {
        vUv = uv; vPart = aPart;
        vec4 view;
        if (aPart > 0.5) {
          // Upright, and turned to the camera about its own axis.
          vec4 foot = modelMatrix * vec4(0.0, position.y, 0.0, 1.0);
          vec3 to = cameraPosition - foot.xyz;
          vec3 side = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-5, 0.0, 0.0));
          view = viewMatrix * vec4(foot.xyz + side * position.x, 1.0);
        } else view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uWind; uniform float uBurst; uniform float uFade; uniform vec3 uTint;
      varying vec2 vUv; varying float vPart;
      float h(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
      void main() {
        float glow; float dark;
        vec2 q = vUv * 2.0 - 1.0;
        float burst = step(0.5, uBurst);
        float gone = (1.0 - uWind) * (1.0 - uWind);
        if (vPart < 0.5) {
          float r = length(q);
          if (r > 1.0) discard;
          float a = atan(q.y, q.x) / 6.2831853 + 0.5;
          // An escapement wheel that winds shut; a burst throws it open.
          float at = mix(mix(0.92, 0.4, uWind), 0.2 + 0.75 * sqrt(uWind), burst);
          float wide = mix(0.05, 0.13 * gone + 0.01, burst);
          float hoop = smoothstep(wide, wide * 0.35, abs(r - at));
          float turn = floor(uTime * 15.0) / 15.0;
          float teeth = step(0.5, fract(a * 12.0 + turn)) * smoothstep(0.1, 0.05, abs(r - at - 0.09));
          float torn = mix(1.0, step(0.45, h(floor(a * 26.0))), step(1.5, uBurst));
          glow = (hoop + 0.8 * teeth * (1.0 - burst)) * torn;
          dark = max(smoothstep(0.24, 0.05, abs(r - at)) * 0.55, (1.0 - burst) * smoothstep(0.5, 0.0, r) * 0.6);
        } else {
          float x = abs(q.x);
          float top = 1.0 - vUv.y;
          float width = mix(0.16 + 0.22 * uWind, 0.95 * gone + 0.03, burst);
          float kink = (h(floor(vUv.y * 17.0) + floor(uTime * 24.0) * 5.0) - 0.5) * step(1.5, uBurst) * 0.7;
          x = abs(q.x + kink);
          glow = smoothstep(width, width * 0.2, x) * (0.35 + 0.65 * uWind * (1.0 - burst) + burst) * smoothstep(0.0, 0.22, top);
          dark = smoothstep(width * 2.2, width, x) * 0.42 * smoothstep(0.0, 0.22, top);
        }
        float share = uFade * mix(1.0, gone, burst);
        gl_FragColor = vec4((uTint * 2.6 + vec3(0.7)) * glow * share, clamp(dark + glow * 0.35, 0.0, 0.85) * share);
      }`,
    side: THREE.DoubleSide,
    ...premultiplied,
  });
}

/** The ring lies just over the floor, the beam stands on it. */
function markGeometry() {
  const position = [];
  const uv = [];
  const part = [];
  const quad = (corner, which) => {
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      position.push(...corner(u, v));
      uv.push(u, v);
      part.push(which);
    }
  };
  quad((u, v) => [(u - 0.5) * 2.6, 0.035, (0.5 - v) * 2.6], 0);
  quad((u, v) => [(u - 0.5) * 0.5, v * BEAM_H, 0], 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return g;
}

/** Freezes a posed skinned mesh into plain geometry, in the space of `root` (metres, feet at 0). */
export function bakePose(mesh, root) {
  const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
  const { bones, boneInverses } = mesh.skeleton;
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const skin = bones.map((bone, i) =>
    new THREE.Matrix4().copy(toRoot).multiply(bone.matrixWorld).multiply(boneInverses[i]).multiply(mesh.bindMatrix)
  );
  const pos = new Float32Array(position.count * 3);
  const nor = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const part = new THREE.Vector3();
  const sumP = new THREE.Vector3();
  const sumN = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i);
    sumP.set(0, 0, 0);
    sumN.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (w === 0) continue;
      const m = skin[skinIndex.getComponent(i, k)];
      sumP.addScaledVector(part.copy(p).applyMatrix4(m), w);
      sumN.addScaledVector(part.copy(n).transformDirection(m), w);
    }
    sumP.toArray(pos, i * 3);
    sumN.normalize().toArray(nor, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(mesh.geometry.index.clone());
  return g;
}

/** Three copies of a silhouette in one draw. */
function withEchoes(source) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', source.attributes.position);
  g.setAttribute('normal', source.attributes.normal);
  g.setIndex(source.index);
  g.setAttribute('aEcho', new THREE.InstancedBufferAttribute(new Float32Array([-1, 1, 0]), 1));
  g.instanceCount = 3;
  return g;
}

/**
 * @param {THREE.BufferGeometry} silhouette the trooper as he will land: metres, feet at 0, facing +Z
 * @param {number[]} tint linear
 * @param {number} sharedLayer the layer every camera draws, for warmup
 */
export function createTetherGhosts({ silhouette, tint, sharedLayer }) {
  const object = new THREE.Group();
  object.name = 'tether-ghosts';
  object.userData.skipAO = true;
  let bodyGeometry = withEchoes(silhouette);
  const marks = markGeometry();
  const bodyProto = bodyMaterial(tint);
  const markProto = markMaterial(tint);
  const materials = [];
  let clock = 0;
  let live = 0;

  function mesh(geometry, proto, name, order) {
    const material = proto.clone();
    materials.push(material);
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    m.renderOrder = order;
    m.frustumCulled = false;
    m.visible = false;
    m.userData.skipAO = true;
    object.add(m);
    return m;
  }
  const ghosts = Array.from({ length: GHOSTS }, (_, i) => ({
    body: mesh(bodyGeometry, bodyProto, `tether-ghost-${i}`, 7),
    mark: mesh(marks, markProto, `tether-mark-${i}`, 6),
    id: null,
    mode: 'off', // 'gather' | 'out' | 'tear'
    age: 0,
    seconds: 1,
  }));
  const bursts = Array.from({ length: BURSTS }, (_, i) => ({ mark: mesh(marks, markProto, `tether-burst-${i}`, 8), age: BURST_SECONDS }));

  const place = (m, at, layer) => {
    m.position.set(at.x, at.y, at.z);
    m.rotation.y = at.yaw ?? 0;
    m.layers.set(layer);
    m.visible = true;
  };
  function free(ghost) {
    ghost.id = null;
    ghost.mode = 'off';
    ghost.body.visible = ghost.mark.visible = false;
  }
  function draw(g) {
    const t = Math.min(1, g.age / g.seconds);
    const body = g.body.material.uniforms;
    const mark = g.mark.material.uniforms;
    body.uTime.value = mark.uTime.value = clock;
    if (g.mode === 'gather') {
      body.uGather.value = t * (2 - t);
      body.uFade.value = Math.min(1, 0.6 + t); // there from the first frame
      mark.uWind.value = t;
      mark.uFade.value = 1;
      return;
    }
    body.uGather.value = g.mode === 'tear' ? 1 - t : 1;
    body.uFade.value = 1 - t;
    g.mark.visible = false;
  }
  function burst(at, layer, kind) {
    const b = bursts.reduce((a, c) => (c.age > a.age ? c : a));
    b.age = 0;
    b.mark.material.uniforms.uBurst.value = kind;
    b.mark.material.uniforms.uWind.value = 0;
    b.mark.material.uniforms.uTime.value = clock;
    place(b.mark, at, layer);
    live = 1;
  }
  const find = (id) => ghosts.find((g) => g.id === id && g.mode === 'gather');

  return {
    object,
    /** The telegraph starts: `at` is { x, y, z, yaw }. */
    begin(id, at, layer, seconds) {
      const g = find(id) ?? ghosts.find((s) => s.mode === 'off') ?? ghosts.find((s) => s.mode !== 'gather');
      if (!g) return false;
      Object.assign(g, { id, mode: 'gather', age: 0, seconds });
      place(g.body, at, layer);
      place(g.mark, at, layer);
      draw(g);
      live = 1;
      return true;
    },
    /** He is through: the silhouette gives way to the man. */
    arrive(id, at, layer) {
      const g = find(id);
      if (g) Object.assign(g, { mode: 'out', age: 0, seconds: OUT_SECONDS });
      burst(at, layer, 1);
    },
    /** The line snapped: the silhouette is torn apart round him, in the era he never left. */
    snap(id, at, layer) {
      const g = find(id);
      if (g) {
        Object.assign(g, { mode: 'tear', age: 0, seconds: TEAR_SECONDS });
        place(g.body, at, layer);
        draw(g);
      }
      burst(at, layer, 2);
    },
    cancel(id) {
      const g = find(id);
      if (g) free(g);
    },
    clear() {
      for (const g of ghosts) free(g);
      for (const b of bursts) {
        b.age = BURST_SECONDS;
        b.mark.visible = false;
      }
      live = 0;
    },
    tick(dt) {
      if (!live) return;
      clock = (clock + dt) % 1000;
      live = 0;
      for (const g of ghosts) {
        if (g.mode === 'off') continue;
        g.age += dt;
        if (g.mode !== 'gather' && g.age >= g.seconds) free(g);
        else {
          draw(g);
          live = 1;
        }
      }
      for (const b of bursts) {
        if (b.age >= BURST_SECONDS) continue;
        b.age += dt;
        b.mark.visible = b.age < BURST_SECONDS;
        b.mark.material.uniforms.uWind.value = Math.min(1, b.age / BURST_SECONDS);
        b.mark.material.uniforms.uTime.value = clock;
        live = 1;
      }
    },
    /** Replaces the silhouette (a lighter mesh came in). */
    setSilhouette(next) {
      const old = bodyGeometry;
      bodyGeometry = withEchoes(next);
      for (const g of ghosts) g.body.geometry = bodyGeometry;
      old.dispose();
    },
    /** One of each in front of the camera, so both programs exist before the first crossing. */
    setWarmupVisible(visible, eye, forward) {
      this.clear();
      if (!visible) return;
      const at = { x: eye.x + forward.x * 4, y: eye.y + forward.y * 4 - 1, z: eye.z + forward.z * 4, yaw: 0 };
      place(ghosts[0].body, at, sharedLayer);
      place(ghosts[0].mark, at, sharedLayer);
    },
    getState: () => ({
      ghosts: ghosts.filter((g) => g.mode === 'gather').map((g) => ({ id: g.id, progress: Number(Math.min(1, g.age / g.seconds).toFixed(3)) })),
      bursts: bursts.filter((b) => b.age < BURST_SECONDS).length,
    }),
    dispose() {
      bodyGeometry.dispose();
      marks.dispose();
      for (const m of [...materials, bodyProto, markProto]) m.dispose();
    },
  };
}
