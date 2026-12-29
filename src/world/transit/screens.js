/**
 * The Civil Notice: every holoscreen on the spine shows the same thing. Two pictures painted once (Holt named a
 * deserter, total lockdown), one shader, one instanced draw. And the painted signs of both eras, one sheet each.
 */
import * as THREE from 'three';
import { N } from './build.js';

const SANS = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
};
const textureOf = (canvas) => {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
function fitted(g, text, x, y, px, room, weight = 800, face = SANS) {
  g.font = `${weight} ${px}px ${face}`;
  const w = g.measureText(text).width;
  if (w > room) g.font = `${weight} ${Math.floor((px * room) / w)}px ${face}`;
  g.fillText(text, x, y);
}

/** Head and shoulders of a soldier, helmet off: dark against a lit card, as on an identity photo. */
function portrait(g, x, y, w, h) {
  const back = g.createLinearGradient(x, y, x, y + h);
  back.addColorStop(0, '#ff9a72');
  back.addColorStop(1, '#8a2a18');
  g.fillStyle = back;
  g.fillRect(x, y, w, h);
  g.strokeStyle = 'rgba(40, 4, 0, 0.35)';
  g.lineWidth = 2;
  for (let i = 1; i < 9; i++) {
    g.beginPath();
    g.moveTo(x, y + (h * i) / 9);
    g.lineTo(x + w, y + (h * i) / 9);
    g.stroke();
  }
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.translate(x + w / 2, y + h);
  g.scale(w / 200, w / 200);
  g.fillStyle = '#1a0502';
  g.beginPath(); // shoulders and collar
  g.moveTo(-104, 0);
  g.bezierCurveTo(-100, -52, -70, -66, -34, -76);
  g.lineTo(-28, -112);
  g.lineTo(28, -112);
  g.lineTo(34, -76);
  g.bezierCurveTo(70, -66, 100, -52, 104, 0);
  g.fill();
  g.beginPath(); // jaw and skull
  g.moveTo(-39, -172);
  g.bezierCurveTo(-42, -214, 42, -214, 39, -172);
  g.bezierCurveTo(41, -140, 26, -104, 0, -102);
  g.bezierCurveTo(-26, -104, -41, -140, -39, -172);
  g.fill();
  g.fillStyle = '#341008'; // light along one cheek, the ear, the collar tabs
  g.beginPath();
  g.moveTo(20, -190);
  g.bezierCurveTo(36, -176, 34, -140, 12, -112);
  g.bezierCurveTo(26, -140, 26, -168, 20, -190);
  g.fill();
  g.fillRect(-60, -40, 26, 8);
  g.fillRect(34, -40, 26, 8);
  g.restore();
  g.strokeStyle = '#ffd0b8';
  g.lineWidth = 5;
  g.strokeRect(x, y, w, h);
}

function paintNotice(mode) {
  const [W, H] = [1024, 512];
  const [canvas, g] = canvasOf(W, H);
  g.fillStyle = mode === 'deserter' ? '#2a0703' : '#241002';
  g.fillRect(0, 0, W, H);
  const hot = mode === 'deserter' ? '#ff5a34' : '#ff9a30';
  g.fillStyle = hot;
  g.fillRect(0, 0, W, 66);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = '#1a0402';
  fitted(g, 'CIVIL NOTICE', 26, 36, 54, 460, 900);
  g.textAlign = 'right';
  fitted(g, 'MERROW ARC AUTHORITY', W - 26, 36, 36, 420, 700);
  g.textAlign = 'left';
  if (mode === 'deserter') {
    portrait(g, 30, 94, 268, 386);
    g.fillStyle = '#ffe0d2';
    fitted(g, 'SERGEANT', 332, 128, 58, 660, 700);
    fitted(g, 'VAUGHN HOLT', 332, 200, 98, 664, 900);
    g.fillStyle = hot;
    g.fillRect(332, 252, 660, 6);
    fitted(g, 'IS A DANGER TO THE ARC', 332, 308, 76, 664, 800);
    g.fillStyle = '#ffe0d2';
    fitted(g, 'REPORT HIS LOCATION', 332, 384, 72, 664, 800);
    g.fillStyle = '#c86448';
    fitted(g, '4TH COMPANY  /  DESERTER  /  APPROACH ARMED', 332, 450, 32, 664, 600);
  } else {
    g.textAlign = 'center';
    g.fillStyle = '#ffe6c4';
    fitted(g, 'TOTAL LOCKDOWN', W / 2, 200, 140, 940, 900);
    g.fillStyle = hot;
    fitted(g, 'REMAIN IN YOUR BLOCK', W / 2, 330, 88, 940, 800);
    g.fillStyle = '#c88448';
    fitted(g, 'TRANSIT SPINE CLOSED ON EVERY TIER', W / 2, 432, 44, 940, 600);
  }
  return textureOf(canvas);
}

/**
 * The screens: places are { x, y, z, w, yaw } (yaw 0 faces +z), 2 to 1. They hang in 2650 only.
 * setMode: 'off' | 'deserter' | 'lockdown'.
 */
export function createScreens(places, timeUniform) {
  const textures = { deserter: paintNotice('deserter'), lockdown: paintNotice('lockdown') };
  const geometry = new THREE.PlaneGeometry(1, 0.5);
  const uniforms = { uTime: timeUniform, uMap: { value: textures.deserter }, uPower: { value: 0 }, uCalm: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    name: 'TransitNotice', uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv; varying float vSeed; varying float vFade;
      void main() {
        vUv = uv;
        vec4 at = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vSeed = fract(at.x * 0.137);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vFade = 1.0 - smoothstep(70.0, 165.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform float uTime, uPower, uCalm;
      varying vec2 vUv; varying float vSeed; varying float vFade;
      float h1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
      void main() {
        float beat = floor(uTime * 9.0 + vSeed * 40.0);
        float torn = step(0.965, h1(beat + vSeed * 9.0)) * (1.0 - uCalm);
        vec2 uv = vUv;
        uv.x += torn * (h1(floor(uv.y * 22.0) + beat) - 0.5) * 0.12;
        vec3 c = texture2D(uMap, gl_FrontFacing ? uv : vec2(1.0 - uv.x, uv.y)).rgb;
        c = c * c * 1.35 + c * 0.35; // deeper darks: it hangs in the air
        float line = 0.86 + 0.14 * sin(vUv.y * 420.0);
        float roll = 1.0 + 0.16 * smoothstep(0.9, 1.0, sin(vUv.y * 3.0 - uTime * 1.3 + vSeed * 6.0));
        vec2 e = min(vUv, 1.0 - vUv);
        float rim = smoothstep(0.0, 0.012, min(e.x * 2.0, e.y));
        gl_FragColor = vec4(c * line * roll * 2.0 * rim, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * uPower * vFade, 0.72 * uPower * rim * vFade);
      }`,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  mesh.name = 'l6-notices';
  mesh.layers.set(N);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.userData.skipAO = true;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  places.forEach((p, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromEuler(e.set(0, p.yaw, 0)), new THREE.Vector3(p.w, p.w, 1))));
  let target = 0;
  let next = 'deserter';
  return {
    mesh,
    setMode(mode) {
      target = mode === 'off' ? 0 : 1;
      if (textures[mode]) next = mode;
      if (uniforms.uPower.value < 0.02) uniforms.uMap.value = textures[next];
    },
    setWarming(on) {
      uniforms.uPower.value = on ? 1 : target;
    },
    tick(dt, calm) {
      uniforms.uCalm.value = calm ? 1 : 0;
      const p = uniforms.uPower;
      const swapping = uniforms.uMap.value !== textures[next];
      const to = swapping ? 0 : target;
      p.value += Math.sign(to - p.value) * Math.min(Math.abs(to - p.value), dt * 3);
      if (swapping && p.value <= 0.01) uniforms.uMap.value = textures[next];
      mesh.visible = p.value > 0.01 || swapping;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
      for (const t of Object.values(textures)) t.dispose();
    },
  };
}

const ROWS = 12;
/**
 * Painted boards: `add(lines, w, x, y, z, yaw, style)` puts one 8 to 1.6 board up, `build()` makes one mesh per
 * `group` out of all of them. style: { bg, fg, accent, serif, glow }.
 */
export function createBoards(layer, { glow = 0 } = {}) {
  const cells = new Map();
  const [canvas, g] = canvasOf(1024, 1536);
  const quads = [];
  const [CW, CH] = [512, 1536 / ROWS];
  function cellFor(lines, style) {
    const key = JSON.stringify([lines, style]);
    if (cells.has(key)) return cells.get(key);
    const n = cells.size;
    if (n >= ROWS * 2) throw new Error('Level 6: the sheet of signs is full');
    cells.set(key, n);
    const [x, y] = [(n % 2) * CW, Math.floor(n / 2) * CH];
    g.save();
    g.beginPath();
    g.rect(x, y, CW, CH);
    g.clip();
    g.fillStyle = style.bg ?? '#14181b';
    g.fillRect(x, y, CW, CH);
    if (style.stripes) {
      g.fillStyle = style.stripes;
      for (let k = -2; k < 26; k++) {
        g.beginPath();
        g.moveTo(x + k * 34, y + CH);
        g.lineTo(x + k * 34 + 17, y + CH);
        g.lineTo(x + k * 34 + 17 + CH * 0.5, y);
        g.lineTo(x + k * 34 + CH * 0.5, y);
        g.fill();
      }
      g.fillStyle = style.bg;
      g.fillRect(x + 18, y + 16, CW - 36, CH - 32);
    }
    g.strokeStyle = style.accent ?? style.fg;
    g.lineWidth = 4;
    if (!style.stripes) g.strokeRect(x + 7, y + 7, CW - 14, CH - 14);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = style.fg;
    const face = style.serif ? SERIF : SANS;
    if (lines.length === 1) fitted(g, lines[0], x + CW / 2, y + CH / 2 + 3, 78, CW - 56, style.serif ? 700 : 900, face);
    else {
      fitted(g, lines[0], x + CW / 2, y + CH * 0.38, 60, CW - 50, style.serif ? 700 : 900, face);
      g.fillStyle = style.accent ?? style.fg;
      fitted(g, lines[1], x + CW / 2, y + CH * 0.74, 30, CW - 60, 700, face);
    }
    g.restore();
    return n;
  }
  let material = null;
  let texture = null;
  const geometries = [];
  return {
    add(group, lines, w, x, y, z, yaw, style) {
      quads.push({ group, n: cellFor(lines, style), w, x, y, z, yaw });
    },
    build() {
      texture = textureOf(canvas);
      material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.62, metalness: 0.05, emissive: '#ffffff', emissiveMap: texture, emissiveIntensity: glow });
      for (const group of new Set(quads.map((k) => k.group))) {
        const [pos, nrm, uv] = [[], [], []];
        for (const k of quads) {
          if (k.group !== group) continue;
          const [c, s] = [Math.cos(k.yaw), Math.sin(k.yaw)];
          const h = k.w / 4;
          const [u0, v1] = [(k.n % 2) / 2, 1 - Math.floor(k.n / 2) / ROWS];
          for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
            pos.push(k.x + c * (a - 0.5) * k.w + s * 0.012, k.y + (b - 0.5) * h, k.z - s * (a - 0.5) * k.w + c * 0.012);
            nrm.push(s, 0, c);
            uv.push(u0 + a / 2, v1 - (1 - b) / ROWS);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        const mesh = new THREE.Mesh(geo, material);
        mesh.name = 'l6-boards';
        mesh.layers.set(layer);
        mesh.receiveShadow = true;
        group.add(mesh);
        geometries.push(geo);
      }
    },
    dispose() {
      for (const geo of geometries) geo.dispose();
      material?.dispose();
      texture?.dispose();
    },
  };
}
