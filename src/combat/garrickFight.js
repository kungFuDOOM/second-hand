/**
 * Colonel Garrick on the path. First the rules without a soldier in them (createGarrickFight), so that they can be tested
 * by the clock; then the two bodies, one in each era, that follow them (createGarrickBodies).
 *
 * Phase one: he goes over on his tether every 6 to 9 s to come from the other side, is pulled back after 4 s, and stands
 * open for a second. Phase two: the tether has burned out and he is in both eras at once, up to 3 m apart. Four plates,
 * each broken by a hit on both halves within half a second. He goes down and is never killed.
 * Any gun can finish it: every hit wears a plate at a quarter, and a plate nobody breaks cracks by itself after 40 s.
 */
export const GARRICK = Object.freeze({
  health: 900,
  crossMin: 6, crossMax: 9,
  telegraph: 0.6,
  away: 4,
  open: 1, openScale: 1.5,
  plates: 4, plateHealth: 260, through: 0.25,
  window: 0.5,
  crack: 40,
  rest: 0.6, // between one plate and the next
  apart: 3,
  aim: 0.7, every: 1.7, // the Provost-11: aimed, and slow
});
const [THEN, NOW] = [0, 1];

export function createGarrickFight({ emit = () => {}, random = Math.random, t = GARRICK } = {}) {
  let phase = 'off'; // off, one, two, down
  let hp = t.health;
  let state = 'home'; // home, telegraph, away, open
  let timer = 0;
  let clock = 0;
  let broken = 0;
  let plate = null;
  let rest = 0;
  const nextCross = () => t.crossMin + random() * (t.crossMax - t.crossMin);
  const freshPlate = () => ({ hp: t.plateHealth, age: 0, last: [-Infinity, -Infinity] });

  function down() {
    phase = 'down';
    emit('down', {});
  }
  function breakPlate(how) {
    broken += 1;
    plate = freshPlate();
    rest = t.rest;
    emit('plate', { how, left: t.plates - broken });
    if (broken >= t.plates) down();
  }
  function startTwo() {
    phase = 'two';
    state = 'both';
    hp = 0;
    plate = freshPlate();
    rest = t.rest;
    emit('overload', {});
  }
  return {
    start({ phase: from = 'one', hp: health = t.health, broken: n = 0 } = {}) {
      phase = from;
      hp = from === 'one' ? health : 0;
      broken = Math.min(t.plates - 1, n);
      state = from === 'two' ? 'both' : 'home';
      plate = freshPlate();
      timer = nextCross();
      rest = 0;
    },
    stop() {
      phase = 'off';
    },
    /** Only while the door is open. */
    tick(dt) {
      clock += dt;
      if (phase === 'two') {
        rest = Math.max(0, rest - dt);
        plate.age += dt;
        if (plate.age >= t.crack) breakPlate('crack');
        return;
      }
      if (phase !== 'one') return;
      timer -= dt;
      if (timer > 1e-9) return;
      if (state === 'home') {
        state = 'telegraph';
        timer = t.telegraph;
        emit('telegraph', { to: THEN });
      } else if (state === 'telegraph') {
        state = 'away';
        timer = t.away;
        emit('cross', { to: THEN });
      } else if (state === 'away') {
        state = 'open';
        timer = t.open;
        emit('cross', { to: NOW, pulled: true });
      } else {
        state = 'home';
        timer = nextCross();
      }
    },
    /** One hit on the body in `era`. Returns what it did to him. */
    hit(era, damage) {
      if (!(damage > 0)) return 0;
      if (phase === 'one') {
        const dealt = Math.min(hp, damage * (state === 'open' ? t.openScale : 1));
        hp -= dealt;
        if (hp <= 1e-6) startTwo();
        return dealt;
      }
      if (phase !== 'two' || rest > 0) return 0;
      plate.last[era] = clock;
      plate.hp -= damage * t.through;
      if (clock - plate.last[1 - era] <= t.window + 1e-9) breakPlate('pair');
      else if (plate.hp <= 1e-6) breakPlate('worn');
      return damage * t.through;
    },
    /** Which eras he can be seen and hit in. */
    get eras() {
      if (phase === 'two' || phase === 'down') return [THEN, NOW];
      return phase === 'one' ? [state === 'away' ? THEN : NOW] : [];
    },
    get phase() {
      return phase;
    },
    get state() {
      return state;
    },
    get hp() {
      return hp;
    },
    get broken() {
      return broken;
    },
    save: () => ({ phase: phase === 'two' ? 'two' : 'one', hp: phase === 'one' ? Math.round(hp) : 0, broken }),
  };
}

