import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * NOW-era storm (unit C) seen through the breaches: sky in every opening, instanced rain and splashes
 * under the ceiling rifts, wind drift, lightning, and synthesized rain / wind / thunder.
 */
const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uFlash;
  uniform float uFire;
  uniform float uHigh;
  varying vec2 vUv;
  varying vec3 vW;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    // Project the view ray onto a distant cloud deck so the openings read as deep sky with parallax.
    vec3 ray = normalize(vW - cameraPosition);
    vec2 deck = mix(
      cameraPosition.xz + ray.xz / max(ray.y, 0.22) * 26.0,
      vec2((vW.x + vW.z) * 2.6 + ray.x * 5.0, vW.y * 5.5 - ray.y * 5.0),
      uFire
    );
    vec2 p = deck * 0.13 + vec2(uTime * 0.14, uTime * 0.04);

    float n1 = vnoise(p);
    float n2 = vnoise(p * 2.15 + vec2(4.2, -2.7));
    float billow = n1 * 0.62 + n2 * 0.38;
    float rim = 0.0;
    float bolt = 0.0;

    if (uHigh > 0.5) {
      // Domain-warped thunderheads, silver rims and a forked bolt during the flash.
      vec2 warp = vec2(n1 - 0.5, n2 - 0.5) * 1.3;
      float n3 = vnoise((p + warp) * 3.4 - vec2(uTime * 0.09, uTime * 0.03));
      float n4 = vnoise((p - warp * 0.6) * 8.2 + vec2(uTime * 0.16, -uTime * 0.07));
      billow = billow * 0.52 + n3 * 0.32 + n4 * 0.16;
      rim = smoothstep(0.34, 0.52, billow) * (1.0 - smoothstep(0.52, 0.82, billow)) * (0.35 + n4);
      if (uFlash > 0.01) {
        float seed = floor(uTime * 1.3) * 3.7;
        float ridge = 1.0 - abs(vnoise(p * 2.6 + warp * 1.6 + seed) * 2.0 - 1.0);
        bolt = pow(clamp(ridge, 0.0, 1.0), 22.0) * smoothstep(0.12, 0.8, uFlash);
      }
    }

    // Breaks in the deck glow with cold moonlight; the bellies stay slate blue, never black.
    float gap = 1.0 - smoothstep(0.36, 0.52, billow);
    float moon = pow(max(dot(ray, vec3(-0.487, 0.83, -0.27)), 0.0), 3.0);
    vec3 c = mix(vec3(0.012, 0.032, 0.085), vec3(0.04, 0.085, 0.19), smoothstep(0.38, 0.72, billow));
    c = mix(c, vec3(0.07, 0.23, 0.55) + vec3(0.45, 0.62, 0.85) * moon, gap);
    c += vec3(0.2, 0.4, 0.75) * rim * (0.45 + 0.6 * moon);
    c += vec3(0.75, 1.05, 1.65) * uFlash * (0.4 + billow * 1.3);
    c += vec3(3.2, 3.9, 5.0) * bolt * 2.4;

    // Burning city outside the barred windows: fire glow, smoke, and a skyline with a few lit windows.
    if (uFire > 0.5) {
      float smoke = vnoise(vec2(vUv.x * 6.5 + uTime * 0.28, vUv.y * 4.5 - uTime * 0.95));
      float flicker = 0.72 + 0.28 * vnoise(vec2(vUv.x * 11.0, uTime * 5.5 - vUv.y * 5.0));
      float horizonFire = smoothstep(0.92, 0.05, vUv.y) * flicker;
      vec3 emberCol = mix(vec3(2.3, 0.62, 0.08), vec3(1.0, 0.22, 0.04), vUv.y);
      c = mix(c, c * 0.6 + emberCol * flicker, horizonFire * (0.9 - smoke * 0.4));
      float col = floor(vUv.x * 13.0 + vW.x);
      float roof = 0.14 + 0.38 * hash(vec2(col, 3.0)) * hash(vec2(col, 9.0) + 1.3);
      if (vUv.y < roof) {
        float lit = step(0.86, hash(floor(vec2(vUv.x * 52.0 + vW.x * 4.0, vUv.y * 24.0))));
        c = vec3(0.07, 0.035, 0.04) + vec3(1.6, 0.7, 0.18) * lit;
      }
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;
const UV_VERT =
  'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

const RAIN_VERT = /* glsl */ `
  attribute vec4 aDrop;  // xz offset, fall height, phase
  attribute vec3 aBase;
  uniform float uTime;
  uniform float uWind;
  varying float vA;
  varying float vGlint;
  void main() {
    float h = aDrop.z;
    float t = fract(uTime * (11.5 / h) * (0.85 + fract(aDrop.w * 7.3) * 0.3) + aDrop.w);
    float y = aBase.y + h * (1.0 - t);
    vec3 dir = normalize(vec3(uWind * 0.18, -1.0, 0.04));
    vec3 p = vec3(aBase.x + aDrop.x + uWind * 0.18 * h * t, y, aBase.z + aDrop.y);
    vec3 toCam = p - cameraPosition;
    float dist = max(0.5, length(toCam));
    vec3 side = normalize(cross(dir, toCam));
    p += side * position.x * 0.011 + dir * position.y * 0.56;
    float distFade = smoothstep(0.9, 2.2, dist) * (1.0 - smoothstep(24.0, 42.0, dist));
    vA = (position.y + 0.5) * distFade;
    vGlint = fract(aDrop.w * 19.37);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const SPLASH_VERT = /* glsl */ `
  attribute vec4 aDrop;
  attribute vec3 aBase;
  uniform float uTime;
  varying vec2 vUv;
  varying float vA;
  void main() {
    float t = fract(uTime * 2.5 + aDrop.w * 3.7);
    float s = 0.045 + t * 0.21;
    vec3 p = vec3(aBase.x + aDrop.x, aBase.y + 0.015, aBase.z + aDrop.y) + vec3(position.x, 0.0, position.y) * s;
    vUv = uv;
    vA = (1.0 - t) * (1.0 - t * 0.35);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

function instancedQuads(rifts, count, floorFor) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const drop = new Float32Array(count * 4);
  const base = new Float32Array(count * 3);
  let s = 777;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const area = rifts.reduce((a, r) => a + r.r * r.r, 0);
  for (let i = 0; i < count; i++) {
    let pick = rand() * area;
    const rift = rifts.find((r) => (pick -= r.r * r.r) <= 0) || rifts[0];
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * rift.r;
    const floor = floorFor(rift);
    drop.set([Math.cos(a) * d, Math.sin(a) * d, rift.y - floor, rand()], i * 4);
    base.set([rift.x, floor, rift.z], i * 3);
  }
  geo.setAttribute('aDrop', new THREE.InstancedBufferAttribute(drop, 4));
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3));
  geo.instanceCount = count;
  return geo;
}

