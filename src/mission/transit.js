/**
 * Mission controller for Level 6, TRANSIT SPINE (geometry in world/transit/transitLevel.js, plan in
 * world/transit/layout.js, radio script in transitLines.js). Same surface as mission/recovery.js, plus the wheel:
 * `driving`, `tickDriving` (instead of player.tick) and `applyCamera` (the chase camera). Four beats:
 *   1. The bay: Holt's face on every screen, Okafor on the roof gun, into the Jackal.
 *   2. The first run: gates and missing spans of 2650, trams of 2411, passed by shifting at speed, hunted.
 *   3. The main gate: on foot through the control room, the Breach-40, the override, back past a roadblock.
 *   4. The spine run: the last interceptors, then off the ramp in 2650 and down on the bridge of 2411.
 * A wreck or a fall is not a death: the Jackal is back at the last checkpoint.
 */
import { getControlPrompts } from '../core/input.js';
import { hitStopSeconds } from '../viewmodel/feelConfig.js';
import { createJackal } from '../vehicle/jackal.js';
import { createChaseCamera } from '../vehicle/chaseCamera.js';
import {
  CACHES, CONSOLE, DECK_HALF, DOORS, EAST, FALL_LIMIT, GAPS, JACKAL_SPOTS, NOW, ORIGIN_X, PARTITION, RACK, RAMPS, ROOM, SPAWNS, THEN,
  TRAFFIC, TRIGGERS, WARN_MIN, WARN_SECONDS, isTransitX, nextHazard, tramMoving, tramX, transitZoneFor,
} from '../world/transit/layout.js';
import { ALL_GROUPS, ENEMY_SPECS, GROUPS } from '../world/transit/encounters.js';
import { createRadioQueue } from './radioQueue.js';
import { TRANSIT_LINES, TRANSIT_VOICE_IDS, pickBark } from './transitLines.js';

export { TRANSIT_VOICE_IDS };
export const TRANSIT_CHECKPOINT_KEY = 'sh-transit-checkpoint';

const MISSION_ID = 'transit';
const ARMOR_GROUP = 'l6-armor';
const OUTRO_ID = 'l6_outro';
const WAKE_FADE_SECONDS = 1.1;
const END_FADE_SECONDS = 1.8;
const CACHE_RADIUS = 1.9;
const USE_BUFFER_SECONDS = 0.2; // like the shift's: a press just out of reach or mid shift still counts
const DRY_SECONDS = 4; // this long with an empty gun in hand in a fight, and the used lockers open again
const BOARD_REACH = 2.2; // metres from the hull
const STOPPED = 1.6; // m/s Holt gets out at
const SLAM_LEAD = 3.35; // the hit in sfx-bulkhead-slam.mp3 is 3.6 s in, so it starts part way

/** Pacing and damage, in seconds unless it says otherwise. */
export const TRANSIT_PACING = Object.freeze({
  bayDoor: 1.2, // from the engine to a bay door high enough to drive under
  wave: 2, // from a checkpoint to the first interceptor of its wave
  deck: 1.6, // from the override to the deck squad
  wreckFade: 1.1,
  regenDelay: 5,
  regenRate: 6, // hull per second
  hitFree: 6, // m/s into a wall that costs nothing
  hitPerSpeed: 2, // hull per m/s above that
  hitMax: 45,
  jumpAssist: 28, // m/s the launch rail of the ramp brings a slower Jackal up to
});
const P = TRANSIT_PACING;

/** Interceptors that join in each driving step. */
export const WAVES = Object.freeze({ drive_a2: 2, drive_a3: 3, drive_a4: 2, run_b1: 2, run_b2: 3, run_b3: 3 });

const step = (id, label, sectionId, sectionTitle) => Object.freeze({ id, label, sectionId, sectionTitle });
export const TRANSIT_STEPS = Object.freeze([
  step('bay_walk', 'cross the staging bay', 'l6-bay', 'Staging Bay'),
  step('bay_board', 'board the Jackal', 'l6-bay', 'Staging Bay'),
  step('drive_a1', 'drive east', 'l6-spine', 'Transit Spine'),
  step('drive_a2', 'lose the interceptors', 'l6-spine', 'Transit Spine'),
  step('drive_a3', 'keep moving', 'l6-spine', 'Transit Spine'),
  step('drive_a4', 'reach the main gate', 'l6-spine', 'Transit Spine'),
  step('gate_stop', 'stop at the main gate', 'l6-gate', 'Main Gate'),
  step('gate_arm', 'take the Breach-40', 'l6-gate', 'Main Gate'),
  step('gate_fight', 'clear the control room', 'l6-gate', 'Main Gate'),
  step('gate_override', 'throw the gate override', 'l6-gate', 'Main Gate'),
  step('gate_board', 'get back to the Jackal', 'l6-gate', 'Main Gate'),
  step('run_b1', 'run for Block 17', 'l6-run', 'Spine Run'),
  step('run_b2', 'keep them off', 'l6-run', 'Spine Run'),
  step('run_b3', 'reach the ramp', 'l6-run', 'Spine Run'),
  step('run_jump', 'jump the broken span', 'l6-run', 'Spine Run'),
  step('overlook', 'cross the bridge', 'l6-bridge', 'Harbour Bridge'),
]);
const LAST = TRANSIT_STEPS.length - 1;
const indexOf = (id) => TRANSIT_STEPS.findIndex((s) => s.id === id);
const AT = Object.freeze(Object.fromEntries(TRANSIT_STEPS.map((s, i) => [s.id, i])));
const ALIASES = Object.freeze({
  'l6-bay': 'bay_walk', bay: 'bay_walk', board: 'bay_board', 'l6-spine': 'drive_a1', drive: 'drive_a1', 'l6-gate': 'gate_stop', gate: 'gate_stop',
  arm: 'gate_arm', fight: 'gate_fight', override: 'gate_override', deck: 'gate_board', 'l6-run': 'run_b1', run: 'run_b1', jump: 'run_jump', 'l6-bridge': 'overlook', end: 'overlook',
});

const X = (x) => ORIGIN_X + x;
const spot = (x, z, speed, timeline) => Object.freeze({ x: X(x), y: 0, z, yaw: EAST, pitch: 0, speed, timeline });
/** Where each step starts when it is loaded instead of played into, and in which era. At the wheel the spot has a speed. */
export const STEP_START = Object.freeze({
  bay_walk: [SPAWNS.bay, NOW],
  bay_board: [SPAWNS.jackalSide, NOW],
  drive_a1: [JACKAL_SPOTS.a1, NOW],
  drive_a2: [JACKAL_SPOTS.a2, NOW],
  drive_a3: [JACKAL_SPOTS.a3, THEN],
  drive_a4: [JACKAL_SPOTS.a4, NOW],
  gate_stop: [spot(1690, 0, 8, NOW), NOW],
  gate_arm: [SPAWNS.apron, NOW],
  gate_fight: [SPAWNS.rack, NOW],
  gate_override: [SPAWNS.console, NOW],
  gate_board: [SPAWNS.console, NOW],
  run_b1: [JACKAL_SPOTS.b1, NOW],
  run_b2: [JACKAL_SPOTS.b2, NOW],
  run_b3: [JACKAL_SPOTS.b3, NOW],
  run_jump: [spot(2756, 0, 22, NOW), NOW],
  overlook: [spot(2940, 0, 18, THEN), THEN],
});
/** Steps at the wheel, with the x (local) that ends them. */
const DRIVE_TO = Object.freeze({
  drive_a1: 500, drive_a2: 980, drive_a3: 1450, drive_a4: 1690, gate_stop: Infinity, run_b1: 2190, run_b2: 2690, run_b3: 2740, run_jump: Infinity, overlook: Infinity,
});
const isDriveStep = (id) => id in DRIVE_TO;

