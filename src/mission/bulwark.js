/**
 * Mission controller for Level 7, BULWARK (geometry in world/bulwark, the machine in combat/bulwark.js, radio script in
 * bulwarkLines.js). Same surface as mission/transit.js, the Jackal included, though here it is there to be used or left.
 *   1. The terrace: the thermal lance, and the sealant off Nell's door with it.
 *   2. The Commons: a fight round the feet of the Bulwark until two of its six joints are gone.
 *   3. 2411: up over the festival's roofs to the lantern tower, out on its gantry, and shift.
 *   4. The deck: the crew, the last joints, the core. It goes down with Holt on it and he can move the whole way.
 *   5. In front of everyone: on his feet before the guns and the cameras. Any shift press is the answer.
 */
import { getControlPrompts } from '../core/input.js';
import { createJackal } from '../vehicle/jackal.js';
import { createChaseCamera } from '../vehicle/chaseCamera.js';
import {
  CACHES, DECK, DECK_SPAWN, DOORS, DRIVE_WORLD, EAST, FALL_LIMIT, GANTRY, JACKAL_SPOT, LANCE_RACK, NOW, ORIGIN_X, PATROLS, SPAWNS, SQUARE, STAIRS, THEN, TOWER, TRIGGERS,
  bulwarkZoneFor, isBulwarkX,
} from '../world/bulwark/layout.js';
import { ALL_GROUPS, CREWS, ENEMY_SPECS, GROUPS, LINES } from '../world/bulwark/encounters.js';
import { WALKER_TUNING, deckTilt } from '../world/bulwark/walker.js';
import { SHELL_CYCLE } from '../world/bulwark/festivalClock.js';
import { createRadioQueue } from './radioQueue.js';
import { BULWARK_LINES, BULWARK_VOICE_IDS, pickBulwarkBark } from './bulwarkLines.js';

export { BULWARK_VOICE_IDS };
export const BULWARK_CHECKPOINT_KEY = 'sh-bulwark-checkpoint';

const MISSION_ID = 'bulwark';
const ARMOR_GROUP = 'l7-armor';
const INTRO_ID = 'l7_intro';
const OUTRO_ID = 'l7_outro';
const END_FADE_SECONDS = 1.8;
const CACHE_RADIUS = 1.9;
const USE_BUFFER_SECONDS = 0.2;
const DRY_SECONDS = 4;
const BOARD_REACH = 2.2;
const STOPPED = 1.6;
const BODY = Object.freeze({ radius: 0.38, height: 1.8 }); // Holt, standing

/** Pacing and damage, in seconds unless it says otherwise. */
export const BULWARK_PACING = Object.freeze({
  legsFromGround: 2, // joints that have to go before the climb
  secondLine: 26, // the next squad, at the latest
  thirdLine: 58,
  secondCrew: 24,
  fallDamage: 20, // over the edge of the deck
  hullShare: 0.3, // of what the ASF would have done to Holt, to the Jackal
  machineShare: 0.55, // of what a foot or a load of sealant would have done to him: it takes three or four to stop her
  crash: Object.freeze({ from: 9, per: 0.9, most: 16 }), // hull for a wall, by the speed of it
  repair: 15, // Okafor gets it going again
  ejectDamage: 25,
  regenDelay: 4,
  regenRate: 6,
  black: 1.5, // the dust, after the impact
  after: 2.6, // in 2411 before the scene takes over
  walk: 0.32, // how fast a man walks with every gun on him
});
const P = BULWARK_PACING;

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const BULWARK_STEPS = Object.freeze([
  step('lance', 'take the thermal lance', 'l7-terrace', 'Block 17 Terrace'),
  step('door', "burn the sealant off Nell's door", 'l7-terrace', 'Block 17 Terrace'),
  step('commons', 'go down to the Commons', 'l7-terrace', 'Block 17 Terrace'),
  step('legs', 'cripple the Bulwark', 'l7-square', 'Tier 3 Commons'),
  step('climb', 'climb the lantern tower', 'l7-climb', 'Harbourside, 2411'),
  step('board', 'shift onto the deck', 'l7-climb', 'Harbourside, 2411'),
  step('deck', 'destroy the last joints', 'l7-deck', 'Bulwark Deck'),
  step('core', 'destroy the core', 'l7-deck', 'Bulwark Deck'),
  step('ride', 'ride it down', 'l7-deck', 'Bulwark Deck'),
  step('kneel', 'answer him', 'l7-stand', 'In Front of Everyone'),
]);
const LAST = BULWARK_STEPS.length - 1;
const indexOf = (id) => BULWARK_STEPS.findIndex((s) => s.id === id);
const AT = Object.freeze(Object.fromEntries(BULWARK_STEPS.map((s, i) => [s.id, i])));
const ALIASES = Object.freeze({
  'l7-terrace': 'lance', terrace: 'lance', roof: 'lance', rack: 'lance', nell: 'door', stairs: 'commons', 'l7-square': 'legs', square: 'legs', fight: 'legs',
  'l7-climb': 'climb', tower: 'climb', gantry: 'board', 'l7-deck': 'deck', fall: 'ride', 'l7-stand': 'kneel', stand: 'kneel', end: 'kneel',
});
const DECK_START = 'deck'; // a start that has no place in the world until the Bulwark is there

/** Where each step starts when it is loaded instead of played into, and in which era. */
export const STEP_START = Object.freeze({
  lance: [SPAWNS.roof, NOW],
  door: [SPAWNS.door, NOW],
  commons: [SPAWNS.stairs, NOW],
  legs: [SPAWNS.square, NOW],
  climb: [SPAWNS.climb, NOW],
  board: [SPAWNS.gantry, THEN],
  deck: [DECK_START, NOW],
  core: [DECK_START, NOW],
  ride: [DECK_START, NOW],
  kneel: [SPAWNS.stand, NOW],
});
/** The Bulwark at the start of a loaded step. */
const FIRST_DEAD = Object.freeze([0, 3]); // which joints count as gone when nobody has shot them
const MACHINE = Object.freeze({
  lance: { patrol: PATROLS.arrive },
  door: { patrol: PATROLS.arrive },
  commons: { patrol: PATROLS.arrive },
  legs: { patrol: PATROLS.hunt, cannon: true },
  climb: { patrol: PATROLS.station, dead: FIRST_DEAD, cannon: true, x: 84 },
  board: { patrol: PATROLS.station, dead: FIRST_DEAD },
  deck: { patrol: PATROLS.deck, dead: FIRST_DEAD },
  core: { patrol: PATROLS.core, dead: [0, 1, 2, 3, 4, 5], open: true },
  ride: { patrol: PATROLS.core, dead: [0, 1, 2, 3, 4, 5], open: true },
  kneel: { wreck: true },
});

/** On entering a step: a banner, and radio lines as [id, delay]. The notice comes first, before anyone answers it. */
const CALLOUTS = Object.freeze({
  lance: { banner: ['BULWARK', 'RATION BLOCKS 15 TO 19'], radio: [['l7_notice_shelter', 0.4], ['l7_wren_bulwark', 1.5], ['l7_nell_cutter', 2]] },
  door: { banner: ['CINDER-8', 'HOLD THE BEAM ON IT'] },
  commons: { radio: [['l7_okafor_jackal', 1.2]] },
  legs: { banner: ['TIER 3 COMMONS', 'BREAK TWO OF ITS SIX JOINTS'], radio: [['l7_okafor_legs', 5]] },
  climb: { banner: ['IT IS LIMPING', 'GET ABOVE IT IN 2411'], radio: [['l7_wren_climb', 0.8]] },
  board: { banner: ['LANTERN TOWER', 'OUT ON THE GANTRY'], radio: [['l7_ines_tower', 0.6]] },
  deck: { banner: ['ON DECK', 'FOUR JOINTS LEFT'], radio: [['l7_garrick_deck', 1.6]] },
  core: { banner: ['CORE OPEN', 'BURN IT OUT'], radio: [['l7_okafor_core', 0.5]] },
  ride: { radio: [['l7_wren_ride', 0]] },
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const year = (era) => (era === THEN ? '2411' : '2650');
const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0 });

