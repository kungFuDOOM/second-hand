/**
 * Campaign registry: eleven missions, title cards, dates, end cards, voices, released.
 * Pure data. Levels 1 to 7 keep their build code in main.js. Levels 8 to 11 load a pack.
 */
import garrickMeta from '../packs/garrick.meta.js';
import overlapMeta from '../packs/overlap.meta.js';
import opendoorMeta from '../packs/opendoor.meta.js';
import threedaysMeta from '../packs/threedays.meta.js';

const early = (row) => Object.freeze({ pack: false, loadPack: null, voices: row.voices ?? [], ...row });

const LATE_META = Object.freeze({
  garrick: garrickMeta,
  overlap: overlapMeta,
  opendoor: opendoorMeta,
  threedays: threedaysMeta,
});

const LATE_PACKS = Object.freeze({
  garrick: () => import('../packs/garrick.js'),
  overlap: () => import('../packs/overlap.js'),
  opendoor: () => import('../packs/opendoor.js'),
  threedays: () => import('../packs/threedays.js'),
});

function late(id) {
  const meta = LATE_META[id];
  return Object.freeze({
    ...meta,
    pack: true,
    loadPack: LATE_PACKS[id],
    voices: meta.voices ?? [],
    date: meta.thenDate,
    endCard: {
      kicker: meta.kicker,
      title: String(meta.title).toUpperCase(),
      nextTitle: meta.nextTitle,
      nextText: meta.nextText,
      stats: meta.stats,
    },
  });
}

export const MISSIONS = Object.freeze([
  early({
    id: 'sealing', number: 1, title: 'The Sealing', released: true, thenDate: '26 SEP 2411', hideDate: false,
    kicker: 'Merrow Arc / 2411 : 2650', nextTitle: 'NEXT SHIFT',
    nextText: 'Voss came through the same tear. The Scrubber Halls are the only way on.',
    nextLabel: 'Next shift: The Scrubber Halls',
    voices: [],
  }),
  early({
    id: 'scrubber', number: 2, title: 'The Scrubber Halls', released: true, thenDate: '26 SEP 2411', hideDate: false,
    kicker: 'Merrow Arc / Mission 2', nextTitle: 'NEXT SHIFT',
    nextText: 'The relay is running. Wren is taking you up to the Spine.',
    nextLabel: 'Next shift: The Spine',
    voices: ['l2_wren_intro', 'l2_wren_shift_hint', 'l2_voss_stalker', 'l2_wren_core', 'l2_wren_purge', 'l2_wren_clear'],
  }),
  early({
    id: 'spine', number: 3, title: 'The Spine', released: true, thenDate: '1 OCT 2411', hideDate: false,
    kicker: 'Merrow Arc / Mission 3', nextTitle: 'NEXT SHIFT',
    nextText: 'The crown lift is dropping to Old Harbour. Colonel Garrick has the hunt now.',
    nextLabel: 'Next shift: Old Harbour',
    voices: ['l3_wren_intro', 'l3_wren_shaft', 'l3_voss_spine', 'l3_wren_spillway', 'l3_wren_crown', 'l3_wren_extract'],
  }),
  early({
    id: 'harbour', number: 4, title: 'Old Harbour', released: true, thenDate: '2 OCT 2411', hideDate: false,
    kicker: 'Merrow Arc / Mission 4', nextTitle: 'NEXT SHIFT',
    nextText: 'The Harbour Bulkhead has shut behind Holt. It leads under Dig Nine, to a laboratory that is on no drawing.',
    nextLabel: 'Next shift: Recovery',
    voices: ['l4_wren_intro', 'l4_wren_rail', 'l4_wren_docks', 'l4_voss_harbour', 'l4_wren_lock', 'l4_wren_sluice', 'l4_wren_drain', 'l4_garrick_breach', 'l4_wren_extract'],
  }),
  early({
    id: 'recovery', number: 5, title: 'Recovery', released: true, thenDate: '4 OCT 2411', hideDate: false,
    kicker: 'Merrow Arc / Mission 5', nextTitle: 'NEXT SHIFT',
    nextText: 'The LONGCASE files are out. So is the power, on every tier. The Transit Spine is the only way still open.',
    nextLabel: 'Next shift: Transit Spine',
    voices: ['l5_wren_intro', 'l5_sato_lab', 'l5_wren_kestrel', 'l5_garrick_tethers', 'l5_okafor_followed', 'l5_okafor_snap', 'l5_brandt_steam', 'l5_brandt_lock', 'l5_sato_core', 'l5_log_transit', 'l5_sato_redacted', 'l5_garrick_hold', 'l5_wren_blackout', 'l5_sato_copied', 'l5_okafor_lift'],
  }),
  early({
    id: 'transit', number: 6, title: 'Transit Spine', released: true, thenDate: '6 OCT 2411', hideDate: false,
    kicker: 'Merrow Arc / Mission 6', nextTitle: 'NEXT SHIFT',
    nextText: 'Nell Pryce has the door open at Block 17. A Bulwark is already walking there, to seal it.',
    nextLabel: 'Next shift: Bulwark',
    voices: [],
  }),
  early({
    id: 'bulwark', number: 7, title: 'Bulwark', released: true, thenDate: '8 OCT 2411', hideDate: false,
    kicker: 'Merrow Arc / Mission 7', nextTitle: 'TO BE CONTINUED',
    nextText: 'All of Tier 3 saw it. Garrick has a direct order, and a man who can go where no wall is.',
    nextLabel: 'Next shift: Garrick',
    voices: [],
  }),
  late('garrick'),
  late('overlap'),
  late('opendoor'),
  late('threedays'),
]);

