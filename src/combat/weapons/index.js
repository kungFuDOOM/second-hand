/**
 * Weapon modules for slots 9 to 12. Static, small, no three.js. Slots 1 to 8 stay in weapon.js.
 */
import provost from './provost.js';
import tandem from './tandem.js';
import palisade from './palisade.js';
import beacon from './beacon.js';

export const LATE_WEAPONS = Object.freeze({
  provost,
  tandem,
  palisade,
  beacon,
});

export const LATE_WEAPON_IDS = Object.freeze(Object.keys(LATE_WEAPONS));

export function weaponModule(id) {
  return LATE_WEAPONS[id] ?? null;
}

export function lateTuning() {
  const out = {};
  for (const [id, mod] of Object.entries(LATE_WEAPONS)) out[id] = Object.freeze({ ...mod.tuning });
  return out;
}

export function lateLabels() {
  const out = {};
  for (const [id, mod] of Object.entries(LATE_WEAPONS)) out[id] = mod.label;
  return out;
}

export function lateReloadSeconds() {
  const out = {};
  for (const [id, mod] of Object.entries(LATE_WEAPONS)) out[id] = { ...mod.reloadSeconds };
  return out;
}

export function lateUnlockNotes() {
  const out = {};
  for (const [id, mod] of Object.entries(LATE_WEAPONS)) out[id] = mod.unlockNote;
  return out;
}

export function lateMuzzleFlash() {
  const out = {};
  for (const [id, mod] of Object.entries(LATE_WEAPONS)) out[id] = mod.muzzleFlashScale;
  return out;
}

export function lateFeel() {
  const kick = {};
  const shove = {};
  const hitStop = {};
  for (const [id, mod] of Object.entries(LATE_WEAPONS)) {
    kick[id] = { ...mod.feel.kick };
    shove[id] = mod.feel.shove;
    hitStop[id] = mod.feel.hitStop;
  }
  return { kick, shove, hitStop };
}
