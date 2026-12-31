/**
 * Named actors and crowds. Stub bodies fall back to a shipped soldier variant so a level still runs.
 */
import { createCrowd } from './crowd.js';

const FALLBACK = Object.freeze({
  ines: 'watch',
  nell: 'salvage',
  sato: 'recovery',
  brandt: 'asf',
  hart: 'asf',
  rowan: 'asf',
});

export function createCast({ enemies } = {}) {
  const crowds = [];
  return {
    acquireActor(variant = 'asf') {
      const mapped = FALLBACK[variant] ?? variant;
      return enemies?.acquireActor?.(mapped) ?? enemies?.acquireActor?.('asf') ?? null;
    },
    releaseActor(actor) {
      enemies?.releaseActor?.(actor);
    },
    createCrowd(options) {
      const crowd = createCrowd(options);
      crowds.push(crowd);
      return crowd;
    },
    tick(dt) {
      for (const crowd of crowds) crowd.tick(dt);
    },
    setWarmupVisible() {},
    dispose() {
      for (const crowd of crowds) crowd.dispose();
      crowds.length = 0;
    },
  };
}

export { createCrowd };
