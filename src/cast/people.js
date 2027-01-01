/**
 * Who is who: the six named people as data, and the gear only they carry. Built by build.js.
 * Rest pose metres: x toward the person's left, h up, f forward.
 */
import * as THREE from 'three';
import { addShell, mix } from '../combat/heavyArmor.js';
import { rod, slab } from '../combat/tetherKit.js';
import { noise } from './face.js';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------------------------
// Figures
// ---------------------------------------------------------------------------------------------
/** A slighter build under the same clothes. `skirt` is the length of a coat's skirts, 1 as cut. */
export const figure = ({ slim = 1, waist = 1, hip = 1, skirt = 1, bust = 1, stout = 0 } = {}) => (p, part) => {
  if (part === 'skirt' || part === 'edge') {
    if (p.y < 1) p.y = 1 - (1 - p.y) * skirt;
    const hang = 0.15 * smooth(1, 0.78, p.y); // cut closer than an officer's coat
    p.x *= 1 - hang;
    p.z = 0.04 + (p.z - 0.04) * (1 - hang);
  }
  const side = Math.sign(p.x);
  const x = Math.abs(p.x);
  if (p.y > 1.28 && x > 0.17) {
    // Arms: thinner about their own axis, finer hands.
    const hand = smooth(0.54, 0.6, x);
    const thin = 1 - (mix(0.16, 0.17, hand) * slim);
    const axis = mix(0.058, 0.085, smooth(0.35, 0.56, x));
    p.y = 1.423 + (p.y - 1.423) * thin;
    p.z = axis + (p.z - axis) * thin;
    if (x > 0.58) p.x = side * (0.58 + (x - 0.58) * (1 - 0.09 * slim));
    return;
  }
  if (p.y > 0.86) {
    const w = 1 - 0.1 * waist * Math.exp(-(((p.y - 1.13) / 0.085) ** 2)) + 0.05 * hip * Math.exp(-(((p.y - 0.95) / 0.08) ** 2)) - 0.07 * slim * smooth(1.3, 1.42, p.y);
    p.x *= w + 0.09 * stout * Math.exp(-(((p.y - 1.08) / 0.16) ** 2));
    p.z += 0.016 * bust * Math.exp(-(((p.y - 1.29) / 0.055) ** 2) - ((x - 0.07) / 0.06) ** 2) * smooth(0.06, 0.14, p.z);
    p.z *= 1 + stout * 0.16 * Math.exp(-(((p.y - 1.08) / 0.13) ** 2));
    return;
  }
  if (part === 'boots') {
    p.x = side * (0.12 + (x - 0.12) * (1 - 0.13 * slim));
    p.z = 0.09 + (p.z - 0.09) * (1 - 0.08 * slim);
    return;
  }
  // Legs, not boots.
  const leg = 0.09 * slim * smooth(0.3, 0.42, p.y);
  if (part === 'trousers') p.x = side * mix(x, 0.12 + (x - 0.12) * (1 - leg), smooth(0.9, 0.8, p.y));
};

// ---------------------------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------------------------
/** Band of cloth round the neck, `turns` loose loops of it. */
function scarf(sink, patch, low, { turns = 3, r = 0.094, thick = 0.024, h = 1.5 }) {
  for (let t = 0; t < turns; t++) {
    const k = turns > 1 ? t / (turns - 1) : 0.5;
    const radius = r + 0.02 * Math.sin((k + 0.15) * Math.PI);
    addShell(sink, {
      surface: (u, v, out) => {
        const a = u * Math.PI * 2;
        const b = v * Math.PI * 2;
        const fold = 1 + 0.16 * Math.sin(a * 5 + t * 2.3) + 0.1 * Math.sin(b * 3 + a * 2);
        const ring = radius + thick * fold * Math.cos(b);
        return out.set(ring * 1.04 * Math.sin(a), h - 0.018 + 0.036 * k * turns * 0.42 + 0.012 * Math.cos(a + t) - 0.018 * Math.cos(a) + thick * 0.95 * fold * Math.sin(b), 0.036 + ring * Math.cos(a));
      },
      center: (u, v, out) => {
        const a = u * Math.PI * 2;
        return out.set(radius * 1.04 * Math.sin(a), h - 0.018 + 0.036 * k * turns * 0.42 + 0.012 * Math.cos(a + t) - 0.018 * Math.cos(a), 0.036 + radius * Math.cos(a));
      },
      thickness: 0.001,
      nu: low ? 14 : 34,
      nv: low ? 5 : 9,
      bone: 'Chest',
      patch,
    });
  }
}

