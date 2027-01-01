/**
 * The garments of the shipped soldier meshes the cast is dressed from, by name. The tests are read by
 * parts.gen.mjs only: first match wins, and a piece without a name is left off (weapons, plates, insignia).
 * A piece: n vertices, x0..x1 across, h0..h1 up, f0..f1 forward, `out` how far it keeps from the middle.
 */
export const MAP_SIZE = 192;
export const PARTS = ['none', 'body', 'trousers', 'boots', 'top', 'sleeve', 'cuff', 'skirt', 'edge', 'collar', 'lapel', 'belt', 'pouch', 'patch', 'goggles', 'strap', 'headset', 'wrap', 'button'];

const boots = ['boots', (p) => p.h1 < 0.455 && p.h0 < 0.4 && !(p.f0 > 0.1 && p.h0 > 0.28 && p.h1 > 0.42)];
const body = ['body', (p) => p.n > 5000];
const trousers = ['trousers', (p) => p.n > 2000 && p.h1 < 1.1];

export const DONORS = {
  // The long coat.
  voss: [
    body, trousers,
    ['skirt', (p) => p.n > 1500 && p.h0 < 0.5 && p.h1 > 0.9],
    ['edge', (p) => p.h0 > 0.4 && p.h0 < 0.45 && p.f0 > -0.21 && (p.wide > 0.5 || (p.h1 > 0.9 && p.wide < 0.1))],
    boots,
    ['top', (p) => p.n > 1000 && p.h0 > 0.95 && p.h1 < 1.5 && p.wide > 0.3],
    ['sleeve', (p) => p.n > 1000 && p.out > 0.1],
    ['cuff', (p) => p.out > 0.48 && p.out < 0.53 && p.n > 150 && p.wide > 0.02],
    ['collar', (p) => p.n > 500 && p.h0 > 1.4 && p.h1 < 1.59],
    ['lapel', (p) => p.n > 290 && p.h0 > 1.15 && p.h1 < 1.48 && p.f0 > 0.14 && p.wide < 0.14],
    ['belt', (p) => p.n > 300 && p.h0 > 0.92 && p.h1 < 1.03],
    ['button', (p) => p.n < 80 && p.h0 > 1.02 && p.h1 < 1.36 && p.f0 > 0.12 && p.wide < 0.04],
  ],
  // The patched jacket.
  salvage: [
    body, trousers, boots,
    ['top', (p) => p.n > 1500 && p.h0 > 0.95 && p.h1 < 1.5],
    ['goggles', (p) => p.h0 > 1.68 && p.f0 > 0.12],
    ['strap', (p) => p.n > 250 && p.h0 > 1.7 && p.h1 < 1.74 && p.wide > 0.2],
    ['cuff', (p) => p.out > 0.485 && p.out < 0.53 && p.n > 150 && p.h1 > 1.45],
    ['collar', (p) => p.n > 300 && p.h0 > 1.48 && p.h1 < 1.53 && p.wide < 0.22],
    ['belt', (p) => p.n > 300 && p.h0 > 0.93 && p.h1 < 1.02 && p.wide > 0.3],
    ['patch', (p) => p.n > 140 && p.h0 > 1.18 && p.h1 < 1.4 && p.wide < 0.15 && (p.f0 > 0.12 || (p.f1 < 0 && p.f0 > -0.1))],
    ['pouch', (p) => p.h0 > 0.87 && p.h1 < 1.17 && p.wide < 0.2 && p.f1 > -0.05 && p.out < 0.2],
    ['pouch', (p) => p.h0 > 0.87 && p.h1 < 1.02 && p.wide < 0.2],
    ['wrap', (p) => p.n > 270 && p.out > 0.35 && p.out < 0.48 && p.wide < 0.04],
  ],
  // Fatigues and a headset.
  watch: [
    body, trousers, boots,
    ['top', (p) => p.n > 1500 && p.h0 > 0.95 && p.h1 < 1.5],
    ['headset', (p) => p.h0 > 1.5 && p.h1 < 1.705 && p.out > 0.075 && p.out < 0.17 && p.wide < 0.1],
    ['collar', (p) => p.n > 300 && p.h0 > 1.48 && p.h1 < 1.53 && p.wide < 0.22],
    ['belt', (p) => p.n > 300 && p.h0 > 0.93 && p.h1 < 1.02 && p.wide > 0.3],
    ['cuff', (p) => p.out > 0.485 && p.out < 0.53 && p.n > 200 && p.h1 > 1.45],
    ['pouch', (p) => p.h0 > 0.87 && p.h1 < 1.02 && p.wide < 0.1 && p.out > 0.05 && p.out < 0.2],
  ],
};
