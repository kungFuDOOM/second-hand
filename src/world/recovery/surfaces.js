/**
 * Painted surfaces of level 5: riveted plate, scuffed deck and the lab's old enamel panels for 2650, terrazzo,
 * walnut, book spines and rugs for 2411, plus server fronts, stencils and dust. Canvas drawn once at boot; each
 * has colour, normal and roughness.
 */
import * as THREE from 'three';

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
};

function toTexture(canvas, srgb, repeat = true) {
  const tex = new THREE.CanvasTexture(canvas);
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Height canvas (grey) to a tangent space normal map, wrapping at the edges. */
function normalFrom(canvas, strength) {
  const { width: w, height: h } = canvas;
  const src = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const [out, g] = canvasOf(w, h);
  const img = g.createImageData(w, h);
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const n = 1 / Math.hypot(dx, dy, 1);
      img.data.set([(dx * n * 0.5 + 0.5) * 255, (dy * n * 0.5 + 0.5) * 255, (n * 0.5 + 0.5) * 255, 255], (y * w + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  return toTexture(out, false);
}

/** Fine speckle over a whole canvas. */
function speckle(g, w, h, rand, amount) {
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const d = (rand() - 0.5) * amount;
    img.data[i] += d;
    img.data[i + 1] += d;
    img.data[i + 2] += d;
  }
  g.putImageData(img, 0, 0);
}
const grey = (v, a = 1) => `rgba(${v}, ${v}, ${v}, ${a})`;
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

/** Soft blotches, wrapped so the tile repeats. */
function blotches(g, size, rand, count, rgb, alpha, r0, r1) {
  for (let i = 0; i < count; i++) {
    const [x, y, r] = [rand() * size, rand() * size, r0 + rand() * (r1 - r0)];
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
        const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        grad.addColorStop(0, `rgba(${rgb}, ${alpha})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        g.fillStyle = grad;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
}

/** Armour plate: four panels to the tile, recessed seams, a row of rivets inside each edge. */
function rivetPlate(rand) {
  const S = 512;
  const [color, c] = canvasOf(S, S);
  const [height, h] = canvasOf(S, S);
  const [rough, r] = canvasOf(S, S);
  c.fillStyle = '#8f9396';
  c.fillRect(0, 0, S, S);
  h.fillStyle = grey(150);
  h.fillRect(0, 0, S, S);
  r.fillStyle = grey(150);
  r.fillRect(0, 0, S, S);
  const panels = [[0, 0, 256, 320], [256, 0, 256, 192], [256, 192, 256, 320], [0, 320, 256, 192]];
  for (const [x, y, w, d] of panels) {
    const v = 128 + rand() * 34;
    c.fillStyle = grey(Math.round(v), 0.75);
    c.fillRect(x, y, w, d);
    h.fillStyle = grey(Math.round(150 + rand() * 14));
    h.fillRect(x + 3, y + 3, w - 6, d - 6);
  }
  blotches(c, S, rand, 26, '40, 34, 30', 0.24, 30, 110);
  blotches(r, S, rand, 26, '235, 235, 235', 0.3, 30, 110);
  blotches(c, S, rand, 14, '120, 74, 44', 0.2, 12, 46); // rust bleeding through
  for (const [x, y, w, d] of panels) {
    for (const [g, v, a] of [[c, 22, 0.85], [h, 30, 1], [r, 230, 0.8]]) {
      g.strokeStyle = grey(v, a);
      g.lineWidth = 5;
      g.strokeRect(x, y, w, d);
    }
    const inset = 17;
    const rivets = [];
    for (let k = 0; k <= Math.round((w - inset * 2) / 37); k++) {
      const px = x + inset + (k * (w - inset * 2)) / Math.round((w - inset * 2) / 37);
      rivets.push([px, y + inset], [px, y + d - inset]);
    }
    for (let k = 1; k < Math.round((d - inset * 2) / 37); k++) {
      const py = y + inset + (k * (d - inset * 2)) / Math.round((d - inset * 2) / 37);
      rivets.push([x + inset, py], [x + w - inset, py]);
    }
    for (const [px, py] of rivets) {
      const dome = h.createRadialGradient(px, py, 0.5, px, py, 6.5);
      dome.addColorStop(0, grey(255));
      dome.addColorStop(0.7, grey(205));
      dome.addColorStop(1, grey(120));
      h.fillStyle = dome;
      h.beginPath();
      h.arc(px, py, 6.5, 0, 6.3);
      h.fill();
      c.fillStyle = grey(182, 0.75);
      c.beginPath();
      c.arc(px - 0.8, py - 0.8, 4.4, 0, 6.3);
      c.fill();
      // Rust weeps under some of them.
      if (rand() < 0.4) {
        const run = 14 + rand() * 34;
        const grad = c.createLinearGradient(0, py, 0, py + run);
        grad.addColorStop(0, 'rgba(96, 52, 28, 0.5)');
        grad.addColorStop(1, 'rgba(96, 52, 28, 0)');
        c.fillStyle = grad;
        c.fillRect(px - 2.4, py + 4, 4.8, run);
      }
    }
  }
  for (let i = 0; i < 80; i++) {
    const [x, y, a, l] = [rand() * S, rand() * S, (rand() - 0.5) * 0.8, 10 + rand() * 60];
    for (const [g, v, al] of [[c, 214, 0.3], [r, 70, 0.5], [h, 110, 0.6]]) {
      g.strokeStyle = grey(v, al);
      g.lineWidth = 0.8 + (i % 3) * 0.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  }
  speckle(c, S, S, rand, 16);
  speckle(r, S, S, rand, 24);
  return { map: toTexture(color, true), normalMap: normalFrom(height, 2.4), roughnessMap: toTexture(rough, false) };
}

/** Resin deck: big cast tiles with a sunk joint, boot scuffs, the arcs of dragged trolleys and worn, shinier tracks. */
function quarantineDeck(rand) {
  const S = 512;
  const [color, c] = canvasOf(S, S);
  const [height, h] = canvasOf(S, S);
  const [rough, r] = canvasOf(S, S);
  c.fillStyle = '#767b7e';
  c.fillRect(0, 0, S, S);
  h.fillStyle = grey(150);
  h.fillRect(0, 0, S, S);
  r.fillStyle = grey(118);
  r.fillRect(0, 0, S, S);
  blotches(c, S, rand, 40, '34, 36, 38', 0.26, 24, 120);
  blotches(c, S, rand, 16, '150, 152, 150', 0.16, 30, 90);
  blotches(r, S, rand, 34, '230, 230, 230', 0.34, 24, 110);
  blotches(r, S, rand, 22, '30, 30, 30', 0.4, 30, 100);
  for (let i = 0; i < 90; i++) {
    const [x, y, rad, a0] = [rand() * S, rand() * S, 40 + rand() * 260, rand() * 6.3];
    const dark = rand() < 0.65;
    for (const [g, v, al] of [[c, dark ? 26 : 178, dark ? 0.3 : 0.2], [r, dark ? 200 : 60, 0.4]]) {
      g.strokeStyle = grey(v, al);
      g.lineWidth = 1 + (i % 4);
      g.beginPath();
      g.arc(x - Math.cos(a0) * rad, y - Math.sin(a0) * rad, rad, a0, a0 + 0.1 + (i % 7) * 0.06);
      g.stroke();
    }
  }
  for (const at of [0, 256]) {
    for (const [g, v] of [[c, 18], [h, 40], [r, 235]]) {
      g.fillStyle = grey(v);
      g.fillRect(at - 2.5, 0, 5, S);
      g.fillRect(0, at - 2.5, S, 5);
    }
    c.fillStyle = grey(18);
  }
  speckle(c, S, S, rand, 20);
  speckle(h, S, S, rand, 16);
  speckle(r, S, S, rand, 26);
  return { map: toTexture(color, true), normalMap: normalFrom(height, 1.7), roughnessMap: toTexture(rough, false) };
}

/** Polished terrazzo: a warm binder full of marble chips, brass strips every metre and a bit. */
function terrazzo(rand) {
  const S = 512;
  const [color, c] = canvasOf(S, S);
  const [rough, r] = canvasOf(S, S);
  c.fillStyle = '#a3927a';
  c.fillRect(0, 0, S, S);
  r.fillStyle = grey(92);
  r.fillRect(0, 0, S, S);
  blotches(c, S, rand, 18, '120, 98, 74', 0.22, 40, 120);
  const chips = ['#d8ccb4', '#7c6248', '#5b4a3c', '#b98a5a', '#c9b38f', '#8c3f28', '#46423c', '#e6dcc6'];
  for (let i = 0; i < 1500; i++) {
    const [x, y, size] = [rand() * S, rand() * S, 1.6 + rand() * rand() * 9];
    const turn = rand() * 6.3;
    const sides = 4 + Math.floor(rand() * 3);
    c.fillStyle = pick(rand, chips);
    const shine = 60 + rand() * 40;
    r.fillStyle = grey(Math.round(shine));
    for (const g of [c, r]) {
      g.beginPath();
      for (let k = 0; k < sides; k++) {
        const a = turn + (k / sides) * 6.283;
        const d = size * (0.72 + ((k * 37 + i) % 10) * 0.045);
        g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8);
      }
      g.fill();
    }
  }
  for (const [g, v] of [[c, '#c79a4e'], [r, grey(66)]]) {
    g.fillStyle = v;
    g.fillRect(0, 0, 4, S);
    g.fillRect(0, 0, S, 4);
  }
  speckle(c, S, S, rand, 12);
  speckle(r, S, S, rand, 18);
  return { map: toTexture(color, true), roughnessMap: toTexture(rough, false) };
}

/** Walnut in raised and fielded panels, book matched grain. One tile is one panel wide. */
function walnutPanel(rand) {
  const [W, H] = [512, 512];
  const [color, c] = canvasOf(W, H);
  const [height, h] = canvasOf(W, H);
  c.fillStyle = '#7a4c2c';
  c.fillRect(0, 0, W, H);
  // Grain: long wandering strands, mirrored about the middle.
  for (let i = 0; i < 260; i++) {
    const x0 = rand() * (W / 2);
    const [amp, f, ph] = [3 + rand() * 12, 0.006 + rand() * 0.012, rand() * 6.3];
    c.strokeStyle = rand() < 0.62 ? `rgba(48, 24, 12, ${0.1 + rand() * 0.24})` : `rgba(188, 128, 76, ${0.06 + rand() * 0.16})`;
    c.lineWidth = 0.6 + rand() * 2.2;
    for (const mirror of [false, true]) {
      c.beginPath();
      for (let y = 0; y <= H; y += 12) {
        const x = x0 + Math.sin(y * f + ph) * amp + Math.sin(y * 0.02 + ph * 2) * 2;
        c.lineTo(mirror ? W - x : x, y);
      }
      c.stroke();
    }
  }
  h.fillStyle = grey(200);
  h.fillRect(0, 0, W, H);
  const frame = (x, y, w, d) => {
    // Moulding: down into a groove, then the field rising again.
    [[0, 90], [9, 60], [16, 130], [30, 190]].forEach(([inset, v]) => {
      h.fillStyle = grey(v);
      h.fillRect(x + inset, y + inset, w - inset * 2, d - inset * 2);
    });
    c.strokeStyle = 'rgba(26, 12, 6, 0.7)';
    c.lineWidth = 9;
    c.strokeRect(x + 5, y + 5, w - 10, d - 10);
    c.strokeStyle = 'rgba(214, 150, 92, 0.3)';
    c.lineWidth = 3;
    c.strokeRect(x + 17, y + 17, w - 34, d - 34);
  };
  frame(42, 34, W - 84, 296);
  frame(42, 366, W - 84, 112);
  speckle(c, W, H, rand, 10);
  return { map: toTexture(color, true), normalMap: normalFrom(height, 2.0) };
}

/** Two shelves of bound records, spines out. Tile: 1.6 m by 0.8 m. */
function bookSpines(rand) {
  const [W, H] = [1024, 512];
  const [color, c] = canvasOf(W, H);
  const [height, h] = canvasOf(W, H);
  c.fillStyle = '#1c0f08';
  c.fillRect(0, 0, W, H);
  h.fillStyle = grey(20);
  h.fillRect(0, 0, W, H);
  const cloth = ['#5e2018', '#6f3418', '#27392c', '#22324a', '#8a6430', '#4a3420', '#7a4a26', '#3a2430', '#9a8058', '#2c2a28'];
  for (const base of [H / 2 - 16, H - 16]) {
    let x = 4;
    while (x < W - 14) {
      const run = 1 + Math.floor(rand() * 7);
      const tone = pick(rand, cloth);
      const w0 = 13 + rand() * 20;
      const tall = 172 + rand() * 48;
      const gilt = rand() < 0.6;
      for (let k = 0; k < run && x < W - 14; k++) {
        const w = Math.min(w0, W - 6 - x);
        c.fillStyle = tone;
        c.fillRect(x, base - tall, w - 1.5, tall);
        const shade = c.createLinearGradient(x, 0, x + w, 0);
        shade.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
        shade.addColorStop(0.35, 'rgba(255, 230, 190, 0.14)');
        shade.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
        c.fillStyle = shade;
        c.fillRect(x, base - tall, w - 1.5, tall);
        c.fillStyle = gilt ? 'rgba(222, 176, 92, 0.85)' : 'rgba(226, 212, 184, 0.7)';
        for (const yy of [0.14, 0.2, 0.78]) c.fillRect(x + 2, base - tall * (1 - yy), w - 5.5, 2.2);
        c.fillRect(x + w * 0.28, base - tall * 0.66, w * 0.4, tall * (0.12 + (k % 3) * 0.05));
        const round = h.createLinearGradient(x, 0, x + w, 0);
        round.addColorStop(0, grey(70));
        round.addColorStop(0.5, grey(210));
        round.addColorStop(1, grey(70));
        h.fillStyle = round;
        h.fillRect(x, base - tall, w - 1.5, tall);
        x += w;
      }
      if (rand() < 0.14) x += 14 + rand() * 40; // a gap where something was signed out
    }
    c.fillStyle = '#6a4226';
    c.fillRect(0, base, W, 16);
    c.fillStyle = 'rgba(230, 170, 110, 0.35)';
    c.fillRect(0, base, W, 2);
    h.fillStyle = grey(235);
    h.fillRect(0, base, W, 16);
  }
  speckle(c, W, H, rand, 12);
  return { map: toTexture(color, true), normalMap: normalFrom(height, 1.8) };
}

/** Rack fronts: blanking plates, vents and drive sleds. The second canvas is only what is lit. */
function serverFronts(rand) {
  const S = 512;
  const [color, c] = canvasOf(S, S);
  const [glow, e] = canvasOf(S, S);
  c.fillStyle = '#101214';
  c.fillRect(0, 0, S, S);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  for (const x0 of [0, 256]) {
    let y = 8;
    while (y < S - 20) {
      const u = pick(rand, [16, 16, 34, 50]);
      const v = 26 + rand() * 26;
      c.fillStyle = grey(Math.round(v));
      c.fillRect(x0 + 14, y, 228, u);
      c.fillStyle = grey(Math.round(v + 26));
      c.fillRect(x0 + 14, y, 228, 1.6);
      c.fillStyle = grey(6);
      const kind = rand();
      if (u > 20 && kind < 0.55) {
        for (let k = 0; k < 12; k++) c.fillRect(x0 + 30 + k * 13.4, y + 5, 10, u - 10);
      } else for (let k = 0; k < 26; k++) c.fillRect(x0 + 44 + k * 6.2, y + 4, 3, u - 8);
      if (kind > 0.24) {
        const hue = pick(rand, ['#ffa02c', '#ffa02c', '#ff3a1c', '#58e8d8', '#9cf0ff']);
        const n = 1 + Math.floor(rand() * 5);
        for (let k = 0; k < n; k++) {
          e.fillStyle = hue;
          e.globalAlpha = 0.5 + rand() * 0.5;
          e.fillRect(x0 + 20 + k * 5, y + u / 2 - 1.5, 3, 3);
          if (u > 20) e.fillRect(x0 + 32 + Math.floor(rand() * 12) * 13.4, y + u - 9, 6, 2.4);
        }
        e.globalAlpha = 1;
      }
      y += u + 3;
    }
  }
  return { map: toTexture(color, true), emissiveMap: toTexture(glow, true) };
}

/** LONGCASE wall panels of the 2590s: grey green enamel in steel trims, screwed at the corners, chipped to the primer. */
function labPanel(rand) {
  const S = 512;
  const [color, c] = canvasOf(S, S);
  const [height, h] = canvasOf(S, S);
  const [rough, r] = canvasOf(S, S);
  c.fillStyle = '#a3a898';
  c.fillRect(0, 0, S, S);
  h.fillStyle = grey(160);
  h.fillRect(0, 0, S, S);
  r.fillStyle = grey(116);
  r.fillRect(0, 0, S, S);
  const panels = [[0, 0, 256, 352], [256, 0, 256, 352], [0, 352, 170, 160], [170, 352, 172, 160], [342, 352, 170, 160]];
  for (const [x, y, w, d] of panels) {
    c.fillStyle = `rgba(${rand() < 0.5 ? '124, 134, 122' : '176, 176, 156'}, ${0.14 + rand() * 0.26})`;
    c.fillRect(x, y, w, d);
    h.fillStyle = grey(Math.round(156 + rand() * 18));
    h.fillRect(x + 5, y + 5, w - 10, d - 10);
  }
  blotches(c, S, rand, 22, '92, 78, 54', 0.2, 30, 120);
  blotches(c, S, rand, 14, '52, 54, 48', 0.2, 26, 90);
  blotches(r, S, rand, 26, '232, 232, 232', 0.36, 24, 100);
  // Damp has run down from every joint.
  for (let i = 0; i < 70; i++) {
    const [x, y, len, w] = [rand() * S, rand() < 0.5 ? 0 : 352, 40 + rand() * 170, 1.5 + rand() * 6];
    const rgb = rand() < 0.45 ? '104, 62, 32' : '48, 46, 38';
    const grad = c.createLinearGradient(0, y, 0, y + len);
    grad.addColorStop(0, `rgba(${rgb}, ${0.22 + rand() * 0.3})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    c.fillStyle = grad;
    c.fillRect(x, y, w, Math.min(len, S - y));
    r.fillStyle = grey(205, 0.3);
    r.fillRect(x, y, w, Math.min(len, S - y));
  }
  // Chips: enamel gone, rust primer under it, deepest at the edges.
  for (let i = 0; i < 90; i++) {
    const [px, py, w, d] = pick(rand, panels);
    const onEdge = rand() < 0.7;
    const x = onEdge && rand() < 0.5 ? px + rand() * 14 : px + rand() * w;
    const y = onEdge ? py + (rand() < 0.5 ? rand() * 14 : d - rand() * 14) : py + rand() * d;
    const size = 1.5 + rand() * rand() * 13;
    for (const [g, style] of [[c, rand() < 0.5 ? '#5a3a26' : '#4a4c48'], [h, grey(104)], [r, grey(224)]]) {
      g.fillStyle = style;
      g.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * 6.283;
        const q = size * (0.55 + ((i * 13 + k * 29) % 10) * 0.07);
        g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.8);
      }
      g.fill();
    }
  }
  for (const [x, y, w, d] of panels) {
    for (const [g, v, a] of [[c, 44, 0.85], [h, 60, 1], [r, 200, 0.8]]) {
      g.strokeStyle = grey(v, a);
      g.lineWidth = 5;
      g.strokeRect(x, y, w, d);
    }
    h.strokeStyle = grey(232);
    h.lineWidth = 3;
    h.strokeRect(x + 6, y + 6, w - 12, d - 12);
    for (const [px, py] of [[x + 17, y + 17], [x + w - 17, y + 17], [x + 17, y + d - 17], [x + w - 17, y + d - 17]]) {
      for (const [g, v] of [[c, 78], [h, 236]]) {
        g.fillStyle = grey(v);
        g.beginPath();
        g.arc(px, py, 5, 0, 6.3);
        g.fill();
      }
    }
  }
  speckle(c, S, S, rand, 14);
  speckle(r, S, S, rand, 22);
  return { map: toTexture(color, true), normalMap: normalFrom(height, 2.0), roughnessMap: toTexture(rough, false) };
}

/** Reading room rug: oxblood ground, a green and gold border, wear down the middle. One tile is one rug. */
function rug(rand) {
  const [W, H] = [512, 512];
  const [color, c] = canvasOf(W, H);
  const [height, h] = canvasOf(W, H);
  c.fillStyle = '#58211a';
  c.fillRect(0, 0, W, H);
  const frame = (inset, width, style) => {
    c.strokeStyle = style;
    c.lineWidth = width;
    c.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  };
  frame(12, 24, '#22382c');
  frame(30, 5, '#b98c44');
  frame(52, 26, '#7a3524');
  frame(70, 4, '#b98c44');
  for (let i = 0; i < 22; i++) {
    for (const [x, y] of [[i * 24, 52], [i * 24, H - 52], [52, i * 24], [W - 52, i * 24]]) {
      c.fillStyle = i % 2 ? '#c49a54' : '#2c4838';
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI / 4);
      c.fillRect(-5, -5, 10, 10);
      c.restore();
    }
  }
  for (let y = 104; y < H - 90; y += 44) {
    for (let x = 104 + ((y / 44) % 2 < 1 ? 0 : 22); x < W - 90; x += 44) {
      c.strokeStyle = 'rgba(190, 140, 70, 0.55)';
      c.lineWidth = 2;
      c.beginPath();
      for (const [dx, dy] of [[0, -13], [11, 0], [0, 13], [-11, 0], [0, -13]]) c.lineTo(x + dx, y + dy);
      c.stroke();
    }
  }
  blotches(c, W, rand, 14, '150, 120, 88', 0.14, 50, 150);
  blotches(c, W, rand, 10, '20, 10, 8', 0.2, 40, 110);
  h.fillStyle = grey(140);
  h.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += 4) {
    h.fillStyle = grey(y % 8 ? 176 : 104);
    h.fillRect(0, y, W, 2);
  }
  speckle(c, W, H, rand, 26);
  speckle(h, W, H, rand, 60);
  return { map: toTexture(color, true), normalMap: normalFrom(height, 0.9) };
}

