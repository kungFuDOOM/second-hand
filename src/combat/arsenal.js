/**
 * Weapon roster rules: slots, unlocks, per-mission loadouts, pellet patterns and damage falloff.
 * Pure (no three.js, no DOM), so the unit tests run the same numbers the game does.
 */

import { lateLabels } from './weapons/index.js';

/** Slot order, keys 1 to 8 then 9, 0, minus and equals. The SMG is in hand at the start of Levels 1 to 7. */
export const WEAPON_ORDER = Object.freeze(['pistol', 'smg', 'shotgun', 'carbine', 'rail', 'arc', 'launcher', 'lance', 'provost', 'tandem', 'palisade', 'beacon']);

export const WEAPON_LABELS = Object.freeze({
  smg: 'Sexton-45',
  pistol: 'Verger-9',
  shotgun: 'Tollgate-12 Breacher',
  carbine: 'Meridian DMR',
  rail: 'Halden R-6',
  arc: 'Kestrel-9',
  launcher: 'Breach-40',
  lance: 'Cinder-8',
  ...lateLabels(),
});

export const STARTERS = Object.freeze(['pistol', 'smg']);
/** The weapon each mission adds, in campaign order. A mission starts with everything the ones before it add. */
export const FOUND_IN = Object.freeze({
  sealing: null, scrubber: 'shotgun', spine: 'carbine', harbour: 'rail', recovery: 'arc', transit: 'launcher', bulwark: 'lance',
  garrick: 'provost', overlap: 'tandem', opendoor: 'palisade', threedays: 'beacon',
});

export const slotOf = (id) => WEAPON_ORDER.indexOf(id) + 1;

/** Known weapon ids only, in slot order, without duplicates. Starters stay unless the list is only late guns. */
export function normalizeUnlocks(ids) {
  const list = Array.isArray(ids) ? ids : [];
  const lateOnly = list.length > 0 && list.every((id) => !STARTERS.includes(id) && WEAPON_ORDER.indexOf(id) >= 8);
  const set = new Set(lateOnly ? list : [...STARTERS, ...list]);
  return WEAPON_ORDER.filter((id) => set.has(id));
}

/**
 * Weapons available when `missionId` starts: what the missions before it hand over, plus its own weapon on a
 * replay once that has been found. Weapons of later missions stay out, so every mission keeps its own slots.
 * Level 8 carries only the Provost-11. Level 11 starts with empty hands.
 */
export function loadoutFor(missionId, found = []) {
  if (missionId === 'garrick') return ['provost'];
  if (missionId === 'threedays') return [];
  const order = Object.keys(FOUND_IN);
  const at = order.indexOf(missionId);
  if (at < 0) return normalizeUnlocks([]);
  const own = FOUND_IN[missionId];
  const prior = order.slice(0, at).map((id) => FOUND_IN[id]).filter(Boolean);
  if (missionId === 'overlap' || missionId === 'opendoor') {
    const carried = ['launcher', 'lance', ...prior.filter((id) => WEAPON_ORDER.indexOf(id) >= 8)];
    return normalizeUnlocks([...WEAPON_ORDER.slice(0, 8), ...carried, ...(found.includes(own) ? [own] : [])]);
  }
  return normalizeUnlocks([...prior, ...(found.includes(own) ? [own] : [])]);
}

/** The weapon `dir` steps along the unlocked list from `current`, wrapping round. */
export function cycleWeapon(current, unlocked, dir = 1) {
  const list = WEAPON_ORDER.filter((id) => unlocked.includes(id));
  if (list.length === 0) return current;
  const at = list.indexOf(current);
  if (at < 0) return list[0];
  return list[(((at + (dir < 0 ? -1 : 1)) % list.length) + list.length) % list.length];
}

/** The weapon the last weapon key brings up: the one before this, or the next slot when there is none. */
export function lastWeapon(current, previous, unlocked) {
  return previous && previous !== current && unlocked.includes(previous) ? previous : cycleWeapon(current, unlocked, 1);
}

/** Damage multiplier at `distance` metres: 1 up close, easing down to `falloffMin` at `falloffEnd`. */
export function damageFalloff(distance, { falloffStart, falloffEnd, falloffMin = 1 } = {}) {
  if (!(falloffEnd > falloffStart)) return 1;
  const t = Math.min(1, Math.max(0, (distance - falloffStart) / (falloffEnd - falloffStart)));
  return 1 + (falloffMin - 1) * t;
}

/**
 * Pellet offsets on the plane one metre ahead: one near the centre, the rest spaced evenly round a ring
 * and jittered, so a blast is always an even cloud and never a lucky slug or an empty middle.
 */
export function pelletPattern(count, coneRad, random = Math.random) {
  const reach = Math.tan(coneRad);
  const out = [];
  const spin = random() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      const a = random() * Math.PI * 2;
      const r = random() * 0.25 * reach;
      out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      continue;
    }
    const step = (Math.PI * 2) / (count - 1);
    const a = spin + (i - 1) * step + (random() - 0.5) * step * 0.7;
    const r = reach * (0.45 + 0.55 * Math.sqrt(random()));
    out.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return out;
}

const STORAGE_KEY = 'sh-arsenal';

/** Weapons found so far, kept in localStorage. Falls back to memory when storage is unavailable. */
export function createArsenalStore(storage = globalThis.localStorage) {
  let found = [];
  try {
    const raw = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]');
    if (Array.isArray(raw)) found = WEAPON_ORDER.filter((id) => raw.includes(id) && !STARTERS.includes(id));
  } catch {
    // Unreadable save: start with nothing found.
  }
  return {
    get found() {
      return [...found];
    },
    has: (id) => STARTERS.includes(id) || found.includes(id),
    /** Records a found weapon. Returns true the first time. */
    unlock(id) {
      if (!WEAPON_ORDER.includes(id) || STARTERS.includes(id) || found.includes(id)) return false;
      found = WEAPON_ORDER.filter((w) => w === id || found.includes(w));
      try {
        storage?.setItem(STORAGE_KEY, JSON.stringify(found));
      } catch {
        // Private browsing: the unlock lasts for this visit.
      }
      return true;
    },
  };
}
