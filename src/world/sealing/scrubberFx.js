import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Animated dressing for the NOW scrubber halls: instanced fan rotors and pooled steam vents.
// Each effect is exactly one draw call and is driven by a tiny tick (fans) or by a shader
// uniform (steam), so the halls stay cheap on phones.

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quatBase = new THREE.Quaternion();
const _quatSpin = new THREE.Quaternion();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _axisZ = new THREE.Vector3(0, 0, 1);

/** One merged rotor of unit radius: hub plus six pitched blades, axis along +Z. */
function createRotorGeometry() {
  const parts = [new THREE.CylinderGeometry(0.17, 0.17, 0.16, 12).rotateX(Math.PI * 0.5)];
  const blade = new THREE.BoxGeometry(0.84, 0.25, 0.028);
  blade.rotateX(0.38);
  blade.translate(0.17 + 0.42, 0, 0);
  for (let i = 0; i < 6; i++) {
    parts.push(blade.clone().rotateZ((i / 6) * Math.PI * 2));
  }
  blade.dispose();
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

/**
 * Spinning fans as a single InstancedMesh.
 * fans: [{ x, y, z, radius, rot: [rx, ry, rz] (orients the rotor +Z axis), speed (rad/s) }]
 */
export function createScrubberFans({ root, layer, material, fans }) {
  const geometry = createRotorGeometry();
  const mesh = new THREE.InstancedMesh(geometry, material, fans.length);
  mesh.name = 'sealing-s4-fan-rotors';
  mesh.layers.set(layer);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  root.add(mesh);

  const angles = fans.map((_, i) => i * 0.9);
  const baseQuats = fans.map((f) => new THREE.Quaternion().setFromEuler(_euler.set(f.rot[0], f.rot[1], f.rot[2], 'YXZ')));

  function write() {
    for (let i = 0; i < fans.length; i++) {
      const f = fans[i];
      _quatBase.copy(baseQuats[i]);
      _quatSpin.setFromAxisAngle(_axisZ, angles[i]);
      _quat.copy(_quatBase).multiply(_quatSpin);
      _pos.set(f.x, f.y, f.z);
      _scale.setScalar(f.radius);
      _mat4.compose(_pos, _quat, _scale);
      mesh.setMatrixAt(i, _mat4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  write();

  return {
    mesh,
    tick(dt) {
      if (dt <= 0) return;
      for (let i = 0; i < fans.length; i++) angles[i] += fans[i].speed * dt;
      write();
    },
    dispose() {
      root.remove(mesh);
      mesh.dispose();
      geometry.dispose();
    },
  };
}

const PARTICLES_PER_VENT = 14;

/**
 * Pooled steam vents: a fixed pool of billboard puffs (one instanced draw call) animated
 * entirely in the vertex shader from a time uniform, with each vent bursting on its own phase.
 * vents: [{ x, y, z }] floor positions.
 */
export function createSteamVents({ root, layer, vents }) {
  const count = vents.length * PARTICLES_PER_VENT;

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);

  const bases = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  for (let v = 0; v < vents.length; v++) {
    for (let p = 0; p < PARTICLES_PER_VENT; p++) {
      const i = v * PARTICLES_PER_VENT + p;
      bases.set([vents[v].x, vents[v].y, vents[v].z], i * 3);
      seeds[i * 4] = p / PARTICLES_PER_VENT + v * 0.173; // life phase
      seeds[i * 4 + 1] = 0.34 + ((p * 7) % 5) * 0.035; // life rate (cycles per second)
      seeds[i * 4 + 2] = 0.5 + ((p * 3) % 4) * 0.12; // puff size
      seeds[i * 4 + 3] = v * 1.9; // vent burst phase
    }
  }
  geometry.setAttribute('aBase', new THREE.InstancedBufferAttribute(bases, 3));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;

  const uniforms = { uTime: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    name: 'SecondHandSteamShader',
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec3 aBase;
      attribute vec4 aSeed;
      uniform float uTime;
      varying vec2 vUv;
      varying float vAlpha;

      void main() {
        float life = fract(uTime * aSeed.y + aSeed.x);
        float burst = smoothstep(0.1, 0.6, sin(uTime * 0.8 + aSeed.w) * 0.5 + 0.5);
        vec3 center = aBase + vec3(
          sin(aSeed.x * 40.0) * 0.3 * life,
          0.1 + life * 2.0,
          cos(aSeed.x * 23.0) * 0.3 * life
        );
        float size = aSeed.z * (0.3 + life * 1.5);
        vec4 mv = modelViewMatrix * vec4(center, 1.0);
        float nearFade = smoothstep(0.5, 1.6, -mv.z);
        mv.xy += position.xy * size;
        vUv = position.xy + 0.5;
        vAlpha = sin(3.14159 * life) * burst * nearFade * 0.34;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlpha;

      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float soft = 1.0 - smoothstep(0.2, 1.0, d);
        gl_FragColor = vec4(0.78, 0.86, 0.92, soft * soft * vAlpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sealing-s4-steam-vents';
  mesh.layers.set(layer);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  root.add(mesh);

  return {
    mesh,
    particleCount: count,
    tick(dt) {
      uniforms.uTime.value += dt;
    },
    dispose() {
      root.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