/** One cloth spine, pale so the instance colour decides: bands, a label and a rubbed edge. */
function spine(rand) {
  const [W, H] = [64, 128];
  const [color, c] = canvasOf(W, H);
  c.fillStyle = '#c4c0b8';
  c.fillRect(0, 0, W, H);
  const round = c.createLinearGradient(0, 0, W, 0);
  round.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
  round.addColorStop(0.4, 'rgba(255, 255, 255, 0.2)');
  round.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
  c.fillStyle = round;
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#fff6d8';
  for (const y of [14, 19, 104]) c.fillRect(6, y, W - 12, 2.5);
  c.fillRect(14, 30, W - 28, 26);
  c.fillStyle = 'rgba(60, 50, 40, 0.7)';
  for (const y of [35, 41, 47]) c.fillRect(19, y, W - 38, 2);
  speckle(c, W, H, rand, 18);
  return { map: toTexture(color, true) };
}

/** LONGCASE file box: grey board, a typed label with the anchor date struck out. */
function fileBox(rand) {
  const S = 256;
  const [color, c] = canvasOf(S, S);
  c.fillStyle = '#6d6a58';
  c.fillRect(0, 0, S, S);
  blotches(c, S, rand, 12, '40, 34, 24', 0.3, 20, 80);
  c.fillStyle = 'rgba(20, 18, 14, 0.6)';
  c.fillRect(0, 40, S, 4);
  c.fillStyle = '#b5ab8c';
  c.fillRect(58, 84, 140, 96);
  c.fillStyle = '#2a2620';
  c.font = '800 28px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('LONGCASE', S / 2, 104);
  c.font = '700 17px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  c.fillText('ANCHOR DATE', S / 2, 130);
  c.fillRect(78, 146, 100, 20);
  speckle(c, S, S, rand, 16);
  const tex = toTexture(color, true);
  tex.offset.set(0.5, 0.5); // the boxes are mapped from their own middle
  return { map: tex };
}

