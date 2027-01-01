/**
 * What the screens of the command post and the pilot's room show: one sheet painted once, one shader, one draw.
 * Places are { cell, x, y, z, w, yaw } (yaw 0 faces +z). The photograph on the console is a cell of the same sheet.
 */
import * as THREE from 'three';
import { LAYER_NOW } from '../layers.js';
import { DATE } from './layout.js';

const SANS = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const MONO = '"Share Tech Mono", Consolas, monospace';
const SIZE = [2048, 1024];
/** x, y, w, h on the sheet, and 1 for paper instead of a lit panel. */
export const CELLS = Object.freeze({
  feed: [0, 0, 512, 288, 0], map: [512, 0, 512, 288, 0], roster: [0, 288, 512, 288, 0], trace: [512, 288, 512, 288, 0],
  list: [1024, 0, 1024, 576, 0], log: [0, 576, 512, 288, 0], photo: [512, 576, 384, 288, 1],
});
/** Every word on them, so that a test can read it. */
export const SCREEN_TEXT = Object.freeze({
  list: [
    'ORDER 7  /  ESSENTIAL PERSONS', `REVISION OF ${DATE.now}`,
    '0417  GARRICK, ROSS      COLONEL, 4TH COMPANY', '0418  TIER 1 WATER BOARD      14 PERSONS', '0432  TIER 1 RECORDS      9 PERSONS',
    'NOT LISTED:  RATION BLOCKS 11 TO 24',
    'COMMANDER VOSS: RELIEVED 3 OCTOBER. ESC-1 SURRENDERED.', 'CUT DOWN FOR RECOVERY RIGS.',
  ],
  feed: ['TIER 3 COMMONS  CAM 04', 'REPLAY'],
  map: ['DIG NINE  LEVEL 2', 'LONGCASE WORKSHOP', 'RIG STORES'],
  roster: ['4TH CONTAINMENT COMPANY', 'ALL SECTIONS: HOLD AT THE LIFT'],
  trace: ['SIGNALS  /  SPC BRANDT L.', 'TRACE: HOLT, V.  LAST 4 DAYS', '11 RECORDS FOUND', '11 RECORDS ERASED'],
  log: ['LONGCASE  /  TRANSIT 11', 'PILOT: GARRICK, O.', 'PLAYBACK READY'],
});

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
};
/** A man on his feet, as a dark shape: for the replay and the photograph. */
function figure(g, x, y, h, color) {
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(x, y - h * 0.92, h * 0.058, h * 0.078, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(x - h * 0.05, y - h * 0.84);
  g.lineTo(x - h * 0.14, y - h * 0.78);
  g.lineTo(x - h * 0.16, y - h * 0.45);
  g.lineTo(x - h * 0.1, y - h * 0.45);
  g.lineTo(x - h * 0.1, y);
  g.lineTo(x - h * 0.02, y);
  g.lineTo(x, y - h * 0.42);
  g.lineTo(x + h * 0.02, y);
  g.lineTo(x + h * 0.1, y);
  g.lineTo(x + h * 0.1, y - h * 0.45);
  g.lineTo(x + h * 0.16, y - h * 0.45);
  g.lineTo(x + h * 0.14, y - h * 0.78);
  g.lineTo(x + h * 0.05, y - h * 0.84);
  g.fill();
}

function paint() {
  const [canvas, g] = canvasOf(...SIZE);
  const open = (id, bg) => {
    const [x, y, w, h] = CELLS[id];
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    return [w, h];
  };
  const say = (text, x, y, px, color, face = SANS, weight = 700) => {
    g.font = `${weight} ${px}px ${face}`;
    g.fillStyle = color;
    g.textBaseline = 'middle';
    g.fillText(text, x, y);
  };
  let [w, h] = open('feed', '#0b1a22');
  const t = SCREEN_TEXT;
  for (let r = 0; r < 6; r++) for (let c = 0; c < 15; c++) {
    g.fillStyle = (r * 5 + c * 3) % 7 < 4 ? '#8fb8c4' : '#14303c';
    g.fillRect(14 + c * 33, 42 + r * 22, 17, 10);
  }
  g.fillStyle = '#1c3742';
  g.fillRect(0, 190, w, h);
  for (const x of [70, 128, 390, 452]) figure(g, x, 262, 92, '#050b0e');
  g.globalAlpha = 0.55; // one frame has him, the next has not
  figure(g, 256, 258, 112, '#dff4ff');
  g.globalAlpha = 1;
  say(t.feed[0], 14, 20, 22, '#d8f2ff');
  say(t.feed[1], w - 86, 20, 22, '#ff6a4a');
  g.restore();

  [w, h] = open('map', '#071519');
  g.strokeStyle = '#3f8ea6';
  g.lineWidth = 3;
  for (const [x, y, ww, hh] of [[20, 90, 90, 90], [122, 116, 40, 34], [180, 116, 40, 34], [236, 130, 40, 40], [290, 84, 84, 110], [384, 84, 84, 110]]) g.strokeRect(x, y, ww, hh);
  g.fillStyle = '#ff6a3a';
  for (const [x, y] of [[310, 120], [336, 150], [352, 108], [402, 130], [430, 160], [446, 110]]) g.fillRect(x, y, 9, 9);
  say(t.map[0], 16, 28, 28, '#a6e2f2');
  say(t.map[1], 180, 222, 22, '#ff9a6a');
  say(t.map[2], 180, 250, 22, '#ff9a6a');
  g.restore();

  [w, h] = open('roster', '#08161b');
  say(t.roster[0], 16, 30, 30, '#a6e2f2');
  for (let i = 0; i < 24; i++) {
    g.fillStyle = i % 9 === 4 ? '#a04a2a' : '#2f7184';
    g.fillRect(18 + (i % 6) * 80, 66 + Math.floor(i / 6) * 38, 66, 24);
  }
  say(t.roster[1], 16, 252, 26, '#ffcf8a');
  g.restore();

  [w, h] = open('trace', '#07140f');
  say(t.trace[0], 18, 34, 27, '#9fe8c0', MONO, 400);
  say(t.trace[1], 18, 104, 27, '#9fe8c0', MONO, 400);
  say(t.trace[2], 18, 152, 27, '#9fe8c0', MONO, 400);
  say(t.trace[3], 18, 200, 27, '#ffb46a', MONO, 400);
  g.restore();

  [w, h] = open('list', '#06131a');
  g.fillStyle = '#9fd8ea';
  g.fillRect(0, 0, w, 84);
  say(t.list[0], 30, 44, 54, '#06131a', SANS, 900);
  say(t.list[1], 30, 122, 32, '#6fb4c8');
  g.fillStyle = '#123a48';
  g.fillRect(22, 152, w - 44, 58);
  say(t.list[2], 34, 182, 42, '#ffe2b0', SANS, 800);
  say(t.list[3], 34, 242, 36, '#9fd8ea');
  say(t.list[4], 34, 292, 36, '#9fd8ea');
  g.fillStyle = '#4a1a10';
  g.fillRect(22, 332, w - 44, 66);
  say(t.list[5], 34, 366, 44, '#ffb09a', SANS, 800);
  say(t.list[6], 34, 456, 36, '#ffcf8a');
  say(t.list[7], 34, 506, 36, '#ffcf8a');
  g.restore();

  [w, h] = open('log', '#150d04');
  say(t.log[0], 20, 40, 34, '#ffc98a');
  say(t.log[1], 20, 84, 30, '#ffc98a');
  g.strokeStyle = '#ff9a3c';
  g.lineWidth = 3;
  g.beginPath();
  for (let x = 20; x < 492; x += 4) g.lineTo(x, 166 + Math.sin(x * 0.31) * 34 * Math.abs(Math.sin(x * 0.021)) * (x > 410 ? 0 : 1));
  g.stroke();
  say(t.log[2], 20, 252, 28, '#ffe2b8');
  g.restore();

  [w, h] = open('photo', '#d8cdb4');
  g.fillStyle = '#9aa79c';
  g.fillRect(18, 18, w - 36, h - 60);
  g.fillStyle = '#6c7a5e';
  g.fillRect(18, 176, w - 36, h - 218);
  figure(g, 176, 240, 190, '#33302b');
  figure(g, 236, 240, 84, '#4a4238');
  g.restore();
  return canvas;
}

export function createScreens(places, timeUniform) {
  const canvas = paint();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const [pos, uv, seed] = [[], [], []];
  places.forEach((p, i) => {
    const [cx, cy, cw, ch, paper] = CELLS[p.cell];
    const [c, s] = [Math.cos(p.yaw), Math.sin(p.yaw)];
    const hgt = (p.w * ch) / cw;
    const tilt = p.tilt ?? 0;
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const up = (b - 0.5) * hgt;
      const back = -up * Math.sin(tilt);
      pos.push(p.x + c * (a - 0.5) * p.w + s * back, p.y + up * Math.cos(tilt), p.z - s * (a - 0.5) * p.w + c * back);
      uv.push((cx + a * cw) / SIZE[0], 1 - (cy + (1 - b) * ch) / SIZE[1]);
      seed.push(paper ? -1 : (i * 0.37) % 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const material = new THREE.ShaderMaterial({
    name: 'GarrickScreens', side: THREE.DoubleSide,
    uniforms: { uMap: { value: texture }, uTime: timeUniform, uCalm: { value: 0 } },
    vertexShader: `
      attribute float aSeed; varying vec2 vUv; varying float vSeed;
      void main() { vUv = uv; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D uMap; uniform float uTime, uCalm; varying vec2 vUv; varying float vSeed;
      void main() {
        vec3 c = texture2D(uMap, vUv).rgb;
        if (vSeed < 0.0) { c *= 0.42; }
        else {
          float line = 0.88 + 0.12 * sin(vUv.y * 2600.0);
          float roll = 1.0 + 0.14 * smoothstep(0.92, 1.0, sin(vUv.y * 9.0 - uTime * (1.1 + vSeed) + vSeed * 6.0)) * (1.0 - uCalm);
          c = c * line * roll * 1.35 + vec3(0.004, 0.01, 0.014);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'l8-screens';
  mesh.layers.set(LAYER_NOW);
  mesh.userData.skipAO = true;
  return {
    mesh,
    setCalm: (on) => (material.uniforms.uCalm.value = on ? 1 : 0),
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
