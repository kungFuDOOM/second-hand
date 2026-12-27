/**
 * Pools of lamplight for 2650, laid on floors and walls as flat cards in one draw call. The cards multiply
 * what is already drawn (dst + dst * light), so stone, rivets and puddles come up the way they would under a
 * real lamp instead of being fogged over. The four pooled lights do the near work; these fill the distance.
 */
import * as THREE from 'three';

const VERT = `
attribute vec3 aColor;
attribute vec2 aKind;
uniform float uHazard, uTime;
varying vec2 vUv; varying vec3 vLight;
void main() {
  vUv = uv;
  // x: 1 blinks with the hazard beacons. y: seed of a tired lamp, 0 for a steady one.
  float tired = aKind.y > 0.0 ? 0.86 + 0.14 * sin(uTime * (9.0 + aKind.y * 13.0)) * sin(uTime * 3.7 + aKind.y * 40.0) : 1.0;
  vLight = aColor * mix(tired, uHazard, aKind.x);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = `
varying vec2 vUv; varying vec3 vLight;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d2 = dot(p, p);
  float edge = max(0.0, 1.0 - d2);
  gl_FragColor = vec4(vLight * edge * edge / (1.0 + d2 * 5.0), 1.0);
}`;

/**
 * pools: { at: [x, y, z], n: [x, y, z] (axis aligned), r | [ru, rv], color, gain, strobe?, tired?, clip? }.
 * `clip` cuts a pool on the ground to a list of { minX, maxX, minZ, maxZ }; it draws one card for each it touches.
 */
export function createLightPools(pools, layer) {
  const pos = [];
  const uv = [];
  const color = [];
  const kind = [];
  const c = new THREE.Color();
  const n = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const p = new THREE.Vector3();
  pools.forEach((pool, k) => {
    n.fromArray(pool.n);
    u.set(Math.abs(n.y) > 0.5 ? 1 : 0, 0, 0);
    if (Math.abs(n.y) < 0.5) u.set(0, 1, 0).cross(n);
    v.crossVectors(n, u);
    const [ru, rv] = Array.isArray(pool.r) ? pool.r : [pool.r, pool.r];
    c.set(pool.color).multiplyScalar(pool.gain);
    // On the ground u runs along +X and v along -Z.
    const unit = (d, half) => THREE.MathUtils.clamp(0.5 + d / (2 * half), 0, 1);
    const cards = pool.clip
      ? pool.clip.map((a) => [unit(a.minX - pool.at[0], ru), unit(a.maxX - pool.at[0], ru), unit(pool.at[2] - a.maxZ, rv), unit(pool.at[2] - a.minZ, rv)])
      : [[0, 1, 0, 1]];
    for (const [s0, s1, t0, t1] of cards) for (const [s, t] of [[s0, t0], [s1, t0], [s1, t1], [s0, t0], [s1, t1], [s0, t1]]) {
      if (s1 <= s0 || t1 <= t0) break;
      p.fromArray(pool.at).addScaledVector(n, 0.02).addScaledVector(u, (s * 2 - 1) * ru).addScaledVector(v, (t * 2 - 1) * rv);
      pos.push(p.x, p.y, p.z);
      uv.push(s, t);
      color.push(c.r, c.g, c.b);
      kind.push(pool.strobe ? 1 : 0, pool.tired ? ((k * 0.37) % 1) * 0.9 + 0.1 : 0);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2));
  const uniforms = { uHazard: { value: 0 }, uTime: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    name: 'OldHarbourLightPools', uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'harbour-light-pools';
  mesh.layers.set(layer);
  mesh.renderOrder = 2; // over the wear decals, under steam and shafts
  return {
    mesh,
    update(t, hazard) {
      uniforms.uTime.value = t;
      uniforms.uHazard.value = hazard;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
