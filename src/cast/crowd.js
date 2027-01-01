/**
 * People who are only there: standing about, or walking a path. Never hittable and never in the enemy list.
 *
 * Everybody is an instance of one light figure in one draw, with the walk in the vertex shader and the stride tied
 * to the ground covered. The nearest ones are swapped for skinned bodies when the cast has prepared them.
 *
 * createCrowd({ count, era, places | path, seed, ... })
 *   places: [{ x, y, z, yaw, s, pose }]. s is the size (a child about 0.66). pose is a name from actorPoses.js.
 *   path:   [[x, y, z], ...] or [{ x, y, z }, ...], the middle of the way, `width` metres of it in use.
 *           With setProgress(k) it is one column: at 0 its tail is on the first point, at 1 its head on the last.
 *           It walks there no faster than `speed`, and stands when it has arrived. setProgress(null), as it
 *           starts out: passers-by, both ways unless `twoWay: false`, in and out at the ends of the path.
 *   near:   how many skinned bodies at most (24).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPoser } from '../cinematics/actorPoses.js';
import { LAYER_NOW, LAYER_THEN } from '../world/layers.js';
import { CROWD_LOOKS } from './crowdLooks.js';

/** Metres that one full walk cycle (two steps) covers, for somebody 1.8 m tall. */
const STRIDE = 1.42;
const NEAR_IN = 13;
const NEAR_OUT = 15;
const SHARE = { High: 1, Medium: 0.7, Low: 0.4 };
const NEAR_SHARE = { High: 1, Medium: 0.67, Low: 0.33 };

export function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A path measured by distance walked. at(d, side, out): out = [x, y, z, yaw]. No allocation. */
export function measurePath(points) {
  const p = points.map((q) => (Array.isArray(q) ? q : [q.x, q.y ?? 0, q.z]));
  const start = [0];
  for (let i = 1; i < p.length; i++) start.push(start[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]));
  const length = start.at(-1);
  return {
    length,
    at(d, side, out) {
      const k = Math.min(length, Math.max(0, d));
      let i = 1;
      while (i < p.length - 1 && start[i] < k) i++;
      const run = start[i] - start[i - 1] || 1;
      const t = (k - start[i - 1]) / run;
      const [a, b] = [p[i - 1], p[i]];
      // Round the corners: the heading turns over the last and first 1.5 m of a leg.
      let dx = (b[0] - a[0]) / run;
      let dz = (b[2] - a[2]) / run;
      const turn = Math.min(1.5, run / 2);
      const next = p[i + 1];
      const before = p[i - 2];
      if (next && start[i] - k < turn) {
        const r = Math.hypot(next[0] - b[0], next[2] - b[2]) || 1;
        const w = 0.5 * (1 - (start[i] - k) / turn);
        dx += ((next[0] - b[0]) / r - dx) * w;
        dz += ((next[2] - b[2]) / r - dz) * w;
      } else if (before && k - start[i - 1] < turn) {
        const r = Math.hypot(a[0] - before[0], a[2] - before[2]) || 1;
        const w = 0.5 * (1 - (k - start[i - 1]) / turn);
        dx += ((a[0] - before[0]) / r - dx) * w;
        dz += ((a[2] - before[2]) / r - dz) * w;
      }
      const n = Math.hypot(dx, dz) || 1;
      dx /= n;
      dz /= n;
      out[0] = a[0] + (b[0] - a[0]) * t + dz * side;
      out[1] = a[1] + (b[1] - a[1]) * t;
      out[2] = a[2] + (b[2] - a[2]) * t - dx * side;
      out[3] = Math.atan2(dx, dz);
      return out;
    },
  };
}

