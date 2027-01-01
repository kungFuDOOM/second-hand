/**
 * What hangs in the air of level 8: the overcast over 2411, dust under the workshop's lamps, and the scan lines over the
 * recording the level opens on. One draw each, moved in the vertex shader, nothing allocated in play.
 */
import * as THREE from 'three';
import { LAYER_NOW, LAYER_THEN } from '../world/layers.js';

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }`;

/** A low grey lid of cloud. It stands in front of the sunny dome the other levels share. */
export function createOvercast({ timeUniform, fog }) {
  const geometry = new THREE.SphereGeometry(140, 64, 40); // just inside the shared sky dome (142), so nothing shows between them
  const material = new THREE.ShaderMaterial({
    name: 'GarrickOvercast', side: THREE.BackSide, fog: false, depthWrite: false,
    uniforms: { uTime: timeUniform, uFog: { value: new THREE.Color(fog) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; uniform vec3 uFog; varying vec3 vDir; ${NOISE}
      void main() {
        vec3 d = normalize(vDir);
        vec2 p = d.xz / max(d.y + 0.12, 0.06) * 1.3 + uTime * 0.006;
        float n = noise(p) * 0.55 + noise(p * 2.3 + 7.0) * 0.3 + noise(p * 5.1) * 0.15;
        vec3 cloud = mix(vec3(0.34, 0.39, 0.41), vec3(0.74, 0.78, 0.77), n);
        gl_FragColor = vec4(mix(uFog, cloud, smoothstep(0.02, 0.34, d.y)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'l8-overcast';
  mesh.layers.set(LAYER_THEN);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3; // after the shared sky dome (2), which would paint over it
  mesh.userData.skipAO = true;
  return { mesh, dispose: () => (geometry.dispose(), material.dispose()) };
}

/** Dust in a box of air { minX, maxX, minY, maxY, minZ, maxZ }. */
export function createMotes({ boxes, count = 420, timeUniform, rand = Math.random }) {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const b = boxes[i % boxes.length];
    pos.set([b.minX + rand() * (b.maxX - b.minX), b.minY + rand() * (b.maxY - b.minY), b.minZ + rand() * (b.maxZ - b.minZ)], i * 3);
    seed[i] = rand();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const material = new THREE.ShaderMaterial({
    name: 'GarrickMotes', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: timeUniform },
    vertexShader: `
      attribute float aSeed; uniform float uTime; varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime * (0.1 + aSeed * 0.12) + aSeed * 40.0;
        p += vec3(sin(t), sin(t * 0.7 + 2.0) * 0.6, cos(t * 0.9)) * 0.7;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = (0.35 + 0.65 * sin(t * 3.0) * sin(t * 3.0)) * smoothstep(0.4, 1.4, -mv.z) * (1.0 - smoothstep(14.0, 24.0, -mv.z));
        gl_PointSize = clamp(16.0 * (0.5 + aSeed) / max(0.3, -mv.z), 1.0, 5.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(0.5, 0.34, 0.18) * max(0.0, 1.0 - d) * vA * 0.5, 1.0);
      }`,
  });
  const mesh = new THREE.Points(geometry, material);
  mesh.name = 'l8-motes';
  mesh.layers.set(LAYER_NOW);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.userData.skipAO = true;
  return {
    mesh,
    /** Share of them drawn: 1 on High, 0.4 on Low. */
    setShare: (k) => geometry.setDrawRange(0, Math.round(count * k)),
    dispose: () => (geometry.dispose(), material.dispose()),
  };
}

/** The glass in front of the recording: scan lines, a rolling bar, cold in the corners. */
export function createScanGlass({ x, y, z, yaw, w, h, timeUniform }) {
  const geometry = new THREE.PlaneGeometry(w, h);
  const material = new THREE.ShaderMaterial({
    name: 'GarrickScanGlass', transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: timeUniform },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; varying vec2 vUv; ${NOISE}
      void main() {
        float line = 0.5 + 0.5 * sin(vUv.y * 900.0);
        float bar = smoothstep(0.9, 1.0, sin(vUv.y * 5.0 - uTime * 1.4));
        float grain = hash(floor(vUv * vec2(420.0, 240.0)) + floor(uTime * 24.0));
        vec2 e = vUv * 2.0 - 1.0;
        float dark = 0.1 + 0.3 * line + 0.3 * dot(e, e) * 0.5;
        gl_FragColor = vec4(vec3(0.02, 0.07, 0.085) * (0.35 + bar * 0.7 + grain * 0.35), clamp(dark, 0.0, 0.8));
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'l8-scan-glass';
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  mesh.layers.set(LAYER_NOW);
  mesh.renderOrder = 20;
  mesh.userData.skipAO = true;
  return { mesh, dispose: () => (geometry.dispose(), material.dispose()) };
}