function createAudioBed(audio) {
  let nodes = null;
  function build() {
    const link = audio?.getBus?.();
    if (!link) return null;
    const { ctx, bus } = link;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const loop = (type, freq, q) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(bus);
      src.start(0, Math.random() * 2);
      return { filter, gain };
    };
    return { ctx, bus, buffer, rain: loop('highpass', 1800, 0.4), wind: loop('bandpass', 320, 1.4) };
  }
  return {
    set(rain, wind, windHz) {
      nodes ||= build();
      if (!nodes) return;
      const t = nodes.ctx.currentTime;
      nodes.rain.gain.gain.setTargetAtTime(rain, t, 0.3);
      nodes.wind.gain.gain.setTargetAtTime(wind, t, 0.4);
      nodes.wind.filter.frequency.setTargetAtTime(windHz, t, 0.5);
    },
    thunder(delay) {
      if (!nodes) return;
      const { ctx, bus, buffer } = nodes;
      const t = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = 0.5;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, t);
      filter.frequency.exponentialRampToValueAtTime(70, t + 2.6);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.7, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
      src.connect(filter).connect(gain).connect(bus);
      src.start(t);
      src.stop(t + 3.4);
    },
  };
}

export function createStorm({ rifts, windows, audio, floorAt = () => 0 }) {
  const uniforms = { uTime: { value: 0 }, uFlash: { value: 0 }, uWind: { value: 1 }, uHigh: { value: 1 } };
  const sky = new THREE.Group();
  const fx = new THREE.Group();
  const skyMat = (fire) =>
    new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uFlash: uniforms.uFlash, uFire: { value: fire }, uHigh: uniforms.uHigh },
      vertexShader: UV_VERT,
      fragmentShader: SKY_FRAG,
    });
  const holes = rifts.map((r) => {
    const geo = new THREE.CircleGeometry(r.r * 1.02, 24);
    geo.rotateX(Math.PI / 2);
    return geo.translate(r.x, r.y, r.z);
  });
  const panes = windows.map((w) => new THREE.PlaneGeometry(1.64, 0.82).rotateY(w.yaw).translate(w.x, w.y, w.z));
  sky.add(new THREE.Mesh(mergeGeometries(holes), skyMat(0)), new THREE.Mesh(mergeGeometries(panes), skyMat(1)));

  const RAIN = 2000;
  const SPLASH = 200;
  const rain = new THREE.Mesh(
    instancedQuads(rifts, RAIN, floorAt),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: RAIN_VERT,
      fragmentShader: /* glsl */ `
        uniform float uFlash;
        varying float vA;
        varying float vGlint;
        void main() {
          vec3 col = mix(vec3(0.62, 0.82, 1.08), vec3(1.25, 0.86, 0.46), step(0.82, vGlint) * 0.7);
          col *= (1.0 + uFlash * 3.4);
          gl_FragColor = vec4(col, vA * 0.46);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const splash = new THREE.Mesh(
    instancedQuads(rifts, SPLASH, floorAt),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: SPLASH_VERT,
      fragmentShader: /* glsl */ `
        uniform float uFlash;
        varying vec2 vUv;
        varying float vA;
        void main() {
          float d = length(vUv * 2.0 - 1.0);
          float outerRing = smoothstep(0.60, 0.82, d) * smoothstep(1.0, 0.86, d);
          float innerRing = smoothstep(0.24, 0.42, d) * smoothstep(0.56, 0.44, d) * 0.45;
          float ring = outerRing + innerRing;
          vec3 col = vec3(0.58, 0.74, 0.92) * (1.0 + uFlash * 2.4);
          gl_FragColor = vec4(col, ring * vA * 0.62);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  rain.frustumCulled = splash.frustumCulled = false;
  fx.add(rain, splash);

  const bed = createAudioBed(audio);
  let nextStrike = 4;
  let strikeAge = 10;
  let audioClock = 0;

  return {
    sky,
    fx,
    setLow(low) {
      uniforms.uHigh.value = low ? 0 : 1;
      rain.geometry.instanceCount = low ? 450 : RAIN;
      splash.geometry.instanceCount = low ? 40 : SPLASH;
    },
    strike() {
      strikeAge = 0;
      bed.thunder(0.4 + Math.random() * 1.6);
    },
    /** Returns the lightning level 0..1. */
    tick(dt, { active, camera }) {
      uniforms.uTime.value += dt;
      const t = uniforms.uTime.value;
      uniforms.uWind.value = 0.7 + 0.45 * Math.sin(t * 0.37) + 0.2 * Math.sin(t * 1.3);
      strikeAge += dt;
      nextStrike -= dt;
      if (active && nextStrike <= 0) {
        nextStrike = 7 + Math.random() * 11;
        this.strike();
      }
      // Double flash: a sharp hit and a weaker echo.
      const pulse = (at, k) => (strikeAge < at ? 0 : Math.exp(-(strikeAge - at) * 11) * k);
      const flash = active ? Math.min(1, pulse(0, 0.7) + pulse(0.19, 1)) : 0;
      uniforms.uFlash.value = flash;
      audioClock -= dt;
      if (audioClock <= 0) {
        audioClock = 0.2;
        let near = 0;
        for (const r of rifts) {
          near = Math.max(near, 1 - Math.hypot(camera.position.x - r.x, camera.position.z - r.z) / 12);
        }
        bed.set(active ? 0.02 + near * 0.07 : 0, active ? 0.05 + uniforms.uWind.value * 0.04 : 0, 220 + uniforms.uWind.value * 220);
      }
      return flash;
    },
  };
}
