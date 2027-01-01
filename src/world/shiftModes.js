/**
 * What the shift button does: 'tap' in Levels 1 to 7, or one of the modes of the later levels. The modes themselves
 * are in shiftModesLive.js, which is asked for behind the loading card of the first mission (never by the title). Until
 * it arrives this answers as 'tap' and keeps what it was asked for.
 */
import { eraLink } from './shift.js';
import { createPairs } from '../combat/pairs.js';

export const EVENTS = [
  'tetherCross', 'tetherWarn', 'tetherReturn', 'overlapStart', 'overlapEnd',
  'doorOpen', 'doorSlip', 'doorRestore', 'doorClosed', 'doorRelease', 'doorEmpty', 'deadClick',
];
export const MODES = ['tether', 'overlap', 'door', 'dead'];

export function createShiftModes({ getTimeline = () => 0, link = eraLink, load = () => import('./shiftModesLive.js') } = {}) {
  let live = null;
  let gone = false;
  let mode = 'tap';
  let options = {};
  const waiting = []; // listeners from before the modes arrived

  let loading = null;
  const start = () => (loading ??= load()
    .then(({ createLiveModes }) => {
      if (gone) return;
      live = createLiveModes({ getTimeline, link });
      for (const row of waiting) if (row.fn) row.off = live.on(row.name, row.fn);
      if (mode !== 'tap') live.setMode(mode, options);
    })
    .catch((error) => {
      loading = null; // the next one to ask tries again
      console.warn('[shift modes] failed to load', error);
    }));

  const api = {
    /** Asks for the modes and settles once they are here. Nothing needs to wait for it. */
    get ready() {
      return start();
    },
    setMode(next, nextOptions = {}) {
      mode = MODES.includes(next) ? next : 'tap';
      options = nextOptions ?? {};
      if (mode !== 'tap') start();
      live?.setMode(mode, options);
    },
    get mode() {
      return live?.mode ?? mode;
    },
    get usesHold() {
      return live?.usesHold ?? (mode !== 'tap' && mode !== 'dead');
    },
    /** Which eras a shot is traced in: the current one, or both with the current one first. */
    eras: () => live?.eras() ?? [getTimeline() === 1 ? 1 : 0],
    get isDual() {
      return live?.isDual ?? false;
    },
    get meter() {
      return live?.meter ?? { kind: mode, value: 0, state: 'idle' };
    },
    get door() {
      return live?.door ?? { open: false, heldSeconds: 0, left: 0, slipping: false, waiting: false };
    },
    /** On a respawn the mode stays and starts afresh; anywhere else it goes back to 'tap'. */
    reset() {
      live?.reset();
      if (!live && !link.player?.dead) mode = 'tap';
    },
    on(name, fn) {
      if (live) return live.on(name, fn);
      const row = { name, fn, off: null };
      waiting.push(row);
      return () => {
        row.fn = null;
        row.off?.();
      };
    },
    tick(dt, cmd) {
      live?.tick(dt, cmd);
    },
    setWarmupVisible(visible) {
      if (visible) start();
    },
    dispose() {
      gone = true;
      live?.dispose();
    },
    get options() {
      return live?.options ?? options;
    },
  };
  link.modes = api;
  if (typeof location !== 'undefined' && /[?&](test|eras)=1/.test(location.search)) window.__eras = { modes: api, link, createPairs };
  return api;
}
