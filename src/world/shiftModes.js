/**
 * Shift modes. This stub keeps the tap shift of Levels 1 to 7. Later work fills in tether,
 * Overlap, the door and the dead click, against the same interface.
 */
const EVENTS = [
  'tetherCross', 'tetherWarn', 'tetherReturn', 'overlapStart', 'overlapEnd',
  'doorOpen', 'doorSlip', 'doorRestore', 'doorClosed', 'doorRelease', 'doorEmpty', 'deadClick',
];

export function createShiftModes({ getTimeline = () => 0 } = {}) {
  let mode = 'tap';
  let options = {};
  const listeners = Object.fromEntries(EVENTS.map((name) => [name, new Set()]));

  const api = {
    setMode(next, nextOptions = {}) {
      mode = next === 'tether' || next === 'overlap' || next === 'door' || next === 'dead' ? next : 'tap';
      options = nextOptions ?? {};
    },
    get mode() {
      return mode;
    },
    get usesHold() {
      return mode === 'tether' || mode === 'overlap' || mode === 'door';
    },
    eras() {
      const current = getTimeline() === 1 ? 1 : 0;
      return [current];
    },
    get isDual() {
      return false;
    },
    get meter() {
      return { kind: mode, value: 0, state: 'idle' };
    },
    get door() {
      return { open: false, heldSeconds: 0, left: 0, slipping: false };
    },
    reset() {
      mode = 'tap';
      options = {};
    },
    on(name, fn) {
      listeners[name]?.add(fn);
      return () => listeners[name]?.delete(fn);
    },
    tick() {},
    setWarmupVisible() {},
    dispose() {
      for (const set of Object.values(listeners)) set.clear();
    },
    get options() {
      return options;
    },
  };
  return api;
}
