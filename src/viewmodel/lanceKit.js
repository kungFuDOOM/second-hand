/**
 * What the Cinder-8 looks and sounds like out in the world: the beam from the nozzle to the cut, the glow on it, metal
 * that stays hot behind it, drops, light and roar. Made with the level that has the gun and handed to weapon.js as
 * `lance` on the `setExtraTargets` provider, so a level without it has none of this.
 *
 * All of it is one instanced draw per era with one shader. weapon.js calls `beam` every frame the trigger is held; it is
 * drawn at the end of fx.tick, when camera and gun stand where they are drawn, so it never comes off the nozzle.
 */
import * as THREE from 'three';
import { createLanceAudio } from '../combat/lanceAudio.js';

const LAYERS = [1, 2]; // era -> three.js layer
export const EMBERS = 36;
const SLOTS = EMBERS + 3; // the beam, the glow on the cut, the pool of light round it
const KIND = Object.freeze({ beam: 0, glow: 1, metal: 2 });
const LIGHT_SECONDS = 0.05; // the beam is there
const OUT_SECONDS = 0.13; // and gone again, off the nozzle first
const LOOK = Object.freeze({ color: '#ff9c50', intensity: 34, distance: 10 });

/** A ribbon in metres along z, finer near the gun; the flat kinds only use its corners. */
function createRibbon() {
  const rows = 12;
  const pos = [];
  const index = [];
  for (let i = 0; i <= rows; i++) {
    const z = (i / rows) ** 2.2;
    pos.push(-1, 0, z, 1, 0, z);
    if (i < rows) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

/**
 * The instance matrix is not a transform. Column 3 is where the thing is. A beam keeps its half width in column 0 and
 * its whole path in column 2, a glow its size in column 0, hot metal its two half axes in columns 0 and 1.
 * `aBurn`: kind, heat 0..1, seed, strength.
 */
function createMaterial() {
  return new THREE.ShaderMaterial({
    name: 'CinderBeam',
    uniforms: { uTime: { value: 0 }, uCalm: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec4 aBurn;
      varying vec4 vBurn;
      varying vec3 vAt; // beam: metres across, metres along, its full half width. The others: x, y in -1..1
      void main() {
        mat4 im = instanceMatrix;
        vBurn = aBurn;
        vec4 view;
        if (aBurn.x < 0.5) {
          vec3 path = im[2].xyz;
          float len = max(length(path), 0.001);
          vec3 at = im[3].xyz + path * position.z;
          vec3 side = cross(path / len, cameraPosition - at);
          side /= max(length(side), 0.0001);
          float d = position.z * len;
          // Thin at the nozzle. Passed on in metres: a ratio would bend at every row of a ribbon that widens.
          float across = position.x * im[0].x * mix(0.17, 1.0, smoothstep(0.0, 4.0, d));
          at += side * across;
          vAt = vec3(across, d, im[0].x);
          view = viewMatrix * vec4(at, 1.0);
        } else {
          vec2 p = vec2(position.x, position.z * 2.0 - 1.0);
          vAt = vec3(p, 0.0);
          if (aBurn.x < 1.5) {
            // Faces the eye and stands a little in front of what it lights, at the same size on screen.
            view = viewMatrix * vec4(im[3].xyz, 1.0);
            view.xy += p * im[0].x;
            view.xyz *= 1.0 - min(0.3, 0.22 / max(-view.z, 0.01));
          } else {
            view = viewMatrix * vec4(im[3].xyz + im[0].xyz * p.x + im[1].xyz * p.y, 1.0);
          }
        }
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCalm; // 1: no flicker
      varying vec4 vBurn;
      varying vec3 vAt;
      vec3 blackbody(float t) { return vec3(1.0, 0.09 + 0.62 * t, 0.012 + 0.42 * t * t); }
      void main() {
        float heat = vBurn.y;
        float seed = vBurn.z;
        vec3 col;
        if (vBurn.x < 0.5) {
          float d = vAt.y;
          float a = vAt.x / (vAt.z * mix(0.17, 1.0, smoothstep(0.0, 4.0, d)));
          // Gas racing down the line, faster than the eye follows.
          float run = uTime * 46.0;
          float sway = sin(d * 1.7 - run * 0.5) * 0.02 * (1.0 - uCalm);
          float x = a + sway * smoothstep(0.5, 4.0, d);
          float pulse = 1.0 + (0.16 * sin(d * 9.0 - run * 1.4) + 0.1 * sin(d * 23.0 - run * 2.3)) * (1.0 - uCalm);
          float core = exp(-pow(x * (8.5 - 2.6 * heat), 2.0));
          float sheath = exp(-pow(x * (3.7 - 0.7 * heat), 2.0));
          float haze = exp(-pow(a * 2.1, 2.0)) * max(0.0, 1.0 - a * a);
          col = vec3(4.6, 3.5 + 0.7 * heat, 2.0 + 1.5 * heat) * core * pulse * (0.72 + 0.5 * heat);
          col += vec3(1.9, 0.58 + 0.2 * heat, 0.09) * sheath * (0.4 + 0.45 * heat) * pulse;
          col += vec3(0.5, 0.13, 0.025) * haze * (0.25 + 0.4 * heat);
          col *= smoothstep(0.0, 0.05, d) * (1.0 - 0.35 * smoothstep(14.0, 26.0, d));
        } else {
          float r = length(vAt.xy);
          float rim = max(0.0, 1.0 - r);
          if (vBurn.x < 1.5) {
            float spin = atan(vAt.y, vAt.x);
            float spikes = 0.5 + 0.5 * sin(spin * 7.0 + seed + uTime * 9.0) * sin(spin * 3.0 - uTime * 13.0);
            float ball = exp(-r * r * 26.0);
            float halo = rim * rim * rim;
            col = vec3(4.8, 3.7, 2.4) * ball * (0.6 + 0.7 * heat);
            col += vec3(1.7, 0.56, 0.12) * halo * (0.34 + 0.3 * heat) * mix(0.7 + 0.6 * spikes, 1.0, uCalm);
          } else {
            // Hot metal: an uneven spot that cools from yellow to a dull red, the rim first.
            float edge = r + 0.12 * sin(atan(vAt.y, vAt.x) * 5.0 + seed) + 0.06 * sin(atan(vAt.y, vAt.x) * 11.0 - seed * 2.0);
            float t = clamp(heat * 1.25 - edge * 0.75, 0.0, 1.0);
            col = blackbody(t) * t * 3.0 * smoothstep(1.0, 0.7, edge);
          }
        }
        gl_FragColor = vec4(col * vBurn.w, 1.0);
      }`,
  });
}

export function createLanceKit({ scene, audio = null, fx = null, settings = null, getTimeline = () => 1 }) {
  const root = new THREE.Group();
  root.name = 'cinder-beam';
  scene.add(root);
  const ribbon = createRibbon();
  const material = createMaterial();
  const banks = LAYERS.map((layer, era) => {
    const geometry = era === 0 ? ribbon : ribbon.clone();
    const burn = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4);
    burn.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aBurn', burn);
    const mesh = new THREE.InstancedMesh(geometry, material, SLOTS);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = `cinder-beam-${era}`;
    mesh.frustumCulled = false;
    mesh.userData.skipAO = true;
    mesh.layers.set(layer);
    mesh.count = 0;
    mesh.visible = false;
    root.add(mesh);
    return { mesh, burn, n: 0 };
  });
  const sound = createLanceAudio({ audio });

  // Everything below is reused: a held trigger allocates nothing here.
  const embers = Array.from({ length: EMBERS }, () => ({ left: 0, life: 1, heat: 0, size: 0, seed: 0, era: 1, pos: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3() }));
  let cursor = 0;
  const cut = { on: false, level: 0, heat: 0, category: 'none', era: 1, to: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0) };
  const _from = new THREE.Vector3();
  const _start = new THREE.Vector3();
  const _path = new THREE.Vector3();
  const _light = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _last = new THREE.Vector3();
  let time = 0;
  let emberIn = 0;
  let sparkIn = 0;
  let smokeIn = 0;
  let lit = false;
  let lighting = null;
  let camera = null;
  let warming = false;

  const calm = () => Boolean(settings?.state?.reducedFlash);
  const low = () => (settings?.quality ?? settings?.state?.quality) === 'Low';

  function write(bank, kind, heat, seed, strength, at, ax, ay, az, bx, by, bz, cx = 0, cy = 0, cz = 0) {
    const i = bank.n;
    if (i >= SLOTS) return;
    bank.n += 1;
    const m = bank.mesh.instanceMatrix.array;
    const o = i * 16;
    m[o] = ax; m[o + 1] = ay; m[o + 2] = az; m[o + 3] = 0;
    m[o + 4] = bx; m[o + 5] = by; m[o + 6] = bz; m[o + 7] = 0;
    m[o + 8] = cx; m[o + 9] = cy; m[o + 10] = cz; m[o + 11] = 0;
    m[o + 12] = at.x; m[o + 13] = at.y; m[o + 14] = at.z; m[o + 15] = 1;
    const b = bank.burn.array;
    b[i * 4] = kind; b[i * 4 + 1] = heat; b[i * 4 + 2] = seed; b[i * 4 + 3] = strength;
  }
  function flush(bank) {
    bank.mesh.count = bank.n;
    bank.mesh.visible = bank.n > 0;
    if (!bank.n) return;
    bank.mesh.instanceMatrix.needsUpdate = true;
    bank.burn.needsUpdate = true;
  }
  /** Two axes across a surface, the first one level. */
  function axes(normal, a, b, size) {
    _up.set(0, 1, 0);
    if (Math.abs(normal.y) > 0.92) _up.set(0, 0, 1);
    a.crossVectors(_up, normal).normalize();
    b.crossVectors(normal, a).normalize().multiplyScalar(size);
    a.multiplyScalar(size);
  }

  function nozzle(out) {
    if (fx?.getWorldMuzzlePosition) return fx.getWorldMuzzlePosition(out);
    if (camera) return out.set(0.13, -0.1, -0.62).applyMatrix4(camera.matrixWorld);
    return out.copy(cut.to);
  }

  function leaveEmber() {
    const e = embers[cursor];
    cursor = (cursor + 1) % EMBERS;
    e.life = 1.1 + 2.9 * cut.heat;
    e.left = e.life;
    e.heat = 0.45 + 0.55 * cut.heat;
    e.size = 0.035 + 0.05 * cut.heat;
    e.seed = Math.random() * 40;
    e.era = cut.era;
    e.pos.copy(cut.to).addScaledVector(cut.normal, 0.008);
    axes(cut.normal, e.a, e.b, e.size);
    _last.copy(cut.to);
  }

  /** What falls off the cut, by the clock rather than by the frame. */
  function shed(dt) {
    const solid = cut.category === 'world';
    emberIn -= dt;
    if (solid && emberIn <= 0 && (_last.distanceTo(cut.to) > 0.045 || emberIn < -0.35)) {
      leaveEmber();
      emberIn = low() ? 0.09 : 0.045;
    }
    sparkIn -= dt;
    smokeIn -= dt;
    if (sparkIn > 0) return;
    sparkIn = (low() ? 0.13 : 0.06) * (1.5 - 0.6 * cut.heat);
    const smoke = smokeIn <= 0 && !low();
    if (smoke) smokeIn = 0.3;
    fx?.spawnBurn?.({ point: cut.to, normal: cut.normal, from: _from, count: low() ? 1 : cut.category === 'vehicle' ? 3 : 2, smoke, timeline: cut.era });
  }

  function present(dt) {
    if (warming) return;
    let embering = false;
    for (const e of embers) embering ||= e.left > 0;
    if (!cut.on && cut.level <= 0 && !embering) {
      if (banks[0].n + banks[1].n > 0) for (const bank of banks) { bank.n = 0; flush(bank); }
      return;
    }
    time = (time + dt) % 600;
    material.uniforms.uTime.value = time;
    material.uniforms.uCalm.value = calm() ? 1 : 0;
    for (const bank of banks) bank.n = 0;

    cut.level = cut.on ? Math.min(1, cut.level + dt / LIGHT_SECONDS) : Math.max(0, cut.level - dt / OUT_SECONDS);
    const { level, heat, to } = cut;
    const touching = cut.category !== 'none';
    if (level > 0) {
      const bank = banks[cut.era];
      nozzle(_from);
      if (cut.on && touching && dt > 0) shed(dt);
      const gain = level * (calm() ? 0.62 : 1);
      _start.copy(_from);
      if (!cut.on) _start.lerp(to, 1 - level); // it leaves the nozzle and runs out into the cut
      _path.subVectors(to, _start);
      if (_path.lengthSq() > 1e-4) write(bank, KIND.beam, heat, 0, gain, _start, 0.12 + 0.05 * heat, 0, 0, 0, 0, 0, _path.x, _path.y, _path.z);
      if (touching) {
        write(bank, KIND.glow, heat, 2, gain, to, 0.3 + 0.24 * heat, 0, 0, 0, 0, 0);
        if (cut.category !== 'enemy') {
          axes(cut.normal, _light, _path, 0.09 + 0.1 * heat);
          _up.copy(to).addScaledVector(cut.normal, 0.012);
          write(bank, KIND.metal, 0.5 + 0.5 * heat, 5, gain, _up, _light.x, _light.y, _light.z, _path.x, _path.y, _path.z);
        }
      }
      // One light: on the cut when there is one, at the nozzle when there is not.
      if (cut.era === getTimeline()) {
        const flicker = calm() ? 1 : 0.92 + 0.08 * Math.sin(time * 61) * Math.sin(time * 23);
        if (touching) _light.copy(to).addScaledVector(cut.normal, 0.28);
        else _light.copy(_from);
        lighting?.setMuzzleFlashLight?.(_light, Math.max(0.02, level * (touching ? 0.5 + 0.5 * heat : 0.35) * flicker * (calm() ? 0.45 : 1)), LOOK);
        lit = true;
      }
    }
    if (lit && (level <= 0 || cut.era !== getTimeline())) {
      lighting?.setMuzzleFlashLight?.(null, 0);
      lit = false;
    }
    for (const e of embers) {
      if (e.left <= 0) continue;
      e.left -= dt;
      if (e.left <= 0) continue;
      const k = e.left / e.life;
      write(banks[e.era], KIND.metal, e.heat * k, e.seed, Math.min(1, k * 3), e.pos, e.a.x, e.a.y, e.a.z, e.b.x, e.b.y, e.b.z);
    }
    banks.forEach(flush);
  }
  const detach = fx?.addLate?.((worldDt, realDt) => present(realDt)) ?? null;

  function clear() {
    cut.on = false;
    cut.level = cut.heat = 0;
    for (const e of embers) e.left = 0;
    for (const bank of banks) {
      bank.n = 0;
      flush(bank);
    }
    if (lit) lighting?.setMuzzleFlashLight?.(null, 0);
    lit = false;
    sound.gutter();
  }

  return {
    root,
    sound,
    /** The pooled muzzle light and the eye, once the mission knows them. */
    bind(deps) {
      lighting = deps?.lighting ?? null;
      camera = deps?.camera ?? null;
    },
    /** The beam is on this frame and ends at `to`; `normal` is null in thin air. Everything is copied. */
    beam(to, normal, heat = 0, category = 'none', timeline = getTimeline()) {
      cut.on = true;
      cut.to.copy(to);
      if (normal) cut.normal.copy(normal);
      cut.heat = heat;
      cut.category = category;
      cut.era = timeline === 1 ? 1 : 0;
      sound.burn(heat, category !== 'none');
    },
    stop() {
      cut.on = false;
      sound.gutter();
    },
    /** Draws a frame. fx.tick does it by itself; only a scene without the game's fx has to call it. */
    draw: present,
    drawnByFx: Boolean(detach),
    reloadBeat: (event) => sound.reloadBeat(event),
    getState: () => ({ on: cut.on, level: cut.level, heat: cut.heat, category: cut.category, drawn: banks.map((b) => b.n), embers: embers.filter((e) => e.left > 0).length }),
    /** One of each kind in front of the camera, for the frame that compiles shaders. */
    setWarmupVisible(on, cam) {
      warming = Boolean(on);
      const [bank] = banks;
      bank.n = 0;
      bank.mesh.layers.set(warming ? 0 : LAYERS[0]);
      if (warming) {
        const eye = cam ?? camera;
        _from.set(0.2, -0.1, -2);
        _path.set(-0.2, 0.1, -1);
        if (eye) {
          eye.updateMatrixWorld?.();
          _from.applyMatrix4(eye.matrixWorld);
          _path.transformDirection(eye.matrixWorld);
        }
        write(bank, KIND.beam, 0.5, 0, 1, _from, 0.1, 0, 0, 0, 0, 0, _path.x, _path.y, _path.z);
        write(bank, KIND.glow, 0.5, 0, 1, _from, 0.2, 0, 0, 0, 0, 0);
        write(bank, KIND.metal, 0.5, 0, 1, _from, 0.1, 0, 0, 0, 0.1, 0);
      }
      flush(bank);
    },
    clear,
    dispose() {
      clear();
      detach?.();
      scene.remove(root);
      for (const { mesh } of banks) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      material.dispose();
      sound.dispose();
    },
  };
}
