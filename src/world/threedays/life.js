/** What moves in level 11 besides the people: two trams on one line, gulls, a dog. Nothing is allocated in a tick. */
import * as THREE from 'three';
import { T, prefab } from '../transit/build.js';
import { tramCar } from '../transit/tramway.js';
import { PEOPLE, SEA_Y, TRAM, TRAM_PATH, X } from './layout.js';

/** The line as a length: at(s, out) gives { x, z, yaw }. */
export function measureLine(path = TRAM_PATH) {
  const at = [0];
  for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
  return {
    length: at.at(-1),
    at(s, out) {
      const d = Math.min(at.at(-1), Math.max(0, s));
      let i = 1;
      while (i < at.length - 1 && at[i] < d) i += 1;
      const [a, b] = [path[i - 1], path[i]];
      const k = (d - at[i - 1]) / (at[i] - at[i - 1]);
      out.x = a.x + (b.x - a.x) * k;
      out.z = a.z + (b.z - a.z) * k;
      out.yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
      return out;
    },
  };
}

/**
 * Two trams that share the line and run the same way at the same time, so they never meet. A tram that has him ahead
 * of it stops, and rings. Each carries a body in the collision world.
 */
export function createTrams({ kit, mats, world }) {
  const line = measureLine();
  const split = line.length * 0.37;
  const cars = [0, 1].map((i) => ({
    from: i ? split : 0, to: i ? line.length : line.length - split, s: i ? split + 40 : 120, dir: 1, wait: 0, speed: TRAM.speed, held: false, x: 0, z: 0, yaw: 0,
    box: world.addBox(0, 0, 0, 1, 3, 1, { id: `l11-tram-${i}`, tag: 'tram' }),
  }));
  const ease = new THREE.Vector3();
  const [p, q, s, m4] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1), new THREE.Matrix4()];
  const UP = new THREE.Vector3(0, 1, 0);
  const meshes = ['tramMaroon', 'tramGreen'].flatMap((paint, i) => prefab(kit, mats, (b) => tramCar(b, paint)).map((part) => {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, 1);
    mesh.layers.mask = part.layer;
    Object.assign(mesh, { name: `l11-tram-${i}`, castShadow: part.castShadow, receiveShadow: part.receiveShadow, frustumCulled: false });
    mesh.userData.car = i;
    return mesh;
  }));
  let bell = null;
  function place() {
    for (const c of cars) {
      line.at(c.s, c);
      const [hx, hz] = [Math.abs(Math.cos(c.yaw)) * 6.3 + Math.abs(Math.sin(c.yaw)) * 1.25, Math.abs(Math.sin(c.yaw)) * 6.3 + 1.25];
      Object.assign(c.box, { minX: c.x - hx, maxX: c.x + hx, minZ: c.z - hz, maxZ: c.z + hz });
    }
    for (const mesh of meshes) {
      const c = cars[mesh.userData.car];
      mesh.setMatrixAt(0, m4.compose(p.set(c.x, 0, c.z), q.setFromAxisAngle(UP, c.yaw), s));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  place();
  return {
    meshes, cars,
    onBell: (fn) => (bell = fn),
    /** `player`: whoever must not be run over, or null. */
    tick(dt, player) {
      for (const c of cars) {
        if (c.wait > 0) {
          if ((c.wait -= dt) <= 0) bell?.(c);
          continue;
        }
        let held = false;
        if (player) {
          ease.set(player.x - c.x, 0, player.z - c.z);
          const [along, aside] = [ease.x * Math.cos(c.yaw) - ease.z * Math.sin(c.yaw), Math.abs(ease.x * Math.sin(c.yaw) + ease.z * Math.cos(c.yaw))];
          held = along * c.dir > 0 && along * c.dir < 6.3 + 9 && aside < 1.25 + 1.5;
        }
        if (held && !c.held) bell?.(c);
        c.held = held;
        c.speed += Math.sign((held ? 0 : TRAM.speed) - c.speed) * Math.min(Math.abs((held ? 0 : TRAM.speed) - c.speed), dt * (held ? 7 : 1.6));
        c.s += c.dir * c.speed * dt;
        if ((c.dir > 0 && c.s >= c.to) || (c.dir < 0 && c.s <= c.from)) {
          c.s = c.dir > 0 ? c.to : c.from;
          c.dir = -c.dir;
          c.wait = 7;
          c.speed = 0;
        }
      }
      place();
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
    },
  };
}

/** Gulls: two triangles a wing, round and round over the water, all of it in the vertex shader. */
export function createGulls({ timeUniform, count = 34 }) {
  const wing = (k) => [0, 0, 0.17, 0, 0, -0.2, k * 0.5, 0.06, 0.0, k * 0.5, 0.06, 0.0, 0, 0, -0.2, k * 0.44, 0.05, -0.16, k * 0.5, 0.06, 0.0, k * 0.44, 0.05, -0.16, k * 1.02, 0, -0.18];
  const body = [0, 0.03, 0.34, 0.07, 0, -0.1, -0.07, 0, -0.1, 0, -0.06, 0.05, 0.07, 0, -0.1, 0, 0.0, -0.42];
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...wing(1), ...wing(-1), ...body], 3));
  const seeds = new Float32Array(count * 4);
  const rnd = (i, k) => ((Math.sin(i * 91.7 + k * 47.3) * 43758.5453) % 1 + 1) % 1;
  for (let i = 0; i < count; i++) {
    const x = 20 + (i / count) * 450;
    seeds.set([X(x), SEA_Y + 9 + rnd(i, 1) * 15, (x > 232 && i % 2 ? -1 : 1) * (26 + rnd(i, 2) * 26), rnd(i, 3)], i * 4);
  }
  geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const light = { value: new THREE.Color('#f2f0ea') };
  const material = new THREE.ShaderMaterial({
    name: 'MerrowGulls', side: THREE.DoubleSide,
    uniforms: { uTime: timeUniform, uLight: light },
    vertexShader: `
attribute vec4 aAt; uniform float uTime; varying float vUp;
void main() {
  float r = aAt.w, t = uTime * (0.22 + 0.16 * r) + r * 40.0, turn = 7.0 + 12.0 * r;
  float glide = smoothstep(-0.2, 0.5, sin(t * 1.7 + r * 9.0));
  vec3 p = position * 1.15;
  p.y += abs(p.x) * sin(uTime * 7.5 + r * 30.0) * 0.55 * glide + abs(p.x) * 0.12;
  float a = -t;
  vec2 f = vec2(-sin(a), cos(a));
  vec3 w = vec3(f.y * p.x + f.x * p.z, p.y + p.x * 0.3, -f.x * p.x + f.y * p.z);
  vUp = 0.75 + 0.25 * step(0.0, p.y);
  w += aAt.xyz + vec3(cos(a) * turn, sin(t * 0.7) * 1.6, sin(a) * turn);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
    fragmentShader: `
uniform vec3 uLight; varying float vUp;
void main() {
  gl_FragColor = vec4(uLight * vUp, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'l11-gulls';
  mesh.layers.set(T);
  mesh.frustumCulled = false;
  mesh.userData.skipAO = true;
  return {
    mesh,
    setHour: (k) => light.value.set('#f2f0ea').multiplyScalar(k < 0.6 ? 0.9 : 0.9 - (k - 0.6) * 1.7),
    setLow: (low) => (geometry.instanceCount = low ? Math.round(count / 2) : count),
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/** Somebody here owns a dog. It runs rings on the grass and sits down between them. */
export function createDog() {
  const coat = new THREE.MeshStandardMaterial({ color: '#8a5a30', roughness: 0.95 });
  const pale = new THREE.MeshStandardMaterial({ color: '#e4d8c2', roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1c1613', roughness: 0.6 });
  const group = new THREE.Group();
  group.name = 'l11-dog';
  const geometries = [];
  const part = (geometry, material, x, y, z, parent = group, sx = 1, sy = 1, sz = 1) => {
    const mesh = new THREE.Mesh(geometry, material);
    geometries.push(geometry);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const trunk = new THREE.Group();
  group.add(trunk);
  part(new THREE.CapsuleGeometry(0.12, 0.36, 4, 10).rotateX(Math.PI / 2), coat, 0, 0.42, 0, trunk);
  part(new THREE.SphereGeometry(0.125, 10, 8), pale, 0, 0.41, 0.2, trunk, 0.9, 1.05, 0.9);
  const head = new THREE.Group();
  head.position.set(0, 0.57, 0.33);
  trunk.add(head);
  part(new THREE.SphereGeometry(0.1, 10, 8), coat, 0, 0.03, 0, head, 0.95, 0.95, 1.1);
  part(new THREE.CapsuleGeometry(0.045, 0.1, 3, 8).rotateX(Math.PI / 2), pale, 0, -0.01, 0.12, head);
  part(new THREE.SphereGeometry(0.024, 6, 5), dark, 0, 0.005, 0.21, head);
  for (const s of [-1, 1]) {
    part(new THREE.SphereGeometry(0.05, 6, 5), dark, s * 0.085, 0.05, -0.02, head, 0.45, 1.35, 0.9);
    part(new THREE.SphereGeometry(0.013, 5, 4), dark, s * 0.045, 0.055, 0.095, head);
  }
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.075, 0.36, sz * 0.18);
    group.add(hip);
    part(new THREE.CapsuleGeometry(0.032, 0.27, 3, 6), sz > 0 ? pale : coat, 0, -0.17, 0, hip);
    return hip;
  });
  const tail = new THREE.Group();
  tail.position.set(0, 0.5, -0.27);
  trunk.add(tail);
  part(new THREE.CapsuleGeometry(0.022, 0.2, 3, 6), pale, 0, 0.1, -0.03, tail);
  group.traverse((o) => o.layers.set(T));
  const home = PEOPLE.dog;
  let t = 0;
  function pose() {
    // 9 s of running, 5 s of sitting still.
    const cycle = t % 14;
    const run = cycle < 9 ? Math.min(1, cycle / 0.6, (9 - cycle) / 0.6) : 0;
    const laps = Math.floor(t / 14) * 9 + Math.min(cycle, 9);
    const a = laps * 1.25;
    const r = 2 + 0.35 * Math.sin(a * 0.7);
    group.position.set(home.x + Math.cos(a) * r, 0, home.z + Math.sin(a) * r);
    group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
    const gait = laps * 15;
    legs.forEach((hip, i) => (hip.rotation.x = run * 0.85 * Math.sin(gait + (i < 2 ? 0 : 2.4) + (i % 2) * 0.5) - (1 - run) * (i > 1 ? 1.1 : 0)));
    trunk.position.y = run * 0.05 * Math.sin(gait * 1 + 1) - (1 - run) * 0.03;
    trunk.rotation.x = run * 0.08 * Math.sin(gait) - (1 - run) * 0.38;
    head.rotation.x = (1 - run) * 0.34;
    head.rotation.y = (1 - run) * 0.5 * Math.sin(t * 1.3);
    tail.rotation.z = 0.7 * Math.sin(t * 13);
  }
  pose();
  return {
    group,
    tick(dt) {
      t += dt;
      pose();
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of [coat, pale, dark]) m.dispose();
    },
  };
}