/** Would a round from `from` at Holt touch somebody of the families? People stand on the line before or a little behind him. */
export function familyInLine(from, holt, people, { aside = 0.9, past = 7 } = {}) {
  const [dx, dz] = [holt.x - from.x, holt.z - from.z];
  const d = Math.hypot(dx, dz);
  if (d < 0.5) return false;
  for (const p of people) {
    const [px, pz] = [p.x - from.x, p.z - from.z];
    const along = (px * dx + pz * dz) / d;
    if (along > 0 && along < d + past && Math.abs(px * dz - pz * dx) / d < aside) return true;
  }
  return false;
}

/** Where he stands when he comes over: on Holt's side of the path and along it, so that he never fires across the lane. */
export function flankSpot(holt, side, { minX, maxX, gap = 13 }) {
  let x = holt.x + side * gap;
  if (x < minX || x > maxX) x = holt.x - side * gap;
  return { x: Math.min(maxX, Math.max(minX, x)), y: 0, z: Math.min(-1, Math.max(-4.4, holt.z - 0.4)) };
}

/**
 * The bodies. `ids`: [the one of 2411, the one of 2650], already spawned with `role`. Without enemies.registerRole (the
 * plain soldiers) hits come in through the events and he stands as a soldier does.
 */
export function createGarrickBodies({ enemies, events = null, player, fight, role, group, ids, bounds, people = () => [] }) {
  const offs = [];
  const clocks = [0, 0];
  const aiming = [false, false];
  let side = 1;
  let up = false;
  let drag = 0;
  const bodies = () => ids.map((id) => enemies?.enemies?.find?.((e) => e.id === id) ?? null);
  const eraOf = (e) => ids.indexOf(e.id);
  const roles = Boolean(enemies?.registerRole);
  if (roles) {
    offs.push(enemies.registerRole(role, {
      base: 'asf',
      look: 'garrick',
      downed: true,
      tuning: { maxHealth: 100000, preferredRangeMin: 8, preferredRangeMax: 40 },
      onHit(e, { damage }) {
        fight.hit(eraOf(e), damage);
        return 0;
      },
      think(e, dt, world) {
        const era = eraOf(e);
        const holt = world.player.pos;
        world.face(holt.x, holt.z);
        clocks[era] += dt;
        if (aiming[era]) {
          if (world.telegraphLeft > 0) return true;
          aiming[era] = false;
          clocks[era] = 0;
          if (world.sees && !familyInLine(e.pos, holt, people())) world.fire();
          return true;
        }
        const blocked = familyInLine(e.pos, holt, people());
        // Two images take turns; one man has the whole rhythm to himself.
        const every = fight.phase === 'two' ? GARRICK.every * 1.6 : GARRICK.every;
        if (world.sees && !blocked && clocks[era] > every) {
          aiming[era] = true;
          world.raise(GARRICK.aim);
          return true;
        }
        const lane = Math.min(-1, Math.max(-4.4, holt.z - (fight.phase === 'two' && era === THEN ? 1.2 : 0)));
        const far = Math.abs(holt.x - e.pos.x);
        const x = far > 16 ? holt.x : far < 7 ? e.pos.x + Math.sign(e.pos.x - holt.x || 1) * 3 : e.pos.x;
        const still = Math.abs(lane - e.pos.z) < 0.3 && x === e.pos.x;
        world.move(Math.min(bounds.maxX, Math.max(bounds.minX, x)), lane, still ? 0 : 1.9);
        return true;
      },
    }));
  } else if (events?.on) {
    offs.push(events.on('hit', ({ targetId, damage }) => ids.includes(targetId) && up && fight.hit(ids.indexOf(targetId), damage)));
  }
  function place(e, spot) {
    e.pos.set ? e.pos.set(spot.x, spot.y, spot.z) : Object.assign(e.pos, spot);
  }
  /** Shows him in the eras the rules say, and nowhere else. */
  function sync() {
    const eras = up ? fight.eras : [];
    bodies().forEach((e, era) => {
      if (!e) return;
      const on = eras.includes(era);
      if (e.active !== on) e.setActive?.(on);
    });
  }
  return {
    /** Puts him on the path, `gap` metres from Holt. */
    enter() {
      up = true;
      drag = 0;
      clocks[0] = clocks[1] = 0;
      aiming[0] = aiming[1] = false;
      enemies?.activateGroup?.(group, { alertPlayer: true, resetBeforeActivate: true });
      const spot = flankSpot(player.pos, side, bounds);
      bodies().forEach((e, era) => e && place(e, { ...spot, x: spot.x + (era === THEN ? 1.4 : -1.4) }));
      sync();
    },
    /** Where he is going to land: the other side of Holt. */
    arrival() {
      return flankSpot(player.pos, -side, bounds);
    },
    cross(to) {
      side = to === THEN ? -side : side;
      const [a, b] = bodies();
      const e = to === THEN ? a : b;
      const spot = flankSpot(player.pos, side, bounds);
      aiming[to] = false;
      clocks[to] = 0;
      if (e) place(e, spot);
      sync();
      e?.alertToward?.(player.pos);
      return spot;
    },
    /** His tether burns out: the second image steps out of the first. */
    overload() {
      const [a, b] = bodies();
      const from = (fight.state === 'away' ? a : b) ?? b;
      sync();
      if (a && b && from) {
        const other = from === a ? b : a;
        place(other, { x: Math.min(bounds.maxX, from.pos.x + 1.8), y: 0, z: from.pos.z });
        other.alertToward?.(player.pos);
      }
    },
    down() {
      for (const e of bodies()) if (e && !e.goDown?.()) e.stagger?.(60);
      const [a] = bodies();
      a?.setActive?.(false); // he is one man again, and on his own side
      drag = 0;
    },
    /** Keeps the two images within reach of one another, and pulls a downed man back. */
    tick(dt, { dragTo = null } = {}) {
      if (!up) return;
      const [a, b] = bodies();
      if (fight.phase === 'two' && a && b) {
        const dx = a.pos.x - b.pos.x;
        const dz = a.pos.z - b.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > GARRICK.apart) {
          a.pos.x = b.pos.x + (dx / d) * GARRICK.apart;
          a.pos.z = b.pos.z + (dz / d) * GARRICK.apart;
        } else if (d < 0.8) a.pos.x = Math.min(bounds.maxX, a.pos.x + dt * 2);
      }
      if (fight.phase === 'down' && dragTo && b?.setPose) {
        drag += dt;
        if (drag < 2.5) return;
        const d = Math.hypot(dragTo.x - b.pos.x, dragTo.z - b.pos.z);
        if (d < 0.2) return;
        const k = Math.min(1, (1.3 * dt) / d);
        b.setPose(b.pos.x + (dragTo.x - b.pos.x) * k, 0, b.pos.z + (dragTo.z - b.pos.z) * k);
      }
    },
    at: () => bodies()[NOW]?.pos ?? null,
    bodies,
    leave() {
      up = false;
      enemies?.deactivateGroup?.(group);
    },
    dispose() {
      this.leave();
      for (const off of offs.splice(0)) off?.();
    },
  };
}
