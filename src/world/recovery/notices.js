/**
 * Everything written down in level 5: door signs, bay plates, clock faces, LONGCASE pages and library notices.
 * All of it is painted into one atlas per era and laid on quads merged per room, so any amount of paper costs
 * one draw per room. The second, half size atlas holds only what glows; the blackout turns that one off.
 */
import * as THREE from 'three';

const SIZE_HIGH = 2048;
const SIZE_LOW = 1024;
const PAD = 6;
const SANS = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const TYPED = '"Courier New", Courier, monospace';

/** A line in which each run of # is struck out with a solid bar. */
function redactedText(g, text, x, y, px, { font, color, bar, align = 'left' }) {
  g.font = font(px);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const parts = text.split(/(#+)/).filter(Boolean);
  const widthOf = (s) => (s[0] === '#' ? s.length * px * 0.5 : g.measureText(s).width);
  const total = parts.reduce((sum, s) => sum + widthOf(s), 0);
  let at = align === 'center' ? x - total / 2 : x;
  for (const s of parts) {
    const w = widthOf(s);
    g.fillStyle = s[0] === '#' ? bar : color;
    if (s[0] === '#') g.fillRect(at, y - px * 0.46, w, px * 0.9);
    else g.fillText(s, at, y);
    at += w;
  }
  return total;
}

function paintSign(g, w, h, lines, { bg = '#1a2126', fg = '#f4b942', accent = null, serif = false, worn = false } = {}) {
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const u = h / 320;
  g.strokeStyle = accent ?? fg;
  g.lineWidth = 7 * u;
  g.strokeRect(16 * u, 16 * u, w - 32 * u, h - 32 * u);
  const font = (px) => (serif ? `700 ${px}px ${SERIF}` : `800 ${px}px ${SANS}`);
  lines.forEach((text, i) => {
    let px = (i === 0 ? 104 : 50) * u;
    g.font = font(px);
    const wide = g.measureText(text).width;
    if (wide > w - 90 * u) px *= (w - 90 * u) / wide;
    const y = lines.length === 1 ? h / 2 : i === 0 ? h * 0.4 : h * 0.6 + i * 26 * u;
    const color = i === 0 ? fg : (accent ?? fg);
    redactedText(g, text, w / 2, y, px, { font, color, bar: color, align: 'center' });
  });
  if (!worn) return;
  // Sixty years of damp: rust from the screws, paint gone in flakes.
  for (let i = 0; i < 90; i++) {
    const [x, y] = [(i * 397) % w, (i * 211) % h];
    g.fillStyle = i % 3 ? 'rgba(20, 18, 15, 0.35)' : 'rgba(104, 60, 32, 0.4)';
    g.fillRect(x, y, 2 + (i % 7) * 3 * u, 2 + (i % 5) * 4 * u);
  }
  for (const x of [34, w / u - 34]) {
    const grad = g.createLinearGradient(0, 30 * u, 0, h);
    grad.addColorStop(0, 'rgba(110, 58, 28, 0.7)');
    grad.addColorStop(1, 'rgba(110, 58, 28, 0)');
    g.fillStyle = grad;
    g.fillRect(x * u - 9 * u, 30 * u, 18 * u, h - 30 * u);
  }
}

const sheet = (g, w, h, color, age = 0) => {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  if (!age) return;
  const edge = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, h * 0.75);
  edge.addColorStop(0, 'rgba(90, 62, 30, 0)');
  edge.addColorStop(1, `rgba(90, 62, 30, ${age})`);
  g.fillStyle = edge;
  g.fillRect(0, 0, w, h);
};
const typed = (g, lines, x, y, px, step, color = '#26241f') => {
  lines.forEach((t, i) => redactedText(g, t, x, y + i * step, px, { font: (p) => `600 ${p}px ${TYPED}`, color, bar: '#0a0908' }));
};
const centred = (g, text, x, y, px, color, face = SERIF, weight = 700) => {
  g.font = `${weight} ${px}px ${face}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, x, y);
};
function page(g, w, h, title, body) {
  sheet(g, w, h, '#b9ae90', 0.55);
  redactedText(g, title, w * 0.08, h * 0.08, w * 0.075, { font: (p) => `800 ${p}px ${SANS}`, color: '#5a1c12', bar: '#0a0908' });
  g.fillStyle = '#3a352b';
  g.fillRect(w * 0.08, h * 0.125, w * 0.84, 2);
  typed(g, body, w * 0.08, h * 0.19, w * 0.054, h * 0.062);
}
/** A dial with the hands at `hour`:`minute`. */
function dial(g, w, { face, ink, hour, minute, numerals = true, second = null }) {
  const [c, r] = [w / 2, w * 0.47];
  g.fillStyle = '#16130f';
  g.fillRect(0, 0, w, w);
  g.fillStyle = face;
  g.beginPath();
  g.arc(c, c, r, 0, 6.3);
  g.fill();
  g.strokeStyle = g.fillStyle = ink;
  const ray = (turn, a, b, width) => {
    const t = turn * Math.PI * 2 - Math.PI / 2;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(c + Math.cos(t) * a, c + Math.sin(t) * a);
    g.lineTo(c + Math.cos(t) * b, c + Math.sin(t) * b);
    g.stroke();
  };
  for (let i = 0; i < 60; i++) ray(i / 60, r * (i % 5 ? 0.92 : 0.86), r * 0.96, i % 5 ? 1.4 : 4);
  if (numerals) {
    g.font = `700 ${w * 0.1}px ${SERIF}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) {
      const t = (i / 12) * Math.PI * 2 - Math.PI / 2;
      g.fillText(String(i), c + Math.cos(t) * r * 0.72, c + Math.sin(t) * r * 0.72);
    }
  }
  ray((hour + minute / 60) / 12, -r * 0.1, r * 0.5, w * 0.034);
  ray(minute / 60, -r * 0.14, r * 0.8, w * 0.022);
  if (second !== null) {
    g.strokeStyle = '#8a2016';
    ray(second / 60, -r * 0.2, r * 0.84, w * 0.009);
  }
  g.beginPath();
  g.arc(c, c, w * 0.03, 0, 6.3);
  g.fill();
}
/** The escape wheel as the program's draughtsmen drew it. */
function wheelDrawing(g, w, h, ink) {
  const [cx, cy, r] = [w * 0.5, h * 0.52, w * 0.3];
  g.strokeStyle = ink;
  g.lineWidth = Math.max(1.4, w * 0.008);
  g.beginPath();
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const d = i % 2 ? r : r * 0.84;
    g.lineTo(cx + Math.cos(a + (i % 2) * 0.05) * d, cy + Math.sin(a + (i % 2) * 0.05) * d);
  }
  g.stroke();
  for (const k of [0.7, 0.2, 1.28]) {
    g.beginPath();
    g.arc(cx, cy, r * k, 0, 6.3);
    g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.2);
    g.lineTo(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(cx - r * 0.9, cy - r * 0.86);
  g.lineTo(cx, cy - r * 1.62);
  g.lineTo(cx + r * 0.9, cy - r * 0.86);
  g.stroke();
}