export const MISSION_IDS = Object.freeze(MISSIONS.map((m) => m.id));

function releasedRun(list) {
  const ids = [];
  for (const mission of list) {
    if (!mission.released) break;
    ids.push(mission.id);
  }
  return ids;
}

/** Longest unbroken run of released levels from 1. A later release does not count until every one before it is. */
export const RELEASED_IDS = Object.freeze(releasedRun(MISSIONS));

const BY_ID = Object.freeze(Object.fromEntries(MISSIONS.map((m) => [m.id, m])));

export function missionById(id) {
  return BY_ID[id] ?? null;
}

export function isReleased(id, releasedIds = RELEASED_IDS) {
  return releasedIds.includes(id);
}

/** Next released mission after `id`, or null on the last released level. Never wraps to Level 1. */
export function nextReleased(id, releasedIds = RELEASED_IDS) {
  const at = releasedIds.indexOf(id);
  if (at < 0) return releasedIds[0] ?? null;
  return releasedIds[at + 1] ?? null;
}

export function releasedIdsFor(list = MISSIONS) {
  return releasedRun(list);
}

export function thenDates() {
  const out = {};
  for (const mission of MISSIONS) {
    if (mission.thenDate && mission.id !== 'sealing' && mission.id !== 'scrubber') out[mission.id] = mission.thenDate;
  }
  return out;
}

export function endCardFor(id, releasedIds = RELEASED_IDS) {
  const mission = missionById(id);
  if (!mission) return null;
  const next = nextReleased(id, releasedIds);
  const nextMission = next ? missionById(next) : null;
  const continued = id === 'bulwark' && !next;
  const actions = [];
  if (next) actions.push({ id: 'next', label: mission.nextLabel || `Next shift: ${nextMission.title}` });
  actions.push({ id: 'replay', label: 'Replay' }, { id: 'select', label: 'Mission select' });
  return {
    kicker: mission.kicker,
    title: mission.endCard?.title ?? String(mission.title).toUpperCase(),
    nextTitle: continued ? 'TO BE CONTINUED' : next ? 'NEXT SHIFT' : (mission.nextTitle || 'SHIFT COMPLETE'),
    nextText: mission.nextText,
    stats: mission.stats ?? mission.endCard?.stats ?? ['time', 'kills', 'shifts', 'deaths'],
    actions,
  };
}

export function titleMissions(releasedIds = RELEASED_IDS) {
  return releasedIds.map((id) => missionById(id)).filter(Boolean);
}