/** Loose end of a scarf down the chest. */
function scarfEnd(sink, patch, low, { x, from, to, w, lean = 0 }) {
  addShell(sink, {
    surface: (u, v, out) => out.set(x + lean * v + mix(-w, w, u) * (1 + 0.12 * v), mix(from, to, v), 0.158 + 0.034 * smooth(0, 0.35, v) + 0.006 * Math.sin(u * 9 + v * 3) - 0.02 * Math.abs(u - 0.5)),
    center: (u, v, out) => out.set(x, mix(from, to, v), 0),
    thickness: 0.009,
    nu: low ? 3 : 8,
    nv: low ? 4 : 10,
    bone: 'Chest',
    patch,
  });
}

/** Strap over one shoulder and across the body: side 1 hangs from the left shoulder to the right hip. */
function strap(sink, patch, low, { side = 1, w = 0.017, lift = 0 }) {
  addShell(sink, {
    surface: (u, v, out) => {
      const a = v * Math.PI * 2; // 0 over the shoulder, half way under the far hip
      const across = mix(-w, w, u);
      const x = side * (0.105 * Math.cos(a) - 0.05 + 0.03 * Math.cos(a) ** 2);
      const h = 1.215 + 0.255 * Math.cos(a);
      const deep = 0.205 - 0.03 * smooth(1.36, 1.47, h) - 0.02 * smooth(1.1, 0.95, h);
      return out.set(x + side * across, h - across * 0.5 * Math.sin(a), 0.045 + (deep + lift) * Math.sin(a) * (Math.sin(a) > 0 ? 1.0 : 0.84));
    },
    center: (u, v, out) => out.set(0, 1.215, 0.045),
    thickness: 0.006,
    nu: 1,
    nv: low ? 14 : 34,
    bone: 'Chest',
    patch,
  });
}

/** Hair: a rounded knot of it. */
function knot(sink, patch, low, { at, r, squash = 0.85, twist = 5 }) {
  addShell(sink, {
    surface: (u, v, out) => {
      const a = u * Math.PI * 2;
      const b = mix(-1.45, 1.45, v);
      const k = r * (1 + 0.09 * Math.sin(a * twist + b * 3.2));
      return out.set(at[0] + k * Math.cos(b) * Math.sin(a), at[1] + k * Math.sin(b), at[2] + k * squash * Math.cos(b) * Math.cos(a));
    },
    center: (u, v, out) => out.set(...at),
    thickness: 0.001,
    nu: low ? 10 : 22,
    nv: low ? 6 : 14,
    bone: 'Head',
    patch,
  });
}

/** Hair that hangs: from crown to `to` over angles a0..a1 round the head (0 is straight back). */
function fall(sink, patch, low, { a0, a1, from = 1.755, to = 1.57, r = 0.094, flare = 0, tuck = 0, wave = 0, bone = 'Head', thick = 0.007, depth = 1.12 }) {
  addShell(sink, {
    surface: (u, v, out) => {
      const a = mix(a0, a1, u);
      const top = smooth(0, 0.4, v);
      const k = r * mix(0.62, 1, top ** 0.6) + flare * v - tuck * smooth(0.75, 1, v) + 0.0035 * Math.sin(a * 21 + v * 2) + wave * Math.sin(v * 13 + a * 3);
      return out.set(k * 0.93 * Math.sin(a), mix(from, to, v) - 0.007 * Math.abs(Math.sin(a * 6)) * v, 0.03 - k * depth * Math.cos(a));
    },
    center: (u, v, out) => out.set(0, mix(from, to, v), 0.03),
    thickness: thick,
    nu: low ? 10 : 30,
    nv: low ? 5 : 12,
    bone,
    patch,
  });
}

