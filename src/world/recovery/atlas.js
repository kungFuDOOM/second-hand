/** Where each picture sits in the dust and stencil atlases: { name: [column, row] }. Painted by surfaces.js. */
export const DUST = Object.freeze({ drift: [0, 0], film: [1, 0], prints: [0, 1], drag: [1, 1] });
export const STENCIL_ROWS = 6;
export const STENCILS = Object.freeze({
  hold: [0, 0], arrow: [1, 0], program: [0, 1], tier: [1, 1], keepclear: [0, 2], lanes: [1, 2], chevrons: [0, 3], core: [1, 3],
  longcase: [0, 4], years: [1, 4], esc: [0, 5], recovery: [1, 5],
});
