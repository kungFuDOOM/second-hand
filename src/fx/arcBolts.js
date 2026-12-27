/**
 * Arc bolts for the Kestrel-9: lightning drawn as camera facing ribbons that jitter along their length. One
 * instanced draw per era, posed in the shader from two end points, so a shot costs a few floats.
 */
import * as THREE from 'three';

const SEGMENTS = 28;
const POOL = 20;

function ribbon() {
  const position = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const [a, b] = [i / SEGMENTS, (i + 1) / SEGMENTS];
    for (const [t, s] of [[a, -1], [a, 1], [b, 1], [a, -1], [b, 1], [b, -1]]) position.push(s, t, 0);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); // x: side, y: 0..1 along the bolt
  return g;
}

function boltMaterial() {
  return new THREE.ShaderMaterial({
    name: 'KestrelArcBolt',
    vertexShader: /* glsl */ `
      attribute vec3 aStart; attribute vec3 aEnd;
      attribute vec4 aShape; // width, wander (m), seed, life 1..0
      attribute vec3 aTint;
      varying vec2 vUv; varying vec3 vTint; varying float vLife;
      float h(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
      float n1(float x) { float i = floor(x); float f = fract(x); return mix(h(i), h(i + 1.0), f) * 2.0 - 1.0; }
      void main() {
        vec3 along = aEnd - aStart;
        float len = max(length(along), 0.01);
        vec3 dir = along / len;
        vec3 ref = abs(dir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
        vec3 u = normalize(cross(dir, ref));
        vec3 v = cross(u, dir);
        float t = position.y;
        // Kinks every half metre or so, held at both ends, re-struck a few times over the bolt's life.
        float strike = floor(aShape.w * 5.0) * 17.0 + aShape.z * 131.0;
        float k = t * clamp(len * 1.7, 6.0, 40.0);
        float hold = smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.96, t);
        vec2 off = vec2(n1(k + strike), n1(k + strike + 57.0)) + 0.45 * vec2(n1(k * 2.7 + strike), n1(k * 2.7 - strike));
        vec3 p = aStart + along * t + (u * off.x + v * off.y) * aShape.y * hold;
        vec3 side = normalize(cross(dir, normalize(cameraPosition - p)));
        p += side * position.x * aShape.x * (0.4 + 0.6 * aShape.w);
        vUv = vec2(position.x, t); vTint = aTint; vLife = aShape.w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vTint; varying float vLife;
      void main() {
        float a = abs(vUv.x);
        float core = smoothstep(0.34, 0.0, a);
        float glow = exp(-a * a * 5.0) * (1.0 - a);
        float fade = vLife * vLife;
        gl_FragColor = vec4((vec3(3.2, 3.0, 2.8) * core * core + vTint * glow) * fade, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function createArcBolts(layers) {
  const material = boltMaterial();
  const banks = layers.map((layer) => {
    const geometry = ribbon();
    const attr = (name, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(POOL * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    const buffers = { start: attr('aStart', 3), end: attr('aEnd', 3), shape: attr('aShape', 4), tint: attr('aTint', 3) };
    geometry.instanceCount = POOL;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `fx-arc-bolts-L${layer}`;
    mesh.layers.set(layer);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 8;
    return { mesh, geometry, buffers, age: new Float32Array(POOL), life: new Float32Array(POOL), next: 0 };
  });

  /** `tint` is linear and may be brighter than 1. `wander` is how far the bolt strays from the line, in metres. */
  function strike(bankIndex, from, to, { width = 0.05, wander = 0.05, seconds = 0.12, tint = [2.6, 1.0, 0.25] } = {}) {
    const b = banks[bankIndex];
    const i = b.next;
    b.next = (b.next + 1) % POOL;
    b.age[i] = 0;
    b.life[i] = seconds;
    b.buffers.start.setXYZ(i, from.x, from.y, from.z);
    b.buffers.end.setXYZ(i, to.x, to.y, to.z);
    b.buffers.shape.setXYZW(i, width, wander, Math.random(), 1);
    b.buffers.tint.setXYZ(i, tint[0], tint[1], tint[2]);
    for (const a of Object.values(b.buffers)) a.needsUpdate = true;
    b.mesh.visible = true;
  }

  function update(dt) {
    for (const b of banks) {
      if (!b.mesh.visible) continue;
      let live = false;
      for (let i = 0; i < POOL; i++) {
        if (b.life[i] <= 0) continue;
        b.age[i] += dt;
        const left = Math.max(0, 1 - b.age[i] / b.life[i]);
        if (left <= 0) {
          b.life[i] = 0;
          b.buffers.shape.setX(i, 0);
        } else live = true;
        b.buffers.shape.setW(i, left);
      }
      b.buffers.shape.needsUpdate = true;
      b.mesh.visible = live;
    }
  }

  function clear() {
    for (const b of banks) {
      b.life.fill(0);
      b.buffers.shape.array.fill(0);
      b.buffers.shape.needsUpdate = true;
      b.mesh.visible = false;
    }
  }

  return {
    meshes: banks.map((b) => b.mesh),
    strike,
    update,
    clear,
    dispose() {
      for (const b of banks) b.geometry.dispose();
      material.dispose();
    },
  };
}
