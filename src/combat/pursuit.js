/**
 * The ASF interceptors of level 6: a pool of three that hunts the Jackal down the spine of 2650, and one of them parked
 * as a roadblock while Holt is on foot. They belong to 2650. When Holt shifts they stay there, keep pace out of his
 * sight and come up behind him again when he returns. Gates and gaps stop them like anyone else: the ones left at one
 * are replaced from the next junction, well behind.
 *
 * One attacks at a time, always announced: a ram (0.8 s of flaring lights and horn, then the lunge) or a burst (0.6 s of
 * laser, then five rounds). A lane change in time makes the ram miss, a shift ends either.
 * `weapon.setExtraTargets(pursuit)` lets every gun hit them; `gunnerFire` is Okafor's roof gun.
 */
import * as THREE from 'three';
import { splashShare } from './grenades.js';
import { createLauncherKit } from '../viewmodel/launcherKit.js';
import { DECK_HALF, EAST, LANES, NOW, OBSTACLES, nextHazard } from '../world/transit/layout.js';

export const PURSUIT_TUNING = Object.freeze({
  pool: 3,
  health: 150,
  blockadeHealth: 380,
  length: 4.6,
  halfWidth: 1.05,
  height: 1.75,
  topSpeed: 39,
  accel: 17,
  brake: 24,
  spawnBehind: 62,
  spawnGap: 1.3, // seconds between two of a wave
  leftBehind: 75, // this far back it gives up, and another takes its place
  attackRange: 30,
  attackEvery: 3.4, // seconds between two attacks of the whole pack
  ram: Object.freeze({ tell: 0.8, lunge: 1.1, damage: 9, push: 5.5 }),
  burst: Object.freeze({ tell: 0.6, shots: 5, gap: 0.1, damage: 2, foot: 5, footEvery: 2.6 }),
  gunnerDamage: 12,
  wreckSeconds: 4,
});
const T = PURSUIT_TUNING;
const SLOTS = Object.freeze([
  Object.freeze({ dx: -9.5, z: LANES[0] * 0.8 }),
  Object.freeze({ dx: -13.5, z: LANES[2] * 0.8 }),
  Object.freeze({ dx: -18.5, z: 0 }),
]);
const EDGE = DECK_HALF - T.halfWidth - 0.25;
const OBSTACLES_NOW = OBSTACLES.filter((o) => o.timeline === NOW);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);

