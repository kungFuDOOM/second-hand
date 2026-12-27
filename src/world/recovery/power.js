/**
 * What runs on the grid in 2650, and what comes on when it fails: lit strips that answer to the mains, the floor
 * strips that lead to the lift, the lamps on the archive racks and the console's progress screen. Everything
 * moves through uniforms, so a blackout or a copy step never touches a material's program.
 */
import * as THREE from 'three';

const PANEL_VERT = `
attribute vec3 aColor;
attribute vec2 aMode; // 0 mains, 1 emergency, 2 archive lamp; then its place in the order, 0..1
uniform float uMains, uEmergency, uCopy, uBattery, uTime;
varying vec3 vLight;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  float level = uMains;
  if (aMode.x > 1.5) {
    float lit = smoothstep(aMode.y, aMode.y + 0.012, uCopy);
    float head = lit * (1.0 - smoothstep(aMode.y + 0.03, aMode.y + 0.09, uCopy)); // the rack being read now
    float beat = 0.62 + 0.38 * step(0.35, fract(sin(floor(uTime * 11.0) + aMode.y * 71.0) * 437.5));
    level = (0.035 + lit * mix(0.8, 1.5 * beat, head)) * uBattery;
  } else if (aMode.x > 0.5) {
    float run = 0.5 + 0.5 * sin(world.x * 0.42 - uTime * 3.2); // walks east, to the lift
    level = uEmergency * (0.55 + 0.75 * run * run * run);
  }
  vLight = aColor * level;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const PANEL_FRAG = `