/** Two round lenses in wire, a bridge and arms. */
function glasses(sink, patch, low, { h = 1.669, f = 0.146, r = 0.0205 }) {
  for (const s of [1, -1]) {
    addShell(sink, {
      surface: (u, v, out) => {
        const a = u * Math.PI * 2;
        const b = v * Math.PI * 2;
        const ring = r + 0.0016 * Math.cos(b);
        return out.set(s * 0.0295 + ring * 1.08 * Math.sin(a), h + ring * 0.92 * Math.cos(a), f - 5.5 * (s * 0.0295 + ring * Math.sin(a)) ** 2 + 0.0016 * Math.sin(b));
      },
      center: (u, v, out) => {
        const a = u * Math.PI * 2;
        return out.set(s * 0.0295 + r * 1.08 * Math.sin(a), h + r * 0.92 * Math.cos(a), f - 5.5 * (s * 0.0295 + r * Math.sin(a)) ** 2);
      },
      thickness: 0.0003,
      nu: low ? 12 : 26,
      nv: low ? 3 : 5,
      bone: 'Head',
      patch,
    });
    rod(sink, { from: [s * 0.0515, h + 0.004, f - 0.015], to: [s * 0.0745, h + 0.004, 0.035], r: 0.0016, sides: 4, bone: 'Head', patch });
  }
  rod(sink, { from: [-0.0085, h + 0.005, f], to: [0.0085, h + 0.005, f], r: 0.0015, sides: 4, bone: 'Head', patch });
}

// An apron: half its width and how far out it hangs, by height.
const apronHalf = (h) => (h > 1.05 ? mix(0.15, 0.095, smooth(1.06, 1.22, h)) : 0.15 + 0.05 * smooth(1.0, 0.6, h));
const apronDepth = (x, h) => 0.238 - 0.026 * smooth(1.2, 1.02, h) + 0.066 * smooth(0.98, 0.55, h) - 2.7 * x * x;
/** Keeps the clothes behind the apron. */
function underApron(p, top, bottom) {
  if (p.z < 0.05 || p.y > top || p.y < bottom - 0.05) return;
  const half = apronHalf(p.y);
  const limit = apronDepth(p.x, p.y) - 0.024;
  if (p.z > limit) p.z = mix(p.z, limit, smooth(half + 0.05, half + 0.01, Math.abs(p.x)));
}

/** Cloth panel on the front of the body: a bib and an apron. */
function apron(sink, patch, low, { top = 1.36, bottom = 0.52 }) {
  addShell(sink, {
    surface: (u, v, out) => {
      const h = mix(top, bottom, v);
      const x = mix(-1, 1, u) * apronHalf(h);
      const fold = 0.007 * smooth(1.0, 0.7, h) * Math.sin(u * 23);
      return out.set(x, h, apronDepth(x, h) + fold);
    },
    center: (u, v, out) => out.set(0, mix(top, bottom, v), 0),
    thickness: 0.006,
    nu: low ? 8 : 24,
    nv: low ? 9 : 24,
    bone: 'Body',
    patch,
  });
}

/** Band round the upper arm. */
function armband(sink, patch, low, { side = 1, x0 = 0.225, x1 = 0.29, r = 0.076 }) {
  addShell(sink, {
    surface: (u, v, out) => {
      const a = u * Math.PI * 2;
      return out.set(side * mix(x0, x1, v), 1.42 + (r + 0.002 * Math.sin(a * 3)) * Math.cos(a), 0.052 + r * 0.98 * Math.sin(a));
    },
    center: (u, v, out) => out.set(side * mix(x0, x1, v), 1.42, 0.052),
    thickness: 0.004,
    nu: low ? 10 : 24,
    nv: 1,
    bone: side > 0 ? 'UpperArmL' : 'UpperArmR',
    patch,
  });
}

/** A ring of keys on the belt. */
function keys(sink, patch, low, { x, h, f }) {
  addShell(sink, {
    surface: (u, v, out) => {
      const a = u * Math.PI * 2;
      const b = v * Math.PI * 2;
      const ring = 0.026 + 0.0026 * Math.cos(b);
      return out.set(x + 0.0026 * Math.sin(b), h + ring * Math.cos(a), f + ring * Math.sin(a));
    },
    center: (u, v, out) => {
      const a = u * Math.PI * 2;
      return out.set(x, h + 0.026 * Math.cos(a), f + 0.026 * Math.sin(a));
    },
    thickness: 0.0003,
    nu: low ? 8 : 18,
    nv: 4,
    bone: 'Hips',
    patch,
  });
  for (let i = 0; i < 5; i++) {
    const a = -0.7 + i * 0.35;
    const [dx, dh, df] = [0.004 * (i - 2), -Math.cos(a), Math.sin(a)];
    rod(sink, { from: [x + dx, h + 0.024 * dh, f + 0.024 * df], to: [x + dx * 2, h + 0.082 * dh, f + 0.075 * df], r: 0.0032, sides: 4, bone: 'Hips', patch });
    slab(sink, { x: x + dx, h: h + 0.036 * dh, f: f + 0.036 * df, hx: 0.002, hh: 0.011, hf: 0.01, bone: 'Hips', patch, low: true });
  }
}

