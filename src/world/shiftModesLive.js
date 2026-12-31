/**
 * What the shift button does, mission by mission: 'tap' (Levels 1 to 7, untouched), 'tether' (pulled home after
 * 4 s), 'overlap' (hold: both eras at once), 'door' (held open for minutes) and 'dead' (a click and nothing else).
 * The swap itself stays in shift.js and always runs on the tick of the press; this only adds what comes after.
 * Loaded with the first mission by shiftModes.js, which is what the rest of the game talks to.
 */
import { eraLink } from './shift.js';
import { EVENTS, MODES } from './shiftModes.js';
import { UnionCollision } from './unionCollision.js';
import { createShiftTones } from '../fx/shiftTones.js';

export const MODE_TUNING = Object.freeze({
  tetherSeconds: 4,
  tetherWarnSeconds: 1,
  tetherReach: 3, // metres searched for free floor on the way home
  holdSeconds: 0.18,
  overlapSeconds: 2.5,
  overlapRefillSeconds: 6,
  overlapMinCharge: 0.25, // seconds: with less than this a hold is only a shift
  aimCos: Math.cos((3.5 * Math.PI) / 180),
  aimRange: 70,
  doorSeconds: 240,
  slipSeconds: 1.5,
  floorSeconds: 20,
  doorSpeed: 3.1,
  doorTrauma: 0.15,
  bedMix: Object.freeze({ then: 0.16, now: 0.5 }), // both ambience beds 6 dB down
});

const EPS = 1e-6;
const T = MODE_TUNING;

