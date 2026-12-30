/**
 * The Bulwark as something to fight (its walk is world/bulwark/walker.js, its body world/bulwark/model.js): six orange
 * joints and a core to hit, a cannon that answers, feet that come down, and a deck that carries whoever stands on it.
 * Also what the lance is for on the ground: the plugs of sealant over the doors.
 *
 * weapon.js knows it through `setExtraTargets(fight)`: `raycast` and `applySplash`, as with level 6's pursuit. The deck
 * is a handful of boxes in 2650's collision world that move each tick; the player and the crew are moved by exactly as
 * much, and whoever leaves keeps the deck's speed.
 */
import * as THREE from 'three';
import { splashShare } from './grenades.js';
import { ACTUATORS, CORE, DECK, DECK_SOLIDS, DECK_Y, DOORS, FOOT_R, NOW, ORIGIN_X } from '../world/bulwark/layout.js';
import { CREWS, DECK_COVER, DECK_REF, DECK_WALK } from '../world/bulwark/encounters.js';
import { createWalker } from '../world/bulwark/walker.js';
import { footfallShare } from '../fx/bulwarkAudio.js';

export const BULWARK_TUNING = Object.freeze({
  joint: 1200,
  core: 3600,
  plug: 620,
  hitRadius: 1.8, // the drum on the shoulder and the hub under it, and a little more
  gunnerDamage: 16, // to steel; twice that to a man
  cannon: Object.freeze({
    charge: 1.5, // the tone and the ring
    lock: 0.5, // the last part of it, when the ring stays where it is
    every: 6.4,
    first: 5,
    flight: 0.55,
    radius: 4.4,
    damage: 46,
    range: 74,
    lead: 0.45,
  }),
  stomp: Object.freeze({ radius: 2.7, damage: 55, shake: 0.6 }),
  jointStop: 0.08,
  coreStop: 0.15,
  rail: 2.4, // how high the edge of the deck holds, as a bound
});
const T = BULWARK_TUNING;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createBulwarkFight({
  scene, level, player, enemies = null, fx = null, audio = null, sound = null, transitFx = null, events = null, cameraRig = null, time = null,
  settings = null, getTimeline = () => NOW, getWeapon = () => null, launcher = null, lance = null, random = Math.random,
}) {
  const walker = createWalker();
  const model = level.bulwark;
  const world = level.collision.now;
  const joints = ACTUATORS.map((a) => part(`l7-joint-${a.index}`, T.joint, 'joint', a.index));
  const core = part('l7-core', T.core, 'core', 0);
  const plugs = DOORS.map((d, i) => part(`l7-plug-${d.id}`, T.plug, 'plug', i));
  const listeners = {};
  const on = (name, cb) => (listeners[name] = cb);
  const tell = (name, ...args) => listeners[name]?.(...args);

  let present = false; // it is in the level at all
  let boxes = [];
  let coreOpen = false;
  let cannonOn = false;
  let cannonWait = T.cannon.first;
  let cannonAge = -1; // into the charge, -1 while idle
  let shot = null; // in the air: { t, from, to }
  let groundTarget = null; // what it aims at instead of the player: the Jackal
  let shots = 0;
  let stomps = 0;
  let riding = false;
  let smokeIn = 0;
  const crewOffset = { x: 0, y: 0, z: 0 }; // where the crew's world is, from DECK_REF
  const covers = DECK_COVER.map((c) => ({ id: c.id, timeline: NOW, x: DECK_REF.x + c.x, y: DECK_REF.y, z: c.z }));
  const allCover = [...level.coverPoints, ...covers];
  level.coverPoints = allCover;
  const _p = new THREE.Vector3();
  const _q = new THREE.Vector3();
  const _aim = new THREE.Vector3();
  const _muzzle = new THREE.Vector3();
  const _n = new THREE.Vector3();

  /** Something with health that weapon.js can hit. */
  function part(id, max, kind, index) {
    const body = {
      id, kind, index, health: max, maxHealth: max, faction: 'asf', pos: new THREE.Vector3(0, -300, 0), // nothing to pick up where a part broke
      get alive() {
        return this.health > 0;
      },
      get active() {
        return this.alive;
      },
      hit(point, normal, damage) {
        if (!body.alive) return { hit: false };
        hurt(body, damage);
        return { hit: true, targetId: id, killed: !body.alive };
      },
      getState: () => ({ id, faction: 'asf', state: body.alive ? 'live' : 'gone', health: body.health }),
    };
    return body;
  }
  function hurt(body, amount) {
    if (!(amount > 0) || !body.alive) return false;
    body.health = Math.max(0, body.health - amount);
    if (body.kind === 'joint') model.flashJoint(body.index);
    if (body.kind === 'plug') {
      level.setBurn(DOORS[body.index].id, 1 - body.health / body.maxHealth);
      sound?.sizzle(DOORS[body.index]);
    }
    if (body.alive) return false;
    if (body.kind === 'joint') breakJoint(body.index);
    else if (body.kind === 'core') breakCore();
    else tell('plug', DOORS[body.index].id);
    return true;
  }

  // --- Where its parts are ------------------------------------------------------------------------------------------
  const jointAt = (i, out) => model.toWorld(out.set(ACTUATORS[i].x, ACTUATORS[i].y - 0.6, ACTUATORS[i].z));
  const canHit = (body) => {
    if (!body.alive) return false;
    if (body.kind === 'plug') return getWeapon() === 'lance';
    return present && walker.state !== 'fall' && walker.state !== 'down' && (body.kind === 'joint' || coreOpen);
  };
  function raySphere(origin, dir, at, r, reach) {
    _q.subVectors(at, origin);
    const along = _q.dot(dir);
    const off = _q.lengthSq() - along * along;
    if (along < 0 || off > r * r) return null;
    const d = along - Math.sqrt(r * r - off);
    return d > 0 && d < reach ? d : null;
  }
  function rayBox(origin, dir, b, reach) {
    let near = 0;
    let far = reach;
    let axis = 'y';
    for (const k of ['x', 'y', 'z']) {
      const K = k.toUpperCase();
      if (Math.abs(dir[k]) < 1e-9) {
        if (origin[k] < b[`min${K}`] || origin[k] > b[`max${K}`]) return null;
        continue;
      }
      const a = (b[`min${K}`] - origin[k]) / dir[k];
      const c = (b[`max${K}`] - origin[k]) / dir[k];
      if (Math.min(a, c) > near) {
        near = Math.min(a, c);
        axis = k;
      }
      far = Math.min(far, Math.max(a, c));
      if (near > far) return null;
    }
    _n.set(0, 0, 0)[axis] = -Math.sign(dir[axis]) || 1;
    return near;
  }
  const _box = { minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0 };
  function coreBox(pad = 0.03) {
    const { x, y, z } = walker.pos;
    return Object.assign(_box, { minX: x - CORE.half - pad, maxX: x + CORE.half + pad, minY: y + 0.2, maxY: y + CORE.h - 0.25, minZ: z - CORE.half - pad, maxZ: z + CORE.half + pad });
  }
  function plugBox(i) {
    const d = DOORS[i];
    return Object.assign(_box, { minX: d.x - d.half, maxX: d.x + d.half, minY: d.y, maxY: d.y + d.h, minZ: Math.min(d.z, d.z + d.out * 1.0), maxZ: Math.max(d.z, d.z + d.out * 1.0) });
  }

  /** Nearest part on a ray, as { distance, point, normal, enemy }, or null. */
  function raycast(origin, dir, maxDist = 200, timeline = NOW) {
    if (timeline !== NOW) return null;
    let best = null;
    let reach = maxDist;
    const take = (d, body, normal) => {
      reach = d;
      best = { distance: d, point: new THREE.Vector3(origin.x, origin.y, origin.z).addScaledVector(dir, d), normal, enemy: body, isHead: false };
    };
    for (const j of joints) {
      if (!canHit(j)) continue;
      const d = raySphere(origin, dir, jointAt(j.index, _p), T.hitRadius, reach);
      if (d === null) continue;
      take(d, j, null);
      best.normal = best.point.clone().sub(_p).normalize();
    }
    if (canHit(core)) {
      const d = rayBox(origin, dir, coreBox(), reach);
      if (d !== null) take(d, core, _n.clone());
    }
    for (const p of plugs) {
      if (!canHit(p)) continue;
      const d = rayBox(origin, dir, plugBox(p.index), reach);
      if (d !== null) take(d, p, _n.clone());
    }
    return best;
  }

  /** A shell's blast. Returns how many parts it reached. */
  function applySplash(pos, radius, amount, timeline = NOW, shell = { radius, core: 1.4, min: 0.26 }) {
    if (timeline !== NOW) return 0;
    let n = 0;
    for (const body of [...joints, core]) {
      if (!canHit(body)) continue;
      const d = body === core ? Math.max(0, _p.set(walker.pos.x, walker.pos.y + CORE.y, walker.pos.z).distanceTo(pos) - CORE.half) : Math.max(0, jointAt(body.index, _p).distanceTo(pos) - 1.4);
      const share = splashShare(d, shell);
      if (share <= 0) continue;
      n += 1;
      damage(body, Math.round(amount * 2.2 * share), 'launcher');
    }
    return n;
  }
  /** Damage that does not come through weapon.js. */
  function damage(body, amount, by = 'gunner') {
    if (!hurt(body, amount)) return false;
    events?.emit?.('kill', { target: body, targetId: body.id, isHead: false, weapon: by, timeline: NOW });
    return true;
  }

  const shotOut = { hit: false, point: new THREE.Vector3() };
  /** One round of the Jackal's roof gun: soldiers and joints. */
  function gunnerFire(origin, dir) {
    const here = getTimeline() === NOW;
    const wall = here ? world.raycast(origin, dir, 110) : null;
    let reach = wall?.distance ?? 110;
    const man = here ? enemies?.raycast?.(origin, dir, reach, NOW) : null;
    if (man) reach = man.distance;
    const steel = here ? raycast(origin, dir, reach, NOW) : null;
    const hit = steel ?? man ?? wall;
    shotOut.hit = Boolean(steel || man);
    shotOut.point.set(origin.x, origin.y, origin.z).addScaledVector(dir, hit?.distance ?? 70);
    if (steel) damage(steel.enemy, T.gunnerDamage);
    else if (man) {
      const r = man.enemy.hit(man.point, man.normal, T.gunnerDamage * 2, false, origin);
      if (r?.killed) events?.emit?.('kill', { target: man.enemy, targetId: man.enemy.id, isHead: false, weapon: 'gunner', timeline: NOW });
    }
    if (shotOut.hit) events?.emit?.('hitmarker', { isHead: false, killed: false, damage: T.gunnerDamage, targetId: (steel ?? man).enemy.id, kind: 'enemy' });
    fx?.spawnEnemyShot?.({ start: _muzzle.set(origin.x, origin.y, origin.z), hitPoint: shotOut.point, hitNormal: hit?.normal ?? null, didHit: shotOut.hit, decal: false, timeline: getTimeline() });
    return shotOut;
  }

  // --- What breaks -----------------------------------------------------------------------------------------------------
  const here = () => getTimeline() === NOW;
  const distance = (p) => Math.hypot(p.x - player.pos.x, (p.y ?? 0) - player.pos.y, p.z - player.pos.z);
  function breakJoint(i, { quiet = false } = {}) {
    joints[i].health = 0;
    walker.breakLeg(i);
    if (quiet) return;
    jointAt(i, _p);
    transitFx?.burst?.('explosion', _p, { timeline: NOW, scale: 1.35 });
    transitFx?.burst?.('debris', _p, { timeline: NOW, scale: 1.8 });
    if (here()) {
      audio?.playExplosion?.(_p, { size: 1.2 });
      sound?.jointBreak(_p);
      audio?.duckMusic?.(0.6);
      time?.hitStop?.(T.jointStop);
      cameraRig?.addShakeTrauma?.(clamp(0.7 - distance(_p) / 90, 0.3, 0.7));
    }
    tell('joint', i, aliveJoints());
  }
  function breakCore() {
    core.health = 0;
    model.setDead(true);
    _p.set(walker.pos.x, walker.pos.y + CORE.y, walker.pos.z);
    transitFx?.burst?.('explosion', _p, { timeline: NOW, scale: 1.5 });
    transitFx?.burst?.('debris', _p, { timeline: NOW, scale: 2.4 });
    if (here()) {
      audio?.playExplosion?.(_p, { size: 1.8 });
      audio?.duckMusic?.(0.75);
      time?.hitStop?.(T.coreStop);
      cameraRig?.addShakeTrauma?.(0.85);
    }
    tell('core');
  }
  const aliveJoints = () => joints.reduce((n, j) => n + (j.alive ? 1 : 0), 0);
  function openCore(open, options) {
    coreOpen = Boolean(open);
    model.openCore(open, options);
  }

  // --- The deck ------------------------------------------------------------------------------------------------------------
  function clearDeck() {
    for (const { box } of boxes) world.removeBox(box);
    boxes = [];
  }
  function buildDeck() {
    clearDeck();
    const { x, y, z } = walker.pos;
    const add = (id, x0, y0, z0, x1, y1, z1, tag, extra = {}) => boxes.push({ box: world.addBox(x + x0, y + y0, z + z0, x + x1, y + y1, z + z1, { id: `l7-deck-${id}`, tag, ...extra }), rel: [x0, y0, z0, x1, y1, z1] });
    add('floor', -DECK.halfX, -DECK.thick, -DECK.halfZ, DECK.halfX, 0, DECK.halfZ, 'floor');
    for (const d of DECK_SOLIDS) add(d.id, d.minX, 0, d.minZ, d.maxX, d.h, d.maxZ, d.h > 2 ? 'wall' : 'cover');
    for (const s of [-1, 1]) {
      add(`rail-z${s}`, -DECK.halfX, 0, s > 0 ? DECK.halfZ - 0.1 : -DECK.halfZ - 0.1, DECK.halfX, T.rail, s > 0 ? DECK.halfZ + 0.1 : -DECK.halfZ + 0.1, 'bound', { seeThrough: true });
      add(`rail-x${s}`, s > 0 ? DECK.halfX - 0.1 : -DECK.halfX - 0.1, 0, -DECK.halfZ, s > 0 ? DECK.halfX + 0.1 : -DECK.halfX + 0.1, T.rail, DECK.halfZ, 'bound', { seeThrough: true });
    }
  }
  function placeDeck() {
    const { x, y, z } = walker.pos;
    for (const { box, rel } of boxes) {
      box.minX = x + rel[0];
      box.minY = y + rel[1];
      box.minZ = z + rel[2];
      box.maxX = x + rel[3];
      box.maxY = y + rel[4];
      box.maxZ = z + rel[5];
    }
  }
  /** On it or in the air just over it, in the era it is in. */
  function overDeck(pos = player.pos, margin = 0.5) {
    return present && Math.abs(pos.x - walker.pos.x) < DECK.halfX + margin && Math.abs(pos.z - walker.pos.z) < DECK.halfZ + margin && pos.y > walker.pos.y - 1.0 && pos.y < walker.pos.y + 5;
  }
  /** The crew, their bounds and their cover follow the deck; the player too, while he is on it. */
  function carry(dx, dy, dz) {
    for (const e of enemies?.enemies ?? []) {
      if (!CREWS.includes(e.groupId)) continue;
      e.carry(dx, dy, dz);
    }
    for (const b of crewBounds) {
      b.minX += dx;
      b.maxX += dx;
      b.minZ += dz;
      b.maxZ += dz;
    }
    for (const c of covers) {
      c.x += dx;
      c.y += dy;
      c.z += dz;
    }
    crewOffset.x += dx;
    crewOffset.y += dy;
    crewOffset.z += dz;
  }
  let crewBounds = [];
  /** Puts a crew aboard where the deck is now. `bounds` are the live objects of its specs. */
  function boardCrew(groupId, specs) {
    for (const s of specs) if (!crewBounds.includes(s.bounds)) crewBounds.push(s.bounds);
    syncCrewWorld(); // new ones still are where the plan has the deck
    enemies?.activateGroup(groupId, { alertPlayer: false, resetBeforeActivate: true });
    // A reset puts them back where the plan has them: bring those to the deck, the rest is there already.
    for (const e of enemies?.enemies ?? []) if (e.groupId === groupId) e.carry(crewOffset.x, crewOffset.y, crewOffset.z);
    for (const e of enemies?.enemies ?? []) if (e.groupId === groupId) e.alertToward?.(player.pos);
  }
  function syncCrewWorld() {
    const want = { x: walker.pos.x - DECK_REF.x, y: walker.pos.y - DECK_REF.y, z: walker.pos.z - DECK_REF.z };
    for (const b of crewBounds) {
      b.minX = DECK_REF.x + want.x + DECK_WALK.minX;
      b.maxX = DECK_REF.x + want.x + DECK_WALK.maxX;
      b.minZ = DECK_REF.z + want.z + DECK_WALK.minZ;
      b.maxZ = DECK_REF.z + want.z + DECK_WALK.maxZ;
    }
    covers.forEach((c, i) => Object.assign(c, { x: walker.pos.x + DECK_COVER[i].x, y: walker.pos.y, z: walker.pos.z + DECK_COVER[i].z }));
    Object.assign(crewOffset, want);
  }

  // --- The cannon -------------------------------------------------------------------------------------------------------------
  const ringGeo = new THREE.RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(0.86, 40).rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.5, 0.16), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const discMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.14, 0.04), transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const ring = new THREE.Group();
  ring.name = 'l7-cannon-ring';
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  const discMesh = new THREE.Mesh(discGeo, discMat);
  const globGeo = new THREE.IcosahedronGeometry(0.62, 2);
  const globMat = new THREE.MeshStandardMaterial({ color: '#e4d6a8', emissive: '#c08a3a', emissiveIntensity: 0.8, roughness: 0.6 });
  const glob = new THREE.Mesh(globGeo, globMat);
  glob.name = 'l7-cannon-glob';
  ring.add(ringMesh, discMesh);
  for (const m of [ringMesh, discMesh, glob]) {
    m.layers.set(2);
    m.frustumCulled = false;
    m.userData.skipAO = true;
    m.renderOrder = 4;
  }
  ring.visible = glob.visible = false;
  scene.add(ring, glob);
  const flash = { left: 0 };

  const targetPos = () => groundTarget?.pos ?? player.pos;
  const targetVel = () => groundTarget?.vel ?? player.vel;
  const canSee = () => {
    const p = targetPos();
    return here() && !player.dead && p.y < 3 && Math.hypot(p.x - walker.pos.x, p.z - walker.pos.z) < T.cannon.range && walker.state !== 'fall' && walker.state !== 'down';
  };
  function dropCannon() {
    if (cannonAge >= 0) sound?.endCharge?.();
    cannonAge = -1;
    shot = null;
    ring.visible = glob.visible = false;
    model.setCharge(0);
    model.aimAt(null);
  }
  function updateCannon(dt) {
    const c = T.cannon;
    if (shot) {
      shot.t += dt / c.flight;
      const k = Math.min(1, shot.t);
      glob.position.lerpVectors(shot.from, shot.to, k);
      glob.position.y += Math.sin(Math.PI * k) * 3.2;
      glob.scale.setScalar(1 + 0.25 * Math.sin(k * 40));
      if (k >= 1) land();
    }
    if (!cannonOn) return;
    if (cannonAge < 0) {
      cannonWait -= dt;
      if (cannonWait > 0 || shot || !canSee()) return;
      cannonAge = 0;
      model.muzzle(_muzzle);
      sound?.cannonCharge(_muzzle, c.charge);
      tell('charge');
    }
    cannonAge += dt;
    if (cannonAge < c.charge - c.lock) {
      const p = targetPos();
      const v = targetVel();
      const lead = c.flight + c.lead;
      _aim.set(clamp(p.x + (v?.x ?? 0) * lead, ORIGIN_X + 1, ORIGIN_X + 129), Math.max(0, world.floorAt?.(p.x, p.z, p.y + 0.5, 0.3, 12) ?? 0), clamp(p.z + (v?.z ?? 0) * lead, -33, 33));
      if (!Number.isFinite(_aim.y)) _aim.y = 0;
    }
    model.aimAt(_aim);
    const k = Math.min(1, cannonAge / c.charge);
    model.setCharge(k);
    ring.visible = true;
    ring.position.copy(_aim);
    ring.position.y += 0.06;
    ringMesh.scale.setScalar(c.radius * (1.7 - 0.7 * k));
    discMesh.scale.setScalar(c.radius * k);
    ringMat.opacity = cannonAge > c.charge - c.lock && !settings?.state?.reducedFlash ? 0.55 + 0.4 * Math.sin(cannonAge * 44) : 0.8;
    if (cannonAge < c.charge) return;
    // Fire.
    cannonAge = -1;
    cannonWait = c.every * (0.85 + random() * 0.3) * (0.8 + 0.06 * (6 - aliveJoints()) + 0.2);
    model.muzzle(_muzzle);
    model.setCharge(0);
    shot = { t: 0, from: _muzzle.clone(), to: _aim.clone() };
    glob.visible = true;
    shots += 1;
    sound?.cannonFire(_muzzle);
    transitFx?.burst?.('dust', _muzzle, { timeline: NOW, scale: 1.6 });
    if (here()) {
      audio?.duckMusic?.(0.55);
      cameraRig?.addShakeTrauma?.(0.25);
    }
  }
  function land() {
    const at = shot.to;
    shot = null;
    glob.visible = ring.visible = false;
    model.aimAt(null);
    level.foam.splat(at.x, at.y, at.z);
    transitFx?.burst?.('land', at, { timeline: NOW, scale: 2.2 });
    transitFx?.burst?.('dust', at, { timeline: NOW, scale: 2 });
    if (!here()) return;
    sound?.splat(at);
    const p = targetPos();
    const d = Math.hypot(p.x - at.x, p.z - at.z);
    cameraRig?.addShakeTrauma?.(clamp(0.5 - d / 40, 0.05, 0.5));
    if (d > T.cannon.radius || Math.abs(p.y - at.y) > 2.6) return;
    const k = 1 - 0.55 * (d / T.cannon.radius);
    flash.left = 0.35;
    if (groundTarget) tell('hitJackal', T.cannon.damage * k, 'foam');
    else {
      player.applyDamage?.(T.cannon.damage * k, { sourcePos: at, sourceId: 'l7-cannon', timeline: NOW });
      cameraRig?.addShove?.(at, player, 0.7);
      tell('foamed', k);
    }
  }

  // --- Its feet ------------------------------------------------------------------------------------------------------------------
  function footDown(i) {
    const { foot } = walker.legs[i];
    if (!here()) return;
    const aboard = overDeck();
    const d = aboard ? 16 : Math.hypot(foot.x - player.pos.x, foot.z - player.pos.z);
    const share = footfallShare(d);
    sound?.footfall(foot, share);
    audio?.duckMusic?.(0.55 * share);
    cameraRig?.addShakeTrauma?.(T.stomp.shake * share * share + (aboard ? 0.03 : 0.04));
    transitFx?.burst?.('land', foot, { timeline: NOW, scale: 1.5 });
    if (d < 34) transitFx?.burst?.('dust', foot, { timeline: NOW, scale: 1.3 });
    if (aboard) return;
    const p = targetPos();
    const reach = Math.hypot(foot.x - p.x, foot.z - p.z);
    if (reach > T.stomp.radius + (groundTarget ? 1 : 0) || p.y > 2) return;
    stomps += 1;
    if (groundTarget) tell('hitJackal', T.stomp.damage, 'stomp');
    else {
      player.applyDamage?.(T.stomp.damage * (reach < FOOT_R ? 1 : 0.6), { sourcePos: foot, sourceId: 'l7-foot', timeline: NOW });
      cameraRig?.addShove?.(foot, player, 1);
    }
  }
  /** Its feet are solid while they stand: nobody walks through one. */
  function keepOutOfFeet() {
    if (!here() || player.pos.y > 2.2 || !present) return;
    for (const leg of walker.legs) {
      if (leg.foot.y > 1.6) continue;
      const dx = player.pos.x - leg.foot.x;
      const dz = player.pos.z - leg.foot.z;
      const d = Math.hypot(dx, dz);
      const r = FOOT_R + 0.35;
      if (d >= r || d < 1e-3) continue;
      player.pos.x = leg.foot.x + (dx / d) * r;
      player.pos.z = leg.foot.z + (dz / d) * r;
    }
  }

  // --- The tick ------------------------------------------------------------------------------------------------------------------
  const lifted = new Uint8Array(6);
  function tick(dt) {
    if (!(dt > 0) || !present) return;
    const aboard = overDeck() && here();
    const { x, y, z } = walker.pos;
    walker.tick(dt);
    const [dx, dy, dz] = [walker.pos.x - x, walker.pos.y - y, walker.pos.z - z];
    placeDeck();
    carry(dx, dy, dz);
    if (aboard) {
      player.pos.x += dx;
      player.pos.y += dy;
      player.pos.z += dz;
    } else if (riding && here() && player.vel) {
      // Off the edge: what the deck was doing, he goes on doing.
      player.vel.x += walker.velocity.x;
      player.vel.z += walker.velocity.z;
    }
    riding = aboard;
    if (!aboard) keepOutOfFeet();
    for (const i of walker.footfalls) footDown(i);
    for (const leg of walker.legs) {
      const up = leg.swing > 0 ? 1 : 0;
      if (up && !lifted[leg.index] && leg.alive && here()) sound?.lift(leg.hip);
      lifted[leg.index] = up;
    }
    updateCannon(dt);
    model.update(walker, dt);
    // Dead joints burn.
    smokeIn -= dt;
    if (smokeIn <= 0) {
      smokeIn = 0.22;
      const dead = joints.filter((j) => !j.alive);
      if (dead.length && here()) {
        const j = dead[Math.floor(random() * dead.length)];
        transitFx?.burst?.(random() < 0.35 ? 'sparks' : 'dust', jointAt(j.index, _p), { timeline: NOW, scale: 0.8 });
      }
    }
    flash.left = Math.max(0, flash.left - dt);
  }

  /**
   * Puts it in the level: { patrol, dead: [joint indexes], cannon, core }. `x` (local) overrides where it starts.
   * Without a patrol it is not there.
   */
  function setup({ patrol = null, dead = [], cannon = false, open = false, x = null, wreck = false } = {}) {
    dropCannon();
    riding = false;
    present = Boolean(patrol || wreck);
    model.group.visible = present;
    for (const j of joints) j.health = dead.includes(j.index) ? 0 : j.maxHealth;
    core.health = wreck ? 0 : core.maxHealth;
    walker.repair();
    model.setDead(wreck);
    openCore(open || wreck, { immediate: true });
    cannonOn = cannon;
    cannonWait = T.cannon.first;
    if (!present) {
      clearDeck();
      walker.place(ORIGIN_X + 124);
      return;
    }
    if (wreck) walker.drop();
    else {
      walker.place(ORIGIN_X + (x ?? patrol.start), { dead });
      walker.setPatrol(patrol);
    }
    buildDeck();
    syncCrewWorld();
    model.update(walker, 0);
  }

  return {
    walker,
    joints,
    core,
    plugs,
    launcher,
    lance,
    raycast,
    applySplash,
    gunnerFire,
    damage,
    on,
    setup,
    tick,
    overDeck,
    boardCrew,
    openCore,
    breakJoint: (i, options) => Boolean(joints[i]?.alive) && (breakJoint(i, options), true),
    breakCore: () => core.alive && (breakCore(), true),
    aliveJoints,
    jointAt,
    get present() {
      return present;
    },
    get coreIsOpen() {
      return coreOpen;
    },
    get riding() {
      return riding;
    },
    get charging() {
      return cannonAge >= 0;
    },
    get ringAt() {
      return cannonAge >= 0 || shot ? { x: _aim.x, y: _aim.y, z: _aim.z } : null;
    },
    /** 0 to 1: the white of a foam hit. */
    get flash() {
      return flash.left / 0.35;
    },
    stats: () => ({ shots, stomps }),
    setPatrol: (p) => walker.setPatrol(p),
    setCannon(value) {
      cannonOn = value;
      cannonWait = Math.min(cannonWait, 3);
      if (!value) dropCannon();
    },
    /** While Holt drives, the cannon and the feet are after the Jackal. */
    setGroundTarget: (car) => (groundTarget = car),
    fall() {
      dropCannon();
      cannonOn = false;
      walker.fall();
      sound?.collapse(walker.pos, 7);
    },
    /** Doors: which plugs are burnt off already. */
    setPlugs(open) {
      plugs.forEach((p, i) => {
        const gone = open.includes(DOORS[i].id);
        p.health = gone ? 0 : p.maxHealth;
        level.setBurn(DOORS[i].id, gone ? 1 : 0);
      });
    },
    setWarmupVisible(on) {
      model.group.visible = on || present;
      ring.visible = glob.visible = on;
      if (on) model.update(walker, 0);
    },
    clear() {
      dropCannon();
      setup({});
      flash.left = 0;
    },
    dispose() {
      clearDeck();
      scene.remove(ring, glob);
      for (const o of [ringGeo, discGeo, globGeo, ringMat, discMat, globMat]) o.dispose();
    },
    deckY: DECK_Y,
  };
}
