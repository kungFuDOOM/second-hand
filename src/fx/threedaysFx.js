/**
 * The flares of the Beacon-3: a fixed pool of three, each one draw of points (core, sparks, smoke) moved in the vertex
 * shader along the same path as world/threedays/flare.js, and a small parachute over it. Nothing is made in play.
 */
import * as THREE from 'three';
import { FLARE, flareAt } from '../world/threedays/flare.js';
import { LAYER_THEN } from '../world/layers.js';

const SPARKS = 110;
const SMOKE = 64;
const VERT = `
attribute vec4 aSeed; // three random numbers, kind: 0 core, 1 spark, 2 smoke
uniform vec3 uFrom, uVel; uniform float uT, uScale, uCalm, uDensity;
varying vec3 vColor; varying float vAlpha, vKind;
const float CLIMB = ${FLARE.climb.toFixed(2)};
const float DRIFT = ${FLARE.drift.toFixed(2)};
vec3 pathAt(float t) {
  float c = clamp(t, 0.0, CLIMB);
  vec3 p = uFrom + uVel * c * (1.0 - 0.5 * c / CLIMB);
  float d = clamp(t - CLIMB, 0.0, DRIFT);
  if (d > 0.0) p += vec3(d * 0.7 + sin(d * 0.9) * 0.6, -d * ${FLARE.fall.toFixed(2)}, cos(d * 0.7) * 0.5 - 0.5);
  return p;
}
void main() {
  float d = uT - CLIMB;
  float fade = clamp((DRIFT - d) / 2.5, 0.0, 1.0);
  float size = 0.0; vec3 at = uFrom; vKind = aSeed.w; vAlpha = 0.0; vColor = vec3(1.0);
  float on = step(0.0, uT) * step(uT, CLIMB + DRIFT + 5.0);
  if (aSeed.w < 0.5) {
    at = pathAt(uT);
    float swell = mix(1.0 + 3.2 * exp(-max(d, 0.0) * 5.0), smoothstep(0.0, 1.6, d) + 0.25, uCalm);
    size = d < 0.0 ? 0.55 : 2.6 * swell;
    vAlpha = on * fade * step(uT, CLIMB + DRIFT);
    vColor = d < 0.0 ? vec3(4.0, 2.4, 1.0) : mix(vec3(7.0, 3.4, 1.2), vec3(5.5, 1.3, 0.42), clamp(d * 1.4, 0.0, 1.0)) * (0.92 + 0.08 * sin(uT * 31.0) * (1.0 - uCalm));
  } else if (aSeed.w < 1.5) {
    bool burst = aSeed.x < 0.5;
    float life = burst ? 1.5 + aSeed.y : 0.5 + 0.9 * aSeed.y;
    float born = burst ? CLIMB : fract(aSeed.x * 17.0 + uT / life) ;
    float age = burst ? uT - CLIMB : born * life;
    vec3 way = normalize(vec3(aSeed.y - 0.5, aSeed.z - 0.5, fract(aSeed.x * 7.7) - 0.5) + 0.001);
    at = burst ? pathAt(CLIMB) + way * (5.5 * (1.0 - exp(-age * 2.2))) * (0.5 + aSeed.z) - vec3(0.0, 1.5 * age * age, 0.0)
               : pathAt(max(uT - age, 0.0)) + way * age * 0.9 - vec3(0.0, 1.3 * age * age, 0.0);
    float k = clamp(age / life, 0.0, 1.0);
    size = 0.16 * (1.0 - 0.6 * k);
    vAlpha = on * (1.0 - k) * step(0.0, age) * (burst ? 1.0 - uCalm : step(uT, CLIMB + DRIFT - 0.5));
    vColor = mix(vec3(6.0, 3.6, 1.3), vec3(3.0, 0.7, 0.15), k);
  } else {
    float age = aSeed.x * 5.0;
    float born = uT - age;
    at = pathAt(max(born, 0.0)) + vec3(0.8 * age + (aSeed.y - 0.5) * age * 0.5, 0.25 * age, (aSeed.z - 0.5) * age * 0.5);
    size = 0.35 + age * 0.5;
    vAlpha = on * step(0.0, born) * step(born, CLIMB + DRIFT) * 0.17 * (1.0 - age / 5.0) * smoothstep(0.0, 0.2, age);
    vColor = mix(vec3(0.62, 0.3, 0.22), vec3(0.24, 0.25, 0.29), clamp(age / 2.0, 0.0, 1.0));
  }
  if (fract(aSeed.y * 31.7) > uDensity && aSeed.w > 0.5) vAlpha = 0.0;
  vec4 mv = modelViewMatrix * vec4(at, 1.0);
  gl_Position = vAlpha > 0.001 ? projectionMatrix * mv : vec4(0.0, 0.0, 2.0, 1.0);
  gl_PointSize = clamp(size * uScale / max(-mv.z, 0.2), 1.5, 420.0);
}`;
const FRAG = `
varying vec3 vColor; varying float vAlpha, vKind;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  if (vKind > 1.5) { // smoke covers, fire adds
    float a = vAlpha * (1.0 - r) * (1.0 - r * 0.4);
    gl_FragColor = vec4(vColor * a, a);
  } else {
    float k = vKind < 0.5 ? exp(-r * r * 26.0) + 0.11 * (1.0 - r) * (1.0 - r) : (1.0 - r);
    gl_FragColor = vec4(vColor * k * vAlpha, 0.0);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createThreedaysFx({ scene, settings = null }) {
  const seeds = [];
  const push = (n, kind) => {
    for (let i = 0; i < n; i++) seeds.push(Math.random(), Math.random(), Math.random(), kind);
  };
  push(SMOKE, 2);
  push(SPARKS, 1);
  push(1, 0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((seeds.length / 4) * 3), 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 4));
  const shared = { uScale: { value: 500 }, uCalm: { value: 0 }, uDensity: { value: 1 } };
  const chuteGeometry = new THREE.SphereGeometry(0.75, 12, 5, 0, 6.3, 0, 1.25);
  const chuteMaterial = new THREE.MeshStandardMaterial({ color: '#e8dcc4', emissive: '#ff5a26', emissiveIntensity: 0.55, roughness: 1, side: THREE.DoubleSide });
  const size = new THREE.Vector2();
  const flares = Array.from({ length: FLARE.count }, (_, i) => {
    const uniforms = { ...shared, uFrom: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uT: { value: -1 } };
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      name: 'BeaconFlare', vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    points.onBeforeRender = (renderer, _scene, camera) => {
      renderer.getDrawingBufferSize(size);
      shared.uScale.value = (size.y * camera.projectionMatrix.elements[5]) / 2;
    };
    const chute = new THREE.Mesh(chuteGeometry, chuteMaterial);
    for (const o of [points, chute]) {
      o.name = `l11-flare-${i}`;
      o.layers.set(LAYER_THEN);
      o.frustumCulled = false;
      o.visible = false;
      o.userData.skipAO = true;
      scene.add(o);
    }
    return { points, chute, uniforms, shot: null, t: -1, at: { x: 0, y: 0, z: 0, light: 0, phase: 'out' } };
  });
  const brightest = { x: 0, y: 0, z: 0, k: 0 };
  return {
    flares,
    launch(shot) {
      const f = flares.find((q) => !q.shot) ?? flares[0];
      f.shot = shot;
      f.t = 0;
      f.uniforms.uFrom.value.set(shot.x, shot.y, shot.z);
      f.uniforms.uVel.value.set(shot.vx, shot.vy, shot.vz);
      f.points.visible = true;
      return f;
    },
    /** Returns the brightest flare in the air: { x, y, z, k }. */
    tick(dt) {
      brightest.k = 0;
      const calm = Boolean(settings?.state?.reducedFlash);
      shared.uCalm.value = calm ? 1 : 0;
      for (const f of flares) {
        if (!f.shot) continue;
        f.t += dt;
        f.uniforms.uT.value = f.t;
        flareAt(f.shot, f.t, f.at, calm);
        f.chute.visible = f.at.phase === 'drift' && f.t > FLARE.climb + 0.4;
        f.chute.position.set(f.at.x, f.at.y + 1.5, f.at.z);
        f.chute.rotation.z = 0.2 * Math.sin(f.t * 1.4);
        if (f.at.light > brightest.k) Object.assign(brightest, { x: f.at.x, y: f.at.y, z: f.at.z, k: f.at.light });
        if (f.t > FLARE.climb + FLARE.drift + 5) {
          f.shot = null;
          f.points.visible = f.chute.visible = false;
        }
      }
      return brightest;
    },
    clear() {
      for (const f of flares) {
        f.shot = null;
        f.points.visible = f.chute.visible = false;
      }
    },
    setQuality: (tier) => (shared.uDensity.value = tier === 'Low' ? 0.4 : tier === 'Medium' ? 0.7 : 1),
    setWarmupVisible(on, camera) {
      for (const f of flares) {
        f.points.visible = f.chute.visible = Boolean(on) || Boolean(f.shot);
        if (on && camera) f.chute.position.copy(camera.position).add(new THREE.Vector3(0, 0, -4).applyQuaternion(camera.quaternion));
      }
    },
    dispose() {
      for (const f of flares) {
        f.points.removeFromParent();
        f.chute.removeFromParent();
        f.points.material.dispose();
      }
      geometry.dispose();
      chuteGeometry.dispose();
      chuteMaterial.dispose();
    },
  };
}