/** On entering a step: a banner, and radio lines as [id, delay]. */
const CALLOUTS = Object.freeze({
  bay_walk: { banner: ['TRANSIT SPINE', 'ASF STAGING BAY, TIER ZERO'], radio: [['l6_wren_intro', 0.8], ['l6_notice_deserter', 2]] },
  drive_a1: { banner: ['THE SPINE', 'RED LIGHTS MEAN SHIFT'] },
  drive_a2: { radio: [['l6_okafor_pursuit', 3.2]] },
  drive_a3: { radio: [['l6_garrick_order', 2.4]] },
  gate_stop: { banner: ['MAIN GATE', 'STOP IN FRONT OF IT'], radio: [['l6_okafor_gate_stop', 0.4]] },
  gate_fight: { banner: ['BREACH-40', 'THE OTHER HALF IS BEHIND THE SHUTTER'] },
  gate_override: { banner: ['ROOM CLEAR', 'THE OVERRIDE IS UNDER THE GLASS'] },
  gate_board: { banner: ['MAIN GATE OPEN', 'ROADBLOCK ON THE DECK'], radio: [['l6_okafor_go', 0.8]] },
  run_b1: { banner: ['SPINE RUN', 'BLOCK 17 IS AT THE FAR END'] },
  run_jump: { banner: ['BROKEN SPAN', 'UP THE RAMP, THEN SHIFT IN THE AIR'], radio: [['l6_okafor_jump', 0]] },
  overlook: { banner: ['HARBOUR BRIDGE', '6 OCTOBER 2411'] },
});
const ALARM = Object.freeze({ bay_walk: 0.35, bay_board: 0.35, gate_stop: 0.6, gate_arm: 0.6, gate_fight: 0.8, gate_override: 0.6, gate_board: 1, overlook: 0.2 });
const ALARM_DEFAULT = 0.8;
const DOOR_SLAMS = Object.freeze({ bay: { volume: 0.7, shake: 0.4 }, room: { volume: 0.4, shake: 0.15 }, main: { volume: 1, shake: 0.6 } });
const RAMP = RAMPS[0];
const LANDING_X = GAPS.find((g) => g.id === 'lift-span').maxX;
const TRAM_KINDS = new Set(['crossTram', 'works', 'raisedLeaf']);
const FACE_WEST = -EAST;
const GATE_CALLS = Object.freeze(['l6_okafor_gate_01', 'l6_okafor_gate_02']);
const GAP_CALLS = Object.freeze(['l6_okafor_gap_01']);

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const year = (era) => (era === THEN ? '2411' : '2650');
const cloneSpawn = (sp) => ({ x: Number(sp.x) || 0, y: Number(sp.y) || 0, z: Number(sp.z) || 0, yaw: Number(sp.yaw) || 0, pitch: Number(sp.pitch) || 0, ...(sp.speed !== undefined ? { speed: Number(sp.speed) || 0 } : {}) });

