/**
 * Playable characters. Holt is the campaign default. Garrick is slower, does not slide,
 * and braces when he stands still crouched or aiming.
 */
export const CHARACTERS = Object.freeze({
  holt: Object.freeze({
    id: 'holt',
    walk: 5.4,
    sprint: 8.8,
    crouch: 2.7,
    ads: 3.1,
    slide: true,
    sway: 1,
    brace: false,
  }),
  garrick: Object.freeze({
    id: 'garrick',
    walk: 4.6,
    sprint: 7.4,
    crouch: 2.4,
    ads: 2.8,
    slide: false,
    sway: 1.6,
    brace: true,
  }),
});

export const BRACE = Object.freeze({
  holdSeconds: 0.35,
  spread: 0.55,
  sway: 0.5,
  recoil: 0.7,
});

export function characterById(id) {
  return CHARACTERS[id] ?? CHARACTERS.holt;
}
