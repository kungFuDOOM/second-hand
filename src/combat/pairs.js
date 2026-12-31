/**
 * Paired targets across eras. Stub: links are stored, nothing is traced yet.
 */
export function createPairs({ windowSeconds = 0.5 } = {}) {
  const links = [];
  return {
    windowSeconds,
    link(a, b, { onBreak } = {}) {
      links.push({ a, b, onBreak });
    },
    unlink(a, b) {
      for (let i = links.length - 1; i >= 0; i--) {
        const row = links[i];
        if ((row.a === a && row.b === b) || (row.a === b && row.b === a)) links.splice(i, 1);
      }
    },
    tick() {},
    reset() {
      links.length = 0;
    },
    get size() {
      return links.length;
    },
  };
}
