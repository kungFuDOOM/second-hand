/**
 * What the other era has near the player, and how hard 2650 pushes back on hurried shifts. Logic only:
 * the outlines are drawn by bleedGhosts.js and the screen glitch by render/post.js.
 */
export const BLEED_TUNING = Object.freeze({
  probeSeconds: 0.2,
  boxRange: 5.5, // metres to the nearest face of a box
  threatRange: 14,
  maxCues: 3,
  minSize: 0.35, // pipes and trim are not worth pointing out
  soundGap: 3.2, // seconds between any two sounds
  repeatGap: 24, // seconds before the same thing sounds again
});

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const keyOf = (b) => [b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ].map((v) => Math.round(v * 10)).join(',');

/** Boxes of `a` with no twin in `b`. */
function onlyIn(a, b) {
  const twins = new Set(b.boxes.map(keyOf));
  return a.boxes.filter((box) => !twins.has(keyOf(box)) && Math.max(box.maxX - box.minX, box.maxZ - box.minZ) >= BLEED_TUNING.minSize);
}

/**
 * Finds differences between two CollisionWorlds round a point. The box lists are compared once and kept
 * until either world gains or loses a box, so a probe only walks the few that differ.
 */
export function createEraDiff() {
  let worlds = [null, null];
  let counts = [-1, -1];
  let only = [[], []];

  function sync(then, now) {
    if (worlds[0] === then && worlds[1] === now && counts[0] === then.boxes.length && counts[1] === now.boxes.length) return;
    worlds = [then, now];
    counts = [then.boxes.length, now.boxes.length];
    only = [onlyIn(then, now), onlyIn(now, then)];
  }

  const solidAt = (world, x, y, z) => world.testOverlap(x, y - 0.05, z, 0.05, 0.1);
  const standable = (world, x, y, z) => {
    const top = world.floorAt(x, z, y + 0.6, 0.2, 1.4);
    return Number.isFinite(top) && !world.testOverlap(x, top + 0.05, z, 0.3, 1.7);
  };

  /**
   * Up to maxCues of { kind, key, box, distance }, nearest first. `pos` is the player's feet and
   * `timeline` the era they are in. Kinds: 'path' (footing there, none here), 'gap' (a blocked way that
   * is open there) and 'cover'.
   */
  function probe(then, now, timeline, pos) {
    sync(then, now);
    const here = timeline === 1 ? now : then;
    const there = timeline === 1 ? then : now;
    const cues = [];
    const visit = (box, otherOnly) => {
      const nx = clamp(pos.x, box.minX, box.maxX);
      const nz = clamp(pos.z, box.minZ, box.maxZ);
      const distance = Math.hypot(nx - pos.x, nz - pos.z);
      if (distance > BLEED_TUNING.boxRange) return;
      const top = box.maxY - pos.y;
      // A point a little inside the nearest face; a box split up differently in the other era fails here.
      const ix = clamp(pos.x, box.minX + Math.min(0.4, (box.maxX - box.minX) / 2), box.maxX - Math.min(0.4, (box.maxX - box.minX) / 2));
      const iz = clamp(pos.z, box.minZ + Math.min(0.4, (box.maxZ - box.minZ) / 2), box.maxZ - Math.min(0.4, (box.maxZ - box.minZ) / 2));
      let kind = null;
      if (otherOnly) {
        if (top > -1.2 && top < 0.55 && distance > 0.2) {
          if (!solidAt(here, ix, box.maxY - 0.1, iz) && !standable(here, ix, box.maxY, iz) && standable(there, ix, box.maxY, iz)) kind = 'path';
        } else if (top >= 0.7 && top < 1.7 && box.minY < pos.y + 0.4) {
          if (!solidAt(here, ix, pos.y + 0.5, iz)) kind = 'cover';
        }
      } else if (top > 0.7 && box.minY < pos.y + 1.2) {
        const cx = Math.min(box.maxX - box.minX, 3) < 3 ? (box.minX + box.maxX) / 2 : ix;
        const cz = Math.min(box.maxZ - box.minZ, 3) < 3 ? (box.minZ + box.maxZ) / 2 : iz;
        if (standable(there, cx, pos.y, cz)) kind = 'gap';
      }
      if (kind) cues.push({ kind, key: `${kind}:${keyOf(box)}`, box, distance });
    };
    for (const box of only[1 - timeline]) visit(box, true);
    for (const box of only[timeline]) visit(box, false);
    cues.sort((a, b) => a.distance - b.distance);
    cues.length = Math.min(cues.length, BLEED_TUNING.maxCues);
    return cues;
  }

  return { probe };
}

/** The nearest live soldier of the other era in range, as a cue, or null. */
export function nearestThreat(enemies, timeline, pos) {
  let best = null;
  for (const e of enemies ?? []) {
    if (!e.active || e.timeline === timeline || e.state === 'DEAD' || Math.abs(e.pos.y - pos.y) > 3) continue;
    const distance = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
    if (distance < (best?.distance ?? BLEED_TUNING.threatRange)) best = { kind: 'threat', key: `threat:${e.id}`, distance, pos: e.pos };
  }
  return best;
}

/** Decides which cue may sound: one at a time, and nothing twice within a while. */
export function createBleedVoice() {
  let quiet = 0;
  let clock = 0;
  const heard = new Map();
  return {
    tick(dt) {
      clock += dt;
      quiet = Math.max(0, quiet - dt);
    },
    pick(cues) {
      if (quiet > 0) return null;
      const cue = cues.find((c) => clock - (heard.get(c.key) ?? -Infinity) >= BLEED_TUNING.repeatGap);
      if (!cue) return null;
      heard.set(cue.key, clock);
      quiet = BLEED_TUNING.soundGap;
      return cue;
    },
    reset() {
      heard.clear();
      quiet = 0;
    },
  };
}

export const PUSHBACK_TUNING = Object.freeze({
  window: 1.5, // seconds: a shift sooner than this after the last one counts as rapid
  step: 0.34, // heat per rapid shift
  cooling: 0.5, // heat lost per second once the window has passed
  duration: 0.6,
  thenShare: 0.4, // 2411 minds less
});

/** Heat of back-to-back shifts and the pulse each one sets off. */
export function createPushback() {
  const t = PUSHBACK_TUNING;
  let since = Infinity;
  let heat = 0;
  let peak = 0;
  let age = Infinity;
  return {
    /** Notes a shift and returns the strength of its pulse, 0 when it was not hurried. */
    shift(to) {
      heat = since < t.window ? Math.min(1, heat + t.step) : heat;
      const rapid = since < t.window;
      since = 0;
      peak = rapid ? heat * (to === 1 ? 1 : t.thenShare) : 0;
      age = 0;
      return peak;
    },
    tick(dt) {
      since += dt;
      age += dt;
      if (since > t.window) heat = Math.max(0, heat - t.cooling * dt);
    },
    /** Glitch strength now: falls smoothly to 0, in three quick beats. */
    get level() {
      if (peak <= 0 || age >= t.duration) return 0;
      const fall = (1 - age / t.duration) ** 2;
      return peak * fall * (0.62 + 0.38 * Math.cos((age / t.duration) * Math.PI * 6));
    },
    get heat() {
      return heat;
    },
    reset() {
      since = Infinity;
      heat = peak = 0;
      age = Infinity;
    },
  };
}