export function createLiveModes({ getTimeline = () => 0, link = eraLink } = {}) {
  let mode = 'tap';
  let options = {};
  const listeners = Object.fromEntries(EVENTS.map((name) => [name, new Set()]));
  const tones = createShiftTones(() => link.audio);
  const union = new UnionCollision();
  const offs = [];
  let wired = null;

  let dual = false;
  let busy = false; // this module is changing era itself
  let sound = null; // a tether's whine or the door's falling glide
  let idle = false; // the last tick stood still: a pause, a cutscene
  let cut = false; // the hold was taken away by the browser, not by the player
  let away = false; // the window has no focus

  let tetherLeft = 0;
  let warned = false;
  const home = { x: 0, y: 0, z: 0, known: false };

  let charge = T.overlapSeconds;
  let pending = -1; // seconds since the arrival of a press that is still held, or -1
  let aimed = null;

  const door = { open: false, held: 0, left: 0, slip: 0, regrip: 0, ended: false, opening: false };

  const era = () => (getTimeline() === 1 ? 1 : 0);
  const toggles = () => link.settings?.state?.holdToKeepOpen !== false;
  const canCommit = () => Boolean(options.canCommit?.());
  const doorSeconds = () => options.seconds ?? T.doorSeconds;
  const slipSeconds = () => options.slipSeconds ?? T.slipSeconds;
  const emit = (name, payload = {}) => {
    for (const fn of [...listeners[name]]) fn({ mode, timeline: era(), ...payload });
  };
  const rumble = (strong, weak, ms) => {
    if (link.input?.activeDevice === 'touch') link.input.vibrate?.(ms);
    else link.input?.rumble?.(strong, weak, ms);
  };
  function hush() {
    sound?.stop();
    sound = null;
  }

  // --- Both eras open ---
  /** Points the player's body at `world` through the one place that sets it, the era swap. */
  function useCollision(world) {
    const worlds = link.getLevel?.()?.collision;
    if (!worlds || !link.applyTimelineSwap) return;
    const key = era() === 1 ? 'now' : 'then';
    const own = worlds[key];
    if (world) worlds[key] = world;
    try {
      link.applyTimelineSwap(era());
    } finally {
      worlds[key] = own;
    }
  }

  function openDual() {
    if (dual) return;
    dual = true;
    const { player } = link;
    const worlds = link.getLevel?.()?.collision;
    if (worlds?.then && worlds.now && player) {
      const [here, there] = era() === 1 ? [worlds.now, worlds.then] : [worlds.then, worlds.now];
      useCollision(union.open(here, there, player.pos, player.tuning.radius, player.height));
    }
    link.getEnemies?.()?.setActiveEras?.([0, 1]);
    link.audio?.setEraMix?.(T.bedMix);
    link.ghost?.setDual(true);
    tones.swell();
  }

  /** `restore`: the player's collision goes back to his own era; not needed right after a real swap. */
  function closeDual(restore = true) {
    if (!dual) return;
    dual = false;
    if (restore) useCollision(null);
    union.close();
    link.getEnemies?.()?.setActiveEras?.(null);
    link.audio?.setEraMix?.(null);
    link.ghost?.setDual(false);
  }

  /** Lets go of everything at once and without a word: death, a respawn, a new mode, a mission's own swap. */
  function drop(restore = true) {
    hush();
    prompt(false);
    pending = -1;
    aimed = null;
    if (door.open) holdBody(false);
    door.open = door.opening = false;
    door.slip = door.regrip = 0;
    closeDual(restore);
  }

  // --- Tether ---
  function tetherCrossed() {
    tetherLeft = T.tetherSeconds;
    warned = false;
    emit('tetherCross', { seconds: tetherLeft });
  }

  function goHome(reason) {
    hush();
    busy = true;
    link.shift.forceShift(1, { reach: T.tetherReach, fallbacks: home.known ? [home] : [], auto: reason === 'time' });
    busy = false;
    tetherLeft = 0;
    warned = false;
    emit('tetherReturn', { reason });
  }

  function tickTether(dt) {
    if (era() === 1) {
      const { player } = link;
      if (player?.grounded) {
        home.known = true;
        home.x = player.pos.x;
        home.y = player.pos.y;
        home.z = player.pos.z;
      }
      return;
    }
    tetherLeft -= dt;
    if (tetherLeft <= EPS) {
      goHome('time');
      return;
    }
    if (tetherLeft > T.tetherWarnSeconds + EPS) return;
    if (!warned) {
      warned = true;
      rumble(0.2, 0.5, 120);
      emit('tetherWarn', { seconds: tetherLeft });
    }
    sound ??= tones.tetherWhine(tetherLeft);
  }

  // --- Overlap ---
  /** The era of the soldier nearest the crosshair, with nothing of his own era in the way. */
  function lookForAim() {
    const enemies = link.getEnemies?.()?.enemies;
    const ray = enemies?.length && link.player && link.cameraRig?.getAimRay?.(link.player);
    if (!ray) return;
    const { origin, dir } = ray;
    const worlds = link.getLevel?.()?.collision;
    let best = T.aimCos;
    for (const e of enemies) {
      if (!e.active || e.state === 'DEAD') continue;
      const to = e.pos.clone().sub(origin);
      const chest = origin.y + dir.y * Math.hypot(to.x, to.z); // the height the crosshair has at his distance
      to.y += Math.min(1.75, Math.max(0.2, chest - e.pos.y));
      const far = to.length();
      if (far > T.aimRange || far < 0.1) continue;
      const cos = to.divideScalar(far).dot(dir);
      if (cos <= best || worlds?.[e.timeline === 1 ? 'now' : 'then']?.raycast(origin, to, far - 0.4)) continue;
      best = cos;
      aimed = e.timeline;
    }
  }

  function hasRoom(to) {
    const world = link.getLevel?.()?.collision?.[to === 1 ? 'now' : 'then'];
    const { player } = link;
    if (!world || !player) return false;
    const { radius } = player.tuning;
    const spot = world.findClearance(player.pos.x, player.pos.y, player.pos.z, radius, player.height, 0.6);
    return spot.ok && world.isSafeLanding(spot.x, spot.y, spot.z, radius, player.height).ok;
  }

  function endOverlap(reason) {
    const to = aimed;
    const swap = to !== null && to !== era() && !link.shift?.isLocked() && hasRoom(to);
    drop(!swap);
    let landed = false;
    if (swap) {
      busy = true;
      landed = link.shift.attemptShift({ targetTimeline: to, respectLockout: false, auto: true }).ok;
      busy = false;
      if (!landed) useCollision(null);
    }
    if (!landed) link.shift?.arrive({ hitStop: false });
    emit('overlapEnd', { reason, swapped: landed });
  }

  function tickOverlap(dt, held) {
    if (dual) {
      charge = Math.max(0, charge - dt);
      lookForAim();
      if (charge <= EPS) {
        charge = 0;
        endOverlap('empty');
      } else if (!held && !toggles()) endOverlap('release');
      return;
    }
    charge = Math.min(T.overlapSeconds, charge + (dt * T.overlapSeconds) / T.overlapRefillSeconds);
    if (pending < 0) return;
    if (!held) {
      pending = -1;
      return;
    }
    if (pending + EPS < T.holdSeconds) {
      pending += dt;
      if (pending + EPS < T.holdSeconds) return;
    }
    pending = -1;
    if (charge < T.overlapMinCharge) return;
    openDual();
    emit('overlapStart', { charge });
  }

  // --- The door ---
  /** Slow steps and a light tremor while he holds; both end on the tick he lets go. */
  function holdBody(on, shaking = on) {
    link.player?.setSpeedCap?.(on ? { walk: T.doorSpeed, sprint: T.doorSpeed, slide: false } : null);
    if (!shaking) shake(0);
  }
  function shake(trauma) {
    const rig = link.cameraRig;
    const now = rig?.getState?.().shakeTrauma ?? 0;
    if (trauma === 0 ? now > 0 : now < trauma) rig?.addShakeTrauma?.(trauma - now);
  }

  function openDoor() {
    door.open = true;
    door.opening = false;
    door.slip = door.regrip = 0;
    openDual();
    holdBody(true);
    emit('doorOpen', { left: door.left });
  }

  function restoreDoor() {
    hush();
    prompt(false);
    const slipped = door.slip > 0;
    door.slip = door.regrip = 0;
    if (slipped) emit('doorRestore', { left: door.left });
  }

  function endDoor(soft) {
    drop();
    door.ended = true;
    busy = true;
    if (era() === 0) link.shift?.arrive({ hitStop: false, loud: !soft, soft });
    else link.shift?.forceShift(0, { hitStop: false, auto: true, loud: !soft, soft });
    busy = false;
    emit(soft ? 'doorEmpty' : 'doorRelease', { heldSeconds: door.held });
  }

  function letGo() {
    prompt(false);
    door.regrip = 0;
    if (canCommit()) {
      endDoor(false);
      return;
    }
    door.slip = slipSeconds();
    shake(0);
    sound = tones.slip(door.slip);
    emit('doorSlip', { seconds: door.slip });
  }

  function takeUpAgain() {
    door.regrip = slipSeconds();
    shake(0);
    prompt(true);
  }

  function tickDoor(dt, held, resumed) {
    if (!door.open) return;
    if (!toggles()) {
      if (door.slip <= 0 && door.regrip <= 0 && !held) {
        if (resumed || cut) takeUpAgain();
        else letGo();
        cut = false;
        if (!door.open) return;
        dt = 0; // the grace starts on this tick, it does not lose it
      } else if (door.regrip > 0 && held) restoreDoor();
    }
    cut = false;
    if (door.regrip > 0) {
      if (away) return;
      door.regrip -= dt;
      if (door.regrip <= EPS) letGo();
      return;
    }
    if (door.slip > 0) {
      door.slip -= dt;
      if (door.slip <= EPS) {
        drop();
        link.shift?.arrive({ hitStop: false });
        emit('doorClosed', { left: door.left });
      }
      return;
    }
    door.held += dt;
    const floor = canCommit() ? 0 : Math.min(options.floorSeconds ?? T.floorSeconds, door.left);
    door.left = Math.max(floor, door.left - dt);
    shake(T.doorTrauma);
    if (door.left <= EPS) {
      door.left = 0;
      if (canCommit()) endDoor(true);
    }
  }

  // --- The dead click ---
  function deadClick() {
    tones.deadClick();
    rumble(0, 0.25, 40);
    link.dial?.twitch();
    emit('deadClick');
  }

  // --- Presses, from shift.js ---
  const driver = {
    press() {
      cut = away = false;
      if (mode === 'dead' || (mode === 'door' && door.ended)) {
        deadClick();
        return true;
      }
      if (mode === 'overlap' && dual) {
        if (toggles()) endOverlap('release');
        return true;
      }
      if (mode !== 'door') return false;
      if (door.open) {
        if (door.slip > 0 || door.regrip > 0) restoreDoor();
        else if (toggles()) letGo();
        return true;
      }
      if (era() === 0) {
        openDoor();
        return true;
      }
      door.opening = true; // the shift to THEN runs first, on this same tick
      return false;
    },
    fire() {
      if (mode !== 'tether' || era() === 1) return false;
      goHome('press');
      return true;
    },
    sound(to, meta) {
      if (mode === 'tether') {
        link.audio?.setTimelineImmediate?.(to);
        tones.tetherPass(to);
        return true;
      }
      if (meta.loud || meta.soft) tones.release(meta.soft);
      return Boolean(meta.soft);
    },
  };

  /** Listens to the shift system once there is one. */
  function wire() {
    const { shift } = link;
    if (!shift || wired === shift) return;
    wired = shift;
    offs.push(
      shift.on('shift', ({ to }) => {
        if (busy || mode === 'tap') return;
        if (dual) drop(false); // a mission swapped the eras itself
        if (mode === 'tether' && to === 0) tetherCrossed();
        if (mode === 'overlap') pending = 0;
        if (mode === 'door' && door.opening && to === 0) openDoor();
        door.opening = false;
      }),
      shift.on('deny', () => {
        door.opening = false;
      }),
      shift.on('sync', () => {
        if (busy || mode === 'tap') return;
        drop(false);
        if (mode === 'tether') {
          tetherLeft = era() === 0 ? T.tetherSeconds : 0;
          warned = false;
        }
      })
    );
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const listen = (target, name, fn) => {
      target.addEventListener(name, fn);
      offs.push(() => target.removeEventListener(name, fn));
    };
    const lost = () => {
      cut = door.open;
    };
    listen(window, 'blur', () => {
      lost();
      away = true;
    });
    listen(window, 'focus', () => {
      away = false;
    });
    listen(window, 'pointercancel', lost);
    listen(document, 'pointerlockchange', () => !document.pointerLockElement && lost());
  }

  // --- The "HOLD" prompt ---
  let label = null;
  function prompt(on) {
    if (!label) {
      const hud = on && typeof document !== 'undefined' ? document.getElementById?.('hud') : null;
      if (!hud) return;
      label = document.createElement('div');
      label.id = 'hud-hold-prompt';
      label.textContent = 'HOLD';
      label.style.cssText =
        'position:absolute;left:50%;top:62%;transform:translateX(-50%);padding:6px 18px;font:700 22px/1 system-ui,sans-serif;letter-spacing:.24em;color:#fff;background:rgba(8,10,12,.72);border-left:3px solid #f4b942;pointer-events:none;visibility:hidden';
      hud.append(label);
    }
    label.style.visibility = on ? 'visible' : 'hidden';
  }

  function fresh() {
    charge = T.overlapSeconds;
    tetherLeft = mode === 'tether' && era() === 0 ? T.tetherSeconds : 0;
    warned = idle = cut = false;
    home.known = false;
    door.held = Math.min(doorSeconds(), Math.max(0, options.startAt ?? 0));
    door.left = Math.max(doorSeconds() - door.held, canCommit() ? 0 : Math.min(doorSeconds(), options.floorSeconds ?? T.floorSeconds));
    door.ended = false;
    link.shift?.setDriver(mode === 'tap' ? null : driver);
    link.input?.setShiftHoldMode?.(api.usesHold);
    showDial();
  }

  let dialled = false;
  function showDial() {
    let dial = null;
    if (mode === 'dead' || door.ended) dial = { ring: 0, sweep: 0, dead: true };
    else if (mode === 'door') dial = { ring: door.left / doorSeconds(), sweep: door.left / doorSeconds(), dead: false, tone: door.slip > 0 ? 'red' : null };
    else if (mode === 'tether' && tetherLeft > 0) dial = { ring: tetherLeft / T.tetherSeconds, dead: false, tone: warned ? 'amber' : null };
    else if (mode === 'overlap' && (dual || charge < T.overlapSeconds)) dial = { ring: charge / T.overlapSeconds, dead: false };
    if (dial || dialled) link.dial?.set(dial);
    dialled = Boolean(dial);
  }

  const api = {
    setMode(next, nextOptions = {}) {
      wire();
      drop();
      mode = MODES.includes(next) ? next : 'tap';
      options = nextOptions ?? {};
      fresh();
    },
    get mode() {
      return mode;
    },
    get usesHold() {
      return mode === 'tether' || mode === 'overlap' || mode === 'door';
    },
    eras() {
      const current = era();
      return dual ? [current, 1 - current] : [current];
    },
    get isDual() {
      return dual;
    },
    get meter() {
      if (mode === 'tether') {
        return { kind: mode, value: tetherLeft / T.tetherSeconds, state: tetherLeft <= 0 ? 'idle' : warned ? 'warn' : 'active' };
      }
      if (mode === 'overlap') {
        const state = charge < T.overlapMinCharge ? 'empty' : !dual ? 'idle' : charge < 0.6 ? 'warn' : 'active';
        return { kind: mode, value: charge / T.overlapSeconds, state };
      }
      if (mode === 'door') {
        const state = door.left <= 0 ? 'empty' : door.slip > 0 || door.regrip > 0 ? 'warn' : door.open ? 'active' : 'idle';
        return { kind: mode, value: door.left / doorSeconds(), state };
      }
      return { kind: mode, value: 0, state: mode === 'dead' ? 'empty' : 'idle' };
    },
    get door() {
      return { open: door.open, heldSeconds: door.held, left: door.left, slipping: door.slip > 0, waiting: door.regrip > 0 };
    },
    /** A respawn (the player is still dead when it is called) keeps the mode and starts it afresh; otherwise back to 'tap'. */
    reset() {
      drop();
      if (mode === 'tether' && era() === 0) {
        busy = true;
        link.shift?.swapSilently(1);
        busy = false;
      }
      if (!link.player?.dead) {
        mode = 'tap';
        options = {};
      }
      fresh();
    },
    on(name, fn) {
      listeners[name]?.add(fn);
      return () => listeners[name]?.delete(fn);
    },
    /** After shift.tick, with the same command. */
    tick(dt, cmd) {
      if (mode === 'tap' || !cmd) return;
      if (link.player?.dead) {
        drop();
        return;
      }
      if (link.isLive && !link.isLive()) {
        idle = true;
        hush();
        return;
      }
      const resumed = idle;
      idle = false;
      const held = Boolean(cmd.shift);
      const first = Boolean(cmd.shiftPressed); // the tick of the press itself takes no time off any clock
      const step = first ? 0 : dt;
      if (mode === 'tether') tickTether(step);
      else if (mode === 'overlap') tickOverlap(step, held);
      else if (mode === 'door') tickDoor(step, held, resumed);
      showDial();
    },
    setWarmupVisible() {},
    dispose() {
      drop();
      for (const off of offs.splice(0)) off();
      link.shift?.setDriver?.(null);
      label?.remove();
      for (const set of Object.values(listeners)) set.clear();
    },
    get options() {
      return options;
    },
  };
  link.tones = tones;
  return api;
}