export function createBulwarkMission({
  level, player, cameraRig, weapon, enemies, pickups = null, shift, hud, lighting, post, time, audio, events, input,
  applyTimeline, getTimeline, getCollision, onComplete = null, cutscenes = null,
  fight, sound = null, transitFx = null, transitAudio = null, jackalModel = null, driveHud = null, camera = null, settings = null,
  random = Math.random,
}) {
  // Registered once, dormant until the mission runs, so nothing is built or compiled mid level.
  for (const id of ALL_GROUPS) enemies?.spawnGroup(id, ENEMY_SPECS[id] ?? [], { active: false });
  pickups?.addGroup(ARMOR_GROUP, level.armorSpecs, { active: false });
  fight.launcher?.bind?.({ lighting, camera });
  fight.lance?.bind?.({ lighting, camera });

  const { walker } = fight;
  const car = createJackal({ world: DRIVE_WORLD });
  const chase = createChaseCamera({ settings, world: DRIVE_WORLD });
  const radio = createRadioQueue({ lines: BULWARK_LINES, hud, audio });

  let active = false;
  let stepIndex = 0;
  let stepTime = 0;
  let lastCheckpoint = null;
  let lastDevice = '';
  let dipFade = 0; // black that clears by itself
  let blackHold = 0; // and black that waits
  let endFade = 0;
  let ending = false;
  let endShown = false;
  let scene = ''; // the cutscene this mission is running
  let lineUp = 0; // squads or crews that have come
  let usePrompt = '';
  let useBuffer = 0;
  let dryFor = 0;
  let driving = false;
  let carDown = 0; // seconds until a wrecked Jackal runs again
  let sinceHit = 99;
  let rideDone = false;
  let answered = -1; // seconds since the press
  let kneelLines = 0;
  let foamTaught = false;
  let falls = 0;
  let barkN = 0;
  let boomIn = 3;
  let gunWait = 1;
  let gunLeft = 0;
  let gunAimYaw = EAST;
  let gunAimPitch = 0;
  let gunnerShots = 0;
  let runOver = 0;
  const cachesUsed = {};
  const freed = new Set();
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };
  const guards = [];
  const view = { jackal: car, timeline: NOW, trams: [], open: new Set() };
  const control = { throttle: 0, steer: 0, boost: false, handbrake: false };
  const engineOut = { speed: 0, throttle: 0, boost: false, slip: 0, grounded: true };
  const hudOut = { speed: 0, topSpeed: car.tuning.topSpeed, integrity: 100, boost: 1, hazard: null, gunner: true };
  const camView = { riderYaw: 0, riderPitch: 0, timeline: NOW, open: view.open };
  const surge = { fovDeg: 5, trauma: 0.62 };
  const V = player.pos?.clone ? player.pos : null;
  const vec = () => (V ? V.clone().set(0, 0, 0) : { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
  const _muzzle = vec();
  const _dir = vec();
  const _at = vec();

  const currentStep = () => BULWARK_STEPS[stepIndex];
  const is = (id) => stepIndex === AT[id];
  const timelineNow = () => (getTimeline ? getTimeline() : NOW);
  const device = () => (input ? input.activeDevice : 'kbm');
  const hints = () => getControlPrompts(device()).hints;
  const onDeckStep = () => stepIndex >= AT.deck && stepIndex <= AT.ride;
  const setEra = (tl) => {
    if (timelineNow() !== tl) applyTimeline(tl, { renderNow: false });
  };

  function aliveIn(groupIds) {
    return (enemies?.enemies ?? []).filter((e) => e.active && e.state !== 'DEAD' && groupIds.includes(e.groupId));
  }
  const countAlive = (groupIds) => {
    let n = 0;
    for (const e of enemies?.enemies ?? []) if (e.active && e.state !== 'DEAD' && groupIds.includes(e.groupId)) n += 1;
    return n;
  };
  const bark = (kind, options) => {
    barkN += 1;
    radio.bark(pickBulwarkBark(kind, barkN), options);
  };

  // --- HUD ------------------------------------------------------------------------------------------------
  const inEra = (era, text) => (timelineNow() === era ? text : `Shift to ${year(era)}. ${text}`);
  const joints = (n) => (n === 1 ? 'One joint' : `${n} joints`);
  const upTop = () => player.pos.y > 5.5;

  function getObjectiveLine() {
    if (!active) return '';
    const left = fight.aliveJoints();
    switch (currentStep().id) {
      case 'lance':
        return inEra(NOW, 'Take the thermal lance from the rack.');
      case 'door':
        return inEra(NOW, "Burn the sealant off Nell's door.");
      case 'commons':
        return inEra(NOW, 'Go down the stairs to the Commons.');
      case 'legs': {
        const need = Math.max(1, left - (6 - P.legsFromGround));
        return driving ? `Get Okafor a clear shot at the orange joints. ${joints(need)} to go.` : inEra(NOW, `Break the orange joints. ${joints(need)} to go.`);
      }
      case 'climb':
        if (driving) return 'Leave the Jackal. The way up is in 2411.';
        if (timelineNow() === NOW) return 'Shift to 2411. Up the stairs and over the roofs.';
        return upTop() ? 'Over the roofs to the lantern tower.' : 'Up the stairs, then over the roofs.';
      case 'board':
        if (timelineNow() === NOW) return upTop() ? 'Get on its deck.' : 'Shift to 2411 and climb the lantern tower.';
        return overGantry() ? 'It is right under you. Shift.' : player.pos.y > TOWER.y - 1 ? 'Walk out on the gantry.' : 'Back up to the lantern tower.';
      case 'deck':
        return inEra(NOW, `Break the last joints, over the rail. ${left} left.`);
      case 'core':
        return inEra(NOW, 'Destroy the core.');
      case 'ride':
        return 'Hold on.';
      case 'kneel':
        return answered >= 0 ? '' : 'Shift.';
      default:
        return '';
    }
  }
  const overGantry = () => player.pos.z > TRIGGERS.gantry.minZ && player.pos.y > GANTRY.y - 0.6 && player.pos.x > GANTRY.minX - 0.4 && player.pos.x < GANTRY.maxX + 0.4;

  function getWaypoint() {
    const { x, y } = player.pos;
    const lx = x - ORIGIN_X;
    switch (currentStep().id) {
      case 'lance':
        return [LANCE_RACK.x, LANCE_RACK.z];
      case 'door':
        return [DOORS[0].x, DOORS[0].z + 1];
      case 'commons':
        return lx < 33 ? [STAIRS.minX, -24] : [STAIRS.maxX + 3, -24];
      case 'legs':
        return [walker.pos.x, walker.pos.z];
      case 'climb':
      case 'board':
        // From the bottom: the stairs, the loft, the customs house, the scaffold.
        if (y < 5.4) return lx > 43 ? [STAIRS.maxX + 0.5, -24] : [STAIRS.minX, -24];
        if (y < 7) return [ORIGIN_X + 33, -31.2];
        if (y < 10.5) return [ORIGIN_X + 50.5, -30.3];
        if (y < 14) return [ORIGIN_X + 57.6, player.pos.z < -21 ? -20.4 : -14];
        return [ORIGIN_X + 60, 1];
      case 'deck': {
        const j = nearestJoint();
        return j ? [j.x, j.z] : [walker.pos.x, walker.pos.z];
      }
      case 'core':
        return [walker.pos.x, walker.pos.z];
      default:
        return null;
    }
  }
  function nearestJoint() {
    let best = null;
    let far = Infinity;
    for (const j of fight.joints) {
      if (!j.alive) continue;
      fight.jointAt(j.index, _at);
      const d = Math.hypot(_at.x - player.pos.x, _at.z - player.pos.z);
      if (d < far) {
        far = d;
        best = { x: _at.x, y: _at.y, z: _at.z, index: j.index, d };
      }
    }
    return best;
  }

  let shownObjective = '';
  function syncHudObjective(force = true) {
    if (!hud) return;
    if (!active) {
      hud.setMissionActive(false);
      shownObjective = '';
      return;
    }
    const wp = ending ? null : getWaypoint();
    hud.setWaypoint?.(wp ? wp[0] : NaN, wp ? wp[1] : NaN);
    const line = ending ? '' : getObjectiveLine();
    if (!force && line === shownObjective) return;
    shownObjective = line;
    hud.setMissionActive(true);
    hud.setObjective(line, { kicker: currentStep().sectionTitle.toUpperCase(), visible: Boolean(line) });
    hud.setProgress?.(stepIndex / LAST, 'BULWARK');
  }
  function buzz(k) {
    if (input?.activeDevice === 'touch') input.vibrate?.(Math.round(16 + 24 * k));
    else if (input?.activeDevice === 'gamepad') input.rumble?.(0.6 * k + 0.1, 0.4 * k, 160);
  }

  // --- What the fight reports ---------------------------------------------------------------------------------
  fight.on('joint', (i, left) => {
    if (!active) return;
    buzz(1);
    level.setWatching?.(0.12 + 0.09 * (6 - left), { rate: 0.12 });
    if (is('legs')) {
      if (left <= 6 - P.legsFromGround) advanceStep();
      else bark('leg', { priority: 3, delay: 0.5, speaker: 'CPL OKAFOR' });
    } else if (is('deck')) {
      if (left === 0) advanceStep();
      else bark('leg', { priority: 3, delay: 0.4, speaker: 'CPL OKAFOR' });
    }
  });
  fight.on('core', () => {
    if (active && is('core')) advanceStep();
  });
  fight.on('plug', (id) => {
    if (!active) return;
    openDoor(id);
    if (id === 'nell' && is('door')) advanceStep();
    else {
      // Whoever was behind it has something for him.
      const added = weapon?.restock?.() ?? 0;
      player.resetHealth?.();
      audio?.playAmmoPickup?.();
      hud?.hint?.('Door cut open. The residents pass out ammunition and first aid.', 3.5);
      events?.emit('pickup', { id: `door-${id}`, kind: 'ammo', smg: added, pistol: 0, restock: true, amount: added, timeline: NOW });
    }
    bark('freed', { speaker: 'NELL PRYCE', delay: 0.4, priority: 3 });
    level.setWatching?.(0.1 + 0.05 * freed.size, { rate: 0.1 });
  });
  fight.on('charge', () => {
    if (!active) return;
    if (!radio.spoken.has('l7_okafor_foam') || (driving && random() < 0.4)) radio.say('l7_okafor_foam');
    else if (random() < 0.45) bark('foam', { priority: 3, speaker: 'CPL OKAFOR' });
    if (!foamTaught) {
      foamTaught = true;
      hud?.hint?.('The red ring is where the sealant lands. Get out of it, or shift.', 4);
    }
  });
  fight.on('foamed', (k) => {
    buzz(k);
    audio?.duckMusic?.(0.4);
  });
  fight.on('hitJackal', (amount, why) => {
    if (!active || !driving) return;
    transitAudio?.crash?.(0.8);
    cameraRig?.addShakeTrauma?.(0.45);
    buzz(0.9);
    if (why === 'foam') {
      car.vel.x *= 0.35;
      car.vel.z *= 0.35;
    }
    hurtCar(amount * P.machineShare);
  });

  function openDoor(id, { immediate = false } = {}) {
    freed.add(id);
    level.setDoorOpen(id, true, { immediate });
    if (immediate) return;
    const d = DOORS.find((q) => q.id === id);
    audio?.playInterlock?.({ x: d.x, y: d.y + 1.5, z: d.z });
    transitFx?.burst?.('dust', { x: d.x, y: d.y + 0.5, z: d.z + d.out }, { timeline: NOW, scale: 1.6 });
    cameraRig?.addShakeTrauma?.(0.12);
  }

  // --- The Jackal ---------------------------------------------------------------------------------------------
  function setDriving(on, { cut = false } = {}) {
    driving = on;
    chase.setActive(on, { cut });
    shift?.setVehicleSolver?.(on ? ({ to }) => car.tryShift(to, view) : null);
    shift?.setSurge?.(on ? surgeNow : null);
    input?.setDriving?.(on);
    jackalModel?.setDriver?.(on);
    jackalModel?.setHeadlights?.(on ? 1 : 0.6);
    driveHud?.setVisible?.(on);
    fight.setGroundTarget(on ? car : null);
    if (on) transitAudio?.startEngine?.();
    else transitAudio?.stopEngine?.();
  }
  function surgeNow() {
    const k = clamp(Math.abs(car.speed) / car.tuning.topSpeed, 0, 1);
    surge.fovDeg = 5 + 4 * k;
    surge.trauma = 0.5 + 0.2 * k;
    return surge;
  }
  function seatPlayer(dt) {
    player.pos.set?.(car.pos.x, car.pos.y, car.pos.z) ?? Object.assign(player.pos, car.pos);
    player.vel?.set?.(car.vel.x, car.vel.y, car.vel.z);
    chase.follow(car, dt);
    player.setLook?.(chase.yaw, chase.pitch);
  }
  function resetCar(sp = JACKAL_SPOT) {
    car.reset({ ...sp, speed: 0 }, { timeline: NOW });
    carDown = 0;
    sinceHit = 99;
    gunWait = 1;
    gunLeft = 0;
    gunAimYaw = EAST;
    gunAimPitch = 0;
  }
  function board() {
    setUsePrompt('', false);
    transitAudio?.boardClunk?.();
    player.resetHealth?.();
    player.teleport(car.pos.x, car.pos.y, car.pos.z, car.yaw, 0, null);
    car.timeline = timelineNow();
    chase.snap(car);
    setDriving(true);
    buzz(0.3);
    hud?.hint?.(`Okafor has the gun. Drive round it, he shoots at what you look at. ${hints().use} to get out.`, 6);
  }
  /** A place to stand by the Jackal: in the square, on the ground, in nothing. Beside it, else further and further out. */
  function exitSpot() {
    const world = getCollision?.() ?? null;
    const { radius, height } = BODY;
    const free = (x, z) =>
      x > SQUARE.minX + radius && x < SQUARE.maxX - radius && z > SQUARE.minZ + radius && z < SQUARE.maxZ - radius &&
      (world?.isSafeLanding(x, 0, z, radius, height, { maxFloorDrop: 0.5 }).ok ?? true);
    const { x: cx, z: cz } = car.pos;
    const [sin, cos] = [Math.sin(car.yaw), Math.cos(car.yaw)];
    for (const [side, along] of [[2.1, 0], [-2.1, 0], [0, 3.6], [0, -3.6], [3.4, 0], [-3.4, 0]]) {
      const [x, z] = [cx + cos * side - sin * along, cz - sin * side - cos * along];
      if (free(x, z)) return { x, z };
    }
    // From just outside its own box, far enough to come out of the corner block west of the terrace.
    for (let r = 3.2; r < 18; r += 0.8) {
      for (let i = 0; i < 16; i++) {
        const [x, z] = [cx + Math.cos((i * Math.PI) / 8) * r, cz + Math.sin((i * Math.PI) / 8) * r];
        if (free(x, z)) return { x, z };
      }
    }
    return SPAWNS.square;
  }
  function getOut({ thrown = false } = {}) {
    setUsePrompt('', false);
    transitAudio?.boardClunk?.();
    car.vel.x = car.vel.z = 0;
    car.speed = 0;
    setDriving(false);
    const spot = exitSpot();
    player.teleport(spot.x, 0, spot.z, player.yaw, 0, getCollision?.() ?? null);
    cameraRig?.snap?.(player);
    if (thrown) player.applyDamage?.(P.ejectDamage, { sourcePos: car.pos, sourceId: 'l7-jackal', timeline: timelineNow() });
  }
  function hurtCar(amount) {
    if (carDown > 0 || !(amount > 0) || ending) return;
    sinceHit = 0;
    const before = car.integrity;
    car.damage(amount);
    if (before > 40 && car.integrity <= 40) bark('hull', { priority: 3, speaker: 'CPL OKAFOR' });
    if (car.integrity > 0) return;
    carDown = P.repair;
    transitFx?.burst?.('explosion', car.pos, { timeline: timelineNow() });
    transitAudio?.crash?.(1);
    audio?.playExplosion?.(car.pos, { size: 0.9 });
    cameraRig?.addShakeTrauma?.(0.7);
    buzz(1);
    if (driving) getOut({ thrown: true });
    radio.bark('She is dead. Give me a minute with her, Sarge.', { speaker: 'CPL OKAFOR', delay: 0.5, priority: 3 });
  }
  function carFeedback(dt, tl) {
    if (car.landed) {
      const k = clamp(car.landSpeed / 9, 0, 1);
      transitAudio?.land?.(Math.max(0.2, k), false);
      cameraRig?.addShakeTrauma?.(0.1 + 0.4 * k);
    }
    if (car.hitWall > 0) {
      const k = clamp(car.hitWall / 20, 0.1, 1);
      transitAudio?.crash?.(k);
      transitFx?.burst?.('sparks', _at.set(car.pos.x - Math.sin(car.yaw) * 2.2, 0.8, car.pos.z - Math.cos(car.yaw) * 2.2), { timeline: tl, scale: 0.5 + k });
      cameraRig?.addShakeTrauma?.(0.15 + 0.5 * k);
      buzz(k);
      hurtCar(Math.min(P.crash.most, (car.hitWall - P.crash.from) * P.crash.per));
    }
    sinceHit += dt;
    if (sinceHit > P.regenDelay && carDown <= 0 && car.integrity < 100) car.integrity = Math.min(100, car.integrity + P.regenRate * dt);
  }
  /** Anybody in front of it at speed. */
  function runDown(tl) {
    if (Math.abs(car.speed) < 6) return;
    const [fx, fz] = [-Math.sin(car.yaw), -Math.cos(car.yaw)];
    for (const e of enemies?.enemies ?? []) {
      if (!e.active || e.state === 'DEAD' || e.timeline !== tl) continue;
      const dx = e.pos.x - car.pos.x;
      const dz = e.pos.z - car.pos.z;
      if (Math.abs(dx * fx + dz * fz) > 2.8 || Math.abs(dx * -fz + dz * fx) > 1.5 || Math.abs(e.pos.y - car.pos.y) > 1.5) continue;
      _at.set(e.pos.x, 1, e.pos.z);
      const r = e.hit(_at, _dir.set(-fx, 0, -fz), 400, false, car.pos);
      if (!r?.killed) continue;
      runOver += 1;
      transitAudio?.bump?.(1);
      cameraRig?.addShakeTrauma?.(0.2);
      events?.emit('kill', { target: e, targetId: e.id, isHead: false, weapon: 'jackal', timeline: tl, position: { x: e.pos.x, y: e.pos.y, z: e.pos.z } });
      bark('over', { priority: 2, delay: 0.2, speaker: 'CPL OKAFOR' });
    }
  }
  /** Okafor. Parked he keeps the ones near Holt busy; at the wheel he takes what the camera looks at, joints too. */
  function updateGunner(dt, cmd, tl) {
    const held = driving && Boolean(cmd?.fire);
    gunWait -= dt;
    let target = null;
    if (!jackalModel?.muzzleWorld?.(_muzzle)) _muzzle.set(car.pos.x, car.pos.y + 2.4, car.pos.z);
    if (tl === NOW && carDown <= 0) {
      const reach = driving ? 60 : 34;
      let score = Infinity;
      const look = driving ? chase.yaw : gunAimYaw;
      const offer = (x, y, z, bias) => {
        const d = Math.hypot(x - _muzzle.x, y - _muzzle.y, z - _muzzle.z);
        if (d > reach) return;
        const yaw = Math.atan2(-(x - _muzzle.x), -(z - _muzzle.z));
        const off = Math.abs(Math.atan2(Math.sin(yaw - look), Math.cos(yaw - look)));
        const s = d + (driving ? off * 34 : 0) + bias;
        if (s < score) {
          score = s;
          target = { x, y, z };
        }
      };
      for (const e of enemies?.enemies ?? []) if (e.active && e.state !== 'DEAD' && e.timeline === NOW && e.pos.y < 4) offer(e.pos.x, e.pos.y + 1.15, e.pos.z, 0);
      if (driving && is('legs')) {
        for (const j of fight.joints) {
          if (!j.alive) continue;
          fight.jointAt(j.index, _at);
          // Only the ones on his side: the hull is in the way of the others.
          if (Math.sign(_at.z - walker.pos.z) === Math.sign(car.pos.z - walker.pos.z) && Math.abs(car.pos.z - walker.pos.z) > 9) offer(_at.x, _at.y, _at.z, held ? -14 : 4);
        }
      }
    }
    let yaw = driving ? (held ? chase.yaw : car.yaw) : gunAimYaw;
    let pitch = held ? chase.pitch + 0.1 : 0;
    if (target) {
      yaw = Math.atan2(-(target.x - _muzzle.x), -(target.z - _muzzle.z));
      pitch = Math.atan2(target.y - _muzzle.y, Math.hypot(target.x - _muzzle.x, target.z - _muzzle.z));
    }
    const turn = Math.atan2(Math.sin(yaw - gunAimYaw), Math.cos(yaw - gunAimYaw));
    gunAimYaw += clamp(turn, -6 * dt, 6 * dt);
    gunAimPitch += clamp(pitch - gunAimPitch, -4 * dt, 4 * dt);
    jackalModel?.aimGun?.(gunAimYaw, gunAimPitch);
    if (gunWait > 0 || Math.abs(turn) > 0.25 || (!held && !target)) return;
    if (gunLeft <= 0) gunLeft = held ? 8 : driving ? 5 : 3;
    gunLeft -= 1;
    gunWait = gunLeft > 0 ? 0.11 : held ? 0.22 : (driving ? 0.9 : 1.9) + random() * 0.6;
    const spread = held ? 0.012 : driving ? 0.03 : 0.045;
    const a = gunAimYaw + (random() - 0.5) * 2 * spread;
    const b = gunAimPitch + (random() - 0.5) * spread;
    _dir.set(-Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b));
    gunnerShots += 1;
    jackalModel?.fireGun?.();
    transitAudio?.roofGun?.();
    if (driving) cameraRig?.addShakeTrauma?.(held ? 0.035 : 0.02);
    fight.gunnerFire(_muzzle, _dir);
  }

  /** main.js calls this instead of player.tick. `dt` is 0 behind the pause overlay and in cutscenes, `cmd` null then. */
  function tickDriving(dt, cmd = null) {
    if (!active || !driving) return;
    const tl = timelineNow();
    view.timeline = tl;
    if (!(dt > 0)) return;
    const live = ending ? null : cmd;
    control.throttle = clamp(live?.moveZ ?? 0, -1, 1);
    control.steer = clamp(live?.moveX ?? 0, -1, 1);
    control.boost = Boolean(live?.sprint);
    control.handbrake = Boolean(live?.jump) || ending;
    car.tick(dt, control, view);
    if (cmd) {
      const sens = settings?.state?.sensitivity ?? 1;
      chase.look(((cmd.lookX || 0) + (cmd.padX || 0)) * sens, -((cmd.lookY || 0) + (cmd.padY || 0)) * sens, dt);
    }
    // What hits Holt at the wheel hits the Jackal.
    const hurt = player.maxHealth - player.health;
    if (hurt > 0.01 && !player.dead) {
      player.resetHealth?.();
      hurtCar(hurt * P.hullShare);
      if (!driving) return;
    }
    seatPlayer(dt);
    carFeedback(dt, tl);
    if (!driving) return;
    runDown(tl);
    updateGunner(dt, live, tl);
    syncVehicle(dt);
  }
  function syncVehicle(dt) {
    jackalModel?.setDamage?.(carDown > 0 ? 1 : 1 - car.integrity / 100);
    jackalModel?.update?.(dt, car);
    if (!driving) return;
    transitFx?.drive?.(car);
    Object.assign(engineOut, { speed: car.speed, throttle: car.throttle, boost: car.boosting, slip: car.slip, grounded: car.grounded });
    transitAudio?.setEngine?.(engineOut);
    Object.assign(hudOut, { speed: car.speed, integrity: car.integrity, boost: car.boost });
    driveHud?.update?.(hudOut);
  }
  /** On foot the parked Jackal is solid. It stands in 2650 only. */
  function keepOutOfJackal(tl) {
    const { pos } = player;
    if (pos.y > 1.9 || tl !== car.timeline) return;
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const dx = pos.x - car.pos.x;
    const dz = pos.z - car.pos.z;
    const along = dx * fx + dz * fz;
    const aside = dx * -fz + dz * fx;
    const deepA = 2.3 + 0.38 - Math.abs(along);
    const deepB = 1.1 + 0.38 - Math.abs(aside);
    if (deepA <= 0 || deepB <= 0) return;
    const a = deepA < deepB ? deepA * Math.sign(along || 1) : 0;
    const b = deepA < deepB ? 0 : deepB * Math.sign(aside || 1);
    pos.x += fx * a - fz * b;
    pos.z += fz * a + fx * b;
  }

  /** Every frame after the first person rig. The deck's sway goes into the camera, not into the floor. */
  function applyCamera(dt, cam) {
    if (!active || !cam) return;
    camView.riderYaw = player.yaw;
    camView.riderPitch = player.pitch ?? 0;
    camView.timeline = timelineNow();
    chase.apply(dt, cam, car, camView);
    const want = fight.riding && timelineNow() === NOW && !cutscenes?.isActive ? 1 : 0;
    sway += (want - sway) * (1 - Math.exp(-7 * dt));
    if (sway < 0.002) return;
    const gain = sway * (settings?.state?.reducedShake ? 0.3 : 0.75);
    const [p, r] = [walker.pitch * gain, walker.roll * gain];
    cam.position.y += deckTilt(walker, clamp(player.pos.x - walker.pos.x, -DECK.halfX, DECK.halfX), player.pos.z - walker.pos.z) * sway;
    // A small turn about the world's x (roll) and z (pitch) axes, in front of whatever the rig did.
    const { quaternion: q } = cam;
    const [x, y, z, w] = [-r / 2, 0, p / 2, 1];
    const { x: qx, y: qy, z: qz, w: qw } = q;
    q.set(w * qx + x * qw + y * qz - z * qy, w * qy - x * qz + y * qw + z * qx, w * qz + x * qy - y * qx + z * qw, w * qw - x * qx - y * qy - z * qz);
    q.normalize();
  }
  let sway = 0;

  // --- Things with a USE prompt ---------------------------------------------------------------------------------
  function setUsePrompt(text, available) {
    if (text === usePrompt) return;
    usePrompt = text;
    input?.setUseAvailable?.(available);
    if (text) hud?.hint?.(text, Infinity);
    else hud?.clearHint?.();
  }
  const inReach = (s) => Math.hypot(player.pos.x - s.x, player.pos.z - s.z) <= s.reach && Math.abs(player.pos.y - s.y) < 1.2;
  const atJackal = () => {
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const dx = player.pos.x - car.pos.x;
    const dz = player.pos.z - car.pos.z;
    return player.pos.y < 1.5 && Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - 2.3), Math.max(0, Math.abs(dx * -fz + dz * fx) - 1.1)) <= BOARD_REACH;
  };
  const USES = {
    board: { text: 'to drive the Jackal', act: board },
    leave: { text: 'to get out', act: () => getOut() },
    broken: { held: 'Okafor is still working on it.' },
  };
  function useTarget(tl) {
    if (driving) return (is('climb') || useBuffer > 0) && Math.abs(car.speed) < STOPPED ? USES.leave : null;
    if ((is('commons') || is('legs')) && tl === car.timeline && atJackal()) return carDown > 0 ? USES.broken : USES.board;
    return null;
  }
  function updateUse(tl) {
    const target = useTarget(tl);
    if (!target) {
      setUsePrompt('', false);
      if (driving) input?.setUseAvailable?.(Math.abs(car.speed) < STOPPED);
      return;
    }
    if (target.held) {
      useBuffer = 0;
      setUsePrompt(target.held, false);
      return;
    }
    setUsePrompt(`${hints().use} ${target.text}`, true);
    if (useBuffer <= 0) return;
    useBuffer = 0;
    setUsePrompt('', false);
    target.act();
  }

  // --- The Cinder-8 ------------------------------------------------------------------------------------------------
  function syncLance(owned) {
    if (owned) weapon?.unlock?.('lance', { equip: false });
    else weapon?.lock?.('lance');
  }
  function updateRack(tl) {
    if (tl !== LANCE_RACK.timeline || !inReach(LANCE_RACK)) return;
    level.setLanceTaken?.(true);
    weapon?.unlock?.('lance', { equip: true });
    if (fight.lance?.sound?.pickup) fight.lance.sound.pickup();
    else audio?.playWeaponPickup?.();
    events?.emit('pickup', { id: LANCE_RACK.id, kind: 'weapon', weapon: 'lance', name: 'Cinder-8', amount: 1, timeline: tl });
    const how = { kbm: '8 or the wheel swaps to it.', gamepad: 'LB or the D-pad swaps to it.', touch: 'SWAP cycles to it.' }[device()] ?? '';
    advanceStep();
    hud?.hint?.(`Cinder-8: hold the beam on one spot, it burns hotter. It cuts sealant, armor and joints. ${how}`, 6);
  }

  // --- Steps -----------------------------------------------------------------------------------------------------------
  function releaseGroup(id, { alert = true } = {}) {
    enemies?.activateGroup(id, { alertPlayer: alert, resetBeforeActivate: true });
  }
  const dropGroups = (ids) => ids.forEach((id) => enemies?.deactivateGroup(id));

  function updateLegs() {
    const n = countAlive(LINES);
    if (lineUp === 1 && ((n <= 1 && stepTime > 6) || fight.aliveJoints() < 6 || stepTime > P.secondLine)) {
      lineUp = 2;
      releaseGroup(GROUPS.lineB);
      radio.bark(pickBulwarkBark('asf', 3), { speaker: 'ASF', delay: 0.4 });
    } else if (lineUp === 2 && ((n <= 1 && stepTime > 16) || stepTime > P.thirdLine)) {
      lineUp = 3;
      releaseGroup(GROUPS.lineC);
      radio.bark(pickBulwarkBark('asf', 1), { speaker: 'ASF', delay: 0.4 });
    }
  }
  /** While nobody in 2650 can see it, it may as well be where it has to be. */
  function bringItUnder() {
    if (timelineNow() !== THEN) return;
    const lx = walker.pos.x - ORIGIN_X;
    if (lx > PATROLS.station.to - 1.5 && lx < PATROLS.station.from + 1.5) return;
    const dead = fight.joints.filter((j) => !j.alive).map((j) => j.index);
    fight.setup({ patrol: PATROLS.station, dead, cannon: false });
  }
  const aboard = () => timelineNow() === NOW && fight.overDeck(player.pos, 0) && player.pos.y < walker.pos.y + 0.6;

  function updateDeck() {
    if (lineUp === 1 && (countAlive([GROUPS.crewA]) <= 1 || fight.aliveJoints() <= 2 || stepTime > P.secondCrew)) {
      lineUp = 2;
      fight.boardCrew(GROUPS.crewB, ENEMY_SPECS[GROUPS.crewB]);
      radio.bark(pickBulwarkBark('crew', 2), { speaker: 'ASF', delay: 0.3 });
    }
  }
  /** Over the rail, or down in the street of 2411: back on deck, a little the worse for it. */
  function catchFall() {
    if (player.pos.y > walker.pos.y - 3.2) return;
    falls += 1;
    player.applyDamage?.(P.fallDamage, { sourceId: 'fall', timeline: timelineNow() });
    if (player.dead) return;
    setEra(NOW);
    placeOnDeck();
    dipFade = 1;
    hud?.hint?.('You caught the rail. Stay on the deck.', 2.6);
  }
  function placeOnDeck() {
    const w = walker.pos;
    player.teleport(w.x + DECK_SPAWN.x, w.y + DECK_SPAWN.y, w.z + DECK_SPAWN.z, DECK_SPAWN.yaw, 0, level.collision.now);
    player.vel?.set?.(0, 0, 0);
    cameraRig?.snap?.(player);
  }

  function startRide() {
    rideDone = false;
    level.setWatching?.(0.8, { rate: 0.1 });
    for (const e of aliveIn(CREWS)) e.killImmediate?.();
    fight.fall();
    transitFx?.burst?.('dust', walker.pos, { timeline: NOW, scale: 2.4 });
  }
  function updateRide(dt) {
    player.resetHealth?.();
    if (!rideDone) {
      const k = clamp(walker.fallAge / WALKER_TUNING.fallSeconds, 0, 1);
      cameraRig?.addShakeTrauma?.((0.25 + 1.1 * k * k) * dt);
      if (random() < dt * (2 + 9 * k)) {
        _at.set(walker.pos.x + (random() - 0.5) * 24, walker.pos.y - 1 + random() * 2, walker.pos.z + (random() - 0.5) * 14);
        transitFx?.burst?.(random() < 0.5 ? 'sparks' : random() < 0.4 ? 'explosion' : 'dust', _at, { timeline: NOW, scale: 1.2 });
      }
      if (walker.state !== 'down') return;
      rideDone = true;
      sound?.impact?.(walker.pos);
      cameraRig?.addShakeTrauma?.(1);
      cameraRig?.addViewPunch?.(-0.12, 0.06);
      time?.hitStop?.(0.06);
      audio?.duckMusic?.(0.9);
      buzz(1);
      for (const x of [-10, -4, 4, 10]) for (const s of [-1, 1]) transitFx?.burst?.('dust', { x: walker.pos.x + x, y: 0.4, z: s * 8 }, { timeline: NOW, scale: 2.6 });
      blackHold = 0.0001;
      return;
    }
    blackHold = Math.min(P.black, blackHold + dt);
    if (blackHold >= P.black) advanceStep();
  }

  /** The line he stands in front of: stand-ins, not soldiers. Nobody shoots in this step. */
  function postGuards(on) {
    if (!on) {
      for (const g of guards.splice(0)) enemies?.releaseActor?.(g);
      return;
    }
    if (guards.length || !enemies?.acquireActor) return;
    for (const [i, [variant, x, z]] of [['asf', 97.9, -6.6], ['asf', 98.3, -4.2], ['asf', 97.9, -1.4], ['garrick', 95.4, 0.7], ['asf', 98.2, 3.0], ['asf', 98.0, 6.0]].entries()) {
      const a = enemies.acquireActor(variant);
      if (!a) break;
      a.setPose(ORIGIN_X + x, 0, z, -Math.PI / 2);
      a.play('Idle_Gun', { fade: 0, offset: i * 0.31 });
      guards.push(a);
    }
  }
  function updateKneel(dt) {
    const here = timelineNow() === NOW;
    for (const g of guards) {
      g.root.visible = here;
      g.update?.(dt);
    }
    if (answered >= 0) {
      answered += dt;
      if (answered > P.after) startEnding();
      return;
    }
    // Garrick asks, Nell answers, Garrick asks again, softer every time.
    const at = [1.4, 8.2, 13.5];
    const say = [['l7_kneel_garrick_01', { x: ORIGIN_X + 95.4, y: 6, z: 0.7 }], ['l7_kneel_nell_01', { x: ORIGIN_X + 74, y: 14, z: -33 }], ['l7_kneel_garrick_02', { x: ORIGIN_X + 95.4, y: 6, z: 0.7 }]];
    const due = kneelLines < 3 ? at[kneelLines] : at[2] + (kneelLines - 2) * 9;
    if (stepTime < due) return;
    const [line, at3] = say[Math.min(2, kneelLines)];
    radio.say(line, { at: at3 });
    kneelLines += 1;
    if (kneelLines === 2) hud?.hint?.(`${hints().shift}. In front of everyone.`, Infinity);
  }

  function enterStep(nextIndex, { load = false, fromCheckpoint = false } = {}) {
    stepIndex = clamp(nextIndex, 0, LAST);
    const { id } = currentStep();
    const rebuild = load || fromCheckpoint;
    stepTime = 0;
    useBuffer = 0;
    ending = endShown = false;
    endFade = 0;
    lineUp = 0;
    answered = -1;
    kneelLines = 0;
    if (rebuild) {
      radio.clear();
      dipFade = blackHold = 0;
      dryFor = 0;
      setDriving(false, { cut: true });
      dropGroups(ALL_GROUPS);
      postGuards(false);
      freed.clear();
      for (const d of DOORS) {
        const open = d.id === 'nell' && stepIndex > AT.door;
        level.setDoorOpen(d.id, open, { immediate: true });
        if (open) freed.add(d.id);
      }
      fight.setPlugs([...freed]);
      level.foam?.clearSplats?.();
      level.setLanceTaken?.(stepIndex > AT.lance);
      syncLance(stepIndex > AT.lance);
      fight.setup(MACHINE[id]);
      resetCar();
      const [spawn, timeline] = STEP_START[id];
      const saved = fromCheckpoint && lastCheckpoint ? lastCheckpoint : null;
      const sp = spawn === DECK_START ? DECK_START : saved?.spawn ?? spawn;
      applyTimeline(saved?.timeline ?? timeline, { renderNow: false });
      if (sp === DECK_START) placeOnDeck();
      else {
        player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
        cameraRig?.snap?.(player);
      }
      level.setBleed?.(0, { immediate: true });
      level.setWatching?.(stepIndex >= AT.kneel ? 0.85 : stepIndex >= AT.deck ? 0.5 : 0.08, { immediate: true });
      lighting?.setZone?.(bulwarkZoneFor(player.pos.x, player.pos.y));
      lighting?.invalidateShadows?.();
      syncVehicle(0);
      resetSupplies();
    }
    level.setNotice?.(stepIndex >= AT.legs ? 'deserter' : 'lockdown');
    if (id === 'commons') releaseGroup(GROUPS.lineA, { alert: false });
    if (id === 'legs') {
      if (rebuild) releaseGroup(GROUPS.lineA);
      else for (const e of aliveIn([GROUPS.lineA])) e.alertToward?.(player.pos);
      lineUp = 1;
      if (!rebuild) {
        fight.setPatrol(PATROLS.hunt);
        fight.setCannon(true);
      }
    }
    if (id === 'climb' && !rebuild) fight.setPatrol(PATROLS.station);
    if (id === 'board') {
      fight.setCannon(false);
      dropGroups(LINES); // whoever is left down there has lost him
      bringItUnder();
    }
    if (id === 'deck') {
      if (!rebuild) fight.setPatrol(PATROLS.deck);
      lineUp = 1;
      fight.boardCrew(GROUPS.crewA, ENEMY_SPECS[GROUPS.crewA]);
    }
    if (id === 'core') {
      fight.openCore(true);
      fight.setPatrol(PATROLS.core);
      sound?.groan?.(walker.pos, 0.8);
    }
    if (id === 'ride') {
      if (fight.core.alive) fight.breakCore();
      startRide();
    }
    if (id === 'kneel') {
      if (!rebuild) {
        dropGroups(ALL_GROUPS);
        fight.setup(MACHINE.kneel);
        setEra(NOW);
        const s = SPAWNS.stand;
        player.teleport(s.x, s.y, s.z, s.yaw, 0, getCollision ? getCollision() : null);
        player.resetHealth?.();
        cameraRig?.snap?.(player);
        lighting?.setZone?.(bulwarkZoneFor(player.pos.x, 0));
      }
      blackHold = 0;
      dipFade = 1;
      weapon?.cancelAim?.();
      postGuards(true);
      level.setWatching?.(1, { rate: 0.06 });
      audio?.setMusicState?.('rimQuiet', { fade: 2 });
    }
    if (!fromCheckpoint && id !== 'ride') checkpoint();
    const c = CALLOUTS[id];
    if (c?.banner) hud?.banner?.(c.banner[0], c.banner[1]);
    for (const [line, delay] of c?.radio ?? []) radio.say(line, { delay });
    syncHudObjective();
    hud?.sync();
    return getState();
  }
  const advanceStep = () => enterStep(stepIndex + 1);

  // --- Supplies ---------------------------------------------------------------------------------------------------------
  function resetSupplies() {
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed?.(c.id, false);
    }
    pickups?.clearAmmoDrops?.();
    pickups?.setGroupActive('merrow', false);
    pickups?.resetGroup(ARMOR_GROUP, { active: true });
  }
  function updateCaches(tl) {
    const { x, y, z } = player.pos;
    for (const c of CACHES) {
      if (cachesUsed[c.id] || c.timeline !== tl) continue;
      if (Math.hypot(x - c.x, z - c.z) > CACHE_RADIUS || Math.abs(y - c.y) > 1.3) continue;
      const hurt = player.health < player.maxHealth - 0.5;
      const added = weapon?.restock?.() ?? 0;
      if (added <= 0 && !hurt) continue;
      if (hurt) player.resetHealth();
      cachesUsed[c.id] = true;
      level.setCacheUsed?.(c.id, true);
      audio?.playAmmoPickup?.();
      events?.emit('pickup', { id: `cache-${c.id}`, kind: 'ammo', smg: added, pistol: 0, restock: true, amount: added, timeline: tl });
      hud?.hint?.(hurt ? 'Supply locker: ammunition and first aid.' : 'Supply locker: ammunition topped up.', 2.6);
      hud?.sync();
      return;
    }
  }
  /** Only the lance cuts sealant: with none of its fuel left, and none in the terrace locker, Nell's door would stay shut. */
  const lanceSpent = () => weapon?.roundsOf?.('lance') === 0 && cachesUsed.terrace;
  /** An empty gun with work left: the lockers open again. On deck, where there are none, Okafor's spare canister. */
  function updateDry(dt) {
    const dry = is('door') ? lanceSpent() : weapon?.ammo === 0 && weapon.reserve === 0 && (is('legs') || onDeckStep());
    dryFor = dry ? dryFor + dt : 0;
    if (dryFor < DRY_SECONDS) return;
    dryFor = 0;
    if (onDeckStep()) {
      weapon?.restock?.();
      hud?.hint?.('A crew locker: ammunition.', 3);
      return;
    }
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed?.(c.id, false);
    }
    hud?.hint?.('The supply lockers are open again.', 4);
  }

  // --- The scenes ---------------------------------------------------------------------------------------------------------
  function onSceneEvent(id) {
    if (id === 'to_then') setEra(THEN);
    else if (id === 'to_now') setEra(NOW);
    else if (id === 'bulwark_enter') fight.setup({ patrol: PATROLS.arrive, x: 121 });
    else if (id === 'wreck_show') {
      if (walker.state !== 'down') fight.setup(MACHINE.kneel);
    } else if (id === 'lanterns_now') level.setBleed?.(1, { immediate: true });
    else if (id === 'crowd_hush') sound?.crowd?.('hush');
    else if (id === 'windows_up') level.setWatching?.(1, { rate: 0.3 });
  }
  function playIntro() {
    if (!cutscenes?.canPlay?.(INTRO_ID)) return false;
    scene = INTRO_ID;
    radio.clear();
    if (!cutscenes.play(INTRO_ID, { onEnd: endIntro, onEvent: onSceneEvent })) scene = '';
    return Boolean(scene);
  }
  /** Ended or skipped: the mission starts as if there had been no scene. */
  function endIntro() {
    if (scene !== INTRO_ID) return;
    scene = '';
    if (!active) return;
    const pos = walker.pos.x;
    setEra(NOW);
    if (!fight.present || walker.state === 'down' || pos < ORIGIN_X + 80) fight.setup(MACHINE.lance);
    lighting?.setZone?.(bulwarkZoneFor(player.pos.x, player.pos.y));
    stepTime = 0;
    const c = CALLOUTS.lance;
    hud?.banner?.(c.banner[0], c.banner[1]);
    for (const [line, delay] of c.radio) radio.say(line, { delay });
  }
  function startEnding() {
    ending = true;
    dipFade = blackHold = 0;
    setUsePrompt('', false);
    hud?.clearHint?.();
    dropGroups(ALL_GROUPS);
    postGuards(false);
    radio.clear();
    if (cutscenes?.canPlay?.(OUTRO_ID)) {
      scene = OUTRO_ID;
      if (!cutscenes.play(OUTRO_ID, { onEnd: endOutro, onEvent: onSceneEvent })) scene = '';
    }
    syncHudObjective();
  }
  function clearOutro() {
    if (scene !== OUTRO_ID) return;
    scene = '';
    setEra(NOW);
    level.setBleed?.(1, { immediate: true });
    audio?.setMusicState?.('off', { fade: 1.5 });
  }
  function endOutro() {
    clearOutro();
    if (!active || !ending || endShown) return;
    endFade = 1;
    showEnd();
  }
  /** A load, a restart or leaving the level: the scene goes without its ending. */
  function dropScene() {
    if (!scene) return;
    const was = scene;
    if (was === INTRO_ID) scene = '';
    cutscenes?.cancel?.();
    clearOutro();
    scene = '';
  }
  function showEnd() {
    endShown = true;
    onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
  }
  /** Every frame a cutscene holds the world still: the Bulwark walks on in it, and the band plays. */
  function tickCinematic(dt) {
    if (!active || !(dt > 0)) return;
    fight.tick(dt);
    jackalModel?.update?.(dt, car);
    tickFestival(dt);
    level.setCrowdPlayer?.(scene === OUTRO_ID ? { x: SPAWNS.stand.x + 2.6, y: 0, z: 0.9 } : { x: 0, y: -100, z: 0 }, 4.6); // room for him and the camera
    sound?.tick?.(dt);
  }
  function tickFestival(dt) {
    const then = timelineNow() === THEN;
    sound?.setFestival?.(then ? (scene === OUTRO_ID || is('kneel') ? 0.55 : 1) : 0, { x: ORIGIN_X + 26.5, y: 2, z: 10.5 });
    boomIn -= dt;
    if (boomIn > 0) return;
    boomIn = (SHELL_CYCLE / 9) * (0.7 + random() * 0.6);
    if (then) sound?.firework?.({ x: ORIGIN_X + 65 + (random() - 0.5) * 150, y: 45, z: 105 });
  }

  // --- The tick ------------------------------------------------------------------------------------------------------------
  const _was = { x: 0, y: 0, z: 0 };
  function tick(dt, cmd = null) {
    if (!active || !player) return;
    if (scene) return; // tickCinematic has it
    lighting?.setZone?.(bulwarkZoneFor(player.pos.x, player.pos.y));
    if (player.dead) {
      setUsePrompt('', false);
      return;
    }
    if (cmd?.usePressed) useBuffer = USE_BUFFER_SECONDS;
    if (dt <= 0) return;
    stepTime += dt;
    if (!endShown) runStats.seconds += dt;
    if (dipFade > 0) dipFade = Math.max(0, dipFade - dt / 0.9);
    if (ending) {
      if (!endShown && (endFade = Math.min(1, endFade + dt / END_FADE_SECONDS)) >= 1) showEnd();
      return;
    }
    radio.tick(dt);
    Object.assign(_was, { x: walker.pos.x, y: walker.pos.y, z: walker.pos.z });
    fight.tick(dt);
    if (fight.present) pickups?.carryAmmoDrops?.(walker.pos.x - _was.x, walker.pos.y - _was.y, walker.pos.z - _was.z, onDeck);
    if (player.dead) return;
    const tl = timelineNow();
    tickFestival(dt);
    sound?.setCore?.(stepIndex >= AT.core && fight.core.alive && tl === NOW ? 1 : 0, 0.3 + 0.7 * (1 - fight.core.health / fight.core.maxHealth), walker.pos);
    sound?.tick?.(dt);
    level.setCrowdPlayer?.(player.pos, is('kneel') ? 2.6 : 1.5);

    if (carDown > 0 && (carDown -= dt) <= 0) {
      carDown = 0;
      car.integrity = 100;
      if (is('legs')) radio.bark('She runs. Get in!', { speaker: 'CPL OKAFOR', priority: 3 });
    }
    if (!driving) {
      keepOutOfJackal(tl);
      if (player.pos.y < FALL_LIMIT) {
        player.applyDamage?.(35, { sourceId: 'fall', timeline: tl });
        if (player.dead) return;
        const [sp, era] = STEP_START[currentStep().id];
        setEra(era);
        if (sp === DECK_START) placeOnDeck();
        else player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
        cameraRig?.snap?.(player);
        dipFade = 1;
      }
      if (is('commons') || is('legs')) updateGunner(dt, null, tl);
      syncVehicle(dt);
      updateDry(dt);
      updateCaches(tl);
    }

    switch (currentStep().id) {
      case 'lance':
        updateRack(tl);
        break;
      case 'commons':
        if (player.pos.x > TRIGGERS.commons.minX && player.pos.y < TRIGGERS.commons.maxY) advanceStep();
        break;
      case 'legs':
        updateLegs();
        break;
      case 'climb':
        if (tl === THEN && player.pos.y > TRIGGERS.tower.minY && player.pos.x > TRIGGERS.tower.minX) advanceStep();
        break;
      case 'board':
        bringItUnder();
        if (tl === THEN && overGantry()) radio.say('l7_wren_board', { priority: 5 }) && radio.spoken.add('l7_wren_board');
        if (aboard()) advanceStep();
        break;
      case 'deck':
        updateDeck();
        catchFall();
        break;
      case 'core':
        catchFall();
        break;
      case 'ride':
        updateRide(dt);
        break;
      case 'kneel':
        updateKneel(dt);
        break;
      default:
    }
    if (ending || player.dead) return;
    updateUse(tl);
    useBuffer = Math.max(0, useBuffer - dt);
    const now = device();
    syncHudObjective(now !== lastDevice);
    lastDevice = now;
  }
  const onDeck = (d) => d.timeline === NOW && d.y > 8 && Math.abs(d.x - _was.x) < DECK.halfX + 1 && Math.abs(d.z - _was.z) < DECK.halfZ + 1;

  // --- Checkpoints ------------------------------------------------------------------------------------------------------------
  function checkpoint(customSpawn = null) {
    const s = currentStep();
    const [spawn, timeline] = STEP_START[s.id];
    const w = walker.pos;
    const place = spawn === DECK_START ? { x: w.x + DECK_SPAWN.x, y: w.y, z: DECK_SPAWN.z, yaw: DECK_SPAWN.yaw } : spawn;
    lastCheckpoint = {
      version: 1, missionId: MISSION_ID, sectionId: s.sectionId, stepId: s.id, stepIndex, checkpointNumber: stepIndex, timeline,
      spawn: cloneSpawn(customSpawn ?? place), savedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(BULWARK_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }
  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(BULWARK_CHECKPOINT_KEY) || 'null');
      const idx = raw ? indexOf(raw.stepId) : -1;
      if (idx < 0) return null;
      const [spawn, timeline] = STEP_START[raw.stepId];
      const own = spawn === DECK_START || !isBulwarkX(raw.spawn?.x);
      return { ...raw, stepIndex: idx, timeline: own || (raw.timeline !== THEN && raw.timeline !== NOW) ? timeline : raw.timeline, spawn: cloneSpawn(own && spawn !== DECK_START ? spawn : raw.spawn ?? {}) };
    } catch {
      return null;
    }
  }
  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      window.localStorage.removeItem(BULWARK_CHECKPOINT_KEY);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  // --- Lifecycle ----------------------------------------------------------------------------------------------------------------
  function wake() {
    active = true;
    enemies?.deactivateGroup('merrow');
    jackalModel?.setVisible?.(true);
    jackalModel?.setGunner?.(true);
    audio?.preloadVoices?.(BULWARK_VOICE_IDS);
  }
  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    dropScene();
    if (fresh) cutscenes?.reset?.();
    wake();
    falls = gunnerShots = runOver = 0;
    foamTaught = false;
    radio.reset();
    Object.assign(runStats, { seconds: 0, kills: 0, shifts: 0, deaths: 0 });
    if (fresh) clearCheckpoint();
    const saved = useSavedCheckpoint && !fresh ? readCheckpoint() : null;
    lastCheckpoint = saved;
    if (saved) player.refillArmor();
    else player.resetArmor();
    enterStep(saved ? saved.stepIndex : 0, { load: true, fromCheckpoint: Boolean(saved) });
    if (stepIndex === 0) playIntro();
    if (renderNow) post?.render(1 / 60);
    return getState();
  }
  function stop({ restoreSandbox = true } = {}) {
    dropScene();
    active = false;
    radio.clear();
    dipFade = blackHold = endFade = sway = 0;
    ending = false;
    setUsePrompt('', false);
    setDriving(false, { cut: true });
    postGuards(false);
    fight.clear();
    sound?.quiet?.();
    sound?.tick?.(0);
    jackalModel?.setGunner?.(false);
    jackalModel?.setVisible?.(false);
    dropGroups(ALL_GROUPS);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    level.setBleed?.(0, { immediate: true });
    level.setLanceTaken?.(false);
    weapon?.lock?.('lance');
    if (restoreSandbox) {
      enemies?.activateGroup('merrow', { alertPlayer: false, resetBeforeActivate: true });
      pickups?.resetGroup('merrow', { active: true });
    }
    syncHudObjective();
    hud?.sync();
    return getState();
  }
  function resolveStep(target) {
    if (Number.isFinite(target)) return clamp(Math.floor(target), 0, LAST);
    const key = String(target ?? '').trim().toLowerCase();
    return indexOf(ALIASES[key] ?? key);
  }
  function skipTo(target, { renderNow = true } = {}) {
    const idx = resolveStep(target);
    if (idx < 0) return { ok: false, reason: `Unknown mission step: ${target}`, state: getState() };
    dropScene();
    wake();
    player.refillArmor();
    enterStep(idx, { load: true });
    if (renderNow) post?.render(1 / 60);
    return { ok: true, state: getState() };
  }
  /** Debug: finishes the current step as if it had been played. On the last one that is the ending. */
  function completeStep({ renderNow = true } = {}) {
    if (!active) return { ok: false, reason: 'Mission is not active', state: getState() };
    const { id } = currentStep();
    if (id === 'kneel') {
      if (!ending) {
        setEra(THEN);
        startEnding();
      }
    } else if (id === 'ride') advanceStep();
    else enterStep(stepIndex + 1, { load: true });
    if (renderNow) post?.render(1 / 60);
    return { ok: true, state: getState() };
  }

  function handleRespawn() {
    if (!active) return false;
    runStats.deaths += 1;
    lastCheckpoint ??= readCheckpoint() ?? checkpoint();
    const cp = lastCheckpoint;
    time?.reset();
    audio?.setTimeScale?.(1.0);
    player.refillArmor();
    player.resetHealth();
    post?.setDeathFade?.(0);
    weapon?.reset();
    usePrompt = '';
    input?.setUseAvailable?.(false);
    events?.emit('playerRespawned', { health: player.health, maxHealth: player.maxHealth, spawn: { ...cp.spawn }, timeline: cp.timeline, checkpoint: { ...cp, spawn: { ...cp.spawn } } });
    enterStep(cp.stepIndex, { fromCheckpoint: true });
    return true;
  }

  function onShift() {
    if (!active) return;
    runStats.shifts += 1;
    const tl = timelineNow();
    if (driving) {
      transitFx?.burst?.('shift', car.pos, { timeline: tl });
      if (tl === THEN && random() < 0.5) radio.bark('Still not talking about the sky!', { speaker: 'CPL OKAFOR', delay: 0.6, priority: 2 });
    }
    if (is('kneel') && answered < 0) {
      answered = 0;
      hud?.clearHint?.();
      radio.clear();
      sound?.crowd?.('gasp');
      syncHudObjective();
    }
  }
  const unsubs = [
    shift?.on?.('shift', onShift),
    events?.on?.('kill', () => {
      if (active) runStats.kills += 1;
    }),
  ];

  /** What the music director should do: 'off', 'auto' (by nearby fighting) or 'climax'. */
  function getMusic() {
    if (ending || is('kneel') || stepIndex <= AT.door) return 'off';
    if (is('climb') || is('board')) return timelineNow() === THEN ? 'off' : 'auto';
    return stepIndex >= AT.legs ? 'climax' : 'auto';
  }

  const r2 = (n) => Math.round(n * 100) / 100;
  function getState() {
    const s = currentStep();
    return {
      active,
      missionId: MISSION_ID,
      sectionId: s.sectionId,
      sectionTitle: s.sectionTitle,
      stepId: s.id,
      stepIndex,
      stepLabel: s.label,
      objective: getObjectiveLine(),
      waypoint: active && !ending ? getWaypoint() : null,
      music: getMusic(),
      escapementUnlocked: true,
      stepTime: r2(stepTime),
      driving,
      jackal: { x: r2(car.pos.x), y: r2(car.pos.y), z: r2(car.pos.z), yaw: car.yaw, speed: r2(car.speed), integrity: r2(car.integrity), timeline: car.timeline, down: r2(carDown) },
      bulwark: {
        present: fight.present, state: walker.state, x: r2(walker.pos.x), y: r2(walker.pos.y), z: r2(walker.pos.z), vx: r2(walker.velocity.x), vy: r2(walker.velocity.y),
        pitch: r2(walker.pitch), roll: r2(walker.roll), joints: fight.joints.map((j) => r2(j.health)), jointsLeft: fight.aliveJoints(), core: r2(fight.core.health), coreOpen: fight.coreIsOpen,
        charging: fight.charging, ring: fight.ringAt, riding: fight.riding, ...fight.stats(),
      },
      plugs: Object.fromEntries(fight.plugs.map((p, i) => [DOORS[i].id, r2(p.health)])),
      doors: Object.fromEntries(DOORS.map((d) => [d.id, Boolean(level.isDoorOpen(d.id))])),
      lanceUnlocked: Boolean(weapon?.has?.('lance')),
      gunnerShots,
      runOver,
      falls,
      usePrompt,
      wave: lineUp,
      remaining: countAlive(ALL_GROUPS),
      answered: answered >= 0,
      scene,
      cachesUsed: { ...cachesUsed },
      spokenLines: [...radio.spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: r2(endFade),
      checkpointKey: BULWARK_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: BULWARK_STEPS.map((x) => x.id),
      spawns: SPAWNS,
    };
  }

  return {
    get isActive() {
      return active;
    },
    get state() {
      return getState();
    },
    get driving() {
      return active && driving;
    },
    /** Before the guns: no weapon in hand, and a slow walk. */
    get handsDown() {
      return active && is('kneel');
    },
    get walkScale() {
      return active && is('kneel') ? P.walk : 1;
    },
    get wakeFade() {
      if (!active) return 0;
      const black = blackHold > 0 ? Math.min(1, blackHold / 0.25) : 0;
      return Math.max(dipFade, endFade, black);
    },
    get runStats() {
      return { ...runStats, seconds: Math.round(runStats.seconds), ending, endShown };
    },
    jackal: car,
    fight,
    walker,
    start,
    stop,
    skipTo,
    completeStep,
    resetSection: handleRespawn,
    handleRespawn,
    checkpoint,
    clearCheckpoint,
    readCheckpoint,
    getState,
    getObjectiveLine,
    getMusic,
    tick,
    tickDriving,
    applyCamera,
    tickCinematic,
    dispose() {
      dropScene();
      setDriving(false, { cut: true });
      postGuards(false);
      for (const off of unsubs) off?.();
    },
  };
}