const HAND_ROLL = 0.024;
/** Rolled plans in a sling across the back. */
function plans(sink, patch, low) {
  for (const [dx, dh, r, len] of [[0, 0, HAND_ROLL, 0.33], [0.045, -0.012, 0.02, 0.29], [0.02, 0.036, 0.018, 0.31]]) {
    const [ax, ah] = [0.62, 0.785]; // the lean of the rolls
    const mid = [0.01 + dx * ah, 1.235 + dh, -0.15 - dh * 0.4];
    rod(sink, { from: [mid[0] - ax * len, mid[1] - ah * len * 0.86, mid[2]], to: [mid[0] + ax * len, mid[1] + ah * len * 0.86, mid[2]], r, sides: low ? 7 : 14, bone: 'Chest', patch });
  }
}

// ---------------------------------------------------------------------------------------------
// The six
// ---------------------------------------------------------------------------------------------
const INES = {
  id: 'ines',
  height: 0.955,
  body: 'voss',
  // Dark waxed work coat over a wool jumper, heavy trousers, boots.
  wear: { body: '#3a3f33', hands: '#b98566', trousers: '#33363a', boots: '#4a3324', top: '#3a3f33', sleeve: '#3a3f33', cuff: '#2c2f27', skirt: '#383d31', edge: '#2a2d25', collar: '#4b3b2a', lapel: '#4b3b2a', belt: '#3b2a1c', button: '#8a734a' },
  face: { donor: 'salvage', soft: 0.95, skin: '#c98f6e', lips: '#a4584c', iris: '#6a4a2c', hair: '#3a2418', brow: '#2c1c14', smooth: 0.95, blush: 0.2, curl: 0.5, relief: 0.4, volume: (x, h, f) => 0.017 + 0.008 * noise(x * 60 + 9, h * 40 + f * 30) },
  shape: figure({ skirt: 0.86 }),
  profile: { wear: 0.1, dirt: 0.3, roughness: 0.62 },
  gear({ low, add, hair }) {
    add('#a8562c', (s, patch) => {
      scarf(s, patch, low, {});
      scarfEnd(s, patch, low, { x: 0.055, from: 1.49, to: 1.2, w: 0.042, lean: 0.02 });
    });
    add('#cbbf9d', (s, patch) => plans(s, patch, low));
    add('#5a3f28', (s, patch) => strap(s, patch, low, { side: -1 }));
    hair((s, patch) => {
      knot(s, patch, low, { at: [0.004, 1.69, -0.105], r: 0.047 });
    });
  },
};

const behindApron = (shape, top, bottom) => (p, part) => {
  shape(p, part);
  underApron(p, top, bottom);
};

