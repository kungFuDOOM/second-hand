// Offline enemy fairness check: expected hit rates and time to kill for a fresh player who
// stands still in the open. Uses the game's own tuning, hit chance formula and player damage
// code (src/combat/enemyAccuracy.js, src/player/player.js); only the fire cycle is replayed here,
// mirroring the ATTACK branch of tick() in src/combat/enemies.js (telegraph, burst, cooldown).
// Deterministic (seeded). Usage: node scripts/tools/enemy-fairness.mjs
import { ENEMY_FIRE_TUNING as T, enemyHitChance } from '../../src/combat/enemyAccuracy.js';
import { createPlayer, PLAYER_ARMOR_TUNING } from '../../src/player/player.js';

const DISTANCES = [10, 13, 16];
const RUNS = 4000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Expected hit rate over the first burst, averaged over the 3 to 5 round burst lengths. */
function firstBurstRate(distance) {
  const start = T.alertReactionDelay + T.telegraphDuration;
  let sum = 0;
  let lengths = 0;
  for (let n = T.burstMinShots; n <= T.burstMaxShots; n++) {
    let hits = 0;
    for (let i = 0; i < n; i++) {
      hits += enemyHitChance({ distance, sightSeconds: start + i * T.burstShotInterval });
    }
    sum += hits / n;
    lengths += 1;
  }
  return sum / lengths;
}

/** Shot times (seconds since first sight) of one soldier. */
function* shotTimes(rand) {
  let t = T.alertReactionDelay;
  for (;;) {
    t += T.telegraphDuration;
    const n = T.burstMinShots + Math.floor(rand() * (T.burstMaxShots - T.burstMinShots + 1));
    for (let i = 0; i < n; i++) {
      yield t;
      if (i < n - 1) t += T.burstShotInterval;
    }
    t += T.burstCooldownMin + (T.burstCooldownMax - T.burstCooldownMin) * rand();
  }
}

/** Seconds from the first round fired to death. */
function killTime(rand, soldiers, distance, armor) {
  const player = createPlayer();
  player.resetArmor(armor);
  const guns = Array.from({ length: soldiers }, () => {
    const gen = shotTimes(rand);
    return { gen, next: gen.next().value };
  });
  const firstShot = Math.min(...guns.map((g) => g.next));
  for (;;) {
    const gun = guns.reduce((a, b) => (b.next < a.next ? b : a));
    const t = gun.next;
    if (rand() < enemyHitChance({ distance, sightSeconds: t })) player.applyDamage(T.shotDamage);
    if (player.dead) return t - firstShot;
    gun.next = gun.gen.next().value;
  }
}

function stats(soldiers, distance, armor) {
  const rand = mulberry32(2650);
  const times = Array.from({ length: RUNS }, () => killTime(rand, soldiers, distance, armor)).sort((a, b) => a - b);
  const at = (q) => times[Math.floor(q * (RUNS - 1))].toFixed(1);
  return `median ${at(0.5)} s (fastest 5%: ${at(0.05)} s)`;
}

/** Rounds that have to land to kill a fresh player. */
function hitsToKill(armor) {
  const player = createPlayer();
  player.resetArmor(armor);
  let hits = 0;
  while (!player.dead) {
    player.applyDamage(T.shotDamage);
    hits += 1;
  }
  return hits;
}

/** Average rounds one soldier fires to kill, first sight ramp included. */
function shotsToKill(distance, armor) {
  const rand = mulberry32(2650);
  const need = hitsToKill(armor);
  let shots = 0;
  for (let run = 0; run < RUNS; run++) {
    let hits = 0;
    for (const t of shotTimes(rand)) {
      shots += 1;
      if (rand() < enemyHitChance({ distance, sightSeconds: t })) hits += 1;
      if (hits >= need) break;
    }
  }
  return shots / RUNS;
}

const pct = (v) => `${(v * 100).toFixed(1)}%`;
console.log(`round damage ${T.shotDamage}, telegraph ${T.telegraphDuration} s, player standing in the open`);
console.log('kill times run from the first round fired, including the pauses between bursts\n');
console.log(`hits to kill 100 hp: ${hitsToKill(0)} with 0 armor, ${hitsToKill(50)} with 50 armor`);
for (const d of [5, 10, 16, 25]) {
  const rate = (sightSeconds) => pct(enemyHitChance({ distance: d, sightSeconds }));
  console.log(
    `${String(d).padStart(2)} m  hit chance at first sight ${rate(0)}, full focus ${rate(T.aimFocusSeconds)}, ` +
      `shots to kill ${shotsToKill(d, 0).toFixed(1)} (0 armor) ${shotsToKill(d, 50).toFixed(1)} (50 armor)`
  );
}
console.log('');
for (const d of DISTANCES) {
  console.log(`${d} m`);
  console.log(`  first burst hit rate      ${pct(firstBurstRate(d))}`);
  console.log(`  hit rate after 3 s sight  ${pct(enemyHitChance({ distance: d, sightSeconds: 3 }))}`);
  for (const soldiers of [1, 3]) {
    for (const armor of [PLAYER_ARMOR_TUNING.startArmor, 0]) {
      console.log(`  ${soldiers} soldier${soldiers > 1 ? 's' : ' '} vs 100 hp + ${String(armor).padStart(2)} armor  ${stats(soldiers, d, armor)}`);
    }
  }
}
