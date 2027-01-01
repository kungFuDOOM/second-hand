/**
 * The breacher: heavy plate, a short shotgun, a door ram on his back. He walks straight in and nothing makes him take
 * cover: at 7 m he stops, raises the barrel for 0.45 s, fires, and does it again every 1.3 s. And the line soldiers who
 * have heard the Colonel: with a family behind Holt they lower the rifle and move to where there is none.
 *
 * The timing is a small state machine without a soldier in it (createBreacher), so it can be tested by the clock. The
 * roles at the end hand it to enemies.registerRole, where that exists; without it he is a soldier in heavy armour.
 */
export const BREACHER = Object.freeze({
  speed: 2.6, // m/s, straight in
  stop: 7, // metres
  resume: 8.6, // he only walks on when the gap is this wide again
  raise: 0.45, // the barrel comes up: the warning
  every: 1.3, // from one shot to the next
  pellets: 6,
  reach: 16, // he does not waste a shell further off than this
  health: 220,
  stagger: 0.6, // when the line to his other half breaks
});

/** One breacher's clock. step() returns 'walk', 'raise', 'hold', 'fire', 'wait' or 'search'. */
export function createBreacher(t = BREACHER) {
  let phase = 'walk';
  let timer = 0;
  let since = t.every; // seconds since the last shot: the first one waits only for the raise
  let shots = 0;
  return {
    /** @param q.distance metres to Holt, @param q.sees whether there is a clear line */
    step(dt, { distance, sees }) {
      since += dt;
      if (phase === 'raise') {
        timer -= dt;
        if (!sees && timer > t.raise * 0.5) {
          phase = 'walk';
          return 'search';
        }
        if (timer > 1e-9) return 'hold';
        phase = 'stand';
        since = 0;
        shots += 1;
        return 'fire';
      }
      if (!sees) {
        phase = 'walk';
        return 'search';
      }
      if (distance > (phase === 'stand' ? t.resume : t.stop)) {
        phase = 'walk';
        return 'walk';
      }
      phase = 'stand';
      // The raise is part of the 1.3 s.
      if (since < t.every - t.raise - 1e-9) return 'wait';
      phase = 'raise';
      timer = t.raise;
      return 'raise';
    },
    /** A broken link, or a blow: whatever he was doing is over, and the shot is lost. */
    stagger() {
      phase = 'walk';
      timer = 0;
      since = Math.min(since, 0);
    },
    get phase() {
      return phase;
    },
    get shots() {
      return shots;
    },
  };
}

/**
 * Is somebody behind him? True when one of `people` ({ x, z }) stands beyond Holt as the soldier sees it: inside 14
 * degrees of his aim or within 1.4 m of the line, and no more than `reach` metres past Holt.
 */
export function familyBehind(soldier, holt, people, reach = 22) {
  const dx = holt.x - soldier.x;
  const dz = holt.z - soldier.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.5) return false;
  const [ux, uz] = [dx / d, dz / d];
  for (let i = 0; i < people.length; i++) {
    const px = people[i].x - soldier.x;
    const pz = people[i].z - soldier.z;
    const along = px * ux + pz * uz;
    if (along < d - 1.5 || along > d + reach) continue;
    const aside = Math.abs(px * uz - pz * ux);
    if (aside < 1.4 || aside < along * 0.25) return true;
  }
  return false;
}

/**
 * Registers both roles. `families()` lists where the people of the column are ([{ x, z }], empty when there are none).
 * Returns a function that takes them back, or null when this build of the soldiers has no roles.
 */
export function registerBreacherRoles(enemies, { breacher, line, families = () => [], onRaise = null, onFire = null, onHold = null }) {
  if (!enemies?.registerRole) return null;
  const clocks = new WeakMap();
  const clockOf = (enemy) => {
    let c = clocks.get(enemy);
    if (!c) clocks.set(enemy, (c = { brain: createBreacher(), hold: 0, side: 1 }));
    return c;
  };
  const offs = [
    enemies.registerRole(breacher, {
      base: 'armored',
      tuning: { maxHealth: BREACHER.health, preferredRangeMin: 4, preferredRangeMax: BREACHER.reach, chaseSpeed: BREACHER.speed },
      think(enemy, dt, world) {
        if (!(world.memory > 0) && !world.sees) return false; // nobody to walk at: the shipped patrol
        const { brain } = clockOf(enemy);
        const at = world.sees ? world.player.pos : world.lastKnown;
        world.face(at.x, at.z);
        const act = brain.step(dt, { distance: world.distance, sees: world.sees });
        if (act === 'walk') world.move(at.x, at.z, BREACHER.speed);
        else if (act === 'search') {
          if (Math.hypot(at.x - enemy.pos.x, at.z - enemy.pos.z) < 1) return false;
          world.move(at.x, at.z, BREACHER.speed);
        } else if (act === 'raise') {
          world.raise(BREACHER.raise);
          onRaise?.(enemy);
        } else if (act === 'fire') {
          for (let i = 0; i < BREACHER.pellets; i++) world.fire();
          onFire?.(enemy);
        }
        return true;
      },
    }),
    enemies.registerRole(line, {
      base: 'asf',
      think(enemy, dt, world) {
        if (!world.sees) return false;
        const c = clockOf(enemy);
        const holt = world.player.pos;
        c.hold = familyBehind(enemy.pos, holt, families()) ? 0.5 : Math.max(0, c.hold - dt);
        if (c.hold <= 0) return false;
        // Rifle down, and across the line of fire to look for a place from where there is nobody behind him.
        const d = Math.hypot(holt.x - enemy.pos.x, holt.z - enemy.pos.z) || 1;
        const [sx, sz] = [-(holt.z - enemy.pos.z) / d, (holt.x - enemy.pos.x) / d];
        const was = { x: enemy.pos.x, z: enemy.pos.z };
        world.move(enemy.pos.x + sx * c.side * 2, enemy.pos.z + sz * c.side * 2, 1.9);
        if (Math.hypot(enemy.pos.x - was.x, enemy.pos.z - was.z) < 0.2 * dt) c.side = -c.side;
        onHold?.(enemy);
        return true;
      },
    }),
  ];
  return () => {
    for (const off of offs) off?.();
  };
}