const NELL = {
  id: 'nell',
  height: 0.93,
  body: 'voss',
  // A long cardigan over a blouse, an apron over both.
  wear: { body: '#6f3a33', hands: '#c2917b', trousers: '#46444a', boots: '#3c2c22', top: '#7a3b34', sleeve: '#7a3b34', cuff: '#672f2a', skirt: '#74382f', edge: '#5e2a26', lapel: '#672f2a', button: '#c9b48a' },
  face: { donor: 'voss', soft: 0.85, age: 0.8, skin: '#cf9d86', lips: '#a8665c', iris: '#5b7480', hair: '#8c7664', brow: '#6b5444', smooth: 0.6, blush: 0.3, curl: 1, relief: 0.6, volume: (x, h, f) => 0.021 + 0.013 * noise(x * 75 + 4, h * 75 + f * 50) + 0.006 * noise(x * 190, h * 190 + f * 150) },
  shape: behindApron(figure({ skirt: 0.56, stout: 1, waist: 0, hip: 1.4, slim: 0.45, bust: 1.4 }), 1.36, 0.56),
  profile: { wear: 0.05, dirt: 0.12 },
  gear({ low, add, hair }) {
    add('#c4b999', (s, patch) => apron(s, patch, low, { bottom: 0.56 }), { follow: true });
    add('#c4b999', (s, patch) => {
      for (const x of [1, -1]) {
        rod(s, { from: [x * 0.088, 1.345, 0.2], to: [x * 0.078, 1.48, 0.1], r: 0.009, sides: 5, bone: 'Chest', patch });
        rod(s, { from: [x * 0.078, 1.478, 0.105], to: [x * 0.05, 1.5, -0.03], r: 0.009, sides: 5, bone: 'Chest', patch });
      }
    });
    add('#c8872a', (s, patch) => armband(s, patch, low, { side: 1 }));
    add('#efe6cf', (s, patch) => armband(s, patch, low, { side: 1, x0: 0.25, x1: 0.265, r: 0.0785 }));
    add('#9b9da0', (s, patch) => keys(s, patch, low, { x: 0.205, h: 0.955, f: 0.1 }), { like: 'button' });
    hair((s, patch) => fall(s, patch, low, { a0: -1.45, a1: 1.45, from: 1.75, to: 1.575, r: 0.101, wave: 0.005, tuck: 0.02, thick: 0.012, depth: 1.05 }));
  },
};

const SATO = {
  id: 'sato',
  height: 0.93,
  body: 'salvage',
  // A field jacket with patch pockets, walking trousers.
  wear: { body: '#6d6a4c', hands: '#c49873', trousers: '#4b4335', boots: '#5b4028', top: '#75704e', cuff: '#57533a', collar: '#57533a', belt: '#3a2c20', pouch: '#625c40', patch: '#6a6446' },
  face: { donor: 'salvage', soft: 1, jaw: 0.75, nose: 1.25, skin: '#d3a47e', lips: '#a7655a', iris: '#2c1c14', hair: '#17130f', brow: '#17130f', smooth: 1, blush: 0.14, relief: 0.35, volume: () => 0.009 },
  shape: figure({ slim: 1.1 }),
  profile: { wear: 0.1, dirt: 0.28 },
  gear({ low, add, hair }) {
    add('#8a5a34', (s, patch) => {
      strap(s, patch, low, { side: 1 });
      slab(s, { x: -0.235, h: 0.93, f: 0.03, hx: 0.05, hh: 0.105, hf: 0.135, bone: 'Hips', patch, low });
      slab(s, { x: -0.262, h: 0.965, f: 0.03, hx: 0.034, hh: 0.075, hf: 0.14, bone: 'Hips', patch, low });
    });
    add('#b9ad8e', (s, patch) => scarf(s, patch, low, { turns: 2, r: 0.082, thick: 0.017, h: 1.487 }));
    add('#c9a45a', (s, patch) => {
      for (const f of [-0.035, 0.095]) slab(s, { x: -0.298, h: 0.91, f, hx: 0.005, hh: 0.014, hf: 0.011, bone: 'Hips', patch, low: true });
    });
    add('#15161a', (s, patch) => glasses(s, patch, low, {}), { like: 'belt' });
    hair((s, patch) => {
      knot(s, patch, low, { at: [0, 1.665, -0.088], r: 0.026, twist: 2 });
      // The tail it is tied into.
      addShell(s, {
        surface: (u, v, out) => {
          const a = u * Math.PI * 2;
          const r = 0.021 * Math.sin(Math.PI * mix(0.2, 0.96, v)) ** 0.7;
          return out.set(r * 1.15 * Math.sin(a), mix(1.665, 1.49, v), -0.1 - 0.022 * Math.sin(v * 2.6) + r * Math.cos(a));
        },
        center: (u, v, out) => out.set(0, mix(1.665, 1.49, v), -0.1 - 0.022 * Math.sin(v * 2.6)),
        thickness: 0.001,
        nu: low ? 7 : 14,
        nv: low ? 5 : 12,
        bone: 'Head',
        patch,
      });
      fall(s, patch, low, { a0: 1.95, a1: 2.3, from: 1.735, to: 1.64, r: 0.079, thick: 0.003 });
    });
  },
};

