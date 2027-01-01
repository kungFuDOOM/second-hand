/**
 * The other era, drawn over this one as an edge-lit ghost: dark bodies with gold edges for THEN, teal for NOW.
 * Its solid surfaces go into a small target of their own (normal, distance, coverage), tested against the depth
 * of the world just drawn, and are laid over it before ambient occlusion and the gun. Costs nothing while closed.
 */
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { LAYER_NOW, LAYER_THEN } from '../world/layers.js';

const TINT = [new THREE.Color(1.0, 0.56, 0.16), new THREE.Color(0.2, 0.78, 0.86)]; // of THEN, of NOW
/** By quality: metres drawn, share of the screen's resolution, and the radius a thing needs past 12 m. */
const TIERS = Object.freeze({
  High: { reach: 60, scale: 0.5, small: 0.3 },
  Medium: { reach: 35, scale: 0.5, small: 0.6 },
  Low: { reach: 25, scale: 0.35, small: 1 },
});

const bodyMaterial = () =>
  new THREE.ShaderMaterial({
    name: 'era-ghost-body',
    side: THREE.DoubleSide,
    uniforms: { tDepth: { value: null }, uSize: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 500 }, uReach: { value: 60 } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec3 vView;
      varying vec3 vNormalV;
      void main() {
        #ifdef HAS_NORMAL
          vec3 objectNormal = normal;
        #else
          vec3 objectNormal = vec3(0.0);
        #endif
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        vNormalV = transformedNormal;
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vView = mvPosition.xyz;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDepth;
      uniform vec2 uSize;
      uniform float uNear;
      uniform float uFar;
      uniform float uReach;
      varying vec3 vView;
      varying vec3 vNormalV;
      void main() {
        float d = texture2D(tDepth, gl_FragCoord.xy / uSize).x;
        float world = uNear * uFar / (uFar - d * (uFar - uNear));
        float here = -vView.z;
        // What both eras share lies in the same place: leave it to the era that is really there.
        if (here > world - 0.03 - here * 0.004 || here > uReach) discard;
        vec3 n = vNormalV;
        n = dot(n, n) > 1e-6 ? normalize(n) : normalize(cross(dFdx(vView), dFdy(vView)));
        if (dot(n, vView) > 0.0) n = -n;
        float rim = 1.0 - abs(dot(n, normalize(vView)));
        gl_FragColor = vec4(n.xy, rim + 2.0 * floor(here * 16.0), 1.0 - smoothstep(0.7, 1.0, here / uReach));
      }`,
  });

const overlayMaterial = () =>
  new THREE.ShaderMaterial({
    name: 'era-ghost-overlay',
    transparent: true,
    depthTest: false,
    depthWrite: false,
    premultipliedAlpha: true,
    uniforms: { tGhost: { value: null }, uPixel: { value: new THREE.Vector2(1, 1) }, uTint: { value: new THREE.Color() }, uAmount: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tGhost;
      uniform vec2 uPixel;
      uniform vec3 uTint;
      uniform float uAmount;
      varying vec2 vUv;
      float depthOf(float z) { return floor(z * 0.5) / 16.0; }
      void main() {
        vec4 c = texture2D(tGhost, vUv);
        float rim = c.a > 0.0 ? mod(c.z, 2.0) : 0.0;
        float far = depthOf(c.z);
        float edge = 0.0;
        float cover = c.a;
        for (int i = 0; i < 4; i++) {
          vec2 step_ = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
          vec4 s = texture2D(tGhost, vUv + step_ * uPixel);
          edge += distance(s.xy, c.xy) * 0.9 * step(0.001, min(s.a, c.a));
          edge += abs(sign(s.a) - sign(c.a)) * 0.7;
          edge += min(s.a, c.a) > 0.0 ? smoothstep(0.05, 0.16, abs(depthOf(s.z) - far) / max(far, 1.0)) * 0.6 : 0.0;
          cover = max(cover, s.a);
        }
        if (cover <= 0.0) discard;
        float line = clamp(edge, 0.0, 1.0) * cover;
        float glow = pow(clamp(rim, 0.0, 1.0), 3.0) * 0.35 * c.a;
        gl_FragColor = vec4(uTint * (line * 0.85 + glow + 0.018 * c.a), (0.34 * c.a + 0.3 * line)) * uAmount;
      }`,
  });

const _centre = new THREE.Vector3();

/** True for a solid surface: no glows, screens, water, leaves, glass or lines. */
export function isGhostable(o) {
  if (!o.isMesh || o.userData.skipAO || o.userData.noGhost || o.geometry.morphAttributes.position) return false;
  const m = Array.isArray(o.material) ? o.material[0] : o.material;
  // A cut-out is a leaf or a fence, except on a soldier: he carries it for his gear, and he must be seen.
  return !(m.transparent || (m.alphaTest > 0 && !o.isSkinnedMesh) || m.isShaderMaterial || m.isMeshBasicMaterial);
}

/** Runs straight after the world pass, whose target it reads the depth of. */
class EraGhostPass extends Pass {
  constructor(scene, camera, settings) {
    super();
    this.needsSwap = false;
    this.enabled = false;
    this.scene = scene;
    this.camera = camera;
    this.settings = settings;
    this.eye = new THREE.PerspectiveCamera();
    this.eye.matrixAutoUpdate = false;
    this.body = bodyMaterial();
    this.body.defines = { HAS_NORMAL: '' };
    this.overlay = new FullScreenQuad(overlayMaterial());
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.target.texture.name = 'era-ghost';
    this.masks = [];
    this.era = 0; // the one to draw
    this.drawn = 0;
  }

  get tier() {
    return TIERS[this.settings.quality] ?? TIERS.High;
  }

  set({ amount, era }) {
    this.era = era;
    this.enabled = amount > 0.001;
    this.overlay.material.uniforms.uAmount.value = amount;
  }

  setSize(width, height) {
    this.width = width;
    this.height = height;
  }

  /** The main camera, seeing only the other era. */
  aim() {
    const { eye, camera } = this;
    eye.projectionMatrix.copy(camera.projectionMatrix);
    eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    eye.matrix.copy(camera.matrixWorld);
    eye.matrixWorld.copy(camera.matrixWorld);
    eye.matrixWorldInverse.copy(camera.matrixWorldInverse);
    eye.near = camera.near;
    eye.far = camera.far;
    eye.layers.set(this.era === 0 ? LAYER_THEN : LAYER_NOW);
    return eye;
  }

  /** Takes what is no surface, too far off or too small out of the ghost's sight until `show`. */
  hide(eye) {
    const { reach, small } = this.tier;
    this.drawn = 0;
    this.scene.traverseVisible((o) => {
      if (!o.layers.test(eye.layers) || o.isLight) return;
      let keep = isGhostable(o);
      if (keep && !o.isSkinnedMesh) {
        if (o.isInstancedMesh && !o.boundingSphere) o.computeBoundingSphere();
        else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const ball = o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere;
        const radius = ball.radius * o.matrixWorld.getMaxScaleOnAxis();
        const gap = _centre.copy(ball.center).applyMatrix4(o.matrixWorld).distanceTo(this.camera.position) - radius;
        keep = gap < reach && (gap < 12 || radius > small);
      }
      if (keep) this.drawn += 1;
      else this.masks.push(o, o.layers.mask);
    });
    for (let i = 0; i < this.masks.length; i += 2) this.masks[i].layers.mask = 0;
  }

  show() {
    for (let i = 0; i < this.masks.length; i += 2) this.masks[i].layers.mask = this.masks[i + 1];
    this.masks.length = 0;
  }

  /** Runs `draw` with the scene set up for the ghost's own target, and puts everything back. */
  apart(renderer, draw) {
    const { scene } = this;
    const target = renderer.getRenderTarget();
    const saved = [scene.background, scene.overrideMaterial, scene.matrixWorldAutoUpdate, renderer.autoClear, renderer.shadowMap.autoUpdate, renderer.shadowMap.needsUpdate, renderer.getClearAlpha()];
    scene.background = null;
    scene.matrixWorldAutoUpdate = false;
    renderer.autoClear = true;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(this.target);
    try {
      draw();
    } finally {
      [scene.background, scene.overrideMaterial, scene.matrixWorldAutoUpdate, renderer.autoClear, renderer.shadowMap.autoUpdate, renderer.shadowMap.needsUpdate] = saved;
      renderer.setClearAlpha(saved[6]);
      renderer.setRenderTarget(target);
    }
  }

  render(renderer, _write, readBuffer) {
    const w = Math.max(1, Math.round((this.width ?? 1) * this.tier.scale));
    const h = Math.max(1, Math.round((this.height ?? 1) * this.tier.scale));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const eye = this.aim();
    const u = this.body.uniforms;
    u.tDepth.value = readBuffer.depthTexture;
    u.uSize.value.set(w, h);
    u.uNear.value = eye.near;
    u.uFar.value = eye.far;
    u.uReach.value = this.tier.reach;
    this.hide(eye);
    try {
      this.apart(renderer, () => {
        this.scene.overrideMaterial = this.body;
        renderer.render(this.scene, eye);
      });
    } finally {
      this.show();
    }
    const o = this.overlay.material.uniforms;
    o.tGhost.value = this.target.texture;
    o.uPixel.value.set(1 / w, 1 / h);
    o.uTint.value.copy(TINT[this.era]);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.overlay.render(renderer);
    renderer.autoClear = autoClear;
  }

  /** Every kind of mesh a level can hold, compiled now: warm frames only draw what happens to be in view. */
  compile(renderer) {
    const eye = this.aim();
    this.apart(renderer, () => {
      for (const era of [LAYER_THEN, LAYER_NOW]) {
        eye.layers.set(era);
        for (const kind of ['plain', 'bare', 'instanced', 'bareInstanced', 'coloured', 'skinned']) {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
          if (!kind.startsWith('bare')) geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3));
          const many = /nstanced|coloured/.test(kind);
          const mesh = many ? new THREE.InstancedMesh(geometry, this.body, 1) : new THREE.Mesh(geometry, this.body);
          if (kind === 'coloured') mesh.setColorAt(0, TINT[0]);
          if (kind === 'skinned') mesh.isSkinnedMesh = true;
          mesh.layers.set(era);
          renderer.compile(mesh, eye, this.scene);
          if (many) mesh.dispose();
          geometry.dispose();
        }
      }
    });
  }

  dispose() {
    this.body.dispose();
    this.overlay.material.dispose();
    this.overlay.dispose();
    this.target.dispose();
  }
}

export const createEraGhostPass = (scene, camera, settings) => new EraGhostPass(scene, camera, settings);
