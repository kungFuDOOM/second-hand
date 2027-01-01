/**
 * The held door, by the clock: open while the button is down, 1.5 s of slip, shut. Level 10 uses the game's own shift
 * modes (world/shiftModes.js). Where a build only has their plain stand-in, this does the counting, so that the level can
 * be played to its end there too. The names and events are the same.
 */
export const isLiveDoor = (shiftModes) => Boolean(shiftModes && 'waiting' in (shiftModes.door ?? {}));

export function createDoorRules({ emit = () => {}, toggles = () => false } = {}) {
  let opt = {};
  let mode = 'tap';
  const d = { open: false, heldSeconds: 0, left: 0, slipping: false, slip: 0, ended: false, was: false };
  const can = () => Boolean(opt.canCommit?.());
  function shut() {
    d.open = d.slipping = false;
    d.slip = 0;
  }
  function end(name) {
    shut();
    d.ended = true;
    emit(name, { heldSeconds: d.heldSeconds });
  }
  function letGo() {
    if (can()) return end('doorRelease');
    d.slipping = true;
    d.slip = opt.slipSeconds ?? 1.5;
    emit('doorSlip', { seconds: d.slip });
  }
  return {
    get mode() {
      return mode;
    },
    door: d,
    setMode(next, options = {}) {
      mode = next;
      opt = options;
      shut();
      d.ended = false;
      d.was = false;
      const seconds = opt.seconds ?? 240;
      d.heldSeconds = Math.min(seconds, Math.max(0, opt.startAt ?? 0));
      d.left = Math.max(seconds - d.heldSeconds, can() ? 0 : Math.min(seconds, opt.floorSeconds ?? 20));
    },
    tick(dt, cmd) {
      if (!cmd || mode === 'tap') return;
      const held = Boolean(cmd.shift);
      const pressed = Boolean(cmd.shiftPressed) || (held && !d.was);
      d.was = held;
      if (pressed && (mode === 'dead' || d.ended)) return void emit('deadClick', {});
      if (mode !== 'door' || d.ended) return;
      if (!d.open) {
        if (!pressed) return;
        d.open = true;
        emit('doorOpen', { left: d.left });
        return;
      }
      if (d.slipping) {
        if (pressed) {
          d.slipping = false;
          emit('doorRestore', { left: d.left });
          return;
        }
        d.slip -= dt;
        if (d.slip > 1e-6) return;
        shut();
        emit('doorClosed', { left: d.left });
        return;
      }
      if (toggles() ? pressed : !held) return void letGo();
      d.heldSeconds += dt;
      d.left = Math.max(can() ? 0 : Math.min(opt.floorSeconds ?? 20, d.left), d.left - dt);
      if (d.left <= 1e-6 && can()) end('doorEmpty');
    },
  };
}