const BRANDT = {
  id: 'brandt',
  height: 0.965,
  body: 'watch',
  // Company fatigues, no plate.
  wear: { body: '#4a5661', hands: '#c79a82', trousers: '#444f59', boots: '#23211f', top: '#4f5b66', cuff: '#343c44', collar: '#39424a', belt: '#22252a', headset: '#24282d', pouch: '#3a4148' },
  face: { donor: 'salvage', soft: 0.9, skin: '#d6a48b', lips: '#b06d62', iris: '#5a7690', hair: '#9a7a4e', brow: '#6d5232', smooth: 1, blush: 0.16, relief: 0.4, volume: () => 0.006 },
  shape: (() => {
    const base = figure({ slim: 0.9 });
    return (p, part) => {
      if (part === 'headset') p.x *= 0.95;
      else base(p, part);
    };
  })(),
  profile: { wear: 0.2, dirt: 0.15 },
  gear({ low, add, hair }) {
    // Band of the headset over the crown.
    add('#1d2024', (s, patch) => addShell(s, {
      surface: (u, v, out) => {
        const a = mix(-1.5, 1.5, v);
        return out.set(0.106 * Math.sin(a), 1.652 + 0.128 * Math.cos(a), 0.028 + mix(-0.011, 0.011, u));
      },
      center: (u, v, out) => out.set(0, 1.652, 0.028),
      thickness: 0.006,
      nu: 1,
      nv: low ? 10 : 24,
      bone: 'Head',
      patch,
    }), { like: 'headset' });
    add('#1d2024', (s, patch) => {
      rod(s, { from: [0.094, 1.612, 0.05], to: [0.066, 1.578, 0.125], r: 0.0026, sides: 5, bone: 'Head', patch });
      rod(s, { from: [0.066, 1.578, 0.125], to: [0.026, 1.578, 0.153], r: 0.0026, r2: 0.004, sides: 5, bone: 'Head', patch });
      slab(s, { x: 0.021, h: 1.578, f: 0.155, hx: 0.013, hh: 0.008, hf: 0.008, bone: 'Head', patch, low });
    }, { like: 'headset' });
    // Medic pouch on its strap, a pale cross on the flap.
    add('#3d5a48', (s, patch) => {
      slab(s, { x: 0.205, h: 0.945, f: 0.045, hx: 0.05, hh: 0.092, hf: 0.095, bone: 'Hips', patch, low });
      slab(s, { x: 0.228, h: 0.985, f: 0.045, hx: 0.034, hh: 0.056, hf: 0.1, bone: 'Hips', patch, low });
      strap(s, patch, low, { side: -1, w: 0.014 });
    }, { like: 'pouch' });
    add('#e4e2d8', (s, patch) => {
      slab(s, { x: 0.262, h: 0.985, f: 0.045, hx: 0.003, hh: 0.033, hf: 0.011, bone: 'Hips', patch, low: true });
      slab(s, { x: 0.262, h: 0.985, f: 0.045, hx: 0.003, hh: 0.011, hf: 0.033, bone: 'Hips', patch, low: true });
    }, { like: 'pouch' });
    hair((s, patch) => knot(s, patch, low, { at: [0, 1.655, -0.083], r: 0.036, squash: 0.7, twist: 3 }));
  },
};

const HART = {
  id: 'hart',
  gloves: true,
  height: 0.965,
  body: 'voss',
  // One long grey coat, buttoned high, nothing on it.
  wear: { body: '#7f8386', hands: '#34363a', trousers: '#4a4d51', boots: '#232427', top: '#7f8386', sleeve: '#7f8386', cuff: '#75797c', skirt: '#7c8083', edge: '#74787b', lapel: '#7a7e81', button: '#5c5f62' },
  face: { donor: 'voss', soft: 0.9, age: 0.5, skin: '#d2a792', lips: '#a1685f', iris: '#6d8796', hair: '#c3c0ba', brow: '#8f8982', smooth: 0.68, blush: 0.08, relief: 0.55, volume: (x, h, f) => 0.012 + 0.008 * smooth(1.72, 1.78, h) },
  shape: figure({ skirt: 1.06, waist: 0.6 }),
  profile: { wear: 0, dirt: 0.02 },
  gear({ low, add, hair }) {
    // The high collar, closed all round.
    add('#7f8386', (s, patch) => addShell(s, {
      surface: (u, v, out) => {
        const a = mix(-3.09, 3.09, u); // 0 is straight back, open a finger's width in front
        const flare = 1 + 0.07 * v;
        const h = mix(1.455, 1.552, v) + 0.012 * Math.cos(a) * v - 0.02 * (1 - v) * (1 - Math.cos(a)) * 0.5;
        return out.set(0.082 * flare * Math.sin(a), h, 0.036 - 0.083 * flare * Math.cos(a));
      },
      center: (u, v, out) => out.set(0, 1.5, 0.036),
      thickness: 0.009,
      nu: low ? 12 : 32,
      nv: low ? 2 : 4,
      bone: 'Neck',
      patch,
    }), { like: 'sleeve' });
    hair((s, patch) => fall(s, patch, low, { a0: -2.02, a1: 2.02, from: 1.77, to: 1.585, r: 0.098, tuck: 0.018, thick: 0.009 }));
  },
};