/** Papers and faces by name: [pixel width, pixel height, paint]. */
const KINDS = {
  // --- 2650: what LONGCASE left on its desks and walls ---
  logA: [200, 280, (g, w, h) => page(g, w, h, 'LONGCASE  RUN 118', ['ANCHOR DATE ########', 'PILOT  O GARRICK', 'DEVICE ESC 1', '', 'TRANSIT  FULL', 'RETURN   41 S', 'WINDOW HOLDS', '', 'PULSE 96', 'SKY  ######'])],
  logB: [200, 280, (g, w, h) => page(g, w, h, 'FINDINGS  COPY 3', ['1 THE WINDOW IS REAL', '2 ANCHOR HOLDS AT', '  ##########', '3 ######## ####', '  ###### #######', '4 CLOSE THE PROGRAM', '5 SEAL THE DEVICE', '6 LOG ALL REPORTS', '  AS EQUIPMENT', '  FAULT'])],
  logC: [200, 280, (g, w, h) => page(g, w, h, 'ANCHOR SURVEY 2587', ['DATE   #########', 'PLACE  #########', 'DEPTH  TIER MINUS 6', '', '#### ##########', '######## ######', 'AGREES WITH ####', '', 'SIGNED ########'])],
  blueprint: [300, 220, (g, w, h) => {
    sheet(g, w, h, '#1d3a48', 0.3);
    wheelDrawing(g, w, h, '#b8d4d8');
    centred(g, 'ESC 1  ESCAPE WHEEL', w * 0.28, h * 0.1, h * 0.075, '#c8dcdc', SANS, 800);
    centred(g, 'SCALE 1 TO 8', w * 0.82, h * 0.92, h * 0.06, '#c8dcdc', SANS, 600);
  }],
  chart: [300, 200, (g, w, h) => {
    sheet(g, w, h, '#a9a88c', 0.45);
    g.strokeStyle = 'rgba(60, 90, 70, 0.4)';
    g.lineWidth = 1;
    for (let i = 1; i < 15; i++) {
      g.beginPath();
      g.moveTo((i / 15) * w, 0);
      g.lineTo((i / 15) * w, h);
      g.moveTo(0, (i / 10) * h);
      g.lineTo(w, (i / 10) * h);
      g.stroke();
    }
    g.strokeStyle = '#7a1c12';
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const t = x / w;
      g.lineTo(x, h * (0.55 + 0.05 * Math.sin(t * 60) + (t > 0.44 && t < 0.72 ? 0.3 * Math.sin(t * 190) : 0) - (t > 0.72 ? 0.02 : 0)));
    }
    g.stroke();
    redactedText(g, 'RUN 118  ANCHOR ######', w * 0.04, h * 0.1, h * 0.09, { font: (p) => `700 ${p}px ${TYPED}`, color: '#26241f', bar: '#0a0908' });
  }],
  labClock: [160, 160, (g, w) => dial(g, w, { face: '#a7a18c', ink: '#211e19', hour: 4, minute: 52, second: 17 })],
  caseClock: [160, 160, (g, w) => dial(g, w, { face: '#9c8f6e', ink: '#2a2016', hour: 4, minute: 52 })],
  program: [420, 220, (g, w, h) => {
    sheet(g, w, h, '#223434', 0.4);
    g.save();
    g.translate(-w * 0.32, -h * 0.02);
    wheelDrawing(g, w * 1.0, h, '#b9c4b0');
    g.restore();
    centred(g, 'LONGCASE', w * 0.67, h * 0.36, h * 0.26, '#c8cfb8', SANS, 800);
    centred(g, 'PROGRAM 2581 TO 2594', w * 0.67, h * 0.58, h * 0.1, '#c8cfb8', SANS, 700);
    centred(g, 'TIER MINUS 6', w * 0.67, h * 0.74, h * 0.1, '#c08a4a', SANS, 700);
  }],
  taskOrder: [200, 260, (g, w, h) => {
    sheet(g, w, h, '#c4c6c0', 0.12);
    g.fillStyle = '#c8611c';
    g.fillRect(0, 0, w, h * 0.13);
    centred(g, 'ASF RECOVERY', w / 2, h * 0.07, w * 0.12, '#141210', SANS, 800);
    typed(g, ['TASK 6', 'HOLD THE DEVICE', 'HALL', '', 'TETHERS ON AT', 'ALL TIMES', '', 'NOTHING LEAVES', 'THIS TIER'], w * 0.08, h * 0.22, w * 0.088, h * 0.082);
  }],
  rollCall: [260, 180, (g, w, h) => {
    sheet(g, w, h, '#a9a48c', 0.5);
    centred(g, 'NIGHT SHIFT', w / 2, h * 0.12, h * 0.12, '#26241f', SANS, 800);
    typed(g, ['VOGEL     IN   OUT', 'ASH       IN   OUT', 'O GARRICK IN', 'IBARRA    IN   OUT'], w * 0.07, h * 0.32, w * 0.07, h * 0.17);
  }],
  // --- 2411: the library's own ---
  hours: [220, 280, (g, w, h) => {
    sheet(g, w, h, '#e6dabb');
    centred(g, 'OPEN TO ALL', w / 2, h * 0.12, w * 0.12, '#1f3a2c');
    ['MONDAY   9 TO 6', 'TUESDAY   9 TO 6', 'WEDNESDAY   9 TO 8', 'THURSDAY   9 TO 6', 'FRIDAY   9 TO 6', 'SATURDAY   10 TO 4'].forEach((t, i) => centred(g, t, w / 2, h * (0.28 + i * 0.095), w * 0.075, '#3a2a1c', SERIF, 400));
    centred(g, 'TEA IN THE HALL AT 3', w / 2, h * 0.9, w * 0.066, '#8c3a1c', SERIF, 700);
  }],
  storyHour: [220, 300, (g, w, h) => {
    sheet(g, w, h, '#b5532a');
    g.fillStyle = '#f0c46a';
    g.fillRect(0, h * 0.62, w, h * 0.38);
    // A kite over a wall.
    g.fillStyle = '#efe2c0';
    g.beginPath();
    for (const [x, y] of [[0.56, 0.12], [0.76, 0.3], [0.6, 0.52], [0.42, 0.28]]) g.lineTo(w * x, h * y);
    g.fill();
    g.strokeStyle = '#efe2c0';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(w * 0.6, h * 0.52);
    g.quadraticCurveTo(w * 0.42, h * 0.56, w * 0.24, h * 0.72);
    g.stroke();
    centred(g, 'STORY HOUR', w / 2, h * 0.74, w * 0.15, '#4a2012');
    centred(g, 'SATURDAY AT ELEVEN', w / 2, h * 0.86, w * 0.075, '#4a2012', SERIF, 400);
    centred(g, 'ALL AGES  BRING A CUSHION', w / 2, h * 0.93, w * 0.054, '#4a2012', SERIF, 400);
  }],
  harbourMap: [420, 300, (g, w, h) => {
    sheet(g, w, h, '#d8c9a0', 0.25);
    g.fillStyle = '#9db3a4';
    g.beginPath();
    for (const [x, y] of [[0, 0.6], [0.18, 0.56], [0.3, 0.68], [0.46, 0.6], [0.62, 0.72], [0.8, 0.62], [1, 0.7], [1, 1], [0, 1]]) g.lineTo(w * x, h * y);
    g.fill();
    g.strokeStyle = '#6a4a2c';
    g.lineWidth = 1.4;
    for (let i = 0; i < 13; i++) {
      g.beginPath();
      g.moveTo(w * (0.05 + i * 0.075), h * 0.14);
      g.lineTo(w * (0.02 + i * 0.079), h * 0.58);
      g.moveTo(w * 0.04, h * (0.16 + i * 0.034));
      g.lineTo(w * 0.96, h * (0.14 + i * 0.036));
      g.stroke();
    }
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(w * 0.1, h * 0.86);
    g.quadraticCurveTo(w * 0.5, h * 0.74, w * 0.92, h * 0.88);
    g.stroke();
    centred(g, 'MERROW AND ITS HARBOUR', w / 2, h * 0.075, h * 0.07, '#4a2c18');
  }],
  barrierPlan: [420, 260, (g, w, h) => {
    sheet(g, w, h, '#cfc3a2', 0.2);
    g.strokeStyle = '#2f4a56';
    g.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      g.strokeRect(w * (0.08 + i * 0.122), h * 0.34, w * 0.1, h * 0.36);
      g.beginPath();
      g.arc(w * (0.13 + i * 0.122), h * 0.52, h * 0.1, 0, 6.3);
      g.stroke();
    }
    g.fillStyle = 'rgba(90, 130, 140, 0.5)';
    g.fillRect(w * 0.04, h * 0.6, w * 0.92, h * 0.14);
    centred(g, 'THE HARBOUR BARRIER', w / 2, h * 0.14, h * 0.09, '#2f4a56');
    centred(g, 'REFIT PUT BACK TO THE SPRING', w / 2, h * 0.88, h * 0.065, '#8c3a1c', SERIF, 400);
  }],
  newspaper: [280, 200, (g, w, h) => {
    sheet(g, w, h, '#d9cfb4');
    centred(g, 'THE MERROW CALL', w / 2, h * 0.11, h * 0.13, '#1c1812');
    g.fillStyle = '#1c1812';
    g.fillRect(w * 0.04, h * 0.2, w * 0.92, 2);
    centred(g, 'BARRIER REFIT WAITS AGAIN', w / 2, h * 0.3, h * 0.09, '#1c1812');
    g.fillStyle = 'rgba(40, 34, 26, 0.55)';
    for (let c = 0; c < 4; c++) for (let i = 0; i < 14; i++) if (!(c === 1 && i < 8)) g.fillRect(w * (0.04 + c * 0.235), h * (0.42 + i * 0.038), w * (0.17 + ((i * 7 + c) % 4) * 0.012), 2);
    g.fillStyle = '#8f8468';
    g.fillRect(w * 0.275, h * 0.42, w * 0.21, h * 0.29);
  }],
  openBook: [260, 180, (g, w, h) => {
    sheet(g, w, h, '#ddd0ae');
    const fold = g.createLinearGradient(w * 0.38, 0, w * 0.62, 0);
    fold.addColorStop(0, 'rgba(70, 48, 26, 0)');
    fold.addColorStop(0.5, 'rgba(70, 48, 26, 0.7)');
    fold.addColorStop(1, 'rgba(70, 48, 26, 0)');
    g.fillStyle = fold;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(40, 32, 24, 0.6)';
    for (const x0 of [0.07, 0.56]) for (let i = 0; i < 15; i++) if (!(x0 > 0.5 && i > 3 && i < 10)) g.fillRect(w * x0, h * (0.1 + i * 0.054), w * (i % 6 === 5 ? 0.2 : 0.36), 2);
    g.strokeStyle = '#5a3a22';
    g.strokeRect(w * 0.6, h * 0.33, w * 0.28, h * 0.29);
  }],
  hallClock: [320, 320, (g, w) => dial(g, w, { face: '#e8dfc6', ink: '#1d1812', hour: 10, minute: 14 })],
  lostCat: [180, 230, (g, w, h) => {
    sheet(g, w, h, '#e2d9c0');
    centred(g, 'LOST', w / 2, h * 0.13, w * 0.2, '#8c2a18');
    g.fillStyle = '#4a4038';
    g.beginPath();
    g.ellipse(w * 0.5, h * 0.5, w * 0.22, h * 0.14, 0, 0, 6.3);
    g.fill();
    g.beginPath();
    for (const [x, y] of [[0.36, 0.42], [0.36, 0.3], [0.46, 0.38], [0.54, 0.38], [0.64, 0.3], [0.64, 0.42]]) g.lineTo(w * x, h * y);
    g.fill();
    centred(g, 'GREY CAT  ANSWERS TO BISCUIT', w / 2, h * 0.76, w * 0.055, '#3a2a1c', SERIF, 400);
    centred(g, 'ASK AT THE DESK', w / 2, h * 0.87, w * 0.07, '#3a2a1c', SERIF, 700);
  }],
  portrait: [200, 260, (g, w, h) => {
    sheet(g, w, h, '#3c3222', 0.5);
    g.fillStyle = '#231c14';
    g.beginPath();
    g.ellipse(w * 0.5, h * 0.98, w * 0.38, h * 0.36, 0, 0, 6.3);
    g.fill();
    g.fillStyle = '#a07a58';
    g.beginPath();
    g.ellipse(w * 0.5, h * 0.42, w * 0.13, h * 0.13, 0, 0, 6.3);
    g.fill();
    g.fillStyle = '#d8ccb0';
    g.fillRect(w * 0.43, h * 0.6, w * 0.14, h * 0.07);
    g.fillStyle = '#5c5246';
    g.beginPath();
    g.ellipse(w * 0.5, h * 0.33, w * 0.145, h * 0.07, 0, 0, 6.3);
    g.fill();
  }],
};
export const NOTICE_KINDS = Object.freeze(Object.keys(KINDS));