/** Dust, as an atlas of 2 by 2 cells: a drift against a wall, a loose film, boot prints through it, a drag mark. */
export const DUST = Object.freeze({ drift: [0, 0], film: [1, 0], prints: [0, 1], drag: [1, 1] });
function dustAtlas(rand) {
  const S = 512;
  const C = S / 2;
  const [canvas, g] = canvasOf(S, S);
  const soft = (x, y, r, a) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255, 255, 255, ${a})`);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const cell = ([cx, cy], draw) => {
    g.save();
    g.beginPath();
    g.rect(cx * C, cy * C, C, C);
    g.clip();
    g.translate(cx * C, cy * C);
    draw();
    g.restore();
  };
  cell(DUST.drift, () => {
    // Deepest along the top edge (the wall), thinning out in tongues; the ends fade.
    for (let i = 0; i < 420; i++) {
      const y = rand() * rand() * 190;
      const x = 34 + rand() * (C - 68);
      soft(x, y, 10 + rand() * 26, 0.2 * (1 - y / 230));
    }
  });
  cell(DUST.film, () => {
    for (let i = 0; i < 260; i++) {
      const [a, d] = [rand() * 6.283, rand() * 92];
      soft(C / 2 + Math.cos(a) * d, C / 2 + Math.sin(a) * d, 8 + rand() * 30, 0.1);
    }
  });
  cell(DUST.prints, () => {
    for (let i = 0; i < 200; i++) soft(C / 2 + (rand() - 0.5) * 120, 24 + rand() * (C - 48), 10 + rand() * 24, 0.12);
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 5; k++) {
      const [x, y] = [C / 2 + (k % 2 ? 20 : -20), 30 + k * 46];
      g.fillStyle = 'rgba(0, 0, 0, 0.9)';
      g.beginPath();
      g.ellipse(x, y, 10, 17, 0, 0, 6.3);
      g.ellipse(x, y + 25, 8, 8, 0, 0, 6.3);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  });
  cell(DUST.drag, () => {
    for (let i = 0; i < 200; i++) soft(C / 2 + (rand() - 0.5) * 150, 24 + rand() * (C - 48), 12 + rand() * 24, 0.13);
    g.globalCompositeOperation = 'destination-out';
    for (const x of [C / 2 - 34, C / 2 + 34]) for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(0, 0, 0, ${0.3 + rand() * 0.5})`;
      g.fillRect(x - 8 + rand() * 14, rand() * 60, 1 + rand() * 4, C - rand() * 60);
    }
    g.globalCompositeOperation = 'source-over';
  });
  return toTexture(canvas, true, false);
}