const ROWAN = {
  id: 'rowan',
  height: 0.95,
  body: 'salvage',
  // A salvage jacket with more patches than jacket.
  wear: { body: '#5b4a37', hands: '#7d4f33', trousers: '#474a3d', boots: '#3b2d22', top: '#7c4e2c', cuff: '#33291f', collar: '#5b4a37', belt: '#2d221a', pouch: '#5a4128', patch: '#93803f', goggles: '#9a7c46', strap: '#1e1b19', wrap: '#33291f' },
  face: { donor: 'watch', soft: 0.9, skin: '#8a5636', lips: '#7d4438', iris: '#3a2415', hair: '#241913', smooth: 0.9, blush: 0.08, curl: 1, relief: 0.4, volume: (x, h, f) => 0.015 + 0.014 * noise(x * 90 + 3, h * 80 + f * 70) },
  shape: (() => {
    const base = figure({ slim: 0.9 });
    return (p, part) => {
      // Goggles pushed up off the brow, their strap round the hair.
      if (part === 'goggles') {
        p.y += 0.037;
        p.z -= 0.008;
      } else if (part === 'strap') {
        p.y += 0.037;
        p.x *= 0.87;
        p.z = 0.03 + (p.z - 0.03) * 0.92;
      } else base(p, part);
    };
  })(),
  profile: { wear: 0.35, dirt: 0.45 },
  gear({ low, add, hair }) {
    add('#6d7278', (s, patch) => {
      // Spanner, bar and torch on the belt.
      rod(s, { from: [-0.19, 1.0, 0.1], to: [-0.205, 0.76, 0.11], r: 0.009, sides: 6, bone: 'Hips', patch });
      slab(s, { x: -0.19, h: 1.012, f: 0.1, hx: 0.008, hh: 0.024, hf: 0.021, bone: 'Hips', patch, low });
      rod(s, { from: [0.196, 1.0, 0.075], to: [0.206, 0.8, 0.08], r: 0.013, sides: low ? 6 : 10, bone: 'Hips', patch });
      rod(s, { from: [0.195, 1.02, 0.075], to: [0.196, 0.985, 0.075], r: 0.019, sides: low ? 6 : 10, bone: 'Hips', patch });
    }, { like: 'belt' });
    add('#3f5a66', (s, patch) => {
      armband(s, patch, low, { side: 1, x0: 0.2, x1: 0.285, r: 0.062 });
      slab(s, { x: 0.09, h: 1.33, f: 0.186, hx: 0.042, hh: 0.034, hf: 0.006, bone: 'Chest', patch, low });
    }, { like: 'patch' });
    add('#4d6a68', (s, patch) => scarf(s, patch, low, { turns: 2, r: 0.083, thick: 0.02, h: 1.487 }));
    add('#8c3f2b', (s, patch) => slab(s, { x: -0.085, h: 1.2, f: 0.178, hx: 0.032, hh: 0.03, hf: 0.006, bone: 'Torso', patch, low }), { like: 'patch' });
    hair((s, patch) => {
      knot(s, patch, low, { at: [0, 1.735, -0.083], r: 0.05, twist: 7 });
      knot(s, patch, low, { at: [0.028, 1.71, -0.095], r: 0.034, twist: 5 });
      knot(s, patch, low, { at: [-0.03, 1.715, -0.092], r: 0.036, twist: 6 });
    });
  },
};

export const PEOPLE = { ines: INES, nell: NELL, sato: SATO, brandt: BRANDT, hart: HART, rowan: ROWAN };
