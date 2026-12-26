/**
 * Painted surfaces of level 5: riveted plate and scuffed deck for 2650, terrazzo, walnut and book spines for
 * 2411, plus server fronts and stencils. Canvas drawn once at boot; each has colour, normal and roughness.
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

/** Resin deck: big cast tiles with a sunk joint, boot scuffs, dragged-gurney arcs and worn, shinier tracks. */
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

/** Stencils for floors and walls, as an atlas of 2 by 4 cells. Alpha worn through like old paint. */
export const STENCILS = Object.freeze({
  hold: [0, 0], arrow: [1, 0], biohazard: [0, 1], numerals: [1, 1], keepclear: [0, 2], triage: [1, 2], chevrons: [0, 3], core: [1, 3],
});
function stencilAtlas(rand) {
  const [W, H, CW, CH] = [1024, 1024, 512, 256];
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
  const [AMBER, WHITE, RED] = ['#e8a020', '#c8ccca', '#c8281a'];
  cell(STENCILS.hold, () => {
    text('HOLD', 256, 96, 170, AMBER);
    text('FOR BIOMETRIC SCAN', 256, 206, 50, AMBER);
  });
  cell(STENCILS.arrow, () => {
    g.fillStyle = WHITE;
    g.beginPath();
    for (const [x, y] of [[40, 98], [330, 98], [330, 36], [476, 128], [330, 220], [330, 158], [40, 158]]) g.lineTo(x, y);
    g.fill();
  });
  cell(STENCILS.biohazard, () => {
    g.strokeStyle = AMBER;
    g.lineWidth = 17;
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i / 3) * Math.PI * 2;
      g.beginPath();
      g.arc(128 + Math.cos(a) * 50, 132 + Math.sin(a) * 50, 45, a + 0.55, a + Math.PI * 2 - 0.55);
      g.stroke();
    }
    g.beginPath();
    g.arc(128, 132, 34, 0, 6.3);
    g.stroke();
    text('LEVEL 4', 368, 96, 92, AMBER);
    text('RECOVERY', 368, 176, 66, AMBER);
  });
  cell(STENCILS.numerals, () => text('B-17', 256, 132, 240, WHITE));
  cell(STENCILS.keepclear, () => {
    text('KEEP CLEAR', 256, 90, 108, RED);
    text('BLAST DOOR', 256, 190, 90, RED);
  });
  cell(STENCILS.triage, () => {
    text('TRIAGE', 256, 88, 140, WHITE);
    text('LANE A  /  LANE B', 256, 196, 62, AMBER);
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
    text('CORE', 256, 92, 166, RED);
    text('CONTAINMENT IN FORCE', 256, 204, 54, RED);
  });
  // Wear: grit and streaks knocked out of the paint.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000; i++) {
    g.globalAlpha = 0.25 + rand() * 0.75;
    g.fillRect(rand() * W, rand() * H, 1 + rand() * 4, 1 + rand() * 3);
  }
  for (let i = 0; i < 170; i++) {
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
  const sets = { rivet: rivetPlate(rand), deck: quarantineDeck(rand), terrazzo: terrazzo(rand), walnut: walnutPanel(rand), books: bookSpines(rand), servers: serverFronts(rand) };
  const stencils = stencilAtlas(rand);
  return {
    ...sets,
    stencils,
    dispose() {
      for (const set of Object.values(sets)) for (const t of Object.values(set)) t.dispose();
      stencils.dispose();
    },
  };
}