/** One figure, 1.8 m, about 700 triangles. uv.x: coat 0, skin 1, hair 2, legs 3, shoes 4, scarf 5, load 6. uv.y: limb. */
function figureGeometry() {
  const parts = [];
  const add = (g, mark, limb, x, y, z, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(sx, sy, sz)));
    flat.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: flat.attributes.position.count * 2 }, (_, i) => (i % 2 ? limb : mark)), 2));
    parts.push(flat);
  };
  const lathe = (pts, seg = 10) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  // Body and the skirts of the coat, which the shader draws up on whoever wears a jacket.
  add(lathe([[0.175, 0.86], [0.165, 0.98], [0.16, 1.1], [0.185, 1.28], [0.19, 1.38], [0.13, 1.46], [0.06, 1.51]]), 0, 0, 0, 0, 0, 0, 0, 1.12, 1, 0.74);
  add(lathe([[0.215, 0.42], [0.205, 0.62], [0.18, 0.86], [0.165, 1.0]]), 0, 5, 0, 0, 0, 0, 0, 1.1, 1, 0.84);
  for (const s of [1, -1]) {
    const leg = s > 0 ? 1 : 2;
    const arm = s > 0 ? 3 : 4;
    add(new THREE.CapsuleGeometry(0.074, 0.34, 2, 7), 3, leg, s * 0.092, 0.68, 0);
    add(new THREE.CapsuleGeometry(0.056, 0.32, 2, 7), 3, leg, s * 0.092, 0.29, 0);
    add(new THREE.SphereGeometry(0.068, 7, 5), 4, leg, s * 0.095, 0.055, 0.05, 0, 0, 0.82, 0.72, 1.75);
    add(new THREE.CapsuleGeometry(0.054, 0.23, 2, 6), 0, arm, s * 0.228, 1.25, 0, 0, s * 0.14);
    add(new THREE.CapsuleGeometry(0.043, 0.2, 2, 6), 0, arm, s * 0.258, 0.99, 0.03, -0.24, s * 0.05);
    add(new THREE.SphereGeometry(0.043, 6, 5), 1, arm, s * 0.262, 0.835, 0.075, 0, 0, 0.7, 1.35, 0.9);
  }
  add(new THREE.CylinderGeometry(0.05, 0.058, 0.12, 7), 1, 0, 0, 1.52, 0.01);
  add(new THREE.SphereGeometry(0.1, 11, 9), 1, 6, 0, 1.665, 0.02, 0, 0, 0.8, 1.16, 0.98);
  add(new THREE.SphereGeometry(0.019, 5, 4), 1, 6, 0, 1.655, 0.122);
  add(new THREE.SphereGeometry(0.11, 11, 7, 0, Math.PI * 2, 0, 1.7), 2, 6, 0, 1.69, -0.004, -0.45, 0, 0.84, 1.08, 1.02);
  add(new THREE.SphereGeometry(0.052, 7, 5), 2, 7, 0, 1.69, -0.12);
  add(new THREE.TorusGeometry(0.075, 0.033, 5, 10), 5, 8, 0, 1.515, 0.012, Math.PI / 2 - 0.12);
  add(new THREE.SphereGeometry(0.17, 8, 6), 6, 9, 0, 1.24, -0.225, 0, 0, 0.95, 1.25, 0.62);
  const g = mergeGeometries(parts);
  parts.forEach((q) => q.dispose());
  return g;
}