/** Shelf packing, tallest first. Cells: { w, h }, gains x and y. Returns the height used. */
export function packShelves(cells, size, pad = PAD) {
  let [x, y, row] = [pad, pad, 0];
  for (const c of [...cells].sort((a, b) => b.h - a.h || b.w - a.w)) {
    if (x + c.w + pad > size) {
      x = pad;
      y += row + pad;
      row = 0;
    }
    c.x = x;
    c.y = y;
    x += c.w + pad;
    row = Math.max(row, c.h);
  }
  return y + row + pad;
}

export function createNotices(layers, { size = SIZE_HIGH } = {}) {
  const SIZE = size;
  const eras = new Map(layers.map((layer) => [layer, { cells: new Map(), quads: [] }]));
  const place = (layer, key, make, w, h, at) => {
    const era = eras.get(layer);
    if (!era.cells.has(key)) era.cells.set(key, make());
    era.quads.push({ cell: era.cells.get(key), w, h, ...at });
  };
  return {
    /** A board of lines, `w` metres wide. `px`: how many pixels wide it is painted. */
    sign(group, layer, lines, w, x, y, z, rotY, style = {}) {
      const scale = SIZE / SIZE_HIGH;
      const px = Math.round((style.px ?? Math.min(820, Math.max(360, w * 170))) * scale);
      const h = Math.round(px * 0.3125);
      place(layer, `${lines.join('|')}|${style.bg}`, () => ({ w: px, h, glow: style.glow ?? 0.35, paint: (g) => paintSign(g, px, h, lines, style) }), w, w * 0.3125, { group, x, y, z, rotY });
    },
    /** One of KINDS on a wall facing `rotY`, or lying flat (`flat`: its turn about y). */
    note(group, layer, kind, w, x, y, z, { rotY = 0, flat = null, glow = 0, roll = 0 } = {}) {
      const scale = SIZE / SIZE_HIGH;
      const [pw, ph, paint] = KINDS[kind];
      const cw = Math.max(8, Math.round(pw * scale));
      const ch = Math.max(8, Math.round(ph * scale));
      place(layer, kind, () => ({ w: cw, h: ch, glow, paint: (g) => paint(g, cw, ch) }), w, (w * ph) / pw, { group, x, y, z, rotY, flat, roll });
    },
    build() {
      const textures = [];
      const meshes = [];
      const materials = new Map();
      for (const [layer, era] of eras) {
        const cells = [...era.cells.values()];
        const used = packShelves(cells, SIZE);
        if (used > SIZE) throw new Error(`recovery notices: atlas of era ${layer} is ${used} px high`);
        const [color, glow] = [SIZE, SIZE / 2].map((s) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = s;
          return canvas;
        });
        const g = color.getContext('2d');
        for (const c of cells) {
          g.save();
          g.beginPath();
          g.rect(c.x, c.y, c.w, c.h);
          g.clip();
          g.translate(c.x, c.y);
          c.paint(g);
          g.restore();
        }
        const e = glow.getContext('2d');
        e.fillStyle = '#000';
        e.fillRect(0, 0, SIZE / 2, SIZE / 2);
        for (const c of cells) {
          if (!c.glow) continue;
          e.globalAlpha = Math.min(1, c.glow) ** (1 / 2.2); // the canvas is sRGB
          e.drawImage(color, c.x, c.y, c.w, c.h, c.x / 2, c.y / 2, c.w / 2, c.h / 2);
        }
        const [map, emissiveMap] = [color, glow].map((canvas) => {
          const t = new THREE.CanvasTexture(canvas);
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 8;
          textures.push(t);
          return t;
        });
        const material = new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap, emissiveIntensity: 1, roughness: 0.62, metalness: 0.05 });
        materials.set(layer, material);

        const groups = new Map();
        for (const q of era.quads) groups.set(q.group, [...(groups.get(q.group) ?? []), q]);
        const [m, euler, p] = [new THREE.Matrix4(), new THREE.Euler(), new THREE.Vector3()];
        for (const [group, quads] of groups) {
          const [pos, nrm, uv] = [[], [], []];
          for (const q of quads) {
            const lies = q.flat !== null && q.flat !== undefined;
            m.makeRotationFromEuler(lies ? euler.set(-Math.PI / 2, q.flat, 0, 'YXZ') : euler.set(0, q.rotY, q.roll ?? 0, 'YXZ'));
            const n = new THREE.Vector3(0, 0, 1).transformDirection(m);
            for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
              p.set((s - 0.5) * q.w, (t - 0.5) * q.h, 0).applyMatrix4(m);
              pos.push(q.x + p.x, q.y + p.y, q.z + p.z);
              nrm.push(n.x, n.y, n.z);
              uv.push((q.cell.x + 1 + s * (q.cell.w - 2)) / SIZE, 1 - (q.cell.y + 1 + (1 - t) * (q.cell.h - 2)) / SIZE);
            }
          }
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
          geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
          const mesh = new THREE.Mesh(geometry, material);
          mesh.name = `recovery-notices-L${layer}`;
          mesh.layers.set(layer);
          mesh.receiveShadow = true;
          group.add(mesh);
          meshes.push(mesh);
        }
      }
      return {
        materials,
        dispose() {
          for (const mesh of meshes) mesh.geometry.dispose();
          for (const mat of materials.values()) mat.dispose();
          for (const t of textures) t.dispose();
        },
      };
    },
  };
}