export function createTransitMission({
  level, player, cameraRig, weapon, enemies, pickups = null, shift, hud, lighting, post, time, audio, events, input,
  applyTimeline, getTimeline, getCollision, onComplete = null, cutscenes = null,
  transitFx = null, transitAudio = null, jackalModel = null, pursuit = null, driveHud = null, camera = null, settings = null,
  random = Math.random,
}) {
  // Registered once, dormant until the mission runs, so nothing is built or compiled mid level.
  for (const id of ALL_GROUPS) enemies?.spawnGroup(id, ENEMY_SPECS[id] ?? [], { active: false });
  pickups?.addGroup(ARMOR_GROUP, level.armorSpecs, { active: false });
  pursuit?.launcher?.bind?.({ lighting, camera });

  const car = createJackal();
  const chase = createChaseCamera({ settings });
  const radio = createRadioQueue({ lines: TRANSIT_LINES, hud, audio });

  let active = false;
  let stepIndex = 0;
  let stepTime = 0;
  let lastCheckpoint = null;
  let lastDevice = '';
  let wakeFade = 0;
  let dipFade = 0; // black after a wreck or a fall, clears by itself
  let endFade = 0;
  let ending = false;
  let endShown = false;
  let outroPlaying = false;
  let wave = 0;
  let entered = false;
  let usePrompt = '';
  let useBuffer = 0;
  let dryFor = 0;
  let driving = false;
  let gunnerOn = false;
  let blockade = null;
  let bayOpenIn = -1; // seconds until the Jackal fits under the bay door
  // The drive.
  let wreckAge = -1; // seconds since the wreck, -1 while whole
  let wrecks = 0;
  let wrecksHere = 0; // since the last new checkpoint: the pursuit goes easier
  let sinceHit = 99;
  let shiftsAtSpeed = 0;
  let gunnerShots = 0;
  let jumped = false;
  let calledId = ''; // the hazard Okafor has already shouted about
  let barkN = 0;
  let shiftTaught = false;
  let teaching = false;
  // Okafor's gun.
  let gunWait = 1;
  let gunLeft = 0;
  let gunAimYaw = EAST;
  let gunAimPitch = 0;
  let gunTarget = null;
  const cachesUsed = {};
  const runStats = { seconds: 0, kills: 0, shifts: 0, deaths: 0 };

  const trams = TRAFFIC.map((c) => ({ id: c.id, x: c.x0, z: c.z, len: c.len, half: c.half, moving: false, vx: 0, age: -1 }));
  const open = new Set();
  const view = { jackal: car, timeline: NOW, trams, open };
  const control = { throttle: 0, steer: 0, boost: false, handbrake: false };
  const chaseCtx = { jackal: car, driving: false, timeline: NOW, player, collision: null, open };
  const driveOut = { x: 0, speed: 0, timeline: NOW };
  const engineOut = { speed: 0, throttle: 0, boost: false, slip: 0, grounded: true };
  const hazard = { id: '', kind: '', distance: 0, seconds: 0, shift: false, on: false, box: null };
  const hudOut = { speed: 0, topSpeed: car.tuning.topSpeed, integrity: 100, boost: 1, hazard: null, gunner: true };
  const camView = { riderYaw: 0, riderPitch: 0, timeline: NOW, open };
  const surge = { fovDeg: 5, trauma: 0.62 };
  // Plain x, y, z with the vector methods the gun needs come from the player's own vectors, so no three.js here.
  const V = player.pos?.clone ? player.pos : null;
  const vec = () => (V ? V.clone().set(0, 0, 0) : { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } });
  const _muzzle = vec();
  const _dir = vec();
  const _at = vec();

  const currentStep = () => TRANSIT_STEPS[stepIndex];
  const timelineNow = () => (getTimeline ? getTimeline() : NOW);
  const relX = () => player.pos.x - ORIGIN_X;
  const device = () => (input ? input.activeDevice : 'kbm');
  const hints = () => getControlPrompts(device()).hints;

  function aliveIn(groupIds) {
    return (enemies?.enemies ?? []).filter((e) => e.active && e.state !== 'DEAD' && groupIds.includes(e.groupId));
  }
  function countAlive(groupIds, timeline = null) {
    let alive = 0;
    for (const e of enemies?.enemies ?? []) {
      if (!e.active || e.state === 'DEAD' || !groupIds.includes(e.groupId)) continue;
      if (timeline === null || e.timeline === timeline) alive += 1;
    }
    return alive;
  }
  const NO_GROUPS = [];
  const STEP_GROUPS = { gate_arm: [GROUPS.roomA], gate_fight: [GROUPS.roomA, GROUPS.roomB], gate_board: [GROUPS.deck] };
  const stepGroups = () => STEP_GROUPS[currentStep().id] ?? NO_GROUPS;
  const blockadeUp = () => Boolean(blockade?.alive && blockade.state === 'parked');

  // --- HUD ------------------------------------------------------------------------------------------------
  const shiftLine = (era, text) => `Shift to ${year(era)}. ${text}`;
  const inEra = (era, text) => (timelineNow() === era ? text : shiftLine(era, text));

  /** A fight on foot: who is left and where, and which way to shift when this era is empty. */
  function clearLine(text) {
    const tl = timelineNow();
    const here = countAlive(stepGroups(), tl);
    const there = countAlive(stepGroups(), 1 - tl);
    if (here === 0 && there > 0) return shiftLine(1 - tl, `${there} of them left there.`);
    const [then, now] = tl === THEN ? [here, there] : [there, here];
    return `${text} ASF: ${then} in 2411, ${now} in 2650.`;
  }
  const inRoom = () => player.pos.z > ROOM.minZ && player.pos.x > ROOM.minX && player.pos.x < ROOM.maxX;
  const eastHalf = () => inRoom() && player.pos.x > PARTITION.maxX;
  /** The way from one half of the control room to the other is through the waiting hall of 2411. */
  const crossLine = (east, text) => {
    if (eastHalf() === east) return inEra(NOW, text);
    return timelineNow() === THEN ? `Walk ${east ? 'east' : 'west'} through the waiting hall, then shift back.` : shiftLine(THEN, 'The shutter is not there yet.');
  };

  function getObjectiveLine() {
    if (!active) return '';
    const x = relX();
    switch (currentStep().id) {
      case 'bay_walk':
        return inEra(NOW, 'Cross the bay to the Jackal.');
      case 'bay_board':
        return 'Get in and drive.';
      case 'drive_a1':
        return shiftTaught ? 'Drive east. Shift past whatever is shut.' : 'Drive east down the spine.';
      case 'drive_a2':
      case 'drive_a3':
        return pursuit?.aliveCount ? 'Interceptors behind. Keep moving, Okafor has the gun.' : 'Drive east. Shift past whatever is shut.';
      case 'drive_a4':
        return 'Reach the main gate.';
      case 'gate_stop':
        return inEra(NOW, x > 1756 ? 'Back up from the gate and stop.' : 'Stop at the main gate and get out.');
      case 'gate_arm':
        return inEra(NOW, inRoom() ? 'Take the Breach-40 from the rack.' : 'Go into the control room.');
      case 'gate_fight':
        if (!entered) return crossLine(true, 'Clear the control room.');
        return clearLine('Clear the control room.');
      case 'gate_override':
        return crossLine(true, 'Throw the gate override.');
      case 'gate_board':
        if (countAlive(stepGroups()) > 0) return inRoom() ? 'The gate is open. Get back to the Jackal.' : clearLine('Clear the deck.');
        if (blockadeUp()) return inEra(NOW, 'Destroy the parked interceptor. The Breach-40 cracks it.');
        return 'Get back in the Jackal.';
      case 'run_b1':
      case 'run_b2':
        return pursuit?.aliveCount ? 'Keep ahead of them. Block 17 is east.' : 'Drive for Block 17.';
      case 'run_b3':
        return inEra(NOW, 'The ramp is ahead, in 2650.');
      case 'run_jump':
        if (!car.grounded && car.pos.x > RAMP.maxX) return timelineNow() === NOW ? 'Shift now. The bridge is there in 2411.' : 'Hold on.';
        return inEra(NOW, 'Full speed up the ramp. Shift in the air.');
      case 'overlook':
        return inEra(THEN, 'Cross the bridge to the overlook.');
      default:
        return '';
    }
  }

  function getWaypoint() {
    const { id } = currentStep();
    switch (id) {
      case 'bay_walk':
      case 'bay_board':
        return [car.pos.x, car.pos.z];
      case 'gate_arm':
        return inRoom() ? [RACK.x, RACK.z] : [DOORS.room.x, DOORS.room.z];
      case 'gate_fight':
      case 'gate_override':
        if (!eastHalf()) return [PARTITION.maxX + 3, 17];
        if (id === 'gate_override') return [CONSOLE.x, CONSOLE.z];
        return straggler();
      case 'gate_board':
        if (inRoom()) return eastHalf() ? [PARTITION.minX - 4, 17] : [DOORS.room.x, DOORS.room.z];
        if (blockadeUp() && countAlive(stepGroups()) === 0) return [blockade.pos.x, blockade.pos.z];
        return [car.pos.x, car.pos.z];
      case 'overlook':
        return [TRIGGERS.overlook.minX + 10, 0];
      default:
        return stepIndex <= AT.gate_stop ? [X(1722), 0] : [TRIGGERS.overlook.minX + 10, 0];
    }
  }
  /** The last man or two standing, so nobody has to be hunted for. */
  function straggler() {
    const left = aliveIn(stepGroups());
    if (left.length === 0 || left.length > 2) return null;
    const far = (e) => Math.hypot(e.pos.x - player.pos.x, e.pos.z - player.pos.z) + (e.timeline === timelineNow() ? 0 : 1000);
    const near = left.sort((a, b) => far(a) - far(b))[0];
    return [near.pos.x, near.pos.z];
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
    hud.setProgress?.(stepIndex / LAST, 'TRANSIT SPINE');
  }
  function buzz(k) {
    if (input?.activeDevice === 'touch') input.vibrate?.(Math.round(16 + 24 * k));
    else if (input?.activeDevice === 'gamepad') input.rumble?.(0.6 * k + 0.1, 0.4 * k, 160);
  }
  const bark = (kind, options) => {
    barkN += 1;
    radio.bark(pickBark(kind, barkN), options);
  };

  // --- Doors and set pieces ------------------------------------------------------------------------------------
  /** Which doors stand open. All of it follows from the step, so a load and a played run agree. */
  const doorOpen = (id) => (id === 'bay' ? stepIndex >= AT.drive_a1 : id === 'room' ? stepIndex >= AT.gate_arm : stepIndex >= AT.gate_board);
  function syncDoors(immediate = false) {
    for (const id of Object.keys(DOORS)) {
      const want = doorOpen(id);
      if (immediate) level.setDoorOpen(id, want, { immediate });
      else if (level.isDoorOpen(id) !== want) slamDoor(id, want);
    }
    if (immediate) {
      bayOpenIn = -1;
      open.clear();
      if (doorOpen('bay')) open.add('bay');
      if (doorOpen('main')) open.add('main');
    } else {
      if (doorOpen('bay') && !open.has('bay') && bayOpenIn < 0) bayOpenIn = P.bayDoor;
      if (doorOpen('main')) open.add('main');
    }
  }
  function slamDoor(id, on) {
    level.setDoorOpen(id, on);
    const def = DOORS[id];
    const { volume, shake } = DOOR_SLAMS[id];
    const pos = { x: def.x, y: 1.7, z: def.z };
    if (!audio?.playSting?.('bulkheadSlam', { at: pos, volume, offset: SLAM_LEAD })) audio?.playDoorWarning?.(pos);
    const near = shake * Math.max(0.25, 1 - Math.hypot(player.pos.x - pos.x, player.pos.z - pos.z) / 40);
    cameraRig?.addShakeTrauma?.(near);
    buzz(near);
  }

  function applySetPieces(immediate) {
    const { id } = currentStep();
    level.setConsole?.(stepIndex > AT.gate_override, { immediate });
    level.setLauncherTaken?.(stepIndex > AT.gate_arm);
    level.setAlarm?.(ALARM[id] ?? ALARM_DEFAULT, { immediate });
    level.setNotice?.(stepIndex >= AT.gate_stop ? 'lockdown' : 'deserter');
    if (immediate) level.setBlockDoor?.(false, { immediate });
    if (immediate) setGunner(stepIndex >= AT.bay_board);
  }
  function setGunner(on) {
    gunnerOn = on;
    jackalModel?.setGunner?.(on);
  }

  // --- At the wheel -----------------------------------------------------------------------------------------------
  /** The seams that change with Holt behind the wheel, all in one place. `cut`: no camera blend. */
  function setDriving(on, { cut = false } = {}) {
    driving = on;
    chase.setActive(on, { cut });
    shift?.setVehicleSolver?.(on ? solveShift : null);
    shift?.setSurge?.(on ? surgeNow : null);
    input?.setDriving?.(on);
    jackalModel?.setDriver?.(on);
    jackalModel?.setHeadlights?.(on ? 1 : 0.35);
    driveHud?.setVisible?.(on);
    if (on) transitAudio?.startEngine?.();
    else {
      transitAudio?.stopEngine?.();
      hazard.on = false;
      teaching = false;
    }
  }
  function solveShift({ to }) {
    return car.tryShift(to, view);
  }
  /** The camera's part of the shift: 5 degrees standing, 9 flat out. */
  function surgeNow() {
    const k = clamp(Math.abs(car.speed) / car.tuning.topSpeed, 0, 1);
    surge.fovDeg = 5 + 4 * k;
    surge.trauma = 0.5 + 0.2 * k;
    return surge;
  }

  /** Holt rides along: whoever asks where he is gets the driver's seat. */
  function seatPlayer(dt) {
    player.pos.set?.(car.pos.x, car.pos.y, car.pos.z) ?? Object.assign(player.pos, car.pos);
    player.vel?.set?.(car.vel.x, car.vel.y, car.vel.z);
    chase.follow(car, dt);
    player.setLook?.(chase.yaw, chase.pitch);
  }

  function board() {
    setUsePrompt('', false);
    transitAudio?.boardClunk?.();
    player.resetHealth?.();
    // Clears aim, crouch and slide: the player is not ticked again until he gets out.
    player.teleport(car.pos.x, car.pos.y, car.pos.z, EAST, 0, null);
    car.timeline = timelineNow();
    chase.snap(car);
    setDriving(true);
    buzz(0.3);
    advanceStep();
  }

  function getOut() {
    setUsePrompt('', false);
    transitAudio?.boardClunk?.();
    car.vel.x = car.vel.z = 0;
    car.speed = 0;
    setDriving(false);
    pursuit?.clear?.();
    const world = getCollision?.() ?? null;
    let z = car.pos.z + 2.3;
    if (z > DECK_HALF - 0.6 || world?.testOverlap?.(car.pos.x, 0.05, z, 0.38, 1.8)) z = car.pos.z - 2.3;
    player.teleport(car.pos.x, 0, clamp(z, -DECK_HALF + 0.6, DECK_HALF - 0.6), Math.PI, 0, world);
    cameraRig?.snap?.(player);
    advanceStep();
  }

  /** On foot the parked Jackal is solid, in both eras. */
  function keepOutOfJackal() {
    const { pos } = player;
    if (pos.y > 1.9) return;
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

  function updateTrams(dt) {
    for (let i = 0; i < trams.length; i++) {
      const c = TRAFFIC[i];
      const t = trams[i];
      if (t.age < 0) {
        if (!driving || car.pos.x < c.trigger) continue;
        t.age = 0;
      }
      t.age += dt;
      t.x = tramX(c, t.age);
      t.moving = tramMoving(c, t.age);
      t.vx = t.moving ? c.speed : 0;
    }
  }
  /** Loaded at x: whatever passed there already is through, or on its way. */
  function placeTrams(x) {
    for (let i = 0; i < trams.length; i++) {
      const c = TRAFFIC[i];
      const t = trams[i];
      t.age = x < c.trigger ? -1 : x > c.trigger + 60 ? 999 : (x - c.trigger) / 20;
      t.x = t.age < 0 ? c.x0 : tramX(c, t.age);
      t.moving = t.age >= 0 && tramMoving(c, t.age);
      t.vx = t.moving ? c.speed : 0;
    }
  }

  /** What shuts the road ahead, once it is near enough to matter. */
  function updateHazard(tl) {
    const front = car.pos.x + 2.4;
    // Over the lift span in 2411 there is nothing left to do but land.
    const next = tl === THEN && jumped && car.pos.x < LANDING_X ? null : nextHazard(tl, front, open);
    const pace = Math.max(6, car.speed);
    const range = Math.max(WARN_MIN, pace * WARN_SECONDS);
    hazard.on = Boolean(next) && next.distance < range && car.speed > -0.5;
    if (!hazard.on) return;
    hazard.id = next.id;
    hazard.kind = next.kind;
    hazard.box = next.hazard;
    hazard.distance = next.distance;
    hazard.seconds = next.distance / pace;
    // The main gate is stopped at. The broken span is jumped first, and shifted out of only in the air.
    hazard.shift = next.kind !== 'mainGate';
    if (next.id === 'broken-span') {
      const flying = car.pos.x > RAMP.maxX && !car.grounded;
      hazard.shift = flying;
      hazard.kind = flying ? 'gap' : 'jump';
    }
  }

  function callLine(kind, ids) {
    const id = ids.find((k) => !radio.spoken.has(k));
    if (id) radio.say(id);
    else bark(kind, { priority: 4 });
  }
  /** Okafor sees it too: once for each, in time to do something about it. */
  function callHazard(tl) {
    if (hazard.on && tl === NOW && (hazard.kind === 'gate' || hazard.kind === 'mainGate')) transitAudio?.gateAlarm?.(_at.set(hazard.box.minX, 5, 0));
    if (!hazard.on || !hazard.shift || hazard.seconds > 2.9 || hazard.id === calledId) return;
    calledId = hazard.id;
    // The recorded calls first; one that found the air busy is tried again at the next.
    if (hazard.kind === 'gate') callLine('gate', GATE_CALLS);
    else if (hazard.kind === 'gap') {
      if (hazard.id !== 'broken-span') callLine('gap', GAP_CALLS);
    } else if (TRAM_KINDS.has(hazard.kind)) bark('tram', { priority: 4 });
    if (!shiftTaught && !teaching) {
      teaching = true;
      hud?.hint?.(`${hints().shift}. The road is open in ${year(1 - tl)}.`, Infinity);
    }
  }

  function hurtCar(amount, { crash = false } = {}) {
    if (wreckAge >= 0 || !(amount > 0) || ending) return;
    sinceHit = 0;
    car.damage(amount);
    if (car.integrity <= 0) wreck('hull');
    else if (crash && amount > 14) bark('hit');
  }

  function wreck(why) {
    if (wreckAge >= 0) return;
    wreckAge = 0;
    wrecks += 1;
    wrecksHere += 1;
    runStats.deaths += 1;
    if (why === 'hull') {
      transitFx?.burst?.('explosion', car.pos, { timeline: timelineNow() });
      transitAudio?.crash?.(1);
      audio?.playExplosion?.(car.pos, { size: 1 });
      cameraRig?.addShakeTrauma?.(0.8);
    }
    buzz(1);
    hazard.on = false;
  }

  function reloadAfterWreck() {
    lastCheckpoint ??= readCheckpoint() ?? checkpoint();
    const why = car.lost ? 'There is no road down there.' : 'The Jackal was wrecked.';
    enterStep(lastCheckpoint.stepIndex, { fromCheckpoint: true });
    dipFade = 1;
    hud?.hint?.(`${why} Back at the last checkpoint.`, 3);
  }

  /** What the physics reports this tick, heard, seen and felt. */
  function carFeedback(dt, tl) {
    if (car.landed) {
      const k = clamp(car.landSpeed / 9, 0, 1);
      const big = jumped && car.pos.x > LANDING_X - 6;
      transitAudio?.land?.(Math.max(0.25, k), big);
      if (k > 0.2) transitFx?.burst?.('land', car.pos, { timeline: tl, scale: 0.6 + k });
      cameraRig?.addShakeTrauma?.(0.12 + 0.4 * k);
      cameraRig?.addViewPunch?.(-0.02 - 0.05 * k, 0);
      buzz(0.3 + k * 0.6);
    }
    if (car.bump > 0) transitAudio?.bump?.(car.bump);
    if (car.hitWall > 0) {
      const k = clamp(car.hitWall / 20, 0.1, 1);
      transitAudio?.crash?.(k);
      transitFx?.burst?.('sparks', _at.set(car.pos.x - Math.sin(car.yaw) * 2.2, car.pos.y + 0.8, car.pos.z - Math.cos(car.yaw) * 2.2), { timeline: tl, scale: 0.5 + k });
      cameraRig?.addShakeTrauma?.(0.2 + 0.6 * k);
      cameraRig?.addViewPunch?.(-0.05 * k, 0.04 * k * (car.vel.z > 0 ? 1 : -1));
      if (car.hitWall > 9) time?.hitStop?.(0.05);
      buzz(k);
      hurtCar(Math.min(P.hitMax, (car.hitWall - P.hitFree) * P.hitPerSpeed), { crash: true });
    } else if (car.scraping && Math.abs(car.speed) > 5) transitAudio?.scrape?.(Math.min(1, car.speed / 27));
    sinceHit += dt;
    if (sinceHit > P.regenDelay && wreckAge < 0 && car.integrity < 100) car.integrity = Math.min(100, car.integrity + P.regenRate * dt);
  }

  /** Fires by himself in short bursts; with the trigger held he keeps on, at what the camera looks at if he can. */
  function updateGunner(dt, cmd, tl) {
    const held = Boolean(cmd?.fire);
    gunWait -= dt;
    gunTarget = null;
    let best = held ? 90 : 60;
    let lookBest = 0.16; // radians off the middle of the view that still count as aimed at
    let looked = null;
    if (tl === NOW && pursuit) {
      for (const v of pursuit.list) {
        if (!v.alive) continue;
        const dx = v.pos.x - car.pos.x;
        const dz = v.pos.z - car.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < best) {
          best = d;
          gunTarget = v;
        }
        const off = Math.abs(Math.atan2(Math.sin(Math.atan2(-dx, -dz) - chase.yaw), Math.cos(Math.atan2(-dx, -dz) - chase.yaw)));
        if (d < 90 && off < lookBest) {
          lookBest = off;
          looked = v;
        }
      }
    }
    if (looked) gunTarget = looked;
    let yaw = gunAimYaw;
    let pitch = 0;
    if (!jackalModel?.muzzleWorld?.(_muzzle)) _muzzle.set(car.pos.x, car.pos.y + 2.4, car.pos.z);
    if (gunTarget) {
      const dx = gunTarget.pos.x - _muzzle.x;
      const dz = gunTarget.pos.z - _muzzle.z;
      yaw = Math.atan2(-dx, -dz);
      pitch = Math.atan2(gunTarget.pos.y + 1 - _muzzle.y, Math.hypot(dx, dz));
    } else if (held) {
      yaw = chase.yaw;
      pitch = chase.pitch + 0.1;
    } else yaw = car.yaw;
    const turn = Math.atan2(Math.sin(yaw - gunAimYaw), Math.cos(yaw - gunAimYaw));
    gunAimYaw += clamp(turn, -6 * dt, 6 * dt);
    gunAimPitch += clamp(pitch - gunAimPitch, -4 * dt, 4 * dt);
    jackalModel?.aimGun?.(gunAimYaw, gunAimPitch);
    if (gunWait > 0 || Math.abs(turn) > 0.25 || (!held && !gunTarget)) return;
    if (gunLeft <= 0) gunLeft = held ? 8 : 4;
    gunLeft -= 1;
    gunWait = gunLeft > 0 ? 0.11 : held ? 0.22 : 0.95 + random() * 0.5;
    const spread = held ? 0.012 : 0.038;
    const y = gunAimYaw + (random() - 0.5) * 2 * spread;
    const p = gunAimPitch + (random() - 0.5) * spread;
    _dir.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
    gunnerShots += 1;
    jackalModel?.fireGun?.();
    transitAudio?.roofGun?.();
    cameraRig?.addShakeTrauma?.(held ? 0.035 : 0.02);
    pursuit?.gunnerFire?.(_muzzle, _dir);
  }

  /** main.js calls this instead of player.tick. `dt` is 0 behind the pause overlay and in cutscenes, `cmd` null then. */
  function tickDriving(dt, cmd = null) {
    if (!active || !driving) return;
    const tl = timelineNow();
    view.timeline = tl;
    if (!(dt > 0)) return;
    const live = wreckAge < 0 && !ending ? cmd : null;
    control.throttle = clamp(live?.moveZ ?? 0, -1, 1);
    control.steer = clamp(live?.moveX ?? 0, -1, 1);
    control.boost = Boolean(live?.sprint);
    control.handbrake = Boolean(live?.jump) || ending;
    const boosting = car.boosting;
    updateTrams(dt);
    // The launch rail: a hesitant driver still makes the span.
    if (tl === NOW && car.grounded && control.throttle > 0 && car.pos.x > RAMP.minX - 10 && car.pos.x < RAMP.maxX && car.speed > 12 && car.vel.x < P.jumpAssist) {
      car.vel.x = Math.min(P.jumpAssist, car.vel.x + 26 * dt);
    }
    car.tick(dt, control, view);
    if (car.boosting && !boosting && random() < 0.3) bark('boost');
    if (!car.grounded && car.pos.x > RAMP.maxX && car.pos.x < LANDING_X) jumped = true;
    if (cmd) {
      const sens = settings?.state?.sensitivity ?? 1;
      chase.look(((cmd.lookX || 0) + (cmd.padX || 0)) * sens, -((cmd.lookY || 0) + (cmd.padY || 0)) * sens, dt);
    }
    seatPlayer(dt);
    carFeedback(dt, tl);
    if (bayOpenIn > 0 && (bayOpenIn -= dt) <= 0) {
      bayOpenIn = -1;
      open.add('bay');
    }

    if (wreckAge >= 0) {
      wreckAge += dt;
      if (wreckAge >= P.wreckFade) {
        reloadAfterWreck();
        return;
      }
    } else if (car.pos.y < -2.2) wreck('fall');

    updateHazard(tl);
    if (wreckAge < 0 && !ending) {
      callHazard(tl);
      if (gunnerOn) updateGunner(dt, live, tl);
    }
    chaseCtx.driving = wreckAge < 0 && !ending;
    chaseCtx.timeline = tl;
    chaseCtx.collision = null;
    pursuit?.tick?.(dt, chaseCtx);
    syncVehicle(dt, tl);
  }

  /** Model, particles, engine, trams and the drive HUD follow the physics. */
  function syncVehicle(dt, tl) {
    jackalModel?.setDamage?.(wreckAge >= 0 && !car.lost ? 1 : 1 - car.integrity / 100);
    jackalModel?.update?.(dt, car);
    transitFx?.drive?.(car);
    if (driving) {
      engineOut.speed = car.speed;
      engineOut.throttle = car.throttle;
      engineOut.boost = car.boosting;
      engineOut.slip = car.slip;
      engineOut.grounded = car.grounded;
      transitAudio?.setEngine?.(engineOut);
      hudOut.speed = car.speed;
      hudOut.integrity = car.integrity;
      hudOut.boost = car.boost;
      hudOut.hazard = hazard.on ? hazard : null;
      hudOut.gunner = gunnerOn;
      driveHud?.update?.(hudOut);
    }
    level.setTrams?.(trams);
    driveOut.x = driving ? car.pos.x : player.pos.x;
    driveOut.speed = driving ? car.speed : 0;
    driveOut.timeline = tl;
    level.setDrive?.(driveOut);
  }

  /** Every frame after the first person rig, driving or blending out. */
  function applyCamera(dt, cam) {
    if (!active || !cam) return;
    camView.riderYaw = player.yaw;
    camView.riderPitch = player.pitch ?? 0;
    camView.timeline = timelineNow();
    chase.apply(dt, cam, car, camView);
  }

  // --- Things with a USE prompt ---------------------------------------------------------------------------------
  function setUsePrompt(text, available) {
    if (text === usePrompt) return;
    usePrompt = text;
    input?.setUseAvailable?.(available);
    if (text) hud?.hint?.(text, Infinity);
    else hud?.clearHint?.();
  }
  const inReach = (s) => Math.hypot(player.pos.x - s.x, player.pos.z - s.z) <= s.reach && Math.abs(player.pos.y - s.y) < 1.2;
  /** From the hull, not its middle: at the nose is as good as at the door. */
  const atJackal = () => {
    const fx = -Math.sin(car.yaw);
    const fz = -Math.cos(car.yaw);
    const dx = player.pos.x - car.pos.x;
    const dz = player.pos.z - car.pos.z;
    return Math.hypot(Math.max(0, Math.abs(dx * fx + dz * fz) - 2.3), Math.max(0, Math.abs(dx * -fz + dz * fx) - 1.1)) <= BOARD_REACH;
  };

  /** What USE does here: { text, act } or { held }, or null. Shared objects. */
  const USES = {
    board: { text: 'to get in', act: board },
    leave: { text: 'to get out', act: getOut },
    console: { text: 'to throw the gate override', act: throwOverride },
    gateEra: { held: 'The control room is a place of 2650. Shift back.' },
    consoleEra: { held: 'There is no console in 2411. Shift to 2650.' },
    busy: { held: 'Not with them still on the deck.' },
  };
  function useTarget(tl) {
    switch (currentStep().id) {
      case 'bay_board':
        return atJackal() ? USES.board : null;
      case 'gate_stop':
        if (Math.abs(car.speed) > STOPPED || car.pos.x < TRIGGERS.gateStop.minX || car.pos.x > TRIGGERS.gateStop.maxX) return null;
        return tl === NOW ? USES.leave : USES.gateEra;
      case 'gate_override':
        return !inReach(CONSOLE) ? null : tl === NOW ? USES.console : USES.consoleEra;
      case 'gate_board':
        if (!atJackal() || wave === 0) return null;
        return countAlive(stepGroups()) === 0 && !blockadeUp() ? USES.board : USES.busy;
      default:
        return null;
    }
  }
  function updateUse(tl) {
    const target = useTarget(tl);
    if (!target) {
      setUsePrompt('', false);
      return;
    }
    if (target.held) {
      useBuffer = 0; // answered here; it must not go off after a shift
      setUsePrompt(target.held, false);
      return;
    }
    setUsePrompt(`${hints().use} ${target.text}`, true);
    if (useBuffer <= 0) return;
    useBuffer = 0;
    setUsePrompt('', false);
    target.act();
  }

  function throwOverride() {
    const pos = { x: CONSOLE.x, y: 1.3, z: CONSOLE.z };
    audio?.playInterlock?.(pos);
    transitFx?.burst?.('sparks', pos, { timeline: NOW });
    cameraRig?.addShakeTrauma?.(0.2);
    buzz(0.4);
    advanceStep(); // the next step has the main gate open
  }

  // --- The Breach-40 ------------------------------------------------------------------------------------------------
  function syncLauncher(owned) {
    if (owned) weapon?.unlock?.('launcher', { equip: false });
    else weapon?.lock?.('launcher');
  }
  function updateRack(tl) {
    if (!entered && inRoom()) {
      entered = true;
      alertGroup(GROUPS.roomA);
      radio.say('l6_okafor_breach', { delay: 0.6 });
    }
    if (tl !== RACK.timeline || !inReach(RACK)) return;
    level.setLauncherTaken?.(true);
    weapon?.unlock?.('launcher', { equip: true });
    if (pursuit?.launcher?.sound?.pickup) pursuit.launcher.sound.pickup();
    else audio?.playWeaponPickup?.();
    events?.emit('pickup', { id: RACK.id, kind: 'weapon', weapon: 'launcher', name: 'Breach-40', amount: 1, timeline: tl });
    const how = { kbm: '7 or the wheel swaps to it.', gamepad: 'LB or the D-pad swaps to it.', touch: 'SWAP cycles to it.' }[device()] ?? '';
    advanceStep();
    hud?.hint?.(`Breach-40: aim a little high, the shell drops. It cracks armor and vehicles. ${how}`, 6);
  }

  // --- Steps -----------------------------------------------------------------------------------------------------------
  function releaseGroup(id, { alert = true } = {}) {
    enemies?.activateGroup(id, { alertPlayer: alert, resetBeforeActivate: true });
  }
  function dropGroups(ids) {
    for (const id of ids) enemies?.deactivateGroup(id);
  }
  function alertGroup(id) {
    for (const e of aliveIn([id])) if (e.state === 'IDLE') e.alertToward?.(player.pos);
  }

  function updateDriveStep(id) {
    if (wreckAge >= 0) return;
    if (wave === 0 && WAVES[id] && stepTime >= P.wave && car.speed > 6 && pursuit) {
      wave = 1;
      pursuit.startWave({ id, count: WAVES[id] });
    }
    if (id === 'run_jump') {
      if (car.grounded && car.pos.x >= LANDING_X && timelineNow() === THEN) {
        bark('landed', { priority: 3, expires: 3 });
        advanceStep();
      }
      return;
    }
    if (id === 'overlook') {
      if (timelineNow() === THEN && car.pos.x >= TRIGGERS.overlook.minX) startEnding();
      return;
    }
    if (car.pos.x - ORIGIN_X >= DRIVE_TO[id]) advanceStep();
  }

  function updateGateFight() {
    if (!entered && eastHalf()) {
      entered = true;
      alertGroup(GROUPS.roomB);
      radio.bark('He came through the wall. He is in the room.', { speaker: 'ASF', delay: 0.4 });
    }
    if (countAlive(stepGroups()) === 0) advanceStep();
  }

  function updateGateBoard() {
    if (wave > 0 || stepTime < P.deck) return;
    wave = 1;
    releaseGroup(GROUPS.deck);
    blockade = pursuit?.parkBlockade?.({ x: X(1768), z: 0, yaw: FACE_WEST }) ?? null;
    radio.bark(pickBark('asf', 3), { speaker: 'ASF', delay: 0.6 });
  }

  function enterStep(nextIndex, { load = false, fromCheckpoint = false } = {}) {
    stepIndex = clamp(nextIndex, 0, LAST);
    const { id } = currentStep();
    const rebuild = load || fromCheckpoint;
    stepTime = 0;
    useBuffer = 0;
    ending = endShown = false;
    endFade = 0;
    wave = 0;
    entered = false;
    if (rebuild) {
      radio.clear();
      dipFade = 0;
      dryFor = 0;
      const [spawn, timeline] = STEP_START[id];
      const sp = fromCheckpoint && lastCheckpoint ? lastCheckpoint.spawn : spawn;
      const tl = fromCheckpoint && lastCheckpoint ? lastCheckpoint.timeline : timeline;
      syncDoors(true); // first, so the teleport lands in the finished collision world
      syncLauncher(stepIndex > AT.gate_arm);
      dropGroups(ALL_GROUPS);
      pursuit?.clear?.();
      blockade = null;
      applyTimeline(tl, { renderNow: false });
      if (isDriveStep(id)) placeDriving(sp, tl);
      else placeOnFoot(sp, tl);
      resetSupplies();
    } else if (!fromCheckpoint) wrecksHere = 0;
    pursuit?.setAggression?.(Math.max(0.4, 1 - 0.22 * wrecksHere));
    applySetPieces(rebuild);
    if (!rebuild) syncDoors();
    if (id === 'gate_stop') pursuit?.breakOff?.();
    if (id === 'gate_arm') releaseGroup(GROUPS.roomA, { alert: false });
    if (id === 'gate_fight') releaseGroup(GROUPS.roomB, { alert: false });
    if (id === 'gate_board' && car.pos.x > X(1720)) car.reset(JACKAL_SPOTS.gate, { timeline: NOW }); // Okafor has cleared the firing line
    if (id === 'run_b1') dropGroups(ALL_GROUPS);
    if (!fromCheckpoint) checkpoint();
    if (id === 'bay_walk') wakeFade = 1;
    const c = CALLOUTS[id];
    if (c?.banner) hud?.banner?.(c.banner[0], c.banner[1]);
    for (const [line, delay] of c?.radio ?? []) radio.say(line, { delay });
    syncHudObjective();
    hud?.sync();
    return getState();
  }
  const advanceStep = () => enterStep(stepIndex + 1);

  function placeDriving(sp, tl) {
    resetCar(sp, tl);
    player.teleport(sp.x, sp.y, sp.z, EAST, 0, null);
    chase.snap(car);
    setDriving(true, { cut: true });
    seatPlayer(0);
    cameraRig?.snap?.(player);
    afterPlacing(tl);
  }
  function placeOnFoot(sp, tl) {
    resetCar(stepIndex <= AT.bay_board ? JACKAL_SPOTS.bay : JACKAL_SPOTS.gate, tl);
    setDriving(false, { cut: true });
    player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
    cameraRig?.snap?.(player);
    afterPlacing(tl);
  }
  function resetCar(sp, tl) {
    car.reset(sp, { timeline: tl });
    placeTrams(sp.x);
    wreckAge = -1;
    sinceHit = 99;
    calledId = '';
    jumped = false;
    gunWait = 1;
    gunLeft = 0;
    gunAimYaw = EAST;
    gunAimPitch = 0;
  }
  function afterPlacing(tl) {
    lighting?.setZone?.(transitZoneFor(player.pos.x));
    lighting?.invalidateShadows?.();
    view.timeline = tl;
    syncVehicle(0, tl);
  }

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
  /** Lockers: walk up to one for ammunition and first aid. A full Holt leaves it for later. */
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
  /** An empty gun with something still standing: the used lockers open again, so a fight can never run out of rounds. */
  function updateDry(dt) {
    const dry = weapon?.ammo === 0 && weapon.reserve === 0 && (countAlive(stepGroups()) > 0 || blockadeUp());
    dryFor = dry ? dryFor + dt : 0;
    if (dryFor < DRY_SECONDS || !CACHES.some((c) => cachesUsed[c.id])) return;
    dryFor = 0;
    for (const c of CACHES) {
      cachesUsed[c.id] = false;
      level.setCacheUsed?.(c.id, false);
    }
    hud?.hint?.('The supply lockers are open again.', 4);
  }

  // --- The ending -------------------------------------------------------------------------------------------------------
  function startEnding() {
    ending = true;
    wakeFade = dipFade = 0; // the mission clock stops for the scene, and a fade would stop with it
    setUsePrompt('', false);
    pursuit?.clear?.();
    dropGroups(ALL_GROUPS);
    radio.clear();
    playOutro();
    syncHudObjective();
  }
  /** False when cutscenes are off: the Jackal then just rolls to a stop and the level fades out. */
  function playOutro() {
    if (!cutscenes?.canPlay?.(OUTRO_ID)) return false;
    outroPlaying = true; // before play(), which already runs the scene's first cues
    setDriving(false, { cut: true });
    if (!cutscenes.play(OUTRO_ID, { onEnd: endOutro, onEvent: onOutroEvent })) {
      outroPlaying = false;
      setDriving(true, { cut: true });
    }
    return outroPlaying;
  }
  function onOutroEvent(id) {
    if (id === 'to_then') setEra(THEN);
    else if (id === 'jackal_show') parkForOutro();
    else if (id === 'to_now') setEra(NOW);
    else if (id === 'block_door') level.setBlockDoor?.(true);
  }
  const setEra = (tl) => {
    if (timelineNow() !== tl) applyTimeline(tl, { renderNow: false });
  };
  /** Empty at the parapet: the scene draws both men itself. */
  function parkForOutro() {
    car.reset({ x: X(3036), y: 0, z: 0, yaw: EAST, speed: 0 }, { timeline: timelineNow() });
    setGunner(false);
    jackalModel?.setDriver?.(false);
    player.teleport(X(3036), 0, 2.6, EAST, 0, null);
    syncVehicle(0, timelineNow());
    lighting?.setZone?.(transitZoneFor(player.pos.x));
  }
  function clearOutroStaging() {
    if (!outroPlaying) return;
    outroPlaying = false;
    setEra(NOW); // a skip can land before the scene has crossed
    level.setBlockDoor?.(true, { immediate: true });
    audio?.setMusicState?.('off', { fade: 1.5 }); // the end card is quiet
  }
  /** The scene ended or was skipped: stay black and go straight to the end card. */
  function endOutro() {
    clearOutroStaging();
    if (!active || !ending || endShown) return;
    endFade = 1;
    showEnd();
  }
  /** A load, a restart or leaving the level: the scene goes without its ending. */
  function dropOutro() {
    if (!outroPlaying) return;
    cutscenes?.cancel?.();
    clearOutroStaging();
  }
  function showEnd() {
    endShown = true;
    onComplete?.({ ...runStats, seconds: Math.round(runStats.seconds) });
  }
  function updateEnding(dt) {
    if (endShown) return;
    endFade = Math.min(1, endFade + dt / END_FADE_SECONDS);
    if (endFade >= 1) showEnd();
  }
  /** Every frame a cutscene holds the world still: the parked Jackal keeps its lamps and springs. */
  function tickCinematic(dt) {
    if (active && dt > 0) jackalModel?.update?.(dt, car);
  }

  // --- The tick ------------------------------------------------------------------------------------------------------------
  function tick(dt, cmd = null) {
    if (!active || !player) return;
    lighting?.setZone?.(transitZoneFor(player.pos.x));
    if (player.dead) {
      setUsePrompt('', false);
      return;
    }
    // Kept before the early out: a press during the shift's freeze frames has no world time to land in.
    if (cmd?.usePressed) useBuffer = USE_BUFFER_SECONDS;
    if (dt <= 0) return;
    const tl = timelineNow();
    stepTime += dt;
    if (!endShown) runStats.seconds += dt;
    if (wakeFade > 0) wakeFade = Math.max(0, wakeFade - dt / WAKE_FADE_SECONDS);
    if (dipFade > 0) dipFade = Math.max(0, dipFade - dt / 0.8);
    if (ending) {
      updateEnding(dt);
      return;
    }
    radio.tick(dt);

    if (!driving) {
      keepOutOfJackal();
      updateTrams(dt);
      if (player.pos.y < FALL_LIMIT) {
        player.applyDamage?.(35, { sourceId: 'fall', timeline: tl });
        if (player.dead) return;
        const [sp, era] = STEP_START[currentStep().id];
        setEra(era);
        player.teleport(sp.x, sp.y, sp.z, sp.yaw, sp.pitch, getCollision ? getCollision() : null);
        cameraRig?.snap?.(player);
        dipFade = 1;
      }
      chaseCtx.driving = false;
      chaseCtx.timeline = tl;
      chaseCtx.collision = getCollision ? getCollision() : null;
      pursuit?.tick?.(dt, chaseCtx);
      syncVehicle(dt, tl);
      updateDry(dt);
    }

    const { id } = currentStep();
    if (id === 'bay_walk') {
      if (player.pos.x >= TRIGGERS.bayMid.minX) {
        setGunner(true);
        transitAudio?.boardClunk?.();
        radio.say('l6_okafor_drive', { delay: 0.4, priority: 3 }); // before the notice, if that still waits
        advanceStep();
      }
    } else if (id === 'gate_arm') updateRack(tl);
    else if (id === 'gate_fight') updateGateFight();
    else if (id === 'gate_board') updateGateBoard();
    else if (driving && id !== 'gate_stop') updateDriveStep(id);
    if (ending) return;

    updateUse(tl);
    useBuffer = Math.max(0, useBuffer - dt);
    if (!driving) updateCaches(tl);
    const now = device();
    syncHudObjective(now !== lastDevice);
    lastDevice = now;
  }

  // --- Checkpoints ------------------------------------------------------------------------------------------------------------
  function checkpoint(customSpawn = null) {
    const s = currentStep();
    const [spawn, timeline] = STEP_START[s.id];
    lastCheckpoint = {
      version: 1, missionId: MISSION_ID, sectionId: s.sectionId, stepId: s.id, stepIndex, checkpointNumber: stepIndex, timeline,
      spawn: cloneSpawn(customSpawn ?? spawn), savedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(TRANSIT_CHECKPOINT_KEY, JSON.stringify(lastCheckpoint));
    } catch {
      // Storage can be blocked; the checkpoint still works for this page.
    }
    return { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } };
  }
  function readCheckpoint() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(TRANSIT_CHECKPOINT_KEY) || 'null');
      const idx = raw ? indexOf(raw.stepId) : -1;
      if (idx < 0) return null;
      const [spawn, timeline] = STEP_START[raw.stepId];
      // At the wheel the spot, its speed and its era belong together: always the plan's own.
      const own = isDriveStep(raw.stepId) || !isTransitX(raw.spawn?.x);
      return { ...raw, stepIndex: idx, timeline: own || (raw.timeline !== THEN && raw.timeline !== NOW) ? timeline : raw.timeline, spawn: cloneSpawn(own ? spawn : raw.spawn) };
    } catch {
      return null;
    }
  }
  function clearCheckpoint() {
    lastCheckpoint = null;
    try {
      window.localStorage.removeItem(TRANSIT_CHECKPOINT_KEY);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }

  // --- Lifecycle ----------------------------------------------------------------------------------------------------------------
  function start({ fresh = false, useSavedCheckpoint = true, renderNow = false } = {}) {
    dropOutro();
    if (fresh) cutscenes?.reset?.();
    active = true;
    wakeFade = 0;
    wrecks = wrecksHere = shiftsAtSpeed = gunnerShots = 0;
    shiftTaught = teaching = false;
    radio.reset();
    audio?.preloadVoices?.(TRANSIT_VOICE_IDS);
    Object.assign(runStats, { seconds: 0, kills: 0, shifts: 0, deaths: 0 });
    enemies?.deactivateGroup('merrow');
    jackalModel?.setVisible?.(true);
    pursuit?.setVisible?.(true);
    if (fresh) clearCheckpoint();
    const saved = useSavedCheckpoint && !fresh ? readCheckpoint() : null;
    lastCheckpoint = saved;
    if (saved) player.refillArmor();
    else player.resetArmor();
    enterStep(saved ? saved.stepIndex : 0, { load: true, fromCheckpoint: Boolean(saved) });
    if (renderNow) post?.render(1 / 60);
    return getState();
  }

  function stop({ restoreSandbox = true } = {}) {
    dropOutro();
    active = false;
    radio.clear();
    wakeFade = dipFade = endFade = 0;
    ending = false;
    wreckAge = -1;
    setUsePrompt('', false);
    setDriving(false, { cut: true });
    setGunner(false);
    pursuit?.clear?.();
    blockade = null;
    jackalModel?.setVisible?.(false);
    dropGroups(ALL_GROUPS);
    pickups?.setGroupActive(ARMOR_GROUP, false);
    pickups?.clearAmmoDrops?.();
    for (const id of Object.keys(DOORS)) level.setDoorOpen(id, false, { immediate: true });
    open.clear();
    level.setConsole?.(false, { immediate: true });
    level.setLauncherTaken?.(false);
    level.setBlockDoor?.(false, { immediate: true });
    weapon?.lock?.('launcher');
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
    dropOutro();
    active = true;
    enemies?.deactivateGroup('merrow');
    jackalModel?.setVisible?.(true);
    pursuit?.setVisible?.(true);
    player.refillArmor();
    enterStep(idx, { load: true });
    if (renderNow) post?.render(1 / 60);
    return { ok: true, state: getState() };
  }

  /** Debug: finishes the current step as if it had been played. On the last one that is the ending. */
  function completeStep({ renderNow = true } = {}) {
    if (!active) return { ok: false, reason: 'Mission is not active', state: getState() };
    const { id } = currentStep();
    if (id === 'overlook') {
      if (!ending) {
        setEra(THEN);
        car.reset(spot(3034, 0, 4, THEN));
        seatPlayer(0);
        startEnding();
      }
    } else if (id === 'gate_stop') getOut();
    else if (id === 'bay_board' || id === 'gate_board') {
      dropGroups(stepGroups());
      pursuit?.clear?.();
      blockade = null;
      board();
    } else {
      dropGroups(stepGroups());
      if (id === 'gate_arm') syncLauncher(true);
      if (isDriveStep(id)) enterStep(stepIndex + 1, { load: true }); // the road in between is not driven
      else advanceStep();
    }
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
    // Before the step loads: the HUD wipes its banner and radio lines when it hears about a respawn.
    events?.emit('playerRespawned', { health: player.health, maxHealth: player.maxHealth, spawn: { ...cp.spawn }, timeline: cp.timeline, checkpoint: { ...cp, spawn: { ...cp.spawn } } });
    enterStep(cp.stepIndex, { fromCheckpoint: true });
    return true;
  }

  function onShift() {
    if (!active) return;
    runStats.shifts += 1;
    if (!driving) return;
    const tl = timelineNow();
    if (Math.abs(car.speed) > 10) shiftsAtSpeed += 1;
    transitFx?.burst?.('shift', car.pos, { timeline: tl });
    transitAudio?.land?.(0.45, true);
    if (!shiftTaught && teaching) {
      hud?.clearHint?.();
      hud?.hint?.('Same road, other year. Shift back when that one is shut.', 4);
    }
    shiftTaught = true;
    teaching = false;
    if (tl === THEN && gunnerOn && !radio.spoken.has('l6_okafor_crossed')) radio.say('l6_okafor_crossed', { delay: 0.7 });
    else if (tl === THEN && !radio.spoken.has('l6_ines_tram_01')) radio.say('l6_ines_tram_01', { delay: 0.8 });
    else if (tl === THEN && stepIndex >= AT.drive_a4 && !radio.spoken.has('l6_ines_tram_02')) radio.say('l6_ines_tram_02', { delay: 0.8 });
    else if (tl === THEN && pursuit?.aliveCount && random() < 0.35) bark('lost', { delay: 0.6 });
    else if (hazard.on && hazard.seconds < 1.4) bark('clear', { delay: 0.5 });
  }

  const unsubs = [
    shift?.on?.('shift', onShift),
    events?.on?.('kill', (ev) => {
      if (!active) return;
      runStats.kills += 1;
      if (driving && String(ev?.targetId ?? '').startsWith('l6-interceptor')) bark('kill', { delay: 0.3, priority: 3 });
    }),
    events?.on?.('grenadeBurst', (ev) => {
      const seconds = active ? hitStopSeconds('grenadeBurst', ev) : 0;
      if (seconds > 0) time?.hitStop?.(seconds);
    }),
  ];
  pursuit?.onHitJackal?.((amount, pos, kind) => {
    if (!active || !driving) return;
    hurtCar(amount);
    if (kind === 'ram') {
      transitAudio?.crash?.(0.7);
      cameraRig?.addShakeTrauma?.(0.5);
      cameraRig?.addShove?.(pos, player, 0.6);
      time?.hitStop?.(0.045);
      buzz(0.9);
    } else {
      transitAudio?.bump?.(0.8);
      cameraRig?.addShakeTrauma?.(0.1);
    }
  });
  pursuit?.onTelegraph?.((kind) => {
    if (active && driving && kind === 'ram') bark('ram', { priority: 3 });
  });

  /** What the music director should do: 'off', 'auto' (by nearby fighting) or 'climax'. */
  function getMusic() {
    if (ending || stepIndex <= AT.bay_board) return 'off';
    if (stepIndex >= AT.run_b1) return stepIndex === AT.overlook ? 'auto' : 'climax';
    return driving && pursuit?.aliveCount && stepIndex < AT.gate_stop ? 'climax' : 'auto';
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
      jackal: {
        x: r2(car.pos.x), y: r2(car.pos.y), z: r2(car.pos.z), yaw: car.yaw, speed: r2(car.speed), vx: car.vel.x, vy: car.vel.y, vz: car.vel.z,
        grounded: car.grounded, integrity: r2(car.integrity), boost: r2(car.boost), timeline: car.timeline,
      },
      hazard: driving && hazard.on ? { id: hazard.id, kind: hazard.kind, distance: r2(hazard.distance), seconds: r2(hazard.seconds), shift: hazard.shift } : null,
      wrecks,
      wrecking: wreckAge >= 0,
      shiftsAtSpeed,
      gunner: gunnerOn,
      gunnerShots,
      launcherUnlocked: Boolean(weapon?.has?.('launcher')),
      usePrompt,
      wave,
      entered,
      remaining: countAlive(ALL_GROUPS),
      pursuit: (pursuit?.list ?? []).map((v) => ({ index: v.index, alive: v.alive, timeline: v.timeline, x: r2(v.pos.x), z: r2(v.pos.z) })),
      doors: { main: Boolean(level.isDoorOpen('main')), bay: Boolean(level.isDoorOpen('bay')), room: Boolean(level.isDoorOpen('room')) },
      cachesUsed: { ...cachesUsed },
      spokenLines: [...radio.spoken],
      runStats: { ...runStats, seconds: Math.round(runStats.seconds) },
      ending,
      endShown,
      endFade: r2(endFade),
      checkpointKey: TRANSIT_CHECKPOINT_KEY,
      checkpoint: lastCheckpoint ? { ...lastCheckpoint, spawn: { ...lastCheckpoint.spawn } } : null,
      steps: TRANSIT_STEPS.map((x) => x.id),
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
    get wakeFade() {
      if (!active) return 0;
      return Math.max(wakeFade, dipFade, endFade, wreckAge >= 0 ? clamp((wreckAge - 0.35) / (P.wreckFade - 0.45), 0, 1) : 0);
    },
    get runStats() {
      return { ...runStats, seconds: Math.round(runStats.seconds), ending, endShown };
    },
    get driving() {
      return active && driving;
    },
    /** The physics state, read only. */
    jackal: car,
    /** What the autodriver sees. One stable object. */
    get driveView() {
      view.timeline = timelineNow();
      return view;
    },
    getState,
    start,
    stop,
    skipTo,
    completeStep,
    checkpoint,
    clearCheckpoint,
    resetSection: handleRespawn,
    handleRespawn,
    tick,
    tickDriving,
    applyCamera,
    tickCinematic,
    dispose() {
      for (const off of unsubs) off?.();
      if (driving) setDriving(false, { cut: true });
      pursuit?.onHitJackal?.(null);
      pursuit?.onTelegraph?.(null);
    },
  };
}
