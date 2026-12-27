/**
 * Campaign record: which missions are done and the best run of each, kept in localStorage for the mission
 * select. No DOM here, so the unit tests can use it with a plain object as storage.
 */
export const PROGRESS_STORAGE_KEY = 'sh-progress';

const number = (v) => (Number.isFinite(v) && v >= 0 ? v : null);
const best = (pick, a, b) => (a === null ? b : b === null ? a : pick(a, b));

/** A stored entry with anything unreadable dropped, or null when the mission has not been finished. */
function readEntry(raw) {
  const completions = Math.floor(number(raw?.completions) ?? 0);
  if (completions < 1) return null;
  return {
    completions,
    bestSeconds: number(raw.bestSeconds),
    bestKills: number(raw.bestKills),
    bestAccuracy: raw.bestAccuracy <= 1 ? number(raw.bestAccuracy) : null,
  };
}

/** Hits per shot, 0 to 1. A shotgun blast can hit two men at once, so it is capped. Null before any shot. */
export function accuracyOf(shots, hits) {
  return shots > 0 ? Math.min(1, Math.max(0, hits / shots)) : null;
}

/** m:ss, or h:mm:ss for a long one. */
export function formatRunTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const pad = (v) => String(v).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** The line under a mission's name. */
export function describeEntry(entry) {
  if (!entry) return 'Not cleared';
  const parts = [];
  if (entry.bestSeconds !== null) parts.push(formatRunTime(entry.bestSeconds));
  if (entry.bestKills !== null) parts.push(`${entry.bestKills} kills`);
  if (entry.bestAccuracy !== null) parts.push(`${Math.round(entry.bestAccuracy * 100)}% acc`);
  return parts.length ? parts.join(' / ') : 'Cleared';
}

export function createCampaignProgress(missionIds, storage = globalThis.localStorage) {
  const entries = {};
  try {
    const raw = JSON.parse(storage?.getItem(PROGRESS_STORAGE_KEY) ?? '{}');
    for (const id of missionIds) entries[id] = readEntry(raw?.[id]);
  } catch {
    // Unreadable or blocked storage: start with nothing done.
  }

  /**
   * Notes a finished mission. `full` is a run played from the first step: one picked up at a checkpoint
   * counts as done, but its short clock and head count are not a record.
   */
  function record(id, { seconds, kills, shots = 0, hits = 0, full = true } = {}) {
    if (!missionIds.includes(id)) return null;
    const old = entries[id] ?? { completions: 0, bestSeconds: null, bestKills: null, bestAccuracy: null };
    entries[id] = {
      completions: old.completions + 1,
      bestSeconds: full ? best(Math.min, old.bestSeconds, number(seconds)) : old.bestSeconds,
      bestKills: full ? best(Math.max, old.bestKills, number(kills)) : old.bestKills,
      bestAccuracy: full ? best(Math.max, old.bestAccuracy, accuracyOf(shots, hits)) : old.bestAccuracy,
    };
    try {
      storage?.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Private browsing: the record lasts for this visit.
    }
    return { ...entries[id] };
  }

  return {
    record,
    get: (id) => (entries[id] ? { ...entries[id] } : null),
    get completed() {
      return missionIds.filter((id) => entries[id]).length;
    },
    total: missionIds.length,
  };
}