varying vec3 vLight;
void main() { gl_FragColor = vec4(vLight, 1.0); }`;

const MODES = { mains: 0, emergency: 1, copy: 2 };
/** panels: { box: [x0, y0, z0, x1, y1, z1], color, gain, mode, order? }. One draw. */
export function createPanels(panels, layer) {
  const [pos, col, mode] = [[], [], []];
  const c = new THREE.Color();
  for (const p of panels) {
    const [x0, y0, z0, x1, y1, z1] = p.box;
    const box = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).toNonIndexed();
    box.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    c.set(p.color).multiplyScalar(p.gain);
    const at = box.attributes.position;
    for (let i = 0; i < at.count; i++) {
      pos.push(at.getX(i), at.getY(i), at.getZ(i));
      col.push(c.r, c.g, c.b);
      mode.push(MODES[p.mode], p.order ?? 0);
    }
    box.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
  geometry.setAttribute('aMode', new THREE.Float32BufferAttribute(mode, 2));
  const uniforms = { uMains: { value: 1 }, uEmergency: { value: 0 }, uCopy: { value: 0 }, uBattery: { value: 1 }, uTime: { value: 0 } };
  const material = new THREE.ShaderMaterial({ name: 'RecoveryPanels', uniforms, vertexShader: PANEL_VERT, fragmentShader: PANEL_FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'recovery-panels';
  mesh.layers.set(layer);
  return { mesh, uniforms, dispose: () => (geometry.dispose(), material.dispose()) };
}

// Figures for the percentage, 3 by 5 dots, read left to right and down.
const FIGURES = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
const SCREEN_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SCREEN_FRAG = `
uniform sampler2D uText;
uniform float uCopy, uPower, uTime, uMeter;
varying vec2 vUv;
const int FIGURES[10] = int[10](${FIGURES.map((f) => parseInt(f, 2)).join(', ')});
float figure(vec2 p, int n) {
  if (p.x < 0.0 || p.x >= 1.0 || p.y < 0.0 || p.y >= 1.0) return 0.0;
  int cell = int(floor(p.x * 3.0)) + 3 * int(floor((1.0 - p.y) * 5.0));
  vec2 dot2 = fract(p * vec2(3.0, 5.0));
  float body = step(0.06, dot2.x) * step(0.06, dot2.y);
  return float((FIGURES[n] >> (14 - min(cell, 14))) & 1) * body;
}
void main() {
  vec4 ink = texture2D(uText, vUv);
  // Eight files in the list: each brightens as it comes across, the one in hand blinks.
  float row = floor((0.80 - vUv.y) / 0.0625);
  float inList = uMeter * step(0.0, row) * step(row, 7.5);
  float done = clamp(uCopy * 8.0 - row, 0.0, 1.0);
  float busy = step(0.001, done) * step(done, 0.999);
  float text = ink.r * mix(1.0, 0.16 + 0.84 * step(0.999, done) + busy * (0.35 + 0.35 * step(0.5, fract(uTime * 2.0))), inList);
  vec2 bar = (vUv - vec2(0.05, 0.08)) / vec2(0.66, 0.13);
  float frame = uMeter * step(0.0, bar.x) * step(bar.x, 1.0) * step(0.0, bar.y) * step(bar.y, 1.0);
  vec2 rim = min(bar, 1.0 - bar) * vec2(5.0, 1.0);
  float edge = frame * step(min(rim.x, rim.y), 0.07);
  float fill = frame * step(bar.x, uCopy) * step(0.16, fract(bar.x * 26.0)) * step(0.16, min(rim.x, rim.y));
  int whole = int(floor(uCopy * 100.0 + 0.5));
  vec2 at = (vUv - vec2(0.745, 0.075)) / vec2(0.055, 0.15);
  float digits = (whole > 99 ? figure(at, 1) : 0.0) + (whole > 9 ? figure(at - vec2(1.25, 0.0), (whole / 10) % 10) : 0.0) + figure(at - vec2(2.5, 0.0), whole % 10);
  digits *= uMeter;
  vec3 amber = vec3(1.0, 0.44, 0.07);
  vec3 teal = vec3(0.2, 0.95, 0.8);
  vec3 color = amber * 0.035 + mix(amber, teal, step(0.999, uCopy)) * (text + digits * 1.3 + edge * 0.6 + fill * 1.2);
  color *= 0.86 + 0.14 * sin(vUv.y * 340.0);
  color *= smoothstep(0.0, 0.02, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  gl_FragColor = vec4(color * 1.7 * uPower, 1.0);
}`;

const LOG = ['ENTRY 0417   PILOT GARRICK', 'FULL TRANSIT REPORTED', 'ANCHOR HOLDS', 'THE WINDOW IS REAL', '', 'RECOMMENDATION', 'CLOSE THE PROGRAM', 'SEAL THE DEVICE', 'CLASSIFY ALL REPORTS AS', 'EQUIPMENT FAULT'];

/** The copy screen, a `w` by `h` plane facing +z of its mesh. With `log` it shows the last program log instead. */
export function createCopyScreen(w, h, layer, { log = false } = {}) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [768, 448];
  const g = canvas.getContext('2d');
  const [W, H] = [canvas.width, canvas.height];
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.font = '800 42px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  g.fillText(log ? 'LONGCASE   PROGRAM LOG' : 'LONGCASE ARCHIVE   COPY TO FIELD DECK', W * 0.05, H * 0.1);
  g.fillRect(W * 0.05, H * 0.17, W * 0.9, 3);
  g.font = '600 23px "Courier New", Courier, monospace';
  if (log) {
    g.font = '600 30px "Courier New", Courier, monospace';
    LOG.forEach((text, i) => g.fillText(text, W * 0.05, H * (0.245 + 0.075 * i)));
  } else ['TRANSIT LOGS', 'PILOT ROLL', 'ANCHOR SURVEY', 'ESC 1 DRAWINGS', 'WINDOW FILM', 'MEDICAL', 'FINDINGS', 'CLOSING ORDER'].forEach((name, i) => {
    const y = H * (0.2 + 0.0625 * (i + 0.5));
    g.fillText(name, W * 0.05, y);
    g.fillText('ANCHOR DATE', W * 0.47, y);
    g.fillRect(W * 0.7, y - 9, W * (0.12 + ((i * 5) % 4) * 0.03), 18); // struck out on every one
  });
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  const uniforms = { uText: { value: map }, uCopy: { value: 0 }, uPower: { value: 1 }, uTime: { value: 0 }, uMeter: { value: log ? 0 : 1 } };
  const geometry = new THREE.PlaneGeometry(w, h);
  const material = new THREE.ShaderMaterial({ name: 'RecoveryCopyScreen', uniforms, vertexShader: SCREEN_VERT, fragmentShader: SCREEN_FRAG });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'recovery-copy-screen';
  mesh.layers.set(layer);
  return { mesh, uniforms, dispose: () => (geometry.dispose(), material.dispose(), map.dispose()) };
}

/** Lets a shaft or mote mesh (scrubber/ambience.js) fade with the grid. Call before it is first drawn. */
export function onPower(mesh, uniform) {
  const { material } = mesh;
  material.uniforms.uPower = uniform;
  material.fragmentShader = `uniform float uPower;\n${material.fragmentShader.replace(/\}\s*$/, '  gl_FragColor *= uPower;\n}')}`;
  return mesh;
}