export function createPursuit({
  scene, settings = null, createModel, fx = null, audio = null, transitAudio = null, transitFx = null, events = null, cameraRig = null,
  getTimeline = () => NOW, random = Math.random,
}) {
  const root = new THREE.Group();
  root.name = 'pursuit';
  scene.add(root);
  const laserGeo = new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const laserMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.25, 0.15), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const laser = new THREE.Mesh(laserGeo, laserMat);
  laser.layers.set(2);
  laser.userData.skipAO = true;
  laser.visible = false;
  laser.frustumCulled = false;
  root.add(laser);
  const launcher = createLauncherKit({ scene, audio, transitFx, fx, settings, getTimeline });

  let warming = false;
  let shown = true;
  let wave = null; // { id, left, wait }
  let attackIn = T.attackEvery;
  let attacker = null;
  let attacks = 0;
  let aggression = 1;
  let hitCb = null;
  let wasHere = true;

  const list = Array.from({ length: T.pool }, (_, index) => {
    const model = createModel();
    model.group.visible = false;
    root.add(model.group);
    const v = {
      index,
      id: `l6-interceptor-${index}`,
      model,
      /** 'off' | 'chase' | 'parked' | 'wreck' */
      state: 'off',
      timeline: NOW,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: EAST,
      speed: 0,
      steer: 0,
      health: 0,
      maxHealth: T.health,
      waveId: null,
      mode: 'hold', // 'hold' | 'ramTell' | 'ram' | 'burstTell' | 'burst' | 'back'
      modeAge: 0,
      shots: 0,
      lungeZ: 0,
      hitDone: false,
      telegraph: 0,
      weave: index * 2.1,
      wreckAge: 0,
      spin: 0,
      get alive() {
        return this.state === 'chase' || this.state === 'parked';
      },
      get active() {
        return this.alive;
      },
      /** Same shape as a soldier's: weapon.js calls it for a bullet or a direct shell. */
      hit(point, normal, damage) {
        if (!v.alive) return { hit: false };
        hurt(v, damage);
        return { hit: true, targetId: v.id, killed: !v.alive };
      },
      getState: () => ({ id: v.id, faction: 'asf', state: v.state, health: v.health }),
    };
    return v;
  });
  const view = { speed: 0, steer: 0, telegraph: 0, damage: 0 };
  const _muzzle = new THREE.Vector3();
  const _aim = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  const _target = new THREE.Vector3();
  const _local = new THREE.Vector3();
  const _nrm = new THREE.Vector3();
  const _box = new THREE.Vector3();

  // --- Damage ---------------------------------------------------------------------------------------------
  function hurt(v, amount) {
    v.health = Math.max(0, v.health - amount);
    if (v.health <= 0) wreck(v);
  }

  function wreck(v) {
    if (attacker === v) endAttack();
    v.state = 'wreck';
    v.wreckAge = 0;
    v.telegraph = 0;
    v.vel.set(-Math.sin(v.yaw) * v.speed, 3.4 + random() * 1.6, -Math.cos(v.yaw) * v.speed + (random() - 0.5) * 5);
    v.spin = (random() < 0.5 ? -1 : 1) * (2.4 + random() * 1.8);
    v.model.setWreck(true);
    if (getTimeline() !== NOW) return;
    transitFx?.burst?.('explosion', v.pos, { timeline: NOW, scale: 1.3 });
    transitFx?.burst?.('debris', v.pos, { timeline: NOW, scale: 1.3 });
    audio?.playExplosion?.(v.pos, { size: 1.2 });
    cameraRig?.addShakeTrauma?.(0.3);
  }

  /** Damage that does not come through weapon.js: Okafor's gun and the splash of a shell. */
  function damage(index, amount, by = 'gunner') {
    const v = list[index];
    if (!v?.alive || !(amount > 0)) return false;
    hurt(v, amount);
    if (v.alive) return false;
    // No position: a wreck at 30 m/s leaves nothing to pick up.
    events?.emit?.('kill', { target: v, targetId: v.id, isHead: false, weapon: by, timeline: NOW });
    return true;
  }

  // --- Rays: an oriented box ---------------------------------------------------------------------------------
  function rayBox(v, origin, dir, maxDist) {
    const fx0 = -Math.sin(v.yaw);
    const fz0 = -Math.cos(v.yaw);
    const ox = origin.x - v.pos.x;
    const oz = origin.z - v.pos.z;
    // along the nose, up, and to the right
    _local.set(ox * fx0 + oz * fz0, origin.y - v.pos.y - T.height / 2 - 0.1, ox * -fz0 + oz * fx0);
    _box.set(dir.x * fx0 + dir.z * fz0, dir.y, dir.x * -fz0 + dir.z * fx0);
    let near = -Infinity;
    let far = Infinity;
    let axis = 0;
    for (let i = 0; i < 3; i++) {
      const half = i === 0 ? T.length / 2 : i === 1 ? T.height / 2 : T.halfWidth;
      const o = _local.getComponent(i);
      const d = _box.getComponent(i);
      if (Math.abs(d) < 1e-9) {
        if (Math.abs(o) > half) return null;
        continue;
      }
      const a = (-half - o) / d;
      const b = (half - o) / d;
      if (Math.min(a, b) > near) {
        near = Math.min(a, b);
        axis = i;
      }
      far = Math.min(far, Math.max(a, b));
    }
    if (near > far || far < 0 || near > maxDist) return null;
    const s = -Math.sign(_box.getComponent(axis));
    if (axis === 0) _nrm.set(fx0 * s, 0, fz0 * s);
    else if (axis === 1) _nrm.set(0, s, 0);
    else _nrm.set(-fz0 * s, 0, fx0 * s);
    return Math.max(0, near);
  }

  /** Nearest interceptor on a ray, as { distance, point, normal, enemy }, or null. */
  function raycast(origin, dir, maxDist = 200, timeline = NOW) {
    if (timeline !== NOW) return null;
    let best = null;
    let reach = maxDist;
    for (const v of list) {
      if (!v.alive) continue;
      const d = rayBox(v, origin, dir, reach);
      if (d === null) continue;
      reach = d;
      best = { distance: d, point: new THREE.Vector3(origin.x, origin.y, origin.z).addScaledVector(dir, d), normal: _nrm.clone(), enemy: v };
    }
    return best;
  }

  /** Metres from a point to the hull. */
  function hullDistance(v, p) {
    const fx0 = -Math.sin(v.yaw);
    const fz0 = -Math.cos(v.yaw);
    const ox = p.x - v.pos.x;
    const oz = p.z - v.pos.z;
    const along = Math.max(0, Math.abs(ox * fx0 + oz * fz0) - T.length / 2);
    const aside = Math.max(0, Math.abs(ox * -fz0 + oz * fx0) - T.halfWidth);
    const up = Math.max(0, p.y - v.pos.y - T.height, v.pos.y - p.y);
    return Math.hypot(along, aside, up);
  }

  /** A shell's blast. Returns how many it reached. */
  function applySplash(pos, radius, amount, timeline = NOW, shell = { radius, core: 1.4, min: 0.26 }) {
    if (timeline !== NOW) return 0;
    let n = 0;
    for (const v of list) {
      if (!v.alive) continue;
      const share = splashShare(hullDistance(v, pos), shell);
      if (share <= 0) continue;
      n += 1;
      damage(v.index, Math.round(amount * share), 'launcher');
    }
    return n;
  }

  /** One round of the roof gun. Returns { hit, index, killed, point } (shared object). */
  const shotOut = { hit: false, index: -1, killed: false, point: new THREE.Vector3() };
  function gunnerFire(origin, dir) {
    shotOut.hit = shotOut.killed = false;
    shotOut.index = -1;
    const here = getTimeline() === NOW;
    const hit = here ? raycast(origin, dir, 120, NOW) : null;
    if (hit) {
      shotOut.hit = true;
      shotOut.index = hit.enemy.index;
      shotOut.point.copy(hit.point);
      shotOut.killed = damage(hit.enemy.index, T.gunnerDamage);
      events?.emit?.('hitmarker', { isHead: false, killed: shotOut.killed, damage: T.gunnerDamage, targetId: hit.enemy.id, kind: 'enemy' });
    } else shotOut.point.set(origin.x, origin.y, origin.z).addScaledVector(dir, 70);
    fx?.spawnEnemyShot?.({ start: _muzzle.set(origin.x, origin.y, origin.z), hitPoint: shotOut.point, hitNormal: hit?.normal ?? null, didHit: Boolean(hit), decal: false, timeline: getTimeline() });
    return shotOut;
  }

  // --- Waves ---------------------------------------------------------------------------------------------------
  function arm(v, { x, z, yaw = EAST, state, health, speed, waveId }) {
    v.state = state;
    v.pos.set(x, 0, z);
    v.yaw = yaw;
    v.speed = speed;
    v.steer = 0;
    v.health = v.maxHealth = health;
    v.waveId = waveId;
    v.mode = 'hold';
    v.modeAge = 0;
    v.telegraph = 0;
    v.model.setWreck(false);
    v.model.group.rotation.set(0, yaw, 0);
    v.model.group.position.copy(v.pos);
  }

  /** `from`: x they come from; without it, well behind the Jackal. */
  function startWave({ id, count = 2, from = null }) {
    wave = { id, left: Math.min(count, T.pool), wait: 0, from };
    attackIn = T.attackEvery;
  }

  /** The pack gives up: no more of them come, and the ones here fall back out of sight. */
  function breakOff() {
    wave = null;
    if (attacker) endAttack();
    for (const v of list) if (v.state === 'chase') setMode(v, 'quit');
  }

  function parkBlockade({ x, z, yaw }) {
    const v = list.find((e) => !e.alive) ?? list[0];
    arm(v, { x, z, yaw, state: 'parked', health: T.blockadeHealth, speed: 0, waveId: 'blockade' });
    v.modeAge = -1.2; // a moment before the first burst
    return v;
  }

  /** A free stretch of 2650 to come in on, `behind` metres back, or null. */
  function entry(jackal, behind) {
    const x = jackal.pos.x - behind;
    const next = nextHazard(NOW, x, openIds);
    return next && next.hazard.minX < jackal.pos.x + 4 ? null : x;
  }
  let openIds = null;

  function updateWave(dt, jackal) {
    if (!wave || wave.left <= 0) return;
    wave.wait -= dt;
    if (wave.wait > 0) return;
    const v = list.find((e) => e.state === 'off');
    const x = wave.from ?? entry(jackal, T.spawnBehind);
    if (!v || x === null) return;
    arm(v, { x, z: SLOTS[v.index].z, state: 'chase', health: T.health, speed: Math.max(20, jackal.speed + 6), waveId: wave.id });
    wave.left -= 1;
    wave.wait = T.spawnGap;
  }

  // --- Driving --------------------------------------------------------------------------------------------------
  function clearLane(v, wantZ, ahead) {
    let z = clamp(wantZ, -EDGE, EDGE);
    for (const o of OBSTACLES_NOW) {
      if (o.maxX < v.pos.x - 3 || o.minX > v.pos.x + ahead) continue;
      const pad = T.halfWidth + 0.35;
      if (z < o.minZ - pad || z > o.maxZ + pad) continue;
      const left = o.minZ - pad;
      const right = o.maxZ + pad;
      z = right > EDGE || (left >= -EDGE && Math.abs(v.pos.z - left) < Math.abs(v.pos.z - right)) ? left : right;
    }
    return z;
  }

  function chase(v, dt, jackal, together) {
    const slot = SLOTS[v.index];
    v.weave += dt * (0.9 + v.index * 0.17);
    let tx = jackal.pos.x + (together ? slot.dx : slot.dx - 16); // out of his sight they hang back
    let tz = slot.z + Math.sin(v.weave) * 1.5;
    let pace = jackal.speed;
    let sideRate = 1.5;
    if (v.mode === 'ramTell') {
      tx = jackal.pos.x - 6.4;
      tz = clamp(jackal.pos.z + (v.pos.z > jackal.pos.z ? 1 : -1) * 2.3, -EDGE, EDGE);
      sideRate = 3;
    } else if (v.mode === 'ram') {
      tx = jackal.pos.x + 1.4;
      tz = v.lungeZ;
      pace += 6;
      sideRate = 4.2;
    } else if (v.mode === 'back') tx = jackal.pos.x + slot.dx - 5;
    else if (v.mode === 'quit') tx = -Infinity;
    let want = v.mode === 'quit' ? 0 : clamp(pace + (tx - v.pos.x) * 1.15, 0, T.topSpeed);
    const wall = nextHazard(NOW, v.pos.x, openIds);
    if (wall) want = Math.min(want, Math.sqrt(2 * 15 * Math.max(0, wall.distance - 6)));
    v.speed += clamp(want - v.speed, -T.brake * dt, T.accel * dt);
    // Never through the Jackal, and never through each other.
    const goalZ = clearLane(v, tz, 10 + v.speed * 1.2);
    let slide = clamp((goalZ - v.pos.z) * sideRate, -7, 7) * Math.min(1, v.speed / 8);
    for (const o of list) {
      if (o === v || !o.alive || Math.abs(o.pos.x - v.pos.x) > T.length + 0.6) continue;
      const gap = v.pos.z - o.pos.z;
      if (Math.abs(gap) < T.halfWidth * 2 + 0.5) slide += (gap >= 0 ? 1 : -1) * 2.4;
    }
    v.pos.z = clamp(v.pos.z + slide * dt, -EDGE, EDGE);
    v.pos.x += v.speed * dt;
    const heading = Math.atan2(slide, Math.max(8, v.speed));
    v.steer = damp(v.steer, clamp(slide / 5, -1, 1), 8, dt);
    v.yaw = damp(v.yaw, EAST - heading, 9, dt);
    if (v.mode === 'quit') {
      if (Math.abs(jackal.pos.x - v.pos.x) > 48 || v.modeAge > 9) v.state = 'off';
    } else if (jackal.pos.x - v.pos.x > T.leftBehind) {
      // Shut in behind a gate or a gap. Another one comes in at the next junction.
      const x = entry(jackal, T.spawnBehind);
      if (x !== null) {
        v.pos.set(x, 0, slot.z);
        v.speed = Math.max(20, jackal.speed + 4);
        v.yaw = EAST;
        v.mode = 'hold';
      }
    }
  }

  // --- Attacks ----------------------------------------------------------------------------------------------------
  const setMode = (v, mode) => {
    v.mode = mode;
    v.modeAge = 0;
  };
  function endAttack() {
    laser.visible = false;
    if (attacker) {
      if (attacker.state === 'chase') setMode(attacker, 'back');
      attacker.telegraph = 0;
    }
    attacker = null;
    attackIn = (T.attackEvery * (0.85 + random() * 0.4)) / Math.max(0.3, aggression);
  }

  function startAttack(jackal) {
    let pick = null;
    let best = T.attackRange;
    for (const v of list) {
      const back = jackal.pos.x - v.pos.x;
      if (v.state !== 'chase' || v.mode !== 'hold' || back < 3 || back > best) continue;
      best = back;
      pick = v;
    }
    if (!pick) return;
    attacks += 1;
    attacker = pick;
    pick.hitDone = false;
    if (attacks % 2 === 1 && jackal.speed > 8) {
      setMode(pick, 'ramTell');
      transitAudio?.horn?.(pick.pos);
      if (tellCb) tellCb('ram', pick);
    } else {
      setMode(pick, 'burstTell');
      if (tellCb) tellCb('burst', pick);
    }
  }
  let tellCb = null;

  const muzzleOf = (v, out) => out.set(v.pos.x - Math.sin(v.yaw) * 0.6, v.pos.y + 1.7, v.pos.z - Math.cos(v.yaw) * 0.6);
  function aimLaser(v, target) {
    muzzleOf(v, _muzzle);
    laser.position.copy(_muzzle);
    laser.lookAt(target);
    laser.scale.set(1, 1, Math.max(0.1, _muzzle.distanceTo(target)));
    laser.visible = true;
  }

  function fireAt(v, target, chance, amount, jackal) {
    muzzleOf(v, _muzzle);
    const on = random() < chance;
    _aim.copy(target);
    if (!on) _aim.add(_dir.set((random() - 0.5) * 2, 0.5 + random() * 0.9, (random() < 0.5 ? -1 : 1) * (1.4 + random())));
    _nrm.subVectors(_muzzle, _aim).normalize();
    fx?.spawnEnemyShot?.({ start: _muzzle, hitPoint: _aim, hitNormal: _nrm, didHit: on, decal: false, timeline: NOW });
    transitAudio?.interceptorGun?.(_muzzle);
    if (on && jackal) hitCb?.(amount, v.pos, 'burst');
    return on;
  }

  function updateAttack(dt, jackal, together) {
    if (!together) {
      if (attacker) endAttack();
      return;
    }
    if (!attacker) {
      attackIn -= dt;
      if (attackIn <= 0) startAttack(jackal);
      return;
    }
    const v = attacker;
    if (v.mode === 'ramTell') {
      v.telegraph = Math.min(1, v.modeAge / T.ram.tell);
      if (v.modeAge >= T.ram.tell) {
        v.lungeZ = clamp(jackal.pos.z + jackal.vel.z * 0.15, -EDGE, EDGE); // where the Jackal is now: move and it misses
        setMode(v, 'ram');
      }
    } else if (v.mode === 'ram') {
      const dx = jackal.pos.x - v.pos.x;
      const dz = jackal.pos.z - v.pos.z;
      if (!v.hitDone && Math.abs(dx) < T.length + 0.2 && Math.abs(dz) < T.halfWidth * 2 + 0.15) {
        v.hitDone = true;
        const side = Math.abs(dz) > 0.25 ? Math.sign(dz) : random() < 0.5 ? -1 : 1;
        jackal.kick?.(2.5, side * T.ram.push, 0.8);
        v.speed = Math.max(0, v.speed - 7);
        transitFx?.burst?.('sparks', _aim.set((v.pos.x + jackal.pos.x) / 2, 0.9, (v.pos.z + jackal.pos.z) / 2), { timeline: NOW });
        hitCb?.(T.ram.damage, v.pos, 'ram');
        endAttack();
      } else if (v.modeAge > T.ram.lunge) endAttack();
    } else if (v.mode === 'burstTell') {
      v.telegraph = 0.4;
      aimLaser(v, _aim.set(jackal.pos.x, jackal.pos.y + 1.1, jackal.pos.z));
      if (v.modeAge >= T.burst.tell) {
        laser.visible = false;
        v.shots = 0;
        setMode(v, 'burst');
      }
    } else if (v.mode === 'burst') {
      if (v.modeAge >= v.shots * T.burst.gap) {
        v.shots += 1;
        // A car that swerves is hard to hit.
        const chance = 0.72 - 0.5 * Math.min(1, Math.abs(jackal.vel.z) / 5);
        fireAt(v, _target.set(jackal.pos.x, jackal.pos.y + 1.0, jackal.pos.z), chance, T.burst.damage, jackal);
      }
      if (v.shots >= T.burst.shots) endAttack();
    } else endAttack();
  }

  /** The parked one: bursts at Holt on foot, with a clear line and the same laser before. */
  function updateParked(v, dt, player, collision, timeline) {
    if (!player || player.dead || timeline !== NOW) {
      if (v.mode !== 'hold') laser.visible = false;
      setMode(v, 'hold');
      return;
    }
    _aim.set(player.pos.x, player.pos.y + 1.15, player.pos.z);
    muzzleOf(v, _muzzle);
    _dir.subVectors(_aim, _muzzle);
    const far = _dir.length();
    _dir.divideScalar(far);
    const wall = collision?.raycast?.(_muzzle, _dir, far);
    const seen = far < 62 && !(wall && wall.distance < far - 0.5);
    if (v.mode === 'hold') {
      if (!seen) v.modeAge = Math.min(v.modeAge, T.burst.footEvery - 0.8);
      else if (v.modeAge >= T.burst.footEvery) setMode(v, 'burstTell');
    } else if (v.mode === 'burstTell') {
      v.telegraph = 0.4;
      if (seen) aimLaser(v, _aim);
      else laser.visible = false;
      if (v.modeAge >= T.burst.tell) {
        laser.visible = false;
        v.shots = 0;
        setMode(v, 'burst');
      }
    } else if (v.modeAge >= v.shots * T.burst.gap) {
      v.shots += 1;
      if (seen) {
        const run = Math.min(1, Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0) / 6);
        const chance = clamp(0.85 - far / 90 - run * 0.35, 0.1, 0.8);
        if (fireAt(v, _target.copy(_aim), chance, 0, null)) player.applyDamage?.(T.burst.foot, { sourcePos: v.pos, sourceId: v.id, timeline: NOW });
      }
      if (v.shots >= T.burst.shots) {
        setMode(v, 'hold');
        v.telegraph = 0;
      }
    }
  }

  function updateWreck(v, dt) {
    v.wreckAge += dt;
    v.vel.y -= 12 * dt;
    v.pos.addScaledVector(v.vel, dt);
    if (v.pos.y < 0 && v.pos.y > -1 && !nextGapAt(v.pos.x)) {
      v.pos.y = 0;
      if (v.vel.y < -2 && getTimeline() === NOW) transitFx?.burst?.('sparks', v.pos, { timeline: NOW });
      v.vel.y = v.vel.y < -2 ? -v.vel.y * 0.3 : 0;
      v.vel.x *= Math.exp(-2.6 * dt * 6);
      v.vel.z *= Math.exp(-2.6 * dt * 6);
      v.spin *= 0.86;
    }
    if (Math.abs(v.pos.z) > EDGE) {
      v.pos.z = Math.sign(v.pos.z) * EDGE;
      v.vel.z *= -0.35;
    }
    v.yaw += v.spin * dt * 0.7;
    const g = v.model.group;
    g.rotation.set(0, v.yaw, clamp(v.spin * Math.min(1.2, v.wreckAge) * 0.62, -2.9, 2.9));
    if (v.wreckAge > T.wreckSeconds) v.state = 'off';
  }
  const nextGapAt = (x) => {
    const h = nextHazard(NOW, x, openIds);
    return h?.kind === 'gap' && h.distance === 0;
  };

  // --- The tick ------------------------------------------------------------------------------------------------------
  const engineList = list.map((v) => ({ pos: v.pos, speed: 0, active: false }));
  const NO_ENGINES = [];

  function tick(dt, { jackal = null, driving = false, timeline = getTimeline(), player = null, collision = null, open = null } = {}) {
    openIds = open;
    const here = timeline === NOW;
    if (dt > 0) {
      if (here !== wasHere) {
        wasHere = here;
        attackIn = Math.max(attackIn, 1.1); // nobody hits him the moment he is back
        if (attacker) endAttack();
        laser.visible = false;
      }
      if (driving && jackal) updateWave(dt, jackal);
      for (const v of list) {
        v.modeAge += dt;
        if (v.state === 'chase' && jackal) {
          if (v.mode === 'back' && v.modeAge > 1.4) setMode(v, 'hold');
          chase(v, dt, jackal, here && driving);
        } else if (v.state === 'parked') updateParked(v, dt, driving ? null : player, collision, timeline);
        else if (v.state === 'wreck') updateWreck(v, dt);
      }
      if (jackal) updateAttack(dt, jackal, here && driving);
    }
    let engines = false;
    for (const v of list) {
      const g = v.model.group;
      const on = !warming ? shown && v.state !== 'off' : g.visible;
      if (g.visible !== on) g.visible = on;
      const e = engineList[v.index];
      e.speed = v.speed;
      e.active = v.state === 'chase' && here;
      engines ||= e.active;
      if (v.state === 'off') continue;
      g.position.copy(v.pos);
      if (v.state !== 'wreck') g.rotation.set(0, v.yaw, 0);
      if (dt > 0) {
        view.speed = v.speed;
        view.steer = v.steer;
        view.telegraph = v.telegraph;
        view.damage = v.state === 'wreck' ? 1 : 1 - v.health / v.maxHealth;
        v.model.update(dt, view);
      }
    }
    transitAudio?.pursuerEngines?.(engines ? engineList : NO_ENGINES);
  }

  function clear() {
    wave = null;
    attacker = null;
    attackIn = T.attackEvery;
    laser.visible = false;
    for (const v of list) {
      v.state = 'off';
      v.telegraph = 0;
      v.model.setWreck(false);
      if (!warming) v.model.group.visible = false;
    }
    launcher.clear();
  }

  return {
    list,
    launcher,
    root,
    startWave,
    parkBlockade,
    breakOff,
    tick,
    raycast,
    applySplash,
    damage,
    gunnerFire,
    clear,
    get aliveCount() {
      let n = 0;
      for (const v of list) if (v.alive) n += 1;
      return n;
    },
    /** Of the current wave still to come in. */
    get waiting() {
      return wave?.left ?? 0;
    },
    /** cb(amount, pos, 'ram' | 'burst'): the Jackal is hit. */
    onHitJackal(cb) {
      hitCb = cb;
    },
    /** cb('ram' | 'burst', interceptor): an attack is announced. */
    onTelegraph(cb) {
      tellCb = cb;
    },
    /** 1 as designed, less after a wreck or two: longer between attacks. */
    setAggression(k) {
      aggression = clamp(k, 0.3, 1.5);
    },
    setVisible(on) {
      shown = Boolean(on);
      if (!shown) for (const v of list) v.model.group.visible = false;
      if (!shown) laser.visible = false;
    },
    setQuality(tier) {
      for (const v of list) v.model.setQuality?.(tier);
    },
    /** Everything it can ever show, in front of the camera for a frame: whole, wrecked, the laser and a shell. */
    setWarmupVisible(on, camera) {
      warming = Boolean(on);
      list.forEach((v, i) => {
        const g = v.model.group;
        g.visible = warming;
        v.model.setWreck(warming ? i === 1 : v.state === 'wreck');
        g.traverse((o) => {
          if (warming) {
            o.userData.pursuitLayers = o.layers.mask;
            o.layers.enable(0);
          } else if (o.userData.pursuitLayers !== undefined) {
            o.layers.mask = o.userData.pursuitLayers;
            delete o.userData.pursuitLayers;
          }
        });
        if (warming && camera) g.position.set((i - 1) * 4, -1.5, -11).applyMatrix4(camera.matrixWorld);
      });
      laser.visible = warming;
      if (warming) laser.layers.enable(0);
      else laser.layers.set(2);
      if (warming && camera) laser.position.set(0.3, 0, -4).applyMatrix4(camera.matrixWorld);
      launcher.setWarmupVisible(on, camera);
    },
    dispose() {
      clear();
      scene.remove(root);
      for (const v of list) v.model.dispose();
      laserGeo.dispose();
      laserMat.dispose();
      launcher.dispose();
      hitCb = tellCb = null;
    },
  };
}