function figureMaterial(uniforms) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, envMapIntensity: 0.7 });
  material.name = 'cast-crowd';
  material.customProgramCacheKey = () => 'sh-cast-crowd';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uCrouch;
        attribute vec4 aCoat;  // colour, length of the coat
        attribute vec4 aLegs;  // colour, what they carry and wear: 1 bun, 2 scarf, 4 bundle
        attribute vec4 aSkin;  // skin, hair packed
        attribute vec3 aGait;  // phase, how much of a walk, a number of their own
        varying vec4 vCoat; varying vec4 vLegs; varying vec4 vSkin; varying float vPart;
        void cTurn(inout vec3 p, inout vec3 n, vec2 hinge, float a) {
          float s = sin(a), c = cos(a);
          vec2 q = p.yz - hinge;
          p.yz = hinge + vec2(c * q.x - s * q.y, s * q.x + c * q.y);
          n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z);
        }
        void cWalk(inout vec3 p, inout vec3 n) {
          float limb = floor(uv.y + 0.5), ph = aGait.x * 6.2832, k = aGait.y;
          float wear = floor(aLegs.w + 0.5);
          if (limb == 1.0 || limb == 2.0) {
            float own = ph + (limb == 2.0 ? 3.14159 : 0.0);
            float knee = 0.08 + 0.95 * max(0.0, sin(own + 0.75)) * step(0.0, cos(own + 0.55) + 0.55);
            if (p.y < 0.5) cTurn(p, n, vec2(0.5, 0.0), -knee * k * smoothstep(0.55, 0.42, p.y));
            cTurn(p, n, vec2(0.9, 0.0), 0.44 * sin(own) * k + 0.05 * k);
          } else if (limb == 3.0 || limb == 4.0) {
            float own = ph + (limb == 3.0 ? 3.14159 : 0.0);
            cTurn(p, n, vec2(1.38, 0.0), 0.36 * sin(own) * k);
          } else if (limb == 5.0) {
            float hang = smoothstep(1.0, 0.42, p.y);
            p.y = mix(1.0, p.y, max(aCoat.w, 0.18));
            p.z += hang * k * 0.05 * sin(ph * 2.0) * aCoat.w;
            p.xz *= 1.0 + 0.1 * k * hang * aCoat.w;
          } else if (limb == 6.0) {
            // A child's head is large for the body.
            float grow = 1.0 + 0.55 * clamp(0.92 - length(instanceMatrix[1].xyz), 0.0, 0.4);
            p = vec3(0.0, 1.53, 0.01) + (p - vec3(0.0, 1.53, 0.01)) * grow;
          } else if (limb == 7.0) p = mix(vec3(0.0, 1.66, 0.0), p, mod(wear, 2.0));
          else if (limb == 8.0) p = mix(vec3(0.0, 1.45, 0.0), p, mod(floor(wear / 2.0), 2.0));
          else if (limb == 9.0) p = mix(vec3(0.0, 1.2, 0.0), p, mod(floor(wear / 4.0), 2.0));
          float hi = smoothstep(0.7, 1.5, p.y), rest = 1.0 - k, mine = aGait.z * 40.0;
          // Walking: up and down twice a cycle. Standing: the weight goes from foot to foot, the head looks about.
          p.y += k * 0.022 * cos(ph * 2.0);
          p.x += hi * (k * 0.018 * sin(ph) + rest * 0.02 * sin(uTime * 0.55 + mine));
          p.z += hi * (k * 0.035 + rest * 0.008 * sin(uTime * 1.3 + mine));
          if (limb >= 6.0 && limb < 8.0) {
            float look = rest * 0.55 * sin(uTime * 0.31 + mine) * sin(uTime * 0.13 + mine * 1.7);
            float s = sin(look), c = cos(look);
            p.xz = vec2(c * p.x + s * p.z, -s * p.x + c * p.z);
          }
          float low = uCrouch * smoothstep(0.25, 0.95, p.y);
          p.y -= low * 0.42;
          p.z += uCrouch * 0.16 * smoothstep(0.9, 1.6, p.y);
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 cPos = position;
        cWalk(cPos, objectNormal);
        vCoat = aCoat; vLegs = aLegs; vSkin = aSkin; vPart = uv.x;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = cPos;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vCoat; varying vec4 vLegs; varying vec4 vSkin; varying float vPart;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 cHair = mix(vec3(0.012, 0.008, 0.006), vec3(0.26, 0.24, 0.22), vSkin.w);
        diffuseColor.rgb = vPart < 0.5 ? vCoat.rgb : vPart < 1.5 ? vSkin.rgb : vPart < 2.5 ? cHair : vPart < 3.5 ? vLegs.rgb
          : vPart < 4.5 ? vec3(0.035, 0.024, 0.017) : vPart < 5.5 ? mix(vLegs.rgb, vec3(0.5, 0.22, 0.09), 0.55) : vec3(0.16, 0.13, 0.09);`);
  };
  return material;
}

export function createCrowd({ count = 0, era = 'then', places = null, path = null, seed = 1, width = 3.2, speed = 1.25, twoWay = true, near = 24 } = {}, getStudio = () => null) {
  const when = era === 1 || era === 'now' ? 'now' : 'then';
  const layer = when === 'now' ? LAYER_NOW : LAYER_THEN;
  const looks = CROWD_LOOKS[when];
  const rand = seeded(seed);
  const total = places ? (count ? Math.min(count, places.length) : places.length) : count;
  const way = path ? measurePath(path) : null;
  const group = new THREE.Group();
  group.name = 'crowd';

  const uniforms = { uTime: { value: 0 }, uCrouch: { value: 0 } };
  const geometry = figureGeometry();
  const material = figureMaterial(uniforms);
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, total));
  mesh.name = 'crowd-figures';
  mesh.count = total;
  mesh.layers.set(layer);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);

  // One row per person. Shuffled, so that a smaller share of them still fills the whole place.
  const spot = new Float32Array(total * 4); // x, y, z, yaw
  const size = new Float32Array(total);
  const lane = new Float32Array(total); // metres to the side of the path
  const place = new Float32Array(total); // place in the column, or distance along the way
  const pace = new Float32Array(total); // 1 or -1 along the way, times their own speed
  const look = new Uint8Array(total);
  const body = new Int16Array(total).fill(-1); // index of the skinned body they have, if any
  const poses = new Array(total).fill('stand');
  const gait = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, total) * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const order = Array.from({ length: total }, (_, i) => i);
  for (let i = total - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const lanes = Math.max(1, Math.round(width / 0.85));
  const column = way ? Math.min(way.length * 0.75, (total / lanes) * 0.95) : 0;
  {
    const coat = new Float32Array(Math.max(1, total) * 4);
    const legs = new Float32Array(Math.max(1, total) * 4);
    const skin = new Float32Array(Math.max(1, total) * 4);
    const c = new THREE.Color();
    for (let i = 0; i < total; i++) {
      const n = order[i];
      const child = places?.[n].s ? places[n].s < 0.8 : rand() < 0.14;
      size[i] = places?.[n].s ?? (child ? 0.58 + rand() * 0.16 : 0.92 + rand() * 0.1);
      look[i] = Math.floor(rand() * looks.length);
      const { far } = looks[look[i]];
      c.set(far.coat).toArray(coat, i * 4);
      coat[i * 4 + 3] = child ? 0 : far.long;
      c.set(far.legs).toArray(legs, i * 4);
      const load = when === 'now' ? 0.55 : 0.06;
      legs[i * 4 + 3] = (rand() < 0.4 ? 1 : 0) + (rand() < (when === 'now' ? 0.2 : 0.5) ? 2 : 0) + (!child && rand() < load ? 4 : 0);
      c.set(far.skin).toArray(skin, i * 4);
      skin[i * 4 + 3] = Math.min(1, c.set(far.hair).g * 2.6);
      gait.setXYZ(i, rand(), 0, rand());
      if (places) {
        const p = places[n];
        spot.set([p.x, p.y ?? 0, p.z, p.yaw ?? 0], i * 4);
        poses[i] = p.pose ?? 'stand';
      } else {
        const row = Math.floor(n / lanes);
        lane[i] = lanes > 1 ? ((n % lanes) / (lanes - 1) - 0.5) * (width - 0.5) + (rand() - 0.5) * 0.3 : 0;
        place[i] = (row + 0.25 + rand() * 0.5) / Math.max(1, Math.ceil(total / lanes));
        pace[i] = (twoWay && lane[i] < 0 ? -1 : 1) * (0.85 + rand() * 0.35) * (child ? 0.95 : 1);
      }
    }
    geometry.setAttribute('aCoat', new THREE.InstancedBufferAttribute(coat, 4));
    geometry.setAttribute('aLegs', new THREE.InstancedBufferAttribute(legs, 4));
    geometry.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 4));
    geometry.setAttribute('aGait', gait);
  }

  const player = { x: 0, y: -1e4, z: 0 };
  let shown = total;
  let nearMax = near;
  let goal = null; // where the column should be, null for passers-by
  let head = 0; // where it is
  let time = 0;
  let turn = 0;
  const rigs = [];
  const at = [0, 0, 0, 0];

  const matrix = mesh.instanceMatrix.array;
  function setMatrix(i, k) {
    const s = size[i] * k;
    const yaw = spot[i * 4 + 3];
    const [sin, cos, o] = [Math.sin(yaw) * s, Math.cos(yaw) * s, i * 16];
    matrix[o] = cos;
    matrix[o + 2] = -sin;
    matrix[o + 5] = s;
    matrix[o + 8] = sin;
    matrix[o + 10] = cos;
    matrix[o + 12] = spot[i * 4];
    matrix[o + 13] = spot[i * 4 + 1];
    matrix[o + 14] = spot[i * 4 + 2];
    matrix[o + 15] = 1;
  }

  function move(dt) {
    if (!way) return;
    let gone = 0;
    if (goal !== null) {
      const to = column + goal * (way.length - column);
      gone = Math.max(-speed * 1.5 * dt, Math.min(speed * 1.5 * dt, (to - head) * Math.min(1, dt * 2)));
      if (Math.abs(to - head) < 0.01) gone = 0;
      head += gone;
    }
    const walk = Math.min(1, Math.abs(gone) / Math.max(1e-5, speed * dt * 0.8));
    for (let i = 0; i < shown; i++) {
      let ahead = 1;
      let step = gone;
      let d = head - place[i] * column;
      if (goal === null) {
        step = pace[i] * speed * dt;
        place[i] += step / way.length;
        place[i] -= Math.floor(place[i]);
        d = place[i] * way.length;
        ahead = pace[i] < 0 ? -1 : 1;
      }
      way.at(d, lane[i], at);
      const o = i * 4;
      spot[o] = at[0];
      spot[o + 1] = at[1];
      spot[o + 2] = at[2];
      spot[o + 3] = ahead < 0 ? at[3] + Math.PI : at[3];
      const g = i * 3;
      gait.array[g] = (gait.array[g] + Math.abs(step) / (STRIDE * size[i])) % 1;
      gait.array[g + 1] += ((goal === null ? 1 : walk) - gait.array[g + 1]) * Math.min(1, dt * 6);
      // In and out at the ends of the way.
      setMatrix(i, body[i] >= 0 ? 0 : goal === null ? Math.min(1, d / 0.7, (way.length - d) / 0.7) : 1);
    }
    gait.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
  }

  const distance = (i) => {
    const o = i * 4;
    return Math.hypot(spot[o] - player.x, (spot[o + 1] - player.y) * 2, spot[o + 2] - player.z);
  };

  function giveBack(rig) {
    const i = rig.who;
    rig.who = -1;
    rig.root.visible = false;
    rig.poser?.release();
    rig.poser = null;
    if (i < 0) return;
    body[i] = -1;
    setMatrix(i, 1);
    mesh.instanceMatrix.needsUpdate = true;
  }

  function take(rig, i, bodies) {
    const b = bodies[look[i]];
    rig.who = i;
    rig.bodies = bodies;
    rig.mesh.geometry = b.geometry;
    rig.mesh.material = b.material;
    rig.root.scale.setScalar(size[i]);
    rig.root.visible = true;
    rig.mixer.stopAllAction();
    rig.walk = null;
    if (way) {
      rig.walk = rig.mixer.clipAction(rig.clips.walk);
      rig.stand = rig.mixer.clipAction(rig.clips.stand);
      rig.walk.play();
      rig.stand.play();
    } else {
      const still = rig.mixer.clipAction(rig.clips.stand);
      still.play();
      rig.mixer.update(0);
      rig.poser = createPoser(rig.root);
      rig.poser?.set(poses[i]);
    }
    body[i] = rigs.indexOf(rig);
    rig.fresh = true;
    setMatrix(i, 0);
    mesh.instanceMatrix.needsUpdate = true;
  }

  function pickNear() {
    const studio = getStudio();
    const bodies = studio?.crowdBodies(when);
    if (!bodies) {
      for (const rig of rigs) if (rig.who >= 0) giveBack(rig);
      return;
    }
    while (rigs.length < near) {
      const rig = Object.assign(studio.createRig(), { who: -1, clips: { walk: studio.clip('Walk'), stand: studio.clip('Idle_Gun') } });
      rig.root.visible = false;
      rig.root.traverse((o) => o.layers.set(layer));
      group.add(rig.root);
      rigs.push(rig);
    }
    let used = 0;
    let far = null;
    let farAt = 0;
    for (const rig of rigs) {
      if (rig.who < 0) continue;
      const d = distance(rig.who);
      if (d > NEAR_OUT || rig.who >= shown || used >= nearMax || rig.bodies !== bodies || uniforms.uCrouch.value > 0.02) giveBack(rig);
      else {
        used += 1;
        if (d > farAt) [far, farAt] = [rig, d];
      }
    }
    if (uniforms.uCrouch.value > 0.02) return;
    // One change a frame is plenty, the nearest who has no body yet.
    let best = -1;
    let bestAt = NEAR_IN;
    for (let i = 0; i < shown; i++) {
      if (body[i] >= 0) continue;
      const d = distance(i);
      if (d < bestAt) [best, bestAt] = [i, d];
    }
    if (best < 0) return;
    if (used >= nearMax) {
      if (!far || farAt < bestAt + 1.5) return;
      giveBack(far);
    }
    take(rigs.find((r) => r.who < 0), best, bodies);
  }

  function poseNear(dt) {
    turn += 1;
    for (let r = 0; r < rigs.length; r++) {
      const rig = rigs[r];
      const i = rig.who;
      if (i < 0) continue;
      const o = i * 4;
      rig.root.position.set(spot[o], spot[o + 1], spot[o + 2]);
      rig.root.rotation.y = spot[o + 3];
      rig.owed = (rig.owed ?? 0) + dt;
      // Close ones every frame, the others in turn.
      const close = distance(i);
      if (!rig.fresh && close > 5 && (turn + r) % (close > 9 ? 4 : 2)) continue;
      if (rig.poser) {
        // Somebody walks up: they look, for a while.
        const seen = close < 3.2 && Math.sin(time * 0.4 + i) > -0.3;
        if (seen) at[0] = player.x, at[1] = player.y + 1.6, at[2] = player.z;
        rig.poser.look(seen ? (rig.eye ??= [0, 0, 0]) : null);
        if (seen) rig.eye[0] = at[0], rig.eye[1] = at[1], rig.eye[2] = at[2];
        rig.poser.update(rig.owed);
      } else {
        const k = gait.array[i * 3 + 1];
        rig.walk.time = gait.array[i * 3] * rig.clips.walk.duration;
        rig.walk.setEffectiveWeight(k);
        rig.stand.setEffectiveWeight(1 - k);
        rig.walk.setEffectiveTimeScale(0);
        rig.mixer.update(rig.owed);
      }
      rig.owed = 0;
      rig.fresh = false;
    }
  }

  function tick(dt) {
    time += dt;
    uniforms.uTime.value = time;
    if (total === 0 || !group.visible) return;
    move(dt);
    pickNear();
    poseNear(dt);
  }

  if (way && goal === null) head = column;
  for (let i = 0; i < total; i++) setMatrix(i, 1);
  move(0);

  return {
    mesh: group,
    /** Where the player is: the people round this point get the good bodies. */
    setPlayer(pos) {
      player.x = pos.x;
      player.y = pos.y;
      player.z = pos.z;
    },
    /** true or 'Low' 40 percent, 'Medium' 70, false or 'High' everybody. */
    setLow(low) {
      const tier = low === true ? 'Low' : SHARE[low] ? low : 'High';
      shown = Math.round(total * SHARE[tier]);
      nearMax = Math.round(near * NEAR_SHARE[tier]);
      mesh.count = shown;
      mesh.castShadow = tier !== 'Low';
      for (const rig of rigs) rig.mesh.castShadow = tier !== 'Low';
    },
    setProgress(k) {
      const first = goal === null && k !== null;
      goal = k === null ? null : Math.min(1, Math.max(0, k));
      if (first && way) head = column + goal * (way.length - column);
    },
    /** 0 upright, 1 down with their heads in. */
    setCrouch(k) {
      uniforms.uCrouch.value = Math.min(1, Math.max(0, k));
    },
    step: tick,
    tick,
    getState: () => ({ total, shown, near: rigs.filter((r) => r.who >= 0).length }),
    dispose() {
      for (const rig of rigs) {
        rig.mixer.stopAllAction();
        rig.mesh.skeleton.dispose();
      }
      rigs.length = 0;
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