/** Stencils for floors and walls, as an atlas of 2 by 6 cells. Alpha worn through like old paint. */
export const STENCIL_ROWS = 6;
export const STENCILS = Object.freeze({
  hold: [0, 0], arrow: [1, 0], program: [0, 1], tier: [1, 1], keepclear: [0, 2], lanes: [1, 2], chevrons: [0, 3], core: [1, 3],
  longcase: [0, 4], years: [1, 4], esc: [0, 5], recovery: [1, 5],
});
function stencilAtlas(rand) {
  const [CW, CH] = [512, 256];
  const [W, H] = [CW * 2, CH * STENCIL_ROWS];
  const [canvas, g] = canvasOf(W, H);
  const cell = ([cx, cy], draw) => {
    g.save();
    g.beginPath();
    g.rect(cx * CW, cy * CH, CW, CH);
    g.clip();
    g.translate(cx * CW, cy * CH);
    draw();
    g.restore();
  };
  const text = (s, x, y, px, color) => {
    g.font = `800 ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(s, x, y);
  };
  // AMBER and RED are Recovery's fresh paint, OLD is what the program laid down in the 2590s.
  const [AMBER, OLD, RED] = ['#e8a020', '#a9b8a8', '#c8281a'];
  cell(STENCILS.hold, () => {
    text('HOLD', 256, 96, 170, AMBER);
    text('STAND ON THE MARK', 256, 206, 50, AMBER);
  });
  cell(STENCILS.arrow, () => {
    g.fillStyle = AMBER;
    g.beginPath();
    for (const [x, y] of [[40, 98], [330, 98], [330, 36], [476, 128], [330, 220], [330, 158], [40, 158]]) g.lineTo(x, y);
    g.fill();
  });
  cell(STENCILS.program, () => {
    // The program's mark: an escape wheel under its anchor.
    g.strokeStyle = OLD;
    g.lineWidth = 11;
    g.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const d = i % 2 ? 74 : 54;
      g.lineTo(120 + Math.cos(a) * d, 146 + Math.sin(a) * d);
    }
    g.stroke();
    g.beginPath();
    for (const [x, y] of [[58, 84], [120, 22], [182, 84]]) g.lineTo(x, y);
    g.stroke();
    text('LONGCASE', 352, 104, 92, OLD);
    text('TIER MINUS 6', 352, 178, 52, OLD);
  });
  cell(STENCILS.tier, () => text('T 6', 256, 132, 240, OLD));
  cell(STENCILS.keepclear, () => {
    text('KEEP CLEAR', 256, 90, 108, RED);
    text('BLAST DOOR', 256, 190, 90, RED);
  });
  cell(STENCILS.lanes, () => {
    text('LANE A', 256, 80, 116, OLD);
    text('LANE B', 256, 188, 116, AMBER);
  });
  cell(STENCILS.chevrons, () => {
    g.fillStyle = AMBER;
    for (let x = -256; x < 640; x += 104) {
      g.beginPath();
      for (const [dx, y] of [[0, 40], [52, 40], [226, 216], [174, 216]]) g.lineTo(x + dx, y);
      g.fill();
    }
  });
  cell(STENCILS.core, () => {
    text('DEVICE HALL', 256, 92, 104, RED);
    text('PILOTS AND CREW ONLY', 256, 190, 54, RED);
  });
  cell(STENCILS.longcase, () => text('LONGCASE', 256, 132, 138, OLD));
  cell(STENCILS.years, () => {
    text('PROGRAM', 256, 84, 110, OLD);
    text('2581 TO 2594', 256, 184, 84, OLD);
  });
  cell(STENCILS.esc, () => text('ESC 1', 256, 132, 220, OLD));
  cell(STENCILS.recovery, () => {
    text('ASF RECOVERY', 256, 92, 92, AMBER);
    text('TETHERS ON PAST THIS LINE', 256, 184, 46, AMBER);
  });
  // Wear: grit and streaks knocked out of the paint.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 13500; i++) {
    g.globalAlpha = 0.25 + rand() * 0.75;
    g.fillRect(rand() * W, rand() * H, 1 + rand() * 4, 1 + rand() * 3);
  }
  for (let i = 0; i < 255; i++) {
    g.globalAlpha = 0.2 + rand() * 0.5;
    g.save();
    g.translate(rand() * W, rand() * H);
    g.rotate((rand() - 0.5) * 1.4);
    g.fillRect(0, 0, 30 + rand() * 160, 1 + rand() * 4);
    g.restore();
  }
  return toTexture(canvas, true, false);
}

export function createRecoverySurfaces(rand) {
  const sets = {
    rivet: rivetPlate(rand), deck: quarantineDeck(rand), labPanel: labPanel(rand), servers: serverFronts(rand), fileBox: fileBox(rand),
    terrazzo: terrazzo(rand), walnut: walnutPanel(rand), books: bookSpines(rand), rug: rug(rand), spine: spine(rand),
  };
  const stencils = stencilAtlas(rand);
  const dust = dustAtlas(rand);
  return {
    ...sets,
    stencils,
    dust,
    dispose() {
      for (const set of Object.values(sets)) for (const t of Object.values(set)) t.dispose();
      stencils.dispose();
      dust.dispose();
    },
  };
}
