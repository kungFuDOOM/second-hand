/**
 * One voice on the air at a time. Lines wait their turn, the higher `priority` first, then in the order they were
 * said; nothing ever starts over a line that is still running. A line may `expires` seconds after it was due: a call
 * about a gate that is behind us is dropped, not said late. Only a line that `cuts` does not wait for a bark: that is
 * text without a voice, and the call would be too late after it.
 *
 * lines: id -> { speaker, text, priority?, seconds?, expires?, repeat?, cuts? }. The recording plays once a run, a second
 * time the line is text only, unless it has `repeat`. Clock is the mission's: nothing moves without tick(dt).
 */
const PAUSE = 0.15; // a breath between two lines
const MIN_SHOWN = 4; // seconds a line stays on the HUD at least

/** About how long a line takes to say. */
export const saySeconds = (line) => (line ? line.seconds ?? line.text.length / 14 + 0.8 : 0);

export function createRadioQueue({ lines, hud = null, audio = null }) {
  const spoken = new Set();
  let queue = []; // { id, line, at, until, priority, order, place }
  let clock = 0;
  let freeAt = 0;
  let order = 0;
  let onAir = null;

  function push(id, line, { delay = 0, priority = line.priority ?? 0, first = false, expires = line.expires ?? Infinity, at = null }) {
    const due = clock + Math.max(0, delay);
    order += 1;
    queue.push({ id, line, at: due, until: due + expires, priority: first ? Infinity : priority, order, place: at });
    return true;
  }

  /**
   * Queues a line of the script. `delay` seconds from now, `priority` and `expires` (seconds after it is due) instead
   * of the line's own, `first` ahead of everything that waits, `at` { x, y, z } for a voice that comes from a place.
   * False when the id is unknown, waiting already or on the air.
   */
  function say(id, options = {}) {
    const line = lines[id];
    if (!line || queue.some((q) => q.id === id) || onAir === id) return false;
    return push(id, line, options);
  }
  /** Text only, same rules, never kept waiting for long: a joke that comes late is not one. */
  function bark(text, { speaker = 'CPL OKAFOR', ...options } = {}) {
    if (!text || queue.some((q) => q.line.text === text)) return false;
    return push(null, { speaker, text, priority: 1, expires: 1.2 }, options);
  }

  const before = (a, b) => (a.priority !== b.priority ? a.priority > b.priority : a.order < b.order);

  function tick(dt) {
    clock += dt;
    if (onAir !== null && clock >= freeAt) onAir = null;
    if (queue.length === 0) return;
    let stale = false;
    for (const q of queue) if (clock > q.until) stale = true;
    if (stale) queue = queue.filter((q) => clock <= q.until);
    const busy = clock < freeAt;
    if (busy && onAir !== '') return;
    let next = null;
    for (const q of queue) if (clock >= q.at && (!busy || q.line.cuts) && (!next || before(q, next))) next = q;
    if (!next) return;
    queue.splice(queue.indexOf(next), 1);
    const { id, line } = next;
    const seconds = saySeconds(line);
    const again = id !== null && spoken.has(id) && !line.repeat;
    freeAt = clock + (again ? Math.min(4, seconds) : seconds) + PAUSE;
    onAir = id ?? '';
    hud?.radio?.(line.speaker, line.text, Math.max(MIN_SHOWN, seconds + 1));
    if (id === null || again) return;
    spoken.add(id);
    if (next.place) audio?.playVoice?.(id, { at: next.place });
    else audio?.playVoice?.(id);
  }

  return {
    say,
    bark,
    tick,
    /** Forgets what waits (a checkpoint). The line on the air is over too: the HUD wipes it on a respawn. */
    clear() {
      queue = [];
      freeAt = clock;
      onAir = null;
    },
    /** A new run: recordings may play again. */
    reset() {
      this.clear();
      spoken.clear();
    },
    /** Nobody is talking and nobody is waiting to. */
    get quiet() {
      return queue.length === 0 && clock >= freeAt;
    },
    /** Set of the ids said in this run. */
    get spoken() {
      return spoken;
    },
    /** Id on the air ('' for a bark), or null. */
    get onAir() {
      return onAir;
    },
  };
}
